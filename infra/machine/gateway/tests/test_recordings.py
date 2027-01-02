"""The official tool reads the ATIF that the tests of core expect, see crates/server/tests/it/atif.rs."""

import json
import subprocess
from pathlib import Path
from typing import Any

import pytest

from record import TOKEN

RECORDINGS = sorted(path for path in Path("/recordings").glob("*.jsonl") if not path.name.endswith(".atif-e.jsonl"))

type Records = list[dict[str, Any]]


@pytest.fixture(params=RECORDINGS, ids=lambda path: path.stem)
def recording(request: pytest.FixtureRequest) -> Path:
    path = request.param
    assert isinstance(path, Path)
    return path


@pytest.fixture
def ours(recording: Path) -> Path:
    return recording.with_suffix(".atif-e.jsonl")


@pytest.fixture
def files(recording: Path, tmp_path: Path) -> list[Path]:
    """The conversations as Claude Code had them on its disk."""
    found = []
    for piece in read(recording):
        if piece["kind"] == "text":
            path = tmp_path / "saved" / piece["file"]
            path.parent.mkdir(parents=True, exist_ok=True)
            with path.open("a") as file:
                file.write(piece["text"])
            found.append(path)
    return sorted({path for path in found if path.suffix == ".jsonl"})


def read(path: Path) -> Records:
    return [json.loads(line) for line in path.read_text().splitlines()]


def atif(*arguments: str | Path) -> None:
    subprocess.run(["atif", *arguments], check=True)


def words(step: dict[str, Any]) -> list[str]:
    parts = step.get("content", [])
    said = [part.get("text") or part.get("reasoning", {}).get("text") for part in parts]
    return [text for text in said if text]


def essence(path: Path) -> list[Records]:
    """What each agent was told, said and did. The official converter leaves out large results."""
    trajectories: dict[str, Records] = {}
    for record in read(path):
        if record["type"] != "step" or record["step"]["source"] == "system":
            continue
        step = record["step"]
        actions = [
            {name: action.get(name) for name in ("action_id", "name", "arguments", "errored")}
            for action in step.get("actions", [])
        ]
        said = {"source": step["source"], "words": words(step), "actions": actions}
        trajectories.setdefault(record["trajectory_id"], []).append(said)
    return list(trajectories.values())


def told_at_work(files: list[Path]) -> Records:
    """What a person wrote while a turn ran. The official converter leaves it out."""
    attachments = [record["attachment"] for file in files for record in read(file) if record["type"] == "attachment"]
    return [
        {"source": "user", "words": [part["text"] for part in attachment["prompt"]], "actions": []}
        for attachment in attachments
        if attachment["type"] == "queued_command"
    ]


def test_is_valid(ours: Path) -> None:
    atif("validate", ours)


def test_agrees_with_the_official_converter(ours: Path, files: list[Path], tmp_path: Path) -> None:
    whole = tmp_path / "ours.jsonl"
    atif("consolidate", ours, "-o", whole)
    theirs: list[Records] = []
    # It reads one agent at a time, and gives a subagent the name of its session.
    for number, file in enumerate(files):
        converted = tmp_path / f"{number}.jsonl"
        atif("convert", "--from", "claude-code", file, "-o", converted)
        theirs += essence(converted)
    assert theirs
    told = told_at_work(files)
    steps = [step for trajectory in essence(whole) for step in trajectory]
    assert [step for step in steps if step in told] == told
    known = [[step for step in trajectory if step not in told] for trajectory in essence(whole)]
    assert sorted(known, key=str) == sorted(theirs, key=str)


def test_holds_no_token(recording: Path, ours: Path) -> None:
    for path in (recording, ours):
        assert TOKEN not in path.read_text()


def test_there_are_recordings() -> None:
    assert RECORDINGS
