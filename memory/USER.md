<!--
  memory/USER.md — fast-access cache of stable facts about YOU (the operator).
  Governed by memory/README.md. Kept short and loaded early (see READ ORDER in AGENTS.md).
  This is the terse cache; the long form lives in context/about-you.md + references/voice.md.
  Every line is provenance-tagged. Ships as a template with {{placeholders}} — /onboard fills it.
  Not canon: facts about your BUSINESS belong in wiki/ with a src block, not here.
-->

# You — fast profile cache

origin: user-directed · pinned: true · last-synced-from: `context/about-you.md` · ts: {{YYYY-MM-DD}}

| field | value | ref |
|---|---|---|
| name / handle | {{Your Name}} | `context/about-you.md` |
| role | {{what you do day-to-day}} | `context/about-you.md` |
| business | {{your business in one line}} | `context/about-business.md` |
| what you sell | {{what you sell}} | `context/about-business.md` |
| timezone / hours | {{tz, working hours}} | `context/about-you.md` |
| decision style | {{e.g. fast + reversible; or slow + consensus}} | `context/about-you.md` |
| voice register | {{e.g. direct, second-person, no hype}} | `references/voice.md` |
| top priorities → | see `digests/goals.md` | `context/priorities.md` |

## Communication preferences
- {{e.g. lead with the answer, then the why}}
- {{e.g. no emojis; short sentences}}
- {{e.g. flag anything that touches spend or outward-facing actions before acting}}

<!--
  Keep this to ~one screen. Anything longer belongs in context/. Re-sync with
  `/wiki-doctor` / `/onboard` when context/about-you.md changes. Pinned: immune to loops.
-->
