# Wiki Spec — the qcobrain constitution

> Single source of truth for how this co-brain stores knowledge. The `/capture`, `/recall`, and
> `/wiki-doctor` skills read THIS file for the schema rather than duplicating it. Edit here; the skills follow.
> For the behavioral contract (cite-or-refuse, write-origin, the 3-brain rule) see `references/kernel.md`.
> For what must never be persisted see `references/blocklist.md`.

---

## The one rule

**Provenance or it doesn't exist.** No note enters `wiki/` unless every claim it makes is backed by a
`src` block whose `quote` re-resolves *verbatim* inside a file in `sources/`. If you can't cite it, the
note goes to `inbox/` as a draft — never to `wiki/`. **Never invent, guess, or paraphrase a source.**

A confident, unsourced claim is the single worst failure mode this system can produce. When in doubt,
quarantine in `inbox/` or refuse — never smuggle an unproven claim into `wiki/`.

## The three layers

| Folder | Holds | Rule |
|---|---|---|
| `sources/` | Raw captures — one file per real-world input (a video, an article, a research run, a meeting note, a thought you typed). The bottom of every provenance chain. | Verbatim. Never deleted. Every file is registered in `sources/_sources.md` with its origin URL/handle + hash. |
| `wiki/` | Atomic, interpreted, interlinked notes. One idea per file. `id = filename` (minus `.md`). | Every note cites `sources/` via `src` blocks. Body is your interpretation; the verbatim proof lives in the `src` block. |
| `inbox/` | Unsourced drafts and half-thoughts. A quarantine, not a graveyard. | Exit-gated: a draft leaves only by getting a source (→ `wiki/`) or being archived. `/wiki-doctor` flags anything older than 14 days. |

`INDEX.md` is the grep-native map over `wiki/` (derived — never hand-edited into staleness; `/wiki-doctor`
regenerates it). `sources/_sources.md` is the source-key → path + hash + origin registry. The `digests/` files
are derived previews regenerated from `context/`, `decisions/`, and `wiki/`.

## Provenance rules

1. **Bottoms out in `sources/`.** A `wiki/` note must NEVER cite another `wiki/` note as its source.
   `[[wikilinks]]` are for navigation only, never for provenance.
2. **Verbatim quote is the proof.** Each `src` block carries a `quote` that must appear, character-for-character
   (whitespace-normalized), in the resolved source file. If it doesn't re-resolve, the note is *stale*.
3. **Cite the key, not the path.** `src` blocks reference a stable `source` key. The key resolves to a path +
   hash in `sources/_sources.md`. Moving/renaming a source = a one-line edit there, not a wiki-wide rewrite.
4. **One claim, one `src` block.** A synthetic/analytical note may carry MANY `src` blocks (one verbatim span
   per sub-claim) plus `confidence: inferred` — so high-value synthesis is allowed, fully sourced.
5. **Interpreted facts only.** Cap quotes at ~300 chars (the shortest span that proves the claim). The body is
   yours; the raw dump stays in `sources/`. Never let a quote bloat into a transcript.
6. **Non-destructive updates.** Facts change. Don't delete — set the old note `status: superseded`,
   `superseded_by: <new-id>`, and add the new note. `/recall` always follows the chain to current truth.
7. **Third-party knowledge is an attributed claim.** A fact from another party (a vendor, a competitor, a
   research source) enters `wiki/` only as a sourced, attributed claim ("per {{Acme}}, as of {{date}}"), never
   restated as your own ground truth. See the 3-brain rule in `references/kernel.md`.

## Wiki note frontmatter

```yaml
---
id: 2026-06-23-example-claim           # stable handle = filename minus .md. date-prefix + kebab slug. Never reuse.
title: One declarative sentence stating the single claim this note makes
type: fact                             # fact | concept | decision | insight | person | playbook | reference
tags: [tag-a, tag-b]                   # controlled vocabulary; lowercase; reuse existing tags (grep INDEX.md first)
confidence: stated                     # stated (source asserts it) | inferred (you concluded it) | reported (3rd-hand)
status: active                         # active | superseded
origin: user-directed                  # user-directed | agent-generated  (write-origin flag — see kernel.md)
pinned: false                          # true = immune to all evolution loops
created: 2026-06-23
source_verified_on: 2026-06-23         # last date all src blocks re-resolved clean (/wiki-doctor updates this)
links: [related-note-id]               # mirror of inline [[wikilinks]] — greppable graph edges
# optional:
# supersedes: <old-id>
# superseded_by: <new-id>
# decision_ref: 2026-06-23             # for type:decision only — points to the decisions/log.md entry
---
```

