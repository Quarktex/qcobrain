# loops/

A loop is an agent with standing instructions. It runs on a schedule, when files change, when the
brain changes, or when a webhook calls it, and it follows the same rules as chat (see
`UPDATING.md`). One file per loop: frontmatter for when and what it may touch, then the
instructions in plain words.

```markdown
---
name: daily-brief                  # kebab-case, unique across loops and workflows
description: One line on what it is for
enabled: false                     # agents always save loops switched off; you turn them on
schedule: weekdays 08:00           # every 30m | every 2h | daily 08:00 | weekdays 09:30 |
                                   # weekly mon 09:00 | monthly 1 09:00 | a 5-field cron line
triggers:                          # optional, any mix
  watch: inbox/                    # run when files in this folder change
  events: [note.created]           # note.created | source.captured | brain.changed
  webhook: true                    # POST /hooks/<name>?token=... (see Settings)
tools: [brain, notify]             # brain | web | apps | notify
writes: notes                      # notes | inbox (drafts only) | none (read and report)
auto_approve: []                   # app actions it may run without asking, e.g. [SLACK_SEND_MESSAGE]
max_iterations: 1                  # >1: it may end a report with "STATUS: continue" to go again
max_steps: 20                      # tool calls per iteration
notify: on-change                  # always | on-change | on-error | never
engine: default                    # or a provider, e.g. ollama/qwen3 or anthropic/claude-haiku-5-5
---
The instructions for each run.
```

Times are this computer's local time, and loops run while the qcobrain app is open. A run that was
missed while the computer slept runs once when it wakes, not once per missed slot.
