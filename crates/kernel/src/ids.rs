/// Each object has its own id type, so that one cannot be passed for another.
macro_rules! id {
    ($($name:ident),+ $(,)?) => {
        $(
            #[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
            pub struct $name(u128);

            impl $name {
                #[must_use]
                pub const fn new(value: u128) -> Self {
                    Self(value)
                }

                #[must_use]
                pub const fn get(self) -> u128 {
                    self.0
                }
            }
        )+
    };
}

id!(
    PersonId, AppId, GoalId, IssueId, RunId, DecisionId, CommentId, DocumentId, MessageId
);
