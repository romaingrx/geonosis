"""Answers core like GitHub when it starts. Core then reports each repo that has no main here."""

import json
from http.server import BaseHTTPRequestHandler, HTTPServer

TOKEN = {
    "token": "of-the-test",
    "expires_at": "2999-01-01T00:00:00Z",
    "permissions": {},
}


class GitHub(BaseHTTPRequestHandler):
    def do_GET(self) -> None:
        if self.path.endswith("/installation"):
            self.answer(200, {"id": 7, "permissions": {"checks": "read"}})
        elif self.path == "/app":
            self.answer(200, {"slug": "geonosis"})
        elif self.path.startswith("/users/"):
            login = self.path.removeprefix("/users/")
            self.answer(200, {"id": 7, "login": login, "name": None})
        elif self.path.count("/") == 3:
            address = "http://127.0.0.1:8099/test.git"
            self.answer(200, {"node_id": "R_test", "clone_url": address})
        else:
            self.answer(404, {"message": "Not Found"})

    def do_POST(self) -> None:
        self.answer(201, TOKEN)

    def answer(self, status: int, body: dict[str, object]) -> None:
        text = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(text)))
        self.end_headers()
        self.wfile.write(text)


HTTPServer(("127.0.0.1", 8099), GitHub).serve_forever()
