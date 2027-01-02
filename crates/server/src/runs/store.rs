use std::collections::BTreeMap;

use api::{issues::IssuePlan, maps::MapDifference, runs::RunResult};
use kernel::{
    commits::CommitHash,
    ids::{AppId, GoalId, IssueId, PersonId, RunId},
    products::ProductName,
    repos::{Commits, Repo},
    runs::{Job, Moment, Outcome, Place, Run},
};
use sqlx::{PgConnection, PgExecutor, types::Json};
use time::OffsetDateTime;
use uuid::Uuid;

use super::{
    columns::{
        CauseColumn, EndColumns, JobColumn, JobColumns, OutcomeColumn, PlaceColumn, PurposeColumn,
        Row, StatusColumn, main_column,
    },
    results::{HandedIn, Said, Written, plan},
};
use crate::{
    columns::{CommitColumn, ProductColumn, RepoColumn},
    documents::VersionNumber,
    issues::Saved,
    keys::{Key as _, KeyColumn},
    moments::date_time,
    products::Products,
    setups::{Agent, Agents, Setup},
};

const CORE_VERSION: &str = env!("GEONOSIS_COMMIT");

pub(crate) struct NewRun<'a> {
    pub(crate) job: &'a Job,
    pub(crate) place: Place,
    /// None without an agent, or when a person chooses it on their own machine.
    pub(crate) agent: Option<AgentOf<'a>>,
    pub(crate) expires_at: Moment,
    pub(crate) main: Commits,
}

#[derive(Clone, Copy)]
pub(crate) struct AgentOf<'a> {
    pub(crate) setup: VersionNumber,
    pub(crate) agent: &'a Agent,
}

/// The texts that an agent gets, which people can change later.
#[derive(Clone, Copy, Default)]
pub(crate) struct Texts {
    /// None for an agent that must not read it.
    pub(crate) description: Option<VersionNumber>,
    /// None for work without a goal.
    pub(crate) goal: Option<(GoalId, VersionNumber)>,
}

/// The app that does the work, and the person for whom it does it.
pub(super) struct Worker {
    pub(super) app: AppId,
    pub(super) person: PersonId,
}

/// The end of a claim that was made longer.
pub(super) struct Extended {
    pub(super) before: OffsetDateTime,
    pub(super) after: OffsetDateTime,
}

/// A run that nobody else changes, with what is no concern of the kernel.
pub(crate) struct Locked {
    pub(crate) run: Run,
    pub(crate) issue: Option<IssueId>,
    pub(super) report: Option<RunResult>,
    pub(super) summary: Option<String>,
    pub(super) agent: Option<Agent>,
    pub(super) image: Option<String>,
}

/// What is saved about a run for people.
pub(super) struct Words {
    pub(super) attempt: i32,
    /// The login of the person for whom it works.
    pub(super) person: String,
    pub(super) agent: Option<Agent>,
    pub(super) setup: Option<VersionNumber>,
    /// What the setup calls its agents.
    pub(super) agents: Option<Agents>,
    pub(super) model_answered: Option<String>,
    pub(super) cost_micro_usd: Option<i64>,
    pub(super) summary: Option<String>,
    pub(super) description: Option<VersionNumber>,
    pub(super) created_at: OffsetDateTime,
}

pub(crate) async fn find(db: impl PgExecutor<'_>, run: RunId) -> sqlx::Result<Option<Run>> {
    sqlx::query_as!(
        Row,
        r#"select id as "id: KeyColumn", issue_id as "issue_id: KeyColumn", attempt,
            job as "job: JobColumn", input, main_commits,
            place as "place: PlaceColumn", person_id as "person_id: KeyColumn",
            status as "status: StatusColumn", outcome as "outcome: OutcomeColumn",
            cause as "cause: CauseColumn", output, purpose as "purpose: PurposeColumn",
            repo as "repo: RepoColumn", base_commit as "base_commit: CommitColumn",
            head_commit as "head_commit: CommitColumn",
            landed_commit as "landed_commit: CommitColumn", proof_id as "proof_id: KeyColumn",
            expires_at
        from run where id = $1"#,
        run.uuid(),
    )
    .fetch_optional(db)
    .await?
    .map(Run::try_from)
    .transpose()
}

pub(crate) async fn product(
    db: impl PgExecutor<'_>,
    run: RunId,
) -> sqlx::Result<Option<ProductName>> {
    let product = sqlx::query_scalar!(
        r#"select product as "product: ProductColumn" from run where id = $1"#,
        run.uuid(),
    )
    .fetch_optional(db)
    .await?;
    Ok(product.map(ProductName::from))
}

