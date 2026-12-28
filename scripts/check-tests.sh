#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

if grep --recursive --line-number --extended-regexp '#\[(cfg\(test\)|(tokio::)?test)' crates/*/src; then
  echo 'Move these tests to the tests folder of the crate.' >&2
  exit 1
fi

if find crates/*/tests -mindepth 1 -maxdepth 1 ! -name it | grep .; then
  echo 'Move these files into tests/it and add them to main.rs.' >&2
  exit 1
fi

echo 'tests ok'
