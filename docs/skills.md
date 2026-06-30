# Skills — the complete reference

> Every skill qcobrain ships, with what it does, when to reach for it, what it reads and writes, and a
> worked example. Written for humans **and** for any model operating the brain. For the mental model
> behind these skills, read [`docs/concepts.md`](concepts.md); for the contract they all inherit,
> `references/kernel.md`; for the storage schema, `references/wiki-spec.md`.

---

## How skills work in qcobrain

There are two kinds, and an optional third:

- **Thinking skills** (`.claude/skills/<name>/SKILL.md`) — reasoning workflows, no script. In Claude Code
  they are slash commands (`/capture`, `/recall`, …). On **any** model they are just **procedures you run
  by hand**: a documented sequence of greps, reads, and writes. The slash command is a shortcut, never a
  requirement — `AGENTS.md` describes the same procedures in plain language.
- **Runnable skills** (`skills/<name>/`) — model-agnostic scripts with a `SKILL.md` and an entrypoint,
  registered in `skills/INDEX.md` (the capability registry — when you need to *do* something, look there
  first).
- **Optional relay skills** — gated on the OPTIONAL remote-agent layer (`quarktex.enabled: true` in
  `config.yml`). They **refuse with a one-line setup pointer** when the layer is off. Delete
  `integrations/` and disable these two, and the rest of qcobrain is unaffected.

Every skill inherits the same contract (`references/kernel.md`): **provenance or silence**, the
cite-or-refuse write gate, the write-origin flag, the blocklist, and the 3-brain separation. No skill
restates those rules; each one follows them.

### Quick reference

| Skill | Kind | One line | Cadence |
|---|---|---|---|
| `/onboard` | thinking | Day-1 interview → scaffolds `context/`, voice, `connections.md`, `digests/` | once / on intake edit |
| `/capture` | thinking | Raw input → verbatim source → atomic, cited `wiki/` notes | whenever something's worth keeping |
| `/recall` | thinking | Question → cited answer, or an honest refusal | any factual question |
| `/wiki-doctor` | thinking | Integrity sweep + regenerate `INDEX.md`/`digests/` + inbox burn-down | weekly |
| `/review` | thinking | Fast loop: harvest a session through cite-or-refuse | per session / ~every N turns |
| `/curator` | thinking | Slow loop: merge, supersede, archive, regenerate | weekly |
| `/context-save` | thinking | Checkpoint volatile working memory to a snapshot | before clearing a long session |
| `/context-restore` | thinking | Rehydrate a snapshot, reconciled against current truth | resuming a session |
| `/skillify` | thinking | Codify a proven, recurring behavior into a new skill | a task done 3+ times |
| `/learn` | thinking | Log a durable how-to-operate lesson (dual-write) | a lesson worth not repeating |
| `/audioit` | runnable | Spoken narration text → MP3 via a configurable TTS provider | when listening beats reading |
| `/call-agent` | **optional** | Invoke one remote agent; fold its answer in via cite-or-refuse | when the brain can't answer alone |
| `/agents-sync` | **optional** | Refresh the cache of callable remote agents + trust tiers | before/while discovering agents |

---

# Thinking skills (core)

## `/onboard`

**What it does.** A single Day-1 wizard. Runs the 7-question interview from `intake.md`, then scaffolds
the whole Day-1 file set in one batch and fills the `{{placeholders}}` in `CLAUDE.md`. Idempotent —
re-run any time after editing `intake.md`; it refreshes only what changed and backs up originals to
`archives/intake-<timestamp>/`.

**When to use.** On a fresh clone, or when someone says "set me up", "onboard me", "let's get started",
"fill in my brain". Also re-run after editing `intake.md` to revise answers.

**Inputs.** `intake.md` (the canonical 7-question intake — identity/offer/ICP, two *pasted* voice
samples, 90-day priorities, where revenue lands, comms channels, where docs live, the biggest recurring
time-sink). The one hard rule: **voice samples must be pasted raw, not typed mid-conversation** — typed
samples are voice-contaminated and get refused.

