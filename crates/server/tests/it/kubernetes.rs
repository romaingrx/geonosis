use std::{
    collections::BTreeSet,
    env, fs,
    net::{IpAddr, SocketAddr},
    time::Duration,
};

use api::checks::{FilePath, PRODUCT_PORT};
use k8s_openapi::{
    api::{
        authentication::v1::{BoundObjectReference, TokenRequest, TokenRequestSpec},
        core::v1::{Node, Pod, ServiceAccount},
    },
    jiff::Timestamp,
};
use kernel::{
    ids::{PersonId, RunId},
    products::ProductName,
    repos::{Commits, Repo},
    runs::{Job, Moment, Place, Run, Status},
};
use kube::{
    Api, Client, Config, Error, ResourceExt,
    api::{DeleteParams, ListParams, LogParams, Patch, PatchParams, PostParams},
    config::{AuthInfo, KubeConfigOptions, Kubeconfig},
};
use serde_json::{Value, json};
use server::{
    kubernetes::{Addresses, KubernetesPods, KubernetesProductPods, KubernetesTokens, PodSize},
    products::Product,
    reconciler::{PodState, Pods as _, ProductPods as _},
    setups::{HiddenChecks, Program, RepoName},
    tokens::{Audience, Tokens as _},
};
use sqlx::{ConnectOptions as _, PgPool};
use tokio::{
    join,
    net::TcpStream,
    process::{Child, Command},
    time::sleep,
};
use uuid::Uuid;

use crate::{
    check::geo,
    git_host::GitHost,
    github::KEY,
    program::with_core,
    settings::{Folder, PRODUCT},
    work::{Work, commit, repo},
};

const NAMESPACE: &str = "runs";
const SIZE: PodSize = PodSize {
    cpus: 1,
    memory_mb: 128,
    disk_mb: 64,
};

fn addresses() -> Addresses {
    let at = |port| SocketAddr::from(([10, 42, 0, 1], port));
    Addresses {
        core: at(4001),
        gateway: at(4002),
    }
}

fn pods_of(client: Client) -> KubernetesPods {
    KubernetesPods::new(client, addresses(), SIZE)
}

/// Core with its own account, and an admin who looks and disturbs.
struct Cluster {
    core: Client,
    admin: Client,
    pods: KubernetesPods,
}

fn product(image: &str) -> Product {
    Product {
        name: ProductName::parse("poggle").unwrap(),
        owner: PersonId::new(1),
        repos: vec![repo()],
        hidden_checks: Some(HiddenChecks {
            checks_repo: RepoName(repo()),
            program: Program {
                build: "make $(OUT)".to_owned(),
                path: FilePath::try_from("out/poggle".to_owned()).unwrap(),
            },
        }),
        image: format!("geonosis.test/{image}"),
        live_address: None,
    }
}

fn run(job: Job) -> Run {
    Run {
        id: RunId::new(Uuid::new_v4().as_u128()),
        attempt: Some(1),
        job,
        place: Place::Pod,
        status: Status::Asked,
        expires_at: Moment(2_000_000_000),
        main: Commits::new(),
    }
}

/// It has two pods, one for the product and one for the checks.
fn check() -> Run {
    run(Job::TryChecks { checks: commit(1) })
}

fn run_with(pod: &str) -> Run {
    if pod == "work" {
        run(Job::Plan)
    } else {
        check()
    }
}

async fn account_of_core(admin: &Client) -> AuthInfo {
    let request = TokenRequest {
        spec: Some(TokenRequestSpec::default()),
        ..TokenRequest::default()
    };
    let accounts: Api<ServiceAccount> = Api::namespaced(admin.clone(), NAMESPACE);
    let answer = accounts
        .create_token_request("core", &PostParams::default(), &request)
        .await
        .unwrap();
    AuthInfo {
        token: answer.status.unwrap().token.map(Into::into),
        ..AuthInfo::default()
    }
}

impl Cluster {
    async fn connect() -> Self {
        let path = env::var("GEONOSIS_TEST_KUBECONFIG").unwrap();
        let mut config = Config::from_custom_kubeconfig(
            Kubeconfig::read_from(path).unwrap(),
            &KubeConfigOptions::default(),
        )
        .await
        .unwrap();
        // The cluster is on this machine, also when a proxy leads to the internet.
        config.proxy_url = None;
        let admin = Client::try_from(config.clone()).unwrap();
        config.auth_info = account_of_core(&admin).await;
        let core = Client::try_from(config).unwrap();
        Self {
            pods: pods_of(core.clone()),
            core,
            admin,
        }
    }

