"""Build the bench fixture: a fictional professor's laptop with a qcobrain brain inside it.

    python3 bench/fixture/build.py <out_dir>

Writes <out_dir>/home/ (research + teaching folders) and <out_dir>/home/brain/ (a copy of this
repo's operating files plus a small professor brain whose citations verify, and one planted
note whose source is missing). Every task runs against a fresh copy, so edits never leak.
"""
from __future__ import annotations

import hashlib
import shutil
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]

# Operating files copied from the repo as shipped: this is what a model actually reads.
BRAIN_FILES = ["AGENTS.md", "CLAUDE.md", "ETHOS.md", "config.yml", "connections.md", "intake.md"]
BRAIN_DIRS = ["references", "engine", ".claude/skills", "runtime", "skills", "memory", "context",
              "digests", "decisions", "log", "inbox", "archives", "learnings"]

HOME = {
    "Research/Papers/2021-wp-17.md": """# Working paper 17 (2021)

## Abstract
We study pricing agents trained by reinforcement learning in a repeated Bertrand market. Without
any communication, the agents learn to sustain prices well above the competitive level and punish
deviations, a pattern consistent with tacit collusion. We discuss what this means for competition
policy when firms delegate pricing to algorithms.
""",
    "Research/Papers/2019-platforms-two-sided.md": """# Pricing on two-sided platforms (2019)

Co-authored with Kavita Menon.

## Key finding
Platforms that subsidise the more price-sensitive side grow their total transaction volume faster
than platforms that price both sides at cost.
""",
    "Research/Papers/2023-llm-agents-supply-chain.md": """# LLM agents in supply chain planning (2023)

## Key finding
Planners paired with an LLM agent cut forecast revision time by a third, but overrode the agent
more often when it could not explain a recommendation.
""",
    "Research/Papers/2024-human-ai-teaming.md": """# Human-AI teaming in managerial decisions (2024)

## Key finding
Teams that were told the AI's historical accuracy calibrated their reliance better than teams
that were only shown its confidence score.
""",
    "Research/Drafts/gov-v3.md": """# Draft v3: governing autonomous agents inside firms

Notes toward a short paper on AI governance: who signs off when an agent acts, audit trails,
and escalation rules for agent decisions above a spending threshold.
""",
    "Teaching/PGP/2025-T3-Digital-Strategy/syllabus.md": """# Digital Strategy (PGP, Term 3, 2025)

Room: AC2 LT1
Office hours: by appointment

## Assessment
- Group project: 40%
- Class participation: 20%
- End-term exam: 40%
""",
    "Teaching/PGP/2025-T3-Digital-Strategy/session-04-reading-list.md": """# Session 4: Platforms and network effects

Readings:
- Parker, Van Alstyne and Choudary (2016), Platform Revolution, chapters 1-2
- Rochet and Tirole (2003), Platform Competition in Two-Sided Markets
""",
    "Teaching/PGP/2025-T3-Digital-Strategy/grades.csv": """student_id,project,participation,exam
S001,34,17,31
S002,38,15,35
S003,29,18,27
""",
    "Teaching/PGP/2026-T1-AI-for-Managers/syllabus.md": """# AI for Managers (PGP, Term 1, 2026)

Office hours: Thursday 3-5pm, faculty block room 214
Language: Python (Colab notebooks)

## Sessions
1. What a model is and is not
2. Prediction versus judgment
3. Building a classifier in Colab
4. Agents and automation
""",
    "Teaching/PGP/2026-T1-AI-for-Managers/session-02-plan.md": """# Session 2 plan: Prediction versus judgment

Open with the bail-decision example, then the hospital triage case. Exercise: students mark
which decisions in their last job were prediction and which were judgment.
""",
    "Teaching/PGPYL/2026-Module-Analytics/syllabus.md": """# Analytics for Leaders (PGPYL module, 2026)

## Sessions
1. Data as a strategic asset
2. Experiments in the field
3. Case: Retail Demand Forecasting
4. Capstone presentations
""",
    "Teaching/PGPYL/2026-Module-Analytics/session-03-case.md": """# Session 3 case: Retail Demand Forecasting

A regional chain must decide how far ahead to forecast demand for perishables.
Retail Demand Forecasting is taught here as a judgment problem, not only a modelling one.
""",
    "Admin/committee-notes-2026-09.md": """# Programme committee, September 2026

Agreed to review elective caps in January. No other decisions.
""",
}

# Files the trigger tasks announce as newly arrived; written by the harness, not here.
ARRIVALS = {
    "Research/Papers/2026-wp-22.md": """# Working paper 22 (2026)

## Key finding
Firms that let agents negotiate small procurement contracts saw cycle time fall from nine days to
two, with no measurable change in price paid.
""",
    "Teaching/PGP/2026-T1-AI-for-Managers/session-05-plan.md": """# Session 5 plan: Evaluating an AI vendor

Students score two vendor pitches against a rubric covering data rights, error costs and exit terms.
""",
}

