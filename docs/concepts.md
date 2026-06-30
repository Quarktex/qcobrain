# Concepts — the qcobrain mental model

> The single mental model behind qcobrain, written for both humans and the models that operate the
> brain. Read this once and the rest of the repo (`AGENTS.md`, `references/kernel.md`,
> `references/wiki-spec.md`, the skills) becomes obvious. For the procedural contract every skill obeys,
> see `references/kernel.md`; for the storage schema, `references/wiki-spec.md`; for the per-skill
> reference, [`docs/skills.md`](skills.md).

---

## The one idea

qcobrain is a **co-brain that cites its sources.** It is an external memory that holds the *sourced
truth* about you and your business so you — and any model you point at the repo — can think, decide, and
act with full context, faster and more accurately than from memory alone.

Everything else in this document is one rule and its consequences. The rule:

> **Provenance or silence.** Every factual claim must trace to a verbatim quote in a real source. If it
> can't be cited, qcobrain says so instead of guessing.

A confident, unsourced answer is the single **worst** failure mode a memory system can have — it is
plausible, it compounds, and it is wrong. qcobrain does not merely discourage it. It is **structurally
refused** at the moment of writing, by the same gate for a human typing a thought and for an autonomous
loop harvesting a session. Sourced facts accumulate and compound; hallucinations get refused at the
gate. That asymmetry — compounding truth, refused fiction — is the entire point.

qcobrain holds this together with three commitments that pull against each other and are kept in
balance:

| Commitment | What it means here |
|---|---|
| **Autonomy** | The brain updates itself — loops write to it on their own — *but only through* the cite-or-refuse gate. |
| **Governance** | Provenance is the contract: sourced → `wiki/`, unsourced → `inbox/`, junk → dropped. No exceptions for being a robot. |
| **A shared substrate** | One grep-native markdown brain that any model — and, optionally, other agents — can read and feed without it turning to mush. |

The rest of this file explains the machinery that makes those three coexist.

---

## The substrate — governed knowledge

The substrate is where knowledge lives. Think of it as the **body**: the standing structure everything
else acts on. It is plain markdown and a few conventions — no database, no server, no lock-in. Grep is
the query engine.

### The provenance chain: `sources/` → `wiki/` ← `inbox/`

Three folders form one chain, and the arrows are load-bearing:

| Folder | Holds | The rule |
|---|---|---|
| **`sources/`** | Raw captures — one file per real-world input (a transcript, an article, a research run, a meeting note, a thought you typed). The **bottom** of every provenance chain. | Verbatim. Never deleted. Every file is registered in `sources/_sources.md` with its origin + a `sha256[:12]` content hash. Type-folders allowed (`sources/youtube/`, `sources/meetings/`). |
| **`wiki/`** | Atomic, interpreted, interlinked notes. **One idea per file.** The `id` is the filename. | Every note cites `sources/` via `src` blocks. The body is your interpretation; the verbatim quote is the proof. |
| **`inbox/`** | Unsourced drafts and half-thoughts. A **quarantine, not a graveyard.** | A draft leaves only by getting a source (→ `wiki/`) or being archived. Nothing unsourced is ever smuggled into `wiki/`. |

Read the arrows as directions of flow: raw material lands in `sources/`, gets distilled into `wiki/`
notes that point back down to it, and anything not yet sourced is held in `inbox/` until it earns its
way across.

### A note proves itself: the `src` block

Provenance is not a vibe or a frontmatter tag — it is a **mechanical, re-runnable check.** Each `wiki/`
note carries one or more fenced `src` blocks, and each block holds a `quote` that must re-resolve
**character-for-character (whitespace-normalized)** inside the named source file:

````
```src
source: karpathy-llm-os-2026-06-23      # a key in sources/_sources.md
anchor: "## The OS Analogy"              # a coarse, self-healing locator
quote: "the LLM is the kernel process of a new operating system"   # ≤~300 chars, verbatim
hash: 4f9a1c2e8b07                       # sha256[:12] of the source at capture — makes drift detectable
captured_on: 2026-06-23
```
````

Two properties follow from this design:

- **Provenance bottoms out in `sources/`.** A `wiki/` note may never cite another `wiki/` note. The
  inline `[[wikilinks]]` between notes are for *navigation only* — never for proof. (Each `[[wikilink]]`
  is also mirrored into the frontmatter `links:` array so the graph is greppable.)
