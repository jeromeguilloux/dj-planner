#!/usr/bin/env python3
"""Local-only DJ Planner recipe. No uploads, no directory browsing."""
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
import webbrowser
import threading
import os
from urllib.parse import urlsplit, unquote
ROOT = Path(__file__).resolve().parents[1]
HOST, PORT = "127.0.0.1", 8765
ALLOWED = {"/", "/index.html", "/styles.css", "/business-studio.css", "/manifest.webmanifest", "/app.js", "/google-sync.js", "/recipe-mode.js", "/business-engine.js", "/business-studio.js", "/asset-engine.js", "/asset-studio.js", "/quote-engine.js", "/quote-studio.js", "/finance-engine.js", "/finance-studio.js", "/backup-engine.js", "/backup-studio.js", "/icons/icon-192.png", "/icons/icon-512.png", "/icons/apple-touch-icon.png"}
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
    def allowed(self):
        if unquote(urlsplit(self.path).path) not in ALLOWED:
            self.send_error(403, "Only application assets are served")
            return False
        return True
    def do_GET(self):
        if self.allowed(): super().do_GET()
    def do_HEAD(self):
        if self.allowed(): super().do_HEAD()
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
