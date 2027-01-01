#!/usr/bin/env bash
set -euo pipefail
CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."

if grep --recursive --line-number --extended-regexp 'extern crate (std|core)' crates/kernel/src; then
  echo 'The kernel has no std, so that it cannot read a clock, a file or the network.' >&2
  exit 1
fi

# Every crate of ours has its own line, so a new crate cannot hide a link between two others.
# `outside` limits the crates from the registry. Without it, any of them is allowed.
cargo metadata --format-version 1 --all-features --locked | jq --exit-status --raw-output '
  {
    "kernel": {ours: [], outside: ["thiserror"]},
    "api": {ours: [], outside: ["serde", "serde_json", "time", "utoipa", "uuid"]},
    "auth": {ours: [], outside: ["axum", "axum-extra", "oauth2", "reqwest", "serde", "serde_json", "sha2", "thiserror", "time", "tokio", "tower-http"]},
    "server": {ours: ["api", "auth", "kernel"]},
    "geo": {ours: ["api"]}
  } as $walls
  # What proves who is asking stays in one crate.
  | {"axum-extra": "auth", "oauth2": "auth", "sha2": "auth", "tower-http": "auth"} as $only_in
  | (.packages | map({key: .id, value: {name, ours: (.source == null)}}) | from_entries) as $packages
  | [.resolve.nodes[] | $packages[.id] as $crate | select($crate.ours)
      | $walls[$crate.name] as $wall
      | if $wall == null then "\($crate.name) has no line in scripts/check-walls.sh"
        else
          .deps[] | select(any(.dep_kinds[]; .kind != "dev")) | $packages[.pkg] as $dep
          | (if $dep.ours then $wall.ours else $wall.outside end) as $allowed
          | select(
              ($allowed != null and ($allowed | index($dep.name)) == null)
              or ($only_in[$dep.name] // $crate.name) != $crate.name
            )
          | "\($crate.name) must not depend on \($dep.name)"
        end]
  | if length == 0 then "walls ok" else (.[], ("" | halt_error(1))) end
'
