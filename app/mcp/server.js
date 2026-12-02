// The brain as an MCP server. Three ways in:
//   - stdio (`qcobrain mcp`), for Claude Desktop, Claude Code, Cursor, Codex and other MCP apps;
//   - HTTP at /mcp/<brain token> while the app runs, for clients that speak streamable HTTP;
//   - HTTP at /mcp/run/<one-run token>, used internally when qcobrain drives Claude Code or Codex
//     as its engine, so their tool calls go through the same governed tools as every other model.
// Every call runs through the same brain rules (app/brain/governed.js) and approval gates.
import readline from "node:readline";
import { toolList, runTool, GROUPS } from "../agent/tools.js";
import { Governed } from "../brain/governed.js";
import { VERSION } from "../paths.js";
import { token } from "../util.js";

const PROTOCOLS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];

export function mcpInstructions(owner) {
  const who = owner || "the owner";
  return `qcobrain is ${who}'s second brain: plain files with sources and notes, where every note cites a verbatim quote from a registered source. Call brain_search first for anything about ${who}, their work, people or decisions, and cite verified notes by id in square brackets. Notes that fail verification are not facts. To remember something: brain_capture the raw material, then brain_write a note in wiki/ that cites it. App actions that send or change things outside the brain wait for ${who}'s approval in the qcobrain Inbox.`;
}

const ok = (id, result) => ({ jsonrpc: "2.0", id, result });
const fail = (id, code, message) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

/** Handle one JSON-RPC message. Returns the response object, or null for notifications. */
export async function handleRpc(msg, session) {
  if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
    return msg && msg.id != null ? fail(msg.id, -32600, "invalid request") : null;
  }
  const { id, method, params } = msg;
  const note = id === undefined || id === null;
  try {
    switch (method) {
      case "initialize": {
        const v = PROTOCOLS.includes(params?.protocolVersion) ? params.protocolVersion : PROTOCOLS[1];
        if (params?.clientInfo?.name && session.rt.actor.kind === "mcp") session.rt.actor.name = String(params.clientInfo.name).slice(0, 60);
        return ok(id, {
          protocolVersion: v,
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: "qcobrain", title: "qcobrain", version: VERSION },
          instructions: mcpInstructions(session.owner),
        });
      }
      case "ping": return note ? null : ok(id, {});
      case "tools/list":
        return ok(id, { tools: toolList(session.rt.groups).map((t) => ({ name: t.name, description: t.description, inputSchema: t.input_schema })) });
      case "tools/call": {
        const r = await runTool(String(params?.name || ""), params?.arguments ?? {}, session.rt);
        return ok(id, { content: [{ type: "text", text: r.content }], isError: !!r.isError });
      }
      case "resources/list": return ok(id, { resources: [] });
      case "prompts/list": return ok(id, { prompts: [] });
      default:
        if (method.startsWith("notifications/")) return null;
        return note ? null : fail(id, -32601, `method not found: ${method}`);
    }
  } catch (e) {
    return note ? null : fail(id, -32603, String(e?.message || e));
  }
}

/** A tool runtime for an outside MCP client (not a chat turn, not an automation). */
export function clientRuntime(app, name = "mcp client") {
  const observed = [];
  const actor = { kind: "mcp", name };
  const gov = new Governed(app.store, { actor, owner: app.cfg.get("owner"), userTexts: [], observed });
  return { app, gov, actor, observed, groups: GROUPS, autoApprove: [], maxOut: 20000, pendingApprovals: [] };
}

async function readBody(req, limit = 8e6) {
  const chunks = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > limit) throw new Error("request too large"); chunks.push(c); }
  return Buffer.concat(chunks).toString("utf8");
}

/** Streamable-HTTP transport (JSON responses, no server-initiated stream). */
export async function serveMcpHttp(req, res, session) {
  if (req.method === "GET" || req.method === "DELETE") { res.writeHead(405, { allow: "POST" }); return res.end(); }
  if (req.method !== "POST") { res.writeHead(405, { allow: "POST" }); return res.end(); }
  let msg;
  try { msg = JSON.parse(await readBody(req)); } catch { res.writeHead(400, { "content-type": "application/json" }); return res.end(JSON.stringify(fail(null, -32700, "parse error"))); }
  const headers = { "content-type": "application/json" };
  if (session.id) headers["mcp-session-id"] = session.id;
  if (Array.isArray(msg)) {
    const out = (await Promise.all(msg.map((m) => handleRpc(m, session)))).filter(Boolean);
    if (!out.length) { res.writeHead(202, headers); return res.end(); }
    res.writeHead(200, headers); return res.end(JSON.stringify(out));
  }
  const out = await handleRpc(msg, session);
  if (!out) { res.writeHead(202, headers); return res.end(); }
  res.writeHead(200, headers);
  res.end(JSON.stringify(out));
}

/** Sessions for outside clients on the persistent /mcp/<token> endpoint. */
export class McpSessions {
  constructor(app) { this.app = app; this.map = new Map(); }
  get(req) {
    const now = Date.now();
    for (const [k, s] of this.map) if (now - s.used > 2 * 3600e3) this.map.delete(k);
    let sid = String(req.headers["mcp-session-id"] || "");
    let s = sid && this.map.get(sid);
    if (!s) {
      sid = sid || token(12);
      s = { id: sid, owner: this.app.cfg.get("owner"), rt: clientRuntime(this.app), used: now };
      this.map.set(sid, s);
    }
    s.used = now;
    return s;
  }
}

/** stdio transport: one JSON-RPC message per line on stdin/stdout. Logs go to stderr. */
export function serveStdio(app) {
  const session = { id: null, owner: app.cfg.get("owner"), rt: clientRuntime(app) };
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  let queue = Promise.resolve();
  rl.on("line", (line) => {
    if (!line.trim()) return;
    queue = queue.then(async () => {
      let msg;
      try { msg = JSON.parse(line); } catch { process.stdout.write(JSON.stringify(fail(null, -32700, "parse error")) + "\n"); return; }
      const msgs = Array.isArray(msg) ? msg : [msg];
      const out = (await Promise.all(msgs.map((m) => handleRpc(m, session)))).filter(Boolean);
      if (out.length) process.stdout.write(JSON.stringify(Array.isArray(msg) ? out : out[0]) + "\n");
    });
  });
  rl.on("close", () => { queue.then(() => process.exit(0)); });
}
