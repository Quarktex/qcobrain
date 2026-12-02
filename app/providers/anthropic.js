// Anthropic API with your own key, through the official SDK. Streams, uses adaptive thinking and
// an explicit effort level, marks tools for eager input streaming, caches the system prompt and
// conversation prefix, and opts into server-side refusal fallbacks on models that support them.
// History is append-only: assistant content (thinking blocks included) goes back unchanged.
// The SDK loads on first use, so the app (and every other engine) runs before `npm install`.
import { APP_ROOT } from "../paths.js";

let SDK = null;
async function sdk() {
  if (!SDK) {
    try { SDK = (await import("@anthropic-ai/sdk")).default; }
    catch { throw new Error(`The Anthropic SDK is not installed. In ${APP_ROOT}, run: npm install`); }
  }
  return SDK;
}

export const ANTHROPIC_MODELS = ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5", "claude-fable-5-2"];
const MODERN = /^claude-(opus-5|sonnet-5|haiku-5|fable-5|mythos-5|opus-4-[678]|sonnet-4-6)/;
const FALLBACK_OK = /^claude-(opus-5|sonnet-5|fable-5)/; // Haiku has no server-side fallback

/** After a mid-output fallback, drop thinking/tool_use/unknown blocks before the last fallback block. */
export function echoContent(content) {
  const last = content.map((b) => b.type).lastIndexOf("fallback");
  if (last < 0) return content;
  return content.filter((b, i) => i >= last || b.type === "text");
}

export class AnthropicProvider {
  constructor({ apiKey, model, effort = "medium", maxTokens = 64000 }) {
    this.apiKey = apiKey;
    this.client = null;
    this.model = model || "claude-opus-5-5";
    this.effort = effort;
    this.maxTokens = maxTokens;
    this.kind = "api";
    this.fallbacks = FALLBACK_OK.test(this.model);
  }

  userMessage(text) { return { role: "user", content: [{ type: "text", text }] }; }

  toolResultsMessage(results) {
    return [{ role: "user", content: results.map((r) => ({ type: "tool_result", tool_use_id: r.id, content: r.content, ...(r.isError ? { is_error: true } : {}) })) }];
  }

  /** Text-only history (used when a thread is rebuilt for this provider). */
  fromPlain(turns) { return turns.map((t) => ({ role: t.role, content: [{ type: "text", text: t.text }] })); }

  async turn({ system, history, tools, signal, onEvent }) {
    const Anthropic = await sdk();
    this.client ??= new Anthropic({ apiKey: this.apiKey, maxRetries: 2 });
    const modern = MODERN.test(this.model);
    const params = {
      model: this.model,
      max_tokens: this.maxTokens,
      system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
      messages: history,
      tools: tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.input_schema, eager_input_streaming: true })),
      cache_control: { type: "ephemeral" },
      ...(modern ? { thinking: { type: "adaptive" }, output_config: { effort: this.effort } } : {}),
      ...(this.fallbacks ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" } : {}),
    };
    for (let attempt = 0; ; attempt++) {
      const blocks = new Map();
      try {
        const stream = this.client.beta.messages.stream(params, { signal });
        for await (const ev of stream) {
          if (ev.type === "message_start") onEvent({ type: "message_start" });
          else if (ev.type === "content_block_start") {
            const b = ev.content_block;
            blocks.set(ev.index, b.type === "tool_use" ? { tool: b.id } : {});
            if (b.type === "tool_use") onEvent({ type: "tool_start", id: b.id, name: b.name });
            if (b.type === "fallback") onEvent({ type: "notice", text: `(${b.from?.model || "the model"} declined; ${b.to?.model || "a fallback model"} continued)` });
          } else if (ev.type === "content_block_delta") {
            if (ev.delta.type === "text_delta") onEvent({ type: "text", delta: ev.delta.text });
            else if (ev.delta.type === "input_json_delta") { const t = blocks.get(ev.index)?.tool; if (t) onEvent({ type: "tool_args", id: t, delta: ev.delta.partial_json }); }
          } else if (ev.type === "content_block_stop") {
            const t = blocks.get(ev.index)?.tool;
            if (t) onEvent({ type: "tool_end", id: t });
          }
        }
        const msg = await stream.finalMessage();
        const content = echoContent(msg.content);
        const toolCalls = content.filter((b) => b.type === "tool_use").map((b) => ({ id: b.id, name: b.name, input: b.input }));
        const stop = msg.stop_reason === "tool_use" ? "tool_use" : msg.stop_reason === "pause_turn" ? "pause" : msg.stop_reason === "refusal" ? "refusal" : msg.stop_reason === "max_tokens" ? "max_tokens" : "end";
        const u = msg.usage || {};
        return {
          assistant: stop === "refusal" || !content.length ? null : { role: "assistant", content },
          toolCalls, stop, served: msg.model,
          refusal: stop === "refusal" ? (msg.stop_details?.category || "policy") : null,
          usage: { in: (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0), out: u.output_tokens || 0, cached: u.cache_read_input_tokens || 0 },
        };
      } catch (e) {
        if (e instanceof Anthropic.APIError || signal?.aborted || attempt >= 2) throw friendly(e, Anthropic);
        onEvent({ type: "notice", text: "(connection dropped or a tool input was unreadable; retrying the turn)" });
      }
    }
  }

  static async listModels(apiKey) {
    const Anthropic = await sdk();
    const client = new Anthropic({ apiKey, maxRetries: 1 });
    const out = [];
    for await (const m of client.models.list({ limit: 100 })) out.push(m.id);
    return out;
  }
}

function friendly(e, Anthropic) {
  if (e instanceof Anthropic.AuthenticationError) return new Error("Anthropic rejected the API key. Check it on the Connect page.");
  if (e instanceof Anthropic.PermissionDeniedError) return new Error(`Anthropic: this key can't use that model (${e.message})`);
  if (e instanceof Anthropic.NotFoundError) return new Error(`Anthropic: model not found (${e.message})`);
  if (e instanceof Anthropic.RateLimitError) return new Error("Anthropic rate limit reached. Wait a moment and try again.");
  if (e instanceof Anthropic.BadRequestError) return new Error(`Anthropic rejected the request: ${e.message}`);
  if (e instanceof Anthropic.APIError) return new Error(`Anthropic API error ${e.status ?? ""}: ${e.message}`);
  return e;
}
