//! Starts the real program, because only it has settings, signals and an exit code.

use tokio::{net::TcpListener, process::Command};

fn program(people: &str, pods: &str, database: &str) -> Command {
    let mut command = Command::new(env!("CARGO_BIN_EXE_geonosis"));
    command
        .arg("serve")
        .env("GEONOSIS_LISTEN", people)
        .env("GEONOSIS_PODS_LISTEN", pods)
        .env("GEONOSIS_PERSON", "ada")
        .env("DATABASE_URL", database)
        .kill_on_drop(true);
    command
}

#[tokio::test]
async fn a_wrong_or_busy_address_is_named_before_the_database_is_opened() {
    let taken = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let busy = taken.local_addr().unwrap().to_string();
    let free = "127.0.0.1:0";
    // Nothing answers there, so opening the database would give another error.
    let database = "postgres://127.0.0.1:1/geonosis";
    for wrong in ["nonsense", &busy] {
        for (setting, mut command) in [
            ("GEONOSIS_LISTEN", program(wrong, free, database)),
            ("GEONOSIS_PODS_LISTEN", program(free, wrong, database)),
        ] {
            let output = command.output().await.unwrap();
            let error = String::from_utf8(output.stderr).unwrap();
            let expected = format!("cannot listen on {wrong}, the value of {setting}: ");
            assert!(error.starts_with(&expected), "{error}");
            assert!(!output.status.success());
        }
    }
}
