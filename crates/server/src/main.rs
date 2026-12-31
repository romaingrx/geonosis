use std::{
    env::{self, VarError},
    fs,
    io::{self, Write as _},
    path::{Path, PathBuf},
    process::ExitCode,
    sync::Arc,
};

use clap::{Parser, Subcommand};
use kernel::products::ProductName;
use kube::{
    Client, Config,
    config::{KubeConfigOptions, Kubeconfig, KubeconfigError},
};
use server::{
    ForPods, Listeners,
    database::{self, OpenError},
    kubernetes::KubernetesTokens,
    maps::{self, Map, MapError, PAGE, Tree},
    people::{self, EnrollError, InvalidLogin, Login},
    products::Products,
    saved_maps::{self, SaveError},
};
use thiserror::Error;
use tokio::net::TcpListener;

const PODS_LISTEN: &str = "GEONOSIS_PODS_LISTEN";
const KUBECONFIG: &str = "GEONOSIS_KUBECONFIG";

#[derive(Parser)]
#[command(about = "The Geonosis server")]
struct Cli {
    #[command(subcommand)]
    command: Command,
}

#[derive(Subcommand)]
enum Command {
    /// Migrate the database, then answer requests
    Serve,
    /// Print the `OpenAPI` document of the API
    Openapi,
    /// Keep the map of a product and its code the same
    #[command(subcommand)]
    Map(MapCommand),
}

/// Each one reads the repo in the current folder, from its root.
#[derive(Subcommand)]
enum MapCommand {
    /// Fail when the code does not follow the map, or when the drawing is old
    Check {
        /// A file with one test that runs on each line, as the promises name them
        #[arg(long)]
        tests: PathBuf,
    },
    /// Draw the map again
    Write,
    /// Print what changed on the map between two commits as JSON
    Diff { before: String, after: String },
    /// Migrate the database, then save the map of the current commit for the web page, in the database of `DATABASE_URL`
    Save { product: ProductName },
}

