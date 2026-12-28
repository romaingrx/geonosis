use std::{
    env::{self, VarError},
    io,
    process::ExitCode,
};

use thiserror::Error;
use tokio::net::TcpListener;

#[derive(Debug, Error)]
enum StartError {
    #[error("set GEONOSIS_LISTEN to an address such as 127.0.0.1:4000: {0}")]
    Address(#[from] VarError),
    #[error("cannot serve: {0}")]
    Serve(#[from] io::Error),
}

#[tokio::main]
async fn main() -> ExitCode {
    match start().await {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            eprintln!("{error}");
            ExitCode::FAILURE
        }
    }
}

async fn start() -> Result<(), StartError> {
    let address = env::var("GEONOSIS_LISTEN")?;
    let listener = TcpListener::bind(address).await?;
    server::serve(listener).await?;
    Ok(())
}
