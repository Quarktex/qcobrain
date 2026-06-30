#!/usr/bin/env bash
# synthesize.sh — turn a plain-text narration file into an audio file via a CONFIGURABLE
# Text-to-Speech provider. Model-agnostic: any model or a human can run it.
#
# The provider is read from config.yml (tts.provider), NOT hard-wired:
#   none        -> print a setup pointer and exit 0 (default)
#   macos-say   -> built-in macOS `say` (zero-config, offline; mp3 if ffmpeg present, else .m4a)
#   gcloud      -> Google Cloud Text-to-Speech (BYO project via CLOUDSDK_CORE_PROJECT + your ADC)
#   elevenlabs  -> ElevenLabs API (ELEVENLABS_API_KEY in .env)
#   openai      -> OpenAI audio/speech (OPENAI_API_KEY in .env)
#
# Usage:
#   bash skills/audioit/synthesize.sh <input.txt> [output.mp3] [voice]
# Examples:
#   bash skills/audioit/synthesize.sh narration.txt
#   bash skills/audioit/synthesize.sh narration.txt out.mp3 en-US-Chirp3-HD-Aoede
#
# Defaults: output = <input without .txt>.mp3 ; voice = the configured tts.voice (or a provider default).
# Override the provider for one run with AUDIOIT_PROVIDER; override the voice with the 3rd argument.
set -euo pipefail

# ---- locate repo root, config, and .env (relative to this script — no absolute literals) ----
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
CONFIG="$ROOT/config.yml"
ENV_FILE="$ROOT/.env"

# ---- args + validation (safe path) ----
IN="${1:-}"
if [[ -z "$IN" || ! -f "$IN" ]]; then
  echo "usage: bash skills/audioit/synthesize.sh <input.txt> [output.mp3] [voice]" >&2
  echo "  (input must be an existing plain-text narration file)" >&2
  exit 1
fi
OUT="${2:-${IN%.txt}.mp3}"
VOICE_OVERRIDE="${3:-}"

