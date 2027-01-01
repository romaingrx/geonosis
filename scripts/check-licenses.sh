#!/usr/bin/env bash
# Every npm package must have a license from this list. cargo deny holds the list of the crates.
set -euo pipefail
CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."

refused=$(pnpm --recursive licenses list --json | jq --raw-output '
  ["Apache-2.0", "BSD-3-Clause", "MIT",
   "BSD-2-Clause", "BlueOak-1.0.0", "CC-BY-4.0", "CC0-1.0", "ISC", "MPL-2.0", "OFL-1.1", "Python-2.0", "Unlicense",
   "(MIT OR CC0-1.0)", "(BSD-3-Clause AND Apache-2.0)"] as $allowed
  # Its LICENSE file is the BSD-3-Clause text.
  | ["css-mediaquery"] as $reviewed
  # Accepted with this license only. This one is a list of names, which only the Pulumi programs load.
  | ["spdx-exceptions: CC-BY-3.0"] as $accepted
  | to_entries[]
  | .key as $license
  # SPDX names have no case.
  | select($allowed | map(ascii_downcase) | index($license | ascii_downcase) | not)
  | .value[]
  | select(.name as $name | $reviewed | index($name) | not)
  | "\(.name): \($license)"
  | select(. as $package | $accepted | index($package) | not)
')

if [[ -n $refused ]]; then
  echo "These packages have a license that is not on the list:" >&2
  echo "$refused" >&2
  exit 1
fi
