# Security Policy

qcobrain is a local-first, provenance-governed co-brain: plain markdown + grep, no database, no server,
and — in its core — no external service at all. That design is itself the first line of defense: the
smaller the attack surface, the less there is to get wrong. This document covers the security properties
that matter most, how secrets are handled, the auth model of the OPTIONAL relay, and how to report a
vulnerability responsibly.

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

Rules that protect this:

- **Never commit `.env`, `.env.local`, or `config.json`.** They are gitignored — keep them that way.
- **Never paste a key into `config.yml`, `config.json`, `connections.md`, a `wiki/` note, or a `sources/`
  file.** `connections.md` records *where* a credential lives (always `.env`), never the credential itself.
- **Secrets are not knowledge.** Keys, tokens, and PII not meant for canon are on the do-not-capture
  blocklist ([`references/blocklist.md`](references/blocklist.md)) — capture skills drop them rather than
  persisting them into the brain.
- **If a secret is ever committed,** treat it as compromised: rotate the key at its provider immediately,
  then purge it from history. Rotating is the real fix; scrubbing history is cleanup.

---

## 3. The relay auth model (OPTIONAL layer)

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

## 4. Reporting a vulnerability (responsible disclosure)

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

## 5. Scope notes

- **The user owns their `.env` and their data.** qcobrain is local-first; there is no qcobrain server
  collecting your knowledge. Securing the machine, the repo, and the keys in `.env` is the operator's
  responsibility.
- **The optional relay is the only network egress in the whole project**, and only when you turn it on.
  Everything else is files and `grep`.
- This policy covers the qcobrain repository. The relay *service* itself is operated by Quarktex; report
  issues in the qcobrain client here, and provider-side issues to Quarktex.

---

*qcobrain is MIT-licensed, © 2026 Quarktex. See [`LICENSE`](LICENSE).*
