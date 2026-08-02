"""QcoBrain simulation on the new architecture: CiteGate retrieval -> Gemini composition.

The full loop the product promises: a question comes in, CiteGate returns only
provably-cited context blocks (or refusals), and the model composes an answer that
may ONLY use those blocks — with the block ids cited inline. If nothing verified
survives, the answer is a refusal, by construction, before any model is called.
"""
from __future__ import annotations

import json
import os
import subprocess
import urllib.request

from .retrieve import Engine, Result

MODEL = "gemini-2.5-flash"
ENDPOINT = ("https://us-central1-aiplatform.googleapis.com/v1beta1/projects/{p}"
            "/locations/us-central1/publishers/google/models/{m}:generateContent")

SYSTEM = """You are QcoBrain, a provenance-governed second brain. Answer the question using ONLY \
the verified context blocks below. Cite block ids inline like [block-id]. If the blocks do not \
contain the answer, say plainly that the brain has no sourced answer — never use outside \
knowledge, never guess. Declared gaps are a success state, not a failure."""


def _token() -> str:
    return subprocess.run(["gcloud", "auth", "print-access-token"],
                          capture_output=True, text=True, check=True).stdout.strip()


def compose(question: str, res: Result, project: str) -> str:
    if not res.blocks:
        reasons = "; ".join(f"{r.note_id} ({r.reason})" for r in res.refusals[:5]) or "no candidates"
        return ("REFUSED: no verified context survived the gate. "
                f"Nearest candidates: {reasons}. This gap is declared, not papered over.")
    ctx = "\n\n".join(f"[{b.note_id}]\n{b.text}" for b in res.blocks)
    body = {
        "systemInstruction": {"parts": [{"text": SYSTEM}]},
        "contents": [{"role": "user", "parts": [{"text":
            f"VERIFIED CONTEXT BLOCKS:\n\n{ctx}\n\nQUESTION: {question}"}]}],
        "generationConfig": {"temperature": 0.1, "maxOutputTokens": 2048},
    }
    req = urllib.request.Request(
        ENDPOINT.format(p=project, m=MODEL), data=json.dumps(body).encode(),
        headers={"Authorization": "Bearer " + _token(), "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=120) as r:
        out = json.load(r)
    return "".join(p.get("text", "")
                   for p in out["candidates"][0]["content"]["parts"])


def ask(engine: Engine, question: str, project: str, **kw) -> dict:
    res = engine.retrieve(question, **kw)
    answer = compose(question, res, project)
    return {
        "question": question,
        "answer": answer,
        "blocks_used": [b.note_id for b in res.blocks],
        "refusals": len(res.refusals),
        "ledger_root": res.ledger_root,
        "proofs": sum(len(b.proofs) for b in res.blocks),
    }


if __name__ == "__main__":
    import argparse
    ap = argparse.ArgumentParser(prog="citegate.answer",
                                 description="QcoBrain-on-CiteGate simulation")
    ap.add_argument("question")
    ap.add_argument("--brain", default=".")
    ap.add_argument("--project", default=os.environ.get("GOOGLE_CLOUD_PROJECT", ""))
    ap.add_argument("--trust", default="third-party")
    ap.add_argument("--budget", type=int, default=2000)
    a = ap.parse_args()
    out = ask(Engine(a.brain), a.question, a.project,
              trust_floor=a.trust, budget=a.budget)
    print(json.dumps(out, indent=2))
