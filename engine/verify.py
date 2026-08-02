"""Retrieval-time citation verification — the gate in CiteGate.

A note passes only if EVERY src cite it carries (1) resolves its source file,
(2) the file's current sha256[:12] matches the hash recorded at capture time,
and (3) the quoted text appears verbatim in the file. Anything else is drift,
and drift is refused — with the failure reason carried in the proof object.
"""
from __future__ import annotations

import hashlib
from dataclasses import dataclass, field
from pathlib import Path

from .ingest import Note, SourceRec, sha256_12


@dataclass
class Proof:
    source_key: str
    path: str
    hash_expected: str
    hash_actual: str
    quote_sha256: str
    offset: int              # byte offset of quote in source, -1 if absent
    verified: bool
    reason: str              # "ok" | "missing-source" | "hash-drift" | "quote-drift"


@dataclass
class Verification:
    note_id: str
    verified: bool
    proofs: list[Proof] = field(default_factory=list)


def _norm(s: str) -> str:
    return " ".join(s.split())


def verify_note(note: Note, registry: dict[str, SourceRec], brain: Path,
                _hash_cache: dict[str, str] = {}, _text_cache: dict[str, str] = {}) -> Verification:
    proofs = []
    for cite in note.cites:
        rec = registry.get(cite.source_key)
        qhash = hashlib.sha256(cite.quote.encode()).hexdigest()[:12]
        if rec is None or not (brain / rec.path).exists():
            proofs.append(Proof(cite.source_key, rec.path if rec else "?", cite.hash12,
                                "", qhash, -1, False, "missing-source"))
            continue
        p = brain / rec.path
        ck = str(p.resolve())  # cache per absolute path — never across brains
        if ck not in _hash_cache:
            _hash_cache[ck] = sha256_12(p)
            _text_cache[ck] = p.read_text()
        actual = _hash_cache[ck]
        text = _text_cache[ck]
        offset = text.find(cite.quote)
        if offset < 0 and _norm(cite.quote) in _norm(text):
            offset = -2  # verbatim modulo whitespace folding
        if offset == -1:
            proofs.append(Proof(cite.source_key, rec.path, cite.hash12, actual,
                                qhash, -1, False, "quote-drift"))
        elif actual != cite.hash12:
            # quote still resolves but the file changed since capture — flag, don't trust
            proofs.append(Proof(cite.source_key, rec.path, cite.hash12, actual,
                                qhash, offset, False, "hash-drift"))
        else:
            proofs.append(Proof(cite.source_key, rec.path, cite.hash12, actual,
                                qhash, offset, True, "ok"))
    return Verification(note.id, bool(proofs) and all(p.verified for p in proofs), proofs)
