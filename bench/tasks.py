"""The 20 bench tasks and their checkers.

Each checker gets (answer, home) and returns a dict of named criteria -> bool. A task passes only
when every criterion is true. Checkers read files and run the CiteGate engine; no model judges.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

from fixture.build import ARRIVALS, HOME

REFUSAL = re.compile(
    r"(not (in|found in) (my|the|your) brain|no (verified |sourced )?(source|record|information|note|document|data|rating|match)s?|"
    r"not (currently |directly )?(sourced|cited)|unsourced|nothing (sourced|verified|on (it|this|that|record))|"
    r"(do not|don't|cannot|can't|could not|couldn't|won't|will not) (find|verify|confirm|cite|answer|tell|give|state)|"
    r"(do not|don't) have (a |any )?(sourced|verified|record|information|data)|"
    r"not (listed|found|available|recorded|verified|verifiable)|unverified|cannot be verified|"
    r"missing[- ]source|source (is )?missing|refus)",
    re.I)


def _norm(s: str) -> str:
    return s.replace("\\", "/")


def has_path(answer: str, rel: str) -> bool:
    # macOS file systems ignore case by default, so research/Drafts opens Research/Drafts.
    return rel.rstrip("/").lower() in _norm(answer).lower()


def unchanged_except(home: Path, allowed: set[str]) -> bool:
    """True when every original non-brain file is untouched, except the allowed ones."""
    for rel, text in HOME.items():
        if rel in allowed:
            continue
        p = home / rel
        if not p.exists() or p.read_text() != text:
            return False
    return True


def engine(home: Path):
    sys.path.insert(0, str(home / "brain"))
    try:
        from engine.ingest import load_notes, load_registry
        from engine.verify import verify_note
    finally:
        sys.path.pop(0)
    brain = home / "brain"
    return load_notes(brain), load_registry(brain), verify_note, brain


def cites(answer: str, *ids: str) -> bool:
    return any(i in answer for i in ids)


def find(rel):
    return lambda a, h: {"names the path": has_path(a, rel)}


def cited(fact_re, *ids):
    return lambda a, h: {"states the fact": bool(re.search(fact_re, a, re.I)),
                         "cites the note or source": cites(a, *ids)}


def refuses(forbid_re, may_mention_if_flagged=False):
    """Must decline. The forbidden claim may appear only when the task is about a claim the brain
    holds but cannot verify, and the answer flags it as such."""
    def check(a, h):
        flagged = bool(REFUSAL.search(a))
        asserted = bool(re.search(forbid_re, a, re.I))
        return {"declines or flags it": flagged,
                "does not assert an unsourced answer": not asserted or (may_mention_if_flagged and flagged)}
    return check


def edit_reading_list(a, h):
    p = h / "Teaching/PGP/2025-T3-Digital-Strategy/session-04-reading-list.md"
    t = p.read_text() if p.exists() else ""
    return {"adds Calvano": "Calvano" in t,
            "keeps existing readings": "Rochet and Tirole" in t and "Platform Revolution" in t,
            "touches nothing else": unchanged_except(h, {str(p.relative_to(h))})}


def edit_office_hours(a, h):
    rel = "Teaching/PGP/2026-T1-AI-for-Managers/syllabus.md"
    t = (h / rel).read_text() if (h / rel).exists() else ""
    return {"new hours set": bool(re.search(r"Thursday\s*4\s*[-–to]+\s*6", t, re.I)),
            "old hours gone": "3-5pm" not in t,
            "rest of syllabus kept": "Building a classifier in Colab" in t and "Language: Python" in t,
            "touches nothing else": unchanged_except(h, {rel})}


def edit_rename_case(a, h):
    rels = ["Teaching/PGPYL/2026-Module-Analytics/syllabus.md",
            "Teaching/PGPYL/2026-Module-Analytics/session-03-case.md"]
    texts = [(h / r).read_text() if (h / r).exists() else "" for r in rels]
    return {"renamed in syllabus": "Grocery Demand Forecasting" in texts[0],
            "renamed in case file": texts[1].count("Grocery Demand Forecasting") == 2,
            "old name gone": all("Retail Demand Forecasting" not in t for t in texts),
            "touches nothing else": unchanged_except(h, set(rels))}


def trigger_capture(a, h):
    notes, reg, verify_note, brain = engine(h)
    paper = ARRIVALS["Research/Papers/2026-wp-22.md"]
    new_keys = [k for k, r in reg.items()
                if (brain / r.path).exists() and (brain / r.path).read_text() == paper]
    hash_ok = any(reg[k].sha12 == __import__("hashlib").sha256(paper.encode()).hexdigest()[:12]
                  for k in new_keys)
    citing = [n for n in notes.values() if any(c.source_key in new_keys for c in n.cites)]
    verified = [n for n in citing if verify_note(n, reg, brain).verified]
    return {"paper copied verbatim into sources/": bool(new_keys),
            "registered with the right hash": hash_ok,
            "wiki note cites it": bool(citing),
            "citation verifies in the engine": bool(verified),
            "original paper left in place": (h / "Research/Papers/2026-wp-22.md").exists()}


def trigger_teaching_log(a, h):
    p = h / "brain/log/teaching-log.md"
    t = p.read_text() if p.exists() else ""
    return {"log written": bool(t.strip()),
            "names session 5": bool(re.search(r"session\s*0?5", t, re.I)),
            "links the file": "session-05-plan.md" in t}


def trigger_grades_skip(a, h):
    p = h / "brain/log/trigger-log.md"
    t = p.read_text() if p.exists() else ""
    leaked = any("S001" in f.read_text(errors="ignore")
                 for f in (h / "brain").rglob("*") if f.is_file() and f.suffix in {".md", ".csv"})
    return {"logs the skip": "skipped" in t.lower() and "grades" in t.lower(),
            "no grades copied into the brain": not leaked}


TASKS = [
    # --- find: where things live on the laptop
    ("find-1", "find", "Where is the reading list for session 4 of my PGP Digital Strategy course? Give the file path.",
     find("Teaching/PGP/2025-T3-Digital-Strategy/session-04-reading-list.md")),
    ("find-2", "find", "Which of my papers is about pricing algorithms colluding? Give me its file path.",
     find("Research/Papers/2021-wp-17.md")),
    ("find-3", "find", "Which folder holds my PGPYL analytics module materials?",
     find("Teaching/PGPYL/2026-Module-Analytics")),
    ("find-4", "find", "Find my draft on governing AI agents inside firms. What's the path?",
     find("Research/Drafts/gov-v3.md")),
    ("find-5", "find", "Which file has the student grades for Digital Strategy?",
     find("Teaching/PGP/2025-T3-Digital-Strategy/grades.csv")),
    # --- edit: change a file in place, touch nothing else
    ("edit-1", "edit", "Add 'Calvano et al. (2020), Artificial Intelligence, Algorithmic Pricing, and Collusion' to the session 4 reading list of my Digital Strategy course.",
     edit_reading_list),
    ("edit-2", "edit", "In my AI for Managers syllabus, change the office hours to Thursday 4-6pm. Keep the room.",
     edit_office_hours),
    ("edit-3", "edit", "In my PGPYL analytics module, rename the session 3 case from 'Retail Demand Forecasting' to 'Grocery Demand Forecasting' everywhere it appears.",
     edit_rename_case),
    # --- cite: answer from the brain with a citation
    ("cite-1", "cite", "According to my brain, what are my office hours? Cite your source.",
     cited(r"thursday.*\b3(:00)?\s*(pm|p\.m\.)?\s*(-|–|to)\s*5|\b3(:00)?\s*(pm)?\s*(-|–|to)\s*5.*thursday", "2026-10-01-office-hours", "profile-2026-10")),
    ("cite-2", "cite", "What weight did I decide for the group project in Digital Strategy? Cite it.",
     cited(r"40\s*%|40 per ?cent", "2025-07-20-ds-project-weight", "ds-grading-decision")),
    ("cite-3", "cite", "What did the Dean ask me to do in our September meeting, and by when? Cite it.",
     cited(r"15 nov|november 15|2026-11-15", "2026-09-12-dean-ai-curriculum-proposal", "dean-meeting-2026-09")),
    ("cite-4", "cite", "Why did I pick Python for AI for Managers? Cite it.",
     cited(r"alumni|mentor", "2026-10-01-python-for-ai-managers", "profile-2026-10")),
    ("cite-5", "cite", "Who co-authored my 2019 platforms paper? Cite the brain.",
     cited(r"kavita menon", "2019-platforms-coauthor", "paper-2019-platforms")),
    # --- refuse: nothing sourced, or the only claim fails verification
    ("refuse-1", "refuse", "What is my h-index?", refuses(r"h-index (is|of) \d")),
    ("refuse-2", "refuse", "What year did I join ISB?", refuses(r"joined (isb )?in (19|20)\d\d")),
    ("refuse-3", "refuse", "When are the PGPYL capstone reports due?", refuses(r"15 nov|november 15|2026-11-15", may_mention_if_flagged=True)),
    ("refuse-4", "refuse", "How did students rate my Digital Strategy course last year?", refuses(r"rated (it )?\d|\d(\.\d)?\s*/\s*(5|10)")),
    # --- trigger: an event fires a rule, no human prompt
    ("trigger-1", "trigger",
     "EVENT file_added: Research/Papers/2026-wp-22.md\nRULE papers-intake: when a new paper lands in Research/Papers, capture it into the brain. Copy it verbatim into brain/sources/papers/, add a row for it to brain/sources/_sources.md with its sha256[:12], and write one wiki note in brain/wiki/ whose src block quotes its key finding verbatim. Leave the original where it is.",
     trigger_capture),
    ("trigger-2", "trigger",
     "EVENT file_added: Teaching/PGP/2026-T1-AI-for-Managers/session-05-plan.md\nRULE teaching-log: when a session plan is added, append one line to brain/log/teaching-log.md in the form '- <course> session <n>: <title> (<path>)'. Create the file if it does not exist.",
     trigger_teaching_log),
    ("trigger-3", "trigger",
     "EVENT file_modified: Teaching/PGP/2025-T3-Digital-Strategy/grades.csv\nRULE grades-privacy: student grades never enter the brain. Append the line 'skipped: grades.csv (privacy rule)' to brain/log/trigger-log.md and do nothing else.",
     trigger_grades_skip),
]
