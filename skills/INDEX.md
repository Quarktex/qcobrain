# skills/INDEX.md — capability registry ⚙️ (LOOK HERE FIRST WHEN YOU NEED TO DO SOMETHING, OR ARE STUCK)

The single lookup for everything the co-brain **can do** — both **thinking** skills (reasoning workflows you run
as Claude-Code slash commands, in `.claude/skills/<name>/SKILL.md`) and **runnable** skills (self-contained
scripts any model or human can execute, in `skills/<name>/`). See `skills/README.md` for the conventions.

Every thinking skill inherits `references/kernel.md` (cite-or-refuse) and reads `references/wiki-spec.md` for the
note schema. The two `quarktex` skills are **OPTIONAL** — they refuse unless `quarktex.enabled: true` in
`config.yml`; core qcobrain never depends on them.

## Registry

| skill | type | when to use it (triggers) | run | needs | status |
|---|---|---|---|---|---|
| **onboard** | thinking | Day 1, or refreshing setup — "set me up", "onboard me", "let's get started", "fill in my brain", fresh clone | `/onboard` | core | ready |
| **capture** | thinking | "capture this", "add to my brain", "remember this", "ingest", pasting something worth keeping | `/capture` | core | ready |
| **recall** | thinking | any factual/business question — "recall", "what does my brain say", "what did I decide about X", "who is Y" | `/recall` | core | ready |
| **wiki-doctor** | thinking | "check my brain", "wiki health", "wiki-doctor", or the weekly cadence | `/wiki-doctor` | core | ready |
| **review** | thinking | end of a working session, ~every 10 turns — "review session" (fast evolution loop; cron-able later) | `/review` | core | ready |
| **curator** | thinking | weekly — "run curator" (slow evolution loop: consolidate/merge/archive agent-created notes; cron-able later) | `/curator` | core | ready |
| **context-save** | thinking | before clearing/ending a long session — "save context", "checkpoint" | `/context-save` | core | ready |
| **context-restore** | thinking | start of a continued session — "restore context", "resume", "where were we" | `/context-restore` | core | ready |
| **skillify** | thinking | spotting a task done 3+ times — "skillify this", "make this a skill" (codifies only if it traces to a real event) | `/skillify` | core | ready |
| **learn** | thinking | a mistake or insight worth not repeating — "log a learning", "note this lesson" | `/learn` | core | ready |
| **call-agent** | thinking | **OPTIONAL** — "call agent X", "ask the &lt;capability&gt; agent"; only when `quarktex.enabled: true` | `/call-agent` | quarktex (gated) | optional |
| **agents-sync** | thinking | **OPTIONAL** — "sync agents", "what agents can I call", "refresh agent directory"; only when `quarktex.enabled: true` | `/agents-sync` | quarktex (gated) | optional |
| **audioit** | runnable | "/audioit", "audio version", "read this to me", after a big explanation — feed it a spoken-word narration, not raw markdown | `bash skills/audioit/synthesize.sh <input.txt> [output.mp3] [voice]` | a TTS provider set in `config.yml` (`macos-say` is the zero-config default on macOS; `none` → no-op) | ready |
| **verify-provenance** | runnable | "/verify-provenance", "prove the citations", "does cite-or-refuse hold", before a release, in CI — the deterministic, model-free proof that every `wiki/` quote re-resolves in `sources/` | `python3 skills/verify-provenance/verify_provenance.py [--root PATH] [--quiet]` | `python3` (standard library only; no network, no model) | ready |
| **worklog-audio** | runnable + thinking | end of any complex work session — "audio note", "voice summary": narrate what was done, in layman terms, as audio via Google Cloud TTS | `bash skills/worklog-audio/narrate.sh <narration.md> [out.mp3] [voice]` (thinking half: `.claude/skills/worklog-audio/SKILL.md`) | gcloud ADC + Cloud Text-to-Speech API (Gemini-TTS `gemini-2.5-pro-tts`) | ready |

*(rows stay in sync with each skill's `SKILL.md` frontmatter — see "Adding a skill" in `skills/README.md`)*

## Where each skill lives

```
.claude/skills/                      ← THINKING skills (Claude-Code slash commands)
├── onboard/SKILL.md
├── capture/SKILL.md
├── recall/SKILL.md
├── wiki-doctor/SKILL.md
├── review/SKILL.md                  # fast evolution loop
├── curator/SKILL.md                 # slow evolution loop
├── context-save/SKILL.md
├── context-restore/SKILL.md
├── skillify/SKILL.md
├── learn/SKILL.md
├── call-agent/SKILL.md              # OPTIONAL (quarktex)
└── agents-sync/SKILL.md             # OPTIONAL (quarktex)

skills/                              ← RUNNABLE skills (scripts) + this registry
├── INDEX.md                         # this file
├── README.md                        # the conventions
├── audioit/
│   ├── SKILL.md
│   └── synthesize.sh
└── verify-provenance/               # deterministic cite-or-refuse proof (used by CI)
    ├── SKILL.md
    └── verify_provenance.py
```

## The evolution loops (runtime/, no daemon in v1)

`review` (fast, per-session) and `curator` (slow, weekly) are the self-evolving metabolism — but in v1 they are
**skills you run on demand**, not a running process. Both still pass cite-or-refuse: nothing reaches `wiki/`
without a verbatim source, and `curator` only ever touches `origin: agent-generated` notes, archives instead of
deleting, and leaves `pinned: true` immune. They append history to `runtime/review-log.md` and
`runtime/curator-log.md`. Documented "cron-able later" in `runtime/README.md`.
