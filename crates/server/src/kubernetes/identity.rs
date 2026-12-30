//! How Kubernetes remembers which pod belongs to which run.

use std::collections::BTreeMap;

use k8s_openapi::{api::core::v1::Pod, apimachinery::pkg::apis::meta::v1::ObjectMeta};
use kernel::{ids::RunId, runs};
use kube::ResourceExt as _;
use thiserror::Error;
use uuid::Uuid;

use crate::keys::Key as _;

const RUN: &str = "geonosis/run";
const PODS_OF_RUN: &str = "geonosis/pods-of-run";

#[derive(Debug, Error)]
#[error("core did not make the pod {0}")]
pub(super) struct UnknownPod(String);

/// Which pod of which run this is. Its tokens hold its name, and no label.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) struct Identity {
    pub(super) run: RunId,
    pub(super) pod: runs::Pod,
    /// How many pods the run needs, with this one.
    pub(super) pods_of_run: usize,
}

impl Identity {
    pub(super) fn selector(run: RunId) -> String {
        format!("{RUN}={}", run.uuid())
    }

    pub(super) fn read(saved: &Pod) -> Result<Self, UnknownPod> {
        let name = saved.name_any();
        let unknown = || UnknownPod(name.clone());
        let (run, pod) = named(&name).ok_or_else(unknown)?;
        let pods_of_run = saved.annotations().get(PODS_OF_RUN);
        Ok(Self {
            run,
            pod,
            pods_of_run: pods_of_run
                .and_then(|number| number.parse().ok())
                .ok_or_else(unknown)?,
        })
    }

    pub(super) const fn pod_name(&self) -> &'static str {
        match self.pod {
            runs::Pod::Work => "work",
            runs::Pod::Product => "product",
            runs::Pod::Checks => "checks",
        }
    }

    pub(super) fn metadata(&self) -> ObjectMeta {
        let run = self.run.uuid().to_string();
        let pod = self.pod_name();
        ObjectMeta {
            // Kubernetes refuses a second pod with the same name.
            name: Some(format!("run-{run}-{pod}")),
            labels: Some(BTreeMap::from([(RUN.to_owned(), run)])),
            annotations: Some(BTreeMap::from([(
                PODS_OF_RUN.to_owned(),
                self.pods_of_run.to_string(),
            )])),
            ..ObjectMeta::default()
        }
    }
}

/// The run and the pod that a name from [`Identity::metadata`] stands for.
fn named(name: &str) -> Option<(RunId, runs::Pod)> {
    let (run, pod) = name.strip_prefix("run-")?.rsplit_once('-')?;
    let pod = match pod {
        "work" => runs::Pod::Work,
        "product" => runs::Pod::Product,
        "checks" => runs::Pod::Checks,
        _ => return None,
    };
    Some((RunId::from_uuid(Uuid::parse_str(run).ok()?), pod))
}
