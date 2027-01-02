#!/usr/bin/env bash
set -euo pipefail
CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."

# The image for agents has them already, because a pod has no network.
[[ -e .tools || -z ${GEONOSIS_TOOLS:-} ]] || cp -R "$GEONOSIS_TOOLS" .tools

bin="$PWD/.tools/bin"
mkdir -p "$bin"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

fail() {
  echo "setup: $1" >&2
  exit 1
}

checksum() {
  if command -v sha256sum >/dev/null; then sha256sum "$1"; else shasum -a 256 "$1"; fi | cut -d ' ' -f 1
}

# install <program> <version> <sha256> <url>
install() {
  local program=$1 version=$2 expected=$3 url=$4
  local archive="$work/$program.tar.gz" stamp="$bin/.$program-$version"
  [[ -e $stamp && -x $bin/$program ]] && return

  curl --fail --silent --show-error --location --retry 3 --output "$archive" "$url"
  [[ $(checksum "$archive") == "$expected" ]] || fail "wrong checksum for $url"

  mkdir -p "$work/$program"
  tar -xzf "$archive" -C "$work/$program"
  find "$work/$program" -type f -name "$program" -exec mv {} "$bin/$program" \;
  [[ -x $bin/$program ]] || fail "$program is not in $url"
  rm -f "$bin/.$program"-[0-9]*
  touch "$stamp"
}

for program in cargo curl git jq pnpm tar; do
  command -v "$program" >/dev/null || fail "install $program first"
done

nextest=0.9.154
deny=0.22.3
shear=1.14.1
prek=0.6.2
just=1.60.0
sqlx=0.9.1

platform="$(uname -s)-$(uname -m)"
case $platform in
  Darwin-arm64)
    nextest_target=universal-apple-darwin
    target=aarch64-apple-darwin
    nextest_sum=0418664e66de28e13d9e2cf8c3e0db947b2f59c6d5133c593538aef4e23f4ca8
    deny_sum=be9bf38764d7b87998a27cd1897e507161bd6ac18fca12609cb292b6853ba4c9
    shear_sum=925a8e005a4966ce1e3f63d70743dbc68dd16e3369eea9aa91cfcb3ba61727cf
    prek_sum=81e19d8896b08786084373f37a85181df9972c7f0cc8ed4efd1f7034e3f64bc5
    just_sum=e106705404a9d8a6309378437503bc32d5e81c60afb194996ea8079f0936debd
    ;;
  Linux-aarch64)
    nextest_target=aarch64-unknown-linux-musl
    target=aarch64-unknown-linux-musl
    nextest_sum=175cfa276c1a5f13e26ea45ff75fed7e97e22b38d06bcd1dd0645d9c420c6358
    deny_sum=7058ed596d0c395c793f8b9da2a5f9c1701bcf80988bead0e3774b30fc15b68d
    shear_sum=7b8c61cca4f2628cbc847ba4dfda37924b8dd2dba8ba19fe4107797f87e6b3ea
    prek_sum=3081cc84fdd3e6b774564c866deaf9ac181efb07f72cd507df81e3b607a649d6
    just_sum=0f87f3faa0b6de4316e75e599543d9011476299702015191ad085870466125ca
    ;;
  Linux-x86_64)
    nextest_target=x86_64-unknown-linux-musl
    target=x86_64-unknown-linux-musl
    nextest_sum=20e8811cceb5e48aadaec635b5f8429933d358ab701891f2eebb31a8e1c080a1
    deny_sum=f035cdae94653ba549241b4ef9e442b35649e9f7f5c1ee462381571763a9ff8c
    shear_sum=7b4cec5ec12e22717670721ace1edbd97a65cb9e08864466d292a3009bb85d1a
    prek_sum=5153e6944cf40e8df272b0cdc0e738d0c2af8fd00ab0182f1b8e497c15d0db8d
    just_sum=c8f0c3c43a4ad4061857a491dce23427f2828f24cff2ebb6dd8d8024ba79a131
    ;;
  *) fail "no tools are pinned for $platform" ;;
esac

# check.sh compares the copy that a complete setup leaves, to refuse other tools.
rm -f .tools/setup.sh

github=https://github.com
pids=()
install cargo-nextest "$nextest" "$nextest_sum" \
  "$github/nextest-rs/nextest/releases/download/cargo-nextest-$nextest/cargo-nextest-$nextest-$nextest_target.tar.gz" &
pids+=($!)
install cargo-deny "$deny" "$deny_sum" \
  "$github/EmbarkStudios/cargo-deny/releases/download/$deny/cargo-deny-$deny-$target.tar.gz" &
pids+=($!)
install cargo-shear "$shear" "$shear_sum" \
  "$github/Boshen/cargo-shear/releases/download/v$shear/cargo-shear-$target.tar.gz" &
pids+=($!)
install prek "$prek" "$prek_sum" \
  "$github/j178/prek/releases/download/v$prek/prek-$target.tar.gz" &
pids+=($!)
install just "$just" "$just_sum" \
  "$github/casey/just/releases/download/$just/just-$just-$target.tar.gz" &
pids+=($!)
# sqlx publishes no built program. This version matches the one in Cargo.toml.
cargo install --quiet --locked --root .tools --version "=$sqlx" \
  --no-default-features --features postgres --bin cargo-sqlx sqlx-cli &
pids+=($!)
for pid in "${pids[@]}"; do wait "$pid"; done

if ! errors=$("$bin/prek" install --quiet --allow-missing-config --prepare-hooks 2>&1); then
  [[ $errors == *'require Git 2.54'* ]] || fail "cannot install the git hooks: $errors"
  echo 'setup: no new hooks for this worktree, because they need git 2.54.' >&2
fi
cargo fetch --locked --quiet
pnpm install --frozen-lockfile --silent

cp scripts/setup.sh .tools/setup.sh

echo 'setup ok'