/// The version of the description that its agent reads. None for an agent that must not.
pub(super) async fn description(
    db: impl PgExecutor<'_>,
    run: RunId,
) -> sqlx::Result<Option<VersionNumber>> {
    sqlx::query_scalar!(
        r#"select description_version as "number: VersionNumber" from run where id = $1"#,
        run.uuid(),
    )
    .fetch_one(db)
    .await
}

/// What the newest planner of the issue got. None before the first one.
pub(crate) async fn texts_of_plan(
    db: impl PgExecutor<'_>,
    issue: IssueId,
) -> sqlx::Result<Option<Texts>> {
    let row = sqlx::query!(
        r#"select description_version as "description: VersionNumber",
            goal_id as "goal: KeyColumn", goal_version as "goal_version: VersionNumber"
        from run where issue_id = $1 and job = 'plan' order by id desc limit 1"#,
        issue.uuid(),
    )
    .fetch_optional(db)
    .await?;
    Ok(row.map(|row| Texts {
        description: row.description,
        goal: row.goal.map(GoalId::from).zip(row.goal_version),
    }))
}

/// What the run said about its work. None when nothing was handed in.
pub(super) async fn summary(db: impl PgExecutor<'_>, run: RunId) -> sqlx::Result<Option<String>> {
    sqlx::query_scalar!("select summary from run where id = $1", run.uuid())
        .fetch_one(db)
        .await
}

/// From old to new.
pub(crate) async fn of_issue(db: impl PgExecutor<'_>, issue: IssueId) -> sqlx::Result<Vec<Run>> {
    Ok(of_issues(db, &[issue])
        .await?
        .remove(&issue)
        .unwrap_or_default())
}

/// From old to new in each issue. Leaves out an issue without runs.
pub(crate) async fn of_issues(
    db: impl PgExecutor<'_>,
    issues: &[IssueId],
) -> sqlx::Result<BTreeMap<IssueId, Vec<Run>>> {
    let ids: Vec<_> = issues.iter().map(|issue| issue.uuid()).collect();
    let rows = sqlx::query_as!(
        Row,
        r#"select id as "id: KeyColumn", issue_id as "issue_id: KeyColumn", attempt,
            job as "job: JobColumn", input, main_commits,
            place as "place: PlaceColumn", person_id as "person_id: KeyColumn",
            status as "status: StatusColumn", outcome as "outcome: OutcomeColumn",
            cause as "cause: CauseColumn", output, purpose as "purpose: PurposeColumn",
            repo as "repo: RepoColumn", base_commit as "base_commit: CommitColumn",
            head_commit as "head_commit: CommitColumn",
            landed_commit as "landed_commit: CommitColumn", proof_id as "proof_id: KeyColumn",
            expires_at
        from run where issue_id = any($1) order by id"#,
        &ids,
    )
    .fetch_all(db)
    .await?;
    let mut runs: BTreeMap<_, Vec<_>> = BTreeMap::new();
    for row in rows {
        if let Some(issue) = row.issue_id {
            runs.entry(issue.into()).or_default().push(row.try_into()?);
        }
    }
    Ok(runs)
}

pub(super) async fn words(
    db: impl PgExecutor<'_>,
    issue: IssueId,
) -> sqlx::Result<BTreeMap<RunId, Words>> {
    let rows = sqlx::query!(
        r#"select run.id as "id: KeyColumn", attempt as "attempt!", login, harness, provider, model_asked,
            effort, model_answered, cost_micro_usd, summary, created_at,
            description_version as "description: VersionNumber",
            setup_version as "setup: VersionNumber", content as "content?: Json<Setup>"
        from run join person on person.id = person_id
        left join setup_version on setup_version.product = run.product and number = setup_version
        where issue_id = $1"#,
        issue.uuid(),
    )
    .fetch_all(db)
    .await?;
    Ok(rows
        .into_iter()
        .map(|row| {
            let words = Words {
                attempt: row.attempt,
                person: row.login,
                agent: agent(row.harness, row.provider, row.model_asked, row.effort),
                setup: row.setup,
                agents: row.content.map(|content| content.0.agents),
                model_answered: row.model_answered,
                cost_micro_usd: row.cost_micro_usd,
                summary: row.summary,
                description: row.description,
                created_at: row.created_at,
            };
            (row.id.into(), words)
        })
        .collect())
}

