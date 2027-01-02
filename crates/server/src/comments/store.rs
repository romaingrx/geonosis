use std::collections::BTreeMap;

use api::{changes::Covered, comments::CommentPart, goals::Criterion};
use kernel::{
    comments::Remark,
    ids::{CommentId, DocumentId, IssueId, PersonId},
    products::ProductName,
};
use sqlx::{PgConnection, PgExecutor, types::Json};
use time::OffsetDateTime;
use uuid::Uuid;

use super::{
    Comment, Reply, Resolution, State,
    parts::{is_criterion, part},
};
use crate::{
    columns::{LoginColumn, ProductColumn, json},
    documents::Kind,
    goals::Goal,
    keys::{Key as _, KeyColumn},
};

struct Row {
    id: KeyColumn,
    about: Json<CommentPart>,
    /// Of the document that holds the words.
    kind: Option<Kind>,
    /// Of the goal when the person wrote it. None for a part that holds its own words.
    criteria: Option<Json<Vec<Criterion>>>,
    text: String,
    by: LoginColumn,
    at: OffsetDateTime,
    resolved_by: Option<LoginColumn>,
    resolved_at: Option<OffsetDateTime>,
}

struct ReplyRow {
    id: Uuid,
    text: String,
    by: LoginColumn,
    at: OffsetDateTime,
}

pub(super) struct Locked {
    /// None for a comment on a document.
    pub(super) issue: Option<IssueId>,
    pub(super) product: ProductName,
    pub(super) state: State,
}

impl TryFrom<Row> for Comment {
    type Error = sqlx::Error;

    fn try_from(row: Row) -> sqlx::Result<Self> {
        let words = words(&row.about, row.criteria)?;
        let part = part(&row.about, row.kind)
            .ok_or_else(|| sqlx::Error::Decode("the document has no kind".into()))?;
        Ok(Self {
            id: row.id.into(),
            part,
            about: row.about.0,
            words,
            text: row.text,
            by: row.by.into(),
            at: row.at,
            replies: Vec::new(),
            resolved: row
                .resolved_by
                .zip(row.resolved_at)
                .map(|(by, at)| Resolution { by: by.into(), at }),
        })
    }
}

impl From<ReplyRow> for Reply {
    fn from(row: ReplyRow) -> Self {
        Self {
            id: row.id,
            text: row.text,
            by: row.by.into(),
            at: row.at,
        }
    }
}

fn words(part: &CommentPart, criteria: Option<Json<Vec<Criterion>>>) -> sqlx::Result<String> {
    match part {
        CommentPart::Cover {
            cover: Covered::Criterion { id, .. },
        } => criteria
            .and_then(|Json(all)| all.into_iter().find(|one| one.id == *id))
            .map(|one| one.text)
            .ok_or_else(|| sqlx::Error::Decode("the goal never had this criterion".into())),
        CommentPart::Cover {
            cover: Covered::Promise { text, .. },
        } => Ok(text.clone()),
        CommentPart::MapChange { difference } => {
            serde_json::to_string(difference).map_err(|error| sqlx::Error::Decode(error.into()))
        }
        CommentPart::Passage { quote, .. } => Ok(quote.exact.clone()),
    }
}

/// From old to new, also those that are resolved, and with those on its description and its
/// goal.
pub(crate) async fn of_issue(
    db: &mut PgConnection,
    issue: IssueId,
) -> sqlx::Result<BTreeMap<CommentId, Comment>> {
    let ids = ids_of_issue(&mut *db, issue).await?;
    read(db, &ids).await
}

/// Those that nobody has resolved, from old to new. They stay so until the end of the transaction.
pub(crate) async fn open(db: &mut PgConnection, issue: IssueId) -> sqlx::Result<Vec<Comment>> {
    let ids = ids_of_issue(&mut *db, issue).await?;
    // Otherwise a reply could open one again after it is read and before its replies are.
    sqlx::query!("select from comment where id = any($1) for share", &ids)
        .execute(&mut *db)
        .await?;
    let comments = read(db, &ids).await?.into_values();
    Ok(comments
        .filter(|comment| comment.resolved.is_none())
        .collect())
}

/// From old to new, also those that are resolved.
pub(super) async fn of_document(
    db: &mut PgConnection,
    document: DocumentId,
) -> sqlx::Result<BTreeMap<CommentId, Comment>> {
    let ids = sqlx::query_scalar!(
        "select id from comment where document_id = $1",
        document.uuid()
    )
    .fetch_all(&mut *db)
    .await?;
    read(db, &ids).await
}

/// The description has the id of its issue.
async fn ids_of_issue(db: impl PgExecutor<'_>, issue: IssueId) -> sqlx::Result<Vec<Uuid>> {
    sqlx::query_scalar!(
        "select id from comment
        where issue_id = $1 or document_id = $1
            or document_id = (select goal_id from issue where id = $1)",
        issue.uuid(),
    )
    .fetch_all(db)
    .await
}

