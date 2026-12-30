#!/usr/bin/env bash
# Set the version, build and package. Usage: bash release.sh 1.2.0 [previous tag to reuse data packs from]
set -euo pipefail
cd "$(dirname "$0")"; version=$1; previous=${2:-}
sed -i -E "s/(\"version\": *\")[0-9][^\"]*\"/\1$version\"/" package.json server.json
grep -q "^## $version" CHANGELOG.md
rm -rf dist newmap-sdk.tgz newmap-selfhost.tgz
bun run build
python3 sdk.py
bash examples/check.sh "$(mktemp -d)"
out=release/$version; mkdir -p "$out"
cp newmap-sdk.tgz newmap-selfhost.tgz dist/{newmap,map,core,engine,personal,native,react-native}.mjs dist/{index,learn,offline,embed,demo,unified}.html "$out/"
if [ -n "$previous" ]; then gh release download "$previous" -D "$out" --clobber -p airports.json -p regions.json -p 'newmap-atlas-*.tar'; fi
(cd "$out" && rm -f SHA256SUMS && sha256sum * > SHA256SUMS)
echo "gh release create v$version $out/* --title 'NewMap $version'"