**Outputs.** `context/about-you.md`, `context/about-business.md`, `context/priorities.md`,
`context/state.md` (the live snapshot, initialized); `references/voice.md` (verbatim samples);
`connections.md` (systems table, each row defaulting to `trust: read-only`); the four `digests/`
(`product`, `goals`, `recent-decisions`, `user-profile`); and the filled `{{placeholders}}` in
`CLAUDE.md`. Closes with a three-line screen and a "try asking me what to focus on this week" prompt.

> Note: `context/` and `digests/` hold *your direct testimony* about yourself, not `wiki/` canon, so they
> carry no `src` blocks. The cite-or-refuse gate engages the moment any of those facts is promoted into
> `wiki/` via `/capture`.

**Example.**
```
You: /onboard
qcobrain: Q1 — who are you, what do you sell, who do you sell it to?
… (7 questions; voice samples pasted raw) …
qcobrain: ✓ Day 1 done. Your co-brain knows who you are, what you sell, what matters
          this quarter, and how you sound. Today: ask me "what should I focus on this week?"
```

---

## `/capture`

**What it does.** The **write side of cite-or-refuse.** Turns one raw input into (a) one verbatim
`sources/` file at the bottom of the provenance chain, and (b) one or more atomic, source-cited `wiki/`
notes. Anything worth keeping but not verbatim-sourceable lands in `inbox/`; anything on the blocklist is
dropped.

**When to use.** "capture this", "add to my brain", "remember this", "ingest", or any time you paste
something worth keeping — a URL, video, article, transcript, screenshot text, meeting note, or a thought.

**Inputs.** One raw input plus its real-world origin (a URL — which gets fetched — a video link, a
meeting + date, a file path, or `self` for a typed thought).

**Outputs.**
- `sources/<source-key>.md` — the raw material, verbatim, with an origin + captured-date header.
- A row in `sources/_sources.md` — `source-key | path | sha256[:12] | origin | captured | last_verified`.
- One or more `wiki/<id>.md` notes — frontmatter (incl. `origin: user-directed` by default), a short
  interpretive body, `[[wikilinks]]` mirrored into `links:`, and one `src` block per claim whose `quote`
  is **grep-confirmed verbatim** before saving.
- `inbox/<slug>.md` (`status: needs-source`) for anything unsourceable; junk dropped per the blocklist.
- Updated `INDEX.md` (or hand off to `/wiki-doctor` to rebuild) and a one-screen summary.

**Key guardrails.** Never invent or guess a source. Quotes are verbatim substrings, capped ~300 chars.
Provenance bottoms out in `sources/` (never cite a `wiki/` note). Dedup against `INDEX.md` before
creating. One idea per note. Third-party facts are captured as attributed `confidence: reported` claims
("per {{Acme}}, as of {{date}}").

**Example.**
```
You: capture this — <pastes a Karpathy talk transcript>
qcobrain: Saved sources/karpathy-llm-os-2026-06-23.md (hash 4f9a1c2e8b07).
          3 atomic notes → wiki/ (each quote re-resolved verbatim).
          1 draft → inbox/ (needs-source: the "10x cost" figure has no quote yet).
          0 dropped. INDEX.md updated.
```

---

## `/recall`

**What it does.** Answers any question about you, your business, the market, or a past decision — **with
exact verbatim citations back to `sources/`**, or an honest refusal. An answer without a citation is a
bug.

**When to use.** Any factual/business question, or "recall", "what does my brain say", "what did I decide
about X", "who is Y", "what do I know about Z".

**Inputs.** A natural-language question. (Reads `INDEX.md`, the candidate `wiki/` notes, and their
sources; no writes.)

