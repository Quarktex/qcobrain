# learnings — durable process & meta lessons (human-readable)

> The prose half of the qcobrain learnings log. Each entry is a lesson about **how to
> operate** — a pattern that worked, a pitfall to avoid, a stated preference, a principle — NOT a fact
> about your business (those are sourced into `wiki/` via `/capture`). Written by `/learn`
> (`.claude/skills/learn/SKILL.md`), which also appends a structured mirror row to `learnings/log.jsonl`.
>
> **Newest entry on top.** Append-only: to revise a lesson, add a new entry and mark the old one
> superseded — never rewrite history. A learning is durable only if it traces to a **real,
> un-invalidated event** (the provenance guard). The anti-poison rule applies: never log transient
> errors or "X doesn't work" capability claims — see `references/blocklist.md`. Field schema and the
> queryable mirror: `learnings/README.md` and `learnings/log.jsonl`.

---

## 2026-06-30 — example: one learning, both halves

- **key:** `example-record-schema` · **type:** principle · **source:** user-stated · **confidence:** high
- **Lesson:** This is an illustrative entry showing the prose shape — a short "what happened / what to do
  differently / why." Real learnings replace it: they are appended **above** this line, newest first, and
  each also appends a JSON row to `learnings/log.jsonl` reusing the same `key` to supersede.
- **Triggering event:** the qcobrain scaffold ships this one seeded entry so the file and its format exist
  on a fresh clone — exactly as `learnings/log.jsonl` ships one seed line.
- **Traces to (`ref`):** `learnings/README.md` (the schema of record).

---
*Add lessons with `/learn` — it writes both this prose log and the `learnings/log.jsonl` mirror. Query
the structured mirror with `jq` over `learnings/log.jsonl`.*
