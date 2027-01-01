use std::collections::BTreeMap;

use api::{changes::Covered, comments::CommentPart, goals::Criterion};
use kernel::{
    comments::Remark,
    ids::{CommentId, IssueId, PersonId},
    products::ProductName,
};
use sqlx::{PgExecutor, types::Json};
use time::OffsetDateTime;

use super::Comment;
use crate::{
    columns::{LoginColumn, ProductColumn, json},
    goals::Goal,
    keys::{Key as _, KeyColumn},
};

struct Row {
    id: KeyColumn,
    about: Json<CommentPart>,
    /// Of the goal when the person wrote it. None for a part that holds its own words.
    criteria: Option<Json<Vec<Criterion>>>,
    text: String,
    by: LoginColumn,
    at: OffsetDateTime,
    is_open: bool,
}

pub(super) struct Locked {
    pub(super) issue: IssueId,
    pub(super) product: ProductName,
    pub(super) is_open: bool,
}

impl TryFrom<Row> for Comment {
    type Error = sqlx::Error;

    fn try_from(row: Row) -> sqlx::Result<Self> {
        let words = words(&row.about, row.criteria)?;
        Ok(Self {
            id: row.id.into(),
            about: row.about.0,
            words,
            text: row.text,
            by: row.by.into(),
            at: row.at,
            is_open: row.is_open,
        })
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
        CommentPart::RunPassage { quote, .. } => Ok(quote.exact.clone()),
    }
}

const fn is_criterion(part: &CommentPart) -> bool {
    match part {
        CommentPart::Cover {
            cover: Covered::Criterion { .. },
        } => true,
        CommentPart::Cover {
            cover: Covered::Promise { .. },
        }
        | CommentPart::MapChange { .. }
        | CommentPart::RunPassage { .. } => false,
    }
}

/// From old to new, also those that are resolved.
pub(crate) async fn of_issue(
    db: impl PgExecutor<'_>,
    issue: IssueId,
) -> sqlx::Result<BTreeMap<CommentId, Comment>> {
    let rows = sqlx::query_as!(
        Row,
        r#"select comment.id as "id: KeyColumn", about as "about: Json<CommentPart>",
            criteria as "criteria?: Json<Vec<Criterion>>", text, login as "by: LoginColumn",
            written_at as at, resolved_at is null as "is_open!"
        from comment
        join person on person.id = written_by
        left join goal_edit words on words.goal_id = comment.goal_id and edit = goal_edit
        where issue_id = $1"#,
        issue.uuid(),
    )
    .fetch_all(db)
    .await?;
    let comments = rows.into_iter().map(Comment::try_from);
    comments
        .map(|comment| comment.map(|comment| (comment.id, comment)))
        .collect()
}

/// Those that nobody has resolved, from old to new.
pub(crate) async fn open(db: impl PgExecutor<'_>, issue: IssueId) -> sqlx::Result<Vec<Comment>> {
    let comments = of_issue(db, issue).await?.into_values();
    Ok(comments.filter(|comment| comment.is_open).collect())
}

pub(super) async fn insert(
    db: impl PgExecutor<'_>,
    issue: IssueId,
    about: &CommentPart,
    goal: Option<&Goal>,
    person: PersonId,
    remark: &Remark,
) -> sqlx::Result<Comment> {
    let goal = goal.filter(|_| is_criterion(about));
    let row = sqlx::query_as!(
        Row,
        r#"with written as (
            insert into comment (issue_id, about, goal_id, goal_edit, text, written_by)
            values ($1, $2, $3, $4, $5, $6)
            returning *
        )
        select written.id as "id: KeyColumn", about as "about: Json<CommentPart>",
            criteria as "criteria?: Json<Vec<Criterion>>", text, login as "by: LoginColumn",
            written_at as at, resolved_at is null as "is_open!"
        from written
        join person on person.id = written_by
        left join goal_edit words on words.goal_id = written.goal_id and edit = goal_edit"#,
        issue.uuid(),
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

/// Keeps others from resolving it until the end of the transaction.
pub(super) async fn lock(
    db: impl PgExecutor<'_>,
    comment: CommentId,
) -> sqlx::Result<Option<Locked>> {
    let row = sqlx::query!(
        r#"select issue.id as "issue: KeyColumn", product as "product: ProductColumn",
            resolved_at is null as "is_open!"
        from comment join issue on issue.id = issue_id
        where comment.id = $1 for no key update of comment"#,
        comment.uuid(),
    )
    .fetch_optional(db)
    .await?;
    Ok(row.map(|row| Locked {
        issue: row.issue.into(),
        product: row.product.into(),
        is_open: row.is_open,
    }))
}

pub(super) async fn resolve(db: impl PgExecutor<'_>, comment: CommentId) -> sqlx::Result<bool> {
    let resolved = sqlx::query!(
        "update comment set resolved_at = now() where id = $1 and resolved_at is null",
        comment.uuid(),
    )
    .execute(db)
    .await?;
    Ok(resolved.rows_affected() == 1)
}
