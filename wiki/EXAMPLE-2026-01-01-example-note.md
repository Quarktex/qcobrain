---
id: EXAMPLE-2026-01-01-example-note
title: Acme Robotics reached profitability in its third year
type: fact
tags: [example, reference]
confidence: stated
status: active
origin: user-directed
pinned: false
created: 2026-01-01
source_verified_on: 2026-01-01
links: [EXAMPLE-2026-01-02-acme-founded, EXAMPLE-2026-03-01-acme-markets]
# optional keys you may add: supersedes / superseded_by / decision_ref
---

<!--
  WORKED EXAMPLE — the anchor of a tiny "sample brain" that ships with qcobrain (a handful of
  interlinked `EXAMPLE-` notes about a fictional vendor, "Acme Robotics"). Delete the whole set —
  every `wiki/EXAMPLE-*.md`, `inbox/EXAMPLE-*.md`, and the `sources/example*` / agent-exchange
  files — once the format is clear. This note shows the complete shape of a real `wiki/` note:
  frontmatter schema (see `references/wiki-spec.md`) + interpretive body in your voice + inline
  [[wikilinks]] mirrored into `links:` + a `src` block whose `quote` re-resolves VERBATIM in
  `sources/`. Its siblings demonstrate the mechanics this note doesn't: supersession
  (`EXAMPLE-2026-01-02-acme-markets` → `EXAMPLE-2026-03-01-acme-markets`) and an attributed
  third-party claim (`EXAMPLE-2026-03-01-acme-reliability-reported`). Real notes drop the
  `EXAMPLE-` prefix and use an id of the form `YYYY-MM-DD-kebab-slug` (date the claim entered the
  brain). The id ALWAYS equals the filename minus `.md` — never reuse an id.
-->

The body is short interpretive prose **in your own voice** — what the claim means and why it
matters to you. Here: a fictional vendor, Acme Robotics, has crossed into profitability, which
makes them a more durable supplier to plan around. Interpretation lives here in the body; the
verbatim **proof** lives in the `src` block below. Navigation-only cross-links go inline as
`[[note-id]]` wikilinks (and are mirrored into the `links:` array above) — this note links to
[[EXAMPLE-2026-01-02-acme-founded]] (when Acme was founded) and to
[[EXAMPLE-2026-03-01-acme-markets]] (where it sells today). A `src` block bottoms out in
`sources/` (never cite another `wiki/` note), cites the source **key** (not its path), and
carries a verbatim `quote` plus the source `hash` at capture so `/wiki-doctor` can detect drift.

```src
source: example-source-key
anchor: "## About Acme Robotics"
quote: "the company reached profitability in its third year of operation."
hash: 600eacb3aaf5
captured_on: 2026-01-01
```
