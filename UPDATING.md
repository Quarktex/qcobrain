# Update rules

qcobrain changes in two ways, and each has its own rules.

1. **Your brain changes.** You, chat, loops, workflows, your apps and other AI tools write to it.
   [Part 1](#part-1-brain-rules) says who may write what. These rules are enforced in code
   (`app/brain/governed.js`) for every model and every caller, so a model that ignores its
   instructions still cannot break them.
2. **qcobrain itself changes.** [Part 2](#part-2-program-updates) says what a new version may
   touch. The short version: never your content.

---

## Part 1. Brain rules

### For every writer: chat, loops, workflows and MCP clients

1. **Paths stay inside the brain.** Dot-folders (`.qcobrain/`, `.git/`, `.env`) hold secrets and
   settings and are off-limits. So is the program's own code (`app/`, `bin/`, `ui/`, `engine/`,
   `runner/`, `package.json`, the start scripts).
2. **Read before you overwrite.** A file can be overwritten in full only after it was read in the
   same run, so nothing in it is lost by accident. Appending and exact find-and-replace are always
   allowed (within the other rules).
3. **Sources never change.** New sources enter only through capture, and capture checks that the
   text was really seen:

   | Capture kind | Accepted when | Recorded origin (trust tier) |
   |---|---|---|
   | `self` | the words appear, exactly, in what the owner typed in this chat | `self / <owner>, said in chat <date>` (self) |
   | `self` from an MCP client or automation | always, but qcobrain did not see it | `relayed / told to <who> <date> (not seen by qcobrain)` (third-party) |
   | `web` | the text appears in a page fetched with `web_fetch` in this run | `web / <url> fetched <date>` (third-party) |
   | `app` | the text appears in an app result from `apps_run` in this run | `app / <tool> via composio <date>` (third-party) |
   | `file` | the file already exists in the brain | `file / <path>, copied from the brain <date>` (third-party) |

   Each capture writes a new file under `sources/`, records its hash in `sources/_sources.md`, and
   never edits an existing source. The registry only grows: a write that would remove a row is
   refused.
4. **Notes are checked the moment they are written.** CiteGate re-reads every `src` block: the
   source must exist, its hash must match, and the quote must appear in it word for word. If a note
   fails, chat and MCP clients are told at once, in the same tool result, what failed and to fix it.
   An automation's failing note is rolled back.
5. **Nothing is deleted.** Agents archive notes to `archives/`, and only notes marked
   `origin: agent-generated` that are not pinned.
6. **Agents draft automations switched off.** Any agent may write a loop or workflow file, but only
   with `enabled: false`. Turning it on is the owner's move, in the Automations page (or by editing
   the file by hand).

### Extra rules for automations (loops and workflows)

7. **Write zones.** An automation writes only where its `writes:` level allows:

   | `writes:` | It may write in |
   |---|---|
   | `none` | nothing; it reads and reports |
   | `inbox` | `inbox/`, `digests/`, `runtime/` |
   | `notes` | `wiki/`, `sources/` (through capture only), `inbox/`, `digests/`, `runtime/`, `log/`, `archives/` |

8. **Owner notes are read-only.** An automation may change a note only if it says
   `origin: agent-generated` and is not pinned. A note it writes must say
   `origin: agent-generated` and must verify, or the write is rolled back.
9. **No chains.** Automations never create or change automations, and an automation's own writes
   never trigger another automation. Folder watches also ignore changes made within 4 seconds of
   an automation write.
10. **Outside actions wait for you.** Anything that sends, posts, creates, changes or deletes
    something in one of your apps waits for your OK in the Inbox. Reading (listing, searching,
    fetching) runs straight away. The only exception is an action whose exact name the owner lists
    under `auto_approve:` in that automation's file, for example `auto_approve: [SLACK_SEND_MESSAGE]`.
    A request nobody decides within 7 days expires. Chat and MCP clients follow the same rule,
    with no exceptions.
11. **Limits.** At most 3 automations run at once, the same automation never runs twice in
    parallel, and a triggered automation waits at least 15 seconds before the next trigger counts.
    A scheduled run that was missed while the computer slept runs once when it wakes, not once per
    missed slot.

### What the model is told, and what is checked anyway

Every model gets the prime directive in its instructions: cite a verified note or say it is not
sourced. qcobrain does not rely on the model following it. Before each answer, CiteGate searches the
brain and gives the model the notes that verify, plus the ids of matching notes that fail, marked as
failing. After each answer, qcobrain checks which note ids
the answer cites, whether those notes still verify, and whether the answer claims to have saved
something that was not saved. The result is printed under the answer as **Checked by qcobrain**,
and in each automation run's report.

---

## Part 2. Program updates

### What an update never touches

- Your content: `wiki/`, `sources/`, `context/`, `decisions/`, `digests/`, `inbox/`, `learnings/`,
  `log/`, `memory/`, `archives/`, `runtime/`, `loops/`, `workflows/`, `agents/`, `integrations/`,
  `INDEX.md`, `intake.md`, `connections.md` and `config.yml`.
- The app's private state in `.qcobrain/`: settings, keys, chats, run logs, approvals and
  notifications.

### Contract files

`AGENTS.md`, `CLAUDE.md`, `ETHOS.md`, `UPDATING.md`, `references/`, `skills/` and `.claude/skills/`
ship with qcobrain, and you may edit them. They follow the same rules as configuration files in
Debian packages. The first time a new version starts with your brain:

- a file you never edited is replaced with the new version;
- a file you edited stays exactly as you left it, and the new version is written beside it as
  `<file>.qcobrain-new` for you to compare and merge (delete the `.qcobrain-new` file afterwards);
- a file that is new in this version is added.

qcobrain records what it shipped in `.qcobrain/manifest.json`; that is how it tells whether you
edited a file. When your brain is a git clone of qcobrain itself, git manages these files instead.

### How to update

| How you installed | Where your brain is | To update |
|---|---|---|
| `npx qcobrain` | `~/qcobrain` | `npx qcobrain@latest` |
| `npm install -g qcobrain` | `~/qcobrain` | `qcobrain update` |
| Downloaded zip (start.command, start.bat, start.sh) | `~/qcobrain` | Download the newest zip from the [releases page](https://github.com/Quarktex/qcobrain/releases/latest), unzip it, start it. Delete the old folder whenever you like. |
| `git clone` | the clone itself | `qcobrain update`, or `git pull` |

`qcobrain update --check` only checks. For a git clone, `qcobrain update` refuses to run if you
changed the program files (`app/`, `bin/`, `ui/`, `engine/`, `runner/`, `package.json`), then runs
`git pull --ff-only`, and runs `npm install` only if `package.json` changed. If the pull cannot
fast-forward (for example because you committed your notes on top), nothing is changed and you
merge with `git pull` yourself.

Use another brain folder with `--brain <folder>` or the `QCOBRAIN_BRAIN` environment variable.

### Release rules (for maintainers)

- Content and state formats only change in ways the previous version can still read. A format
  change ships with code that reads both the old and the new shape.
- The version in `package.json` follows semantic versioning. A change to these update rules, or
  to the brain rules in Part 1, is called out in [CHANGELOG.md](CHANGELOG.md).
- A release never ships personal notes: shipped notes and sources are `EXAMPLE-` files only.
