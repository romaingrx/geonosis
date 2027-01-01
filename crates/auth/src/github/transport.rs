use std::pin::Pin;

use oauth2::{
    AsyncHttpClient, HttpRequest, HttpResponse, RequestTokenError, basic::BasicErrorResponse,
};
use reqwest::{Client, RequestBuilder};

/// Our own version of `reqwest`, which `oauth2` does not know yet.
#[derive(Clone, Debug)]
pub(super) struct Http(pub(super) Client);

impl<'c> AsyncHttpClient<'c> for Http {
    type Error = reqwest::Error;
    type Future = Pin<Box<dyn Future<Output = reqwest::Result<HttpResponse>> + Send + 'c>>;

    fn call(&'c self, request: HttpRequest) -> Self::Future {
        Box::pin(async move {
            let answer = RequestBuilder::from_parts(self.0.clone(), request.try_into()?)
                .send()
                .await?;
            let mut response = HttpResponse::default();
            *response.status_mut() = answer.status();
            *response.headers_mut() = answer.headers().clone();
            *response.body_mut() = answer.bytes().await?.to_vec();
            Ok(response)
        })
    }
}

/// GitHub answers 200 also when it refuses, so its reason hides in an answer that is no token.
pub(super) fn reason(error: RequestTokenError<reqwest::Error, BasicErrorResponse>) -> String {
    match error {
        RequestTokenError::Parse(unread, body) => {
            serde_json::from_slice::<BasicErrorResponse>(&body)
                .map_or_else(|_| unread.to_string(), |refusal| refusal.to_string())
        }
        RequestTokenError::ServerResponse(refusal) => refusal.to_string(),
        RequestTokenError::Request(error) => error.to_string(),
        RequestTokenError::Other(error) => error,
    }
}
