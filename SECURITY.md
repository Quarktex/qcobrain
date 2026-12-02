# Security Policy

qcobrain is a local-first, provenance-governed co-brain. The brain is plain markdown + grep with no
database and, in its core, no external service at all. Version 0.3 adds an optional local app: a
server that listens only on this computer and talks to the model provider and the apps the owner
connects. This document covers the security properties that matter most, how secrets are handled,
the local app, the auth model of the OPTIONAL relay, and how to report a vulnerability responsibly.

---

## 1. Provenance integrity is a security property

qcobrain's central guarantee — **every factual claim traces to a verbatim source** — is not just a quality
bar; it is a defense against a specific attack: **knowledge poisoning.** A second brain that will confidently
state an unsourced "fact" can be steered by anyone who can get text in front of it. qcobrain refuses that by
construction:

- **Cite-or-refuse on every write.** Nothing reaches `wiki/` unless its `src` `quote` re-resolves
  **verbatim** in a `sources/` file. An attacker can't inject a "fact" without also injecting a source that
  literally contains it — and that source is then visible, hashed, and auditable.
- **Sources are tamper-evident.** Every source is registered in `sources/_sources.md` with a `sha256[:12]`
  content hash. `/wiki-doctor` re-resolves every quote and flags drift, so silent edits to a source — or to
  a note's quote — surface on the next integrity sweep.
- **Never edit a source to match a note.** The source is ground truth; if a quote drifts, the *note* is
  wrong, never the source. This prevents "fixing" provenance by rewriting the evidence.
- **Write-origin isolation.** Every note carries `origin: user-directed | agent-generated`. Autonomous
  loops may only touch `agent-generated` notes; `user-directed` and `pinned: true` notes are immune — so an
  automated process can't quietly rewrite what a human asserted.
- **Third-party knowledge is fenced.** Anything an outside party or remote agent returns enters canon only
  as an *attributed* claim (*"per {{Name}}, as of <date>: …"*) with a re-resolvable quote — never as your
  ground truth (the 3-brain separation in [`references/kernel.md`](references/kernel.md)).

If you find a way to get an **unsourced or fabricated claim to pass the gate into `wiki/`** — that is a
security bug, not just a quality bug. Report it (see §4).

---

## 2. Secrets live in `.env`, never in config

qcobrain keeps a hard wall between **configuration** (tracked, shareable, no secrets) and **secrets**
(untracked, never committed).

- **`config.yml`** is tracked and committed with safe, everything-off defaults. It carries brain-behavior
  knobs and the relay's on/off gate — but **no secrets, ever.**
- **`config.json`** (copied from `config.example.json`) is gitignored. It binds the brain to a
  model/provider adapter. It still holds **no secrets** — only adapter names and modes.
- **`.env`** (copied from `.env.example`) is gitignored and is the **only** home for credentials: model API
  keys, the TTS provider key, and the relay key. It is listed in [`.gitignore`](.gitignore) alongside
  `.env.local` and `config.json`.

**Keys pasted into the app** (model API keys, the Composio key) are stored in the brain's
`.qcobrain/secrets.json`, written with file mode 600. The whole `.qcobrain/` folder is gitignored by a
`.gitignore` of its own and by the brain's `.gitignore`. Lookup order is: environment variable, then
`.qcobrain/secrets.json`, then `.env`. The app shows only the last four characters of a stored key.

Rules that protect this:

- **Never commit `.env`, `.env.local`, `config.json`, or anything in `.qcobrain/`.** They are gitignored — keep them that way.
- **Never paste a key into `config.yml`, `config.json`, `connections.md`, a `wiki/` note, or a `sources/`
  file.** `connections.md` records *where* a credential lives (always `.env`), never the credential itself.
- **Secrets are not knowledge.** Keys, tokens, and PII not meant for canon are on the do-not-capture
  blocklist ([`references/blocklist.md`](references/blocklist.md)) — capture skills drop them rather than
  persisting them into the brain.
- **If a secret is ever committed,** treat it as compromised: rotate the key at its provider immediately,
  then purge it from history. Rotating is the real fix; scrubbing history is cleanup.

---

## 3. The local app (v0.3)

The app (`npx qcobrain`, `npm start`, or a start script) is a Node server for one person on one
computer.

- **Network.** It binds to `127.0.0.1` only. Every request must name this machine in its `Host`
  header (which blocks DNS rebinding), requests with a foreign `Origin` or
  `Sec-Fetch-Site: cross-site` are refused, and every state-changing API call must carry an
  `x-qcobrain: 1` header, which a page on another site cannot add without a CORS preflight that
  the server never grants. Pages are served with a strict Content Security Policy
  (`script-src 'self'`, `frame-ancestors 'none'`).
- **Tokens.** The MCP endpoint (`/mcp/<token>`) and webhooks (`/hooks/<name>?token=`) each use a
  random secret stored in `.qcobrain/`. A model run through Claude Code or Codex gets a one-run MCP
  token that stops working when the run ends.
- **The write rules are code, not prompts.** Every tool call from every model goes through
  `app/brain/governed.js`: no paths outside the brain, no dot-folders, no program files, sources
  immutable, capture only of text that was really seen. See [UPDATING.md](UPDATING.md), Part 1.
- **Outside actions need approval.** App actions that send, post, create, change or delete wait for
  the owner in the Inbox, unless an automation's own file pre-approves that exact action.
