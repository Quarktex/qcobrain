// End-to-end tests for the v0.3 app: brain rules, capture provenance, automations, MCP, the
// HTTP API, and a full chat turn against a fake OpenAI-compatible model server.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { initBrain, syncContract } from "../app/scaffold.js";
import { createApp } from "../app/index.js";
import { Governed, GuardError } from "../app/brain/governed.js";
import { classifySlug } from "../app/apps/composio.js";
import { AguiStream, plainTurns } from "../app/server/chat.js";
import { render, renderDeep, evalCondition, parseAutomation } from "../app/automations/index.js";
import { nextRun, describeSchedule } from "../app/automations/cron.js";
import { handleRpc, clientRuntime } from "../app/mcp/server.js";
import { postcheck } from "../app/agent/checks.js";
import { fileSha12 } from "../app/brain/engine.js";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "qcobrain-test-"));
const brain = path.join(tmp, "brain");
let app, fake, fakeUrl;
const fakeLog = [];

// A fake OpenAI-compatible server: first call asks for brain_search, the next answers in text.
function startFake() {
  return new Promise((resolve) => {
    fake = http.createServer(async (req, res) => {
      let body = "";
      for await (const c of req) body += c;
      if (req.url.endsWith("/models")) { res.writeHead(200, { "content-type": "application/json" }); return res.end(JSON.stringify({ data: [{ id: "fake-1" }] })); }
      const j = JSON.parse(body);
      fakeLog.push(j);
      const last = j.messages[j.messages.length - 1];
      res.writeHead(200, { "content-type": "text/event-stream" });
      const send = (o) => res.write(`data: ${JSON.stringify(o)}\n\n`);
      if (last.role !== "tool") {
        send({ choices: [{ index: 0, delta: { role: "assistant", content: "Let me check. " } }] });
        send({ choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id: "call_1", type: "function", function: { name: "brain_search", arguments: "" } }] } }] });
        send({ choices: [{ index: 0, delta: { tool_calls: [{ index: 0, function: { arguments: "{\"query\": \"Acme founded\"}" } }] } }] });
        send({ choices: [{ index: 0, delta: {}, finish_reason: "tool_calls" }] });
      } else {
        send({ choices: [{ index: 0, delta: { content: "Acme Robotics was founded in 2021 [EXAMPLE-2026-01-02-acme-founded]." } }] });
        send({ choices: [{ index: 0, delta: {}, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 5 } });
      }
      res.end("data: [DONE]\n\n");
    });
    fake.listen(0, "127.0.0.1", () => { fakeUrl = `http://127.0.0.1:${fake.address().port}/v1`; resolve(); });
  });
}

