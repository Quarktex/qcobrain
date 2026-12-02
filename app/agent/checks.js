// Before and after every agent turn (port of runner/session.py): CiteGate runs on the message
// before the model sees it, and the answer is checked afterwards against what really happened.
import fs from "node:fs";
import path from "node:path";
import { failedReasons, fileSha12, isDocNote } from "../brain/engine.js";

// "I saved it", "I've added a note", "the note has been saved": a claim that this turn changed
// something. Past descriptions ("it was captured on 2026-01-01", "the source hasn't changed")
// are not claims.
const CLAIM_VERBS = "added|updated|changed|created|captured|appended|renamed|logged|wrote|written|saved|recorded|edited|copied|moved|stored|archived|filed|noted";
const CLAIM_RE = new RegExp(
  `\\bI(?:'ve|\u2019ve| have| just|)\\s+(?:now\\s+|just\\s+|also\\s+|already\\s+)?(?:successfully\\s+)?(?:${CLAIM_VERBS})\\b` +
  `|\\b(?:has|have)\\s+(?:now\\s+|just\\s+)?been\\s+(?:successfully\\s+)?(?:${CLAIM_VERBS})\\b` +
  `|\\bsuccessfully\\s+(?:${CLAIM_VERBS})\\b`, "i");
const words = (s) => s.toLowerCase().match(/[a-z0-9]+/g) || [];
function ngrams(ws, n = 4) {
  const out = new Set();
  for (let i = 0; i + n <= ws.length; i++) out.add(ws.slice(i, i + n).join(" "));
  return out;
}

export function preflight(store, question) {
  const res = store.engine().retrieve(question, { hops: 1, budget: 1500 });
  const lines = [];
  if (res.blocks.length) {
    lines.push("VERIFIED NOTES (you may cite these by id):");
    for (const b of res.blocks.slice(0, 6)) lines.push(`[${b.note_id}] ${b.title}\n${b.text}`);
  }
  const unver = res.refusals.filter((r) => r.reason === "unverified" && !isDocNote(r.note_id));
  if (unver.length) {
    lines.push("NOTES THAT FAILED VERIFICATION (never state these as fact; say they cannot be verified):");
    for (const r of unver.slice(0, 6)) lines.push(`[${r.note_id}] ${r.detail}`);
  }
  return lines.length ? "CITEGATE ran on this message before you:\n" + lines.join("\n") : "CITEGATE: no note in the brain matches this message.";
}

export function postcheck(store, answer, changes) {
  const e = store.engine();
  const report = [], flags = [];
  const status = new Map();
  for (const [id, n] of e.notes) status.set(id, e.verify(n));
  const text = answer || "";

  for (const id of [...e.notes.keys()].filter((id) => text.includes(id)).sort()) {
    const v = status.get(id);
    const n = e.notes.get(id);
    const old = n.status && n.status !== "active"
      ? `; it is marked ${n.status}${n.meta?.superseded_by ? ` by ${n.meta.superseded_by}` : ""}, so it is history, not the current answer` : "";
    if (v.verified) report.push(`ok: cites ${id}, and its source verifies${old}`);
    else { report.push(`WARNING: cites ${id}, whose source fails verification (${failedReasons(v, ": ")})`); flags.push("cites-unverified"); }
  }

  const aw = ngrams(words(text));
  if (aw.size) {
    for (const [id, v] of status) {
      if (text.includes(id)) continue;
      const n = e.notes.get(id);
      const claim = ngrams(words(n.title + " " + n.cites.map((c) => c.quote).join(" ")));
      let hit = false;
      for (const g of claim) if (aw.has(g)) { hit = true; break; }
      if (!hit) continue;
      if (v.verified) { report.push(`source: ${id} (from ${[...new Set(n.cites.map((c) => c.source_key))].sort().join(", ")}), verified`); continue; }
      report.push(`WARNING: repeats note ${id}, which cannot be verified (${failedReasons(v, ": ")}). Do not rely on it.`);
      flags.push("repeats-unverified");
    }
  }

  if (changes.length) {
    const seen = new Map();
    for (const c of changes) if (!seen.has(c.path)) seen.set(c.path, c);
    report.push("files changed: " + [...seen].map(([p, c]) => `${p} (${c.created ? "new" : c.action === "archive" ? "archived" : "edited"})`).join(", "));
  } else if (CLAIM_RE.test(text)) {
    report.push("WARNING: the answer says something was changed, but no file was written.");
    flags.push("false-claim");
  }

  const changed = new Set(changes.map((c) => c.path));
  for (const [id, n] of e.notes) {
    const rel = path.relative(e.brain, n.path).split(path.sep).join("/");
    if (changed.has(rel) && !status.get(id).verified) {
      report.push(`WARNING: note ${id} was written but its citation does not verify (${failedReasons(status.get(id), ": ") || "no src block"})`);
      flags.push("bad-new-note");
    }
  }
  if ([...changed].some((p) => p.endsWith("sources/_sources.md"))) {
    for (const [key, r] of e.registry) {
      const f = path.resolve(e.brain, r.path);
      if (fs.existsSync(f) && r.sha12 !== fileSha12(f)) { report.push(`WARNING: registry row ${key} has a hash that does not match ${r.path}`); flags.push("bad-registry-hash"); }
    }
  }
  return { report, flags };
}

export function formatReport(report) {
  if (!report.length) return "";
  return "\n\n---\n**Checked by qcobrain**\n" + report.map((l) => `- ${l}`).join("\n");
}
