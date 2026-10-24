"""Turn a bench run into a side-by-side table: report.html and summary.json in the run folder.

    python3 bench/report.py bench/results/run1
"""
from __future__ import annotations

import html
import json
import sys
from pathlib import Path

CATS = ["find", "edit", "cite", "refuse", "trigger"]


def load(run: Path) -> dict[str, list[dict]]:
    return {p.stem: [json.loads(l) for l in p.open()] for p in sorted(run.glob("*.jsonl"))}


def main(run: Path) -> None:
    data = load(run)
    models = list(data)
    tasks = [r["task"] for r in data[models[0]]]
    by = {m: {r["task"]: r for r in rs} for m, rs in data.items()}
    summary = {}
    for m in models:
        rs = data[m]
        summary[m] = {"passed": sum(r["passed"] for r in rs), "total": len(rs),
                      "by_category": {c: [sum(r["passed"] for r in rs if r["category"] == c),
                                          sum(r["category"] == c for r in rs)] for c in CATS},
                      "protocol_errors": sum(r["protocol_errors"] for r in rs),
                      "median_seconds": sorted(r["seconds"] for r in rs)[len(rs) // 2],
                      "tokens_in": sum(r["tokens_in"] for r in rs)}
    (run / "summary.json").write_text(json.dumps(summary, indent=2))

    head = "".join(f"<th>{html.escape(m)}</th>" for m in models)
    rows = []
    for c in CATS:
        cells = "".join(f"<td><b>{summary[m]['by_category'][c][0]}/{summary[m]['by_category'][c][1]}</b></td>"
                        for m in models)
        rows.append(f"<tr class=cat><td>{c}</td>{cells}</tr>")
        for t in [t for t in tasks if by[models[0]][t]["category"] == c]:
            cells = ""
            for m in models:
                r = by[m].get(t)
                if not r:
                    cells += "<td>-</td>"
                    continue
                miss = [k for k, v in r["criteria"].items() if not v]
                cells += (f"<td class={'ok' if r['passed'] else 'no'} title=\"{html.escape(r['answer'][:400])}\">"
                          f"{'pass' if r['passed'] else 'fail'}<small>{html.escape('; '.join(miss))}</small></td>")
            rows.append(f"<tr><td class=t>{t}</td>{cells}</tr>")
    total = "".join(f"<td><b>{summary[m]['passed']}/{summary[m]['total']}</b></td>" for m in models)
    (run / "report.html").write_text(f"""<!doctype html><html><head><meta charset=utf-8>
<meta name=viewport content="width=device-width, initial-scale=1"><title>qcobrain bench</title><style>
body{{font:14px/1.4 -apple-system,system-ui,sans-serif;margin:24px 16px;background:#fafaf8;color:#1d1d1b}}
table{{border-collapse:collapse}}td,th{{border:1px solid #e3e1dc;padding:6px 10px;text-align:left;vertical-align:top}}
.cat td{{background:#f0eee9;font-weight:600}}.ok{{color:#2f7d4f}}.no{{color:#c0392b}}
small{{display:block;color:#888;font-size:11px;max-width:220px}}.t{{font-family:ui-monospace,monospace}}
</style></head><body><h1>qcobrain bench</h1><table><tr><th></th>{head}</tr>{''.join(rows)}
<tr class=cat><td>total</td>{total}</tr></table></body></html>""")
    for m in models:
        s = summary[m]
        print(f"{m:28} {s['passed']:2}/{s['total']}  " + "  ".join(
            f"{c} {s['by_category'][c][0]}/{s['by_category'][c][1]}" for c in CATS)
              + f"  proto_err={s['protocol_errors']} median={s['median_seconds']}s")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
