//! What the pods of a run say about it.

use std::collections::BTreeSet;

use k8s_openapi::api::core::v1::{ContainerStatus, Pod};
use kernel::runs;

use super::identity::Identity;
use crate::reconciler::{PodState, RunPods};

pub(super) fn read(pods: &[(Identity, Pod)]) -> RunPods {
    RunPods {
        state: state(pods),
        image: image(pods),
    }
}

/// Two ids when the image changed between the starts of two pods.
fn image(pods: &[(Identity, Pod)]) -> Option<String> {
    let images: Option<BTreeSet<&str>> = pods.iter().map(|(_, pod)| image_of(pod)).collect();
    Some(images?.into_iter().collect::<Vec<_>>().join(" "))
}

/// The id is empty until the container starts.
fn image_of(pod: &Pod) -> Option<&str> {
    let containers = pod.status.as_ref()?.container_statuses.as_ref()?;
    let id = containers.first()?.image_id.as_str();
    (!id.is_empty()).then_some(id)
}

fn state(pods: &[(Identity, Pod)]) -> PodState {
    let is_complete = pods
        .iter()
        .all(|(identity, _)| pods.len() >= identity.pods_of_run);
    if is_complete && !pods.iter().any(|(identity, pod)| ends_run(identity, pod)) {
        PodState::Running
    } else {
        PodState::Exited
    }
}

fn ends_run(identity: &Identity, pod: &Pod) -> bool {
    can_never_start(pod)
        || match identity.pod {
            runs::Pod::Work | runs::Pod::Checks => has_ended(pod),
            // When the product stops by itself, the checks report it. When Kubernetes takes
            // it away, they would blame the product.
            runs::Pod::Product => was_taken_away(pod),
        }
}

fn has_ended(pod: &Pod) -> bool {
    let phase = pod
        .status
        .as_ref()
        .and_then(|status| status.phase.as_deref());
    matches!(phase, Some("Succeeded" | "Failed"))
}

/// Kubernetes would try again until the time limit of the job.
fn can_never_start(pod: &Pod) -> bool {
    let containers = pod
        .status
        .iter()
        .flat_map(|status| &status.container_statuses);
    containers.flatten().filter_map(waits_for).any(|reason| {
        matches!(
            reason,
            "CreateContainerConfigError"
                | "CreateContainerError"
                | "ErrImageNeverPull"
                | "InvalidImageName"
        )
    })
}

fn waits_for(container: &ContainerStatus) -> Option<&str> {
    let waiting = container.state.as_ref()?.waiting.as_ref()?;
    waiting.reason.as_deref()
}

fn was_taken_away(pod: &Pod) -> bool {
    let conditions = pod.status.iter().flat_map(|status| &status.conditions);
    conditions
        .flatten()
        .any(|condition| condition.type_ == "DisruptionTarget" && condition.status == "True")
}
