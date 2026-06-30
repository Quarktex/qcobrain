# qcobrain docs

**The co-brain that cites its sources.**

This is the documentation home — a map to every doc in the repo. qcobrain is an open-source,
self-evolving, provenance-governed co-brain you clone straight into your IDE. It is plain markdown +
grep: no database, no server, no lock-in. Works in any agentic IDE; model-agnostic via
[`AGENTS.md`](../AGENTS.md).

> **One rule runs everything: provenance or silence.** Every factual claim must trace to a `wiki/`
> note whose quote re-resolves **verbatim** in a `sources/` file. If it can't be cited, qcobrain says
> so. A confident unsourced answer is the single worst failure mode — so it is structurally refused,
> not merely discouraged.

---

## New here? Start with these three

| Doc | What it gives you | Read if… |
|---|---|---|
| **[Getting started](getting-started.md)** | A hands-on day-1 walkthrough: clone → open in an IDE → `/onboard` → `/capture` your first source → `/recall` with a citation → watch `/wiki-doctor` go green. | You want to *use* qcobrain right now. |
| **[`AGENTS.md`](../AGENTS.md)** | The model-agnostic operating contract: who/what qcobrain is, the read order for every session, the prime directive, the two evolution loops, the update cadence. | You are an AI agent operating the brain (or a human who wants the whole contract on one page). |
| **[`README.md`](../README.md)** | The human-facing overview: what a co-brain is, the architecture at a glance, the skill catalogue, the directory layout. | You want the big picture before diving in. |

If you read only one file, read **[`AGENTS.md`](../AGENTS.md)** — any model can open this folder cold
and operate it correctly from that single file.

Want the market framing — the category qcobrain owns, the problem it kills, and what makes it different?
See **[Positioning](positioning.md)**.

---

## The contract and the schema

These four files in `references/` are qcobrain's constitution. The skills read them rather than
restating the rules, so editing here changes behavior everywhere.

| Doc | What it defines |
|---|---|
| **[`references/kernel.md`](../references/kernel.md)** | The provenance contract every skill inherits — cite-or-refuse, the write-origin flag, the three-brain separation. The law. |
| **[`references/wiki-spec.md`](../references/wiki-spec.md)** | The storage schema: note frontmatter, the `src` citation block, the sources registry format, the derived-index format. |
| **[`references/blocklist.md`](../references/blocklist.md)** | The do-not-capture list — what must never be persisted, so poisoned canon can't harden into a self-justifying "fact". |
| **[`references/voice.md`](../references/voice.md)** | Your writing register, filled from real samples at onboarding. The brain matches this when it drafts for you. |
| **[`ETHOS.md`](../ETHOS.md)** | The twelve values, short by design. Injected into every session so the brain behaves consistently. |

For *why* qcobrain is shaped this way — the four concerns, the provenance data model, the two-speed
loop — see **[`ARCHITECTURE.md`](../ARCHITECTURE.md)** at the repo root: the map, not the law.

---

## Operating the brain — the skills

qcobrain ships two kinds of skill: **thinking skills** (reasoning workflows, run as slash commands in
an agentic IDE) and **runnable skills** (model-agnostic scripts). Every procedure also works by hand
on any model — the skills are shortcuts, not requirements.

- **[`CLAUDE.md`](../CLAUDE.md)** — the slash-command reference for Claude Code users (conveniences
  layered on top of `AGENTS.md`).
- **[`skills/INDEX.md`](../skills/INDEX.md)** — the capability registry. **When you need to *do*
  something, or you're stuck, look here first** — a skill may already exist.
- **[`skills/README.md`](../skills/README.md)** — skill conventions and how to add one.

**Thinking skills** (`.claude/skills/<name>/SKILL.md`):

| Skill | When you reach for it |
|---|---|
| **[`onboard`](../.claude/skills/onboard/SKILL.md)** | Day 1, or any time you re-edit `intake.md`. Idempotent. |
| **[`capture`](../.claude/skills/capture/SKILL.md)** | Ingest anything worth keeping — the write side of cite-or-refuse. |
| **[`recall`](../.claude/skills/recall/SKILL.md)** | Ask any factual question; get a cited answer or an honest refusal. |
| **[`wiki-doctor`](../.claude/skills/wiki-doctor/SKILL.md)** | Weekly integrity sweep + index/digest regen + inbox burn-down. |
| **[`review`](../.claude/skills/review/SKILL.md)** | The fast loop — per-session harvest of new facts through the gate. |
| **[`curator`](../.claude/skills/curator/SKILL.md)** | The slow loop — weekly consolidate, supersede, archive. |
| **[`context-save`](../.claude/skills/context-save/SKILL.md)** · **[`context-restore`](../.claude/skills/context-restore/SKILL.md)** | Checkpoint and resume a long working context. |
| **[`skillify`](../.claude/skills/skillify/SKILL.md)** | Codify a repeated, provenance-backed behavior into a new skill. |
| **[`learn`](../.claude/skills/learn/SKILL.md)** | Log a durable how-to-operate lesson. |

