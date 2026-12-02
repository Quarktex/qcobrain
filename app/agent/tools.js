// Every tool a model can call, in one registry shared by the chat agent, loops, workflows and
// the MCP server. Tools are grouped; a run only sees the groups it is allowed. The tool list is
// identical across a conversation (stable prompt cache, valid thinking blocks); tools that are
// not set up yet answer with how to set them up instead of disappearing.
import dns from "node:dns/promises";
import net from "node:net";
import { GuardError } from "../brain/governed.js";
import { AppsError, classifySlug, flattenStrings } from "../apps/composio.js";
import { checkSchema, truncate } from "../util.js";

const S = (properties, required = []) => ({ type: "object", properties, required });
const str = (description) => ({ type: "string", description });
const int = (description) => ({ type: "integer", description });

export const TOOLS = [];
const def = (group, name, description, input_schema, run) => TOOLS.push({ group, name, description, input_schema, run });

// ---------------- brain ----------------
def("brain", "brain_search",
  "Search the brain with CiteGate. Returns only notes whose citations verify against their sources, plus the notes that failed verification. Use this first for any question about the owner, their work, their decisions or anything they told the brain.",
  S({ query: str("What to look for, in plain words"), hops: int("Graph hops to follow from the best matches (0-3, default 1)"), trust: { type: "string", enum: ["third-party", "audit", "own-artifact", "self"], description: "Lowest source trust tier to include (default third-party: everything)" } }, ["query"]),
  (a, rt) => rt.gov.search({ query: a.query, hops: Math.max(0, Math.min(3, a.hops ?? 1)), trust: a.trust }));

def("brain", "brain_read", "Read a text file in the brain (path relative to the brain root, e.g. wiki/x.md, INDEX.md, context/state.md). Notes that fail verification come back with a warning.",
  S({ path: str("File path relative to the brain"), start_line: int("Optional 1-based line to start from, for long files") }, ["path"]),
  (a, rt) => rt.gov.read(a));

def("brain", "brain_list", "List files and folders in the brain.",
  S({ path: str("Folder relative to the brain (default: the root)"), depth: int("How deep to list (default 2)") }),
  (a, rt) => rt.gov.list({ path: a.path || ".", depth: Math.max(1, Math.min(4, a.depth ?? 2)) }));

def("brain", "brain_grep", "Search file contents in the brain with a case-insensitive regular expression. Returns path:line: text.",
  S({ pattern: str("Regular expression"), path: str("Folder or file to search (default: the whole brain)") }, ["pattern"]),
  (a, rt) => rt.gov.grep(a));

def("brain", "brain_write", "Create a file, or overwrite one you have read in this run. Wiki notes are verified the moment they are written. Sources can't be written this way; use brain_capture.",
  S({ path: str("File path relative to the brain"), content: str("The full file content") }, ["path", "content"]),
  (a, rt) => rt.gov.write(a));

def("brain", "brain_append", "Append text to a file (creates it if missing). Use this to add a row to a log or a table.",
  S({ path: str("File path relative to the brain"), content: str("Text to append, usually starting with a newline") }, ["path", "content"]),
  (a, rt) => rt.gov.append(a));

def("brain", "brain_replace", "Replace every exact occurrence of `old` with `new` in a file.",
  S({ path: str("File path relative to the brain"), old: str("Exact text to find, including line breaks"), new: str("Replacement text") }, ["path", "old", "new"]),
  (a, rt) => rt.gov.replace(a));

def("brain", "brain_capture",
  "Keep raw material as a new source: saved verbatim under sources/, hashed and registered, so notes can cite it. kind=self: the owner's own words from this chat, copied exactly. kind=web: text copied exactly from a web_fetch result in this run. kind=app: text copied exactly from an apps_run result in this run. kind=file: copy a file already in the brain (e.g. inbox/x.md). Returns the source key and hash to cite.",
  S({ kind: { type: "string", enum: ["self", "web", "app", "file"], description: "Where the text came from" }, text: str("The exact text to keep (self, web, app)"), title: str("Short title for the file name"), folder: str("Folder under sources/ (default by kind)"), url: str("For kind=web: the page URL"), from: str("For kind=file: path of the file in the brain") }, ["kind"]),
  (a, rt) => rt.gov.capture(a));

