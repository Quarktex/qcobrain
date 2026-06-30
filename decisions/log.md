# Decisions Log

Append-only record of meaningful decisions and **why** they were made. New entries go at the
**bottom** (chronological); `/wiki-doctor` derives `digests/recent-decisions.md` from the last
~10 (newest first). Append manually whenever you decide something worth remembering — a
`type: decision` `wiki/` note can also point here via `decision_ref:`.

**Format per entry** (heading anchor `YYYY-MM-DD` so digests can link `decisions/log.md#YYYY-MM-DD`):

```
## YYYY-MM-DD — Short title

**Decision:** what was decided.

**Why:** the reasoning, constraints, and what would change your mind.

**Alternatives considered:** what else was on the table.

**Owner:** who's accountable.
```

Keep it terse. Future-you will thank present-you for capturing the *why*, not just the *what*.

---

## 2026-01-01 — EXAMPLE: adopt qcobrain as the co-brain (delete this entry)

**Decision:** Run Acme on qcobrain — a provenance-governed co-brain where every
factual write passes cite-or-refuse. Knowledge lives in `wiki/` (sourced), `inbox/` (unsourced
drafts), and `sources/` (raw proof); the brain refuses to state anything it can't cite.

**Why:** Cross-session, cross-model context is only an asset if it's *trustworthy*. Verbatim
quotes + content hashes + a source registry make provenance live and drift-detectable, so the
brain compounds sourced facts instead of accumulating confident guesses.

**Alternatives considered:** A free-form notes app (no provenance gate — rots into unverifiable
claims); a vector DB / RAG stack (heavier, opaque retrieval, no verbatim audit trail).

**Owner:** Dana Lee, Acme founder.

> This is a worked example showing the entry format. Delete it after your first real decision.
