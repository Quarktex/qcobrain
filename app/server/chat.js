// Chat: OpenUI's AgentInterface posts { threadId, messages } here and reads AG-UI events back
// over server-sent events. Threads are saved under .qcobrain/threads/ in two forms: the UI
// messages (what the sidebar reloads) and the engine's own native history (so thinking blocks,
// tool calls and prompt caching carry over exactly from turn to turn).
import fs from "node:fs";
import path from "node:path";
import { runAgent } from "../agent/agent.js";
import { preflight } from "../agent/checks.js";
import { buildSystem, turnContext } from "../agent/prompt.js";
import { makeEngine, engineTraits, CATALOG } from "../providers/index.js";
import { isoNow, newId, readJson, truncate, uuid, writeJson } from "../util.js";

// ---------------- thread store ----------------
export class Threads {
  constructor(dir) { this.dir = dir; fs.mkdirSync(dir, { recursive: true }); }
  file(id) { if (!/^[A-Za-z0-9_-]{1,80}$/.test(String(id))) throw Object.assign(new Error("bad thread id"), { status: 400 }); return path.join(this.dir, `${id}.json`); }
  get(id) { try { return readJson(this.file(id)); } catch { return null; } }
  save(t) { t.updatedAt = isoNow(); writeJson(this.file(t.id), t); return t; }
  create({ id, title, messages = [] } = {}) {
    const t = { id: id || newId("thr"), title: title || "New chat", createdAt: isoNow(), updatedAt: isoNow(), messages, native: null };
    return this.save(t);
  }
  list() {
    let files = [];
    try { files = fs.readdirSync(this.dir).filter((f) => f.endsWith(".json")); } catch { return []; }
    const out = [];
    for (const f of files) {
      const t = readJson(path.join(this.dir, f));
      if (t && t.id) out.push({ id: t.id, title: t.title, createdAt: t.createdAt, updatedAt: t.updatedAt || t.createdAt });
    }
    return out.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  }
  remove(id) { try { fs.rmSync(this.file(id), { force: true }); } catch { /* gone */ } }
}

export const pub = (t) => ({ id: t.id, title: t.title, createdAt: t.createdAt });

export function messageText(m) {
  if (!m) return "";
  if (typeof m.content === "string") return m.content;
  if (Array.isArray(m.content)) return m.content.map((p) => (typeof p === "string" ? p : p?.type === "text" ? p.text : "")).join("");
  return "";
}

export const titleFrom = (text) => {
  const t = String(text || "").replace(/\s+/g, " ").trim();
  return t ? (t.length > 60 ? t.slice(0, 57).trimEnd() + "..." : t) : "New chat";
};

/** UI history -> alternating plain turns (tool use summarised), starting with the owner. */
export function plainTurns(messages) {
  const out = [];
  const push = (role, text) => {
    if (!text.trim()) return;
    const last = out[out.length - 1];
    if (last && last.role === role) last.text += "\n\n" + text;
    else out.push({ role, text });
  };
  for (const m of messages) {
    if (m.role === "user") push("user", messageText(m));
    else if (m.role === "assistant") {
      const tools = (m.toolCalls || []).map((t) => t.function?.name).filter(Boolean);
      push("assistant", messageText(m) + (tools.length ? `\n[used tools: ${tools.join(", ")}]` : ""));
    }
  }
  while (out.length && out[0].role !== "user") out.shift();
  return out;
}

