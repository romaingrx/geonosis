use std::{env, time::Duration};

use k8s_openapi::api::{
    authentication::v1::{TokenRequest, TokenRequestSpec},
    core::v1::{Pod, Secret, ServiceAccount},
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
    kubernetes::{KubernetesPods, PodSize},
    products::Product,
    reconciler::{PodState, Pods as _},
};
use tokio::time::sleep;
use uuid::Uuid;

use crate::work::{commit, repo};

const NAMESPACE: &str = "runs";
const SIZE: PodSize = PodSize {
    cpus: 1,
    memory_mb: 128,
    disk_mb: 64,
};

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
            pods: KubernetesPods::new(core.clone(), SIZE),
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
        loop {
            let status = self.all().get(pod).await.unwrap().status.unwrap();
            if status.phase.as_deref() == Some(phase) {
                return;
            }
            sleep(Duration::from_millis(200)).await;
        }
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

    /// Runs this command in a pod like those of core, except for the change, until it ends.
    async fn ended(&self, command: &str, change: impl FnOnce(&mut Pod)) -> Pod {
        let original = check();
        self.pods.start(&product("shell"), &original).await.unwrap();
        let name = name(&original, "product");
        let mut pod = self.all().get(&name).await.unwrap();
        self.pods.remove(original.id).await.unwrap();

        pod.metadata.name = Some(format!("{name}-copy"));
        pod.metadata.resource_version = None;
        pod.metadata.uid = None;
        let spec = pod.spec.as_mut().unwrap();
        spec.node_name = None;
        for container in &mut spec.containers {
            container.command = Some(["sh", "-c", command].map(str::to_owned).to_vec());
        }
        change(&mut pod);
        self.all()
            .create(&PostParams::default(), &pod)
            .await
            .unwrap();
        self.has_phase(&pod.name_any(), "Succeeded").await;
        self.all().get(&pod.name_any()).await.unwrap()
    }

    async fn prints(&self, command: &str, change: impl FnOnce(&mut Pod)) -> String {
        let pod = self.ended(command, change).await;
        self.all()
            .logs(&pod.name_any(), &LogParams::default())
            .await
            .unwrap()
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
            cluster.pods.start(&product("idle"), &run).await.unwrap();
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
        cluster.pods.start(&product("idle"), &run).await.unwrap();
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
    cluster.pods.start(&product("idle"), &run).await.unwrap();
    cluster.end(&name(&run, "product")).await;
    assert_eq!(cluster.state(&run).await, Some(PodState::Running));
    cluster.end(&name(&run, "checks")).await;
    assert_eq!(cluster.state(&run).await, Some(PodState::Exited));
}

#[tokio::test]
async fn a_run_is_over_when_kubernetes_takes_its_product_away() {
    let cluster = Cluster::connect().await;
    let run = check();
    cluster.pods.start(&product("idle"), &run).await.unwrap();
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
        cluster.pods.start(&product("idle"), run).await.unwrap();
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
    let pods = KubernetesPods::new(Client::try_from(nobody).unwrap(), SIZE);
    pods.list().await.unwrap_err();
}

#[tokio::test]
async fn a_pod_has_no_rights_and_has_limits() {
    let cluster = Cluster::connect().await;
    let run = check();
    cluster.pods.start(&product("idle"), &run).await.unwrap();
    for pod in ["product", "checks"] {
        let saved = cluster.all().get(&name(&run, pod)).await.unwrap();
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
        assert_eq!(spec, spec_of(pod));
    }
}

fn spec_of(pod: &str) -> Value {
    json!({
        "activeDeadlineSeconds": 3600,
        "automountServiceAccountToken": false,
        "containers": [{
            "image": "geonosis.test/idle",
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
        }],
        "restartPolicy": "Never",
        "runtimeClassName": "gvisor",
        "securityContext": {
            "runAsGroup": 1000,
            "runAsNonRoot": true,
            "runAsUser": 1000,
            "seccompProfile": {"type": "RuntimeDefault"},
        },
        "terminationGracePeriodSeconds": 1,
    })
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

#[tokio::test]
async fn a_pod_reaches_nothing_on_the_network() {
    let cluster = Cluster::connect().await;
    let command = "nc -w 5 $KUBERNETES_SERVICE_HOST $KUBERNETES_SERVICE_PORT </dev/null \
        && echo open || echo closed; tail -n +3 /proc/net/dev | cut -d: -f1 | tr -d ' '";
    assert_eq!(cluster.prints(command, |_| ()).await, "closed\nlo\n");

    let printed = cluster.prints(command, without_gvisor).await;
    assert!(printed.starts_with("open\n"), "{printed}");
}

#[tokio::test]
async fn core_has_no_other_rights() {
    let cluster = Cluster::connect().await;
    let is_refused = |error: Error| matches!(error, Error::Api(status) if status.is_forbidden());

    let secrets: Api<Secret> = Api::namespaced(cluster.core.clone(), NAMESPACE);
    let read = secrets.list(&ListParams::default()).await;
    assert!(is_refused(read.unwrap_err()));

    let elsewhere: Api<Pod> = Api::namespaced(cluster.core.clone(), "kube-system");
    let seen = elsewhere.list(&ListParams::default()).await;
    assert!(is_refused(seen.unwrap_err()));

    let runs: Api<Pod> = Api::namespaced(cluster.core, NAMESPACE);
    let mut powerful: Pod = serde_json::from_value(json!({
        "metadata": {"name": "powerful"},
        "spec": spec_of("work"),
    }))
    .unwrap();
    powerful.spec.as_mut().unwrap().host_network = Some(true);
    let created = runs.create(&PostParams::default(), &powerful).await;
    assert!(is_refused(created.unwrap_err()));
}