- **Drift is detectable, not assumed.** If someone edits a source, its hash changes and the quote may
  stop resolving. That note is now **stale** — and the integrity sweep finds it. The fix is always to
  fix the *note*, never to edit the source to match. Sources are ground truth; notes interpret them.

### Atomic notes compound; compound notes rot

One claim per file. A note titled "X and Y" gets split into two. Atomic notes can be linked, superseded,
merged, and re-verified independently; compound notes tangle and decay. A note that synthesizes across
several spans is allowed and encouraged — it just carries *multiple* `src` blocks (one verbatim span per
sub-claim) and `confidence: inferred`, so high-value synthesis stays fully sourced.

### Governance fields live in the note

Every note's frontmatter carries the controls the rest of the system reads (full schema in
`references/wiki-spec.md`):

- `origin: user-directed | agent-generated` — the **write-origin flag** (see below).
- `pinned: true | false` — `true` makes a note immune to every autonomous loop.
- `status: active | superseded` + `superseded_by:` — knowledge changes **non-destructively**: you never
  delete a fact, you supersede it and let retrieval follow the chain to current truth.
- `confidence: stated | inferred | reported` — whether the source asserts it directly, you concluded it,
  or a third party is being relayed.

### The rest of the substrate

- **`INDEX.md`** — the derived grep map over `wiki/` (`NOTES | ALIASES | SUPERSEDED | HEALTH`).
  Regenerated from the notes, never hand-edited into staleness.
- **`context/`** — human-written summaries (`about-you`, `about-business`, `priorities`) and
  **`state.md`**, the live "where things stand right now" snapshot. This is *your testimony about
  yourself*, kept deliberately separate from sourced `wiki/` canon — it needs no `src` blocks until one
  of its facts gets promoted into `wiki/`.