// ---------------- AG-UI encoder ----------------
export class AguiStream {
  constructor(res, { threadId, runId }) {
    this.res = res; this.threadId = threadId; this.runId = runId;
    this.msg = null; this.textOpen = false; this.afterResult = false;
    this.out = []; this.closed = false; this.calls = new Map();
  }
  send(ev) { if (!this.closed && !this.res.writableEnded) this.res.write(`data: ${JSON.stringify(ev)}\n\n`); }
  begin() { this.send({ type: "RUN_STARTED", threadId: this.threadId, runId: this.runId }); }
  closeText() { if (this.textOpen) { this.send({ type: "TEXT_MESSAGE_END", messageId: this.msg.id }); this.textOpen = false; } }
  newMsg() { this.closeText(); this.msg = { id: newId("msg"), role: "assistant", content: "", toolCalls: [] }; this.out.push(this.msg); this.afterResult = false; return this.msg; }
  turn() { if (this.msg && (this.msg.content || this.msg.toolCalls.length)) { this.closeText(); this.msg = null; } }
  text(delta) {
    if (!delta) return;
    if (!this.msg || this.msg.toolCalls.length || this.afterResult) this.newMsg();
    if (!this.textOpen) { this.send({ type: "TEXT_MESSAGE_START", messageId: this.msg.id, role: "assistant" }); this.textOpen = true; }
    this.msg.content += delta;
    this.send({ type: "TEXT_MESSAGE_CONTENT", messageId: this.msg.id, delta });
  }
  toolStart(id, name) {
    if (!this.msg || this.afterResult) this.newMsg();
    this.closeText();
    const tc = { id, type: "function", function: { name, arguments: "" } };
    this.msg.toolCalls.push(tc); this.calls.set(id, tc);
    this.send({ type: "TOOL_CALL_START", toolCallId: id, toolCallName: name, parentMessageId: this.msg.id });
  }
  toolArgs(id, delta) { const tc = this.calls.get(id); if (tc) tc.function.arguments += delta; this.send({ type: "TOOL_CALL_ARGS", toolCallId: id, delta }); }
  toolEnd(id) { this.send({ type: "TOOL_CALL_END", toolCallId: id }); }
  toolResult(id, content, isError) {
    if (!this.calls.has(id)) return;
    const tm = { id: newId("msg"), role: "tool", toolCallId: id, content: String(content), ...(isError ? { error: truncate(String(content), 300) } : {}) };
    this.out.push(tm); this.afterResult = true;
    this.send({ type: "TOOL_CALL_RESULT", messageId: tm.id, toolCallId: id, content: tm.content, role: "tool", ...(isError ? { isError: true } : {}) });
  }
  appendText(text) {
    if (this.msg && !this.afterResult && !this.msg.toolCalls.length && this.msg.content) {
      if (!this.textOpen) { this.send({ type: "TEXT_MESSAGE_START", messageId: this.msg.id, role: "assistant" }); this.textOpen = true; }
      this.msg.content += text;
      this.send({ type: "TEXT_MESSAGE_CONTENT", messageId: this.msg.id, delta: text });
    } else this.text(text.replace(/^\n+/, ""));
  }
  on(ev) {
    switch (ev.type) {
      case "message_start": this.turn(); break;
      case "text": this.text(ev.delta); break;
      case "notice": this.text(`_${ev.text}_\n\n`); break;
      case "tool_start": this.toolStart(ev.id, ev.name); break;
      case "tool_args": this.toolArgs(ev.id, ev.delta); break;
      case "tool_end": this.toolEnd(ev.id); break;
      case "tool_result": this.toolResult(ev.id, ev.content, ev.isError); break;
      case "report": this.appendText(ev.text); break;
      default: break;
    }
  }
  finish() {
    this.closeText();
    this.send({ type: "RUN_FINISHED", threadId: this.threadId, runId: this.runId });
    this.closed = true;
  }
  messages() { return this.out.filter((m) => m.role === "tool" || m.content || m.toolCalls?.length).map((m) => (m.role === "assistant" && !m.toolCalls.length ? { id: m.id, role: m.role, content: m.content } : m)); }
}

// ---------------- the chat turn ----------------
function genuiOn(app, provider) {
  const g = app.cfg.get("genui");
  if (g === true || g === "on") return true;
  if (g === false || g === "off") return false;
  return !engineTraits(provider).local;
}

const sameList = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