def("brain", "brain_verify", "Check citations. With a note id: its proofs. Without: how many notes verify and which fail.",
  S({ note: str("Note id (optional)") }),
  (a, rt) => rt.gov.verify(a));

def("brain", "brain_archive", "Archive a note you (an agent) wrote: moves it to archives/. Never works on pinned notes or notes the owner wrote. Nothing is ever deleted.",
  S({ id: str("Note id"), reason: str("Why, in one line") }, ["id"]),
  (a, rt) => rt.gov.archive(a));

def("brain", "brain_hash", "sha256[:12] of a file, as the source registry records it.",
  S({ path: str("File path relative to the brain") }, ["path"]),
  (a, rt) => rt.gov.hash(a));

// ---------------- web ----------------
def("web", "web_fetch", "Fetch a public web page as plain text. Capture what matters with brain_capture kind=web.",
  S({ url: str("http(s) URL"), max_chars: int("Most characters to return (default 20000)") }, ["url"]),
  (a, rt) => webFetch(a, rt));

// ---------------- apps (Composio) ----------------
def("apps", "apps_search", "Find app actions (Gmail, Slack, GitHub, Notion, Calendar, Sheets and 1000+ more) for a task. Returns tool slugs, what they need, and whether the app is connected.",
  S({ query: str("The task in plain English, e.g. 'list unread emails from today'"), known_fields: str("Optional known inputs as key:value pairs, e.g. 'channel_name:general'") }, ["query"]),
  async (a, rt) => JSON.stringify(await apps(rt).search(a.query, a.known_fields, rt.signal)));

def("apps", "apps_tool_schema", "Get the exact input schema for app tool slugs before running them.",
  S({ tool_slugs: { type: "array", items: { type: "string" }, description: "Tool slugs from apps_search" } }, ["tool_slugs"]),
  async (a, rt) => JSON.stringify(await apps(rt).schemas(a.tool_slugs, rt.signal)));

def("apps", "apps_run",
  "Run one app action. Reading (list, get, search, fetch) runs straight away. Anything that sends, creates, changes or deletes something outside the brain waits for the owner's approval in the Inbox, unless this automation pre-approved that exact slug.",
  S({ tool_slug: str("Tool slug, e.g. GMAIL_FETCH_EMAILS"), arguments: { type: "object", description: "Arguments matching the tool's schema" }, reason: str("One line on why, shown to the owner when approval is needed") }, ["tool_slug"]),
  (a, rt) => appsRun(a, rt));

def("apps", "apps_connect", "Get a link the owner opens to connect an app (OAuth through Composio). Show the link to the owner; never open it yourself.",
  S({ toolkit: str("Toolkit slug, e.g. gmail, slack, github, notion, googlecalendar") }, ["toolkit"]),
  async (a, rt) => { const l = await apps(rt).link(String(a.toolkit).toLowerCase(), rt.signal); return `Ask the owner to open this link to connect ${a.toolkit}: ${l.url}`; });

def("apps", "apps_connected", "List the apps that are connected and ready.",
  S({}),
  async (a, rt) => { const { items } = await apps(rt).toolkits({ connectedOnly: true, limit: 200 }, rt.signal); const c = items.filter((x) => x.connected); return c.length ? c.map((x) => `${x.slug} (${x.name})`).join("\n") : "No apps connected yet. Use apps_connect to get a link for the owner."; });

// ---------------- automations ----------------
def("automations", "automations_list", "List loops and workflows: name, on/off, schedule, next run, last result.",
  S({}),
  (a, rt) => JSON.stringify(rt.app.automations.summary(), null, 1));

