// "Use your brain in other apps": ready-to-paste MCP setups for Claude Code, Claude Desktop,
// Cursor, Codex and any MCP client. stdio setups work without the app running; the HTTP
// endpoint needs the app running.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { APP_ROOT } from "./paths.js";

/**
 * The node binary as the PATH names it (for example /opt/homebrew/bin/node), not the versioned
 * file it resolves to (/opt/homebrew/Cellar/node/26.1.0/bin/node), so a pasted setup keeps
 * working after node is upgraded.
 */
export function stableNodePath(execPath = process.execPath, envPath = process.env.PATH || "") {
  let real;
  try { real = fs.realpathSync(execPath); } catch { return execPath; }
  const name = path.basename(execPath);
  for (const dir of envPath.split(path.delimiter)) {
    if (!dir || !path.isAbsolute(dir)) continue;
    const cand = path.join(dir, name);
    try { if (fs.realpathSync(cand) === real) return cand; } catch { /* not here */ }
  }
  return execPath;
}

export function clientSnippets(app) {
  const node = stableNodePath();
  const bin = path.join(APP_ROOT, "bin", "qcobrain.js");
  const args = [bin, "mcp", "--brain", app.brain];
  const q = (s) => (/[\s"'$`\\]/.test(s) ? `"${s.replace(/(["\\$`])/g, "\\$1")}"` : s);
  const shell = [node, ...args].map(q).join(" ");
  const json = JSON.stringify({ mcpServers: { qcobrain: { command: node, args } } }, null, 2);
  const home = os.homedir();
  const desktopConfig = process.platform === "darwin" ? path.join(home, "Library", "Application Support", "Claude", "claude_desktop_config.json")
    : process.platform === "win32" ? path.join(process.env.APPDATA || path.join(home, "AppData", "Roaming"), "Claude", "claude_desktop_config.json")
    : path.join(home, ".config", "Claude", "claude_desktop_config.json");
  const http = app.baseUrl ? `${app.baseUrl}/mcp/${app.cfg.internalToken("mcpToken")}` : null;
  return {
    clients: [
      { id: "claude-code", name: "Claude Code", how: "Run this once in a terminal:", code: `claude mcp add --scope user qcobrain -- ${shell}` },
      { id: "claude-desktop", name: "Claude Desktop", how: `Add this to ${desktopConfig} (merge with any servers already there), then restart Claude Desktop:`, code: json },
      { id: "cursor", name: "Cursor", how: `Add this to ${path.join(home, ".cursor", "mcp.json")}:`, code: json },
      { id: "codex", name: "Codex CLI", how: "Run this once in a terminal:", code: `codex mcp add qcobrain -- ${shell}` },
      ...(http ? [{ id: "http", name: "Any app (HTTP, while qcobrain runs)", how: "Streamable HTTP endpoint. The token in the URL is a password; keep it private.", code: http, secret: true }] : []),
    ],
    webhooks: app.baseUrl ? { url: `${app.baseUrl}/hooks/<automation-name>?token=${app.cfg.internalToken("hookToken")}`, note: "POST JSON to run an automation that has triggers: webhook: true. Reachable from this computer only, unless you put a tunnel in front of it." } : null,
  };
}
