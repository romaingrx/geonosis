//! Reads the settings of the products from a folder, `<product>/product.toml`.

use std::{
    fs, io,
    path::{Path, PathBuf},
};

use api::checks::FilePath;
use kernel::{
    products::ProductName,
    repos::{InvalidRepo, Repo},
};
use serde::Deserialize;
use sqlx::PgPool;
use thiserror::Error;
use toml::de;

use super::{Agent, Agents, Product, Products, Program};
use crate::people::{self, EnrollError, InvalidLogin, Login, System};

const FILE: &str = "product.toml";

#[derive(Debug, Error)]
#[error("{}: {mistake}", path.display())]
pub struct SettingsError {
    path: PathBuf,
    #[source]
    mistake: Mistake,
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
}

/// The settings as they are written, before core looks for the owners.
#[derive(Debug)]
pub struct Settings(Vec<Written>);

#[derive(Debug)]
struct Written {
    path: PathBuf,
    name: ProductName,
    file: File,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct File {
    owner: OwnerName,
    repos: Vec<RepoName>,
    checks_repo: RepoName,
    image: Text,
    program: ProgramTable,
    live_address: Option<Text>,
    agents: AgentsTable,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct ProgramTable {
    build: Text,
    path: FilePath,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct AgentsTable {
    planner: AgentTable,
    checker: AgentTable,
    builder: AgentTable,
    reviewer: AgentTable,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct AgentTable {
    harness: Harness,
    provider: Provider,
    model: Text,
    effort: Option<Text>,
}

/// Those that `geo` can start.
#[derive(Clone, Copy, Debug, Deserialize)]
enum Harness {
    #[serde(rename = "claude-code")]
    ClaudeCode,
}

/// Those that the gateway has a key for.
#[derive(Clone, Copy, Debug, Deserialize)]
enum Provider {
    #[serde(rename = "anthropic")]
    Anthropic,
}

#[derive(Debug, Deserialize)]
#[serde(try_from = "String")]
struct RepoName(Repo);

#[derive(Debug, Deserialize)]
#[serde(try_from = "String")]
struct OwnerName(Login);

#[derive(Debug, Deserialize)]
#[serde(try_from = "String")]
struct Text(String);

#[derive(Clone, Copy, Debug, Error)]
#[error("this text is empty")]
struct EmptyText;

impl TryFrom<String> for RepoName {
    type Error = InvalidRepo;

    fn try_from(text: String) -> Result<Self, InvalidRepo> {
        Repo::parse(&text).map(Self)
    }
}

impl TryFrom<String> for OwnerName {
    type Error = InvalidLogin;

    fn try_from(text: String) -> Result<Self, InvalidLogin> {
        Login::parse(&text).map(Self)
    }
}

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

impl Settings {
    /// # Errors
    ///
    /// Returns an error that names the file and its first mistake.
    pub fn read(folder: &Path) -> Result<Self, SettingsError> {
        let mut found = Vec::new();
        for path in folders(folder)? {
            found.push(read_product(&path)?);
        }
        if found.is_empty() {
            return Err(wrong(folder, Mistake::Empty));
        }
        for product in &found {
            for repo in &product.file.repos {
                // GitHub does not tell capital letters from small ones.
                let is_same = |other: &Written| {
                    let checks = other.file.checks_repo.0.as_str();
                    checks.eq_ignore_ascii_case(repo.0.as_str())
                };
                if found.iter().any(is_same) {
                    let mistake = Mistake::OpenChecks(repo.0.clone());
                    return Err(wrong(&product.path, mistake));
                }
            }
        }
        Ok(Self(found))
    }

    pub fn repos(&self) -> impl Iterator<Item = &Repo> {
        let files = self.0.iter().map(|product| &product.file);
        files
            .flat_map(|file| file.repos.iter().chain([&file.checks_repo]))
            .map(|repo| &repo.0)
    }

    /// # Errors
    ///
    /// Returns an error when an owner is not a person that core knows, when they have no account
    /// on the code host, or when the database fails.
    pub async fn with_owners(
        self,
        pool: &PgPool,
        code_host: System,
    ) -> Result<Products, SettingsError> {
        let mut products = Vec::new();
        for Written { path, name, file } in self.0 {
            let login = file.owner.0;
            let owner = people::find(pool, &login)
                .await
                .map_err(|error| wrong(&path, error))?
                .ok_or_else(|| wrong(&path, Mistake::UnknownOwner(login.as_str().to_owned())))?;
            // Their commits need it.
            people::account(pool, owner, code_host)
                .await
                .map_err(|error| wrong(&path, EnrollError::from(error)))?
                .ok_or_else(|| wrong(&path, Mistake::NoAccount(login.as_str().to_owned())))?;
            products.push(Product {
                name,
                owner,
                repos: file.repos.into_iter().map(|repo| repo.0).collect(),
                checks_repo: file.checks_repo.0,
                image: file.image.0,
                program: file.program.into(),
                agents: file.agents.into(),
                live_address: file.live_address.map(|address| address.0),
            });
        }
        Ok(products.into_iter().collect())
    }
}

fn wrong(path: &Path, mistake: impl Into<Mistake>) -> SettingsError {
    SettingsError {
        path: path.to_owned(),
        mistake: mistake.into(),
    }
}

/// Leaves out what git and its host keep there, such as `.git`.
fn folders(folder: &Path) -> Result<Vec<PathBuf>, SettingsError> {
    let mut found = Vec::new();
    let unreadable = |error| wrong(folder, error);
    for entry in fs::read_dir(folder).map_err(unreadable)? {
        let path = entry.map_err(unreadable)?.path();
        let is_hidden = path
            .file_name()
            .is_some_and(|name| name.as_encoded_bytes().starts_with(b"."));
        if is_hidden {
            continue;
        }
        let metadata = fs::metadata(&path).map_err(|error| wrong(&path, error))?;
        if metadata.is_dir() {
            found.push(path);
        }
    }
    found.sort();
    Ok(found)
}

fn read_product(folder: &Path) -> Result<Written, SettingsError> {
    let name = folder
        .file_name()
        .and_then(|name| ProductName::parse(name.to_str()?).ok())
        .ok_or_else(|| wrong(folder, Mistake::Name))?;
    let path = folder.join(FILE);
    let text = fs::read_to_string(&path).map_err(|error| wrong(&path, error))?;
    let file: File = toml::from_str(&text).map_err(|error| wrong(&path, error))?;
    if file.repos.is_empty() {
        return Err(wrong(&path, Mistake::NoRepo));
    }
    Ok(Written { path, name, file })
}

impl From<ProgramTable> for Program {
    fn from(table: ProgramTable) -> Self {
        Self {
            build: table.build.0,
            path: table.path,
        }
    }
}

impl From<AgentsTable> for Agents {
    fn from(table: AgentsTable) -> Self {
        Self {
            planner: table.planner.into(),
            checker: table.checker.into(),
            builder: table.builder.into(),
            reviewer: table.reviewer.into(),
        }
    }
}

impl From<AgentTable> for Agent {
    fn from(table: AgentTable) -> Self {
        let harness = match table.harness {
            Harness::ClaudeCode => "claude-code",
        };
        let provider = match table.provider {
            Provider::Anthropic => "anthropic",
        };
        Self {
            harness: harness.to_owned(),
            provider: provider.to_owned(),
            model: table.model.0,
            effort: table.effort.map(|effort| effort.0),
        }
    }
}
