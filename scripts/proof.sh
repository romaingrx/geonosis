#!/usr/bin/env bash
set -uo pipefail
export KUBECONFIG=$GEONOSIS_TEST_KUBECONFIG
k() { kubectl --namespace runs "$@"; }
c=$(docker ps -qf name=geonosis-k3s)
lsmod | grep br_netfilter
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
over() { for _ in $(seq 60); do case $(k get pod $1 -o jsonpath='{.status.phase}') in Succeeded|Failed) break;; esac; sleep 0.5; done; }
for p in 4000 4001 4002; do docker exec -d $c sh -c "while :; do echo hi-$p | busybox nc -l -p $p; done"; done
pod server shell 'command: [sh, -c, "echo hi > /tmp/index.html; httpd -f -p 8080 -h /tmp"]' gvisor
k wait --for=condition=Ready pod/server --timeout=60s
ip=$(k get pod server -o jsonpath='{.status.podIP}')
k create -f - <<Y
apiVersion: v1
kind: Service
metadata: {name: open}
spec: {type: NodePort, selector: {a: b}, ports: [{port: 80, nodePort: 30080, targetPort: 8080}]}
Y
k label pod server a=b
probe='for a in 1.1.1.1:80 10.43.0.1:443 NODE:6443 NODE:10250 NODE:30080 NODE:4000 NODE:4001 NODE:4002 10.42.0.1:6443 10.42.0.1:4001 10.42.0.1:4002 IP:8080 169.254.169.254:80; do nc -w 2 ${a%:*} ${a#*:} </dev/null >/tmp/o 2>&1 && echo OPEN $a $(head -c 20 /tmp/o) || echo closed $a; done; ip -6 addr | grep inet6'
probe=${probe//NODE/$node}; probe=${probe//IP/$ip}
kubectl create -f - <<Y
apiVersion: node.k8s.io/v1
kind: RuntimeClass
metadata: {name: runc}
handler: runc
Y
for kind in gvisor runc; do pod probe-$kind shell "command: [sh, -c, '$probe']" $kind; done
for kind in gvisor runc; do over probe-$kind; echo "== $kind"; k logs probe-$kind; done
docker exec $c nft list table inet pods
echo "== without the wall"; docker exec $c nft delete table inet pods
pod probe-open shell "command: [sh, -c, '$probe']" gvisor; over probe-open; k logs probe-open

echo "== secret after its pod"
k create -f - <<Y
apiVersion: v1
kind: Pod
metadata: {name: secret-pod}
spec:
  runtimeClassName: gvisor
  restartPolicy: Never
  automountServiceAccountToken: false
  terminationGracePeriodSeconds: 1
  securityContext: {runAsNonRoot: true, runAsUser: 1000, runAsGroup: 1000, fsGroup: 1000, seccompProfile: {type: RuntimeDefault}}
  volumes: [{name: access, secret: {secretName: secret-pod, defaultMode: 0440}}]
  containers:
  - name: main
    image: geonosis.test/shell:latest
    imagePullPolicy: Never
    command: [sh, -c, "id; ls -lLn /run/geonosis; cat /run/geonosis/core; echo x > /run/geonosis/core; sleep 100"]
    volumeMounts: [{name: access, mountPath: /run/geonosis, readOnly: true}]
    securityContext: {allowPrivilegeEscalation: false, capabilities: {drop: [ALL]}}
Y
uid=$(k get pod secret-pod -o jsonpath='{.metadata.uid}'); sleep 2
s=$SECONDS
k create -f - <<Y
apiVersion: v1
kind: Secret
metadata: {name: secret-pod, ownerReferences: [{apiVersion: v1, kind: Pod, name: secret-pod, uid: $uid}]}
immutable: true
stringData: {core: token-1}
Y
k wait --for=condition=Ready pod/secret-pod --timeout=40s; echo "ready $((SECONDS-s)) s after the secret"
sleep 1; k logs secret-pod
k delete pod secret-pod; for i in $(seq 40); do k get secret secret-pod >/dev/null 2>&1 || { echo "secret gone after $i"; break; }; sleep 0.5; done