    /// The file that the program gets on the machine.
    async fn kubeconfig_of_core(&self) -> String {
        let mut file =
            Kubeconfig::read_from(env::var("GEONOSIS_TEST_KUBECONFIG").unwrap()).unwrap();
        for user in &mut file.auth_infos {
            user.auth_info = Some(account_of_core(&self.admin).await);
        }
        serde_json::to_string(&file).unwrap()
    }

    fn tokens(&self) -> KubernetesTokens {
        KubernetesTokens::new(self.core.clone())
    }

    /// A token for core from this account, which names the pod.
    async fn token(&self, account: &str, pod: Option<&Pod>) -> String {
        let request = TokenRequest {
            spec: Some(TokenRequestSpec {
                audiences: Some(vec!["core".to_owned()]),
                bound_object_ref: pod.map(|pod| BoundObjectReference {
                    api_version: Some("v1".to_owned()),
                    kind: Some("Pod".to_owned()),
                    name: pod.metadata.name.clone(),
                    uid: pod.metadata.uid.clone(),
                }),
                ..TokenRequestSpec::default()
            }),
            ..TokenRequest::default()
        };
        let accounts: Api<ServiceAccount> = Api::namespaced(self.admin.clone(), NAMESPACE);
        let answer = accounts
            .create_token_request(account, &PostParams::default(), &request)
            .await;
        answer.unwrap().status.unwrap().token.unwrap()
    }

    fn all(&self) -> Api<Pod> {
        Api::namespaced(self.admin.clone(), NAMESPACE)
    }

    async fn state(&self, run: &Run) -> Option<PodState> {
        Some(self.pods.list().await.unwrap().get(&run.id)?.state)
    }

    async fn becomes(&self, run: &Run, state: Option<PodState>) {
        while self.state(run).await != state {
            sleep(Duration::from_millis(200)).await;
        }
    }

    async fn names(&self, run: &Run) -> Vec<String> {
        let of_run = ListParams::default().labels(&format!("geonosis/run={}", id(run)));
        let pods = self.all().list(&of_run).await.unwrap();
        pods.iter().map(ResourceExt::name_any).collect()
    }

    async fn has_phase(&self, pod: &str, phase: &str) {
        has_phase(&self.all(), pod, phase).await;
    }

    /// The program of the test image would go on forever.
    async fn end(&self, pod: &str) {
        self.has_phase(pod, "Running").await;
        let soon = Patch::Merge(json!({"spec": {"activeDeadlineSeconds": 1}}));
        self.all()
            .patch(pod, &PatchParams::default(), &soon)
            .await
            .unwrap();
        self.has_phase(pod, "Failed").await;
    }

    /// Starts this command in a pod like the ones that core makes, except for the change.
    async fn copy(&self, pod: &str, command: &str, change: impl FnOnce(&mut Pod)) -> String {
        let run = run_with(pod);
        self.pods.start(&product("poggle"), &run).await.unwrap();
        let mut copy = self.all().get(&name(&run, pod)).await.unwrap();
        self.pods.remove(run.id).await.unwrap();

        copy.metadata.name = Some(name(&check(), pod));
        copy.metadata.resource_version = None;
        copy.metadata.uid = None;
        let spec = copy.spec.as_mut().unwrap();
        spec.node_name = None;
        for container in &mut spec.containers {
            container.command = Some(["sh", "-c", command].map(str::to_owned).to_vec());
        }
        change(&mut copy);
        let created = self.all().create(&PostParams::default(), &copy).await;
        created.unwrap().name_any()
    }

    /// The same, until the command ends.
    async fn ended(&self, pod: &str, command: &str, change: impl FnOnce(&mut Pod)) -> Pod {
        let name = self.copy(pod, command, change).await;
        self.has_phase(&name, "Succeeded").await;
        self.all().get(&name).await.unwrap()
    }

    async fn prints(&self, pod: &str, command: &str, change: impl FnOnce(&mut Pod)) -> String {
        let pod = self.ended(pod, command, change).await;
        self.log(&pod.name_any()).await
    }

    async fn log(&self, pod: &str) -> String {
        self.all().logs(pod, &LogParams::default()).await.unwrap()
    }

    /// Outside the namespace of the runs, where no policy holds.
    async fn start_elsewhere(&self, command: &str, more: Value) -> (Api<Pod>, String) {
        let mut spec = json!({
            "restartPolicy": "Never",
            "containers": [{
                "name": "elsewhere",
                "image": "geonosis.test/poggle",
                "imagePullPolicy": "Never",
                "command": ["sh", "-c", command],
            }],
        });
        add(&mut spec, more);
        let pod = json!({"metadata": {"generateName": "elsewhere-"}, "spec": spec});
        let pods: Api<Pod> = Api::namespaced(self.admin.clone(), "default");
        let pod: Pod = serde_json::from_value(pod).unwrap();
        let created = pods.create(&PostParams::default(), &pod).await.unwrap();
        (pods, created.name_any())
    }

