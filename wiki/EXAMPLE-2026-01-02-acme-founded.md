---
id: EXAMPLE-2026-01-02-acme-founded
title: Acme Robotics was founded in 2021
type: fact
tags: [example, reference]
confidence: stated
status: active
origin: user-directed
pinned: false
created: 2026-01-02
source_verified_on: 2026-01-02
links: [EXAMPLE-2026-01-01-example-note, EXAMPLE-2026-03-01-acme-markets]
# optional keys you may add: supersedes / superseded_by / decision_ref
---

<!--
  WORKED EXAMPLE (part of the sample brain) — delete with the rest once the format is clear.
  Shows the "one claim per file" rule: the founding year is its own atomic note, not crammed into
  another. It interlinks with its siblings via [[wikilinks]] mirrored into the `links:` array.
-->

A second atomic fact in the Acme thread, kept in its own note because **one claim per file**.
The founding year anchors how I read the rest: their profitability
[[EXAMPLE-2026-01-01-example-note]] landed "in the third year" (so ~2024), and their
[[EXAMPLE-2026-03-01-acme-markets]] expansion followed. The verbatim proof is the span below.

```src
source: example-source-key
anchor: "## About Acme Robotics"
quote: "Founded in 2021"
hash: 600eacb3aaf5
captured_on: 2026-01-02
```
