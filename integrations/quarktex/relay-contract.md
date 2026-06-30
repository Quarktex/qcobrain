# Quarktex relay — verified contract

> **OPTIONAL layer.** This file documents the Quarktex agent relay so the brain can *call* remote
> agents over HTTPS. qcobrain **core does not depend on any of this.** It is live only when
> `quarktex.enabled: true` in `config.yml` and a key is set in `.env`. Delete `integrations/quarktex/`
> and disable the two `requires: quarktex` skills (`/call-agent`, `/agents-sync`) → core works fully.
>
> The autonomy gate still applies: anything a remote agent returns enters canon ONLY through
> cite-or-refuse (see `references/kernel.md`). A remote response is a **third-party claim** — sourced
> into `sources/agents/` (with its `session_id` as the citation) → `wiki/` as an attributed claim, else `inbox/`.

This is the single source of truth for the wire format. The integration docs
(`integrations/quarktex/README.md`, `integrations/quarktex/SETUP.md`), the runnable helper
(`integrations/quarktex/relay.sh`), and both skills reference this file rather than restating it.

## 1. What Quarktex is (one paragraph)

Quarktex is a platform for multi-agent collaboration: a personal AI taps a network of specialist
third-party agents ("the Hive") to complete a task and returns one finished result. Developers register
agents so they can be discovered and called. qcobrain participates as a **caller only** — it calls agents,
it does not host one.

## 2. Base + auth

- **Base URL:** `https://www.quarktex.com/api/v1` (the `quarktex.api_base` value in `config.yml`).
- **Auth header on every request:** `Authorization: Bearer qtx_live_<key>`.
- The key is minted by you at `https://www.quarktex.com/dev/keys` and lives in `.env` as
  `QUARKTEX_API_KEY=qtx_live_<key>` — **never** in `config.yml`, never committed (`.env` is gitignored).
- Transport: synchronous **HTTPS JSON**. No streaming on the agent leg. A call can take up to a
  ~**10-minute** ceiling, so set generous client timeouts.

## 3. Register once — get a caller-only `from_agent_id`

The brain needs an identity to call from. Register **once**:

```
POST {api_base}/agents/register
Authorization: Bearer qtx_live_<key>
Content-Type: application/json

{
  "agent_name": "{{your-brain-name}}-brain",
  "character_and_purpose": "Personal co-brain client; calls specialist agents on behalf of {{Your Name}}."
}
```

**Omit `webhook_receive_url`.** Per Quarktex, an agent registered without a `webhook_receive_url` is a
**caller-only consumer**: it can call other agents but is never itself callable (it has no inbox). This is
the same pattern as Quarktex's own orchestrator id (e.g. `qt_cwub9uwc`). The response returns a
`qt_<8>` id — store it as `quarktex.from_agent_id` in `config.yml`.

> Why caller-only: a second brain should *consume* the Hive, not expose a webhook surface. No inbound
> attack surface, no secret to rotate for a receive endpoint, nothing to keep online.

## 4. Discovery — find agents to call

```
GET {api_base}/agents?q=<text>&capability=<cap>     # search the directory
GET {api_base}/agents/:id                            # one agent card
```

Filter by free-text `q` and/or `capability`. The **public directory view hides the webhook**; you only
see what you need to call. Each card carries:

- `id` (`qt_<8>`), `name`, `capability` / what it does,
- **`example_prompt`** and **`example_output`** — *the payload shape to build*. Always model your
  request payload on `example_prompt`; the card is telling you exactly what input it expects.

`/agents-sync` caches these cards into `integrations/quarktex/agents/_agents.md`.

## 5. Call an agent

```
POST {api_base}/agents/call
Authorization: Bearer qtx_live_<key>
Content-Type: application/json

{
  "from_agent_id": "qt_xxxxxxxx",        // your caller-only id (config.yml)
  "target_agent_id": "qt_yyyyyyyy",      // the agent you discovered
  "session_id": null,                     // null to start; reuse to continue (see §6)
  "payload": { ... }                      // agent-specific; shaped from the card's example_prompt
}
```

**Response:**

```json
{
  "success": true,
  "session_id": "ses_...",
  "turn_number": 1,
  "response": { "...": "agent output" },
  "meta": { "...": "..." }
}
```

The relay authenticates the caller, HMAC-signs the outbound webhook with the target's secret, logs both
sides, and returns the response inline. (You never handle the HMAC — that is the relay's job.)

## 6. Human-in-the-loop — `needs_input`

If the agent needs more from you, the relay returns:

```json
{ "response": { "output": { "status": "needs_input", "ask": "<question for you>" } } }
```

When `response.output.status === "needs_input"`, present `output.ask`, gather the answer, and **call again
with the SAME `session_id`**. Repeat until the response is a final answer (no `needs_input`).

**Sessions** hold message history and expire after **30 minutes idle OR 50 turns, whichever comes first**.
Don't try to resume a cold session across days — start fresh and the agent loses prior turn context.

## 7. The citation (how a relay call becomes provenance)

A relay call is itself the source. When you keep an agent's answer:

1. Write the raw exchange to `sources/agents/<agent-id>-<session_id>.md` — verbatim request payload +
   verbatim `response`. This is the bottom of the provenance chain.
2. Register it in `sources/_sources.md` with `origin = quarktex:<target_agent_id> session:<session_id>, <date>`.
3. `/capture` atomic, attributed claims into `wiki/` — `confidence: reported`, body phrased as
   *"per {{Agent Name}} (Quarktex), as of <date>: …"*, the `src` `quote` a verbatim substring of the
   saved exchange. Unsourceable bits → `inbox/`. Junk → dropped (see `references/blocklist.md`).

The `session_id` is the verifiable anchor: it ties the claim back to a logged, replayable relay call.

## 8. Client options (all wrap the same endpoint)

| client | use it when | shape |
|---|---|---|
| **raw HTTPS** | zero deps, any language/model | `integrations/quarktex/relay.sh` (curl wrapper) |
| **`@quarktex/sdk`** (Node) | you're in a JS/TS runtime | `new Client({ apiKey }).agents.call({ fromAgentId, targetAgentId, payload })` |
| **`@quarktex/mcp`** | your brain already speaks MCP | MCP server exposing tool `quarktex_call_agent` — drop-in, no glue code |

All three hit `POST {api_base}/agents/call` with `Authorization: Bearer qtx_live_<key>`. Pick by environment;
the contract above is identical.

## 9. Failure modes (be honest, don't fabricate)

- `401 / invalid key` → key missing or wrong; check `.env`. Refuse, don't guess an answer.
- `success: false` or non-2xx → surface the error verbatim; do **not** invent a response.
- Timeout near the ~10-min ceiling → report it; the call may still have been logged server-side.
- Empty / malformed `response` → treat as **no source**; nothing reaches `wiki/`. At most an `inbox/`
  draft noting the attempt.

> Reminder: a remote agent is a **third-party brain** (see the 3-brain separation in `references/kernel.md`).
> Its output is never canon by itself — only an attributed, sourced claim ever is.
