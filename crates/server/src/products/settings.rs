//! Reads how each product is set up from the files of one folder.

use std::{
    collections::BTreeMap,
    fs, io,
    path::{Path, PathBuf},
    sync::Arc,
};

use api::{checks::FilePath, runs::Role as WireRole};
use kernel::{products::ProductName, repos::Repo, runs::Role};
use serde::{Deserialize, de::DeserializeOwned};
use sqlx::PgPool;
use thiserror::Error;
use toml::de;

use super::{Product, Products};
use crate::{
    conversations::Harness,
    documents::Version,
    people::{self, EnrollError, Login, System},
    setups::{self, Agent, Agents, NamedAgent, OwnerName, Program, RepoName, Setup},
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
    #[error("`repos` is empty")]
    NoRepo,
    #[error("`{}` holds hidden checks, so it cannot be one of the `repos` of a product", .0.as_str())]
    OpenChecks(Repo),
    #[error("core does not know the owner `{0}`")]
    UnknownOwner(String),
    #[error("core does not know the account of the owner `{0}`. Start it once for this person")]
    NoAccount(String),
    #[error("cannot look for the owner: {0}")]
    Owner(#[from] EnrollError),
    #[error("cannot read or save its versions: {0}")]
    Versions(#[from] sqlx::Error),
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
    #[error("no product uses this file, which has a mistake. {0}")]
    Unused(SettingsError),
}

/// What the files say, before core looks at the database.
#[derive(Debug)]
pub struct Factory {
    products: Vec<Found>,
    unused: Vec<SettingsError>,
}

#[derive(Debug)]
struct Found {
    /// Its file.
    path: PathBuf,
    name: ProductName,
    setup: Result<Setup, SettingsError>,
}

/// How core sets up each product. Nothing of it is saved yet.
#[derive(Debug)]
pub struct Chosen {
    products: Vec<ChosenProduct>,
    ignored: Vec<Ignored>,
}

#[derive(Debug)]
struct ChosenProduct {
    path: PathBuf,
    name: ProductName,
    setup: Setup,
    is_saved: bool,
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
    checks_repo: RepoName,
    image: Text,
    program: ProgramTable,
    live_address: Option<Text>,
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
    build: Text,
    path: FilePath,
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
    checker: Text,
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
            let metadata = fs::metadata(&path).map_err(|error| wrong(&path, error))?;
            if !metadata.is_dir() {
                continue;
            }
            let name = path
                .file_name()
                .and_then(|name| ProductName::parse(name.to_str()?).ok())
                .ok_or_else(|| wrong(&path, Mistake::Name))?;
            let path = path.join("product.toml");
            let setup = setup(&path, &workflows, &agents);
            products.push(Found { path, name, setup });
        }
        if products.is_empty() {
            return Err(wrong(&folder, Mistake::Empty));
        }
        let is_unused = |mistake: &&SettingsError| {
            let stops = |product: &Found| {
                let found = product.setup.as_ref().err();
                found.is_some_and(|found| found.path == mistake.path)
            };
            !products.iter().any(stops)
        };
        let shared = agents.mistakes().chain(workflows.mistakes());
        let unused = shared.filter(is_unused).cloned().collect();
        Ok(Self { products, unused })
    }

    /// A product with a mistake goes on with its last version. `starting` is the person who
    /// starts core, whose account is saved later.
    ///
    /// # Errors
    ///
    /// Returns an error when a product with a mistake has no version, or when the database
    /// fails.
    pub async fn choose(
        self,
        pool: &PgPool,
        starting: &Login,
        code_host: System,
    ) -> Result<Chosen, SettingsError> {
        let mut chosen = Chosen {
            products: Vec::new(),
            ignored: self.unused.into_iter().map(Ignored::Unused).collect(),
        };
        for Found { path, name, setup } in self.products {
            let setup = match setup {
                Ok(setup) => {
                    let owner = &setup.settings.owner.0;
                    let mistake = owner_mistake(pool, owner, starting, code_host).await;
                    match mistake.map_err(|error| wrong(&path, error))? {
                        Some(mistake) => Err(wrong(&path, mistake)),
                        None => Ok(setup),
                    }
                }
                Err(mistake) => Err(mistake),
            };
            let (setup, is_saved) = match setup {
                Ok(setup) => (setup, false),
                Err(mistake) => (chosen.last(pool, &name, mistake).await?, true),
            };
            chosen.products.push(ChosenProduct {
                path,
                name,
                setup,
                is_saved,
            });
        }
        while let Some((mut product, repo)) = chosen.take_open_checks() {
            let mistake = wrong(&product.path, Mistake::OpenChecks(repo));
            if product.is_saved {
                return Err(mistake);
            }
            product.setup = chosen.last(pool, &product.name, mistake).await?;
            product.is_saved = true;
            chosen.products.push(product);
        }
        Ok(chosen)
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
        products.flat_map(|product| product.setup.settings.every_repo())
    }

    async fn last(
        &mut self,
        pool: &PgPool,
        product: &ProductName,
        mistake: SettingsError,
    ) -> Result<Setup, SettingsError> {
        let last = setups::newest(pool, product).await;
        let Some(Version { number, content }) =
            last.map_err(|error| wrong(&mistake.path, error))?
        else {
            return Err(mistake);
        };
        self.ignored.push(Ignored::FellBack {
            product: product.clone(),
            version: number.get(),
            mistake,
        });
        Ok(content)
    }

    /// Takes out a product that builds in the hidden checks of one, or else the one whose
    /// checks they are, when only its files can have changed.
    fn take_open_checks(&mut self) -> Option<(ChosenProduct, Repo)> {
        // GitHub does not tell capital letters from small ones.
        let is_same = |one: &Repo, other: &Repo| one.as_str().eq_ignore_ascii_case(other.as_str());
        let products = &self.products;
        let (builds, holds, repo) = products.iter().enumerate().find_map(|(builds, product)| {
            product.setup.settings.repos.iter().find_map(|repo| {
                let holds = products
                    .iter()
                    .position(|one| is_same(&one.setup.settings.checks_repo.0, &repo.0))?;
                Some((builds, holds, repo.0.clone()))
            })
        })?;
        let is_saved = products.get(builds).is_some_and(|product| product.is_saved);
        let taken = self.products.remove(if is_saved { holds } else { builds });
        Some((taken, repo))
    }

    /// Saves what is new as the next version of its product.
    ///
    /// # Errors
    ///
    /// Returns an error when core does not know an owner, or when the database fails.
    pub async fn save(self, pool: &PgPool) -> Result<Products, SettingsError> {
        let mut products = Vec::new();
        for ChosenProduct {
            path, name, setup, ..
        } in self.products
        {
            let owner = &setup.settings.owner.0;
            let owner = people::find(pool, owner)
                .await
                .map_err(|error| wrong(&path, error))?
                .ok_or_else(|| wrong(&path, Mistake::UnknownOwner(owner.as_str().to_owned())))?;
            setups::save(pool, &name, &setup)
                .await
                .map_err(|error| wrong(&path, error))?;
            let settings = setup.settings;
            products.push(Product {
                name,
                owner,
                repos: settings.repos.into_iter().map(|repo| repo.0).collect(),
                checks_repo: settings.checks_repo.0,
                image: settings.image,
                program: settings.program,
                live_address: settings.live_address,
            });
        }
        products.sort_by(|one, other| one.name.cmp(&other.name));
        Ok(products.into_iter().collect())
    }
}

