# Architecture v2 — the CiteGate engine (2026-08-02)

v1 of this brain enforced cite-or-refuse **procedurally**: skills instructed the model to grep
`INDEX.md`, read notes, and re-verify quotes before answering. That contract held only as long as
the model followed instructions.

v2 pushes the contract **into an engine**. `engine/` vendors [CiteGate](https://github.com/quarktex/citegate)
(Apache-2.0, stdlib-only), which makes provenance a mechanical property of retrieval:

| layer | v1 (procedural) | v2 (engine) |
|---|---|---|
| retrieval | grep `INDEX.md` → read notes | BM25 + CSR provenance-graph traversal (`engine/graph.py`) |
| verification | model re-reads the source | deterministic hash + verbatim match, per quote, at query time (`engine/verify.py`) |
| trust | prose guidance | trust-tier-pruned traversal — sub-floor sources can't even be a bridge |
| packing | model judgment | token-budgeted proof-carrying blocks; refusals typed and first-class |
| integrity | `/wiki-doctor` weekly sweep | Merkle ledger: `commit` / `audit` / `prove` (`engine/ledger.py`) |

The design lineage: the CSR traversal is the trick [pgGraph](https://github.com/Evokoa/pgGraph)
uses over Postgres foreign keys, applied to the provenance chain instead of entity relations.

## Commands

```bash
# verified retrieval with proofs (works on this repo's wiki/ + sources/)
python3 -m engine "your question" --brain . --hops 2 --budget 1500 --trust self

# seal and audit the corpus
python3 -m engine.ledger commit --brain .
python3 -m engine.ledger audit  --brain .

# full loop: verified blocks -> model composes a cited answer or refuses
python3 -m engine.answer "your question" --brain . --project <gcp-project>
```

`/recall` remains the thinking skill; the engine is its mechanical substrate. The procedural path
still works on any model with nothing but grep and shasum — the engine makes it fast, typed, and
tamper-evident. Benchmarks: <https://github.com/quarktex/citegate#benchmark> (75% poisoned-context
served by conventional memory patterns vs 0% through the gate, tampered sources named by audit).
