---
name: verify-provenance
when_to_use: Prove — without an LLM — that qcobrain's provenance graph holds. Triggers — "/verify-provenance", "verify provenance", "prove the citations", "does cite-or-refuse actually hold", before a release, in CI, or when a skeptic wants the flagship claim falsifiable. The deterministic counterpart to the model-driven /wiki-doctor integrity sweep.
run: python3 skills/verify-provenance/verify_provenance.py [--root PATH] [--quiet]
needs: python3 (standard library only — no packages, no network, no model). Reads wiki/ and sources/ only.
status: ready
---

# Skill: verify-provenance

The model-free proof of qcobrain's one promise: **every claim in `wiki/` re-resolves, verbatim, in
`sources/`.** `/wiki-doctor` describes this check as a reasoning workflow; this skill makes it a plain
script anyone — a contributor, CI, or a skeptic evaluating the repo — can run to PROVE the graph holds
with no LLM in the loop. If it exits `0`, cite-or-refuse is intact; if it exits non-zero, something
drifted and the message says exactly what.

## Run it

```bash
python3 skills/verify-provenance/verify_provenance.py          # full report
python3 skills/verify-provenance/verify_provenance.py --quiet  # summary + failures only (CI mode)
python3 skills/verify-provenance/verify_provenance.py --root .  # explicit repo root
```

It needs nothing but Python 3 (standard library) and reads only `wiki/` and `sources/`. No network, no
config, no API key, no model.

## What it checks

For every `wiki/<id>.md` note (it skips `README.md` and any file without a frontmatter `id:`):

**Hard checks — any failure exits non-zero:**

1. Every ` ```src ` block names a `source` key that is registered in `sources/_sources.md`.
2. The registered source file exists on disk.
3. The source's live `sha256[:12]` matches the hash recorded in `sources/_sources.md` (no silent drift).
4. The block's `quote` re-resolves as a **verbatim substring** of that source (whitespace-normalized).
5. A note carries **at least one** ` ```src ` block — a `wiki/` note with no citation belongs in `inbox/`.
6. Every `superseded_by:` / `supersedes:` target resolves to a real note.

**Soft checks — reported as warnings, never fail the build:**

- The block `hash:` differs from the live source (note captured against an older source version — the
  quote still re-resolves, so it is informational).
- The block `anchor:` heading is not found in the source.
- A `links:` or inline `[[wikilink]]` target note does not exist; an active note nothing links to (orphan).

## How it relates to the other integrity tools

- **`/wiki-doctor`** is the broader, model-driven weekly sweep: it ALSO regenerates `INDEX.md` and
  `digests/` and burns down `inbox/`. This script does none of that — it only *verifies*, deterministically.
- **CI** (`.github/workflows/provenance.yml`) runs this on every pull request, so a citation can never
  silently drift on `main`.

It is read-only: it never edits a note or a source. When it reports drift, the fix is the same as ever —
**repair the note, never edit the source to match it** (`references/kernel.md`).

## Files

- `verify_provenance.py` — the runnable verifier (Python 3 stdlib only; `--root` / `--quiet` flags;
  exit `0` = sound, `1` = at least one hard failure).
