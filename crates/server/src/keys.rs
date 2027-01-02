use kernel::ids::{
    AppId, CommentId, DecisionId, DocumentId, GoalId, IssueId, MessageId, PersonId, RunId,
};
use uuid::Uuid;

/// An id of the kernel, as Postgres stores it.
pub(crate) trait Key: Sized {
    fn uuid(self) -> Uuid;
    fn from_uuid(uuid: Uuid) -> Self;
}

/// Reads an id in a query, as `id as "id: KeyColumn"`.
#[derive(Clone, Copy, Debug, sqlx::Type)]
#[sqlx(transparent)]
pub(crate) struct KeyColumn(Uuid);

macro_rules! keys {
    ($($id:ty),+ $(,)?) => {
        $(
            impl Key for $id {
                fn uuid(self) -> Uuid {
                    Uuid::from_u128(self.get())
                }

                fn from_uuid(uuid: Uuid) -> Self {
                    Self::new(uuid.as_u128())
                }
            }

            impl From<KeyColumn> for $id {
                fn from(column: KeyColumn) -> Self {
                    Self::from_uuid(column.0)
                }
            }
        )+
    };
}

keys!(
    PersonId, AppId, GoalId, IssueId, RunId, DecisionId, CommentId, DocumentId, MessageId
);
