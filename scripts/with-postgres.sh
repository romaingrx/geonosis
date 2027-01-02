#!/usr/bin/env bash
# Runs a command with DATABASE_URL set to an empty Postgres that ends with it.
# Each run gets its own, so several clones can test at the same time.
# Without Docker, set GEONOSIS_TEST_DATABASE_URL. It is not DATABASE_URL, because
# a shell may hold that for a real server, and tests must never write there.
set -euo pipefail

if [[ -n ${GEONOSIS_TEST_DATABASE_URL:-} ]]; then
  DATABASE_URL=$GEONOSIS_TEST_DATABASE_URL exec "$@"
fi

if ! command -v docker >/dev/null && command -v initdb >/dev/null; then
  files=$(mktemp -d)
  trap 'pg_ctl stop --silent --mode immediate --pgdata "$files/data" || true; rm -rf "$files"' EXIT
  initdb --encoding UTF8 --locale C.UTF-8 --auth trust --username postgres --pgdata "$files/data" >/dev/null
  pg_ctl start --silent --wait --pgdata "$files/data" --log "$files/log" \
    --options "-c listen_addresses= -c unix_socket_directories=$files -c fsync=off -c max_connections=500" || {
    cat "$files/log" >&2
    exit 1
  }
  DATABASE_URL="postgres://postgres@localhost/postgres?host=$files" "$@"
  exit
fi

command -v docker >/dev/null || {
  echo 'Install Docker, or set GEONOSIS_TEST_DATABASE_URL to an empty Postgres 18 or newer.' >&2
  exit 1
}

# uuidv7() needs Postgres 18.
image=postgres:19.0-alpine@sha256:6b82e2d3451fb17269ec8993e3aaad8e02f8d729c8c207a0a3cb83a3e938b6b8
container=$(docker create --tmpfs /var/lib/postgresql \
  --publish 127.0.0.1::5432 --env POSTGRES_PASSWORD=postgres "$image" \
  -c fsync=off -c max_connections=500)
trap 'docker rm --force --volumes "$container" >/dev/null' EXIT
docker start "$container" >/dev/null

# The image first runs a private server without TCP, so ask over TCP.
for _ in {1..150}; do
  docker exec "$container" pg_isready --quiet --host 127.0.0.1 2>/dev/null && break
  sleep 0.2
done
docker exec "$container" pg_isready --quiet --host 127.0.0.1 || {
  docker logs "$container" >&2
  exit 1
}

address=$(docker port "$container" 5432/tcp)
DATABASE_URL="postgres://postgres:postgres@$address/postgres" "$@"
