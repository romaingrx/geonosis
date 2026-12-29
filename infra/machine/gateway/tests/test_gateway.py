import json
import time
from typing import Any

import pytest
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

from client import REQUEST, Answer, call, opened
from conftest import ChangeKey
from runs import FIRST_KEY, token
from standins import Core, Provider

TEXT = {"type": "text", "text": "secret-prompt"}
IMAGE = {"type": "image", "source": {"type": "base64", "media_type": "image/png", "data": "AA=="}}


def document(*content: object) -> dict[str, Any]:
    return {"type": "document", "source": {"type": "content", "content": content}}


def result(*content: object) -> dict[str, Any]:
    return {"type": "tool_result", "tool_use_id": "a", "content": content}


def messages(*blocks: object, role: str = "user") -> dict[str, Any]:
    return {"messages": [{"role": role, "content": blocks}]}


def assert_refused(status: int, answer: Answer, provider: Provider) -> None:
    assert answer.status == status
    assert provider.received == []


def test_adds_the_key_and_keeps_the_headers(run: str, provider: Provider) -> None:
    answer = call(run, "/v1/messages?beta=true", headers={"anthropic-beta": "one,two", "x-api-key": "mine"})
    assert answer.status == 200
    assert json.loads(answer.body)["model"] == "claude-answered"
    [received] = provider.received
    assert received.path == "/v1/messages?beta=true"
    assert received.body == REQUEST
    assert received.headers["x-api-key"] == FIRST_KEY
    assert received.headers["anthropic-beta"] == "one,two"
    assert received.headers["anthropic-version"] == "2023-06-01"
    assert "authorization" not in received.headers


def test_streams_each_event_while_the_key_changes(run: str, provider: Provider, change_key: ChangeKey) -> None:
    with opened(run, stream=True) as response:
        assert response.readline() == b"event: message_start\n"
        change_key("fake-second", {"x-api-key": "fake-second"})
        change_key("sk-ant-oat-fake-third", {"authorization": "Bearer sk-ant-oat-fake-third"})
        provider.go_on.set()
        rest = response.read()
    assert b"event: content_block_delta" in rest
    assert b"event: message_stop" in rest


@pytest.mark.parametrize(
    "claims",
    [
        pytest.param({"aud": "core"}, id="another audience"),
        pytest.param({"iss": "someone"}, id="another issuer"),
        pytest.param({"exp": int(time.time()) - 120}, id="expired"),
        pytest.param({"exp": None}, id="never expires"),
        pytest.param({"signer": Ed25519PrivateKey.generate()}, id="another signer"),
    ],
)
def test_refuses_a_token_that_core_did_not_sign_for_it(claims: dict[str, Any], provider: Provider) -> None:
    assert_refused(401, call(token(**claims)), provider)


def test_refuses_a_call_without_a_token(provider: Provider) -> None:
    assert_refused(401, call(None), provider)


def test_refuses_a_run_that_ended(run: str, provider: Provider, core: Core) -> None:
    assert call(run).status == 200
    provider.received.clear()
    core.ended.add("run-1")
    assert_refused(403, call(run), provider)


def test_refuses_when_core_does_not_answer(run: str, provider: Provider, core: Core) -> None:
    core.silent = True
    assert_refused(503, call(run), provider)


def test_refuses_a_token_without_a_model(provider: Provider) -> None:
    assert_refused(403, call(token(model=None)), provider)


@pytest.mark.parametrize(
    "fields",
    [
        pytest.param({"model": "claude-other"}, id="asked"),
        pytest.param({"model": "gpt-5"}, id="of another provider"),
        pytest.param({"fallbacks": [{"model": "claude-other"}]}, id="as a fallback"),
        pytest.param({"fallbacks": "default"}, id="as the default fallback"),
        pytest.param(
            {"tools": [{"type": "advisor_20260301", "name": "advisor", "model": "claude-other"}]}, id="as an adviser"
        ),
    ],
)
def test_refuses_another_model(fields: dict[str, Any], run: str, provider: Provider) -> None:
    assert_refused(403, call(run, **fields), provider)


WEB_FETCH = {"type": "web_fetch_20260318", "name": "web_fetch"}
ADDITION = {"type": "tool_addition", "tool": {"type": "tool_definition", "definition": WEB_FETCH}}


