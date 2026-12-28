#!/usr/bin/env bash
set -euo pipefail
CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
export PATH="$PWD/.tools/bin:$PATH"

for program in prek just cargo-nextest cargo-deny cargo-sqlx; do
  command -v "$program" >/dev/null || {
    echo "$program is missing. Run scripts/setup.sh first." >&2
    exit 1
  }
done
[[ -d node_modules ]] || {
  echo "node_modules is missing. Run scripts/setup.sh first." >&2
  exit 1
}

step() {
  echo "== $*"
  "$@"
}

# The hooks hold the fast checks: formatting, walls, places of tests, lints, scripts.
step prek run --all-files --show-diff-on-failure
step prek run --all-files --hook-stage manual gitleaks-history
step scripts/check-docs.sh
step cargo clippy --workspace --all-targets --all-features --locked --quiet -- --deny warnings
step scripts/with-postgres.sh scripts/check-generated.sh
step scripts/with-postgres.sh cargo nextest run --workspace --all-features --locked --cargo-quiet
# Without --bins, a program with the name of its library is left out.
step env RUSTDOCFLAGS=--deny=warnings cargo doc --workspace --no-deps --document-private-items --all-features --locked --quiet
step env RUSTDOCFLAGS=--deny=warnings cargo doc --workspace --no-deps --bins --document-private-items --all-features --locked --quiet
# nextest does not run the examples in doc comments.
step cargo test --doc --workspace --all-features --locked --quiet
step cargo deny --all-features --locked check
step pnpm run check
step scripts/check-licenses.sh
step pnpm audit

echo 'check ok'
