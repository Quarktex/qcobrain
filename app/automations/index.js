// Automations: loops (an agent with instructions that runs on a schedule or trigger, optionally
// for several iterations) and workflows (fixed steps: app actions, agent steps, brain tools,
// conditions, approvals, notifications). Both live as markdown files in the brain, under
// loops/ and workflows/, so they are readable, versionable and shareable.
//
// Rules (see UPDATING.md): an automation runs under the same brain rules as chat, plus:
// it writes only where its `writes:` level allows, it can't create or change automations,
// actions outside the brain wait for the owner's approval unless the file pre-approves that
// exact app tool, and anything an agent drafts starts switched off.
import fs from "node:fs";
import path from "node:path";
import { EventEmitter } from "node:events";
import { parseFrontmatter } from "../yaml.js";
import { describeSchedule, nextRun, normalizeSchedule } from "./cron.js";
import { StateFile } from "./stores.js";
import { Governed } from "../brain/governed.js";
import { runAgent } from "../agent/agent.js";
import { runTool, GROUPS } from "../agent/tools.js";
import { preflight } from "../agent/checks.js";
import { buildSystem, turnContext } from "../agent/prompt.js";
import { makeEngine, engineTraits, CATALOG } from "../providers/index.js";
import { classifySlug, flattenStrings } from "../apps/composio.js";
import { isoNow, readText, slugify, today, truncate, uuid } from "../util.js";

const LOOP_TOOLS = ["brain", "web", "apps", "notify"];
const STEP_TYPES = ["agent", "app", "tool", "notify", "if", "approval"];
const MAX_PARALLEL = 3;

const asList = (v) => (v == null || v === "" ? [] : Array.isArray(v) ? v.map(String) : String(v).split(",").map((x) => x.trim()).filter(Boolean));

/** Parse one automation file into a normalized definition (never throws; problems go in .error). */
export function parseAutomation(file, kind) {
  const stem = path.basename(file, ".md");
  let data = {}, body = "", error = null;
  try { ({ data, body } = parseFrontmatter(readText(file))); } catch (e) { error = `can't read the frontmatter: ${e.message}`; }
  const trig = data.triggers && typeof data.triggers === "object" ? data.triggers : {};
  const def = {
    kind, file, name: slugify(String(data.name || stem)) || stem,
    description: String(data.description || ""),
    enabled: data.enabled === true,
    scheduleText: data.schedule ? String(data.schedule) : "",
    schedule: null,
    triggers: { watch: asList(trig.watch), events: asList(trig.events || trig.event), webhook: trig.webhook === true },
    engine: data.engine ? String(data.engine) : "",
    max_steps: Math.max(1, Math.min(60, parseInt(data.max_steps, 10) || 20)),
    max_iterations: Math.max(1, Math.min(20, parseInt(data.max_iterations, 10) || 1)),
    tools: asList(data.tools).length ? asList(data.tools) : ["brain", "notify"],
    writes: ["none", "inbox", "notes"].includes(data.writes) ? data.writes : "notes",
    auto_approve: asList(data.auto_approve).map((s) => s.toUpperCase()),
    notify: ["always", "on-change", "on-error", "never"].includes(data.notify) ? data.notify : "on-change",
    prompt: body.trim(),
    steps: Array.isArray(data.steps) ? data.steps : [],
    error,
  };
  if (def.scheduleText) {
    try { def.schedule = normalizeSchedule(def.scheduleText); } catch (e) { def.error = def.error || `schedule: ${e.message}`; }
  }
  const badTools = def.tools.filter((t) => !LOOP_TOOLS.includes(t));
  if (badTools.length) def.error = def.error || `tools: unknown group(s) ${badTools.join(", ")} (use ${LOOP_TOOLS.join(", ")})`;
  if (kind === "loop" && !def.prompt) def.error = def.error || "the file needs instructions below the frontmatter";
  if (kind === "workflow") {
    if (!def.steps.length) def.error = def.error || "a workflow needs steps:";
    def.steps.forEach((s, i) => {
      const t = stepType(s);
      if (!t) def.error = def.error || `step ${i + 1} needs one of: ${STEP_TYPES.join(", ")}`;
    });
  }
  for (const w of def.triggers.watch) if (/(^|\/)\.\.(\/|$)/.test(w) || path.isAbsolute(w)) def.error = def.error || `watch: ${w} must be a folder inside the brain`;
  return def;
}