/** POST /api/chat */
export async function handleChat(app, req, res, body) {
  const threads = app.threads;
  const threadId = String(body.threadId || "") || newId("thr");
  const uiIn = Array.isArray(body.messages) ? body.messages : [];
  const lastUser = [...uiIn].reverse().find((m) => m.role === "user");
  const userText = messageText(lastUser).trim();
  let t = threads.get(threadId) || threads.create({ id: threadId, title: titleFrom(userText) });
  if (!t.title || t.title === "New chat") t.title = titleFrom(userText);

  res.writeHead(200, { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform", connection: "keep-alive", "x-accel-buffering": "no" });
  const runId = newId("run");
  const ag = new AguiStream(res, { threadId, runId });
  ag.begin();
  const ctrl = new AbortController();
  res.on("close", () => { if (!ag.closed) ctrl.abort(); });
  const ping = setInterval(() => { if (!res.writableEnded) res.write(": ping\n\n"); }, 20e3);
  app.activeChats.add(ctrl);

  try {
    if (!userText) { ag.text("Send a message to start."); return; }
    let engine;
    try { engine = makeEngine(app.cfg, app.paths); }
    catch (e) { ag.text(`**Connect a model first.** ${e.message}\n\nOpen **Connect** in the sidebar and press **Connect a model**: use your Claude account, your ChatGPT account, a local model, or your own API key.`); return; }

    const provider = app.cfg.get("engine.provider");
    const model = app.cfg.get("engine.model") || CATALOG[provider]?.defaultModel || "";
    const key = `${provider}|${model}`;
    const traits = engineTraits(provider);
    const userTurns = uiIn.filter((m) => m.role === "user").map(messageText);
    const prior = uiIn.slice(0, uiIn.lastIndexOf(lastUser));

    // Keep the engine's native history when the conversation continues unchanged; otherwise rebuild.
    let nat = t.native;
    const continues = nat && nat.key === key && sameList(nat.prints || [], userTurns.slice(0, -1));
    if (!continues) {
      const isClaude = provider === "claude-account";
      nat = {
        key, prints: [],
        system: buildSystem({ owner: app.cfg.get("owner"), brain: app.brain, genui: genuiOn(app, provider), compact: traits.local, toolPrefix: isClaude ? "mcp__qcobrain__" : "" }),
        history: engine.kind === "cli" ? null : engine.fromPlain(plainTurns(prior)),
        cli: null, transcript: plainTurns(prior),
      };
    }

    const approvals = app.approvals.takeUnreported(threadId);
    const head = turnContext({ preflightText: preflight(app.store, userText), approvals });
    const turnText = `${head}\n\n---\n${app.cfg.get("owner") || "The owner"} wrote:\n${userText}`;

    let cli = null, cliPrompt = turnText;
    if (engine.kind === "cli") {
      const transcript = nat.transcript?.length ? "Earlier in this conversation (for context):\n" + nat.transcript.map((x) => `${x.role === "user" ? "Owner" : "You"}: ${truncate(x.text, 4000)}`).join("\n\n").slice(-40000) + "\n\n=====\n\n" : "";
      if (provider === "claude-account") {
        if (nat.cli?.sessionId) cli = { resume: nat.cli.sessionId };
        else { cli = { sessionId: uuid() }; cliPrompt = transcript + turnText; }
      } else {
        const sofar = [...(nat.transcript || [])];
        cliPrompt = (sofar.length ? "Earlier in this conversation (for context):\n" + sofar.map((x) => `${x.role === "user" ? "Owner" : "You"}: ${truncate(x.text, 4000)}`).join("\n\n").slice(-40000) + "\n\n=====\n\n" : "") + turnText;
      }
    }

    const history = nat.history ? nat.history.slice() : [];
    const r = await runAgent(app, {
      engine, system: nat.system, history, turnText, cli, cliPrompt,
      actor: { kind: "chat", name: "chat" }, userTexts: userTurns, threadId,
      groups: ["brain", "web", "apps", "automations", "notify"],
      maxSteps: 30, maxOut: traits.local ? 6000 : 20000, signal: ctrl.signal,
      onEvent: (ev) => ag.on(ev),
    });

    nat.prints = userTurns;
    if (nat.history) nat.history = history;
    if (r.cliSessionId && provider === "claude-account") nat.cli = { sessionId: r.cliSessionId };
    nat.transcript = [...(nat.transcript || []), { role: "user", text: userText }, { role: "assistant", text: r.answer }];
    if (r.stop === "aborted") nat = null; // a cut-off turn can't be continued natively; rebuild next time
    t.native = nat;
    if (r.pendingApprovals.length) ag.appendText(`\n\n_${r.pendingApprovals.length} action(s) wait for your approval in the Inbox._`);
  } catch (e) {
    if (!ctrl.signal.aborted) ag.text(`\n\n**Something went wrong:** ${e?.message || e}`);
    t.native = null;
  } finally {
    clearInterval(ping);
    app.activeChats.delete(ctrl);
    ag.finish();
    if (!res.writableEnded) res.end();
    t.messages = [...uiIn, ...ag.messages()];
    threads.save(t);
  }
}
