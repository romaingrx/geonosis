"""Tests of the gateway, which run in the place of the model provider and of core."""

import base64
import http.client
import json
import subprocess
import sys
import threading
import time
import unittest
from collections.abc import Iterator
from contextlib import closing, contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

KEY = Path("/keys/anthropic")
SIGNER = "/keys/runs.pem"
STRANGER = "/keys/stranger.pem"
FIRST_KEY = "fake-first"
MESSAGE = {
    "model": "claude-asked",
    "max_tokens": 5,
    "messages": [{"role": "user", "content": "secret-prompt"}],
}
USAGE = {"input_tokens": 11, "cache_creation_input_tokens": 3, "cache_read_input_tokens": 5, "output_tokens": 7}


def base64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def make_keys() -> None:
    for path in (SIGNER, STRANGER):
        subprocess.run(["openssl", "genpkey", "-algorithm", "ed25519", "-out", path], check=True)
    der = subprocess.check_output(["openssl", "pkey", "-in", SIGNER, "-pubout", "-outform", "DER"])
    key = {"kty": "OKP", "crv": "Ed25519", "alg": "EdDSA", "use": "sig", "kid": "runs", "x": base64url(der[-32:])}
    jwks = Path("/keys/runs.jwks.json")
    jwks.write_text(json.dumps({"keys": [key]}))
    KEY.write_text(FIRST_KEY)
    jwks.chmod(0o644)
    KEY.chmod(0o644)


def token(signer: str = SIGNER, **claims: object) -> str:
    claims = {
        "iss": "geonosis",
        "aud": "gateway",
        "sub": "run-1",
        "exp": int(time.time()) + 600,
        "model": "claude-asked",
        **claims,
    }
    claims = {name: value for name, value in claims.items() if value is not None}
    parts = [{"alg": "EdDSA", "typ": "JWT", "kid": "runs"}, claims]
    signed = ".".join(base64url(json.dumps(part).encode()) for part in parts)
    Path("/tmp/signed").write_text(signed)
    sign = ["openssl", "pkeyutl", "-sign", "-rawin", "-inkey", signer, "-in", "/tmp/signed"]
    return f"{signed}.{base64url(subprocess.check_output(sign))}"


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *_: object) -> None:
        pass

    def do_GET(self) -> None:
        self.answer(self.rfile.read(int(self.headers.get("content-length", 0))))

    do_POST = do_PUT = do_DELETE = do_HEAD = do_GET

    def answer(self, body: bytes) -> None:
        raise NotImplementedError

    def reply(self, status: int, body: object) -> None:
        data = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


class Provider(Handler):
    received: list[dict] = []
    unreadable = False
    go_on = threading.Event()

    def answer(self, body: bytes) -> None:
        headers = {name.lower(): value for name, value in self.headers.items()}
        request = json.loads(body) if body else {}
        self.received.append({"path": self.path, "headers": headers, "body": request})
        if self.path.endswith("/count_tokens"):
            self.reply(200, {"input_tokens": 11})
            return
        if self.unreadable:
            self.reply(200, {"text": "secret-answer"})
            return
        message = {"id": "msg_1", "type": "message", "role": "assistant", "model": "claude-answered", "usage": USAGE}
        if not request.get("stream"):
            content = [{"type": "text", "text": "secret-answer"}]
            self.reply(200, {**message, "stop_reason": "end_turn", "content": content})
            return
        self.send_response(200)
        self.send_header("content-type", "text/event-stream")
        self.send_header("transfer-encoding", "chunked")
        self.end_headers()
        self.event("message_start", message={**message, "content": [], "stop_reason": None})
        self.event("content_block_start", index=0, content_block={"type": "text", "text": ""})
        # The rest comes when the test says so, which shows that nothing waits for the whole answer.
        self.go_on.wait(20)
        self.event("content_block_delta", index=0, delta={"type": "text_delta", "text": "secret-answer"})
        self.event("content_block_stop", index=0)
        self.event("message_delta", delta={"stop_reason": "end_turn"}, usage={"output_tokens": 7})
        self.event("message_stop")
        self.wfile.write(b"0\r\n\r\n")

    def event(self, kind: str, **fields: object) -> None:
        data = f"event: {kind}\ndata: {json.dumps({'type': kind, **fields})}\n\n".encode()
        self.wfile.write(b"%x\r\n%s\r\n" % (len(data), data))
        self.wfile.flush()


class Core(Handler):
    ended: set[str] = set()
    broken = False

    def answer(self, body: bytes) -> None:
        if self.path != "/api/gateway/run":
            self.reply(404, {})
            return
        if self.broken:
            self.close_connection = True
            return
        self.reply(403 if self.headers["geonosis-run"] in self.ended else 200, {})


