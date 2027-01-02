use api::{
    goals::{self as wire, ApprovedEdit},
    products::ProductName,
};
use kernel::approvals::Owners;
use sqlx::PgConnection;

use super::{Goal, Words, document, version};
use crate::{decisions, documents, keys::Key as _};

/// A goal for its page, with the edits that its owner approved.
pub(crate) async fn details(db: &mut PgConnection, goal: &Goal) -> sqlx::Result<wire::Goal> {
    let answers = decisions::answers(&mut *db, None, Some(goal.id)).await?;
    let owners = Owners::new(goal.owner, []);
    let mut approved = Vec::new();
    for edit in documents::all::<Words>(db, document(goal.id)).await? {
        let version = version(&edit.content)?;
        if owners.unapproved(&version, &answers.goal).is_empty() {
            approved.push(ApprovedEdit {
                edit: edit.number.get(),
                version: version.as_str().to_owned(),
            });
        }
    }
    Ok(wire::Goal {
        version: goal.version()?.as_str().to_owned(),
        number: goal.number.get(),
        product: ProductName(goal.product.as_str().to_owned()),
        owner: goal.owner_login.as_str().to_owned(),
        edit: goal.edit.get(),
        document: document(goal.id).uuid(),
        approved,
        text: goal.text.clone(),
    })
}
