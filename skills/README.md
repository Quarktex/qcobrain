# skills/ — the co-brain's capabilities ⚙️ (WHEN YOU NEED TO DO SOMETHING, OR ARE STUCK, LOOK HERE FIRST)

`wiki/` is what the brain **knows**. `skills/` (plus `.claude/skills/`) is what the brain **can do**. They grow
together. Before doing a task by hand — or if you're blocked on *how* — scan the registry in `skills/INDEX.md`:
a capability may already exist.

## Two kinds of skill

qcobrain ships skills in two homes, by nature:

| Kind | Lives in | What it is | How you run it |
|---|---|---|---|
| **Thinking** | `.claude/skills/<name>/SKILL.md` | A reasoning workflow — no script. Pure procedure. | A Claude-Code slash command, e.g. `/capture`. Any model can also just follow the `SKILL.md` steps. |
| **Runnable** | `skills/<name>/` | A self-contained script (bash/python) any model or human can execute. | A shell command, e.g. `bash skills/audioit/synthesize.sh …` |

Both are catalogued in one place — **`skills/INDEX.md`** — so there's a single lookup whether you need to *think*
through something or *run* something.

## How to use a skill

Look it up in `skills/INDEX.md`. For a thinking skill, invoke the slash command (or open its `SKILL.md` and
follow the steps — they're plain grep/markdown and don't depend on Claude Code). For a runnable skill, read its
`run:` line and execute it; the scripts are parameterized and model-agnostic.

Every thinking skill inherits `references/kernel.md` (the cite-or-refuse contract) and reads
`references/wiki-spec.md` for the note schema. None of them restate the provenance rules — they follow them.

## The OPTIONAL Quarktex layer

Two skills — `call-agent` and `agents-sync` — are marked **OPTIONAL** and `requires: quarktex`. They do nothing
unless `quarktex.enabled: true` in `config.yml` (with an API key in `.env`); otherwise they refuse with a
one-line setup pointer. Core qcobrain has **zero** dependency on them — delete `integrations/quarktex/` and disable
the two skills and everything else still works.

## Adding a skill

1. **Thinking skill:** create `.claude/skills/<name>/SKILL.md` with frontmatter `name`, `description`,
   `requires` (`core` | `quarktex`), opening with the kernel-inheritance line. Don't restate provenance rules —
   link to `references/kernel.md` / `references/wiki-spec.md`.
2. **Runnable skill:** create `skills/<name>/` with a `SKILL.md` (frontmatter `name`, `when_to_use`, `run`,
   `needs`, `status`) plus a self-contained, parameterized entrypoint with a safe validation path.
3. **Register it** — add a row to `skills/INDEX.md` (copy `when_to_use` / `run` / `needs` from the frontmatter).
4. Prefer `/skillify` to do steps 1-3 with the provenance guard: it only codifies a behavior that traces to a
   real, un-invalidated event.
5. Per the update cadence (`AGENTS.md`), a new skill is a structural change — note it in `log/build-log.md`.

## Why this exists

So an agent that needs a capability **looks here instead of re-deriving it from scratch**. Capabilities accrete;
the co-brain gets more able over time. A future or local model that gets stuck has one place to ask "is there
already a tool for this?" — `skills/INDEX.md`.
