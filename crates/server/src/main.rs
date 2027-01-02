use std::{
    env::{self, VarError},
    error::Error,
    fs,
    future::pending,
    io::{self, Write as _},
    net::{Ipv4Addr, SocketAddr},
    num::NonZeroU32,
    path::{Path, PathBuf},
    process::ExitCode,
    str::FromStr,
    sync::Arc,
};

use api::maps::UNTRUE_MAP;
use auth::{ClientSecret, github::GitHubSettingsError};
use clap::{Args, Parser, Subcommand};
use kernel::products::ProductName;
use kube::{
    Client, Config,
    config::{KubeConfigOptions, Kubeconfig, KubeconfigError},
};
use server::{
    ForPeople, ForPods, Listeners,
    authentication::SignIn,
    conversations::{Conversations, Limits},
    database::{self, OpenError},
    github::{
        APP_ID, AppFiles, AppFilesError, AppName, GitHub, GitHubApp, GitHubError, RegisterError,
        Registration, register,
    },
    kubernetes::{Addresses, KubernetesPods, KubernetesProductPods, KubernetesTokens, PodSize},
    maps::{self, Map, MapError, PAGE, Tree},
    people::{self, EnrollError, InvalidLogin, Login},
    products::{Chosen, Factory, Products, SettingsError},
    reconciler::{Pace, Reconciler},
    saved_maps::{self, SaveError},
};
use sqlx::PgPool;
use thiserror::Error;
use tokio::net::TcpListener;

const PEOPLE_LISTEN: &str = "GEONOSIS_LISTEN";
const CONVERSATIONS: &str = "GEONOSIS_CONVERSATIONS";
const PODS_LISTEN: &str = "GEONOSIS_PODS_LISTEN";
const KUBECONFIG: &str = "GEONOSIS_KUBECONFIG";

const FACTORY: &str = "GEONOSIS_FACTORY";
/// Where the pods reach core and the gateway.
const CORE: &str = "GEONOSIS_CORE";
const GATEWAY: &str = "GEONOSIS_GATEWAY";
const RUN_LIMIT: &str = "GEONOSIS_RUN_LIMIT";
const GITHUB_KEY_FILE: &str = "GEONOSIS_GITHUB_KEY_FILE";
/// With this secret of the app, people sign in.
const GITHUB_SECRET_FILE: &str = "GEONOSIS_GITHUB_SECRET_FILE";
/// Only for a stand-in, because the links that a person gets are those of the public one.
const GITHUB_API: &str = "GEONOSIS_GITHUB_API";
const PUBLIC_GITHUB_API: &str = "https://api.github.com";
const GITHUB_WEB: &str = "GEONOSIS_GITHUB_WEB";
const PUBLIC_GITHUB_WEB: &str = "https://github.com";
/// With one of these, core works by itself and needs the others too.
const FOR_CORE: [&str; 9] = [
    FACTORY,
    CORE,
    GATEWAY,
    RUN_LIMIT,
    APP_ID,
    GITHUB_KEY_FILE,
    GITHUB_SECRET_FILE,
    GITHUB_API,
    GITHUB_WEB,
];

const POD_SIZE: PodSize = PodSize {
    cpus: 2,
    memory_mb: 4096,
    disk_mb: 10_240,
};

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
    /// Make the GitHub App as which core works, and save its id and key for `serve`
    CreateApp(CreateApp),
    /// Keep the map of a product and its code the same
    #[command(subcommand)]
    Map(MapCommand),
}

