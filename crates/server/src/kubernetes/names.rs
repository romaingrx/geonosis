//! Every name that core shares with Kubernetes. `infra/machine/k3s/runs.yaml` spells some of
//! them again, and the tests against a real k3s fail when the two differ.

use kernel::{ids::RunId, runs};
use uuid::Uuid;

use crate::{keys::Key as _, tokens::Audience};

pub(super) const NAMESPACE: &str = "runs";
pub(super) const SERVICE_ACCOUNT: &str = "run";
pub(super) const RUNTIME_CLASS: &str = "gvisor";

pub(super) const RUN: &str = "geonosis/run";
pub(super) const PODS_OF_RUN: &str = "geonosis/pods-of-run";

pub(super) const NAME: &str = "app.kubernetes.io/name";
pub(super) const COMPONENT: &str = "app.kubernetes.io/component";
pub(super) const MANAGED_BY: &str = "app.kubernetes.io/managed-by";
pub(super) const GEONOSIS: &str = "geonosis";

/// Where a token says which pod it belongs to.
pub(super) const POD_NAME: &str = "authentication.kubernetes.io/pod-name";

/// How a token names the account of the pods.
pub(super) fn username() -> String {
    format!("system:serviceaccount:{NAMESPACE}:{SERVICE_ACCOUNT}")
}

pub(super) const fn audience_name(audience: Audience) -> &'static str {
    match audience {
        Audience::Core => "core",
        Audience::Gateway => "gateway",
    }
}

pub(super) const fn component(pod: runs::Pod) -> &'static str {
    match pod {
        runs::Pod::Work => "work",
        runs::Pod::Product => "product",
        runs::Pod::Checks => "checks",
    }
}

pub(super) fn pod_name(run: RunId, pod: runs::Pod) -> String {
    format!("run-{}-{}", run.uuid(), component(pod))
}

pub(super) fn read_pod_name(name: &str) -> Option<(RunId, runs::Pod)> {
    let (run, name) = name.strip_prefix("run-")?.rsplit_once('-')?;
    let pod = [runs::Pod::Work, runs::Pod::Product, runs::Pod::Checks]
        .into_iter()
        .find(|pod| component(*pod) == name)?;
    Some((RunId::from_uuid(Uuid::parse_str(run).ok()?), pod))
}
