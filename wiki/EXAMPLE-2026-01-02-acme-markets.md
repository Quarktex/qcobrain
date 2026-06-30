---
id: EXAMPLE-2026-01-02-acme-markets
title: Acme Robotics sold the Acme Picker into 12 countries
type: fact
tags: [example, reference]
confidence: stated
status: superseded
origin: user-directed
pinned: false
created: 2026-01-02
source_verified_on: 2026-01-02
links: [EXAMPLE-2026-03-01-acme-markets]
superseded_by: EXAMPLE-2026-03-01-acme-markets
---

<!--
  WORKED EXAMPLE — the OLD half of a supersession pair. Facts change NON-DESTRUCTIVELY: when
  Acme's market count grew, this note was not edited or deleted. Its `status:` was set to
  `superseded` and `superseded_by:` points at the current note, so `/recall` follows the chain to
  truth while the older state stays auditable. The pair is listed in INDEX.md's SUPERSEDED block.
  Delete with the rest of the sample brain.
-->

As first captured, Acme distributed the Acme Picker to 12 countries. This is now **superseded** by
[[EXAMPLE-2026-03-01-acme-markets]] (15 countries) — kept here, not overwritten, so the older
state remains traceable.

```src
source: example-source-key
anchor: "## About Acme Robotics"
quote: "ships its flagship product, the Acme Picker, to warehouse operators in 12 countries"
hash: 600eacb3aaf5
captured_on: 2026-01-02
```