before(async () => {
  const r = initBrain(brain);
  assert.equal(r.created, true);
  await startFake();
  app = await createApp({ brain, serve: true, ephemeral: true, port: 0 });
});
after(async () => { await app?.close(); fake?.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

const gov = (actor = { kind: "chat", name: "chat" }, extra = {}) => new Governed(app.store, { actor, owner: "Tester", userTexts: [], observed: [], ...extra });

test("init: a new brain has the scaffold, a manifest, and verifying example notes", () => {
  assert.ok(fs.existsSync(path.join(brain, "AGENTS.md")));
  assert.ok(fs.existsSync(path.join(brain, "loops", "daily-brief.md")));
  assert.ok(fs.existsSync(path.join(brain, ".qcobrain", "manifest.json")));
  assert.ok(!fs.existsSync(path.join(brain, "app")), "program code stays out of the brain");
  const s = app.store.stats();
  assert.ok(s.verified >= 4, `verified ${s.verified}`);
});

test("update rules: unchanged contract files update, edited ones are kept with a .qcobrain-new copy", () => {
  const man = path.join(brain, ".qcobrain", "manifest.json");
  const m = JSON.parse(fs.readFileSync(man, "utf8"));
  m.version = "0.0.1";
  fs.writeFileSync(man, JSON.stringify(m));
  fs.appendFileSync(path.join(brain, "AGENTS.md"), "\nmy own rule\n");
  const r = syncContract(brain);
  assert.ok(r.kept.includes("AGENTS.md"));
  assert.ok(fs.readFileSync(path.join(brain, "AGENTS.md"), "utf8").includes("my own rule"));
  assert.ok(fs.existsSync(path.join(brain, "AGENTS.md.qcobrain-new")));
  assert.ok(!r.updated.includes("AGENTS.md"));
});

test("brain rules: paths, dot-folders, program code, overwrite-after-read, sources", () => {
  const g = gov();
  assert.throws(() => g.read({ path: "../etc/passwd" }), GuardError);
  assert.throws(() => g.read({ path: ".qcobrain/secrets.json" }), GuardError);
  assert.throws(() => g.write({ path: "app/x.js", content: "x" }), GuardError);
  assert.throws(() => g.write({ path: "context/state.md", content: "wiped" }), /read context\/state.md before overwriting/);
  g.read({ path: "context/state.md" });
  assert.match(g.write({ path: "context/state.md", content: "# state\n" }), /^ok/);
  assert.throws(() => g.write({ path: "sources/new.md", content: "x" }), /sources only enter through brain_capture/);
  g.read({ path: "sources/_sources.md" });
  assert.throws(() => g.write({ path: "sources/_sources.md", content: "| a |\n" }), /registry only grows/);
});

test("brain rules: automations stay in their zone and can't touch owner notes or automations", () => {
  const a = gov({ kind: "automation", name: "t", writes: "inbox" });
  assert.throws(() => a.write({ path: "wiki/x.md", content: "x" }), /only write in inbox/);
  assert.match(a.write({ path: "inbox/draft.md", content: "a draft" }), /^ok/);
  const n = gov({ kind: "automation", name: "t", writes: "notes" });
  n.read({ path: "wiki/EXAMPLE-2026-01-02-acme-founded.md" });
  assert.throws(() => n.replace({ path: "wiki/EXAMPLE-2026-01-02-acme-founded.md", old: "2021", new: "2020" }), /written by the owner/);
  assert.throws(() => n.write({ path: "loops/evil.md", content: "---\nenabled: false\n---\nx" }), GuardError);
  assert.throws(() => gov().write({ path: "loops/x.md", content: "---\nname: x\nenabled: true\n---\nGo." }), /switched off/);
  assert.match(gov().write({ path: "loops/x.md", content: "---\nname: x\nenabled: false\n---\nGo." }), /^ok/);
  fs.rmSync(path.join(brain, "loops", "x.md"));
});

test("capture: only text that was really seen becomes a source, and a note citing it verifies", () => {
  const said = "We decided to price the pro plan at 49 dollars a month.";
  const g = gov({ kind: "chat", name: "chat" }, { userTexts: [`ok so ${said} please remember`] });
  assert.throws(() => g.capture({ kind: "self", text: "We decided to price it at 99 dollars." }), /owner's own words/);
  assert.throws(() => g.capture({ kind: "web", text: "anything", url: "https://example.com" }), /web_fetch result/);
  const out = g.capture({ kind: "self", text: said, title: "pro plan price" });
  const key = /source key (\S+)/.exec(out)[1];
  const hash = /hash ([0-9a-f]{12})/.exec(out)[1];
  const rel = /stored at (\S+?)[,)]/.exec(out)[1];
  assert.equal(fileSha12(path.join(brain, rel)), hash);
  assert.match(fs.readFileSync(path.join(brain, "sources", "_sources.md"), "utf8"), new RegExp(`\\| ${key} \\| ${rel} \\| ${hash} \\| self / Tester`));
  const note = `---\nid: 2026-12-02-pro-plan-price\ntitle: The pro plan costs 49 dollars a month\ntype: decision\nstatus: active\norigin: agent-generated\npinned: false\n---\nPricing decision.\n\n\`\`\`src\nsource: ${key}\nanchor: ""\nquote: "price the pro plan at 49 dollars a month"\nhash: ${hash}\ncaptured_on: 2026-12-02\n\`\`\`\n`;
  assert.match(g.write({ path: "wiki/2026-12-02-pro-plan-price.md", content: note }), /citation verified/);
  const bad = note.replace("49 dollars a month\"", "59 dollars a month\"").replace("2026-12-02-pro-plan-price", "2026-12-02-bad");
  assert.match(g.write({ path: "wiki/2026-12-02-bad.md", content: bad }), /BUT its citation does not verify/);
  const auto = gov({ kind: "automation", name: "t", writes: "notes" });
  assert.throws(() => auto.write({ path: "wiki/2026-12-02-bad2.md", content: bad.replace("2026-12-02-bad", "2026-12-02-bad2") }), /note not saved/);
  assert.ok(!fs.existsSync(path.join(brain, "wiki", "2026-12-02-bad2.md")), "the failed automation write was rolled back");
  fs.rmSync(path.join(brain, "wiki", "2026-12-02-bad.md"));
  const pc = postcheck(app.store, "Per [2026-12-02-pro-plan-price] it is 49.", g.changes);
  assert.ok(pc.report.some((l) => l.startsWith("ok: cites 2026-12-02-pro-plan-price")));
  assert.ok(postcheck(app.store, "I have successfully saved that.", []).flags.includes("false-claim"));
});

test("setup snippets name node by its PATH entry, not the versioned file", async () => {
  const { stableNodePath } = await import("../app/connect.js");
  const real = path.join(tmp, "cellar", "node", "9.9.9", "bin");
  const linkDir = path.join(tmp, "stable-bin");
  fs.mkdirSync(real, { recursive: true }); fs.mkdirSync(linkDir, { recursive: true });
  const exe = path.join(real, "node");
  fs.writeFileSync(exe, "");
  try { fs.symlinkSync(exe, path.join(linkDir, "node")); } catch { return; } // no symlinks (Windows without rights)
  assert.equal(stableNodePath(exe, [path.join(tmp, "nowhere"), linkDir].join(path.delimiter)), path.join(linkDir, "node"));
  assert.equal(stableNodePath(exe, ""), exe);
});

test("schedules read as plain words", () => {
  assert.equal(describeSchedule("weekdays 08:00"), "weekdays at 08:00");
  assert.equal(describeSchedule("weekly mon 09:00"), "every Monday at 09:00");
  assert.equal(describeSchedule("daily 7:30"), "every day at 07:30");
  assert.equal(describeSchedule("monthly 1st 10:00"), "monthly on day 1 at 10:00");
  assert.equal(describeSchedule("every 30m"), "every 30 minutes");
  assert.equal(describeSchedule("every 1h"), "every hour");
  assert.equal(describeSchedule("*/15 9-17 * * 1-5"), "cron */15 9-17 * * 1-5");
});

test("checks: a claimed change is flagged, a past description is not", () => {
  const flagged = (t) => postcheck(app.store, t, []).flags.includes("false-claim");
  assert.equal(flagged("The source hasn't changed since it was captured."), false);
  assert.equal(flagged("It was captured on 2026-01-01."), false);
  assert.equal(flagged("Should I save this for you?"), false);
  assert.equal(flagged("I saved your words as a source."), true);
  assert.equal(flagged("The note has been saved to wiki/."), true);
  const lines = postcheck(app.store, "Earlier it was 12 [EXAMPLE-2026-01-02-acme-markets].", []).report;
  assert.ok(lines.some((l) => l.startsWith("ok: cites EXAMPLE-2026-01-02-acme-markets") && l.includes("superseded by EXAMPLE-2026-03-01-acme-markets")), lines.join("\n"));
});

test("apps: the app list pages 50 at a time, connected apps first", async () => {
  const seen = [];
  const all = Array.from({ length: 130 }, (_, i) => ({ slug: i === 3 ? "composio" : `app${i}`, name: `App ${i}`, is_no_auth: false, meta: { logo: "", description: "" }, connected_account: i === 7 ? { id: "ca_1", status: "ACTIVE" } : null }));
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, "http://x");
    seen.push(u.pathname + u.search);
    res.setHeader("content-type", "application/json");
    if (req.method === "POST" && u.pathname === "/tool_router/session") return res.end(JSON.stringify({ session_id: "s1" }));
    const limit = +u.searchParams.get("limit");
    if (limit > 50) { res.statusCode = 400; return res.end(JSON.stringify({ error: { message: "Validation error while processing request" } })); }
    const pool = u.searchParams.get("is_connected") === "true" ? all.filter((t) => t.connected_account) : all;
    const start = +(u.searchParams.get("cursor") || 0);
    const page = pool.slice(start, start + limit);
    res.end(JSON.stringify({ items: page, total_items: pool.length, next_cursor: start + limit < pool.length ? String(start + limit) : null }));
  });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  process.env.QCOBRAIN_COMPOSIO_URL = `http://127.0.0.1:${srv.address().port}`;
  try {
    const { Composio } = await import("../app/apps/composio.js");
    const c = new Composio({ secret: () => "test-key", get: () => "qcobrain-test", set: () => {} });
    const r = await c.toolkits({ limit: 120 });
    assert.equal(r.total, 130);
    assert.equal(r.items.length, 119, "120 fetched, the composio helper left out");
    assert.ok(!r.items.some((t) => t.slug === "composio"));
    assert.ok(seen.filter((x) => x.includes("/toolkits")).every((x) => +new URL("http://x" + x).searchParams.get("limit") <= 50));
    const mine = await c.toolkits({ connectedOnly: true, limit: 200 });
    assert.deepEqual(mine.items.map((t) => [t.slug, t.connected]), [["app7", true]]);
  } finally {
    delete process.env.QCOBRAIN_COMPOSIO_URL;
    srv.close();
  }
});

