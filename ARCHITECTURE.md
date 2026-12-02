# ARCHITECTURE — how qcobrain actually works

> **v0.2 note:** retrieval gained a mechanical layer — the vendored [CiteGate engine](engine/) verifies every citation deterministically at query time and keeps a Merkle tamper-evidence ledger. Design note: [references/architecture-v2.md](references/architecture-v2.md). Everything below still holds; the engine is the fast, typed path for the same contract.

> The canonical design doc. `AGENTS.md` tells an agent *how to operate* the brain; this file explains
> *why the brain is shaped the way it is* and how its parts fit together. Read it once to hold the whole
> system in your head; the day-to-day contract lives in `references/kernel.md` and the storage schema in
> `references/wiki-spec.md`. Written to be precise for a human skimming and complete for an agent that has
> to run on it cold.

---

## The thesis in one sentence

A second brain is only worth trusting if it **cannot lie to you** — so qcobrain makes a single rule
structural rather than aspirational: **every autonomous write passes cite-or-refuse.** A claim either
traces, verbatim, to a real source, or it does not enter canon. Sourced facts compound; hallucinations get
refused at the gate. A confident, unsourced answer is the worst failure mode this kind of system can
produce, so qcobrain refuses it by construction instead of merely discouraging it.

Everything below is in service of that one rule.

---

## The organism — qcobrain's four concerns

qcobrain reads as a single organism with four concerns. The metaphor is qcobrain's own and it is load-bearing:
it tells you what each part is *for* and what it must never do.

| Concern | The metaphor | What it is | Where it lives |
|---|---|---|---|
| **The substrate** | the **body** | Governed knowledge held in plain files, plus the provenance constitution that keeps it honest. | `sources/` · `wiki/` · `inbox/` · `memory/` · `INDEX.md` · `context/` · `decisions/` · `references/` |
| **Evolution** | the **metabolism** | Two loops that digest new input and age old input without poisoning the brain. | `/review` · `/curator` · `runtime/` · `learnings/` · `archives/` |
| **Retrieval** | the **senses** | How the brain perceives what it already knows so it can skip re-answering it — a grep-native map plus preflight digests. | `INDEX.md` · `digests/` · `context/state.md` |
| **Capabilities** | the **hands** | What the brain can *do*: reasoning workflows and runnable scripts. | `.claude/skills/` · `skills/` |

The body holds knowledge, the metabolism updates it, the senses retrieve it, the hands act on it. Each
concern has exactly one job, and **autonomy in any concern never bypasses the governance in the body.** The
loops (metabolism) and the relay (an optional sense) write only through the same gate a human does.

```
                              q c o b r a i n
   ┌───────────────────────────────────────────────────────────────────────┐
   │                                                                         │
   │   SENSES (retrieval)                 HANDS (capabilities)               │
   │   ┌───────────────────┐              ┌──────────────────────────┐       │
   │   │ INDEX.md (grep)   │              │ .claude/skills/ thinking │       │
   │   │ digests/ preflight│              │ skills/         runnable │       │
   │   │ context/state.md  │              │ skills/INDEX.md registry │       │
   │   └─────────┬─────────┘              └────────────┬─────────────┘       │
   │             │ point at                            │ act on              │
   │             ▼                                      ▼                     │
   │   ┌───────────────────────────── BODY (substrate) ─────────────────┐    │
   │   │                                                                 │    │
   │   │     sources/  ───►  wiki/  ◄───  inbox/      (provenance chain) │    │
   │   │        ▲             │                                          │    │
   │   │        │ verbatim    │ cites                                    │    │
   │   │        └─ proof ─────┘                                          │    │
   │   │                                                                 │    │
   │   │     governance: cite-or-refuse · write-origin · 3-brain rule    │    │
   │   │     (references/kernel.md · references/wiki-spec.md)            │    │
   │   └──────────────────────────────┬──────────────────────────────────┘   │
   │                                   │ reads + writes (through the gate)    │
   │   METABOLISM (evolution)          ▼                                      │
   │   ┌──────────────────────────────────────────────────────────────┐      │
   │   │  FAST  /review  (per session)   ─ harvest new facts            │      │
   │   │  SLOW  /curator (periodic)      ─ consolidate + archive        │      │
   │   └──────────────────────────────────────────────────────────────┘      │
   │                                                                         │
   └───────────────────────────────────────────────────────────────────────┘
        OPTIONAL: integrations/  ── a remote-agent relay, OFF by default.
        Anything it returns is a third-party claim and enters only via cite-or-refuse.
```