async fn read(db: &mut PgConnection, ids: &[Uuid]) -> sqlx::Result<BTreeMap<CommentId, Comment>> {
    let rows = sqlx::query_as!(
        Row,
        r#"select comment.id as "id: KeyColumn", about as "about: Json<CommentPart>",
            kind_of(document_id) as "kind: Kind",
            content_of(goal_id, goal_version) -> 'criteria' as "criteria: Json<Vec<Criterion>>",
            text, login as "by: LoginColumn", written_at as at,
            (select login from person where id = resolved_by) as "resolved_by: LoginColumn",
            resolved_at
        from comment
        join person on person.id = written_by
        where comment.id = any($1)"#,
        ids,
    )
    .fetch_all(&mut *db)
    .await?;
    let replies = sqlx::query!(
        r#"select comment_id as "comment: KeyColumn", reply.id, text,
            login as "by: LoginColumn", written_at as at
        from comment_reply reply
        join person on person.id = written_by
        where comment_id = any($1)
        order by reply.id"#,
        ids,
    )
    .fetch_all(db)
    .await?;
    let mut comments = rows
        .into_iter()
        .map(|row| Comment::try_from(row).map(|comment| (comment.id, comment)))
        .collect::<sqlx::Result<BTreeMap<_, _>>>()?;
    for row in replies {
        if let Some(comment) = comments.get_mut(&row.comment.into()) {
            comment.replies.push(Reply {
                id: row.id,
                text: row.text,
                by: row.by.into(),
                at: row.at,
            });
        }
    }
    Ok(comments)
}

/// Words of a document belong to no issue.
pub(super) async fn insert(
    db: impl PgExecutor<'_>,
    issue: Option<IssueId>,
    about: &CommentPart,
    goal: Option<&Goal>,
    person: PersonId,
    remark: &Remark,
) -> sqlx::Result<Comment> {
    let goal = goal.filter(|_| is_criterion(about));
    let row = sqlx::query_as!(
        Row,
        r#"with written as (
            insert into comment (issue_id, about, goal_id, goal_version, text, written_by)
            values ($1, $2, $3, $4, $5, $6)
            returning *
        )
        select written.id as "id: KeyColumn", about as "about: Json<CommentPart>",
            kind_of(document_id) as "kind: Kind",
            content_of(goal_id, goal_version) -> 'criteria' as "criteria: Json<Vec<Criterion>>",
            text, login as "by: LoginColumn", written_at as at,
            null as "resolved_by: LoginColumn", resolved_at
        from written
        join person on person.id = written_by"#,
        issue.map(IssueId::uuid),
        json(about)?,
        goal.map(|goal| goal.id.uuid()),
        goal.map(|goal| goal.edit.get()),
        remark.as_str(),
        person.uuid(),
    )
    .fetch_one(db)
    .await?;
    row.try_into()
}

/// Keeps others from changing its state until the end of the transaction.
pub(super) async fn lock(
    db: impl PgExecutor<'_>,
    comment: CommentId,
) -> sqlx::Result<Option<Locked>> {
    let row = sqlx::query!(
        r#"select issue_id as "issue: KeyColumn",
            coalesce(product, product_of(document_id)) as "product!: ProductColumn",
            resolved_at is null as "is_open!"
        from comment left join issue on issue.id = issue_id
        where comment.id = $1 for no key update of comment"#,
        comment.uuid(),
    )
    .fetch_optional(db)
    .await?;
    Ok(row.map(|row| Locked {
        issue: row.issue.map(Into::into),
        product: row.product.into(),
        state: if row.is_open {
            State::Open
        } else {
            State::Resolved
        },
    }))
}

pub(super) async fn reply(
    db: impl PgExecutor<'_>,
    comment: CommentId,
    person: PersonId,
    remark: &Remark,
) -> sqlx::Result<Reply> {
    let row = sqlx::query_as!(
        ReplyRow,
        r#"with written as (
            insert into comment_reply (comment_id, text, written_by) values ($1, $2, $3)
            returning *
        )
        select written.id, text, login as "by: LoginColumn", written_at as at
        from written
        join person on person.id = written_by"#,
        comment.uuid(),
        remark.as_str(),
        person.uuid(),
    )
    .fetch_one(db)
    .await?;
    Ok(row.into())
}

/// Nobody has resolved an open comment.
pub(super) async fn set_resolved(
    db: impl PgExecutor<'_>,
    comment: CommentId,
    by: Option<PersonId>,
) -> sqlx::Result<bool> {
    let set = sqlx::query!(
        "update comment
        set resolved_by = $2, resolved_at = case when $2::uuid is not null then now() end
        where id = $1",
        comment.uuid(),
        by.map(PersonId::uuid),
    )
    .execute(db)
    .await?;
    Ok(set.rows_affected() == 1)
}
