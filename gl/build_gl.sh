#!/bin/sh
# сборка 3D-сцены игры в один скрипт; import.meta.url нужен загрузчику Draco только для путей, декодер у нас вшит
cd "$(dirname "$0")" && npx --yes esbuild gl3d.js --bundle --minify --format=iife --outfile=gl3d.bundle.js --log-level=error '--define:import.meta.url="https://game.local/gl/gl3d.js"'
