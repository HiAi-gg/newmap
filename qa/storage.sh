#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export PGHOST=/var/run/postgresql PGPORT=5432 PGUSER="$(id -un)" PGDATABASE="newmap_store_test_$$"
createdb --maintenance-db=postgres "$PGDATABASE"
trap 'dropdb --maintenance-db=postgres "newmap_store_test_$$"' EXIT
env -i HOME="$HOME" PATH="$PATH" PGUSER="$PGUSER" PGDATABASE="$PGDATABASE" bun --no-env-file qa/storage.ts
