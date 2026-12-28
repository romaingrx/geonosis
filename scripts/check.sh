#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
export PATH="$PWD/.tools/bin:$PATH"

command -v cargo-nextest cargo-deny >/dev/null || {
  echo 'Run scripts/setup.sh first.' >&2
  exit 1
}

step() {
  echo "== $*"
  "$@"
}

step scripts/check-walls.sh
step scripts/check-tests.sh
step scripts/check-lints.sh
step cargo fmt --all --check
step cargo clippy --workspace --all-targets --all-features --locked --quiet -- --deny warnings
step cargo nextest run --workspace --all-features --locked --cargo-quiet
step cargo deny --all-features --locked check

echo 'check ok'
