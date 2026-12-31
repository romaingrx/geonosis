use std::{error::Error, io, iter, process::ExitCode};

use clap::{Parser, Subcommand};
use geo::{
    harness::ClaudeCode,
    issues,
    work::{self, Settings},
};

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
}

#[tokio::main]
#[expect(
    clippy::print_stderr,
    reason = "a person reads the error in the terminal"
)]
async fn main() -> ExitCode {
    match run(Cli::parse().command).await {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            eprintln!("{error}");
            for cause in iter::successors(error.source(), |&cause| cause.source()) {
                eprintln!("  because: {cause}");
            }
            ExitCode::FAILURE
        }
    }
}

#[expect(clippy::print_stdout, reason = "it is the log of the pod")]
async fn run(command: Command) -> Result<(), Box<dyn Error>> {
    match command {
        Command::Show => issues::show(io::stdin().lock(), io::stdout().lock())?,
        Command::Work => {
            let claude_code = ClaudeCode::new("claude".into());
            work::work(&Settings::of_pod()?, &[&claude_code], &mut |event| {
                println!("{event}");
            })
            .await?;
        }
    }
    Ok(())
}
