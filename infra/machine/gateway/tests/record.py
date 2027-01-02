"""Records what Claude Code saves of some sessions, for the tests of core. Run it for a new version of Claude Code:

docker build --tag record infra/machine/gateway/tests
scripts/with-geo.sh sh -c 'docker run --rm --volume "$GEO:/usr/local/bin/geo:ro" \
  --volume "$PWD/crates/server/tests/it/recordings:/recordings" record python record.py'
"""

import base64
import itertools
import json
import platform
import shutil
import subprocess
from collections.abc import Iterable, Iterator
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any, override

from standins import MESSAGE, USAGE, Core, Exchange, Provider, Server

RECORDINGS = Path("/recordings")
# No path of a real machine gets into the repo.
WORK, HOME, CORE = Path("/work"), Path("/home/geo"), Path("/tmp/core")
REPO = "ada/poggle"
TOKEN = "fake-token"
# More is cut from what Claude Code writes for itself, such as its own prompts.
MOST, MOST_ITEMS = 200, 5

PICTURE = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC"
)
SKILL = """---
name: count
description: Counts the files
context: fork
---
How many files are there?
"""

type Block = dict[str, Any]


@dataclass
class Turn:
    blocks: list[Block]
    # Near the limit, Claude Code shortens the conversation.
    input_tokens: int = USAGE["input_tokens"]
    # What a person writes when the model is asked for this turn.
    message: str | None = None


@dataclass
class Scripted(Provider):
    turns: Iterator[Turn] = field(default_factory=lambda: iter(()))
    core: Core = field(default_factory=Core)
    count: Iterator[int] = field(default_factory=lambda: itertools.count(1))

    @override
    def stream(self, exchange: Exchange) -> None:
        turn = next(self.turns)
        if turn.message is not None:
            self.core.write(turn.message)
        usage = {**USAGE, "input_tokens": turn.input_tokens}
        message = {**MESSAGE, "id": f"msg_{next(self.count)}", "usage": usage}
        exchange.start_events()
        exchange.event("message_start", message={**message, "content": [], "stop_reason": None})
        for index, block in enumerate(turn.blocks):
            start, deltas = streamed(block)
            exchange.event("content_block_start", index=index, content_block=start)
            for delta in deltas:
                exchange.event("content_block_delta", index=index, delta=delta)
            exchange.event("content_block_stop", index=index)
        has_tool = any(block["type"] == "tool_use" for block in turn.blocks)
        stop_reason = "tool_use" if has_tool else "end_turn"
        exchange.event("message_delta", delta={"stop_reason": stop_reason}, usage={"output_tokens": 7})
        exchange.event("message_stop")
        exchange.chunk(b"")


def streamed(block: Block) -> tuple[Block, list[Block]]:
    match block:
        case {"type": "text", "text": words}:
            return {**block, "text": ""}, [{"type": "text_delta", "text": words}]
        case {"type": "thinking", "thinking": words}:
            signature = {"type": "signature_delta", "signature": "c2lnbmVk"}
            start = {**block, "thinking": "", "signature": ""}
            return start, [{"type": "thinking_delta", "thinking": words}, signature]
        case {"type": "tool_use", "input": value}:
            return {**block, "input": {}}, [{"type": "input_json_delta", "partial_json": json.dumps(value)}]
        case _:
            return block, []


def text(words: str) -> Block:
    return {"type": "text", "text": words}


def thinking(words: str) -> Block:
    return {"type": "thinking", "thinking": words}


numbers = itertools.count(1)


def tool(name: str, **arguments: object) -> Block:
    return {"type": "tool_use", "id": f"toolu_{next(numbers)}", "name": name, "input": arguments}


def bash(command: str, **arguments: object) -> Block:
    return tool("Bash", command=command, **arguments)


def sessions() -> dict[str, list[Turn]]:
    """Without the last two turns of each one."""
    return {
        "words-and-tools": [
            Turn([thinking("Look at the code first."), text("I look at the code."), bash("echo small")]),
            Turn(
                [
                    {"type": "redacted_thinking", "data": "aGlkZGVu"},
                    tool("Write", file_path="/work/ada/poggle/sum", content="1 + 2 = 3\n"),
                ]
            ),
            Turn([tool("Edit", file_path="/work/ada/poggle/sum", old_string="3", new_string="three")]),
        ],
        "several-at-once": [
            Turn(
                [
                    text("Three at once."),
                    bash("sleep 1; echo first"),
                    bash("echo second"),
                    bash("echo third >&2; exit 3"),
                ]
            ),
        ],
        "failures": [
            Turn([bash("exit 2")]),
            Turn([tool("Read", file_path="/work/ada/poggle/missing")]),
            Turn([tool("Nothing", x=1)]),
            Turn([bash("sleep 5", timeout=1000)]),
        ],
        "large-result": [Turn([bash("seq 8000")]), Turn([bash("echo after")])],
        "picture": [Turn([tool("Read", file_path="/work/ada/poggle/dot.png")])],
        "subagent": [
            Turn([tool("Skill", skill="count")]),
            Turn([bash("ls | wc -l")]),
            Turn([text("There is one file.")]),
        ],
        # `geo` brings the first one while the tool runs, and the second one after the answer.
        "messages": [
            Turn([bash("sleep 4; echo one")], message="Leave powers out"),
            Turn([bash("echo two")]),
            Turn(
                [tool("StructuredOutput", summary="Folded all but powers", parts=[])], message="/clear And name it fold"
            ),
        ],
        "shortened": [
            Turn([bash("echo before")]),
            Turn([bash("echo full")], input_tokens=1_990_000),
            Turn([text("<summary>The constants are to be folded.</summary>")]),
        ],
    }