/// The one of its agent, and whether the run is over. None without an agent.
pub(super) async fn harness(
    db: impl PgExecutor<'_>,
    run: RunId,
) -> sqlx::Result<Option<(String, bool)>> {
    let found = sqlx::query!(
        r#"select harness as "harness!", ended_at is not null as "is_over!"
        from run where id = $1 and harness is not null"#,
        run.uuid()
    );
    let found = found.fetch_optional(db).await?;
    Ok(found.map(|row| (row.harness, row.is_over)))
}

/// The map that a check or a comparison found in the code of the change.
pub(crate) async fn found_map(
    db: impl PgExecutor<'_>,
    run: RunId,
) -> sqlx::Result<Vec<MapDifference>> {
    let report = sqlx::query_scalar!(
        r#"select report as "report!: Json<RunResult>" from run where id = $1"#,
        run.uuid(),
    )
    .fetch_one(db)
    .await?;
    if let RunResult::Checked { map, .. } | RunResult::Compared { map } = report.0 {
        Ok(map)
    } else {
        Err(sqlx::Error::Decode("this run compared no maps".into()))
    }
}

/// What each run that planned this issue handed in.
pub(crate) async fn plans_of_issue(
    db: impl PgExecutor<'_>,
    issue: IssueId,
) -> sqlx::Result<BTreeMap<Uuid, IssuePlan>> {
    let rows = sqlx::query!(
        r#"select id, report as "report!: Json<RunResult>" from run
        where issue_id = $1 and job = 'plan' and outcome = 'passed' and report is not null"#,
        issue.uuid(),
    )
    .fetch_all(db)
    .await?;
    Ok(rows
        .into_iter()
        .filter_map(|row| Some((row.id, plan(&row.report.0)?)))
        .collect())
}

/// Locks the issue before its run, as everything that writes both does. None when the
/// product has no such run.
pub(crate) async fn lock(
    db: &mut PgConnection,
    product: &ProductName,
    run: RunId,
) -> sqlx::Result<Option<Locked>> {
    sqlx::query!(
        "select id from issue
        where id = (select issue_id from run where id = $1 and product = $2)
        for no key update",
        run.uuid(),
        product.as_str(),
    )
    .fetch_optional(&mut *db)
    .await?;
    let row = sqlx::query!(
        r#"select issue_id as "issue: KeyColumn", report as "report: Json<RunResult>", summary,
            harness, provider, model_asked, effort, image
        from run where id = $1 and product = $2 for no key update"#,
        run.uuid(),
        product.as_str(),
    )
    .fetch_optional(&mut *db)
    .await?;
    let (Some(row), Some(run)) = (row, find(db, run).await?) else {
        return Ok(None);
    };
    Ok(Some(Locked {
        run,
        issue: row.issue.map(IssueId::from),
        report: row.report.map(|report| report.0),
        summary: row.summary,
        agent: agent(row.harness, row.provider, row.model_asked, row.effort),
        image: row.image,
    }))
}

fn agent(
    harness: Option<String>,
    provider: Option<String>,
    model: Option<String>,
    effort: Option<String>,
) -> Option<Agent> {
    Some(Agent {
        harness: harness?,
        provider: provider?,
        model: model?,
        effort,
    })
}

/// The run whose plan the issue has now.
pub(super) async fn newest_plan(
    db: impl PgExecutor<'_>,
    issue: IssueId,
) -> sqlx::Result<Option<RunId>> {
    let run = sqlx::query_scalar!(
        r#"select id as "id: KeyColumn" from run
        where issue_id = $1 and job = 'plan' and outcome = 'passed'
        order by ended_at desc, id desc limit 1"#,
        issue.uuid(),
    )
    .fetch_optional(db)
    .await?;
    Ok(run.map(RunId::from))
}

/// The checks that were written into this commit.
pub(super) async fn written(
    db: &mut PgConnection,
    issue: IssueId,
    commit: &CommitHash,
) -> sqlx::Result<Written> {
    let row = sqlx::query!(
        r#"select id as "id: KeyColumn", report as "report!: Json<RunResult>" from run
        where issue_id = $1 and job = 'write_checks' and output ->> 'commit' = $2
        order by id desc limit 1"#,
        issue.uuid(),
        commit.as_str(),
    )
    .fetch_one(&mut *db)
    .await?;
    let run = find(db, row.id.into()).await?.map(|run| run.job);
    match (run, row.report.0) {
        (Some(Job::WriteChecks { covers, .. }), RunResult::ChecksWritten { checks, .. }) => {
            Ok(Written { covers, checks })
        }
        _ => Err(sqlx::Error::Decode("these checks have no list".into())),
    }
}

