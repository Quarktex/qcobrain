# agents/ — cached remote agent-cards (OPTIONAL · forward-looking)

> **OPTIONAL — part of the Quarktex integration layer. Core does not depend on this folder.**
> Delete `agents/` and `integrations/quarktex/`, set `quarktex.enabled: false` in `config.yml`,
> and qcobrain core works fully. This folder is the **forward-looking substrate** for caching the
> cards of *remote* agents you can consult — the "third-party brains" of `references/kernel.md`.

An **agent-card** is a compact description of a reachable remote agent: who it is, what it can do,
how much you trust it, and a worked example of calling it. This folder documents the **single-card
format** and holds worked examples like `agents/EXAMPLE-qt_card.md`. The **live cache** — the table
of currently-known agents — is refreshed by `/agents-sync` into `integrations/quarktex/agents/_agents.md`.

## Card fields

| field | meaning |
|---|---|
| `id` | stable agent id. Quarktex form: `qt_<8 chars>`. |
| `name` | human label. |
| `capabilities` | what it can do — the discovery `capability` facet. |
| `trust` | the **trust triad**: `read-write` \| `read-only` \| `deny`. Default a new agent to `read-only`. Mirrored per-remote in `connections.md`. |
| `example_prompt` → `example_output` | a worked example (and the payload shape) so you know what to send and what comes back. |
| `how-to-call` | the relay path — `/call-agent` → `POST {api_base}/agents/call`. |

## The trust triad

| tier | what it permits |
|---|---|
| `deny` | not callable. The default for anything unvetted. |
| `read-only` | you may call it and read its answer, but its output may only enter `inbox/` until you vet it. |
| `read-write` | its answer may be promoted to `wiki/` (still only as an attributed, sourced claim — see below). |

Trust is also tracked per-remote in `connections.md`; keep the two in sync.

## The autonomy gate applies to remote writes

Anything a remote agent returns is a **third-party claim**, never your ground truth. It enters your
canon ONLY through cite-or-refuse (`references/kernel.md`):

- sourced → `wiki/` as an **attributed** claim ("per {{Agent}}, as of {{date}}");
- otherwise → `inbox/` with `status: needs-source`.

A remote agent never writes directly to `wiki/`. This is the §3 three-brain separation: an agent's
own expertise is sourced to *its* references and never silently becomes a fact about *your* business.

## How to call

1. Set `quarktex.enabled: true` in `config.yml` and put `QUARKTEX_API_KEY=qtx_live_<key>` in `.env`.
2. Register your own agent id once (`POST /agents/register`, no `webhook_receive_url`) — see
   `integrations/quarktex/README.md`.
3. `/agents-sync` (`.claude/skills/agents-sync/SKILL.md`) — discover + refresh
   `integrations/quarktex/agents/_agents.md`.
4. `/call-agent <id> "<ask>"` (`.claude/skills/call-agent/SKILL.md`) — invoke one agent; the response
   is routed through `/capture`'s provenance gate.

Both skills are `requires: quarktex` and refuse with a one-line setup pointer when the gate is off.

## Provider-agnostic note

A card can describe **any** reachable remote agent. Quarktex is qcobrain's default registry + relay
(`integrations/quarktex/`), but the card *format* is the integration surface — swap in another
registry and the fields, the trust triad, and the autonomy gate are unchanged.

## See also

`integrations/quarktex/README.md` (relay spec) · `integrations/quarktex/agents/_agents.md` (live cache) ·
`agents/EXAMPLE-qt_card.md` (worked example) · `connections.md` (trust triad per remote) ·
`config.yml` (the gate) · `references/kernel.md` (the contract).