**Runnable skills** (`skills/<name>/`):

| Skill | When you reach for it |
|---|---|
| **[`audioit`](../skills/audioit/)** | Turn a spoken-word narration into an MP3 via a configurable TTS provider (`config.yml`). |

---

## The substrate — where knowledge lives

The provenance chain is `sources/ → wiki/ ← inbox/`, mapped by a grep-native index and previewed by
derived digests.

| Doc / folder | What it holds |
|---|---|
| **[`INDEX.md`](../INDEX.md)** | The derived grep map over `wiki/` — `NOTES · ALIASES · SUPERSEDED · HEALTH`. Regenerated, never hand-edited. |
| **[`sources/README.md`](../sources/README.md)** · **[`sources/_sources.md`](../sources/_sources.md)** | Raw captures (the bottom of every chain) and the source-key → path + hash + origin registry. |
| **[`wiki/README.md`](../wiki/README.md)** | The atomic, source-cited notes. One claim per file. |
| **[`inbox/README.md`](../inbox/README.md)** | Quarantine for anything not yet sourced. Exit-gated; burned down weekly. |
| **[`context/README.md`](../context/README.md)** | Human summaries — `about-you`, `about-business`, `priorities`, and `state.md` (the live snapshot read first every session). |
| **[`digests/README.md`](../digests/README.md)** | Four short preflight files (product, goals, recent-decisions, user-profile) so the brain skips what it already knows. |
| **[`decisions/log.md`](../decisions/log.md)** | Append-only decision record: `date · decision · why`. |
| **[`memory/README.md`](../memory/README.md)** | Fast, mutable working memory — the complement to the slow, canonical `wiki/`. |
| **[`archives/README.md`](../archives/README.md)** | Where retired notes go. Archive, never delete. |

---

## Evolution and state — the metabolism

| Doc | What it covers |
|---|---|
| **[`runtime/README.md`](../runtime/README.md)** | The two-speed metabolism: the fast `review` loop and the slow `curator` loop, both passing the same gate. No daemon in v1 — cron-able later. |
| **[`learnings/README.md`](../learnings/README.md)** | The durable how-to-operate lessons log (prose + structured records). |
| **[`log/build-log.md`](../log/build-log.md)** | Per-session iteration history — how the brain got to here, newest on top. |

---

## Setup and configuration

| Doc | What it's for |
|---|---|
| **[`intake.md`](../intake.md)** | The 7-question onboarding source-of-truth `/onboard` reads. |
| **[`connections.md`](../connections.md)** | The reach layer — every system the brain may touch, tagged with a trust tier (`read-write` / `read-only` / `deny`). |
| **[`config.yml`](../config.yml)** | Brain-behavior knobs — the TTS provider and the optional-relay on/off gate. Ships with safe defaults (everything off). |
| **[`config.example.json`](../config.example.json)** | Copy to `config.json` — model/provider adapter, sync mode, optional relay credentials. |
| **[`.env.example`](../.env.example)** | Copy to `.env` (gitignored) — secrets. |

---

## Optional relay layer

The core needs **zero** external service. An optional, config-gated layer lets the brain consult
remote agents over a relay (Quarktex is the relay provider). It is off by default; delete the folder
and core is unaffected. Anything a remote agent returns still enters canon only through cite-or-refuse,
as an attributed third-party claim.

| Doc | What it covers |
|---|---|
| **[`integrations/quarktex/README.md`](../integrations/quarktex/README.md)** | What the optional relay layer is and how it stays isolated from core. |
| **[`integrations/quarktex/SETUP.md`](../integrations/quarktex/SETUP.md)** | How to turn the relay on (`quarktex.enabled: true` + an API key). |
| **[`integrations/quarktex/relay-contract.md`](../integrations/quarktex/relay-contract.md)** | The wire contract between the brain and the relay. |
| **[`agents/README.md`](../agents/README.md)** | The forward-looking cache of remote agent-cards. |

The two relay skills — **[`call-agent`](../.claude/skills/call-agent/SKILL.md)** and
**[`agents-sync`](../.claude/skills/agents-sync/SKILL.md)** — refuse unless the relay is enabled.

---

## Project meta

- **[`LICENSE`](../LICENSE)** — MIT, © 2026 Quarktex.
- **[`CONTRIBUTING.md`](../CONTRIBUTING.md)** — how to propose changes and the provenance rules every contributor honors.
- **[`CODE_OF_CONDUCT.md`](../CODE_OF_CONDUCT.md)** — the Contributor Covenant this community operates by.
- **[`SECURITY.md`](../SECURITY.md)** — provenance-as-security, secret handling, and private disclosure.
- **[`.github/workflows/provenance.yml`](../.github/workflows/provenance.yml)** — CI that re-resolves every `wiki/` quote and checks doc links on each PR.

---

*This page is a hand-maintained table of contents. When you add a doc, add a row here.*
