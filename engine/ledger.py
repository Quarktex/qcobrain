"""Tamper-evident ledger over the source registry — CiteGate pillar F.

A hash-chained journal of Merkle snapshots of every source file's full sha256.
`commit` appends the current state; `audit` proves the chain is intact and reports
exactly which sources changed since the last commit; `inclusion_proof` produces a
Merkle path so a single retrieval block can be checked against a committed root
without reading the whole registry.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import time
from pathlib import Path

from .ingest import load_registry

LEDGER = Path(__file__).resolve().parent.parent / "ledger.jsonl"


def _h(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()


def leaves(brain: Path) -> dict[str, str]:
    """source_key -> full sha256 of the source file, sorted by key."""
    out = {}
    for key, rec in sorted(load_registry(brain).items()):
        p = brain / rec.path
        out[key] = _h(p.read_bytes()) if p.exists() else "MISSING"
    return out


def merkle(hashes: list[str]) -> tuple[str, list[list[str]]]:
    """Return (root, levels). levels[0] is the leaf level."""
    if not hashes:
        return _h(b""), [[]]
    level = hashes[:]
    levels = [level]
    while len(level) > 1:
        if len(level) % 2:
            level = level + [level[-1]]
        level = [_h((level[i] + level[i + 1]).encode()) for i in range(0, len(level), 2)]
        levels.append(level)
    return level[0], levels


def commit(brain: Path) -> dict:
    lv = leaves(brain)
    root, _ = merkle(list(lv.values()))
    prev = "genesis"
    if LEDGER.exists():
        prev = json.loads(LEDGER.read_text().splitlines()[-1])["entry_hash"]
    entry = {
        "ts": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "merkle_root": root,
        "sources": lv,
        "prev": prev,
    }
    entry["entry_hash"] = _h(json.dumps(
        {k: entry[k] for k in ("ts", "merkle_root", "sources", "prev")},
        sort_keys=True).encode())
    with LEDGER.open("a") as f:
        f.write(json.dumps(entry) + "\n")
    return entry


def audit(brain: Path) -> dict:
    if not LEDGER.exists():
        return {"ok": False, "error": "no ledger — run commit first"}
    entries = [json.loads(l) for l in LEDGER.read_text().splitlines()]
    prev = "genesis"
    for i, e in enumerate(entries):
        expect = _h(json.dumps(
            {k: e[k] for k in ("ts", "merkle_root", "sources", "prev")},
            sort_keys=True).encode())
        if e["prev"] != prev or e["entry_hash"] != expect:
            return {"ok": False, "error": f"ledger chain broken at entry {i}"}
        prev = e["entry_hash"]
    last = entries[-1]
    now = leaves(brain)
    then = last["sources"]
    drifted = sorted(k for k in then.keys() & now.keys() if then[k] != now[k])
    return {
        "ok": not drifted and then.keys() == now.keys(),
        "chain": "intact",
        "entries": len(entries),
        "committed_root": last["merkle_root"],
        "drifted": drifted,
        "added": sorted(now.keys() - then.keys()),
        "removed": sorted(then.keys() - now.keys()),
    }


def inclusion_proof(brain: Path, source_key: str) -> dict | None:
    """Merkle path proving source_key's CURRENT hash is under the last committed root
    (or reporting the mismatch if it drifted)."""
    if not LEDGER.exists():
        return None
    last = json.loads(LEDGER.read_text().splitlines()[-1])
    keys = list(last["sources"].keys())
    if source_key not in keys:
        return None
    committed = list(last["sources"].values())
    root, levels = merkle(committed)
    i = keys.index(source_key)
    path = []
    for level in levels[:-1]:
        pad = level + [level[-1]] if len(level) % 2 else level
        sib = i + 1 if i % 2 == 0 else i - 1
        path.append({"side": "R" if i % 2 == 0 else "L", "hash": pad[sib]})
        i //= 2
    p = brain / load_registry(brain)[source_key].path
    current = _h(p.read_bytes()) if p.exists() else "MISSING"
    return {
        "root": root,
        "leaf_committed": last["sources"][source_key],
        "leaf_current": current,
        "match": current == last["sources"][source_key],
        "path": path,
    }


def verify_inclusion(leaf: str, path: list[dict], root: str) -> bool:
    h = leaf
    for step in path:
        h = _h((h + step["hash"]).encode() if step["side"] == "R"
               else (step["hash"] + h).encode())
    return h == root


if __name__ == "__main__":
    ap = argparse.ArgumentParser(prog="citegate.ledger")
    ap.add_argument("cmd", choices=["commit", "audit", "prove"])
    ap.add_argument("--brain", default=".")
    ap.add_argument("--source", help="source_key for prove")
    a = ap.parse_args()
    brain = Path(a.brain)
    if a.cmd == "commit":
        e = commit(brain)
        print(f"committed root {e['merkle_root'][:16]}… over {len(e['sources'])} sources "
              f"(entry {e['entry_hash'][:16]}…)")
    elif a.cmd == "audit":
        print(json.dumps(audit(brain), indent=2))
    else:
        pr = inclusion_proof(brain, a.source)
        print(json.dumps(pr, indent=2))
        if pr and pr["match"]:
            print("inclusion valid:", verify_inclusion(pr["leaf_current"], pr["path"], pr["root"]))
