import assert from "node:assert/strict";
import { test } from "node:test";
import { parseFrontmatter, parseYaml } from "../app/yaml.js";
import { nextCron, nextRun, normalizeSchedule, parseCron } from "../app/automations/cron.js";
import { pyJson, pyFind, normWs, checkSchema } from "../app/util.js";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { CodexEngine, CODEX_OFF } from "../app/providers/cli.js";

test("yaml: loop frontmatter", () => {
  const { data, body } = parseFrontmatter(`---
name: daily-digest
enabled: false
schedule: daily 08:00   # comment
max_steps: 12
tools: [brain, apps]
auto_approve: []
triggers:
  - watch: inbox/
  - webhook: true
  - event: source.captured
note: "quoted: with colon # not comment"
---
Body here.
`);
  assert.deepEqual(data, {
    name: "daily-digest", enabled: false, schedule: "daily 08:00", max_steps: 12, tools: ["brain", "apps"], auto_approve: [],
    triggers: [{ watch: "inbox/" }, { webhook: true }, { event: "source.captured" }], note: "quoted: with colon # not comment",
  });
  assert.equal(body, "Body here.\n");
});

test("yaml: workflow steps with block scalars and flow maps", () => {
  const v = parseYaml(`steps:
  - id: fetch
    app: GMAIL_FETCH_EMAILS
    args: { query: "label:news newer_than:1d", max_results: 10, unread: true }
  - id: summarize
    agent: |
      Capture each email.
        Keep indentation.

      Then write notes.
    tools: [brain]
  - id: tell
    notify: >
      Done for
      today.
list:
- a
- b: 1
  c: 2
empty:
n: -3
f: 1.5
s: '08:00'
t: 'it''s'
`);
  assert.deepEqual(v.steps[0], { id: "fetch", app: "GMAIL_FETCH_EMAILS", args: { query: "label:news newer_than:1d", max_results: 10, unread: true } });
  assert.equal(v.steps[1].agent, "Capture each email.\n  Keep indentation.\n\nThen write notes.\n");
  assert.equal(v.steps[2].notify, "Done for today.\n");
  assert.deepEqual(v.list, ["a", { b: 1, c: 2 }]);
  assert.equal(v.empty, null);
  assert.equal(v.n, -3);
  assert.equal(v.f, 1.5);
  assert.equal(v.s, "08:00");
  assert.equal(v.t, "it's");
});

test("cron: parse and next run", () => {
  const from = new Date(2026, 11, 2, 7, 59, 30); // Wed 2 Dec 2026 07:59:30 local
  assert.equal(nextCron("0 8 * * *", from).getTime(), new Date(2026, 11, 2, 8, 0).getTime());
  assert.equal(nextCron("*/15 * * * *", from).getTime(), new Date(2026, 11, 2, 8, 0).getTime());
  assert.equal(nextCron("30 9 * * 1-5", new Date(2026, 11, 4, 10, 0)).getTime(), new Date(2026, 11, 7, 9, 30).getTime()); // Fri -> Mon
  assert.equal(nextCron("0 0 1 * *", from).getTime(), new Date(2027, 0, 1, 0, 0).getTime());
  assert.equal(nextCron("0 12 * * 7", from).getDay(), 0); // 7 = Sunday
  assert.ok(parseCron("0 9 * * MON-FRI").dow.has(5));
  assert.deepEqual(normalizeSchedule("daily 8am"), { cron: "0 8 * * *" });
  assert.deepEqual(normalizeSchedule("weekdays 09:30"), { cron: "30 9 * * 1-5" });
  assert.deepEqual(normalizeSchedule("weekly mon 9:15"), { cron: "15 9 * * 1" });
  assert.deepEqual(normalizeSchedule("every 15m"), { everyMs: 900000 });
  assert.deepEqual(normalizeSchedule("@daily"), { cron: "0 0 * * *" });
  assert.throws(() => normalizeSchedule("every 10s"));
  assert.throws(() => normalizeSchedule("sometimes"));
  const last = new Date(2026, 11, 2, 7, 0);
  assert.equal(nextRun("every 2h", last, from).getTime(), new Date(2026, 11, 2, 9, 0).getTime());
});

