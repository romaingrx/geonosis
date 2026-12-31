#!/usr/bin/env bash
# Runs a command with GEONOSIS_TEST_KUBECONFIG set to an empty k3s that ends with it, and
# GEONOSIS_TEST_K3S to the name of its container.
# Set both yourself to use a cluster that this script made. It is not KUBECONFIG,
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
  docker image rm "$name" "$product" "$product-other" >/dev/null 2>&1 || true
  rm -rf "$files"
}
trap clean EXIT

build() {
  docker build --quiet "$@" "$machine" >/dev/null
}
build --tag "$name"
build --tag "$product" --target product
build --tag "$product-other" --target product --label other=
docker run --detach --name "$name" --privileged --tmpfs /run --publish 127.0.0.1::6443 --entrypoint sh "$name" \
  -c 'nft --file /etc/pods.nft && exec k3s server' >/dev/null

# k3s cannot set up its cgroups while a `docker exec` runs, so the log has to say first that it did.
# The binding is the last object of runs.yaml, and no pod starts without the account.
is_ready() {
  docker logs "$name" 2>&1 | grep --fixed-strings 'k3s is up and running' \
    && docker exec "$name" kubectl get --namespace runs rolebinding/core serviceaccount/run \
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
docker save "$product" "$product-other" | docker exec --interactive "$name" ctr --namespace k8s.io images import - >/dev/null
docker exec "$name" ctr --namespace k8s.io images tag "docker.io/library/$product:latest" \
  geonosis.test/poggle:latest geonosis.test/moves:latest >/dev/null
docker exec "$name" ctr --namespace k8s.io images tag "docker.io/library/$product-other:latest" \
  geonosis.test/other:latest >/dev/null

# 169.254.169.254 is where a cloud gives out the keys of a machine.
docker run --detach --name "$name-machine" --network "container:$name" "$product" listen >/dev/null
docker run --detach --name "$name-outside" --cap-add NET_ADMIN "$product" \
  sh -c "ip address add 169.254.169.254/32 dev eth0; exec listen" >/dev/null
outside=$(docker inspect --format '{{.NetworkSettings.Networks.bridge.IPAddress}}' "$name-outside")
docker exec "$name" ip route add 169.254.169.254 via "$outside"

address=$(docker port "$name" 6443/tcp)
docker exec "$name" kubectl config view --raw | sed "s/127.0.0.1:6443/$address/" >"$files/kubeconfig"
GEONOSIS_TEST_K3S="$name" GEONOSIS_TEST_KUBECONFIG="$files/kubeconfig" "$@" || {
  status=$?
  # A test that hangs is killed, and says nothing about its pods.
  docker exec "$name" kubectl describe nodes,pods --all-namespaces >&2 || true
  docker exec "$name" kubectl logs --namespace runs --selector geonosis/run --prefix --ignore-errors --tail=-1 \
    | sed 's/: ey.*/: a token/' >&2 || true
  docker logs --tail 100 "$name" >&2 || true
  exit "$status"
}
