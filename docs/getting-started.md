# Getting started with qcobrain

A hands-on, day-1 walkthrough. In about twenty minutes you'll clone qcobrain, open it in your IDE,
teach it who you are, capture your first real source, ask it a question and get a **cited** answer,
then watch the integrity check go green.

By the end you'll have felt the one idea that makes qcobrain different: **it never states a fact it
can't trace to a source.** Sourced facts compound; unsourced ones get refused at the gate.

**What you need**

- An agentic IDE — anything that can run skills/slash-commands against a folder. Claude Code gets the
  named slash commands out of the box (`/onboard`, `/capture`, …); any other model can perform the
  exact same steps by hand by reading [`AGENTS.md`](../AGENTS.md).
- `git` and a terminal.
- About 20 minutes and one or two things you've actually written (you'll paste them as voice samples).

> New to the project? Skim [`README.md`](../README.md) for the big picture and
> [`AGENTS.md`](../AGENTS.md) for the operating contract. This page is the do-it-with-me version.

---

## The fast way: the app

Since version 0.3 qcobrain also runs as a local app. If you just want to use it, this is the
quickest path, and you can come back to the IDE steps below any time.

1. **Start it.** `npx qcobrain` (Node.js 20.10 or newer), or download the zip and double-click
   `start.command` (macOS) or `start.bat` (Windows), or `git clone` and `npm start`. The app opens
   at `http://127.0.0.1:4747` and creates your brain at `~/qcobrain` (a git clone is its own
   brain).
2. **Connect a model.** Press **Connect a model** and pick one: your Claude account (through
   Claude Code), your ChatGPT account (through the Codex CLI, preview), a local model (Ollama or LM
   Studio), or an API key.
3. **Ask.** Try "What's in my brain?". The answer cites the sample `EXAMPLE-` notes, and
   **Checked by qcobrain** under it shows which citations verified.
4. **Save something real.** Tell it a decision in your own words and ask it to remember. It keeps
   your exact words as a source and writes a note that cites them.
5. **Automate.** Open **Automations**, press **New loop**, start from the daily brief template,
   and turn it on when you're happy with it. Add your Composio key on **Apps** to bring in Gmail,
   Slack, GitHub and the rest; anything that sends or changes something waits in the **Inbox**.

The rules every writer follows, and what updates may touch, are in
[UPDATING.md](../UPDATING.md). The rest of this page is the IDE path, which works with or without
the app.

---

## Step 0 — Clone and open it

```bash
git clone <your-qcobrain-remote> qcobrain
cd qcobrain
```

Then **open the folder in your IDE** and point your model at it. The first thing any model should do is
read [`AGENTS.md`](../AGENTS.md) — the model-agnostic entrypoint. It states the read order for every
session, the prime directive, and the procedures. In Claude Code this happens automatically via
[`CLAUDE.md`](../CLAUDE.md); on any other model, just tell it: *"Read AGENTS.md and follow it."*

Two one-time copies before your first run (both real files are gitignored, so your secrets never get
committed):

```bash
cp config.example.json config.json   # model/provider adapter, sync mode, optional relay creds
cp .env.example .env                  # secrets (you can leave it empty for now)
```

You do **not** need to touch [`config.yml`](../config.yml) — it ships tracked with safe defaults
(every optional feature off), so core qcobrain runs untouched.

**What you have now:** a clean brain. `wiki/` holds a small worked **sample brain** (a handful of
deletable `EXAMPLE-` notes), `sources/` holds the examples they cite, `inbox/` holds one quarantined
draft, and everything else is a template waiting for you.

---

## Step 1 — Run `/onboard` (teach it who you are)

In your IDE, run:

```
/onboard
```

This is a short interview — a hard cap of seven questions, each answerable in under a minute. It asks
who you are and what you sell, your priorities for the next 90 days, where revenue lands, where you
talk to people, where your docs live, and the one task that eats your week.

**One question has a hard rule.** When it asks for writing samples, **paste 1–2 things you've already
written** (an email, a post) — raw, unedited. Don't type fresh prose into the chat: anything you write
mid-conversation is already shaped by the conversation, so the voice sample would be contaminated. Open
your last email in another tab and paste it.

Prefer to type instead of talk? Open [`intake.md`](../intake.md), fill the seven answers directly, and
re-run `/onboard` — it reads that file. Either way works.

**What this step produces** (written in one batch at the end):

- [`context/about-you.md`](../context/about-you.md), [`context/about-business.md`](../context/about-business.md),
  [`context/priorities.md`](../context/priorities.md) — your plain-language summaries.
- [`context/state.md`](../context/state.md) — the **live snapshot** every future session reads first.
- [`references/voice.md`](../references/voice.md) — your writing register, captured verbatim from your samples.
- [`connections.md`](../connections.md) — the systems the brain may reach, each defaulting to the safe
  `read-only` trust tier.
- The four [`digests/`](../digests/) preflight files (product, goals, recent-decisions, user-profile).
- The `{{placeholders}}` in [`CLAUDE.md`](../CLAUDE.md), filled in.

