use kernel::{
    authorization::{
        Action::{
            self, AnswerDecision, ClaimIssue, DropIssue, HandInRun, MoveSetup, PauseProduct,
            ReleaseClaim, RenewClaim, ResolveComment, ResumeProduct, WriteComment, WriteGoal,
            WriteIssue, WriteMessage,
        },
        Denied, Principal, Resource,
        Role::{self, Admin, Member},
        authorize,
    },
    ids::{AppId, IssueId, PersonId},
    products::ProductName,
};

const ME: PersonId = PersonId::new(1);
const OTHER: PersonId = PersonId::new(2);
const ISSUE: Option<IssueId> = Some(IssueId::new(7));

const NOBODY: Action = release(None, OTHER);
const MINE: Action = release(Some(ME), OTHER);
const ON_MY_ISSUE: Action = release(Some(OTHER), ME);
const THEIRS: Action = release(Some(OTHER), OTHER);

const FOR_ALL: Action = AnswerDecision { asked: None };
const FOR_ME: Action = AnswerDecision { asked: Some(ME) };
const FOR_OTHER: Action = AnswerDecision { asked: Some(OTHER) };

const TO_MY_AGENT: Action = WriteMessage { issue_owner: ME };
const TO_THEIR_AGENT: Action = WriteMessage { issue_owner: OTHER };

const ON_MINE: Action = MoveSetup { issue_owner: ME };
const ON_THEIRS: Action = MoveSetup { issue_owner: OTHER };

const ALL: [Action; 21] = [
    WriteGoal,
    WriteIssue,
    DropIssue,
    WriteComment,
    ResolveComment,
    PauseProduct,
    ResumeProduct,
    ClaimIssue,
    RenewClaim,
    HandInRun,
    NOBODY,
    MINE,
    ON_MY_ISSUE,
    THEIRS,
    FOR_ALL,
    FOR_ME,
    FOR_OTHER,
    TO_MY_AGENT,
    TO_THEIR_AGENT,
    ON_MINE,
    ON_THEIRS,
];

const fn release(holder: Option<PersonId>, issue_owner: PersonId) -> Action {
    ReleaseClaim {
        holder,
        issue_owner,
    }
}

const fn person(role: Option<Role>) -> Principal {
    Principal::Person { person: ME, role }
}

const fn delegated(app: AppId, role: Option<Role>) -> Principal {
    Principal::Delegated {
        app,
        person: ME,
        role,
    }
}

const fn geo(role: Option<Role>) -> Principal {
    delegated(AppId::GEO, role)
}

const fn run(role: Option<Role>, issue: Option<IssueId>) -> Principal {
    Principal::Run {
        person: ME,
        role,
        issue,
    }
}

#[test]
fn what_is_not_in_the_table_is_refused() {
    let product = ProductName::parse("poggle").unwrap();
    let issue = Resource::new(&product, ISSUE);
    let by_a_person: &[Action] = &[
        WriteGoal,
        WriteIssue,
        DropIssue,
        WriteComment,
        ResolveComment,
        PauseProduct,
        ResumeProduct,
        NOBODY,
        MINE,
        ON_MY_ISSUE,
        FOR_ALL,
        FOR_ME,
        TO_MY_AGENT,
        ON_MINE,
    ];
    let by_geo: &[Action] = &[
        WriteGoal,
        WriteIssue,
        ClaimIssue,
        RenewClaim,
        HandInRun,
        NOBODY,
        MINE,
        ON_MY_ISSUE,
    ];
    let by_a_run: &[Action] = &[HandInRun];
    for action in ALL {
        for role in [None, Some(Member), Some(Admin)] {
            let is_for_admins =
                role == Some(Admin) && [FOR_OTHER, TO_THEIR_AGENT].contains(&action);
            for (principal, is_allowed) in [
                (person(role), by_a_person.contains(&action) || is_for_admins),
                (geo(role), by_geo.contains(&action)),
                (run(role, ISSUE), by_a_run.contains(&action)),
                (delegated(AppId::CORE, role), false),
            ] {
                let expected = match role {
                    None => Err(Denied::Hidden),
                    Some(_) if is_allowed => Ok(()),
                    Some(_) => Err(Denied::Refused),
                };
                let answer = authorize(principal, action, &issue);
                assert_eq!(answer, expected, "{principal:?} {action:?}");
            }
        }
    }
}

#[test]
fn a_run_touches_only_its_own_issue() {
    let product = ProductName::parse("poggle").unwrap();
    for other in (0..200).map(IssueId::new).map(Some).chain([None]) {
        let resource = Resource::new(&product, other);
        for own in [ISSUE, None] {
            let run = run(Some(Admin), own);
            let is_allowed = authorize(run, HandInRun, &resource).is_ok();
            assert_eq!(is_allowed, other == own, "{own:?} {other:?}");
        }
    }
}
