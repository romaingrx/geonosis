use std::{
    env,
    error::Error,
    io,
    net::{Ipv4Addr, SocketAddr},
    process::ExitCode,
};

use api::checks::{FilePath, PRODUCT_PORT};
use clap::{Parser, Subcommand};
use geo::{
    harness::{ClaudeCode, Event},
    issues,
    product::{self, BUILD_LIMIT, QUESTION_LIMIT, StandIn},
    reason::reason,
    tools,
    work::{self, Settings},
};
use tokio::net::TcpListener;

#[derive(Parser)]
#[command(about = "Work on Geonosis issues from a terminal")]
struct Cli {
    #[command(subcommand)]
    command: Command,
}

#[derive(Subcommand)]
enum Command {
    /// Read an issue as JSON from standard input and print it on one line
    Show,
    /// Do the run of this pod, in the current folder
    Work,
    /// Offer the tools for an agent over standard input and output
    ServeTools,
    /// Build the code that the pod with the checks sends, and run it when asked
    ServeProduct {
        /// What builds the product, for `sh`
        #[arg(long)]
        build: String,
        /// Where the build leaves the program
        #[arg(long, value_parser = |text: &str| FilePath::try_from(text.to_owned()))]
        program: FilePath,
        /// An address that is closed once the network policy of this pod holds
        #[arg(long, required = true)]
        closed: Vec<SocketAddr>,
    },
    /// Run the product in its pod as if it ran in the current folder
    CallProduct(StandIn),
}

#[tokio::main]
#[expect(
    clippy::print_stderr,
    reason = "a person reads the error in the terminal"
)]
async fn main() -> ExitCode {
    match run(Cli::parse().command).await {
        Ok(code) => code,
        Err(error) => {
            eprintln!("{}", reason(&*error));
            ExitCode::FAILURE
        }
    }
}

#[expect(clippy::print_stdout, reason = "it is the log of the pod")]
async fn run(command: Command) -> Result<ExitCode, Box<dyn Error>> {
    match command {
        Command::Show => issues::show(io::stdin().lock(), io::stdout().lock())?,
        Command::Work => {
            let claude_code = ClaudeCode::new("claude".into());
            work::work(&Settings::of_pod()?, &[&claude_code], &mut |event| {
                if event != Event::Output {
                    println!("{event}");
                }
            })
            .await?;
        }
        Command::ServeTools => tools::serve().await?,
        Command::ServeProduct {
            build,
            program,
            closed,
        } => {
            product::until_closed(&closed).await;
            let listener = TcpListener::bind((Ipv4Addr::UNSPECIFIED, PRODUCT_PORT)).await?;
            let settings = product::Settings {
                build,
                program,
                folder: env::current_dir()?,
                build_limit: BUILD_LIMIT,
                question_limit: QUESTION_LIMIT,
            };
            product::serve(listener, settings).await?;
        }
        Command::CallProduct(stand_in) => return Ok(product::call(stand_in).await),
    }
    Ok(ExitCode::SUCCESS)
}
