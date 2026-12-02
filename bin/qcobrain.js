#!/usr/bin/env node
// qcobrain: your second brain with provenance. `qcobrain` (or `npx qcobrain`) starts the app.
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";

const [major, minor] = process.versions.node.split(".").map(Number);
if (major < 20 || (major === 20 && minor < 10)) {
  console.error(`qcobrain needs Node.js 20.10 or newer (you have ${process.versions.node}). Get it at https://nodejs.org`);
  process.exit(1);
}

const { VERSION, APP_ROOT, DEFAULT_HOME, isBrain, resolveBrain } = await import("../app/paths.js");

const HELP = `qcobrain ${VERSION}: a second brain that cites its sources

Usage: qcobrain [command] [options]

  start               Start the app and open it in your browser (the default)
  init [folder]       Create a new brain (default: ${DEFAULT_HOME})
  ask "question"      Ask your brain from the terminal, using the connected model
  search "query"      CiteGate search: verified notes only, no model involved
  verify [note-id]    Check every citation, or one note's
  ledger commit|audit Seal the sources in the hash ledger, or check them against it
  automations         List loops and workflows
  run <name>          Run a loop or workflow now and print what it did
  mcp                 Serve the brain to Claude Desktop, Claude Code, Cursor, Codex... (stdio)
  connect             Show how to plug the brain into those apps
  doctor              Check that everything is set up
  update [--check]    Update qcobrain (never touches your brain's content)
  version, help

Options:
  --brain <folder>    Which brain to use (default: this folder if it is a brain, else ${DEFAULT_HOME})
  --port <n>          Port for the app (default 4747)
  --no-open           Don't open the browser
`;

// ---------- args ----------
const argv = process.argv.slice(2);
const flags = {}; const pos = [];
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === "--no-open") flags.open = false;
  else if (a === "--check") flags.check = true;
  else if (a === "--json") flags.json = true;
  else if (a === "--no-examples") flags.examples = false;
  else if (a === "-h" || a === "--help") flags.help = true;
  else if (a === "-v" || a === "--version") flags.version = true;
  else if (a.startsWith("--")) { const k = a.slice(2).split("=")[0]; flags[k] = a.includes("=") ? a.split("=").slice(1).join("=") : argv[++i]; }
  else pos.push(a);
}
const cmd = flags.version ? "version" : flags.help ? "help" : pos[0] || "start";
const rest = pos.slice(1);

const dim = (s) => (process.stdout.isTTY ? `\x1b[2m${s}\x1b[0m` : s);
const accent = (s) => (process.stdout.isTTY ? `\x1b[38;2;231;111;42m${s}\x1b[0m` : s);
const die = (msg) => { console.error(msg); process.exit(1); };

// qcobrain sets up a brain by itself only in a folder that does not exist yet or is empty (dot
// files aside), such as ~/qcobrain on the first run. A folder with other files is never used.
function freshFolder(b) {
  try { return fs.readdirSync(b).filter((f) => !f.startsWith(".")).length === 0; } catch (e) { return e.code === "ENOENT"; }
}

function brainOrInit() {
  const b = resolveBrain(flags.brain);
  if (isBrain(b)) return { brain: b, create: false };
  if (freshFolder(b)) return { brain: b, create: true };
  die(`${b} is not a qcobrain brain and already has other files in it, so qcobrain will not set one up there. Use a new or empty folder: qcobrain start --brain <folder>`);
}

async function ensureBrain() {
  let { brain: b, create } = brainOrInit();
  if (create) {
    const { initBrain } = await import("../app/scaffold.js");
    const r = initBrain(b, { examples: flags.examples !== false });
    console.log(`Created your brain at ${accent(r.brain)}`);
    b = r.brain;
  }
  if (path.resolve(b) === path.resolve(APP_ROOT) && !fs.existsSync(path.join(APP_ROOT, ".git"))) {
    console.log(dim(`Your brain is the program folder itself (${b}). To update, do not replace or delete this folder: see UPDATING.md.`));
  }
  const { syncContract } = await import("../app/scaffold.js");
  const s = syncContract(b);
  if (s.kept?.length) console.log(dim(`Updated contract files. You edited ${s.kept.length} of them, so the new versions sit beside yours as *.qcobrain-new: ${s.kept.join(", ")}`));
  return b;
}

