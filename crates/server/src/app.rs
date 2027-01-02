//! Puts the routes of every subject together, with their contract.

use std::sync::Arc;

use axum::{Router, middleware};
use sqlx::PgPool;
use utoipa::{OpenApi, openapi};

use crate::{
    address::API,
    authentication::{self, SignIn},
    comments,
    conversations::Conversations,
    decisions, gateway, git,
    github::GitHub,
    goals,
    http::{self, OpenRequests},
    issues, messages,
    products::Products,
    reconciler::ProductPods,
    runs, saved_maps,
    signals::{self, Signals},
    state::{People, Pods},
    tokens::Tokens,
    versions,
};

#[derive(OpenApi)]
#[openapi(info(title = "Geonosis", description = "The API of the Geonosis server"))]
struct Contract;

/// The routes of every subject for people, each with its part of the contract.
fn subjects() -> Vec<(Router<People>, openapi::OpenApi)> {
    vec![
        (
            authentication::routes(),
            authentication::Contract::openapi(),
        ),
        (comments::routes(), comments::Contract::openapi()),
        (decisions::routes(), decisions::Contract::openapi()),
        (goals::routes(), goals::Contract::openapi()),
        (issues::routes(), issues::Contract::openapi()),
        (messages::routes(), messages::Contract::openapi()),
        (runs::people_routes(), runs::PeopleContract::openapi()),
        (runs::code_routes(), runs::CodeContract::openapi()),
        (saved_maps::routes(), saved_maps::Contract::openapi()),
        (signals::routes(), signals::Contract::openapi()),
        (versions::routes(), versions::Contract::openapi()),
    ]
}

/// The same for the pods of runs, and for the gateway that serves them.
fn pod_subjects() -> Vec<(Router<Pods>, openapi::OpenApi)> {
    vec![
        (runs::routes(), runs::Contract::openapi()),
        (gateway::routes(), gateway::Contract::openapi()),
        (messages::pod_routes(), messages::PodContract::openapi()),
    ]
}

/// The API for the web page and for `geo` on a person's own machine.
pub fn people_app(
    pool: PgPool,
    sign_in: SignIn,
    github: GitHub,
    conversations: Conversations,
    signals: Signals,
) -> Router {
    nest(subjects())
        .with_state(People {
            pool,
            sign_in,
            github,
            conversations,
            signals,
        })
        .layer(auth::refuse_foreign_pages(http::foreign_page))
        .layer(middleware::from_fn(http::refuse_foreign_names))
}

/// The API for the pods of runs. What is made for people does not exist here, so a
/// pod cannot approve anything.
pub fn pods_app(
    pool: PgPool,
    tokens: Arc<dyn Tokens>,
    product_pods: Arc<dyn ProductPods>,
    products: Products,
    github: GitHub,
    conversations: Conversations,
    signals: Signals,
) -> Router {
    // These have limits of their own, and git has no place in the contract.
    let slow = git::routes()
        .merge(messages::waiting_routes())
        .method_not_allowed_fallback(http::method_not_allowed);
    nest(pod_subjects())
        .merge(Router::new().nest(API, slow))
        .with_state(Pods {
            pool,
            tokens,
            product_addresses: product_pods,
            products,
            open_requests: OpenRequests::default(),
            github,
            conversations,
            signals,
        })
}

fn nest<S: Clone + Send + Sync + 'static>(
    subjects: Vec<(Router<S>, openapi::OpenApi)>,
) -> Router<S> {
    let api = subjects
        .into_iter()
        .fold(Router::new(), |api, (routes, _)| api.merge(routes))
        .method_not_allowed_fallback(http::method_not_allowed);
    Router::new()
        .nest(API, api)
        .fallback(http::unknown_path)
        .layer(middleware::from_fn(http::limit_time))
}

/// The `OpenAPI` document of both sides as JSON.
///
/// # Errors
///
/// Returns an error when the document cannot be written as JSON.
pub fn openapi() -> serde_json::Result<String> {
    let people = subjects().into_iter().map(|(_, part)| part);
    let pods = pod_subjects().into_iter().map(|(_, part)| part);
    people
        .chain(pods)
        .fold(Contract::openapi(), |all, part| all.nest(API, part))
        .to_pretty_json()
}
