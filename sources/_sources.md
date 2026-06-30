# Sources registry — maps each source-key to its file, hash, and real-world origin.

Every `src` block in `wiki/` cites a KEY; this table resolves the key to a path + content hash
+ where it came from. Moved or renamed a source? Edit its `path` here — one line, no wiki
rewrite. `/wiki-doctor` keeps `sha256[:12]` and `last_verified` current and flags drift. Hashes
are computed with `shasum -a 256 <file> | cut -c1-12`. Self-originated thoughts use
`origin = self / {{you}}, <date>`. Type-folders are allowed (e.g. `sources/youtube/`,
`sources/meetings/`, `sources/onboarding/`, `sources/agents/`).

| source-key | path | sha256[:12] | origin | captured | last_verified |
|---|---|---|---|---|---|
| example-source-key | sources/example.md | 600eacb3aaf5 | EXAMPLE worked sample (fictional "Acme Robotics") — delete after onboarding | 2026-01-01 | 2026-01-01 |
| example-update-key | sources/example-update.md | 3efdb75e674b | EXAMPLE worked sample (fictional "Acme Robotics") — delete after onboarding | 2026-03-01 | 2026-03-01 |
| example-agent-exchange-key | sources/agents/qt-example-2026-03-01-acme-reliability.md | 8555156d4cd8 | EXAMPLE relay exchange — remote agent qt_example session:ses_example (fictional) — delete after onboarding | 2026-03-01 | 2026-03-01 |
