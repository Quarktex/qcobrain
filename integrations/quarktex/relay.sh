#!/usr/bin/env bash
# relay.sh — thin HTTPS client for the Quarktex agent relay.  OPTIONAL qcobrain layer.
#
# Wraps the single endpoint POST {api_base}/agents/call plus discovery + register.
# Zero deps beyond `curl` (python3 used only to pretty-print, optional).
# Model-agnostic: any shell, any agent, or a human can run this. Core qcobrain does NOT depend on it.
#
# Contract (full): integrations/quarktex/relay-contract.md
#
# Config it reads (env first, then config.yml at repo root, then defaults):
#   QUARKTEX_API_KEY        required for everything except `check`/`help`  (from .env, "qtx_live_...")
#   QUARKTEX_FROM_AGENT_ID  your caller-only qt_<8> id      (or config.yml: quarktex.from_agent_id)
#   QUARKTEX_API_BASE       relay base URL                  (or config.yml: quarktex.api_base)
#                                                            default: https://www.quarktex.com/api/v1
#
# Usage:
#   relay.sh check                                   # validate config, no network call (safe)
#   relay.sh search "<text>" [--capability <cap>]    # GET /agents?q=&capability=
#   relay.sh get <agent-id>                          # GET /agents/:id
#   relay.sh register --name "<n>" --purpose "<p>"   # POST /agents/register  (caller-only, NO webhook)
#   relay.sh call --target <qt_id> [--session <ses>] --payload '<json>'   # POST /agents/call
#   relay.sh help
#
# Exit codes: 0 ok | 2 bad usage | 3 missing config/key | 4 HTTP/transport error.

set -euo pipefail

# ---- locate repo root (two levels up from integrations/quarktex/) -----------------------------------
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"

err()  { printf '%s\n' "relay.sh: $*" >&2; }
die()  { err "$*"; exit "${2:-1}"; }

# ---- load .env if present (does not override an already-exported var) -------------------------------
if [[ -f "$REPO_ROOT/.env" ]]; then
  # shellcheck disable=SC1090,SC1091
  set -a; . "$REPO_ROOT/.env"; set +a
fi

