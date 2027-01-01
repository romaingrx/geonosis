use api::changes as wire;
use kernel::{
    criteria::Covered,
    issues::Title,
    proofs::{CheckKind, TriedCheck, Verdict, Weakness},
    repos::Repo,
};

use super::{Quoted, Section, goal_sections, join, named};
use crate::goals::Goal;

pub(in crate::runs) struct ChecksBrief<'a> {
    pub(in crate::runs) title: Title,
    pub(in crate::runs) goal: &'a Goal,
    pub(in crate::runs) covers: &'a [wire::Covered],
    pub(in crate::runs) repos: &'a [Repo],
    pub(in crate::runs) comments: Section,
    pub(in crate::runs) weak: Option<Weak>,
    /// Why a person said that earlier checks were wrong.
    pub(in crate::runs) refusals: Vec<String>,
}

/// What the last trial found.
pub(in crate::runs) enum Weak {
    /// They could not be tried, for example because the stub does not build.
    Untried { reason: String },
    Tried {
        weaknesses: Vec<Weakness>,
        checks: Vec<TriedCheck>,
    },
}

const RULES: &str = "\
Write the hidden checks for the change below, in the repo in this folder. They decide later if somebody else built it well.

- Nobody has built the change yet, and its builder never sees your checks. So test only what is written below. Read the product to learn how to call it.
- The top of this repo needs one program, `check`. `check <name>` runs one check, in a new empty folder. The variable `PRODUCT_COMMAND` holds the command of the product. If the program is there already, add to it.
- Call the product only from a new folder that `mktemp -d` makes, such as `(cd $folder && $PRODUCT_COMMAND ...)`. It gets every file of that folder, and may change them and leave others. An empty folder inside it cannot be passed on. Only read what the product leaves: start no interpreter, `git` or other tool in that folder, because it could run a file of the product.
- Exit code 0 means passed. 1 means failed, also when the feature is missing or the product refuses the call. Any other code means that the check itself is broken, so a crash of the check must not exit with 1. When you stop waiting for the product, exit with 1. For a name that it does not know, `check` exits with 2.
- Write a new `stub.patch` at the top, for `git apply` on the product as it is now. With it, the feature is there but does nothing useful. Try it on a copy of the product.
- Each criterion and promise needs a check of the kind `new` that names it. That check fails on the product as it is now, and with the stub. A check of the kind `guard` shows that something old still works, and passes on the product as it is now.
- Earlier checks of this change are not in this repo. Write all of them again.
- Random input has a fixed seed.
- Commit everything on the current branch. What is not committed is lost.
- Nobody can answer a question. Decide yourself, and say what you decided.
";

impl ChecksBrief<'_> {
    pub(in crate::runs) fn prompt(&self) -> String {
        let mut sections = vec![("The change", self.title.as_str().to_owned())];
        sections.extend(goal_sections(self.goal));
        sections.extend([
            ("The criteria to prove", self.criteria()),
            self.comments.clone(),
            ("The product as it is now", self.repos()),
            ("Why the last checks were too weak", self.weak()),
            ("Why a person called earlier checks wrong", self.refusals()),
        ]);
        join(RULES, sections)
    }

    fn criteria(&self) -> String {
        let criteria = self.covers.iter().filter_map(|covered| match covered {
            wire::Covered::Criterion { id, .. } => self.goal.criterion(id).map(named),
            wire::Covered::Promise { id, text } => Some(format!("- The promise `{id}`: {text}")),
        });
        criteria.collect::<Vec<_>>().join("\n")
    }

    fn repos(&self) -> String {
        let repos = self
            .repos
            .iter()
            .map(|repo| format!("- `../../{}`", repo.as_str()));
        repos.collect::<Vec<_>>().join("\n")
    }

    fn weak(&self) -> String {
        self.weak.as_ref().map_or_default(|weak| match weak {
            Weak::Untried { reason } => Quoted(reason).to_string(),
            Weak::Tried { weaknesses, checks } => {
                let lines = weaknesses.iter().map(|weakness| line(weakness, checks));
                lines.collect::<Vec<_>>().join("\n")
            }
        })
    }

    fn refusals(&self) -> String {
        let refusals = self.refusals.iter();
        refusals
            .map(|reason| Quoted(reason).to_string())
            .collect::<Vec<_>>()
            .join("\n\n")
    }
}

fn line(weakness: &Weakness, checks: &[TriedCheck]) -> String {
    match weakness {
        Weakness::Unproven(Covered::Criterion { id, .. } | Covered::Promise { id, .. }) => {
            format!("- No check proves `{id}`.")
        }
        Weakness::PassesWithoutFeature(name)
        | Weakness::PassesWithStub(name)
        | Weakness::GuardFails(name)
        | Weakness::Broken(name) => verdicts(name, checks),
        Weakness::MissedMistake(name) => {
            format!("- No check failed with the mistake `{name}` in the product.")
        }
    }
}

fn verdicts(name: &str, checks: &[TriedCheck]) -> String {
    let check = checks.iter().find(|check| check.name == name);
    check.map_or_default(|check| {
        let kind = match check.kind {
            CheckKind::New => "new",
            CheckKind::Guard => "guard",
        };
        let (on_main, on_stub) = (word(check.on_main), word(check.on_stub));
        format!("- `{name}`, kind `{kind}`: {on_main} on the product, {on_stub} with the stub.")
    })
}

const fn word(verdict: Verdict) -> &'static str {
    match verdict {
        Verdict::Passed => "passed",
        Verdict::Failed => "failed",
        Verdict::Broken => "could not run",
    }
}