def last_turns() -> list[Turn]:
    return [
        Turn([bash("git add . && git commit --quiet --allow-empty --message 'Fold constants'")]),
        Turn([tool("StructuredOutput", summary="Folded the constants", parts=[])]),
    ]


def git(folder: Path, *arguments: str) -> str:
    person = ["-c", "user.name=Ada", "-c", "user.email=ada@example.com"]
    return subprocess.check_output(["git", *person, *arguments], cwd=folder, text=True).strip()


def new_repo() -> str:
    """Return its first commit."""
    for folder in (WORK, HOME, CORE):
        shutil.rmtree(folder, ignore_errors=True)
        folder.mkdir(parents=True)
    remote, first = CORE / REPO, CORE / "first"
    skill = first / ".claude/skills/count/SKILL.md"
    remote.mkdir(parents=True)
    skill.parent.mkdir(parents=True)
    skill.write_text(SKILL)
    (first / "dot.png").write_bytes(PICTURE)
    git(remote, "init", "--quiet", "--bare")
    git(first, "init", "--quiet")
    git(first, "add", ".")
    git(first, "commit", "--quiet", "--message", "first")
    git(first, "push", "--quiet", str(remote), "HEAD:refs/heads/main")
    return git(first, "rev-parse", "HEAD")


def assignment(commit: str) -> dict[str, Any]:
    agent = {
        "role": "builder",
        "harness": "claude-code",
        "provider": "anthropic",
        "model": "claude-asked",
        "effort": "high",
    }
    return {
        "run": "00000000-0000-0000-0000-000000000007",
        "job": "build",
        "code": [{"repo": REPO, "commit": commit}],
        "change": [],
        "work": {"kind": "prompt", "agent": agent, "prompt": "Fold constants"},
        "expires_at": (datetime.now(UTC) + timedelta(minutes=2)).isoformat(),
    }


def work() -> None:
    token = HOME / "token"
    token.write_text(TOKEN)
    environment = {
        "PATH": "/usr/local/bin:/usr/bin:/bin",
        "HOME": str(HOME),
        "IS_SANDBOX": "1",
        "GEONOSIS_ADDRESS": "http://127.0.0.1:9001",
        "GEONOSIS_TOKEN_FILE": str(token),
        "GEONOSIS_GATEWAY": "http://127.0.0.1:9000",
        "GEONOSIS_GATEWAY_TOKEN_FILE": str(token),
    }
    subprocess.run(["geo", "work"], cwd=WORK, env=environment, timeout=100, check=True)


def shortened(value: Any) -> Any:
    match value:
        case str():
            return value if len(value) <= MOST else f"{value[:MOST]} (cut)"
        case list():
            return [shortened(item) for item in value[:MOST_ITEMS]]
        case dict():
            return {name: shortened(item) for name, item in value.items()}
        case _:
            return value


def compact(value: object) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def without_long_texts(file: str, line: str) -> str:
    parsed = json.loads(line)
    if file.endswith(".jsonl") and parsed.get("type") in {"assistant", "user"}:
        return line
    return compact(shortened(parsed)) + "\n"


def pieces(heard: Iterable[dict[str, str]]) -> Iterator[dict[str, str]]:
    """One for each line. `geo` cuts a long one, so it has to come together before it gets shorter."""
    for file, group in itertools.groupby(heard, key=lambda piece: piece.get("file")):
        if file is None:
            yield from group
            continue
        words = "".join(piece["text"] for piece in group)
        if file.endswith((".jsonl", ".jsonl.record")):
            words = words.replace(f"Linux {platform.release()}", "Linux 6.0")
            for line in words.splitlines(keepends=True):
                yield {"kind": "text", "file": file, "text": without_long_texts(file, line)}
        else:
            yield {"kind": "text", "file": file, "text": words}


def main() -> None:
    provider_server, core_server = Server(9000, Provider()), Server(9001, Core())
    for name, turns in sessions().items():
        commit = new_repo()
        core = Core(token=TOKEN, repos=CORE, assignment=assignment(commit))
        provider = Scripted(turns=iter([*turns, *last_turns()]), core=core)
        provider.go_on.set()
        provider_server.stand_in, core_server.stand_in = provider, core
        work()
        assert [done["result"]["kind"] for done in core.handed_in] == ["built"], core.handed_in
        recording = RECORDINGS / f"{name}.jsonl"
        recording.write_text("".join(compact(piece) + "\n" for piece in pieces(core.heard)))


if __name__ == "__main__":
    main()
