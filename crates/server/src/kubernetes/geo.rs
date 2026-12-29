//! What the pod that hands in gets, so that `geo` can work in it.

use std::{collections::BTreeMap, net::SocketAddr};

use api::runs::{ADDRESS, GATEWAY, GATEWAY_TOKEN_FILE, TOKEN_FILE};
use k8s_openapi::api::core::v1::{
    Container, EmptyDirVolumeSource, EnvVar, ProjectedVolumeSource, ServiceAccountTokenProjection,
    Volume, VolumeMount, VolumeProjection,
};

const WORK_VOLUME: &str = "work";
const HOME_VOLUME: &str = "home";
const TOKENS_VOLUME: &str = "tokens";

const TOKENS: &str = "/run/geonosis";
// Each is the audience of a token and the name of its file.
const CORE: &str = "core";
const GATEWAY_TOKEN: &str = "gateway";
/// The shortest that Kubernetes allows.
const TOKEN_SECONDS: i64 = 600;
const WORK: &str = "/work";
const HOME: &str = "/home/geo";

/// Where a pod finds what it may reach. It has no DNS, so these are no names.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Addresses {
    pub core: SocketAddr,
    pub gateway: SocketAddr,
}

pub(super) fn volumes(has_agent: bool) -> Vec<Volume> {
    let empty = |name: &str| Volume {
        name: name.to_owned(),
        empty_dir: Some(EmptyDirVolumeSource::default()),
        ..Volume::default()
    };
    // A run without an agent calls no model.
    let audiences: &[&str] = if has_agent {
        &[CORE, GATEWAY_TOKEN]
    } else {
        &[CORE]
    };
    let tokens = Volume {
        name: TOKENS_VOLUME.to_owned(),
        projected: Some(ProjectedVolumeSource {
            sources: Some(audiences.iter().map(|audience| token(audience)).collect()),
            ..ProjectedVolumeSource::default()
        }),
        ..Volume::default()
    };
    vec![empty(WORK_VOLUME), empty(HOME_VOLUME), tokens]
}

/// Kubernetes signs it, names the pod in it, and writes a new one before it ends.
fn token(audience: &str) -> VolumeProjection {
    VolumeProjection {
        service_account_token: Some(ServiceAccountTokenProjection {
            audience: Some(audience.to_owned()),
            expiration_seconds: Some(TOKEN_SECONDS),
            path: audience.to_owned(),
            ..ServiceAccountTokenProjection::default()
        }),
        ..VolumeProjection::default()
    }
}

pub(super) fn with_geo(container: Container, addresses: Addresses) -> Container {
    let settings = BTreeMap::from([
        (ADDRESS, format!("http://{}", addresses.core)),
        (GATEWAY, format!("http://{}", addresses.gateway)),
        (TOKEN_FILE, format!("{TOKENS}/{CORE}")),
        (GATEWAY_TOKEN_FILE, format!("{TOKENS}/{GATEWAY_TOKEN}")),
        ("HOME", HOME.to_owned()),
    ]);
    let mount = |name: &str, path: &str| VolumeMount {
        name: name.to_owned(),
        mount_path: path.to_owned(),
        ..VolumeMount::default()
    };
    let tokens = VolumeMount {
        read_only: Some(true),
        ..mount(TOKENS_VOLUME, TOKENS)
    };
    Container {
        command: Some(vec!["geo".to_owned(), "work".to_owned()]),
        working_dir: Some(WORK.to_owned()),
        env: Some(
            settings
                .into_iter()
                .map(|(name, value)| EnvVar {
                    name: name.to_owned(),
                    value: Some(value),
                    ..EnvVar::default()
                })
                .collect(),
        ),
        volume_mounts: Some(vec![
            mount(WORK_VOLUME, WORK),
            mount(HOME_VOLUME, HOME),
            tokens,
        ]),
        ..container
    }
}
