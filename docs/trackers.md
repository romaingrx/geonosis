# Work with other trackers

A proposal. Nothing is built, and Romain has not decided the choices below.

**In short.** Geonosis talks to Dispatch (the tracker of Legion), GitHub and
Linear through one small interface. A tracker only reads issues and shows our
status. Every rule stays in our code, once. The first step is Dispatch, in one
direction: issues come in, status goes out, and nobody edits on both sides.
Shared editing comes later, for GitHub and Linear.

## Choices for Romain

| Choice | Recommendation | Other option |
| --- | --- | --- |
| 1. How do we leave Legion? | One product at a time. Geonosis needs a map and hidden checks for each product anyway. | One issue at a time, with both factories in one repo |
| 2. Which Dispatch issues come in? | Those that a person gives the label `geonosis`, into the waiting list | All that do not have the label `legion` |
| 3. What does an issue bring? | Title, link and spec, copied when a person accepts it | Also its comments and its children |
| 4. When? | After gate 2, before the rest of milestone D | Last in milestone D, with shared editing |
| 5. How much goes both ways, later? | Title, description and comments. State only goes out. | Everything, as in Linear. Then a click in a tracker can pass a gate. |
| 6. Which issues of ours go out, later? | One switch for each product, off at the start | Choose for each issue |
| 7. Which comments go out, later? | Only those that the author shares | All. An internal remark can become public. |

The first step needs choices 1 to 4 only.

## The interface

Half of it exists. `Source` in `crates/server/src/events.rs` reads what changed
after a cursor, and an event never holds text. A tracker is a source that can do
two more things:

```rust
#[async_trait]
pub trait Tracker: Source {
    /// The cursor that reads every issue, for the first import.
    fn beginning(&self) -> &'static str;
    async fn issue(&self, id: &OutsideId) -> Result<Found, TrackerError>;
    /// `read` is the issue as we last saw it. `write` is ours, and names this write.
    async fn show(&self, read: &OutsideIssue, status: &Shown, write: WriteId)
        -> Result<Answer, TrackerError>;
}

pub enum Found {
    Here(OutsideIssue),
    Moved(OutsideId),
    Deleted,
    /// Gone, or we lost the right to see it. The tracker does not say which.
    Hidden,
}

pub enum Answer {
    Saved(OutsideIssue),
    /// Somebody edited the issue after `read`.
    Changed,
    /// The tracker has a rule against it. A person sees the reason.
    Refused(String),
}
```

This is a sketch, and no compiler has read it. `Shown` is our own state with a
reason and a link, never the word of a tracker.

**What only some trackers can do is another trait.** GitHub and Linear will
implement `SharedTracker: Tracker`, which writes text, creates issues and adds
comments. Dispatch does not implement it, so code that shares text with Dispatch
does not compile. We add that trait with GitHub, not before.

**What stays in our code, once:** the comparison with the base, the waiting
list, the owner of each field, the stop for loops, the brake and the retries.

### Tested on paper against the three APIs

| Need | Dispatch | GitHub | Linear |
| --- | --- | --- | --- |
| Changed since a cursor | `changed_after`, an event number. Nothing is missed. | `since`, a time. Read a few minutes twice. | `updatedAt`, a time. Read a few minutes twice. |
| First import | Cursor `0` | A very old time | A very old time, with archived issues |
| An id that stays | The key, such as `CORE-1` | Repo id and issue id | A UUID. `ENG-1` can change. |
| Moved, deleted or hidden | 404 for unknown or not allowed | 301, 410, 404 | Fields `trashed` and `archivedAt` |
| Edit between read and write | Refused: `ISSUE_CHANGED` | Not noticed. Read again just before. | No protection found. Read again just before. |
| Recognize our own write | Our id is on the event | Compare with the base | Compare with the base |
| Create once, later | A key for repeats | Nothing. A hidden line in the text. | We choose the id |
| Our status | Nine statuses, and a close can be refused | Open or closed, with a reason | States that each team defines |

Each row fits the interface without an empty method. A tracker without
protection never answers `Changed`, and ignores `write`.

Each tracker translates our states. The settings of a Linear team name one of
its states for each of ours. When one is missing, that connection does not start
and says why. The rest of the server does.

