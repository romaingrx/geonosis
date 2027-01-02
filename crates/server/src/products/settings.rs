//! Reads how each product is set up from the files of one folder.

use std::{
    collections::BTreeMap,
    fs, io,
    path::{Path, PathBuf},
    sync::Arc,
};

use api::{checks::FilePath, runs::Role as WireRole};
use kernel::{ids::PersonId, products::ProductName, repos::Repo, runs::Role};
use serde::{Deserialize, de::DeserializeOwned};
use sqlx::PgPool;
use thiserror::Error;
use toml::{Value, de};

use super::{Product, Products};
use crate::{
    conversations::Harness,
    documents::Version,
    people::{EnrollError, Login, System},
    setups::{
        self, Agent, Agents, HiddenChecks, InvalidProof, InvalidSetup, NamedAgent, Owner,
        OwnerName, Program, Proof, ProofKind, RepoName, SavedProof, SavedSetup, Setup,
    },
    wire::run_role,
};

#[derive(Clone, Debug, Error)]
#[error("{}: {mistake}", path.display())]
pub struct SettingsError {
    path: PathBuf,
    #[source]
    mistake: Arc<Mistake>,
}

#[derive(Debug, Error)]
enum Mistake {
    #[error("cannot read it: {0}")]
    Unreadable(#[from] io::Error),
    #[error("it holds no product")]
    Empty,
    #[error("its name is not the name of a product")]
    Name,
    #[error(transparent)]
    Toml(#[from] de::Error),
    #[error("there is no workflow `{0}`")]
    NoWorkflow(String),
    #[error("there is no agent `{0}`")]
    NoAgent(String),
    #[error("the agent `{name}` is a {is}, so it cannot be the {wanted}")]
    OtherRole {
        name: String,
        is: &'static str,
        wanted: &'static str,
    },
    #[error("`proof` is wrong: {0}")]
    ProofKind(de::Error),
    #[error(transparent)]
    Proof(#[from] InvalidProof),
    #[error("issues started with hidden checks. Start core once with the old settings first")]
    OlderIssues,
    #[error(transparent)]
    Invalid(#[from] InvalidSetup),
    #[error("cannot look for the owner: {0}")]
    Owner(#[from] EnrollError),
    #[error("cannot read or save its versions: {0}")]
    Versions(#[from] sqlx::Error),
}

impl SettingsError {
    fn is_about_proof(&self) -> bool {
        matches!(
            *self.mistake,
            Mistake::ProofKind(_) | Mistake::Proof(_) | Mistake::OlderIssues
        )
    }
}

/// A mistake that core works without.
#[derive(Debug, Error)]
pub enum Ignored {
    #[error("core goes on with the version {version} of `{product}`, because of {mistake}")]
    FellBack {
        product: ProductName,
        version: i32,
        #[source]
        mistake: SettingsError,
    },
    #[error("one more mistake: {0}")]
    Other(SettingsError),
}

/// What the files say, before core looks at the database.
#[derive(Debug)]
pub struct Factory {
    folder: PathBuf,
    products: Vec<Found>,
    /// In a file that several products can share. No product has it as its first mistake.
    others: Vec<SettingsError>,
}

#[derive(Debug)]
struct Found {
    /// Its file.
    path: PathBuf,
    name: ProductName,
    /// Where it wants its hidden checks, also when its setup has a mistake.
    checks_repo: Option<Repo>,
    /// What it says about its proof, also then. None when nobody can read it.
    proof: Option<ProofKind>,
    setup: Result<Setup, SettingsError>,
}

/// How core sets up each product. Nothing of it is saved yet.
#[derive(Debug)]
pub struct Chosen {
    products: Vec<ChosenProduct>,
    /// Repos with hidden checks that open issues still use.
    left: Vec<Repo>,
    ignored: Vec<Ignored>,
}

#[derive(Debug)]
struct ChosenProduct {
    path: PathBuf,
    name: ProductName,
    setup: Setup,
    /// Those of the setup, or what an open issue started with.
    hidden_checks: Option<HiddenChecks>,
    owner: Owner,
    /// It is a saved version, in place of files with a mistake.
    is_fallback: bool,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct ProductFile {
    workflow: Text,
    /// The agents that replace those of the workflow.
    #[serde(default)]
    agents: ReplacedAgents,
    owner: OwnerName,
    repos: Vec<RepoName>,
    /// Read later, so that an unknown one counts as a mistake about the proof.
    proof: Option<Value>,
    checks_repo: Option<RepoName>,
    image: Text,
    program: Option<ProgramTable>,
    live_address: Option<Text>,
}

impl ProductFile {
    fn proof(&self) -> Result<ProofKind, de::Error> {
        let proof = self.proof.clone().map(Value::try_into).transpose()?;
        Ok(proof.unwrap_or_default())
    }
}

#[derive(Debug, Default, Deserialize)]
#[serde(deny_unknown_fields)]
struct ReplacedAgents {
    planner: Option<Text>,
    checker: Option<Text>,
    builder: Option<Text>,
    reviewer: Option<Text>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct ProgramTable {
    build: Option<Text>,
    path: Option<FilePath>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct WorkflowFile {
    agents: WorkflowAgents,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct WorkflowAgents {
    planner: Text,
    checker: Option<Text>,
    builder: Text,
    reviewer: Text,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct AgentFile {
    role: WireRole,
    harness: Harness,
    provider: Provider,
    model: Text,
    effort: Option<Text>,
}

/// Those that the gateway has a key for.
#[derive(Clone, Copy, Debug, Deserialize)]
enum Provider {
    #[serde(rename = "anthropic")]
    Anthropic,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(try_from = "String")]
struct Text(String);

#[derive(Clone, Copy, Debug, Error)]
#[error("this text is empty")]
struct EmptyText;

impl TryFrom<String> for Text {
    type Error = EmptyText;

    fn try_from(text: String) -> Result<Self, EmptyText> {
        if text.trim().is_empty() {
            Err(EmptyText)
        } else {
            Ok(Self(text))
        }
    }
}

/// The files of one kind that several products can share, by name.
#[derive(Debug)]
struct Shared<T>(BTreeMap<String, SharedFile<T>>);

#[derive(Debug)]
struct SharedFile<T> {
    path: PathBuf,
    content: Result<T, SettingsError>,
}

impl<T: DeserializeOwned> Shared<T> {
    /// Without the folder there is no such file, and whoever names one has the mistake.
    fn read(folder: &Path) -> Result<Self, SettingsError> {
        if !folder.exists() {
            return Ok(Self(BTreeMap::new()));
        }
        let is_toml = |path: &PathBuf| path.extension().is_some_and(|end| end == "toml");
        let files = entries(folder)?.into_iter().filter(is_toml);
        let named = files.filter_map(|path| {
            let name = path.file_stem()?.to_str()?.to_owned();
            let content = read_toml(&path);
            Some((name, SharedFile { path, content }))
        });
        Ok(Self(named.collect()))
    }

    fn mistakes(&self) -> impl Iterator<Item = &SettingsError> {
        self.0
            .values()
            .filter_map(|file| file.content.as_ref().err())
    }
}

impl Factory {
    /// # Errors
    ///
    /// Returns an error when the folder names no products. A mistake in a file is kept until
    /// [`Self::choose`] knows whether core can work without it.
    pub fn read(folder: &Path) -> Result<Self, SettingsError> {
        let agents = Shared::read(&folder.join("agents"))?;
        let workflows = Shared::read(&folder.join("workflows"))?;
        let folder = folder.join("products");
        let mut products = Vec::new();
        for path in entries(&folder)? {
            if path.is_file() {
                continue;
            }
            let name = path
                .file_name()
                .and_then(|name| ProductName::parse(name.to_str()?).ok())
                .ok_or_else(|| wrong(&path, Mistake::Name))?;
            let path = path.join("product.toml");
            let file = read_toml::<ProductFile>(&path);
            let checks_repo = file.as_ref().ok().and_then(|file| file.checks_repo.clone());
            let checks_repo = checks_repo.map(|repo| repo.0);
            let proof = file.as_ref().ok().and_then(|file| file.proof().ok());
            let setup = file.and_then(|file| setup(&path, file, &workflows, &agents));
            products.push(Found {
                path,
                name,
                checks_repo,
                proof,
                setup,
            });
        }
        if products.is_empty() {
            return Err(wrong(&folder, Mistake::Empty));
        }
        let is_other = |mistake: &&SettingsError| {
            let stops = |product: &Found| {
                let found = product.setup.as_ref().err();
                found.is_some_and(|found| found.path == mistake.path)
            };
            !products.iter().any(stops)
        };
        let shared = agents.mistakes().chain(workflows.mistakes());
        let others = shared.filter(is_other).cloned().collect();
        Ok(Self {
            folder,
            products,
            others,
        })
    }

    /// A product with a mistake goes on with its last version, when that is still valid and
    /// does not prove less than the file asks for.
    /// `starting` is the person who starts core, whose account is saved later.
    ///
    /// # Errors
    ///
    /// Returns an error when a product with a mistake has no valid version, or when the
    /// database fails.
    pub async fn choose(
        self,
        pool: &PgPool,
        starting: &Login,
        code_host: System,
    ) -> Result<Chosen, SettingsError> {
        let left = setups::left_checks(pool).await;
        let left = left.map_err(|error| wrong(&self.folder, error))?;
        let in_use = left.iter().map(|(_, hidden)| &hidden.checks_repo.0);
        let in_use: Vec<_> = in_use.cloned().collect();
        let wanted = self.products.iter();
        let wanted = wanted.filter_map(|one| one.checks_repo.clone());
        let wanted: Vec<_> = wanted.chain(in_use.iter().cloned()).collect();
        let mut products = Vec::new();
        let mut ignored: Vec<_> = self.others.into_iter().map(Ignored::Other).collect();
        for Found {
            path,
            name,
            proof,
            setup,
            ..
        } in self.products
        {
            let check = async |content: &Setup| {
                let checked = content.check(pool, starting, code_host).await;
                checked.map_err(|error| wrong(&path, error))
            };
            let hidden_checks = |content: &Setup| match &content.settings.proof {
                Proof::HiddenChecks(hidden) => Some(hidden.clone()),
                Proof::RepoChecks => {
                    let mut left = left.iter();
                    let own = left.find(|(product, _)| product == name.as_str());
                    own.map(|(_, hidden)| hidden.clone())
                }
            };
            let last = setups::newest(pool, &name).await;
            let last = last.map_err(|error| wrong(&path, error))?;
            let mistake = match setup {
                Ok(setup) => match check(&setup).await? {
                    Ok(owner) => {
                        let is_new = last.is_none() && setup.settings.proof == Proof::RepoChecks;
                        let has_older = setups::has_older_issues(pool, &name).await;
                        if is_new && has_older.map_err(|error| wrong(&path, error))? {
                            return Err(wrong(&path, Mistake::OlderIssues));
                        }
                        products.push(ChosenProduct {
                            hidden_checks: hidden_checks(&setup),
                            path,
                            name,
                            setup,
                            owner,
                            is_fallback: false,
                        });
                        continue;
                    }
                    Err(mistake) => wrong(&path, mistake),
                },
                Err(mistake) => mistake,
            };
            let (false, Some(last)) = (mistake.is_about_proof(), last) else {
                return Err(mistake);
            };
            let Version { number, content } = last;
            let proves_less =
                content.settings.proof == Proof::RepoChecks && proof != Some(ProofKind::RepoChecks);
            if proves_less {
                return Err(mistake);
            }
            let is_open = content.settings.check_repos(&wanted).is_err();
            let (false, Ok(owner)) = (is_open, check(&content).await?) else {
                return Err(mistake);
            };
            ignored.push(Ignored::FellBack {
                product: name.clone(),
                version: number.get(),
                mistake,
            });
            products.push(ChosenProduct {
                hidden_checks: hidden_checks(&content),
                path,
                name,
                setup: content,
                owner,
                is_fallback: true,
            });
        }
        Ok(Chosen {
            products,
            left: in_use,
            ignored,
        })
    }
}

impl Chosen {
    /// The mistakes that core works without.
    #[must_use]
    pub fn ignored(&self) -> &[Ignored] {
        &self.ignored
    }

    pub fn repos(&self) -> impl Iterator<Item = &Repo> {
        let products = self.products.iter();
        products.flat_map(|product| {
            let hidden = product
                .hidden_checks
                .iter()
                .map(|hidden| &hidden.checks_repo);
            let repos = product.setup.settings.repos.iter().chain(hidden);
            repos.map(|repo| &repo.0)
        })
    }

    /// Saves what is new as the next version of its product.
    ///
    /// # Errors
    ///
    /// Returns an error, and saves nothing, when a product builds in the hidden checks of
    /// another, or of an open issue. Nobody can tell which of the two has the mistake. Also
    /// when the database fails.
    pub async fn save(self, pool: &PgPool, starting: PersonId) -> Result<Products, SettingsError> {
        for ChosenProduct { path, setup, .. } in &self.products {
            let products = self.products.iter();
            let hidden = products.filter_map(|one| one.hidden_checks.as_ref());
            let hidden = hidden.map(|hidden| &hidden.checks_repo.0);
            let hidden = hidden.chain(&self.left);
            let checked = setup.settings.check_repos(hidden);
            checked.map_err(|mistake| wrong(path, mistake))?;
        }
        let mut products = Vec::new();
        for ChosenProduct {
            path,
            name,
            setup,
            hidden_checks,
            owner,
            is_fallback,
        } in self.products
        {
            if !is_fallback {
                let saved = setups::save(pool, &name, &setup).await;
                saved.map_err(|error| wrong(&path, error))?;
            }
            let settings = setup.settings;
            products.push(Product {
                name,
                owner: match owner {
                    Owner::Starting => starting,
                    Owner::Known(person) => person,
                },
                repos: settings.repos.into_iter().map(|repo| repo.0).collect(),
                hidden_checks,
                image: settings.image,
                live_address: settings.live_address,
            });
        }
        Ok(products.into_iter().collect())
    }
}

fn wrong(path: &Path, mistake: impl Into<Mistake>) -> SettingsError {
    SettingsError {
        path: path.to_owned(),
        mistake: Arc::new(mistake.into()),
    }
}

/// Leaves out what git and its host keep there, such as `.git`.
fn entries(folder: &Path) -> Result<Vec<PathBuf>, SettingsError> {
    let mut found = Vec::new();
    let unreadable = |error| wrong(folder, error);
    for entry in fs::read_dir(folder).map_err(unreadable)? {
        let path = entry.map_err(unreadable)?.path();
        let is_hidden = path
            .file_name()
            .is_some_and(|name| name.as_encoded_bytes().starts_with(b"."));
        if !is_hidden {
            found.push(path);
        }
    }
    found.sort();
    Ok(found)
}

fn read_toml<T: DeserializeOwned>(path: &Path) -> Result<T, SettingsError> {
    let text = fs::read_to_string(path).map_err(|error| wrong(path, error))?;
    toml::from_str(&text).map_err(|error| wrong(path, error))
}

fn setup(
    path: &Path,
    file: ProductFile,
    workflows: &Shared<WorkflowFile>,
    agents: &Shared<AgentFile>,
) -> Result<Setup, SettingsError> {
    let kind = file.proof();
    let program = match file.program {
        Some(ProgramTable {
            build: Some(build),
            path: Some(program),
        }) => Some(Program {
            build: build.0,
            path: program,
        }),
        Some(_) => return Err(wrong(path, InvalidProof::Partial)),
        None => None,
    };
    let proof = Proof::try_from(SavedProof {
        proof: kind.map_err(|error| wrong(path, Mistake::ProofKind(error)))?,
        checks_repo: file.checks_repo,
        program,
    });
    let proof = proof.map_err(|mistake| wrong(path, mistake))?;
    let name = file.workflow.0;
    let Some(shared) = workflows.0.get(&name) else {
        return Err(wrong(path, Mistake::NoWorkflow(name)));
    };
    let workflow = &shared.content.as_ref().map_err(Clone::clone)?.agents;
    let replaced = &file.agents;
    let agent = |role, own: &Option<Text>, usual: &Text| match own {
        Some(own) => agents.find(path, role, &own.0),
        None => agents.find(&shared.path, role, &usual.0),
    };
    let checker = workflow.checker.as_ref().or(replaced.checker.as_ref());
    let setup = Setup::try_from(SavedSetup {
        agents: Agents {
            planner: agent(Role::Planner, &replaced.planner, &workflow.planner)?,
            checker: checker
                .map(|usual| agent(Role::Checker, &replaced.checker, usual))
                .transpose()?,
            builder: agent(Role::Builder, &replaced.builder, &workflow.builder)?,
            reviewer: agent(Role::Reviewer, &replaced.reviewer, &workflow.reviewer)?,
        },
        workflow: name,
        settings: setups::Settings {
            owner: file.owner,
            repos: file.repos,
            proof,
            image: file.image.0,
            live_address: file.live_address.map(|address| address.0),
        },
    });
    setup.map_err(|mistake| wrong(path, mistake))
}

impl Shared<AgentFile> {
    /// The agent that the file at `path` names for this role.
    fn find(&self, path: &Path, role: Role, name: &str) -> Result<NamedAgent, SettingsError> {
        let named = self.0.get(name);
        let file = named.ok_or_else(|| wrong(path, Mistake::NoAgent(name.to_owned())))?;
        let file = file.content.clone()?;
        let wanted = run_role(role);
        if file.role != wanted {
            let mistake = Mistake::OtherRole {
                name: name.to_owned(),
                is: role_name(file.role),
                wanted: role_name(wanted),
            };
            return Err(wrong(path, mistake));
        }
        let provider = match file.provider {
            Provider::Anthropic => "anthropic",
        };
        Ok(NamedAgent {
            name: name.to_owned(),
            agent: Agent {
                harness: file.harness.name().to_owned(),
                provider: provider.to_owned(),
                model: file.model.0,
                effort: file.effort.map(|effort| effort.0),
            },
        })
    }
}

const fn role_name(role: WireRole) -> &'static str {
    match role {
        WireRole::Planner => "planner",
        WireRole::Checker => "checker",
        WireRole::Builder => "builder",
        WireRole::Reviewer => "reviewer",
    }
}
