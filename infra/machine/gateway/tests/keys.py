"""The key of the model provider, as the gateway reads it."""

from pathlib import Path

PROVIDER_KEY = Path("/keys/anthropic")
FIRST_KEY = "fake-first"


def write_for_the_gateway(key: str) -> None:
    """Replace the file in one step. The gateway runs as another user, so all can read it."""
    new = PROVIDER_KEY.with_suffix(".new")
    new.write_text(key)
    new.chmod(0o644)
    new.rename(PROVIDER_KEY)


if __name__ == "__main__":
    write_for_the_gateway(FIRST_KEY)
