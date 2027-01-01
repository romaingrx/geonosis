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
    #[error("there is an app already: {} holds a secret of it", .0.display())]
    HasSecret(PathBuf),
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
    key: SecretFile,
    client_secret: SecretFile,
}

/// Open from the start, because GitHub gives a secret only once.
#[derive(Debug)]
struct SecretFile {
    path: PathBuf,
    open: File,
}

impl AppFiles {
    /// An empty file for a secret is left from a start that did not end.
    ///
    /// # Errors
    ///
    /// Returns an error when there is an app already, or when a secret could not be written.
    pub fn open(
        settings: PathBuf,
        key: PathBuf,
        client_secret: PathBuf,
    ) -> Result<Self, AppFilesError> {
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
        for path in [&key, &client_secret] {
            SecretFile::make_room(path)?;
        }
        Ok(Self {
            settings,
            key: SecretFile::create(key)?,
            client_secret: SecretFile::create(client_secret)?,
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
        self.key.write(&app.pem)?;
        self.client_secret.write(&app.client_secret)?;
        let mut settings = OpenOptions::new()
            .append(true)
            .create(true)
            .open(&self.settings)
            .map_err(at(&self.settings))?;
        // The last line of a person may have no end.
        writeln!(settings, "\n{APP_ID}={}", app.id).map_err(at(&self.settings))
    }
}

impl SecretFile {
    fn make_room(path: &Path) -> Result<(), AppFilesError> {
        match fs::metadata(path) {
            Ok(found) if found.len() > 0 => Err(AppFilesError::HasSecret(path.to_owned())),
            Ok(_) => fs::remove_file(path).map_err(at(path)),
            Err(error) if error.kind() == ErrorKind::NotFound => Ok(()),
            Err(cause) => Err(at(path)(cause)),
        }
    }

    fn create(path: PathBuf) -> Result<Self, AppFilesError> {
        let open = OpenOptions::new()
            .write(true)
            .create_new(true)
            .mode(ONLY_OWNER)
            .open(&path)
            .map_err(at(&path))?;
        Ok(Self { path, open })
    }

    fn write(&self, secret: &str) -> Result<(), AppFilesError> {
        let mut file = &self.open;
        file.write_all(secret.as_bytes())
            .and_then(|()| file.sync_all())
            .map_err(at(&self.path))
    }
}

fn at(path: &Path) -> impl FnOnce(io::Error) -> AppFilesError {
    move |cause| AppFilesError::File {
        path: path.to_owned(),
        cause,
    }
}