    async fn elsewhere_prints(&self, command: &str, more: Value) -> String {
        let (pods, name) = self.start_elsewhere(command, more).await;
        has_phase(&pods, &name, "Succeeded").await;
        pods.logs(&name, &LogParams::default()).await.unwrap()
    }

    async fn listening_pod(&self, pod: &str) -> IpAddr {
        let name = self.copy(pod, "geo", |_| ()).await;
        listening_address(&self.all(), &name).await
    }

    async fn geo_shows(&self, run: &Run, pod: &str) -> String {
        printed_until_ready(&self.all(), &name(run, pod)).await
    }
}

async fn printed_until_ready(pods: &Api<Pod>, pod: &str) -> String {
    has_phase(pods, pod, "Running").await;
    loop {
        let log = pods.logs(pod, &LogParams::default()).await.unwrap();
        if let Some(shown) = log.strip_suffix("ready\n") {
            return shown.to_owned();
        }
        sleep(Duration::from_millis(200)).await;
    }
}

async fn listening_address(pods: &Api<Pod>, pod: &str) -> IpAddr {
    printed_until_ready(pods, pod).await;
    let status = pods.get(pod).await.unwrap().status.unwrap();
    status.pod_ip.unwrap().parse().unwrap()
}

async fn has_phase(pods: &Api<Pod>, pod: &str, phase: &str) {
    loop {
        let status = pods.get(pod).await.unwrap().status.unwrap();
        if status.phase.as_deref() == Some(phase) {
            return;
        }
        sleep(Duration::from_millis(200)).await;
    }
}

const fn id(run: &Run) -> Uuid {
    Uuid::from_u128(run.id.get())
}

fn name(run: &Run, pod: &str) -> String {
    format!("run-{}-{pod}", id(run))
}

#[tokio::test]
async fn a_run_gets_exactly_the_pods_that_its_job_needs() {
    let cluster = Cluster::connect().await;
    for (run, pods) in [
        (run(Job::Plan), vec!["work"]),
        (run(Job::LiveCheck), vec!["checks"]),
        (check(), vec!["checks", "product"]),
    ] {
        let names: Vec<_> = pods.iter().map(|pod| name(&run, pod)).collect();
        for _ in 0..2 {
            cluster.pods.start(&product("poggle"), &run).await.unwrap();
            assert_eq!(cluster.names(&run).await, names);
            assert_eq!(cluster.state(&run).await, Some(PodState::Running));
        }
    }
}

#[tokio::test]
async fn a_run_without_one_of_its_pods_is_over_and_leaves_nothing() {
    let cluster = Cluster::connect().await;
    for lost in ["product", "checks"] {
        let run = check();
        cluster.pods.start(&product("poggle"), &run).await.unwrap();
        cluster
            .all()
            .delete(&name(&run, lost), &DeleteParams::default())
            .await
            .unwrap();
        cluster.becomes(&run, Some(PodState::Exited)).await;
        cluster.pods.remove(run.id).await.unwrap();
        cluster.becomes(&run, None).await;
    }
}

#[tokio::test]
async fn the_product_has_an_address_while_it_runs_and_the_real_geo_knows_its_command() {
    let cluster = Cluster::connect().await;
    let pods = KubernetesProductPods::new(cluster.core.clone());
    let run = check();
    assert_eq!(pods.address(run.id).await.unwrap(), None);
    cluster.pods.start(&product("poggle"), &run).await.unwrap();
    let name = name(&run, "product");
    let ip = listening_address(&cluster.all(), &name).await;
    let address = SocketAddr::new(ip, PRODUCT_PORT);
    assert_eq!(pods.address(run.id).await.unwrap(), Some(address));

    let spec = cluster.all().get(&name).await.unwrap().spec.unwrap();
    let command = spec.containers.into_iter().next().unwrap().command.unwrap();
    let mut geo = Command::new(geo())
        .args(command.iter().skip(1))
        .kill_on_drop(true)
        .spawn()
        .unwrap();
    while TcpStream::connect(("127.0.0.1", PRODUCT_PORT))
        .await
        .is_err()
    {
        assert_eq!(geo.try_wait().unwrap(), None);
        sleep(Duration::from_millis(200)).await;
    }

    cluster.pods.remove(run.id).await.unwrap();
    while pods.address(run.id).await.unwrap().is_some() {
        sleep(Duration::from_millis(200)).await;
    }
}

#[tokio::test]
async fn a_run_works_until_its_checks_end() {
    let cluster = Cluster::connect().await;
    let run = check();
    cluster.pods.start(&product("poggle"), &run).await.unwrap();
    cluster.end(&name(&run, "product")).await;
    assert_eq!(cluster.state(&run).await, Some(PodState::Running));
    cluster.end(&name(&run, "checks")).await;
    assert_eq!(cluster.state(&run).await, Some(PodState::Exited));
}

