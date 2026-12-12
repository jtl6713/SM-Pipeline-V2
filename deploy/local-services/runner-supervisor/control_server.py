"""Local-only authenticated lifecycle RPC. No public tunnel or generic shell.

Provisioning must reserve the fixed port and protect the separate secret file
under the S4U principal's ACL. No requests are logged, including credentials.
"""
from http.server import BaseHTTPRequestHandler, HTTPServer
import json
import re
import socket

HOST = "127.0.0.1"
PORT = 3351
MAX_BODY = 2048
OPERATIONS = {"status", "begin", "start", "stop", "restart", "finish", "reconcile-startup"}

def decode_command(raw):
    def unique(pairs):
        obj = {}
        for key, value in pairs:
            if key in obj:
                raise ValueError("duplicate key")
            obj[key] = value
        return obj
    data = json.loads(raw.decode("utf-8"), object_pairs_hook=unique)
    if not isinstance(data, dict) or data.get("operation") not in OPERATIONS:
        raise ValueError("invalid operation")
    op = data["operation"]
    expected = {"operation"}
    if op not in ("status", "begin", "reconcile-startup"):
        expected.add("token")
    if op in ("start", "restart"):
        expected.add("source")
    if set(data) != expected:
        raise ValueError("invalid fields")
    if "token" in data and (not isinstance(data["token"], str) or not re.fullmatch("[0-9a-f]{64}", data["token"])):
        raise ValueError("invalid token")
    if "source" in data and (not isinstance(data["source"], str) or not re.fullmatch("[0-9a-f]{40}", data["source"])):
        raise ValueError("invalid source")
    return data

class ControlServer(HTTPServer):
    allow_reuse_address = False
    request_queue_size = 4
    timeout = 1

    def __init__(self, lifecycle):
        self.lifecycle = lifecycle
        super().__init__((HOST, PORT), Handler)

    def server_bind(self):
        # Windows SO_EXCLUSIVEADDRUSE prevents another process binding this
        # address/port even with SO_REUSEADDR.
        if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()

    def get_request(self):
        conn, addr = super().get_request()
        conn.settimeout(5)
        return conn, addr

class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def _reply(self, status, result):
        body = json.dumps(result, separators=(",", ":")).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Connection", "close")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        self.close_connection = True
        if (self.path != "/v1/control" or self.client_address[0] != HOST
                or self.headers.get_all("Host") != [f"{HOST}:{PORT}"]
                or any(k.lower() in ("forwarded", "x-forwarded-for", "x-forwarded-host", "cf-connecting-ip", "origin") for k in self.headers)
                or self.headers.get("Transfer-Encoding") is not None
                or self.headers.get_all("Content-Type") != ["application/json"]):
            self._reply(400, {"ok": False})
            return
        auth = self.headers.get_all("Authorization")
        if not auth or len(auth) != 1 or not auth[0].startswith("Bearer "):
            self._reply(401, {"ok": False})
            return
        secret = auth[0][7:]
        try:
            self.server.lifecycle._auth(secret)
        except Exception:
            self._reply(401, {"ok": False})
            return
        try:
            sizes = self.headers.get_all("Content-Length")
            if not sizes or len(sizes) != 1 or not re.fullmatch("[0-9]{1,4}", sizes[0]):
                raise ValueError("invalid body length")
            n = int(sizes[0])
            if not 0 < n <= MAX_BODY:
                raise ValueError("invalid body size")
            data = decode_command(self.rfile.read(n))
        except Exception:
            self._reply(400, {"ok": False})
            return
        try:
            op = data.pop("operation")
            result = self.server.lifecycle.command(secret, op, **data)
        except Exception:
            # Do not expose token, request, path, subprocess output or stack.
            self._reply(409, {"ok": False, "state": self.server.lifecycle.state})
            return
        self._reply(200, {"ok": True, **result})

    def do_GET(self):
        self._reply(405, {"ok": False})