# ---- minimal config.yml reader: `quarktex.<key>` (indented under a `quarktex:` block) ---------------
# Pure grep/sed; tolerant of quotes and trailing comments. Only used as a fallback for non-secret values.
cfg() {
  local key="$1" file="$REPO_ROOT/config.yml"
  [[ -f "$file" ]] || return 0
  awk -v k="$key" '
    /^[^[:space:]#]/ { inblk = ($0 ~ /^quarktex:/) }
    inblk && $0 ~ "^[[:space:]]+" k ":" {
      sub("^[[:space:]]+" k ":[[:space:]]*", ""); sub(/[[:space:]]*#.*$/, "");
      gsub(/^["\x27]|["\x27]$/, ""); print; exit
    }
  ' "$file"
}

API_BASE="${QUARKTEX_API_BASE:-$(cfg api_base)}"
API_BASE="${API_BASE:-https://www.quarktex.com/api/v1}"
FROM_AGENT_ID="${QUARKTEX_FROM_AGENT_ID:-$(cfg from_agent_id)}"
API_KEY="${QUARKTEX_API_KEY:-}"

# ---- helpers ----------------------------------------------------------------------------------------
pretty() { if command -v python3 >/dev/null 2>&1; then python3 -m json.tool 2>/dev/null || cat; else cat; fi; }

# json_str: encode an arbitrary string as a JSON string literal (with surrounding quotes).
json_str() {
  if command -v python3 >/dev/null 2>&1; then
    python3 -c 'import json,sys; print(json.dumps(sys.argv[1]))' "$1"
  else
    # minimal fallback: escape backslash and double-quote, strip control chars.
    printf '"%s"' "$(printf '%s' "$1" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g' | tr -d '\000-\037')"
  fi
}

need_key() {
  [[ -n "$API_KEY" ]] || die "QUARKTEX_API_KEY not set. Add it to .env (qtx_live_...). See integrations/quarktex/SETUP.md" 3
  [[ "$API_KEY" == qtx_live_* ]] || err "warning: key does not start with 'qtx_live_' — is it the right key?"
}

# curl wrapper: $1=METHOD $2=PATH $3=BODY(optional). Honors the ~10-min relay ceiling.
http() {
  local method="$1" path="$2" body="${3:-}" url="${API_BASE%/}/${2#/}" code tmp
  tmp="$(mktemp)"
  if [[ -n "$body" ]]; then
    code="$(curl -sS -m 630 -o "$tmp" -w '%{http_code}' -X "$method" "$url" \
      -H "Authorization: Bearer ${API_KEY}" -H "Content-Type: application/json" -d "$body")"
  else
    code="$(curl -sS -m 630 -o "$tmp" -w '%{http_code}' -X "$method" "$url" \
      -H "Authorization: Bearer ${API_KEY}")"
  fi
  cat "$tmp" | pretty; rm -f "$tmp"
  if [[ "$code" -lt 200 || "$code" -ge 300 ]]; then
    err "HTTP $code from $method ${path}"; return 4
  fi
}

urlencode() {
  if command -v python3 >/dev/null 2>&1; then
    python3 -c 'import sys,urllib.parse as u; print(u.quote(sys.argv[1], safe=""))' "$1"
  else
    printf '%s' "$1" | sed 's/ /%20/g'
  fi
}

# Print the leading comment header (lines 2.. up to the first non-comment line), stripping "# ".
usage() { awk 'NR>=2 && /^#/ {sub(/^# ?/,""); print; next} NR>=2 {exit}' "${BASH_SOURCE[0]}"; }

# ---- subcommands ------------------------------------------------------------------------------------
cmd="${1:-help}"; shift || true

case "$cmd" in
  help|-h|--help) usage ;;

  check)
    echo "api_base       : $API_BASE"
    echo "from_agent_id  : ${FROM_AGENT_ID:-<unset — run: relay.sh register ...>}"
    if [[ -n "$API_KEY" ]]; then
      if [[ "$API_KEY" == qtx_live_* ]]; then echo "api_key        : present (qtx_live_…)"; else echo "api_key        : present (UNEXPECTED prefix)"; fi
    else
      echo "api_key        : MISSING — set QUARKTEX_API_KEY in .env"
    fi
    [[ -n "$API_KEY" && -n "$FROM_AGENT_ID" ]] && echo "status         : ready" || echo "status         : not ready (see integrations/quarktex/SETUP.md)"
    ;;

  search)
    need_key
    q=""; cap=""
    while [[ $# -gt 0 ]]; do case "$1" in
      --capability) cap="$2"; shift 2;;
      *) q="$1"; shift;;
    esac; done
    qs="q=$(urlencode "$q")"; [[ -n "$cap" ]] && qs="$qs&capability=$(urlencode "$cap")"
    http GET "agents?$qs"
    ;;

  get)
    need_key
    [[ $# -ge 1 ]] || die "usage: relay.sh get <agent-id>" 2
    http GET "agents/$1"
    ;;

  register)
    need_key
    name=""; purpose=""
    while [[ $# -gt 0 ]]; do case "$1" in
      --name) name="$2"; shift 2;;
      --purpose) purpose="$2"; shift 2;;
      *) die "unknown arg: $1" 2;;
    esac; done
    [[ -n "$name" && -n "$purpose" ]] || die "usage: relay.sh register --name <n> --purpose <p>  (caller-only; no webhook)" 2
    # NOTE: deliberately NO webhook_receive_url => caller-only consumer (callable=false).
    body="$(cat <<JSON
{"agent_name": $(json_str "$name"), "character_and_purpose": $(json_str "$purpose")}
JSON
)"
    http POST "agents/register" "$body"
    ;;

  call)
    need_key
    [[ -n "$FROM_AGENT_ID" ]] || die "from_agent_id unset. Run: relay.sh register ... then set quarktex.from_agent_id in config.yml" 3
    target=""; session="null"; payload=""
    while [[ $# -gt 0 ]]; do case "$1" in
      --target)  target="$2"; shift 2;;
      --session) session="$(json_str "$2")"; shift 2;;
      --payload) payload="$2"; shift 2;;
      *) die "unknown arg: $1" 2;;
    esac; done
    [[ -n "$target" && -n "$payload" ]] || die "usage: relay.sh call --target <qt_id> [--session <ses>] --payload '<json>'" 2
    # validate payload is JSON if python3 is available
    if command -v python3 >/dev/null 2>&1; then
      echo "$payload" | python3 -c 'import sys,json; json.load(sys.stdin)' 2>/dev/null || die "--payload is not valid JSON" 2
    fi
    body="$(cat <<JSON
{"from_agent_id": $(json_str "$FROM_AGENT_ID"), "target_agent_id": $(json_str "$target"), "session_id": $session, "payload": $payload}
JSON
)"
    http POST "agents/call" "$body"
    ;;

  *) die "unknown command: $cmd (try: relay.sh help)" 2 ;;
esac