#[tokio::test]
async fn a_run_is_over_when_kubernetes_takes_its_product_away() {
    let cluster = Cluster::connect().await;
    let run = check();
    cluster.pods.start(&product("poggle"), &run).await.unwrap();
    cluster.has_phase(&name(&run, "product"), "Running").await;
    let taken = json!({
        "type": "DisruptionTarget",
        "status": "True",
        // Kubernetes takes back a condition that is older than two minutes, or has no time.
        "lastTransitionTime": Timestamp::now().to_string(),
    });
    cluster
        .all()
        .patch_status(
            &name(&run, "product"),
            &PatchParams::default(),
            &Patch::Strategic(json!({"status": {"conditions": [taken]}})),
        )
        .await
        .unwrap();
    assert_eq!(cluster.state(&run).await, Some(PodState::Exited));
}

#[tokio::test]
async fn a_run_without_its_image_is_over() {
    let cluster = Cluster::connect().await;
    let run = run(Job::Plan);
    cluster.pods.start(&product("missing"), &run).await.unwrap();
    cluster.becomes(&run, Some(PodState::Exited)).await;
}

#[tokio::test]
async fn removing_a_run_leaves_the_others_alone() {
    let cluster = Cluster::connect().await;
    let (gone, stays) = (check(), check());
    for run in [&gone, &stays] {
        cluster.pods.start(&product("poggle"), run).await.unwrap();
    }
    for _ in 0..2 {
        cluster.pods.remove(gone.id).await.unwrap();
        cluster.becomes(&gone, None).await;
    }
    assert_eq!(cluster.state(&stays).await, Some(PodState::Running));
}

#[tokio::test]
async fn no_answer_is_an_error_and_not_an_empty_list() {
    let nobody = Config::new("http://127.0.0.1:9".parse().unwrap());
    let pods = pods_of(Client::try_from(nobody).unwrap());
    pods.list().await.unwrap_err();
}

#[tokio::test]
async fn a_pod_has_no_rights_and_has_limits() {
    let cluster = Cluster::connect().await;
    let (check, plan) = (check(), run(Job::Plan));
    for run in [&check, &plan] {
        cluster.pods.start(&product("poggle"), run).await.unwrap();
    }
    let pods: [(_, _, &[_]); 3] = [
        (&check, "product", &[]),
        (&check, "checks", &["core"]),
        (&plan, "work", &["core", "gateway"]),
    ];
    for (run, pod, audiences) in pods {
        let saved = cluster.all().get(&name(run, pod)).await.unwrap();
        let mut spec = serde_json::to_value(saved.spec).unwrap();
        // Kubernetes adds these by itself.
        for added in [
            "dnsPolicy",
            "enableServiceLinks",
            "nodeName",
            "preemptionPolicy",
            "priority",
            "schedulerName",
            "serviceAccount",
            "tolerations",
        ] {
            spec.as_object_mut().unwrap().remove(added);
        }
        assert_eq!(spec, spec_of(pod, audiences));

        let labels = json!({
            "app.kubernetes.io/name": "geonosis",
            "app.kubernetes.io/component": pod,
            "app.kubernetes.io/managed-by": "geonosis",
            "geonosis/run": id(run),
        });
        assert_eq!(json!(saved.metadata.labels), labels);
    }
}

fn spec_of(pod: &str, audiences: &[&str]) -> Value {
    let geo = if pod == "product" {
        with_product()
    } else {
        with_geo()
    };
    let mut container = json!({
        "image": "geonosis.test/poggle",
        "imagePullPolicy": "Never",
        "name": pod,
        "resources": {
            "limits": {"cpu": "1", "ephemeral-storage": "64Mi", "memory": "128Mi"},
            "requests": {"cpu": "100m", "ephemeral-storage": "64Mi", "memory": "128Mi"},
        },
        "securityContext": {
            "allowPrivilegeEscalation": false,
            "capabilities": {"drop": ["ALL"]},
        },
        "terminationMessagePath": "/dev/termination-log",
        "terminationMessagePolicy": "File",
    });
    add(&mut container, geo);
    let mut spec = json!({
        "activeDeadlineSeconds": 3600,
        "automountServiceAccountToken": false,
        "containers": [container],
        "restartPolicy": "Never",
        "runtimeClassName": "gvisor",
        "serviceAccountName": "run",
        "securityContext": {
            "runAsGroup": 1000,
            "runAsNonRoot": true,
            "runAsUser": 1000,
            "seccompProfile": {"type": "RuntimeDefault"},
        },
        "terminationGracePeriodSeconds": 1,
    });
    let mut volumes = vec![json!({"name": "work", "emptyDir": {}})];
    if pod != "product" {
        let token = |audience| {
            json!({"serviceAccountToken": {
                "audience": audience,
                "expirationSeconds": 600,
                "path": audience,
            }})
        };
        let tokens: Vec<_> = audiences.iter().map(token).collect();
        volumes.extend([
            json!({"name": "home", "emptyDir": {}}),
            json!({"name": "tokens", "projected": {"defaultMode": 0o644, "sources": tokens}}),
        ]);
    }
    add(&mut spec, json!({"volumes": volumes}));
    spec
}

