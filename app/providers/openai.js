// Any OpenAI-compatible Chat Completions endpoint: OpenAI, Gemini, OpenRouter, Groq, xAI, Mistral,
// DeepSeek, Together, a custom base URL, and local servers (Ollama, LM Studio). Streams text and
// tool calls. If a model can't do native tool calls, qcobrain switches it to a plain-text tool
// protocol (```tool blocks and a FINAL: line) so small local models still work.

const textModeModels = new Set(); // model ids known to lack native tool calling

export class OpenAICompatProvider {
  constructor({ baseUrl, apiKey, model, label = "OpenAI-compatible", local = false, extraHeaders = {} }) {
    this.baseUrl = String(baseUrl).replace(/\/+$/, "");
    this.apiKey = apiKey;
    this.model = model;
    this.label = label;
    this.local = local;
    this.extraHeaders = extraHeaders;
    this.kind = "api";
  }

  get textMode() { return textModeModels.has(`${this.baseUrl}|${this.model}`); }

  userMessage(text) { return { role: "user", content: text }; }
  toolResultsMessage(results) {
    if (this.textMode) return [{ role: "user", content: results.map((r) => `TOOL RESULT (${r.name}):\n${r.content}`).join("\n\n") }];
    return results.map((r) => ({ role: "tool", tool_call_id: r.id, content: r.content }));
  }
  fromPlain(turns) { return turns.map((t) => ({ role: t.role, content: t.text })); }

  headers() {
    return { "content-type": "application/json", accept: "text/event-stream", ...(this.apiKey ? { authorization: `Bearer ${this.apiKey}` } : {}), ...this.extraHeaders };
  }