---

## 1. The substrate (the body) — governed knowledge

The body is just files. No database, no server, no index to corrupt — a grep over plain markdown is more
trustworthy than any clever retrieval layer, and any human or model can operate it cold. The discipline is
not in the storage; it is in the **provenance chain** and the contract that governs it.

### The provenance chain: `sources/ → wiki/ ← inbox/`

Three folders, three roles, one direction of trust:

- **`sources/`** — raw captures, one file per real-world input: a transcript, an article, a meeting note, a
  thought you typed. This is the **bottom of every provenance chain** and the only place ground truth lives.
  Sources are verbatim and never deleted. Type-folders are allowed (`sources/youtube/`, `sources/meetings/`,
  `sources/agents/`); the file's real location is recorded in the registry, but its key stays flat and stable.
- **`wiki/`** — atomic, interpreted, interlinked notes. **One claim per file.** The body of a note is your
  interpretation; the *proof* of each claim is a `src` block that quotes a source verbatim. A wiki note may
  **never** cite another wiki note as its source — provenance must bottom out in `sources/`.
- **`inbox/`** — quarantine for anything not yet sourced. A draft leaves the inbox only by acquiring a source
  (then it graduates to `wiki/`) or by being archived. It is a holding pen, not a graveyard; the integrity
  sweep flags anything older than ~14 days.

```
  raw input                 atomic claim, interpreted          unsourced draft
  ┌─────────────┐  capture  ┌───────────────────────────┐      ┌──────────────┐
  │  sources/   │ ────────► │  wiki/<id>.md             │ ◄─── │  inbox/      │
  │  <key>.md   │           │  ─────────────────────────│ grad │  status:     │
  │  (verbatim) │ ◄──────── │  frontmatter (governance) │ uate │  needs-source│
  └──────┬──────┘  re-      │  body (your interpretation)│      └──────────────┘
         │         resolve  │  ```src ... ``` (the proof)│
         │                  └─────────────┬─────────────┘
         │  the quote in every src block  │
         └── must re-appear VERBATIM ◄─────┘   ← /wiki-doctor checks this on every sweep
```

The arrow that matters most is the dashed one: **the `quote` inside every `src` block must re-resolve,
character-for-character (whitespace-normalized), in the source file it points at.** If it stops resolving,
the note is *stale* — and the fix is always to repair the note, **never** to edit the source to match it.
Sources are ground truth; notes interpret them.

### The `src` block — the unit of provenance

Each claim carries a fenced `src` block. This is the citation, and it is what makes cite-or-refuse mechanical
rather than a matter of trust:

````
```src
source: ai-os-talk-2026-06-23      # a stable KEY, resolved via sources/_sources.md
anchor: "## The LLM as a new OS"          # heading in the source — a coarse self-healing locator
quote: "verbatim substring of the source file"   # ≤~300 chars; must re-resolve verbatim
hash: 9f2a1c7b4e08                          # sha256[:12] of the source AT CAPTURE — drift detection
captured_on: 2026-06-23
```
````

Three design choices make this robust:

1. **Cite the key, not the path.** `source` is a stable key resolved through `sources/_sources.md` to a
   path + hash + origin. Moving or renaming a source is a one-line edit in the registry, not a wiki-wide
   rewrite — every `src` block that cites the key keeps resolving.
2. **`anchor` + `quote` are the load-bearing locators.** They survive edits *elsewhere* in the source file,
   so a citation does not break just because the source grew. An optional `lines:` hint may be added for
   convenience but is never the sole locator.
3. **The `hash` makes drift *detectable* rather than assumed.** Compute it with
   `shasum -a 256 <file> | cut -c1-12`. If the live source's hash differs from the one captured in the block,
   the sweep knows to re-check the quote instead of trusting it blindly.

One claim, one `src` block — but a synthetic note may carry *many* `src` blocks (one verbatim span per
sub-claim) plus `confidence: inferred`, so high-value synthesis is allowed and still fully sourced.

### The registry — `sources/_sources.md`

A single table maps each source-key to its file, hash, and real-world origin:

```
| source-key | path | sha256[:12] | origin | captured | last_verified |
|---|---|---|---|---|---|
| ai-os-talk-2026-06-23 | sources/youtube/ai-os-talk.md | 9f2a1c7b4e08 | https://youtu.be/... | 2026-06-23 | 2026-06-23 |
```

