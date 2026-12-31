import time
from collections.abc import Callable, Iterator

import pytest

from client import call
from keys import FIRST_KEY, write_for_the_gateway
from standins import Core, ModelCall, Provider, Server

type ChangeKey = Callable[[str, dict[str, str]], None]


@pytest.fixture(scope="session")
def provider_server() -> Server:
    return Server(9000, Provider())


@pytest.fixture(scope="session")
def core_server() -> Server:
    return Server(9001, Core())


@pytest.fixture(scope="session", autouse=True)
def gateway(provider_server: Server, core_server: Server) -> None:
    for _ in range(100):
        try:
            call(None)
        except OSError:
            time.sleep(0.1)
        else:
            return
    pytest.fail("the gateway does not listen")


@pytest.fixture(autouse=True)
def provider(provider_server: Server) -> Provider:
    provider_server.stand_in = provider = Provider()
    return provider


@pytest.fixture(autouse=True)
def core(core_server: Server) -> Core:
    core_server.stand_in = core = Core()
    return core


@pytest.fixture
def run(core: Core) -> str:
    """The token of a run at work."""
    token = "fake-token"
    core.calls[token] = ModelCall(run="run-1", provider="anthropic", model="claude-asked")
    return token


@pytest.fixture
def change_key(provider: Provider, run: str) -> Iterator[ChangeKey]:
    """Change the key of the provider, and wait until a call goes out with the expected header."""

    def change(key: str, expected: dict[str, str]) -> None:
        write_for_the_gateway(key)
        for _ in range(100):
            call(run)
            sent = provider.received[-1].headers
            if {name: sent[name] for name in ("x-api-key", "authorization") if name in sent} == expected:
                return
            time.sleep(0.05)
        pytest.fail("the new key is not used")

    yield change
    change(FIRST_KEY, {"x-api-key": FIRST_KEY})