**Outputs.** A direct answer in your voice (`references/voice.md`), where **every factual claim is
followed by its citation** — `(source: <key>, "<short verbatim quote>", captured <date>)`, naming the
note id when useful. Confidence is distinguished honestly (`stated` vs `inferred` vs `reported`, with
third-party attribution kept visible). Contradicting notes are surfaced as unresolved, not papered over.
If nothing is sourced: a plain "nothing sourced covers this", the nearest leads (closest notes, related
`inbox/` drafts flagged as unsourced), and an offer to `/capture` the gap.

**The flow.** grep `INDEX.md` (NOTES + ALIASES + SUPERSEDED) → shortlist ids, following `superseded_by`
to current truth → read the notes → **re-verify each `src` quote against its source** (stale quotes get
flagged, not silently trusted) → answer with citations.

**Example.**
```
You: what's our positioning?
qcobrain: Positioned as the co-brain that cites its sources — provenance-governed, not a chatbot
          with docs stapled on. (source: positioning-memo-2026-05, "every write passes cite-or-refuse",
          captured 2026-05-12; note 2026-05-12-positioning-thesis)

You: what's our Q3 ARR?
qcobrain: Nothing sourced in the wiki covers Q3 ARR. Closest: 2026-04 revenue-model note. Want me to
          /capture the figure from a source?
```

---

## `/wiki-doctor`

**What it does.** The standing integrity check and regenerator. Re-resolves every `src` quote, detects
drift / stale quotes / orphans / broken links / circular provenance, regenerates `INDEX.md` and the four
`digests/` deterministically, and flags `inbox/` drafts older than 14 days. **Read-only except the
derived files.**

**When to use.** "check my brain", "wiki health", "wiki-doctor", or weekly (pair it with `/curator`).

**Inputs.** The whole `sources/` + `wiki/` + `inbox/` tree (read), plus `sources/_sources.md`.

**Outputs.**
- A regenerated `INDEX.md` (`NOTES | ALIASES | SUPERSEDED | HEALTH`; hand-curated aliases preserved).
- Regenerated `digests/` (each line keeping its `(→ note-id)` provenance pointer).
- Updated `last_verified` / hash columns in `_sources.md` and `source_verified_on` on notes that
  re-resolved clean.
- A health report — notes, sources, inbox age, stale citations, orphans, broken links, drifted sources,
  duplicates, and a top-3 fix list.

**Key guardrails.** Never delete (supersede/archive only). **Never "fix" a stale quote by editing the
source to match the note** — that destroys provenance; fix the note. Judgment calls (merges, archives,
supersessions) are left to `/curator` or the user.

**Example.**
```
You: /wiki-doctor
qcobrain: # Wiki health — 2026-06-30
          Notes: 142   Sources: 58   Inbox: 4 (oldest: 19d)
          Stale citations: 1 (note 2026-03-pricing — source edited, quote drifted)
          Orphans: 2   Broken links: 0   Duplicates: 1 pair
          Top fixes: 1) fix the stale pricing quote  2) resolve the 19d inbox draft
                     3) merge the duplicate competitor notes (→ /curator)
          Regenerated INDEX.md + digests/. Apply safe fixes? (y/n)
```

---

## `/review` — the fast loop

**What it does.** The fast half of the brain's metabolism. Scans the current session for new **facts,
decisions, and learnings**, routes each through cite-or-refuse, and logs the pass. It does not invent
knowledge — it harvests what the session already produced. **Proposes writes; never bypasses governance.**

**When to use.** ~every N turns (default 10) during a long session, and at the **end of any
state-changing session**. ("review session", "review the last N turns".) Documented cron-able later.

**Inputs.** The session transcript since the last `runtime/review-log.md` entry.

**Outputs.**
- Sourced candidates → handed to `/capture` (which owns source-landing, hashing, and the verbatim check),
  producing `wiki/` notes tagged `origin: agent-generated`.
- Unsourced-but-worth-keeping → `inbox/<slug>.md` (`status: needs-source`).
- Junk → dropped per the blocklist (not even to `inbox/`).
- Decisions → `decisions/log.md`; process learnings → `/learn`.
- An entry appended to `runtime/review-log.md` (newest on top) and a one-screen report — including any
  **big/identity-level claims held back for your approval** (those are proposed, never auto-canonized).

