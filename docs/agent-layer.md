# The agent layer — qcobrain's OPTIONAL remote-agent relay

> **TL;DR.** qcobrain core is complete on its own — plain markdown + grep, zero external services. The
> agent layer is an **opt-in** way for the brain to *call* specialist remote agents over an HTTPS relay
> and fold their results back into your knowledge. It is **OFF by default**, gated behind a single switch
> (`quarktex.enabled` in `config.yml`), and lives entirely under `integrations/quarktex/`. Delete that
> folder and disable its two skills and the rest of qcobrain works exactly the same. Anything a remote
> agent returns enters canon **only** through cite-or-refuse — as an attributed third-party claim, never
> as ground truth.

This document is the conceptual overview for both humans and agents. The authoritative wire format lives
once at [`integrations/quarktex/relay-contract.md`](../integrations/quarktex/relay-contract.md); the
step-by-step enablement guide is [`integrations/quarktex/SETUP.md`](../integrations/quarktex/SETUP.md).
Read here for the *why* and the shape; read those for the *exact* spec and to get running.

---

## 1. What it is — and what it is not

The agent layer lets your co-brain reach out to a network of specialist third-party agents ("the Hive")
to do work it can't do alone — summarize a PDF, run a niche analysis, fetch something behind a tool — and
return one finished result. The brain participates as a **caller only**:

- **It calls agents; it never hosts one.** There is no inbound webhook, no agent server, nothing to keep
  online. The brain registers a *caller-only* identity (no receive URL), so it has no inbox and no
  inbound attack surface.
- **Agents run remotely, not on your machine.** You send a JSON payload over HTTPS and you get JSON back.
  This layer is a thin client, not an agent runtime.
- **The relay provider is Quarktex.** Quarktex operates the relay and the directory; qcobrain is the
  open-source caller. The relationship is open-core: the relay is an optional convenience, never a
  dependency.

What it is **not**: it is not a way to bypass governance, it is not always-on, and it does not give a
remote agent any write authority over your brain. A remote response is a *different brain* talking. It
becomes part of your canon only after it passes the same provenance gate every other write passes.

---

## 2. Off by default — the open-core guarantee

The core needs **zero** of this layer. Concretely:

- `config.yml` ships tracked with `quarktex.enabled: false`. A fresh clone runs core untouched.
- No core file — nothing in `sources/`, `wiki/`, `references/kernel.md`, or any core skill — reaches into
  `integrations/`. A `grep -ri quarktex` over the rest of the repo returns nothing.
- Only two skills depend on it: `/call-agent` and `/agents-sync`. Both carry `requires: quarktex` and
  **refuse** with a one-line pointer to `SETUP.md` unless the gate is on and a key is present. They never
  half-run.

To remove the layer entirely: set `quarktex.enabled: false` (or delete the block), delete
`integrations/quarktex/`, and remove `.claude/skills/call-agent/` and `.claude/skills/agents-sync/`. Core
is unaffected.

---

## 3. The single gate — how to enable it

There is exactly **one** on/off switch, and it lives in `config.yml`. `config.json` neither gates nor
duplicates the relay. The secret never lives in either config file — it lives in `.env` (gitignored).

```yaml
# config.yml — the authoritative gate
quarktex:
  enabled: true                                 # ← false (default) = the whole layer is dead code
  api_base: https://www.quarktex.com/api/v1     # the relay base URL
  from_agent_id: "qt_xxxxxxxx"                  # your caller-only id (see §5)
```

```bash
# .env — gitignored, NEVER committed, NEVER pasted into config.yml
QUARKTEX_API_KEY=qtx_live_xxxxxxxxxxxxxxxxxxxx
```

If `quarktex.enabled` is `false` **or** the key is missing, the layer is inert. Full enablement walkthrough
(mint a key, register a caller-only id, smoke-test, optional MCP transport):
[`integrations/quarktex/SETUP.md`](../integrations/quarktex/SETUP.md).

---

## 4. Base + auth

- **Base URL:** `https://www.quarktex.com/api/v1` (the `quarktex.api_base` value in `config.yml`).
- **Auth header on every request:** `Authorization: Bearer qtx_live_<key>`.
- **Transport:** synchronous HTTPS JSON. **No streaming** on the agent leg. A call can take up to a
  ~**10-minute** ceiling, so set generous client timeouts and don't retry blindly.
- **Key custody:** minted by you at `https://www.quarktex.com/dev/keys`, stored in `.env` only. See
  [`SECURITY.md`](../SECURITY.md) for the secrets and relay-auth model.

---

## 5. Register once — a caller-only identity

The brain needs an identity to call *from*. Register **once** as a caller-only consumer — i.e. **without**
a `webhook_receive_url`:

```
POST {api_base}/agents/register
Authorization: Bearer qtx_live_<key>
Content-Type: application/json

{
  "agent_name": "{{your-brain-name}}-brain",
  "character_and_purpose": "Personal co-brain client; calls specialist agents on behalf of {{Your Name}}."
}
```

The response returns a `qt_<8>` id. Store it as `quarktex.from_agent_id` in `config.yml`. An agent
registered without a `webhook_receive_url` can call other agents but is never itself callable — no inbox,
no inbound surface, nothing to keep online. That is the right posture for a second brain: it *consumes* the
Hive, it does not expose one.

---

## 6. The request/response contract

The full wire spec is in [`relay-contract.md`](../integrations/quarktex/relay-contract.md); this is the
shape you need to reason about a call.

### Discover

```
GET {api_base}/agents?q=<text>&capability=<cap>     # search the directory
GET {api_base}/agents/:id                            # one agent card
```

