---
name: Feature request
about: Propose a new capability, skill, or governance improvement for qcobrain.
title: "[feat] "
labels: enhancement
assignees: ''
---

## The problem

What can't qcobrain do today, or what does it do awkwardly? Describe the gap, not just the solution.

## Proposed solution

What you'd like to see. Be concrete about where it would live:

- [ ] A new **thinking skill** (`.claude/skills/`)
- [ ] A new **runnable skill** (`skills/`)
- [ ] A change to the **substrate** (`sources/` → `wiki/` ← `inbox/`, `INDEX.md`, `digests/`,
      `decisions/`)
- [ ] A change to an **evolution loop** (fast `/review` or slow `/curator`)
- [ ] A change to **retrieval** (`INDEX.md` / preflight digests)
- [ ] Something in the **OPTIONAL relay layer** (`integrations/`)
- [ ] Docs (`AGENTS.md`, `README.md`, `references/`)

## How it respects cite-or-refuse

Every autonomous write in qcobrain must pass **cite-or-refuse**: a factual claim only enters `wiki/`
when a verbatim quote re-resolves in `sources/`. Explain how your proposal upholds this — or, if it
changes the governance model itself, argue why the new rule is at least as strong.

- Does it write to `wiki/`? If so, where does the source come from?
- Could it ever let an unsourced claim become canon? If so, how is that prevented?
- Does it stay model-agnostic (works from `AGENTS.md`, not Claude-only)?

## Keep the core free of dependencies

qcobrain's core needs **zero external service**. If your feature needs the network or a remote agent,
it belongs behind the OPTIONAL relay gate (`quarktex.enabled` in `config.yml`, off by default), so that
deleting `integrations/` still leaves the core fully working.

- [ ] My proposal keeps the core dependency-free (or is explicitly an opt-in relay feature).

## Alternatives considered

Other approaches you weighed, and why this one wins.

## Anything else

Mockups, links, prior art, or extra context.