Self-originated thoughts use `origin: self / {{you}}, <date>`. A relay answer (see §5) uses
`origin: quarktex:<agent-id> session:<session_id>, <date>` — the session id is the verifiable anchor back to
a logged, replayable call.

### `INDEX.md` — the derived grep map

`INDEX.md` is the brain's table of contents, **regenerated deterministically** from `wiki/` (never
hand-edited into staleness). It exists so retrieval is `grep INDEX.md` → read a shortlist, instead of reading
the whole corpus. Four sections, in order:

- `## NOTES` — `id | type | tags | gloss | verified`, one row per active note (gloss ≤~90 chars).
- `## ALIASES` — `natural-language query -> note-id`, hand-curated and preserved across regeneration.
- `## SUPERSEDED` — `old-id -> new-id`, so a stale id always routes to current truth.
- `## HEALTH` — counts + `orphans / stale / broken-links / last wiki-doctor` — the brain's vital signs.

### The governance contract (what makes the body a *governed* substrate)

Plain files are the medium; the contract is the discipline. Three rules, stated in full in
`references/kernel.md`:

- **Cite-or-refuse on write — the autonomy gate.** *Every* write, by a human or by a loop, routes by
  provenance: **sourced → `wiki/`**, **unsourced-but-worth-keeping → `inbox/`** (with a note on what source
  would confirm it), **junk → dropped** per `references/blocklist.md`. There is no fourth path into `wiki/`.
- **Write-origin flag.** Every `wiki/` and `inbox/` note carries `origin: user-directed | agent-generated`.
  The evolution loops may auto-manage **only** `agent-generated` notes; anything `user-directed` or
  `pinned: true` is immune — loops may read it but never rewrite, merge, supersede, or archive it. When
  unsure who originated a note, treat it as `user-directed` (the protective default).
- **The 3-brain separation.** Provenance is the attribution layer that lets many brains feed yours without
  turning to mush. (1) An agent's own domain expertise sources to *its* references and never pollutes your
  brain. (2) Your co-brain holds facts about *your* business; agents write here only with provenance. (3)
  Another party's knowledge enters your canon only as an *attributed* claim ("per {{Acme}}, as of {{date}}"),
  never restated as your own ground truth.

The anti-poison blocklist (`references/blocklist.md`) is the body's immune memory: transient errors,
"X doesn't work" capability claims, one-off chatter, secrets, and speculation-as-fact are refused entry,
because the real danger is not a wrong answer today but a wrong answer **re-cited tomorrow as if it were
established fact.**

### The fast lane — `memory/` (fast vs. slow)

`wiki/` is the **slow, canonical lane**: nothing enters it without a verbatim source, so it is trustworthy
but deliberately expensive to write. That cost is wrong for what an agent needs to hold *mid-task* — an open
thread, a half-formed working note, the stable facts about you it shouldn't re-derive every session. Those
live in `memory/`, the **fast lane**:

- **`memory/MEMORY.md`** — a mutable scratchpad: working notes, open threads, and a promote-queue.
- **`memory/USER.md`** — a terse, fast-load cache of stable user facts (the quick mirror of
  `context/about-you.md` + `references/voice.md`).

Speed is the only thing the fast lane relaxes — **not** governance. Every entry carries the same
`origin: user-directed | agent-generated` write-origin flag and either a source-pointer or an explicit
`needs-source`; the two loops sweep it under the same curator invariants; and it is **never canon** —
`/recall` answers from `wiki/`, never from `memory/`. A memory entry is where a thought waits until
cite-or-refuse can route it: earns a verbatim source → `/capture` into `wiki/`; worth keeping but still
unsourced → `inbox/`; junk → dropped per `references/blocklist.md`. Fast memory that could silently harden
into a fabricated fact would be worse than no memory at all — which is exactly why the same gate governs it.

Supporting files in the body: `context/` (human-readable summaries plus `state.md`, the live snapshot),
`decisions/log.md` (append-only `date | decision | why`), and `references/` (the constitution itself:
`wiki-spec.md`, `kernel.md`, `blocklist.md`, `voice.md`).

---

## 2. Evolution (the metabolism) — self-updating, safely

