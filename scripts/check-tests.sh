#!/usr/bin/env bash
set -euo pipefail
CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."

manifests=$(cargo metadata --format-version 1 --no-deps | jq --exit-status --raw-output '.packages[].manifest_path')
in_src='^[[:space:]]*#!?\[(cfg\(((all|any)\((.*[ (,])?)?test[,)]|([a-z_]+::)*test(_case)?\b)'

failed=0
refuse() {
  echo "$1" >&2
  failed=1
}

while IFS= read -r manifest; do
  crate=$(dirname "$manifest")

  if grep --recursive --line-number --extended-regexp "$in_src" "$crate/src"; then
    refuse "Move these tests to $crate/tests/it."
  fi

  [[ -d $crate/tests ]] || continue
  [[ -f $crate/tests/it/main.rs ]] || refuse "$crate/tests/it needs a main.rs. Without it, no test runs."
  for file in "$crate"/tests/*; do
    [[ -e $file ]] || continue
    [[ $file == "$crate/tests/it" ]] || refuse "Move $file into tests/it and add it to main.rs."
  done
done <<<"$manifests"
[[ $failed == 0 ]] || exit 1

echo 'tests ok'
