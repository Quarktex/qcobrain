---
name: email-digest
description: Every weekday at 6pm, a digest of today's email, written as a draft
enabled: false
schedule: weekdays 18:00
tools: [brain, notify]
writes: inbox
auto_approve: []
notify: on-error
steps:
  - id: mail
    app: GMAIL_FETCH_EMAILS
    args:
      query: "newer_than:1d -category:promotions -category:social"
      max_results: 25
  - id: digest
    agent: |
      Here are today's emails as JSON:
      {{mail.output}}

      Write a short digest to inbox/email-digest-{{today}}.md: who wrote, what they need from me,
      and any decision, date or amount they mention. Do not write wiki notes and do not reply to
      anything. Then answer with at most three lines I can read on my phone.
  - if: "{{digest.output}} is not empty"
  - notify: "{{digest.output}}"
    title: Today's email
---
Needs the Apps page set up (a Composio key) and Gmail connected. Reading email runs without asking;
this workflow never sends anything.
