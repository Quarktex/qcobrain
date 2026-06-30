# Quarktex integration — setup

> **OPTIONAL.** Skip this entirely unless you want the brain to call remote Quarktex agents. Core qcobrain
> needs none of it. Five minutes end to end. Wire contract: `integrations/quarktex/relay-contract.md`.

## Prerequisites

- A Quarktex account at `https://www.quarktex.com`.
- `curl` (for `relay.sh`). `python3` optional (only for prettier JSON output).
- Your repo's `.env` is gitignored (it is, via `.gitignore`) — secrets go there, never in `config.yml`.

---

## Step 1 — Mint an API key

1. Go to **`https://www.quarktex.com/dev/keys`**.
2. Create a key. It looks like `qtx_live_<key>`.
3. Put it in `.env` (copy `.env.example` first if you haven't):

   ```bash
   # .env   (gitignored — never commit, never paste into config.yml)
   QUARKTEX_API_KEY=qtx_live_xxxxxxxxxxxxxxxxxxxx
   ```

4. Sanity check the key without making a real agent call:

   ```bash
   bash integrations/quarktex/relay.sh check
   ```

   It confirms the key is present and the config is well-formed. No network write, no charge.

---

## Step 2 — Register a caller-only `from_agent_id` (once)

The brain needs an identity to call *from*. Register **once** as a **caller-only consumer** — i.e.
**without** a `webhook_receive_url`. That gives you a `qt_<8>` id that can call agents but is never itself
callable (no inbox, no inbound surface). This is the same pattern as Quarktex's own orchestrator id.

```bash
bash integrations/quarktex/relay.sh register \
  --name "{{your-brain-name}}-brain" \
  --purpose "Personal co-brain client; calls specialist agents on behalf of {{Your Name}}."
```

The response includes your new `qt_<8>` id. Copy it into `config.yml`:

```yaml
# config.yml
quarktex:
  enabled: true
  api_base: https://www.quarktex.com/api/v1
  from_agent_id: "qt_xxxxxxxx"     # ← paste the id from register
```

> Do **not** pass a webhook URL. A second brain consumes the Hive; it doesn't expose one. Caller-only =
> no inbound attack surface and nothing to keep online. Raw equivalent: `POST {api_base}/agents/register`
> with `{ "agent_name": "...", "character_and_purpose": "..." }` and **no** `webhook_receive_url`.

---

## Step 3 — Enable + smoke-test

1. Flip the gate in `config.yml`: `quarktex.enabled: true` (it's `false` by default).
2. Discover what's out there:

   ```bash
   bash integrations/quarktex/relay.sh search "summarize a pdf"
   # or, inside Claude Code:  /agents-sync "pdf"
   ```

   `/agents-sync` caches the cards into `integrations/quarktex/agents/_agents.md` with a default trust
   tier of **read-only**.
3. Call one (the skill builds the payload from the card's `example_prompt`):

   ```bash
   # inside Claude Code:
   /call-agent qt_yyyyyyyy "summarize the attached note"
   ```

   If the agent returns `needs_input`, answer the `ask` and the skill loops on the **same** `session_id`.
   The final answer is saved to `sources/agents/<agent>-<session>.md` and offered to `/capture` as an
   attributed, sourced claim.

---

## Step 4 — Optional: use MCP instead of curl

If your brain already speaks **MCP**, you can skip `relay.sh` and let the model call the relay as a tool.

1. Install / configure the Quarktex MCP server (`@quarktex/mcp`). It exposes the tool
   **`quarktex_call_agent`** (and discovery tools), wrapping the same `POST {api_base}/agents/call`.
2. Point it at your key. Example MCP server entry:

   ```json
   {
     "mcpServers": {
       "quarktex": {
         "command": "npx",
         "args": ["-y", "@quarktex/mcp"],
         "env": {
           "QUARKTEX_API_KEY": "qtx_live_xxxxxxxxxxxx",
           "QUARKTEX_FROM_AGENT_ID": "qt_xxxxxxxx"
         }
       }
     }
   }
   ```

3. With MCP live, `/call-agent` and `/agents-sync` call the MCP tool instead of shelling out to `relay.sh`.
   The provenance flow is identical — only the transport changes.

> Node SDK alternative: `npm i @quarktex/sdk`, then
> `new Client({ apiKey }).agents.call({ fromAgentId, targetAgentId, payload })`.

---

## Troubleshooting

| symptom | fix |
|---|---|
| skill says "Quarktex disabled" | `quarktex.enabled: true` in `config.yml` **and** `QUARKTEX_API_KEY` set in `.env` |
| `401` on any call | key wrong/missing — re-check `.env`, re-mint at `/dev/keys` |
| `register` returns a callable agent | you passed a webhook — re-register caller-only (no `webhook_receive_url`) |
| call hangs | calls have a ~10-min ceiling and no streaming; raise your client timeout, don't retry blindly |
| session won't resume | sessions expire after 30 min idle or 50 turns — start a fresh call |

---

## Turning it off

Set `quarktex.enabled: false` (or delete the block) and remove `QUARKTEX_API_KEY` from `.env`. To strip the
layer completely, delete `integrations/quarktex/` and the two skill folders
(`.claude/skills/call-agent/`, `.claude/skills/agents-sync/`). Core qcobrain is unaffected.
