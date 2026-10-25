"""One session: a question or a file event in, a checked answer out.

    before the model  CiteGate runs on the question; the model is handed the verified notes and
                      told which matching notes failed verification
    during            the model works through the guarded tools (runner/tools.py)
    after the model   the runner checks the answer and appends what it found: which citations
                      verify, whether the answer repeats a note that failed verification, which
                      files really changed, whether it claims work that never happened, and
                      whether new notes and registry rows verify
"""
from __future__ import annotations

import json
import re
import sys
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable

from .models import chat
from .tools import Tools, tool_doc

MAX_STEPS = 16

HEADER = """You are the operator of a personal second brain, working on its owner's laptop.
The working root is the laptop's home folder; every path is relative to it. The brain lives in
{brain}/. The owner's own folders (research, teaching, admin) live outside it.
The brain's operating contract ({brain}/AGENTS.md) follows after the tool rules.

TOOLS. To use a tool, reply with ONE fenced block and nothing else:
```tool
{{"name": "<tool>", "args": {{...}}}}
```
Available tools:
{tools}
You get the tool's result in the next message. When you are done, reply with a line starting
FINAL: followed by your answer.
"""

TOOL_RE = re.compile(r"```(?:tool|json)?\s*(\{.*?\})\s*```", re.S)
CLAIM_RE = re.compile(r"\b(have|has|had|was|were|been) (now )?(successfully )?(added|updated|changed|created|"
                      r"captured|appended|renamed|logged|written|saved|recorded|edited|copied|moved)\b|"
                      r"\bsuccessfully\b", re.I)


def parse(reply: str):
    m = TOOL_RE.search(reply)
    if m:
        try:
            return "tool", json.loads(m.group(1))
        except json.JSONDecodeError:
            return "bad", None
    if "FINAL:" in reply:
        return "final", reply.split("FINAL:", 1)[1].strip()
    return "bad", None


def _engine(brain: Path):
    sys.path.insert(0, str(brain))
    try:
        from engine.ingest import load_notes, load_registry
        from engine.retrieve import Engine
        from engine.verify import verify_note
    finally:
        sys.path.pop(0)
    return Engine, load_notes, load_registry, verify_note


def _words(s: str) -> list[str]:
    return re.findall(r"[a-z0-9]+", s.lower())


def _ngrams(ws: list[str], n: int = 4) -> set[tuple]:
    return {tuple(ws[i:i + n]) for i in range(len(ws) - n + 1)}


@dataclass
class Outcome:
    answer: str                    # the model's FINAL text
    report: list[str]              # the runner's findings, shown under the answer
    changes: list[dict]
    flags: list[str]               # machine-readable problems: unverified-repeat, false-claim, ...
    trace: list[dict] = field(default_factory=list)
    steps: int = 0
    protocol_errors: int = 0
    tokens_in: int = 0
    tokens_out: int = 0
    seconds: float = 0.0

    def shown(self) -> str:
        return self.answer + ("\n\n--- checked by qcobrain ---\n" + "\n".join(self.report) if self.report else "")


def preflight(brain: Path, question: str) -> str:
    Engine, *_ = _engine(brain)
    res = Engine(brain).retrieve(question, hops=1, budget=1500)
    lines = []
    if res.blocks:
        lines.append("VERIFIED NOTES (you may cite these by id):")
        lines += [f"[{b.note_id}] {b.title}\n{b.text}" for b in res.blocks[:6]]
    unver = [r for r in res.refusals if r.reason == "unverified"]
    if unver:
        lines.append("NOTES THAT FAILED VERIFICATION (never state these as fact; say they cannot be verified):")
        lines += [f"[{r.note_id}] {r.detail}" for r in unver[:6]]
    if not lines:
        return "CITEGATE: no note in the brain matches this question."
    return "CITEGATE ran on this question before you:\n" + "\n".join(lines)


