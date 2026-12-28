use kernel::issues::{GateResult, IssueClosed, IssueState};

#[test]
fn passed_gates_move_an_issue_from_plan_to_closed() {
    let mut state = IssueState::Plan;
    for expected in [
        IssueState::Build,
        IssueState::Prove,
        IssueState::Ship,
        IssueState::Closed,
    ] {
        state = state.after(GateResult::Passed).unwrap();
        assert_eq!(state, expected);
    }
}

#[test]
fn a_failed_plan_stays_in_plan() {
    assert_eq!(
        IssueState::Plan.after(GateResult::Failed),
        Ok(IssueState::Plan)
    );
}

#[test]
fn a_failure_after_plan_goes_back_to_build() {
    for state in [IssueState::Build, IssueState::Prove, IssueState::Ship] {
        assert_eq!(state.after(GateResult::Failed), Ok(IssueState::Build));
    }
}

#[test]
fn a_closed_issue_cannot_move() {
    for gate in [GateResult::Passed, GateResult::Failed] {
        assert_eq!(IssueState::Closed.after(gate), Err(IssueClosed));
    }
}
