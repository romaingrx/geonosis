"""Servers in the place of the model provider and of core."""

import json
import subprocess
import threading
import time
import uuid
from dataclasses import dataclass, field
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Protocol, TypedDict, override
from urllib.parse import urlsplit

USAGE = {"input_tokens": 11, "cache_creation_input_tokens": 3, "cache_read_input_tokens": 5, "output_tokens": 7}
MESSAGE = {"id": "msg_1", "type": "message", "role": "assistant", "model": "claude-answered", "usage": USAGE}


class Exchange(BaseHTTPRequestHandler):
    """One request, and the ways to answer it."""

    protocol_version = "HTTP/1.1"

    @override
    def log_message(self, format: str, *args: object) -> None:
        pass

    def do_GET(self) -> None:
        body = self.rfile.read(int(self.headers.get("content-length", 0)))
        assert isinstance(self.server, Server)
        self.server.stand_in.answer(self, body)

    do_POST = do_PUT = do_DELETE = do_HEAD = do_GET

    def reply(self, status: int, body: object) -> None:
        self.send(status, {"content-type": "application/json"}, json.dumps(body).encode())

    def send(self, status: int, headers: dict[str, str], data: bytes) -> None:
        self.send_response(status)
        for name, value in headers.items():
            self.send_header(name, value)
        self.send_header("content-length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def start_events(self) -> None:
        self.send_response(200)
        self.send_header("content-type", "text/event-stream")
        self.send_header("transfer-encoding", "chunked")
        self.end_headers()

    def event(self, kind: str, **fields: object) -> None:
        self.chunk(f"event: {kind}\ndata: {json.dumps({'type': kind, **fields})}\n\n".encode())

    def chunk(self, data: bytes) -> None:
        self.wfile.write(b"%x\r\n%s\r\n" % (len(data), data))


class StandIn(Protocol):
    def answer(self, exchange: Exchange, body: bytes) -> None: ...


class Server(ThreadingHTTPServer):
    """The gateway keeps its connections, so the server stays and each test puts a new stand-in into it."""

    daemon_threads = True
    stand_in: StandIn

    def __init__(self, port: int, stand_in: StandIn) -> None:
        super().__init__(("", port), Exchange)
        self.stand_in = stand_in
        threading.Thread(target=self.serve_forever, daemon=True).start()


@dataclass
class Received:
    path: str
    headers: dict[str, str]
    body: dict[str, Any]


@dataclass
class Provider:
    received: list[Received] = field(default_factory=list)
    readable: bool = True
    # A streamed answer stops after its first event until the test sets this.
    go_on: threading.Event = field(default_factory=threading.Event)
    # The tools that a streamed answer asks for with their input, one each time, before it ends.
    asks: list[tuple[str, dict[str, object]]] = field(default_factory=list)
    overloads: int = 0
    refuses: bool = False

    def answer(self, exchange: Exchange, body: bytes) -> None:
        headers = {name.lower(): value for name, value in exchange.headers.items()}
        request = json.loads(body) if body else {}
        self.received.append(Received(exchange.path, headers, request))
        if exchange.path.endswith("/count_tokens"):
            exchange.reply(200, {"input_tokens": 11})
        elif not self.readable:
            exchange.reply(200, {"text": "secret-answer"})
        elif self.overloads > 0:
            self.overloads -= 1
            exchange.reply(529, {"type": "error", "error": {"type": "overloaded_error", "message": "later"}})
        elif request.get("stream"):
            self.stream(exchange)
        else:
            content = [{"type": "text", "text": "secret-answer"}]
            exchange.reply(200, {**MESSAGE, "stop_reason": "end_turn", "content": content})

    def stream(self, exchange: Exchange) -> None:
        exchange.start_events()
        exchange.event("message_start", message={**MESSAGE, "content": [], "stop_reason": None})
        if not self.go_on.wait(10):
            raise TimeoutError
        if self.refuses:
            stop_reason = "refusal"
        elif self.asks:
            stop_reason = "tool_use"
            tool, tool_input = self.asks.pop(0)
            start = {"type": "tool_use", "id": f"toolu_{len(self.asks)}", "name": tool, "input": {}}
            self.block(exchange, start, {"type": "input_json_delta", "partial_json": json.dumps(tool_input)})
        else:
            stop_reason = "end_turn"
            self.block(exchange, {"type": "text", "text": ""}, {"type": "text_delta", "text": "secret-answer"})
        exchange.event("message_delta", delta={"stop_reason": stop_reason}, usage={"output_tokens": 7})
        exchange.event("message_stop")
        exchange.chunk(b"")

    def block(self, exchange: Exchange, start: dict[str, Any], delta: dict[str, str]) -> None:
        exchange.event("content_block_start", index=0, content_block=start)
        exchange.event("content_block_delta", index=0, delta=delta)
        exchange.event("content_block_stop", index=0)


class ModelCall(TypedDict):
    run: str
    provider: str
    model: str


@dataclass
class Core:
    # The run of each token for the gateway, as core knows it from Kubernetes.
    calls: dict[str, ModelCall] = field(default_factory=dict)
    ended: set[str] = field(default_factory=set)
    silent: bool = False
    refused: threading.Event = field(default_factory=threading.Event)
    token: str | None = None
    repos: Path | None = None
    assignment: dict[str, Any] = field(default_factory=dict)
    handed_in: list[dict[str, Any]] = field(default_factory=list)
    asked: list[dict[str, Any]] = field(default_factory=list)
    heard: list[dict[str, str]] = field(default_factory=list)
    # What people wrote to the agent, and it did not read yet.
    messages: list[dict[str, str]] = field(default_factory=list)

    def answer(self, exchange: Exchange, body: bytes) -> None:
        path = urlsplit(exchange.path).path
        if self.silent:
            exchange.close_connection = True
        elif path == "/api/gateway/run":
            self.allow(exchange)
        elif exchange.headers["authorization"] != f"Bearer {self.token}":
            exchange.reply(403, {"code": "not_allowed", "message": "another token"})
        elif path == "/api/run":
            exchange.reply(200, self.assignment)
        elif path == "/api/run/question":
            self.asked.append(json.loads(body))
            exchange.send(204, {}, b"")
        elif path == "/api/run/conversation":
            part = json.loads(body)
            self.heard[part["position"] :] = part["pieces"]
            exchange.reply(200, {"next": len(self.heard)})
        elif path == "/api/run/messages":
            if urlsplit(exchange.path).query == "wait=true":
                self.wait()
            exchange.reply(200, {"items": self.messages})
        elif path.startswith("/api/run/messages/"):
            self.messages = [message for message in self.messages if message["id"] not in path]
            exchange.reply(200, {})
        elif path == "/api/run/result":
            self.handed_in.append(json.loads(body))
            exchange.reply(200, {})
        elif path.startswith("/api/git/"):
            self.git(exchange, path.removeprefix("/api/git"), body)
        else:
            exchange.reply(404, {})

    def wait(self) -> None:
        end = time.monotonic() + 25
        while not self.messages and time.monotonic() < end:
            time.sleep(0.02)

    def write(self, words: str) -> None:
        self.messages.append({"id": str(uuid.uuid4()), "prompt": f"A person wrote to you.\n\n> {words}\n"})

    def allow(self, exchange: Exchange) -> None:
        call = self.calls.get((exchange.headers["authorization"] or "").removeprefix("Bearer "))
        if call is None or call["run"] in self.ended:
            self.refused.set()
            exchange.reply(401 if call is None else 403, {})
        else:
            exchange.send(200, {f"geonosis-{name}": str(value) for name, value in call.items()}, b"")

    def git(self, exchange: Exchange, path: str, body: bytes) -> None:
        environment = {
            "GIT_PROJECT_ROOT": str(self.repos),
            "GIT_HTTP_EXPORT_ALL": "1",
            "REMOTE_USER": "run",
            "REQUEST_METHOD": exchange.command,
            "PATH_INFO": path,
            "QUERY_STRING": urlsplit(exchange.path).query,
            "CONTENT_TYPE": exchange.headers.get("content-type", ""),
            "HTTP_CONTENT_ENCODING": exchange.headers.get("content-encoding", ""),
            "GIT_PROTOCOL": exchange.headers.get("git-protocol", ""),
        }
        answer = subprocess.run(
            ["git", "http-backend"], env=environment, input=body, stdout=subprocess.PIPE, check=True
        )
        head, _, data = answer.stdout.partition(b"\r\n\r\n")
        headers = dict(line.split(": ", 1) for line in head.decode().splitlines())
        status = int(headers.pop("Status", "200").split()[0])
        exchange.send(status, headers, data)
