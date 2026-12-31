# syntax=docker/dockerfile:1
# What k3s needs, for the machine and for the tests.
FROM scratch AS gvisor-amd64
ADD --unpack=true --checksum=sha256:c62e662323370b62f96594453e0f0ac4adc63abd0d62c86b66e750238a216ad8 https://storage.googleapis.com/gvisor/releases/release/20261229.0/x86_64/gvisor.tar.bz2 /

FROM scratch AS gvisor-arm64
ADD --unpack=true --checksum=sha256:cc648b2b0726823a6c1e65c14316d1709a89c34e6171f6963935773432b98177 https://storage.googleapis.com/gvisor/releases/release/20261229.0/aarch64/gvisor.tar.bz2 /

FROM gvisor-$TARGETARCH AS gvisor

# Each file at the place where the machine needs it. ../setup.sh unpacks this on a machine.
FROM scratch AS files
COPY --from=gvisor / /usr/local/bin/
COPY config.yaml /etc/rancher/k3s/
COPY runsc.toml /etc/containerd/
COPY pods.nft /etc/
COPY k3s.service.conf /etc/systemd/system/k3s.service.d/geonosis.conf
COPY runs.yaml /var/lib/rancher/k3s/server/manifests/
COPY gvisor.toml /var/lib/rancher/k3s/agent/etc/containerd/config-v3.toml.d/

# The image of a product, with a stand-in for geo.
FROM busybox:1.37.0@sha256:5b0da975d434fb4475a57a353c505122dffbe8b066b7414a3a4391e20bc41028 AS product
COPY tests/geo tests/listen /bin/
CMD ["sleep", "infinity"]

# k3s as on the machine, in a container. setup.sh installs this version.
FROM rancher/k3s:v1.37.4-k3s1@sha256:df13d70f3ae9f8b4fc60516ef6c78d6f7da7367e41016611ed9a7f2e9b804f9a
COPY --from=files / /
