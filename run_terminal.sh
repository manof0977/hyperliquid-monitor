#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# OpenTerminal launcher — macOS / Linux
#
#   ./run_terminal.sh              serve the terminal, open a browser
#   ./run_terminal.sh --no-open    don't open a browser
#   ./run_terminal.sh --port 9000  use another port
#
# Needs only Python 3 (already required by this repo). No npm install, no build.
# ---------------------------------------------------------------------------
set -euo pipefail
cd "$(dirname "$0")"

PORT=8099
OPEN=1
while [ $# -gt 0 ]; do
  case "$1" in
    --no-open) OPEN=0 ;;
    --port) PORT="${2:-8099}"; shift ;;
    -h|--help) sed -n '2,10p' "$0"; exit 0 ;;
    *) echo "unknown option: $1"; exit 1 ;;
  esac
  shift
done

DIR="frontend/public/terminal"
if [ ! -f "$DIR/index.html" ]; then
  echo "✗ $DIR/index.html not found — run this from the repository root."
  exit 1
fi

PYTHON=""
for cand in python3 python; do
  if command -v "$cand" >/dev/null 2>&1; then PYTHON="$cand"; break; fi
done
if [ -z "$PYTHON" ]; then
  echo "✗ Python 3 not found. Install it from https://python.org (or use 'npx serve')."
  exit 1
fi

# pick a free port if the requested one is busy
if command -v lsof >/dev/null 2>&1 && lsof -i ":$PORT" >/dev/null 2>&1; then
  echo "… port $PORT is busy, trying $((PORT+1))"
  PORT=$((PORT+1))
fi

URL="http://127.0.0.1:$PORT/"
echo ""
echo "  OpenTerminal"
echo "  ────────────────────────────────────────────"
echo "  serving  $DIR"
echo "  open     $URL"
echo "  stop     Ctrl+C"
echo ""

if [ "$OPEN" = "1" ]; then
  ( sleep 1.5
    open "$URL" 2>/dev/null || xdg-open "$URL" 2>/dev/null || \
    sensible-browser "$URL" 2>/dev/null || \
    echo "  (could not detect a browser — open $URL manually)"
  ) &
fi

exec "$PYTHON" -m http.server "$PORT" --directory "$DIR"
