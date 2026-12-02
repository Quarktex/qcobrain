// The local web app and its API. Listens on 127.0.0.1 only. Every request must name this
// machine as its Host (blocks DNS rebinding), cross-site requests are refused, and every
// state-changing API call must carry the x-qcobrain header (a plain web page on another site
// can't add it). Webhooks and the MCP endpoint use their own secret tokens instead.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { APP_ROOT, VERSION } from "../paths.js";
import { handleChat, pub } from "./chat.js";
import { serveMcpHttp } from "../mcp/server.js";
import { detectAll, listModels, CATALOG, pickDefault } from "../providers/index.js";
import { openLogin, claudeStatus, codexStatus } from "../providers/cli.js";
import { Composio } from "../apps/composio.js";
import { formatResult, isDocNote } from "../brain/engine.js";
import { commit as ledgerCommit, audit as ledgerAudit } from "../brain/ledger.js";
import { clientSnippets } from "../connect.js";
import { readText } from "../util.js";

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".ttf": "font/ttf", ".woff2": "font/woff2", ".woff": "font/woff", ".json": "application/json", ".txt": "text/plain; charset=utf-8", ".webmanifest": "application/manifest+json" };
const CSP = "default-src 'self'; img-src 'self' data: blob: https:; media-src 'self' data: blob: https:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; font-src 'self' data:; frame-src 'self' https:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }

async function readBody(req, limit = 20e6) {
  const chunks = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > limit) throw new HttpError(413, "request too large"); chunks.push(c); }
  const s = Buffer.concat(chunks).toString("utf8");
  if (!s) return {};
  try { return JSON.parse(s); } catch { throw new HttpError(400, "body must be JSON"); }
}

function send(res, status, data, headers = {}) {
  const body = typeof data === "string" ? data : JSON.stringify(data);
  res.writeHead(status, { "content-type": typeof data === "string" ? "text/plain; charset=utf-8" : "application/json", "cache-control": "no-store", ...headers });
  res.end(body);
}

function serveStatic(res, rel) {
  const root = path.join(APP_ROOT, "ui");
  const file = path.resolve(root, "." + rel);
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return false;
  const ext = path.extname(file).toLowerCase();
  const vendor = rel.startsWith("/vendor/") || rel.startsWith("/brand/fonts/");
  res.writeHead(200, {
    "content-type": TYPES[ext] || "application/octet-stream",
    "cache-control": vendor ? "public, max-age=86400" : "no-cache",
    "x-content-type-options": "nosniff",
    ...(ext === ".html" ? { "content-security-policy": CSP, "referrer-policy": "no-referrer", "x-frame-options": "DENY" } : {}),
  });
  fs.createReadStream(file).pipe(res);
  return true;
}

