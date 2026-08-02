"""Parse the brain repo: sources registry, wiki notes, src blocks."""
from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass, field
from pathlib import Path

SRC_BLOCK_RE = re.compile(r"```src\n(.*?)```", re.DOTALL)
WIKILINK_RE = re.compile(r"\[\[([a-z0-9-]+)\]\]")
FRONTMATTER_RE = re.compile(r"\A---\n(.*?)\n---\n", re.DOTALL)


@dataclass
class SourceRec:
    key: str
    path: str
    sha12: str
    origin: str
    trust_tier: str = "third-party"


@dataclass
class SrcCite:
    source_key: str
    anchor: str
    quote: str
    hash12: str


@dataclass
class Note:
    id: str
    path: str
    title: str
    body: str
    links: list[str] = field(default_factory=list)
    cites: list[SrcCite] = field(default_factory=list)
    pinned: bool = False
    status: str = "active"


def classify_trust(origin: str) -> str:
    """Map a registry origin string to a trust tier."""
    o = origin.lower()
    if o.startswith("self /"):
        return "self"
    if o.startswith("own codebase") or o.startswith("own pitch"):
        return "own-artifact"
    if o.startswith("audit"):
        return "audit"
    return "third-party"


def sha256_12(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()[:12]


def load_registry(brain: Path) -> dict[str, SourceRec]:
    """Parse sources/_sources.md registry table."""
    recs: dict[str, SourceRec] = {}
    reg = brain / "sources" / "_sources.md"
    if not reg.exists():
        return recs
    for line in reg.read_text().splitlines():
        if not line.startswith("|"):
            continue
        cols = [c.strip() for c in line.strip("|").split("|")]
        if cols[0] in ("source-key", "") or set(cols[0]) <= {"-", ":"}:
            continue
        if len(cols) < 4:
            continue
        key, path, sha12, origin = cols[0], cols[1], cols[2], cols[3]
        recs[key] = SourceRec(key, path, sha12, origin, classify_trust(origin))
    return recs


def parse_src_block(raw: str) -> SrcCite | None:
    fields: dict[str, str] = {}
    cur = None
    for line in raw.splitlines():
        m = re.match(r"^(source|anchor|quote|hash|captured_on):\s*(.*)$", line)
        if m:
            cur = m.group(1)
            fields[cur] = m.group(2)
        elif cur:
            fields[cur] += "\n" + line
    if "source" not in fields or "quote" not in fields:
        return None
    quote = fields["quote"].strip()
    if quote.startswith('"') and quote.endswith('"'):
        quote = quote[1:-1]
    return SrcCite(
        source_key=fields["source"].strip(),
        anchor=fields.get("anchor", "").strip().strip('"'),
        quote=quote,
        hash12=fields.get("hash", "").strip(),
    )


def load_notes(brain: Path) -> dict[str, Note]:
    notes: dict[str, Note] = {}
    wiki = brain / "wiki"
    if not wiki.exists():
        return notes
    for p in sorted(wiki.glob("*.md")):
        text = p.read_text()
        fm = FRONTMATTER_RE.match(text)
        title, pinned, status, note_id = p.stem, False, "active", p.stem
        if fm:
            for line in fm.group(1).splitlines():
                if line.startswith("title:"):
                    title = line.split(":", 1)[1].strip()
                elif line.startswith("pinned:"):
                    pinned = "true" in line
                elif line.startswith("status:"):
                    status = line.split(":", 1)[1].strip()
                elif line.startswith("id:"):
                    note_id = line.split(":", 1)[1].strip()
        body = FRONTMATTER_RE.sub("", text)
        cites = [c for c in (parse_src_block(m) for m in SRC_BLOCK_RE.findall(body)) if c]
        links = sorted(set(WIKILINK_RE.findall(body)))
        prose = SRC_BLOCK_RE.sub("", body)
        notes[note_id] = Note(note_id, str(p), title, prose, links, cites, pinned, status)
    return notes
