#!/usr/bin/env bash
# 백엔드(8000)와 프론트엔드(5173)를 한 번에 띄운다. Ctrl+C 로 둘 다 끈다.
# API 키는 .env 또는 환경변수(Codespaces secrets)의 WCL_CLIENT_ID / WCL_CLIENT_SECRET 에서 읽는다.
set -euo pipefail
cd "$(dirname "$0")"

if [ ! -x backend/.venv/bin/uvicorn ] || [ ! -d frontend/node_modules ]; then
  echo "의존성이 없습니다. 먼저 bash .devcontainer/setup.sh 를 실행하세요." >&2
  exit 1
fi

backend/.venv/bin/uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000 &
BACKEND_PID=$!
trap 'kill "$BACKEND_PID" 2>/dev/null' EXIT

cd frontend
npm run dev -- --host 0.0.0.0 --port 5173 --strictPort
