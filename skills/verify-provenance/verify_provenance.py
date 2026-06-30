#!/usr/bin/env python3
"""verify_provenance.py — the deterministic, model-free proof that qcobrain's provenance graph holds.

qcobrain's whole promise is cite-or-refuse: every claim in wiki/ must trace, VERBATIM, to a file in
sources/. /wiki-doctor describes this check, but a skeptic (or CI) needs to PROVE it without an LLM.
This script is that proof. No dependencies beyond the Python 3 standard library.

What it checks, per `wiki/<id>.md` note (skips README.md and non-notes):
  HARD (exit non-zero on any):
    1. every ```src``` block names a `source` key registered in sources/_sources.md
    2. the registered source file exists on disk
    3. the live source's sha256[:12] matches the hash recorded in sources/_sources.md (no drift)
    4. the block's `quote` re-resolves as a VERBATIM substring of the source (whitespace-normalized)
    5. a note (file with frontmatter `id:`) carries at least one ```src``` block
  SOFT (reported as warnings, do not fail the build):
    - the block `hash:` differs from the live source (note captured against an older source version)
    - the block `anchor:` heading is not found in the source
    - a `links:` / `superseded_by:` / `supersedes:` / inline [[wikilink]] target note does not exist
    - an active note nothing links to (orphan)

Usage:
    python3 skills/verify-provenance/verify_provenance.py [--root PATH] [--quiet]
Exit code: 0 = provenance graph is sound; 1 = at least one HARD failure.
"""
from __future__ import annotations

import argparse
import glob
import hashlib
import os
import re
import sys

WS = re.compile(r"\s+")
SRC_BLOCK = re.compile(r"```src\b(.*?)```", re.DOTALL)
WIKILINK = re.compile(r"\[\[([^\]|]+?)(?:\|[^\]]*)?\]\]")
HTML_COMMENT = re.compile(r"<!--.*?-->", re.DOTALL)
FENCED_CODE = re.compile(r"```.*?```", re.DOTALL)
INLINE_CODE = re.compile(r"`[^`]*`")


def norm(s: str) -> str:
    """Collapse every run of whitespace to a single space — the whitespace-normalized comparison."""
    return WS.sub(" ", s).strip()


def prose_only(text: str) -> str:
    """Strip HTML comments, fenced code, and inline code so only real prose remains.

    Real navigation links live in the prose body; tokens like `[[note-id]]` shown as inline-code
    examples, or [[wikilinks]] mentioned inside an HTML comment, are documentation, not edges.
    """
    text = HTML_COMMENT.sub(" ", text)
    text = FENCED_CODE.sub(" ", text)
    text = INLINE_CODE.sub(" ", text)
    return text