- **`digests/`** — four short derived preflight files (covered under [Retrieval](#retrieval--the-senses)).
- **`decisions/log.md`** — an append-only ledger: `date | decision | why`.
- **`archives/`** — where spent notes go. Nothing is ever destroyed; it is moved.

---

## Cite-or-refuse — the gate on every write

The substrate stays trustworthy because **nothing reaches it except through one gate.** Every write —
whether a human pastes a thought or an autonomous loop harvests a session — routes by provenance into
exactly one of three destinations:

1. **Sourced** — a verbatim quote resolves in `sources/` → write an atomic, cited note to **`wiki/`**.
2. **Unsourced but worth keeping** → write to **`inbox/`** with `status: needs-source` and a one-line
   note on *what source would confirm it.* Never smuggled into `wiki/`.
3. **Junk** → **dropped** per the blocklist. Never written anywhere.

This is the meaning of the word *autonomy never bypasses governance*: the gate does not get easier
because the writer is a machine. It is the **same** gate, applied identically, every time.

The consequence on the **read** side is the mirror image. When you ask qcobrain a question, it greps the
index, reads the candidate notes, **re-verifies each quote against its source**, and only then answers —
following every claim with its citation. If nothing is sourced, it says so plainly and offers to capture
the gap. It never fabricates an answer or a citation to fill the silence. An answer without a citation is
a bug, not a courtesy.

---

## The inbox gate — quarantine and the anti-poison rule

The `inbox/` is the pressure-release valve that makes "provenance or silence" livable. Real life
produces things worth keeping that aren't yet sourceable — a half-remembered figure, a claim you'll
confirm later, a draft thought. Refusing them outright would make the system hostile; smuggling them into
`wiki/` would poison it. So they go to `inbox/` with `status: needs-source`, tagged with what source
would confirm them.

The inbox is **exit-gated**: a draft leaves only by getting a source (promoted to `wiki/`) or by being
archived. The integrity sweep flags anything older than **14 days** so quarantine never silently becomes
a graveyard.

But not everything earns even the inbox. The **blocklist** (`references/blocklist.md`) is the anti-poison
rule — material that, if persisted, would later be *re-cited as if it were fact* and harden into a
self-justifying error. It is **dropped, never written**, not even to `inbox/`:

- transient or environment-specific errors;
- **negative tool-capability claims** ("X doesn't work") — these are the most insidious, because they
  calcify into self-cited refusals that stop the brain from ever retrying;
- one-off narrative chatter;
- secrets, keys, or PII not meant for canon;
- speculation stated as fact;
- an agent's own unverified beliefs.

The principle: a memory system's failures are *load-bearing*. A wrong fact you keep is worse than a true
fact you missed, because the wrong one compounds. The blocklist exists to keep that compounding from
ever starting.

---

## Write-origin and the immune set

For autonomy to be *safe*, the brain must know which notes a machine is allowed to touch. That is the
job of the **write-origin flag** on every note:

- `origin: user-directed` — you authored or explicitly directed it.
- `origin: agent-generated` — an autonomous loop created it on its own.

**The evolution loops may auto-manage only `agent-generated` notes.** Anything `user-directed`, and
anything `pinned: true`, is **immune** — loops may read it but never rewrite, merge, supersede, or
archive it. When the origin is ambiguous, the protective default applies: treat it as `user-directed`.

This single flag is what lets the brain edit itself without ever overwriting *you*. The machine works
only on what the machine made.

---

## The two loops — the metabolism

The substrate is the body; the loops are its **metabolism** — how the brain stays fresh without being
told to. There are two, deliberately running at different speeds, and both pass the *same* cite-or-refuse
gate:

| Loop | Cadence | What it does | Guardrails |
|---|---|---|---|
| **`review`** (fast) | per session, ~every N turns | Harvests new facts, decisions, and learnings from the session and routes each through cite-or-refuse — `wiki/` if sourced, `inbox/` if not, dropped if junk. | Proposes writes; never fabricates to fill a log. Big/identity-level claims are flagged for your approval, not auto-canonized. |
| **`curator`** (slow) | weekly | Consolidates: merges near-duplicates, supersedes stale notes, archives spent ones, regenerates `INDEX.md` + `digests/`, burns down old `inbox/` drafts. | Archive-only (never deletes); touches only `origin: agent-generated`; `pinned: true` is immune; never edits a source to match a note. |

Where the fast loop **adds**, the slow loop **consolidates.** Together they keep the brain growing and
keep it from bloating — new truth flows in continuously, and accumulated cruft gets folded down on a
schedule.

**There is no daemon in v1.** Both loops are skills you (or a scheduled job) invoke. They are documented
as cron-able later (`runtime/README.md`): wire them to a scheduler when you want them unattended; until
then they run on demand and behave identically. The autonomy is real, but it is *governed* and *opt-in* —
boring on purpose. (Deterministic beats clever; a workflow you can read and audit beats a magic agent
you can't.)

---

## The 3-brain separation — third-party claims

The hardest problem for a co-brain that many models (and, optionally, other agents) can feed is keeping
those inputs from *blurring into each other.* qcobrain solves it by treating provenance as an
**attribution layer** and keeping three kinds of knowledge strictly separate:

1. **An agent's own expertise.** A remote agent knowing *how to do X* sources to ITS references, not
   yours. Its competence is never, by itself, a fact about your business. It never pollutes your canon.
2. **Your co-brain.** Facts about *your* business and *your* decisions. Agents may write here **only**
   with provenance, and big claims need your approval before they become canon.
3. **A third-party brain.** Another party's knowledge enters your canon **only** as an *attributed,
   sourced claim* — framed in the body as "per {{Acme}}, as of {{date}}", set to `confidence: reported`,
   and cited to the source where they stated it. It is never restated as your own ground truth.

> Rule of thumb: **if you cannot tell which of the three a claim belongs to, it is not ready for
> `wiki/`.**

This is what lets *many brains feed one truth* without that truth becoming mush. Every input keeps its
label. You can always tell what *you* established, what you *inferred*, and what *someone else* asserted —
and you can trace every one of them back to a verbatim source.

---

## Retrieval — the senses

A brain that can't find what it knows is no better than one that knows nothing. Retrieval is qcobrain's
**senses**, and it is built so the brain *skips what it already knows* instead of re-deriving it every
session.

- **`INDEX.md` — the grep map.** Before reading any note body, you grep the index: the `NOTES` table for
  keywords, the `ALIASES` section for natural-language phrasing variants, and the `SUPERSEDED` redirects
  so you never cite a retired fact. Grep first, read second. It is the difference between scanning a map
  and reading every page.
- **`digests/` — preflight context.** Four short, derived files regenerated from `context/`,
  `decisions/`, and `wiki/`, each line ending in its provenance pointer `(→ note-id)`:
  - `product.md` — what the business is and does;
  - `goals.md` — the active priorities;
  - `recent-decisions.md` — the last ~10 logged decisions, newest first;
  - `user-profile.md` — who you are and how you sound.

  A session loads these *before* asking questions, so the brain doesn't ask what it already answers. They
  are derived previews — never hand-edited into staleness; the loops and the integrity sweep regenerate
  them from source.

Together the index and the digests are why a cold session orients in seconds: the read order in
`AGENTS.md` (`state.md` → `digests/` → `INDEX.md` → `wiki/`) walks from instant snapshot to full detail,
on demand.

---

## Capabilities — the hands

If the substrate is the body and retrieval the senses, **skills are the hands** — the ways the brain
acts. There are two kinds, and an optional third:

- **Thinking skills** (`.claude/skills/<name>/`) — reasoning workflows, no script. `capture`, `recall`,
  `wiki-doctor`, `review`, `curator`, `onboard`, `context-save`, `context-restore`, `skillify`, `learn`.
  In Claude Code they are slash commands; on any other model they are **procedures you run by hand** —
  every one is just a documented sequence of greps, reads, and writes.
- **Runnable skills** (`skills/<name>/`) — model-agnostic scripts registered in `skills/INDEX.md` (the
  capability registry: when you need to *do* something, look there first). `audioit` is the shipped
  example — narration text → spoken MP3 via a configurable TTS provider.
- **Optional relay skills** — `call-agent` and `agents-sync`, covered next; off by default.

Full per-skill reference — inputs, outputs, examples — is in [`docs/skills.md`](skills.md).

---

## The open core — and the optional relay

**The core needs zero external service.** Everything above this line works as plain markdown + grep with
no account, no key, no network. That is deliberate: the brain is yours, local, and complete on its own.

There is **one optional layer**: a remote-agent relay under `integrations/`, gated by a single switch
(`quarktex.enabled` in `config.yml`, **OFF by default**). When enabled, the brain can call remote agents
over a relay (Quarktex is the relay provider) to fetch answers it can't produce alone. Two skills
(`call-agent`, `agents-sync`) drive it, and reachable agents carry a **trust tier** — read-write /
read-only / deny — that you control; new agents default to read-only, and trust is never auto-raised.

The layer is genuinely optional in the strongest sense: **delete `integrations/`, disable those two
skills, and the rest of qcobrain works exactly the same.** And critically — anything a remote agent
returns is *not canon by itself.* It is a third-party brain (rule #3 above): its answer enters your canon
**only** through cite-or-refuse, sourced to a saved, replayable exchange and captured as an attributed
`confidence: reported` claim. The optional layer extends what the brain can reach; it never weakens the
gate.

---

## The metaphor, in one line

An optional way to hold the whole system in your head:

> The **substrate** is the body, the **loops** are the metabolism, **retrieval** is the senses, and
> **skills** are the hands — all governed by one nervous system: provenance or silence.

---

## How it fits together — a worked lifecycle

1. **`/onboard`** fills `context/` and the digests so the brain knows who you are. (One-time.)
2. You paste an article. **`/capture`** lands it verbatim in `sources/`, splits it into atomic claims,
   and writes each as a sourced `wiki/` note — anything unsourceable goes to `inbox/`, junk is dropped.
3. Mid-work, you ask a question. **`/recall`** greps `INDEX.md`, re-verifies the quotes, and answers
   with citations — or refuses honestly if nothing is sourced.
4. At session end, the **fast loop (`/review`)** harvests the session's new facts and decisions through
   the same gate, and logs the pass.
5. Weekly, **`/wiki-doctor`** re-resolves every quote and regenerates the derived files, and the **slow
   loop (`/curator`)** consolidates, supersedes, and archives — touching only what the machine authored,
   never your pinned or user-directed notes.

Each step is the *same* gate applied to a different moment. That is the whole design: one rule, enforced
everywhere, so truth compounds and fiction is refused.

---

## Where to go next

- **`AGENTS.md`** — the model-agnostic operating contract: read order, procedures, update cadence.
- **`references/kernel.md`** — the behavioral contract every skill inherits (the rules above, verbatim).
- **`references/wiki-spec.md`** — the storage schema: frontmatter, `src` blocks, the registry, `INDEX.md`.
- **`references/blocklist.md`** — the full do-not-capture list.
- **`ETHOS.md`** — the values block, injected everywhere.
- **[`docs/skills.md`](skills.md)** — the complete per-skill reference.
