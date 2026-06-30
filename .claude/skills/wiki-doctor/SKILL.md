---
name: wiki-doctor
description: Standing integrity check + regenerator for your co-brain. Re-resolves every `src` quote against `sources/`, detects drift/stale quotes/orphans/broken-links/circular-provenance, regenerates `INDEX.md` and the four `digests/` deterministically, and burns down `inbox/` drafts older than 14 days. Read-only except the derived files. Triggers - "check my brain", "wiki health", "wiki-doctor", or run weekly as a Cadence ritual.
requires: core
---

> Inherits `references/kernel.md` (the provenance contract). Reads `references/wiki-spec.md` for schema.

This is the Cadence layer for knowledge: it turns provenance from per-run discipline into a standing guarantee.
Run it weekly (pair with `/curator`).

## Execution

### 1 — Source integrity (drift detection)
- For every file in `sources/`, recompute `shasum -a 256 <f> | cut -c1-12` and compare to `sources/_sources.md`.
  Hash changed → the source was edited; mark its `last_verified` stale and check dependent notes.
- For every `src` block in every `wiki/` note, re-resolve `source` → path and confirm the `quote` is still a
  verbatim (whitespace-normalized) substring. List any that no longer resolve as **STALE** with the note id, the
  source-key, and the failing quote.
- Flag any source-key referenced by a note but missing from `_sources.md` (broken registry), and any source file
  on disk not registered (unindexed source).

### 2 — Graph integrity
- **Orphans:** notes with no inbound or outbound `[[wikilinks]]` (`links: []` and not referenced). List them as
  candidates for linking or merging.
- **Broken links:** `[[wikilinks]]` / `links:` ids that don't resolve to a `wiki/` file.
- **Circular provenance:** any `src` block whose `source` is actually a `wiki/` id (forbidden). Flag loudly.
- **Near-duplicates:** notes with near-identical titles/tags — candidates to merge (leave the merge to `/curator`).

### 3 — Inbox burn-down
- List `inbox/` drafts with age. Anything older than **14 days** → flag for resolution (source it → `wiki/`, or
  archive it to `archives/`). The inbox is a quarantine, not a graveyard.

### 4 — Regenerate the derived files (deterministic)
- **`INDEX.md`** — rebuild from `wiki/` frontmatter. Sections in order, each fenced:
  - `## NOTES` — `id | type | tags | gloss | verified` (one row per active note; gloss ≤~90 chars).
  - `## ALIASES` — `natural-language query -> note-id`. **Preserve hand-curated aliases across regen**; append
    obvious new ones only.
  - `## SUPERSEDED` — `old-id -> new-id` (from `superseded_by`).
  - `## HEALTH` — `notes: N (active/superseded) | sources: S | inbox: M | orphans: | stale: | broken-links: | last wiki-doctor: <date>`.
- **`digests/`** — regenerate the four preflight files from `context/` + `decisions/` + `wiki/` (each ≤~40 lines,
  every line ending in its provenance pointer `(→ note-id)`):
  - `product.md` ← `context/about-business.md` (+ sourced product notes)
  - `goals.md` ← `context/priorities.md`
  - `recent-decisions.md` ← last ~10 of `decisions/log.md`, newest first
  - `user-profile.md` ← `context/about-you.md` + `references/voice.md`
- Never leave `INDEX.md` or `digests/` diverged from disk.

### 5 — Report
Print a health summary:
```
# Wiki health — <date>
Notes: N   Sources: S   Inbox: M (oldest: Xd)
Stale citations: …      Orphans: …      Broken links: …
Drifted sources: …      Duplicates: …
Top fixes: 1) …  2) …  3) …
```
Offer to apply the safe fixes (regen `INDEX.md` + `digests/`, update `last_verified`, update `source_verified_on`
on notes that re-resolved clean). Leave judgment calls (merges, archives, supersessions) to `/curator` or the user.

## Rules
- **Read-only** except the derived files: `INDEX.md`, `digests/`, the `last_verified`/hash columns of
  `_sources.md`, and the `source_verified_on` field of notes that re-resolved clean.
- **Never delete** a note or a source. Supersede/archive only — the archives-not-deletes ethos.
- **Never "fix" a stale quote by editing the source** to match the note — that destroys provenance. Fix the note.