#[derive(Args)]
struct CreateApp {
    /// It is new on GitHub, where you can still change it
    name: AppName,
    /// Of this machine, for the page in your browser
    #[arg(long)]
    port: u16,
    /// The file of settings that gets the id
    #[arg(long)]
    settings: PathBuf,
    /// The file that gets the private key
    #[arg(long)]
    key: PathBuf,
    /// The file that gets the secret with which people sign in
    #[arg(long)]
    client_secret: PathBuf,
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
    /// Print what changed on the map between two commits as JSON, or end with 3 when the later map is not true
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
    #[error("{name} is wrong: {cause}")]
    WrongSetting {
        name: &'static str,
        #[source]
        cause: Box<dyn Error + Send + Sync>,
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
    #[error(transparent)]
    Products(#[from] SettingsError),
    // Without the path, because somebody may have set the key itself.
    #[error("cannot read the file of GEONOSIS_GITHUB_KEY_FILE: {0}")]
    GitHubKey(#[source] io::Error),
    #[error("cannot read the file of {GITHUB_SECRET_FILE}: {0}")]
    GitHubSecret(#[source] io::Error),
    #[error("the file of {GITHUB_SECRET_FILE} is empty")]
    NoGitHubSecret,
    #[error("nobody can sign in with {GITHUB_WEB}: {0}")]
    SignIn(#[from] GitHubSettingsError),
    #[error(
        "without {APP_ID} nobody has to sign in, so {PEOPLE_LISTEN} cannot be {0}, which other machines can reach"
    )]
    OpenToAll(SocketAddr),
    #[error("cannot connect to GitHub: {0}")]
    GitHub(#[from] GitHubError),
    #[error(transparent)]
    AppFiles(#[from] AppFilesError),
    #[error("cannot show the page on port {port}: {cause}")]
    Page {
        port: u16,
        #[source]
        cause: io::Error,
    },
    #[error(transparent)]
    Register(#[from] RegisterError),
    #[error("cannot write in the folder of GEONOSIS_CONVERSATIONS: {0}")]
    Conversations(#[source] io::Error),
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
    UntrueMap(MapError),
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
        Command::CreateApp(command) => create_app(command).await,
        Command::Map(command) => map(command).await,
    };
    match result {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            eprintln!("{error}");
            if matches!(error, CommandError::UntrueMap(_)) {
                ExitCode::from(UNTRUE_MAP)
            } else {
                ExitCode::FAILURE
            }
        }
    }
}

async fn serve() -> Result<(), CommandError> {
    let listener = listen(PEOPLE_LISTEN, "127.0.0.1:4000").await?;
    let work = Work::read().await?;
    work.check_reach(&listener)?;
    let login = Login::parse(&setting("GEONOSIS_PERSON", "your GitHub login")?)?;
    let database = setting("DATABASE_URL", "postgres://localhost/geonosis")?;
    let folder = PathBuf::from(setting(CONVERSATIONS, "/var/lib/geonosis")?);
    let conversations =
        Conversations::open(folder, Limits::default()).map_err(CommandError::Conversations)?;

    let pool = database::open(&database).await?;
    let (person, sign_in, github, pods, core) = match work {
        Work::People => {
            let person = people::enroll(&pool, &login).await?;
            (person, SignIn::Off(person), GitHub::default(), None, None)
        }
        Work::Pods(cluster) => {
            let person = people::enroll(&pool, &login).await?;
            let github = GitHub::default();
            let pods = cluster.for_pods(Products::default(), github.clone());
            (person, SignIn::Off(person), github, Some(pods), None)
        }
        Work::Core(cluster, core) => {
            let app = core.app().await?;
            let sign_in = SignIn::GitHub(Arc::new(
                app.sign_in(&core.github_web, core.github_secret.clone())?,
            ));
            let chosen = CoreSettings::choose(core.factory, &pool, &login).await?;
            let github = GitHub::connect(&app, chosen.repos().cloned().collect()).await?;
            let account = github.account(&login).await?;
            let person = people::enroll_account(&pool, &login, &account).await?;
            let products = chosen.save(&pool, person).await?;
            let core = Reconciler::new(
                pool.clone(),
                products.clone(),
                core.run_limit,
                KubernetesPods::new(cluster.client.clone(), core.addresses, POD_SIZE),
                github.clone(),
                Pace::default(),
            );
            let pods = cluster.for_pods(products, github.clone());
            (person, sign_in, github, Some(pods), Some(core))
        }
    };
    people::make_only_admin(&pool, person).await?;
    let core = Box::pin(async {
        match core {
            Some(core) => core.run().await,
            None => pending().await,
        }
    });
    let people = ForPeople {
        listener,
        sign_in,
        github,
    };
    server::serve(Listeners { people, pods }, pool, conversations, core)
        .await
        .map_err(CommandError::Serve)
}

/// What the program does, as its settings say.
enum Work {
    People,
    /// It also answers pods.
    Pods(Cluster),
    /// It also works on issues by itself.
    Core(Cluster, Box<CoreSettings>),
}

impl Work {
    /// Without core, nobody has to sign in.
    fn check_reach(&self, people: &TcpListener) -> Result<(), CommandError> {
        match self {
            Self::People | Self::Pods(_) => {
                let address = people.local_addr().map_err(CommandError::Serve)?;
                let is_ours = address.ip().is_loopback();
                is_ours
                    .then_some(())
                    .ok_or(CommandError::OpenToAll(address))
            }
            Self::Core(..) => Ok(()),
        }
    }

    async fn read() -> Result<Self, CommandError> {
        let is_set = |name: &&str| env::var_os(name).is_some();
        if FOR_CORE.iter().any(is_set) {
            let settings = Box::new(CoreSettings::read()?);
            Ok(Self::Core(Cluster::connect().await?, settings))
        } else if [PODS_LISTEN, KUBECONFIG].iter().any(is_set) {
            Ok(Self::Pods(Cluster::connect().await?))
        } else {
            Ok(Self::People)
        }
    }
}

/// What core needs to work by itself, next to the cluster.
struct CoreSettings {
    factory: Factory,
    addresses: Addresses,
    run_limit: NonZeroU32,
    github_api: String,
    github_app: u64,
    github_key: String,
    github_web: String,
    github_secret: ClientSecret,
}

impl CoreSettings {
    fn read() -> Result<Self, CommandError> {
        let factory = setting(FACTORY, "/etc/geonosis/factory")?;
        let addresses = Addresses {
            core: parsed(CORE, "10.42.0.1:4001")?,
            gateway: parsed(GATEWAY, "10.42.0.1:4002")?,
        };
        let run_limit = parsed(RUN_LIMIT, "2")?;
        let github_app = parsed(APP_ID, "123456")?;
        let github_key = setting(GITHUB_KEY_FILE, "/etc/geonosis/github.pem")?;
        let github_secret = setting(GITHUB_SECRET_FILE, "/etc/geonosis/github.secret")?;
        Ok(Self {
            factory: Factory::read(Path::new(&factory))?,
            addresses,
            run_limit,
            github_api: address_of_github(GITHUB_API, PUBLIC_GITHUB_API)?,
            github_app,
            github_key: fs::read_to_string(github_key).map_err(CommandError::GitHubKey)?,
            github_web: address_of_github(GITHUB_WEB, PUBLIC_GITHUB_WEB)?,
            github_secret: read_secret(&github_secret)?,
        })
    }

    async fn app(&self) -> Result<GitHubApp, GitHubError> {
        GitHubApp::connect(&self.github_api, self.github_app, &self.github_key).await
    }

    /// What the person who starts core can repair goes to the standard error.
    #[expect(clippy::print_stderr, reason = "the operator reads the standard error")]
    async fn choose(
        factory: Factory,
        pool: &PgPool,
        login: &Login,
    ) -> Result<Chosen, CommandError> {
        let chosen = factory.choose(pool, login, GitHub::SYSTEM).await?;
        for ignored in chosen.ignored() {
            eprintln!("{ignored}");
        }
        Ok(chosen)
    }
}

struct Cluster {
    client: Client,
    listener: TcpListener,
}

impl Cluster {
    async fn connect() -> Result<Self, CommandError> {
        let listener = listen(PODS_LISTEN, "10.42.0.1:4001").await?;
        let kubeconfig = Kubeconfig::read_from(setting(KUBECONFIG, "/etc/geonosis/kubeconfig")?)?;
        let options = KubeConfigOptions::default();
        let mut config = Config::from_custom_kubeconfig(kubeconfig, &options).await?;
        // The tokens of the pods never leave the machine.
        config.proxy_url = None;
        let client = Client::try_from(config).map_err(CommandError::Cluster)?;
        Ok(Self { client, listener })
    }

    fn for_pods(self, products: Products, github: GitHub) -> ForPods {
        ForPods {
            listener: self.listener,
            tokens: Arc::new(KubernetesTokens::new(self.client.clone())),
            product_pods: Arc::new(KubernetesProductPods::new(self.client)),
            products,
            github,
        }
    }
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

async fn create_app(command: CreateApp) -> Result<(), CommandError> {
    let CreateApp {
        name,
        port,
        settings,
        key,
        client_secret,
    } = command;
    let page = |cause| CommandError::Page { port, cause };
    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, port)).await;
    let listener = listener.map_err(page)?;
    let free = listener.local_addr().map_err(page)?.port();
    // Only after the port is ours, because another start may wait with the same files.
    let files = AppFiles::open(settings, key, client_secret)?;
    let registration = Registration::new(
        &address_of_github(GITHUB_API, PUBLIC_GITHUB_API)?,
        name,
        free,
    )?;
    print(&format!("Open {}", registration.page()))?;
    let install = register(listener, registration, files).await?;
    print(&format!("Saved. Install the app on your repos: {install}"))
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
            let after = Tree::of_commit(root, &after).map_err(untrue)?;
            let differences = maps::differences(&before, &after).map_err(|error| {
                match maps::true_map(&after) {
                    Err(of_later) => untrue(of_later),
                    Ok(_) => error.into(),
                }
            })?;
            let differences = serde_json::to_string_pretty(&differences);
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

/// Whether the commit is at fault, or git and the machine.
const fn untrue(error: MapError) -> CommandError {
    match error {
        MapError::Missing
        | MapError::Toml { .. }
        | MapError::Json { .. }
        | MapError::NotText { .. }
        | MapError::Untrue(_) => CommandError::UntrueMap(error),
        MapError::File { .. } | MapError::Start(_) | MapError::Git(_) | MapError::GitAnswer => {
            CommandError::Map(error)
        }
    }
}

fn print_openapi() -> Result<(), CommandError> {
    print(&server::openapi()?)
}

fn print(text: &str) -> Result<(), CommandError> {
    writeln!(io::stdout(), "{text}").map_err(CommandError::Print)
}

/// Without the line break at its end.
fn read_secret(path: &str) -> Result<ClientSecret, CommandError> {
    let text = fs::read_to_string(path).map_err(CommandError::GitHubSecret)?;
    let secret = text.trim_end();
    if secret.is_empty() {
        return Err(CommandError::NoGitHubSecret);
    }
    Ok(ClientSecret::new(secret.to_owned()))
}

fn address_of_github(name: &'static str, public: &str) -> Result<String, CommandError> {
    match env::var(name) {
        Err(VarError::NotPresent) => Ok(public.to_owned()),
        Err(VarError::NotUnicode(_)) => Err(CommandError::UnreadableSetting(name)),
        Ok(address) => Ok(address),
    }
}

fn parsed<T>(name: &'static str, example: &'static str) -> Result<T, CommandError>
where
    T: FromStr<Err: Into<Box<dyn Error + Send + Sync>>>,
{
    setting(name, example)?
        .parse()
        .map_err(|cause: T::Err| CommandError::WrongSetting {
            name,
            cause: cause.into(),
        })
}

fn setting(name: &'static str, example: &'static str) -> Result<String, CommandError> {
    env::var(name).map_err(|error| match error {
        VarError::NotPresent => CommandError::MissingSetting { name, example },
        // The value may be a secret.
        VarError::NotUnicode(_) => CommandError::UnreadableSetting(name),
    })
}