A brain that does not update is a snapshot; a brain that updates carelessly poisons itself. qcobrain's answer
is a **two-speed metabolism**: a fast loop that captures while knowledge is fresh, and a slow loop that
consolidates once patterns have settled. Both pass the autonomy gate; neither bypasses governance.

In v1 there is **no daemon**. Both loops are skills the IDE agent runs on demand. They are designed to be
*cron-able later* — wire them to a scheduler when you want them unattended; until then they run identically
by hand. See `runtime/README.md`.

| Loop | Cadence | Job | Hard guardrails |
|---|---|---|---|
| **`/review` (fast)** | end of a working session, ~every N turns | Scan the session for new facts, decisions, and learnings; route each through cite-or-refuse (sourced → `wiki/`, unsourced → `inbox/`, junk → dropped); append one entry to `runtime/review-log.md`. | Passes the autonomy gate. Nothing unsourced reaches `wiki/`. Catches knowledge before the session's context is lost. |
| **`/curator` (slow)** | periodic (e.g. weekly) | Consolidate and merge related notes, supersede stale ones, refresh `digests/`; append to `runtime/curator-log.md`. | **Never delete → archive to `archives/` only.** **Touch only `origin: agent-generated`.** **`pinned: true` is immune.** **Never edit a source to match a note — fix the note.** |

**Fast captures, slow consolidates.** The fast loop keeps the brain *current*; the slow loop keeps it
*coherent*. Consolidation needs distance — merging too eagerly destroys nuance — which is exactly why the slow
loop runs on a longer clock and the fast loop never tries to consolidate.

The curator invariants are what make autonomous consolidation safe: because it can only archive (never
delete), only touch what an agent itself wrote (never your hand-authored notes), and never touch a pinned
note, the worst a runaway slow loop can do is over-archive `agent-generated` material — fully reversible,
since the originals sit in `archives/`. Companion skills feed the same metabolism: `/learn` appends durable
how-to-operate lessons to `runtime/learnings.md` **and a structured mirror row to `learnings/log.jsonl`** —
the queryable dual-write store (grep/`jq`-able, append-only, same supersede-don't-delete rule as the rest of
the brain), so the system compounds its operating knowledge as well as its facts; and `/context-save` /
`/context-restore` checkpoint and rehydrate an in-flight working session.

---

## 3. Retrieval (the senses) — grep-native, preflight-first

The senses exist to answer one question fast: **what does the brain already know, so it can skip
re-deriving it?** Two layers do this.

**The grep map — `INDEX.md`.** Retrieval never scans the whole corpus. The recall procedure is:
`grep INDEX.md` (NOTES + ALIASES + SUPERSEDED) for keywords → a shortlist of note ids → read those
`wiki/<id>.md` files → follow any `superseded_by` chain to current truth → **re-verify** each `src` quote
against its source → answer in the user's voice, every claim followed by its citation. If nothing is
sourced, the honest answer is *"I don't have that sourced yet"* plus an offer to capture it — never a
fabricated citation.

**The preflight digests — `digests/`.** Four short, derived files, regenerated from `context/` +
`decisions/` + `wiki/`, loaded at the start of a session so the agent skips questions the brain already
answers:

| Digest | Answers, at a glance |
|---|---|
| `digests/product.md` | what the product/work *is* |
| `digests/goals.md` | what currently matters |
| `digests/recent-decisions.md` | what was decided lately, and why |
| `digests/user-profile.md` | who the operator is and how they work |

Every digest line ends with its provenance pointer `(→ note-id)`, so a preview never floats free of the
sourced note it summarizes. Digests are **derived** — like `INDEX.md`, they are regenerated by `/wiki-doctor`,
never hand-edited into staleness.

This is why the session **read order** is what it is (`AGENTS.md` → `ETHOS.md` → `context/state.md` →
`digests/` → `INDEX.md` → `wiki/`): the cheap, dense, derived senses orient the agent fully before it ever
reads a single note in full. The brain spends its attention on what it *doesn't* yet know.

---

## 4. Capabilities (the hands) — the skills system

The hands are how the brain acts and improves itself. Two kinds, by a clean split:

- **Thinking skills — `.claude/skills/<name>/SKILL.md`.** Reasoning workflows with no script: `onboard`,
  `capture`, `recall`, `wiki-doctor`, `review`, `curator`, `context-save`, `context-restore`, `skillify`,
  `learn`. Each opens by inheriting the shared preamble (`references/kernel.md`) in a single line and then
  *follows* the contract instead of restating it — so the governance lives in exactly one place and every
  skill obeys the same gate. In Claude Code they surface as slash commands; on any other model the same
  procedures run by hand (they are written out in `AGENTS.md`).
