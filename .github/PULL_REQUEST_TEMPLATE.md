<!--
Thanks for contributing to qcobrain — the co-brain that cites its sources.
Keep this PR focused. A reviewer should be able to hold the whole change in their head.
-->

## What this PR does

A short, plain description of the change and the problem it solves. Link any related issue with
`Closes #123`.

## Type of change

- [ ] Bug fix
- [ ] New skill (thinking `.claude/skills/` or runnable `skills/`)
- [ ] Substrate / governance change (`wiki/`, `inbox/`, `INDEX.md`, loops)
- [ ] Retrieval change (`INDEX.md` / `digests/`)
- [ ] OPTIONAL relay layer (`integrations/`)
- [ ] Docs only
- [ ] Other: `____`

## Governance checklist — cite-or-refuse

qcobrain's whole differentiator is that **every autonomous write passes cite-or-refuse**. These boxes
are not optional.

- [ ] **No unsourced claims added to `wiki/`.** Every new or edited `wiki/` note's `quote` re-resolves
      **verbatim** in a real `sources/` file.
- [ ] Any unsourced-but-useful material went to `inbox/` with `status: needs-source`, not into `wiki/`.
- [ ] New `wiki/`/`inbox/` notes carry the correct `origin:` (`user-directed` | `agent-generated`).
- [ ] No `user-directed` or `pinned: true` note was modified or archived by an automated path.
- [ ] If a source changed, affected `wiki/` quotes were re-resolved (no silent drift).
- [ ] Third-party / agent-returned facts are recorded as **attributed** claims, not as bare canon.

## Core-stays-free checklist

- [ ] The core still works with **zero external service** (no new required network calls or services).
- [ ] Any remote-agent / network behavior is behind the OPTIONAL relay gate (`quarktex.enabled`, off by
      default); deleting `integrations/` leaves the core unaffected.
- [ ] **No secrets committed** — no real `.env`, no relay credentials, no API keys.

## Quality checklist

- [ ] Model-agnostic: the change works from `AGENTS.md`, not just in one IDE or one model.
- [ ] `INDEX.md` / `digests/` regenerated if the substrate changed (or `/wiki-doctor` run).
- [ ] Docs updated (`README.md`, `AGENTS.md`, `references/`) if behavior changed.
- [ ] `CHANGELOG.md` updated under `[Unreleased]` for any user-visible change.
- [ ] No forbidden or borrowed brand names introduced; Quarktex is the only brand referenced.

## How this was verified

Describe what you ran or checked — a skill invocation, a grep over `INDEX.md`, a re-resolved citation,
etc.
