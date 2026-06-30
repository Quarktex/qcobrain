---
name: context-save
description: Checkpoint the live working context to runtime/checkpoints/<ts>.snapshot.md — open threads, decisions pending, what we just did and what's next — so a future cold session resumes without re-deriving it all. Working memory, not canon — durable facts get routed through /capture first, never frozen into a snapshot. Trigger on "save context", "checkpoint", or before clearing / ending a long session. Pairs with /context-restore.
requires: core
---
> Inherits references/kernel.md (the provenance contract). Reads references/wiki-spec.md for schema.

## What this is

A checkpoint of **working memory** — the volatile state of an in-flight session — so the
next session can resume cold. It is deliberately NOT the brain: a snapshot is ephemeral scaffolding,
not a sourced note. Anything in it that is a durable fact must go through `/capture` (into `wiki/` with
provenance) before or alongside the save — otherwise that fact dies with the snapshot.

## What goes in a snapshot (and what doesn't)

- **IN:** open threads, the current goal, decisions pending your approval, the next concrete action,
  file paths in flight, and a pointer to the current `context/state.md`.
- **NOT IN:** any claim that belongs in `wiki/` (capture it instead), secrets / keys / PII (see
  `references/blocklist.md`), or raw transcript dumps.

## Execution

### 1 — Sweep durable facts out first
Before snapshotting, scan the session for anything that is actually a fact or a decision (not just
"where we are"). Route those through `/capture` or `/review` so they land in `wiki/` / `decisions/log.md`
with provenance. The snapshot is for the *remainder* — the volatile thread state.

### 2 — Write the snapshot
Timestamp `ts=$(date +%Y-%m-%dT%H-%M-%S)`. Write `runtime/checkpoints/<ts>.snapshot.md`:
```
---
kind: checkpoint
created: <date-time>
state_ref: context/state.md @ <date>      # what state.md said at save time
origin: agent-generated
---
# Where we are
<2–4 lines: the goal and how far we got>

# Open threads
- [ ] <thread> — <next action> — <files/paths>

# Decisions pending
- <decision awaiting your call> — <why it's blocked>

# Next action
<the single first thing to do on resume>

# Pointers
- state: context/state.md   digests: digests/   index: INDEX.md
- related notes: [[id]], [[id]]
```

### 3 — Confirm
Print the snapshot path and a one-line summary. Note that snapshots are local and ephemeral
(gitignored): they are an aid to resume, not a record to cite.

## Guardrails (hard)

- A snapshot is NOT a source. Never cite a snapshot in a `src` block, and never let one substitute for
  capturing a fact into `wiki/`.
- No secrets / keys / PII in a snapshot (blocklist).
- Don't overwrite prior snapshots — each save is a new timestamped file; `/context-restore` picks the
  latest by default.
- Keep it short. It is a resume aid, not a transcript.
