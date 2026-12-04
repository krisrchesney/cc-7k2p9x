"""Tiny static server for Chess Coach. Same as `python -m http.server`, but with caching turned off
so the browser always loads the latest files while we are building. Run: python serve.py   (add --lan to let other devices on your home network connect)"""
import functools
import http.server
import os
import sys

PORT = 8765
ROOT = os.path.dirname(os.path.abspath(__file__))


class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


if __name__ == "__main__":
    handler = functools.partial(Handler, directory=ROOT)
    host = "0.0.0.0" if "--lan" in sys.argv else "127.0.0.1"
    with http.server.ThreadingHTTPServer((host, PORT), handler) as srv:
        print(f"Chess Coach: http://localhost:{PORT}/index.html")
        srv.serve_forever()