fn with_product() -> Value {
    json!({
        "command": [
            "geo", "serve-product", "--build", "make $$(OUT)", "--program", "out/poggle",
            "--closed", "10.42.0.1:4001", "--closed", "10.42.0.1:4002",
        ],
        "workingDir": "/work",
        "volumeMounts": [{"name": "work", "mountPath": "/work"}],
    })
}

fn with_geo() -> Value {
    json!({
        "command": ["geo", "work"],
        "workingDir": "/work",
        "env": [
            {"name": "GEONOSIS_ADDRESS", "value": "http://10.42.0.1:4001"},
            {"name": "GEONOSIS_GATEWAY", "value": "http://10.42.0.1:4002"},
            {"name": "GEONOSIS_GATEWAY_TOKEN_FILE", "value": "/run/geonosis/gateway"},
            {"name": "GEONOSIS_TOKEN_FILE", "value": "/run/geonosis/core"},
            {"name": "HOME", "value": "/home/geo"},
        ],
        "volumeMounts": [
            {"name": "work", "mountPath": "/work"},
            {"name": "home", "mountPath": "/home/geo"},
            {"name": "tokens", "mountPath": "/run/geonosis", "readOnly": true},
        ],
    })
}

fn add(object: &mut Value, mut more: Value) {
    let more = more.as_object_mut().unwrap();
    object.as_object_mut().unwrap().append(more);
}

#[tokio::test]
async fn geo_starts_with_its_settings_and_tokens_in_an_empty_folder() {
    let cluster = Cluster::connect().await;
    for (run, pod) in [(run(Job::Plan), "work"), (check(), "checks")] {
        cluster.pods.start(&product("poggle"), &run).await.unwrap();
        let shown = cluster.geo_shows(&run, pod).await;
        let token = |audience: &str| {
            let start = format!("/run/geonosis/{audience}: ");
            shown.lines().find_map(|line| line.strip_prefix(&start))
        };
        let (core, gateway) = (token("core").unwrap(), token("gateway").unwrap());
        let expected = format!(
            "geo work\n\
             GEONOSIS_ADDRESS=http://10.42.0.1:4001\n\
             GEONOSIS_GATEWAY=http://10.42.0.1:4002\n\
             GEONOSIS_GATEWAY_TOKEN_FILE=/run/geonosis/gateway\n\
             GEONOSIS_TOKEN_FILE=/run/geonosis/core\n\
             HOME=/home/geo\n\
             /work holds 0 files\n\
             /work is writable\n\
             /home/geo holds 0 files\n\
             /home/geo is writable\n\
             /run/geonosis/core: {core}\n\
             /run/geonosis/gateway: {gateway}\n",
        );
        assert_eq!(shown, expected);

        let tokens = cluster.tokens();
        let whose = async |held, audience| tokens.run(held, audience).await.unwrap();
        assert_eq!(whose(core, Audience::Core).await, Some(run.id));
        assert_eq!(whose(core, Audience::Gateway).await, None);
        if run.job.facts().role.is_some() {
            assert_eq!(whose(gateway, Audience::Gateway).await, Some(run.id));
            assert_eq!(whose(gateway, Audience::Core).await, None);
        } else {
            assert_eq!(gateway, "");
        }
    }
}

#[tokio::test]
async fn only_a_pod_of_a_run_proves_who_it_is() {
    let cluster = Cluster::connect().await;
    let run = run(Job::Plan);
    cluster.pods.start(&product("poggle"), &run).await.unwrap();
    let pod = cluster.all().get(&name(&run, "work")).await.unwrap();
    let mut stranger: Pod = serde_json::from_value(json!({
        "metadata": {
            "name": name(&run, "product"),
            "annotations": {"geonosis/pods-of-run": "1"},
        },
        "spec": spec_of("product", &[]),
    }))
    .unwrap();
    stranger.spec.as_mut().unwrap().service_account_name = Some("core".to_owned());
    let stranger = cluster
        .all()
        .create(&PostParams::default(), &stranger)
        .await;

    let good = cluster.token("run", Some(&pod)).await;
    let tokens = cluster.tokens();
    let whose = async |token: &str| tokens.run(token, Audience::Core).await.unwrap();
    assert_eq!(whose(&good).await, Some(run.id));
    let (start, _) = good.rsplit_once('.').unwrap();
    for wrong in [
        cluster.token("run", None).await,
        cluster.token("core", Some(&stranger.unwrap())).await,
        format!("{start}.c2lnbmF0dXJl"),
        "nonsense".to_owned(),
    ] {
        assert_eq!(whose(&wrong).await, None);
    }

    cluster.pods.remove(run.id).await.unwrap();
    // Kubernetes remembers a good answer for some seconds.
    while whose(&good).await.is_some() {
        sleep(Duration::from_millis(200)).await;
    }
}

