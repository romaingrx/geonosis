"""Servers in the place of the model provider and of core."""

import json
import threading
from dataclasses import dataclass, field
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, Protocol, override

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
        self.server.stand_in.answer(self, json.loads(body) if body else {})

    do_POST = do_PUT = do_DELETE = do_HEAD = do_GET

    def reply(self, status: int, body: object) -> None:
        data = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("content-type", "application/json")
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
    def answer(self, exchange: Exchange, body: dict[str, Any]) -> None: ...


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

    def answer(self, exchange: Exchange, body: dict[str, Any]) -> None:
        headers = {name.lower(): value for name, value in exchange.headers.items()}
        self.received.append(Received(exchange.path, headers, body))
        if exchange.path.endswith("/count_tokens"):
            exchange.reply(200, {"input_tokens": 11})
        elif not self.readable:
            exchange.reply(200, {"text": "secret-answer"})
        elif body.get("stream"):
            self.stream(exchange)
        else:
            content = [{"type": "text", "text": "secret-answer"}]
            exchange.reply(200, {**MESSAGE, "stop_reason": "end_turn", "content": content})

    def stream(self, exchange: Exchange) -> None:
        exchange.start_events()
        exchange.event("message_start", message={**MESSAGE, "content": [], "stop_reason": None})
        if not self.go_on.wait(10):
            raise TimeoutError
        exchange.event("content_block_start", index=0, content_block={"type": "text", "text": ""})
        exchange.event("content_block_delta", index=0, delta={"type": "text_delta", "text": "secret-answer"})
        exchange.event("content_block_stop", index=0)
        exchange.event("message_delta", delta={"stop_reason": "end_turn"}, usage={"output_tokens": 7})
        exchange.event("message_stop")
        exchange.chunk(b"")


@dataclass
class Core:
    ended: set[str] = field(default_factory=set)
    silent: bool = False

    def answer(self, exchange: Exchange, body: dict[str, Any]) -> None:
        if self.silent:
            exchange.close_connection = True
        elif exchange.path != "/api/gateway/run":
            exchange.reply(404, {})
        else:
            exchange.reply(403 if exchange.headers["geonosis-run"] in self.ended else 200, {})
