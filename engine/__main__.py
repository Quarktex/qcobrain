import argparse
import json

from .retrieve import Engine


def main() -> None:
    ap = argparse.ArgumentParser(prog="citegate", description="Provenance-verified retrieval")
    ap.add_argument("query")
    ap.add_argument("--brain", default=".", help="path to brain repo root")
    ap.add_argument("--hops", type=int, default=2)
    ap.add_argument("--budget", type=int, default=2000, help="max output tokens of context")
    ap.add_argument("--trust", default="third-party",
                    choices=["self", "own-artifact", "audit", "third-party"],
                    help="minimum trust tier a node must have to be traversed")
    ap.add_argument("--json", action="store_true", help="emit machine-readable result")
    args = ap.parse_args()

    res = Engine(args.brain).retrieve(args.query, args.hops, args.budget, args.trust)
    if args.json:
        print(json.dumps(res, default=vars, indent=2))
        return

    print(f"query: {res.query}\ntrust floor: {res.trust_floor} | budget: {res.spent}/{res.budget} tok")
    print(f"\n=== {len(res.blocks)} VERIFIED BLOCKS ===")
    for b in res.blocks:
        print(f"\n[{b.note_id}] hop={b.hop} score={b.score} tok={b.tokens}")
        print(f"  {b.title}")
        for p in b.proofs:
            print(f"  proof: {p['source_key']} @ byte {p['offset']} "
                  f"hash {p['hash_actual']} quote#{p['quote_sha256']} -> {p['reason']}")
    print(f"\n=== {len(res.refusals)} REFUSALS (declared gaps) ===")
    for r in res.refusals:
        print(f"  [{r.note_id}] {r.reason}: {r.detail}")


main()