  async turn({ system, history, tools, signal, onEvent }) {
    if (this.textMode) return this.textTurn({ system, history, tools, signal, onEvent });
    const body = {
      model: this.model, stream: true,
      messages: [{ role: "system", content: system }, ...history],
      ...(tools.length ? { tools: tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.input_schema } })) } : {}),
      ...(this.local ? {} : { stream_options: { include_usage: true } }),
    };
    const res = await fetch(`${this.baseUrl}/chat/completions`, { method: "POST", headers: this.headers(), body: JSON.stringify(body), signal });
    if (!res.ok) {
      const t = await res.text();
      if (res.status >= 400 && res.status < 500 && /tool|function/i.test(t) && /support|not available|invalid|unknown/i.test(t)) {
        textModeModels.add(`${this.baseUrl}|${this.model}`);
        onEvent({ type: "notice", text: `(${this.model} has no native tool calling; using qcobrain's text tool protocol)` });
        return this.textTurn({ system, history, tools, signal, onEvent });
      }
      throw new Error(`${this.label} ${res.status}: ${extractError(t)}`);
    }
    let text = "", finish = null, usage = null, started = false;
    const calls = new Map();
    for await (const data of sse(res.body, signal)) {
      if (data === "[DONE]") break;
      let j;
      try { j = JSON.parse(data); } catch { continue; }
      if (j.error) throw new Error(`${this.label}: ${j.error.message || JSON.stringify(j.error)}`);
      if (j.usage) usage = j.usage;
      const ch = j.choices?.[0];
      if (!ch) continue;
      const d = ch.delta || {};
      if (!started) { started = true; onEvent({ type: "message_start" }); }
      if (typeof d.content === "string" && d.content) { text += d.content; onEvent({ type: "text", delta: d.content }); }
      for (const tc of d.tool_calls || []) {
        const k = tc.index ?? calls.size;
        let c = calls.get(k);
        if (!c) { c = { id: tc.id || `call_${k}_${Date.now().toString(36)}`, name: "", args: "", extra: {}, started: false }; calls.set(k, c); }
        if (tc.id) c.id = tc.id;
        if (tc.function?.name) c.name += tc.function.name;
        for (const [key, v] of Object.entries(tc)) if (!["index", "id", "type", "function"].includes(key)) c.extra[key] = v;
        if (!c.started && c.name) { c.started = true; onEvent({ type: "tool_start", id: c.id, name: c.name }); }
        if (tc.function?.arguments) { c.args += tc.function.arguments; if (c.started) onEvent({ type: "tool_args", id: c.id, delta: tc.function.arguments }); }
      }
      if (ch.finish_reason) finish = ch.finish_reason;
    }
    const list = [...calls.values()];
    for (const c of list) { if (!c.started) onEvent({ type: "tool_start", id: c.id, name: c.name }); onEvent({ type: "tool_end", id: c.id }); }
    const toolCalls = list.map((c) => {
      let input = {}, error = null;
      try { input = c.args.trim() ? JSON.parse(c.args) : {}; } catch { error = "the tool arguments were not valid JSON"; }
      return { id: c.id, name: c.name, input, error };
    });
    const assistant = { role: "assistant", content: text || (list.length ? null : ""), ...(list.length ? { tool_calls: list.map((c) => ({ id: c.id, type: "function", function: { name: c.name, arguments: c.args || "{}" }, ...c.extra })) } : {}) };
    const stop = list.length ? "tool_use" : finish === "length" ? "max_tokens" : finish === "content_filter" ? "refusal" : "end";
    return { assistant, toolCalls, stop, usage: { in: usage?.prompt_tokens || 0, out: usage?.completion_tokens || 0, cached: usage?.prompt_tokens_details?.cached_tokens || 0 } };
  }

  /** Plain-text tool protocol for models without native tool calling. */
  async textTurn({ system, history, tools, signal, onEvent }) {
    const doc = tools.map((t) => `- ${t.name} ${JSON.stringify(Object.fromEntries(Object.entries(t.input_schema.properties || {}).map(([k, v]) => [k, v.type || "string"])))}: ${t.description.split(". ")[0]}.`).join("\n");
    const sys = `${system}\n\n# TOOLS\nTo use a tool, reply with ONE fenced block and nothing else:\n\`\`\`tool\n{"name": "<tool>", "args": {...}}\n\`\`\`\nTools:\n${doc}\nYou get the result in the next message. When you are done, reply with a line starting FINAL: followed by your answer.`;
    const body = { model: this.model, stream: false, messages: [{ role: "system", content: sys }, ...history] };
    const res = await fetch(`${this.baseUrl}/chat/completions`, { method: "POST", headers: { ...this.headers(), accept: "application/json" }, body: JSON.stringify(body), signal });
    if (!res.ok) throw new Error(`${this.label} ${res.status}: ${extractError(await res.text())}`);
    const j = await res.json();
    const reply = j.choices?.[0]?.message?.content || "";
    const usage = { in: j.usage?.prompt_tokens || 0, out: j.usage?.completion_tokens || 0, cached: 0 };
    onEvent({ type: "message_start" });
    const m = /```(?:tool|json)?\s*(\{[\s\S]*?\})\s*```/.exec(reply);
    if (m) {
      let call;
      try { call = JSON.parse(m[1]); } catch { call = null; }
      if (call?.name) {
        const id = `txt_${Date.now().toString(36)}`;
        const input = call.args || Object.fromEntries(Object.entries(call).filter(([k]) => k !== "name"));
        onEvent({ type: "tool_start", id, name: call.name });
        onEvent({ type: "tool_args", id, delta: JSON.stringify(input) });
        onEvent({ type: "tool_end", id });
        return { assistant: { role: "assistant", content: reply }, toolCalls: [{ id, name: call.name, input }], stop: "tool_use", usage };
      }
    }
    const final = reply.includes("FINAL:") ? reply.split("FINAL:").slice(1).join("FINAL:").trim() : reply.trim();
    if (final) onEvent({ type: "text", delta: final });
    return { assistant: { role: "assistant", content: reply }, toolCalls: [], stop: "end", usage };
  }

  static async listModels({ baseUrl, apiKey }) {
    const res = await fetch(`${String(baseUrl).replace(/\/+$/, "")}/models`, { headers: apiKey ? { authorization: `Bearer ${apiKey}` } : {}, signal: AbortSignal.timeout(15e3) });
    if (!res.ok) throw new Error(`${res.status}: ${extractError(await res.text())}`);
    const j = await res.json();
    return (j.data || j.models || []).map((m) => String(m.id || m.name || "").replace(/^models\//, "")).filter(Boolean);
  }
}

function extractError(t) {
  try { const j = JSON.parse(t); return j.error?.message || j.message || j.detail || t.slice(0, 300); } catch { return t.slice(0, 300); }
}

/** Yield the data payloads of a server-sent-events stream. */
export async function* sse(body, signal) {
  const reader = body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  try {
    for (;;) {
      if (signal?.aborted) break;
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.search(/\r?\n\r?\n/)) >= 0) {
        const chunk = buf.slice(0, i);
        buf = buf.slice(i).replace(/^\r?\n\r?\n/, "");
        const data = chunk.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => l.slice(5).replace(/^ /, "")).join("\n");
        if (data) yield data;
      }
    }
    if (buf.trim()) {
      const data = buf.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => l.slice(5).replace(/^ /, "")).join("\n");
      if (data) yield data;
    }
  } finally {
    try { reader.releaseLock(); } catch { /* ignore */ }
  }
}
