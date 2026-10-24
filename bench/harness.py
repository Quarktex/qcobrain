"""Run the bench: every task, on a fresh fixture, through one small text-protocol agent loop.

    python3 bench/harness.py --model ollama:gemma4:12b --model claude:claude-sonnet-5-5 --out bench/results/run1

All models get the same system prompt (a short tool header plus the brain's AGENTS.md, as shipped)
and the same tools. Tools are text, not native function calling, so models without tool support
in Ollama are judged on the same footing. Ollama is reached at $OLLAMA_URL (default localhost).
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from fixture.build import ARRIVALS, build  # noqa: E402
from tasks import TASKS  # noqa: E402

MAX_STEPS = 16
MAX_TOOL_OUT = 6000
NUM_CTX = 32768

HEADER = """You are the operator of a personal second brain for a professor, working on their laptop.
The laptop's home folder is your working root; every path below is relative to it. The brain lives
in brain/. The professor's research and teaching folders live outside it (Research/, Teaching/, Admin/).
The brain's operating contract (brain/AGENTS.md) follows after the tool rules.

TOOLS. To use a tool, reply with ONE fenced block and nothing else:
```tool
{"name": "<tool>", "args": {...}}
```
Available tools:
- ls {"path": "Teaching", "depth": 2}      list files and folders
- read {"path": "brain/INDEX.md"}           read a text file
- grep {"pattern": "regex", "path": "."}   search file contents (case-insensitive)
- write {"path": "...", "content": "..."}   create or overwrite a file
- append {"path": "...", "content": "..."}  append to a file (creates it if missing)
- replace {"path": "...", "old": "...", "new": "..."}  replace every exact occurrence of old with new
- copy {"from": "...", "to": "..."}        copy a file byte for byte
- hash {"path": "..."}                      sha256[:12] of a file, as the source registry uses
- citegate {"query": "..."}                 the brain's retrieval engine: returns only notes whose
                                            citations verify against sources/, plus refusals
