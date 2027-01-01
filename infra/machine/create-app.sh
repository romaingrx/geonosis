#!/usr/bin/env bash
# Makes the GitHub App as which core works. Run setup.sh first, and again after it.
set -euo pipefail

fail() {
  echo "create-app: $1" >&2
  exit 1
}

key=/etc/geonosis/github.pem
[[ -n ${1:-} ]] || fail 'give a name for the app, for example geonosis-<your GitHub login>'
[[ $EUID == 0 ]] || fail 'run this with sudo'
id geonosis >/dev/null 2>&1 || fail 'run setup.sh first'

# The page has the same port on every machine that forwards it, see lima.yaml.
geonosis create-app "$1" --listen 127.0.0.1:4004 --settings /etc/geonosis/loop.env --key "$key"
chown geonosis "$key"
chmod 400 "$key"