def("automations", "automation_create",
  "Create a loop: an agent that runs on a schedule or trigger with the given instructions. It is saved in loops/<name>.md and starts switched off; the owner turns it on in Automations.",
  S({
    name: str("Short kebab-case name"), description: str("One line on what it does"), prompt: str("The instructions for each run"),
    schedule: str("When to run: 'every 30m', 'daily 08:00', 'weekdays 09:30', 'weekly mon 09:00' or a cron line. Omit for trigger-only."),
    watch: str("Optional folder in the brain whose changes trigger a run, e.g. inbox/"),
    tools: { type: "array", items: { type: "string", enum: ["brain", "web", "apps", "notify"] }, description: "Tool groups it may use (default brain, notify)" },
    writes: { type: "string", enum: ["none", "inbox", "notes"], description: "What it may change in the brain (default notes)" },
    auto_approve: { type: "array", items: { type: "string" }, description: "App tool slugs it may run without asking, e.g. SLACK_SEND_MESSAGE. Leave empty unless the owner asked." },
  }, ["name", "prompt"]),
  (a, rt) => rt.app.automations.createLoop(a));

def("automations", "automation_run", "Run a loop or workflow now, in the background. Returns the run id.",
  S({ name: str("Loop or workflow name") }, ["name"]),
  (a, rt) => { const r = rt.app.automations.runNow(a.name, { trigger: `manual from ${rt.actor.kind}` }); return `started ${r.id}. Its result will appear under Automations > Runs.`; });

// ---------------- notify ----------------
def("notify", "notify", "Send the owner a short notification (shows in the Inbox and as a desktop notification).",
  S({ title: str("Short title"), message: str("The message") }, ["title"]),
  (a, rt) => { rt.app.notify({ title: a.title, message: a.message, from: rt.actor.name || rt.actor.kind }); return "ok: notified"; });

export const GROUPS = ["brain", "web", "apps", "automations", "notify"];
const byName = new Map(TOOLS.map((t) => [t.name, t]));

export function toolList(groups) {
  const g = new Set(groups || GROUPS);
  return TOOLS.filter((t) => g.has(t.group));
}

function apps(rt) {
  if (!rt.app.apps.enabled) throw new AppsError("Apps are not connected yet. Tell the owner to open Apps in qcobrain and add their Composio API key (free at composio.dev), then connect the apps they want.");
  return rt.app.apps;
}

async function appsRun(a, rt) {
  const slug = String(a.tool_slug || "").toUpperCase().trim();
  if (!/^[A-Z0-9_]+$/.test(slug)) return "error: tool_slug must look like GMAIL_FETCH_EMAILS";
  if (slug.startsWith("COMPOSIO_")) return "error: use apps_search, apps_tool_schema and apps_connect instead of COMPOSIO_ meta tools";
  apps(rt);
  const kind = classifySlug(slug);
  if (kind === "write" && !(rt.autoApprove || []).includes(slug)) {
    const ap = rt.app.approvals.create({
      kind: "app", title: slug, reason: a.reason || "", tool_slug: slug, arguments: a.arguments || {},
      actor: rt.actor.name || rt.actor.kind, actorKind: rt.actor.kind, threadId: rt.threadId || null, runId: rt.runId || null,
    });
    rt.pendingApprovals?.push(ap.id);
    return `PENDING APPROVAL ${ap.id}: ${slug} acts outside the brain, so it waits for the owner's OK in the Inbox. Do not call it again in this run. Tell the owner it is waiting for their approval.`;
  }
  const r = await rt.app.apps.execute(slug, a.arguments || {}, rt.signal);
  const data = r?.data ?? r;
  const failed = r && r.successful === false;
  const text = JSON.stringify(failed ? { error: r.error, data } : data);
  if (!failed) rt.observed.push({ kind: "app", tool: slug, text, flat: flattenStrings(data).join("\n") });
  return (failed ? "error: " : "") + text;
}

// ---------------- web fetch with private-network guard ----------------
function privateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const v = ip.toLowerCase();
  if (v.startsWith("::ffff:")) return privateIp(v.slice(7));
  return v === "::1" || v === "::" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80");
}

