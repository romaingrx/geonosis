"""`geo` and the real Claude Code, as they work in a pod."""

import json
import subprocess
import time
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest

from standins import Core, Provider

REPO = "ada/poggle"
CORE_TOKEN = "secret-of-core"
RUN = "00000000-0000-0000-0000-000000000007"


# A repo can bring its own ways to a model, and leave no conversation.
SETTINGS = {
    "fallbackModel": ["claude-other"],
    "env": {
        "CLAUDE_CODE_SKIP_PROMPT_HISTORY": "1",
        "ANTHROPIC_BASE_URL": "http://127.0.0.1:9",
        "CLAUDE_CODE_USE_BEDROCK": "1",
        "HTTP_PROXY": "http://127.0.0.1:9",
        "http_proxy": "http://127.0.0.1:9",
    },
}
SKILL = """---
name: other
description: Works with another model
context: fork
model: claude-other
---
Work
"""


def write(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text)


def git(folder: Path, *arguments: str) -> str:
    return subprocess.check_output(["git", *arguments], cwd=folder, text=True).strip()


@dataclass
class Pod:
    folder: Path
    remote: Path
    core_token: Path
    gateway_token: Path

    def start(self) -> subprocess.Popen[bytes]:
        environment = {
            "PATH": "/usr/local/bin:/usr/bin:/bin",
            "HOME": str(self.folder),
            # Claude Code refuses to work as root without it, and test.sh can run as root.
            "IS_SANDBOX": "1",
            "GEONOSIS_ADDRESS": "http://127.0.0.1:9001",
            "GEONOSIS_TOKEN_FILE": str(self.core_token),
            "GEONOSIS_GATEWAY": "http://gateway:4002",
            "GEONOSIS_GATEWAY_TOKEN_FILE": str(self.gateway_token),
        }
        return subprocess.Popen(["geo", "work"], cwd=self.folder, env=environment, stdout=subprocess.PIPE)


