//! What one pod looks like.

use std::{collections::BTreeMap, num::TryFromIntError};

use k8s_openapi::{
    api::core::v1::{
        Capabilities, Container, Pod, PodSecurityContext, PodSpec, ResourceRequirements,
        SeccompProfile, SecurityContext,
    },
    apimachinery::pkg::api::resource::Quantity,
};

use kernel::runs::{self, Facts};
use thiserror::Error;

use super::{
    geo::{self, Addresses},
    identity::Identity,
    names,
};
use crate::products::Product;

/// What each pod may use at most.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct PodSize {
    pub cpus: u32,
    pub memory_mb: u32,
    pub disk_mb: u32,
}

#[derive(Debug, Error)]
pub(super) enum SandboxError {
    #[error("the settings name no program for hidden checks")]
    NoProgram,
    #[error("the time limit is too long: {0}")]
    TimeLimit(#[from] TryFromIntError),
}

pub(super) fn sandbox(
    identity: &Identity,
    product: &Product,
    size: PodSize,
    addresses: Addresses,
    facts: &Facts,
) -> Result<Pod, SandboxError> {
    let container = Container {
        name: names::component(identity.pod).to_owned(),
        image: Some(product.image.clone()),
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
    let (container, volumes) = match identity.pod {
        runs::Pod::Work | runs::Pod::Checks => (
            geo::with_geo(container, addresses),
            geo::volumes(facts.role.is_some()),
        ),
        runs::Pod::Product => {
            let hidden = product.hidden_checks.as_ref();
            let program = &hidden.ok_or(SandboxError::NoProgram)?.program;
            (
                geo::with_product(container, program, addresses),
                vec![geo::work_volume()],
            )
        }
    };
    let spec = PodSpec {
        containers: vec![container],
        volumes: Some(volumes),
        runtime_class_name: Some(names::RUNTIME_CLASS.to_owned()),
        service_account_name: Some(names::SERVICE_ACCOUNT.to_owned()),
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
        active_deadline_seconds: Some(facts.time_limit.as_secs().try_into()?),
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
