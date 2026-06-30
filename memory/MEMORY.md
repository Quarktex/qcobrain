<!--
  memory/MEMORY.md — fast scratch memory index. Governed by memory/README.md.
  Ships effectively empty: a template, not seeded data. /onboard, /capture, and the
  fast loop /review populate it as you work. Keep entries one line. Every entry is
  provenance-tagged (origin + ref) so a future loop can route it. This is NOT canon —
  /recall answers from wiki/, never from here.

  Entry format (one line each):
    - [<key>] <one-line working note> — origin: <user-directed|agent-generated> | ref: <source-key|note-id|needs-source> | status: <fresh|promote|stale> | ts: <YYYY-MM-DD>
-->

# Memory index

Fast, mutable working memory. Promote sourced entries to `wiki/` (`/capture`); move keepers to
`inbox/`; drop blocklist junk (`references/blocklist.md`). Swept by `/review` (fast) and
`/curator` (slow).

## Working notes
<!-- New working notes land here. Replace the example below with real entries. -->
- [{{topic-key}}] {{one-line working note you don't want to lose mid-task}} — origin: user-directed | ref: needs-source | status: fresh | ts: {{YYYY-MM-DD}}
<!-- EXAMPLE (delete once you have real notes):
- [pricing-thread] {{you}} floated a usage-based tier; no source yet, capture the call recording when it exists — origin: user-directed | ref: needs-source | status: fresh | ts: 2026-06-30
-->

## Open threads
<!-- What you're mid-stream on, so a cold session resumes without re-deriving. Fed by /context-save. -->
- {{what we're in the middle of}} — next step: {{the next action}} — ts: {{YYYY-MM-DD}}

## Promote queue
<!-- Entries that have EARNED a verbatim source. Run /capture to graduate each into wiki/. -->
- [{{key}}] {{claim}} — ref: {{source-key}} | ts: {{YYYY-MM-DD}}

## Pinned
<!-- pinned: true — immune to every loop. Use sparingly for load-bearing working context. -->
- {{nothing pinned yet}}
