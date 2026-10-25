# runner — any model, same rules, enforced in code

The brain's rules (cite or refuse, never touch a source, don't make a mess of the owner's folders)
live in `AGENTS.md` as instructions. A strong model follows them; a small local model often does
not. The runner moves the rules that matter most out of the prompt and into the code between the
model and the files.

```bash
# Ollama (local) or Claude; --brain is the brain folder, --root what the model may work in
python3 -m runner ask "When are my capstone reports due?" --model ollama:gemma4:12b --brain ~/brain --root ~
```

## What it enforces

**Before the model answers.** CiteGate runs on the question. The model receives the notes whose
citations verify, and is told by name which matching notes failed verification.

**While it works** (`runner/tools.py`):

| Guard | Why |
|---|---|
| New files outside the brain need your yes | small models invent paths and create stray files |
| Overwriting a whole file requires reading it first | stops a blind rewrite from losing content |
| Captured sources never change; the registry only grows | the proof under every note stays intact |
| Opening a note whose citation fails shows a warning on top | a model reading notes directly still sees the failure |
| A note is verified the moment it's written | the model learns about a broken quote while it can still fix it |
| `capture` copies, hashes and registers a source in code | models mangle bytes when they retype files |

**After it answers**, the runner adds a short report under the answer:

- which cited notes verify, and which don't
- the source of any verified note the answer matches but didn't name (the brain cites for the model)
- a warning if the answer repeats a note that fails verification
- the files that really changed, and a warning if the answer claims work but nothing was written
- a warning if a new note or registry row doesn't verify

## What it can't do

It proves that a cited source exists, is unchanged, and contains the quote. It can't prove that the
model's wording means the same as the quote. And it can't make a model find a file it never looks
for; that's the folder map's job.

Measured effect: see `bench/README.md`.
