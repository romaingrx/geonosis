#!/usr/bin/env bash
set -euo pipefail
CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
export PATH="$PWD/.tools/bin:$PATH"

tests=$(mktemp)
trap 'rm -f "$tests"' EXIT
cargo nextest list --workspace --all-features --locked --cargo-quiet --message-format oneline >"$tests"
cargo run --quiet --locked --package server -- map check --tests "$tests"