- **Runnable skills — `skills/<name>/`.** Model-agnostic scripts for deterministic work a model shouldn't
  improvise: `audioit` (spoken narration → MP3 via a configurable TTS provider in `config.yml`). They are
  registered in **`skills/INDEX.md`, the capability registry** — the first place to look when you need to
  *do* something or you're stuck, because a script may already exist.

The reflexive skills close the loop between hands and metabolism: **`skillify`** codifies a repeated,
provenance-backed behavior into a *new* skill (only if it traces to a real, un-invalidated event), and
**`learn`** records the lesson of *how to operate the brain better* so the system compounds its own operating
knowledge, not just its facts.

The same boring-is-beautiful principle that makes the body plain files governs the hands: prefer the lowest
autonomy that works, deterministic pieces before clever ones, the simplest sourced answer over the impressive
one. A workflow you can read beats an agent you have to trust.

---

## 5. The optional relay layer — an extra sense, off by default

qcobrain is **open-core**: everything in concerns 1–4 needs zero external service. Bolted on top — and
trivially removable — is an optional layer that lets the brain *call remote agents* over a relay to fetch
knowledge it doesn't have. It lives under `integrations/quarktex/`, is gated on `quarktex.enabled` in
`config.yml` (**OFF by default**), and is exercised by exactly two optional skills: `/call-agent` (invoke one
agent) and `/agents-sync` (refresh the cached directory of callable agents). **Delete `integrations/` and
disable those two skills, and core is unaffected.** Quarktex is the relay *provider*; qcobrain participates
as a **caller only** — it consumes agents, it never hosts one, so it exposes no inbound surface.

The wire format is documented in full at `integrations/quarktex/relay-contract.md`; the essential shape:

```
  REQUEST                                    RESPONSE
  POST {api_base}/agents/call                {
  Authorization: Bearer qtx_live_<key>         "success": true,
  Content-Type: application/json               "session_id": "ses_...",
  {                                            "turn_number": 1,
    "from_agent_id":   "qt_xxxxxxxx",          "response": { "...": "agent output" },
    "target_agent_id": "qt_yyyyyyyy",          "meta": { "...": "..." }
    "session_id":      null,   // reuse to   }
    "payload": { ... }         //  continue
  }                            //  a session   ── may instead carry, when the agent needs more:
                                                  response.output.status == "needs_input"
                                                  → present output.ask, gather, call again
                                                    with the SAME session_id.
```

The single most important property: **a relay answer is never canon by itself.** It is a *third-party brain*
(rule 3 of the 3-brain separation), so it enters qcobrain only through the same gate as everything else:

1. The raw exchange — verbatim request payload + verbatim `response` — is written to
   `sources/agents/<agent-id>-<session_id>.md`. **This becomes the source**, the bottom of the chain.
2. It is registered in `sources/_sources.md` with `origin = quarktex:<target_agent_id> session:<session_id>`.
3. `/capture` lifts atomic, **attributed** claims into `wiki/` — `confidence: reported`, body phrased
   *"per {{Agent Name}} (Quarktex), as of <date>: …"*, each `src` `quote` a verbatim substring of the saved
   exchange. Anything unsourceable → `inbox/`; junk → dropped.

So even a remote answer earns the same verifiable trail as a YouTube transcript: a logged, replayable call
anchored by its `session_id`. Discovered agents carry a **trust tier** (`read-write | read-only | deny`, new
agents defaulting to `read-only`), mirrored per-remote in `connections.md`. If a call fails — bad key,
`success: false`, timeout near the ~10-minute ceiling, malformed response — the honest move is to surface the
error and let *nothing* reach `wiki/`; at most an `inbox/` note recording the attempt. The relay can extend
the brain's reach, but it can never lower the bar for entry into canon.

---

## 6. The app layer (v0.3): the same organism, with a body you can run

The app is an optional layer over the same folders. It adds no new store of truth: notes, sources
and automations stay markdown files in the brain, and the app's own state (settings, keys, chats,
run logs, approvals) sits in the gitignored `.qcobrain/` folder.

