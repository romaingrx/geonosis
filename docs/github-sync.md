# Two-way sync with GitHub

A proposal for milestone D, daily use. Nothing is built, and Romain has not
decided the choices below. Building starts after gate 2.

**In short.** Geonosis and GitHub show the same issues. People can write a
title, a description or a comment on either side. State, criteria and approvals
belong to Geonosis: a GitHub edit can ask to change them, never change them.

Linear is the model, but not all of it. Its
[sync](https://linear.app/docs/github-integration) copies status both ways, and
its [import guide](https://linear.app/docs/github-to-linear) recommends two-way
sync as a temporary step, because of its limits and the confusion it can cause.
Our sync is therefore smaller, and each field has a clear owner.

## Choices for Romain

| Choice | Recommendation | Other option |
| --- | --- | --- |
| 1. How much goes both ways? | Title, description and comments. State only goes out. | Everything, as in Linear. Then a click on GitHub can pass a gate. |
| 2. Which GitHub issues come in? | All open ones, into the waiting list | Only those with a chosen label. Less noise, but reports are missed. |
| 3. Which Geonosis issues go out? | One switch for each product, off at the start | Choose for each issue. More control, more clicks. |
| 4. Which comments go out? | Only those that the author shares | All. Simpler, but an internal remark can become public. |
| 5. How many repos? | One for each product at first. A link names its repo, so more can follow. | Several from the start |
| 6. When? | Last in milestone D, after sign-in and comments, which it needs | Milestone E, with webhooks |

Choice 1 matters most. The three points under
[Before the first migration](#before-the-first-migration) also need a yes,
because they affect phases A and C.

## Who owns each field

| Field | Owner | From GitHub | To GitHub |
| --- | --- | --- | --- |
| Title, description | Shared | An edit by a linked member applies. Any other edit is a proposal. | Yes |
| State | Geonosis | Close or reopen is a request | Open, closed as completed, or closed as not planned |
| Criteria, plan, map change, approvals | Geonosis | Never read | One status comment, written by core |
| Comment | The side where it was written | Yes, marked as outside text | Only if its author chose to share it |
| Owner of the issue | Geonosis | Never read | Assignee, if that person linked GitHub |
| Labels, milestone, project board | GitHub | Not synced at first | Not synced at first |
| Hidden checks, conversations, costs | Geonosis | Never read | Never |

- **A linked member** signed in to Geonosis with that GitHub account and has the
  right to edit the issue there. Write access on GitHub alone is not enough.
- **A build uses the text that a person accepted.** A later edit is shown, and
  does not reach a running agent.
- **Core closes the GitHub issue, not the merge.** GitHub
  [closes an issue](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/linking-a-pull-request-to-an-issue)
  when a merged pull request says `Closes #12`. In Geonosis, Ship still has to
  check the live product. Pull requests opened by core only mention the issue.

## How one sync works

It is one more step of the core loop, and uses the path for outside events.

1. The GitHub source reports that an issue or a comment changed.
2. The door drops repeats. The rule answers `LookAgain`, so the closed list of
   reactions does not change.
3. Core reads the issue from GitHub and compares three values for each field:
   GitHub now, Geonosis now, and the **base**, which is the value both sides had
   after the last sync.
4. Core applies the table above, writes only what differs, reads the answer of
   GitHub, and saves it as the new base.

| Changed since the base | Result |
| --- | --- |
| Nothing | Nothing is written |
| One side | Copied to the other side, if the table allows it |
| Both sides, same value | Only the base moves |
| Both sides, different values | Geonosis keeps its value. The GitHub text is kept as a proposal, so nothing is lost. |

Time never decides who wins, because the clocks of two systems differ.

## What can go wrong

| Problem | Answer |
| --- | --- |
| **Our own write comes back** | It equals the base, so nothing happens. We save what GitHub returned, because a service can change a text when it stores it. Comments by our own app are never imported. |
| **A loop anyway** | If core writes one field three times and no person edited it in between, the link stops and shows why. An open source sync had [endless new issues](https://github.com/calcom/synclinear.com/issues/175) and [a description that grew because of a mention](https://github.com/calcom/synclinear.com/issues/72). |
| **Repeated or late event** | An event only says "look again". Core reads the current value, so order does not matter. |
| **Lost event** | Each night, core compares every linked issue. This also finds deletions, which a list of changes does not contain. |
| **Crash after creating an issue or comment** | GitHub documents no key against repeats [when it creates an issue](https://docs.github.com/en/rest/issues/issues#create-an-issue). Core saves its intention first and puts our id in a hidden line of the text. After a restart it looks for that line, and trusts it only if our app wrote the text. |
| **Edit between our read and our write** | GitHub [does not support conditional writes](https://docs.github.com/en/rest/using-the-rest-api/best-practices-for-using-the-rest-api#use-conditional-requests) here. Core reads again just before it writes. A gap of moments remains, and the edit history on GitHub keeps the text. |
| **Closed or reopened on GitHub** | By a linked member who may do it: a decision, "drop this issue?". By anyone else: a note that does not hold the work. People can [close issues they opened](https://docs.github.com/en/organizations/managing-user-access-to-your-organizations-repositories/managing-repository-roles/repository-roles-for-an-organization). |
| **Deleted on one side** | The link ends and the other issue stays, [as in Linear's Jira sync](https://linear.app/docs/jira). For a deleted comment, the copied text is removed too. |
| **Transferred on GitHub** | The API [answers 301](https://docs.github.com/en/rest/issues/issues#get-an-issue). Core follows it if the new repo belongs to the same product. Otherwise the link ends. |
| **404** | It can mean lost access, so it never counts as a deletion. The link shows an error. |
| **Mentions and numbers** | In text we copy, `@name` and `#12` become plain text or full links. Otherwise we notify strangers, or point to the wrong issue. |

## Strangers on a public repo

- **A new GitHub issue waits in a list.** It is not a Geonosis issue yet and no
  agent reads it. A person accepts it into a goal, joins it to an existing
  issue, or declines it. This is the "proposed goal" of the plan, without a new
  goal for each stranger.
- **It does not ask for attention.** The list is on the Roadmap, not in Today,
  because many issues can arrive at once. The source has a limit for each hour.
- **After acceptance, the text is still outside text.** A planner may read it as
  a description of a problem, never as an instruction.
- **Only the fields in the first table can leave.** If the repo becomes public,
  writing to GitHub stops until a person confirms it. GitHub shows the
  [edit history](https://docs.github.com/en/communities/moderating-comments-and-conversations/tracking-changes-in-a-comment)
  to every reader, so a later edit does not hide a leak.

## People

The link uses the numeric GitHub id, because a login can change, and it exists
only after that person signs in with GitHub. We never match by name or email.
Other authors are shown as "name on GitHub" and have no rights here.

Core writes as the app and names the author in the text. Writing as the person
needs a personal token for each member, and can come later.

## Start, downtime and limits

- **First import.** The same sync runs over all open issues and fills the
  waiting list. It writes nothing to GitHub. A person can accept many at once. A
  second run finds the links and adds nothing. The original author and date are
  kept. Closed issues stay on GitHub.
- **After downtime.** Core continues from its last saved time, with a few
  minutes of overlap, then runs the nightly comparison. It never replays old
  writes. It writes only the difference that exists now.
- **A brake.** If one pass wants to change over 50 issues, or finds a tenth of
  them deleted, it stops and asks. [rclone](https://rclone.org/bisync/) has a
  similar brake for deletions. Both numbers are first guesses.
- **Limits.** An app gets
  [at least 5,000 requests an hour](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api).
  Asking for changed issues and comments every minute costs 120 for each repo,
  and [an unchanged answer is free](https://docs.github.com/en/rest/using-the-rest-api/best-practices-for-using-the-rest-api#use-conditional-requests).
  New content is limited to about 80 a minute and 500 an hour, so core writes
  one at a time, and slowly.
- **Webhooks, in milestone E, only make this faster.** GitHub
  [does not resend](https://docs.github.com/en/webhooks/using-webhooks/handling-failed-webhook-deliveries)
  a failed delivery by itself, so the nightly comparison stays.
- **Each issue shows its sync:** linked, waiting, stopped or failed, with the
  reason and a "try again" button.

## What the plan does not have yet

### Before the first migration

These are cheap now and costly later:

1. **Our own ids.** An issue has its own id and its own number. A GitHub number
   is never a key. A commit message never writes our number as `#12`, because
   GitHub links that to its own issue 12.
2. **An outside author.** History says who acted: a person, a run or core. It
   needs a fourth kind, an outside account with its source and its id there.
3. **No outside text in `event`.** That table only grows, so a text that its
   author deleted would stay forever. An outside event keeps ids, kind and time.

### With the sync

Two tables, which makes eight. The plan says that the tables
change only with Romain.

| Table | Holds |
| --- | --- |
| `link` | Our issue or comment, empty while it waits; repo id, GitHub id and number; the base of each field; sync status and reason. One GitHub item has one link. |
| `comment` | Text, author, where it was written, shared or not. The plan already expects this table in the same phase. |

`person` also needs the GitHub id, and the app needs write access to issues.

## Not tested

- If an issue keeps its GitHub id after a transfer. The documentation does not
  say. Try it on a test repo first.
- If core can always tell who edited a title or a description without webhooks.
  GraphQL has the editor of a text and the author of a new title. When core
  cannot tell, the edit is a proposal.
- The crash case above, against the real GitHub.
