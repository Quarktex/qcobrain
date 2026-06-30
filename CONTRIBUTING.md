# Contributing to qcobrain

Thanks for helping build **the co-brain that cites its sources.** qcobrain is an open-source,
provenance-governed second brain you clone straight into your IDE: plain markdown + grep, no database, no
server, no lock-in. It is MIT-licensed (© 2026 Quarktex). Contributions are welcome — code, skills, docs,
and fixes — as long as they hold the one line that makes qcobrain different: **every autonomous write
passes cite-or-refuse.**

Before you open a PR, read [`AGENTS.md`](AGENTS.md) (the operating contract),
[`references/kernel.md`](references/kernel.md) (the cite-or-refuse rules verbatim), and
[`ETHOS.md`](ETHOS.md) (the values). They are short and they are the bar.

---

## Code of Conduct

This project is governed by the [Contributor Covenant Code of Conduct](CODE_OF_CONDUCT.md). By
participating, you are expected to uphold it. Report unacceptable behavior privately to
**security@quarktex.com** with the subject `qcobrain conduct`.

---

## What this repo is (and what it is not)

qcobrain is a **template you make your own** as much as it is software. Most of the directories below ship
as scaffolding (`{{placeholders}}`) that a user fills via `/onboard`. When you contribute, you are
improving the *machinery and the conventions* — the skills, the schema, the docs, the optional relay — not
seeding it with example personal knowledge. Keep your changes generic and reusable.

The core has **zero external dependencies**: no database, no server, no required API. Anything that needs a
remote service must live behind an opt-in gate (see the [agent layer](docs/agent-layer.md)) and must not
make the core depend on it.

---

## Repo layout

```
qcobrain/
├── AGENTS.md            # model-agnostic operating contract (read first)
├── CLAUDE.md            # Claude-Code slash-command specifics
├── README.md  ETHOS.md  LICENSE  CONTRIBUTING.md  SECURITY.md
├── config.yml           # brain-behavior knobs (TTS, the OPTIONAL relay gate) — tracked, safe defaults
├── config.example.json  # → config.json (gitignored): model/provider adapter + sync mode
├── .env.example         # → .env (gitignored): secrets only
├── intake.md  connections.md
├── context/             # about-you / about-business / priorities / state.md (live snapshot)
├── sources/  wiki/  inbox/      # the provenance chain: sources/ → wiki/ ← inbox/
├── INDEX.md             # derived grep map (NOTES | ALIASES | SUPERSEDED | HEALTH) — regenerated, not hand-edited
├── decisions/log.md  digests/   # decisions + derived preflight files
├── ARCHITECTURE.md      # the canonical design doc — how the four concerns fit together
├── references/          # the constitution: wiki-spec.md · kernel.md · blocklist.md · voice.md
├── runtime/             # the two evolution loops as docs + logs (no daemon in v1)
├── log/  archives/  learnings/  memory/
├── skills/  .claude/skills/     # runnable + thinking skills (catalogued in skills/INDEX.md)
├── docs/                # longer-form documentation (e.g. docs/agent-layer.md)
└── integrations/        # OPTIONAL relay layer — delete it and core is unaffected
```

Authoritative detail: [`AGENTS.md`](AGENTS.md) and [`references/wiki-spec.md`](references/wiki-spec.md).

---

## The provenance rules every contributor must honor

These are not style preferences. They are the product. A change that weakens any of them will be asked to
change, regardless of how useful it otherwise is.

1. **Cite-or-refuse on every write.** Every factual claim must trace to a `wiki/` note whose `src` block
   `quote` re-resolves **verbatim** in a `sources/` file. If a claim can't be sourced, it does not go into
   `wiki/`. Code, skills, and docs that write to the brain must route through this gate, never around it.
2. **Provenance lives only in `src` blocks.** Inline `[[wikilinks]]` and the frontmatter `links:` array are
   navigation only — never evidence. Don't introduce a mechanism that treats a link as a citation.
3. **Unsourced ≠ deleted — it's quarantined.** Anything worth keeping but not yet sourced goes to `inbox/`
   with `status: needs-source`, never smuggled into `wiki/`. Junk is dropped per
   [`references/blocklist.md`](references/blocklist.md).
4. **Honor the write-origin flag.** Every `wiki/` and `inbox/` note carries
   `origin: user-directed | agent-generated`. Automated loops (`/review`, `/curator`) may only touch
   `agent-generated` notes; `user-directed` and `pinned: true` notes are immune. Don't write a loop that
   edits what it didn't author.
5. **Archive, never delete.** Notes move to `archives/`; nothing is destroyed. Any consolidation or
   cleanup you add must archive, not `rm`.
6. **Never edit a source to match a note.** If a quote drifts, fix the *note*, never the *source*. The
   source is ground truth.
