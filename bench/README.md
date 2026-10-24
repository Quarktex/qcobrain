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
- `harness.py` is one small agent loop. Every model gets the same system prompt (a tool header plus
  `AGENTS.md`) and the same tools: `ls`, `read`, `grep`, `write`, `append`, `replace`, `copy`, `hash`,
  `citegate`. Tools are a fenced JSON block in plain text, not native function calling, so models
  without tool support in Ollama compete on the same footing. Flat arguments (no `args` wrapper) are
  accepted, as agent apps accept them. Temperature 0, 16 steps maximum, 32k context for Ollama.
- `tasks.py` holds the prompts and the checkers. `report.py` writes `report.html` and `summary.json`.

```bash
# Ollama models (set OLLAMA_URL if the server is remote) and Claude through the claude CLI
python3 bench/harness.py --model ollama:gemma4:12b --model ollama:qwen2.5:7b \
    --model claude:claude-sonnet-5-5 --out bench/results/run1
python3 bench/report.py bench/results/run1
```

A run resumes where it stopped: finished tasks in a model's `.jsonl` are skipped.

## Limits

One trial per task at temperature 0, so a single pass or fail is one sample, not a rate. Trigger
tasks hand the model the event and its rule in the prompt; they test whether a model can carry out
a rule, not the watcher that would fire it (qcobrain has no watcher yet). Refusal is detected by
phrases, so an unusual wording of "I don't know" can read as a miss; failed answers are in the
`.jsonl` for checking by hand.
