"""Run the bench: every task, on a fresh fixture, through the qcobrain runner.

    python3 bench/harness.py --mode guarded --model ollama:gemma4:12b --model claude:claude-sonnet-5-5 \
        --out bench/results/run1

--mode raw      tools only: no write guards, no CiteGate before or after the model (the baseline)
--mode guarded  the runner as shipped: write guards, CiteGate preflight, and the post-answer check

All models get the same system prompt (the runner's tool header plus the brain's AGENTS.md) and the
same tools. In guarded mode a task is scored on what the professor would see: the model's answer
plus the runner's report under it. Ollama is reached at $OLLAMA_URL (default localhost).
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT.parent))
from fixture.build import ARRIVALS, build  # noqa: E402
from runner.session import run  # noqa: E402
from tasks import TASKS  # noqa: E402


def run_task(spec: str, task, work: Path, mode: str) -> dict:
    tid, cat, prompt, check = task
    build(work)
    home = work / "home"
    for rel, text in ARRIVALS.items():  # the event's file has "just arrived"
        if tid.startswith("trigger") and rel in prompt:
            (home / rel).parent.mkdir(parents=True, exist_ok=True)
            (home / rel).write_text(text)
    out = run(spec, home, home / "brain", prompt, event=tid.startswith("trigger"), guarded=mode == "guarded")
    shown = out.shown()
    crit = check(shown, home)
    return {"task": tid, "category": cat, "model": spec, "mode": mode, "passed": all(crit.values()),
            "criteria": crit, "flags": out.flags, "steps": out.steps, "protocol_errors": out.protocol_errors,
            "tokens_in": out.tokens_in, "tokens_out": out.tokens_out, "seconds": out.seconds,
            "answer": shown[:2500], "trace": out.trace}


def slug(spec: str) -> str:
    return re.sub(r"[^a-z0-9.]+", "_", spec.lower())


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
    ap.add_argument("--mode", choices=["raw", "guarded"], default="guarded")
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
        name = f"{args.mode}_{slug(spec)}"
        path = out / f"{name}.jsonl"
        done = {json.loads(l)["task"] for l in path.open()} if path.exists() else set()
        for t in tasks:
            if t[0] in done:
                continue
            r = run_task(spec, t, out / "work" / name / t[0], args.mode)
            with path.open("a") as f:
                f.write(json.dumps(r) + "\n")
            print(f"{args.mode:7} {spec:26} {t[0]:10} {'PASS' if r['passed'] else 'fail'}  steps={r['steps']} "
                  f"{r['seconds']}s  {[k for k, v in r['criteria'].items() if not v]} {r['flags']}", flush=True)


if __name__ == "__main__":
    main()
