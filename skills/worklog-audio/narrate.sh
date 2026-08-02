#!/usr/bin/env bash
# narrate.sh — synthesize a work-log narration into an MP3 via Google Cloud TTS
# using the LATEST Gemini-TTS model available to the project (gemini-2.5-pro-tts,
# verified 2026-08-02 — no "3.x" TTS model exists in Model Garden as of that date;
# re-probe occasionally with the loop in SKILL.md).
#
# Usage:
#   bash skills/worklog-audio/narrate.sh <narration.txt|.md> [output.mp3] [voice]
#
# Defaults: output = <input>.mp3 ; voice = Charon (Gemini-TTS voice set).
# Needs: gcloud ADC on this machine; Cloud Text-to-Speech API enabled.
# Long narrations are chunked per paragraph and the MP3 parts concatenated.
set -euo pipefail

IN="${1:-}"
[[ -n "$IN" && -f "$IN" ]] || { echo "usage: narrate.sh <narration.txt> [out.mp3] [voice]" >&2; exit 1; }
OUT="${2:-${IN%.*}.mp3}"
VOICE="${3:-Charon}"
PROJECT="${CLOUDSDK_CORE_PROJECT:-$(gcloud config get-value project 2>/dev/null)}"
[[ -n "$PROJECT" ]] || { echo "ERROR: no GCP project configured" >&2; exit 1; }
TOKEN="$(gcloud auth print-access-token)"

export WLA_IN="$IN" WLA_OUT="$OUT" WLA_VOICE="$VOICE" WLA_PROJECT="$PROJECT" WLA_TOKEN="$TOKEN"
python3 <<'PY'
import base64, json, os, re, sys, urllib.request

MODEL = "gemini-2.5-pro-tts"
STYLE = ("Read this work-log note in a clear, warm, unhurried explanatory tone, "
         "like a colleague summarizing their day's work to a founder.")

text = open(os.environ["WLA_IN"]).read()
# strip markdown furniture so the narration reads naturally
text = re.sub(r"^#+\s*", "", text, flags=re.M)
text = re.sub(r"[*_`]|\[(.*?)\]\(.*?\)", lambda m: m.group(1) or "", text)

# chunk on blank lines, pack to <= 2500 bytes per request
paras, chunks, cur = [p.strip() for p in text.split("\n\n") if p.strip()], [], ""
for p in paras:
    if len((cur + "\n\n" + p).encode()) > 2500 and cur:
        chunks.append(cur); cur = p
    else:
        cur = (cur + "\n\n" + p).strip()
if cur:
    chunks.append(cur)

audio = b""
for i, chunk in enumerate(chunks):
    body = json.dumps({
        "input": {"text": chunk, "prompt": STYLE},
        "voice": {"languageCode": "en-US", "name": os.environ["WLA_VOICE"],
                  "model_name": MODEL},
        "audioConfig": {"audioEncoding": "MP3"},
    }).encode()
    req = urllib.request.Request(
        "https://texttospeech.googleapis.com/v1beta1/text:synthesize",
        data=body, method="POST",
        headers={"Authorization": "Bearer " + os.environ["WLA_TOKEN"],
                 "x-goog-user-project": os.environ["WLA_PROJECT"],
                 "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=300) as r:
            audio += base64.b64decode(json.load(r)["audioContent"])
    except urllib.error.HTTPError as e:
        sys.exit(f"chunk {i+1}/{len(chunks)} failed: {e.read().decode()[:300]}")
    print(f"chunk {i+1}/{len(chunks)} ok", file=sys.stderr)

open(os.environ["WLA_OUT"], "wb").write(audio)
print(os.environ["WLA_OUT"])
PY