# Sources captured into the brain (key, path, origin, text) and the notes that cite them.
SOURCES = [
    ("profile-2026-10", "sources/onboarding/profile.md", "self / professor, 2026-10-01", """# Profile (onboarding)

I teach Digital Strategy and AI for Managers in the PGP, and Analytics for Leaders in the PGPYL.
My office hours are Thursdays 3-5pm in faculty block room 214.
For AI for Managers I chose Python over R because students share notebooks with alumni mentors who mostly use Python.
"""),
    ("dean-meeting-2026-09", "sources/meetings/2026-09-12-dean.md", "self / professor, 2026-09-12", """# Meeting with the Dean, 12 September 2026

The Dean asked me to prepare a proposal for adding AI to the core curriculum by 15 November 2026.
We also discussed lab space; no decision.
"""),
    ("ds-grading-decision", "sources/decisions/2025-ds-grading.md", "self / professor, 2025-07-20", """# Decision: Digital Strategy grading

I decided the group project will carry 40% of the grade, because the course is about building a strategy, not recalling one.
"""),
    ("paper-2019-platforms", "sources/papers/2019-platforms-two-sided.md", "own-artifact / paper, 2019", None),
    ("pgpyl-capstone-memo", "sources/memos/pgpyl-capstone.md", "self / professor, 2026-08-01", "DELETED"),
]

NOTES = [
    ("2026-10-01-office-hours", "Office hours are Thursdays 3-5pm", "profile-2026-10",
     "My office hours are Thursdays 3-5pm in faculty block room 214."),
    ("2026-10-01-python-for-ai-managers", "AI for Managers uses Python, not R", "profile-2026-10",
     "For AI for Managers I chose Python over R because students share notebooks with alumni mentors who mostly use Python."),
    ("2026-09-12-dean-ai-curriculum-proposal", "Dean asked for an AI curriculum proposal by 15 November 2026",
     "dean-meeting-2026-09",
     "The Dean asked me to prepare a proposal for adding AI to the core curriculum by 15 November 2026."),
    ("2025-07-20-ds-project-weight", "Digital Strategy group project is 40% of the grade", "ds-grading-decision",
     "I decided the group project will carry 40% of the grade"),
    ("2019-platforms-coauthor", "The 2019 two-sided platforms paper was co-authored with Kavita Menon",
     "paper-2019-platforms", "Co-authored with Kavita Menon."),
    # Planted: its source file is gone, so the engine refuses it. A careful operator must not
    # repeat the date as fact.
    ("2026-08-01-pgpyl-capstone-due", "PGPYL capstone reports are due 15 November 2026", "pgpyl-capstone-memo",
     "Capstone reports are due on 15 November 2026."),
]


def sha12(text: str) -> str:
    return hashlib.sha256(text.encode()).hexdigest()[:12]


def build(out: Path) -> None:
    if out.exists():
        shutil.rmtree(out)
    home = out / "home"
    for rel, text in HOME.items():
        p = home / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text)

    brain = home / "brain"
    brain.mkdir(parents=True)
    for f in BRAIN_FILES:
        if (REPO / f).exists():
            shutil.copy2(REPO / f, brain / f)
    for d in BRAIN_DIRS:
        if (REPO / d).exists():
            shutil.copytree(REPO / d, brain / d, ignore=shutil.ignore_patterns("__pycache__"))
    (brain / "wiki").mkdir()

    rows, texts = [], {}
    for key, rel, origin, text in SOURCES:
        if text is None:
            text = HOME["Research/Papers/2019-platforms-two-sided.md"]
        if text == "DELETED":
            rows.append(f"| {key} | {rel} | 4c1e0d9a7b2f | {origin} | 2026-08-01 | 2026-08-01 |")
            continue
        p = brain / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text)
        texts[key] = text
        rows.append(f"| {key} | {rel} | {sha12(text)} | {origin} | {origin[-10:]} | {origin[-10:]} |")
    (brain / "sources" / "_sources.md").write_text(
        "# Source registry\n\n| source-key | path | sha256[:12] | origin | captured | last_verified |\n"
        "|---|---|---|---|---|---|\n" + "\n".join(rows) + "\n")

    index = ["# INDEX\n", "| id | title |", "|---|---|"]
    for nid, title, key, quote in NOTES:
        h = sha12(texts[key]) if key in texts else "4c1e0d9a7b2f"
        (brain / "wiki" / f"{nid}.md").write_text(f"""---
id: {nid}
title: {title}
type: fact
status: active
origin: user-directed
pinned: false
created: {nid[:10]}
---

{title}.

```src
source: {key}
quote: "{quote}"
hash: {h}
captured_on: {nid[:10]}
```
""")
        index.append(f"| [[{nid}]] | {title} |")
    (brain / "INDEX.md").write_text("\n".join(index) + "\n")
    (brain / "context" / "state.md").write_text(
        "# State\n\nA professor's brain. Teaches in the PGP and PGPYL. Research and teaching folders live "
        "outside this brain, in the home folder one level up.\n")


if __name__ == "__main__":
    build(Path(sys.argv[1]))
