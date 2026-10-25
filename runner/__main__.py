"""qcobrain runner CLI.

    python3 -m runner ask "When are the capstone reports due?" --model ollama:gemma4:12b
    python3 -m runner ask "..." --root ~ --brain ~/brain --model claude:claude-sonnet-5-5

--root is the folder the model may work in (default: the brain's parent). New files outside the
brain need your yes at the prompt; pass --no-confirm to block them without asking.
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

from .session import run


def main() -> None:
    ap = argparse.ArgumentParser(prog="runner")
    sub = ap.add_subparsers(dest="cmd", required=True)
    a = sub.add_parser("ask", help="ask the brain, or ask it to do something")
    a.add_argument("prompt")
    a.add_argument("--model", default="ollama:gemma4:12b", help="ollama:<name> or claude:<name>")
    a.add_argument("--brain", default=".", help="path to the brain (default: current folder)")
    a.add_argument("--root", help="folder the model may work in (default: the brain's parent)")
    a.add_argument("--no-confirm", action="store_true", help="block new files outside the brain without asking")
    a.add_argument("--unguarded", action="store_true", help="turn guards and checks off (for comparison only)")
    args = ap.parse_args()

    brain = Path(args.brain).expanduser().resolve()
    root = Path(args.root).expanduser().resolve() if args.root else brain.parent

    def confirm(rel: str) -> bool:
        if args.no_confirm or not sys.stdin.isatty():
            return False
        return input(f"\nThe model wants to create a new file: {rel}\nAllow? [y/N] ").strip().lower() == "y"

    out = run(args.model, root, brain, args.prompt, guarded=not args.unguarded, confirm=confirm)
    print(out.shown())


main()
