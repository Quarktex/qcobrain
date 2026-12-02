// Your apps through Composio, with your own Composio API key. qcobrain opens a tool-router
// session for this brain's user id with the remote code workbench, proxy calls and paid
// "instant" tools switched off, so every app action goes through qcobrain's approval rules.
import { token } from "../util.js";

// QCOBRAIN_COMPOSIO_URL exists for tests that point the client at a fake server.
const base = () => process.env.QCOBRAIN_COMPOSIO_URL || "https://backend.composio.dev/api/v3.1";

// Slug verbs that only read. Anything else (send, create, delete, update, post...) is an
// outward action and needs the owner's approval unless a loop pre-approves that exact slug.
const READ_VERBS = new Set(["GET", "LIST", "FETCH", "SEARCH", "FIND", "READ", "RETRIEVE", "QUERY", "DOWNLOAD",
  "VIEW", "DESCRIBE", "CHECK", "COUNT", "LOOKUP", "EXPORT", "SHOW", "BROWSE", "SCAN", "PREVIEW"]);
const WRITE_VERBS = new Set(["SEND", "CREATE", "DELETE", "REMOVE", "UPDATE", "PATCH", "POST", "PUT", "REPLY", "FORWARD",
  "ADD", "INSERT", "UPLOAD", "MOVE", "COPY", "ARCHIVE", "TRASH", "MODIFY", "SET", "EDIT", "INVITE", "SHARE", "PUBLISH",
  "SCHEDULE", "CANCEL", "MERGE", "CLOSE", "MARK", "ASSIGN", "EXECUTE", "RUN", "TRIGGER", "CALL", "BOOK", "PAY", "CHARGE",
  "TRANSFER", "SUBMIT", "APPROVE", "REJECT", "ENABLE", "DISABLE", "START", "STOP", "RESTART", "DEPLOY", "PIN", "UNPIN",
  "REACT", "COMMENT", "APPEND", "CLEAR", "REPLACE", "RENAME", "SUBSCRIBE", "UNSUBSCRIBE", "FOLLOW", "UNFOLLOW", "LIKE",
  "STAR", "UNSTAR", "BATCH", "BULK", "IMPORT", "WRITE", "SAVE", "DRAFT", "REVOKE", "GRANT", "ACCEPT", "DECLINE", "LABEL"]);

export function classifySlug(slug) {
  const parts = String(slug).toUpperCase().split("_").slice(1);
  for (const p of parts) {
    if (WRITE_VERBS.has(p)) return "write";
    if (READ_VERBS.has(p)) return "read";
  }
  return "write"; // unknown verb: treat as outward, ask first
}

export class AppsError extends Error {}

export class Composio {
  constructor(cfg, { callbackUrl } = {}) {
    this.cfg = cfg;
    this.callbackUrl = callbackUrl;
    this.session = null;
  }

  get key() { return this.cfg.secret("COMPOSIO_API_KEY"); }
  get enabled() { return !!this.key; }

  userId() {
    let u = this.cfg.get("apps.userId");
    if (!u) { u = `qcobrain-${token(6).toLowerCase().replace(/[^a-z0-9]/g, "x")}`; this.cfg.set({ apps: { userId: u } }); }
    return u;
  }

  async req(method, p, body, signal) {
    if (!this.key) throw new AppsError("Apps are not connected. Ask the owner to add their Composio API key on the Apps page.");
    const res = await fetch(base() + p, {
      method,
      headers: { "x-api-key": this.key, "content-type": "application/json", accept: "application/json" },
      body: body ? JSON.stringify(body) : undefined,
      signal: signal || AbortSignal.timeout(120e3),
    });
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { /* not json */ }
    if (!res.ok) {
      const msg = json?.error?.message || json?.message || text.slice(0, 300) || res.statusText;
      if (res.status === 401 || res.status === 403) throw new AppsError(`Composio rejected the API key (${res.status}): ${msg}`);
      if (res.status === 404 && p.includes("/session/")) this.session = null;
      throw new AppsError(`Composio ${res.status}: ${msg}`);
    }
    return json;
  }

  async sessionId(signal) {
    const k = this.key;
    if (this.session && this.session.key === k && Date.now() - this.session.at < 6 * 3600e3) return this.session.id;
    const body = {
      user_id: this.userId(),
      workbench: { enable: false },
      instant: false,
      manage_connections: { enable: true, ...(this.callbackUrl ? { callback_url: this.callbackUrl } : {}) },
    };
    const s = await this.req("POST", "/tool_router/session", body, signal);
    this.session = { id: s.session_id, key: k, at: Date.now(), tools: s.tool_router_tools };
    return s.session_id;
  }

