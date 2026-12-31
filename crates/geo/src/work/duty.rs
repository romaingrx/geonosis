use api::{
    repos::RepoName,
    runs::{Job, RunResult},
};
use serde_json::Value;
use utoipa::PartialSchema as _;

use super::WorkError;
use crate::checkout::Checkout;

mod build;
mod plan;

use self::{build::build, plan::Plan};

#[derive(Clone, Copy)]
pub(super) enum Duty {
    Plan,
    Build,
}

impl Duty {
    pub(super) const fn of(job: Job) -> Result<Self, WorkError> {
        match job {
            Job::Plan => Ok(Self::Plan),
            Job::Build => Ok(Self::Build),
            Job::WriteChecks
            | Job::TryChecks
            | Job::Check
            | Job::Judge
            | Job::Review
            | Job::Combine
            | Job::Land
            | Job::LiveCheck => Err(WorkError::OtherJob),
        }
    }

    pub(super) fn schema(self) -> serde_json::Result<Option<Value>> {
        match self {
            Self::Plan => {
                let mut schema = serde_json::to_value(Plan::schema())?;
                close(&mut schema);
                Ok(Some(schema))
            }
            Self::Build => Ok(None),
        }
    }

    pub(super) async fn finish(
        self,
        checkout: &Checkout,
        repo: &RepoName,
        answer: &str,
    ) -> Result<(RunResult, String), WorkError> {
        match self {
            Self::Plan => serde_json::from_str(answer)
                .map(Plan::finish)
                .map_err(WorkError::Answer),
            Self::Build => build(checkout, repo, answer).await,
        }
    }
}

/// `utoipa` leaves the variants of an enum open, but `serde` refuses an unknown field there.
fn close(schema: &mut Value) {
    if let Some(fields) = schema.as_object_mut() {
        fields.values_mut().for_each(close);
        if fields.contains_key("properties") {
            fields.insert("additionalProperties".to_owned(), Value::Bool(false));
        }
    } else if let Some(items) = schema.as_array_mut() {
        items.iter_mut().for_each(close);
    }
}
