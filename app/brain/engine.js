// CiteGate in JavaScript: a line-for-line port of engine/{ingest,verify,graph,retrieve}.py.
// test/parity.test.mjs runs both engines on the same brain and requires identical output.
import fs from "node:fs";
import path from "node:path";
import { normWs, pyFind, readText, sha256 } from "../util.js";
import { readLedgerTail, leaves } from "./ledger.js";

// ---------- ingest ----------
const SRC_BLOCK_RE = /```src\n([\s\S]*?)```/g;
const WIKILINK_RE = /\[\[([a-z0-9-]+)\]\]/g;
const FRONTMATTER_RE = /^---\n([\s\S]*?)\n---\n/;
const PY_WS_CHARS = "\\t\\n\\v\\f\\r\\x1c-\\x1f \\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000";
const STRIP_RE = new RegExp(`^[${PY_WS_CHARS}]+|[${PY_WS_CHARS}]+$`, "g");
const SPLITLINES_RE = /\n|\v|\f|\x1c|\x1d|\x1e|\x85|\u2028|\u2029/;

export const pyStrip = (s) => s.replace(STRIP_RE, "");
const stripChars = (s, ch) => { let a = 0, b = s.length; while (a < b && s[a] === ch) a++; while (b > a && s[b - 1] === ch) b--; return s.slice(a, b); };
const splitlines = (s) => { const out = s.split(SPLITLINES_RE); if (out.length && out[out.length - 1] === "" ) out.pop(); return out; };
const cpLen = (s) => (/[\ud800-\udfff]/.test(s) ? [...s].length : s.length);

export const TIER_RANK = { self: 3, "own-artifact": 2, audit: 1, "third-party": 0 };

export function classifyTrust(origin) {
  const o = origin.toLowerCase();
  if (o.startsWith("self /")) return "self";
  if (o.startsWith("own codebase") || o.startsWith("own pitch")) return "own-artifact";
  if (o.startsWith("audit")) return "audit";
  return "third-party";
}

export const fileSha12 = (p) => sha256(fs.readFileSync(p)).slice(0, 12);

export function loadRegistry(brain) {
  const recs = new Map();
  const reg = path.join(brain, "sources", "_sources.md");
  if (!fs.existsSync(reg)) return recs;
  for (const line of splitlines(readText(reg))) {
    if (!line.startsWith("|")) continue;
    const cols = stripChars(line, "|").split("|").map(pyStrip);
    if (cols[0] === "source-key" || cols[0] === "" || /^[-:]+$/.test(cols[0])) continue;
    if (cols.length < 4) continue;
    const [key, p, sha12, origin] = cols;
    recs.set(key, { key, path: p, sha12, origin, trust_tier: classifyTrust(origin) });
  }
  return recs;
}

export function parseSrcBlock(raw) {
  const fields = {};
  let cur = null;
  for (const line of splitlines(raw)) {
    const m = /^(source|anchor|quote|hash|captured_on):\s*(.*)$/.exec(line);
    if (m) { cur = m[1]; fields[cur] = m[2]; }
    else if (cur) fields[cur] += "\n" + line;
  }
  if (!("source" in fields) || !("quote" in fields)) return null;
  let quote = pyStrip(fields.quote);
  if (quote.startsWith('"') && quote.endsWith('"')) quote = quote.slice(1, -1);
  return {
    source_key: pyStrip(fields.source),
    anchor: stripChars(pyStrip(fields.anchor ?? ""), '"'),
    quote,
    hash12: pyStrip(fields.hash ?? ""),
  };
}

