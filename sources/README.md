# `sources/` — the bottom of every provenance chain

Raw captures, **one file per real-world input** (a URL, a YouTube transcript, an article, a
research run, a meeting note, a screenshot's text, or one of your own thoughts). Nothing in
your co-brain is true unless it traces back to a verbatim quote in a file here. This is the
floor the whole `cite-or-refuse` contract stands on (`references/kernel.md`).

## Rules

- **Verbatim.** Store inputs as captured. The interpretation happens in `wiki/`; the raw proof
  stays here.
- **Never deleted.** Sources are append-only. If a source is superseded, register the new one
  and leave the old; never edit a source to match a note — fix the note.
- **Registered.** Every file gets a row in `sources/_sources.md` mapping a stable `source-key`
  to its path, `sha256[:12]`, origin, and verification dates. `src` blocks cite the KEY, so
  moving a file is a one-line edit in the registry, not a wiki-wide rewrite.
- **Hash on capture.** `shasum -a 256 <file> | cut -c1-12` → put it in the registry and in the
  citing note's `src` block. `/wiki-doctor` recomputes it to detect drift.

## Layout

- `_sources.md` — the registry (read it first).
- `example.md` · `example-update.md` — the worked-example sources the sample-brain `EXAMPLE-`
  notes cite (the second one demonstrates supersession). Delete them (with the sample notes)
  after onboarding.
- **Type-folders** are encouraged once volume grows — keep like-with-like:
  - `sources/onboarding/` — your intake answers (the founding capture; see its README).
  - `sources/agents/` — outputs returned by remote agents, captured as attributed third-party
    sources (see its README). OPTIONAL — only used with the remote-agents integration layer
    under `integrations/`.
  - add your own, e.g. `sources/youtube/`, `sources/meetings/`, `sources/articles/`.

Type-folders are an organizing convenience only; the `source-key` (not the path) is what notes
cite, so you can reorganize freely by editing `_sources.md`.