/// The titles of the parts that a build handed in, in order.
pub(crate) async fn titles_of_build(
    db: impl PgExecutor<'_>,
    run: RunId,
) -> sqlx::Result<Vec<Option<String>>> {
    let report = sqlx::query_scalar!(
        r#"select report as "report!: Json<RunResult>" from run where id = $1"#,
        run.uuid(),
    )
    .fetch_one(db)
    .await?;
    if let RunResult::Built { code } = report.0 {
        Ok(code.into_iter().map(|part| part.title).collect())
    } else {
        Err(sqlx::Error::Decode("this run built nothing".into()))
    }
}

pub(super) struct WeakTrial {
    pub(super) checks: CommitHash,
    pub(super) report: RunResult,
    pub(super) summary: String,
}

/// The last trial, if its checks were too weak.
pub(super) async fn weak_checks(
    db: impl PgExecutor<'_>,
    issue: IssueId,
) -> sqlx::Result<Option<WeakTrial>> {
    let last = sqlx::query!(
        r#"select input ->> 'checks' as "checks!", outcome = 'failed' as "is_weak!",
            report as "report: Json<RunResult>", summary
        from run where issue_id = $1 and job = 'try_checks' and status = 'ended'
        order by ended_at desc, id desc limit 1"#,
        issue.uuid(),
    )
    .fetch_optional(db)
    .await?;
    let Some((checks, report, summary)) = last
        .filter(|last| last.is_weak)
        .and_then(|last| Some((last.checks, last.report?.0, last.summary?)))
    else {
        return Ok(None);
    };
    let checks = CommitHash::parse(&checks).map_err(|error| sqlx::Error::Decode(error.into()))?;
    Ok(Some(WeakTrial {
        checks,
        report,
        summary,
    }))
}

/// Whether an earlier run of this attempt wrote these checks. Then they were tried for what
/// that run had to prove, and nobody would try them again.
pub(super) async fn is_written(
    db: impl PgExecutor<'_>,
    run: RunId,
    commit: &CommitHash,
) -> sqlx::Result<bool> {
    sqlx::query_scalar!(
        r#"select exists(
            select from run
            join run earlier using (issue_id, attempt)
            where run.id = $1 and earlier.job = 'write_checks'
                and earlier.output ->> 'commit' = $2
        ) as "exists!""#,
        run.uuid(),
        commit.as_str(),
    )
    .fetch_one(db)
    .await
}

/// Only of these products, because nobody ends the runs of another one.
pub(crate) async fn open_in_pods(
    db: impl PgExecutor<'_>,
    products: &Products,
) -> sqlx::Result<i64> {
    let names: Vec<_> = products
        .iter()
        .map(|product| product.name.as_str().to_owned())
        .collect();
    sqlx::query_scalar!(
        r#"select count(*) as "count!" from run join issue on issue.id = run.issue_id
        where run.place = 'pod' and run.status <> 'ended' and issue.product = any($1)"#,
        &names,
    )
    .fetch_one(db)
    .await
}

/// The repos where another issue is landing.
pub(crate) async fn landing_beside(
    db: impl PgExecutor<'_>,
    issue: IssueId,
) -> sqlx::Result<Vec<Repo>> {
    let repos = sqlx::query_scalar!(
        r#"select repo as "repo!: RepoColumn" from run
        where job = 'land' and status <> 'ended' and issue_id <> $1"#,
        issue.uuid(),
    )
    .fetch_all(db)
    .await?;
    Ok(repos.into_iter().map(Repo::from).collect())
}

