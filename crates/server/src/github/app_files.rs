//! Where the server reads which app it is.

use std::{
    fs::{self, File, OpenOptions},
    io::{self, ErrorKind, Write as _},
    os::unix::fs::OpenOptionsExt as _,
    path::{Path, PathBuf},
};

use thiserror::Error;

use super::registration::NewApp;

/// The setting with the id of the app.
pub const APP_ID: &str = "GEONOSIS_GITHUB_APP";

const ONLY_OWNER: u32 = 0o600;

#[derive(Debug, Error)]
pub enum AppFilesError {
    #[error("there is an app already: {} holds its key", .0.display())]
    HasKey(PathBuf),
    #[error("there is an app already: {} sets {APP_ID}", .0.display())]
    HasId(PathBuf),
    #[error("{}: {cause}", path.display())]
    File {
        path: PathBuf,
        #[source]
        cause: io::Error,
    },
    #[error("GitHub made the app {id}, but {cause}. Finish it by hand at {page}")]
    NotSaved {
        id: u64,
        page: String,
        #[source]
        cause: Box<Self>,
    },
}

#[derive(Debug)]
pub struct AppFiles {
    settings: PathBuf,
    key: PathBuf,
    /// Open from the start, because GitHub gives the key only once.
    open_key: File,
}

impl AppFiles {
    /// An empty file for the key is left from a start that did not end.
    ///
    /// # Errors
    ///
    /// Returns an error when there is an app already, or when the key could not be written.
    pub fn open(settings: PathBuf, key: PathBuf) -> Result<Self, AppFilesError> {
        let text = match fs::read_to_string(&settings) {
            Err(error) if error.kind() == ErrorKind::NotFound => String::new(),
            text => text.map_err(at(&settings))?,
        };
        let sets_id = |line: &str| {
            line.split_once('=')
                .is_some_and(|(name, _)| name.trim() == APP_ID)
        };
        if text.lines().any(sets_id) {
            return Err(AppFilesError::HasId(settings));
        }
        match fs::metadata(&key) {
            Ok(found) if found.len() > 0 => return Err(AppFilesError::HasKey(key)),
            Ok(_) => fs::remove_file(&key).map_err(at(&key))?,
            Err(error) if error.kind() == ErrorKind::NotFound => {}
            Err(cause) => return Err(at(&key)(cause)),
        }
        let open_key = OpenOptions::new()
            .write(true)
            .create_new(true)
            .mode(ONLY_OWNER)
            .open(&key)
            .map_err(at(&key))?;
        Ok(Self {
            settings,
            key,
            open_key,
        })
    }

    pub(super) fn save(&self, app: &NewApp) -> Result<(), AppFilesError> {
        self.write(app).map_err(|cause| AppFilesError::NotSaved {
            id: app.id,
            page: app.settings_page(),
            cause: cause.into(),
        })
    }

    fn write(&self, app: &NewApp) -> Result<(), AppFilesError> {
        let mut key = &self.open_key;
        key.write_all(app.pem.as_bytes())
            .and_then(|()| key.sync_all())
            .map_err(at(&self.key))?;
        let mut settings = OpenOptions::new()
            .append(true)
            .create(true)
            .open(&self.settings)
            .map_err(at(&self.settings))?;
        // The last line of a person may have no end.
        writeln!(settings, "\n{APP_ID}={}", app.id).map_err(at(&self.settings))
    }
}

fn at(path: &Path) -> impl FnOnce(io::Error) -> AppFilesError {
    move |cause| AppFilesError::File {
        path: path.to_owned(),
        cause,
    }
}
