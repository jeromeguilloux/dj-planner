#!/usr/bin/env python3
"""Local-only DJ Planner recipe. No uploads, no directory browsing."""
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
import webbrowser
import threading
import os
ROOT = Path(__file__).resolve().parents[1]
HOST, PORT = "127.0.0.1", 8765
class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)
    def list_directory(self, path):
        self.send_error(403, "Directory browsing disabled")
        return None
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Security-Policy", "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; frame-src 'none'; base-uri 'self'; form-action 'self'; worker-src 'none'")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()
    def do_GET(self):
        if self.path.split("?",1)[0].endswith(".json"):
            self.send_error(403, "Private JSON is never served")
            return
        super().do_GET()
if __name__ == "__main__":
    os.chdir(ROOT)
    try:
        server = ThreadingHTTPServer((HOST, PORT), Handler)
    except OSError as exc:
        raise SystemExit("Port 8765 indisponible : fermer la precedente recette, sans modifier la production.") from exc
    url = f"http://{HOST}:{PORT}/"
    print("RECETTE LOCALE :", url, "\nAucun acces reseau externe via l'application. Ctrl+C pour arreter.", flush=True)
    threading.Timer(0.7, lambda: webbrowser.open(url)).start()
    try: server.serve_forever()
    except KeyboardInterrupt: pass
    finally: server.server_close()
