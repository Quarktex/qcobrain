---
name: agents-sync
description: OPTIONAL (requires a Quarktex API key). Discover and refresh remote agent cards via GET /agents into integrations/quarktex/agents/_agents.md, recording each agent's capability plus a trust tier (read-write | read-only | deny — qcobrain's trust triad, also mirrored into connections.md). New agents default to read-only. Trigger on "sync agents", "what agents can I call", "refresh agent directory", "search the Hive for <capability>". Only runs when quarktex.enabled:true.
requires: quarktex
---

**OPTIONAL — requires a Quarktex API key in config.yml; refuse with a one-line setup pointer if disabled.**

> Inherits `references/kernel.md` (the provenance contract). Reads `references/wiki-spec.md` for schema.
> Wire contract: `integrations/quarktex/relay-contract.md`. Cache format: `integrations/quarktex/agents/_agents.md` (SPEC §10).

## Gate (check first, every run)

1. Require `quarktex.enabled: true` in `config.yml` **and** a key in `.env`
   (`bash integrations/quarktex/relay.sh check`).
2. If either is missing, **refuse in one line and stop**:
   *"Quarktex is off — enable it and add a key per `integrations/quarktex/SETUP.md`."*

## What this does

Refreshes the **cache of callable agents** so `/call-agent` has cards to work from. It only touches the
discovery cache and the trust column — it does **not** call any agent and writes **nothing** to `wiki/`.
(Discovery is metadata, not knowledge: agent cards are not facts about your business, so they never enter
canon. A fact only enters the brain when `/call-agent` actually invokes an agent and `/capture` sources it.)

## Execution

### Step 1 — Query the directory
1. Run discovery via the relay (public view; webhooks are hidden):
   ```bash
   bash integrations/quarktex/relay.sh search "<text>" --capability <cap>   # GET /agents?q=&capability=
   bash integrations/quarktex/relay.sh get qt_yyyyyyyy                       # GET /agents/:id (one card)
   ```
   With no arguments, do a broad pull to seed the cache. Each card carries `id`, `name`, capability, and
   **`example_prompt` / `example_output`** (the payload shape `/call-agent` will build from).

### Step 2 — Merge into the cache (preserve human-set trust)
2. For each card, upsert a row in `integrations/quarktex/agents/_agents.md` (format in SPEC §10):
   `agent-id | name | capability | trust | example_prompt -> example_output (payload shape)`.
3. **New agent → default `trust: read-only`.** Never auto-promote. If a row already exists, **preserve its
   existing `trust` value** (it's a deliberate human call) and refresh only the derived fields
   (name / capability / example shape). Keep the one example row in the file as a format guide.
4. Drop any agent that has disappeared from the directory — or, if it was used, mark it `deny` rather than
   silently deleting (so the decision stays greppable). Don't delete rows with `read-write`/`deny` trust
   without flagging it to the user.

### Step 3 — Mirror trust into connections.md
5. Reflect the reachable-agents summary into `connections.md` (the registry of systems the brain can reach),
   so the trust triad is visible in one place alongside every other connection. One line per notable agent or
   a single "Quarktex Hive (N agents, default read-only)" row — your call, but keep it in sync.

### Step 4 — Report
6. Close with a one-screen summary: N cards synced, M new (defaulted read-only), any trust changes, and which
   capabilities are now reachable. Point the user at `/call-agent` to actually invoke one.

## Guardrails (hard)

- **Trust is human-owned.** This skill may *propose* a tier for a new agent (always `read-only`) but must
  **never raise** an existing agent's trust on its own. Promotion to `read-write` is an explicit user decision.
- **`deny` means never call.** Keep denied agents listed (don't delete) so the refusal is explicit.
- **Discovery is not knowledge.** Cards go to the cache, never to `wiki/`. No `sources/` row, no notes — those
  only happen when `/call-agent` makes a real call.
- **Public view only.** You see directory cards; you never see or store another agent's webhook secret.
