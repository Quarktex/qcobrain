# workflows/

A workflow is a fixed list of steps. Each step's output can feed the next one through
`{{step-id.output}}` (and `{{step-id.output.field}}` for JSON), plus `{{trigger.<field>}}`,
`{{today}}` and `{{now}}`. The frontmatter keys are the same as for loops (see `loops/README.md`),
plus `steps:`.

| Step | What it does |
|---|---|
| `app: SLUG` with `args:` | Runs one app action through Composio. Reading runs at once. Anything that sends or changes something pauses the workflow until you approve it in the Inbox, unless `auto_approve` lists that exact slug. |
| `agent: instructions` with optional `tools:` | One agent pass under the brain's rules; its reply is the output. |
| `tool: brain_search` with `args:` | One qcobrain tool, no model involved. |
| `if: "{{x.output}} contains urgent"` | Stops the workflow (as done) when false. Also: `not contains`, `==`, `!=`, `>`, `<`, `is empty`, `is not empty`. |
| `approval: "Send the reply?"` | Pauses until you approve in the Inbox; rejecting stops the workflow. |
| `notify: "text"` with optional `title:` | Sends you a notification. |