**Example.**
```
You: /review
qcobrain: ## 2026-06-30 — review (turns 12–34)
          captured: 2 → wiki   quarantined: 1 → inbox   dropped: 1 (transient build error)
          decisions: 1 (logged: "default the relay off")   learnings: 1
          needs your approval: 1 — "we're pivoting to mid-market" (identity-level; not auto-written)
```

---

## `/curator` — the slow loop

**What it does.** The slow half of the metabolism. Where `/review` adds, the curator **consolidates**:
merges near-duplicates, supersedes stale notes, archives spent ones, regenerates the derived files, and
burns down old inbox drafts — under hard invariants so it can run with autonomy without rotting the
brain.

**When to use.** Weekly ("run curator", "weekly cleanup"). Documented cron-able later.

**Inputs.** The `wiki/` tree, `sources/`, `inbox/`, `decisions/log.md`, `context/`.

**Outputs.** Merged/superseded/archived notes (originals moved to `archives/`, never deleted);
resolved-or-archived inbox drafts older than 14 days; regenerated `INDEX.md` + `digests/`; an entry in
`runtime/curator-log.md`; and a report listing the **judgment calls it refused to touch** (the
`pinned`/`user-directed` items left for you).

**The invariants (non-negotiable).**
- **Never delete → archive only.** `archives/` is the undo log; every mutation is reversible.
- **Only ever touch `origin: agent-generated` notes.** `user-directed` is off-limits.
- **`pinned: true` is immune** to every operation.
- **Never edit a source to match a note** — if a quote drifted, fix the note.

**Example.**
```
You: /curator
qcobrain: ## 2026-06-30 — curator
          merged: 1   superseded: 2   archived: 1   inbox burned: 2
          stale fixed: 0   drift: 1   index+digests: regenerated
          needs your call: 2026-02-vision (pinned) — looks stale, but it's pinned; your call.
```

---

## `/context-save`

**What it does.** Checkpoints **volatile working memory** — open threads, pending decisions, what you
just did and what's next — to `runtime/checkpoints/<timestamp>.snapshot.md`, so a future cold session
resumes without re-deriving it. A snapshot is **scaffolding, not canon.**

**When to use.** "save context", "checkpoint", or before clearing / ending a long session. Pairs with
`/context-restore`.

**Inputs.** The current session state.

**Outputs.** A new timestamped snapshot file (never overwrites a prior one) with: where we are, open
threads + next actions, decisions pending your approval, the single next action, and pointers to
`context/state.md` / `digests/` / `INDEX.md` and related notes. Snapshots are local and gitignored.

**Critical:** before snapshotting, **durable facts are swept out first** through `/capture` or `/review`
into `wiki/` / `decisions/log.md` — the snapshot holds only the *remainder* (volatile thread state). A
snapshot is never a source: never cite one in a `src` block, and never let one substitute for capturing a
fact. No secrets / keys / PII (blocklist).

**Example.**
```
You: checkpoint before I close this
qcobrain: Swept 1 fact → /capture first. Wrote runtime/checkpoints/2026-06-30T18-22-04.snapshot.md
          Open: finish the pricing note; decision pending: relay default. Next: re-verify the Q2 quote.
```

---

## `/context-restore`

**What it does.** Rehydrates the latest (or a named) snapshot **and reconciles it against current
truth** — because the brain may have moved on since the checkpoint. You get back the thread state *plus* a
diff against reality.

**When to use.** "restore context", "resume", "where were we", or the start of a continued session.
Pairs with `/context-save`.

**Inputs.** The newest `runtime/checkpoints/*.snapshot.md` by default, or a named/timestamped one. If
none exist, it offers to start fresh from `context/state.md` + `digests/`.

**Outputs.** The reconciled picture: the goal, the still-open threads (after marking ones now resolved in
`state.md`/`decisions/log.md` as done), the still-pending decisions, the recommended next action, and a
"changed since checkpoint" delta. Notes the snapshot referenced that are now `superseded` are followed to
current truth before reuse.

