# STATE — current snapshot

> The always-fresh "where things stand" file. Per the read order in `AGENTS.md`, a new session
> reads this early to get instant context. Per the update cadence, **refresh it at the END of any
> session that changed the business or the OS.** Ships as a template of `{{placeholders}}`;
> `/onboard` seeds it and you keep it warm thereafter.
>
> **Last updated: {{YYYY-MM-DD}}.**

## Business ({{Your Business}}) — now
- **Stage:** {{idea / beta / launched / scaling}}. **{{traction in one line}}** (e.g. paying
  customers, MRR, usage).
- **Money:** {{cash / credits / revenue}} — the runway in one line.
- **Platform / context:** {{accelerator, program, employer, or "independent" — and any deadline
  clock that's running}}.
- **Positioning:** {{the current one-liner + who it's for}}.
- **Top bottlenecks:** {{the 1-3 things most in the way right now}}.

## Priorities → `context/priorities.md`
- This window: {{the 1-2 big rocks in flight right now}}.

## Brain (qcobrain) — now
- **Knowledge:** {{N}} wiki notes, {{S}} sources. Last integrity sweep (`/wiki-doctor`):
  {{GREEN / drift found / not yet run}}.
- **Recent captures:** {{newest sources/topics added — what the brain just learned}}.
- **Operate via:** `AGENTS.md` (any model) / slash skills `/recall` `/capture` `/wiki-doctor`
  (Claude Code).
- **Optional layers:** remote-agent relay {{enabled / disabled}} (`config.yml`); TTS provider
  {{none / macos-say / ...}}.

## Open threads / to confirm
- {{Live questions, half-made decisions, things you said you'd verify. The stuff a future session
  must not assume is settled.}}

## Next best actions
1. {{The single highest-leverage next move.}}
2. {{The next one.}}
3. {{The next one.}}
