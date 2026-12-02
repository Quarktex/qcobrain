<div align="center">

<img src="ui/brand/logo-icon.svg" width="64" height="64" alt="">

# qcobrain

### A second brain that cites its sources.

Ask it about your work and get an answer with the exact quote it came from, or a plain
"that isn't sourced yet". It runs on your computer, with the model you choose, and it can keep
working for you on a schedule.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node 20.10+](https://img.shields.io/badge/node-%3E%3D20.10-3c873a.svg)](#start-in-one-minute)
[![Runs locally](https://img.shields.io/badge/runs-locally-E76F2A.svg)](#privacy-and-security)
[![Any model](https://img.shields.io/badge/model-any-purple.svg)](#connect-a-model)

[Start](#start-in-one-minute) · [Connect a model](#connect-a-model) · [Loops and workflows](#loops-and-workflows) · [Apps](#apps) · [Update rules](UPDATING.md) · [Docs](#documentation)

</div>

---

## Start in one minute

You need [Node.js](https://nodejs.org) 20.10 or newer. Pick one:

**npm**

```bash
npx qcobrain
```

**Download**

Download the zip from the [releases page](https://github.com/Quarktex/qcobrain/releases/latest),
unzip it, and double-click `start.command` (macOS) or `start.bat` (Windows), or run `./start.sh`
(Linux). The first time, macOS may block the file because it is not from the App Store: open
System Settings, then Privacy & Security, and click Open Anyway (on older macOS, right-click the
file and choose Open). Windows may warn you too: choose Run, or More info and then Run anyway.

**git**

```bash
git clone https://github.com/Quarktex/qcobrain.git
cd qcobrain
npm install
npm start
```

The app opens at `http://127.0.0.1:4747`. With npm or the zip, your brain is created at
`~/qcobrain`, apart from the program, so updates never touch it. With git, the clone is your
brain, which suits working on it in an IDE.

Then press **Connect a model**, and ask your first question. The brain starts with a few
`EXAMPLE-` notes about a made-up company, so you can see a cited answer before you add anything.

---

## Connect a model

One Connect button, four ways in:

| Option | What you need | How it works |
|---|---|---|
| **Claude account** | Claude Code, signed in | qcobrain starts Claude Code on your computer with only your brain's tools attached. You sign in inside Claude Code; qcobrain never sees your password or token. |
| **ChatGPT account** (preview) | Codex CLI, signed in | The same, through the Codex CLI. qcobrain runs Codex apart from your own Codex settings, with its shell, browser and plugins off, so it reaches only your brain's tools. |
| **On this computer** | Ollama or LM Studio | Private and free. Models with tool calling work best. |
| **API key** | A key from Anthropic, OpenAI, Google Gemini, OpenRouter, Groq, xAI, Mistral, DeepSeek or Together, or any OpenAI-compatible URL | Keys are stored only on your computer, in your brain's `.qcobrain/` folder, which git ignores. |

With an Anthropic key, qcobrain uses adaptive thinking with an effort level you choose, caches
the prompt between turns, and turns on Anthropic's server-side fallback, so a request one model
declines can be finished by another (Opus, Sonnet and Fable models).

---

## What it does

- **Answers with receipts.** Every answer comes from notes that pass CiteGate: the quote is
  re-found, word for word, in a source file whose hash still matches. Under each answer,
  **Checked by qcobrain** lists the notes it cited and whether they verified.
- **Saves what you tell it.** Say "remember that we priced the pro plan at 49 dollars", and it
  stores your exact words as a source, then writes a note that cites them.
- **Shows, not only tells.** When a table, chart, form or a few follow-up buttons help, the answer
  includes one, through [OpenUI](https://github.com/thesysdev/openui).
- **Works on a schedule.** Loops and workflows run while the app is open (below).
- **Reaches your apps.** Gmail, Slack, GitHub, Notion, Google Calendar and many more, through your
  own [Composio](https://composio.dev) key.
- **Asks before it acts.** Anything that would send, post or change something outside the brain
  waits for your OK in the Inbox.
- **Works inside your other AI tools.** Claude Code, Claude Desktop, Cursor and Codex can use the
  same brain, under the same rules, over MCP.

---

## The cite-or-refuse idea

Memory without provenance rots. A guess written down today gets cited as a fact next month. So
qcobrain has one hard rule for every read and every write: a claim has to trace to a real source,
or it does not go in.

**An ordinary assistant with memory:**

```text
You:  What did we decide our launch price was?
Bot:  Your launch price is $49/month.        <- sounds sure. is it true? nobody can tell.
```

**qcobrain, when the fact is not sourced yet:**

```text
You:  What did we decide our launch price was?
qco:  I don't have a sourced note for the launch price. Nothing in wiki/ cites it.
      Tell me the decision and I'll save it, with your words as the source.
```

**qcobrain, when it is:**

```text
You:  What did we decide our launch price was?
qco:  $49 a month per seat [2026-05-02-launch-price].
      src: sources/pricing-call.md, "we're going out at forty-nine a month per seat"
```

Writes follow the same rule: a sourced claim becomes a note in `wiki/`, an unsourced one worth
keeping waits in `inbox/`, and junk is dropped.

---

## Loops and workflows

A **loop** is an agent with standing instructions. A **workflow** is a fixed list of steps. Both
are plain markdown files in your brain, both run on a schedule, when a folder changes, when the
brain changes, or when a webhook calls them, and both follow the same rules as chat.

```markdown
---
name: daily-brief
description: Every weekday morning, a short brief of what matters today
enabled: false
schedule: weekdays 08:00
tools: [brain, notify]
writes: inbox
---
Read context/priorities.md and the notes changed in the last day. Write a short brief to
inbox/daily-brief-<date>.md, citing a note id for every fact, then notify me with the top three.
```

```markdown
---
name: email-digest
schedule: weekdays 18:00
writes: inbox
steps:
  - id: mail
    app: GMAIL_FETCH_EMAILS
    args: { query: "newer_than:1d", max_results: 25 }
  - id: digest
    agent: "Summarize these emails into inbox/email-digest-{{today}}.md: {{mail.output}}"
  - notify: "{{digest.output}}"
---
```

Create them in the Automations page (start from a template), ask for one in chat ("set up a daily
brief at 8am"), or write the file yourself. The safety rules, in short:

- Agents can draft automations, but only switched off. You turn them on.
- An automation writes only where its `writes:` level allows, never changes your own notes, and
  never creates or triggers other automations.
- Anything that sends or changes something in your apps waits in the Inbox, unless you pre-approve
  that exact action for that automation with `auto_approve:`.

The full rules: [UPDATING.md](UPDATING.md). File format: [loops/README.md](loops/README.md) and
[workflows/README.md](workflows/README.md).

---

## Apps

1. Get a free API key at [platform.composio.dev](https://platform.composio.dev).
2. Paste it on the **Apps** page.
3. Press **Connect** on an app and sign in to it in the tab that opens.

Your key and your app sign-ins belong to your own Composio account. Reading runs straight away;
anything that sends, posts, creates, changes or deletes waits for you.

---

## Use your brain from other AI tools

```bash
qcobrain connect
```

prints the exact setup for Claude Code, Claude Desktop, Cursor and Codex on your machine (the
Settings page shows the same). The brain is served over MCP with the same tools and rules as the
app, and app actions from those tools wait in the same Inbox.

---

## Command line

| Command | What it does |
|---|---|
| `qcobrain` | Start the app and open it in your browser |
| `qcobrain init [folder]` | Create a new brain |
| `qcobrain ask "question"` | Ask from the terminal, with the connected model |
| `qcobrain search "query"` | CiteGate search, verified notes only, no model involved |
| `qcobrain verify [note-id]` | Check every citation, or one note's |
| `qcobrain ledger commit` / `audit` | Seal your sources in the hash ledger, or check them against it |
| `qcobrain automations` | List loops and workflows |
| `qcobrain run <name>` | Run one now and print what it did |
| `qcobrain mcp` | Serve the brain over MCP (stdio) |
| `qcobrain connect` | Show how to plug the brain into other AI tools |
| `qcobrain doctor` | Check the setup |
| `qcobrain update [--check]` | Update qcobrain; never touches your content |

Options: `--brain <folder>` (or `QCOBRAIN_BRAIN`), `--port <n>`, `--no-open`. A new or empty
folder becomes a brain the first time you use it; a folder that already holds other files is
refused. From a git clone without a global install, run `node bin/qcobrain.js <command>`.

---

## Works without the app too

The brain is plain markdown. Open the folder in any agentic IDE and point the model at
[AGENTS.md](AGENTS.md), the operating contract. In Claude Code, the slash commands are ready:
`/onboard` (a short interview that fills `context/`), `/capture`, `/recall`, `/review` after a
session, and `/wiki-doctor` and `/curator` weekly. See [docs/skills.md](docs/skills.md).

The original Python engine is still here, with no dependencies:

```bash
python3 -m engine "what did I decide about pricing" --brain . --trust self
python3 -m engine.ledger commit --brain .
python3 -m engine.ledger audit  --brain .
```

The app's CiteGate is a JavaScript port of it, tested to give the same results on the same brain
(`npm test`).

### The CiteGate engine

[CiteGate](https://github.com/Quarktex/citegate) re-checks every cited quote at query time against
its content-hashed source, and returns typed refusals (`missing-source`, `hash-drift`,
`quote-drift`) instead of unverifiable context. It walks the link graph by trust tier
(`self`, then `own-artifact`, `audit`, `third-party`), packs proof-carrying blocks into a token
budget, and keeps a Merkle ledger so an audit can name exactly which source changed.

Benchmarked against the Mem0 SDK on the same corpus: 92% gold-fact recall (a tie) with zero LLM
calls and about 200 times lower retrieval latency. Under source tampering, Mem0 and flat-file
memory served unverifiable context on 100% of affected queries; the gate served 0% and named every
tampered source. [Benchmark and method](https://github.com/Quarktex/citegate#benchmark).

---

## Privacy and security

- The app listens on `127.0.0.1` only. It refuses requests from other sites and from other host
  names, and every request that changes something must come from the app itself.
- Your notes, chats, run logs and keys stay on your computer. Questions go to the model provider
  you connect; app actions go to Composio with your key.
- qcobrain never asks for, stores or passes on your Claude or ChatGPT credentials. Account
  sign-in happens inside Claude Code or Codex.
- Webhooks and the MCP endpoint each need their own secret token.

More in [SECURITY.md](SECURITY.md).

---

## How it fits together

```text
browser: OpenUI chat, Connect, Apps, Automations, Inbox, Brain, Settings
   |  AG-UI events over HTTP (127.0.0.1 only)
local server (Node, one dependency: the Anthropic SDK)
   |-- engines: Claude Code | Codex CLI | Anthropic API | any OpenAI-compatible API
   |-- governed tools: brain, web, apps (Composio), automations, notify
   |-- CiteGate: retrieval, verification, ledger (JavaScript port of engine/)
   |-- scheduler: loops, workflows, approvals, notifications
   '-- MCP: the same tools for Claude Code, Claude Desktop, Cursor, Codex
your brain: plain markdown folders (wiki/, sources/, inbox/, loops/, workflows/, ...)
```

Design notes: [ARCHITECTURE.md](ARCHITECTURE.md) and [docs/concepts.md](docs/concepts.md).

---

## Project layout

```text
qcobrain/
  app/  bin/  ui/        the app: server, command line, web interface
  engine/  runner/       the Python CiteGate engine and model runner
  bench/                 the local-model bench (raw model vs governed tools)
  AGENTS.md              the operating contract for any model (read first)
  UPDATING.md            the update rules: what may write what, and what updates touch
  sources/               raw captures, the bottom of every citation
  wiki/                  atomic notes, each citing a source
  inbox/                 drafts waiting for a source
  loops/  workflows/     automations
  context/  digests/  decisions/  memory/  log/  archives/  runtime/
  references/  skills/   the rules and the skills
  .qcobrain/             this computer's settings, keys and chats (never committed)
```

---

## Documentation

| Doc | What's in it |
|---|---|
| [UPDATING.md](UPDATING.md) | The brain rules and the program update rules |
| [docs/getting-started.md](docs/getting-started.md) | Your first brain, step by step |
| [docs/concepts.md](docs/concepts.md) | Cite-or-refuse, the provenance chain, write origins |
| [docs/skills.md](docs/skills.md) | Every skill and how to add your own |
| [docs/agent-layer.md](docs/agent-layer.md) | The optional remote-agent relay |
| [ARCHITECTURE.md](ARCHITECTURE.md) | How the parts fit and why |
| [AGENTS.md](AGENTS.md) | The operating contract for any model |
| [CHANGELOG.md](CHANGELOG.md) | What changed, release by release |
| [SECURITY.md](SECURITY.md) | What stays local, and how to report a problem |

---

## Contributing

Contributions are welcome: skills, docs, integrations and fixes. The one rule that doesn't bend:
anything that writes to the brain honors cite-or-refuse. Start with
[CONTRIBUTING.md](CONTRIBUTING.md) and the twelve lines of [ETHOS.md](ETHOS.md). Participation
follows the [Code of Conduct](CODE_OF_CONDUCT.md).

Every pull request runs the [CI workflow](.github/workflows/provenance.yml): it re-checks every
`wiki/` citation, the documentation links, and the app's test suite on Node 20, 22 and 24.

---

## Credits

Chat interface: [OpenUI](https://github.com/thesysdev/openui) (MIT). App connections:
[Composio](https://composio.dev). Fonts: Audiowide, Space Grotesk, Inter and JetBrains Mono (SIL
Open Font License). Full notices in `ui/vendor/openui.js.LEGAL.txt` and `ui/brand/fonts/`.

## License

MIT © 2026 Quarktex. See [LICENSE](LICENSE).
