#!/usr/bin/env bash
set -euo pipefail
CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."

manifests=$(cargo metadata --format-version 1 --no-deps | jq --exit-status --raw-output '.packages[].manifest_path')

failed=0
while IFS= read -r manifest; do
  section=$(grep --after-context=1 --line-regexp --fixed-strings '[lints]' "$manifest" || true)
  if [[ $section != $'[lints]\nworkspace = true' ]]; then
    echo "$manifest must say [lints] workspace = true" >&2
    failed=1
  fi
done <<<"$manifests"
[[ $failed == 0 ]] || exit 1

echo 'lints ok'
