# `sources/onboarding/` — your intake answers (the founding capture)

When you run `/onboard`, your answers to the 7-question intake (`intake.md`) are saved here
**verbatim** as a source file (e.g. `intake-{{YYYY-MM-DD}}.md`) and registered in
`sources/_sources.md`. That makes the very first facts about you and your business — who you
are, what you sell, your priorities, your voice — provably sourced rather than asserted.

Everything `/onboard` scaffolds downstream (`context/about-you.md`, `context/about-business.md`,
`context/priorities.md`, `references/voice.md`, the `digests/`) cites this capture. So when a
later session asks "where did the brain learn this?", the chain bottoms out right here.

## Format

- One file per intake session: `intake-{{YYYY-MM-DD}}.md`.
- Store answers verbatim (lightly cleaned transcript is fine — keep the wording you can quote).
- Use clear `## headings` per question so `src` blocks can anchor to them.
- Register it: `| intake-{{YYYY-MM-DD}} | sources/onboarding/intake-{{YYYY-MM-DD}}.md | <hash> | self / {{you}}, {{date}} | {{date}} | {{date}} |`.

Ships empty (`.gitkeep` only) until you onboard.
