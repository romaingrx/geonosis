use kernel::issues::IssueState;

pub(super) struct Issue {
    pub(super) number: u32,
    pub(super) title: String,
    pub(super) state: IssueState,
}

// One fixed issue until the database arrives in A6.
pub(super) fn find(number: u32) -> Option<Issue> {
    (number == 1).then(|| Issue {
        number,
        title: "Work out constant sums while compiling".to_owned(),
        state: IssueState::Plan,
    })
}
