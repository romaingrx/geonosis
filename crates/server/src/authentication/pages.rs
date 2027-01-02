//! Where a browser goes after GitHub.

use api::sessions::SignInProblem;
use auth::{LocalPage, Url};

use crate::address::API;

/// Never an address of the API, which is no page.
pub(super) fn wanted(page: LocalPage) -> LocalPage {
    page.outside(API)
}

/// The address of the sign-in page with what went wrong.
pub(super) fn with_problem(mut address: Url, problem: SignInProblem, page: &LocalPage) -> Url {
    address
        .query_pairs_mut()
        .append_pair("problem", &problem.to_string())
        .append_pair("return_to", page.as_str());
    address
}