def sha12(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()[:12]


def strip_quotes(v: str) -> str:
    v = v.strip()
    if len(v) >= 2 and v[0] == v[-1] and v[0] in "\"'":
        return v[1:-1]
    return v


def parse_block(body: str) -> dict:
    """Parse a ```src``` block body into a field dict (split on the first colon per line)."""
    fields = {}
    for line in body.splitlines():
        line = line.strip()
        if not line or ":" not in line:
            continue
        key, _, val = line.partition(":")
        fields[key.strip()] = strip_quotes(val)
    return fields


def load_registry(root: str):
    """Parse sources/_sources.md into {source-key: {'path':..., 'hash':...}}."""
    reg = {}
    path = os.path.join(root, "sources", "_sources.md")
    if not os.path.isfile(path):
        return reg, [f"sources/_sources.md not found at {path}"]
    errors = []
    with open(path, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line.startswith("|"):
                continue
            cols = [c.strip() for c in line.strip("|").split("|")]
            if len(cols) < 3:
                continue
            key = cols[0]
            if key in ("source-key", "") or set(key) <= {"-", ":"}:
                continue  # header / separator row
            reg[key] = {"path": cols[1], "hash": cols[2]}
    return reg, errors


def front_id(text: str):
    """Return the frontmatter `id:` of a note, or None if the file is not a note."""
    if not text.startswith("---"):
        return None
    end = text.find("\n---", 3)
    if end == -1:
        return None
    fm = text[3:end]
    m = re.search(r"^id:\s*(.+)$", fm, re.MULTILINE)
    return m.group(1).strip() if m else None


def front_list(text: str, field: str):
    end = text.find("\n---", 3)
    fm = text[3:end] if end != -1 else ""
    m = re.search(r"^%s:\s*(.+)$" % re.escape(field), fm, re.MULTILINE)
    if not m:
        return []
    raw = m.group(1).strip()
    raw = raw.strip("[]")
    return [x.strip().strip("\"'") for x in raw.split(",") if x.strip()]


def main() -> int:
    ap = argparse.ArgumentParser(description="Verify qcobrain's provenance graph (cite-or-refuse).")
    here = os.path.dirname(os.path.abspath(__file__))
    ap.add_argument("--root", default=os.path.abspath(os.path.join(here, "..", "..")),
                    help="repo root (default: two levels above this script)")
    ap.add_argument("--quiet", action="store_true", help="only print the summary line and failures")
    args = ap.parse_args()
    root = args.root

    errors, warnings = [], []
    registry, reg_errs = load_registry(root)
    errors.extend(reg_errs)

    note_ids = set()
    linked_to = set()
    notes = []  # (id, path, text)

    for path in sorted(glob.glob(os.path.join(root, "wiki", "*.md"))):
        if os.path.basename(path) == "README.md":
            continue
        text = open(path, encoding="utf-8").read()
        nid = front_id(text)
        if nid is None:
            continue
        notes.append((nid, path, text))
        note_ids.add(nid)

    note_count = len(notes)
    block_count = 0
    active = superseded = 0

    for nid, path, text in notes:
        rel = os.path.relpath(path, root)
        status_m = re.search(r"^status:\s*(\S+)", text[3:text.find("\n---", 3)], re.MULTILINE)
        status = status_m.group(1) if status_m else "active"
        if status == "superseded":
            superseded += 1
        else:
            active += 1

        # link-graph (soft)
        for tgt in front_list(text, "links"):
            linked_to.add(tgt)
            if tgt not in note_ids:
                warnings.append(f"{rel}: links: target '{tgt}' has no matching note")
        for field in ("superseded_by", "supersedes"):
            for tgt in front_list(text, field):
                linked_to.add(tgt)
                if tgt not in note_ids:
                    errors.append(f"{rel}: {field}: '{tgt}' points at a non-existent note")
        for m in WIKILINK.finditer(prose_only(text)):
            tgt = m.group(1).strip()
            linked_to.add(tgt)
            if tgt not in note_ids:
                warnings.append(f"{rel}: inline [[{tgt}]] has no matching note")

        # provenance (hard)
        blocks = SRC_BLOCK.findall(text)
        if not blocks:
            errors.append(f"{rel}: NOTE WITH NO src BLOCK — a wiki/ note must cite a source (belongs in inbox/)")
            continue
        for body in blocks:
            block_count += 1
            f = parse_block(body)
            key, quote = f.get("source"), f.get("quote")
            if not key:
                errors.append(f"{rel}: a src block has no 'source' key")
                continue
            if key not in registry:
                errors.append(f"{rel}: src cites unregistered source key '{key}' (orphan citation)")
                continue
            spath = os.path.join(root, registry[key]["path"])
            if not os.path.isfile(spath):
                errors.append(f"{rel}: source '{key}' -> {registry[key]['path']} is missing on disk")
                continue
            live = sha12(spath)
            if live != registry[key]["hash"]:
                errors.append(f"{rel}: source '{key}' DRIFTED — live {live} != registry {registry[key]['hash']} "
                              f"(re-verify and update sources/_sources.md)")
            if f.get("hash") and f["hash"] != live:
                warnings.append(f"{rel}: src block hash {f['hash']} != live {live} for '{key}' "
                                f"(captured against an older source version)")
            if not quote:
                errors.append(f"{rel}: src block for '{key}' has no 'quote'")
                continue
            stext = open(spath, encoding="utf-8").read()
            if norm(quote) not in norm(stext):
                errors.append(f"{rel}: quote does NOT re-resolve in {registry[key]['path']}: \"{quote[:70]}...\"")
            anchor = f.get("anchor")
            if anchor and norm(anchor) not in norm(stext):
                warnings.append(f"{rel}: anchor '{anchor}' not found in {registry[key]['path']}")

    for nid, path, _ in notes:
        if nid not in linked_to:
            warnings.append(f"{os.path.relpath(path, root)}: orphan note (nothing links to '{nid}')")

    if not args.quiet:
        if warnings:
            print("WARNINGS (non-fatal):")
            for w in warnings:
                print(f"  ! {w}")
        if errors:
            print("FAILURES:")
            for e in errors:
                print(f"  x {e}")

    summary = (f"verify-provenance: {note_count} notes ({active} active / {superseded} superseded), "
               f"{block_count} src blocks, {len(registry)} sources | "
               f"{len(errors)} failures, {len(warnings)} warnings")
    print(summary)
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
