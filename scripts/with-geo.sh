#!/usr/bin/env bash
# Runs a command with GEO set to a geo that runs in any Linux image, because it needs no C library.
set -euo pipefail
crate=$(CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../crates/geo" && pwd)

folder=$(mktemp -d)
trap 'rm -rf "$folder"' EXIT
target=$(uname -m | sed s/arm64/aarch64/)-unknown-linux-musl
rustup --quiet target add "$target"
cargo install --quiet --locked --debug --target "$target" --config "target.$target.linker='rust-lld'" \
  --path "$crate" --root "$folder"
GEO=$folder/bin/geo "$@"