7. **Third-party knowledge enters only as an attributed claim.** Anything a remote agent (or any outside
   party) returns becomes canon only as *"per {{Name}}, as of <date>: …"* with a re-resolvable quote — see
   the [agent layer](docs/agent-layer.md) and the 3-brain separation in
   [`references/kernel.md`](references/kernel.md).
8. **`INDEX.md` and `digests/` are derived.** They are regenerated, never hand-edited into staleness. If
   your change affects them, regenerate them; don't patch them by hand.

When in doubt: a sourced "I don't know yet" beats a confident guess, every time.

---

## How to add a skill

qcobrain has two kinds of skill, by nature. Both are catalogued in one place —
[`skills/INDEX.md`](skills/INDEX.md). Conventions live in [`skills/README.md`](skills/README.md).

| Kind | Lives in | What it is | How it runs |
|---|---|---|---|
| **Thinking** | `.claude/skills/<name>/SKILL.md` | a reasoning workflow — no script, pure procedure | a slash command (e.g. `/capture`), or any model following the `SKILL.md` steps |
| **Runnable** | `skills/<name>/` | a self-contained, parameterized script (bash/python) | a shell command (e.g. `bash skills/audioit/synthesize.sh …`) |

**To add a thinking skill:**

1. Create `.claude/skills/<name>/SKILL.md` with frontmatter `name`, `description`, and `requires`
   (`core` | `quarktex`).
2. Open the body with the kernel-inheritance line. **Don't restate the provenance rules** — link to
   [`references/kernel.md`](references/kernel.md) and [`references/wiki-spec.md`](references/wiki-spec.md).
   Then write the step-by-step procedure in plain grep/markdown so any model can run it by hand.

**To add a runnable skill:**

1. Create `skills/<name>/` with a `SKILL.md` (frontmatter `name`, `when_to_use`, `run`, `needs`, `status`)
   plus a self-contained, parameterized entrypoint.
2. Make it model-agnostic and safe: no hard-wired provider, a `check`-style validation path that makes no
   network writes, and secrets read from `.env` (never committed). Follow the pattern in
   `skills/audioit/synthesize.sh` and `integrations/quarktex/relay.sh`.

**For either kind:**

3. **Register it** — add a row to [`skills/INDEX.md`](skills/INDEX.md) (copy `when_to_use` / `run` /
   `needs` from the frontmatter so the registry stays in sync).
4. If the capability is genuinely useful but tied to a real, repeated behavior, prefer `/skillify` to
   scaffold steps 1-3 with its provenance guard.
5. A new skill is a structural change — note it in `log/build-log.md` per the update cadence in
   [`AGENTS.md`](AGENTS.md).

**Optional-layer skills** (anything that touches the relay) must carry `requires: quarktex`, refuse with a
one-line setup pointer when `quarktex.enabled` is `false`, and never make core depend on them.

---

## Pull-request expectations

- **One change per PR.** Keep it focused and reviewable. A skill, a doc, a fix — not all three at once.
- **Hold the provenance line.** State in the PR description how your change keeps cite-or-refuse intact. If
  it writes to the brain, show the path through the gate.
- **Keep the core dependency-free.** Anything needing a remote service goes behind an opt-in gate. A
  `grep -ri quarktex` over the non-`integrations/` tree must stay empty.
- **Don't commit secrets or derived state.** `.env`, `config.json`, `.index/`, and the other entries in
  [`.gitignore`](.gitignore) stay untracked. If you touch config, update `.env.example` /
  `config.example.json` / `config.yml` (with safe, everything-off defaults), never a real one.
- **Update the docs you changed.** New skill → row in `skills/INDEX.md`. New behavior → mention in
  `README.md` / `AGENTS.md` if user-facing. Structural change → entry in `log/build-log.md`.
- **Match the voice.** Direct, concise, precise. These docs are read by both humans and AI agents — be
  self-contained and unambiguous.
- **Keep it original and unbranded.** qcobrain is a clean OSS project. Don't import another project's
  trademarked framework names or add "inspired-by / derived-from" credits; express ideas in qcobrain's own
  words. The only brands that belong here are **qcobrain** (the project) and **Quarktex** (the maintainer
  and the optional relay provider).
- **Security-relevant changes** (the relay, auth, secret handling, anything that reads `.env`) — read
  [`SECURITY.md`](SECURITY.md) first and flag it in the PR.

By contributing, you agree your contributions are licensed under the repository's [MIT License](LICENSE).

---

## Reporting bugs and proposing ideas

- **Bugs / feature ideas:** open a GitHub issue with steps to reproduce (for bugs) or the problem you're
  solving (for ideas). The most valuable bug reports are about the provenance machinery — a note that
  shouldn't have passed the gate, a quote that doesn't re-resolve, a loop touching what it shouldn't.
- **Security vulnerabilities:** do **not** open a public issue. Follow the private disclosure process in
  [`SECURITY.md`](SECURITY.md).
