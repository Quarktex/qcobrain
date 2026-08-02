"""CSR provenance graph: notes and sources as nodes, citations and wiki-links as edges.

Same compressed-sparse-row trick pgGraph uses for O(1) adjacency, but the edges ARE the
provenance chain (note -cites-> source, note -links-> note), and traversal can be pruned
by the trust tier of the node being entered.
"""
from __future__ import annotations

from dataclasses import dataclass

from .ingest import Note, SourceRec

TIER_RANK = {"self": 3, "own-artifact": 2, "audit": 1, "third-party": 0}


@dataclass
class ProvGraph:
    node_ids: list[str]          # notes then sources; index = node id
    node_kind: list[str]         # "note" | "source"
    node_tier: list[str]         # trust tier per node (notes inherit max of their sources)
    indptr: list[int]            # CSR row pointers
    indices: list[int]           # CSR column indices (neighbors)
    idx: dict[str, int]          # id -> index

    def neighbors(self, i: int) -> list[int]:
        return self.indices[self.indptr[i]:self.indptr[i + 1]]


def build(notes: dict[str, Note], registry: dict[str, SourceRec]) -> ProvGraph:
    node_ids = list(notes) + list(registry)
    idx = {nid: i for i, nid in enumerate(node_ids)}
    kind = ["note"] * len(notes) + ["source"] * len(registry)
    tier = []
    for nid in notes:
        tiers = [registry[c.source_key].trust_tier for c in notes[nid].cites if c.source_key in registry]
        tier.append(max(tiers, key=lambda t: TIER_RANK[t]) if tiers else "third-party")
    tier += [registry[k].trust_tier for k in registry]

    adj: list[set[int]] = [set() for _ in node_ids]
    for nid, note in notes.items():
        i = idx[nid]
        for link in note.links:
            if link in idx:
                adj[i].add(idx[link])
                adj[idx[link]].add(i)
        for cite in note.cites:
            if cite.source_key in idx:
                adj[i].add(idx[cite.source_key])
                adj[idx[cite.source_key]].add(i)

    indptr, indices = [0], []
    for s in adj:
        indices.extend(sorted(s))
        indptr.append(len(indices))
    return ProvGraph(node_ids, kind, tier, indptr, indices, idx)


def expand(g: ProvGraph, seeds: list[str], hops: int, min_tier: str) -> dict[str, int]:
    """BFS from seed notes, k hops, refusing to ENTER nodes below min_tier.

    Returns {note_id: hop_distance}. Trust pruning is structural: a low-trust node
    blocks traversal THROUGH it, not just its own inclusion.
    """
    floor = TIER_RANK[min_tier]
    dist: dict[int, int] = {}
    frontier = [g.idx[s] for s in seeds
                if s in g.idx and TIER_RANK[g.node_tier[g.idx[s]]] >= floor]
    for i in frontier:
        dist[i] = 0
    for hop in range(1, hops + 1):
        nxt = []
        for i in frontier:
            for j in g.neighbors(i):
                if j in dist or TIER_RANK[g.node_tier[j]] < floor:
                    continue
                dist[j] = hop
                nxt.append(j)
        frontier = nxt
    return {g.node_ids[i]: d for i, d in dist.items() if g.node_kind[i] == "note"}
