//! What one pod looks like.

use std::{collections::BTreeMap, num::TryFromIntError, time::Duration};

use k8s_openapi::{
    api::core::v1::{
        Capabilities, Container, Pod, PodSecurityContext, PodSpec, ResourceRequirements,
        SeccompProfile, SecurityContext,
    },
    apimachinery::pkg::{api::resource::Quantity, apis::meta::v1::ObjectMeta},
};
use kernel::{ids::RunId, runs};
use kube::ResourceExt as _;
use thiserror::Error;
use uuid::Uuid;

const RUN: &str = "run";
const POD: &str = "pod";
const PODS_OF_RUN: &str = "pods-of-run";

/// What each pod may use at most.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct PodSize {
    pub cpus: u32,
    pub memory_mb: u32,
    pub disk_mb: u32,
}

#[derive(Debug, Error)]
#[error("the pod {pod} has no valid label {label}")]
pub(super) struct UnknownPod {
    pod: String,
    label: &'static str,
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
        format!("{RUN}={}", Uuid::from_u128(run.get()))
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
            run: RunId::new(run.ok_or_else(|| unknown(RUN))?.as_u128()),
            pod: match text(POD) {
                Some("work") => runs::Pod::Work,
                Some("product") => runs::Pod::Product,
                Some("checks") => runs::Pod::Checks,
                _ => return Err(unknown(POD)),
            },
            pods_of_run: pods_of_run.ok_or_else(|| unknown(PODS_OF_RUN))?,
        })
    }

    const fn pod_name(&self) -> &'static str {
        match self.pod {
            runs::Pod::Work => "work",
            runs::Pod::Product => "product",
            runs::Pod::Checks => "checks",
        }
    }

    fn metadata(&self) -> ObjectMeta {
        let run = Uuid::from_u128(self.run.get()).to_string();
        let pod = self.pod_name();
        ObjectMeta {
            // Kubernetes refuses a second pod with the same name.
            name: Some(format!("run-{run}-{pod}")),
            labels: Some(BTreeMap::from([
                (RUN.to_owned(), run),
                (POD.to_owned(), pod.to_owned()),
                (PODS_OF_RUN.to_owned(), self.pods_of_run.to_string()),
            ])),
            ..ObjectMeta::default()
        }
    }
}

/// The pod of this image, without a way out. The image gets a user without a name or rights.
pub(super) fn sandbox(
    identity: &Identity,
    image: &str,
    size: PodSize,
    time_limit: Duration,
) -> Result<Pod, TryFromIntError> {
    let container = Container {
        name: identity.pod_name().to_owned(),
        image: Some(image.to_owned()),
        image_pull_policy: Some("Never".to_owned()),
        resources: Some(resources(size)),
        security_context: Some(SecurityContext {
            allow_privilege_escalation: Some(false),
            capabilities: Some(Capabilities {
                drop: Some(vec!["ALL".to_owned()]),
                ..Capabilities::default()
            }),
            ..SecurityContext::default()
        }),
        ..Container::default()
    };
    let spec = PodSpec {
        containers: vec![container],
        runtime_class_name: Some("gvisor".to_owned()),
        automount_service_account_token: Some(false),
        security_context: Some(PodSecurityContext {
            run_as_non_root: Some(true),
            run_as_user: Some(1000),
            run_as_group: Some(1000),
            seccomp_profile: Some(SeccompProfile {
                type_: "RuntimeDefault".to_owned(),
                ..SeccompProfile::default()
            }),
            ..PodSecurityContext::default()
        }),
        // Only core decides whether a run gets another try.
        restart_policy: Some("Never".to_owned()),
        // Ends the pod also when core is gone.
        active_deadline_seconds: Some(time_limit.as_secs().try_into()?),
        // Zero would take a pod off the list while it still works.
        termination_grace_period_seconds: Some(1),
        ..PodSpec::default()
    };
    Ok(Pod {
        metadata: identity.metadata(),
        spec: Some(spec),
        ..Pod::default()
    })
}

fn resources(size: PodSize) -> ResourceRequirements {
    let memory = Quantity(format!("{}Mi", size.memory_mb));
    let disk = Quantity(format!("{}Mi", size.disk_mb));
    let with_cpu = |cpu: String| {
        BTreeMap::from([
            ("cpu".to_owned(), Quantity(cpu)),
            ("memory".to_owned(), memory.clone()),
            ("ephemeral-storage".to_owned(), disk.clone()),
        ])
    };
    ResourceRequirements {
        limits: Some(with_cpu(size.cpus.to_string())),
        // Pods share the processors, so a busy machine is slow and does not refuse them.
        requests: Some(with_cpu("100m".to_owned())),
        ..ResourceRequirements::default()
    }
}
