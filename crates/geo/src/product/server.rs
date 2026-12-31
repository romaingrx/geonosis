use std::{
    io,
    net::{IpAddr, SocketAddr},
    path::PathBuf,
    sync::{Arc, OnceLock},
    time::Duration,
};

use api::{
    checks::{Answer, BuildAnswer, FilePath, Question},
    commits::CommitHash,
};
use axum::{
    Json, Router,
    body::{Body, to_bytes},
    extract::{ConnectInfo, DefaultBodyLimit, Path, Request, State},
    http::{Method, StatusCode},
    middleware::{self, Next},
    response::{IntoResponse as _, Response},
    routing::{post, put},
};
use tokio::{
    net::{TcpListener, TcpStream},
    sync::RwLock,
    time::{sleep, timeout},
};

use super::{
    BUNDLE_LIMIT, MESSAGE_LIMIT,
    code::{Code, CodeError},
    program,
};

#[derive(Clone, Debug)]
pub struct Settings {
    /// For `sh` in the folder of the code.
    pub build: String,
    /// Where the build leaves it, seen from the same folder.
    pub program: FilePath,
    /// Where the code and the questions get folders of their own.
    pub folder: PathBuf,
    pub build_limit: Duration,
    pub question_limit: Duration,
}

struct Pod {
    settings: Settings,
    /// The first address that sent code.
    checks: OnceLock<IpAddr>,
    code: RwLock<Option<Code>>,
}

/// A pod starts with an open network, and a connection from then outlives the policy that closes
/// it. So nothing may listen until none of these answers, several times in a row, because one of
/// them can also be starting again.
pub async fn until_closed(addresses: &[SocketAddr]) {
    'open: loop {
        for _ in 0..3 {
            sleep(Duration::from_millis(200)).await;
            if any_answers(addresses).await {
                continue 'open;
            }
        }
        return;
    }
}

/// A closed network refuses or stays silent, the kernel limits how often it refuses.
async fn any_answers(addresses: &[SocketAddr]) -> bool {
    for address in addresses {
        let connection = timeout(Duration::from_secs(1), TcpStream::connect(address)).await;
        if matches!(connection, Ok(Ok(_))) {
            return true;
        }
    }
    false
}

/// # Errors
///
/// Returns an error when the pod cannot listen any more.
pub async fn serve(listener: TcpListener, settings: Settings) -> io::Result<()> {
    let pod = Arc::new(Pod {
        settings,
        checks: OnceLock::new(),
        code: RwLock::new(None),
    });
    let app = Router::new()
        .route("/code/{commit}", put(build))
        .route(
            "/question",
            post(answer).layer(DefaultBodyLimit::max(MESSAGE_LIMIT)),
        )
        .layer(middleware::from_fn_with_state(
            Arc::clone(&pod),
            only_the_first,
        ))
        .with_state(pod)
        .into_make_service_with_connect_info::<SocketAddr>();
    axum::serve(listener, app).await
}

async fn only_the_first(
    State(pod): State<Arc<Pod>>,
    ConnectInfo(from): ConnectInfo<SocketAddr>,
    request: Request,
    next: Next,
) -> Response {
    let checks = if request.method() == Method::PUT {
        Some(pod.checks.get_or_init(|| from.ip()))
    } else {
        pod.checks.get()
    };
    if checks == Some(&from.ip()) {
        next.run(request).await
    } else {
        StatusCode::FORBIDDEN.into_response()
    }
}

async fn build(
    State(pod): State<Arc<Pod>>,
    Path(commit): Path<CommitHash>,
    bundle: Body,
) -> Result<Json<BuildAnswer>, (StatusCode, String)> {
    let mut code = pod.code.write().await;
    // Nobody may get an answer from the code before, also when the new one does not arrive.
    *code = None;
    let bundle = to_bytes(bundle, BUNDLE_LIMIT)
        .await
        .map_err(|error| (StatusCode::BAD_REQUEST, error.to_string()))?;
    match Code::build(&pod.settings, &commit, &bundle).await {
        Ok(built) => {
            *code = Some(built);
            Ok(Json(BuildAnswer::Built))
        }
        Err(CodeError::NotBuilt(errors)) => Ok(Json(BuildAnswer::NotBuilt { errors })),
        Err(error @ (CodeError::Io(_) | CodeError::Git(_))) => {
            Err((StatusCode::BAD_REQUEST, error.to_string()))
        }
    }
}

async fn answer(
    State(pod): State<Arc<Pod>>,
    Json(question): Json<Question>,
) -> Result<Json<Answer>, (StatusCode, &'static str)> {
    let code = pod.code.read().await;
    let Some(code) = code.as_ref() else {
        return Err((StatusCode::CONFLICT, "no code is built"));
    };
    let Settings {
        folder,
        question_limit,
        ..
    } = &pod.settings;
    let answer = program::answer(code.program(), &question, folder, *question_limit).await;
    Ok(Json(answer))
}
