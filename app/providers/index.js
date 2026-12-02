// The model catalog behind the one Connect button: your Claude account, your ChatGPT account,
// a local model, or your own API key for any major provider.
import { AnthropicProvider, ANTHROPIC_MODELS } from "./anthropic.js";
import { OpenAICompatProvider } from "./openai.js";
import { ClaudeCodeEngine, CodexEngine, claudeStatus, codexStatus, INSTALL } from "./cli.js";

export const CATALOG = {
  "claude-account": { group: "account", label: "Claude account", blurb: "Use your Claude subscription through Claude Code on this computer.", cli: "claude", install: INSTALL.claude, models: ["", "opus", "sonnet", "haiku", "fable"], defaultModel: "" },
  "chatgpt-account": { group: "account", label: "ChatGPT account", blurb: "Use your ChatGPT plan through the Codex CLI on this computer.", cli: "codex", install: INSTALL.codex, models: [""], defaultModel: "" },
  ollama: { group: "local", label: "Ollama", blurb: "Models running on this computer with Ollama.", baseUrl: "http://127.0.0.1:11434/v1", local: true, keyless: true, site: "https://ollama.com/download" },
  lmstudio: { group: "local", label: "LM Studio", blurb: "Models served by LM Studio on this computer.", baseUrl: "http://127.0.0.1:1234/v1", local: true, keyless: true, site: "https://lmstudio.ai" },
  anthropic: { group: "api", label: "Anthropic", secret: "ANTHROPIC_API_KEY", keyUrl: "https://console.anthropic.com/settings/keys", models: ANTHROPIC_MODELS, defaultModel: "claude-opus-5-5" },
  openai: { group: "api", label: "OpenAI", secret: "OPENAI_API_KEY", baseUrl: "https://api.openai.com/v1", keyUrl: "https://platform.openai.com/api-keys", prefer: [/^gpt-5(\.\d+)?$/, /^gpt-5/, /^gpt-4\.1$/, /^gpt-4o$/] },
  gemini: { group: "api", label: "Google Gemini", secret: "GEMINI_API_KEY", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", keyUrl: "https://aistudio.google.com/apikey", prefer: [/^gemini-3.*pro/, /^gemini-3/, /^gemini-2\.5-pro$/, /^gemini-2\.5-flash$/] },
  openrouter: { group: "api", label: "OpenRouter", secret: "OPENROUTER_API_KEY", baseUrl: "https://openrouter.ai/api/v1", keyUrl: "https://openrouter.ai/keys", extraHeaders: { "HTTP-Referer": "https://github.com/Quarktex/qcobrain", "X-Title": "qcobrain" } },
  groq: { group: "api", label: "Groq", secret: "GROQ_API_KEY", baseUrl: "https://api.groq.com/openai/v1", keyUrl: "https://console.groq.com/keys" },
  xai: { group: "api", label: "xAI", secret: "XAI_API_KEY", baseUrl: "https://api.x.ai/v1", keyUrl: "https://console.x.ai" },
  mistral: { group: "api", label: "Mistral", secret: "MISTRAL_API_KEY", baseUrl: "https://api.mistral.ai/v1", keyUrl: "https://console.mistral.ai/api-keys" },
  deepseek: { group: "api", label: "DeepSeek", secret: "DEEPSEEK_API_KEY", baseUrl: "https://api.deepseek.com/v1", keyUrl: "https://platform.deepseek.com/api_keys" },
  together: { group: "api", label: "Together AI", secret: "TOGETHER_API_KEY", baseUrl: "https://api.together.xyz/v1", keyUrl: "https://api.together.ai/settings/api-keys" },
  custom: { group: "api", label: "Other (OpenAI-compatible URL)", secret: "CUSTOM_API_KEY", custom: true },
};

export function pickDefault(id, models) {
  const c = CATALOG[id];
  if (c?.defaultModel !== undefined && (!models?.length || models.includes(c.defaultModel))) return c.defaultModel;
  for (const rx of c?.prefer || []) { const m = (models || []).filter((x) => rx.test(x)).sort().reverse()[0]; if (m) return m; }
  return models?.[0] || "";
}

async function getJson(url, ms = 1500) {
  try { const r = await fetch(url, { signal: AbortSignal.timeout(ms) }); return r.ok ? await r.json() : null; } catch { return null; }
}

/** What can be connected on this machine right now. Never returns secret values. */
export async function detectAll(cfg) {
  const [claude, codex, ollama, lms] = await Promise.all([
    claudeStatus(), codexStatus(),
    getJson("http://127.0.0.1:11434/api/tags"), getJson("http://127.0.0.1:1234/v1/models"),
  ]);
  const active = cfg.get("engine.provider");
  const out = [];
  for (const [id, c] of Object.entries(CATALOG)) {
    const e = { id, label: c.label, group: c.group, blurb: c.blurb || "", active: id === active, models: c.models || [] };
    if (id === "claude-account") Object.assign(e, { installed: claude.installed, ready: claude.loggedIn, detail: !claude.installed ? "Claude Code is not installed" : claude.loggedIn ? `Signed in${claude.plan ? ` (${claude.plan} plan)` : ""}` : "Not signed in", install: c.install });
    else if (id === "chatgpt-account") Object.assign(e, { installed: codex.installed, ready: codex.loggedIn, detail: !codex.installed ? "Codex CLI is not installed" : codex.loggedIn ? `Signed in${codex.method ? ` with ${codex.method}` : ""}` : "Not signed in", install: c.install });
    else if (id === "ollama") { const m = (ollama?.models || []).map((x) => x.name); Object.assign(e, { installed: !!ollama, ready: m.length > 0, models: m, detail: !ollama ? "Ollama is not running" : m.length ? `${m.length} model(s) installed` : "Running, but no models pulled yet (try: ollama pull qwen3)", site: c.site }); }
    else if (id === "lmstudio") { const m = (lms?.data || []).map((x) => x.id); Object.assign(e, { installed: !!lms, ready: m.length > 0, models: m, detail: !lms ? "LM Studio server is not running" : `${m.length} model(s) loaded`, site: c.site }); }
    else { const s = cfg.describeSecret(c.secret); Object.assign(e, { ready: s.set, key: s, keyUrl: c.keyUrl, custom: !!c.custom, detail: s.set ? `Key set (${s.source}) ${s.hint}` : "No key yet" }); }
    out.push(e);
  }
  return out;
}

export async function listModels(cfg, id, { apiKey, baseUrl } = {}) {
  const c = CATALOG[id];
  if (!c) throw new Error(`unknown provider ${id}`);
  if (id === "anthropic") {
    const key = apiKey || cfg.secret(c.secret);
    const all = await AnthropicProvider.listModels(key);
    return [...new Set([...ANTHROPIC_MODELS.filter((m) => all.includes(m) || !all.length), ...all])];
  }
  if (c.models && !c.baseUrl && !c.custom) return c.models;
  const url = c.custom ? baseUrl || cfg.get("engine.baseUrl") : c.baseUrl;
  if (!url) throw new Error("enter the server's base URL first");
  return (await OpenAICompatProvider.listModels({ baseUrl: url, apiKey: c.keyless ? "" : apiKey || cfg.secret(c.secret) })).sort();
}

/** Build the engine for the active (or given) provider. */
export function makeEngine(cfg, paths, override = {}) {
  const e = { ...cfg.get("engine"), ...override };
  const id = e.provider;
  const c = CATALOG[id];
  if (!c) throw new Error("No model is connected yet. Open Connect and press Connect a model.");
  if (id === "claude-account") return new ClaudeCodeEngine({ model: e.model, tmpDir: paths.tmp });
  if (id === "chatgpt-account") return new CodexEngine({ model: e.model });
  if (id === "anthropic") {
    const key = cfg.secret(c.secret);
    if (!key) throw new Error("No Anthropic API key. Add it on the Connect page.");
    return Object.assign(new AnthropicProvider({ apiKey: key, model: e.model || c.defaultModel, effort: e.effort || "medium" }), { id, label: c.label });
  }
  const baseUrl = c.custom ? e.baseUrl : c.baseUrl;
  if (!baseUrl) throw new Error("This provider needs a base URL. Set it on the Connect page.");
  const key = c.keyless ? "" : cfg.secret(c.secret);
  if (!c.keyless && !key && !c.custom) throw new Error(`No ${c.label} API key. Add it on the Connect page.`);
  if (!e.model) throw new Error(`Pick a ${c.label} model on the Connect page.`);
  return Object.assign(new OpenAICompatProvider({ baseUrl, apiKey: key, model: e.model, label: c.label, local: !!c.local, extraHeaders: c.extraHeaders }), { id });
}

export function engineTraits(id) {
  const c = CATALOG[id] || {};
  return { local: !!c.local, cli: c.group === "account", label: c.label || id };
}