@contextmanager
def opened(
    run: str | None,
    path: str = "/v1/messages",
    method: str = "POST",
    headers: dict[str, str] | None = None,
    **fields: object,
) -> Iterator[http.client.HTTPResponse]:
    connection = http.client.HTTPConnection("gateway", 4000, timeout=20)
    sent = {"content-type": "application/json", "anthropic-version": "2023-06-01", **(headers or {})}
    if run is not None:
        sent["authorization"] = f"Bearer {run}"
    with closing(connection):
        connection.request(method, path, json.dumps({**MESSAGE, **fields}), sent)
        yield connection.getresponse()


def call(run: str | None, *args: str, **fields: object) -> tuple[int, bytes]:
    with opened(run, *args, **fields) as response:
        return response.status, response.read()


def key_on_the_way_out(run: str) -> dict[str, str]:
    call(run)
    headers = Provider.received[-1]["headers"]
    return {name: headers[name] for name in ("x-api-key", "authorization") if name in headers}


class GatewayTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        for port, handler in ((9000, Provider), (9001, Core)):
            server = ThreadingHTTPServer(("", port), handler)
            threading.Thread(target=server.serve_forever, daemon=True).start()
        for _ in range(100):
            try:
                call(None)
                return
            except OSError:
                time.sleep(0.1)
        raise RuntimeError("the gateway does not listen")

    def setUp(self) -> None:
        Provider.received.clear()
        Provider.go_on.clear()

    def change_key(self, key: str, expected: dict[str, str]) -> None:
        new = KEY.with_suffix(".new")
        new.write_text(key)
        new.chmod(0o644)
        new.rename(KEY)
        run = token()
        for _ in range(100):
            if key_on_the_way_out(run) == expected:
                return
            time.sleep(0.05)
        self.fail("the new key is not used")

    def assert_refused(self, status: int, response: tuple[int, bytes]) -> None:
        self.assertEqual((response[0], Provider.received), (status, []))

    def test_adds_the_key_and_keeps_the_headers(self) -> None:
        sent = {"anthropic-beta": "one,two", "x-api-key": "mine"}
        status, body = call(token(), "/v1/messages?beta=true", headers=sent)
        self.assertEqual((status, json.loads(body)["model"]), (200, "claude-answered"))
        [received] = Provider.received
        self.assertEqual(received["path"], "/v1/messages?beta=true")
        self.assertEqual(received["body"], MESSAGE)
        self.assertEqual(received["headers"]["x-api-key"], FIRST_KEY)
        self.assertEqual(received["headers"]["anthropic-beta"], "one,two")
        self.assertEqual(received["headers"]["anthropic-version"], "2023-06-01")
        self.assertNotIn("authorization", received["headers"])

    def test_streams_each_event_while_the_key_changes(self) -> None:
        self.addCleanup(self.change_key, FIRST_KEY, {"x-api-key": FIRST_KEY})
        with opened(token(), stream=True) as response:
            self.assertEqual(response.readline(), b"event: message_start\n")
            self.change_key("fake-second", {"x-api-key": "fake-second"})
            self.change_key("sk-ant-oat-fake-third", {"authorization": "Bearer sk-ant-oat-fake-third"})
            Provider.go_on.set()
            rest = response.read()
        self.assertIn(b"event: content_block_delta", rest)
        self.assertIn(b"event: message_stop", rest)

    def test_refuses_a_run_that_core_did_not_sign_in(self) -> None:
        now = int(time.time())
        for name, run in {
            "no token": None,
            "another signer": token(STRANGER),
            "another audience": token(aud="core"),
            "another issuer": token(iss="someone"),
            "expired": token(exp=now - 120),
            "never expires": token(exp=None),
        }.items():
            with self.subTest(name):
                self.assert_refused(401, call(run))

    def test_refuses_a_run_that_ended(self) -> None:
        run = token(sub="run-ended")
        self.assertEqual(call(run)[0], 200)
        Provider.received.clear()
        Core.ended.add("run-ended")
        self.assert_refused(403, call(run))

    def test_refuses_when_core_does_not_answer(self) -> None:
        Core.broken = True
        self.addCleanup(setattr, Core, "broken", False)
        self.assert_refused(503, call(token()))

    def test_refuses_another_model(self) -> None:
        for name, fields in {
            "asked": {"model": "claude-other"},
            "of another provider": {"model": "gpt-5"},
            "as a fallback": {"fallbacks": [{"model": "claude-other"}]},
            "as the default fallback": {"fallbacks": "default"},
            "as an adviser": {"tools": [{"type": "advisor_20260301", "name": "advisor", "model": "claude-other"}]},
        }.items():
            with self.subTest(name):
                self.assert_refused(403, call(token(), **fields))
        with self.subTest("no model in the token"):
            self.assert_refused(403, call(token(model=None)))

    def test_refuses_a_way_out_through_the_provider(self) -> None:
        page = {"type": "tool_definition", "definition": {"type": "web_fetch_20260318", "name": "web_fetch"}}
        compaction = {"type": "compaction", "content": "a", "tool_changes": [{"type": "tool_addition", "tool": page}]}
        change = {"role": "system", "content": [{"type": "tool_addition", "tool": {"type": "mcp_toolset"}}]}
        for name, fields in {
            "server": {"mcp_servers": [{"type": "url", "name": "x", "url": "https://example.com"}]},
            "page": {"tools": [{"name": "mine"}, {"type": "web_fetch_20260318", "name": "web_fetch"}]},
            "container": {"container": "container_1"},
            "another conversation": {"thread": {"type": "continue", "previous_message_id": "msg_1"}},
            "unknown field": {"new_field": 1},
            "tool in a compaction": {"messages": [{"role": "assistant", "content": [compaction]}]},
            "tool in a message": {"messages": [*MESSAGE["messages"], change]},
        }.items():
            with self.subTest(name):
                self.assert_refused(403, call(token(), **fields))

    def test_refuses_a_source_that_the_provider_would_read(self) -> None:
        text = {"type": "text", "text": "a"}
        for source in ({"type": "url", "url": "https://example.com"}, {"type": "file", "file_id": "file_1"}):
            image, document = ({"type": kind, "source": source} for kind in ("image", "document"))
            nested = {"type": "document", "source": {"type": "content", "content": [text, image]}}
            for name, block in {
                "image": image,
                "document": document,
                "in a document": nested,
                "in a result": {"type": "tool_result", "tool_use_id": "a", "content": [text, image]},
                "in a document of a result": {"type": "tool_result", "tool_use_id": "a", "content": [nested]},
                "upload": {"type": "container_upload", "file_id": "file_1"},
            }.items():
                with self.subTest(f"{source['type']} {name}"):
                    messages = [{"role": "user", "content": [text, block]}]
                    self.assert_refused(403, call(token(), messages=messages))

    def test_refuses_another_workspace(self) -> None:
        for name in ("anthropic-workspace-id", "anthropic-user-profile-id"):
            with self.subTest(name):
                self.assert_refused(403, call(token(), headers={name: "other"}))

    def test_keeps_errors_out_of_the_log(self) -> None:
        # test.sh searches the log for these values.
        self.assertEqual(call(token(), "/v1/messages?q=secret-query", max_tokens="secret-number")[0], 400)
        Provider.unreadable = True
        self.addCleanup(setattr, Provider, "unreadable", False)
        self.assertEqual(call(token())[0], 502)

    def test_refuses_another_address(self) -> None:
        for method, path in (
            ("POST", "/v1/messages/batches"),
            ("POST", "/v1/messages/%2e%2e/files"),
            ("POST", "/v1/chat/completions"),
            ("GET", "/v1/files"),
            ("GET", "/v1/organizations/api_keys"),
            ("GET", "/v1/messages"),
            ("DELETE", "/v1/messages"),
        ):
            with self.subTest(f"{method} {path}"):
                self.assert_refused(403, call(token(), path, method))

    def test_allows_what_a_harness_sends(self) -> None:
        text = [{"type": "text", "text": "secret-prompt"}]
        image = {"type": "image", "source": {"type": "base64", "media_type": "image/png", "data": "AA=="}}
        page = {"type": "document", "source": {"type": "content", "content": [*text, image]}}
        use = {"type": "tool_use", "id": "a", "name": "a", "input": {"source": {"type": "url", "url": "x"}}}
        result = {"type": "tool_result", "tool_use_id": "a", "content": [*text, image, page]}
        for name, fields in {
            "blocks": {"messages": [{"role": "user", "content": text}, {"role": "system", "content": text}]},
            "tool result": {
                "messages": [{"role": "assistant", "content": [use]}, {"role": "user", "content": [result, page]}]
            },
            "settings": {
                "system": text,
                "thinking": {"type": "adaptive"},
                "output_config": {"effort": "high"},
                "context_management": {"edits": []},
                "metadata": {"user_id": "a"},
            },
            "own tools": {"tools": [{"name": "a", "input_schema": {}}, {"type": "custom", "name": "b"}]},
        }.items():
            with self.subTest(name):
                self.assertEqual(call(token(), **fields)[0], 200)
        with self.subTest("token count"):
            self.assertEqual(call(token(), "/v1/messages/count_tokens")[0], 200)


if __name__ == "__main__":
    if sys.argv[1:] == ["make-keys"]:
        make_keys()
    else:
        unittest.main()