Then: a short interpretive body in your voice (see `references/voice.md`), inline `[[wikilinks]]` to related
notes, and one or more `src` blocks. Mirror every inline `[[wikilink]]` into the `links:` array so the graph
is greppable.

**`origin` and `pinned` are governance fields.** `origin: agent-generated` notes are the only ones the
evolution loops (`/review`, `/curator`) may auto-manage. `origin: user-directed` and any `pinned: true` note is
immune — agents read them but never rewrite, merge, supersede, or archive them. The full rule lives in
`references/kernel.md`.

## The `src` block (the citation)

````
```src
source: example-source-key             # key in sources/_sources.md
anchor: "## Heading In The Source"      # heading in the source file — coarse self-healing locator
quote: "verbatim substring of the source file"   # ≤~300 chars; must re-resolve verbatim
hash: <sha256[:12] of source at capture>          # drift detection; compare to _sources.md
captured_on: 2026-06-23
```
````

`anchor` + `quote` are load-bearing (they survive edits elsewhere in the file). `hash` makes drift *detectable*
rather than assumed — compute it with `shasum -a 256 <file> | cut -c1-12`. Optional `lines: 12-15` may be added
as a convenience but is never the sole locator.

## `sources/_sources.md` registry format

The registry maps each source-key to its file, hash, and real-world origin. One row per source file.

```
# Sources registry — maps each source-key to its file, hash, and real-world origin.
| source-key | path | sha256[:12] | origin | captured | last_verified |
|---|---|---|---|---|---|
| example-source-key | sources/example.md | abc123def456 | https://origin/url | 2026-06-23 | 2026-06-23 |
```

- **Source keys** are kebab slugs, date-suffixed if they could collide (e.g. `karpathy-llm-os-2026-06-23`).
- **Self-originated thoughts** (something you typed, no external origin) use `origin: self / {{you}}, <date>`.
- **Type-folders are allowed** under `sources/` (`sources/youtube/`, `sources/meetings/`) — the `path` column
  records the real location; the key stays flat and stable.
- Renaming or moving a source file = edit the `path` cell here once; every `src` block that cites the key keeps
  resolving.

## `INDEX.md` format (derived — never hand-edit into staleness)

`/wiki-doctor` regenerates `INDEX.md` deterministically from `wiki/`. Sections, in order, each a fenced block:

- `## NOTES` — `id | type | tags | gloss | verified` (one row per active note; gloss ≤~90 chars).
- `## ALIASES` — `natural-language query -> note-id` (hand-curated, preserved across regen; append obvious ones).
- `## SUPERSEDED` — `old-id -> new-id`.
- `## HEALTH` — `notes: N (active/superseded) | sources: S | inbox: M | orphans: | stale: | broken-links: | last wiki-doctor: <date>`.

## Tag vocabulary (seed — grow deliberately)

Ships empty so it fits any person or business. Grow a *small, reused* vocabulary — fewer tags = better recall.
Suggested starters to adapt: `product`, `positioning`, `market`, `competitor`, `customer`, `team`,
`fundraising`, `gtm`, `decision`, `person`, `learning`, `playbook`. Before inventing a tag, grep `INDEX.md` for
an existing one.

## Anti-patterns (will rot the brain)

- A `wiki/` note with no `src` block → belongs in `inbox/`.
- A quote that doesn't re-resolve verbatim → stale; fix the note or demote it, don't ignore it.
- Citing a `wiki/` note as a source → circular; forbidden.
- Compound notes ("X and Y" in the title) → split into two atomic notes.
- Hand-editing `INDEX.md` or `digests/` → they're derived; let `/wiki-doctor` regenerate them.
- Raw transcripts pasted into `wiki/` → that's what `sources/` is for.
- An agent editing a `user-directed` or `pinned` note → governance violation; see `references/kernel.md`.
- Editing a source file to make a stale quote re-resolve → forbidden; fix the note, never the source.
