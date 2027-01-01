#!/usr/bin/env bash
# Starts the server with the map of this repo. Needs DATABASE_URL, see with-postgres.sh.
set -euo pipefail
CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."

export GEONOSIS_CONVERSATIONS=$PWD/target/conversations
cargo run --package server -- map save geonosis
exec cargo run --package server -- serve
