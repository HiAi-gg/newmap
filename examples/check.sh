#!/usr/bin/env bash
# Build both example projects against the SDK package in this checkout.
# Run "bun run build && python3 sdk.py" first. Usage: bash examples/check.sh OUTPUT_DIRECTORY
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd); out=$(mkdir -p "$1" && cd "$1" && pwd)
build() {
  cp -r "$root/examples/$1" "$out/"; cd "$out/$1"
  sed -i "s#https://github.com[^\"]*newmap-sdk.tgz#file:$root/newmap-sdk.tgz#" package.json
  bun install --silent && bun run build
}
build react > "$out/react.log" 2>&1 & a=$!
build svelte > "$out/svelte.log" 2>&1 & b=$!
mkdir -p "$out/html"; cp "$root/examples/html/index.html" "$root/dist/newmap.mjs" "$out/html/"
wait $a || { cat "$out/react.log"; exit 1; }
wait $b || { cat "$out/svelte.log"; exit 1; }
echo 'examples ok'
