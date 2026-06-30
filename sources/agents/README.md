# `sources/agents/` — captured outputs from remote agents (OPTIONAL)

**Part of the OPTIONAL remote-agents integration layer** (see `integrations/`). Core qcobrain
never writes here. This folder only fills when you invoke a remote agent through that layer
(disabled by default; gated in `config.yml`).

The autonomy gate still applies to remote writes. Anything a remote agent returns enters your
canon ONLY through cite-or-refuse (`references/kernel.md`): the raw response is captured here as
a **source**, then any fact worth keeping becomes a `wiki/` note written as an **attributed
third-party claim** ("per {{agent-name}}, as of {{date}}"). Unsourced-but-useful → `inbox/`.
Junk → dropped. A remote agent's knowledge is a third-party brain; it feeds yours only as an
attributed, sourced claim — never blended in as your own.

## Format

- One file per agent response: `{{agent-id}}-{{YYYY-MM-DD}}-{{slug}}.md`.
- Capture verbatim: the prompt sent, the response payload, the session id, and the agent card it
  came from (so the attribution is concrete).
- Register it in `sources/_sources.md` with `origin = remote agent {{agent-id}}, {{date}}`.
- The citing `wiki/` note uses `confidence: reported` and names the agent in its body.

Ships empty (`.gitkeep` only). Delete the optional integration layer and core is unaffected.
