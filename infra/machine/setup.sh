#!/usr/bin/env bash
# Makes this Ubuntu machine run Geonosis for one person. Run it again after an update of the repo.
set -euo pipefail
CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.."

fail() {
  echo "setup: $1" >&2
  exit 1
}

person=${1:-}
key=/etc/geonosis/gateway/anthropic
app_secrets=(/etc/geonosis/github.pem /etc/geonosis/github.secret)
[[ -n $person ]] || fail 'give your GitHub login'
[[ $EUID == 0 ]] || fail 'run this with sudo'
[[ -s $key ]] || fail "write the key of Anthropic to $key"

export DEBIAN_FRONTEND=noninteractive
apt-get update --quiet=2
apt-get install --quiet=2 --no-install-recommends \
  curl docker-buildx docker.io gcc libc6-dev nftables postgresql rustup

cargo install --locked --path crates/server --root /usr/local

docker build --target files --output type=tar,dest=- infra/machine/k3s |
  tar --extract --directory / --no-overwrite-dir --keep-directory-symlink
k3s=$(sed --quiet 's/^FROM rancher\/k3s:\(.*\)-\(k3s[0-9]*\)@.*/\1+\2/p' infra/machine/k3s/Dockerfile)
curl --fail --silent --show-error --location --retry 3 \
  "https://raw.githubusercontent.com/k3s-io/k3s/$k3s/install.sh" |
  INSTALL_K3S_VERSION=$k3s INSTALL_K3S_SKIP_START=true sh -
systemctl restart k3s

id geonosis >/dev/null 2>&1 || useradd --system geonosis
# Without an address, Postgres listens only on its local socket.
runuser --user postgres -- psql --quiet --set ON_ERROR_STOP=1 <<'SQL'
alter system set listen_addresses = '';
select 'create role geonosis login' where not exists (select from pg_roles where rolname = 'geonosis') \gexec
select 'create database geonosis owner geonosis' where not exists (select from pg_database where datname = 'geonosis') \gexec
SQL
systemctl restart postgresql

k3s kubectl wait --for=create --for=condition=Ready --timeout=2m node --all
k3s kubectl wait --namespace runs --for=create --for=jsonpath='{.data.token}' --timeout=2m secret/core
(
  umask 077
  k3s kubectl get --namespace runs secret/core \
    --output go-template-file=infra/machine/core/kubeconfig.tmpl >/etc/geonosis/kubeconfig
)
chown geonosis /etc/geonosis/kubeconfig
echo "GEONOSIS_PERSON=$person" >/etc/geonosis/core.env
# Without the settings of a person, core only answers people and pods.
[[ ! -e /etc/geonosis/loop.env ]] || cat infra/machine/core/loop-defaults.env >>/etc/geonosis/core.env
for secret in "${app_secrets[@]}"; do
  [[ -e $secret ]] || continue
  chown geonosis "$secret"
  chmod 400 "$secret"
done
install --mode 644 infra/machine/core/geonosis.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable --quiet geonosis
systemctl restart geonosis

docker build --quiet --tag geonosis-gateway infra/machine/gateway
gateway_user=$(docker image inspect --format '{{.Config.User}}' geonosis-gateway)
chown "$gateway_user" "$key"
chmod 400 "$key"
docker rm --force geonosis-gateway >/dev/null 2>&1 || true
docker run --detach --name geonosis-gateway --network host --restart unless-stopped --cap-drop ALL \
  --log-driver journald --volume /etc/geonosis/gateway:/keys:ro --env CORE_ADDRESS=127.0.0.1:4001 \
  --env ANTHROPIC_URL=https://api.anthropic.com geonosis-gateway >/dev/null

answers() {
  curl --silent --show-error --output /dev/null --retry 30 --retry-delay 1 --retry-connrefused "$@"
}
# The way to sign in is open to everyone.
answers --fail http://127.0.0.1:4000/api/session/github || {
  journalctl --sync
  journalctl --unit geonosis --identifier geonosis --lines 5 --output cat >&2
  fail 'core does not answer, see journalctl --unit geonosis'
}
answers http://127.0.0.1:4002 || fail 'the gateway does not answer, see docker logs geonosis-gateway'
# Core also works without files that have a mistake. They must not look applied.
journalctl --sync
this_start=(journalctl "_SYSTEMD_INVOCATION_ID=$(systemctl show --property InvocationID --value geonosis)" --output cat)
if "${this_start[@]}" --grep '^(core goes on with|one more mistake)' >/dev/null; then
  "${this_start[@]}" >&2
fi
echo 'setup ok'
