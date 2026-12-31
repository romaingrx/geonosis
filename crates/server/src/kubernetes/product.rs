//! Finds the pod with the product of a run.

use std::net::SocketAddr;

use api::checks::PRODUCT_PORT;
use async_trait::async_trait;
use k8s_openapi::api::core::v1::{Pod, PodStatus};
use kernel::{ids::RunId, runs};
use kube::{Api, Client, api::ListParams};

use super::{
    failed,
    names::{NAMESPACE, pod_name},
};
use crate::reconciler::{OutsideError, ProductPods};

#[derive(Clone, Debug)]
pub struct KubernetesProductPods(Api<Pod>);

impl KubernetesProductPods {
    #[must_use]
    pub fn new(client: Client) -> Self {
        Self(Api::namespaced(client, NAMESPACE))
    }
}

#[async_trait]
impl ProductPods for KubernetesProductPods {
    async fn address(&self, run: RunId) -> Result<Option<SocketAddr>, OutsideError> {
        // Core has the right to list pods, and none to get one.
        let name = format!("metadata.name={}", pod_name(run, runs::Pod::Product));
        let found = self.0.list(&ListParams::default().fields(&name)).await;
        let pod = found.map_err(failed)?.items.pop();
        let address = pod.and_then(|pod| running_address(pod.status?));
        Ok(address
            .map(|address| address.parse())
            .transpose()
            .map_err(failed)?
            .map(|address| SocketAddr::new(address, PRODUCT_PORT)))
    }
}

/// Kubernetes gives the address of an ended pod to another one.
fn running_address(status: PodStatus) -> Option<String> {
    status
        .pod_ip
        .filter(|_| status.phase.as_deref() == Some("Running"))
}
