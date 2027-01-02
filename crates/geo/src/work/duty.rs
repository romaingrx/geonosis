use api::{
    changes::Covered,
    repos::RepoName,
    runs::{Job, RunResult},
};
use serde::{Deserialize, de::DeserializeOwned};
use serde_json::Value;
use utoipa::ToSchema;

use super::WorkError;
use crate::checkout::Checkout;

mod build;
mod checks;
mod plan;
mod review;

use self::{build::Build, checks::Checks, plan::Plan, review::Review};

#[derive(Clone, Copy)]
pub(super) enum Duty {
    Plan,
    WriteChecks,
    Build,
    Review,
}

#[derive(Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
struct Criterion {
    id: String,
    revision: u32,
}

impl Criterion {
    fn covered(self) -> Covered {
        let Self { id, revision } = self;
        Covered::Criterion { id, revision }
    }
}

impl Duty {
    pub(super) const fn of(job: Job) -> Result<Self, WorkError> {
        match job {
            Job::Plan => Ok(Self::Plan),
            Job::WriteChecks => Ok(Self::WriteChecks),
            Job::Build => Ok(Self::Build),
            Job::Review => Ok(Self::Review),
            Job::TryChecks
            | Job::Check
            | Job::Compare
            | Job::Combine
            | Job::Land
            | Job::LiveCheck => Err(WorkError::OtherJob),
        }
    }

    /// The prompts of these jobs say so.
    pub(super) const fn may_ask(self) -> bool {
        match self {
            Self::Plan | Self::Build => true,
            Self::WriteChecks | Self::Review => false,
        }
    }

    pub(super) fn schema(self) -> serde_json::Result<Value> {
        match self {
            Self::Plan => schema::<Plan>(),
            Self::WriteChecks => schema::<Checks>(),
            Self::Build => schema::<Build>(),
            Self::Review => schema::<Review>(),
        }
    }

    pub(super) async fn finish(
        self,
        checkout: &Checkout,
        repo: &RepoName,
        answer: &str,
    ) -> Result<(RunResult, String), WorkError> {
        match self {
            Self::Plan => Ok(read::<Plan>(answer)?.finish()),
            Self::WriteChecks => read::<Checks>(answer)?.finish(checkout).await,
            Self::Build => read::<Build>(answer)?.finish(checkout, repo).await,
            Self::Review => Ok(read::<Review>(answer)?.finish()),
        }
    }
}

fn read<T: DeserializeOwned>(answer: &str) -> Result<T, WorkError> {
    serde_json::from_str(answer).map_err(WorkError::Answer)
}

/// An agent reads the comments of the type in it.
pub(crate) fn schema<T: ToSchema>() -> serde_json::Result<Value> {
    let mut schema = serde_json::to_value(T::schema())?;
    close(&mut schema);
    Ok(schema)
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