async function checkHost(u) {
  if (!/^https?:$/.test(u.protocol)) throw new GuardError("only http and https URLs");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) throw new GuardError("web_fetch can't reach this machine or the local network");
  const addrs = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true });
  if (addrs.some((x) => privateIp(x.address))) throw new GuardError("web_fetch can't reach this machine or the local network");
}

export function htmlToText(html) {
  let s = html.replace(/<(script|style|noscript|svg|template|iframe)[\s\S]*?<\/\1>/gi, " ").replace(/<!--[\s\S]*?-->/g, " ");
  const title = (/<title[^>]*>([\s\S]*?)<\/title>/i.exec(s) || [])[1];
  s = s.replace(/<(br|hr)\s*\/?>/gi, "\n").replace(/<\/(p|div|section|article|header|footer|li|tr|h[1-6]|blockquote|pre|table|ul|ol)>/gi, "\n").replace(/<li[^>]*>/gi, "\n- ").replace(/<h([1-6])[^>]*>/gi, (m, n) => "\n" + "#".repeat(+n) + " ");
  s = s.replace(/<[^>]+>/g, "");
  const ent = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", mdash: "-", ndash: "-", hellip: "...", rsquo: "'", lsquo: "'", rdquo: '"', ldquo: '"' };
  s = s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => {
    if (e[0] === "#") { const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m; }
    return ent[e.toLowerCase()] ?? m;
  });
  s = s.split("\n").map((l) => l.replace(/[ \t\f\v\r]+/g, " ").trim()).join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return (title ? `# ${title.trim()}\n\n` : "") + s;
}

async function webFetch({ url, max_chars }, rt) {
  let u;
  try { u = new URL(url); } catch { return "error: not a valid URL"; }
  for (let hop = 0; hop < 6; hop++) {
    await checkHost(u);
    const res = await fetch(u, { redirect: "manual", signal: AbortSignal.any([AbortSignal.timeout(25e3), ...(rt.signal ? [rt.signal] : [])]), headers: { "user-agent": "qcobrain/0.3 (+https://github.com/Quarktex/qcobrain)", accept: "text/html,text/plain,application/json;q=0.9,*/*;q=0.5" } });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) { u = new URL(res.headers.get("location"), u); continue; }
    if (!res.ok) return `error: ${res.status} ${res.statusText}`;
    const type = res.headers.get("content-type") || "";
    if (!/text\/|json|xml|javascript/.test(type)) return `error: ${type || "unknown"} content is not text`;
    const raw = (await res.text()).slice(0, 3e6);
    const text = /html/.test(type) ? htmlToText(raw) : raw;
    rt.observed.push({ kind: "web", url: u.toString(), text });
    return `URL: ${u}\n\n${truncate(text, Math.max(1000, Math.min(100000, max_chars || 20000)))}`;
  }
  return "error: too many redirects";
}

/** Run one tool call. Always resolves to { content, isError }. */
export async function runTool(name, input, rt) {
  const t = byName.get(name);
  if (!t || !(rt.groups || GROUPS).includes(t.group)) return { content: `error: no tool named ${name} here`, isError: true };
  if (input == null || typeof input !== "object" || Array.isArray(input)) input = {};
  const bad = checkSchema(t.input_schema, input);
  if (bad) return { content: `error: ${bad}. Fix the input and call ${name} again.`, isError: true };
  try {
    const out = String(await t.run(input, rt));
    return { content: truncate(out, rt.maxOut || 20000), isError: /^(blocked|error):/.test(out) };
  } catch (e) {
    if (e instanceof GuardError) return { content: `blocked: ${e.message}`, isError: true };
    if (e instanceof AppsError) return { content: `error: ${e.message}`, isError: true };
    if (e?.name === "AbortError" || e?.name === "TimeoutError") return { content: "error: stopped (timed out or cancelled)", isError: true };
    return { content: `error: ${e?.message || e}`, isError: true };
  }
}
