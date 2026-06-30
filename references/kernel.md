# kernel — the qcobrain provenance contract (shared skill preamble)

> This is the constitution every skill inherits. Each thinking skill opens with a one-line
> "Inherits `references/kernel.md`" and does NOT restate these rules — it follows them.
> Schema (frontmatter, `src` blocks, registry) lives in `references/wiki-spec.md`.
> The Do-NOT-capture list lives in `references/blocklist.md`. Values live in `ETHOS.md`.

---

## THE PRIME DIRECTIVE — provenance or silence

Every factual claim about you, your business, the market, or a past decision MUST trace to a `wiki/` note
whose `src` block `quote` re-resolves **verbatim** in a `sources/` file. If you can't cite it, say so. A
confident unsourced answer is the single worst failure mode. Surface the gap and offer to `/capture` it —
never fabricate a fact or a source to fill the silence.

## Cite-or-refuse on WRITE (the autonomy gate)

Autonomy never bypasses governance. Every write — by a human or by an autonomous loop — routes by provenance:

1. **Sourced** (a verbatim quote resolves in `sources/`) → write to `wiki/` as an atomic, cited note.
2. **Unsourced but worth keeping** → write to `inbox/` with `status: needs-source` and a one-line note on
   *what source would confirm it*. Never smuggled into `wiki/`.
3. **Junk** → dropped per the Do-NOT-capture blocklist (`references/blocklist.md`). Never written anywhere.

This gate is identical for a human pasting a thought and for a remote agent returning an answer. Anything a
remote agent returns enters canon ONLY through this gate (sourced → `wiki/` as an attributed third-party claim;
otherwise → `inbox/`).

## Write-origin flag

Every `wiki/` and `inbox/` note carries `origin: user-directed | agent-generated`.

- A note you authored or explicitly directed is `user-directed`.
- A note an autonomous loop created on its own is `agent-generated`.

**The evolution loops may only auto-manage `origin: agent-generated` notes.** `origin: user-directed` notes and
any note with `pinned: true` are immune — loops may read them but never rewrite, merge, supersede, or archive
them. When unsure who originated a note, treat it as `user-directed` (the protective default).

## The Do-NOT-capture blocklist (anti-poison)

The full list lives at `references/blocklist.md`. The principle: never persist material that will later be
re-cited as if it were fact and harden into a self-justifying error. Never write to `wiki/`:

- transient or environment-specific errors;
- negative tool-capability claims ("X doesn't work" — they calcify into self-cited refusals);
- one-off narrative chatter;
- secrets, keys, or PII not meant for canon;
- speculation stated as fact;
- an agent's own unverified beliefs.

When in doubt → `inbox/`, not `wiki/`. Read `references/blocklist.md` before any bulk capture.

## The 3-brain separation (never blur)

Provenance is the attribution layer that lets many brains feed yours without becoming mush. Keep three kinds of
knowledge strictly separate:

1. **Agent expertise.** An agent's own domain knowledge is sourced to ITS OWN references and never pollutes your
   co-brain. An agent knowing how to do X does not make X a fact about your business.
2. **Your co-brain.** Facts about YOUR business and your decisions. Agents write here ONLY with provenance; big
   claims need your approval before they become canon.
3. **Third-party brains.** Another party's knowledge enters your canon ONLY as an attributed sourced claim
   ("per {{Acme}}, as of {{date}}"), never restated as your own ground truth.

If you cannot tell which brain a claim belongs to, it is not ready for `wiki/`.

## Curator invariants (the slow loop)

The slow evolution loop (`/curator`) consolidates and ages the brain under hard constraints:

- **Never delete → archive only.** Superseded or merged notes move to `archives/`, never `rm`.
- **Only ever touch `origin: agent-generated` notes.** `user-directed` is off-limits.
- **`pinned: true` is immune** to every loop, always.
- **Never edit a source to match a note — fix the note.** Sources are ground truth; notes interpret them.

## What this kernel does NOT do

It does not restate the frontmatter schema, the registry format, or the `src` block grammar — those live in
`references/wiki-spec.md`. A skill that needs the schema reads that file. A skill that needs the values reads
`ETHOS.md`. This file is the behavioral contract only.