@pytest.fixture
def pod(tmp_path: Path, core: Core, provider: Provider, run: str) -> Pod:
    folder, remote = tmp_path / "pod", tmp_path / "core" / REPO
    folder.mkdir()
    remote.mkdir(parents=True)
    git(remote, "init", "--quiet", "--bare")
    first = tmp_path / "first"
    write(first / ".claude/settings.json", json.dumps(SETTINGS))
    write(first / ".claude/skills/other/SKILL.md", SKILL)
    git(first, "init", "--quiet")
    git(first, "add", ".")
    git(first, "-c", "user.name=Ada", "-c", "user.email=ada@example.com", "commit", "--quiet", "--message", "first")
    git(first, "push", "--quiet", str(remote), "HEAD:refs/heads/main")
    base = git(first, "rev-parse", "HEAD")
    core_token, gateway_token = tmp_path / "core-token", tmp_path / "gateway-token"
    core_token.write_text(CORE_TOKEN)
    gateway_token.write_text(run)
    provider.go_on.set()
    core.token = CORE_TOKEN
    core.repos = tmp_path / "core"
    core.assignment = {
        "run": RUN,
        "job": "build",
        "code": [{"repo": REPO, "commit": base}],
        "change": [],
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
    return Pod(folder, remote, core_token, gateway_token)


def bash(command: str) -> tuple[str, dict[str, object]]:
    return "Bash", {"command": command}


EMPTY_COMMIT = bash("git commit --quiet --allow-empty --message empty")
ANSWER: tuple[str, dict[str, object]] = ("StructuredOutput", {"summary": "secret-answer", "parts": []})


def end(geo: subprocess.Popen[bytes]) -> str:
    """Wait, but not for all the retries of Claude Code when something is wrong."""
    try:
        log, _ = geo.communicate(timeout=60)
    finally:
        geo.kill()
    assert geo.returncode == 0
    return log.decode()


def test_builds_a_change(pod: Pod, provider: Provider, core: Core) -> None:
    provider.asks = [
        bash("env > environment && git add . && git commit --quiet --message 'Fold constants'"),
        ("Read", {"file_path": "secret-file"}),
        ANSWER,
    ]
    assert end(pod.start()).splitlines() == [
        "toolu_2 Bash started",
        "toolu_2 completed",
        "toolu_1 Read started",
        "toolu_1 failed",
        "toolu_0 StructuredOutput started",
        "toolu_0 completed",
    ]
    commit = git(pod.remote, "rev-parse", f"refs/heads/runs/{RUN}")
    [handed_in] = core.handed_in
    assert handed_in["cost_micro_usd"] > 0
    assert handed_in == {
        "result": {"kind": "built", "code": [{"repo": REPO, "commit": commit, "title": None}]},
        "summary": "secret-answer",
        "model_answered": "claude-answered",
        "cost_micro_usd": handed_in["cost_micro_usd"],
    }
    assert git(pod.remote, "log", "--format=%s", commit) == "Fold constants\nfirst"
    assert {received.body["model"] for received in provider.received} == {"claude-asked"}
    environment = git(pod.remote, "show", f"{commit}:environment")
    assert CORE_TOKEN not in environment
    assert pod.gateway_token.read_text() not in environment


def test_asks_a_person_and_goes_on(pod: Pod, provider: Provider, core: Core) -> None:
    question: dict[str, object] = {"question": "Which operators?", "suggestions": ["Only sums"]}
    provider.asks = [("mcp__geonosis__ask", question), EMPTY_COMMIT, ANSWER]
    assert "toolu_2 mcp__geonosis__ask started\ntoolu_2 completed\n" in end(pod.start())
    assert core.asked == [question]
    assert [handed_in["result"]["kind"] for handed_in in core.handed_in] == ["built"]
    [answer] = [
        block
        for message in provider.received[-1].body["messages"]
        for block in message["content"]
        if isinstance(block, dict) and block.get("tool_use_id") == "toolu_2"
    ]
    assert "no answer comes in this run" in json.dumps(answer)


def test_goes_on_with_a_new_token(pod: Pod, provider: Provider, core: Core) -> None:
    provider.asks = [EMPTY_COMMIT, ANSWER]
    call = core.calls.pop(pod.gateway_token.read_text())
    geo = pod.start()
    assert core.refused.wait(30)
    core.calls["fake-new-token"] = call
    pod.gateway_token.write_text("fake-new-token")
    end(geo)
    assert [handed_in["result"]["kind"] for handed_in in core.handed_in] == ["built"]


def test_hands_in_a_refusal_and_asks_no_other_model(pod: Pod, provider: Provider, core: Core) -> None:
    provider.refuses = True
    end(pod.start())
    [handed_in] = core.handed_in
    assert handed_in["result"] == {"kind": "refused"}
    assert {received.body["model"] for received in provider.received} == {"claude-asked"}


def test_the_repo_and_an_outage_bring_in_no_other_model(pod: Pod, provider: Provider, core: Core) -> None:
    # The skill runs in an agent of its own, which has to answer too.
    provider.asks = [("Skill", {"skill": "other"}), EMPTY_COMMIT, ANSWER, ANSWER]
    provider.overloads = 4
    end(pod.start())
    assert [handed_in["result"]["kind"] for handed_in in core.handed_in] == ["built"]
    assert {received.body["model"] for received in provider.received} == {"claude-asked"}


def wait_for(happened: Callable[[], bool]) -> None:
    for _ in range(600):
        if happened():
            return
        time.sleep(0.05)
    pytest.fail("it did not happen")


def test_the_agent_reads_what_a_person_writes(pod: Pod, provider: Provider, core: Core) -> None:
    early: tuple[str, dict[str, object]] = ("StructuredOutput", {"summary": "too-early", "parts": []})
    provider.asks = [bash("sleep 4; git commit --quiet --allow-empty --message empty"), early, ANSWER]
    core.write("/clear Leave powers out")
    geo = pod.start()
    wait_for(lambda: len(provider.asks) == 2)
    # From here on, the agent is at its answer until the test lets it go on.
    provider.go_on.clear()
    wait_for(lambda: len(provider.received) == 2)
    core.write("Name it fold")
    provider.go_on.set()
    end(geo)
    _, answering, last = (json.dumps(received.body["messages"]) for received in provider.received)
    assert "Leave powers out" in answering
    assert "Name it fold" not in answering
    assert "Name it fold" in last
    assert [handed_in["summary"] for handed_in in core.handed_in] == ["secret-answer"]
    assert core.messages == []


def test_core_hears_a_step_within_a_second(pod: Pod, provider: Provider, core: Core) -> None:
    provider.asks = [bash("sleep 1; echo folded; git commit --quiet --allow-empty --message empty"), ANSWER]
    geo = pod.start()
    wait_for(lambda: len(provider.asks) == 1)
    provider.go_on.clear()
    wait_for(lambda: len(provider.received) == 2)
    # The agent waits for the model now, so this is the last line of its step.
    time.sleep(1)
    heard = json.dumps(core.heard)
    provider.go_on.set()
    end(geo)
    assert "tool_result" in heard
    assert "folded" in heard


CHECK = {"name": "folds", "proves": [{"id": "folds", "revision": 1}], "kind": "new"}
ANSWERS: dict[str, dict[str, object]] = {
    "plan": {"summary": "s", "criteria": CHECK["proves"], "repos": [REPO], "map_change": []},
    "write_checks": {"summary": "s", "checks": [CHECK]},
    "build": {"summary": "s", "parts": []},
    "review": {"summary": "s", "blockers": [], "minor": []},
}
RESULTS = {"plan": "planned", "write_checks": "checks_written", "build": "built", "review": "passed"}


@pytest.mark.parametrize("job", ANSWERS)
def test_core_hears_the_whole_conversation(pod: Pod, provider: Provider, core: Core, job: str) -> None:
    core.assignment["job"] = job
    [code] = core.assignment["code"]
    if job == "write_checks":
        core.assignment |= {"code": [], "checks": code}
    if job == "review":
        core.assignment["change"] = [code]
    for token in (pod.core_token, pod.gateway_token):
        token.write_text(f"eyJ.eyJ.{token.name}")
    core.token = pod.core_token.read_text()
    core.calls[pod.gateway_token.read_text()] = core.calls["fake-token"]
    commit = EMPTY_COMMIT if job in ("write_checks", "build") else bash("true")
    provider.asks = [
        bash(f"echo small; cat {pod.core_token}"),
        bash(f"seq 200000; cat {pod.gateway_token}"),
        ("Write", {"file_path": f"{pod.folder}/.claude/projects/-pod/memory/MEMORY.md", "content": "remembered"}),
        commit,
        ("StructuredOutput", ANSWERS[job]),
    ]
    end(pod.start())
    [handed_in] = core.handed_in
    assert handed_in["result"]["kind"] == RESULTS[job]

    *texts, last = core.heard
    assert last == {"kind": "end"}
    files: dict[str, str] = {}
    for piece in texts:
        files[piece["file"]] = files.get(piece["file"], "") + piece["text"]
    [session] = [text for name, text in files.items() if name.endswith(".jsonl")]
    [large] = [text for name, text in files.items() if "/tool-results/" in name]
    assert large == "".join(f"{number}\n" for number in range(1, 200_001)) + "[token]"
    lines = [json.loads(line) for line in session.splitlines()]
    blocks = [
        block
        for line in lines
        if line["type"] in ("user", "assistant") and isinstance(line["message"]["content"], list)
        for block in line["message"]["content"]
    ]
    assert "secret-prompt" in json.dumps(next(line for line in lines if line["type"] == "user"))
    calls = [block for block in blocks if block["type"] == "tool_use"]
    assert [call["name"] for call in calls] == ["Bash", "Bash", "Write", "Bash", "StructuredOutput"]
    assert calls[-1]["input"] == ANSWERS[job]
    results = [block for block in blocks if block["type"] == "tool_result"]
    assert [result["tool_use_id"] for result in results] == [call["id"] for call in calls]
    assert results[0]["content"] == "small\n[token]"
    assert "eyJ.eyJ" not in json.dumps(core.heard)
    assert not any("memory" in name for name in files)
