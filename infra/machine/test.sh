#!/usr/bin/env bash
# Checks a machine that setup.sh made. For machines of CI only, because it breaks the rules for a moment.
set -euo pipefail
CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")"

fail() {
  echo "test: $1" >&2
  exit 1
}
as_core() {
  runuser --user geonosis -- "$@"
}
kubectl() {
  k3s kubectl --namespace runs "$@"
}

docker build --quiet --target product --tag geonosis.test/product k3s >/dev/null
docker save geonosis.test/product | k3s ctr images import - >/dev/null

kubectl delete pod reach --ignore-not-found
as_core env KUBECONFIG=/etc/geonosis/kubeconfig k3s kubectl create --namespace runs --filename - <<'YAML'
apiVersion: v1
kind: Pod
metadata:
  name: reach
spec:
  runtimeClassName: gvisor
  restartPolicy: Never
  automountServiceAccountToken: false
  serviceAccountName: run
  securityContext:
    runAsNonRoot: true
    runAsUser: 1000
    seccompProfile: { type: RuntimeDefault }
  containers:
    - name: reach
      image: geonosis.test/product
      imagePullPolicy: Never
      securityContext:
        allowPrivilegeEscalation: false
        capabilities: { drop: [ALL] }
      command:
        - sh
        - -c
        - |
          cat /proc/version
          for address in 10.42.0.1:4001 10.42.0.1:4002 10.42.0.1:4000 10.42.0.1:5432 10.42.0.1:6443 10.43.0.1:443 1.1.1.1:443; do
            nc -w 3 "${address%:*}" "${address#*:}" </dev/null >/dev/null 2>&1 && echo "reached $address"
          done
          true
YAML
kubectl wait --for=jsonpath='{.status.phase}'=Succeeded --timeout=2m pod/reach
seen=$(kubectl logs reach)
echo "$seen"
grep --quiet --ignore-case gvisor <<<"$seen" || fail 'the pod does not run with gVisor'
[[ $(grep reached <<<"$seen") == $'reached 10.42.0.1:4001\nreached 10.42.0.1:4002' ]] ||
  fail 'the pod reaches something else than core and the gateway'
kubectl delete pod reach

refusal=$(as_core env KUBECONFIG=/etc/geonosis/kubeconfig k3s kubectl get --namespace runs secrets 2>&1) &&
  fail 'core can read secrets'
[[ $refusal == *Forbidden* ]] || fail "$refusal"
as_core cat /etc/geonosis/gateway/anthropic >/dev/null 2>&1 && fail 'core can read the key of the provider'
for secret in /etc/geonosis/github.{pem,secret}; do
  as_core cat "$secret" >/dev/null || fail "core cannot read $secret"
done
for user in "$(stat --format %u /etc/geonosis/gateway/anthropic)" "$(id --user nobody)"; do
  for secret in /etc/geonosis/github.{pem,secret}; do
    setpriv --reuid "$user" --clear-groups cat "$secret" >/dev/null 2>&1 &&
      fail "user $user can read $secret"
  done
done

conversations=/var/lib/geonosis/conversations
as_core touch "$conversations/test" || fail 'core cannot save a conversation'
runuser --user nobody -- ls "$conversations" >/dev/null 2>&1 && fail 'another user can read the conversations'
rm "$conversations/test"

rules=$(cat /etc/pods.nft)
systemctl stop k3s
nft delete table inet pods
echo broken >/etc/pods.nft
systemctl start k3s 2>/dev/null && fail 'k3s starts without the rules'
echo "$rules" >/etc/pods.nft
systemctl reset-failed k3s
systemctl start k3s
nft list table inet pods >/dev/null || fail 'k3s starts without the rules'
echo 'machine ok'
