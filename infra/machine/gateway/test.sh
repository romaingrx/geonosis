#!/usr/bin/env bash
# Runs the gateway against a stand-in model server and core, on a network without a way out.
# The program at GEO and Claude Code work through it too, see scripts/with-geo.sh.
set -euo pipefail
CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")"

geo=${GEO:?}
name=geonosis-gateway-$$
keys=$(mktemp -d)
clean() {
  docker rm --force "$name" >/dev/null 2>&1 || true
  docker network rm "$name" >/dev/null 2>&1 || true
  docker image rm "$name" "$name-tests" >/dev/null 2>&1 || true
  rm -rf "$keys"
}
trap clean EXIT

docker build --quiet --tag "$name" . >/dev/null
docker build --quiet --tag "$name-tests" tests >/dev/null
docker run --rm "$name-tests" ty check
docker network create --internal "$name" >/dev/null

# The gateway runs as another user than the owner of the folder.
chmod 755 "$keys"
docker run --rm --user "$(id -u):$(id -g)" --volume "$keys:/keys" "$name-tests" python runs.py

addresses=(--env CORE_ADDRESS=tests:9001 --env ANTHROPIC_URL=http://tests:9000)
settings=(--volume "$keys:/keys:ro" "${addresses[@]}")

refuses_to_start() {
  local reason=$1
  shift
  # --validate-only loads the settings and stops, so a success means that it would run.
  if docker run --rm "$@" "$name" -f /config.yaml --validate-only >/dev/null 2>&1; then
    echo "the gateway accepts $reason" >&2
    exit 1
  fi
}
# Without this, a wrong option would look like a refusal.
docker run --rm "${settings[@]}" "$name" -f /config.yaml --validate-only >/dev/null
refuses_to_start 'no address of core' --volume "$keys:/keys:ro" --env ANTHROPIC_URL=http://tests:9000
refuses_to_start 'no address of the provider' --volume "$keys:/keys:ro" --env CORE_ADDRESS=tests:9001
refuses_to_start 'an empty address of the provider' "${settings[@]}" --env ANTHROPIC_URL=
for file in anthropic runs.jwks.json; do
  mkdir "$keys/without"
  cp "$keys/anthropic" "$keys/runs.jwks.json" "$keys/without/"
  rm "$keys/without/$file"
  refuses_to_start "no $file" --volume "$keys/without:/keys:ro" "${addresses[@]}"
  rm -r "$keys/without"
done

docker run --detach --name "$name" --network "$name" --network-alias gateway "${settings[@]}" "$name" >/dev/null
docker run --rm --network "$name" --network-alias tests --user "$(id -u):$(id -g)" \
  --volume "$keys:/keys" --volume "$geo:/usr/local/bin/geo:ro" "$name-tests" pytest --quiet || {
  docker logs "$name" >&2
  exit 1
}

logs=$(docker logs "$name" 2>&1)
if grep --extended-regexp 'fake-|secret-|eyJ' <<<"$logs"; then
  echo 'the log holds a key, a token, a prompt or an answer' >&2
  exit 1
fi
for field in '"jwt.sub":"run-1"' '"path":"/v1/files"' '"gen_ai.request.model":"claude-asked"' \
  '"gen_ai.response.model":"claude-answered"' \
  '"gen_ai.usage.input_tokens":19' '"gen_ai.usage.output_tokens":7'; do
  grep --quiet --fixed-strings "$field" <<<"$logs" || {
    echo "the log lacks $field" >&2
    exit 1
  }
done
echo 'gateway ok'
