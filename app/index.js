// createApp: one brain, its settings, its tools, its automations, and (optionally) the local
// web app. Used by `qcobrain start`, `qcobrain mcp`, `qcobrain run` and the tests.
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { brainPaths, VERSION } from "./paths.js";
import { Config } from "./config.js";
import { BrainStore } from "./brain/governed.js";
import { Composio } from "./apps/composio.js";
import { Approvals, Notifications, RunLog } from "./automations/stores.js";
import { Automations } from "./automations/index.js";
import { McpSessions } from "./mcp/server.js";
import { Threads } from "./server/chat.js";
import { createServer, listen } from "./server/http.js";
import { writeJson } from "./util.js";

function desktopNotify(title, message) {
  try {
    if (process.platform === "darwin") {
      spawn("osascript", ["-e", "on run argv", "-e", "display notification (item 2 of argv) with title (item 1 of argv)", "-e", "end run", String(title).slice(0, 120), String(message || "").slice(0, 240)], { stdio: "ignore", detached: true }).unref();
    } else if (process.platform === "linux") {
      spawn("notify-send", [String(title).slice(0, 120), String(message || "").slice(0, 240)], { stdio: "ignore", detached: true }).on("error", () => {}).unref();
    }
  } catch { /* best effort */ }
}

export async function createApp({ brain, serve = false, scheduler = false, port, host, ephemeral = false } = {}) {
  const paths = brainPaths(path.resolve(brain));
  for (const d of [paths.state, paths.threads, paths.runs, paths.tmp]) fs.mkdirSync(d, { recursive: true });
  const ignore = path.join(paths.state, ".gitignore");
  if (!fs.existsSync(ignore)) fs.writeFileSync(ignore, "# qcobrain's private state for this machine: settings, keys, chats, run logs.\n*\n");

  const cfg = new Config(paths.brain);
  const store = new BrainStore(paths.brain);
  const app = {
    version: VERSION, brain: paths.brain, paths, cfg, store,
    approvals: new Approvals(paths.approvals),
    notifications: new Notifications(paths.inbox),
    runs: new RunLog(paths.runs),
    threads: new Threads(paths.threads),
    mcpRuns: new Map(),
    activeChats: new Set(),
    baseUrl: "", port: null, server: null,
    allowedHosts: new Set(), allowedOrigins: new Set(),
  };
  app.apps = new Composio(cfg);
  app.automations = new Automations(app);
  app.mcpSessions = new McpSessions(app);

  app.notify = (n) => {
    const x = app.notifications.add(n);
    if (cfg.get("notifications.desktop") !== false && serve && !ephemeral) desktopNotify(`qcobrain: ${x.title}`, x.message);
    return x;
  };

  /** Approve (and run) or reject an action that waits in the Inbox. */
  app.decideApproval = async (id, decision) => {
    const a = await app.approvals.decide(id, decision, async (ap) => {
      if (ap.kind === "app" || ap.kind === "workflow-app") {
        const r = await app.apps.execute(ap.tool_slug, ap.arguments || {});
        if (r && r.successful === false) throw new Error(JSON.stringify(r.error ?? r).slice(0, 2000));
        return JSON.stringify(r?.data ?? r);
      }
      return "approved";
    });
    if (a && String(a.kind).startsWith("workflow")) app.automations.resumeAfterApproval(a).catch(() => {});
    return a;
  };

  if (serve) {
    const h = host || cfg.get("server.host") || "127.0.0.1";
    if (!["127.0.0.1", "localhost", "::1"].includes(h)) throw new Error("qcobrain only listens on this computer (127.0.0.1)");
    app.server = createServer(app);
    app.port = await listen(app.server, h, port ?? (cfg.get("server.port") || 4747));
    app.baseUrl = `http://127.0.0.1:${app.port}`;
    for (const n of ["127.0.0.1", "localhost", "[::1]"]) { app.allowedHosts.add(`${n}:${app.port}`); app.allowedOrigins.add(`http://${n}:${app.port}`); }
    app.apps.callbackUrl = `${app.baseUrl}/apps/connected`;
    if (!ephemeral) writeJson(path.join(paths.state, "server.json"), { pid: process.pid, port: app.port, url: app.baseUrl, version: VERSION, started: new Date().toISOString() });
  }
  if (scheduler) app.automations.startScheduler();

  app.close = async () => {
    app.automations.stopScheduler();
    for (const c of app.activeChats) c.abort();
    if (app.server) {
      await new Promise((r) => { app.server.close(() => r()); app.server.closeAllConnections?.(); });
      if (!ephemeral) try { fs.rmSync(path.join(paths.state, "server.json"), { force: true }); } catch { /* gone */ }
    }
  };
  return app;
}
