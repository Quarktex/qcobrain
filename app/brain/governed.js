// The brain's write rules, enforced in code for every model and every caller (chat, loops,
// workflows, MCP clients). See UPDATING.md for the rules in plain words. Summary:
//   1. Paths stay inside the brain. Dot-folders (.qcobrain secrets, .git, .env) are off-limits,
//      and so is the program's own code.
//   2. A file can be overwritten in full only after it was read in this run.
//   3. Captured sources never change. New sources enter only through capture, which checks the
//      text was really seen (the owner's own chat words, a fetched page, an app result, a file).
//      The source registry only grows.
//   4. Notes are checked by CiteGate the moment they are written. Automations may only create
//      or edit notes marked origin: agent-generated that are not pinned, and a note an automation
//      writes must verify or the write is rolled back.
//   5. Nothing is deleted. Notes are archived (agent-generated, unpinned only).
//   6. Automations write only where their `writes:` level allows.
//   7. Agents may draft or edit loops/ and workflows/, but only switched off (enabled: false).
//      The owner turns an automation on in the app, after seeing what it does. Automations
//      never create or change automations.
import fs from "node:fs";
import path from "node:path";
import { EventEmitter } from "node:events";
import { Engine, failedReasons, loadRegistry, parseNote, fileSha12, pyStrip, isDocNote } from "./engine.js";
import { normWs, readText, sha12, slugify, today, truncate } from "../util.js";

export class GuardError extends Error {}

const FRAMEWORK = new Set(["app", "bin", "ui", "engine", "runner", "vendor-src", "node_modules", "bench", "test",
  "package.json", "package-lock.json", "start.command", "start.sh", "start.bat"]);
const WRITE_ZONES = {
  none: [],
  inbox: ["inbox", "runtime", "digests"],
  notes: ["wiki", "inbox", "runtime", "digests", "log", "sources", "archives"],
};

/** Shared, cached view of one brain. Rebuilds the engine when files change. */
export class BrainStore extends EventEmitter {
  constructor(brain) {
    super();
    this.setMaxListeners(50);
    this.brain = path.resolve(brain);
    this.real = fs.existsSync(this.brain) ? fs.realpathSync(this.brain) : this.brain;
    this._eng = null; this._fp = null; this._at = 0;
  }

  fingerprint() {
    const parts = [];
    const stat = (p) => { try { const s = fs.statSync(p); parts.push(`${p}:${s.mtimeMs}:${s.size}`); } catch { parts.push(`${p}:-`); } };
    const wiki = path.join(this.brain, "wiki");
    try { for (const n of fs.readdirSync(wiki).sort()) if (n.endsWith(".md")) stat(path.join(wiki, n)); } catch { /* no wiki */ }
    stat(path.join(this.brain, "sources", "_sources.md"));
    stat(path.join(this.brain, "ledger.jsonl"));
    for (const r of loadRegistry(this.brain).values()) stat(path.resolve(this.brain, r.path));
    return parts.join("|");
  }

  engine() {
    const now = Date.now();
    if (this._eng && now - this._at < 1500) return this._eng;
    this._at = now;
    const fp = this.fingerprint();
    if (fp !== this._fp || !this._eng) { this._eng = new Engine(this.brain); this._fp = fp; }
    return this._eng;
  }

  invalidate() { this._at = 0; this._fp = null; }

  stats() {
    const e = this.engine();
    let verified = 0, notes = 0; const failing = [];
    for (const { note, v } of e.statusAll()) {
      if (isDocNote(note.path)) continue;
      notes++;
      if (v.verified) verified++;
      else if (note.cites.length || note.meta?.type) failing.push({ id: note.id, title: note.title, why: failedReasons(v, ": ") || "no citation" });
    }
    return { notes, verified, failing, sources: e.registry.size, ledgerRoot: e.ledgerRoot };
  }
}

