#!/usr/bin/env bash
# Writes the generated files. Needs DATABASE_URL, see with-postgres.sh.
set -euo pipefail
CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
export PATH="$PWD/.tools/bin:$PATH"

cargo sqlx migrate run --source crates/server/migrations
cargo sqlx prepare --workspace -- --all-targets --all-features
