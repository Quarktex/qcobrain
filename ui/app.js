// qcobrain web app. Chat is OpenUI's AgentInterface (thesysdev/openui, MIT) talking AG-UI to
// /api/chat; the other pages are plain React rendered with htm, so there is no build step.
const { React, createRoot, html, UI, GenUI, Lang, icons: I } = window.__QCO;
const { useState, useEffect, useMemo, useCallback, useRef, createContext, useContext } = React;
const { AgentInterface, fetchLLM, agUIAdapter, restStorage, createTheme, useThread } = UI;

const H = { "x-qcobrain": "1" };

async function api(path, { method = "GET", body } = {}) {
  const res = await fetch(path, {
    method,
    headers: { ...(body !== undefined ? { "content-type": "application/json" } : {}), ...(method !== "GET" ? H : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const ct = res.headers.get("content-type") || "";
  const data = ct.includes("json") ? await res.json() : await res.text();
  if (!res.ok) throw new Error((data && data.error) || data || res.statusText);
  return data;
}

const ago = (iso) => {
  if (!iso) return "";
  const s = Math.round((Date.now() - Date.parse(iso)) / 1000);
  if (s < -60) { const m = Math.round(-s / 60); return m < 60 ? `in ${m} min` : m < 1440 ? `in ${Math.round(m / 60)} h` : `in ${Math.round(m / 1440)} d`; }
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
};
const when = (iso) => (iso ? new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "");

// ---------- shared state ----------
const Ctx = createContext(null);
const useApp = () => useContext(Ctx);

let toastTimer;
function useToastState() {
  const [toast, setToast] = useState(null);
  const show = useCallback((msg) => { setToast(msg); clearTimeout(toastTimer); toastTimer = setTimeout(() => setToast(null), 3200); }, []);
  return [toast, show];
}

function usePoll(fn, ms, deps = []) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const tick = useCallback(async () => {
    try { setData(await fn()); setError(null); } catch (e) { setError(e.message || String(e)); }
  }, deps);
  useEffect(() => {
    let alive = true;
    tick();
    if (!ms) return;
    const t = setInterval(() => { if (alive && !document.hidden) tick(); }, ms);
    return () => { alive = false; clearInterval(t); };
  }, [tick, ms]);
  return [data, tick, error];
}

// ---------- small components ----------
const Icon = (C, size = 16) => html`<${C} size=${size} strokeWidth=${1.75} />`;

function Copy({ text }) {
  const { toast } = useApp();
  return html`<button class="qc-btn quiet sm qc-copy" title="Copy" onClick=${() => navigator.clipboard.writeText(text).then(() => toast("Copied"), () => toast("Copy failed"))}>${Icon(I.Copy, 14)}</button>`;
}
const Code = ({ text, copy = true }) => html`<pre class="qc-code">${text}${copy ? html`<${Copy} text=${text} />` : null}</pre>`;
const Switch = ({ on, onChange, disabled, label }) => html`<button class="qc-switch ${on ? "on" : ""}" role="switch" aria-checked=${!!on} aria-label=${label || "toggle"} disabled=${disabled} onClick=${() => onChange(!on)}></button>`;
const Tag = ({ kind = "", children }) => html`<span class="qc-tag ${kind}">${children}</span>`;
const Err = ({ msg }) => (msg ? html`<div class="qc-error">${msg}</div>` : null);

function Page({ eyebrow, title, lead, actions, children }) {
  return html`<div class="qc-page"><div class="qc-wrap">
    <div class="qc-row between qc-page-head">
      <div class="qc-page-title">
        ${eyebrow ? html`<p class="qc-eyebrow">${eyebrow}</p>` : null}
        <h1 class="qc-h1">${title}</h1>
        ${lead ? html`<p class="qc-lead">${lead}</p>` : null}
      </div>
      ${actions ? html`<div class="qc-row">${actions}</div>` : null}
    </div>
    ${children}
  </div></div>`;
}

function Modal({ onClose, children }) {
  useEffect(() => {
    const k = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return html`<div class="qc-modal-back" onClick=${(e) => e.target === e.currentTarget && onClose()}><div class="qc-modal" role="dialog">${children}</div></div>`;
}

function statusTag(s) {
  const map = { done: "ok", "done-with-warnings": "warn", running: "accent", waiting: "warn", error: "bad", failed: "bad", rejected: "bad", stopped: "", pending: "warn", expired: "" };
  return html`<${Tag} kind=${map[s] ?? ""}>${String(s || "").replace(/-/g, " ")}<//>`;
}

// =====================================================================================
// Connect a model
// =====================================================================================
const CHOICES = [
  { id: "claude-account", icon: I.Sparkles, title: "Claude account", text: "Use your Claude plan. Runs through Claude Code on this computer." },
  { id: "chatgpt-account", icon: I.Zap, title: "ChatGPT account", text: "Use your ChatGPT plan. Runs through the Codex CLI on this computer. Preview." },
  { id: "local", icon: I.Laptop, title: "On this computer", text: "A local model with Ollama or LM Studio. Private and free." },
  { id: "api", icon: I.KeyRound, title: "API key", text: "Anthropic, OpenAI, Gemini, OpenRouter, Groq and more." },
];

function ConnectPage() {
  const { status, refresh, toast, go } = useApp();
  const [data, reload] = usePoll(() => api("/api/connect/providers"), 0);
  const [mode, setMode] = useState(null);
  const providers = data?.providers || [];
  const active = providers.find((p) => p.active);
  const done = () => { refresh(); reload(); setMode(null); toast("Connected. Start a new chat."); };
  return html`<${Page} eyebrow="Connect" title="Connect a model" lead="Pick the brain behind qcobrain. Your keys and sign-ins stay on this computer.">
    <div class="qc-hero">
      <div class="qc-row between">
        <div class="qc-row">
          <span class="qc-dot ${active ? "live" : ""}"></span>
          <div>
            <div class="qc-h2" style=${{ margin: 0 }}>${active ? `Connected: ${active.label}` : "No model connected yet"}</div>
            <div class="qc-muted qc-small">${active ? (status?.engine?.model ? `Model: ${status.engine.model}` : "Default model") : "Choose one of the four ways below. It takes about a minute."}</div>
          </div>
        </div>
        ${active ? html`<button class="qc-btn ghost" onClick=${() => go(undefined)}>${Icon(I.MessageSquare)} Start chatting</button>` : null}
      </div>
    </div>
    <div class="qc-section qc-grid two">
      ${CHOICES.map((c) => html`<div class="qc-card click ${mode === c.id ? "active" : ""}" key=${c.id} onClick=${() => setMode(c.id)} role="button" tabIndex="0" onKeyDown=${(e) => e.key === "Enter" && setMode(c.id)}>
        <div class="qc-icon">${Icon(c.icon, 18)}</div>
        <h3>${c.title}</h3><p>${c.text}</p>
      </div>`)}
    </div>
    <div class="qc-section">
      ${mode === "claude-account" || mode === "chatgpt-account" ? html`<${AccountFlow} key=${mode} id=${mode} providers=${providers} reload=${reload} onDone=${done} />` : null}
      ${mode === "local" ? html`<${LocalFlow} providers=${providers} reload=${reload} onDone=${done} />` : null}
      ${mode === "api" ? html`<${ApiFlow} providers=${providers} onDone=${done} />` : null}
    </div>
  <//>`;
}

function AccountFlow({ id, providers, reload, onDone }) {
  const { toast } = useApp();
  const p = providers.find((x) => x.id === id) || {};
  const vendor = id === "claude-account" ? "Claude Code" : "Codex";
  const [model, setModel] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [waiting, setWaiting] = useState(false);
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(reload, 3000);
    const stop = setTimeout(() => setWaiting(false), 180e3);
    return () => { clearInterval(t); clearTimeout(stop); };
  }, [waiting]);
  useEffect(() => { if (p.ready) setWaiting(false); }, [p.ready]);
  const signIn = async () => {
    setErr(null);
    try {
      const r = await api("/api/connect/login", { method: "POST", body: { which: id === "claude-account" ? "claude" : "codex" } });
      setWaiting(true);
      toast(r.opened ? "A terminal window opened. Finish signing in there." : `Run this in a terminal: ${r.command}`);
    } catch (e) { setErr(e.message); }
  };
  const use = async () => {
    setBusy(true); setErr(null);
    try { const r = await api("/api/connect/save", { method: "POST", body: { provider: id, model } }); if (!r.ok) throw new Error(r.error); onDone(); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const labels = { "": "Default", opus: "Opus", sonnet: "Sonnet", haiku: "Haiku", fable: "Fable" };
  return html`<div class="qc-card">
    <h3>${p.label}</h3>
    <p class="qc-small" style=${{ marginBottom: 16 }}>qcobrain never sees your password or token. You sign in inside ${vendor} itself; qcobrain only starts ${vendor} with your brain's tools attached.</p>
    <div class="qc-steps">
      <div class="qc-step ${p.installed ? "done" : ""}"><div>
        <div class="qc-h2" style=${{ fontSize: 15, marginBottom: 6 }}>Install ${vendor}</div>
        ${p.installed ? html`<span class="qc-muted qc-small">Installed.</span>` : html`<div class="qc-stack"><span class="qc-muted qc-small">Run this in a terminal, then press Check again:</span><${Code} text=${p.install || ""} /><div><button class="qc-btn ghost sm" onClick=${reload}>${Icon(I.RefreshCw, 14)} Check again</button></div></div>`}
      </div></div>
      <div class="qc-step ${p.ready ? "done" : ""}"><div>
        <div class="qc-h2" style=${{ fontSize: 15, marginBottom: 6 }}>Sign in with your ${id === "claude-account" ? "Claude" : "ChatGPT"} account</div>
        ${p.ready ? html`<span class="qc-muted qc-small">${p.detail}</span>` : html`<div class="qc-row"><button class="qc-btn sm" disabled=${!p.installed} onClick=${signIn}>${Icon(I.Terminal, 14)} Sign in</button>${waiting ? html`<span class="qc-muted qc-small">Waiting for you to finish signing in...</span>` : html`<button class="qc-btn quiet sm" onClick=${reload}>Check again</button>`}</div>`}
      </div></div>
      <div class="qc-step"><div>
        <div class="qc-h2" style=${{ fontSize: 15, marginBottom: 6 }}>Choose a model</div>
        <div class="qc-row">
          ${p.models?.length > 1 ? html`<select class="qc-select" style=${{ width: "auto", minWidth: 160 }} value=${model} onChange=${(e) => setModel(e.target.value)}>${p.models.map((m) => html`<option value=${m}>${labels[m] ?? m}</option>`)}</select>` : null}
          <button class="qc-btn" disabled=${!p.ready || busy} onClick=${use}>${busy ? "Connecting..." : `Use ${p.label}`}</button>
        </div>
      </div></div>
    </div>
    ${err ? html`<div style=${{ marginTop: 14 }}><${Err} msg=${err} /></div>` : null}
  </div>`;
}

function LocalFlow({ providers, reload, onDone }) {
  const locals = providers.filter((p) => p.group === "local");
  const [pick, setPick] = useState({});
  const [err, setErr] = useState(null);
  const use = async (p) => {
    setErr(null);
    try { const r = await api("/api/connect/save", { method: "POST", body: { provider: p.id, model: pick[p.id] || p.models[0] } }); if (!r.ok) throw new Error(r.error); onDone(); }
    catch (e) { setErr(e.message); }
  };
  return html`<div class="qc-stack">
    <div class="qc-grid two">
      ${locals.map((p) => html`<div class="qc-card" key=${p.id}>
        <div class="qc-row between"><h3>${p.label}</h3><span class="qc-dot ${p.ready ? "ok" : ""}"></span></div>
        <p style=${{ marginBottom: 12 }}>${p.detail}</p>
        ${p.ready ? html`<div class="qc-row">
            <select class="qc-select" style=${{ flex: 1, minWidth: 0 }} value=${pick[p.id] || p.models[0]} onChange=${(e) => setPick({ ...pick, [p.id]: e.target.value })}>${p.models.map((m) => html`<option value=${m}>${m}</option>`)}</select>
            <button class="qc-btn" onClick=${() => use(p)}>Use</button></div>`
          : html`<div class="qc-row"><a class="qc-btn ghost sm" href=${p.site} target="_blank" rel="noreferrer">${Icon(I.Download, 14)} Get ${p.label}</a><button class="qc-btn quiet sm" onClick=${reload}>${Icon(I.RefreshCw, 14)} Check again</button></div>`}
      </div>`)}
    </div>
    <p class="qc-muted qc-small">Small local models follow the brain's rules less reliably than large ones. Models with tool calling work best (Qwen 3, Llama 3.3, Mistral Small, GPT-OSS).</p>
    <${Err} msg=${err} />
  </div>`;
}

function ApiFlow({ providers, onDone }) {
  const apis = providers.filter((p) => p.group === "api");
  const [id, setId] = useState(apis.find((p) => p.ready)?.id || "anthropic");
  const p = apis.find((x) => x.id === id) || {};
  const [key, setKey] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [models, setModels] = useState(null);
  const [model, setModel] = useState("");
  const [effort, setEffort] = useState("medium");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  useEffect(() => { setModels(null); setModel(""); setErr(null); setKey(""); }, [id]);
  const check = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await api("/api/connect/models", { method: "POST", body: { provider: id, apiKey: key || undefined, baseUrl: baseUrl || undefined } });
      if (!r.ok) throw new Error(r.error);
      setModels(r.models); setModel(r.suggested || r.models[0] || "");
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const save = async () => {
    setBusy(true); setErr(null);
    try { const r = await api("/api/connect/save", { method: "POST", body: { provider: id, apiKey: key || undefined, baseUrl: baseUrl || undefined, model, effort } }); if (!r.ok) throw new Error(r.error); onDone(); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return html`<div class="qc-card">
    <div class="qc-field"><label class="qc-label">Provider</label>
      <select class="qc-select" value=${id} onChange=${(e) => setId(e.target.value)}>${apis.map((a) => html`<option value=${a.id}>${a.label}${a.ready ? " (key saved)" : ""}</option>`)}</select></div>
    ${p.custom ? html`<div class="qc-field"><label class="qc-label">Base URL (OpenAI-compatible, ends in /v1)</label><input class="qc-input mono" placeholder="https://example.com/v1" value=${baseUrl} onInput=${(e) => setBaseUrl(e.target.value)} /></div>` : null}
    <div class="qc-field">
      <label class="qc-label">API key ${p.keyUrl ? html`<a class="qc-link" href=${p.keyUrl} target="_blank" rel="noreferrer" style=${{ marginLeft: 6 }}>Get a key</a>` : null}</label>
      <input class="qc-input mono" type="password" autocomplete="off" spellcheck="false" placeholder=${p.ready ? `Saved (${p.key?.hint}). Paste a new one to replace it.` : "Paste your key"} value=${key} onInput=${(e) => setKey(e.target.value)} />
      <span class="qc-muted qc-small">Stored only on this computer, in your brain's .qcobrain folder (never in git).</span>
    </div>
    ${!models ? html`<button class="qc-btn" disabled=${busy || (!key && !p.ready && !p.custom)} onClick=${check}>${busy ? "Checking..." : "Check key"}</button>` : html`
      <div class="qc-field"><label class="qc-label">Model</label>
        <select class="qc-select" value=${model} onChange=${(e) => setModel(e.target.value)}>${models.map((m) => html`<option value=${m}>${m}</option>`)}</select></div>
      ${id === "anthropic" ? html`<div class="qc-field"><label class="qc-label">Thinking effort</label>
        <select class="qc-select" value=${effort} onChange=${(e) => setEffort(e.target.value)}>${["low", "medium", "high", "xhigh", "max"].map((x) => html`<option value=${x}>${x}</option>`)}</select>
        <span class="qc-muted qc-small">Higher effort thinks longer and costs more. Medium suits most questions.</span></div>` : null}
      <button class="qc-btn" disabled=${busy || !model} onClick=${save}>${busy ? "Connecting..." : `Connect ${p.label}`}</button>`}
    ${err ? html`<div style=${{ marginTop: 14 }}><${Err} msg=${err} /></div>` : null}
  </div>`;
}

// =====================================================================================
// Apps (Composio)
// =====================================================================================
function AppsPage() {
  const { toast } = useApp();
  const [st, reloadSt] = usePoll(() => api("/api/apps/status"), 0);
  const [q, setQ] = useState("");
  const [items, setItems] = useState(null);
  const [total, setTotal] = useState(null);
  const [err, setErr] = useState(null);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [watching, setWatching] = useState(null);
  const load = useCallback(async (search) => {
    try { const r = await api(`/api/apps/toolkits${search ? `?search=${encodeURIComponent(search)}` : ""}`); setItems(r.items || []); if (!search && r.total) setTotal(r.total); setErr(null); }
    catch (e) { setErr(e.message); }
  }, []);
  useEffect(() => { if (st?.enabled) load(""); }, [st?.enabled]);
  useEffect(() => { if (!st?.enabled) return; const t = setTimeout(() => load(q), 350); return () => clearTimeout(t); }, [q]);
  useEffect(() => {
    if (!watching) return;
    const t = setInterval(() => load(q), 4000);
    const stop = setTimeout(() => setWatching(null), 150e3);
    return () => { clearInterval(t); clearTimeout(stop); };
  }, [watching]);
  const saveKey = async () => {
    setBusy(true); setErr(null);
    try { const r = await api("/api/apps/key", { method: "POST", body: { key } }); if (!r.ok) throw new Error(r.error); setKey(""); reloadSt(); toast("Composio connected"); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const connect = async (t) => {
    try { const r = await api("/api/apps/link", { method: "POST", body: { toolkit: t.slug } }); window.open(r.url, "_blank", "noopener"); setWatching(t.slug); toast(`Finish connecting ${t.name} in the new tab`); }
    catch (e) { setErr(e.message); }
  };
  const removeKey = async () => { await api("/api/apps/key", { method: "POST", body: { key: "" } }); setItems(null); reloadSt(); };
  if (!st) return html`<${Page} title="Apps" />`;
  if (!st.enabled) return html`<${Page} eyebrow="Apps" title="Connect your apps" lead="Let qcobrain read and act in Gmail, Slack, GitHub, Notion, Google Calendar and many more, through your own Composio account.">
    <div class="qc-card"><div class="qc-steps">
      <div class="qc-step"><div><div class="qc-h2" style=${{ fontSize: 15 }}>Get a free Composio API key</div>
        <p class="qc-small qc-muted" style=${{ marginBottom: 10 }}>Composio handles the sign-ins to your apps. It is free to start.</p>
        <a class="qc-btn ghost sm" href="https://platform.composio.dev" target="_blank" rel="noreferrer">${Icon(I.ExternalLink, 14)} Open Composio</a></div></div>
      <div class="qc-step"><div><div class="qc-h2" style=${{ fontSize: 15 }}>Paste it here</div>
        <div class="qc-row" style=${{ marginTop: 8 }}><input class="qc-input mono" style=${{ flex: 1, minWidth: 200 }} type="password" autocomplete="off" placeholder="Composio API key" value=${key} onInput=${(e) => setKey(e.target.value)} />
        <button class="qc-btn" disabled=${!key || busy} onClick=${saveKey}>${busy ? "Checking..." : "Save"}</button></div></div></div>
    </div>${err ? html`<div style=${{ marginTop: 14 }}><${Err} msg=${err} /></div>` : null}</div>
    <p class="qc-note qc-section">Reading (lists, searches, fetches) runs straight away. Anything that sends, posts, creates, changes or deletes waits for your OK in the Inbox, unless you pre-approve that exact action in an automation.</p>
  <//>`;
  const connected = (items || []).filter((t) => t.connected);
  const rest = (items || []).filter((t) => !t.connected);
  const tile = (t) => html`<div class="qc-card" key=${t.slug}>
    <div class="qc-app" style=${{ marginBottom: 10 }}>${t.logo ? html`<img src=${t.logo} alt="" loading="lazy" />` : html`<span class="ph">${(t.name || "?")[0]}</span>`}
      <div style=${{ minWidth: 0 }}><h3 style=${{ margin: 0 }}>${t.name}</h3><span class="qc-muted qc-mono">${t.slug}</span></div></div>
    <p style=${{ minHeight: 40, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>${t.description || ""}</p>
    <div class="qc-row" style=${{ marginTop: 12 }}>${t.connected ? html`<${Tag} kind="ok">connected<//>` : t.noAuth ? html`<${Tag}>no sign-in needed<//>` : html`<button class="qc-btn sm" onClick=${() => connect(t)}>${watching === t.slug ? "Waiting..." : "Connect"}</button>`}</div>
  </div>`;
  return html`<${Page} eyebrow="Apps" title="Your apps" lead="Connected apps can be used in chat and by automations. Actions that send or change something wait for your OK."
    actions=${html`<button class="qc-btn quiet sm" onClick=${removeKey}>Remove Composio key</button>`}>
    <input class="qc-input" placeholder="Search apps: gmail, slack, notion, github..." value=${q} onInput=${(e) => setQ(e.target.value)} style=${{ marginBottom: 18 }} />
    <${Err} msg=${err} />
    ${items == null ? html`<p class="qc-muted">Loading apps...</p>` : null}
    ${connected.length ? html`<h2 class="qc-h2">Connected</h2><div class="qc-grid" style=${{ marginBottom: 26 }}>${connected.map(tile)}</div>` : null}
    ${rest.length ? html`<h2 class="qc-h2">${q.trim() ? "Matching apps" : "Most used"}</h2><div class="qc-grid">${rest.slice(0, 120).map(tile)}</div>
      ${!q.trim() && total ? html`<p class="qc-muted qc-small" style=${{ marginTop: 16 }}>${total.toLocaleString()} apps in all. Search above to find the rest.</p>` : null}` : items && !connected.length ? html`<p class="qc-muted">No apps match.</p>` : null}
  <//>`;
}

// =====================================================================================
// Automations
// =====================================================================================
const TEMPLATES = [
  { label: "Daily brief", name: "daily-brief", description: "Every weekday morning, a short brief of what matters today", schedule: "weekdays 08:00", tools: ["brain", "notify"], writes: "inbox",
    prompt: "Read context/priorities.md, context/state.md and the notes created or changed in the last day. Write a short brief of what matters today to inbox/daily-brief-<today's date>.md, citing note ids for every fact. Then notify me with the three most important points in one line each." },
  { label: "Inbox burn-down", name: "inbox-review", description: "Every Friday, sort the drafts waiting in inbox/", schedule: "weekly fri 16:00", tools: ["brain", "notify"], writes: "inbox",
    prompt: "Look at every draft in inbox/. For each one, decide: it can be sourced (say how), it should be archived (say why), or it needs me (say what to ask). Write the list to inbox/inbox-review-<today's date>.md and notify me with the counts." },
  { label: "Email to brain", name: "email-to-brain", description: "Every two hours, keep the emails that record facts and decisions", schedule: "every 2h", tools: ["brain", "apps", "notify"], writes: "notes",
    prompt: "Use apps_search and apps_run to fetch my unread emails from the last two hours (Gmail). For each email that records a decision, a commitment, or a fact about my work, capture the exact email text with brain_capture kind=app, then write a note in wiki/ that cites it (origin: agent-generated). Never send, label or change any email. Notify me with what you kept, or nothing if nothing was worth keeping." },
  { label: "Watch a folder", name: "file-drop", description: "When a file lands in inbox/, turn sourced drafts into notes", watch: "inbox/", tools: ["brain", "notify"], writes: "notes",
    prompt: "A file in inbox/ changed. Read the new or changed drafts. For each one that quotes real material, capture that material with brain_capture kind=file and write a cited note in wiki/ (origin: agent-generated). Leave drafts you cannot source where they are. Report what you did." },
];

function NewLoop({ onClose, onCreated }) {
  const [f, setF] = useState({ name: "", description: "", prompt: "", schedule: "weekdays 08:00", watch: "", tools: ["brain", "notify"], writes: "notes", enabled: false });
  const [err, setErr] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const tool = (t) => setF({ ...f, tools: f.tools.includes(t) ? f.tools.filter((x) => x !== t) : [...f.tools, t] });
  const save = async () => {
    setErr(null);
    try { await api("/api/automations/create", { method: "POST", body: { ...f, schedule: f.schedule || undefined, watch: f.watch || undefined } }); onCreated(); }
    catch (e) { setErr(e.message); }
  };
  return html`<${Modal} onClose=${onClose}>
    <h2 class="qc-h2">New loop</h2>
    <p class="qc-muted qc-small" style=${{ marginTop: -4, marginBottom: 14 }}>A loop is an agent with standing instructions. It runs on a schedule or when something changes, under the same rules as chat.</p>
    <div class="qc-row" style=${{ marginBottom: 14 }}>${TEMPLATES.map((t) => html`<button class="qc-starter" onClick=${() => setF({ ...f, ...t, schedule: t.schedule || "", watch: t.watch || "" })}>${t.label}</button>`)}</div>
    <div class="qc-field"><label class="qc-label">Name</label><input class="qc-input mono" placeholder="daily-brief" value=${f.name} onInput=${set("name")} /></div>
    <div class="qc-field"><label class="qc-label">What it is for (one line)</label><input class="qc-input" value=${f.description} onInput=${set("description")} /></div>
    <div class="qc-field"><label class="qc-label">Instructions</label><textarea class="qc-textarea" value=${f.prompt} onInput=${set("prompt")}></textarea></div>
    <div class="qc-grid two">
      <div class="qc-field"><label class="qc-label">When (schedule)</label><input class="qc-input mono" placeholder="daily 08:00, every 30m, weekly mon 09:00" value=${f.schedule} onInput=${set("schedule")} /></div>
      <div class="qc-field"><label class="qc-label">Or when this folder changes</label><input class="qc-input mono" placeholder="inbox/" value=${f.watch} onInput=${set("watch")} /></div>
    </div>
    <div class="qc-field"><label class="qc-label">It may use</label><div>${["brain", "web", "apps", "notify"].map((t) => html`<label class="qc-check"><input type="checkbox" checked=${f.tools.includes(t)} onChange=${() => tool(t)} />${t}</label>`)}</div></div>
    <div class="qc-field"><label class="qc-label">It may write</label>
      <select class="qc-select" value=${f.writes} onChange=${set("writes")}><option value="notes">notes and sources (wiki/, sources/, inbox/, log/)</option><option value="inbox">drafts only (inbox/, digests/, runtime/)</option><option value="none">nothing (read and report)</option></select></div>
    <label class="qc-check" style=${{ marginBottom: 16 }}><input type="checkbox" checked=${f.enabled} onChange=${(e) => setF({ ...f, enabled: e.target.checked })} />Turn it on now</label>
    <${Err} msg=${err} />
    <div class="qc-row" style=${{ justifyContent: "flex-end", marginTop: 12 }}><button class="qc-btn ghost" onClick=${onClose}>Cancel</button><button class="qc-btn" disabled=${!f.name || !f.prompt} onClick=${save}>Create loop</button></div>
  <//>`;
}

// Why a run started, in words: "manual (owner)" is the Run now button.
const triggerText = (t) => (t === "manual (owner)" ? "Run now" : t === "manual from chat" ? "asked in chat" : t === "manual from mcp" ? "asked by an AI tool" : String(t || ""));

function RunView({ id, onBack }) {
  const [run, reload, err] = usePoll(() => api(`/api/runs/${id}`), 2500, [id]);
  if (err) return html`<${Err} msg=${err} />`;
  if (!run) return html`<p class="qc-muted">Loading run...</p>`;
  const changed = [...new Set((run.changes || []).map((c) => c.path))];
  const answer = String(run.answer || "").trim();
  const events = (run.events || []).filter((e, i, all) => !(e.type === "text" && i === all.length - 1 && String(e.text || "").trim() === answer));
  return html`<div>
    <button class="qc-btn quiet sm" onClick=${onBack} style=${{ marginBottom: 12 }}>Back</button>
    <div class="qc-card" style=${{ marginBottom: 14 }}>
      <div class="qc-row between"><h3 style=${{ margin: 0 }}>${run.name}</h3>${statusTag(run.status)}</div>
      <dl class="qc-kv" style=${{ marginTop: 12 }}>
        <dt>Started</dt><dd>${when(run.started)} · ${triggerText(run.trigger)}</dd>
        ${run.finished ? html`<dt>Finished</dt><dd>${when(run.finished)}</dd>` : null}
        ${run.usage ? html`<dt>Tokens</dt><dd class="qc-mono">${run.usage.in} in, ${run.usage.out} out${run.usage.cached ? `, ${run.usage.cached} cached` : ""}</dd>` : null}
        ${changed.length ? html`<dt>Changed</dt><dd class="qc-mono">${changed.join(", ")}</dd>` : null}
        ${run.error ? html`<dt>Error</dt><dd style=${{ color: "var(--qc-bad)" }}>${run.error}</dd>` : null}
      </dl>
    </div>
    ${answer ? html`<div class="qc-card qc-md" style=${{ marginBottom: 14 }}><p class="qc-eyebrow">Report</p><${UI.MarkDownRenderer} textMarkdown=${answer} /></div>` : null}
    ${run.report?.length ? html`<div style=${{ marginBottom: 14 }}><${CheckCard} lines=${run.report} /></div>` : null}
    <p class="qc-eyebrow">What happened</p>
    <div class="qc-tl">${events.map((e, i) => e.type === "tool" ? html`<div class="qc-ev tool" key=${i}><div class="h">${Icon(I.Activity, 13)} ${e.name} ${e.isError ? html`<${Tag} kind="bad">failed<//>` : null}</div>${e.args ? html`<pre>${e.args}</pre>` : null}${e.result ? html`<pre>${e.result}</pre>` : null}</div>`
      : e.type === "step" ? html`<div class="qc-ev" key=${i}><div class="h">${Icon(I.Workflow, 13)} step ${e.id} (${e.kind}) ${statusTag(e.status)}</div>${e.output ? html`<pre>${e.output}</pre>` : null}</div>`
      : html`<div class="qc-ev qc-md" key=${i}><${UI.MarkDownRenderer} textMarkdown=${String(e.text || "")} /></div>`)}</div>
  </div>`;
}

function AutomationsPage({ sub }) {
  const { toast, refresh } = useApp();
  const [data, reload, err] = usePoll(() => api("/api/automations"), 5000);
  const [tab, setTab] = useState(sub?.startsWith("run:") ? "runs" : "list");
  const [runId, setRunId] = useState(sub?.startsWith("run:") ? sub.slice(4) : null);
  const [detail, setDetail] = useState(null);
  const [creating, setCreating] = useState(false);
  const [runs, reloadRuns] = usePoll(() => api("/api/runs?limit=60"), tab === "runs" ? 5000 : 0, [tab]);
  useEffect(() => { if (sub?.startsWith("run:")) { setTab("runs"); setRunId(sub.slice(4)); } }, [sub]);
  const act = async (fn, msg) => { try { await fn(); if (msg) toast(msg); reload(); refresh(); } catch (e) { toast(e.message); } };
  const items = data?.items || [];
  const open = async (name) => { try { setDetail(await api(`/api/automations/${name}`)); } catch (e) { toast(e.message); } };
  return html`<${Page} eyebrow="Automations" title="Loops and workflows" lead="Agents that run on a schedule or when something changes. They follow the same rules as chat, and anything they would send or change outside the brain waits for you."
    actions=${html`<label class="qc-row qc-small qc-muted">Run automations <${Switch} on=${!data?.paused} label="Run automations" onChange=${(v) => act(() => api("/api/automations/pause", { method: "POST", body: { paused: !v } }), v ? "Automations on" : "All automations paused")} /></label><button class="qc-btn" onClick=${() => setCreating(true)}>${Icon(I.Plus, 15)} New loop</button>`}>
    <div class="qc-tabs"><button class=${tab === "list" ? "on" : ""} onClick=${() => { setTab("list"); setRunId(null); }}>Automations</button><button class=${tab === "runs" ? "on" : ""} onClick=${() => setTab("runs")}>Runs</button></div>
    <${Err} msg=${err} />
    ${tab === "list" ? html`
      ${!items.length && data ? html`<div class="qc-card"><h3>No automations yet</h3><p>Press New loop and start from a template, or ask in chat: "set up a daily brief at 8am". Agents create automations switched off, so you always review them first.</p></div>` : null}
      <div class="qc-stack">${items.map((a) => html`<div class="qc-card" key=${a.name}>
        <div class="qc-row between" style=${{ alignItems: "flex-start" }}>
          <div style=${{ minWidth: 0, flex: 1 }}>
            <div class="qc-row"><h3 style=${{ margin: 0 }}>${a.name}</h3><${Tag}>${a.kind}<//>${a.running ? html`<${Tag} kind="accent">running<//>` : null}${a.error ? html`<${Tag} kind="bad">problem<//>` : null}</div>
            <p style=${{ marginTop: 6 }}>${a.description}</p>
            <div class="qc-muted qc-small" style=${{ marginTop: 8 }}>
              ${[a.scheduleText, a.triggers?.watch?.length ? `on changes in ${a.triggers.watch.join(", ")}` : "", a.triggers?.events?.length ? `on ${a.triggers.events.join(", ")}` : "", a.triggers?.webhook ? "webhook" : ""].filter(Boolean).join(" · ") || "manual only"}
              ${a.enabled && a.nextRun ? ` · next ${ago(a.nextRun)}` : ""}${a.lastRun ? ` · last ${ago(a.lastRun)} (${a.lastStatus})` : ""}
            </div>
            ${a.auto_approve?.length ? html`<div class="qc-small" style=${{ marginTop: 6, color: "var(--qc-warn)" }}>Pre-approved actions: ${a.auto_approve.join(", ")}</div>` : null}
            ${a.error ? html`<div class="qc-small" style=${{ marginTop: 6, color: "var(--qc-bad)" }}>${a.error}</div>` : null}
          </div>
          <${Switch} on=${a.enabled} label=${`Turn ${a.name} on or off`} disabled=${!!a.error && !a.enabled} onChange=${(v) => act(() => api(`/api/automations/${a.name}/enable`, { method: "POST", body: { enabled: v } }), v ? `${a.name} is on` : `${a.name} is off`)} />
        </div>
        <div class="qc-row" style=${{ marginTop: 12 }}>
          ${a.running ? html`<button class="qc-btn ghost sm" onClick=${() => act(() => api(`/api/automations/${a.name}/stop`, { method: "POST", body: {} }), "Stopping")}>${Icon(I.Pause, 14)} Stop</button>`
            : html`<button class="qc-btn ghost sm" disabled=${!!a.error} onClick=${() => act(() => api(`/api/automations/${a.name}/run`, { method: "POST", body: {} }), `${a.name} started`)}>${Icon(I.Play, 14)} Run now</button>`}
          <button class="qc-btn quiet sm" onClick=${() => open(a.name)}>Details</button>
          ${a.lastRunId ? html`<button class="qc-btn quiet sm" onClick=${() => { setTab("runs"); setRunId(a.lastRunId); }}>Last run</button>` : null}
        </div>
      </div>`)}</div>` : runId ? html`<${RunView} id=${runId} onBack=${() => { setRunId(null); reloadRuns(); }} />` : html`
      <div class="qc-list">${(runs?.items || []).map((r) => html`<div class="qc-item click" key=${r.id} onClick=${() => setRunId(r.id)}>
        <div class="main"><div class="title">${r.name}</div><div class="sub">${when(r.started)} · ${triggerText(r.trigger)}</div></div>${statusTag(r.status)}</div>`)}
        ${runs && !runs.items?.length ? html`<div class="qc-item"><span class="qc-muted">No runs yet.</span></div>` : null}</div>`}
    ${creating ? html`<${NewLoop} onClose=${() => setCreating(false)} onCreated=${() => { setCreating(false); reload(); toast("Loop created"); }} />` : null}
    ${detail ? html`<${Modal} onClose=${() => setDetail(null)}>
      <div class="qc-row between"><h2 class="qc-h2" style=${{ margin: 0 }}>${detail.name}</h2><${Tag}>${detail.kind}<//></div>
      <dl class="qc-kv" style=${{ margin: "14px 0" }}>
        <dt>File</dt><dd class="qc-mono">${detail.file}</dd>
        <dt>Uses</dt><dd>${(detail.tools || []).join(", ")}</dd>
        <dt>May write</dt><dd>${detail.writes}</dd>
        <dt>Engine</dt><dd>${detail.engine}</dd>
        <dt>Pre-approved</dt><dd>${detail.auto_approve?.length ? detail.auto_approve.join(", ") : "nothing (every outside action waits for you)"}</dd>
      </dl>
      <${Code} text=${detail.source} />
      <p class="qc-muted qc-small" style=${{ marginTop: 10 }}>Edit the file in your brain folder to change it. Changes apply on the next run.</p>
    <//>` : null}
  <//>`;
}

// =====================================================================================
// Inbox
// =====================================================================================
function InboxPage() {
  const { toast, refresh, go } = useApp();
  const [data, reload] = usePoll(() => api("/api/inbox"), 4000);
  const [busy, setBusy] = useState({});
  const decide = async (id, decision) => {
    setBusy({ ...busy, [id]: decision });
    try { const a = await api(`/api/approvals/${id}`, { method: "POST", body: { decision } }); toast(a.status === "done" ? "Done" : a.status === "failed" ? "It ran, but failed" : "Rejected"); }
    catch (e) { toast(e.message); }
    finally { setBusy((b) => ({ ...b, [id]: null })); reload(); refresh(); }
  };
  const readAll = async () => { await api("/api/notifications/read", { method: "POST", body: {} }); reload(); refresh(); };
  const approvals = data?.approvals || [];
  const pending = approvals.filter((a) => a.status === "pending" || a.status === "running");
  const decided = approvals.filter((a) => !(a.status === "pending" || a.status === "running")).slice(0, 20);
  const notes = data?.notifications || [];
  const openLink = (link) => { const m = /#\/automations\/run\/(run_[a-f0-9]+)/.exec(link || ""); if (m) go("automations", `run:${m[1]}`); else if (link?.startsWith("#/")) go(link.slice(2)); };
  return html`<${Page} eyebrow="Inbox" title="Inbox" lead="Actions waiting for your OK, and what your automations want you to know.">
    <h2 class="qc-h2">Waiting for you</h2>
    ${!pending.length ? html`<p class="qc-muted qc-small" style=${{ marginBottom: 22 }}>Nothing is waiting.</p>` : html`<div class="qc-stack" style=${{ marginBottom: 26 }}>${pending.map((a) => html`<div class="qc-card" key=${a.id} style=${{ borderColor: "rgba(231,111,42,.35)" }}>
      <div class="qc-row between"><h3 style=${{ margin: 0 }} class="qc-mono">${a.title}</h3>${statusTag(a.status)}</div>
      ${a.reason ? html`<p style=${{ marginTop: 8 }}>${a.reason}</p>` : null}
      <div class="qc-muted qc-small" style=${{ margin: "8px 0" }}>Asked by ${a.actor} · ${ago(a.created)}</div>
      ${a.arguments && Object.keys(a.arguments).length ? html`<${Code} text=${JSON.stringify(a.arguments, null, 2)} copy=${false} />` : null}
      <div class="qc-row" style=${{ marginTop: 12 }}>
        <button class="qc-btn" disabled=${!!busy[a.id] || a.status !== "pending"} onClick=${() => decide(a.id, "approve")}>${Icon(I.Check, 15)} ${busy[a.id] === "approve" || a.status === "running" ? "Running..." : "Approve"}</button>
        <button class="qc-btn danger" disabled=${!!busy[a.id] || a.status !== "pending"} onClick=${() => decide(a.id, "reject")}>${Icon(I.X, 15)} Reject</button>
      </div>
    </div>`)}</div>`}
    <div class="qc-row between"><h2 class="qc-h2">Notifications</h2>${notes.some((n) => !n.read) ? html`<button class="qc-btn quiet sm" onClick=${readAll}>Mark all read</button>` : null}</div>
    <div class="qc-list" style=${{ marginBottom: 26 }}>
      ${notes.map((n) => html`<div class="qc-item ${n.link ? "click" : ""}" key=${n.id} onClick=${() => n.link && openLink(n.link)}>
        <span class="qc-dot ${n.read ? "" : n.level === "warn" ? "warn" : "live"}"></span>
        <div class="main"><div class="title">${n.title}</div>${n.message ? html`<div class="sub" style=${{ whiteSpace: "pre-wrap" }}>${n.message.length > 400 ? n.message.slice(0, 400) + "..." : n.message}</div>` : null}<div class="sub">${n.from ? `${n.from} · ` : ""}${ago(n.created)}</div></div>
      </div>`)}
      ${!notes.length ? html`<div class="qc-item"><span class="qc-muted">No notifications yet.</span></div>` : null}
    </div>
    ${decided.length ? html`<h2 class="qc-h2">Decided</h2><div class="qc-list">${decided.map((a) => html`<div class="qc-item" key=${a.id}>
      <div class="main"><div class="title qc-mono">${a.title}</div><div class="sub">${a.actor} · ${ago(a.decided || a.created)}${a.result ? ` · ${String(a.result).slice(0, 160)}` : ""}</div></div>${statusTag(a.status)}</div>`)}</div>` : null}
  <//>`;
}

// =====================================================================================
// Brain
// =====================================================================================
function BrainPage() {
  const { toast } = useApp();
  const [stats, reloadStats] = usePoll(() => api("/api/brain/stats"), 0);
  const [notes] = usePoll(() => api("/api/brain/notes"), 0);
  const [q, setQ] = useState("");
  const [res, setRes] = useState(null);
  const [note, setNote] = useState(null);
  const [ledger, setLedger] = useState(null);
  const [filter, setFilter] = useState("all");
  const search = async (e) => { e?.preventDefault(); if (!q.trim()) return; try { setRes(await api("/api/brain/search", { method: "POST", body: { query: q } })); } catch (er) { toast(er.message); } };
  const openNote = async (id) => { try { setNote(await api(`/api/brain/note/${encodeURIComponent(id)}`)); } catch (er) { toast(er.message); } };
  const list = (notes?.notes || []).filter((n) => filter === "all" || (filter === "failing" ? !n.verified : n.verified));
  return html`<${Page} eyebrow="Brain" title="Your brain" lead="Every note cites a quote from a source. CiteGate re-checks the quote and the source's hash every time a note is used.">
    <div class="qc-grid" style=${{ gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))" }}>
      <div class="qc-stat accent"><div class="n">${stats?.verified ?? "-"}</div><div class="l">notes that verify</div></div>
      <div class="qc-stat"><div class="n">${stats?.notes ?? "-"}</div><div class="l">notes</div></div>
      <div class="qc-stat"><div class="n" style=${{ color: stats?.failing?.length ? "var(--qc-bad)" : undefined }}>${stats?.failing?.length ?? "-"}</div><div class="l">failing</div></div>
      <div class="qc-stat"><div class="n">${stats?.sources ?? "-"}</div><div class="l">sources</div></div>
    </div>
    <div class="qc-section">
      <h2 class="qc-h2">Search with CiteGate</h2>
      <form class="qc-row" onSubmit=${search}><input class="qc-input" style=${{ flex: 1, minWidth: 200 }} placeholder="Search your notes (no model involved)" value=${q} onInput=${(e) => setQ(e.target.value)} /><button class="qc-btn" type="submit">${Icon(I.Search, 15)} Search</button></form>
      ${res ? html`<div class="qc-stack" style=${{ marginTop: 14 }}>
        ${res.blocks.map((b) => html`<div class="qc-card click" key=${b.note_id} onClick=${() => openNote(b.note_id)}>
          <div class="qc-row between"><span class="qc-mono qc-muted">${b.note_id}</span><${Tag} kind="ok">verified<//></div>
          <h3 style=${{ marginTop: 6 }}>${b.title}</h3>
          <p>${b.text.slice(0, 280)}${b.text.length > 280 ? "..." : ""}</p>
          <div class="qc-mono qc-muted" style=${{ marginTop: 8, fontSize: 11.5 }}>${b.proofs.map((p) => `${p.source_key} @${p.offset} #${p.hash_actual}`).join("  ")}</div>
        </div>`)}
        ${res.refusals.filter((r) => r.reason === "unverified").map((r) => html`<div class="qc-card" key=${r.note_id}><div class="qc-row between"><span class="qc-mono qc-muted">${r.note_id}</span><${Tag} kind="bad">fails<//></div><p style=${{ marginTop: 6 }}>${r.detail}</p></div>`)}
        ${!res.blocks.length ? html`<p class="qc-muted">No verified note matches. Nothing gets invented to fill the gap.</p>` : null}
      </div>` : null}
    </div>
    <div class="qc-section">
      <div class="qc-row between"><h2 class="qc-h2">Notes</h2><div class="qc-tabs" style=${{ margin: 0 }}>${["all", "verified", "failing"].map((f) => html`<button class=${filter === f ? "on" : ""} onClick=${() => setFilter(f)}>${f}</button>`)}</div></div>
      <div class="qc-list" style=${{ marginTop: 10 }}>${list.slice(0, 300).map((n) => html`<div class="qc-item click" key=${n.id} onClick=${() => openNote(n.id)}>
        <span class="qc-dot ${n.verified ? "ok" : "bad"}"></span>
        <div class="main"><div class="title">${n.title} ${n.status && n.status !== "active" ? html`<${Tag}>${n.status}<//>` : null}</div><div class="sub qc-mono">${n.id}${n.origin ? ` · ${n.origin}` : ""}${n.pinned ? " · pinned" : ""}${n.supersededBy ? ` · replaced by ${n.supersededBy}` : ""}${!n.verified ? ` · ${n.why}` : ""}</div></div></div>`)}
        ${notes && !list.length ? html`<div class="qc-item"><span class="qc-muted">No notes here.</span></div>` : null}
      </div>
    </div>
    <div class="qc-section">
      <h2 class="qc-h2">Hash ledger</h2>
      <p class="qc-muted qc-small" style=${{ marginBottom: 10 }}>Seal the current hash of every source in an append-only chain, then check later that nothing changed underneath your notes.</p>
      <div class="qc-row"><button class="qc-btn ghost" onClick=${async () => { try { const e = await api("/api/brain/ledger/commit", { method: "POST", body: {} }); setLedger({ sealed: Object.keys(e.sources || {}).length, root: e.merkle_root }); reloadStats(); } catch (er) { toast(er.message); } }}>${Icon(I.ShieldCheck, 15)} Seal sources</button>
      <button class="qc-btn quiet" onClick=${async () => { try { setLedger(await api("/api/brain/ledger")); } catch (er) { toast(er.message); } }}>Check ledger</button></div>
      ${ledger ? html`<div style=${{ marginTop: 12 }}><${Code} text=${JSON.stringify(ledger, null, 2)} copy=${false} /></div>` : null}
    </div>
    ${note ? html`<${Modal} onClose=${() => setNote(null)}>
      <div class="qc-row between"><span class="qc-mono qc-muted">${note.path}</span>${note.verify?.verified ? html`<${Tag} kind="ok">verified<//>` : html`<${Tag} kind="bad">fails<//>`}</div>
      <h2 class="qc-h2" style=${{ marginTop: 8 }}>${note.title}</h2>
      ${(note.verify?.proofs || []).map((p) => html`<div class="qc-small qc-mono" style=${{ color: p.verified ? "var(--qc-fg-2)" : "var(--qc-bad)", marginBottom: 4 }}>${p.source_key}: ${p.reason}${p.verified ? ` at byte ${p.offset}, hash ${p.hash_actual}` : ` (expected ${p.hash_expected}, found ${p.hash_actual || "nothing"})`}</div>`)}
      <div style=${{ marginTop: 10 }}><${Code} text=${note.text} /></div>
    <//>` : null}
  <//>`;
}

// =====================================================================================
// Settings
// =====================================================================================
function SettingsPage() {
  const { toast, refresh, mode, setMode } = useApp();
  const [s, reload] = usePoll(() => api("/api/settings"), 0);
  const [clients] = usePoll(() => api("/api/connect/clients"), 0);
  const [owner, setOwner] = useState(null);
  const save = async (patch, msg = "Saved") => { try { await api("/api/settings", { method: "POST", body: patch }); toast(msg); reload(); refresh(); } catch (e) { toast(e.message); } };
  if (!s) return html`<${Page} title="Settings" />`;
  return html`<${Page} eyebrow="Settings" title="Settings">
    <div class="qc-card">
      <div class="qc-field"><label class="qc-label">What should qcobrain call you?</label>
        <div class="qc-row"><input class="qc-input" style=${{ flex: 1, minWidth: 180 }} value=${owner ?? s.owner} placeholder="Your name" onInput=${(e) => setOwner(e.target.value)} /><button class="qc-btn" disabled=${owner == null || owner === s.owner} onClick=${() => save({ owner })}>Save</button></div>
        <span class="qc-muted qc-small">Used in prompts and in the origin line of what you capture. New chats pick it up.</span></div>
      <div class="qc-grid two">
        <div class="qc-field"><label class="qc-label">Rich answers (charts, tables, forms)</label>
          <select class="qc-select" value=${s.genui} onChange=${(e) => save({ genui: e.target.value })}><option value="auto">Auto (on, except local models)</option><option value="on">On</option><option value="off">Off (text only)</option></select></div>
        <div class="qc-field"><label class="qc-label">Thinking effort (Anthropic API)</label>
          <select class="qc-select" value=${s.effort} onChange=${(e) => save({ effort: e.target.value })}>${["low", "medium", "high", "xhigh", "max"].map((x) => html`<option value=${x}>${x}</option>`)}</select></div>
        <div class="qc-field"><label class="qc-label">Appearance</label>
          <select class="qc-select" value=${mode} onChange=${(e) => setMode(e.target.value)}><option value="system">Match the system</option><option value="dark">Dark</option><option value="light">Light</option></select></div>
        <div class="qc-field"><label class="qc-label">Desktop notifications</label><div class="qc-row"><${Switch} on=${s.desktopNotifications} label="Desktop notifications" onChange=${(v) => save({ desktopNotifications: v })} /><span class="qc-muted qc-small">${s.desktopNotifications ? "On" : "Off"}</span></div></div>
      </div>
    </div>
    <div class="qc-section">
      <h2 class="qc-h2">Use your brain in other apps</h2>
      <p class="qc-muted qc-small" style=${{ marginBottom: 12 }}>The same brain, with the same rules and approvals, inside Claude Desktop, Claude Code, Cursor or Codex.</p>
      <div class="qc-stack">${(clients?.clients || []).map((c) => html`<div class="qc-card" key=${c.id}><h3>${c.name}</h3><p class="qc-small" style=${{ marginBottom: 8 }}>${c.how}</p><${Code} text=${c.code} /></div>`)}</div>
      ${clients?.webhooks ? html`<div class="qc-card" style=${{ marginTop: 12 }}><h3>Webhooks</h3><p class="qc-small" style=${{ marginBottom: 8 }}>${clients.webhooks.note}</p><${Code} text=${clients.webhooks.url} /></div>` : null}
    </div>
    <div class="qc-section">
      <h2 class="qc-h2">About</h2>
      <dl class="qc-kv"><dt>Version</dt><dd class="qc-mono">${s.version}</dd><dt>Brain folder</dt><dd class="qc-mono">${s.brain}</dd><dt>Address</dt><dd class="qc-mono">http://127.0.0.1:${s.port}</dd></dl>
      ${s.update?.available ? html`<div class="qc-note" style=${{ marginTop: 12 }}>qcobrain ${s.update.latest} is available.</div>` : null}
      <p class="qc-muted qc-small" style=${{ marginTop: 12 }}>To update: <span class="qc-mono">${s.updateHow}</span>. Updates never change your notes, sources or automations (see UPDATING.md).</p>
    </div>
  <//>`;
}

// =====================================================================================
// Answers: markdown, with OpenUI components where the model adds an openui-lang block
// =====================================================================================
// OpenUI's own GenUI path renders a whole answer as openui-lang, so a plain markdown answer would
// show nothing. This renderer shows markdown and renders only the fenced openui-lang blocks.
const GENUI_LIB = GenUI.openuiChatLibrary || UI.openuiChatLibrary;
const FENCE = /```openui-lang[^\n]*\n([\s\S]*?)(```|$)/g;

function splitAnswer(text) {
  if (/^\s*root\s*=/.test(text) && !text.includes("```")) return [{ kind: "ui", code: text }];
  const parts = [];
  let last = 0, m;
  FENCE.lastIndex = 0;
  while ((m = FENCE.exec(text))) {
    if (m.index > last) parts.push({ kind: "md", text: text.slice(last, m.index) });
    parts.push({ kind: "ui", code: m[1] });
    last = m.index + m[0].length;
    if (!m[0].length) break;
  }
  if (last < text.length) parts.push({ kind: "md", text: text.slice(last) });
  return parts;
}

// The "Checked by qcobrain" report the server appends (app/agent/checks.js formatReport) gets its
// own card; the stored text stays plain markdown for MCP clients and run reports.
const CHECK_MARK = "\n---\n**Checked by qcobrain**\n";
function splitCheck(text) {
  const i = text.lastIndexOf(CHECK_MARK);
  if (i < 0) return { body: text, checks: null };
  const checks = text.slice(i + CHECK_MARK.length).split("\n").map((l) => l.replace(/^-\s+/, "").trim()).filter(Boolean);
  return { body: text.slice(0, i).trimEnd(), checks };
}

function CheckCard({ lines }) {
  const warned = lines.some((l) => /^WARNING:/i.test(l));
  return html`<div class=${"qc-checked" + (warned ? " warned" : "")}>
    <div class="qc-checked-head">${Icon(warned ? I.ShieldAlert : I.ShieldCheck, 15)} Checked by qcobrain</div>
    <ul>${lines.map((l, i) => {
      const warn = /^WARNING:/i.test(l), ok = /^ok:/i.test(l);
      return html`<li key=${i} class=${warn ? "warn" : ok ? "ok" : ""}>${Icon(warn ? I.CircleAlert : ok ? I.CircleCheck : I.FileText, 14)}<span>${l.replace(/^(ok|WARNING):\s*/i, "")}</span></li>`;
    })}</ul>
  </div>`;
}

class UiBoundary extends React.Component {
  constructor(p) { super(p); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? html`<pre class="qc-code">${this.props.code}</pre>` : this.props.children; }
}

function AssistantAnswer({ message, isStreaming }) {
  const send = useThread((st) => st.processMessage);
  const raw = typeof message?.content === "string" ? message.content : "";
  const { body: text, checks } = useMemo(() => splitCheck(raw), [raw]);
  const parts = useMemo(() => splitAnswer(text), [text]);
  const onAction = useCallback((ev) => {
    if (ev?.type === "open_url") {
      const url = String(ev.params?.url || "");
      if (/^https?:\/\//i.test(url)) window.open(url, "_blank", "noopener,noreferrer");
      return;
    }
    if (ev?.type === "continue_conversation") {
      const extra = {};
      if (ev.formState && Object.keys(ev.formState).length) extra.form = ev.formState;
      if (ev.params?.context !== undefined) extra.context = ev.params.context;
      const content = (ev.humanFriendlyMessage || "Continue") + (Object.keys(extra).length ? "\n\n```json\n" + JSON.stringify(extra, null, 2) + "\n```" : "");
      send({ role: "user", content });
    }
  }, [send]);
  return html`<div class="qc-answer">${parts.map((p, i) => p.kind === "md"
    ? (p.text.trim() ? html`<${UI.MarkDownRenderer} key=${"md" + i} textMarkdown=${p.text} />` : null)
    : html`<div class="qc-genui" key=${"ui" + i}><${UiBoundary} code=${p.code}><${Lang.Renderer} response=${p.code} library=${GENUI_LIB} isStreaming=${!!isStreaming && i === parts.length - 1} onAction=${onAction} /><//></div>`)}
    ${checks?.length ? html`<${CheckCard} lines=${checks} />` : null}</div>`;
}

// =====================================================================================
// Shell
// =====================================================================================
const STARTERS = [
  { label: "What's in my brain?", prompt: "Give me a short tour of what my brain knows: the main topics, how many notes verify, and anything that fails verification." },
  { label: "Save a thought", prompt: "I want to save something to my brain. Ask me what it is, then capture my exact words and write a cited note." },
  { label: "Set up a daily brief", prompt: "Create a loop that runs every weekday at 8am: it reads my priorities and recent notes and sends me a short brief. Keep it switched off so I can review it." },
  { label: "Health check", prompt: "Run a health check on my brain: verify every citation, list the notes that fail and why, and suggest how to fix each one." },
];

function Welcome() {
  const { status, go } = useApp();
  const send = useThread((s) => s.processMessage);
  const connected = status?.engine?.connected;
  return html`<div class="qc-welcome">
    <img src="/brand/logo-icon.svg" alt="" />
    <h1>Ask your <span class="qc-glow">brain</span>.</h1>
    <p>Answers come from your own notes, with the source quoted. If something can't be cited, qcobrain says so.</p>
    ${connected ? html`<div class="qc-starters">${STARTERS.map((s) => html`<button class="qc-starter" key=${s.label} onClick=${() => send({ role: "user", content: s.prompt })}>${s.label}</button>`)}</div>`
      : html`<div style=${{ marginTop: 16 }}><button class="qc-btn big" onClick=${() => go("connect")}>${Icon(I.Plug, 17)} Connect a model</button></div>`}
  </div>`;
}

function ModelPill() {
  const { status, go } = useApp();
  const e = status?.engine;
  return html`<div class="qc-side-status" role="button" tabIndex="0" onClick=${() => go("connect")} title="Change model">
    <span class="qc-dot ${e?.connected ? "live" : "warn"}"></span>${e?.connected ? `${e.label}${e.model ? ` · ${e.model}` : ""}` : "No model connected"}
  </div>`;
}

const navLabel = (text, count) => html`<span class="qc-navlabel">${text}${count ? html`<span class="qc-badge">${count}</span>` : null}</span>`;

function parseHash() {
  const h = location.hash.replace(/^#\/?/, "");
  if (!h) return { path: undefined, sub: null };
  const m = /^automations\/run\/(run_[a-f0-9]+)/.exec(h);
  if (m) return { path: "automations", sub: `run:${m[1]}` };
  return { path: h.split(/[/?]/)[0] || undefined, sub: null };
}

const FONTS = { fontBody: '"Inter", system-ui, sans-serif', fontHeading: '"Space Grotesk", system-ui, sans-serif', fontLabel: '"Space Grotesk", system-ui, sans-serif', fontCode: '"JetBrains Mono", ui-monospace, monospace', fontNumbers: '"JetBrains Mono", ui-monospace, monospace' };
const ACCENT = { interactiveAccentDefault: "#E76F2A", interactiveAccentHover: "#CC5E1F", interactiveAccentPressed: "#B2521A", textBrand: "#E76F2A" };
const darkTheme = createTheme({ ...FONTS, ...ACCENT, background: "#0E0E0F", sunk: "#0F0F10", sunkLight: "#131314", sunkDeep: "#0B0B0C", elevated: "#161617", elevatedLight: "#1C1C1D", elevatedStrong: "#232325", elevatedIntense: "#2A2A2B", popoverBackground: "#161617", borderDefault: "#232325", borderInteractive: "#2A2A2B", textNeutralPrimary: "#FAF8F6", textNeutralSecondary: "#D8D5D1", textNeutralTertiary: "#9A9A9A", chatUserResponseBg: "#1C1C1D", chatUserResponseText: "#FAF8F6" });
const lightTheme = createTheme({ ...FONTS, ...ACCENT, background: "#FAF8F6", sunk: "#F0EDE9", elevated: "#FFFFFF", popoverBackground: "#FFFFFF", borderDefault: "#E5E0DB", borderInteractive: "#D6CFC7", textNeutralPrimary: "#1A1A1B", textNeutralSecondary: "#444444", textNeutralTertiary: "#6E6E6E", chatUserResponseBg: "#F0EDE9", chatUserResponseText: "#1A1A1B" });

function useMode() {
  const read = () => { try { return localStorage.getItem("qc-mode") || "system"; } catch { return "system"; } };
  const [pref, setPref] = useState(read);
  const mq = useMemo(() => window.matchMedia("(prefers-color-scheme: light)"), []);
  const [sysLight, setSysLight] = useState(mq.matches);
  useEffect(() => { const f = (e) => setSysLight(e.matches); mq.addEventListener("change", f); return () => mq.removeEventListener("change", f); }, [mq]);
  const mode = pref === "system" ? (sysLight ? "light" : "dark") : pref;
  useEffect(() => { document.documentElement.dataset.qcMode = mode; document.querySelector('meta[name="theme-color"]')?.setAttribute("content", mode === "light" ? "#FAF8F6" : "#0E0E0F"); }, [mode]);
  const set = (v) => { setPref(v); try { localStorage.setItem("qc-mode", v); } catch { /* private mode */ } };
  return [mode, pref, set];
}

function App() {
  const [route, setRoute] = useState(parseHash);
  const [status, refresh] = usePoll(() => api("/api/status"), 5000);
  const [toastMsg, toast] = useToastState();
  const [mode, pref, setMode] = useMode();
  useEffect(() => { const f = () => setRoute(parseHash()); window.addEventListener("hashchange", f); return () => window.removeEventListener("hashchange", f); }, []);
  const go = useCallback((path, sub = null) => { setRoute({ path, sub }); history.replaceState(null, "", path ? `#/${path}` : location.pathname); }, []);
  const llm = useMemo(() => fetchLLM({ url: "/api/chat", streamAdapter: agUIAdapter(), headers: H }), []);
  const storage = useMemo(() => restStorage({ baseUrl: "/api/threads", headers: H }), []);
  const components = useMemo(() => ({ AssistantMessage: AssistantAnswer }), []);
  const ctx = { status, refresh, toast, go, mode: pref, setMode };
  const inboxCount = (status?.inbox?.pending || 0) + (status?.inbox?.unread || 0);
  const A = AgentInterface;
  return html`<${Ctx.Provider} value=${ctx}>
    <${A} llm=${llm} storage=${storage} components=${components} logoUrl="/brand/logo-icon.svg" agentName="qcobrain"
      theme=${{ mode, darkTheme, lightTheme }} path=${route.path} onNavigate=${(next) => go(next)}>
      <${A.Sidebar}>
        <${A.SidebarHeader} />
        <${A.SidebarContent}>
          <${A.NewChatButton} />
          <${ModelPill} />
          <${A.SidebarItem} icon=${Icon(I.Plug, 14)} path="connect">Connect<//>
          <${A.SidebarItem} icon=${Icon(I.Boxes, 14)} path="apps">Apps<//>
          <${A.SidebarItem} icon=${Icon(I.Repeat, 14)} path="automations">${navLabel("Automations", status?.automations?.running)}<//>
          <${A.SidebarItem} icon=${Icon(I.Inbox, 14)} path="inbox">${navLabel("Inbox", inboxCount)}<//>
          <${A.SidebarItem} icon=${Icon(I.Brain, 14)} path="brain">Brain<//>
          <${A.SidebarItem} icon=${Icon(I.Settings, 14)} path="settings">Settings<//>
          <${A.SidebarSeparator} />
          <${A.ThreadList} />
        <//>
      <//>
      <${A.Welcome}><${Welcome} /><//>
      <${A.Route} path="connect"><${ConnectPage} /><//>
      <${A.Route} path="apps"><${AppsPage} /><//>
      <${A.Route} path="automations"><${AutomationsPage} sub=${route.sub} /><//>
      <${A.Route} path="inbox"><${InboxPage} /><//>
      <${A.Route} path="brain"><${BrainPage} /><//>
      <${A.Route} path="settings"><${SettingsPage} /><//>
    <//>
    ${toastMsg ? html`<div class="qc-toast" role="status">${toastMsg}</div>` : null}
  <//>`;
}

// OpenUI remembers whether the sidebar is open and starts it closed. On a first visit at desktop
// width, start it open so the pages are easy to find; after that, the person's choice sticks.
try {
  if (localStorage.getItem("openui-agent-sidebar-open") === null && window.matchMedia("(min-width: 900px)").matches) {
    localStorage.setItem("openui-agent-sidebar-open", "true");
  }
} catch { /* storage blocked: OpenUI's default applies */ }

createRoot(document.getElementById("root")).render(html`<${App} />`);
