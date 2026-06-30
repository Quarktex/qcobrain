# `context/` — who you are, what you run, where you're headed, where things stand

Four human-readable orientation files. They are the fast briefing a new session (any model)
reads to get oriented before it touches the sourced `wiki/`. Think of `context/` as the
**summary layer** and `wiki/` as the **proof layer**: every load-bearing claim here should also
exist as a cited atomic note in `wiki/`, linked with `[[note-id]]`.

| File | What it holds | Refreshed |
|---|---|---|
| `about-you.md` | Who you are, background, voice register, constraints | `/onboard`, then on change |
| `about-business.md` | What your business does / sells, model, stage, market | `/onboard`, then on change |
| `priorities.md` | Current goals, ranked; the near-term spine | when priorities shift |
| `state.md` | LIVE snapshot — the instant-context "where things stand" file | **end of every state-changing session** |

## How these relate to the rest of the brain

- These ship as **templates full of `{{double-brace placeholders}}`**. `/onboard` interviews you
  (via `intake.md`) and fills them in — nothing is invented.
- `digests/` is **derived from these** (+ `decisions/log.md` + `wiki/`) by `/wiki-doctor`, so an
  agent can preflight what's already known without re-reading everything.
- `state.md` is the one you keep warm by hand: per the update cadence, refresh it at the END of
  any session that changed the business or the OS. The other three change only when the
  underlying facts do.

## Genericization note

qcobrain ships generic. These files address **you / your business** and use placeholders until
onboarding. Don't hardcode another person's facts here — your real, cited facts live in `wiki/`;
`context/` is the readable digest of them.