export function createServer(app) {
  const routes = [];
  const route = (method, pattern, fn) => routes.push({ method, rx: new RegExp("^" + pattern.replace(/:(\w+)/g, "(?<$1>[^/]+)") + "/?$"), fn });

  // ---------- status ----------
  route("GET", "/api/ping", () => ({ app: "qcobrain", version: VERSION, brain: app.brain }));
  route("GET", "/api/status", async () => {
    const s = app.store.stats();
    const prov = app.cfg.get("engine.provider");
    return {
      version: VERSION, brain: app.brain, owner: app.cfg.get("owner"),
      engine: { provider: prov, label: CATALOG[prov]?.label || "", model: app.cfg.get("engine.model") || "", effort: app.cfg.get("engine.effort"), connected: !!prov },
      apps: { enabled: app.apps.enabled },
      automations: { total: app.automations.load().length, enabled: app.automations.load().filter((d) => d.enabled).length, running: app.automations.active.size, paused: app.cfg.get("automations.enabled") === false },
      inbox: { unread: app.notifications.unread(), pending: app.approvals.pendingCount() },
      brainStats: { notes: s.notes, verified: s.verified, failing: s.failing.length, sources: s.sources, ledgerRoot: s.ledgerRoot },
      genui: app.cfg.get("genui"),
      update: app.updateInfo || null,
    };
  });

  // ---------- threads (OpenUI restStorage contract) ----------
  route("GET", "/api/threads/get", () => ({ threads: app.threads.list().map(pub) }));
  route("POST", "/api/threads/create", ({ body }) => {
    const first = Array.isArray(body.messages) ? body.messages[0] : null;
    const text = first ? (typeof first.content === "string" ? first.content : "") : "";
    const t = app.threads.create({ title: text ? (text.length > 60 ? text.slice(0, 57) + "..." : text) : "New chat", messages: [] });
    return pub(t);
  });
  route("GET", "/api/threads/get/:id", ({ params }) => { const t = app.threads.get(params.id); return t ? t.messages || [] : []; });
  route("PATCH", "/api/threads/update/:id", ({ params, body }) => {
    const t = app.threads.get(params.id);
    if (!t) throw new HttpError(404, "no such thread");
    if (typeof body.title === "string" && body.title.trim()) t.title = body.title.trim().slice(0, 120);
    return pub(app.threads.save(t));
  });
  route("DELETE", "/api/threads/delete/:id", ({ params }) => { app.threads.remove(params.id); return {}; });

  // ---------- connect a model ----------
  route("GET", "/api/connect/providers", async () => ({ providers: await detectAll(app.cfg), active: app.cfg.get("engine") }));
  route("POST", "/api/connect/models", async ({ body }) => {
    const id = String(body.provider || "");
    if (!CATALOG[id]) throw new HttpError(400, "unknown provider");
    try {
      const models = await listModels(app.cfg, id, { apiKey: body.apiKey ? String(body.apiKey).trim() : undefined, baseUrl: body.baseUrl });
      return { ok: true, models, suggested: pickDefault(id, models) };
    } catch (e) { return { ok: false, error: String(e.message || e) }; }
  });
  route("POST", "/api/connect/save", async ({ body }) => {
    const id = String(body.provider || "");
    const c = CATALOG[id];
    if (!c) throw new HttpError(400, "unknown provider");
    if (c.group === "account") {
      const st = id === "claude-account" ? await claudeStatus() : await codexStatus();
      if (!st.installed) return { ok: false, error: `${c.label}: the CLI is not installed yet` };
      if (!st.loggedIn) return { ok: false, error: `${c.label}: not signed in yet` };
    }
    if (c.secret && body.apiKey) {
      const key = String(body.apiKey).trim();
      try { await listModels(app.cfg, id, { apiKey: key, baseUrl: body.baseUrl }); }
      catch (e) { return { ok: false, error: `That key did not work: ${e.message || e}` }; }
      app.cfg.setSecret(c.secret, key);
    } else if (c.secret && !c.custom && !app.cfg.secret(c.secret)) return { ok: false, error: "Paste an API key first" };
    const effort = ["low", "medium", "high", "xhigh", "max"].includes(body.effort) ? body.effort : app.cfg.get("engine.effort") || "medium";
    app.cfg.set({ engine: { provider: id, model: String(body.model ?? c.defaultModel ?? ""), effort, baseUrl: c.custom ? String(body.baseUrl || "") : "" } });
    return { ok: true, engine: app.cfg.get("engine") };
  });
  route("POST", "/api/connect/login", ({ body }) => openLogin(body.which === "codex" ? "codex" : "claude"));
  route("POST", "/api/connect/forget", ({ body }) => {
    const c = CATALOG[String(body.provider || "")];
    if (!c?.secret) throw new HttpError(400, "nothing to forget");
    app.cfg.setSecret(c.secret, "");
    if (app.cfg.get("engine.provider") === body.provider) app.cfg.set({ engine: { provider: "", model: "" } });
    return { ok: true };
  });
  route("GET", "/api/connect/clients", () => clientSnippets(app));

  // ---------- apps (Composio, your own key) ----------
  route("GET", "/api/apps/status", () => ({ enabled: app.apps.enabled, key: app.cfg.describeSecret("COMPOSIO_API_KEY"), userId: app.apps.enabled ? app.apps.userId() : null }));
  route("POST", "/api/apps/key", async ({ body }) => {
    const key = String(body.key || "").trim();
    if (!key) { app.cfg.setSecret("COMPOSIO_API_KEY", ""); app.apps.session = null; return { ok: true, enabled: false }; }
    const t = await Composio.test(key, app.apps.userId());
    if (!t.ok) return { ok: false, error: t.error || `Composio said ${t.status}` };
    app.cfg.setSecret("COMPOSIO_API_KEY", key);
    app.apps.session = null;
    return { ok: true, enabled: true };
  });
  route("GET", "/api/apps/toolkits", async ({ query }) => {
    if (!app.apps.enabled) return { enabled: false, items: [] };
    const search = (query.get("search") || "").trim();
    const limit = Math.max(1, Math.min(200, +query.get("limit") || 100));
    if (search) { const r = await app.apps.toolkits({ limit, search }); return { enabled: true, items: r.items, total: r.total }; }
    // Connected apps first, then the most used ones.
    const [mine, top] = await Promise.all([app.apps.toolkits({ connectedOnly: true, limit: 200 }), app.apps.toolkits({ limit })]);
    const seen = new Set(mine.items.map((t) => t.slug));
    return { enabled: true, items: [...mine.items, ...top.items.filter((t) => !seen.has(t.slug))], total: top.total };
  });
  route("POST", "/api/apps/link", async ({ body }) => app.apps.link(String(body.toolkit || "").toLowerCase()));

  // ---------- automations ----------
  route("GET", "/api/automations", () => ({ items: app.automations.summary(), paused: app.cfg.get("automations.enabled") === false }));
  route("GET", "/api/automations/:name", ({ params }) => {
    const d = app.automations.get(params.name);
    if (!d) throw new HttpError(404, "no such automation");
    return { ...app.automations.summary().find((x) => x.name === d.name), prompt: d.prompt, steps: d.steps, source: readText(d.file), runs: app.runs.list({ limit: 20, name: d.name }) };
  });
  route("POST", "/api/automations/:name/enable", ({ params, body }) => app.automations.setEnabled(params.name, body.enabled === true) && { ok: true });
  route("POST", "/api/automations/:name/run", ({ params }) => { const r = app.automations.runNow(params.name, { trigger: "manual (owner)" }); return { ok: true, run: r.id }; });
  route("POST", "/api/automations/:name/stop", ({ params }) => ({ ok: app.automations.stop(params.name) }));
  route("POST", "/api/automations/create", ({ body }) => ({ ok: true, message: app.automations.createLoop(body, { owner: true }) }));
  route("POST", "/api/automations/pause", ({ body }) => { app.cfg.set({ automations: { enabled: body.paused !== true } }); return { ok: true }; });
  route("GET", "/api/runs", ({ query }) => ({ items: app.runs.list({ limit: Math.min(200, +query.get("limit") || 50), name: query.get("name") || undefined }) }));
  route("GET", "/api/runs/:id", ({ params }) => { const r = app.runs.get(params.id); if (!r) throw new HttpError(404, "no such run"); return r; });

  // ---------- inbox: approvals + notifications ----------
  route("GET", "/api/inbox", () => ({ approvals: app.approvals.list().slice(0, 100), notifications: app.notifications.list().slice(0, 100) }));
  route("POST", "/api/approvals/:id", async ({ params, body }) => {
    const d = body.decision === "approve" ? "approve" : body.decision === "reject" ? "reject" : null;
    if (!d) throw new HttpError(400, "decision must be approve or reject");
    return app.decideApproval(params.id, d);
  });
  route("POST", "/api/notifications/read", ({ body }) => { app.notifications.markRead(body.id || null); return { ok: true }; });

  // ---------- brain ----------
  route("GET", "/api/brain/stats", () => app.store.stats());
  route("POST", "/api/brain/search", ({ body }) => {
    const res = app.store.engine().retrieve(String(body.query || ""), { hops: Math.max(0, Math.min(3, +body.hops || 2)), budget: Math.max(200, Math.min(20000, +body.budget || 3000)), trustFloor: body.trust || "third-party" });
    return { ...res, text: formatResult(res) };
  });
  route("GET", "/api/brain/notes", () => {
    const e = app.store.engine();
    return { notes: e.statusAll().filter(({ note }) => !isDocNote(note.path)).map(({ note, v }) => ({ id: note.id, title: note.title, status: note.status, supersededBy: note.meta.superseded_by || "", pinned: note.pinned, origin: note.meta.origin || "", type: note.meta.type || "", verified: v.verified, why: v.verified ? "" : v.proofs.filter((p) => !p.verified).map((p) => `${p.source_key}: ${p.reason}`).join("; ") || "no citation" })) };
  });
  route("GET", "/api/brain/note/:id", ({ params }) => {
    const e = app.store.engine();
    const n = e.notes.get(decodeURIComponent(params.id));
    if (!n) throw new HttpError(404, "no such note");
    return { id: n.id, title: n.title, text: readText(n.path), verify: e.verify(n), path: path.relative(app.brain, n.path) };
  });
  route("GET", "/api/brain/ledger", () => ledgerAudit(app.brain));
  route("POST", "/api/brain/ledger/commit", () => { const r = ledgerCommit(app.brain); app.store.invalidate(); return r; });

  // ---------- settings ----------
  route("GET", "/api/settings", async () => {
    const { installKind, updateHow } = await import("../update.js");
    const kind = installKind();
    return { owner: app.cfg.get("owner"), genui: app.cfg.get("genui"), effort: app.cfg.get("engine.effort"), automations: app.cfg.get("automations.enabled") !== false, desktopNotifications: app.cfg.get("notifications.desktop") !== false, brain: app.brain, port: app.port, version: VERSION, install: kind, updateHow: updateHow(kind), update: app.updateInfo || null };
  });
  route("POST", "/api/settings", ({ body }) => {
    const patch = {};
    if (typeof body.owner === "string") patch.owner = body.owner.trim().slice(0, 80);
    if (["auto", "on", "off"].includes(body.genui)) patch.genui = body.genui;
    if (["low", "medium", "high", "xhigh", "max"].includes(body.effort)) patch.engine = { effort: body.effort };
    if (typeof body.desktopNotifications === "boolean") patch.notifications = { desktop: body.desktopNotifications };
    app.cfg.set(patch);
    return { ok: true };
  });

  // ---------- chat ----------
  route("POST", "/api/chat", "chat");

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    const p = url.pathname;
    try {
      const isHook = p.startsWith("/hooks/");
      const host = String(req.headers.host || "").toLowerCase();
      if (!isHook && !app.allowedHosts.has(host)) return send(res, 403, "This address is not allowed. Open qcobrain at " + app.baseUrl);
      const origin = req.headers.origin;
      if (origin && !isHook && !app.allowedOrigins.has(origin)) return send(res, 403, "Cross-site requests are not allowed");
      // Another site may link to the app (a README, an email, the app-connection redirect back from
      // Composio): a top-level page visit is fine. Everything else from another site is refused.
      const pageVisit = req.method === "GET" && req.headers["sec-fetch-mode"] === "navigate" && !p.startsWith("/api/") && !p.startsWith("/mcp/");
      if (!isHook && !pageVisit && req.headers["sec-fetch-site"] === "cross-site") return send(res, 403, "Cross-site requests are not allowed");

      // MCP endpoints (token in the path)
      let m;
      if ((m = /^\/mcp\/run\/([A-Za-z0-9_-]{16,})$/.exec(p))) {
        const rt = app.mcpRuns.get(m[1]);
        if (!rt) return send(res, 404, { error: "unknown or finished run" });
        return await serveMcpHttp(req, res, { id: null, owner: app.cfg.get("owner"), rt });
      }
      if ((m = /^\/mcp\/([A-Za-z0-9_-]{16,})$/.exec(p))) {
        if (m[1] !== app.cfg.internalToken("mcpToken")) return send(res, 404, { error: "not found" });
        return await serveMcpHttp(req, res, app.mcpSessions.get(req));
      }
      if ((m = /^\/hooks\/([a-z0-9-]+)$/.exec(p))) {
        if (!["POST", "GET"].includes(req.method)) return send(res, 405, { error: "use POST" });
        if (url.searchParams.get("token") !== app.cfg.internalToken("hookToken") && req.headers["x-qcobrain-token"] !== app.cfg.internalToken("hookToken")) return send(res, 403, { error: "bad token" });
        const body = req.method === "POST" ? await readBody(req, 1e6).catch(() => ({})) : Object.fromEntries(url.searchParams);
        delete body.token;
        try { const r = app.automations.hook(m[1], body); return send(res, 202, { ok: true, run: r.id }); }
        catch (e) { return send(res, 409, { ok: false, error: e.message }); }
      }

      if (p.startsWith("/api/")) {
        const mutating = !["GET", "HEAD"].includes(req.method);
        if (mutating && req.headers["x-qcobrain"] !== "1") return send(res, 403, { error: "missing x-qcobrain header" });
        for (const r of routes) {
          if (r.method !== req.method) continue;
          const mm = r.rx.exec(p);
          if (!mm) continue;
          const body = mutating ? await readBody(req) : {};
          if (r.fn === "chat") return await handleChat(app, req, res, body);
          const out = await r.fn({ req, res, body, params: mm.groups || {}, query: url.searchParams });
          if (res.writableEnded) return;
          return send(res, 200, out ?? {});
        }
        return send(res, 404, { error: `no route ${req.method} ${p}` });
      }
      if (p === "/apps/connected") return serveStatic(res, "/connected.html") || send(res, 200, "App connected. You can close this tab.");
      if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, "method not allowed");
      if (p === "/" || p === "/index.html") return serveStatic(res, "/index.html") || send(res, 500, "ui/index.html is missing");
      if (serveStatic(res, decodeURIComponent(p))) return;
      return send(res, 404, "not found");
    } catch (e) {
      if (res.headersSent) { try { res.end(); } catch { /* closed */ } return; }
      const status = e instanceof HttpError ? e.status : e?.status || 500;
      return send(res, status, { error: String(e?.message || e) });
    }
  });
  server.requestTimeout = 0;
  server.headersTimeout = 60e3;
  return server;
}

/** Listen on the configured port, or the next free one. Returns the port. */
export function listen(server, host, port, tries = 12) {
  return new Promise((resolve, reject) => {
    const attempt = (p, left) => {
      const onErr = (e) => {
        server.off("listening", onOk);
        if (e.code === "EADDRINUSE" && left > 0) attempt(p + 1, left - 1);
        else reject(e);
      };
      const onOk = () => { server.off("error", onErr); resolve(server.address().port); };
      server.once("error", onErr);
      server.once("listening", onOk);
      server.listen(p, host);
    };
    attempt(port, tries);
  });
}