  async meta(slug, args, signal) {
    const id = await this.sessionId(signal);
    try {
      return await this.req("POST", `/tool_router/session/${id}/execute_meta`, { slug, arguments: args }, signal);
    } catch (e) {
      if (!this.session) { const id2 = await this.sessionId(signal); return this.req("POST", `/tool_router/session/${id2}/execute_meta`, { slug, arguments: args }, signal); }
      throw e;
    }
  }

  async search(query, knownFields, signal) {
    const r = await this.meta("COMPOSIO_SEARCH_TOOLS", { queries: [{ use_case: query, ...(knownFields ? { known_fields: knownFields } : {}) }], session: { generate_id: true } }, signal);
    return r?.data ?? r;
  }

  async schemas(slugs, signal) {
    const r = await this.meta("COMPOSIO_GET_TOOL_SCHEMAS", { tool_slugs: slugs }, signal);
    return r?.data ?? r;
  }

  async execute(slug, args, signal) {
    const id = await this.sessionId(signal);
    return this.req("POST", `/tool_router/session/${id}/execute`, { tool_slug: slug, arguments: args || {} }, signal);
  }

  async link(toolkit, signal) {
    const id = await this.sessionId(signal);
    const r = await this.req("POST", `/tool_router/session/${id}/link`, { toolkit, ...(this.callbackUrl ? { callback_url: this.callbackUrl } : {}) }, signal);
    return { url: r.redirect_url, connectedAccountId: r.connected_account_id };
  }

  /**
   * Apps (toolkits) for this user, most used first. Composio returns at most 50 per page, so this
   * follows the cursor until `limit`. `connectedOnly` lists only the apps the user has connected.
   * Returns { items, total }; "composio" (Composio's own helper toolkit) is left out.
   */
  async toolkits({ limit = 100, search, connectedOnly = false } = {}, signal) {
    const id = await this.sessionId(signal);
    const raw = [];
    let cursor = null, total = null;
    do {
      const q = new URLSearchParams({ limit: String(Math.max(1, Math.min(50, limit - raw.length))) });
      if (search) q.set("search", search);
      if (connectedOnly) q.set("is_connected", "true");
      if (cursor) q.set("cursor", cursor);
      const r = await this.req("GET", `/tool_router/session/${id}/toolkits?${q}`, null, signal);
      raw.push(...(r.items || []));
      if (total == null && typeof r.total_items === "number") total = r.total_items;
      cursor = r.next_cursor || null;
    } while (cursor && raw.length < limit);
    const items = raw.filter((t) => t.slug !== "composio").map((t) => ({
      slug: t.slug, name: t.name, logo: t.meta?.logo, description: t.meta?.description,
      noAuth: !!t.is_no_auth, connected: !!t.connected_account && (t.connected_account.status ? t.connected_account.status === "ACTIVE" : true),
      account: t.connected_account ? { id: t.connected_account.id, status: t.connected_account.status } : null,
    }));
    return { items, total };
  }

  /** Validate a key without saving it. */
  static async test(key, userId) {
    const res = await fetch(base() + "/tool_router/session", {
      method: "POST", headers: { "x-api-key": key, "content-type": "application/json" },
      body: JSON.stringify({ user_id: userId || "qcobrain-keycheck", workbench: { enable: false }, instant: false }),
      signal: AbortSignal.timeout(30e3),
    });
    if (res.ok) {
      const s = await res.json().catch(() => ({}));
      if (s.session_id) fetch(`${base()}/tool_router/session/${s.session_id}`, { method: "DELETE", headers: { "x-api-key": key } }).catch(() => {});
      return { ok: true };
    }
    const t = await res.text();
    let msg = t.slice(0, 200);
    try { msg = JSON.parse(t).error?.message || msg; } catch { /* keep text */ }
    return { ok: false, status: res.status, error: msg };
  }
}

/** Collect every string inside a JSON value, so captured app text can be matched exactly. */
export function flattenStrings(v, out = []) {
  if (typeof v === "string") out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => flattenStrings(x, out));
  else if (v && typeof v === "object") Object.values(v).forEach((x) => flattenStrings(x, out));
  return out;
}
