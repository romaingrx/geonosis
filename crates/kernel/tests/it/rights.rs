use kernel::{
    ids::IssueId,
    rights::{
        Denied,
        Level::{Admin, Member},
        Permission::{
            self, Answer, AnswerForAnother, Claim, DropIssue, HandIn, Pause, Release, RewordGoal,
            WriteGoal, WriteIssue,
        },
        Way::{self, Geo, Web},
    },
};

const ISSUE: Option<IssueId> = Some(IssueId::new(7));
const RUN: Way = Way::Run { issue: ISSUE };

const ALL: [Permission; 10] = [
    WriteGoal,
    RewordGoal,
    WriteIssue,
    DropIssue,
    Pause,
    Claim,
    Release,
    HandIn,
    Answer,
    AnswerForAnother,
];

#[test]
fn what_is_not_in_the_table_is_refused() {
    let member: [(Way, &[Permission]); 3] = [
        (
            Web,
            &[
                WriteGoal, RewordGoal, WriteIssue, DropIssue, Pause, Release, Answer,
            ],
        ),
        (Geo, &[WriteGoal, WriteIssue, Claim, Release, HandIn]),
        (RUN, &[HandIn]),
    ];
    for (way, allowed) in member {
        for permission in ALL {
            let check = |level| permission.check(way, level, ISSUE);
            let expected = |is_allowed| {
                if is_allowed {
                    Ok(())
                } else {
                    Err(Denied::Refused)
                }
            };
            let is_allowed = allowed.contains(&permission);
            let by_admin = is_allowed || (way == Web && permission == AnswerForAnother);
            assert_eq!(check(None), Err(Denied::Hidden), "{way:?} {permission:?}");
            assert_eq!(
                check(Some(Member)),
                expected(is_allowed),
                "{way:?} {permission:?}"
            );
            assert_eq!(
                check(Some(Admin)),
                expected(by_admin),
                "{way:?} {permission:?}"
            );
        }
    }
}

#[test]
fn a_run_touches_only_its_own_issue() {
    let live_check = Way::Run { issue: None };
    for other in (0..200).map(IssueId::new).map(Some).chain([None]) {
        for (way, own) in [(RUN, ISSUE), (live_check, None)] {
            let allowed = HandIn.check(way, Some(Admin), other).is_ok();
            assert_eq!(allowed, other == own, "{way:?} {other:?}");
        }
    }
}
