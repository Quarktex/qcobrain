// Tamper-evident ledger over the source registry: a port of engine/ledger.py. Entries are
// written in Python's json.dumps layout so either engine can verify the other's chain.
// The ledger lives at <brain>/ledger.jsonl.
import fs from "node:fs";
import path from "node:path";
import { pyJson, pyTimestamp, sha256 } from "../util.js";
import { loadRegistry } from "./engine.js";

const H = (s) => sha256(Buffer.from(s, "utf8"));
const ledgerPath = (brain) => path.join(brain, "ledger.jsonl");

function entries(brain) {
  const p = ledgerPath(brain);
  if (!fs.existsSync(p)) return [];
  return fs.readFileSync(p, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
}

export function readLedgerTail(brain) {
  try { const e = entries(brain); return e.length ? e[e.length - 1] : null; } catch { return null; }
}

/** source_key -> full sha256 of the source file, sorted by key. */
export function leaves(brain) {
  const reg = loadRegistry(brain);
  const out = {};
  for (const key of [...reg.keys()].sort()) {
    const p = path.resolve(brain, reg.get(key).path);
    out[key] = fs.existsSync(p) ? sha256(fs.readFileSync(p)) : "MISSING";
  }
  return out;
}

export function merkle(hashes) {
  if (!hashes.length) return [sha256(Buffer.alloc(0)), [[]]];
  let level = hashes.slice();
  const levels = [level];
  while (level.length > 1) {
    if (level.length % 2) level = [...level, level[level.length - 1]];
    const next = [];
    for (let i = 0; i < level.length; i += 2) next.push(H(level[i] + level[i + 1]));
    level = next;
    levels.push(level);
  }
  return [level[0], levels];
}

const entryHash = (e) => H(pyJson({ ts: e.ts, merkle_root: e.merkle_root, sources: e.sources, prev: e.prev }, true));

export function commit(brain) {
  const lv = leaves(brain);
  const [root] = merkle(Object.values(lv));
  const last = readLedgerTail(brain);
  const entry = { ts: pyTimestamp(), merkle_root: root, sources: lv, prev: last ? last.entry_hash : "genesis" };
  entry.entry_hash = entryHash(entry);
  fs.appendFileSync(ledgerPath(brain), pyJson(entry) + "\n");
  return entry;
}

export function audit(brain) {
  const es = entries(brain);
  if (!es.length) return { ok: false, error: "no ledger — run commit first" };
  let prev = "genesis";
  for (let i = 0; i < es.length; i++) {
    const e = es[i];
    if (e.prev !== prev || e.entry_hash !== entryHash(e)) return { ok: false, error: `ledger chain broken at entry ${i}` };
    prev = e.entry_hash;
  }
  const last = es[es.length - 1];
  const now = leaves(brain), then = last.sources;
  const tk = Object.keys(then), nk = Object.keys(now);
  const drifted = tk.filter((k) => k in now && then[k] !== now[k]).sort();
  const sameKeys = tk.length === nk.length && tk.every((k) => k in now);
  return {
    ok: !drifted.length && sameKeys, chain: "intact", entries: es.length, committed_root: last.merkle_root,
    drifted, added: nk.filter((k) => !(k in then)).sort(), removed: tk.filter((k) => !(k in now)).sort(),
  };
}

export function inclusionProof(brain, sourceKey) {
  const last = readLedgerTail(brain);
  if (!last || !(sourceKey in last.sources)) return null;
  const keys = Object.keys(last.sources);
  const [root, levels] = merkle(Object.values(last.sources));
  let i = keys.indexOf(sourceKey);
  const proofPath = [];
  for (const level of levels.slice(0, -1)) {
    const padded = level.length % 2 ? [...level, level[level.length - 1]] : level;
    const sib = i % 2 === 0 ? i + 1 : i - 1;
    proofPath.push({ side: i % 2 === 0 ? "R" : "L", hash: padded[sib] });
    i = Math.floor(i / 2);
  }
  const rec = loadRegistry(brain).get(sourceKey);
  const p = rec ? path.resolve(brain, rec.path) : null;
  const current = p && fs.existsSync(p) ? sha256(fs.readFileSync(p)) : "MISSING";
  return { root, leaf_committed: last.sources[sourceKey], leaf_current: current, match: current === last.sources[sourceKey], path: proofPath };
}

export function verifyInclusion(leaf, proofPath, root) {
  let h = leaf;
  for (const step of proofPath) h = step.side === "R" ? H(h + step.hash) : H(step.hash + h);
  return h === root;
}