**Critical:** **current truth beats the snapshot** — on any conflict, `wiki/` + `context/state.md` win; a
snapshot is stale working memory, never a source. Never restore secrets/credentials from a snapshot.

**Example.**
```
You: where were we?
qcobrain: Resuming snapshot 2026-06-30T18-22-04. Goal: ship the pricing note.
          Still open: re-verify the Q2 quote. Resolved since checkpoint: the relay-default decision
          (logged 2026-06-30). New since checkpoint: 2 notes added to wiki/. Next: re-verify the quote.
```

---

## `/skillify`

**What it does.** Codifies a **repeated** behavior into a new qcobrain skill — but **only if it traces to
a real, un-invalidated event.** A speculative skill is the skill-equivalent of an unsourced note: it rots
the system. So skillify carries a **provenance guard**: no event, no skill.

**When to use.** "skillify this", "make this a skill", or spotting a task done 3+ times.

**Inputs.** Evidence of recurrence — entries in `log/build-log.md`, `runtime/review-log.md`,
`runtime/learnings.md`, `decisions/log.md`, or sourced `wiki/` notes.

**The guard (runs first).** (1) **It happened and recurs** — ≥3 real, dated occurrences traceable to
evidence, or it **refuses**: "no traceable recurrence; not skillifying speculation." (2) **It is
un-invalidated** — none of those occurrences was later reversed or superseded. (3) **It is not already a
skill** — grep `skills/INDEX.md` and `.claude/skills/` to refine rather than fork.

**Outputs.** Either a **thinking skill** (`.claude/skills/<name>/SKILL.md` — a reasoning workflow) or a
**runnable skill** (`skills/<name>/` with `SKILL.md` + a parameterized entrypoint, registered in
`skills/INDEX.md`). The new `description` is seeded with the **actual observed trigger phrases**. Closes
by appending a `/learn` entry recording *which event* justified the skill.

**Example.**
```
You: I keep turning decision logs into a weekly summary — skillify it.
qcobrain: Found 4 occurrences (build-log 06-09, 06-16, 06-23, 06-30) — recurs, un-invalidated, not
          yet a skill. Scriptable → runnable skill. Scaffolded skills/decision-digest/ and registered
          it in skills/INDEX.md. Logged the justifying event via /learn.
```

---

## `/learn`

**What it does.** Logs a durable **how-to-operate** lesson — what happened, what to do differently, and
why. **Dual-writes** a human-readable entry to `runtime/learnings.md` AND one structured JSON record to
`learnings/log.jsonl` (same key, same timestamp). It is the **sole writer** of the learnings store. A
learning is about *operating*, never a fact about your business (those go to `wiki/` via `/capture`).

**When to use.** "log a learning", "note this lesson", "remember not to do that again", or after a
mistake/insight worth not repeating.

**The guard (runs first).** (1) **It traces to a real event** — otherwise it's logged at most as
`source: inferred`, `confidence: low`, `ref: needs-source` (a hypothesis, not a law). (2) **Anti-poison
check** (`references/blocklist.md`) — **refuses** transient/env-specific errors, negative
tool-capability claims ("X doesn't work"), chatter, secrets/PII, speculation-as-fact. (3) **It's a
learning, not a fact** — a business claim is routed to `/capture` instead.

**Outputs.**
- A prose entry at the top of `runtime/learnings.md` (`## <date> — <title>`, with
  `key`/`type`/`source`/`confidence`, the lesson, the triggering event, and what it traces to).
- One appended JSON line in `learnings/log.jsonl`:
  ```json
  {"ts":"2026-06-30T14:05:00Z","key":"sweep-facts-before-checkpoint","type":"workflow","source":"observed","confidence":"high","detail":"capture durable facts before /context-save so they don't die with the snapshot","ref":"runtime/review-log.md 2026-06-30","origin":"user-directed","status":"active"}
  ```
