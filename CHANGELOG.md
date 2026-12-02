# Changelog

All notable changes to **qcobrain** — *the co-brain that cites its sources* — are documented in this
file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project
adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

The governing rule applies to this file too: anything described here is a real, shipped capability of
the repo. If a line claims a behavior, the behavior exists in the tree.

## [Unreleased]

_Nothing yet._

## [0.3.0] - 2026-12-02

qcobrain becomes an app you can start with one command, while the brain stays plain markdown.

### Added

- **The app** (`app/`, `bin/`, `ui/`). `npx qcobrain`, a downloaded zip with double-click start
  scripts, or `git clone` then `npm start`. A local server on `127.0.0.1:4747` with a
  Quarktex-branded web interface: chat, Connect, Apps, Automations, Inbox, Brain and Settings.
  Works at phone width. One dependency (the Anthropic SDK, loaded only when that engine is used).
- **Chat through OpenUI** ([thesysdev/openui](https://github.com/thesysdev/openui), MIT), vendored
  as a prebuilt bundle (`ui/vendor/`, rebuilt with `npm run build:vendor`), so there is no build
  step. Answers render as markdown; when a table, chart, form or follow-up buttons help, the
  model adds an OpenUI block inside the answer, and its buttons send their question back to the
  chat. Threads are saved in the brain's private `.qcobrain/` folder.
- **Checked by qcobrain** under every answer and automation report: which notes it cites and
  whether each still verifies, cited notes that a newer note replaced, and any claim that
  something was saved when nothing was written.
- **One Connect button for models.** Claude account (through Claude Code on this computer; the
  sign-in stays inside Claude Code), ChatGPT account (through the Codex CLI, run apart from your
  own Codex settings with its shell, browser and plugins off, so it reaches only the brain's
  tools; preview), local models (Ollama, LM Studio), or an API key (Anthropic, OpenAI, Google
  Gemini, OpenRouter, Groq, xAI, Mistral, DeepSeek, Together, or any OpenAI-compatible URL).
  The Anthropic engine uses the official SDK with streaming, adaptive thinking and an effort
  level, prompt caching, eager tool-input streaming with validation, and server-side refusal
  fallback on Opus, Sonnet and Fable models.
- **Governed tools in code** (`app/brain/governed.js`). Every model and caller (chat, loops,
  workflows, MCP clients) goes through the same rules: paths stay in the brain, read before
  overwrite, sources are immutable and enter only through a capture that checks the text was
  really seen, notes are verified by CiteGate the moment they are written, nothing is deleted.
- **CiteGate in JavaScript** (`app/brain/`): BM25 retrieval, trust-tier graph walk, verification
  and the Merkle ledger, ported from `engine/` and tested for identical results against the
  Python engine, including tampering cases and each other's ledger chains.
- **Agentic loops and workflow automations** (`loops/`, `workflows/`). Markdown files with a
  schedule (`every 30m`, `weekdays 08:00`, cron, shown in plain words in the app), folder
  watches, brain events and webhooks.
  Loops are agents that can iterate (`STATUS: continue`); workflows chain app, agent, tool,
  condition, approval and notify steps with `{{step.output}}` templating (encoded data such as
  base64 mail bodies is shortened to a placeholder in prompts, so the text budget goes to
  readable content). Run history with a step-by-step timeline. Example automations ship
  switched off.
- **Apps through your own Composio key.** Search Composio's whole catalog and connect apps in
  the Apps page (your connected apps first, then the most used), then use them in chat and
  automations. Reading runs at once; any action that sends or changes something
  waits for approval in the Inbox unless an automation pre-approves that exact action.
- **Inbox**: approvals and notifications, with optional desktop notifications.
- **MCP server**: `qcobrain mcp` (stdio) and a token-protected HTTP endpoint, so Claude Code,
  Claude Desktop, Cursor and Codex can use the brain under the same rules. `qcobrain connect`
  and the Settings page print the setup, naming node by its stable path so it survives node
  upgrades.
- **Command line**: `start`, `init`, `ask`, `search`, `verify`, `ledger`, `automations`, `run`,
  `mcp`, `connect`, `doctor`, `update`.
- **[UPDATING.md](UPDATING.md)**: the brain rules (who may write what, including automations) and
  the program update rules.
- **CI** runs the app's test suite on Node 20, 22 and 24 next to the provenance check.

### Changed

- With npm or the zip download, the brain lives at `~/qcobrain`, apart from the program. A git
  clone is still its own brain. `--brain <folder>` sets up a brain in a new or empty folder and
  refuses a folder that already holds other files.
- Contract files (`AGENTS.md`, `CLAUDE.md`, `ETHOS.md`, `UPDATING.md`, `references/`, `skills/`,
  `.claude/skills/`) update like Debian configuration files: replaced if you never edited them,
  otherwise kept, with the new version written beside them as `<file>.qcobrain-new`.
- The README is rewritten around the app; the IDE workflow and the Python engine still work as
  before.

### Security

- The server binds to `127.0.0.1`, checks the Host and Origin headers, refuses cross-site
  requests (opening one of its pages from a link elsewhere still works; its API does not),
  requires an `x-qcobrain` header on every state-changing API call, and serves its pages with a
  strict Content Security Policy. Keys are stored with file mode 600.
- `web_fetch` refuses private and local network addresses, including after redirects.
- qcobrain never collects or stores Claude.ai or ChatGPT credentials.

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

[Unreleased]: https://github.com/Quarktex/qcobrain/compare/v0.3.0...HEAD
[0.3.0]: https://github.com/Quarktex/qcobrain/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/Quarktex/qcobrain/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/Quarktex/qcobrain/releases/tag/v0.1.0
