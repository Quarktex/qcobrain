# INDEX — map of the wiki

**Derived state. `/wiki-doctor` regenerates this — do not hand-edit it into staleness.** This
file is the grep-native index over `wiki/`; it is rebuilt deterministically from the notes, so
any manual edit is overwritten on the next sweep (the one exception is the `ALIASES` block,
which is hand-curated and preserved across regen).

**Retrieval path (how `/recall` reads it):** grep this file → shortlist note ids → read
`wiki/<id>.md` → re-verify the `src` quotes against `sources/` → answer with citations. The
INDEX is a fast shortlist, never a source of truth: the proof always lives in the note's `src`
block and the `sources/` file it resolves to.

**Sections (always in this order), each a fenced block:**
- `## NOTES` — one row per **active** note: `id | type | tags | gloss | verified` (gloss ≤~90 chars).
- `## ALIASES` — `natural-language query -> note-id`. Hand-curated; preserved across regen;
  append obvious new phrasings so messy questions still resolve.
- `## SUPERSEDED` — `old-id -> new-id`, so `/recall` follows the chain to current truth.
- `## HEALTH` — one line of counts + the last `/wiki-doctor` date.

## NOTES
```
id | type | tags | gloss | verified
EXAMPLE-2026-01-01-example-note | fact | example,reference | Acme Robotics reached profitability in its third year — the anchor demo note | 2026-01-01
EXAMPLE-2026-01-02-acme-founded | fact | example,reference | Acme Robotics was founded in 2021 — atomic "one claim per file" example | 2026-01-02
EXAMPLE-2026-03-01-acme-markets | fact | example,reference | Acme ships the Acme Picker to 15 countries (supersedes the 12-country note) | 2026-03-01
EXAMPLE-2026-03-01-acme-reliability-reported | insight | example,reference | Per Market Insights agent (Quarktex): ~99.2% reported field uptime — attributed 3rd-party | 2026-03-01
```

## ALIASES
```
query -> note-id
example note / how does a wiki note look / show me the format -> EXAMPLE-2026-01-01-example-note
when was acme founded / acme founding year -> EXAMPLE-2026-01-02-acme-founded
where does acme sell / how many countries / acme markets -> EXAMPLE-2026-03-01-acme-markets
how does a fact change / supersession example -> EXAMPLE-2026-03-01-acme-markets
acme reliability / picker uptime / third-party claim example -> EXAMPLE-2026-03-01-acme-reliability-reported
```

## SUPERSEDED
```
old-id -> new-id
EXAMPLE-2026-01-02-acme-markets -> EXAMPLE-2026-03-01-acme-markets
```

## HEALTH
```
notes: 5 (4 active, 1 superseded) | sources: 3 | inbox: 1 | orphans: 0 | stale: 0 | broken-links: 0 | last wiki-doctor: never (template — run /wiki-doctor after onboarding)
```
