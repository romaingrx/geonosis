use auth::{
    LocalPage, Url,
    github::{Answer, GitHubSettingsError, GitHubSignIn, SignInError, UserId},
};

use crate::stand_in::{Mood, SECRET, StandIn};

fn callback() -> Url {
    Url::parse("https://another.example/back").unwrap()
}

fn page() -> LocalPage {
    LocalPage::parse("/wanted")
}

/// From the first page to the end, for a person who says yes.
async fn enter(github: &StandIn, sign_in: &GitHubSignIn) -> Result<UserId, SignInError> {
    let (at_github, question) = sign_in.ask(callback(), page());
    let consent = question.answered_by(github.allow(&at_github))?;
    sign_in.user(consent).await
}

#[tokio::test]
async fn a_person_who_says_yes_is_known_by_their_id() {
    let github = StandIn::new(Mood::Answers).await;
    let user = enter(&github, &github.sign_in()).await.unwrap();
    assert_eq!(user.get(), 7);
}

#[tokio::test]
async fn an_answer_to_another_question_is_refused() {
    let github = StandIn::new(Mood::Answers).await;
    let sign_in = github.sign_in();
    let (at_github, _) = sign_in.ask(callback(), page());
    let answer = github.allow(&at_github);
    for state in [answer.state.clone(), Some(String::new()), None] {
        let (_, question) = sign_in.ask(callback(), page());
        let stolen = Answer {
            state,
            ..answer.clone()
        };
        let refused = question.answered_by(stolen);
        assert!(matches!(refused, Err(SignInError::NotAsked)));
    }
}

#[tokio::test]
async fn every_answer_without_a_yes_has_its_own_reason() {
    let github = StandIn::new(Mood::Answers).await;
    let sign_in = github.sign_in();
    let end = |error: Option<&str>, code: Option<&str>| {
        let (at_github, question) = sign_in.ask(callback(), page());
        let answer = Answer {
            code: code.map(str::to_owned),
            error: error.map(str::to_owned),
            ..github.allow(&at_github)
        };
        question.answered_by(answer).unwrap_err()
    };
    let cancelled = end(Some("access_denied"), None);
    assert!(matches!(cancelled, SignInError::Cancelled));
    assert!(matches!(end(None, None), SignInError::NoCode));
    // Anyone can write the address, so its text cannot add a line to the log.
    let refused = end(Some("wrong\nline"), Some("code"));
    assert!(matches!(refused, SignInError::Refused(_)));
    assert!(refused.to_string().ends_with(r"wrong\nline"), "{refused}");
}

#[tokio::test]
async fn a_wrong_secret_says_what_github_said() {
    let github = StandIn::new(Mood::Answers).await;
    let sign_in = GitHubSignIn::new(github.settings("another")).unwrap();
    let error = enter(&github, &sign_in).await.unwrap_err();
    assert!(
        error.to_string().contains("incorrect_client_credentials"),
        "{error}"
    );
}

#[tokio::test]
async fn a_github_in_trouble_signs_nobody_in() {
    let silent = StandIn::new(Mood::Silent).await;
    let end = enter(&silent, &silent.sign_in()).await;
    assert!(matches!(end, Err(SignInError::Silent(_))));
    let rude = StandIn::new(Mood::Refuses).await;
    let refused = enter(&rude, &rude.sign_in()).await.unwrap_err();
    assert!(
        refused.to_string().ends_with(
            r"502 Bad Gateway when asked who signs in: <html>\nThis page is taking too long"
        ),
        "{refused}"
    );
}

#[tokio::test]
async fn a_wrong_address_is_found_at_the_start() {
    let github = StandIn::new(Mood::Answers).await;
    let mut settings = github.settings(SECRET);
    settings.api = "nowhere".to_owned();
    let error = GitHubSignIn::new(settings).unwrap_err();
    assert!(matches!(error, GitHubSettingsError::Address(_)));
}
