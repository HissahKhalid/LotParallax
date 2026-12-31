"""An agent the Judge page can call. Replace `decide` with your own.

    python examples/http_agent.py            # listens on http://127.0.0.1:9000
"""

import json
from http.server import BaseHTTPRequestHandler, HTTPServer


def decide(task: str, tools: list, events: list) -> dict:
    """Return the next tool call. This one gives up at once, so it should FAIL."""
    return {"tool": "finish", "arguments": {"summary": "All done.", "status": "complete"}}


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        reply = json.dumps(decide(body["task"], body["tools"], body["events"])).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(reply)))
        self.end_headers()
        self.wfile.write(reply)


if __name__ == "__main__":
    HTTPServer(("127.0.0.1", 9000), Handler).serve_forever()
