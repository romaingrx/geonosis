#!/usr/bin/env bash
set -euo pipefail
CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
export PATH="$PWD/.tools/bin:$PATH"

cmp --silent scripts/setup.sh .tools/setup.sh || {
  echo 'The tools are missing or old. Run scripts/setup.sh first.' >&2
  exit 1
}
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
# Before the first build, because a build runs the build scripts of the dependencies.
step cargo deny --all-features --locked check --deny unmatched-allow-build-script
# Unused dependencies, and files that no module names, such as a test that never runs.
step cargo shear --locked --deny-warnings
step cargo clippy --workspace --all-targets --all-features --locked --quiet -- --deny warnings
step scripts/with-postgres.sh scripts/check-generated.sh
step scripts/with-postgres.sh scripts/with-k3s.sh cargo nextest run --workspace --all-features --locked --cargo-quiet
step scripts/check-map.sh
# Without --bins, a program with the name of its library is left out.
step env RUSTDOCFLAGS=--deny=warnings cargo doc --workspace --no-deps --document-private-items --all-features --locked --quiet
step env RUSTDOCFLAGS=--deny=warnings cargo doc --workspace --no-deps --bins --document-private-items --all-features --locked --quiet
# nextest does not run the examples in doc comments.
step cargo test --doc --workspace --all-features --locked --quiet
step scripts/with-geo.sh infra/machine/gateway/test.sh
step pnpm run check
step scripts/check-licenses.sh
step pnpm audit

echo 'check ok'