export function parseNote(file, text) {
  const stem = path.basename(file).replace(/\.[^.]*$/, "");
  const fm = FRONTMATTER_RE.exec(text);
  let title = stem, pinned = false, status = "active", id = stem;
  const meta = {};
  if (fm) {
    for (const line of splitlines(fm[1])) {
      const k = line.indexOf(":");
      if (k > 0) meta[line.slice(0, k).trim()] = pyStrip(line.slice(k + 1));
      if (line.startsWith("title:")) title = pyStrip(line.split(":").slice(1).join(":"));
      else if (line.startsWith("pinned:")) pinned = line.includes("true");
      else if (line.startsWith("status:")) status = pyStrip(line.split(":").slice(1).join(":"));
      else if (line.startsWith("id:")) id = pyStrip(line.split(":").slice(1).join(":"));
    }
  }
  const body = fm ? text.slice(fm[0].length) : text;
  const cites = [...body.matchAll(SRC_BLOCK_RE)].map((m) => parseSrcBlock(m[1])).filter(Boolean);
  const links = [...new Set([...body.matchAll(WIKILINK_RE)].map((m) => m[1]))].sort();
  const prose = body.replace(SRC_BLOCK_RE, "");
  return { id, path: file, title, body: prose, links, cites, pinned, status, meta };
}

/** wiki/README.md explains the folder; it is not a note. Hidden from counts and lists, not from retrieval. */
export const isDocNote = (idOrPath) => /(^|[\\/])readme(\.md)?$/i.test(String(idOrPath || ""));

export function loadNotes(brain) {
  const notes = new Map();
  const wiki = path.join(brain, "wiki");
  if (!fs.existsSync(wiki)) return notes;
  const names = fs.readdirSync(wiki, { withFileTypes: true }).filter((d) => d.isFile() && d.name.endsWith(".md")).map((d) => d.name).sort();
  for (const name of names) {
    const p = path.join(wiki, name);
    const n = parseNote(p, readText(p));
    notes.set(n.id, n);
  }
  return notes;
}

// ---------- verify ----------
export function verifyNote(note, registry, brain, cache = new Map()) {
  const proofs = [];
  for (const cite of note.cites) {
    const rec = registry.get(cite.source_key);
    const qhash = sha256(Buffer.from(cite.quote, "utf8")).slice(0, 12);
    const p = rec ? path.resolve(brain, rec.path) : null;
    if (!rec || !fs.existsSync(p)) {
      proofs.push({ source_key: cite.source_key, path: rec ? rec.path : "?", hash_expected: cite.hash12, hash_actual: "", quote_sha256: qhash, offset: -1, verified: false, reason: "missing-source" });
      continue;
    }
    if (!cache.has(p)) cache.set(p, { hash: fileSha12(p), text: readText(p) });
    const { hash: actual, text } = cache.get(p);
    let offset = pyFind(text, cite.quote);
    if (offset < 0 && normWs(text).includes(normWs(cite.quote))) offset = -2;
    const base = { source_key: cite.source_key, path: rec.path, hash_expected: cite.hash12, hash_actual: actual, quote_sha256: qhash };
    if (offset === -1) proofs.push({ ...base, offset: -1, verified: false, reason: "quote-drift" });
    else if (actual !== cite.hash12) proofs.push({ ...base, offset, verified: false, reason: "hash-drift" });
    else proofs.push({ ...base, offset, verified: true, reason: "ok" });
  }
  return { note_id: note.id, verified: proofs.length > 0 && proofs.every((x) => x.verified), proofs };
}

export const failedReasons = (v, sep = ":") => v.proofs.filter((p) => !p.verified).map((p) => `${p.source_key}${sep}${p.reason}`).join("; ");

