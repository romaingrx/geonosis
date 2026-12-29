"""Calls to the gateway, as a harness in a pod makes them."""

import http.client
import json
from collections.abc import Generator
from contextlib import closing, contextmanager
from typing import Any, NamedTuple

REQUEST = {
    "model": "claude-asked",
    "max_tokens": 5,
    "messages": [{"role": "user", "content": "secret-prompt"}],
}


class Answer(NamedTuple):
    status: int
    body: bytes


@contextmanager
def opened(
    run: str | None,
    path: str = "/v1/messages",
    method: str = "POST",
    headers: dict[str, str] | None = None,
    **fields: Any,
) -> Generator[http.client.HTTPResponse]:
    sent = {"content-type": "application/json", "anthropic-version": "2023-06-01"}
    if headers is not None:
        sent.update(headers)
    if run is not None:
        sent["authorization"] = f"Bearer {run}"
    with closing(http.client.HTTPConnection("gateway", 4002, timeout=20)) as connection:
        connection.request(method, path, json.dumps({**REQUEST, **fields}), sent)
        yield connection.getresponse()


def call(run: str | None, path: str = "/v1/messages", method: str = "POST", **fields: Any) -> Answer:
    with opened(run, path, method, **fields) as response:
        return Answer(response.status, response.read())
