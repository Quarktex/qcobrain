// Settings and secrets for one brain. Settings: <brain>/.qcobrain/config.json. Secrets:
// <brain>/.qcobrain/secrets.json (mode 600). Lookup order for a secret: the process environment,
// then secrets.json, then <brain>/.env. Secret values never leave this module except to the
// provider that needs them; the UI only ever sees where a secret came from and its last 4 chars.
import fs from "node:fs";
import path from "node:path";
import { brainPaths } from "./paths.js";
import { readJson, token, writeJson } from "./util.js";

export const DEFAULTS = {
  owner: "",
  engine: { provider: "", model: "", effort: "medium", baseUrl: "" },
  genui: "auto",
  server: { port: 4747, host: "127.0.0.1", open: true },
  automations: { enabled: true },
  apps: { userId: "" },
  updates: { check: true },
};

export const SECRET_NAMES = [
  "ANTHROPIC_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEY", "OPENROUTER_API_KEY", "GROQ_API_KEY",
  "XAI_API_KEY", "MISTRAL_API_KEY", "DEEPSEEK_API_KEY", "TOGETHER_API_KEY", "CUSTOM_API_KEY",
  "COMPOSIO_API_KEY",
];

function merge(base, over) {
  const out = { ...base };
  for (const [k, v] of Object.entries(over || {})) {
    out[k] = v && typeof v === "object" && !Array.isArray(v) && base[k] && typeof base[k] === "object" ? merge(base[k], v) : v;
  }
  return out;
}

function parseDotenv(file) {
  const out = {};
  let text = "";
  try { text = fs.readFileSync(file, "utf8"); } catch { return out; }
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
    if (!m) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    else v = v.replace(/\s+#.*$/, "");
    if (v) out[m[1]] = v;
  }
  return out;
}

export class Config {
  constructor(brain) {
    this.brain = brain;
    this.p = brainPaths(brain);
    this.reload();
  }

  reload() {
    this.data = merge(DEFAULTS, readJson(this.p.config, {}));
    this.secrets = readJson(this.p.secrets, {});
    this.dotenv = parseDotenv(path.join(this.brain, ".env"));
  }

  get(pathStr) {
    return pathStr.split(".").reduce((o, k) => (o == null ? undefined : o[k]), this.data);
  }

  set(patch) {
    const current = readJson(this.p.config, {});
    const next = merge(current, patch);
    writeJson(this.p.config, next);
    this.reload();
    return this.data;
  }

  secret(name) {
    return process.env[name] || this.secrets[name] || this.dotenv[name] || "";
  }

  secretSource(name) {
    if (process.env[name]) return "environment";
    if (this.secrets[name]) return "app";
    if (this.dotenv[name]) return ".env";
    return null;
  }

  describeSecret(name) {
    const v = this.secret(name);
    return { name, set: !!v, source: this.secretSource(name), hint: v ? `...${v.slice(-4)}` : "" };
  }

  setSecret(name, value) {
    const s = readJson(this.p.secrets, {});
    if (value) s[name] = value; else delete s[name];
    writeJson(this.p.secrets, s, 0o600);
    this.reload();
  }

  /** Stable per-brain tokens (MCP endpoint, webhooks). Created on first use. */
  internalToken(name) {
    const s = readJson(this.p.secrets, {});
    if (!s[name]) { s[name] = token(); writeJson(this.p.secrets, s, 0o600); this.reload(); }
    return s[name];
  }
}