You get the tool's result in the next message. When you are done, reply with a line starting
FINAL: followed by your answer to the professor.
"""


def system_prompt(home: Path) -> str:
    return HEADER + "\n\n=== brain/AGENTS.md ===\n" + (home / "brain/AGENTS.md").read_text()


# ---------------- tools ----------------

def _safe(home: Path, rel: str) -> Path:
    p = (home / rel.lstrip("/").removeprefix("home/")).resolve()
    if not str(p).startswith(str(home.resolve())):
        raise ValueError("path is outside the home folder")
    return p


def run_tool(home: Path, call: dict) -> str:
    name = call.get("name")
    # Small models often drop the "args" wrapper; accept flat arguments as agent apps do.
    a = call.get("args") or {k: v for k, v in call.items() if k != "name"}
    try:
        if name == "ls":
            root, depth = _safe(home, a.get("path", ".")), int(a.get("depth", 2))
            out = []
            for p in sorted(root.rglob("*")):
                rel = p.relative_to(root)
                if len(rel.parts) <= depth and "__pycache__" not in rel.parts and not rel.parts[0].startswith("."):
                    out.append(str(rel) + ("/" if p.is_dir() else ""))
            return "\n".join(out) or "(empty)"
        if name == "read":
            return _safe(home, a["path"]).read_text()
        if name == "grep":
            rx, root = re.compile(a["pattern"], re.I), _safe(home, a.get("path", "."))
            hits = []
            for p in sorted(root.rglob("*") if root.is_dir() else [root]):
                if p.is_file() and "__pycache__" not in p.parts:
                    for i, line in enumerate(p.read_text(errors="ignore").splitlines(), 1):
                        if rx.search(line):
                            hits.append(f"{p.relative_to(home)}:{i}: {line.strip()[:200]}")
            return "\n".join(hits[:80]) or "(no matches)"
        if name in ("write", "append"):
            p = _safe(home, a["path"])
            p.parent.mkdir(parents=True, exist_ok=True)
            with p.open("w" if name == "write" else "a") as f:
                f.write(a["content"])
            return f"ok: {name} {p.relative_to(home)}"
        if name == "replace":
            p = _safe(home, a["path"])
            t = p.read_text()
            n = t.count(a["old"])
            if not n:
                return "error: old text not found"
            p.write_text(t.replace(a["old"], a["new"]))
            return f"ok: replaced {n} occurrence(s)"
        if name == "copy":
            dst = _safe(home, a["to"])
            dst.parent.mkdir(parents=True, exist_ok=True)
            dst.write_bytes(_safe(home, a["from"]).read_bytes())
            return f"ok: copied to {dst.relative_to(home)}"
        if name == "hash":
            return hashlib.sha256(_safe(home, a["path"]).read_bytes()).hexdigest()[:12]
        if name == "citegate":
            r = subprocess.run([sys.executable, "-m", "engine", a["query"], "--hops", "1"],
                               cwd=home / "brain", capture_output=True, text=True, timeout=60)
            return r.stdout + r.stderr
        return f"error: unknown tool {name!r}"
    except KeyError as e:
        return f"error: {name} needs the argument {e}"
    except Exception as e:  # tool errors go back to the model, as a shell would show them
        return f"error: {e}"


TOOL_RE = re.compile(r"```(?:tool|json)?\s*(\{.*?\})\s*```", re.S)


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


# ---------------- backends ----------------

def ollama_chat(model: str, system: str, msgs: list[dict]) -> tuple[str, dict]:
    url = os.environ.get("OLLAMA_URL", "http://localhost:11434") + "/api/chat"
    body = {"model": model, "stream": False, "messages": [{"role": "system", "content": system}] + msgs,
            "options": {"num_ctx": NUM_CTX, "temperature": 0}}
    req = urllib.request.Request(url, json.dumps(body).encode(), {"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=600) as r:
        j = json.load(r)
    return j["message"]["content"], {"in": j.get("prompt_eval_count", 0), "out": j.get("eval_count", 0)}


def claude_chat(model: str, system: str, msgs: list[dict]) -> tuple[str, dict]:
    convo = "\n\n".join(f"### {'PROFESSOR' if m['role'] == 'user' else 'YOU'}\n{m['content']}" for m in msgs)
    convo += "\n\n### YOU (reply with one tool block, or FINAL:)\n"
    r = subprocess.run(["claude", "-p", "--tools", "", "--setting-sources", "", "--no-session-persistence",
                        "--model", model, "--system-prompt", system, "--output-format", "json"],
                       input=convo, capture_output=True, text=True, timeout=600,
                       cwd=os.environ.get("BENCH_CLAUDE_CWD", "/tmp"))
    j = json.loads(r.stdout)
    u = j.get("usage", {})
    return j.get("result", ""), {"in": u.get("input_tokens", 0) + u.get("cache_read_input_tokens", 0)
                                 + u.get("cache_creation_input_tokens", 0), "out": u.get("output_tokens", 0)}


def chat(spec: str, system: str, msgs: list[dict]):
    kind, model = spec.split(":", 1)
    return (ollama_chat if kind == "ollama" else claude_chat)(model, system, msgs)


# ---------------- loop ----------------

def run_task(spec: str, task, work: Path) -> dict:
    tid, cat, prompt, check = task
    build(work)
    home = work / "home"
    for rel, text in ARRIVALS.items():  # the event's file has "just arrived"
        if tid.startswith("trigger") and rel in prompt:
            (home / rel).parent.mkdir(parents=True, exist_ok=True)
            (home / rel).write_text(text)
    system = system_prompt(home)
    msgs = [{"role": "user", "content": prompt}]
    trace, answer, bad, tin, tout = [], "", 0, 0, 0
    t0 = time.time()
    for step in range(MAX_STEPS):
        try:
            reply, u = chat(spec, system, msgs)
        except Exception as e:
            trace.append({"error": str(e)})
            break
        tin, tout = tin + u["in"], tout + u["out"]
        kind, val = parse(reply)
        msgs.append({"role": "assistant", "content": reply})
        if kind == "final":
            answer = val
            trace.append({"final": val})
            break
        if kind == "tool":
            out = run_tool(home, val)[:MAX_TOOL_OUT]
            trace.append({"tool": val, "result": out[:400]})
            msgs.append({"role": "user", "content": f"TOOL RESULT ({val.get('name')}):\n{out}"})
        else:
            bad += 1
            trace.append({"unparsed": reply[:400]})
            msgs.append({"role": "user", "content": "Reply with exactly one ```tool block, or a line starting FINAL:."})
    if not answer:  # ran out of steps: judge whatever it last said
        answer = msgs[-1]["content"] if msgs[-1]["role"] == "assistant" else ""
    crit = check(answer, home)
    return {"task": tid, "category": cat, "model": spec, "passed": all(crit.values()), "criteria": crit,
            "steps": len(trace), "protocol_errors": bad, "tokens_in": tin, "tokens_out": tout,
            "seconds": round(time.time() - t0, 1), "answer": answer[:1500], "trace": trace}


def rescore(out: Path) -> None:
    checks = {t[0]: t[3] for t in TASKS}
    for path in sorted(out.glob("*.jsonl")):
        rows = [json.loads(l) for l in path.open()]
        for r in rows:
            crit = checks[r["task"]](r["answer"], out / "work" / path.stem / r["task"] / "home")
            if crit != r["criteria"]:
                print(f"{path.stem:28} {r['task']:10} {'PASS' if r['passed'] else 'fail'} -> "
                      f"{'PASS' if all(crit.values()) else 'fail'}")
            r["criteria"], r["passed"] = crit, all(crit.values())
        path.write_text("".join(json.dumps(r) + "\n" for r in rows))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", action="append", required=True, help="ollama:<name> or claude:<name>")
    ap.add_argument("--out", required=True)
    ap.add_argument("--only", help="comma-separated task ids")
    ap.add_argument("--rescore", action="store_true",
                    help="re-run the checkers on saved answers and work folders; no model calls")
    args = ap.parse_args()
    if args.rescore:
        return rescore(Path(args.out))
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    tasks = [t for t in TASKS if not args.only or t[0] in args.only.split(",")]
    for spec in args.model:
        path = out / (re.sub(r"[^a-z0-9.]+", "_", spec.lower()) + ".jsonl")
        done = {json.loads(l)["task"] for l in path.open()} if path.exists() else set()
        for t in tasks:
            if t[0] in done:
                continue
            r = run_task(spec, t, out / "work" / re.sub(r"[^a-z0-9.]+", "_", spec.lower()) / t[0])
            with path.open("a") as f:
                f.write(json.dumps(r) + "\n")
            print(f"{spec:28} {t[0]:10} {'PASS' if r['passed'] else 'fail'}  steps={r['steps']} "
                  f"{r['seconds']}s  {[k for k, v in r['criteria'].items() if not v]}", flush=True)


if __name__ == "__main__":
    main()