test("apps: read verbs run, anything else asks first", () => {
  assert.equal(classifySlug("GMAIL_FETCH_EMAILS"), "read");
  assert.equal(classifySlug("SLACK_LIST_ALL_CHANNELS"), "read");
  assert.equal(classifySlug("GMAIL_SEND_EMAIL"), "write");
  assert.equal(classifySlug("GITHUB_CREATE_AN_ISSUE"), "write");
  assert.equal(classifySlug("NOTION_FROBNICATE"), "write");
});

test("AG-UI encoder: text, tool call, result, text, report; persisted canonical messages", () => {
  const chunks = [];
  const res = { writableEnded: false, write: (s) => chunks.push(s) };
  const ag = new AguiStream(res, { threadId: "t1", runId: "r1" });
  ag.begin();
  for (const ev of [{ type: "message_start" }, { type: "text", delta: "Checking." }, { type: "tool_start", id: "c1", name: "brain_search" }, { type: "tool_args", id: "c1", delta: "{\"query\":\"x\"}" }, { type: "tool_end", id: "c1" }, { type: "tool_result", id: "c1", content: "found", isError: false }, { type: "message_start" }, { type: "text", delta: "Answer." }, { type: "report", text: "\n\n---\nChecked" }]) ag.on(ev);
  ag.finish();
  const evs = chunks.map((c) => JSON.parse(c.slice(6)));
  assert.deepEqual(evs.map((e) => e.type), ["RUN_STARTED", "TEXT_MESSAGE_START", "TEXT_MESSAGE_CONTENT", "TEXT_MESSAGE_END", "TOOL_CALL_START", "TOOL_CALL_ARGS", "TOOL_CALL_END", "TOOL_CALL_RESULT", "TEXT_MESSAGE_START", "TEXT_MESSAGE_CONTENT", "TEXT_MESSAGE_CONTENT", "TEXT_MESSAGE_END", "RUN_FINISHED"]);
  const msgs = ag.messages();
  assert.equal(msgs.length, 3);
  assert.equal(msgs[0].toolCalls[0].function.arguments, "{\"query\":\"x\"}");
  assert.equal(msgs[1].role, "tool");
  assert.equal(msgs[1].toolCallId, "c1");
  assert.equal(msgs[2].content, "Answer.\n\n---\nChecked");
  assert.deepEqual(plainTurns([{ role: "assistant", content: "hi" }, { role: "user", content: "a" }, { role: "user", content: "b" }, ...msgs]).map((t) => t.role), ["user", "assistant"]);
});

