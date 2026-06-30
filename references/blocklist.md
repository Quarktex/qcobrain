# blocklist — the Do-NOT-capture list (anti-poison)

> Referenced by `references/kernel.md` and read by `/capture`, `/review`, and `/curator` before any write.
> A second brain is only as trustworthy as what it *refuses* to remember. Poisoned canon is worse than an
> empty one: a bad note gets re-cited, hardens into a self-justifying "fact", and quietly steers every future
> answer wrong. This list is the immune system.

---

## The rule

**When in doubt → `inbox/`, not `wiki/`.** `wiki/` is canon; everything in it will be trusted and re-cited.
If a piece of information would be embarrassing, misleading, or simply wrong to have an agent confidently repeat
six months from now, it does not belong in `wiki/`.

## Never persist to `wiki/`

1. **Transient / environment-specific errors.** "The build failed", "the API timed out", "port 8080 was in
   use." These are about a moment, not the world. They will be false by tomorrow and poisonous if re-cited.
2. **Negative tool-capability claims.** "X doesn't work", "the model can't do Y", "that API has no endpoint
   for Z." These are the most dangerous of all — they calcify into *self-cited refusals*, where the brain
   talks itself out of trying things that now work. Capabilities change monthly. Never canonize a "can't".
3. **One-off narrative chatter.** Pleasantries, meta-commentary about the conversation, "as I mentioned
   earlier", running status updates. Not knowledge — just transcript.
4. **Secrets, keys, credentials, PII not meant for canon.** API keys, tokens, passwords, private personal data.
   These belong in `.env` (gitignored) or nowhere — never in a tracked, greppable note.
5. **Speculation stated as fact.** "Competitors are probably about to launch X." If it's a guess, it is at most
   an `inbox/` draft with `confidence: inferred` and a note on what source would confirm it — never a bare
   `wiki/` fact.
6. **An agent's own unverified beliefs.** An agent's domain expertise is sourced to ITS references, not yours
   (the 3-brain rule in `references/kernel.md`). An agent "knowing" something does not make it a fact about
   your business.

## Goes to `inbox/` instead (quarantine, not canon)

Worth keeping but not yet sourced:

- A claim you believe is true but can't yet cite verbatim → `inbox/<slug>.md`, `status: needs-source`, plus a
  line naming the source that would confirm it.
- A synthesis or hunch that needs a second data point before it's trustworthy.
- A third-party assertion you haven't yet attributed to a dated, named source.

`/wiki-doctor` burns down `inbox/` entries older than 14 days: each one either earns a source (→ `wiki/`) or is
archived. The inbox is a quarantine with an exit gate, never a graveyard.

## Just drop it

If a candidate matches a "Never persist" rule above and has no path to becoming a sourced claim, do not write it
anywhere. Silence is a valid, often correct, outcome of capture.

## Quick test before any write

Ask, in order:

1. Does a **verbatim quote** for this resolve in `sources/`? → `wiki/`.
2. Is it worth keeping but **unsourced**? → `inbox/` with `needs-source`.
3. Does it match a **Never persist** rule above? → drop it.

If you cannot place a candidate in exactly one of these three buckets, it is not ready to be written.
