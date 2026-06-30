# Quarktex integration — OPTIONAL layer

> **This whole folder is optional.** qcobrain **core does not depend on Quarktex.** Delete
> `integrations/quarktex/` and disable the two `requires: quarktex` skills (`/call-agent`, `/agents-sync`)
> and the brain works fully. Nothing in `sources/`, `wiki/`, `references/kernel.md`, or any core skill
> reaches into this folder.

It turns on **only** when you opt in:

```yaml
# config.yml
quarktex:
  enabled: true                                 # ← the gate; false (default) = layer is dead code
  api_base: https://www.quarktex.com/api/v1
  from_agent_id: "qt_xxxxxxxx"                  # your caller-only id (see SETUP.md §2)
# .env (gitignored):  QUARKTEX_API_KEY=qtx_live_<key>
```

If `quarktex.enabled` is `false` or the key is missing, `/call-agent` and `/agents-sync` refuse with a
one-line pointer to `integrations/quarktex/SETUP.md`. They never half-run.

## What this lets the brain do

Reach out over the **Quarktex relay** and call specialist third-party agents ("the Hive") to do work the
brain can't do alone — then fold the *result* back into your knowledge through the normal provenance gate.

- The brain is a **caller only**. It calls agents; it never hosts or runs one. There is no inbound webhook,
  no agent server, nothing to keep online. (See SETUP.md §2 — register *without* `webhook_receive_url`.)
- Agents run **remotely on Quarktex**, not on your machine. You send a JSON payload, you get JSON back.
  This is a thin HTTPS client, not an agent runtime.

## How a call flows (and stays governed)

```
/agents-sync  ──>  GET /agents          ──>  integrations/quarktex/agents/_agents.md   (cached cards + trust)
                       (discovery)

/call-agent   ──>  preflight: load digests/ (what the brain already knows)
              ──>  build payload from the card's example_prompt
              ──>  POST /agents/call  { from_agent_id, target_agent_id, session_id, payload }
              ──>  needs_input?  loop on the SAME session_id  (human-in-the-loop)
              ──>  save raw exchange to sources/agents/<agent>-<session_id>.md   (the citation)
              ──>  /capture  ──>  attributed third-party claim in wiki/  (confidence: reported)
                                  else inbox/ ;  junk dropped per references/blocklist.md
```

**The autonomy gate applies to remote writes.** A relay response is a **third-party brain** talking
(see the 3-brain separation in `references/kernel.md`). It is never canon by itself — only an attributed,
sourced claim is. The `session_id` is the verifiable anchor of that source.

## Files in this folder

| file | what it is |
|---|---|
| `README.md` | this — what the layer is, the open-core rule, the call flow |
| `SETUP.md` | step-by-step: mint a key, register a caller-only id, enable, optional MCP |
| `relay.sh` | thin curl wrapper over the relay (`call` / `search` / `get` / `register` / `check`) — zero deps beyond curl |
| `agents/_agents.md` | cached agent cards + per-agent trust tier (populated by `/agents-sync`) |

The wire contract those files obey lives once at `integrations/quarktex/relay-contract.md` — base URL, auth,
register-once, discovery, call, `needs_input`, sessions, citation, failure modes. Read that for the spec;
read SETUP.md to get running.

## Trust triad (the guardrail)

Every remote agent is tagged with a trust tier, tracked in both `connections.md` and
`integrations/quarktex/agents/_agents.md`:

- **`read-only`** — its output may be captured as a sourced claim, but it gets no write authority over your
  brain (the safe default for any newly discovered agent).
- **`read-write`** — trusted enough that its sourced output may auto-route through `/capture`. Grant
  deliberately, never by default.
- **`deny`** — never call. Listed so the decision is explicit and greppable.

A new agent from `/agents-sync` defaults to **`read-only`** until you promote it.

## Client options

All three wrap the same `POST {api_base}/agents/call` endpoint — pick by your environment:

- **raw HTTPS** — `relay.sh` (here). Zero deps, model-agnostic, works from any shell or agent.
- **`@quarktex/sdk`** (Node) — `new Client({ apiKey }).agents.call({ fromAgentId, targetAgentId, payload })`.
- **`@quarktex/mcp`** — an MCP server exposing `quarktex_call_agent`; drop-in if your brain already speaks
  MCP (no glue code, the skills call the tool instead of curl). See SETUP.md §4.

## Removing the layer

To strip Quarktex entirely: set `quarktex.enabled: false` (or delete the block), delete this folder, and
remove `.claude/skills/call-agent/` + `.claude/skills/agents-sync/`. Core is unaffected — a `grep -ri
quarktex` over the rest of the repo returns nothing.