#[tokio::test]
async fn a_cluster_that_does_not_answer_says_nothing_about_a_token() {
    let nobody = Config::new("http://127.0.0.1:9".parse().unwrap());
    let tokens = KubernetesTokens::new(Client::try_from(nobody).unwrap());
    tokens.run("any", Audience::Core).await.unwrap_err();
}

/// Kubernetes replaces a token in the same way as this note, but only after minutes.
#[tokio::test]
async fn a_pod_sees_what_kubernetes_changes_beside_its_tokens() {
    let cluster = Cluster::connect().await;
    let note = |text| json!({"metadata": {"annotations": {"note": text}}});
    let command =
        "cd /run/geonosis; grep old note; until grep new note 2>/dev/null; do sleep 0.2; done";
    let pod = cluster
        .copy("work", command, |pod| {
            pod.annotations_mut()
                .insert("note".to_owned(), "old".to_owned());
            let source = json!({"downwardAPI": {"items": [{
                "path": "note",
                "fieldRef": {"fieldPath": "metadata.annotations['note']"},
            }]}});
            let volumes = pod.spec.as_mut().unwrap().volumes.as_mut().unwrap();
            let tokens = volumes
                .iter_mut()
                .find_map(|volume| volume.projected.as_mut());
            let sources = tokens.unwrap().sources.as_mut().unwrap();
            sources.push(serde_json::from_value(source).unwrap());
        })
        .await;
    cluster.has_phase(&pod, "Running").await;
    while cluster.log(&pod).await != "old\n" {
        sleep(Duration::from_millis(200)).await;
    }
    cluster
        .all()
        .patch(&pod, &PatchParams::default(), &Patch::Merge(note("new")))
        .await
        .unwrap();
    cluster.has_phase(&pod, "Succeeded").await;
    assert_eq!(cluster.log(&pod).await, "old\nnew\n");
}

#[tokio::test]
async fn the_product_gets_a_folder_but_no_token_and_no_setting() {
    let cluster = Cluster::connect().await;
    let command = "ls -d /run/geonosis 2>/dev/null; env | grep GEONOSIS; touch new; ls -d $PWD/*";
    assert_eq!(
        cluster.prints("product", command, |_| ()).await,
        "/work/new\n"
    );
}

#[tokio::test]
async fn a_pod_has_its_own_kernel_and_no_rights() {
    let cluster = Cluster::connect().await;
    let printed = cluster
        .prints("product", "cat /proc/version; id -u", |_| ())
        .await;
    assert!(printed.contains("gvisor"), "{printed}");
    assert!(printed.ends_with("\n1000\n"), "{printed}");
}

fn without_gvisor(pod: &mut Pod) {
    pod.spec.as_mut().unwrap().runtime_class_name = None;
}

#[tokio::test]
async fn a_pod_cannot_write_on_the_disk_of_the_machine() {
    let cluster = Cluster::connect().await;
    let command = "echo out >/dev/termination-log";
    assert_eq!(
        message(&cluster.ended("product", command, |_| ()).await),
        None
    );

    let pod = cluster.ended("product", command, without_gvisor).await;
    assert_eq!(message(&pod), Some("out\n"));
}

/// What Kubernetes read from the only file of the machine that a pod can write.
fn message(pod: &Pod) -> Option<&str> {
    let containers = pod.status.as_ref()?.container_statuses.as_ref()?;
    let ended = containers.first()?.state.as_ref()?.terminated.as_ref()?;
    ended.message.as_deref()
}

/// Tries all addresses at once, and prints the ones that answer.
fn probe(addresses: &BTreeSet<String>) -> String {
    let tries = addresses.iter().map(|address| {
        let target = address.replace(':', " ");
        format!("nc -w 3 {target} </dev/null >/dev/null 2>&1 && echo {address} & ")
    });
    tries.chain(["wait".to_owned()]).collect()
}

fn answered(printed: &str) -> BTreeSet<String> {
    printed.split_whitespace().map(str::to_owned).collect()
}

