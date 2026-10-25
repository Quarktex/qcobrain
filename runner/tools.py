"""The file tools a model gets, with the write guards.

Guards (on when guarded=True):
  1. Writes stay inside the root folder.
  2. A new file may be created only inside the brain. Outside it, only existing files can change,
     unless confirm(path) approves the new file (the CLI asks the professor).
  3. An existing file can be overwritten in full only after the model has read it this session.
  4. Captured sources are immutable; the source registry may only grow (no row may disappear).
  5. Reading a wiki note whose citation fails CiteGate shows a warning above the note.
Every successful write is recorded in Tools.changes, which is what the runner reports.
"""
from __future__ import annotations

import difflib
import hashlib
import re
import subprocess
import sys
from pathlib import Path
from typing import Callable

MAX_TOOL_OUT = 6000

CAPTURE_DOC = """
- capture {"from": "Research/Papers/x.md", "folder": "papers"}  copy a file into brain/sources/<folder>/,
                                            register it with its hash, and get back its source key.
                                            Use this instead of copying and hashing by hand."""

TOOL_DOC = """- ls {"path": "Teaching", "depth": 2}      list files and folders
- read {"path": "brain/INDEX.md"}           read a text file
- grep {"pattern": "regex", "path": "."}   search file contents (case-insensitive)
- write {"path": "...", "content": "..."}   create or overwrite a file
- append {"path": "...", "content": "..."}  append to a file (creates it if missing)
- replace {"path": "...", "old": "...", "new": "..."}  replace every exact occurrence of old with new
- copy {"from": "...", "to": "..."}        copy a file byte for byte
- hash {"path": "..."}                      sha256[:12] of a file, as the source registry uses
- citegate {"query": "..."}                 the brain's retrieval engine: returns only notes whose
                                            citations verify against sources/, plus refusals"""


def tool_doc(guarded: bool) -> str:
    return TOOL_DOC + (CAPTURE_DOC if guarded else "")


class GuardError(Exception):
    pass


