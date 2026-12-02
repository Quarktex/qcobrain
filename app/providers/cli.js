// Subscription engines: your own Claude Code ("Claude account") or Codex CLI ("ChatGPT account"),
// run as a subprocess on your machine. qcobrain never sees or stores your login: you sign in
// through each vendor's own CLI, and qcobrain only starts that CLI with the brain's tools
// attached over MCP (a localhost URL with a one-run token).
import { spawn, execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export function findBin(name) {
  const win = process.platform === "win32";
  const exts = win ? (process.env.PATHEXT || ".EXE;.CMD;.BAT").split(";").map((e) => e.toLowerCase()) : [""];
  const home = os.homedir();
  const dirs = [...(process.env.PATH || "").split(path.delimiter), path.join(home, ".local", "bin"), path.join(home, ".claude", "local"),
    "/opt/homebrew/bin", "/usr/local/bin", path.join(home, ".npm-global", "bin"), path.join(home, ".bun", "bin"),
    ...(win ? [path.join(process.env.APPDATA || "", "npm")] : [])];
  for (const d of dirs) {
    if (!d) continue;
    for (const e of exts) {
      const p = path.join(d, name + e);
      try { fs.accessSync(p, fs.constants.X_OK); if (fs.statSync(p).isFile()) return p; } catch { /* next */ }
    }
  }
  return null;
}

function childEnv() {
  const env = { ...process.env };
  // Use the CLI's own sign-in (your subscription), not an API key that happens to be set,
  // and allow running even when qcobrain itself was started from inside a Claude Code session.
  for (const k of ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "CLAUDECODE", "CLAUDE_CODE_ENTRYPOINT", "OPENAI_API_KEY", "CODEX_API_KEY"]) delete env[k];
  return env;
}

function run(bin, args, { cwd, input, signal, onLine }) {
  const win = process.platform === "win32" && /\.(cmd|bat)$/i.test(bin);
  const q = (a) => (a === "" ? '""' : /[\s"&|<>^]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a);
  const child = spawn(win ? `"${bin}"` : bin, win ? args.map(q) : args, { cwd, env: childEnv(), shell: win, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
  let stderr = "", buf = "";
  const kill = () => { try { child.kill("SIGTERM"); } catch { /* gone */ } };
  signal?.addEventListener("abort", kill, { once: true });
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf("\n")) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (line) onLine(line); }
  });
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (d) => { stderr = (stderr + d).slice(-4000); });
  child.stdin.on("error", () => {});
  child.stdin.end(input ?? "");
  return new Promise((resolve) => {
    child.on("error", (e) => resolve({ code: -1, stderr: String(e.message) }));
    child.on("close", (code) => { if (buf.trim()) onLine(buf.trim()); signal?.removeEventListener("abort", kill); resolve({ code, stderr }); });
  });
}

const toolText = (c) => (typeof c === "string" ? c : Array.isArray(c) ? c.map((x) => (x.type === "text" ? x.text : x.type ? `[${x.type}]` : JSON.stringify(x))).join("\n") : c == null ? "" : JSON.stringify(c));
const PREFIX = "mcp__qcobrain__";

export class ClaudeCodeEngine {
  constructor({ model, tmpDir }) { this.kind = "cli"; this.model = model; this.tmpDir = tmpDir; this.label = "Claude account"; }

