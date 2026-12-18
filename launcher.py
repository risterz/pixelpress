"""Serve the bundled static application exclusively on an ephemeral loopback port."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import argparse
import os
import threading
from urllib.parse import urlsplit
import webbrowser

BASE = Path(__file__).resolve().parent / "dist"
TYPES = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
         ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".woff2": "font/woff2",
         ".png": "image/png", ".ico": "image/x-icon", ".webp": "image/webp"}

def static_paths(base):
    if not (base / "index.html").is_file():
        raise SystemExit("PixelPress is missing its dist folder. Extract the entire ZIP into a new folder, then open the launcher again.")
    root = base.resolve()
    out = {}
    for f in root.rglob("*"):
        if not f.is_file() or f.is_symlink() or f.suffix.lower() not in TYPES or not f.resolve().is_relative_to(root):
            continue
        key = "/" + f.relative_to(root).as_posix()
        if key == "/index.html" or key == "/pixelpress.svg" or key.startswith("/assets/"):
            out[key] = f
    out["/"] = out["/index.html"]
    return out

def read_headers(base):
    # Same universal response headers as the checked-in Cloudflare Pages config.
    rows = (base / "_headers").read_text(encoding="utf-8").splitlines()
    active = False
    headers = {}
    for row in rows:
        if not row.strip():
            continue
        if not row.startswith((" ", "\t")):
            active = row == "/*"
        elif active:
            name, val = row.strip().split(":", 1)
            headers[name] = val.strip()
    return headers

def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--no-browser", action="store_true")
    ap.add_argument("--self-test", action="store_true", help="Check embedded asset delivery without opening a port or browser")
    opt = ap.parse_args()
    assets = static_paths(BASE)
    headers = read_headers(BASE)

    class StaticHandler(BaseHTTPRequestHandler):
        server_version = "PixelPress"
        sys_version = ""
        def log_message(self, *args):
            pass
        def setup(self):
            super().setup()
            self.connection.settimeout(12)
        def do_HEAD(self):
            self.serve(False)
        def do_GET(self):
            self.serve(True)
        def serve(self, body):
            if self.headers.get("Host") != f"127.0.0.1:{self.server.server_port}":
                self.send_error(403)
                return
            try:
                uri = urlsplit(self.path)
            except ValueError:
                self.send_error(400)
                return
            path = assets.get(uri.path)
            if uri.netloc or uri.scheme or path is None:
                self.send_error(404)
                return
            try:
                data = path.read_bytes()
            except OSError:
                self.send_error(404)
                return
            self.send_response(200)
            self.send_header("Content-Type", TYPES[path.suffix.lower()])
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-cache")
            for key, value in headers.items():
                self.send_header(key, value)
            self.end_headers()
            if body:
                try:
                    self.wfile.write(data)
                except (BrokenPipeError, ConnectionResetError):
                    pass
    if opt.self_test:
        # Exercise the real handler with a local byte stream; never open a socket.
        from io import BytesIO
        from types import SimpleNamespace
        class MemorySocket:
            def __init__(self, message):
                self.request = BytesIO(message)
                self.response = bytearray()
            def makefile(self, *args):
                return self.request
            def settimeout(self, seconds):
                pass
            def sendall(self, data):
                self.response.extend(data)
        def req(method, url, host="127.0.0.1:20001"):
            sock = MemorySocket(f"{method} {url} HTTP/1.0\r\nHost: {host}\r\n\r\n".encode())
            StaticHandler(sock, ("127.0.0.1", 20001), SimpleNamespace(server_port=20001))
            meta, body = bytes(sock.response).split(b"\r\n\r\n", 1)
            return int(meta.split()[1]), meta, body
        for url, file in assets.items():
            status, head, data = req("GET", url)
            if status != 200 or data != file.read_bytes() or b"connect-src 'none'" not in head:
                raise SystemExit(f"Static asset check failed: {url}")
        for method, url, host, expected in [
            ("GET", "/README.md", "127.0.0.1:20001", 404),
            ("GET", "/_headers", "127.0.0.1:20001", 404),
            ("GET", "/", "example.invalid", 403),
            ("POST", "/", "127.0.0.1:20001", 501),
        ]:
            if req(method, url, host)[0] != expected:
                raise SystemExit("Static request restriction check failed.")
        if req("HEAD", "/")[2]:
            raise SystemExit("HEAD response unexpectedly contained data.")
        print(f"PASS: {len(assets)} static routes, CSP, read-only requests, allowed host, HEAD.")
        return
    # Keep the browser origin stable between launches so local preferences survive.
    # The first address (or any occupied one) is replaced with an OS-assigned port.
    cache_base = os.getenv("LOCALAPPDATA") if os.name == "nt" else os.getenv("XDG_STATE_HOME", str(Path.home() / ".local" / "state"))
    state = Path(cache_base) / "PixelPress" / "port-v1" if cache_base else None
    port = 0
    if state is not None:
        try:
            value = int(state.read_text(encoding="ascii")[:8].strip())
            if 1024 <= value <= 65535:
                port = value
        except (OSError, UnicodeError, ValueError):
            pass
    try:
        listener = ThreadingHTTPServer(("127.0.0.1", port), StaticHandler)
    except OSError:
        listener = ThreadingHTTPServer(("127.0.0.1", 0), StaticHandler)
    with listener as server:
        if state is not None:
            try:
                state.parent.mkdir(parents=True, exist_ok=True)
                state.write_text(str(server.server_port), encoding="ascii")
            except OSError:
                pass
        url = f"http://127.0.0.1:{server.server_port}/"
        print(f"PixelPress is ready: {url}\nKeep this window open while using the app. Press Ctrl+C to stop.", flush=True)
        if not opt.no_browser:
            threading.Thread(target=webbrowser.open, args=(url,), daemon=True).start()
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass

if __name__ == "__main__":
    main()