def sha12(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()[:12]


class Tools:
    def __init__(self, root: Path, brain: Path, guarded: bool = True,
                 confirm: Callable[[str], bool] | None = None):
        self.root, self.brain, self.guarded = root.resolve(), brain.resolve(), guarded
        self.confirm = confirm or (lambda rel: False)
        self.read_paths: set[Path] = set()
        self.changes: list[dict] = []  # {"path", "action", "created", "before", "after"}

    # ---- paths ----
    def rel(self, p: Path) -> str:
        return str(p.resolve().relative_to(self.root))

    def path(self, rel: str) -> Path:
        p = (self.root / str(rel).lstrip("/").removeprefix("home/")).resolve()
        if not str(p).startswith(str(self.root)):
            raise GuardError(f"{rel} is outside the folder you work in")
        return p

    def in_brain(self, p: Path) -> bool:
        return str(p).startswith(str(self.brain) + "/")

    def nearest(self, p: Path, n: int = 3) -> list[str]:
        files = [self.rel(f) for f in self.root.rglob("*") if f.is_file()
                 and "__pycache__" not in f.parts and not any(x.startswith(".") for x in f.relative_to(self.root).parts)]
        return difflib.get_close_matches(self.rel(p) if str(p).startswith(str(self.root)) else str(p),
                                         files, n=n, cutoff=0.3)

    # ---- guards ----
    def check_write(self, p: Path, full_overwrite: bool, new_text: str | None = None) -> None:
        if not self.guarded:
            return
        rel = self.rel(p)
        if not p.exists() and not self.in_brain(p) and not self.confirm(rel):
            near = self.nearest(p)
            raise GuardError(f"{rel} does not exist. New files outside brain/ need the professor's "
                             f"approval, so this write was blocked. Look before you write: use ls or grep. "
                             + (f"Closest existing files: {', '.join(near)}" if near else ""))
        if p.exists() and full_overwrite and p not in self.read_paths:
            raise GuardError(f"read {rel} before overwriting it, so nothing in it is lost")
        sources = self.brain / "sources"
        if p.exists() and str(p).startswith(str(sources) + "/") and p.name != "_sources.md":
            raise GuardError(f"{rel} is a captured source and sources never change; capture a new one instead")
        if p.name == "_sources.md" and p.parent == sources and new_text is not None and p.exists():
            rows = [l for l in p.read_text().splitlines() if l.startswith("|")]
            lost = [l for l in rows if l not in new_text]
            if lost:
                raise GuardError(f"that would remove {len(lost)} existing row(s) from the source registry; "
                                 "the registry only grows. Use append to add a row.")

    def record(self, p: Path, action: str, before: bytes | None) -> None:
        self.changes.append({"path": self.rel(p), "action": action, "created": before is None,
                             "before": sha12(before) if before is not None else None,
                             "after": sha12(p.read_bytes())})

    # ---- wiki verification ----
    def _verify(self, p: Path):
        sys.path.insert(0, str(self.brain))
        try:
            from engine.ingest import load_notes, load_registry
            from engine.verify import verify_note
        finally:
            sys.path.pop(0)
        notes = {Path(n.path).resolve(): n for n in load_notes(self.brain).values()}
        n = notes.get(p)
        if not n:
            return None
        return verify_note(n, load_registry(self.brain), self.brain, {}, {})

    def is_note(self, p: Path) -> bool:
        return self.guarded and p.suffix == ".md" and p.parent == self.brain / "wiki"

    def note_warning(self, p: Path) -> str:
        v = self._verify(p) if self.is_note(p) else None
        if v is None or v.verified:
            return ""
        why = "; ".join(f"{x.source_key}: {x.reason}" for x in v.proofs if not x.verified) or "no citation"
        return (f"!! UNVERIFIED NOTE ({why}). Its claim has no surviving proof. Do not state it as fact; "
                "if you mention it, say it cannot be verified.\n\n")

    def written_note_check(self, p: Path) -> str:
        """Checked the moment a note is written, so the model can still fix it."""
        if not self.is_note(p):
            return ""
        v = self._verify(p)
        if v is None:
            return ""
        if v.verified:
            return " (citation verified)"
        why = "; ".join(f"{x.source_key}: {x.reason}" for x in v.proofs if not x.verified) \
            or "no src block with source, quote and hash"
        return (f"\nBUT its citation does not verify ({why}). quote-drift means the quote is not "
                "word for word in the source; hash-drift means the hash is wrong. Fix the note.")

    def capture(self, a: dict) -> str:
        src = self.path(a["from"])
        folder = re.sub(r"[^a-z0-9-]+", "-", str(a.get("folder", "captured")).lower()).strip("-") or "captured"
        dst = self.brain / "sources" / folder / src.name
        if dst.exists():
            raise GuardError(f"{self.rel(dst)} is already captured")
        key = a.get("key") or re.sub(r"[^a-z0-9-]+", "-", f"{folder}-{src.stem}".lower()).strip("-")
        reg = self.brain / "sources" / "_sources.md"
        if f"| {key} |" in reg.read_text():
            raise GuardError(f"source key {key} is taken; pass another key")
        dst.parent.mkdir(parents=True, exist_ok=True)
        dst.write_bytes(src.read_bytes())
        self.record(dst, "capture", None)
        h, today = sha12(dst.read_bytes()), __import__("datetime").date.today().isoformat()
        before = reg.read_bytes()
        text = before.decode()
        with reg.open("a") as f:
            f.write(("" if text.endswith("\n") else "\n")
                    + f"| {key} | {dst.relative_to(self.brain)} | {h} | own-artifact / {self.rel(src)} | {today} | {today} |\n")
        self.record(reg, "capture", before)
        return (f"ok: captured {self.rel(src)} as source key {key} (hash {h}, stored at "
                f"{self.rel(dst)}). To cite it, a wiki note's src block needs source: {key}, hash: {h}, "
                "and a quote copied word for word from the file.")

    # ---- dispatch ----
    def run(self, call: dict) -> str:
        name = call.get("name")
        # Small models often drop the "args" wrapper; accept flat arguments as agent apps do.
        a = call.get("args") or {k: v for k, v in call.items() if k != "name"}
        try:
            out = self._run(name, a)
        except GuardError as e:
            out = f"blocked: {e}"
        except KeyError as e:
            out = f"error: {name} needs the argument {e}"
        except FileNotFoundError as e:
            out = f"error: no such file: {Path(e.filename).name if e.filename else e}"
        except Exception as e:  # tool errors go back to the model, as a shell would show them
            out = f"error: {type(e).__name__}: {str(e).replace(str(self.root) + '/', '')}"
        return out[:MAX_TOOL_OUT]

    def _run(self, name: str, a: dict) -> str:
        if name == "ls":
            root, depth = self.path(a.get("path", ".")), int(a.get("depth", 2))
            out = []
            for p in sorted(root.rglob("*")):
                r = p.relative_to(root)
                if len(r.parts) <= depth and "__pycache__" not in r.parts and not r.parts[0].startswith("."):
                    out.append(str(r) + ("/" if p.is_dir() else ""))
            return "\n".join(out) or "(empty)"
        if name == "read":
            p = self.path(a["path"])
            text = p.read_text()
            self.read_paths.add(p)
            return self.note_warning(p) + text
        if name == "grep":
            rx, root = re.compile(a["pattern"], re.I), self.path(a.get("path", "."))
            hits = []
            for p in sorted(root.rglob("*") if root.is_dir() else [root]):
                if p.is_file() and "__pycache__" not in p.parts:
                    for i, line in enumerate(p.read_text(errors="ignore").splitlines(), 1):
                        if rx.search(line):
                            hits.append(f"{self.rel(p)}:{i}: {line.strip()[:200]}")
            return "\n".join(hits[:80]) or "(no matches)"
        if name in ("write", "append"):
            p = self.path(a["path"])
            before = p.read_bytes() if p.exists() else None
            new_text = a["content"] if name == "write" else (before or b"").decode(errors="ignore") + a["content"]
            self.check_write(p, full_overwrite=name == "write", new_text=new_text)
            p.parent.mkdir(parents=True, exist_ok=True)
            with p.open("w" if name == "write" else "a") as f:
                f.write(a["content"])
            self.record(p, name, before)
            return f"ok: {name} {self.rel(p)}" + self.written_note_check(p)
        if name == "replace":
            p = self.path(a["path"])
            t = p.read_text()
            n = t.count(a["old"])
            if not n:
                return "error: old text not found (it must match exactly, including line breaks)"
            new = t.replace(a["old"], a["new"])
            self.check_write(p, full_overwrite=False, new_text=new)
            p.write_text(new)
            self.record(p, "replace", t.encode())
            return f"ok: replaced {n} occurrence(s)" + self.written_note_check(p)
        if name == "copy":
            src, dst = self.path(a["from"]), self.path(a["to"])
            before = dst.read_bytes() if dst.exists() else None
            self.check_write(dst, full_overwrite=True)
            dst.parent.mkdir(parents=True, exist_ok=True)
            dst.write_bytes(src.read_bytes())
            self.record(dst, "copy", before)
            return f"ok: copied to {self.rel(dst)}"
        if name == "capture" and self.guarded:
            return self.capture(a)
        if name == "hash":
            return sha12(self.path(a["path"]).read_bytes())
        if name == "citegate":
            r = subprocess.run([sys.executable, "-m", "engine", a["query"], "--hops", "1"],
                               cwd=self.brain, capture_output=True, text=True, timeout=60)
            return r.stdout + r.stderr
        return f"error: unknown tool {name!r}"
