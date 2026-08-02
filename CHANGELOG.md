# Changelog

All notable changes to **qcobrain** — *the co-brain that cites its sources* — are documented in this
file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project
adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

The governing rule applies to this file too: anything described here is a real, shipped capability of
the repo. If a line claims a behavior, the behavior exists in the tree.

## [Unreleased]

_Nothing yet._

## [0.2.0] — 2026-08-02

### Added

- **The CiteGate engine** (`engine/`) — cite-or-refuse becomes a mechanical property of retrieval,
  not a prompt contract. Vendored from [Quarktex/citegate](https://github.com/Quarktex/citegate)
  (Apache-2.0, Python ≥3.10 stdlib only): BM25 + CSR provenance-graph traversal, deterministic
  retrieval-time re-verification of every cited quote (hash + verbatim match + byte offset), typed
  first-class refusals, trust-tier-pruned traversal, token-budgeted proof-carrying context blocks.
  `python3 -m engine "question" --brain .`
- **Merkle tamper-evidence ledger** (`engine/ledger.py`) — `commit` seals a hash-chained Merkle
  snapshot of every source file; `audit` proves chain integrity and names exactly which sources
  drifted; `prove` emits a per-source inclusion path. Retrieval proofs carry `ledger_ok` against
  the committed root.
- **Verified answer loop** (`engine/answer.py`) — reference implementation of retrieval-to-answer:
  only verified blocks reach the model, answers must cite block ids or refuse (Gemini/Vertex
  reference; `compose()` is model-agnostic).
- **`worklog-audio` skill** (thinking + runnable) — end-of-work habit: narrate what was done in
  layman terms and synthesize an MP3 via Google Cloud TTS (Gemini-TTS); `skills/worklog-audio/`.
- **`references/architecture-v2.md`** — the v1-procedural → v2-engine design note, with the
  benchmark: 75% poisoned-context served by conventional memory patterns vs 0% through the gate.
- **CI provenance enforcement** — `.github/workflows/provenance.yml` runs on every pull request: it
  re-resolves every `wiki/` `src` quote against its registered `sources/` file, recomputes
  `sha256[:12]` against `sources/_sources.md` (failing on drift), and checks the documentation links.
  Cite-or-refuse is now enforced automatically, not just by contributor attestation.
- **`verify-provenance` runnable skill** (`skills/verify-provenance/`) — a deterministic, model-free
  script (`python3 skills/verify-provenance/verify_provenance.py`) that proves the provenance graph
  holds with no LLM in the loop. Registered in `skills/INDEX.md`; invoked by the CI workflow above.
- **A worked "sample brain"** across `wiki/`, `inbox/`, and `sources/` (all `EXAMPLE-` prefixed,
  fictional "Acme Robotics", fully deletable): interlinked notes with real `[[wikilinks]]` and
  populated `links:`, a superseded→superseding pair, an attributed third-party claim, and an `inbox/`
  `needs-source` draft — so the distinctive mechanics are concrete on first browse.
- **`CODE_OF_CONDUCT.md`** — Contributor Covenant 2.1, linked from `README.md` and `CONTRIBUTING.md`.

### Changed

- **`memory/` documented as core substrate** — the fast, mutable, provenance-tagged working lane now
  appears in the `AGENTS.md` read order and substrate table, the `README.md` layout and architecture
  overview, and `ARCHITECTURE.md` (the fast-vs-slow memory distinction), so the cross-references from
  `memory/README.md` and `memory/USER.md` resolve. `learnings/` was added to the README and
  `ARCHITECTURE.md` file maps alongside `runtime/learnings.md`.

## [0.1.0] — 2026-06-30

Initial public release. qcobrain is an open-source, self-evolving, provenance-governed co-brain you
clone straight into your IDE. It works in any agentic IDE and is model-agnostic via `AGENTS.md`. It is
plain markdown plus grep — no database, no server, no lock-in.

### Added

#### The prime directive — cite-or-refuse

- **Provenance-or-silence.** Every factual claim must trace to a `wiki/` note whose `src` block `quote`
  re-resolves **verbatim** in a `sources/` file. If a claim cannot be cited, qcobrain says so. A
  confident, unsourced answer is the single worst failure mode — it is structurally **refused**, not
  merely discouraged.
- **Cite-or-refuse on write — the autonomy gate.** Every write, whether by a human or by an autonomous
  loop, routes by provenance: sourced facts land in `wiki/`; unsourced-but-worth-keeping items go to
  `inbox/` with `status: needs-source`; junk is dropped per the blocklist. Autonomy never bypasses
  governance.
- **Write-origin flag.** Every `wiki/` and `inbox/` note carries `origin: user-directed |
  agent-generated`. The evolution loops may only auto-manage `agent-generated` notes; `user-directed`
  and `pinned: true` notes are immune.
- **Three-brain separation.** A remote agent's own expertise sources to its own references and never
  pollutes your canon; facts about your business live in your co-brain; another party's knowledge
  enters only as an *attributed* sourced claim (e.g. "per {{party}}, as of {{date}}"). Provenance is
  the attribution layer that lets many brains feed one without turning to mush.

#### The substrate (governed knowledge)

- **`sources/`** — raw captures, one file per real input, registered in `sources/_sources.md`
  (key → path + `sha256[:12]` + origin). The bottom of every provenance chain. Type-folders supported.
- **`wiki/`** — atomic, fully-sourced notes. The only home for canonical facts. Schema in
  `references/wiki-spec.md`.
- **`inbox/`** — the holding area for unsourced material awaiting a source; nothing is smuggled into
  `wiki/` from here.
- **`INDEX.md`** — a derived, grep-native map of the brain (notes, aliases, superseded, health),
  regenerated deterministically.
- **`context/` + `digests/`** — the live snapshot of you and your business, plus four short preflight
  files (product, goals, recent-decisions, user-profile).
- **`decisions/`** — the decision log, the durable record of what was chosen and why.
- **`references/`** — the kernel contract, the wiki schema, the anti-poison blocklist, and the voice
  guide.

#### Evolution — two loops, one gate

- **Fast loop — `/review` (per session).** Harvests new facts from the working session through
  cite-or-refuse, routing each into `wiki/`, `inbox/`, or the drop pile.
- **Slow loop — `/curator` (periodic).** Consolidates and archives. Archive-only, agent-generated-only,
  and pinned-immune by construction, so it can never quietly destroy `user-directed` knowledge.
- Both loops pass the **same** cite-or-refuse gate. Autonomy is real but always governed.

#### Retrieval

- A grep-native `INDEX.md` plus the preflight `digests/` let the brain skip what it already knows and
  jump straight to the relevant notes — grep the index first, read notes second.

#### Capabilities — skills

- **Thinking skills** (`.claude/skills/`): `onboard`, `capture`, `recall`, `wiki-doctor`, `review`,
  `curator`, `context-save`, `context-restore`, `skillify`, `learn`.
- **Runnable skills** (`skills/`): `audioit` — turn a spoken-word narration into an MP3 via a
  configurable TTS provider.

#### Optional agent layer (the relay)

- **`integrations/`** — an opt-in layer that lets the co-brain call remote agents over the Quarktex
  relay. Config-gated on `quarktex.enabled` in `config.yml`, **off by default**. Two optional skills,
  `call-agent` and `agents-sync`, sit behind the same gate.
- **Fully removable.** The core needs zero external service. Delete `integrations/` and disable the two
  optional skills, and the rest of qcobrain works exactly the same. Anything a remote agent returns
  still enters canon only through cite-or-refuse, as an attributed third-party claim.
- A trust triad (read-write / read-only / deny) governs what any connection is permitted to touch.

#### Documentation

- **`AGENTS.md`** — the model-agnostic operating contract: any model can open the folder cold and run
  the brain from this one file.
- **`README.md`** — the human-facing overview and quick start.
- **`ETHOS.md`** — the short values file injected everywhere.
- **`CLAUDE.md`** — Claude Code slash-command shortcuts over the same hand-runnable procedures.
- Repo hygiene: `LICENSE` (MIT), `config.example.json`, `.env.example`, `.gitignore`, and GitHub issue
  and pull-request templates.

[Unreleased]: https://github.com/quarktex/qcobrain/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/quarktex/qcobrain/releases/tag/v0.1.0
