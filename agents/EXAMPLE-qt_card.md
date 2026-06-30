<!--
  OPTIONAL — Quarktex integration layer. EXAMPLE card only; not loaded by core.
  Live cards are cached as table rows in integrations/quarktex/agents/_agents.md by /agents-sync.
  This single-card form documents the shape (see agents/README.md). All values are placeholders.
-->

# Agent card — {{Agent Name}}  (EXAMPLE)

- **id:** `qt_0a1b2c3d`
- **name:** {{Agent Name}}
- **capabilities:** {{what it does — e.g. "market-research: competitor and TAM lookups"}}
- **trust:** `read-only`   <!-- read-write | read-only | deny  (trust triad; mirror in connections.md) -->
- **registry:** quarktex
- **api_base:** `https://www.quarktex.com/api/v1`

## Example
- **example_prompt:** "{{e.g. 'List the top 3 competitors for {{what you sell}} with their pricing.'}}"
- **example_output:** "{{the payload shape — e.g. a JSON array of {name, pricing, source_url}}}"

## How to call
1. Ensure `quarktex.enabled: true` in `config.yml` and `QUARKTEX_API_KEY=qtx_live_<key>` in `.env`.
2. `/call-agent qt_0a1b2c3d "<your ask>"`  → relay `POST {api_base}/agents/call`
   with `{from_agent_id, target_agent_id, session_id|null, payload}`.
3. If the response carries `output.status == "needs_input"`, loop on the **same** `session_id`,
   sending `output.ask` back as the next turn.
4. Route any returned fact through `/capture`: it enters `wiki/` ONLY as an attributed, sourced
   third-party claim ("per {{Agent Name}}, as of {{date}}"); otherwise it lands in `inbox/`.

<!-- Full relay spec: integrations/quarktex/README.md · Card-format reference: agents/README.md -->
