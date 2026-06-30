---
id: EXAMPLE-2026-03-01-acme-markets
title: Acme Robotics ships the Acme Picker to 15 countries
type: fact
tags: [example, reference]
confidence: stated
status: active
origin: user-directed
pinned: false
created: 2026-03-01
source_verified_on: 2026-03-01
links: [EXAMPLE-2026-01-02-acme-markets, EXAMPLE-2026-01-02-acme-founded, EXAMPLE-2026-03-01-acme-reliability-reported]
supersedes: EXAMPLE-2026-01-02-acme-markets
---

<!--
  WORKED EXAMPLE — the CURRENT half of a supersession pair. It cites a NEWER source
  (`example-update-key`, a later capture) and carries `supersedes:` pointing back at the note it
  replaced. New fact = new note + new source; the old note is marked superseded, never edited away.
  Delete with the rest of the sample brain.
-->

The current market fact: Acme now reaches 15 countries, up from the
[[EXAMPLE-2026-01-02-acme-markets]] count of 12, and consistent with its
[[EXAMPLE-2026-01-02-acme-founded]] growth trajectory. Because this is its own note over a fresh
source, the supersession is auditable rather than a silent overwrite. Reliability context for that
scale is the third-party note [[EXAMPLE-2026-03-01-acme-reliability-reported]].

```src
source: example-update-key
anchor: "## Acme Robotics market expansion (2026 update)"
quote: "expanded distribution of the Acme Picker to warehouse operators in 15 countries"
hash: 3efdb75e674b
captured_on: 2026-03-01
```
