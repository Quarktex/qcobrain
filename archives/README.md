# `archives/` — retired material (move, never delete)

A **curator invariant** of qcobrain: *never delete → archive only.* When a note, source, or draft
is retired — superseded, merged away, or burned down from a stale `inbox/` — it moves here
instead of being erased. The provenance chain is never broken; it's just shelved.

## What lands here

- **Superseded notes** consolidated or merged by `/curator` (the slow loop). Their replacements
  carry `supersedes:` / `superseded_by:` so `/recall` can still trace the chain.
- **Stale `inbox/` drafts** older than 14 days that never gained a source (flagged by
  `/wiki-doctor`).
- Anything you retire by hand that you don't want erased.

## Rules

- **Only `origin: agent-generated` notes** get auto-archived by the loops. `user-directed` and
  `pinned: true` notes are immune — those move only if *you* move them.
- **Keep the original id and frontmatter** when archiving so history stays greppable; optionally
  add `archived_on: {{YYYY-MM-DD}}` and a one-line reason.
- Archiving is reversible — nothing here is gone, just out of the active set and out of `INDEX.md`.

Ships empty (`.gitkeep` only).
