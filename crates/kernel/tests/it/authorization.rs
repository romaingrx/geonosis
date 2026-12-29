use kernel::{
    authorization::{
        Action::{
            self, AnswerDecision, ClaimIssue, DropIssue, HandInRun, PauseProduct, ReleaseClaim,
            RenewClaim, ResumeProduct, RewordGoal, WriteGoal, WriteIssue,
        },
        Channel::{self, Geo, Web},
        Denied, Principal, Resource,
        Role::{self, Admin, Member},
        authorize,
    },
    ids::{IssueId, PersonId},
    products::ProductName,
};

const ME: PersonId = PersonId::new(1);
const OTHER: PersonId = PersonId::new(2);
const ISSUE: Option<IssueId> = Some(IssueId::new(7));
const RUN: Channel = Channel::Run { issue: ISSUE };

const NOBODY: Action = release(None, OTHER);
const MINE: Action = release(Some(ME), OTHER);
const ON_MY_ISSUE: Action = release(Some(OTHER), ME);
const THEIRS: Action = release(Some(OTHER), OTHER);

const FOR_ALL: Action = AnswerDecision { asked: None };
const FOR_ME: Action = AnswerDecision { asked: Some(ME) };
const FOR_OTHER: Action = AnswerDecision { asked: Some(OTHER) };

const ALL: [Action; 16] = [
    WriteGoal,
    RewordGoal,
    WriteIssue,
    DropIssue,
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
];

const fn release(holder: Option<PersonId>, issue_owner: PersonId) -> Action {
    ReleaseClaim {
        holder,
        issue_owner,
    }
}

fn ask(
    role: Option<Role>,
    channel: Channel,
    action: Action,
    resource: &Resource,
) -> Result<(), Denied> {
    authorize(Principal { person: ME, role }, channel, action, resource)
}

#[test]
fn what_is_not_in_the_table_is_refused() {
    let product = ProductName::parse("poggle").unwrap();
    let issue = Resource::new(&product, ISSUE);
    let on_the_web: &[Action] = &[
        WriteGoal,
        RewordGoal,
        WriteIssue,
        DropIssue,
        PauseProduct,
        ResumeProduct,
        NOBODY,
        MINE,
        ON_MY_ISSUE,
        FOR_ALL,
        FOR_ME,
    ];
    let in_geo: &[Action] = &[
        WriteGoal,
        WriteIssue,
        ClaimIssue,
        RenewClaim,
        HandInRun,
        NOBODY,
        MINE,
        ON_MY_ISSUE,
    ];
    for (channel, allowed) in [(Web, on_the_web), (Geo, in_geo), (RUN, &[HandInRun])] {
        for action in ALL {
            let is_allowed = allowed.contains(&action);
            let by_admin = is_allowed || (channel == Web && action == FOR_OTHER);
            for (role, expected) in [
                (None, Err(Denied::Hidden)),
                (
                    Some(Member),
                    is_allowed.then_some(()).ok_or(Denied::Refused),
                ),
                (Some(Admin), by_admin.then_some(()).ok_or(Denied::Refused)),
            ] {
                let answer = ask(role, channel, action, &issue);
                assert_eq!(answer, expected, "{role:?} {channel:?} {action:?}");
            }
        }
    }
}

#[test]
fn a_run_touches_only_its_own_issue() {
    let product = ProductName::parse("poggle").unwrap();
    let live_check = Channel::Run { issue: None };
    for other in (0..200).map(IssueId::new).map(Some).chain([None]) {
        let resource = Resource::new(&product, other);
        for (channel, own) in [(RUN, ISSUE), (live_check, None)] {
            let is_allowed = ask(Some(Admin), channel, HandInRun, &resource).is_ok();
            assert_eq!(is_allowed, other == own, "{channel:?} {other:?}");
        }
    }
}
