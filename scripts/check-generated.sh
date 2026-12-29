#!/usr/bin/env bash
set -euo pipefail
CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."

generated=(
  .sqlx
  apps/web/src/routeTree.gen.ts
  packages/api/openapi.json
  packages/api/src/generated
)

committed=$(mktemp -d)
trap 'rm -rf "$committed"' EXIT
tar -cf - "${generated[@]}" | tar -xf - -C "$committed"

scripts/generate.sh

stale=
for path in "${generated[@]}"; do
  diff --recursive "$committed/$path" "$path" || stale=1
done
if [[ -n $stale ]]; then
  echo 'The generated files were out of date. They are correct now, so commit them.' >&2
  exit 1
fi

echo 'generated ok'
