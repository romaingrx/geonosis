#!/usr/bin/env bash
# Runs a command with GEONOSIS_TEST_KUBECONFIG set to an empty k3s that ends with it.
# Set it yourself to use a cluster that this script made. It is not KUBECONFIG,
# because a shell may hold that for a real cluster, and tests must never write there.
set -euo pipefail

[[ -z ${GEONOSIS_TEST_KUBECONFIG:-} ]] || exec "$@"

command -v docker >/dev/null || {
  echo 'Install Docker, or set GEONOSIS_TEST_KUBECONFIG.' >&2
  exit 1
}

machine=$(dirname -- "${BASH_SOURCE[0]}")/../infra/machine/k3s
name=geonosis-k3s-$$
product=$name-product
files=$(mktemp -d)
clean() {
  docker rm --force --volumes "$name-machine" "$name-outside" "$name" >/dev/null 2>&1 || true
  docker image rm "$name" "$product" >/dev/null 2>&1 || true
  rm -rf "$files"
}
trap clean EXIT

build() {
  docker build --quiet --file "$machine/tests/Dockerfile" "$@" "$machine" >/dev/null
}
build --tag "$name"
build --tag "$product" --target product
docker run --detach --name "$name" --privileged --tmpfs /run --publish 127.0.0.1::6443 "$name" server >/dev/null
docker exec "$name" nft --file /etc/pods.nft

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

# A pod never downloads its image.
docker save "$product" | docker exec --interactive "$name" ctr --namespace k8s.io images import - >/dev/null
docker exec "$name" ctr --namespace k8s.io images tag \
  "docker.io/library/$product:latest" geonosis.test/poggle:latest >/dev/null

# The machine itself, and another one at the address where a cloud gives out its keys.
docker run --detach --name "$name-machine" --network "container:$name" "$product" listen >/dev/null
docker run --detach --name "$name-outside" --cap-add NET_ADMIN "$product" \
  sh -c "ip address add 169.254.169.254/32 dev eth0; exec listen" >/dev/null
outside=$(docker inspect --format '{{.NetworkSettings.Networks.bridge.IPAddress}}' "$name-outside")
docker exec "$name" ip route add 169.254.169.254 via "$outside"

address=$(docker port "$name" 6443/tcp)
docker exec "$name" kubectl config view --raw | sed "s/127.0.0.1:6443/$address/" >"$files/kubeconfig"
GEONOSIS_TEST_KUBECONFIG="$files/kubeconfig" "$@"