#[tokio::test]
async fn a_pod_reaches_only_core_and_the_gateway() {
    let cluster = Cluster::connect().await;
    let nodes: Api<Node> = Api::all(cluster.admin.clone());
    let node = nodes.list(&ListParams::default()).await.unwrap().items;
    let status = node.first().unwrap().status.as_ref().unwrap();
    let machine = &status.addresses.as_ref().unwrap().first().unwrap().address;

    let open = BTreeSet::from([
        format!("{machine}:4001"),
        format!("{machine}:4002"),
        "10.42.0.1:4001".to_owned(),
        "10.42.0.1:4002".to_owned(),
    ]);
    let closed = BTreeSet::from([
        format!("{machine}:4000"),
        format!("{machine}:6443"),
        format!("{machine}:10250"),
        format!("{machine}:{PRODUCT_PORT}"),
        "10.43.0.1:443".to_owned(),
        "169.254.169.254:4001".to_owned(),
        "169.254.169.254:4002".to_owned(),
        format!("169.254.169.254:{PRODUCT_PORT}"),
    ]);
    let mut everything = &open | &closed;

    // The network of the pods exists only after the first pod.
    let other = cluster.listening_pod("work").await;
    let on_machine = json!({"hostNetwork": true});
    let from_machine = cluster
        .elsewhere_prints(&probe(&everything), on_machine)
        .await;
    assert_eq!(answered(&from_machine), everything);

    everything.insert(format!("{other}:4001"));
    let command = probe(&everything);
    let (with_gvisor, without) = join!(
        cluster.prints("work", &command, |_| ()),
        cluster.prints("work", &command, without_gvisor),
    );
    assert_eq!(answered(&with_gvisor), open);
    assert_eq!(answered(&without), open);
}

