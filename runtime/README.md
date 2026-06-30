# runtime/ — the evolution loops + state substrate

> **v1 (full-kit-lean) runs NO live daemon.** Everything in `runtime/` is either (a) a **skill you
> run on demand**, or (b) a **forward-looking placeholder** for when the loops get daemonized. There
> is no background process, no watcher, nothing scheduled. The metabolism is real; the cron is later.

This is the **two-speed metabolism** of the co-brain — a self-updating brain kept honest by the
qcobrain provenance contract: **both loops pass cite-or-refuse** (`references/kernel.md`). Autonomy
never bypasses governance: the gate is identical whether a human or a future cron pulls the trigger,
which is exactly why adding the daemon later changes nothing about correctness.

## The two loops

| loop | skill | cadence | what it does | writes |
|---|---|---|---|---|
| **fast** | `/review` (`.claude/skills/review/SKILL.md`) | per session, ~every N turns | scan the session for new facts / decisions / learnings, route each through cite-or-refuse (wiki / inbox / drop) | `runtime/review-log.md` |
| **slow** | `/curator` (`.claude/skills/curator/SKILL.md`) | weekly | consolidate / merge / archive `agent-generated` notes, supersede stale ones, refresh `digests/` | `runtime/curator-log.md` |

**Curator invariants (hard):** never delete → archive to `archives/`; only ever touch
`origin: agent-generated`; `pinned: true` is immune. (See `references/kernel.md`.)

## What lives here — real in v1 vs. forward-looking

### Real (used in v1)

- **`review-log.md`** — fast-loop history. Appended by `/review`, newest on top.
- **`curator-log.md`** — slow-loop history. Appended by `/curator`. Its **last entry is the curator's
  bookmark** — read it to know where curation left off (this is `curator-state`, in markdown, until a
  daemon needs more).
- **`learnings.md`** — human-readable learnings log. Appended by `/learn`. Its structured,
  queryable mirror is `learnings/log.jsonl`.
- **`checkpoints/`** — context snapshots. `/context-save` (`.claude/skills/context-save/SKILL.md`)
  writes `<ts>.snapshot.md` here; `/context-restore` reloads the latest (or a named) one. Snapshots
  are **local working state** — `.gitignore` ignores `runtime/checkpoints/*.snapshot`, so they never
  commit. This is how a cold session resumes without re-deriving, *without* a session database.

### Forward-looking (NOT created in v1 — documented so the path is clear)

- **`sessions.db`** — *not present in v1.* When the loops become a daemon, this is where per-session
  state would persist: open threads, turn counters, the last-review cursor. **In v1 that job is done
  by `context/state.md` + the `checkpoints/` snapshots.** No DB, no process.
- **`curator-state`** — *not a file in v1.* The slow loop's bookmark (last run, notes in-flight). **In
  v1 it is just the tail of `curator-log.md`.** A daemon would promote it to a real state file.
- **`cron/`** — a placeholder directory (see `runtime/cron/.gitkeep`). When you want the loops to run
  unattended, scheduled-job definitions land here (a `launchd` plist, a cron entry, or a CI workflow)
  that invoke `/review` per session and `/curator` weekly. **v1 ships it empty; you run the skills by
  hand.** "Cron-able later" means: drop a schedule in `cron/`, point it at the two skills, and the
  metabolism runs itself — the skills do not change.

## Why no daemon in v1

Lean by design. The loops are valuable as on-demand skills *first*; daemonizing is a deployment
concern, not a correctness one. The triggering knob already exists — `config.json` `sync.mode`
(`manual` | `session-end` | `on-save`) — and every mode runs the **same** skills on demand today.
Turning the kit into a service later is wiring `cron/`, not rewriting the brain.

## Update cadence

`runtime/` is touched on its own clock, summarized in the **UPDATE CADENCE** table in `AGENTS.md`:
`review-log.md` per session · `curator-log.md` + `digests/` weekly · `learnings.md` on a learning.

## See also

`AGENTS.md` (read order + cadence) · `references/kernel.md` (the contract + curator invariants) ·
`.claude/skills/review/SKILL.md` · `.claude/skills/curator/SKILL.md` ·
`.claude/skills/context-save/SKILL.md` · `.claude/skills/context-restore/SKILL.md` ·
`.claude/skills/learn/SKILL.md` · `learnings/log.jsonl` · `context/state.md` · `config.yml`.
