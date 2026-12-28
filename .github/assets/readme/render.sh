#!/usr/bin/env bash
set -euo pipefail
CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")"

chrome=${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}
profile=$(mktemp -d)
trap 'rm -rf "$profile"' EXIT

# render <name> <theme> <width> <height>
render() {
  "$chrome" --headless=new --hide-scrollbars --user-data-dir="$profile" \
    --default-background-color=00000000 --force-device-scale-factor=2 \
    --window-size="$3,$4" --virtual-time-budget=5000 \
    --screenshot="$PWD/$1.png" "file://$PWD/hero.html?theme=$2&w=$3" 2>/dev/null
}

for theme in light dark; do
  render "hero-$theme" "$theme" 880 640
  render "hero-$theme-phone" "$theme" 400 680
done
