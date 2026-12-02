// One agent turn for any engine. API engines (Anthropic SDK, OpenAI-compatible) run the tool loop
// here; CLI engines (Claude Code, Codex) run their own loop and reach the same tools through
// qcobrain's MCP endpoint with a one-run token. Either way the same Governed rules apply and the
// same postcheck runs on the answer.
import { Governed } from "../brain/governed.js";
import { postcheck, formatReport } from "./checks.js";
import { runTool, toolList } from "./tools.js";
import { token } from "../util.js";

export async function runAgent(app, o) {
  const actor = o.actor || { kind: "chat", name: "chat" };
  const observed = [];
  const gov = new Governed(app.store, { actor, owner: app.cfg.get("owner"), userTexts: o.userTexts || [], observed });
  const rt = {
    app, gov, actor, observed, threadId: o.threadId, runId: o.runId, signal: o.signal,
    groups: o.groups, autoApprove: o.autoApprove || [], maxOut: o.maxOut || 20000, pendingApprovals: [],
  };
  const out = { answer: "", report: [], flags: [], changes: [], usage: { in: 0, out: 0, cached: 0 }, stop: "end", steps: 0, pendingApprovals: rt.pendingApprovals, cliSessionId: null };
  const emit = (ev) => {
    if (ev.type === "text") out.answer += ev.delta;
    o.onEvent?.(ev);
  };
  const add = (u) => { if (!u) return; out.usage.in += u.in || 0; out.usage.out += u.out || 0; out.usage.cached += u.cached || 0; };

  const engine = o.engine;
  if (engine.kind === "cli") {
    const tok = token(18);
    app.mcpRuns.set(tok, rt);
    try {
      const r = await engine.run({
        system: o.system, prompt: o.cliPrompt ?? o.turnText, sessionId: o.cli?.sessionId, resume: o.cli?.resume,
        mcpUrl: `${app.baseUrl}/mcp/run/${tok}`, cwd: app.brain, signal: o.signal, onEvent: (ev) => {
          if (ev.type === "tool_start") out.steps++;
          emit(ev);
        },
      });
      add(r.usage);
      out.cliSessionId = r.sessionId || null;
      if (r.aborted) out.stop = "aborted";
    } finally {
      app.mcpRuns.delete(tok);
    }
  } else {
    const tools = toolList(o.groups);
    const history = o.history;
    history.push(engine.userMessage(o.turnText));
    const maxSteps = o.maxSteps || 24;
    let step = 0;
    for (; step < maxSteps; step++) {
      if (o.signal?.aborted) { out.stop = "aborted"; break; }
      const r = await engine.turn({ system: o.system, history, tools, signal: o.signal, onEvent: emit });
      add(r.usage);
      if (r.stop === "refusal") {
        out.stop = "refusal";
        emit({ type: "text", delta: `\n\nThe model declined to continue this request${r.refusal ? ` (${r.refusal})` : ""}. Try rephrasing, or switch models on the Connect page.` });
        break;
      }
      if (r.assistant) history.push(r.assistant);
      if (r.stop === "pause") continue;
      if (!r.toolCalls.length) { out.stop = r.stop; if (r.stop === "max_tokens") emit({ type: "text", delta: "\n\n(The answer hit the length limit and was cut off.)" }); break; }
      if (r.stop === "max_tokens") {
        history.push(...engine.toolResultsMessage(r.toolCalls.map((c) => ({ id: c.id, name: c.name, content: "not run: the tool input was cut off at the length limit", isError: true }))));
        emit({ type: "text", delta: "\n\n(The reply hit the length limit in the middle of a tool call, so the tool was not run.)" });
        out.stop = "max_tokens";
        break;
      }
      const results = [];
      for (const c of r.toolCalls) {
        let res;
        if (o.signal?.aborted) res = { content: "cancelled by the owner", isError: true };
        else if (c.error) res = { content: `error: ${c.error}. Call ${c.name} again with valid JSON arguments.`, isError: true };
        else res = await runTool(c.name, c.input, rt);
        out.steps++;
        emit({ type: "tool_result", id: c.id, name: c.name, content: res.content, isError: res.isError });
        results.push({ id: c.id, name: c.name, ...res });
      }
      history.push(...engine.toolResultsMessage(results));
      if (o.signal?.aborted) { out.stop = "aborted"; break; }
    }
    if (step >= maxSteps) { out.stop = "max_steps"; emit({ type: "text", delta: `\n\n(I stopped after ${maxSteps} steps. Ask me to continue if there is more to do.)` }); }
  }

  out.changes = gov.changes;
  if (o.check !== false) {
    const pc = postcheck(app.store, out.answer, gov.changes);
    out.report = pc.report;
    out.flags = pc.flags;
    if (pc.report.length && o.showReport !== false) o.onEvent?.({ type: "report", text: formatReport(pc.report) });
  }
  return out;
}
