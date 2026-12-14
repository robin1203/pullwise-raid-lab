#!/usr/bin/env bash
# Warcraft Logs API 키가 제대로 들어갔는지 점검 (키 값은 출력하지 않음)
cd "$(dirname "$0")" && exec backend/.venv/bin/python backend/check_key.py
