use api::goals::{Criterion, GoalText, Horizon, version};

fn goal() -> GoalText {
    let criterion = |id: &str| Criterion {
        id: id.to_owned(),
        revision: 1,
        text: "It folds".to_owned(),
        check: "Run it".to_owned(),
    };
    GoalText {
        outcome: "Constants are folded".to_owned(),
        why: "Speed".to_owned(),
        horizon: Horizon::Now,
        interface: "poggle build".to_owned(),
        criteria: vec![criterion("folds"), criterion("reports")],
    }
}

#[test]
fn only_a_new_meaning_of_a_goal_needs_a_new_yes() {
    let approved = version(&goal()).unwrap();

    let mut same = goal();
    same.why = "Clarity".to_owned();
    same.horizon = Horizon::Later;
    same.criteria.reverse();
    same.criteria[0].text = "It folds each constant".to_owned();
    assert_eq!(version(&same).unwrap(), approved);

    let mut outcome = goal();
    outcome.outcome = "Loops are folded".to_owned();
    let mut interface = goal();
    interface.interface = "poggle fold".to_owned();
    let mut revision = goal();
    revision.criteria[0].revision = 2;
    let mut fewer = goal();
    fewer.criteria.pop();
    for changed in [outcome, interface, revision, fewer] {
        assert_ne!(version(&changed).unwrap(), approved);
    }
}

// The same literal is in `packages/logic/tests/goals/text.test.ts`, because the page says before
// a save if the goal then needs a new yes.
#[test]
fn a_version_is_the_same_on_the_page() {
    let mut goal = goal();
    goal.outcome = "A \"fold\"\n— é".to_owned();
    goal.criteria[0].id = "2".to_owned();
    goal.criteria[0].revision = 3;
    goal.criteria[1].id = "10".to_owned();
    assert_eq!(
        version(&goal).unwrap(),
        r#"["A \"fold\"\n— é","poggle build",[["10",1],["2",3]]]"#
    );
}
