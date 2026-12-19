#!/bin/sh
# Проверка перед каждой выкладкой — пирамида тестов:
#   1) юниты (node --test tests/unit): физика и логика игры без браузера, секунды;
#   2) функциональные (Playwright, проекты functional-2d и functional-3d): одна механика или сцена, состояние задаётся напрямую;
#   3) E2E (Playwright, проект e2e): путь игрока через интерфейс и заезды автопилотом;
#   4) снимки-эталоны (Playwright, проект visual): кадры сравниваются с принятыми образцами.
set -e
cd "$(dirname "$0")"
python3 build.py
node --test tests/unit/*.test.js
npx playwright test "$@"
