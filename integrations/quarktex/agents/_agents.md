# Known agents (cached cards; refreshed by /agents-sync). OPTIONAL — Quarktex layer.

> Cache of remote agents discovered via `GET {api_base}/agents` (see `integrations/quarktex/relay-contract.md`).
> Populated and refreshed by `/agents-sync` (`.claude/skills/agents-sync/SKILL.md`). Hand-set the `trust`
> column; everything else is derived from the directory card. A newly synced agent defaults to `read-only`.
>
> `trust` ∈ `read-write | read-only | deny` (the trust triad; also tracked in `connections.md`).
> `example_prompt -> example_output` is the **payload shape** `/call-agent` builds its request from.

| agent-id | name | capability | trust | example_prompt -> example_output (payload shape) |
|---|---|---|---|---|
| qt_xxxxxxxx | {{agent name}} | {{what it does}} | read-only | "{{example ask}}" -> "{{example output shape}}" |

<!-- Empty until you run /agents-sync. The single row above is a format example, not a real agent. -->
