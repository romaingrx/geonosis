//! The real pods of runs. What they and core may do in Kubernetes is in `infra/machine/k3s`.

mod geo;
mod identity;
mod names;
mod product;
mod sandbox;
mod state;
mod tokens;

use std::{collections::BTreeMap, error};

use async_trait::async_trait;
use k8s_openapi::api::core::v1::Pod;
use kernel::{ids::RunId, runs::Run};
use kube::{
    Api, Client, Error, ResourceExt as _,
    api::{DeleteParams, ListParams, PostParams},
};

pub use self::{
    geo::Addresses, product::KubernetesProductPods, sandbox::PodSize, tokens::KubernetesTokens,
};
use self::{identity::Identity, names::NAMESPACE, sandbox::sandbox, state::pods_of_run};
use crate::{
    products::Product,
    reconciler::{OutsideError, Pods, PodsOfRun},
};

#[derive(Clone, Debug)]
pub struct KubernetesPods {
    pods: Api<Pod>,
    addresses: Addresses,
    size: PodSize,
}

impl KubernetesPods {
    #[must_use]
    pub fn new(client: Client, addresses: Addresses, size: PodSize) -> Self {
        Self {
            pods: Api::namespaced(client, NAMESPACE),
            addresses,
            size,
        }
    }
}

fn failed(error: impl Into<Box<dyn error::Error + Send + Sync>>) -> OutsideError {
    OutsideError::Failed(error.into())
}

#[async_trait]
impl Pods for KubernetesPods {
    async fn list(&self) -> Result<BTreeMap<RunId, PodsOfRun>, OutsideError> {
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
            .map(|(run, pods)| (run, pods_of_run(&pods)))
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
                sandbox(&identity, product, self.size, self.addresses, &facts).map_err(failed)?;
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
            self.pods
                .delete_opt(&pod.name_any(), &DeleteParams::default())
                .await
                .map_err(failed)?;
        }
        Ok(())
    }
}
