---
name: audioit
when_to_use: Turn a spoken-word narration file into an MP3 you can listen to — an explanation, a brief, a decision summary, a digest. Triggers — "/audioit", "audio version", "make this audio", "read this to me", "give me the audio". Reach for it proactively after a big explanation or a significant change when listening beats reading.
run: bash skills/audioit/synthesize.sh <input.txt> [output.mp3] [voice]
needs: A TTS provider set in config.yml (tts.provider). macos-say needs nothing; gcloud needs gcloud ADC + the Cloud TTS API; elevenlabs/openai need an API key in .env. python3 for the HTTP providers.
status: ready
---

# Skill: audioit

Text → spoken MP3 via a **configurable** TTS provider. No provider is hard-wired — you choose one in
`config.yml`, bring your own credentials, and `synthesize.sh` dispatches to it. Ported and genericized
from a GCP-only original; nothing about any one cloud or project is baked in.

## Configure your provider (`config.yml`)
```yaml
tts:
  provider: none        # none | macos-say | gcloud | elevenlabs | openai
  voice: ""             # provider-specific (see below); empty = provider default
```
- **`none`** — the default. The script prints a one-line setup pointer and exits 0. Pick a provider to enable audio.
- **`macos-say`** — zero-config on macOS; uses the built-in `say`. No keys, works offline. `voice` = a macOS
  voice name (e.g. `Samantha`); empty = system default. Output is MP3 if `ffmpeg` is installed, else AAC `.m4a`.
- **`gcloud`** — Google Cloud Text-to-Speech (Chirp3-HD voices). Uses **your** gcloud Application Default
  Credentials; project comes from `CLOUDSDK_CORE_PROJECT` (or `GOOGLE_CLOUD_PROJECT`). No project id or
  service account is baked in — bring your own. `voice` = e.g. `en-US-Chirp3-HD-Charon`.
- **`elevenlabs`** — ElevenLabs API. Needs `ELEVENLABS_API_KEY` in `.env`. `voice` = a voice id.
- **`openai`** — OpenAI audio/speech. Needs `OPENAI_API_KEY` in `.env`. `voice` = `alloy` | `echo` | `fable`
  | `onyx` | `nova` | `shimmer`.

Secrets live in `.env` (gitignored), never in `config.yml`. See `.env.example`. You can also override the
provider for one run with the `AUDIOIT_PROVIDER` env var, and the voice with the third CLI argument.

## What it does
`synthesize.sh` reads a **plain-text narration file**, chunks it under the provider's per-request limit,
synthesizes each chunk, concatenates the audio, and writes one file (printing duration when it can).

```
bash skills/audioit/synthesize.sh narration.txt                    # -> narration.mp3
bash skills/audioit/synthesize.sh narration.txt out.mp3            # custom output
bash skills/audioit/synthesize.sh narration.txt out.mp3 <voice>    # override the configured voice
```

## Write a SPOKEN narration, not raw markdown
The engine speaks exactly what is in the file, so the input must be **spoken-word**, not a copy of a
markdown answer. Before synthesizing:
- Strip markdown — no `#`, `*`, backticks, tables, links, bullet glyphs.
- Expand for the ear — "MCP" → "M-C-P", "GPU" → "G-P-U", "COGS" → "cost of goods", "v0" → "version zero".
- Turn lists/tables into flowing sentences ("First… Second… Third…").
- Keep it conversational and second-person when briefing.
- One idea per sentence; short sentences read better aloud.

## Cost / safety
Cloud/API providers bill per call (cheap for short briefs); `macos-say` is free and offline. There is no
outward-facing action — the script writes a local file. Don't synthesize secrets into audio you'd share
(see `references/blocklist.md`).

## Files
- `synthesize.sh` — the runnable engine (bash + python3, self-contained, parameterized, provider-dispatched,
  with a safe validation path; `provider: none` exits cleanly).
