"""Query -> BM25 seeds -> trust-pruned graph expansion -> verification gate -> token-budgeted
proof-carrying context blocks. Refusals are first-class output ("declared gap is a success state").
"""
from __future__ import annotations

import math
import re
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path

from . import graph as G
from .ingest import Note, load_notes, load_registry
from .ledger import LEDGER, leaves
from .verify import Verification, verify_note

TOKEN_RE = re.compile(r"[a-z0-9]+")


def _stem(t: str) -> str:
    for suf in ("ing", "edly", "ed", "ies", "es", "s"):
        if t.endswith(suf) and len(t) - len(suf) >= 3:
            t = t[: -len(suf)]
            break
    if t.endswith("e") and len(t) >= 4:
        t = t[:-1]
    return t


def toks(s: str) -> list[str]:
    return [_stem(t) for t in TOKEN_RE.findall(s.lower())]


def est_tokens(s: str) -> int:
    return max(1, len(s) // 4)


class BM25:
    def __init__(self, docs: dict[str, str], k1: float = 1.5, b: float = 0.75):
        self.k1, self.b = k1, b
        self.tf = {d: Counter(toks(t)) for d, t in docs.items()}
        self.dl = {d: sum(c.values()) for d, c in self.tf.items()}
        self.avgdl = sum(self.dl.values()) / max(1, len(self.dl))
        self.df: Counter = Counter()
        for c in self.tf.values():
            self.df.update(c.keys())
        self.n = len(docs)

    def score(self, q: str, d: str) -> float:
        s = 0.0
        for t in toks(q):
            if t not in self.tf[d]:
                continue
            idf = math.log(1 + (self.n - self.df[t] + 0.5) / (self.df[t] + 0.5))
            f = self.tf[d][t]
            s += idf * f * (self.k1 + 1) / (f + self.k1 * (1 - self.b + self.b * self.dl[d] / self.avgdl))
        return s


@dataclass
class Block:
    note_id: str
    title: str
    hop: int
    score: float
    tokens: int
    text: str
    proofs: list[dict]


@dataclass
class Refusal:
    note_id: str
    reason: str
    detail: str


@dataclass
class Result:
    query: str
    trust_floor: str
    budget: int
    spent: int
    ledger_root: str | None = None
    blocks: list[Block] = field(default_factory=list)
    refusals: list[Refusal] = field(default_factory=list)


class Engine:
    def __init__(self, brain: str | Path):
        self.brain = Path(brain)
        self.registry = load_registry(self.brain)
        self.notes = load_notes(self.brain)
        self.g = G.build(self.notes, self.registry)
        self.bm25 = BM25({nid: (n.title + "\n") * 2 + n.body for nid, n in self.notes.items()})
        self.committed: dict[str, str] = {}
        self.ledger_root: str | None = None
        if LEDGER.exists():
            import json
            last = json.loads(LEDGER.read_text().splitlines()[-1])
            self.committed, self.ledger_root = last["sources"], last["merkle_root"]
            self._current = leaves(self.brain)

    def retrieve(self, query: str, hops: int = 2, budget: int = 2000,
                 trust_floor: str = "third-party", seeds_k: int = 8) -> Result:
        ranked = sorted(self.notes, key=lambda d: -self.bm25.score(query, d))
        seeds = [d for d in ranked[:seeds_k] if self.bm25.score(query, d) > 0]
        candidates = G.expand(self.g, seeds, hops, trust_floor)
        res = Result(query, trust_floor, budget, 0, self.ledger_root)

        scored: list[tuple[float, str, int]] = []
        for nid, hop in candidates.items():
            note = self.notes[nid]
            if note.status != "active":
                res.refusals.append(Refusal(nid, "inactive", f"status={note.status}"))
                continue
            scored.append((self.bm25.score(query, nid) / (1 + hop), nid, hop))
        scored.sort(reverse=True)

        for score, nid, hop in scored:
            note = self.notes[nid]
            v: Verification = verify_note(note, self.registry, self.brain)
            if not v.verified:
                why = "; ".join(f"{p.source_key}:{p.reason}" for p in v.proofs if not p.verified) \
                      or "no-citations"
                res.refusals.append(Refusal(nid, "unverified", why))
                continue
            text = note.body.strip()
            cost = est_tokens(text)
            if res.spent + cost > budget:
                res.refusals.append(Refusal(nid, "budget", f"needs {cost}, {budget - res.spent} left"))
                continue
            res.spent += cost
            proofs = []
            for p in v.proofs:
                d = vars(p)
                if self.committed:
                    d["ledger_ok"] = (self.committed.get(p.source_key)
                                      == self._current.get(p.source_key))
                proofs.append(d)
            res.blocks.append(Block(nid, note.title, hop, round(score, 3), cost, text, proofs))
        return res
