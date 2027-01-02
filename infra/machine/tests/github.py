"""Answers core like GitHub when it starts. Core then reports each repo that has no main here.

It also gives the key on its input, and a secret, for the code of a new app.
"""

import json
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer

TOKEN = {
    "token": "of-the-test",
    "expires_at": "2999-01-01T00:00:00Z",
    "permissions": {},
}


KEY = sys.stdin.read()
RIGHTS = {"checks": "read", "contents": "write", "pull_requests": "write"}


class GitHub(BaseHTTPRequestHandler):
    def do_GET(self) -> None:
        if self.path.endswith("/installation"):
            self.answer(200, {"id": 7, "html_url": "", "permissions": RIGHTS})
        elif self.path == "/app":
            owner = {"login": "dev", "type": "User"}
            app = {
                "slug": "geonosis",
                "client_id": "Iv1.test",
                "owner": owner,
                "permissions": RIGHTS,
            }
            self.answer(200, app)
        elif self.path.startswith("/users/"):
            login = self.path.removeprefix("/users/")
            self.answer(200, {"id": 7, "login": login, "name": None})
        elif self.path.count("/") == 3:
            address = "http://127.0.0.1:8099/test.git"
            self.answer(200, {"node_id": "R_test", "clone_url": address})
        else:
            self.answer(404, {"message": "Not Found"})

    def do_POST(self) -> None:
        if self.path == "/app-manifests/code/conversions":
            app = {
                "id": 1,
                "slug": "geonosis",
                "pem": KEY,
                "client_secret": "of-the-test",
            }
            self.answer(201, app)
        else:
            self.answer(201, TOKEN)

    def answer(self, status: int, body: dict[str, object]) -> None:
        text = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(text)))
        self.end_headers()
        self.wfile.write(text)


HTTPServer(("127.0.0.1", 8099), GitHub).serve_forever()