// ---------- graph ----------
export function buildGraph(notes, registry) {
  const nodeIds = [...notes.keys(), ...registry.keys()];
  const idx = new Map();
  nodeIds.forEach((id, i) => idx.set(id, i));
  const kind = [...Array(notes.size).fill("note"), ...Array(registry.size).fill("source")];
  const tier = [];
  for (const n of notes.values()) {
    const tiers = n.cites.filter((c) => registry.has(c.source_key)).map((c) => registry.get(c.source_key).trust_tier);
    let best = null;
    for (const t of tiers) if (best === null || TIER_RANK[t] > TIER_RANK[best]) best = t;
    tier.push(best ?? "third-party");
  }
  for (const r of registry.values()) tier.push(r.trust_tier);
  const adj = nodeIds.map(() => new Set());
  for (const [nid, note] of notes) {
    const i = idx.get(nid);
    for (const link of note.links) if (idx.has(link)) { adj[i].add(idx.get(link)); adj[idx.get(link)].add(i); }
    for (const c of note.cites) if (idx.has(c.source_key)) { adj[i].add(idx.get(c.source_key)); adj[idx.get(c.source_key)].add(i); }
  }
  const indptr = [0], indices = [];
  for (const s of adj) { indices.push(...[...s].sort((a, b) => a - b)); indptr.push(indices.length); }
  return { nodeIds, kind, tier, indptr, indices, idx, neighbors: (i) => indices.slice(indptr[i], indptr[i + 1]) };
}

export function expand(g, seeds, hops, minTier) {
  const floor = TIER_RANK[minTier];
  const dist = new Map();
  let frontier = seeds.filter((s) => g.idx.has(s) && TIER_RANK[g.tier[g.idx.get(s)]] >= floor).map((s) => g.idx.get(s));
  for (const i of frontier) dist.set(i, 0);
  for (let hop = 1; hop <= hops; hop++) {
    const nxt = [];
    for (const i of frontier) {
      for (const j of g.neighbors(i)) {
        if (dist.has(j) || TIER_RANK[g.tier[j]] < floor) continue;
        dist.set(j, hop);
        nxt.push(j);
      }
    }
    frontier = nxt;
  }
  const out = new Map();
  for (const [i, d] of dist) if (g.kind[i] === "note") out.set(g.nodeIds[i], d);
  return out;
}

// ---------- retrieve ----------
const TOKEN_RE = /[a-z0-9]+/g;
function stem(t) {
  for (const suf of ["ing", "edly", "ed", "ies", "es", "s"]) {
    if (t.endsWith(suf) && t.length - suf.length >= 3) { t = t.slice(0, -suf.length); break; }
  }
  if (t.endsWith("e") && t.length >= 4) t = t.slice(0, -1);
  return t;
}
export const toks = (s) => (s.toLowerCase().match(TOKEN_RE) || []).map(stem);
export const estTokens = (s) => Math.max(1, Math.floor(cpLen(s) / 4));

export class BM25 {
  constructor(docs, k1 = 1.5, b = 0.75) {
    this.k1 = k1; this.b = b;
    this.tf = new Map(); this.dl = new Map(); this.df = new Map();
    for (const [d, text] of docs) {
      const c = new Map();
      for (const t of toks(text)) c.set(t, (c.get(t) || 0) + 1);
      this.tf.set(d, c);
      let n = 0; for (const v of c.values()) n += v;
      this.dl.set(d, n);
      for (const t of c.keys()) this.df.set(t, (this.df.get(t) || 0) + 1);
    }
    let sum = 0; for (const v of this.dl.values()) sum += v;
    this.avgdl = sum / Math.max(1, this.dl.size);
    this.n = docs.size;
  }
  score(q, d) {
    let s = 0;
    const tf = this.tf.get(d);
    for (const t of toks(q)) {
      if (!tf.has(t)) continue;
      const df = this.df.get(t) || 0;
      const idf = Math.log(1 + (this.n - df + 0.5) / (df + 0.5));
      const f = tf.get(t);
      s += idf * f * (this.k1 + 1) / (f + this.k1 * (1 - this.b + this.b * this.dl.get(d) / this.avgdl));
    }
    return s;
  }
}

const cmpDesc = (a, b) => (a < b ? 1 : a > b ? -1 : 0);

