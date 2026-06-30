---
name: recall
description: Answer any question about you, your business, the market, or a past decision from your co-brain — with exact verbatim citations back to `sources/`. Flow - grep `INDEX.md` → read the candidate notes → re-verify each `src` quote against its source → answer with citations. Refuses to fabricate: if it isn't sourced, it says so plainly and offers to `/capture` the gap. Triggers - any factual/business question, "recall", "what does my brain say", "what did I decide about X", "who is Y", "what do I know about Z".
requires: core
---

> Inherits `references/kernel.md` (the provenance contract). Reads `references/wiki-spec.md` for schema.

The whole point of this skill: answers that are faster AND more accurate than you are from memory — *with exact
sources*. An answer without a citation is a bug.

## Execution

### Step 1 — Find candidate notes (no body reads yet)
1. `grep` `INDEX.md` — the NOTES table, the ALIASES section, and the SUPERSEDED redirects — for keywords from
   the question. Aliases catch phrasing variance; superseded redirects stop you citing retired facts.
2. Shortlist the matching note ids. Follow any `superseded_by` to the current note.

### Step 2 — Read and re-verify
3. Read the shortlisted `wiki/` note bodies.
4. For each `src` block you're about to rely on, **re-verify the citation**: resolve `source` via
   `sources/_sources.md` to a path, then confirm the `quote` still appears verbatim in that file. If the source
   file's hash drifted, re-check; if the quote no longer resolves, the note is **stale** — flag it, don't
   silently trust it (and suggest `/wiki-doctor`).

### Step 3 — Answer
5. Answer in your voice (see `references/voice.md` / `CLAUDE.md`). Direct, concise, lead with the answer.
6. **Every factual claim is followed by its citation.** Format:
   `(source: <source-key>, "<short verbatim quote>", captured <date>)` — and name the `wiki/` note id when useful.
7. Distinguish confidence honestly: "the source states…" (`stated`) vs "I inferred from…" (`inferred`) vs
   "reportedly, per {{party}}…" (`reported`). For a `reported` note, keep the attribution visible — a third-party
   claim is never restated as your own fact.
8. If two notes contradict, surface BOTH and say it's unresolved — don't paper over it.

### Step 4 — When the brain doesn't know
9. If no sourced note answers the question, **say so plainly**: "Nothing sourced in the wiki covers this." Then
   offer leads — the closest `wiki/` notes, any related `inbox/` drafts (flagged as unsourced) — and an offer to
   run `/capture` to fill the gap. **Never fabricate an answer or a citation to fill the silence.**

## Refusal rule

No verifiable source → no asserted fact. Surface the gap and the nearest leads instead. A confident, unsourced
answer is the single worst failure mode this co-brain can produce.