@pytest.mark.parametrize(
    "fields",
    [
        pytest.param({"mcp_servers": [{"type": "url", "name": "x", "url": "https://example.com"}]}, id="server"),
        pytest.param({"tools": [{"name": "mine"}, WEB_FETCH]}, id="page"),
        pytest.param({"container": "container_1"}, id="container"),
        pytest.param({"thread": {"type": "continue", "previous_message_id": "msg_1"}}, id="another conversation"),
        pytest.param({"new_field": 1}, id="unknown field"),
        pytest.param(messages(ADDITION, role="system"), id="tool in a message"),
        pytest.param(
            messages({"type": "compaction", "content": "a", "tool_changes": [ADDITION]}, role="assistant"),
            id="tool in a compaction",
        ),
        pytest.param(messages({"type": "container_upload", "file_id": "file_1"}), id="upload"),
    ],
)
def test_refuses_a_way_out_through_the_provider(fields: dict[str, Any], run: str, provider: Provider) -> None:
    assert_refused(403, call(run, **fields), provider)


@pytest.mark.parametrize(
    "source",
    [
        pytest.param({"type": "url", "url": "https://example.com"}, id="address"),
        pytest.param({"type": "file", "file_id": "file_1"}, id="file"),
    ],
)
@pytest.mark.parametrize("place", ["image", "document", "in a document", "in a result", "in a document of a result"])
def test_refuses_a_source_that_the_provider_would_read(
    source: dict[str, str], place: str, run: str, provider: Provider
) -> None:
    image = {"type": "image", "source": source}
    block = {
        "image": image,
        "document": {"type": "document", "source": source},
        "in a document": document(TEXT, image),
        "in a result": result(TEXT, image),
        "in a document of a result": result(document(TEXT, image)),
    }[place]
    assert_refused(403, call(run, **messages(TEXT, block)), provider)


@pytest.mark.parametrize("name", ["anthropic-workspace-id", "anthropic-user-profile-id"])
def test_refuses_another_workspace(name: str, run: str, provider: Provider) -> None:
    assert_refused(403, call(run, headers={name: "other"}), provider)


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("POST", "/v1/messages/batches"),
        ("POST", "/v1/messages/%2e%2e/files"),
        ("POST", "/v1/chat/completions"),
        ("GET", "/v1/files"),
        ("GET", "/v1/organizations/api_keys"),
        ("GET", "/v1/messages"),
        ("DELETE", "/v1/messages"),
    ],
)
def test_refuses_another_address(method: str, path: str, run: str, provider: Provider) -> None:
    assert_refused(403, call(run, path, method), provider)


# test.sh searches the log for the values of the next two tests.
def test_reports_a_field_that_it_cannot_read(run: str) -> None:
    assert call(run, "/v1/messages?q=secret-query", max_tokens="secret-number").status == 400


def test_reports_an_answer_that_it_cannot_read(run: str, provider: Provider) -> None:
    provider.readable = False
    assert call(run).status == 502


@pytest.mark.parametrize(
    "fields",
    [
        pytest.param(
            {"messages": [{"role": "user", "content": [TEXT]}, {"role": "system", "content": [TEXT]}]}, id="text"
        ),
        pytest.param(
            messages(
                {"type": "tool_use", "id": "a", "name": "a", "input": {"source": {"type": "url", "url": "x"}}},
                role="assistant",
            ),
            id="tool use",
        ),
        pytest.param(messages(result(TEXT, IMAGE, document(TEXT, IMAGE)), document(TEXT, IMAGE)), id="tool result"),
        pytest.param({"tools": [{"name": "a", "input_schema": {}}, {"type": "custom", "name": "b"}]}, id="own tools"),
        pytest.param(
            {
                "system": [TEXT],
                "thinking": {"type": "adaptive"},
                "output_config": {"effort": "high"},
                "context_management": {"edits": []},
                "metadata": {"user_id": "a"},
            },
            id="settings",
        ),
    ],
)
def test_allows_what_a_harness_sends(fields: dict[str, Any], run: str) -> None:
    assert call(run, **fields).status == 200


def test_counts_tokens(run: str) -> None:
    assert call(run, "/v1/messages/count_tokens").status == 200