# ---- tiny YAML reader: value of <key> under top-level <block> ----
yaml_get() {  # yaml_get <file> <block> <key>
  awk -v blk="$2" -v key="$3" '
    /^[A-Za-z0-9_]+:/ { inblk = ($0 ~ ("^" blk ":")) }
    inblk && $0 ~ ("^[[:space:]]+" key ":") {
      line = $0
      sub("^[[:space:]]+" key ":[[:space:]]*", "", line)   # strip "  key:"
      sub(/[[:space:]]*#.*$/, "", line)                    # strip trailing comment
      gsub(/^[[:space:]]+|[[:space:]]+$/, "", line)        # trim
      gsub(/^"|"$/, "", line)                              # strip paired double quotes
      gsub(/^'\''|'\''$/, "", line)                        # strip paired single quotes
      print line; exit
    }' "$1"
}

# ---- resolve provider + voice ----
PROVIDER="${AUDIOIT_PROVIDER:-}"
CFG_VOICE=""
if [[ -f "$CONFIG" ]]; then
  [[ -z "$PROVIDER" ]] && PROVIDER="$(yaml_get "$CONFIG" tts provider || true)"
  CFG_VOICE="$(yaml_get "$CONFIG" tts voice || true)"
fi
PROVIDER="${PROVIDER:-none}"
VOICE="${VOICE_OVERRIDE:-$CFG_VOICE}"

# ---- load .env (KEY=VALUE lines only) for API keys ----
if [[ -f "$ENV_FILE" ]]; then
  while IFS= read -r line || [[ -n "$line" ]]; do
    [[ "$line" =~ ^[[:space:]]*# ]] && continue
    [[ "$line" =~ ^[[:space:]]*$ ]] && continue
    [[ "$line" =~ ^[[:space:]]*export[[:space:]]+ ]] && line="${line#*export }"
    if [[ "$line" =~ ^[A-Za-z_][A-Za-z0-9_]*= ]]; then
      k="${line%%=*}"; v="${line#*=}"
      v="${v%\"}"; v="${v#\"}"; v="${v%\'}"; v="${v#\'}"
      export "$k=$v"
    fi
  done < "$ENV_FILE"
fi

echo "audioit: provider=$PROVIDER  voice=${VOICE:-<default>}  in=$IN  out=$OUT"

case "$PROVIDER" in
  none|"")
    echo "audioit: no TTS provider configured. Set tts.provider in config.yml" \
         "(macos-say | gcloud | elevenlabs | openai)."
    exit 0
    ;;

  macos-say)
    command -v say >/dev/null 2>&1 || { echo "ERROR: 'say' not found (macos-say needs macOS)." >&2; exit 1; }
    TMPD="$(mktemp -d -t audioit)"; trap 'rm -rf "$TMPD"' EXIT
    AIFF="$TMPD/say.aiff"
    if [[ -n "$VOICE" ]]; then say -v "$VOICE" -o "$AIFF" -f "$IN"; else say -o "$AIFF" -f "$IN"; fi
    if command -v ffmpeg >/dev/null 2>&1; then
      ffmpeg -y -loglevel error -i "$AIFF" -codec:a libmp3lame -qscale:a 4 "$OUT"
    elif command -v afconvert >/dev/null 2>&1; then
      OUT="${OUT%.mp3}.m4a"
      afconvert "$AIFF" "$OUT" -f m4af -d aac >/dev/null
      echo "note: produced AAC (.m4a); install ffmpeg for true mp3."
    else
      OUT="${OUT%.mp3}.aiff"; cp "$AIFF" "$OUT"
      echo "note: kept AIFF; install ffmpeg (mp3) or rely on afconvert (.m4a) for compressed audio."
    fi
    echo "WROTE $OUT"
    ;;

  gcloud|elevenlabs|openai)
    command -v python3 >/dev/null 2>&1 || { echo "ERROR: python3 required for provider '$PROVIDER'." >&2; exit 1; }
    TOKEN=""; PROJECT=""
    case "$PROVIDER" in
      gcloud)
        command -v gcloud >/dev/null 2>&1 || { echo "ERROR: gcloud not found; needed for provider 'gcloud'." >&2; exit 1; }
        PROJECT="${CLOUDSDK_CORE_PROJECT:-${GOOGLE_CLOUD_PROJECT:-}}"
        [[ -n "$PROJECT" ]] || { echo "ERROR: set CLOUDSDK_CORE_PROJECT (or GOOGLE_CLOUD_PROJECT) for provider 'gcloud'." >&2; exit 1; }
        TOKEN="$(gcloud auth print-access-token 2>/dev/null || true)"
        [[ ${#TOKEN} -ge 50 ]] || { echo "ERROR: could not mint a gcloud access token (check ADC / credentials)." >&2; exit 1; }
        VOICE="${VOICE:-en-US-Chirp3-HD-Charon}"
        ;;
      elevenlabs)
        [[ -n "${ELEVENLABS_API_KEY:-}" ]] || { echo "ERROR: set ELEVENLABS_API_KEY in .env for provider 'elevenlabs'." >&2; exit 1; }
        VOICE="${VOICE:-21m00Tcm4TlvDq8ikWAM}"   # ElevenLabs default voice id
        ;;
      openai)
        [[ -n "${OPENAI_API_KEY:-}" ]] || { echo "ERROR: set OPENAI_API_KEY in .env for provider 'openai'." >&2; exit 1; }
        VOICE="${VOICE:-alloy}"
        ;;
    esac

    export AUDIOIT_PROVIDER="$PROVIDER" AUDIOIT_TOKEN="$TOKEN" AUDIOIT_PROJECT="$PROJECT" \
           AUDIOIT_VOICE="$VOICE" AUDIOIT_IN="$IN" AUDIOIT_OUT="$OUT" \
           AUDIOIT_ELEVEN_KEY="${ELEVENLABS_API_KEY:-}" AUDIOIT_OPENAI_KEY="${OPENAI_API_KEY:-}"

    python3 <<'PY'
import os, json, base64, urllib.request, urllib.error, re, sys

prov  = os.environ["AUDIOIT_PROVIDER"]
src   = os.environ["AUDIOIT_IN"]
out   = os.environ["AUDIOIT_OUT"]
voice = os.environ["AUDIOIT_VOICE"]

text = open(src, encoding="utf-8").read().strip()
if not text:
    print("ERROR: input file is empty", file=sys.stderr); sys.exit(1)

# Each provider caps input per request; pack paragraphs into byte-bounded chunks, splitting an
# over-long paragraph by sentence. MP3 chunks concatenate cleanly.
LIMIT = {"gcloud": 1400, "elevenlabs": 2400, "openai": 3500}.get(prov, 1400)

def chunks(t, limit):
    paras = [p.strip() for p in t.split("\n\n") if p.strip()]
    buf, res = "", []
    def flush():
        nonlocal buf
        if buf.strip(): res.append(buf.strip()); buf = ""
    for p in paras:
        if len(p.encode()) > limit:
            for s in re.split(r'(?<=[.?!])\s+', p):
                if len((buf + " " + s).encode()) > limit: flush()
                buf = (buf + " " + s).strip()
            flush()
        else:
            if len((buf + "\n\n" + p).encode()) > limit: flush()
            buf = (buf + "\n\n" + p).strip()
    flush()
    return res

parts = chunks(text, LIMIT)
print(f"text: {len(text.encode())} bytes -> {len(parts)} chunk(s), provider={prov}, voice={voice}")

def synth(chunk):
    if prov == "gcloud":
        token   = os.environ["AUDIOIT_TOKEN"]
        project = os.environ["AUDIOIT_PROJECT"]
        lang = "-".join(voice.split("-")[:2]) if voice.count("-") >= 2 else "en-US"
        url  = "https://texttospeech.googleapis.com/v1/text:synthesize"
        body = {"input": {"text": chunk},
                "voice": {"languageCode": lang, "name": voice},
                "audioConfig": {"audioEncoding": "MP3"}}
        req = urllib.request.Request(url, data=json.dumps(body).encode(),
            headers={"Authorization": f"Bearer {token}",
                     "Content-Type": "application/json; charset=utf-8",
                     "x-goog-user-project": project})
        r = urllib.request.urlopen(req, timeout=120)
        return base64.b64decode(json.loads(r.read())["audioContent"])
    if prov == "elevenlabs":
        key = os.environ["AUDIOIT_ELEVEN_KEY"]
        url = f"https://api.elevenlabs.io/v1/text-to-speech/{voice}"
        body = {"text": chunk, "model_id": "eleven_multilingual_v2"}
        req = urllib.request.Request(url, data=json.dumps(body).encode(),
            headers={"xi-api-key": key, "Content-Type": "application/json", "Accept": "audio/mpeg"})
        r = urllib.request.urlopen(req, timeout=120)
        return r.read()
    if prov == "openai":
        key = os.environ["AUDIOIT_OPENAI_KEY"]
        url = "https://api.openai.com/v1/audio/speech"
        body = {"model": "tts-1", "voice": voice, "input": chunk, "response_format": "mp3"}
        req = urllib.request.Request(url, data=json.dumps(body).encode(),
            headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"})
        r = urllib.request.urlopen(req, timeout=120)
        return r.read()
    raise SystemExit(f"unknown provider {prov}")

audio = b""
for i, c in enumerate(parts, 1):
    try:
        audio += synth(c)
        print(f"  chunk {i}/{len(parts)} ok")
    except urllib.error.HTTPError as e:
        print(f"  chunk {i} HTTP {e.code}: {e.read().decode()[:500]}", file=sys.stderr); sys.exit(1)
    except urllib.error.URLError as e:
        print(f"  chunk {i} network error: {e}", file=sys.stderr); sys.exit(1)

open(out, "wb").write(audio)
print(f"WROTE {out} ({len(audio)} bytes)")
PY
    ;;

  *)
    echo "ERROR: unknown tts.provider '$PROVIDER' (expected: none | macos-say | gcloud | elevenlabs | openai)." >&2
    exit 1
    ;;
esac

# Best-effort duration line (macOS afinfo); non-fatal if unavailable.
if command -v afinfo >/dev/null 2>&1 && [[ -f "$OUT" ]]; then
  DUR="$(afinfo "$OUT" 2>/dev/null | awk -F': ' '/estimated duration/{printf "%.0f", $2}')"
  [[ -n "${DUR:-}" ]] && echo "duration: ~${DUR}s"
fi
echo "done: $OUT"
