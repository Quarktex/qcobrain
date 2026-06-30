---
name: Bug report
about: Something in qcobrain behaves incorrectly — a broken skill, a bad index, or a
  governance gap (e.g. an unsourced claim reached wiki/).
title: "[bug] "
labels: bug
assignees: ''
---

## What happened

A clear, concise description of the bug.

## Where it happened

Which part of the brain? Check all that apply:

- [ ] A skill (`.claude/skills/` or `skills/`) — name it: `____`
- [ ] The substrate (`sources/`, `wiki/`, `inbox/`, `INDEX.md`)
- [ ] An evolution loop (`/review` fast loop or `/curator` slow loop)
- [ ] Retrieval (`INDEX.md` / `digests/`)
- [ ] The OPTIONAL relay layer (`integrations/`) — only if `quarktex.enabled` is on
- [ ] Docs (`AGENTS.md`, `README.md`, etc.)

## Steps to reproduce

1. ...
2. ...
3. ...

## Expected behavior

What you expected qcobrain to do instead.

## Governance check (important)

qcobrain's core promise is **cite-or-refuse**. If this bug involves provenance, tell us which:

- [ ] An **unsourced** claim reached `wiki/` (it should have been refused or routed to `inbox/`).
- [ ] A `wiki/` note's `quote` **no longer re-resolves verbatim** in its `sources/` file (drift).
- [ ] A loop touched a `user-directed` or `pinned: true` note it should have left alone.
- [ ] qcobrain refused a claim that **was** properly sourced (a false refusal).
- [ ] Not a governance issue.

If you can, paste the offending note's front-matter (`origin`, `src` block) and the `sources/` key it
should resolve against.

## Environment

- Agent / model used (Claude, GPT, Gemini, local, other):
- IDE / runner:
- qcobrain version or commit:
- OS:

## Anything else

Logs, screenshots, or extra context. **Redact secrets** — never paste `.env` values or relay
credentials.
