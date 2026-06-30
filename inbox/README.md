# `inbox/` — quarantine for unsourced drafts (a holding pen, not a graveyard)

The middle lane of cite-or-refuse on WRITE. When something is **worth keeping but not yet
sourced**, it lands here — never smuggled into `wiki/`. (Full contract: `references/kernel.md`.)

A write routes three ways:
1. **Sourced** (verbatim quote resolves in `sources/`) → `wiki/`.
2. **Unsourced but worth keeping** → here, with `status: needs-source` and a note of *what
   source would confirm it*.
3. **Junk** → dropped per the Do-NOT-capture blocklist (`references/blocklist.md`). Never written.

## Exit-gated — this folder is allowed to exist ONLY because it empties

A draft leaves `inbox/` exactly two ways: it **gains a source** (→ promoted to `wiki/`) or it is
**archived** (→ `archives/`). `/wiki-doctor` flags anything older than **14 days** so the inbox
can never rot into a permanent dumping ground.

## Draft format

A loose markdown file with minimal frontmatter:

```yaml
---
status: needs-source
origin: user-directed        # or agent-generated
created: {{YYYY-MM-DD}}
needs: "what source would confirm this — a URL, a doc, a person to ask, a quote to find"
---
```

Then the half-thought in your own words. The moment you can cite it, run `/capture` to source
it and move it to `wiki/`.

Ships with one deletable worked example — `EXAMPLE-acme-pricing-rumor.md` (a `needs-source`
quarantined draft from the sample brain) — plus `.gitkeep`. Delete the example once the format is
clear; your real drafts land here as you work.