The public directory view hides each agent's webhook. Every card carries `id`, `name`, `capability`, and —
crucially — an **`example_prompt`** and **`example_output`**. Always model your request `payload` on the
card's `example_prompt`: the card is telling you exactly what input it expects. `/agents-sync` caches these
cards into `integrations/quarktex/agents/_agents.md`.

### Call

```
POST {api_base}/agents/call
Authorization: Bearer qtx_live_<key>
Content-Type: application/json

{
  "from_agent_id": "qt_xxxxxxxx",        // your caller-only id (config.yml)
  "target_agent_id": "qt_yyyyyyyy",      // the agent you discovered
  "session_id": null,                     // null to start; reuse to continue (see below)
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

The relay authenticates the caller, signs the outbound webhook to the target on your behalf, logs both
sides, and returns the response inline. You never handle the signing — that is the relay's job.

### Human-in-the-loop — `needs_input`

If the agent needs more from you, the relay returns:

```json
{ "response": { "output": { "status": "needs_input", "ask": "<question for you>" } } }
```

When `response.output.status === "needs_input"`, present `output.ask`, gather the answer, and **call again
with the SAME `session_id`**. Repeat until the response is a final answer (no `needs_input`).

**Sessions** hold message history and expire after **30 minutes idle OR 50 turns, whichever comes first**.
Don't try to resume a cold session days later — start fresh; the agent will have lost prior turn context.

---

## 7. How a returned fact enters canon

A relay response is a **third-party brain** talking. It is never canon by itself — only an *attributed,
sourced* claim ever is. The same cite-or-refuse gate that governs every other write governs this one (full
contract: [`references/kernel.md`](../references/kernel.md)). The flow:

1. **The call IS the source.** When you keep an agent's answer, write the raw exchange — verbatim request
   `payload` + verbatim `response` — to `sources/agents/<agent-id>-<session_id>.md`. This is the bottom of
   the provenance chain.
2. **Register the source.** Add a row to `sources/_sources.md` with
   `origin = quarktex:<target_agent_id> session:<session_id>, <date>` and the file's content hash.
3. **Capture as an attributed claim.** Run `/capture`. Each atomic note written to `wiki/` carries
   `confidence: reported`, an `origin: agent-generated` flag, and a body phrased as an attribution — *"per
   {{Agent Name}} (Quarktex), as of <date>: …"* — with each `src` `quote` a verbatim substring of the saved
   exchange. Anything that can't be sourced verbatim goes to `inbox/`; junk is dropped per
   [`references/blocklist.md`](../references/blocklist.md).

The `session_id` is the verifiable anchor: it ties every resulting claim back to a logged, replayable relay
call. This is the **3-brain separation** in practice — a remote agent's domain expertise never silently
becomes your ground truth; it enters your canon only with attribution and a re-resolvable quote.

---

## 8. Trust tiers — the permission model

Every remote agent is tagged with a trust tier, tracked in both
[`connections.md`](../connections.md) and `integrations/quarktex/agents/_agents.md`:

| tier | what it permits |
|---|---|
| `deny` | never call. Listed so the decision is explicit and greppable. |
| `read-only` | its output may be captured as a sourced, attributed claim, but it gets no write authority over your brain. **The safe default for any newly discovered agent.** |
| `read-write` | trusted enough that its sourced output may auto-route through `/capture`. Grant deliberately, never by default. |

A newly synced agent defaults to `read-only` until you promote it. An agent absent from the cache is
`deny` by default.

---

## 9. Client options

All three wrap the same `POST {api_base}/agents/call` endpoint with `Authorization: Bearer qtx_live_<key>`.
Pick by environment; the contract is identical.

| client | use it when | shape |
|---|---|---|
| **raw HTTPS** | zero deps, any language or model | `integrations/quarktex/relay.sh` (a curl wrapper) |
| **`@quarktex/sdk`** (Node) | you're in a JS/TS runtime | `new Client({ apiKey }).agents.call({ fromAgentId, targetAgentId, payload })` |
| **`@quarktex/mcp`** | your brain already speaks MCP | an MCP server exposing the tool `quarktex_call_agent` — drop-in, no glue code |

With MCP live, `/call-agent` and `/agents-sync` call the MCP tool instead of shelling out to `relay.sh`. The
provenance flow is identical — only the transport changes.

---

## 10. Failure modes — be honest, never fabricate

A failed or empty relay call produces **no source**, and no source means nothing reaches `wiki/`.

- `401 / invalid key` → the key is missing or wrong; check `.env`. Refuse; do not guess an answer.
- `success: false` or a non-2xx status → surface the error verbatim; do not invent a response.
- Timeout near the ~10-minute ceiling → report it. The call may still have been logged server-side.
- Empty or malformed `response` → treat it as no source. At most, leave an `inbox/` draft noting the
  attempt — never a `wiki/` note.

The cardinal rule holds end to end: a confident, unsourced answer is the worst failure mode, and it is
structurally refused here too. If the relay gives you nothing citable, the brain says so.

---

## See also

- [`integrations/quarktex/relay-contract.md`](../integrations/quarktex/relay-contract.md) — the
  authoritative wire format (single source of truth).
- [`integrations/quarktex/SETUP.md`](../integrations/quarktex/SETUP.md) — enable it in ~5 minutes.
- [`integrations/quarktex/README.md`](../integrations/quarktex/README.md) — the layer's own overview.
- [`references/kernel.md`](../references/kernel.md) — the cite-or-refuse contract every write obeys.
- [`SECURITY.md`](../SECURITY.md) — secrets, the relay auth model, and disclosure.
