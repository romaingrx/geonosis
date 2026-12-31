//! Asks Kubernetes about the tokens that it gave to the pods.

use async_trait::async_trait;
use k8s_openapi::api::authentication::v1::{TokenReview, TokenReviewSpec, TokenReviewStatus};
use kernel::ids::RunId;
use kube::{Api, Client, api::PostParams};

use super::{
    failed,
    names::{POD_NAME, audience_name, read_pod_name, username},
};
use crate::{
    reconciler::OutsideError,
    tokens::{Audience, Tokens},
};

#[derive(Clone, Debug)]
pub struct KubernetesTokens(Api<TokenReview>);

impl KubernetesTokens {
    #[must_use]
    pub fn new(client: Client) -> Self {
        Self(Api::all(client))
    }
}

#[async_trait]
impl Tokens for KubernetesTokens {
    async fn run(&self, token: &str, audience: Audience) -> Result<Option<RunId>, OutsideError> {
        let review = TokenReview {
            spec: TokenReviewSpec {
                token: token.to_owned(),
                audiences: Some(vec![audience_name(audience).to_owned()]),
            },
            ..TokenReview::default()
        };
        let answer = self.0.create(&PostParams::default(), &review).await;
        let status = answer.map_err(failed)?.status.unwrap_or_default();
        Ok(run(status, audience))
    }
}

fn run(status: TokenReviewStatus, audience: Audience) -> Option<RunId> {
    let user = status.user?;
    let is_ours = status.authenticated?
        && status
            .audiences?
            .iter()
            .any(|name| name == audience_name(audience))
        && user.username? == username();
    let pod = user.extra?.remove(POD_NAME)?.pop()?;
    let (run, _) = read_pod_name(&pod)?;
    is_ours.then_some(run)
}
