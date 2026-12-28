#!/usr/bin/env bash
set -euo pipefail
CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."

generated=.sqlx

committed=$(mktemp -d)
trap 'rm -rf "$committed"' EXIT
cp -R "$generated" "$committed"

scripts/generate.sh

diff --recursive "$committed/$generated" "$generated" || {
  echo 'The generated files were out of date. They are correct now, so commit them.' >&2
  exit 1
}

echo 'generated ok'