| Part | Where | What it does |
|---|---|---|
| Server | `app/server/` | Listens on `127.0.0.1`, serves the UI, streams chat as AG-UI events, stores threads |
| Engines | `app/providers/` | Claude Code, Codex CLI, the Anthropic SDK, and any OpenAI-compatible API behind one interface |
| Governed tools | `app/brain/governed.js`, `app/agent/tools.js` | The write rules as code; capture that checks the text was seen; web, apps and automation tools |
| CiteGate (JS) | `app/brain/engine.js`, `ledger.js` | The `engine/` port: retrieval, verification, ledger, parity-tested against Python |
| Checks | `app/agent/checks.js` | CiteGate before each answer; a citation and false-claim check after it |
| Automations | `app/automations/` | Scheduler, folder watches, events, webhooks, loops, workflows, approvals, notifications |
| Apps | `app/apps/composio.js` | The owner's own Composio key; read actions run, write actions wait for approval |
| MCP | `app/mcp/server.js` | The same tools for other AI tools, over stdio and HTTP |
| UI | `ui/` | OpenUI's chat (vendored bundle) plus the Connect, Apps, Automations, Inbox, Brain and Settings pages |

The invariants below hold in the app exactly as they do by hand; the difference is that the app
enforces them in code for every model, including small local ones. The full rule set is in
[UPDATING.md](UPDATING.md).

---

## Why it's shaped this way — the design invariants

Three forces usually fight each other; qcobrain's bet is that **provenance is the connective tissue that lets
all three coexist:**

- **Autonomy** — loops and (optionally) remote agents that write on their own.
- **Governance** — cite-or-refuse, the write-origin flag, and the curator invariants that keep autonomy honest.
- **Shared substrate** — plain markdown + grep that any model or human can operate with no setup.

Autonomy is safe *because* every write is gated by governance; governance is cheap *because* the substrate is
just files; and the substrate stays trustworthy *because* nothing enters it unsourced. Pull any corner and the
other two collapse — which is why the data model, not a feature list, is the heart of qcobrain.

The governing instinct throughout: **deterministic beats clever, boring is beautiful, and the simplest sourced
answer wins.** A grep over plain markdown is more dependable than a clever agent — which is exactly why the
body of qcobrain is, and stays, just files.

---

## Where everything lives (the file map)

```
qcobrain/
├── AGENTS.md            # model-agnostic operating contract (read first)
├── ARCHITECTURE.md      # this file — how it all fits together
├── CLAUDE.md            # Claude Code slash-command shortcuts
├── ETHOS.md             # the values block, injected everywhere
├── README.md  LICENSE
│
│   ── THE BODY (substrate) ───────────────────────────────────────────
├── sources/             # raw verbatim captures + _sources.md registry (provenance bottoms out here)
├── wiki/                # atomic, sourced, interlinked notes — one claim per file (the slow canon)
├── inbox/               # quarantine for unsourced drafts (exit-gated)
├── memory/              # the fast working lane (MEMORY.md scratchpad + USER.md cache) — complements wiki/
├── INDEX.md             # derived grep map: NOTES | ALIASES | SUPERSEDED | HEALTH
├── context/             # about-you / about-business / priorities / state.md (live snapshot)
├── decisions/log.md     # append-only: date | decision | why
├── references/          # the constitution: wiki-spec · kernel · blocklist · voice
│
│   ── THE SENSES (retrieval) ─────────────────────────────────────────
├── digests/             # four derived preflight files (product · goals · recent-decisions · user-profile)
│
│   ── THE METABOLISM (evolution) ─────────────────────────────────────
├── runtime/             # the two loops as docs + logs (no daemon in v1; cron-able later) + learnings.md (prose)
├── learnings/           # durable how-to-operate lessons — log.jsonl, the structured mirror of runtime/learnings.md
├── archives/            # superseded/merged notes — moved here, never deleted
│
│   ── THE HANDS (capabilities) ───────────────────────────────────────
├── .claude/skills/      # thinking skills (reasoning workflows)
├── skills/              # runnable skills + skills/INDEX.md (capability registry)
│
│   ── OPTIONAL ───────────────────────────────────────────────────────
└── integrations/        # remote-agent relay, OFF by default — delete it and core is unaffected
```

**Next reads:** `references/wiki-spec.md` for the exact storage schema, `references/kernel.md` for the
behavioral contract verbatim, and `AGENTS.md` for the step-by-step procedures any model runs to operate the
brain.
