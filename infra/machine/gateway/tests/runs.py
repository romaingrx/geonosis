"""The keys of the test, and the tokens that core would sign for its runs."""

import json
import time
from base64 import urlsafe_b64encode
from pathlib import Path

import jwt
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives.serialization import Encoding, NoEncryption, PrivateFormat

KEYS = Path("/keys")
PROVIDER_KEY = KEYS / "anthropic"
SIGNER = KEYS / "runs.pem"
FIRST_KEY = "fake-first"


def token(signer: Ed25519PrivateKey | None = None, **claims: object) -> str:
    """Sign a token that works, except for the claims given. None leaves a claim out."""
    claims = {
        "iss": "geonosis",
        "aud": "gateway",
        "sub": "run-1",
        "exp": int(time.time()) + 600,
        "model": "claude-asked",
        **claims,
    }
    present = {name: value for name, value in claims.items() if value is not None}
    return jwt.encode(present, signer or SIGNER.read_text(), algorithm="EdDSA", headers={"kid": "runs"})


def write_for_the_gateway(path: Path, text: str) -> None:
    """Replace the file in one step. The gateway runs as another user, so all can read it."""
    new = path.with_suffix(".new")
    new.write_text(text)
    new.chmod(0o644)
    new.rename(path)


def make_keys() -> None:
    signer = Ed25519PrivateKey.generate()
    SIGNER.write_bytes(signer.private_bytes(Encoding.PEM, PrivateFormat.PKCS8, NoEncryption()))
    public = urlsafe_b64encode(signer.public_key().public_bytes_raw()).decode().rstrip("=")
    key = {"kty": "OKP", "crv": "Ed25519", "x": public, "kid": "runs", "alg": "EdDSA", "use": "sig"}
    write_for_the_gateway(KEYS / "runs.jwks.json", json.dumps({"keys": [key]}))
    write_for_the_gateway(PROVIDER_KEY, FIRST_KEY)


if __name__ == "__main__":
    make_keys()
