//! The real pods of runs. What they and core may do in Kubernetes is in `infra/machine/k3s`.

mod sandbox;

use std::{collections::BTreeMap, error};

use async_trait::async_trait;
use k8s_openapi::api::core::v1::{ContainerStatus, Pod};
use kernel::{
    ids::RunId,
    runs::{self, Run},
};
use kube::{
    Api, Client, Error, ResourceExt as _,
    api::{DeleteParams, ListParams, PostParams},
};

pub use self::sandbox::PodSize;
use self::sandbox::{Identity, sandbox};
use crate::{
    products::Product,
    reconciler::{OutsideError, PodState, Pods},
};

const NAMESPACE: &str = "runs";

#[derive(Clone, Debug)]
pub struct KubernetesPods {
    pods: Api<Pod>,
    size: PodSize,
}

impl KubernetesPods {
    #[must_use]
    pub fn new(client: Client, size: PodSize) -> Self {
        Self {
            pods: Api::namespaced(client, NAMESPACE),
            size,
        }
    }
}

fn failed(error: impl Into<Box<dyn error::Error + Send + Sync>>) -> OutsideError {
    OutsideError::Failed(error.into())
}

#[async_trait]
impl Pods for KubernetesPods {
    async fn list(&self) -> Result<BTreeMap<RunId, PodState>, OutsideError> {
        let mut runs: BTreeMap<RunId, Vec<(Identity, Pod)>> = BTreeMap::new();
        for pod in self
            .pods
            .list(&ListParams::default())
            .await
            .map_err(failed)?
        {
            let identity = Identity::read(&pod).map_err(failed)?;
            runs.entry(identity.run).or_default().push((identity, pod));
        }
        Ok(runs
            .into_iter()
            .map(|(run, pods)| (run, state(&pods)))
            .collect())
    }

    async fn start(&self, product: &Product, run: &Run) -> Result<(), OutsideError> {
        let facts = run.job.facts();
        for pod in facts.pods {
            let identity = Identity {
                run: run.id,
                pod: *pod,
                pods_of_run: facts.pods.len(),
            };
            let sandbox =
                sandbox(&identity, &product.image, self.size, facts.time_limit).map_err(failed)?;
            match self.pods.create(&PostParams::default(), &sandbox).await {
                Ok(_) => {}
                Err(Error::Api(status)) if status.is_already_exists() => {}
                Err(error) => return Err(failed(error)),
            }
        }
        Ok(())
    }

    async fn remove(&self, run: RunId) -> Result<(), OutsideError> {
        let of_run = ListParams::default().labels(&Identity::selector(run));
        for pod in self.pods.list(&of_run).await.map_err(failed)? {
            let removed = self
                .pods
                .delete(&pod.name_any(), &DeleteParams::default())
                .await;
            match removed {
                Ok(_) => {}
                Err(Error::Api(status)) if status.is_not_found() => {}
                Err(error) => return Err(failed(error)),
            }
        }
        Ok(())
    }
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

/// Kubernetes would try again until the end of time.
fn can_never_start(pod: &Pod) -> bool {
    let containers = pod
        .status
        .iter()
        .flat_map(|status| &status.container_statuses);
    containers.flatten().filter_map(waits_for).any(|reason| {
        matches!(
            reason,
            "CreateContainerConfigError" | "ErrImageNeverPull" | "InvalidImageName"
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
