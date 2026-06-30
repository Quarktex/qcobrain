# `wiki/` — your sourced co-brain

Atomic, interpreted, interlinked notes. **One idea per file.** This is the only place a fact
about you, your business, the market, or a past decision is allowed to live as canon — and a
note lands here ONLY if every claim it makes re-resolves verbatim in `sources/`. This is the
**WRITE** side of cite-or-refuse (full contract: `references/kernel.md`; schema:
`references/wiki-spec.md`).

## The one rule

**Provenance or it doesn't exist.** No note enters `wiki/` unless each claim is backed by a
`src` block whose `quote` appears, character-for-character, in a file under `sources/`. Can't
cite it? It goes to `inbox/` as a draft, never here. Never invent, guess, or paraphrase a
source.

## Conventions (authoritative copy in `references/wiki-spec.md`)

- **Filename = id**, `YYYY-MM-DD-kebab-slug.md` (the date the claim entered the brain). Stable,
  never reused. The id inside the frontmatter equals the filename minus `.md`.
- **Flat folder** — no subdirectories. Retrieval is grep over `INDEX.md`, not folder-walking.
- **Frontmatter** carries the write-origin flag (`origin: user-directed | agent-generated`) and
  `pinned`. Evolution loops (`/review`, `/curator`) may only touch `origin: agent-generated`
  notes; `user-directed` and `pinned: true` are immune.
- **`[[wikilinks]]`** are for navigation only — NEVER provenance. Mirror every inline wikilink
  into the `links:` array so the graph is greppable.
- **Non-destructive updates.** Facts change → set the old note `status: superseded` +
  `superseded_by: <new-id>` and add the new note. Never delete; archive to `archives/`.

## What ships here

A tiny worked **sample brain** (all `EXAMPLE-` prefixed, fictional "Acme Robotics", fully
deletable) so the distinctive mechanics are concrete on first browse:

- `EXAMPLE-2026-01-01-example-note.md` — the anchor note: full frontmatter + interpretive body +
  inline `[[wikilinks]]` mirrored into `links:` + a `src` block that re-resolves verbatim.
- `EXAMPLE-2026-01-02-acme-founded.md` — a second atomic fact, showing **one claim per file** and
  real interlinking.
- `EXAMPLE-2026-01-02-acme-markets.md` → `EXAMPLE-2026-03-01-acme-markets.md` — a
  **supersession pair** (`superseded_by` / `supersedes`): a fact that changed, kept
  non-destructively, listed in `INDEX.md`'s SUPERSEDED block.
- `EXAMPLE-2026-03-01-acme-reliability-reported.md` — an **attributed third-party claim** from a
  remote agent (`confidence: reported`, `origin: agent-generated`, "per … as of …").
- `.gitkeep` — keeps the folder under version control.

They cite `sources/example.md`, `sources/example-update.md`, and
`sources/agents/qt-example-2026-03-01-acme-reliability.md`. Read the set, then **delete it all**
(these notes, `inbox/EXAMPLE-*.md`, and those source files) once the shape is clear — your real
notes arrive via `/capture`. After any change here, regenerate `INDEX.md` and `digests/` with
`/wiki-doctor`.
