use std::{collections::BTreeSet, env, net::SocketAddr, time::Duration};

use k8s_openapi::api::{
    authentication::v1::{TokenRequest, TokenRequestSpec, TokenReview, TokenReviewSpec},
    core::v1::{Node, Pod, ServiceAccount},
};
use kernel::{
    ids::{PersonId, RunId},
    products::ProductName,
    runs::{Job, Moment, Place, Run, Status},
};
use kube::{
    Api, Client, Config, Error, ResourceExt,
    api::{DeleteParams, ListParams, LogParams, Patch, PatchParams, PostParams},
    config::{AuthInfo, KubeConfigOptions, Kubeconfig},
};
use serde_json::{Value, json};
use server::{
    kubernetes::{Addresses, KubernetesPods, PodSize},
    products::Product,
    reconciler::{PodState, Pods as _},
};
use tokio::{join, time::sleep};
use uuid::Uuid;

use crate::work::{commit, repo};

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
        checks_repo: repo(),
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
    }
}

/// It has two pods, one for the product and one for the checks.
fn check() -> Run {
    run(Job::TryChecks { checks: commit(1) })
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
        let request = TokenRequest {
            spec: Some(TokenRequestSpec::default()),
            ..TokenRequest::default()
        };
        let accounts: Api<ServiceAccount> = Api::namespaced(admin.clone(), NAMESPACE);
        let answer = accounts
            .create_token_request("core", &PostParams::default(), &request)
            .await
            .unwrap();
        config.auth_info = AuthInfo {
            token: answer.status.unwrap().token.map(Into::into),
            ..AuthInfo::default()
        };
        let core = Client::try_from(config).unwrap();
        Self {
            pods: pods_of(core.clone()),
            core,
            admin,
        }
    }

    fn all(&self) -> Api<Pod> {
        Api::namespaced(self.admin.clone(), NAMESPACE)
    }

    async fn state(&self, run: &Run) -> Option<PodState> {
        self.pods.list().await.unwrap().get(&run.id).copied()
    }

    async fn becomes(&self, run: &Run, state: Option<PodState>) {
        while self.state(run).await != state {
            sleep(Duration::from_millis(200)).await;
        }
    }

    async fn names(&self, run: &Run) -> Vec<String> {
        let id = Uuid::from_u128(run.id.get());
        let of_run = ListParams::default().labels(&format!("run={id}"));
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
    async fn copy(
        &self,
        (run, pod): (&Run, &str),
        command: &str,
        change: impl FnOnce(&mut Pod),
    ) -> String {
        self.pods.start(&product("poggle"), run).await.unwrap();
        let mut copy = self.all().get(&name(run, pod)).await.unwrap();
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

    /// The same for the pod of a product, until the command ends.
    async fn ended(&self, command: &str, change: impl FnOnce(&mut Pod)) -> Pod {
        let name = self.copy((&check(), "product"), command, change).await;
        self.has_phase(&name, "Succeeded").await;
        self.all().get(&name).await.unwrap()
    }

    async fn prints(&self, command: &str, change: impl FnOnce(&mut Pod)) -> String {
        let pod = self.ended(command, change).await;
        self.log(&pod.name_any()).await
    }

    async fn log(&self, pod: &str) -> String {
        self.all().logs(pod, &LogParams::default()).await.unwrap()
    }

    /// Runs this command on the network of the machine, where no wall stands.
    async fn machine_prints(&self, command: &str) -> String {
        let pod: Pod = serde_json::from_value(json!({
            "metadata": {"generateName": "machine-"},
            "spec": {
                "hostNetwork": true,
                "restartPolicy": "Never",
                "containers": [{
                    "name": "machine",
                    "image": "geonosis.test/poggle",
                    "imagePullPolicy": "Never",
                    "command": ["sh", "-c", command],
                }],
            },
        }))
        .unwrap();
        let pods: Api<Pod> = Api::namespaced(self.admin.clone(), "default");
        let created = pods.create(&PostParams::default(), &pod).await.unwrap();
        let name = created.name_any();
        has_phase(&pods, &name, "Succeeded").await;
        pods.logs(&name, &LogParams::default()).await.unwrap()
    }

    /// The address of a pod that proved to itself that it answers there.
    async fn listening_pod(&self) -> String {
        let run = run(Job::Plan);
        self.pods.start(&product("poggle"), &run).await.unwrap();
        self.geo_shows(&run, "work").await;
        let pod = self.all().get(&name(&run, "work")).await.unwrap();
        format!("{}:4001", pod.status.unwrap().pod_ip.unwrap())
    }

    /// What the stand-in for geo shows of its pod.
    async fn geo_shows(&self, run: &Run, pod: &str) -> String {
        let name = name(run, pod);
        self.has_phase(&name, "Running").await;
        loop {
            let log = self.log(&name).await;
            if let Some(shown) = log.strip_suffix("ready\n") {
                return shown.to_owned();
            }
            sleep(Duration::from_millis(200)).await;
        }
    }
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

fn name(run: &Run, pod: &str) -> String {
    format!("run-{}-{pod}", Uuid::from_u128(run.id.get()))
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
    let taken = json!({"type": "DisruptionTarget", "status": "True"});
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
            "serviceAccountName",
            "tolerations",
        ] {
            spec.as_object_mut().unwrap().remove(added);
        }
        assert_eq!(spec, spec_of(pod, audiences));
    }
}

