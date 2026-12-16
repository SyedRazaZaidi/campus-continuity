#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ ! -x .venv/bin/python ]]; then
  python3 -m venv .venv
  .venv/bin/python -m pip install -r backend/requirements.txt
fi
if [[ ! -f web/dist/index.html ]]; then
  npm --prefix web ci --no-audit --no-fund
  npm --prefix web run build
fi
export PYTHONPATH=backend
export ANONYMIZED_TELEMETRY=false
exec .venv/bin/python -m uvicorn continuity.api:app --host "${CONTINUITY_HOST:-127.0.0.1}" --port "${CONTINUITY_PORT:-3000}"
