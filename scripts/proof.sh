#!/usr/bin/env bash
set -uo pipefail
export KUBECONFIG=$GEONOSIS_TEST_KUBECONFIG
k() { kubectl --namespace runs "$@"; }
echo "cluster ready after $SECONDS s"
node=$(k get node -o jsonpath='{.items[0].status.addresses[0].address}')
pod() { # name image command
  k create -f - <<Y
apiVersion: v1
kind: Pod
metadata: {name: $1}
spec:
  runtimeClassName: $4
  restartPolicy: Never
  automountServiceAccountToken: false
  terminationGracePeriodSeconds: 1
  securityContext: {runAsNonRoot: true, runAsUser: 1000, seccompProfile: {type: RuntimeDefault}}
  containers:
  - name: main
    image: geonosis.test/$2:latest
    imagePullPolicy: Never
    $3
    securityContext: {allowPrivilegeEscalation: false, capabilities: {drop: [ALL]}}
    resources: {limits: {cpu: "1", memory: 128Mi, ephemeral-storage: 128Mi}, requests: {cpu: 10m}}
Y
}
pod idle idle "" gvisor
pod server shell 'command: [sh, -c, "echo hi > /tmp/index.html; httpd -f -p 8080 -h /tmp"]' gvisor
k wait --for=condition=Ready pod/idle pod/server --timeout=60s
k get pods -o wide; k describe pod idle | tail -15
ip=$(k get pod server -o jsonpath='{.status.podIP}')
kubectl create deployment outside --image=geonosis.test/shell:latest --port 8080 -- true >/dev/null 2>&1 || true
echo "from the machine to the pod:"; docker exec "$(docker ps -qf name=geonosis-k3s)" wget -qO- -T3 "http://$ip:8080" 
for kind in gvisor runc; do
[ $kind = runc ] && { kubectl create -f - <<Y
apiVersion: node.k8s.io/v1
kind: RuntimeClass
metadata: {name: runc}
handler: runc
Y
}
pod probe-$kind shell "command: [sh, -c, 'dmesg | head -3; id; cat /proc/version; for a in 1.1.1.1:80 10.43.0.1:443 $node:6443 $node:10250 $ip:8080; do nc -w 3 \${a%:*} \${a#*:} </dev/null && echo OPEN \$a || echo closed \$a; done']" $kind
for _ in $(seq 40); do case $(k get pod probe-$kind -o jsonpath='{.status.phase}') in Succeeded|Failed) break;; esac; sleep 1; done
k logs probe-$kind; done
echo "without the policy:"
k delete networkpolicy no-network; sleep 5
pod probe-open shell "command: [sh, -c, 'for a in 1.1.1.1:80 10.43.0.1:443 $node:6443 $node:10250 $ip:8080; do nc -w 3 \${a%:*} \${a#*:} </dev/null && echo OPEN \$a || echo closed \$a; done']" gvisor
sleep 20; k logs probe-open
docker logs "$(docker ps -qf name=geonosis-k3s)" 2>&1 | grep -iE "gvisor|runsc" | tail -5
k get events | tail -20
echo "end after $SECONDS s"