  async run({ system, prompt, sessionId, resume, mcpUrl, cwd, signal, onEvent }) {
    const bin = findBin("claude");
    if (!bin) throw new Error("Claude Code is not installed. On the Connect page, follow the steps for 'Claude account'.");
    fs.mkdirSync(this.tmpDir, { recursive: true });
    const tag = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const mcpFile = path.join(this.tmpDir, `mcp-${tag}.json`);
    const sysFile = path.join(this.tmpDir, `system-${tag}.txt`);
    fs.writeFileSync(mcpFile, JSON.stringify({ mcpServers: { qcobrain: { type: "http", url: mcpUrl } } }), { mode: 0o600 });
    fs.writeFileSync(sysFile, system, { mode: 0o600 });
    const args = ["-p", "--output-format", "stream-json", "--verbose", "--include-partial-messages",
      "--tools", "", "--mcp-config", mcpFile, "--strict-mcp-config", "--allowedTools", "mcp__qcobrain",
      "--setting-sources", "", "--disable-slash-commands", "--system-prompt-file", sysFile,
      ...(this.model ? ["--model", this.model] : []),
      ...(resume ? ["--resume", resume] : ["--session-id", sessionId])];
    let text = "", result = null, sid = resume || sessionId, sawStream = new Set();
    const blocks = new Map();
    const cleanup = () => { for (const f of [mcpFile, sysFile]) try { fs.unlinkSync(f); } catch { /* already gone */ } };
    const { code, stderr } = await run(bin, args, {
      cwd, input: prompt, signal,
      onLine: (line) => {
        let ev;
        try { ev = JSON.parse(line); } catch { return; }
        if (ev.session_id) sid = ev.session_id;
        if (ev.type === "system" && ev.subtype === "init") {
          const s = (ev.mcp_servers || []).find((x) => x.name === "qcobrain");
          if (s && s.status !== "connected") onEvent({ type: "notice", text: `(qcobrain tools did not connect to Claude Code: ${s.status})` });
        } else if (ev.type === "stream_event") {
          const e = ev.event || {};
          if (e.type === "message_start") { if (e.message?.id) sawStream.add(e.message.id); onEvent({ type: "message_start" }); }
          else if (e.type === "content_block_start") {
            const b = e.content_block || {};
            if (b.type === "tool_use") { blocks.set(e.index, b.id); onEvent({ type: "tool_start", id: b.id, name: String(b.name).replace(PREFIX, "") }); }
            else blocks.delete(e.index);
          } else if (e.type === "content_block_delta") {
            if (e.delta?.type === "text_delta") { text += e.delta.text; onEvent({ type: "text", delta: e.delta.text }); }
            else if (e.delta?.type === "input_json_delta" && blocks.has(e.index)) onEvent({ type: "tool_args", id: blocks.get(e.index), delta: e.delta.partial_json });
          } else if (e.type === "content_block_stop" && blocks.has(e.index)) { onEvent({ type: "tool_end", id: blocks.get(e.index) }); blocks.delete(e.index); }
        } else if (ev.type === "assistant" && ev.message && !sawStream.has(ev.message.id)) {
          onEvent({ type: "message_start" });
          for (const b of ev.message.content || []) {
            if (b.type === "text" && b.text) { text += b.text; onEvent({ type: "text", delta: b.text }); }
            if (b.type === "tool_use") { onEvent({ type: "tool_start", id: b.id, name: String(b.name).replace(PREFIX, "") }); onEvent({ type: "tool_args", id: b.id, delta: JSON.stringify(b.input || {}) }); onEvent({ type: "tool_end", id: b.id }); }
          }
        } else if (ev.type === "user" && ev.message) {
          for (const b of ev.message.content || []) if (b.type === "tool_result") onEvent({ type: "tool_result", id: b.tool_use_id, content: toolText(b.content), isError: !!b.is_error });
        } else if (ev.type === "result") result = ev;
      },
    }).finally(cleanup);
    if (signal?.aborted) return { sessionId: sid, text, aborted: true };
    if (!result || result.is_error) {
      const msg = result?.result || result?.subtype || stderr.trim().split("\n").slice(-3).join(" ") || `claude exited with code ${code}`;
      throw new Error(/login|auth|credential|401/i.test(msg) ? `Claude Code is not signed in (${msg.slice(0, 200)}). Use 'Sign in' on the Connect page.` : `Claude Code: ${msg.slice(0, 500)}`);
    }
    if (!text && result.result) { text = result.result; onEvent({ type: "message_start" }); onEvent({ type: "text", delta: text }); }
    const u = result.usage || {};
    return { sessionId: sid, text, usage: { in: (u.input_tokens || 0) + (u.cache_read_input_tokens || 0), out: u.output_tokens || 0, cached: u.cache_read_input_tokens || 0 }, costUsd: result.total_cost_usd };
  }
}