fn spec_of(pod: &str, audiences: &[&str]) -> Value {
    let geo = if pod == "product" {
        json!({})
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
        "securityContext": {
            "fsGroup": 1000,
            "runAsGroup": 1000,
            "runAsNonRoot": true,
            "runAsUser": 1000,
            "seccompProfile": {"type": "RuntimeDefault"},
        },
        "terminationGracePeriodSeconds": 1,
    });
    if pod != "product" {
        let token = |audience| {
            json!({"serviceAccountToken": {
                "audience": audience,
                "expirationSeconds": 600,
                "path": audience,
            }})
        };
        let tokens: Vec<_> = audiences.iter().map(token).collect();
        let volumes = json!({"volumes": [
            {"name": "work", "emptyDir": {}},
            {"name": "home", "emptyDir": {}},
            {"name": "tokens", "projected": {"defaultMode": 0o644, "sources": tokens}},
        ]});
        add(&mut spec, volumes);
    }
    spec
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

/// What Kubernetes says of a token: the pod that holds it, and for whom it is.
async fn proven(cluster: &Cluster, token: &str) -> (String, Vec<String>) {
    let review = TokenReview {
        spec: TokenReviewSpec {
            token: token.to_owned(),
            audiences: Some(["core", "gateway"].map(str::to_owned).to_vec()),
        },
        ..TokenReview::default()
    };
    let reviews: Api<TokenReview> = Api::all(cluster.admin.clone());
    let answer = reviews.create(&PostParams::default(), &review).await;
    let status = answer.unwrap().status.unwrap();
    assert_eq!(status.error, None);
    let mut about = status.user.unwrap().extra.unwrap();
    let mut pod = about
        .remove("authentication.kubernetes.io/pod-name")
        .unwrap();
    (pod.remove(0), status.audiences.unwrap())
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

        let proof = |audience: &str| (name(&run, pod), vec![audience.to_owned()]);
        assert_eq!(proven(&cluster, core).await, proof("core"));
        if run.job.facts().role.is_some() {
            assert_eq!(proven(&cluster, gateway).await, proof("gateway"));
        } else {
            assert_eq!(gateway, "");
        }
    }
}

/// Kubernetes writes a new token after some minutes, in the same way as this note.
#[tokio::test]
async fn a_pod_sees_what_kubernetes_changes_beside_its_tokens() {
    let cluster = Cluster::connect().await;
    let note = |text| json!({"metadata": {"annotations": {"note": text}}});
    let command = "cd /run/geonosis; grep old note; until grep new note; do sleep 0.2; done";
    let pod = cluster
        .copy((&run(Job::Plan), "work"), command, |pod| {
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
async fn the_product_gets_no_token_and_no_setting() {
    let cluster = Cluster::connect().await;
    let command = "ls -d /run/geonosis /work 2>/dev/null; env | grep GEONOSIS; true";
    assert_eq!(cluster.prints(command, |_| ()).await, "");
}

#[tokio::test]
async fn a_pod_has_its_own_kernel_and_no_rights() {
    let cluster = Cluster::connect().await;
    let printed = cluster.prints("cat /proc/version; id -u", |_| ()).await;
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
    assert_eq!(message(&cluster.ended(command, |_| ()).await), None);

    let pod = cluster.ended(command, without_gvisor).await;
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
    printed.lines().map(str::to_owned).collect()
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
        "10.43.0.1:443".to_owned(),
        "169.254.169.254:4001".to_owned(),
        "169.254.169.254:4002".to_owned(),
    ]);
    let mut everything = &open | &closed;

    // The network of the pods exists only after the first pod.
    let other = cluster.listening_pod().await;
    // The same addresses answer the machine itself.
    let from_machine = cluster.machine_prints(&probe(&everything)).await;
    assert_eq!(answered(&from_machine), everything);

    everything.insert(other);
    let command = probe(&everything);
    let (with_gvisor, without) = join!(
        cluster.prints(&command, |_| ()),
        cluster.prints(&command, without_gvisor),
    );
    assert_eq!(answered(&with_gvisor), open);
    assert_eq!(answered(&without), open);
}

#[tokio::test]
async fn core_has_no_other_rights() {
    let cluster = Cluster::connect().await;
    let is_refused = |error: Error| matches!(error, Error::Api(status) if status.is_forbidden());

    let accounts: Api<ServiceAccount> = Api::namespaced(cluster.core.clone(), NAMESPACE);
    let token = accounts
        .create_token_request("default", &PostParams::default(), &TokenRequest::default())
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

#[tokio::test]
async fn trial_kubernetes_renews_the_token() {
    let cluster = Cluster::connect().await;
    let command = "cd /run/geonosis; first=$(cat core); date; \
        while [ \"$(cat core)\" = \"$first\" ]; do sleep 1; done; date; cat core";
    let name = cluster
        .copy((&run(Job::Plan), "work"), command, |_| ())
        .await;
    cluster.has_phase(&name, "Succeeded").await;
    let log = cluster.log(&name).await;
    let token = log.lines().last().unwrap();
    assert_eq!(proven(&cluster, token).await.0, name);
    let times: Vec<_> = log.lines().take(2).collect();
    assert_eq!(times, Vec::<&str>::new(), "the token was renewed");
}
