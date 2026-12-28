#!/usr/bin/env bash
set -euo pipefail
CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."

failed=0
# `pnpm -r run` skips a package without the script, and says nothing.
need() {
  local package=$1 script=$2 files
  files=$(git ls-files -- "${@:3}")
  [[ -z $files ]] || jq --exit-status ".scripts.$script" "$package/package.json" >/dev/null || {
    echo "$package/package.json must have the script '$script'" >&2
    failed=1
  }
}
for package in apps/* packages/* infra; do
  need "$package" typecheck "$package/*.ts" "$package/*.tsx"
  need "$package" test "$package/tests/*"
done
[[ $failed == 0 ]] || exit 1

echo 'web scripts ok'
