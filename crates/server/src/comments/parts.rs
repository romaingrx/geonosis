use api::{
    changes::Covered,
    comments::{CommentPart, DocumentField, PassageSource, TextQuote},
    maps::MapDifference,
};
use kernel::{
    comments::{InvalidQuote, Part, Quote, Source},
    ids::{DecisionId, DocumentId},
    runs::Run,
};
use uuid::Uuid;

use crate::{
    documents::{Kind, VersionNumber},
    goals::Goal,
    issues::{Planned, current_covers},
    keys::Key as _,
};

/// A part that a person names, which the issue may not have.
pub(crate) struct NamedPart(CommentPart);

impl NamedPart {
    pub(super) fn parse(part: CommentPart) -> Result<Self, InvalidQuote> {
        match &part {
            CommentPart::Cover { .. } | CommentPart::MapChange { .. } => {}
            CommentPart::Passage { quote, .. } => check(quote)?,
        }
        Ok(Self(part))
    }

    pub(super) const fn part(&self) -> &CommentPart {
        &self.0
    }
}

/// Words that a person read in a document, which the document may not have.
pub(super) struct NamedWords {
    pub(super) version: VersionNumber,
    field: DocumentField,
    quote: TextQuote,
}

impl NamedWords {
    pub(super) fn parse(
        version: i32,
        field: DocumentField,
        quote: TextQuote,
    ) -> Result<Self, InvalidQuote> {
        check(&quote)?;
        Ok(Self {
            version: VersionNumber::new(version),
            field,
            quote,
        })
    }

    /// None when this kind of document has no such text.
    pub(super) fn of(&self, document: DocumentId, kind: Kind) -> Option<CommentPart> {
        has(kind, self.field).then(|| CommentPart::Passage {
            source: PassageSource::Document {
                document: document.uuid(),
                version: self.version.get(),
                field: self.field,
            },
            quote: self.quote.clone(),
        })
    }
}

fn check(quote: &TextQuote) -> Result<(), InvalidQuote> {
    Quote {
        exact: &quote.exact,
        prefix: &quote.prefix,
        suffix: &quote.suffix,
    }
    .check()
}

const fn has(kind: Kind, field: DocumentField) -> bool {
    match (kind, field) {
        (Kind::Goal, DocumentField::Why | DocumentField::Interface)
        | (Kind::Description, DocumentField::Text) => true,
        (Kind::Goal, DocumentField::Text)
        | (Kind::Description, DocumentField::Why | DocumentField::Interface) => false,
    }
}

/// None for the words of a document without its kind. The field alone does not say who may
/// read them.
pub(super) const fn part(about: &CommentPart, kind: Option<Kind>) -> Option<Part> {
    Some(match about {
        CommentPart::Cover { .. } => Part::Cover,
        CommentPart::MapChange { .. } => Part::MapChange,
        CommentPart::Passage { source, .. } => Part::Passage(match (source, kind) {
            (PassageSource::Run { .. }, _) => Source::Run,
            (PassageSource::Question { .. }, _) => Source::Question,
            (PassageSource::Document { .. }, Some(Kind::Goal)) => Source::Goal,
            (PassageSource::Document { .. }, Some(Kind::Description)) => Source::Description,
            (PassageSource::Document { .. }, None) => return None,
        }),
    })
}

/// The parts that an issue has now.
pub(crate) struct Parts {
    covers: Vec<Covered>,
    map: Vec<MapDifference>,
    /// Those that a person can quote.
    runs: Vec<Uuid>,
    /// Those that its runs asked.
    questions: Vec<Uuid>,
    /// Those that an agent reads with the issue, and in which version.
    documents: Vec<(Uuid, i32)>,
}

impl Parts {
    /// What its change has to do.
    pub(crate) fn of_change(
        planned: &Planned,
        goal: Option<&Goal>,
        runs: &[Run],
        questions: &[DecisionId],
    ) -> Self {
        Self {
            covers: current_covers(&planned.covers, goal),
            map: planned.map_change.as_deref().cloned().unwrap_or_default(),
            runs: runs
                .iter()
                .filter(|run| run.can_be_quoted())
                .map(|run| run.id.uuid())
                .collect(),
            questions: questions.iter().map(|question| question.uuid()).collect(),
            documents: Vec::new(),
        }
    }

    /// Also every criterion of its goal, because a plan can still pick it.
    pub(crate) fn of_issue(
        planned: &Planned,
        goal: Option<&Goal>,
        runs: &[Run],
        questions: &[DecisionId],
    ) -> Self {
        let mut parts = Self::of_change(planned, goal, runs, questions);
        let criteria = goal.iter().flat_map(|goal| &goal.text.criteria);
        parts.covers.extend(criteria.map(|one| Covered::Criterion {
            id: one.id.clone(),
            revision: one.revision,
        }));
        parts
    }

    pub(crate) fn and_documents(
        mut self,
        documents: impl IntoIterator<Item = (DocumentId, VersionNumber)>,
    ) -> Self {
        let documents = documents.into_iter();
        self.documents
            .extend(documents.map(|(document, version)| (document.uuid(), version.get())));
        self
    }

    pub(crate) fn has(&self, part: &CommentPart) -> bool {
        match part {
            CommentPart::Cover { cover } => self.covers.contains(cover),
            CommentPart::MapChange { difference } => self.map.contains(difference),
            CommentPart::Passage {
                source: PassageSource::Run { run },
                ..
            } => self.runs.contains(run),
            CommentPart::Passage {
                source: PassageSource::Question { decision },
                ..
            } => self.questions.contains(decision),
            CommentPart::Passage {
                source:
                    PassageSource::Document {
                        document, version, ..
                    },
                ..
            } => self.documents.contains(&(*document, *version)),
        }
    }

    /// The same criterion, promise or document with other words.
    pub(crate) fn has_another_version(&self, part: &CommentPart) -> bool {
        match part {
            CommentPart::Cover { cover } => {
                !self.covers.contains(cover) && self.covers.iter().any(|one| is_same(one, cover))
            }
            CommentPart::Passage {
                source: PassageSource::Document { document, .. },
                ..
            } => !self.has(part) && self.documents.iter().any(|(one, _)| one == document),
            CommentPart::MapChange { .. }
            | CommentPart::Passage {
                source: PassageSource::Run { .. } | PassageSource::Question { .. },
                ..
            } => false,
        }
    }
}

fn is_same(one: &Covered, other: &Covered) -> bool {
    match (one, other) {
        (Covered::Criterion { id: one, .. }, Covered::Criterion { id: other, .. })
        | (Covered::Promise { id: one, .. }, Covered::Promise { id: other, .. }) => one == other,
        (Covered::Criterion { .. }, Covered::Promise { .. })
        | (Covered::Promise { .. }, Covered::Criterion { .. }) => false,
    }
}

pub(crate) const fn is_criterion(part: &CommentPart) -> bool {
    match part {
        CommentPart::Cover {
            cover: Covered::Criterion { .. },
        } => true,
        CommentPart::Cover {
            cover: Covered::Promise { .. },
        }
        | CommentPart::MapChange { .. }
        | CommentPart::Passage { .. } => false,
    }
}