> **Note on provenance:** `context/` and `digests/` hold *your own testimony about yourself* — they
> don't need citations. The cite-or-refuse gate kicks in the moment a fact gets promoted into `wiki/`
> (which is what `/capture` does next). Until then, `context/` is simply you telling the brain who you
> are.

**The wow moment.** When onboarding finishes, it suggests one prompt. Try it:

```
What should I focus on this week?
```

You'll get a short, prioritized answer in *your* writing voice, each point tied back to a 90-day
priority you just stated. That's your context working — nothing generic, all you.

`/onboard` is **idempotent**: edit `intake.md` and re-run it any time. It refreshes only what changed
and backs up the originals to `archives/` first.

---

## Step 2 — `/capture` your first source

Now the core loop: turning raw input into sourced knowledge. Run `/capture` and hand it something
worth keeping — a URL, an article, a transcript, a meeting note, or just a thought you typed.

```
/capture
We decided to price the Starter tier at $49 per month because that's the most a solo
operator will expense without manager approval.
```

Here's what happens under the hood — the **write side of cite-or-refuse**:

1. **It lands the raw input in `sources/`.** Your text is written verbatim to a new file like
   `sources/starter-pricing-2026-06-30.md` with a one-line header recording where it came from (here,
   `self`, dated). This file is the *bottom of the provenance chain* — the load-bearing copy.
2. **It hashes the source and registers it.** A `sha256[:12]` is computed and a row is added to
   [`sources/_sources.md`](../sources/_sources.md): `key → path → hash → origin → captured`. The hash
   is how the brain later detects if a source silently changed.
3. **It extracts atomic notes** — one claim per file — into `wiki/`. Compound ideas get split. For
   each claim it first greps [`INDEX.md`](../INDEX.md) to avoid creating a near-duplicate.
4. **Every claim gets a verbatim citation.** Each new `wiki/` note carries a fenced ` ```src ` block
   whose `quote` is an exact substring of the source file. Before saving, `/capture` greps the source
   to confirm the quote re-resolves. No verbatim quote → the claim goes to `inbox/` as
   `status: needs-source`, **never** into `wiki/`.

**What this step produces:** a real `sources/<key>.md` file, a registry row, and one or more
`wiki/<id>.md` notes — each with frontmatter (see [`references/wiki-spec.md`](../references/wiki-spec.md))
and a `src` block that points back to the exact words you captured. The index gets updated so the new
notes are findable.

A captured note looks like this (the body is *your* interpretation; the `src` block is the *proof*):

```markdown
---
id: 2026-06-30-starter-tier-pricing
title: Starter tier is priced at $49/mo to stay under solo-operator expense approval
type: decision
tags: [pricing, product]
confidence: stated
status: active
origin: user-directed
created: 2026-06-30
source_verified_on: 2026-06-30
links: []
---

We anchored Starter pricing to what a single operator can expense without escalating — the
deliberate ceiling that keeps the buy frictionless.