test("workflows: encoded blobs do not eat the prompt budget", () => {
  const blob = "QUJD".repeat(300);
  const ctx = { steps: { mail: { output: { messages: [{ subject: "Invoice due 12 Dec", messageText: "Please pay 4,000 by Friday.", payload: { parts: [{ body: { data: blob } }] } }] } } } };
  const text = render("Emails: {{mail.output}}", ctx);
  assert.match(text, /Please pay 4,000 by Friday\./);
  assert.match(text, /\[encoded data, 1200 chars\]/);
  assert.ok(!text.includes(blob));
  assert.equal(render("{{mail.output}}", ctx).messages[0].payload.parts[0].body.data, blob, "whole-value args keep the data");
});

test("workflows: templating and conditions", () => {
  const ctx = { trigger: { who: "ana" }, steps: { mail: { output: { items: [{ subject: "Hi" }] } }, sum: { output: "URGENT: call back" } } };
  assert.equal(render("from {{trigger.who}}", ctx), "from ana");
  assert.deepEqual(render("{{mail.output}}", ctx), { items: [{ subject: "Hi" }] });
  assert.equal(render("{{mail.output.items.0.subject}}!", ctx), "Hi!");
  assert.deepEqual(renderDeep({ a: ["{{trigger.who}}"] }, ctx), { a: ["ana"] });
  assert.equal(evalCondition("{{sum.output}} contains urgent", ctx), true);
  assert.equal(evalCondition("{{sum.output}} not contains urgent", ctx), false);
  assert.equal(evalCondition("{{nothing.output}} is empty", ctx), true);
  assert.equal(evalCondition("3 > 2", ctx), true);
});