/// A policy starts a moment after its pod.
fn probe_until(addresses: &BTreeSet<String>, open: &BTreeSet<String>) -> String {
    let probe = probe(addresses);
    let open: Vec<&str> = open.iter().map(String::as_str).collect();
    format!(
        "for try in $(seq 15); do found=$({{ {probe}; }} | sort | xargs)
        [ \"$found\" = \"{}\" ] && break; sleep 1; done; echo $found",
        open.join(" "),
    )
}

#[tokio::test]
async fn only_the_checks_reach_the_product() {
    let cluster = Cluster::connect().await;
    let (work, product, checks) = join!(
        cluster.listening_pod("work"),
        cluster.listening_pod("product"),
        cluster.listening_pod("checks"),
    );
    let on = |address: IpAddr, ports: [u16; 2]| ports.map(|port| format!("{address}:{port}"));
    let machine = on(addresses().core.ip(), [4001, 4002]);
    let pods = [work, product, checks].map(|pod| on(pod, [4001, PRODUCT_PORT]));
    let everything = pods.into_iter().flatten().chain(machine.clone()).collect();

    let for_work = BTreeSet::from(machine);
    let mut for_checks = for_work.clone();
    for_checks.insert(format!("{product}:{PRODUCT_PORT}"));
    let sees = async |pod: &str, open: &BTreeSet<String>| {
        let command = probe_until(&everything, open);
        answered(&cluster.prints(pod, &command, |_| ()).await)
    };
    let nothing = BTreeSet::new();
    let (from_work, from_product, from_checks) = join!(
        sees("work", &for_work),
        sees("product", &nothing),
        sees("checks", &for_checks),
    );
    assert_eq!(from_work, for_work);
    assert_eq!(from_product, nothing);
    assert_eq!(from_checks, for_checks);
}

#[tokio::test]
async fn one_port_is_open_between_pods_before_a_policy_starts() {
    let cluster = Cluster::connect().await;
    let in_gvisor = || json!({"runtimeClassName": "gvisor"});
    let (pods, name) = cluster.start_elsewhere("geo", in_gvisor()).await;
    let other = listening_address(&pods, &name).await;

    let at = |port: u16| format!("{other}:{port}");
    let everything = [4000, 4001, 4002, PRODUCT_PORT].map(at).into();
    let from_product_port = format!(
        "for port in 4001 {PRODUCT_PORT}; do
        nc -p {PRODUCT_PORT} -w 3 {other} $port </dev/null && echo as-product:$port; done"
    );
    let command = format!("{}; {from_product_port}; true", probe(&everything));
    let printed = cluster.elsewhere_prints(&command, in_gvisor()).await;
    let expected = [at(PRODUCT_PORT), format!("as-product:{PRODUCT_PORT}")];
    assert_eq!(answered(&printed), expected.into());
}

#[tokio::test]
async fn the_image_of_a_run_stays_when_its_name_moves() {
    let cluster = Cluster::connect().await;
    let mut poggle = product("poggle");
    poggle.image = "geonosis.test/moves".to_owned();
    let image_of = async |run: &Run| {
        cluster.pods.start(&poggle, run).await.unwrap();
        loop {
            let pods = cluster.pods.list().await.unwrap();
            if let Some(image) = &pods[&run.id].image {
                return image.clone();
            }
            sleep(Duration::from_millis(200)).await;
        }
    };
    let (before, after) = (check(), check());
    let first = image_of(&before).await;
    move_image("geonosis.test/other", "geonosis.test/moves").await;
    let second = image_of(&after).await;
    assert_ne!(first, second);
    assert_eq!(image_of(&before).await, first);
}

async fn move_image(from: &str, to: &str) {
    let machine = env::var("GEONOSIS_TEST_K3S").unwrap();
    let names = [from, to].map(|name| format!("{name}:latest"));
    let moved = Command::new("docker")
        .args(["exec", &machine, "ctr", "--namespace", "k8s.io"])
        .args(["images", "tag", "--force"])
        .args(names)
        .status()
        .await;
    assert!(moved.unwrap().success());
}

#[tokio::test]
async fn core_has_no_other_rights() {
    let cluster = Cluster::connect().await;
    let is_refused = |error: Error| matches!(error, Error::Api(status) if status.is_forbidden());

    let accounts: Api<ServiceAccount> = Api::namespaced(cluster.core.clone(), NAMESPACE);
    let token = accounts
        .create_token_request("run", &PostParams::default(), &TokenRequest::default())
        .await;
    assert!(is_refused(token.unwrap_err()));

    let elsewhere: Api<Pod> = Api::namespaced(cluster.core.clone(), "kube-system");
    let seen = elsewhere.list(&ListParams::default()).await;
    assert!(is_refused(seen.unwrap_err()));

    let runs: Api<Pod> = Api::namespaced(cluster.core, NAMESPACE);
    let mut powerful: Pod = serde_json::from_value(json!({
        "metadata": {"name": "powerful"},
        "spec": spec_of("product", &[]),
    }))
    .unwrap();
    powerful.spec.as_mut().unwrap().host_network = Some(true);
    let created = runs.create(&PostParams::default(), &powerful).await;
    assert!(is_refused(created.unwrap_err()));
}

#[sqlx::test]
async fn the_program_works_on_its_products_and_goes_on_after_a_stop(pool: PgPool) {
    let cluster = Cluster::connect().await;
    let mut work = Work::new(pool.clone()).await;
    work.until_asked().await;
    work.say_yes().await;
    let repos = ["ada/poggle", "ada/site", "ada/poggle-checks"].map(|it| Repo::parse(it).unwrap());
    let github = GitHost::new(&repos.each_ref(), &KEY).await;
    for repo in &repos {
        github.set_main(repo, &github.commit(repo, &[], "Start", &[("a", b"1")]));
    }
    let settings = Folder::new(&[("poggle", PRODUCT), ("shop", PRODUCT)]);
    let (key, kubeconfig) = (settings.0.join("key.pem"), settings.0.join("kubeconfig"));
    fs::write(&key, &*KEY).unwrap();
    fs::write(&kubeconfig, cluster.kubeconfig_of_core().await).unwrap();
    let database = pool.connect_options().to_url_lossy();
    let start = || {
        with_core(database.as_str(), &settings, &key)
            .env("GEONOSIS_KUBECONFIG", &kubeconfig)
            .env("GEONOSIS_GITHUB_API", &github.address)
            .spawn()
            .unwrap()
    };
    let started = async || -> BTreeSet<Uuid> {
        let runs = sqlx::query_scalar("select id from run where status = 'started'");
        let runs = runs.fetch_all(&pool).await.unwrap();
        runs.into_iter().collect()
    };
    let wait_for_runs = async |core: &mut Child, count| {
        while started().await.len() < count {
            assert_eq!(core.try_wait().unwrap(), None);
            sleep(Duration::from_millis(50)).await;
        }
    };

    let mut first = start();
    wait_for_runs(&mut first, 1).await;
    let id = first.id().unwrap().to_string();
    let open = started().await;
    let sent = Command::new("kill").args(["-TERM", &id]).status().await;
    assert!(sent.unwrap().success());
    assert!(first.wait().await.unwrap().success());

    work.issue_of("shop").await;
    let mut second = start();
    while work
        .number("select count(image) from run where status = 'started'")
        .await
        < 2
    {
        assert_eq!(second.try_wait().unwrap(), None);
        sleep(Duration::from_millis(50)).await;
    }
    second.kill().await.unwrap();
    let runs = started().await;
    assert!(runs.is_superset(&open));
    let pods = cluster.pods.list().await.unwrap();
    for run in runs {
        let run = RunId::new(run.as_u128());
        assert_eq!(pods[&run].state, PodState::Running);
        cluster.pods.remove(run).await.unwrap();
    }
}