/// Their commits need an account on the code host.
async fn owner_mistake(
    pool: &PgPool,
    owner: &Login,
    starting: &Login,
    code_host: System,
) -> Result<Option<Mistake>, EnrollError> {
    if owner.as_str().eq_ignore_ascii_case(starting.as_str()) {
        return Ok(None);
    }
    let name = || owner.as_str().to_owned();
    let Some(person) = people::find(pool, owner).await? else {
        return Ok(Some(Mistake::UnknownOwner(name())));
    };
    let account = people::account(pool, person, code_host).await?;
    Ok(account.is_none().then(|| Mistake::NoAccount(name())))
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
    workflows: &Shared<WorkflowFile>,
    agents: &Shared<AgentFile>,
) -> Result<Setup, SettingsError> {
    let file: ProductFile = read_toml(path)?;
    if file.repos.is_empty() {
        return Err(wrong(path, Mistake::NoRepo));
    }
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
    Ok(Setup {
        agents: Agents {
            planner: agent(Role::Planner, &replaced.planner, &workflow.planner)?,
            checker: agent(Role::Checker, &replaced.checker, &workflow.checker)?,
            builder: agent(Role::Builder, &replaced.builder, &workflow.builder)?,
            reviewer: agent(Role::Reviewer, &replaced.reviewer, &workflow.reviewer)?,
        },
        workflow: name,
        settings: setups::Settings {
            owner: file.owner,
            repos: file.repos,
            checks_repo: file.checks_repo,
            image: file.image.0,
            program: Program {
                build: file.program.build.0,
                path: file.program.path,
            },
            live_address: file.live_address.map(|address| address.0),
        },
    })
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