- **Both halves or neither** (kept in sync by `key` + `ts`). Append-only — supersede by reusing the same
  `key` (newest wins), never by rewriting an earlier line.

**Fields.** `type`: `pattern | pitfall | preference | principle | workflow`. `source`:
`observed | user-stated | inferred` (only `observed` may later be promoted into a skill by `/skillify`).
`confidence`: `low | medium | high` (independent of `source`).

**Example.**
```
You: log a lesson — always paste voice samples raw, typed ones are contaminated.
qcobrain: key: voice-samples-must-be-pasted | type: principle | source: observed | confidence: high
          Wrote both halves (runtime/learnings.md + learnings/log.jsonl).
```

---

# Runnable skills (core)

## `/audioit`

**What it does.** Turns a **spoken-word narration** text file into an MP3 via a **configurable** TTS
provider. No provider is hard-wired — you choose one in `config.yml`, bring your own credentials, and
`synthesize.sh` dispatches to it.

**When to use.** "audio version", "make this audio", "read this to me", "give me the audio" — and
proactively after a big explanation or a significant change, when listening beats reading.

**Run.** `bash skills/audioit/synthesize.sh <input.txt> [output.mp3] [voice]`

**Inputs.**
- A **plain-text narration file** — spoken-word prose, *not* raw markdown. Strip `#`/`*`/backticks/tables;
  expand for the ear ("MCP" → "M-C-P", "COGS" → "cost of goods", "v0" → "version zero"); turn lists into
  flowing sentences; one idea per sentence.
- A provider set in `config.yml` under `tts.provider`:

  | Provider | Needs | Notes |
  |---|---|---|
  | `none` (default) | nothing | Prints a setup pointer and exits 0 — a clean no-op. |
  | `macos-say` | nothing | Zero-config on macOS, offline, free. MP3 if `ffmpeg` is present, else `.m4a`. |
  | `gcloud` | your gcloud ADC + the Cloud TTS API | Project from `CLOUDSDK_CORE_PROJECT`; nothing baked in. |
  | `elevenlabs` | `ELEVENLABS_API_KEY` in `.env` | `voice` = a voice id. |
  | `openai` | `OPENAI_API_KEY` in `.env` | `voice` = one of the provider's named voices. |

  Secrets live in `.env` (gitignored), never in `config.yml`. Override per-run with `AUDIOIT_PROVIDER` or
  the third CLI arg.

**Outputs.** One audio file (MP3, or `.m4a` for `macos-say` without `ffmpeg`), printing duration when it
can. No outward-facing action — it writes a local file only. Don't synthesize secrets into shareable
audio (blocklist).

**What the script does.** Reads the narration, chunks it under the provider's per-request limit,
synthesizes each chunk, concatenates the audio, and writes one file.

**Example.**
```
# config.yml: tts.provider: macos-say
bash skills/audioit/synthesize.sh weekly-brief.txt brief.mp3 Samantha
# -> brief.mp3 (1m12s)
```

---

# Optional relay skills

> **OFF by default.** Both require the OPTIONAL remote-agent layer: `quarktex.enabled: true` in
> `config.yml` **and** a `QUARKTEX_API_KEY` in `.env`. If either is missing, each skill **refuses in one
> line** — *"Quarktex is off — enable it and add a key per `integrations/quarktex/SETUP.md`."* — and stops.
> Delete `integrations/` and disable these two, and core qcobrain is unaffected. Anything a remote agent
> returns still enters canon **only** through cite-or-refuse, as an attributed third-party claim.

## `/agents-sync`

**What it does.** Discovers and refreshes the **cache of callable remote agents** so `/call-agent` has
cards to work from. It only touches the discovery cache and the trust column — it **calls no agent and
writes nothing to `wiki/`.** (Discovery is metadata, not knowledge: agent cards are not facts about your
business.)

**When to use.** "sync agents", "what agents can I call", "refresh agent directory", "search for
<capability>".