test("python-compatible helpers", () => {
  assert.equal(pyJson({ b: "é", a: ["x", 1] }, true), '{"a": ["x", 1], "b": "\\u00e9"}');
  assert.equal(pyJson("😀"), '"\\ud83d\\ude00"');
  assert.equal(pyFind("😀abc", "abc"), 1);
  assert.equal(normWs("  a\u00a0 b\n\tc "), "a b c");
  assert.equal(checkSchema({ type: "object", required: ["q"], properties: { q: { type: "string" } } }, { q: 1 }), "input.q should be string, got integer");
  assert.equal(checkSchema({ type: "object", required: ["q"] }, {}), 'input needs the field "q"');
});

test("codex: runs apart from the user's Codex setup, with qcobrain's instructions on stdin", { skip: process.platform === "win32" }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "qco-codex-"));
  // A stand-in Codex CLI that answers, as Codex JSON events, with exactly what it was given.
  fs.writeFileSync(path.join(dir, "codex"), `#!/usr/bin/env node
let input = "";
process.stdin.on("data", (d) => (input += d));
process.stdin.on("end", () => {
  const out = (o) => console.log(JSON.stringify(o));
  if (input.includes("FAIL")) {
    out({ type: "turn.failed", error: { message: JSON.stringify({ type: "error", status: 400, error: { message: "The model is not supported." } }) } });
    process.exit(1);
  }
  out({ type: "item.started", item: { id: "t1", type: "mcp_tool_call", server: "qcobrain", tool: "brain_search", arguments: { query: "x" } } });
  out({ type: "item.completed", item: { id: "t1", type: "mcp_tool_call", server: "qcobrain", tool: "brain_search", status: "completed", result: { content: [{ type: "text", text: "VERIFIED NOTES (0)" }] } } });
  out({ type: "item.completed", item: { id: "m1", type: "agent_message", text: JSON.stringify({ args: process.argv.slice(2), input }) } });
  out({ type: "turn.completed", usage: { input_tokens: 10, cached_input_tokens: 2, output_tokens: 3 } });
});
`, { mode: 0o755 });
  const oldPath = process.env.PATH;
  process.env.PATH = dir + path.delimiter + oldPath;
  try {
    const events = [];
    const r = await new CodexEngine({}).run({ system: "SYSTEM RULES", prompt: "the question", mcpUrl: "http://127.0.0.1:4747/mcp/run/tok", cwd: dir, onEvent: (e) => events.push(e) });
    const { args, input } = JSON.parse(r.text);
    assert.ok(input.includes("SYSTEM RULES") && input.indexOf("SYSTEM RULES") < input.indexOf("the question"), "qcobrain's instructions lead the prompt");
    for (const flag of ["--json", "--ignore-user-config", "--ignore-rules", "--ephemeral"]) assert.ok(args.includes(flag), flag);
    assert.equal(args[args.indexOf("--sandbox") + 1], "read-only");
    for (const f of CODEX_OFF) assert.ok(args.includes(`features.${f}=false`), f);
    assert.ok(CODEX_OFF.includes("shell_tool") && !CODEX_OFF.includes("code_mode_host"), "no shell; code mode stays, since Codex runs tool calls through it");
    assert.ok(args.includes('mcp_servers.qcobrain.url="http://127.0.0.1:4747/mcp/run/tok"'));
    assert.ok(args.includes('mcp_servers.qcobrain.default_tools_approval_mode="approve"'));
    assert.equal(args.at(-1), "-");
    assert.deepEqual(events.filter((e) => e.type.startsWith("tool_")).map((e) => e.type), ["tool_start", "tool_args", "tool_end", "tool_result"]);
    assert.deepEqual(r.usage, { in: 10, out: 3, cached: 2 });
    await assert.rejects(new CodexEngine({}).run({ system: "", prompt: "FAIL", mcpUrl: "http://x/mcp/run/t", cwd: dir, onEvent: () => {} }), /^Error: Codex: The model is not supported\.$/);
  } finally {
    process.env.PATH = oldPath;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