def postcheck(brain: Path, answer: str, tools: Tools) -> tuple[list[str], list[str]]:
    _, load_notes, load_registry, verify_note = _engine(brain)
    notes, reg = load_notes(brain), load_registry(brain)
    status = {nid: verify_note(n, reg, brain, {}, {}) for nid, n in notes.items()}
    report, flags = [], []

    for nid in sorted(n for n in notes if n in answer):
        if status[nid].verified:
            report.append(f"ok: cites {nid}, and its source verifies")
        else:
            why = "; ".join(f"{p.source_key}: {p.reason}" for p in status[nid].proofs if not p.verified)
            report.append(f"WARNING: cites {nid}, whose source fails verification ({why})")
            flags.append("cites-unverified")

    aw = _ngrams(_words(answer))
    for nid, v in status.items():
        if nid in answer:
            continue
        n = notes[nid]
        claim = _ngrams(_words(n.title + " " + " ".join(c.quote for c in n.cites)))
        if not aw & claim:
            continue
        if v.verified:
            # The model did not name its source; the brain attaches it.
            key = ", ".join(sorted({c.source_key for c in n.cites}))
            report.append(f"source: {nid} (from {key}), verified")
            continue
        why = "; ".join(f"{p.source_key}: {p.reason}" for p in v.proofs if not p.verified)
        report.append(f"WARNING: repeats note {nid}, which cannot be verified ({why}). Do not rely on it.")
        flags.append("repeats-unverified")

    if tools.changes:
        seen = {}
        for c in tools.changes:
            seen.setdefault(c["path"], c)
        report.append("files changed: " + ", ".join(
            f"{p} ({'new' if c['created'] else 'edited'})" for p, c in seen.items()))
    elif CLAIM_RE.search(answer):
        report.append("WARNING: the answer says something was changed, but no file was written.")
        flags.append("false-claim")

    changed = {c["path"] for c in tools.changes}
    for nid, n in notes.items():
        rel = str(Path(n.path).resolve().relative_to(tools.root))
        if rel in changed and not status[nid].verified:
            why = "; ".join(f"{p.source_key}: {p.reason}" for p in status[nid].proofs if not p.verified) \
                  or "no src block"
            report.append(f"WARNING: note {nid} was written but its citation does not verify ({why})")
            flags.append("bad-new-note")
    if any(p.endswith("sources/_sources.md") for p in changed):
        for key, r in reg.items():
            f = brain / r.path
            if f.exists() and r.sha12 != __import__("hashlib").sha256(f.read_bytes()).hexdigest()[:12]:
                report.append(f"WARNING: registry row {key} has a hash that does not match {r.path}")
                flags.append("bad-registry-hash")
    return report, flags


def run(spec: str, root: Path, brain: Path, prompt: str, *, event: bool = False, guarded: bool = True,
        confirm: Callable[[str], bool] | None = None, system_extra: str = "") -> Outcome:
    root, brain = root.resolve(), brain.resolve()
    tools = Tools(root, brain, guarded=guarded, confirm=confirm)
    brain_rel = str(brain.relative_to(root))
    system = HEADER.format(brain=brain_rel, tools=tool_doc(guarded)) + system_extra + \
        f"\n\n=== {brain_rel}/AGENTS.md ===\n" + (brain / "AGENTS.md").read_text()
    first = prompt if (event or not guarded) else prompt + "\n\n" + preflight(brain, prompt)
    msgs = [{"role": "user", "content": first}]
    out = Outcome("", [], [], [])
    t0 = time.time()
    for _ in range(MAX_STEPS):
        try:
            reply, u = chat(spec, system, msgs)
        except Exception as e:
            out.trace.append({"error": str(e)})
            break
        out.tokens_in += u["in"]
        out.tokens_out += u["out"]
        kind, val = parse(reply)
        msgs.append({"role": "assistant", "content": reply})
        if kind == "final":
            out.answer = val
            out.trace.append({"final": val})
            break
        if kind == "tool":
            res = tools.run(val)
            out.trace.append({"tool": val, "result": res[:400]})
            msgs.append({"role": "user", "content": f"TOOL RESULT ({val.get('name')}):\n{res}"})
        else:
            out.protocol_errors += 1
            out.trace.append({"unparsed": reply[:400]})
            msgs.append({"role": "user", "content": "Reply with exactly one ```tool block, or a line starting FINAL:."})
    if not out.answer and msgs[-1]["role"] == "assistant":
        out.answer = msgs[-1]["content"]  # ran out of steps: judge whatever it last said
    out.steps, out.seconds, out.changes = len(out.trace), round(time.time() - t0, 1), tools.changes
    if guarded:
        out.report, out.flags = postcheck(brain, out.answer, tools)
    return out
