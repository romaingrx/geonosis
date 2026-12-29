#!/usr/bin/env bash
# Runs a command with GEONOSIS_TEST_KUBECONFIG set to an empty k3s that ends with it.
# Set it yourself to use another cluster that has infra/machine/k3s. It is not KUBECONFIG,
# because a shell may hold that for a real cluster, and tests must never write there.
set -euo pipefail

[[ -z ${GEONOSIS_TEST_KUBECONFIG:-} ]] || exec "$@"

command -v docker >/dev/null || {
  echo 'Install Docker, or set GEONOSIS_TEST_KUBECONFIG.' >&2
  exit 1
}

machine=$(dirname -- "${BASH_SOURCE[0]}")/../infra/machine/k3s
idle_image=docker.io/rancher/mirrored-pause:3.10.2@sha256:f548e0e8e3dc1896ca956272154dde3314e8cc4fde0a57577ee9fa1c63f5baf4
shell_image=docker.io/library/busybox:1.37.0@sha256:5b0da975d434fb4475a57a353c505122dffbe8b066b7414a3a4391e20bc41028
name=geonosis-k3s-$$
files=$(mktemp -d)
clean() {
  docker rm --force --volumes "$name" >/dev/null 2>&1 || true
  docker image rm "$name" >/dev/null 2>&1 || true
  rm -rf "$files"
}
trap clean EXIT

docker build --quiet --tag "$name" --file "$machine/tests/Dockerfile" "$machine" >/dev/null
docker run --detach --name "$name" --privileged --tmpfs /run --publish 127.0.0.1::6443 \
  --entrypoint sh "$name" -c "nft -f /etc/pods.nft && exec k3s server" >/dev/null

# The binding is the last object of runs.yaml, and no pod starts without the account.
is_ready() {
  docker exec "$name" kubectl get --namespace runs rolebinding/core serviceaccount/default \
    && docker exec "$name" kubectl wait --for=condition=Ready node --all --timeout=1s
}
for _ in {1..120}; do
  is_ready >/dev/null 2>&1 && break
  sleep 0.5
done
is_ready >/dev/null || {
  docker logs "$name" >&2
  exit 1
}

# The names that the tests use. A pod never downloads its image.
load() {
  docker exec "$name" ctr --namespace k8s.io images pull "$2" >/dev/null
  docker exec "$name" ctr --namespace k8s.io images tag "$2" "geonosis.test/$1:latest" >/dev/null
}
load idle "$idle_image"
load shell "$shell_image"

address=$(docker port "$name" 6443/tcp)
docker exec "$name" kubectl config view --raw | sed "s/127.0.0.1:6443/$address/" >"$files/kubeconfig"
GEONOSIS_TEST_KUBECONFIG="$files/kubeconfig" "$@"
