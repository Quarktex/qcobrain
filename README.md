<div align="center">

# qcobrain

### the co-brain that cites its sources.

An open-source, self-evolving, provenance-governed co-brain you clone straight into your IDE.
Every autonomous write passes **cite-or-refuse** — sourced facts compound, hallucinations get refused.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Storage: markdown + grep](https://img.shields.io/badge/storage-markdown%20%2B%20grep-success.svg)](#architecture-at-a-glance)
[![No database · no server](https://img.shields.io/badge/no%20database-no%20server-lightgrey.svg)](#architecture-at-a-glance)
[![Model-agnostic](https://img.shields.io/badge/model--agnostic-AGENTS.md-purple.svg)](AGENTS.md)
[![Core needs zero external services](https://img.shields.io/badge/core-zero%20external%20services-blue.svg)](#the-optional-agent-layer)

[Quick start](#quick-start) · [Cite-or-refuse](#the-cite-or-refuse-thesis) · [Architecture](#architecture-at-a-glance) · [Skills](#skills) · [Docs](#documentation)

</div>

---

## The problem

Agentic IDEs are brilliant and **stateless**. Every session starts cold: the model re-derives who you
are, what you've decided, and what your business is — and when it doesn't know, it guesses. A confident,
unsourced guess is indistinguishable from a fact until it costs you.

The usual fix — "give the agent a memory" — quietly makes things worse. **Memory without provenance
rots.** Notes drift from reality, yesterday's speculation hardens into "fact," one hallucination gets
written down and cited by the next, and within weeks the store you trusted is poisoned in ways no one
can audit.

qcobrain's answer is a single hard rule applied to **every** write, human or autonomous: if a claim
can't be traced to a real source, it does not enter the brain. Not discouraged — **structurally
refused.**

---

## What qcobrain is

A **co-brain**: not a chatbot with your docs stapled on, but an external memory that holds the *sourced
truth* about you and your work, so you — and any model you point at the repo — act with full context,
faster and more accurately than from memory alone.

- **Provenance-governed.** Every factual claim traces to a `wiki/` note whose quote re-resolves
  **verbatim** in a `sources/` file. If it can't be cited, qcobrain says so.
- **Self-evolving, safely.** Two loops keep the brain fresh — a *fast loop* per session and a *slow
  loop* periodically — and both pass the same gate, so autonomy never bypasses governance.
- **Plain markdown + grep.** No database, no server, no embeddings to rebuild, no vendor lock-in. You
  can read, diff, and `grep` the entire brain with the tools already in your terminal.
- **Model-agnostic.** Built for any agentic IDE. One file — [`AGENTS.md`](AGENTS.md) — lets any model
  (Claude, GPT, Gemini, a local model, a future one) open the folder cold and operate it correctly.
- **Open-core, no strings.** The core needs **zero** external services. An optional, off-by-default
  agent layer lets the brain call remote agents — delete it and the core is unaffected.

> **Agents: read [`AGENTS.md`](AGENTS.md) first.** It is the model-agnostic operating contract — who/what
> qcobrain is, the prime directive, the per-session read order, the two loops, and the update cadence.
> This README is the human-facing front door.

---

## The cite-or-refuse thesis

This is the whole differentiator. Every write routes by **provenance**, not by confidence:

1. **Sourced** — a verbatim quote resolves in `sources/` → the note is written to `wiki/`.
2. **Unsourced but worth keeping** → quarantined in `inbox/` as `needs-source`, never smuggled into canon.
3. **Junk** → dropped.

A confident answer with no source is the single worst failure mode here, so it is the one thing the
system will not do.

**Before — an ordinary assistant with "memory":**

```text
You:  What did we decide our launch price was?
Bot:  Your launch price is $49/month.        ← sounds authoritative. is it true? nobody can tell.
```

**After — qcobrain, when the fact is not yet sourced:**

```text
You:  What did we decide our launch price was?
qco:  I don't have a sourced note for launch price — nothing in wiki/ cites it.
      Want me to /capture the decision so it's verifiable next time?
```

**After — qcobrain, when the fact *is* sourced:**

```text
You:  What did we decide our launch price was?
qco:  $49/month per seat.
      └─ wiki/2026-05-02-launch-price.md
         src → sources/pricing-call.md: "we're going out at forty-nine a month per seat"
```

The cited answer carries its own receipt: a note id and a quote that still re-resolves, verbatim, in a
source file. If you can't trace it, you can't trust it — and qcobrain won't pretend otherwise.

---

## Quick start

```bash
# 1. Clone the brain into your workspace
git clone <your-fork-or-this-repo> qcobrain
cd qcobrain

# 2. (optional) copy the gitignored runtime files; safe defaults ship tracked
cp config.example.json config.json   # model/provider adapter + sync mode
cp .env.example .env                 # secrets (only needed for TTS / the optional relay)
```

3. **Open the folder in your agentic IDE** (or point any model at [`AGENTS.md`](AGENTS.md)).
4. **`/onboard`** — a short interview from `intake.md` that fills `context/`, your voice samples,
   `connections.md`, and the `digests/`. Paste real samples; don't describe them. *(Idempotent — re-run
   any time after editing `intake.md`.)*
5. **`/capture`** — feed it anything worth keeping (a URL, a transcript, a meeting note, a decision).
   It saves the raw input to `sources/`, then writes atomic, fully-sourced notes to `wiki/`. This is the
   write side of cite-or-refuse.
6. **`/recall`** — ask any question about you or your business. You get a cited answer or an honest
   refusal — never a confident guess.

Then live in it: run **`/review`** at the end of each working session (the fast loop), and
**`/wiki-doctor`** + **`/curator`** periodically (integrity sweep + consolidation).

New here? Start with **[docs/getting-started.md](docs/getting-started.md)**.

---

## New in v0.2 — the CiteGate engine

v0.1 enforced cite-or-refuse **procedurally**: the skills instructed the model to grep, read, and
re-verify before answering — a contract that held only as long as the model followed instructions.
v0.2 pushes that contract **into an engine**. [`engine/`](engine/) vendors
[CiteGate](https://github.com/Quarktex/citegate) (Apache-2.0, Python stdlib only):

- **deterministic retrieval-time verification** — every cited quote is re-resolved against its
  content-hashed source at *query* time; failures come back as typed refusals
  (`missing-source` / `hash-drift` / `quote-drift`), no LLM involved
- **trust-tier-pruned traversal** of the provenance graph (`self > own-artifact > audit >
  third-party`) — a sub-floor source can't even be a bridge in the path
- **token-budgeted, proof-carrying context blocks** — each block embeds source key, byte offset,
  source hash, quote hash
- **Merkle tamper-evidence ledger** — `commit` seals the corpus, `audit` names exactly what
  drifted, `prove` yields per-source inclusion proofs

```bash
python3 -m engine "what did I decide about pricing" --brain . --trust self
python3 -m engine.ledger commit --brain .    # seal your sources
python3 -m engine.ledger audit  --brain .    # prove nothing drifted
```

Benchmarked against the **real Mem0 SDK** on the same corpus: **92% gold-fact recall (tie) with
zero LLM calls and ~200× lower retrieval latency** — and under source tampering, Mem0 and
flat-file memory served unverifiable context on **100%** of affected queries while the gate served
**0%** and named every tampered source —
[benchmark & methodology](https://github.com/Quarktex/citegate#benchmark). Design notes:
[`references/architecture-v2.md`](references/architecture-v2.md).

## Architecture at a glance

qcobrain has **four concerns**. The substrate is the body, the loops the metabolism, retrieval the
senses, the skills the hands.

```text
  ┌────────────────────────────── qcobrain ──────────────────────────────┐
  │                                                                       │
  │   1. SUBSTRATE              2. EVOLUTION         3. RETRIEVAL          │
  │   governed knowledge        self-updating        grep-native          │
  │                                                                       │
  │     sources/                 fast loop            INDEX.md            │
  │        │  raw input          /review  (session)   (the map)           │
  │        ▼                        │                    │                │
  │   ┌─────────┐  cite-or-refuse   │      ┌──────────────┘               │
  │   │  wiki/  │◀── verbatim ──┐   │      ▼                              │
  │   └─────────┘    quote      │   │   digests/                          │
  │        ▲                    │   │   product · goals ·                 │
  │        │ unsourced          │   ▼   recent-decisions · profile        │
  │     inbox/  (needs-source)  │  slow loop                              │
  │                             │  /curator (consolidate · archive)       │
  │   decisions/ · context/ ────┘                                         │
  │                                                                       │
  │   4. CAPABILITIES   .claude/skills/ (thinking)  ·  skills/ (runnable)  │
  └───────────────────────────────────────────────────────────────────────┘

        Every arrow into wiki/ passes the same gate: provenance-or-silence.
```

| # | Concern | What it is | Where it lives |
|---|---------|------------|----------------|
| 1 | **Substrate** | Governed knowledge: the provenance chain `sources/ → wiki/ ← inbox/`, a fast working lane (`memory/`) that complements `wiki/`'s slow canon, a grep map, and derived context. | `sources/` · `wiki/` · `inbox/` · `memory/` · `INDEX.md` · `context/` · `digests/` · `decisions/` |
| 2 | **Evolution** | Self-updating, safely: a **fast loop** (`/review`, per session) harvests new facts through cite-or-refuse; a **slow loop** (`/curator`, periodic) consolidates and archives. Autonomy never bypasses governance. | `runtime/` |
| 3 | **Retrieval** | A grep-native `INDEX.md` plus preflight `digests/` (product, goals, recent-decisions, user-profile) so the brain skips what it already knows. | `INDEX.md` · `digests/` |
| 4 | **Capabilities** | Thinking skills (reasoning workflows) and runnable skills (model-agnostic scripts). | `.claude/skills/` · `skills/` |

Full design rationale: **[ARCHITECTURE.md](ARCHITECTURE.md)** · core concepts: **[docs/concepts.md](docs/concepts.md)**.

---

## Skills

**Thinking skills** (`.claude/skills/` — reasoning workflows, no script):

| Skill | When to reach for it |
|-------|----------------------|
| `/onboard` | Day 1, or after editing `intake.md`. Idempotent. |
| `/capture` | Ingest anything worth keeping — the write side of cite-or-refuse. |
| `/recall` | Ask any question; get a cited answer or an honest refusal. |
| `/wiki-doctor` | Integrity sweep + `INDEX.md`/`digests/` regen + inbox burn-down. |
| `/review` | Per-session **fast loop** — harvest new facts/decisions/learnings. |
| `/curator` | Periodic **slow loop** — consolidate, supersede, archive (agent-created notes only; pinned-immune). |
| `/context-save` · `/context-restore` | Checkpoint and resume a long working context. |
| `/skillify` | Codify a repeated, provenance-backed behavior into a new skill. |
| `/learn` | Log a durable, sourced lesson. |

**Runnable skills** (`skills/` — model-agnostic scripts, registered in `skills/INDEX.md`):

| Skill | When to reach for it |
|-------|----------------------|
| `/audioit` | Turn a spoken-word narration into an MP3 via a configurable TTS provider (`config.yml`). |

**Optional skills** (the agent layer — refuse unless the relay is enabled; see below):

| Skill | When to reach for it |
|-------|----------------------|
| `/call-agent` | Invoke one remote agent over the relay; route any returned fact through cite-or-refuse. |
| `/agents-sync` | Refresh the cached directory of callable remote agents. |

Full registry: **[docs/skills.md](docs/skills.md)** and `skills/INDEX.md`.

---

## The optional agent layer

> **Off by default. The core needs zero external services.**

Everything above works with no network and no account. An **optional** layer under `integrations/`
lets the brain call remote agents over a relay, gated by a single switch — `quarktex.enabled` in
`config.yml`, which ships **`false`**. Quarktex is the relay provider; **delete `integrations/` and the
core is completely unaffected.**

Crucially, governance still holds at the boundary: anything a remote agent returns enters canon only
through cite-or-refuse, as an **attributed third-party claim** ("per *{provider}*, as of *{date}*") —
never as unsourced fact.

Setup and contract: **[docs/agent-layer.md](docs/agent-layer.md)**.

---

## Project layout

```text
qcobrain/
├── AGENTS.md              # model-agnostic operating contract (read first)
├── CLAUDE.md              # IDE slash-command shortcuts
├── README.md  ETHOS.md  LICENSE
├── ARCHITECTURE.md        # the four concerns, in depth
├── CONTRIBUTING.md  SECURITY.md
├── config.yml             # brain-behavior knobs (TTS, the optional relay gate) — safe defaults
├── config.example.json    # → config.json: model/provider adapter + sync mode
├── .env.example           # → .env (gitignored): secrets
├── intake.md  connections.md
│
├── sources/               # raw captures — the bottom of every provenance chain
├── wiki/                  # atomic, interlinked, fully-sourced notes (the slow, canonical lane)
├── inbox/                 # quarantine for unsourced drafts
├── memory/                # fast, mutable, provenance-tagged working lane — complements wiki/
├── INDEX.md               # derived grep map (NOTES | ALIASES | SUPERSEDED | HEALTH)
├── context/               # about-you · about-business · priorities · state.md (live snapshot)
├── digests/               # derived preflight files (product · goals · recent-decisions · profile)
├── decisions/             # append-only decision log
├── references/            # the constitution: wiki-spec · kernel · blocklist · voice
│
├── runtime/               # the two evolution loops as docs + logs (no daemon in v1)
├── learnings/             # durable how-to-operate lessons (structured mirror of runtime/learnings.md)
├── log/  archives/        # build history · retired notes (move, never delete)
├── skills/                # runnable skills + the capability registry (skills/INDEX.md)
├── .claude/skills/        # thinking skills (reasoning workflows)
│
├── docs/                  # getting-started · concepts · skills · agent-layer
└── integrations/          # OPTIONAL relay layer — delete it and core is unaffected
```

---

## Documentation

| Doc | What's in it |
|-----|--------------|
| **[docs/getting-started.md](docs/getting-started.md)** | Clone → onboard → capture → recall, step by step. |
| **[docs/concepts.md](docs/concepts.md)** | Cite-or-refuse, the provenance chain, the write-origin model. |
| **[docs/skills.md](docs/skills.md)** | Every skill, its triggers, and how to add your own. |
| **[docs/agent-layer.md](docs/agent-layer.md)** | The optional relay: setup, the contract, the trust boundary. |
| **[ARCHITECTURE.md](ARCHITECTURE.md)** | The four concerns and why the design holds. |
| **[AGENTS.md](AGENTS.md)** | The model-agnostic operating contract (for any agent). |
| **[CONTRIBUTING.md](CONTRIBUTING.md)** | How to propose changes. |
| **[SECURITY.md](SECURITY.md)** | Reporting vulnerabilities; what stays local vs. leaves your machine. |

---

## Contributing

Contributions are welcome — new skills, sharper docs, integrations, and bug fixes alike. The one
non-negotiable: **anything that writes to the brain must honor cite-or-refuse.** Start with
**[CONTRIBUTING.md](CONTRIBUTING.md)**, and please read **[ETHOS.md](ETHOS.md)** — twelve lines that
capture how qcobrain is meant to behave. All participation is governed by our
**[Code of Conduct](CODE_OF_CONDUCT.md)**. Found a security issue? See **[SECURITY.md](SECURITY.md)**.

Every pull request runs the **[provenance workflow](.github/workflows/provenance.yml)** — it
re-resolves each `wiki/` quote against its `sources/` file and checks the docs links, so cite-or-refuse
is enforced by CI, not just by attestation. Run the same check locally with
`python3 skills/verify-provenance/verify_provenance.py`.

---

## License

**MIT** © 2026 Quarktex. See **[LICENSE](LICENSE)**.
