#!/usr/bin/env bash
# Codespaces 를 처음 만들 때 한 번 실행: 백엔드·프론트엔드 의존성 설치
set -euo pipefail
cd "$(dirname "$0")/.."
python -m venv backend/.venv
backend/.venv/bin/pip install -q -r backend/requirements-dev.txt
(cd frontend && npm ci)