export class Engine {
  constructor(brain) {
    this.brain = path.resolve(brain);
    this.registry = loadRegistry(this.brain);
    this.notes = loadNotes(this.brain);
    this.g = buildGraph(this.notes, this.registry);
    const docs = new Map();
    for (const [id, n] of this.notes) docs.set(id, (n.title + "\n").repeat(2) + n.body);
    this.bm25 = new BM25(docs);
    this.cache = new Map();
    this.committed = null;
    this.ledgerRoot = null;
    const last = readLedgerTail(this.brain);
    if (last) { this.committed = last.sources; this.ledgerRoot = last.merkle_root; this.current = leaves(this.brain); }
  }

  verify(noteOrId) {
    const n = typeof noteOrId === "string" ? this.notes.get(noteOrId) : noteOrId;
    return n ? verifyNote(n, this.registry, this.brain, this.cache) : null;
  }

  retrieve(query, { hops = 2, budget = 2000, trustFloor = "third-party", seedsK = 8 } = {}) {
    const ids = [...this.notes.keys()];
    const scores = new Map(ids.map((d) => [d, this.bm25.score(query, d)]));
    const ranked = ids.map((d, i) => [d, i]).sort((a, b) => (-scores.get(a[0])) - (-scores.get(b[0])) || a[1] - b[1]).map((x) => x[0]);
    const seeds = ranked.slice(0, seedsK).filter((d) => scores.get(d) > 0);
    const candidates = expand(this.g, seeds, hops, trustFloor);
    const res = { query, trust_floor: trustFloor, budget, spent: 0, ledger_root: this.ledgerRoot, blocks: [], refusals: [] };
    const scored = [];
    for (const [nid, hop] of candidates) {
      const note = this.notes.get(nid);
      if (note.status !== "active") { res.refusals.push({ note_id: nid, reason: "inactive", detail: `status=${note.status}` }); continue; }
      scored.push([scores.get(nid) / (1 + hop), nid, hop]);
    }
    scored.sort((a, b) => (b[0] - a[0]) || cmpDesc(a[1], b[1]) || (b[2] - a[2]));
    for (const [score, nid, hop] of scored) {
      const note = this.notes.get(nid);
      const v = this.verify(note);
      if (!v.verified) { res.refusals.push({ note_id: nid, reason: "unverified", detail: failedReasons(v) || "no-citations" }); continue; }
      const text = pyStrip(note.body);
      const cost = estTokens(text);
      if (res.spent + cost > budget) { res.refusals.push({ note_id: nid, reason: "budget", detail: `needs ${cost}, ${budget - res.spent} left` }); continue; }
      res.spent += cost;
      const proofs = v.proofs.map((p) => {
        const d = { ...p };
        if (this.committed && Object.keys(this.committed).length) d.ledger_ok = (this.committed[p.source_key] ?? null) === (this.current[p.source_key] ?? null);
        return d;
      });
      res.blocks.push({ note_id: nid, title: note.title, hop, score: Math.round(score * 1000) / 1000, tokens: cost, text, proofs });
    }
    return res;
  }

  /** Every note with its verification state. */
  statusAll() {
    const out = [];
    for (const n of this.notes.values()) out.push({ note: n, v: this.verify(n) });
    return out;
  }
}

/** Human-readable rendering, same layout as `python -m engine`. */
export function formatResult(res) {
  const L = [`query: ${res.query}\ntrust floor: ${res.trust_floor} | budget: ${res.spent}/${res.budget} tok`, `\n=== ${res.blocks.length} VERIFIED BLOCKS ===`];
  for (const b of res.blocks) {
    L.push(`\n[${b.note_id}] hop=${b.hop} score=${b.score} tok=${b.tokens}`, `  ${b.title}`);
    for (const p of b.proofs) L.push(`  proof: ${p.source_key} @ byte ${p.offset} hash ${p.hash_actual} quote#${p.quote_sha256} -> ${p.reason}`);
  }
  L.push(`\n=== ${res.refusals.length} REFUSALS (declared gaps) ===`);
  for (const r of res.refusals) L.push(`  [${r.note_id}] ${r.reason}: ${r.detail}`);
  return L.join("\n");
}
