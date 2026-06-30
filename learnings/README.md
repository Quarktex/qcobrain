# learnings/ — structured, append-only, sourced lessons

> A machine-readable event store of durable **process / meta learnings** — what happened, what to
> do differently, and why. The queryable mirror of the human-readable learnings log at
> `runtime/learnings.md`. A learnings log paired with the write-origin flag, all under the qcobrain
> provenance contract (`references/kernel.md`).

A learning is **not** a fact about your business — those go to `wiki/`. A learning is a lesson about
*how to operate*: a pattern that worked, a pitfall to avoid, a preference you stated, a principle.

## The two files

| File | Form | Written by | For |
|---|---|---|---|
| `runtime/learnings.md` | human-readable prose (what happened / what to do differently / triggering event) | `/learn` | people |
| `learnings/log.jsonl` | one structured JSON record per line | `/learn` (appends a row) | grep / `jq` / a future daemon |

`/learn` (`.claude/skills/learn/SKILL.md`) writes the prose entry **and** appends one structured
record here, so every learning is both readable and queryable.

## Format — JSON Lines

One JSON object per line. **Append-only**: never rewrite an earlier line. To revise a lesson, append
a new line with the same `key` (newest line wins) and set the old one's intent via `status` —
the same non-destructive, supersede-don't-delete rule the rest of the brain follows.

### Schema

| field | required | values | meaning |
|---|---|---|---|
| `ts` | yes | ISO-8601 UTC, e.g. `2026-06-30T14:05:00Z` | when the lesson was logged |
| `key` | yes | stable kebab slug | names the lesson; reuse to supersede |
| `type` | yes | `pattern` \| `pitfall` \| `preference` \| `principle` \| `workflow` | what kind of lesson |
| `source` | yes | `observed` \| `user-stated` \| `inferred` | provenance class — see below |
| `confidence` | yes | `low` \| `medium` \| `high` | how strongly to act on it |
| `detail` | rec. | one sentence | the lesson + what to do differently |
| `ref` | rec. | a `sources/` key, `wiki/` note id, `decisions/log.md` date, or `needs-source` | the cite-or-refuse hook — what the lesson traces to |
| `origin` | rec. | `user-directed` \| `agent-generated` | write-origin flag; loops only auto-manage `agent-generated` |
| `status` | opt. | `active` (default) \| `superseded` | lifecycle |

### The `source` enum (the provenance dimension)

- **`observed`** — the agent directly saw the triggering event (a real run, a real failure). Highest
  trust; the only class that may be promoted into a skill by `/skillify`.
- **`user-stated`** — you told it. Trust the claim, attribute it to you.
- **`inferred`** — synthesized from several signals, not directly witnessed. Treat as a hypothesis;
  pair with `confidence: low|medium` and `ref: needs-source` until an `observed` event confirms it.

`source` (where it came from) is separate from `confidence` (how sure you are) on purpose — an
`inferred` lesson can still be `high` confidence, and an `observed` one can be `low` if it was a fluke.

## The provenance guard

A learning is durable only if it traces to a **real, un-invalidated event** — the same guard
`/skillify` (`.claude/skills/skillify/SKILL.md`) uses before codifying a behavior into a skill.
`source: inferred` + `ref: needs-source` means *hypothesis, not law*. And the anti-poison rule
applies: do not log transient errors or "X doesn't work" capability claims — see
`references/blocklist.md`. When in doubt, log it as `inferred` / `low`, never as `observed` / `high`.

## Querying (jq)

```bash
# every pitfall, newest first
jq -c 'select(.type=="pitfall")' learnings/log.jsonl | tail -r

# high-confidence lessons, one line each
jq -rc 'select(.confidence=="high") | "\(.ts)  \(.key)  \(.detail)"' learnings/log.jsonl

# only directly-observed lessons (skillify candidates)
jq -c 'select(.source=="observed" and (.status // "active")=="active")' learnings/log.jsonl
```

## See also

`runtime/learnings.md` (prose log) · `.claude/skills/learn/SKILL.md` · `.claude/skills/skillify/SKILL.md` ·
`references/kernel.md` (the contract) · `references/blocklist.md` (anti-poison) · `runtime/README.md` (the loops).
