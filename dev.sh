#!/usr/bin/env bash
# 백엔드(8000)와 프론트엔드(5173)를 한 번에 띄운다. Ctrl+C 로 둘 다 끈다.
# API 키는 .env 또는 환경변수(Codespaces secrets)의 WCL_CLIENT_ID / WCL_CLIENT_SECRET 에서 읽는다.
set -euo pipefail
cd "$(dirname "$0")"

if [ ! -x backend/.venv/bin/uvicorn ] || [ ! -d frontend/node_modules ]; then
  echo "의존성이 없습니다. 먼저 bash .devcontainer/setup.sh 를 실행하세요." >&2
  exit 1
fi

port_in_use() { (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null; }
if port_in_use 5173 || port_in_use 8000; then
  echo "이미 실행 중입니다 (5173 또는 8000 포트 사용 중)."
  echo "Codespaces 에서는 창을 열 때 자동으로 켜집니다. 포트 탭에서 5173 을 여세요."
  echo "다시 시작하려면 서버가 돌고 있는 터미널에서 Ctrl+C 로 끈 뒤 ./dev.sh 를 실행하세요."
  exit 0
fi

backend/.venv/bin/uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000 &
BACKEND_PID=$!
trap 'kill "$BACKEND_PID" 2>/dev/null' EXIT

cd frontend
npm run dev -- --host 0.0.0.0 --port 5173 --strictPort