/** One run's governed access to the brain. Create a new one per chat turn / automation run. */
export class Governed {
  constructor(store, ctx = {}) {
    this.store = store;
    this.brain = store.brain;
    this.ctx = ctx;               // { actor: {kind, name, writes}, owner, userTexts[], observed[] }
    this.actor = ctx.actor || { kind: "chat", name: "chat" };
    this.readPaths = new Set();
    this.changes = [];
  }

  get isAutomation() { return this.actor.kind === "automation"; }

  // ---- paths ----
  resolve(rel, { write = false } = {}) {
    let raw = String(rel ?? ".").trim().replace(/\\/g, "/");
    if (raw === "" || raw === "/") raw = ".";
    let abs = path.isAbsolute(raw) ? path.resolve(raw) : path.resolve(this.brain, raw.replace(/^\.\//, ""));
    if (abs !== this.brain && !abs.startsWith(this.brain + path.sep)) {
      if (path.isAbsolute(raw)) abs = path.resolve(this.brain, raw.replace(/^\/+/, ""));
      if (abs !== this.brain && !abs.startsWith(this.brain + path.sep)) throw new GuardError(`${rel} is outside the brain`);
    }
    const relp = path.relative(this.brain, abs).split(path.sep).join("/") || ".";
    const segs = relp === "." ? [] : relp.split("/");
    const dot = segs.find((s) => s.startsWith("."));
    if (dot && !(!write && relp.startsWith(".claude/skills/"))) throw new GuardError(`${relp} is private: dot-folders hold secrets and settings`);
    if (segs.includes("node_modules")) throw new GuardError(`${relp} is not part of the brain`);
    let probe = abs;
    while (!fs.existsSync(probe) && probe !== this.brain) probe = path.dirname(probe);
    const real = fs.existsSync(probe) ? fs.realpathSync(probe) : probe;
    if (real !== this.store.real && !real.startsWith(this.store.real + path.sep)) throw new GuardError(`${relp} links outside the brain`);
    return { abs, rel: relp, top: segs[0] || "." };
  }

  zoneCheck(r) {
    if (FRAMEWORK.has(r.top)) throw new GuardError(`${r.rel} is part of the qcobrain program, which agents never change`);
    if (this.isAutomation) {
      const level = this.actor.writes || "notes";
      const zones = WRITE_ZONES[level];
      if (zones && !zones.includes(r.top)) {
        throw new GuardError(level === "none" ? "this automation is read-only (writes: none)"
          : `this automation may only write in ${zones.join("/, ")}/ (writes: ${level})`);
      }
    }
  }

  isNote(r) { return r.top === "wiki" && r.rel.split("/").length === 2 && r.rel.endsWith(".md") && !r.rel.endsWith("/README.md"); }

  noteState(abs) {
    const e = this.store.engine();
    const n = parseNote(abs, readText(abs));
    return { note: n, v: e.verify(n) };
  }

  checkWrite(r, { full, newText }) {
    this.zoneCheck(r);
    const existed = fs.existsSync(r.abs);
    if (existed && fs.statSync(r.abs).isDirectory()) throw new GuardError(`${r.rel} is a folder`);
    if (existed && full && !this.readPaths.has(r.abs)) throw new GuardError(`read ${r.rel} before overwriting it, so nothing in it is lost`);
    if (r.top === "sources") {
      if (r.rel !== "sources/_sources.md") throw new GuardError(`${r.rel} is in sources/, and sources only enter through brain_capture (which records their hash) and never change`);
      if (existed && newText != null) {
        const rows = readText(r.abs).split("\n").filter((l) => l.startsWith("|"));
        const lost = rows.filter((l) => !newText.includes(l));
        if (lost.length) throw new GuardError(`that would remove ${lost.length} row(s) from the source registry; the registry only grows`);
      }
    }
    if ((r.top === "loops" || r.top === "workflows") && r.rel.endsWith(".md")) {
      if (this.isAutomation) throw new GuardError("automations never create or change automations");
      if (newText != null && /^enabled:\s*(true|yes|on)\s*$/im.test((/^---\r?\n([\s\S]*?)\r?\n---/.exec(newText) || [])[1] || "")) {
        throw new GuardError(`agents save automations switched off: set "enabled: false" in ${r.rel}. The owner reviews it and turns it on in Automations`);
      }
    }
    if (this.isNote(r) && this.isAutomation && existed) {
      const { note } = this.noteState(r.abs);
      if (note.pinned) throw new GuardError(`${r.rel} is pinned; automations never change pinned notes`);
      if ((note.meta.origin || "") !== "agent-generated") throw new GuardError(`${r.rel} was written by the owner (origin: ${note.meta.origin || "unset"}); automations only change notes with origin: agent-generated`);
    }
  }

  record(r, action, before) {
    const after = fs.existsSync(r.abs) ? fs.readFileSync(r.abs) : Buffer.alloc(0);
    this.changes.push({ path: r.rel, action, created: before == null, before: before == null ? null : sha12(before), after: sha12(after) });
    this.store.invalidate();
    this.store.emit("brain.changed", { path: r.rel, action, actor: this.actor });
    if (this.isNote(r) && before == null) this.store.emit("note.created", { path: r.rel, actor: this.actor });
  }

  /** After a note is written: verify it. Automations get rolled back on failure. */
  afterNoteWrite(r, before) {
    if (!this.isNote(r)) return "";
    const { note, v } = this.noteState(r.abs);
    const problems = [];
    if (!v.verified) problems.push(`its citation does not verify (${failedReasons(v, ": ") || "no src block with source, quote and hash"})`);
    if (this.isAutomation && (note.meta.origin || "") !== "agent-generated") problems.push("an automation's note must say origin: agent-generated in its frontmatter");
    if (!problems.length) return " (citation verified)";
    if (this.isAutomation) {
      if (before == null) fs.rmSync(r.abs, { force: true }); else fs.writeFileSync(r.abs, before);
      this.changes.pop();
      this.store.invalidate();
      throw new GuardError(`note not saved: ${problems.join("; ")}. quote-drift means the quote is not word for word in the source; hash-drift means the hash is wrong`);
    }
    return `\nBUT ${problems.join("; ")}. quote-drift means the quote is not word for word in the source; hash-drift means the hash is wrong. Fix the note.`;
  }

  // ---- tools ----
  list({ path: p = ".", depth = 2 } = {}) {
    const r = this.resolve(p);
    if (!fs.existsSync(r.abs)) throw new GuardError(`no such folder: ${r.rel}`);
    const out = [];
    const walk = (dir, d) => {
      let ents;
      try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
      ents.sort((a, b) => (a.name < b.name ? -1 : 1));
      for (const ent of ents) {
        if (ent.name.startsWith(".") || ent.name === "node_modules" || ent.name === "__pycache__") continue;
        const full = path.join(dir, ent.name);
        const rel = path.relative(r.abs, full).split(path.sep).join("/");
        out.push(rel + (ent.isDirectory() ? "/" : ""));
        if (out.length > 400) return;
        if (ent.isDirectory() && d < depth) walk(full, d + 1);
      }
    };
    walk(r.abs, 1);
    return out.join("\n") || "(empty)";
  }

  read({ path: p, start_line }) {
    const r = this.resolve(p);
    if (!fs.existsSync(r.abs)) throw new GuardError(`no such file: ${r.rel}`);
    if (fs.statSync(r.abs).isDirectory()) return this.list({ path: p, depth: 1 });
    let text = readText(r.abs);
    this.readPaths.add(r.abs);
    let warn = "";
    if (this.isNote(r)) {
      const { v } = this.noteState(r.abs);
      if (!v.verified) warn = `!! UNVERIFIED NOTE (${failedReasons(v, ": ") || "no citation"}). Its claim has no surviving proof. Do not state it as fact; if you mention it, say it cannot be verified.\n\n`;
    }
    if (start_line) text = text.split("\n").slice(Math.max(0, start_line - 1)).join("\n");
    return warn + text;
  }

  grep({ pattern, path: p = "." }) {
    let rx;
    try { rx = new RegExp(pattern, "i"); } catch (e) { throw new GuardError(`bad pattern: ${e.message}`); }
    const r = this.resolve(p);
    const hits = [];
    const visit = (file) => {
      let text;
      try { if (fs.statSync(file).size > 2e6) return; text = fs.readFileSync(file, "utf8"); } catch { return; }
      const lines = text.split(/\r?\n/);
      for (let i = 0; i < lines.length && hits.length < 80; i++) {
        if (rx.test(lines[i])) hits.push(`${path.relative(this.brain, file).split(path.sep).join("/")}:${i + 1}: ${lines[i].trim().slice(0, 200)}`);
      }
    };
    const walk = (dir) => {
      let ents;
      try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
      ents.sort((a, b) => (a.name < b.name ? -1 : 1));
      for (const ent of ents) {
        if (hits.length >= 80) return;
        if (ent.name.startsWith(".") || ent.name === "node_modules" || ent.name === "__pycache__" || FRAMEWORK.has(ent.name) && dir === this.brain) continue;
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) walk(full); else visit(full);
      }
    };
    if (fs.existsSync(r.abs) && fs.statSync(r.abs).isDirectory()) walk(r.abs); else visit(r.abs);
    return hits.join("\n") || "(no matches)";
  }

  write({ path: p, content }) {
    const r = this.resolve(p, { write: true });
    const before = fs.existsSync(r.abs) ? fs.readFileSync(r.abs) : null;
    this.checkWrite(r, { full: true, newText: content });
    fs.mkdirSync(path.dirname(r.abs), { recursive: true });
    fs.writeFileSync(r.abs, content);
    this.readPaths.add(r.abs);
    this.record(r, "write", before);
    return `ok: write ${r.rel}` + this.afterNoteWrite(r, before);
  }

  append({ path: p, content }) {
    const r = this.resolve(p, { write: true });
    const before = fs.existsSync(r.abs) ? fs.readFileSync(r.abs) : null;
    this.checkWrite(r, { full: false, newText: (before ? before.toString("utf8") : "") + content });
    fs.mkdirSync(path.dirname(r.abs), { recursive: true });
    fs.appendFileSync(r.abs, content);
    this.record(r, "append", before);
    return `ok: append ${r.rel}` + this.afterNoteWrite(r, before);
  }

  replace({ path: p, old, new: neu }) {
    const r = this.resolve(p, { write: true });
    if (!fs.existsSync(r.abs)) throw new GuardError(`no such file: ${r.rel}`);
    const before = fs.readFileSync(r.abs);
    const t = before.toString("utf8");
    const n = old ? t.split(old).length - 1 : 0;
    if (!n) return "error: old text not found (it must match exactly, including line breaks)";
    const next = t.split(old).join(neu);
    this.checkWrite(r, { full: false, newText: next });
    fs.writeFileSync(r.abs, next);
    this.record(r, "replace", before);
    return `ok: replaced ${n} occurrence(s) in ${r.rel}` + this.afterNoteWrite(r, before);
  }

  hash({ path: p }) {
    const r = this.resolve(p);
    return sha12(fs.readFileSync(r.abs));
  }

  /** Capture raw material as a new, immutable, registered source. The text must have been seen. */
  capture({ kind, text, title, folder, url, from, tool }) {
    const owner = this.ctx.owner || "owner";
    let body, origin, defFolder;
    if (kind === "file") {
      const src = this.resolve(from);
      if (!fs.existsSync(src.abs) || fs.statSync(src.abs).isDirectory()) throw new GuardError(`no such file: ${from}`);
      if (src.top === "sources") throw new GuardError(`${src.rel} is already a source`);
      body = fs.readFileSync(src.abs);
      origin = `file / ${src.rel}, copied from the brain ${today()}`;
      defFolder = "files";
      title = title || path.basename(src.rel).replace(/\.[^.]+$/, "");
    } else {
      if (!text || normWs(text).length < 3) throw new GuardError("capture needs the exact text to keep");
      const want = normWs(text);
      if (kind === "self") {
        if (this.actor.kind === "chat") {
          const seen = (this.ctx.userTexts || []).some((u) => normWs(u).includes(want));
          if (!seen) throw new GuardError("kind self captures only the owner's own words from this chat, copied exactly. Quote what they wrote, word for word");
          origin = `self / ${owner}, said in chat ${today()}`;
        } else {
          origin = `relayed / told to ${this.actor.name || this.actor.kind} ${today()} (not seen by qcobrain)`;
        }
        defFolder = "notes-from-chat";
      } else if (kind === "web" || kind === "app") {
        const seen = (this.ctx.observed || []).find((o) => o.kind === kind && (kind !== "web" || !url || sameUrl(o.url, url)) && (normWs(o.text).includes(want) || (o.flat && normWs(o.flat).includes(want))));
        if (!seen) throw new GuardError(kind === "web" ? "capture kind web needs text copied exactly from a web_fetch result in this run (fetch the page first)" : "capture kind app needs text copied exactly from an apps_run result in this run");
        origin = kind === "web" ? `web / ${seen.url} fetched ${today()}` : `app / ${seen.tool || tool || "app"} via composio ${today()}`;
        url = url || seen.url;
        defFolder = kind === "web" ? "web" : "apps";
      } else throw new GuardError('kind must be "self", "web", "app" or "file"');
      body = Buffer.from(text.endsWith("\n") ? text : text + "\n", "utf8");
    }
    const fold = slugify(folder || defFolder) || "captured";
    if (this.isAutomation && !(WRITE_ZONES[this.actor.writes || "notes"] || ["sources"]).includes("sources")) throw new GuardError("this automation may not capture sources");
    const dir = path.join(this.brain, "sources", fold);
    const baseName = `${today()}-${slugify(title || firstLine(body.toString("utf8")), 50) || "source"}`;
    let name = `${baseName}${kind === "file" ? path.extname(from) || ".md" : ".md"}`;
    for (let k = 2; fs.existsSync(path.join(dir, name)); k++) name = `${baseName}-${k}${path.extname(name)}`;
    const dst = path.join(dir, name);
    const relDst = path.relative(this.brain, dst).split(path.sep).join("/");
    const regPath = path.join(this.brain, "sources", "_sources.md");
    if (!fs.existsSync(regPath)) throw new GuardError("this brain has no sources/_sources.md registry");
    const regText = readText(regPath);
    let key = slugify(`${fold}-${name.replace(/\.[^.]+$/, "")}`, 80);
    for (let k = 2; regText.includes(`| ${key} |`); k++) key = `${slugify(`${fold}-${name.replace(/\.[^.]+$/, "")}`, 76)}-${k}`;
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(dst, body);
    const h = fileSha12(dst);
    const regBefore = fs.readFileSync(regPath);
    const row = `| ${key} | ${relDst} | ${h} | ${origin.replace(/[|\n\r]/g, "/")} | ${today()} | ${today()} |\n`;
    fs.appendFileSync(regPath, (regBefore.toString("utf8").endsWith("\n") ? "" : "\n") + row);
    this.changes.push({ path: relDst, action: "capture", created: true, before: null, after: h });
    this.record({ rel: "sources/_sources.md", abs: regPath, top: "sources" }, "capture", regBefore);
    this.store.emit("source.captured", { key, path: relDst, origin, actor: this.actor });
    return `ok: captured as source key ${key} (hash ${h}, stored at ${relDst}, origin "${origin}"). To cite it, a wiki note's src block needs source: ${key}, hash: ${h}, and a quote copied word for word from that file.`;
  }

  archive({ id, reason }) {
    const e = this.store.engine();
    const n = e.notes.get(id);
    if (!n) throw new GuardError(`no note with id ${id}`);
    if (n.pinned) throw new GuardError(`${id} is pinned and can't be archived by an agent`);
    if ((n.meta.origin || "") !== "agent-generated") throw new GuardError(`${id} was written by the owner (origin: ${n.meta.origin || "unset"}); only agent-generated notes can be archived by an agent`);
    const from = n.path;
    const dst = path.join(this.brain, "archives", path.basename(from));
    if (fs.existsSync(dst)) throw new GuardError(`archives/${path.basename(from)} already exists`);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    const text = readText(from);
    fs.writeFileSync(dst, text.replace(/^status:.*$/m, `status: archived`) + (reason ? `\n<!-- archived ${today()}: ${reason.replace(/-->/g, "")} -->\n` : ""));
    fs.rmSync(from);
    this.changes.push({ path: path.relative(this.brain, from), action: "archive", created: false, before: sha12(Buffer.from(text)), after: null });
    this.store.invalidate();
    this.store.emit("brain.changed", { path: path.relative(this.brain, from), action: "archive", actor: this.actor });
    return `ok: archived ${id} to archives/${path.basename(from)}`;
  }

  search({ query, hops = 1, budget = 1500, trust = "third-party" }) {
    const res = this.store.engine().retrieve(query, { hops, budget, trustFloor: trust });
    const L = [];
    if (res.blocks.length) {
      L.push(`VERIFIED NOTES (${res.blocks.length}). Cite them by id:`);
      for (const b of res.blocks) {
        const srcs = [...new Set(b.proofs.map((p) => p.source_key))].join(", ");
        L.push(`\n[${b.note_id}] ${b.title}  (sources: ${srcs})\n${b.text}`);
      }
    } else L.push("No verified note matches this question.");
    const unver = res.refusals.filter((x) => x.reason === "unverified" && !isDocNote(x.note_id));
    if (unver.length) {
      L.push(`\nNOTES THAT FAILED VERIFICATION (never state these as fact; say they cannot be verified):`);
      for (const x of unver) L.push(`[${x.note_id}] ${x.detail}`);
    }
    const other = res.refusals.filter((x) => x.reason !== "unverified" && !isDocNote(x.note_id));
    if (other.length) L.push(`\nAlso matched but left out: ${other.map((x) => `${x.note_id} (${x.reason})`).join(", ")}`);
    return L.join("\n");
  }

  verify({ note }) {
    const e = this.store.engine();
    if (note) {
      const n = e.notes.get(note) || [...e.notes.values()].find((x) => x.path.endsWith(`/${note}`) || x.path.endsWith(`/${note}.md`));
      if (!n) throw new GuardError(`no note ${note}`);
      const v = e.verify(n);
      return JSON.stringify({ note: n.id, verified: v.verified, proofs: v.proofs.map(({ source_key, reason, offset, hash_expected, hash_actual }) => ({ source_key, reason, offset, hash_expected, hash_actual })) }, null, 1);
    }
    const s = this.store.stats();
    return `${s.verified} of ${s.notes} notes verify; ${s.sources} sources.` + (s.failing.length ? `\nFailing:\n${s.failing.map((f) => `- ${f.id}: ${f.why}`).join("\n")}` : "");
  }
}

function firstLine(s) { return pyStrip(String(s).split("\n").find((l) => l.trim()) || "").replace(/^#+\s*/, "").slice(0, 60); }
function sameUrl(a, b) {
  try { const x = new URL(a), y = new URL(b); return x.host === y.host && x.pathname.replace(/\/$/, "") === y.pathname.replace(/\/$/, ""); } catch { return a === b; }
}
export { truncate };
