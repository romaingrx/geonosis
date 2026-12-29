//! The real pods of runs. What they and core may do in Kubernetes is in `infra/machine/k3s`.

mod identity;
mod sandbox;
mod state;
mod work;

use std::{collections::BTreeMap, error, fmt};

use async_trait::async_trait;
use k8s_openapi::api::core::v1::{Pod, Secret};
use kernel::{ids::RunId, runs::Run};
use kube::{
    Api, Client, Error, ResourceExt as _,
    api::{DeleteParams, ListParams, PostParams},
};
use serde::{Serialize, de::DeserializeOwned};

use self::{identity::Identity, sandbox::sandbox, state::state, work::tokens};
pub use self::{sandbox::PodSize, work::Addresses};
use crate::{
    products::Product,
    reconciler::{OutsideError, PodState, Pods},
    run_tokens::Signer,
};

const NAMESPACE: &str = "runs";

#[derive(Debug)]
pub struct KubernetesPods {
    pods: Api<Pod>,
    secrets: Api<Secret>,
    signer: Signer,
    addresses: Addresses,
    size: PodSize,
}

impl KubernetesPods {
    #[must_use]
    pub fn new(client: Client, signer: Signer, addresses: Addresses, size: PodSize) -> Self {
        Self {
            pods: Api::namespaced(client.clone(), NAMESPACE),
            secrets: Api::namespaced(client, NAMESPACE),
            signer,
            addresses,
            size,
        }
    }
}

fn failed(error: impl Into<Box<dyn error::Error + Send + Sync>>) -> OutsideError {
    OutsideError::Failed(error.into())
}

/// Does nothing when it exists already.
async fn create<K>(api: &Api<K>, object: &K) -> Result<(), OutsideError>
where
    K: Clone + DeserializeOwned + fmt::Debug + Serialize + Sync,
{
    match api.create(&PostParams::default(), object).await {
        Ok(_) => Ok(()),
        Err(Error::Api(status)) if status.is_already_exists() => Ok(()),
        Err(error) => Err(failed(error)),
    }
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
        let access = self.signer.access(run, &product.models).map_err(failed)?;
        // Before the pods. A pod without its tokens would wait, and look alive.
        create(&self.secrets, &tokens(run.id, &access)).await?;
        for pod in facts.pods {
            let identity = Identity {
                run: run.id,
                pod: *pod,
                pods_of_run: facts.pods.len(),
            };
            let sandbox = sandbox(
                &identity,
                &product.image,
                self.size,
                self.addresses,
                facts.time_limit,
            )
            .map_err(failed)?;
            create(&self.pods, &sandbox).await?;
        }
        Ok(())
    }

    async fn remove(&self, run: RunId) -> Result<(), OutsideError> {
        // Before the pods. Core asks again only as long as it sees one.
        self.secrets
            .delete_opt(&identity::name(run), &DeleteParams::default())
            .await
            .map_err(failed)?;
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
