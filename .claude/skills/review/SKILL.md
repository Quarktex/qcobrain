---
name: review
description: Fast evolution loop — run every ~N turns or at the end of a working session. Scans the session for new facts, decisions, and learnings, then routes each candidate through cite-or-refuse (sourced → wiki/, unsourced-but-worth-keeping → inbox/, junk → dropped per the blocklist) and appends an entry to runtime/review-log.md. Proposes writes; never bypasses governance. Trigger on "review session", "review the last N turns", end of a working session, or ~every 10 turns. Documented cron-able later.
requires: core
---
> Inherits references/kernel.md (the provenance contract). Reads references/wiki-spec.md for schema.

## What this is

The fast half of qcobrain's two-speed metabolism (the slow half is `/curator`). It does not invent
knowledge — it harvests what the session already produced and routes each item through the same
autonomy gate every write obeys. Fully governed: autonomy never bypasses provenance.

## When to run

- ~every N turns (default 10) during a long working session, and
- at the end of any state-changing session.

In v1 you invoke it. It is cron-able later — see `runtime/README.md`.

## Execution

### 1 — Harvest candidates
Re-scan the session since the last `runtime/review-log.md` entry for three things only: new **facts**
about you / your business / the market, **decisions** made, and process **learnings**. List each as a
one-line candidate. Ignore everything else (chatter, tool output, scaffolding).

### 2 — Route each candidate through cite-or-refuse
For EACH candidate apply the gate (the spine — see `references/kernel.md`; do not restate it):
1. **Blocklist first.** Check `references/blocklist.md`. If it is a transient/env-specific error, a
   negative tool-capability claim ("X doesn't work"), one-off narrative chatter, a secret/PII, or
   speculation stated as fact → **drop** it. Never written, not even to `inbox/`.
2. **Sourced** (a verbatim quote re-resolves in a `sources/` file, or one can be landed now) →
   propose a `wiki/` note and hand the actual write to `/capture`, which owns source-landing + hashing
   + the verbatim check. This loop proposes; `/capture` proves.
3. **Unsourced but worth keeping** → `inbox/<slug>.md` with `status: needs-source` and a one-line note
   on what source would confirm it. Never smuggled into `wiki/`.

Every note this loop causes to be created carries `origin: agent-generated` (the write-origin flag) —
so `/curator` may later manage it, while your `user-directed` and `pinned: true` notes stay immune.

### 3 — Decisions and learnings
- A **decision** → append to `decisions/log.md` (`date | decision | why`) and, if it is a durable
  claim, capture a `type: decision` note via `/capture`.
- A process **learning** → `/learn` (appends `runtime/learnings.md`). Don't also duplicate it into `wiki/`.

### 4 — Log the pass
Append to `runtime/review-log.md` (create it with a header if it doesn't exist yet), newest on top:
```
## <date> — review (turns <range>)
captured: <n> → wiki   quarantined: <n> → inbox   dropped: <n> (blocklist)
notes: [id, id]   inbox: [slug]   decisions: [n]   learnings: [n]
needs your approval: <big/identity-level claims held back>
```

### 5 — Report
One screen: what was captured, what was quarantined, what was dropped and why, and anything awaiting
your judgment. Big or identity-level claims are proposed, not auto-canonized.

## Guardrails (hard)

- Extracts only what the session actually produced; never fabricates to fill the log.
- The blocklist is checked before anything else — poison never reaches `inbox/`, let alone `wiki/`.
- Big/identity-level claims need your approval (kernel §3); flag, don't auto-write them.
- Only this loop's own `origin: agent-generated` notes are loop-managed; `user-directed` and
  `pinned: true` are untouchable.
- Provenance still bottoms out in `sources/`; this loop never short-circuits `/capture`'s verbatim check.