export const stepType = (s) => (s && typeof s === "object" ? STEP_TYPES.find((t) => t in s) : null);

// ---------------- templating for workflow steps ----------------
function lookup(ctx, expr) {
  const p = expr.trim();
  if (p === "today") return today();
  if (p === "now") return isoNow();
  const [head, ...rest] = p.split(".");
  let v = head === "trigger" ? ctx.trigger : head === "steps" ? ctx.steps : ctx.steps[head];
  for (const k of rest) {
    if (v == null) return undefined;
    if (typeof v === "string") { try { v = JSON.parse(v); } catch { return undefined; } }
    v = v[k];
  }
  return v;
}
const show = (v) => (v == null ? "" : typeof v === "string" ? v : JSON.stringify(v));

// App results often carry encoded blobs (base64 mail bodies, attachments, data: URLs). Pasted into
// a prompt they use up the 20,000-character budget and mean nothing to a model, so text templates
// see a short placeholder instead. Arguments passed whole ({{step.output}} alone) keep the data.
const BLOB_RE = /^[A-Za-z0-9+/_=-]{200,}$/;
export function compactBlobs(v, depth = 0) {
  if (typeof v === "string") {
    if (v.startsWith("data:") && v.length > 200) return `[data URL, ${v.length} chars]`;
    return BLOB_RE.test(v) ? `[encoded data, ${v.length} chars]` : v;
  }
  if (!v || typeof v !== "object" || depth > 40) return v;
  if (Array.isArray(v)) return v.map((x) => compactBlobs(x, depth + 1));
  const out = {};
  for (const [k, x] of Object.entries(v)) out[k] = compactBlobs(x, depth + 1);
  return out;
}

