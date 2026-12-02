#!/bin/bash
# Double-click to start qcobrain (macOS).
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo "qcobrain needs Node.js 20.10 or newer. Get it at https://nodejs.org, then double-click this again."
  read -r -n1 -p "Press any key to close."; exit 1
fi
[ -d node_modules/@anthropic-ai/sdk ] || npm install --no-audit --no-fund || echo "npm install failed; qcobrain still starts, but the Anthropic API option needs it."
# A downloaded copy keeps your brain in its own folder (~/qcobrain), so replacing this folder
# with a newer version never touches your notes. A git clone is its own brain.
[ -e .git ] || export QCOBRAIN_BRAIN="${QCOBRAIN_BRAIN:-$HOME/qcobrain}"
exec node bin/qcobrain.js start
