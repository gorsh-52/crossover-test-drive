#!/bin/sh
# проверка прототипа 3D: сборка падает — тесты не запускаются, иначе прогоняются на старом app.js
set -e
cd "$(dirname "$0")"
npx --yes esbuild main.js --bundle --minify --format=esm --outfile=app.js --log-level=error
python3 /home/claude/scratch/p3d.py | grep -E "LOAD|ERRS"
python3 /home/claude/scratch/p3d_orbit.py
python3 /home/claude/scratch/p3d_traffic.py
python3 /home/claude/scratch/p3d_wheels.py