test("schedules: anchored next runs", () => {
  const anchor = new Date(2026, 11, 2, 7, 30);
  assert.equal(nextRun("every 15m", null, anchor).getTime(), anchor.getTime() + 60e3);
  assert.equal(nextRun("daily 08:00", null, anchor).getTime(), new Date(2026, 11, 2, 8, 0).getTime());
  assert.equal(nextRun("daily 08:00", new Date(2026, 11, 2, 8, 0, 5), anchor).getTime(), new Date(2026, 11, 3, 8, 0).getTime());
});

test("automation files parse, and bad ones explain themselves", () => {
  const ok = parseAutomation(path.join(brain, "loops", "daily-brief.md"), "loop");
  assert.equal(ok.error, null);
  assert.equal(ok.enabled, false);
  assert.deepEqual(ok.schedule, { cron: "0 8 * * 1-5" });
  const wf = parseAutomation(path.join(brain, "workflows", "email-digest.md"), "workflow");
  assert.equal(wf.error, null);
  assert.equal(wf.steps.length, 4);
  fs.writeFileSync(path.join(tmp, "bad.md"), "---\nname: bad\nschedule: sometimes\n---\nDo it.");
  assert.match(parseAutomation(path.join(tmp, "bad.md"), "loop").error, /schedule/);
});

test("MCP: initialize, list and call tools", async () => {
  const s = { id: null, owner: "Tester", rt: clientRuntime(app) };
  const init = await handleRpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", clientInfo: { name: "test" } } }, s);
  assert.equal(init.result.protocolVersion, "2025-06-18");
  assert.equal(await handleRpc({ jsonrpc: "2.0", method: "notifications/initialized" }, s), null);
  const list = await handleRpc({ jsonrpc: "2.0", id: 2, method: "tools/list" }, s);
  assert.ok(list.result.tools.some((t) => t.name === "brain_search" && t.inputSchema.type === "object"));
  const call = await handleRpc({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "brain_search", arguments: { query: "Acme founded" } } }, s);
  assert.match(call.result.content[0].text, /EXAMPLE-2026-01-02-acme-founded/);
  const bad = await handleRpc({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "brain_search", arguments: { query: 5 } } }, s);
  assert.equal(bad.result.isError, true);
});