```src
source: starter-pricing-2026-06-30
anchor: "## Note"
quote: "the most a solo operator will expense without manager approval"
hash: <sha256[:12]>
captured_on: 2026-06-30
```
```

> **Tip:** once you've done this once and the note format makes sense, delete the shipped worked
> **sample brain** — every `wiki/EXAMPLE-*.md` and `inbox/EXAMPLE-*.md`, the `sources/example*.md` and
> `sources/agents/qt-example-*.md` files, and their rows in `sources/_sources.md` — then regenerate
> `INDEX.md` with `/wiki-doctor`. It exists only to show you the shape.

---

## Step 3 — `/recall` and get a cited answer

Now ask the brain what it knows. Run `/recall` (or just ask a question):

```
/recall What did we decide about Starter pricing?
```

The retrieval path is deliberate and greppable:

1. **Grep `INDEX.md`** — the `NOTES`, `ALIASES`, and `SUPERSEDED` sections — for keywords, to shortlist
   candidate note ids without reading every note.
2. **Read the shortlisted notes** and follow any `superseded_by` redirect to the current truth.
3. **Re-verify before trusting.** For each `src` block it's about to rely on, it resolves the source
   key to a path and confirms the quote *still* appears verbatim in that file. A quote that no longer
   resolves is flagged stale, not silently trusted.
4. **Answer in your voice, with the citation attached.** Every factual claim is followed by its source.

You'll get something like:

> Starter is set at **$49/mo**, chosen as the ceiling a solo operator can expense without manager
> sign-off — a deliberate move to keep the purchase frictionless.
> *(source: `starter-pricing-2026-06-30`, "the most a solo operator will expense without manager
> approval", captured 2026-06-30)*

**The part that matters most is what happens when it *doesn't* know.** Ask something you never
captured:

```
/recall What's our enterprise contract length?
```

qcobrain won't guess. It will say plainly that nothing sourced covers it, point you at the nearest
notes, and offer to `/capture` the answer. **A confident, unsourced answer is the single worst failure
mode this system can produce — so it is refused, not faked.** That refusal is the feature.

---

## Step 4 — Watch `/wiki-doctor` go green

Finally, run the integrity check:

```
/wiki-doctor
```

This is the standing guarantee that keeps provenance honest over time. It:

- **re-resolves every `src` quote** in `wiki/` against its source file, and recomputes every source
  hash to detect drift;
- **finds graph problems** — orphan notes, broken `[[wikilinks]]`, or any forbidden citation of one
  wiki note by another;
- **regenerates the derived files deterministically** — `INDEX.md` and the four `digests/`;
- **burns down the inbox** — flags any quarantined draft older than 14 days for resolution.

A healthy run prints a summary like:

```
# Wiki health — 2026-06-30
Notes: 1   Sources: 1   Inbox: 0 (oldest: —)
Stale citations: 0      Orphans: 0      Broken links: 0
Drifted sources: 0      Duplicates: 0
Top fixes: (none — brain is clean)
```

All zeros across stale / orphans / broken / drifted means your brain is internally consistent: every
claim still traces to its source. That's **green**. Run `/wiki-doctor` weekly (pair it with
`/curator`, the slow consolidation loop) and provenance stays a guarantee instead of a hope.

> **Important:** `/wiki-doctor` is read-only except for the derived files. If a quote has gone stale,
> it **fixes the note, never the source** — editing a source to make a quote re-resolve would destroy
> the very provenance the whole system depends on.

---

## You've done the full loop

In four steps you exercised everything that makes qcobrain a co-brain rather than a notes folder:

- **`/onboard`** taught it your context and your voice.
- **`/capture`** turned raw input into atomic, *sourced* knowledge.
- **`/recall`** answered from that knowledge — with citations, and an honest refusal when it couldn't.
- **`/wiki-doctor`** proved the whole graph still holds together.

**Now just use it for a week.** Bring real questions to `/recall`, capture real inputs with `/capture`,
log real decisions in [`decisions/log.md`](../decisions/log.md). At the end of each working session run
**`/review`** (the fast loop — it harvests new facts from the session through the same gate). Run
**`/wiki-doctor`** and **`/curator`** weekly. The brain compounds: every sourced fact makes the next
answer faster and more accurate.

**Where to go next**

- [`docs/index.md`](index.md) — the full table of contents for every doc.
- [`references/wiki-spec.md`](../references/wiki-spec.md) — the note schema in detail.
- [`references/kernel.md`](../references/kernel.md) — the full provenance contract.
- [`skills/INDEX.md`](../skills/INDEX.md) — every skill, and when to reach for it.

---

## Troubleshooting

**My slash commands aren't recognized.**
Named slash commands (`/onboard`, `/capture`, …) are an agentic-IDE convenience. If your tool doesn't
surface them, you lose *nothing* — open [`AGENTS.md`](../AGENTS.md) and run the same procedures by hand.
Every skill is just a shortcut for steps written out there in plain language.

**`/onboard` refuses my writing sample.**
That's by design — it caught you typing a sample fresh in the chat. Paste raw, unedited text you wrote
earlier (a real email or post) instead. This is the one rule the interview won't bend, because a
sample shaped by the current conversation is no longer a sample of *your* natural voice.

**`/capture` put my note in `inbox/` instead of `wiki/`.**
That means it couldn't find a verbatim quote in a source to back the claim — so it quarantined the
draft rather than smuggle an unsourced "fact" into canon. Open the draft in [`inbox/`](../inbox/), add
the source it needs (or `/capture` that source), and it graduates to `wiki/`. This is cite-or-refuse
working correctly, not a bug.

**`/recall` says it doesn't know something I'm sure I told it.**
Check that the fact was actually *captured*, not just mentioned in conversation. Talking to the brain
doesn't persist anything — only `/capture` writes to `sources/` + `wiki/`. Grep [`INDEX.md`](../INDEX.md)
for keywords; if there's no note, `/capture` it now.

**`/wiki-doctor` reports a stale citation.**
A quote no longer re-resolves in its source — usually because the source file was edited. **Fix the
note, never the source.** Update the note's quote to match the source's current wording (or supersede
the note if the underlying fact changed). Never edit the source to make an old quote re-appear.

**`/wiki-doctor` flags an orphan note.**
A note with no inbound or outbound links. Either link it to a related note with a `[[wikilink]]` (and
mirror that into the note's `links:` array), or let `/curator` consider it for merging. Orphans aren't
errors — just loose ends worth tidying.

**I edited `INDEX.md` or a file in `digests/` and my change vanished.**
Those are **derived** files — `/wiki-doctor` rebuilds them deterministically from `wiki/`, so manual
edits get overwritten. Change the underlying notes instead. (The one exception: the hand-curated
`ALIASES` block in `INDEX.md` is preserved across regeneration.)

**Do I need any external service or API key to do all this?**
No. Everything above is plain markdown + grep and needs zero external service. The optional relay layer
under `integrations/` is off by default — you can ignore it (or delete the folder) and core qcobrain
works exactly the same.
