//! Stands in for the program of the product.

use std::{
    env,
    error::Error,
    ffi::OsString,
    io::{self, ErrorKind, Read as _, Write},
    path::{Path, PathBuf},
    process::ExitCode,
};

use api::checks::{Answer, Question};
use clap::Args;

use super::{
    SIZE_LIMIT,
    client::ProductPod,
    folder,
    notes::{Asked, NoAnswer},
    one_more,
};

/// `EX_UNAVAILABLE` of `sysexits.h`.
const NO_ANSWER: u8 = 69;
/// The product can write the reason, and fill the disk with it.
const REASON_CHARACTERS: usize = 1000;

/// No environment variables, because a check can start the program without them.
#[derive(Args, Debug)]
pub struct StandIn {
    /// Where the pod with the product answers, such as `http://10.42.0.7:4003`
    #[arg(long)]
    product: String,
    /// The file for the notes. It exists already, outside the folder of the check
    #[arg(long)]
    notes: PathBuf,
    /// The product is called only from a folder in here, because it can leave any file there
    #[arg(long)]
    folder: PathBuf,
    /// For the product
    #[arg(last = true)]
    arguments: Vec<OsString>,
}

pub async fn call(stand_in: StandIn) -> ExitCode {
    let code = match ask_and_note(stand_in).await {
        Ok(code) => code,
        Err(error) => {
            // The exit code says it too.
            drop(writeln!(io::stderr(), "{error}"));
            NO_ANSWER
        }
    };
    ExitCode::from(code)
}

async fn ask_and_note(stand_in: StandIn) -> Result<u8, Box<dyn Error>> {
    let asked = Asked::note(&stand_in.notes)?;
    let answer = ask(stand_in).await;
    asked.ended(answer.as_ref().err().cloned())?;
    Ok(answer?)
}

async fn ask(stand_in: StandIn) -> Result<u8, NoAnswer> {
    let folder = env::current_dir().map_err(|error| unasked(&error))?;
    let allowed = stand_in.folder.canonicalize();
    let allowed = allowed.map_err(|error| unasked(&error))?;
    if folder == allowed || !folder.starts_with(&allowed) {
        return Err(unasked(&"it needs a new folder from `mktemp -d`"));
    }
    let question = question(stand_in.arguments, &folder)?;
    let answer = async { ProductPod::new(stand_in.product)?.ask(&question).await }
        .await
        .map_err(|error| NoAnswer::Unreachable {
            reason: short(&error),
        })?;
    match answer {
        Answer::Exited {
            code,
            output,
            errors,
            files,
        } => {
            folder::room_beside(&[&output, &errors])
                .and_then(|room| folder::replace_files(&folder, &question.files, &files, room))
                .map_err(|error| refused(&error))?;
            print(&mut io::stdout(), &output).map_err(|error| refused(&error))?;
            print(&mut io::stderr(), &errors).map_err(|error| refused(&error))?;
            Ok(code)
        }
        Answer::Crashed => Err(NoAnswer::Crashed),
        Answer::TookTooLong => Err(NoAnswer::TookTooLong),
        Answer::Refused { reason } => Err(refused(&reason)),
    }
}

fn question(arguments: Vec<OsString>, folder: &Path) -> Result<Question, NoAnswer> {
    let arguments = arguments
        .into_iter()
        .map(OsString::into_string)
        .collect::<Result<_, _>>()
        .map_err(|argument| unasked(&format!("{} is no text", argument.display())))?;
    let mut input = Vec::new();
    io::stdin()
        .take(one_more(SIZE_LIMIT))
        .read_to_end(&mut input)
        .map_err(|error| unasked(&error))?;
    let files = folder::room_beside(&[&input])
        .and_then(|room| folder::read(folder, room))
        .map_err(|error| unasked(&error))?;
    Ok(Question {
        arguments,
        input,
        files,
    })
}

fn unasked(reason: &impl ToString) -> NoAnswer {
    NoAnswer::Unasked {
        reason: short(reason),
    }
}

fn refused(reason: &impl ToString) -> NoAnswer {
    NoAnswer::Refused {
        reason: short(reason),
    }
}

fn short(reason: &impl ToString) -> String {
    reason.to_string().chars().take(REASON_CHARACTERS).collect()
}

fn print(to: &mut impl Write, text: &[u8]) -> io::Result<()> {
    match to.write_all(text).and_then(|()| to.flush()) {
        // The check does not have to read everything.
        Err(error) if error.kind() == ErrorKind::BrokenPipe => Ok(()),
        printed => printed,
    }
}
