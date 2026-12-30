"""Zero-dependency stdlib HTTP wrapper around `vaidh.http_router`.

Used inside containers without `pip`/`fastapi`/`uvicorn` so the live preview
executes the exact same Python 3.11 router logic as `python_vaidh/api.py`.
For full FastAPI + compiled LangGraph deployment, run:
  uvicorn api:app --app-dir python_vaidh --host 0.0.0.0 --port 8001
"""

from __future__ import annotations

import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any
from urllib.parse import parse_qs, urlparse

from vaidh.data_loader import get_dataset
from vaidh.http_router import route_request


class VaidhHandler(BaseHTTPRequestHandler):
    def _send_json(self, code: int, payload: Any) -> None:
        raw = json.dumps(payload).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def _handle(self, method: str) -> None:
        parsed = urlparse(self.path)
        query = parse_qs(parsed.query)
        body: dict[str, Any] = {}
        length = int(self.headers.get("Content-Length") or "0")
        if length > 0:
            raw = self.rfile.read(length)
            try:
                body = json.loads(raw.decode("utf-8"))
            except Exception:
                body = {}
        try:
            code, payload = route_request(method, parsed.path, query, body, server_flavor="python-3.11-stdlib")
            self._send_json(code, payload)
        except Exception as err:
            self._send_json(500, {"error": str(err)})

    def do_GET(self) -> None:  # noqa: N802
        self._handle("GET")

    def do_POST(self) -> None:  # noqa: N802
        self._handle("POST")

    def do_DELETE(self) -> None:  # noqa: N802
        self._handle("DELETE")

    def log_message(self, fmt: str, *args: Any) -> None:
        print(f"[python-api] {fmt % args}", flush=True)


def main() -> None:
    port = int(os.environ.get("PYTHON_API_PORT", "8001"))
    ds = get_dataset()
    print(
        f"Python API warmed: {ds.library_stats['total_judgments']} SC judgments, "
        f"{len(ds.story_documents)} story docs, {len(ds.story_events)} events.",
        flush=True,
    )
    server = ThreadingHTTPServer(("127.0.0.1", port), VaidhHandler)
    print(f"Python backend listening on http://127.0.0.1:{port}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
