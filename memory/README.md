# memory/ — fast scratch memory (governed, provenance-tagged)

> The **fast lane** of the co-brain. Quick, mutable, session-to-session working notes so the
> agent does not re-derive your context every session. The complement to `wiki/` — the **slow,
> canonical, fully-sourced lane**. It is working memory the agent may rewrite on its own, bounded
> by the qcobrain provenance contract in `references/kernel.md`.

This folder is **substrate, not canon.** Nothing here is a fact about your business until it
earns a verbatim source and graduates to `wiki/`. Memory is allowed to be fast and unproven —
but it is still *governed*, because fast memory that poisons itself is worse than no memory.

## The two files

| File | What it is | Mirrors |
|---|---|---|
| `memory/MEMORY.md` | A living **index / scratchpad** of working notes, open threads, and a promote-queue. Mutable; entries get promoted, demoted, or pruned every loop. | nothing — it is the fast index |
| `memory/USER.md` | A short, fast-access **cache of stable facts about you** (handle, role, what you sell, voice register pointer). Kept terse for instant load at session start. | the long form in `context/about-you.md` + `references/voice.md` |

Both are read early in the session (see the READ ORDER in `AGENTS.md`). Keep them short — a
fast cache that grows into an essay stops being fast.

## Why memory/ is separate from wiki/

Speed vs. rigor. `wiki/` requires a verbatim source *before* any fact gets in (cite-or-refuse).
`memory/` is allowed to hold a still-unproven working note so you do not lose the thread mid-task.
The price of that speed is that **a memory entry is never an answer** — `/recall` answers from
`wiki/`, never from here. Memory is where a thought waits until it can be proven.

## How memory is governed (the load-bearing part)

Every entry obeys the same contract as the rest of the brain — see `references/kernel.md`. In short:

1. **Provenance-tagged.** Every entry carries an `origin:` tag — `user-directed | agent-generated`
   (the **write-origin flag**). The evolution loops may only auto-manage `agent-generated`
   entries; `user-directed` and any `pinned: true` entry are immune (loops may read, never rewrite).
2. **Source-pointer or `needs-source`.** An entry either points to a `sources/` key / `wiki/`
   note id, or is explicitly marked `needs-source` with a one-line note on *what source would
   confirm it*. No entry pretends to be canon.
3. **The autonomy gate still applies** (`references/kernel.md`). A memory entry is routed, not trusted:
   - earns a verbatim source → promote to `wiki/` via `/capture` (`.claude/skills/capture/SKILL.md`);
   - unsourced but worth keeping past scratch → move to `inbox/` with `status: needs-source`;
   - junk → dropped per the Do-NOT-capture list in `references/blocklist.md`.
4. **Anti-poison.** Never write the blocklist categories here either — transient/environment errors,
   "X doesn't work" capability claims, secrets/PII, or speculation stated as fact. They calcify into
   self-cited refusals just as badly from `memory/` as from `wiki/`.

## The promotion path

```
raw thought / observation
        │
        ▼
   memory/  (fast, tagged, unproven)
        │
        ├── earns a verbatim source ──▶  wiki/  (canon, via /capture)
        ├── worth keeping, still unsourced ──▶  inbox/ (status: needs-source)
        └── matches the blocklist ──▶  dropped (never written)
```

## Lifecycle — the two loops sweep memory/ too

- **Fast loop** (`/review`, `.claude/skills/review/SKILL.md`, per session): scans new working
  notes, promotes the sourced ones, flags the rest.
- **Slow loop** (`/curator`, `.claude/skills/curator/SKILL.md`, weekly): consolidates and ages
  `agent-generated` entries. Curator invariants hold here unchanged — **never delete (archive to
  `archives/`), only touch `origin: agent-generated`, `pinned: true` is immune.**

## Design rationale

The point of this lane is an agent that rewrites its own memory autonomously, around the clock — so
it never re-derives your context from scratch. qcobrain keeps that speed but adds the piece most
self-rewriting memories skip: **provenance**. Free-form memory drifts into fabrication; qcobrain lets
the agent rewrite *only* under the write-origin flag, the anti-poison blocklist, and cite-or-refuse —
so fast memory can never silently become a fabricated fact.

## See also

`references/kernel.md` (the contract) · `references/wiki-spec.md` (note schema) ·
`references/blocklist.md` (anti-poison) · `context/about-you.md` · `wiki/` · `inbox/` ·
`archives/` · `runtime/README.md` (the loops).
