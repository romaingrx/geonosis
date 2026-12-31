//! What each pod gets, so that `geo` can work in it.

use std::{collections::BTreeMap, net::SocketAddr};

use api::runs::{ADDRESS, GATEWAY, GATEWAY_TOKEN_FILE, TOKEN_FILE};
use k8s_openapi::api::core::v1::{
    Container, EmptyDirVolumeSource, EnvVar, ProjectedVolumeSource, ServiceAccountTokenProjection,
    Volume, VolumeMount, VolumeProjection,
};

use super::names::audience_name;
use crate::{products::Program, tokens::Audience};

const WORK_VOLUME: &str = "work";
const HOME_VOLUME: &str = "home";
const TOKENS_VOLUME: &str = "tokens";

const TOKENS: &str = "/run/geonosis";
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

fn empty(name: &str) -> Volume {
    Volume {
        name: name.to_owned(),
        empty_dir: Some(EmptyDirVolumeSource::default()),
        ..Volume::default()
    }
}

pub(super) fn work_volume() -> Volume {
    empty(WORK_VOLUME)
}

pub(super) fn volumes(has_agent: bool) -> Vec<Volume> {
    let audiences: &[Audience] = if has_agent {
        &[Audience::Core, Audience::Gateway]
    } else {
        &[Audience::Core]
    };
    let tokens = Volume {
        name: TOKENS_VOLUME.to_owned(),
        projected: Some(ProjectedVolumeSource {
            sources: Some(audiences.iter().copied().map(token).collect()),
            ..ProjectedVolumeSource::default()
        }),
        ..Volume::default()
    };
    vec![work_volume(), empty(HOME_VOLUME), tokens]
}

/// Kubernetes signs it, names the pod in it, and writes a new one before it ends.
fn token(audience: Audience) -> VolumeProjection {
    VolumeProjection {
        service_account_token: Some(ServiceAccountTokenProjection {
            audience: Some(audience_name(audience).to_owned()),
            expiration_seconds: Some(TOKEN_SECONDS),
            path: audience_name(audience).to_owned(),
            ..ServiceAccountTokenProjection::default()
        }),
        ..VolumeProjection::default()
    }
}

fn mount(name: &str, path: &str) -> VolumeMount {
    VolumeMount {
        name: name.to_owned(),
        mount_path: path.to_owned(),
        ..VolumeMount::default()
    }
}

pub(super) fn with_product(
    container: Container,
    program: &Program,
    addresses: Addresses,
) -> Container {
    // Kubernetes would fill in variables.
    let as_written = |text: &str| text.replace('$', "$$");
    let command = [
        "geo",
        "serve-product",
        "--build",
        &as_written(&program.build),
        "--program",
        &as_written(program.path.as_str()),
        "--closed",
        &addresses.core.to_string(),
        "--closed",
        &addresses.gateway.to_string(),
    ];
    Container {
        command: Some(command.map(str::to_owned).to_vec()),
        working_dir: Some(WORK.to_owned()),
        volume_mounts: Some(vec![mount(WORK_VOLUME, WORK)]),
        ..container
    }
}

pub(super) fn with_geo(container: Container, addresses: Addresses) -> Container {
    let token_file = |audience: Audience| format!("{TOKENS}/{}", audience_name(audience));
    let settings = BTreeMap::from([
        (ADDRESS, format!("http://{}", addresses.core)),
        (GATEWAY, format!("http://{}", addresses.gateway)),
        (TOKEN_FILE, token_file(Audience::Core)),
        (GATEWAY_TOKEN_FILE, token_file(Audience::Gateway)),
        ("HOME", HOME.to_owned()),
    ]);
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
