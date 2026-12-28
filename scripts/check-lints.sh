#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

failed=0
for manifest in crates/*/Cargo.toml; do
  if ! grep --after-context=1 --line-regexp --fixed-strings '[lints]' "$manifest" \
    | grep --quiet --line-regexp --fixed-strings 'workspace = true'; then
    echo "$manifest must say [lints] workspace = true" >&2
    failed=1
  fi
done
[[ $failed == 0 ]] || exit 1

echo 'lints ok'
