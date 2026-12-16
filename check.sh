#!/bin/sh
# Проверка перед каждой выкладкой: сборка, юнит-тесты физики, сквозные тесты в Chrome с автопилотом.
set -e
cd "$(dirname "$0")"
python3 build.py
node --test tests/unit/*.test.js
python3 tests/e2e/run.py all
