---
name: weekly-health-check
description: Every Monday, check every citation and list what needs fixing
enabled: false
schedule: weekly mon 09:00
tools: [brain, notify]
writes: inbox
auto_approve: []
notify: on-change
---
Run brain_verify with no note to see which notes fail. For each failing note, read it and its
source and work out why (quote-drift: the quote is no longer word for word in the source;
hash-drift: the source file changed; missing-source: the registry has no such key). Write the
list, with a suggested fix for each, to inbox/health-check-<today's date>.md. Do not edit the notes
or the sources yourself. If nothing fails, write nothing and say so.