#[derive(Debug, Error)]
enum CommandError {
    #[error("set {name}, for example to {example}")]
    MissingSetting {
        name: &'static str,
        example: &'static str,
    },
    #[error("{0} is not UTF-8 text")]
    UnreadableSetting(&'static str),
    #[error(transparent)]
    Database(#[from] OpenError),
    #[error("GEONOSIS_PERSON is wrong: {0}")]
    Login(#[from] InvalidLogin),
    #[error("cannot save the person of GEONOSIS_PERSON: {0}")]
    Person(#[from] EnrollError),
    #[error("cannot listen on {address}, the value of {name}: {cause}")]
    Listen {
        name: &'static str,
        address: String,
        #[source]
        cause: io::Error,
    },
    #[error("GEONOSIS_KUBECONFIG is wrong: {0}")]
    Kubeconfig(#[source] KubeconfigError),
    #[error("the file of GEONOSIS_KUBECONFIG is not a kubeconfig")]
    UnreadableKubeconfig,
    #[error("cannot make calls to the cluster of GEONOSIS_KUBECONFIG: {0}")]
    Cluster(#[source] kube::Error),
    #[error("cannot serve: {0}")]
    Serve(io::Error),
    #[error("cannot build the OpenAPI document: {0}")]
    Openapi(#[from] serde_json::Error),
    #[error("cannot write JSON: {0}")]
    Json(#[source] serde_json::Error),
    #[error("cannot print: {0}")]
    Print(io::Error),
    #[error(transparent)]
    Map(#[from] MapError),
    #[error(transparent)]
    SaveMap(#[from] SaveError),
    #[error("{}: {source}", path.display())]
    File { path: PathBuf, source: io::Error },
    #[error("{PAGE} is old, run `geonosis map write`")]
    OldDrawing,
}

impl From<KubeconfigError> for CommandError {
    fn from(error: KubeconfigError) -> Self {
        // Its message quotes the file, which holds a token.
        if matches!(error, KubeconfigError::Parse(_)) {
            return Self::UnreadableKubeconfig;
        }
        Self::Kubeconfig(error)
    }
}

#[tokio::main]
#[expect(
    clippy::print_stderr,
    reason = "the program stops before it can report the error elsewhere"
)]
async fn main() -> ExitCode {
    let result = match Cli::parse().command {
        Command::Serve => serve().await,
        Command::Openapi => print_openapi(),
        Command::Map(command) => map(command).await,
    };
    match result {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            eprintln!("{error}");
            ExitCode::FAILURE
        }
    }
}

async fn serve() -> Result<(), CommandError> {
    let listeners = Listeners {
        people: listen("GEONOSIS_LISTEN", "127.0.0.1:4000").await?,
        pods: for_pods().await?,
    };
    let login = Login::parse(&setting("GEONOSIS_PERSON", "your GitHub login")?)?;
    let database = setting("DATABASE_URL", "postgres://localhost/geonosis")?;

    let pool = database::open(&database).await?;
    let person = people::enroll(&pool, &login).await?;
    people::make_admin(&pool, person).await?;
    server::serve(listeners, pool, person)
        .await
        .map_err(CommandError::Serve)
}

/// None when neither setting is there. One without the other is a mistake.
async fn for_pods() -> Result<Option<ForPods>, CommandError> {
    if env::var_os(PODS_LISTEN).is_none() && env::var_os(KUBECONFIG).is_none() {
        return Ok(None);
    }
    let listener = listen(PODS_LISTEN, "10.42.0.1:4001").await?;
    let kubeconfig = Kubeconfig::read_from(setting(KUBECONFIG, "/etc/geonosis/kubeconfig")?)?;
    let options = KubeConfigOptions::default();
    let mut config = Config::from_custom_kubeconfig(kubeconfig, &options).await?;
    // The tokens of the pods never leave the machine.
    config.proxy_url = None;
    let client = Client::try_from(config).map_err(CommandError::Cluster)?;
    Ok(Some(ForPods {
        listener,
        tokens: Arc::new(KubernetesTokens::new(client)),
        // Core cannot read the settings of a product from git yet.
        products: Products::default(),
    }))
}

async fn listen(name: &'static str, example: &'static str) -> Result<TcpListener, CommandError> {
    let address = setting(name, example)?;
    TcpListener::bind(&address)
        .await
        .map_err(|cause| CommandError::Listen {
            name,
            address,
            cause,
        })
}

async fn map(command: MapCommand) -> Result<(), CommandError> {
    let root = Path::new(".");
    match command {
        MapCommand::Check { tests } => {
            let list = fs::read_to_string(&tests).map_err(|source| CommandError::File {
                path: tests,
                source,
            })?;
            let tree = Tree::of_folder(root)?;
            let map = maps::check(&tree, &list.lines().map(str::to_owned).collect())?;
            if tree.text(PAGE)? != Some(maps::page(&map)) {
                return Err(CommandError::OldDrawing);
            }
            writeln!(io::stdout(), "map ok").map_err(CommandError::Print)
        }
        MapCommand::Write => {
            let page = maps::page(&Map::read(&Tree::of_folder(root)?)?);
            fs::write(PAGE, page).map_err(|source| CommandError::File {
                path: PAGE.into(),
                source,
            })
        }
        MapCommand::Diff { before, after } => {
            let before = Tree::of_commit(root, &before)?;
            let after = Tree::of_commit(root, &after)?;
            let differences = serde_json::to_string_pretty(&maps::differences(&before, &after)?);
            writeln!(io::stdout(), "{}", differences.map_err(CommandError::Json)?)
                .map_err(CommandError::Print)
        }
        MapCommand::Save { product } => {
            let commit = Tree::head(root)?;
            let map = maps::true_map(&Tree::of_commit(root, commit.as_str())?)?;
            let database = setting("DATABASE_URL", "postgres://localhost/geonosis")?;
            let pool = database::open(&database).await?;
            Ok(saved_maps::save(&pool, &product, &commit, &map).await?)
        }
    }
}

fn print_openapi() -> Result<(), CommandError> {
    writeln!(io::stdout(), "{}", server::openapi()?).map_err(CommandError::Print)
}

fn setting(name: &'static str, example: &'static str) -> Result<String, CommandError> {
    env::var(name).map_err(|error| match error {
        VarError::NotPresent => CommandError::MissingSetting { name, example },
        // The value may be a secret.
        VarError::NotUnicode(_) => CommandError::UnreadableSetting(name),
    })
}