- **Web fetches** refuse private, loopback and link-local addresses, and re-check every redirect.
- **Account engines.** qcobrain never collects, stores or relays Claude.ai or ChatGPT credentials.
  Sign-in happens inside Claude Code (`claude auth login`) or Codex (`codex login`). qcobrain starts
  Claude Code with its built-in tools switched off (`--tools ""`), only the brain's MCP tools
  allowed, and the owner's own Claude Code settings and hooks not loaded (`--setting-sources ""`).
  Codex runs with `--sandbox read-only`. API keys in the environment are removed from what these
  child processes see, so they use the account sign-in.
- **What leaves the computer.** Questions and the notes CiteGate selects go to the model provider
  you connect (nothing, for a local model). App calls go to Composio with your key, when you set
  one. Pages a model fetches with `web_fetch`. A version check against the npm registry at start,
  which you can turn off with `"updates": {"check": false}` in `.qcobrain/config.json`.

---

## 4. The relay auth model (OPTIONAL layer)

The remote-agent relay under `integrations/quarktex/` is **off by default** and gated by a single switch
(`quarktex.enabled` in `config.yml`). Core qcobrain never touches it. When you do enable it, its security
posture is deliberately narrow — full detail in [`docs/agent-layer.md`](docs/agent-layer.md) and
[`integrations/quarktex/relay-contract.md`](integrations/quarktex/relay-contract.md).

- **Caller-only identity — no inbound surface.** The brain registers **without** a `webhook_receive_url`,
  so it can *call* agents but is never itself callable. It has no inbox, no inbound webhook, and nothing to
  keep online — there is no receive endpoint to attack or to authenticate.
- **Bearer-token auth over HTTPS.** Every request sends `Authorization: Bearer qtx_live_<key>`. The key is
  minted by you at the provider, lives in `.env` as `QUARKTEX_API_KEY`, and is sent only to the relay base
  URL (`config.yml` → `quarktex.api_base`) over TLS.
- **Outbound signing is the relay's job, not yours.** The relay authenticates the caller and signs the
  outbound call to the target agent on your behalf. The brain never handles a target's signing secret, so
  there is no per-agent secret for you to store or rotate.
- **Least privilege by trust tier.** Every remote agent carries a trust tier — `deny` / `read-only` /
  `read-write` — tracked in `connections.md` and `integrations/quarktex/agents/_agents.md`. New agents
  default to `read-only`; `read-write` (which lets sourced output auto-route through `/capture`) is granted
  deliberately, never by default. Unlisted agents are `deny`.
- **No remote write authority.** A relay response is a *third-party brain* talking. It is never canon by
  itself; it becomes knowledge only as an attributed, sourced claim through cite-or-refuse, anchored to a
  logged, replayable `session_id`. A compromised or malicious remote agent can at most produce an
  *attributed* claim you can audit — it cannot inject ground truth.
- **Fail closed.** On a `401`, a `success: false`, a timeout, or an empty/malformed response, the layer
  produces **no source** and nothing reaches `wiki/`. The skills also refuse outright (with a setup pointer)
  whenever the gate is off or the key is missing — they never half-run.

To remove the layer entirely: set `quarktex.enabled: false`, delete `integrations/quarktex/`, remove the
two optional skills, and delete `QUARKTEX_API_KEY` from `.env`. Core is unaffected.

---

## 5. Reporting a vulnerability (responsible disclosure)

**Please do not open a public issue, PR, or discussion for a security vulnerability.** Public disclosure
before a fix puts every user at risk.

Instead, report it privately:

- **Preferred:** open a private security advisory via this repository's GitHub **"Security" → "Report a
  vulnerability"** (GitHub private vulnerability reporting), or
- **Email:** `security@quarktex.com` with subject `qcobrain security`.

Please include, as best you can:

- a clear description of the issue and its impact,
- step-by-step reproduction (a minimal repo state, the files/skills involved, exact commands),
- the version / commit you observed it on, and
- any suggested remediation.

Examples of what we especially want to hear about: a path that gets an **unsourced or fabricated claim into
`wiki/`**; a way to make a capture or loop skill **persist a secret** into `sources/`, `wiki/`, or a
committed file; the relay layer **leaking `QUARKTEX_API_KEY`** or behaving as if callable; or any skill or
script that executes untrusted input or writes outside its intended paths.

**What to expect:** we aim to acknowledge a report within a few business days, work with you on a fix and a
coordinated disclosure timeline, and credit you in the release notes if you'd like. We ask that you give us
reasonable time to ship a fix before any public disclosure, and that you avoid accessing or modifying data
that isn't yours while investigating.

---

## 6. Scope notes

- **The user owns their `.env` and their data.** qcobrain is local-first; there is no qcobrain server
  collecting your knowledge. Securing the machine, the repo, and the keys in `.env` is the operator's
  responsibility.
- **Network egress is opt-in.** The brain on its own is files and `grep`. The app talks to the
  model provider you connect, to Composio if you add a key, to pages a model fetches, and to the npm
  registry for the update check (section 3). The optional relay talks to Quarktex only when you
  turn it on.
- This policy covers the qcobrain repository. The relay *service* itself is operated by Quarktex; report
  issues in the qcobrain client here, and provider-side issues to Quarktex.

---

*qcobrain is MIT-licensed, © 2026 Quarktex. See [`LICENSE`](LICENSE).*