| Geonosis | Dispatch | GitHub |
| --- | --- | --- |
| Plan, Build | In progress | Open |
| Prove | Testing | Open |
| Ship | Needs review | Open |
| Closed | Done | Closed as completed |
| Closed, dropped | Backlog, with the reason | Closed as not planned |

Dispatch has no status for dropped work, and only Legion can cancel an issue.

## The first step: Dispatch

The [API](https://cybermonklabs.github.io/legion/dispatch/reference/api/) already
has all that it needs.

1. A person gives an issue the label `geonosis`. It appears in the waiting list.
2. The person accepts it into a goal. Core copies the title, the link and the
   spec, and [claims](https://cybermonklabs.github.io/legion/dispatch/reference/api/)
   the issue, so Dispatch shows who works on it.
3. Each time our state changes, core writes the status. The pull request becomes
   an external link of the issue.
4. When our issue closes, core writes Done. If Dispatch
   [refuses](https://cybermonklabs.github.io/legion/dispatch/issues-and-projects/#statuses),
   for example because a child is open, our issue stays closed and the link shows
   the reason.

**Two factories never work on one issue.** Legion works on an issue when it, or
a parent in the same project,
[has the label `legion`](https://cybermonklabs.github.io/legion/legion/concepts/).
Then Legion also undoes a status that others write. So:

- The answer to a claim has `legion_managed_status`, which includes the parents.
  When it is true, core releases the claim and refuses the issue.
- Core never adds or removes `legion`. To move an issue, a person removes it
  first, best before Legion starts.
- If `legion` appears later, core stops writing, holds the issue and asks.

**Nobody edits on both sides.** After acceptance the text belongs to Geonosis. A
later edit in Dispatch is shown and changes nothing. When somebody moves the
status there, core does not move it back, and a close becomes the question "drop
this issue?".

**Access** is a personal token of Dispatch, kept with the other secrets of the
server. It [expires](https://cybermonklabs.github.io/legion/dispatch/server/credentials-and-scopes/)
after 90 days unless its owner chose another date, so Geonosis warns a week
before. The address of a Dispatch server is a setting of the server, and never
in git.

## What the core loop must leave room for

**No new step, table or type.** Status goes out in a separate task that reads our
saved history in its order. The loop never waits for a tracker, and a tracker
that is down cannot stop an issue. Four habits keep this true:

1. Save each change of state in the history, in the same transaction. This is
   already a promise of the map.
2. Read each source alone. One that fails or is slow does not stop the others.
3. A `LookAgain` about something that no issue waits for is normal, not an error.
4. Keep the name of a source as text of any origin. `Source::name` returns a
   fixed `&'static str`, so do not build on "one source for each system": two
   connections to one system need two names and two cursors.

These points of the first design are done: issues have our own ids, history
knows an account outside, and an event holds no text from outside.

## Shared editing, later

This part is for GitHub and Linear. Linear's
[own sync](https://linear.app/docs/github-integration) copies status both ways,
and its [import guide](https://linear.app/docs/github-to-linear) recommends
two-way sync as a temporary step. Ours is smaller, and each field has an owner.

### Who owns each field

| Field | Owner | From the tracker | To the tracker |
| --- | --- | --- | --- |
| Title, description | Shared | An edit by a linked member applies. Any other edit is a proposal. | Yes |
| State | Geonosis | Close or reopen is a request | Yes |
| Criteria, plan, map change, approvals | Geonosis | Never read | One status comment, written by core |
| Comment | The side where it was written | Yes, marked as outside text | Only if its author chose to share it |
| Owner of the issue | Geonosis | Never read | Assignee, if that person linked an account |
| Labels, milestones, boards | The tracker | Only the label that chooses an issue | Never |
| Hidden checks, conversations, costs | Geonosis | Never read | Never |

- **A linked member** proved that the account is theirs by signing in with it,
  and may edit the issue in Geonosis. Rights in the tracker are not enough. We
  never match people by name or email.
- **A build uses the text that a person accepted.** A later edit is shown, and
  does not reach a running agent.
- **Core closes the issue, not the merge.** GitHub
  [closes an issue](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/linking-a-pull-request-to-an-issue)
  when a merged pull request says `Closes #12`. Ship still has to check the live
  product, so pull requests by core only mention the issue.

### How one sync works

1. The source reports that an issue changed, and core reads the issue.
2. Core compares three values for each field: the tracker now, Geonosis now, and
   the **base**, which is the value both had after the last sync.
3. Core writes only what differs, and saves the answer as the new base.

| Changed since the base | Result |
| --- | --- |
| Nothing | Nothing is written |
| One side | Copied to the other side, if the field allows it |
| Both sides, same value | Only the base moves |
| Both sides, different values | Geonosis keeps its value. The other text is kept as a proposal, so nothing is lost. |

Time never decides who wins, because the clocks of two systems differ.

## What can go wrong

| Problem | Answer |
| --- | --- |
| **Our own write comes back** | It equals the base, so nothing happens. The base is what the tracker returned, because it can change a text when it stores it. |
| **A loop anyway** | If core writes one field three times and no person edited it in between, the link stops and shows why. An open source sync had [endless new issues](https://github.com/calcom/synclinear.com/issues/175) and [a description that grew because of a mention](https://github.com/calcom/synclinear.com/issues/72). |
| **Repeated or late event** | An event only says "look again". Core reads the current value, so order does not matter. |
| **Lost event** | Each night, core reads every linked issue again. This also finds deletions. |
| **Crash after creating an issue** | Core saves its intention first. GitHub has [no key against repeats](https://docs.github.com/en/rest/issues/issues#create-an-issue), so our id is in a hidden line, trusted only when our app wrote the text. |
| **Edit between read and write** | See the table of the APIs. On GitHub a gap of moments remains, and its edit history keeps the text. |
| **Deleted on one side** | The link ends and the other issue stays, [as in Linear's Jira sync](https://linear.app/docs/jira). |
| **Moved** | Core follows it inside the same product. Otherwise the link ends. |
| **Hidden** | It can mean lost access, so it never counts as deleted. The link shows an error. |
| **Mentions and numbers** | In text we copy, `@name` and `#12` become plain text or full links. Otherwise we notify strangers, or point to the wrong issue. |

## The waiting list

- **A new outside issue waits.** It is not a Geonosis issue yet and no agent
  reads it. A person accepts it into a goal, joins it to an existing issue, or
  declines it.
- **It does not ask for attention.** The list is on the Roadmap, not in Today,
  and each source has a limit for each hour.
- **After acceptance, the text is still outside text.** A planner may read it as
  a description of a problem, never as an instruction.
- **If a repo becomes public,** core stops writing to it until a person confirms.
  GitHub shows the
  [edit history](https://docs.github.com/en/communities/moderating-comments-and-conversations/tracking-changes-in-a-comment)
  to every reader, so a later edit does not hide a leak.

## Start, downtime and limits

- **First import.** The same sync starts at the beginning and fills the waiting
  list. It writes nothing outside. A second run adds nothing.
- **After downtime.** Core continues from its cursor. It never replays old
  writes, and writes only the difference that exists now.
- **A brake.** If one pass wants to change over 50 issues, or finds a tenth of
  them deleted, it stops and asks. [rclone](https://rclone.org/bisync/) has a
  similar brake. Both numbers are first guesses.
- **Limits.** GitHub allows an app
  [at least 5,000 requests an hour](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api),
  and about 500 new contents. Linear allows
  [2,500 with a key](https://linear.app/developers/rate-limiting), and asks for
  webhooks instead of polling. Dispatch answers 429 when it is busy.
- **Webhooks only make this faster.** GitHub
  [does not resend](https://docs.github.com/en/webhooks/using-webhooks/handling-failed-webhook-deliveries)
  a failed delivery, and Linear
  [gives up after three more tries](https://linear.app/developers/webhooks), so
  the nightly reading stays.

## Tables

| Table | Holds | When |
| --- | --- | --- |
| `link` | Our issue, empty while it waits; the tracker and the id there; the base; the status of the sync and its reason. One outside issue has one link. | First step |
| `comment` | Text, author, where it was written, shared or not | Shared editing |

The tables change only with Romain. Each tracker is also a system on the map.

## Not tested

- Any call to a real tracker. This comes from the documentation.
- What Legion does when a person removes `legion` while it works on the issue.
- If Dispatch counts a pull request in an external link when it closes an issue.
- If an issue keeps its GitHub id after a transfer. The documentation does not
  say.
- If core can always tell who edited a text on GitHub without webhooks. When it
  cannot, the edit is a proposal.