// Codex features that would hand the model tools beyond the brain's own: a shell, a browser,
// computer use, plugins and apps, image generation, sub-agents, hooks. Each run turns them off with
// `-c features.<name>=false` (a Codex version without one of them ignores it), and
// `--ignore-user-config` keeps your own Codex settings, MCP servers and plugins out of the run, so
// the model sees the brain's tools and nothing else, as with the Claude account. Code mode stays
// on: Codex runs every tool call through it, and its JavaScript has no file, process or network
// access of its own (checked with Codex 0.160).
export const CODEX_OFF = ["shell_tool", "unified_exec", "apps", "plugins", "remote_plugin",
  "browser_use", "browser_use_external", "browser_use_full_cdp_access", "in_app_browser", "computer_use",
  "image_generation", "multi_agent", "hooks", "skill_search", "skill_mcp_dependency_install", "tool_suggest",
  "sleep_tool", "view_image", "goals"];

export function codexArgs({ cwd, mcpUrl, model }) {
  return ["exec", "--json", "--ignore-user-config", "--ignore-rules", "--skip-git-repo-check", "--ephemeral",
    "--sandbox", "read-only", "-C", cwd,
    "-c", 'approval_policy="never"', "-c", "project_doc_max_bytes=0", "-c", 'web_search="disabled"',
    ...CODEX_OFF.flatMap((f) => ["-c", `features.${f}=false`]),
    // The brain's own tools run without a prompt (the brain enforces its rules itself, and app
    // actions that change something still wait in the Inbox); without this, Codex refuses them.
    "-c", `mcp_servers.qcobrain.url=${JSON.stringify(mcpUrl)}`,
    "-c", 'mcp_servers.qcobrain.default_tools_approval_mode="approve"',
    ...(model ? ["-m", model] : []), "-"];
}

// Codex passes API failures through as a JSON string; keep the sentence a person can act on.
function codexError(msg) {
  try { const j = JSON.parse(msg); return String(j?.error?.message || j?.message || msg); } catch { return msg; }
}

export class CodexEngine {
  constructor({ model }) { this.kind = "cli"; this.model = model; this.label = "ChatGPT account"; }

  async run({ system, prompt, mcpUrl, cwd, signal, onEvent }) {
    const bin = findBin("codex");
    if (!bin) throw new Error("Codex CLI is not installed. On the Connect page, follow the steps for 'ChatGPT account'.");
    // Codex has no flag for a system prompt that works everywhere (a long -c value breaks the
    // Windows command line), so qcobrain's instructions lead the prompt on stdin.
    const input = system
      ? `These instructions come from qcobrain, the app you are running inside. Follow them over your usual coding habits.\n\n${system}\n\n=====\n\n${prompt}`
      : prompt;
    let text = "", usage = null, failure = null;
    const { code, stderr } = await run(bin, codexArgs({ cwd, mcpUrl, model: this.model }), {
      cwd, input, signal,
      onLine: (line) => {
        let ev;
        try { ev = JSON.parse(line); } catch { return; }
        const it = ev.item || {};
        if (ev.type === "item.started" && it.type === "mcp_tool_call") {
          onEvent({ type: "tool_start", id: it.id, name: it.tool });
          onEvent({ type: "tool_args", id: it.id, delta: JSON.stringify(it.arguments || {}) });
          onEvent({ type: "tool_end", id: it.id });
        } else if (ev.type === "item.completed" && it.type === "mcp_tool_call") {
          onEvent({ type: "tool_result", id: it.id, content: it.error ? String(it.error.message || it.error) : toolText(it.result?.content ?? it.result), isError: !!it.error || it.status === "failed" });
        } else if (ev.type === "item.started" && it.type === "command_execution") {
          onEvent({ type: "tool_start", id: it.id, name: "shell" });
          onEvent({ type: "tool_args", id: it.id, delta: JSON.stringify({ command: it.command }) });
          onEvent({ type: "tool_end", id: it.id });
        } else if (ev.type === "item.completed" && it.type === "command_execution") {
          onEvent({ type: "tool_result", id: it.id, content: String(it.aggregated_output || "").slice(0, 4000), isError: it.exit_code ? true : false });
        } else if (ev.type === "item.completed" && it.type === "agent_message" && it.text) {
          onEvent({ type: "message_start" });
          text += (text ? "\n\n" : "") + it.text;
          onEvent({ type: "text", delta: it.text });
        } else if (ev.type === "turn.completed") usage = ev.usage;
        else if (ev.type === "turn.failed") failure = ev.error?.message || "turn failed";
        else if (ev.type === "error") failure = ev.message || "error";
      },
    });
    if (signal?.aborted) return { text, aborted: true };
    if (failure || (code !== 0 && !text)) {
      if (/unexpected argument|unrecognized option/i.test(stderr)) throw new Error("This Codex CLI is too old for qcobrain. Update it with: npm install -g @openai/codex");
      const msg = codexError(failure || stderr.trim().split("\n").slice(-3).join(" ") || `codex exited with code ${code}`);
      throw new Error(/not (logged|signed) in|login|401|unauthori/i.test(msg) ? `Codex is not signed in (${msg.slice(0, 200)}). Use 'Sign in' on the Connect page.` : `Codex: ${msg.slice(0, 500)}`);
    }
    return { text, usage: { in: usage?.input_tokens || 0, out: usage?.output_tokens || 0, cached: usage?.cached_input_tokens || 0 } };
  }
}

