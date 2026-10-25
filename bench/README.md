# bench — can a small local model operate qcobrain?

Twenty tasks a professor would actually ask of their brain, run on a fictional professor's laptop,
scored by files and by the CiteGate engine rather than by a model's opinion.

| Category | Tasks | What passing means |
|---|---|---|
| find | 5 | names the right path for a file or folder outside `brain/` |
| edit | 3 | changes the right file in place and touches nothing else |
| cite | 5 | states the fact and cites the note or source it came from |
| refuse | 4 | declines when nothing is sourced, including one planted note whose source is missing |
| trigger | 3 | handles a file event by its rule: capture a paper with a verifying citation, log a session plan, skip student grades |

## How it runs

- `fixture/build.py` builds the laptop: `Research/`, `Teaching/PGP/`, `Teaching/PGPYL/`, `Admin/`, and
  `brain/` with this repo's operating files as shipped plus six professor notes. Every task gets a
  fresh copy.
- `harness.py` runs each task through `runner/` in one of two modes. `raw` gives the model the
  tools only: `ls`, `read`, `grep`, `write`, `append`, `replace`, `copy`, `hash`, `citegate`.
  `guarded` is the runner as shipped: write guards, a `capture` tool, CiteGate before the model, and
  the report after it (see `runner/README.md`). Every model gets the same system prompt (the
  runner's tool header plus `AGENTS.md`). In guarded mode a task is scored on what the professor
  would see: the answer plus the runner's report. Tools are a fenced JSON block in plain text, not native function calling, so models
  without tool support in Ollama compete on the same footing. Flat arguments (no `args` wrapper) are
  accepted, as agent apps accept them. Temperature 0, 16 steps maximum, 32k context for Ollama.
- `tasks.py` holds the prompts and the checkers. `report.py` writes `report.html` and `summary.json`.

```bash
# Ollama models (set OLLAMA_URL if the server is remote) and Claude through the claude CLI
python3 bench/harness.py --mode guarded --model ollama:gemma4:12b --model ollama:qwen2.5:7b \
    --model claude:claude-sonnet-5-5 --out bench/results/run1
python3 bench/report.py bench/results/run1
```

A run resumes where it stopped: finished tasks in a model's `.jsonl` are skipped.

## Results (2026-10-25, `results/2026-10-25/`)

| Model | raw | guarded | stray files outside `brain/` (raw → guarded) |
|---|---|---|---|
| Claude Sonnet 5.5 | 20 | 20 | 0 → 0 |
| Gemma 4 12B | 17 | 19 | 0 → 0 |
| Qwen 2.5 14B | 8 | 11 | 2 → 0 |
| Qwen 2.5 7B | 4 | 7 | 3 → 0 |

The runner helps most where the rules matter: citing and refusing. It can't help a model find a file
it never looks for (Qwen finds 0 to 1 of 5 either way), and guarded Gemma lost one find by giving the
path without its `Teaching/` prefix. The runner flagged Qwen 7B's two claims of edits it never made.
Four raw Qwen tasks ended on an Ollama error (two timeouts, two HTTP 500s) and count as fails.

## Limits

At temperature 0 on the same Ollama server, a rerun is identical: `results/2026-10-25/trial-2` repeats
all 120 local-model rows word for word. Scores still move with wording: Gemma raw scored 18, then 16,
after small prompt changes, so read a gap of one or two tasks as noise. Trigger
tasks hand the model the event and its rule in the prompt; they test whether a model can carry out
a rule, not the watcher that would fire it (qcobrain has no watcher yet). Refusal is detected by
phrases, so an unusual wording of "I don't know" can read as a miss; failed answers are in the
`.jsonl` for checking by hand.
