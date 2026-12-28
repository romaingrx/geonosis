use std::{io, process::ExitCode};

use clap::{Parser, Subcommand};
use geo::issues;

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
}

#[expect(
    clippy::print_stderr,
    reason = "a person reads the error in the terminal"
)]
fn main() -> ExitCode {
    let result = match Cli::parse().command {
        Command::Show => issues::show(io::stdin().lock(), io::stdout().lock()),
    };
    match result {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            eprintln!("{error}");
            ExitCode::FAILURE
        }
    }
}