function openBrowser(url) {
  const [c, args] = process.platform === "darwin" ? ["open", [url]] : process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] : ["xdg-open", [url]];
  try { spawn(c, args, { stdio: "ignore", detached: true }).on("error", () => {}).unref(); } catch { /* no browser */ }
}

async function runningServer(brain) {
  try {
    const s = JSON.parse(fs.readFileSync(path.join(brain, ".qcobrain", "server.json"), "utf8"));
    const r = await fetch(`${s.url}/api/ping`, { signal: AbortSignal.timeout(1500) });
    const j = await r.json();
    return j.app === "qcobrain" && path.resolve(j.brain) === path.resolve(brain) ? s.url : null;
  } catch { return null; }
}

async function withApp(fn, { serve = false } = {}) {
  const { createApp } = await import("../app/index.js");
  const app = await createApp({ brain: await ensureBrain(), serve, ephemeral: true, port: serve ? 0 : undefined });
  try { return await fn(app); } finally { await app.close(); }
}

const needsServer = (app) => ["claude-account", "chatgpt-account"].includes(app.cfg.get("engine.provider"));

// ---------- commands ----------
const commands = {
  async start() {
    const brain = await ensureBrain();
    const existing = await runningServer(brain);
    if (existing) {
      console.log(`qcobrain is already running for this brain: ${accent(existing)}`);
      if (flags.open !== false) openBrowser(existing);
      return;
    }
    const { createApp } = await import("../app/index.js");
    const app = await createApp({ brain, serve: true, scheduler: true, port: flags.port ? +flags.port : undefined });
    const s = app.store.stats();
    console.log(`\n  ${accent("qcobrain")} ${VERSION}\n\n  ${app.baseUrl}\n\n  ${dim(`brain: ${brain}`)}\n  ${dim(`${s.verified} of ${s.notes} notes verify, ${s.sources} sources`)}\n  ${dim(app.cfg.get("engine.provider") ? `model: ${app.cfg.get("engine.provider")} ${app.cfg.get("engine.model") || ""}` : "no model connected yet: open the app and press Connect")}\n\n  ${dim("Ctrl+C to stop")}\n`);
    if (flags.open !== false && app.cfg.get("server.open") !== false && !process.env.CI) openBrowser(app.baseUrl);
    if (app.cfg.get("updates.check") !== false) {
      import("../app/update.js").then(({ checkForUpdate }) => checkForUpdate()).then((u) => { app.updateInfo = u; if (u.available) console.log(dim(`  qcobrain ${u.latest} is available. To update: ${u.how}\n`)); }).catch(() => {});
    }
    let closing = false;
    const stop = async () => { if (closing) process.exit(0); closing = true; console.log(dim("\n  stopping...")); await app.close(); process.exit(0); };
    process.on("SIGINT", stop);
    process.on("SIGTERM", stop);
  },

  async init() {
    const { initBrain } = await import("../app/scaffold.js");
    const dir = rest[0] || flags.brain || DEFAULT_HOME;
    const r = initBrain(dir, { examples: flags.examples !== false });
    console.log(r.created ? `Created a new brain at ${accent(r.brain)}\nStart it with: qcobrain --brain ${JSON.stringify(r.brain)}` : `${r.brain} is already a brain.`);
  },

  async mcp() {
    const brain = await ensureBrain();
    const { createApp } = await import("../app/index.js");
    const { serveStdio } = await import("../app/mcp/server.js");
    console.log = (...a) => console.error(...a); // stdout belongs to the protocol
    const app = await createApp({ brain });
    serveStdio(app);
  },

  async search() {
    const q = rest.join(" ");
    if (!q) die('Usage: qcobrain search "what you want to find"');
    const brain = await ensureBrain();
    const { Engine, formatResult } = await import("../app/brain/engine.js");
    const res = new Engine(brain).retrieve(q, { hops: +flags.hops || 2, budget: +flags.budget || 2000, trustFloor: flags.trust || "third-party" });
    console.log(flags.json ? JSON.stringify(res, null, 2) : formatResult(res));
  },
  citegate() { return commands.search(); },

  async verify() {
    const brain = await ensureBrain();
    const { BrainStore, Governed } = await import("../app/brain/governed.js");
    const store = new BrainStore(brain);
    const out = new Governed(store, { actor: { kind: "cli", name: "cli" } }).verify({ note: rest[0] });
    console.log(out);
    if (!rest[0] && store.stats().failing.length) process.exitCode = 1;
  },

  async ledger() {
    const brain = await ensureBrain();
    const L = await import("../app/brain/ledger.js");
    const sub = rest[0] || "audit";
    if (sub === "commit") { const e = L.commit(brain); console.log(`sealed ${Object.keys(e.sources).length} sources, root ${e.merkle_root}`); }
    else if (sub === "audit") { const a = L.audit(brain); console.log(JSON.stringify(a, null, 2)); if (!a.ok) process.exitCode = 1; }
    else die("Usage: qcobrain ledger commit|audit");
  },

  async automations() {
    await withApp(async (app) => {
      const items = app.automations.summary();
      if (!items.length) return console.log("No automations yet. Ask the app to make one, or add a file to loops/ or workflows/.");
      for (const a of items) console.log(`${a.enabled ? accent("on ") : dim("off")}  ${a.name.padEnd(28)} ${dim(a.kind.padEnd(9))} ${a.scheduleText || "trigger only"}${a.error ? `  ! ${a.error}` : ""}`);
    });
  },

  async run() {
    const name = rest[0];
    if (!name) die("Usage: qcobrain run <automation-name>");
    const { createApp } = await import("../app/index.js");
    const brain = await ensureBrain();
    const probe = await createApp({ brain });
    const app = needsServer(probe) ? await createApp({ brain, serve: true, ephemeral: true, port: 0 }) : probe;
    try {
      const run = app.automations.runNow(name, { trigger: "manual (terminal)" });
      console.log(dim(`running ${name} (${run.id})...`));
      await new Promise((resolve) => { const t = setInterval(() => { if (!app.automations.active.has(name)) { clearInterval(t); resolve(); } }, 500); });
      const r = app.runs.get(run.id);
      console.log(`\n${r.answer || r.error || ""}\n`);
      if (r.report?.length) console.log(dim(r.report.map((l) => "- " + l).join("\n")));
      console.log(dim(`status: ${r.status}`));
      if (!["done", "waiting"].includes(r.status)) process.exitCode = 1;
    } finally { await app.close(); }
  },

  async ask() {
    const q = rest.join(" ");
    if (!q) die('Usage: qcobrain ask "your question"');
    const { createApp } = await import("../app/index.js");
    const brain = await ensureBrain();
    const probe = await createApp({ brain });
    const app = needsServer(probe) ? await createApp({ brain, serve: true, ephemeral: true, port: 0 }) : probe;
    const { makeEngine, engineTraits } = await import("../app/providers/index.js");
    const { runAgent } = await import("../app/agent/agent.js");
    const { preflight } = await import("../app/agent/checks.js");
    const { buildSystem, turnContext } = await import("../app/agent/prompt.js");
    const { uuid } = await import("../app/util.js");
    try {
      const engine = makeEngine(app.cfg, app.paths);
      const provider = app.cfg.get("engine.provider");
      const system = buildSystem({ owner: app.cfg.get("owner"), brain, genui: false, compact: engineTraits(provider).local, toolPrefix: provider === "claude-account" ? "mcp__qcobrain__" : "" });
      const turnText = `${turnContext({ preflightText: preflight(app.store, q) })}\n\n---\n${app.cfg.get("owner") || "The owner"} wrote:\n${q}`;
      const ctrl = new AbortController();
      process.on("SIGINT", () => ctrl.abort());
      const r = await runAgent(app, {
        engine, system, history: [], turnText, cli: { sessionId: uuid() }, actor: { kind: "chat", name: "terminal" }, userTexts: [q],
        groups: ["brain", "web", "apps", "notify"], signal: ctrl.signal,
        onEvent: (ev) => {
          if (ev.type === "text") process.stdout.write(ev.delta);
          else if (ev.type === "tool_start") process.stderr.write(dim(`\n[${ev.name}] `));
          else if (ev.type === "tool_result") process.stderr.write(dim(ev.isError ? "failed\n" : "ok\n"));
          else if (ev.type === "notice") process.stderr.write(dim(`\n${ev.text}\n`));
          else if (ev.type === "report") process.stdout.write(dim(ev.text) + "\n");
        },
      });
      if (!r.report.length) process.stdout.write("\n");
    } catch (e) { die(`\n${e.message}`); }
    finally { await app.close(); }
  },

  async connect() {
    await withApp(async (app) => {
      const { clientSnippets } = await import("../app/connect.js");
      const s = clientSnippets(app);
      for (const c of s.clients) console.log(`\n${accent(c.name)}\n${dim(c.how)}\n${c.code}`);
      console.log(dim("\nThe app itself (qcobrain start) is the easiest way to connect a model: press Connect."));
    });
  },

  async doctor() {
    const ok = (b, s) => console.log(`${b ? accent("ok  ") : "!!  "} ${s}`);
    ok(true, `node ${process.versions.node}`);
    ok(true, `qcobrain ${VERSION} at ${APP_ROOT}`);
    ok(fs.existsSync(path.join(APP_ROOT, "node_modules", "@anthropic-ai", "sdk")) || fs.existsSync(path.join(APP_ROOT, "..", "@anthropic-ai", "sdk")), "dependencies installed (npm install)");
    ok(fs.existsSync(path.join(APP_ROOT, "ui", "vendor", "openui.js")), "the app's UI bundle is present");
    const b = resolveBrain(flags.brain);
    ok(isBrain(b), `brain: ${b}${isBrain(b) ? "" : " (not created yet: qcobrain init)"}`);
    if (!isBrain(b)) return;
    const { createApp } = await import("../app/index.js");
    const app = await createApp({ brain: b });
    const s = app.store.stats();
    ok(!s.failing.length, `${s.verified} of ${s.notes} notes verify${s.failing.length ? `; failing: ${s.failing.map((f) => f.id).join(", ")}` : ""}`);
    const { detectAll } = await import("../app/providers/index.js");
    const prov = app.cfg.get("engine.provider");
    const list = await detectAll(app.cfg);
    ok(!!prov, prov ? `model: ${list.find((x) => x.id === prov)?.label} ${app.cfg.get("engine.model") || ""}` : "no model connected (open the app and press Connect)");
    for (const p of list.filter((x) => x.group !== "api" || x.ready)) console.log(dim(`     ${p.label}: ${p.detail}`));
    ok(app.apps.enabled, app.apps.enabled ? "apps: Composio key set" : "apps: not connected (optional; add a Composio key on the Apps page)");
    const autos = app.automations.summary();
    ok(!autos.some((a) => a.error), `${autos.length} automation(s), ${autos.filter((a) => a.enabled).length} on${autos.some((a) => a.error) ? `; problems: ${autos.filter((a) => a.error).map((a) => `${a.name}: ${a.error}`).join("; ")}` : ""}`);
    const url = await runningServer(b);
    ok(true, url ? `app running at ${url}` : "app not running (qcobrain start)");
    await app.close();
  },

  async update() {
    const { runUpdate } = await import("../app/update.js");
    const r = await runUpdate({ check: flags.check, brain: isBrain(resolveBrain(flags.brain)) ? resolveBrain(flags.brain) : null });
    if (!r.ok) process.exitCode = 1;
  },

  version() { console.log(VERSION); },
  help() { console.log(HELP); },
};

if (!commands[cmd]) die(`Unknown command: ${cmd}\n\n${HELP}`);
try { await commands[cmd](); }
catch (e) { die(e?.message || String(e)); }
