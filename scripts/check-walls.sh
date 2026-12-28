#!/usr/bin/env bash
set -euo pipefail
CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."

cargo metadata --format-version 1 --no-deps | jq --exit-status --raw-output '
  {
    "kernel": ["thiserror"],
    "api": ["serde", "utoipa"]
  } as $only
  | {"geo": ["server", "kernel"], "server": ["geo"]} as $never
  | [.packages[] | .name as $crate
      | .dependencies[] | select(.kind != "dev") | .name as $dep
      | select(
          ($only[$crate] != null and ($only[$crate] | index($dep)) == null)
          or (($never[$crate] // []) | index($dep)) != null)
      | "\($crate) must not depend on \($dep)"]
  | if length == 0 then "walls ok" else (.[], ("" | halt_error(1))) end
'
