# Connections — systems this brain can reach

> The co-brain's **reach layer**: the registry of every
> system the co-brain can reach, each tagged with the **trust triad** — `read-write` | `read-only` |
> `deny`. `/onboard` populates this from intake Q4-Q7; you wire the actual mechanisms later. Ships as a
> template of `{{placeholders}}`. Whenever a connection changes, edit its row and update *last checked*.
>
> **The brain reaches nothing it isn't listed here for.** A system absent from this file is `deny` by
> default. New connections default to `read-only` — the safe middle of the triad — and are promoted to
> `read-write` only by your explicit decision.

## The trust triad

| tier | what it permits |
|---|---|
| `deny` | not reachable. The default for anything unlisted or unvetted. |
| `read-only` | the brain may read from / call it, but its output only enters `inbox/` until you vet it (the safe default for any new connection). |
| `read-write` | the brain may act through it, and sourced output may be promoted to `wiki/` (still only as an attributed, sourced claim). |

## Systems

Each row is one system the brain knows about. `mechanism` = how it actually connects (an API, an MCP
server, a local folder, a manual paste); `auth` = where the credential lives (always `.env`, never
here); `trust` = its triad tier; `last checked` = when you last confirmed it works.

| system | what it's for | mechanism | auth | trust | last checked |
|---|---|---|---|---|---|
| {{revenue / billing tool — intake Q4}} | where money lands + is tracked | not yet connected | — | read-only | — |
| {{primary comms — intake Q5}} | customer / team / outside-world conversations | not yet connected | — | read-only | — |
| {{docs & recordings store — intake Q6}} | meeting notes, recordings, important docs (future `/capture` inputs) | not yet connected | — | read-only | — |
| {{work / task tracker — intake Q7}} | where tasks and projects live | not yet connected | — | read-only | — |
| local markdown corpus | this repo — `wiki/`, `sources/`, `context/`, `decisions/` | filesystem (grep) | none | read-write | {{YYYY-MM-DD}} |

> `auth` always points at `.env` (gitignored) — credentials never live in this file or in `config.yml`.

## Remote agents — OPTIONAL relay layer

If you enable the OPTIONAL remote-agent relay (`integrations/quarktex/`, gated by `quarktex.enabled` in
`config.yml`), every reachable remote agent also carries a trust tier here, mirrored from the live cache
at `integrations/quarktex/agents/_agents.md` by `/agents-sync`. Core qcobrain does not depend on this —
leave the relay off and this section stays empty.

| remote agent | capability | trust | source of record |
|---|---|---|---|
| {{none yet — run /agents-sync once the relay is enabled}} | — | deny | `integrations/quarktex/agents/_agents.md` |

Anything a remote agent returns enters canon ONLY through cite-or-refuse (`references/kernel.md`) — as an
attributed third-party claim, never as your ground truth.

---
*Edit by re-running `/onboard` (idempotent) or by hand. Keep the trust column honest — it is the
brain's permission model.*