/// None when another open run is in the way: a build of this issue, or a landing in the
/// same repo.
#[expect(
    clippy::as_conversions,
    reason = "sqlx reads this `as` as the type of the parameter"
)]
pub(super) async fn insert(
    db: impl PgExecutor<'_>,
    about: &Saved,
    new: &NewRun<'_>,
    worker: &Worker,
    texts: Texts,
) -> sqlx::Result<Option<RunId>> {
    let job = JobColumns::new(new.job)?;
    let attempt =
        i32::try_from(about.issue.attempt).map_err(|error| sqlx::Error::Encode(error.into()))?;
    let agent = new.agent.map(|new| new.agent);
    let id = sqlx::query_scalar!(
        "insert into run
            (product, issue_id, attempt, job, input, place, app_id, person_id, purpose,
             repo, base_commit, head_commit, proof_id, core_version, expires_at,
             harness, provider, model_asked, effort, main_commits,
             description_version, goal_id, goal_version, setup_version)
        values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17,
            $18, $19, $20, $21, $22, $23, $24)
        on conflict do nothing
        returning id",
        about.product.as_str(),
        about.id.uuid(),
        attempt,
        job.job as JobColumn,
        job.input,
        PlaceColumn::from(&new.place) as PlaceColumn,
        worker.app.uuid(),
        worker.person.uuid(),
        job.purpose as Option<PurposeColumn>,
        job.landing.map(|landing| landing.repo.as_str()),
        job.landing.map(|landing| landing.base.as_str()),
        job.landing.map(|landing| landing.head.as_str()),
        job.proof.map(RunId::uuid),
        CORE_VERSION,
        date_time(new.expires_at)?,
        agent.map(|agent| agent.harness.as_str()),
        agent.map(|agent| agent.provider.as_str()),
        agent.map(|agent| agent.model.as_str()),
        agent.and_then(|agent| agent.effort.as_deref()),
        main_column(&new.main)?,
        texts.description.map(VersionNumber::get),
        texts.goal.map(|(goal, _)| goal.uuid()),
        texts.goal.map(|(_, version)| version.get()),
        new.agent.map(|new| new.setup.get()),
    )
    .fetch_optional(db)
    .await?;
    Ok(id.map(RunId::from_uuid))
}

pub(super) async fn save_images(
    db: impl PgExecutor<'_>,
    images: impl Iterator<Item = (RunId, String)>,
) -> sqlx::Result<()> {
    let (runs, images): (Vec<_>, Vec<_>) = images.map(|(run, image)| (run.uuid(), image)).unzip();
    sqlx::query!(
        r#"update run set image = seen.image
        from unnest($1::uuid[], $2::text[]) as seen (id, image)
        where run.id = seen.id and run.image is null and run.status <> 'ended'"#,
        &runs,
        &images,
    )
    .execute(db)
    .await?;
    Ok(())
}

/// Whether the run was only asked for until now.
pub(super) async fn start(db: impl PgExecutor<'_>, run: RunId) -> sqlx::Result<bool> {
    let started = sqlx::query!(
        "update run set status = 'started', started_at = clock_timestamp()
        where id = $1 and status = 'asked'",
        run.uuid(),
    )
    .execute(db)
    .await?;
    Ok(started.rows_affected() == 1)
}

/// None when the claim was not held any more.
pub(super) async fn renew(
    db: impl PgExecutor<'_>,
    run: RunId,
    person: PersonId,
    now: Moment,
    until: Moment,
) -> sqlx::Result<Option<Extended>> {
    sqlx::query_as!(
        Extended,
        r#"update run set expires_at = greatest(expires_at, $4)
        where id = $1 and place = 'local' and person_id = $2 and status <> 'ended'
            and expires_at > $3
        returning old.expires_at as "before!", new.expires_at as "after!""#,
        run.uuid(),
        person.uuid(),
        date_time(now)?,
        date_time(until)?,
    )
    .fetch_optional(db)
    .await
}

/// Whether the run was still open.
#[expect(
    clippy::as_conversions,
    reason = "sqlx reads this `as` as the type of the parameter"
)]
pub(super) async fn end(
    db: impl PgExecutor<'_>,
    run: RunId,
    outcome: &Outcome,
    words: Option<Said<'_>>,
) -> sqlx::Result<bool> {
    let end = EndColumns::new(outcome)?;
    let handed_in = words.and_then(Said::handed_in);
    let ended = sqlx::query!(
        "update run set status = 'ended', ended_at = clock_timestamp(), outcome = $2, cause = $3,
            output = $4, landed_commit = $5, report = $6, summary = $7, model_answered = $8,
            cost_micro_usd = $9
        where id = $1 and status <> 'ended'",
        run.uuid(),
        end.outcome as OutcomeColumn,
        end.cause as Option<CauseColumn>,
        end.output,
        end.landed.map(CommitHash::as_str),
        handed_in.map(|handed_in| Json(handed_in.result())) as Option<Json<&RunResult>>,
        words.map(Said::summary),
        handed_in.and_then(HandedIn::model),
        handed_in.and_then(HandedIn::cost_micro_usd),
    )
    .execute(db)
    .await?;
    Ok(ended.rows_affected() == 1)
}
