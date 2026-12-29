//! How Kubernetes remembers which pod belongs to which run.

use std::collections::BTreeMap;

use k8s_openapi::{api::core::v1::Pod, apimachinery::pkg::apis::meta::v1::ObjectMeta};
use kernel::{ids::RunId, runs};
use kube::ResourceExt as _;
use thiserror::Error;
use uuid::Uuid;

use crate::keys::Key as _;

const RUN: &str = "run";
const POD: &str = "pod";
const PODS_OF_RUN: &str = "pods-of-run";

#[derive(Debug, Error)]
#[error("the pod {pod} has no valid label {label}")]
pub(super) struct UnknownPod {
    pod: String,
    label: &'static str,
}

/// The name of what belongs to the whole run, and the start of the name of each pod.
pub(super) fn name(run: RunId) -> String {
    format!("run-{}", run.uuid())
}

/// Which pod of which run this is. Kubernetes keeps it in the labels.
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

    pub(super) fn read(pod: &Pod) -> Result<Self, UnknownPod> {
        let unknown = |label| UnknownPod {
            pod: pod.name_any(),
            label,
        };
        let text = |label| pod.labels().get(label).map(String::as_str);
        let run = text(RUN).and_then(|run| Uuid::parse_str(run).ok());
        let pods_of_run = text(PODS_OF_RUN).and_then(|number| number.parse().ok());
        Ok(Self {
            run: RunId::from_uuid(run.ok_or_else(|| unknown(RUN))?),
            pod: match text(POD) {
                Some("work") => runs::Pod::Work,
                Some("product") => runs::Pod::Product,
                Some("checks") => runs::Pod::Checks,
                _ => return Err(unknown(POD)),
            },
            pods_of_run: pods_of_run.ok_or_else(|| unknown(PODS_OF_RUN))?,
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
        let pod = self.pod_name();
        ObjectMeta {
            // Kubernetes refuses a second pod with the same name.
            name: Some(format!("{}-{pod}", name(self.run))),
            labels: Some(BTreeMap::from([
                (RUN.to_owned(), self.run.uuid().to_string()),
                (POD.to_owned(), pod.to_owned()),
                (PODS_OF_RUN.to_owned(), self.pods_of_run.to_string()),
            ])),
            ..ObjectMeta::default()
        }
    }
}
