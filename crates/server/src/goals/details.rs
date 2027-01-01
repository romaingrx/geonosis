use api::{
    goals::{self as wire, ApprovedEdit},
    products::ProductName,
};
use sqlx::PgConnection;

use super::{Goal, Words, document, version};
use crate::{decisions, documents, keys::Key as _};

/// A goal for its page, with the edits that its owner approved.
pub(crate) async fn details(db: &mut PgConnection, goal: &Goal) -> sqlx::Result<wire::Goal> {
    let approved = decisions::approved_goals(&mut *db, goal.id, goal.owner).await?;
    let mut edits = Vec::new();
    if !approved.is_empty() {
        for edit in documents::all::<Words>(db, document(goal.id)).await? {
            let version = version(&edit.content)?;
            if approved.contains(&version) {
                edits.push(ApprovedEdit {
                    edit: edit.number.get(),
                    version: version.as_str().to_owned(),
                });
            }
        }
    }
    Ok(wire::Goal {
        version: goal.version()?.as_str().to_owned(),
        number: goal.number.get(),
        product: ProductName(goal.product.as_str().to_owned()),
        owner: goal.owner_login.as_str().to_owned(),
        edit: goal.edit.get(),
        document: document(goal.id).uuid(),
        approved: edits,
        text: goal.text.clone(),
    })
}