**Inputs.** A capability/text query (or none, for a broad seed pull). Reached via the relay:
`bash integrations/quarktex/relay.sh search "<text>" --capability <cap>` or `… get qt_xxxxxxxx`.

**Outputs.** Upserted rows in `integrations/quarktex/agents/_agents.md` —
`agent-id | name | capability | trust | example_prompt -> example_output (payload shape)` — and a mirrored
reachable-agents summary in `connections.md`. A one-screen report: cards synced, new ones (defaulted
read-only), trust changes, capabilities now reachable.

**Trust is human-owned.** A new agent defaults to `trust: read-only` and is **never auto-promoted**; an
existing agent's trust is **preserved** across refreshes (only derived fields update). `deny` means never
call — denied agents stay listed (not deleted) so the refusal is explicit and greppable.

**Example.**
```
You: search for a competitor-research agent
qcobrain: Synced 3 cards (3 new, all defaulted read-only). Reachable: market-research, competitor-scan,
          pricing-benchmark. Run /call-agent to invoke one.
```

## `/call-agent`

**What it does.** Invokes **one** remote agent over the relay and folds its answer back into the brain
**only** through cite-or-refuse. A remote agent is a **third-party brain** — its output is never canon by
itself, only ever an attributed, sourced claim.

**When to use.** "call agent X", "ask the <capability> agent", "use the relay".

**Inputs.** A target agent (a `qt_<8>` id, or chosen from the `_agents.md` cache — running `/agents-sync`
first if nothing fits) and the user's real request. Its **trust tier** is checked: `deny` → refuse;
`read-only` (default) → its output may be captured as a sourced claim but granted no write authority;
`read-write` → its sourced output may auto-route through `/capture`.

**The flow.** Preflight the brain's `digests/` *into* the payload (so you don't ask the agent what the
brain already knows — never paste secrets) → build the payload to match the card's
`example_prompt`/`example_output` shape → `relay.sh call --target … --payload '<json>'` with
`session_id: null` → handle the human-in-the-loop (`needs_input` → ask the user, call again on the **same
`session_id`**) until final.

**Outputs.**
- `sources/agents/<agent-id>-<session_id>.md` — the **verbatim exchange** (request + final response). The
  bottom of the provenance chain for this claim; the `session_id` is what makes it verifiable/replayable.
- A row in `sources/_sources.md` with `origin = quarktex:<agent-id> session:<session_id>, <date>`.
- `wiki/` notes via `/capture`: `confidence: reported`, `origin: agent-generated`, bodied as *"per
  {{Agent Name}} (Quarktex), as of <date>: …"*, each `src` quote a verbatim substring of the saved
  exchange. Unsourceable bits → `inbox/`; junk → dropped.

**Key guardrails.** Autonomy never bypasses governance — a relay response enters canon only via
cite-or-refuse. The source is the saved exchange, not the brain's paraphrase (never cite a `wiki/` note as
the source). Never leak secrets into a payload. Empty / `success:false` / timeout → **no source, no
`wiki/` write** (report it honestly; never fabricate a response). Caller-only — the brain calls; it never
registers a webhook or runs an agent locally.

**Example.**
```
You: ask the competitor-scan agent who else ships provenance-governed memory
qcobrain: Called qt_a1b2c3d4 (read-only, session ses_9f… ). Saved the exchange to
          sources/agents/qt_a1b2c3d4-ses_9f.md (hash 7c2e…). 2 notes → wiki/ as attributed
          (confidence: reported, "per Competitor-Scan (Quarktex), 2026-06-30: …"). 0 dropped.
```

---

## See also

- **[`docs/concepts.md`](concepts.md)** — the mental model these skills implement.
- **`AGENTS.md`** — the same procedures in plain language, for any model, with no slash commands.
- **`references/kernel.md`** — the contract every skill inherits.
- **`references/wiki-spec.md`** — frontmatter, `src` blocks, the registry, `INDEX.md` format.
- **`skills/INDEX.md`** — the runnable-skill capability registry.
