---
name: capture
description: Ingest one raw input — a URL, video, article, transcript, screenshot text, meeting note, or a thought — into your co-brain. Saves the raw material verbatim to `sources/` (+ a `_sources.md` row + content hash), then writes atomic, fully-sourced notes into `wiki/`. Anything worth keeping but not verbatim-sourceable lands in `inbox/` with `status: needs-source`; junk is dropped per the blocklist. This is the WRITE side of cite-or-refuse. Triggers - "capture this", "add to my brain", "remember this", "ingest", or pasting something worth keeping.
requires: core
---

> Inherits `references/kernel.md` (the provenance contract). Reads `references/wiki-spec.md` for schema.

## What this does

Turns one raw input into (a) one `sources/` capture file — the bottom of the provenance chain — and (b) one or
more atomic, source-cited notes in `wiki/`. Anything that can't be sourced verbatim goes to `inbox/`. Anything
on the Do-NOT-capture blocklist is dropped, never written.

## Execution

### Step 0 — Triage against the blocklist
Before anything else, check the input against `references/blocklist.md`. Transient/env-specific errors, negative
tool-capability claims ("X doesn't work"), one-off chatter, secrets/PII not meant for canon, and speculation
stated as fact get **dropped** — they poison the brain if persisted. When in doubt → `inbox/`, not `wiki/`.

### Step 1 — Land the raw source
1. Identify the input and its real-world origin (a URL, a video link, "meeting {{date}}", a file path, etc.). If
   the input is a URL, fetch it. If it's a thought with no external origin, origin = `self / {{you}}, <date>`.
2. Write the raw material to `sources/<source-key>.md`. Source-key = short kebab slug, date-suffixed if it could
   collide (e.g. `karpathy-llm-os-2026-06-23`). Preserve text **verbatim** — this is the load-bearing copy. Keep
   a one-line header with origin + captured date. Type-folders are allowed (`sources/youtube/`, `sources/meetings/`).
3. Compute the hash: `shasum -a 256 sources/<source-key>.md | cut -c1-12`.
4. Add (or update) the row in `sources/_sources.md`: `source-key | path | sha256[:12] | origin | captured | last_verified`.

### Step 2 — Extract atomic notes
5. Re-read the source file back from disk — never write a quote from memory.
6. Break the content into atomic claims — one idea each. Split compound ideas ("X and Y" → two notes).
7. For EACH claim, before creating a note: `grep` `INDEX.md` for an existing note on the same idea. If one
   exists, refine it (add a `src` block) instead of forking a near-duplicate.
8. Write each new note to `wiki/<id>.md` per `references/wiki-spec.md`:
   - frontmatter — `id, title, type, tags, confidence, status, origin, pinned, created, source_verified_on, links`;
   - a short interpretive body in your voice (see `references/voice.md`);
   - inline `[[wikilinks]]` to related notes, **mirrored into the `links:` array** (wikilinks are navigation
     only, never provenance);
   - one `src` block per claim, each `quote` a verbatim substring of the source file. **Grep the source to
     confirm the quote resolves verbatim before saving.**
9. Set `confidence`: `stated` (the source asserts it directly) | `inferred` (you concluded it across spans;
   then attach all the spans as multiple `src` blocks) | `reported` (the source is relaying a third party).
10. Set `origin`: `user-directed` when a human directed this capture (the default for `/capture`). An autonomous
    loop sets `agent-generated`. Loops may later auto-manage only `agent-generated` notes; `user-directed` and
    `pinned: true` are immune.

### Step 3 — Quarantine what you can't source
11. A claim worth keeping but lacking a verbatim source → write `inbox/<slug>.md` with `status: needs-source`,
    an `origin:` line, and a note on **what source would confirm it**. Never smuggle it into `wiki/`.

### Step 4 — Third-party claims (the attribution layer)
12. A fact that belongs to another party enters your canon ONLY as an attributed, sourced claim — frame the body
    as "per {{Acme}}, as of {{date}}", set `confidence: reported`, and cite the source where they stated it. Their
    knowledge feeds your brain without becoming indistinguishable from your own.

### Step 5 — Update the index
13. Append the new notes to `INDEX.md` (or run `/wiki-doctor` to rebuild it deterministically). Add any obvious
    natural-language query aliases to the ALIASES section.
14. Close with a one-screen summary: source-key created, N notes added, M drafts quarantined, J dropped, and any
    contradictions spotted vs. existing notes.

## Guardrails (hard)

- **Never invent or guess a source.** No verbatim quote → `inbox/`, not `wiki/`.
- **Quotes are verbatim substrings** of the resolved source file. Grep to confirm before saving.
- **Provenance bottoms out in `sources/`.** Never cite a `wiki/` note as a source.
- **Cap quotes (~300 chars).** Interpret in the body; don't paste transcripts into `wiki/`.
- **Dedup first.** Grep `INDEX.md` before creating; refine an existing note rather than fork it.
- **One idea per note.** Compound titles get split.
- **Blocklist is law.** When in doubt, quarantine to `inbox/`; never persist the forbidden classes.
