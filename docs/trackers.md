# Work with other trackers

A proposal. Nothing is built, and some choices are open. Three independent
reviews attacked the first version. This one keeps what survived.

**In short.** Geonosis talks to Dispatch (the tracker of Legion), GitHub,
Linear and later systems through small traits. An adapter only translates. Every
rule is in our code, once. One background job for each connection compares what
a tracker shows with what it should show, and writes the difference.

## Three steps

| Step | What a person can do | What it adds |
| --- | --- | --- |
| 1. By hand | Paste the link of a Dispatch issue. Its status there follows ours. | `Tracker`, `Claims`, the job, two tables |
| 2. Automatic | Label an issue. It appears in a waiting list. | `Source` for trackers, webhooks |
| 3. Shared editing | Edit title, description and comments on both sides, with GitHub and Linear | `SharedText`, a `comment` table |

Step 1 keeps single issues in sync. A cursor, a waiting list and limits are for
strangers and volume, so they wait for step 2.

A product has a list of connections, and each has one setting for what comes in:
only pasted links, issues with a label, or everything. All three APIs return the
labels of an issue, so step 2 needs no new interface. To sync a whole product
later is to choose "everything" for each of its connections.

## Choices for Romain

| Open choice | Recommendation | Other option |
| --- | --- | --- |
| 1. Somebody moves the status in the tracker. Then? | See [who decides](#who-decides). Both sides always end up the same. | The last change wins, on either side |
| 2. Can Legion and Geonosis work in the same repo? | Not at first. Each product has one of them. | Yes, on different issues |
| 3. When? | Step 1 after gate 2, before the rest of milestone D | Last in milestone D |

Decided on 29 December 2026: an issue comes in first by its pasted link, and
brings its title, link and description. Step 1 may add an HTTP client, two tables
and a place for the description of an issue. The choices of step 3 are at the end.

## Who decides

The usual answer is one owner for each field, its system of record. The owner
decides, and the other side shows it. A change on the other side is a request.

Geonosis owns the status, because its status is a result: "Prove" is true only
when the checks run. A status that anybody can set would say that work is proven
when it is not. A person can still steer from the tracker:

| In the tracker, somebody sets | Geonosis |
| --- | --- |
| A parked status, such as Backlog | Follows: the issue is on hold |
| A working status, after it was parked | Follows: the issue goes on |
| Closed | Follows and drops the issue, when a person we know closed it. Otherwise it is on hold and its owner is asked. |
| Closed, but a part of the work is on main or on its way there | Shows its own status again |
| Another working status, such as Testing | Shows its own status again |

- **A person we know** is linked to that account in Geonosis and may drop the
  issue. An account in another system has
  [no rights here](decisions/0007-one-actor-for-people-and-apps.md), and on a
  public repo a stranger can close the issues that they opened.
- **To hold is an open question** to the owner of the issue: go on, or drop it?
  Such a question holds an issue already today, so the kernel does not change.
  When the status moves back in the tracker, core withdraws the question.
- **When something changes a status back three times in a row,** the link stops
  and says so, because two programs are fighting.

Linear and GitHub [sync](https://linear.app/docs/github) title, description,
status, assignee, labels, sub-issues, comments and priority, with nothing to ask,
because in both a status is only what somebody chose. We follow in the same way
where a status is a wish, and not where it is a proof.

## The standards behind it

We use known patterns, and invent none where one exists.

| Part | Standard or pattern |
| --- | --- |
| Traits in our code, one adapter for each system | [Ports and adapters](https://alistair.cockburn.us/hexagonal-architecture), with each adapter as an [anti-corruption layer](https://learn.microsoft.com/en-us/azure/architecture/patterns/anti-corruption-layer) |
| The job compares two current states | The [controller pattern](https://kubernetes.io/docs/concepts/architecture/controller/) of Kubernetes, with a daily look at everything |
| The base | A three-way merge, as in [`kubectl apply`](https://kubernetes.io/docs/tasks/manage-kubernetes-objects/declarative-config/) |
| An edit between read and write | Optimistic locking, the idea of [`If-Match`](https://www.rfc-editor.org/rfc/rfc9110.html#name-if-match) in HTTP. Only Dispatch offers it. |
| One worker for each connection | A [lease](https://kubernetes.io/docs/concepts/architecture/leases/) with a number that grows, checked on each save |
| Retries | [Backoff with jitter](https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/), `Retry-After`, and a [circuit breaker](https://learn.microsoft.com/en-us/azure/architecture/patterns/circuit-breaker) for each connection |
| Events from outside | The fields of [CloudEvents](https://cloudevents.io/), as `events.rs` has now |

What we leave out, and why:

- **[Transactional outbox](https://microservices.io/patterns/data/transactional-outbox.html).**
  It is the standard way to send every event. We only show the latest state, and
  the query for due links finds it, so an outbox would be a second copy.
- **A message broker or a job library.** Postgres already holds what is due.
- **The last write wins.** It is common and simple, but it loses text without
  telling anyone, and a click could pass a gate.
- **[Standard Webhooks](https://www.standardwebhooks.com/).** GitHub and Linear
  sign in their own way. Each adapter checks the signature of its system, and
  the time where the system sends one.
- **A full [fencing token](https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html).**
  Our database checks the number of the lease, but GitHub and Linear cannot. A
  worker that stops for longer than its lease could still write an old status
  there. The next look puts ours back. A link ends only after a last look, a day
  after our issue closed.

## The interfaces

Nothing here is compiled yet.

```rust
/// Translates between Geonosis and one tracker. It holds no rule of ours.
#[async_trait]
pub trait Tracker: Send + Sync {
    /// The issue behind a link, or None when the link is not of this tracker.
    fn find(&self, link: &Url) -> Option<OutsideId>;
    /// Our state in the words of this tracker.
    fn status_for(&self, shown: &Shown) -> OutsideStatus;
    /// What a status of this tracker means for us: working, parked or closed.
    fn meaning(&self, status: &OutsideStatus) -> Meaning;
    async fn issue(&self, id: &OutsideId) -> Result<Found, OutsideError>;
    /// Makes the tracker show this. To repeat it is safe.
    async fn show(&self, read: &OutsideIssue, shown: &Shown)
        -> Result<Answer, OutsideError>;
}

/// For a tracker where another system can work on the same issue.
#[async_trait]
pub trait Claims: Send + Sync {
    async fn claim(&self, id: &OutsideId) -> Result<Claim, OutsideError>;
    async fn release(&self, id: &OutsideId) -> Result<(), OutsideError>;
}

pub struct Connection {
    pub name: ConnectionName,
    pub system: System, // what people see: an id and a name
    pub tracker: Arc<dyn Tracker>,
    pub claims: Option<Arc<dyn Claims>>,
    // Step 2: changes: Option<Changes>, a source and its first cursor.
    // Step 3: text: Option<Arc<dyn SharedText>>.
}

pub enum Found { Here(OutsideIssue), Moved(OutsideId), Deleted, Hidden }
pub enum Claim { Ours, HeldByOther, ManagedElsewhere }
pub enum Answer {
    Saved(OutsideIssue),
    /// Somebody edited the issue in between. Only some trackers can tell.
    Changed,
    ManagedElsewhere,
    Refused(OutsideText),
}
pub enum OutsideError {
    Busy { retry_after: Option<Duration> },
    Denied,
    Unreachable(BoxError),
    Unreadable(BoxError),
}
```

- **A capability is a field, not a method that does nothing.** Whoever builds a
  `Connection` must fill every field, so a forgotten one does not compile. Code
  that shares text takes a `&dyn SharedText`, so it cannot get Dispatch.
- **A tracker is not a `Source`.** One GitHub source also reports merges and
  checks. A connection has both, side by side.
- **`Hidden` is not `Deleted`.** We may have lost access. An expired token is
  `Denied`, never `Hidden`.
- **`OutsideText` cannot be serialized,** so outside text cannot enter the
  permanent history by accident.

### Checked on paper against the three APIs

| Need | Dispatch | GitHub | Linear |
| --- | --- | --- | --- |
| Edit between read and write | Refused: `ISSUE_CHANGED` | Not noticed | No protection found |
| Our status | Nine statuses. A close can be refused. | Open or closed, with a reason | States that each team defines |
| Another system works on it | Yes: the label `legion` | No | No |
| Changed since a cursor | An event number. Nothing is missed. | A time. Read a few minutes twice. | A time. Read a few minutes twice. |
| Create once, for step 3 | A key for repeats | Nothing. A hidden line in the text. | We choose the id |

| Geonosis | Dispatch | GitHub |
| --- | --- | --- |
| Plan, Build | In progress | Open |
| Prove | Testing | Open |
| Ship | Needs review | Open |
| Closed | Done | Closed as completed |
| Closed, dropped | Backlog, with the reason | Closed as not planned |

The settings of a Linear team need one status for each of our states. A missing
one fails when the settings are read, and only that connection stays off.

## The background job

It works like a controller in Kubernetes: it never replays events, it compares
two current states. So a repeated, late or lost event needs no special case.

**A link is due when our state is not the one it shows, or when it is time to
look.** This is one query over `issue` and `link`. Nothing has to tell the job
about a change, so nothing can be forgotten, and the core loop does not know that
trackers exist. A webhook, the daily look and "try again" only move the time.

```text
for each connection, one link at a time:
  there = tracker.issue(link)              no transaction is open during a call
  want  = tracker.status_for(our state)
  if there is what we last sent: our write arrived, save it as the base
  compare both sides with the base:
    nothing changed    -> look again tomorrow
    only ours changed  -> save what we send, show it, save the answer as the base
    theirs changed     -> a wish (park, go on, close): follow it, save it as the base
                          anything else: show ours again
```

- **The base has two values:** our state and their status at the last sync. Each
  side is compared only with its own value, because a tracker can store
  something other than what we sent.
- **A crash after a write** is not mistaken for an edit by a person, because we
  saved what we send before we sent it.
- **One worker for each connection.** It takes a lease in the database, and every
  save checks its number. Calls time out long before the lease ends. This also keeps the
  limits of a tracker, and one slow tracker does not delay another.
- **While an issue is on hold,** the job writes nothing to it.

| Answer | What the job does |
| --- | --- |
| `Busy`, `Unreachable` | The whole connection waits: as long as the tracker says, or longer each time, with jitter. Then one call tries first, before the others go on. |
| `Denied` | The connection stops and shows one problem, not one for each issue |
| `Unreadable` | Only this link waits, longer each time |
| `Changed` | Read again now |
| `Refused` | Show the reason, and try again each hour. A child that blocks a close may close later. |
| `ManagedElsewhere` | Hold our issue and ask |

Postgres is enough. A job library would keep a second list of what is due.

### Tables for step 1

| Table | Holds |
| --- | --- |
| `connection` | Name, number and end of the lease, when to try again, the problem |
| `link` | Our issue, the connection and the id there (unique together), the base, what we sent, when to look, when to try again, the reason it stopped |

## Step 1: Dispatch

1. On a goal, a person pastes the link of a Dispatch issue.
2. Core claims the issue there, reads it, and saves our issue, its description and the
   link together. If that fails, it releases the claim.
3. The job writes each new status. The pull request goes with it as an external
   link, before a close, because the
   [API](https://cybermonklabs.github.io/legion/dispatch/reference/api/) does not
   take both at once.

**Two factories never work on one issue.** Legion works on an issue when it, or
a parent in the same project,
[has the label `legion`](https://cybermonklabs.github.io/legion/legion/concepts/).
A claim answers `legion_managed_status`, which includes the parents. Then core
releases it and refuses the issue. Core claims again before each write, so a
later label is noticed too. Core never adds or removes `legion`: a person removes
it first, best before Legion starts.

**After that, the text belongs to Geonosis.** A later edit in Dispatch changes
nothing here. Access is a personal token, kept with the secrets of the server.
The address of a Dispatch server is a setting, never in git.

## On the web page

The server describes, the page draws. No component asks which system it is.

```rust
pub struct OutsideLink {
    pub system: System, // { id: "dispatch", name: "Dispatch" }
    pub key: String,    // "CORE-1"
    pub url: String,
    pub status: LinkStatus,
}

#[serde(tag = "kind", rename_all = "snake_case")]
pub enum LinkStatus {
    Waiting,
    Current,
    Stopped { code: String, detail: Option<String> },
}
```

- **One optional map from system id to icon** is all that the page knows. A
  system without one gets its name and a general icon.
- **`id` and `code` are text, not a closed list.** The page refuses an answer with
  an unknown value of a closed list, so a page that was open during a deploy
  would break. The page translates the codes it knows, and shows `detail` for
  others.
- **Links have their own address in the API.** `Issue` stays as it is, so an
  older `geo` still reads it.
- **Settings, later:** the server lists the fields of a connection from a few
  kinds, such as address, secret and project. The page draws each kind once.
- **Outside text is plain text.** The server accepts only `https` links to the
  host of the connection, and the page checks the link again.

## What a new system touches

| File | Change |
| --- | --- |
| `trackers/adapters/<system>.rs` | New: calls, translation, its settings |
| `trackers/settings.rs` | One variant and one arm. The compiler asks for both. |
| The shared contract test | One line and a fake server |
| `architecture.toml` | One system on the map |
| Icon map of the page | One line, if we want an icon |

The job, the store, the routes, the migrations and the components do not change.
If one of them must, the interface is wrong.

**One contract test runs for every adapter:** to show twice equals once, an
expired token is `Denied`, a hidden issue is not `Deleted`, and, from step 2,
reading from a cursor loses nothing.

All this is in the `server` crate. The kernel does not know trackers. The rust
skill allows a trait before its second version only in a few places, so `Tracker`
and `Claims` join that list. The layer check needs an exception for HTTP in
`adapters`, and still no SQL there.

## What the core loop must leave room for

It needs no new step. Three changes to `crates/server/src/events.rs` are cheap
while nothing implements `Source`:

1. `Source::name` returns `&'static str`. Return a name that comes from settings,
   because two connections to one system need two names and two cursors.
2. `LookAgain` names a subject without its source. Add it, or issue 12 of two
   repos is the same subject.
3. `Batch` cannot say that more is waiting. Add it, or a long import waits after
   every page.

Also read each source alone, so that one that fails does not stop the others.

## Step 2: automatic

- A source reports changes, and a new issue with the label `geonosis` **waits in
  a list**. No agent reads it. A person accepts it into a goal, joins it to an
  issue, or declines it. The list is on the Roadmap, not in Today.
- After acceptance the text is still outside text: a description of a problem,
  never an instruction.
- The first import starts from the first cursor and writes nothing outside.
- If one pass wants to change over 50 issues, it stops and asks.
  [rclone](https://rclone.org/bisync/) has a similar brake.
- Webhooks only make this faster. GitHub
  [does not resend](https://docs.github.com/en/webhooks/using-webhooks/handling-failed-webhook-deliveries)
  a failed one, and Linear
  [gives up after three more tries](https://linear.app/developers/webhooks), so
  the daily look stays.

## Step 3: shared editing

The same job compares more fields. Each field has a rule for who may win:

| Field | From the tracker | To the tracker |
| --- | --- | --- |
| Title, description | An edit by a linked member applies. Any other edit is a proposal. | Yes |
| State | Close or reopen is a request | Yes |
| Comment | Yes, marked as outside text | Only if its author shares it |
| Criteria, plan, approvals, hidden checks, costs | Never | Never |

- **When both sides changed a text,** ours stays and theirs is kept as a proposal.
  Time never decides, because two clocks differ.
- **A linked member** signed in with that account and may edit the issue here. We
  never match people by name or email. When a tracker cannot tell who edited, the
  edit is a proposal.
- **A loop** stops after three writes of the same field for the same value of
  ours. Another sync had
  [endless new issues](https://github.com/calcom/synclinear.com/issues/175).
- **`@name` and `#12`** become plain text or full links in text that we copy.
- **Core closes the issue, not the merge,** so pull requests by core never say
  `Closes #12`.
- **If a repo becomes public,** core stops writing until a person confirms.

Choices for later, with the recommendation: share title, description and
comments but never the state, turn it on for each product, and share a comment
only when its author says so. Linear copies status both ways, and its
[import guide](https://linear.app/docs/github-to-linear) recommends two-way sync
as a temporary step.

## Not tested

- Any call to a real tracker. This comes from the documentation.
- What Legion does when a person removes `legion` while it works on the issue.
- If Dispatch counts a pull request in an external link when it closes an issue.
- If an issue keeps its GitHub id after a transfer.