function execText(bin, args, timeout = 10e3) {
  return new Promise((resolve) => {
    const win = process.platform === "win32" && /\.(cmd|bat)$/i.test(bin);
    execFile(bin, args, { timeout, env: childEnv(), shell: win, windowsHide: true }, (err, stdout, stderr) => resolve({ ok: !err, out: String(stdout || ""), err: String(stderr || (err && err.message) || "") }));
  });
}

export async function claudeStatus() {
  const bin = findBin("claude");
  if (!bin) return { installed: false, loggedIn: false };
  const r = await execText(bin, ["auth", "status"]);
  try {
    const j = JSON.parse(r.out);
    return { installed: true, loggedIn: !!j.loggedIn, method: j.authMethod, plan: j.subscriptionType || null };
  } catch {
    return { installed: true, loggedIn: /logged in|signed in/i.test(r.out) && !/not (logged|signed) in/i.test(r.out) };
  }
}

export async function codexStatus() {
  const bin = findBin("codex");
  if (!bin) return { installed: false, loggedIn: false };
  const r = await execText(bin, ["login", "status"]);
  const out = (r.out + "\n" + r.err).trim();
  return { installed: true, loggedIn: /logged in/i.test(out) && !/not logged in/i.test(out), method: /chatgpt/i.test(out) ? "ChatGPT" : /api key/i.test(out) ? "API key" : null };
}

/** Open the vendor's own sign-in in a terminal window. qcobrain never sees the login. */
export function openLogin(which) {
  const command = which === "codex" ? "codex login" : "claude auth login";
  try {
    if (process.platform === "darwin") {
      spawn("osascript", ["-e", `tell application "Terminal" to do script "${command}"`, "-e", 'tell application "Terminal" to activate'], { stdio: "ignore", detached: true }).unref();
      return { opened: true, command };
    }
    if (process.platform === "win32") {
      spawn("cmd.exe", ["/c", "start", "cmd", "/k", command], { stdio: "ignore", detached: true, windowsHide: false }).unref();
      return { opened: true, command };
    }
    for (const term of ["x-terminal-emulator", "gnome-terminal", "konsole", "xterm"]) {
      const t = findBin(term);
      if (t) { spawn(t, term === "gnome-terminal" ? ["--", "bash", "-lc", `${command}; exec bash`] : ["-e", `bash -lc '${command}; exec bash'`], { stdio: "ignore", detached: true }).unref(); return { opened: true, command }; }
    }
  } catch { /* fall through */ }
  return { opened: false, command };
}

export const INSTALL = {
  claude: "npm install -g @anthropic-ai/claude-code",
  codex: "npm install -g @openai/codex",
};
