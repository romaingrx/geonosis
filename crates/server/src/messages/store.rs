use kernel::{
    ids::{IssueId, MessageId, PersonId, RunId},
    messages::Words,
    products::ProductName,
};
use sqlx::PgExecutor;
use time::OffsetDateTime;

use super::{Message, Read, Unread};
use crate::{
    columns::{LoginColumn, ProductColumn},
    keys::{Key as _, KeyColumn},
};

/// What decides who may write to the agent of a run.
pub(super) struct About {
    pub(super) issue: IssueId,
    pub(super) product: ProductName,
    /// Of the issue.
    pub(super) owner: PersonId,
}

struct Row {
    id: KeyColumn,
    run: KeyColumn,
    text: String,
    person: KeyColumn,
    by: LoginColumn,
    at: OffsetDateTime,
    read_by: Option<KeyColumn>,
    read_at: Option<OffsetDateTime>,
}

impl From<Row> for Message {
    fn from(row: Row) -> Self {
        let read = row.read_by.zip(row.read_at);
        Self {
            id: row.id.into(),
            run: row.run.into(),
            text: row.text,
            person: row.person.into(),
            by: row.by.into(),
            at: row.at,
            read: read.map(|(run, at)| Read {
                run: run.into(),
                at,
            }),
        }
    }
}

/// None for a run without an issue.
pub(super) async fn about(db: impl PgExecutor<'_>, run: RunId) -> sqlx::Result<Option<About>> {
    let row = sqlx::query!(
        r#"select issue.id as "issue: KeyColumn", issue.product as "product: ProductColumn",
            owner_id as "owner: KeyColumn"
        from issue join run on run.issue_id = issue.id
        where run.id = $1"#,
        run.uuid(),
    )
    .fetch_optional(db)
    .await?;
    Ok(row.map(|row| About {
        issue: row.issue.into(),
        product: row.product.into(),
        owner: row.owner.into(),
    }))
}

pub(super) async fn find(
    db: impl PgExecutor<'_>,
    message: MessageId,
) -> sqlx::Result<Option<Message>> {
    let row = sqlx::query_as!(
        Row,
        r#"select message.id as "id: KeyColumn", run_id as "run: KeyColumn", text,
            written_by as "person: KeyColumn", login as "by: LoginColumn", written_at as at,
            read_by as "read_by: KeyColumn", read_at
        from message join person on person.id = written_by
        where message.id = $1"#,
        message.uuid(),
    )
    .fetch_optional(db)
    .await?;
    Ok(row.map(Message::from))
}

/// Those that were written to this run or read by it.
pub(super) async fn of_run(db: impl PgExecutor<'_>, run: RunId) -> sqlx::Result<Vec<Message>> {
    let rows = sqlx::query_as!(
        Row,
        r#"select message.id as "id: KeyColumn", run_id as "run: KeyColumn", text,
            written_by as "person: KeyColumn", login as "by: LoginColumn", written_at as at,
            read_by as "read_by: KeyColumn", read_at
        from message join person on person.id = written_by
        where run_id = $1 or read_by = $1
        order by seq"#,
        run.uuid(),
    )
    .fetch_all(db)
    .await?;
    Ok(rows.into_iter().map(Message::from).collect())
}

pub(super) async fn insert(
    db: impl PgExecutor<'_>,
    run: RunId,
    message: MessageId,
    person: PersonId,
    words: &Words,
) -> sqlx::Result<Message> {
    let row = sqlx::query_as!(
        Row,
        r#"with message as (
            insert into message (id, run_id, text, written_by) values ($1, $2, $3, $4)
            returning *
        )
        select message.id as "id: KeyColumn", run_id as "run: KeyColumn", text,
            written_by as "person: KeyColumn", login as "by: LoginColumn", written_at as at,
            read_by as "read_by: KeyColumn", read_at
        from message join person on person.id = written_by"#,
        message.uuid(),
        run.uuid(),
        words.as_str(),
        person.uuid(),
    )
    .fetch_one(db)
    .await?;
    Ok(row.into())
}

/// The first ones that nobody read, among those to this run and to earlier runs of its job.
pub(super) async fn unread(db: impl PgExecutor<'_>, run: RunId) -> sqlx::Result<Vec<Unread>> {
    let rows = sqlx::query!(
        r#"select message.id as "id: KeyColumn", text
        from message
        join run on run.id = run_id
        join run reader on (reader.issue_id, reader.job) = (run.issue_id, run.job)
        where reader.id = $1 and read_at is null
        order by seq
        limit 20"#,
        run.uuid(),
    )
    .fetch_all(db)
    .await?;
    let unread = rows.into_iter().map(|row| Unread {
        id: row.id.into(),
        text: row.text,
    });
    Ok(unread.collect())
}

/// Returns false when this run has no such message that nobody read.
pub(super) async fn mark_read(
    db: impl PgExecutor<'_>,
    run: RunId,
    message: MessageId,
) -> sqlx::Result<bool> {
    let read = sqlx::query!(
        "update message set read_by = reader.id, read_at = now()
        from run, run reader
        where message.id = $2 and read_at is null and run.id = message.run_id
            and reader.id = $1
            and (reader.issue_id, reader.job) = (run.issue_id, run.job)",
        run.uuid(),
        message.uuid(),
    )
    .execute(db)
    .await?;
    Ok(read.rows_affected() == 1)
}
