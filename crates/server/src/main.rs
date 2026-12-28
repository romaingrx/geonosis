use std::{
    env::{self, VarError},
    io::{self, Write as _},
    process::ExitCode,
};

use clap::{Parser, Subcommand};
use server::{
    Listeners,
    database::{self, OpenError},
    people,
};
use thiserror::Error;
use tokio::net::TcpListener;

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
    #[error("cannot save the person of GEONOSIS_PERSON: {0}")]
    Person(#[from] sqlx::Error),
    #[error("cannot serve: {0}")]
    Serve(io::Error),
    #[error("cannot build the OpenAPI document: {0}")]
    Openapi(#[from] serde_json::Error),
    #[error("cannot print: {0}")]
    Print(io::Error),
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
    let people_address = setting("GEONOSIS_LISTEN", "127.0.0.1:4000")?;
    let pods_address = setting("GEONOSIS_PODS_LISTEN", "127.0.0.1:4001")?;
    let login = setting("GEONOSIS_PERSON", "your GitHub login")?;
    let database = setting("DATABASE_URL", "postgres://localhost/geonosis")?;

    let pool = database::open(&database).await?;
    let person = people::enroll(&pool, &login).await?;
    let listeners = Listeners {
        people: listen(people_address).await?,
        pods: listen(pods_address).await?,
    };
    server::serve(listeners, pool, person)
        .await
        .map_err(CommandError::Serve)
}

async fn listen(address: String) -> Result<TcpListener, CommandError> {
    TcpListener::bind(address)
        .await
        .map_err(CommandError::Serve)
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