export function render(str, ctx) {
  if (typeof str !== "string") return str;
  const whole = /^\{\{\s*([^{}]+?)\s*\}\}$/.exec(str.trim());
  if (whole) { const v = lookup(ctx, whole[1]); return typeof v === "string" ? v : v === undefined ? "" : v; }
  return str.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (m, e) => truncate(show(compactBlobs(lookup(ctx, e))), 20000));
}
export function renderDeep(v, ctx) {
  if (typeof v === "string") return render(v, ctx);
  if (Array.isArray(v)) return v.map((x) => renderDeep(x, ctx));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, renderDeep(x, ctx)]));
  return v;
}
const OPS = [" not contains ", " contains ", " != ", " == ", " equals ", " >= ", " <= ", " > ", " < "];
export function evalCondition(raw, ctx) {
  const s = String(raw);
  const low = s.toLowerCase();
  if (/\s+is not empty\s*$/i.test(s)) return show(render(s.replace(/\s+is not empty\s*$/i, ""), ctx)).trim() !== "";
  if (/\s+is empty\s*$/i.test(s)) return show(render(s.replace(/\s+is empty\s*$/i, ""), ctx)).trim() === "";
  for (const op of OPS) {
    const i = low.indexOf(op);
    if (i < 0) continue;
    const a = show(render(s.slice(0, i).trim(), ctx));
    const b = show(render(s.slice(i + op.length).trim().replace(/^["']|["']$/g, ""), ctx));
    switch (op.trim()) {
      case "contains": return a.toLowerCase().includes(b.toLowerCase());
      case "not contains": return !a.toLowerCase().includes(b.toLowerCase());
      case "==": case "equals": return a.trim() === b.trim();
      case "!=": return a.trim() !== b.trim();
      default: {
        const x = parseFloat(a), y = parseFloat(b);
        if (Number.isNaN(x) || Number.isNaN(y)) return false;
        return op.trim() === ">" ? x > y : op.trim() === "<" ? x < y : op.trim() === ">=" ? x >= y : x <= y;
      }
    }
  }
  const v = show(render(s, ctx)).trim().toLowerCase();
  return !(v === "" || v === "false" || v === "no" || v === "0");
}

// ---------------- the automations service ----------------
export class Automations extends EventEmitter {
  constructor(app) {
    super();
    this.app = app;
    this.state = new StateFile(app.paths.automationState);
    this.active = new Map();   // name -> { run, ctrl }
    this.timer = null;
    this.watchers = [];
    this.cooldown = new Map(); // name -> ms timestamp before which triggers are ignored
    this.debounce = new Map();
    this.listeners = [];
  }

  load() {
    const out = [], seen = new Set();
    for (const [kind, dir] of [["loop", this.app.paths.loops], ["workflow", this.app.paths.workflows]]) {
      let files = [];
      try { files = fs.readdirSync(dir).filter((f) => f.endsWith(".md") && f.toLowerCase() !== "readme.md").sort(); } catch { continue; }
      for (const f of files) {
        const d = parseAutomation(path.join(dir, f), kind);
        if (seen.has(d.name)) d.error = d.error || `the name ${d.name} is already used by another automation`;
        seen.add(d.name);
        out.push(d);
      }
    }
    return out;
  }

  get(name) { return this.load().find((d) => d.name === name) || null; }

  summary() {
    return this.load().map((d) => {
      const st = this.state.get(d.name);
      let next = null;
      if (d.enabled && d.schedule && !d.error) { try { next = nextRun(d.schedule, st.lastRun, st.armedAt || isoNow()).toISOString(); } catch { /* bad */ } }
      return {
        name: d.name, kind: d.kind, description: d.description, enabled: d.enabled, error: d.error,
        schedule: d.scheduleText ? `${d.scheduleText}` : "", scheduleText: d.scheduleText ? describeSchedule(d.scheduleText) : "",
        triggers: d.triggers, tools: d.tools, writes: d.writes, auto_approve: d.auto_approve, engine: d.engine || "default",
        steps: d.kind === "workflow" ? d.steps.length : undefined, max_iterations: d.max_iterations,
        file: path.relative(this.app.brain, d.file).split(path.sep).join("/"),
        nextRun: next, lastRun: st.lastRun || null, lastStatus: st.lastStatus || null, lastRunId: st.lastRunId || null,
        running: this.active.has(d.name),
      };
    });
  }

  /** Owner-only: switch an automation on or off by editing its file's `enabled:` line. */
  setEnabled(name, on) {
    const d = this.get(name);
    if (!d) throw new Error(`no automation named ${name}`);
    if (on && d.error) throw new Error(`fix it first: ${d.error}`);
    const text = readText(d.file);
    const nl = text.includes("\r\n") ? "\r\n" : "\n";
    const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
    if (!fm) throw new Error("the file has no frontmatter");
    const head = /^enabled:.*$/m.test(fm[1]) ? fm[1].replace(/^enabled:.*$/m, `enabled: ${on}`) : `${fm[1]}${nl}enabled: ${on}`;
    fs.writeFileSync(d.file, `---${nl}${head}${nl}---` + text.slice(fm[0].length));
    this.state.set(d.name, on ? { armedAt: isoNow() } : { armedAt: null });
    this.emit("changed", { name });
    return this.get(name);
  }

  /** Create loops/<name>.md. Agents always create it switched off. */
  createLoop(a, { owner = false } = {}) {
    const name = slugify(a.name || "");
    if (!name) throw new Error("give the loop a short name");
    if (this.get(name)) throw new Error(`an automation named ${name} already exists`);
    if (a.schedule) normalizeSchedule(a.schedule); // throws on a bad schedule
    const tools = asList(a.tools).length ? asList(a.tools) : ["brain", "notify"];
    const bad = tools.filter((t) => !LOOP_TOOLS.includes(t));
    if (bad.length) throw new Error(`unknown tool group(s): ${bad.join(", ")}`);
    const writes = ["none", "inbox", "notes"].includes(a.writes) ? a.writes : "notes";
    const q = (s) => JSON.stringify(String(s));
    const lines = ["---", `name: ${name}`, `description: ${q(a.description || "")}`, `enabled: ${owner && a.enabled === true}`];
    if (a.schedule) lines.push(`schedule: ${q(a.schedule)}`);
    if (a.watch) lines.push("triggers:", `  watch: ${q(a.watch)}`);
    lines.push(`tools: [${tools.join(", ")}]`, `writes: ${writes}`);
    const aa = asList(a.auto_approve).map((s) => s.toUpperCase());
    lines.push(`auto_approve: [${aa.join(", ")}]`);
    if (a.max_iterations > 1) lines.push(`max_iterations: ${Math.min(20, a.max_iterations | 0)}`);
    lines.push(`notify: ${a.notify || "on-change"}`, `created: ${today()}`, "---", "", String(a.prompt || "").trim(), "");
    fs.mkdirSync(this.app.paths.loops, { recursive: true });
    const file = path.join(this.app.paths.loops, `${name}.md`);
    fs.writeFileSync(file, lines.join("\n"));
    this.emit("changed", { name });
    return owner ? `created loops/${name}.md` : `ok: created loops/${name}.md, switched off. Tell the owner to review it and turn it on under Automations.`;
  }

  // ---------------- running ----------------
  runNow(name, { trigger = "manual", payload = {} } = {}) {
    const d = this.get(name);
    if (!d) throw new Error(`no automation named ${name}`);
    if (d.error) throw new Error(`${name} has a problem: ${d.error}`);
    return this.start(d, { trigger, payload });
  }

  start(def, trigger) {
    if (this.active.has(def.name)) throw new Error(`${def.name} is already running`);
    if (this.active.size >= MAX_PARALLEL) throw new Error("three automations are already running; try again shortly");
    const run = this.app.runs.start({ kind: def.kind, name: def.name, trigger: trigger.trigger });
    run.payload = trigger.payload;
    const ctrl = new AbortController();
    this.active.set(def.name, { run, ctrl });
    this.state.set(def.name, { lastRun: run.started, lastRunId: run.id, lastStatus: "running" });
    this.emit("run", { name: def.name, run: run.id, status: "running" });
    const job = def.kind === "loop" ? this.execLoop(def, run, ctrl.signal, trigger) : this.execWorkflow(def, run, ctrl.signal, trigger);
    job.catch((e) => {
      this.app.runs.finish(run, ctrl.signal.aborted ? "stopped" : "error", { error: String(e?.message || e) });
      return { status: run.status };
    }).then(() => this.done(def, run));
    return run;
  }

  done(def, run) {
    this.active.delete(def.name);
    this.cooldown.set(def.name, Date.now() + 15e3);
    this.state.set(def.name, { lastStatus: run.status });
    this.emit("run", { name: def.name, run: run.id, status: run.status });
    const changed = (run.changes || []).length > 0;
    const pending = (run.pendingApprovals || []).length > 0;
    const bad = ["error", "failed"].includes(run.status) || (run.flags || []).length > 0;
    const want = def.notify === "always" || (def.notify === "on-change" && (changed || pending || bad)) || (def.notify === "on-error" && bad);
    if (want && run.status !== "waiting") {
      const msg = run.error ? `Failed: ${run.error}` : truncate(String(run.answer || "").replace(/\n?STATUS:\s*\w+\s*$/i, "").trim(), 1200);
      this.app.notify({ title: `${def.name}: ${run.status}`, message: msg + (changed ? `\n\nChanged: ${[...new Set(run.changes.map((c) => c.path))].join(", ")}` : "") + (pending ? `\n\n${run.pendingApprovals.length} action(s) wait for your approval.` : ""), from: def.name, level: bad ? "warn" : "info", link: `#/automations/run/${run.id}` });
    }
  }

  stop(name) {
    const a = this.active.get(name);
    if (!a) return false;
    a.ctrl.abort();
    return true;
  }

  recorder(run) {
    let last = 0;
    const flush = (force) => { const now = Date.now(); if (force || now - last > 800) { last = now; this.app.runs.save(run); } };
    const byId = new Map();
    const fn = (ev) => {
      const E = run.events;
      if (ev.type === "text" || ev.type === "notice") {
        const tail = E[E.length - 1];
        if (tail && tail.type === "text") tail.text = (tail.text + ev.delta).slice(-20000);
        else E.push({ type: "text", text: ev.type === "notice" ? ev.text + "\n" : ev.delta, at: isoNow() });
      } else if (ev.type === "tool_start") {
        const e = { type: "tool", id: ev.id, name: ev.name, args: "", at: isoNow() };
        byId.set(ev.id, e); E.push(e);
      } else if (ev.type === "tool_args") {
        const e = byId.get(ev.id); if (e && e.args.length < 6000) e.args += ev.delta;
      } else if (ev.type === "tool_result") {
        const e = byId.get(ev.id) || (E.push({ type: "tool", id: ev.id, name: ev.name || "tool", args: "", at: isoNow() }), E[E.length - 1]);
        e.result = truncate(String(ev.content), 6000); e.isError = !!ev.isError;
      } else if (ev.type === "step") E.push({ type: "step", ...ev.step, at: isoNow() });
      if (E.length > 600) E.splice(0, E.length - 600);
      flush(ev.type === "tool_result" || ev.type === "step");
    };
    fn.flush = () => flush(true);
    return fn;
  }

  engineFor(def) {
    const sel = def.engine && def.engine !== "default" ? def.engine : "";
    if (!sel) return makeEngine(this.app.cfg, this.app.paths);
    const [provider, ...m] = sel.split("/");
    if (!CATALOG[provider]) throw new Error(`engine: unknown provider ${provider}`);
    const model = m.join("/") || (this.app.cfg.get("engine.provider") === provider ? this.app.cfg.get("engine.model") : "");
    return makeEngine(this.app.cfg, this.app.paths, { provider, model });
  }

  /** One agent pass for an automation (a loop iteration or a workflow agent step). */
  async agentPass(def, run, signal, { prompt, history, cli, iteration, record, groups }) {
    const app = this.app;
    const engine = this.engineFor(def);
    const traits = engineTraits(engine.id || app.cfg.get("engine.provider"));
    const isClaude = engine.label === "Claude account";
    const system = run.system || (run.system = buildSystem({ owner: app.cfg.get("owner"), brain: app.brain, genui: false, compact: traits.local, automation: { name: def.name, kind: def.kind, maxIterations: def.max_iterations }, toolPrefix: isClaude ? "mcp__qcobrain__" : "" }));
    return runAgent(app, {
      engine, system, history, turnText: prompt, cli, cliPrompt: prompt,
      actor: { kind: "automation", name: def.name, writes: def.writes },
      groups: (groups || def.tools).filter((g) => g !== "automations"),
      autoApprove: def.auto_approve, maxSteps: def.max_steps, maxOut: traits.local ? 6000 : 20000,
      signal, runId: run.id, onEvent: record, showReport: false,
    });
  }

  async execLoop(def, run, signal, trigger) {
    const record = this.recorder(run);
    const history = [];
    let cliSession = null, answers = [];
    Object.assign(run, { changes: [], report: [], flags: [], pendingApprovals: [], usage: { in: 0, out: 0, cached: 0 }, iterations: 0 });
    for (let it = 1; it <= def.max_iterations; it++) {
      if (signal.aborted) break;
      const prompt = it === 1
        ? [turnContext({ preflightText: preflight(this.app.store, def.prompt) }),
            `[qcobrain] Started by: ${trigger.trigger}${trigger.payload && Object.keys(trigger.payload).length ? `\n[qcobrain] Trigger details: ${truncate(JSON.stringify(trigger.payload), 4000)}` : ""}`,
            `# Your job\n${def.prompt}`].join("\n\n")
        : `[qcobrain] Iteration ${it} of ${def.max_iterations}. Continue the job from where you stopped.${!cliSession && answers.length ? `\nYour last report:\n${truncate(answers[answers.length - 1], 4000)}` : ""}`;
      const r = await this.agentPass(def, run, signal, { prompt, history, iteration: it, record, cli: it === 1 ? { sessionId: uuid() } : cliSession ? { resume: cliSession } : { sessionId: uuid() } });
      cliSession = r.cliSessionId || cliSession;
      run.iterations = it;
      answers.push(r.answer);
      run.changes.push(...r.changes);
      run.report.push(...r.report);
      run.flags.push(...r.flags);
      run.pendingApprovals.push(...r.pendingApprovals);
      for (const k of ["in", "out", "cached"]) run.usage[k] += r.usage[k] || 0;
      record.flush();
      if (r.stop === "aborted" || !/STATUS:\s*continue/i.test(r.answer)) break;
    }
    run.answer = answers.join("\n\n---\n\n");
    return this.app.runs.finish(run, signal.aborted ? "stopped" : run.flags.length ? "done-with-warnings" : "done");
  }

  async execWorkflow(def, run, signal, trigger, resume = null) {
    const record = this.recorder(run);
    const steps = resume?.steps || def.steps;
    const ctx = resume?.ctx || { trigger: trigger.payload || {}, steps: {} };
    if (!resume) Object.assign(run, { changes: [], report: [], flags: [], pendingApprovals: [], usage: { in: 0, out: 0, cached: 0 } });
    run.status = "running";
    for (let i = resume?.next ?? 0; i < steps.length; i++) {
      if (signal.aborted) return this.app.runs.finish(run, "stopped");
      const s = steps[i], type = stepType(s), id = String(s.id || `step${i + 1}`);
      record({ type: "step", step: { index: i, id, kind: type, status: "started" } });
      let output = "";
      if (type === "agent") {
        const r = await this.agentPass(def, run, signal, { prompt: [turnContext({ preflightText: preflight(this.app.store, show(render(s.agent, ctx)).slice(0, 2000)) }), `# Step "${id}" of the workflow ${def.name}\n${show(render(s.agent, ctx))}`].join("\n\n"), history: [], record, groups: s.tools ? asList(s.tools) : def.tools, cli: { sessionId: uuid() } });
        output = r.answer.trim();
        run.changes.push(...r.changes); run.report.push(...r.report); run.flags.push(...r.flags); run.pendingApprovals.push(...r.pendingApprovals);
        for (const k of ["in", "out", "cached"]) run.usage[k] += r.usage[k] || 0;
      } else if (type === "app") {
        const slug = String(s.app).toUpperCase();
        const args = renderDeep(s.args || {}, ctx);
        if (!this.app.apps.enabled) throw new Error("this workflow uses apps, but no Composio key is set (Apps page)");
        if (classifySlug(slug) === "write" && !def.auto_approve.includes(slug)) {
          const ap = this.app.approvals.create({ kind: "workflow-app", title: `${def.name}: ${slug}`, reason: s.reason || `step ${id} of the workflow ${def.name}`, tool_slug: slug, arguments: args, actor: def.name, actorKind: "automation", runId: run.id, step: i });
          return this.pause(run, { steps, ctx, next: i, stepId: id, approvalId: ap.id }, record);
        }
        const r = await this.app.apps.execute(slug, args, signal);
        if (r && r.successful === false) throw new Error(`${slug} failed: ${truncate(JSON.stringify(r.error ?? r), 600)}`);
        output = r?.data ?? r;
      } else if (type === "tool") {
        const gov = new Governed(this.app.store, { actor: { kind: "automation", name: def.name, writes: def.writes }, owner: this.app.cfg.get("owner"), observed: [] });
        const rt = { app: this.app, gov, actor: gov.actor, observed: gov.ctx.observed, runId: run.id, signal, groups: GROUPS.filter((g) => g !== "automations" && g !== "apps"), autoApprove: [], maxOut: 20000, pendingApprovals: [] };
        const r = await runTool(String(s.tool), renderDeep(s.args || {}, ctx), rt);
        run.changes.push(...gov.changes);
        if (r.isError && !s.continue_on_error) throw new Error(`step ${id} (${s.tool}): ${r.content}`);
        output = r.content;
      } else if (type === "notify") {
        const message = show(render(s.notify, ctx));
        this.app.notify({ title: show(render(s.title || def.name, ctx)), message: truncate(message, 4000), from: def.name, link: `#/automations/run/${run.id}` });
        output = message;
      } else if (type === "if") {
        const ok = evalCondition(s.if, ctx);
        record({ type: "step", step: { index: i, id, kind: type, status: ok ? "true" : "false" } });
        if (!ok) { run.answer = `Stopped at step ${id}: the condition was false.`; return this.app.runs.finish(run, "done"); }
        output = true;
      } else if (type === "approval") {
        const ap = this.app.approvals.create({ kind: "workflow-step", title: `${def.name}: ${show(render(s.approval, ctx)).slice(0, 200)}`, reason: show(render(s.approval, ctx)), actor: def.name, actorKind: "automation", runId: run.id, step: i });
        return this.pause(run, { steps, ctx, next: i + 1, stepId: id, approvalId: ap.id }, record);
      }
      ctx.steps[id] = { output };
      record({ type: "step", step: { index: i, id, kind: type, status: "done", output: truncate(show(output), 3000) } });
    }
    const last = steps.length ? ctx.steps[String(steps[steps.length - 1].id || `step${steps.length}`)] : null;
    run.answer = truncate(show(last?.output ?? "done"), 4000);
    return this.app.runs.finish(run, run.flags.length ? "done-with-warnings" : "done");
  }

  pause(run, state, record) {
    run.resume = state;
    record({ type: "step", step: { index: state.next, id: state.stepId, kind: "approval", status: "waiting", approval: state.approvalId } });
    this.app.notify({ title: `${run.name} waits for your approval`, message: "Open the Inbox to approve or reject.", from: run.name, level: "warn", link: "#/inbox" });
    return this.app.runs.finish(run, "waiting");
  }

  /** Continue a workflow after its approval was decided. */
  async resumeAfterApproval(ap) {
    const run = this.app.runs.get(ap.runId);
    if (!run || run.status !== "waiting" || !run.resume) return;
    if (ap.status !== "done") { run.resume = null; this.app.runs.finish(run, ap.status === "rejected" ? "rejected" : "failed", { answer: `Stopped: the owner ${ap.status === "rejected" ? "rejected" : "could not run"} ${ap.title}.` }); this.emit("run", { name: run.name, run: run.id, status: run.status }); return; }
    const def = this.get(run.name) || { name: run.name, kind: "workflow", writes: "notes", tools: ["brain", "notify"], auto_approve: [], max_steps: 20, max_iterations: 1, notify: "on-change", engine: "" };
    const state = run.resume;
    if (ap.kind === "workflow-app") { state.ctx.steps[state.stepId] = { output: safeJson(ap.result) }; state.next += 1; }
    run.resume = null;
    if (this.active.has(def.name)) return;
    const ctrl = new AbortController();
    this.active.set(def.name, { run, ctrl });
    this.emit("run", { name: def.name, run: run.id, status: "running" });
    try { await this.execWorkflow(def, run, ctrl.signal, { trigger: run.trigger, payload: run.payload }, state); }
    catch (e) { this.app.runs.finish(run, "error", { error: String(e?.message || e) }); }
    this.done(def, run);
  }

  // ---------------- triggers ----------------
  startScheduler() {
    if (this.timer) return;
    this.timer = setInterval(() => this.tick(), 30e3);
    this.timer.unref?.();
    setTimeout(() => this.tick(), 4000).unref?.();
    this.rewatch();
    const on = (type) => (ev) => this.onEvent(type, ev);
    for (const type of ["note.created", "source.captured", "brain.changed"]) {
      const fn = on(type);
      this.app.store.on(type, fn);
      this.listeners.push([this.app.store, type, fn]);
    }
    this.on("changed", () => this.rewatch());
  }

  stopScheduler() {
    clearInterval(this.timer); this.timer = null;
    for (const w of this.watchers) try { w.close(); } catch { /* closed */ }
    this.watchers = [];
    for (const [em, type, fn] of this.listeners) em.off(type, fn);
    this.listeners = [];
    for (const { ctrl } of this.active.values()) ctrl.abort();
  }

  tick() {
    if (this.app.cfg.get("automations.enabled") === false) return;
    const now = Date.now();
    for (const d of this.load()) {
      if (!d.enabled || d.error || !d.schedule || this.active.has(d.name)) continue;
      const st = this.state.get(d.name);
      if (!st.armedAt) { this.state.set(d.name, { armedAt: isoNow() }); continue; }
      const due = nextRun(d.schedule, st.lastRun, st.armedAt);
      if (due.getTime() <= now) {
        try { this.start(d, { trigger: `schedule (${d.scheduleText})`, payload: { due: due.toISOString() } }); } catch { /* busy: next tick */ }
      }
    }
  }

  fire(d, trigger) {
    if (this.app.cfg.get("automations.enabled") === false || !d.enabled || d.error || this.active.has(d.name)) return;
    if ((this.cooldown.get(d.name) || 0) > Date.now()) return;
    try { this.start(d, trigger); } catch { /* busy */ }
  }

  onEvent(type, ev) {
    if (ev?.actor?.kind === "automation") {
      // An automation's own writes never trigger automations (no chains, no feedback loops).
      this.autoWriteAt = Date.now();
      return;
    }
    for (const d of this.load()) {
      if (d.triggers.events.includes(type)) this.fire(d, { trigger: `event ${type}`, payload: { path: ev?.path, key: ev?.key, by: ev?.actor?.kind } });
    }
  }

  rewatch() {
    for (const w of this.watchers) try { w.close(); } catch { /* closed */ }
    this.watchers = [];
    const want = new Map();
    for (const d of this.load()) if (d.enabled && !d.error) for (const w of d.triggers.watch) (want.get(w) || want.set(w, []).get(w)).push(d.name);
    for (const [rel, names] of want) {
      const dir = path.resolve(this.app.brain, rel);
      if (!dir.startsWith(this.app.brain + path.sep) || !fs.existsSync(dir)) continue;
      try {
        const w = fs.watch(dir, { recursive: true }, (evt, file) => {
          if (!file || String(file).split(/[\\/]/).some((s) => s.startsWith("."))) return;
          if (Date.now() - (this.autoWriteAt || 0) < 4000) return; // written by an automation
          for (const name of names) {
            clearTimeout(this.debounce.get(name));
            this.debounce.set(name, setTimeout(() => {
              const d = this.get(name);
              if (d) this.fire(d, { trigger: `file change in ${rel}`, payload: { folder: rel, file: String(file) } });
            }, 5000));
          }
        });
        w.on("error", () => {});
        this.watchers.push(w);
      } catch { /* platform without recursive watch: skip */ }
    }
  }

  /** Webhook: POST /hooks/<name>?token=... */
  hook(name, payload) {
    const d = this.get(name);
    if (!d || !d.triggers.webhook) throw new Error("no automation with a webhook by that name");
    if (!d.enabled) throw new Error(`${name} is switched off`);
    if (this.active.has(name)) throw new Error(`${name} is already running`);
    return this.start(d, { trigger: "webhook", payload });
  }
}

function safeJson(s) { try { return JSON.parse(s); } catch { return s; } }
export { flattenStrings };
