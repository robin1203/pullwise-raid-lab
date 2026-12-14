#!/usr/bin/env bash
# Warcraft Logs 접근 토큰 발급·출력 (비밀값이니 안전한 입력 칸에만 붙여 넣을 것)
cd "$(dirname "$0")" && exec backend/.venv/bin/python backend/print_token.py
