"""`geo` and the real Claude Code, as they work in a pod."""

import subprocess
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest

from runs import token
from standins import Core, Provider

REPO = "ada/poggle"
RUN = "00000000-0000-0000-0000-000000000007"


def git(folder: Path, *arguments: str) -> str:
    return subprocess.check_output(["git", *arguments], cwd=folder, text=True).strip()


@dataclass
class Pod:
    folder: Path
    remote: Path
    gateway_token: Path

    def start(self) -> subprocess.Popen[bytes]:
        environment = {
            "PATH": "/usr/local/bin:/usr/bin:/bin",
            "HOME": str(self.folder),
            # Claude Code refuses to work as root without it, and test.sh can run as root.
            "IS_SANDBOX": "1",
            "GEONOSIS_ADDRESS": "http://127.0.0.1:9001",
            "GEONOSIS_TOKEN_FILE": str(self.gateway_token),
            "GEONOSIS_GATEWAY": "http://gateway:4000",
            "GEONOSIS_GATEWAY_TOKEN_FILE": str(self.gateway_token),
        }
        return subprocess.Popen(["geo", "work"], cwd=self.folder, env=environment)


@pytest.fixture
def pod(tmp_path: Path, core: Core, provider: Provider, run: str) -> Pod:
    folder, remote = tmp_path / "pod", tmp_path / "core" / REPO
    folder.mkdir()
    remote.mkdir(parents=True)
    git(remote, "init", "--quiet", "--bare")
    tree = git(remote, "hash-object", "-t", "tree", "-w", "/dev/null")
    ada = ("-c", "user.name=Ada", "-c", "user.email=ada@example.com")
    base = git(remote, *ada, "commit-tree", "-m", "first", tree)
    git(remote, "update-ref", "refs/heads/main", base)
    gateway_token = tmp_path / "gateway-token"
    gateway_token.write_text(run)
    provider.go_on.set()
    core.repos = tmp_path / "core"
    core.assignment = {
        "run": RUN,
        "job": "build",
        "code": [{"repo": REPO, "commit": base}],
        "work": {
            "kind": "prompt",
            "agent": {
                "role": "builder",
                "harness": "claude-code",
                "provider": "anthropic",
                "model": "claude-asked",
                "effort": "high",
            },
            "prompt": "secret-prompt",
        },
        "expires_at": (datetime.now(UTC) + timedelta(minutes=2)).isoformat(),
    }
    return Pod(folder, remote, gateway_token)


def end(geo: subprocess.Popen[bytes]) -> None:
    """Wait, but not for all the retries of Claude Code when something is wrong."""
    try:
        assert geo.wait(60) == 0
    finally:
        geo.kill()


def test_builds_a_change(pod: Pod, provider: Provider, core: Core) -> None:
    provider.commands = ["env > environment && git add . && git commit --quiet --message 'Fold constants'"]
    end(pod.start())
    commit = git(pod.remote, "rev-parse", f"refs/heads/runs/{RUN}")
    [handed_in] = core.handed_in
    assert handed_in["cost_micro_usd"] > 0
    assert handed_in == {
        "result": {"kind": "built", "code": [{"repo": REPO, "commit": commit}]},
        "summary": "secret-answer",
        "model_answered": "claude-answered",
        "cost_micro_usd": handed_in["cost_micro_usd"],
    }
    assert git(pod.remote, "log", "--format=%s", commit) == "Fold constants\nfirst"
    assert {received.body["model"] for received in provider.received} == {"claude-asked"}
    assert pod.gateway_token.read_text() not in git(pod.remote, "show", f"{commit}:environment")


def test_goes_on_with_a_new_token(pod: Pod, provider: Provider, core: Core) -> None:
    provider.commands = ["git commit --quiet --allow-empty --message empty"]
    core.ended.add("run-1")
    geo = pod.start()
    assert core.refused.wait(30)
    pod.gateway_token.write_text(token(sub="run-2"))
    end(geo)
    assert [handed_in["result"]["kind"] for handed_in in core.handed_in] == ["built"]


def test_hands_in_a_refusal_and_asks_no_other_model(pod: Pod, provider: Provider, core: Core) -> None:
    provider.refuses = True
    end(pod.start())
    [handed_in] = core.handed_in
    assert handed_in["result"] == {"kind": "refused"}
    assert {received.body["model"] for received in provider.received} == {"claude-asked"}
