# build-log — how this brain got to here

> Per-session iteration history, **newest entry on top**. One entry per working session: what changed
> and why, so any new chat (any model) knows how the brain reached its current state. This is step 5 of
> the READ ORDER in `AGENTS.md`. Per the UPDATE CADENCE table there, append an entry after any session
> that changed the brain or the business.
>
> Entry format: `## YYYY-MM-DD — <one-line title>` then a few bullets (what changed · why · state · next).

## 2026-06-30 — scaffold initialized

- **What:** qcobrain v1 (full-kit-lean) scaffold stood up — the provenance-governed co-brain kit: the
  governed substrate (body), the two-speed evolution loops (metabolism), grep-native retrieval (senses),
  and the skills (hands), all original to qcobrain and MIT-licensed (© 2026 Quarktex). The core files, the
  `references/` constitution (`kernel.md`, `wiki-spec.md`, `blocklist.md`, `voice.md`), the two
  evolution loops as on-demand skills, and the OPTIONAL config-gated relay layer under `integrations/`
  are all in place.
- **Why:** to ship a clone-and-go second brain where every autonomous write passes cite-or-refuse —
  sourced facts compound, hallucinations get refused.
- **State:** templates carry `{{placeholders}}`; `wiki/`, `sources/`, `context/*`, and
  `decisions/log.md` ship empty. Nothing is canon yet. The OPTIONAL relay ships disabled
  (`quarktex.enabled: false` in `config.yml`).
- **Next:** run `/onboard` to fill `context/`, `references/voice.md`, `connections.md`, and the
  `digests/`; then use the brain for a week (`/capture`, `/recall`) before the first `/review`.