// ---------------- over HTTP ----------------
const req = (p, { method = "GET", body, headers = {} } = {}) => fetch(app.baseUrl + p, { method, headers: { ...(body ? { "content-type": "application/json" } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
const H = { "x-qcobrain": "1" };

async function readSse(res) {
  const text = await res.text();
  return text.split("\n\n").filter((c) => c.startsWith("data: ")).map((c) => JSON.parse(c.slice(6)));
}

test("http: security checks", async () => {
  assert.equal((await req("/api/status")).status, 200);
  assert.equal((await req("/api/settings", { method: "POST", body: { owner: "x" } })).status, 403, "writes need x-qcobrain");
  assert.equal((await req("/api/status", { headers: { origin: "https://evil.example" } })).status, 403);
  // Raw requests: fetch() sets its own sec-fetch-mode and would hide what a browser sends.
  const raw = (p, headers) => new Promise((resolve, reject) => {
    const r = http.get({ host: "127.0.0.1", port: app.port, path: p, headers }, (res) => { res.resume(); resolve(res.statusCode); });
    r.on("error", reject);
  });
  assert.equal(await raw("/api/status", { host: "evil.example:80" }), 403, "foreign Host header is refused");
  const nav = { "sec-fetch-site": "cross-site", "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" };
  assert.equal(await raw("/", nav), 200, "a link from another site opens the app");
  assert.equal(await raw("/apps/connected", nav), 200, "the Composio redirect lands");
  assert.equal(await raw("/api/status", { "sec-fetch-site": "cross-site", "sec-fetch-mode": "no-cors" }), 403, "API reads from another site are refused");
  assert.equal(await raw("/api/status", nav), 403, "even as a navigation");
  assert.equal((await req("/mcp/notthetokenatallxyz", { method: "POST", body: {} })).status, 404);
  assert.equal((await req("/hooks/daily-brief?token=wrong", { method: "POST", body: {} })).status, 403);
});

test("http: chat without a model explains how to connect", async () => {
  const res = await req("/api/chat", { method: "POST", headers: H, body: { threadId: "thr_nomodel", messages: [{ id: "u1", role: "user", content: "hello" }] } });
  const evs = await readSse(res);
  assert.equal(evs[0].type, "RUN_STARTED");
  assert.match(evs.filter((e) => e.type === "TEXT_MESSAGE_CONTENT").map((e) => e.delta).join(""), /Connect a model first/);
  assert.equal(evs[evs.length - 1].type, "RUN_FINISHED");
});

test("http: connect a model, then a full chat turn with a tool call, persisted for reload", async () => {
  const models = await (await req("/api/connect/models", { method: "POST", headers: H, body: { provider: "custom", baseUrl: fakeUrl } })).json();
  assert.deepEqual(models.models, ["fake-1"]);
  const saved = await (await req("/api/connect/save", { method: "POST", headers: H, body: { provider: "custom", baseUrl: fakeUrl, model: "fake-1" } })).json();
  assert.equal(saved.ok, true);
  const t = await (await req("/api/threads/create", { method: "POST", headers: H, body: { messages: [{ id: "u1", role: "user", content: "When was Acme founded?" }] } })).json();
  const res = await req("/api/chat", { method: "POST", headers: H, body: { threadId: t.id, messages: [{ id: "u1", role: "user", content: "When was Acme founded?" }] } });
  const evs = await readSse(res);
  const types = evs.map((e) => e.type);
  assert.ok(types.includes("TOOL_CALL_START") && types.includes("TOOL_CALL_RESULT"), types.join(","));
  const result = evs.find((e) => e.type === "TOOL_CALL_RESULT");
  assert.match(result.content, /VERIFIED NOTES/);
  const text = evs.filter((e) => e.type === "TEXT_MESSAGE_CONTENT").map((e) => e.delta).join("");
  assert.match(text, /founded in 2021/);
  assert.match(text, /Checked by qcobrain/);
  assert.match(text, /ok: cites EXAMPLE-2026-01-02-acme-founded/);
  const first = fakeLog[fakeLog.length - 2];
  assert.match(first.messages[0].content, /provenance or silence/i, "system prompt sent");
  assert.match(first.messages[1].content, /CITEGATE ran on this message/, "preflight in the user turn");
  const stored = await (await req(`/api/threads/get/${t.id}`)).json();
  assert.deepEqual(stored.map((m) => m.role), ["user", "assistant", "tool", "assistant"]);
  const list = await (await req("/api/threads/get")).json();
  assert.ok(list.threads.some((x) => x.id === t.id));
  // second turn continues the native history
  const res2 = await req("/api/chat", { method: "POST", headers: H, body: { threadId: t.id, messages: [...stored, { id: "u2", role: "user", content: "And who said so?" }] } });
  await readSse(res2);
  const second = fakeLog[fakeLog.length - 2];
  assert.ok(second.messages.some((m) => m.role === "tool"), "earlier tool results carried over natively");
  assert.equal((await req(`/api/threads/delete/${t.id}`, { method: "DELETE", headers: H })).status, 200);
});

test("http: MCP endpoint with the brain token", async () => {
  const url = `/mcp/${app.cfg.internalToken("mcpToken")}`;
  const init = await (await req(url, { method: "POST", body: { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26" } } })).json();
  assert.equal(init.result.serverInfo.name, "qcobrain");
  const list = await (await req(url, { method: "POST", body: { jsonrpc: "2.0", id: 2, method: "tools/list" } })).json();
  assert.ok(list.result.tools.length >= 15);
});

async function waitRun(name) {
  for (let i = 0; i < 100 && app.automations.active.has(name); i++) await new Promise((r) => setTimeout(r, 100));
  return app.runs.list({ limit: 1, name })[0];
}

test("automations: create, switch on, run a loop end to end", async () => {
  const c = await (await req("/api/automations/create", { method: "POST", headers: H, body: { name: "test-loop", prompt: "Find out when Acme was founded.", tools: ["brain", "notify"], writes: "inbox" } })).json();
  assert.equal(c.ok, true);
  assert.equal((await (await req("/api/automations/test-loop/enable", { method: "POST", headers: H, body: { enabled: true } })).json()).ok, true);
  assert.match(fs.readFileSync(path.join(brain, "loops", "test-loop.md"), "utf8"), /^enabled: true$/m);
  const r = await (await req("/api/automations/test-loop/run", { method: "POST", headers: H, body: {} })).json();
  assert.ok(r.run);
  const run = await waitRun("test-loop");
  assert.equal(run.status, "done");
  const full = await (await req(`/api/runs/${run.id}`)).json();
  assert.ok(full.events.some((e) => e.type === "tool" && e.name === "brain_search" && /VERIFIED/.test(e.result)));
});

test("workflows: tool, condition and notify steps; app writes wait for approval and resume", async () => {
  fs.writeFileSync(path.join(brain, "workflows", "wf-test.md"), `---\nname: wf-test\nenabled: true\nsteps:\n  - id: find\n    tool: brain_search\n    args:\n      query: "Acme founded"\n  - if: "{{find.output}} contains 2021"\n  - id: send\n    app: SLACK_SEND_MESSAGE\n    args:\n      text: "{{find.output}}"\n  - notify: "sent: {{send.output.ok}}"\n    title: wf-test done\n---\n`);
  const calls = [];
  const realApps = app.apps;
  app.apps = { enabled: true, execute: async (slug, args) => { calls.push([slug, args]); return { successful: true, data: { ok: "yes" } }; } };
  try {
    app.automations.runNow("wf-test");
    let run = await waitRun("wf-test");
    assert.equal(run.status, "waiting");
    assert.equal(calls.length, 0, "nothing sent before approval");
    const ap = app.approvals.list("pending").find((a) => a.runId === run.id);
    assert.equal(ap.tool_slug, "SLACK_SEND_MESSAGE");
    await app.decideApproval(ap.id, "approve");
    for (let i = 0; i < 50 && app.runs.get(run.id).status !== "done"; i++) await new Promise((r) => setTimeout(r, 100));
    run = app.runs.get(run.id);
    assert.equal(run.status, "done");
    assert.equal(calls.length, 1);
    assert.match(calls[0][1].text, /VERIFIED NOTES/);
    assert.ok(app.notifications.list().some((n) => n.title === "wf-test done" && n.message === "sent: yes"));
  } finally { app.apps = realApps; }
});
