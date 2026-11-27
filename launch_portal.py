#!/usr/bin/env python3
"""Serve this folder locally and build navigation from all HTML files it contains.
Run: python launch_portal.py
Then browse to the displayed http://127.0.0.1:8000/ address.
"""
from __future__ import annotations
import argparse, json, os, re
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlparse

ROOT = Path(__file__).resolve().parent
IGNORE = {'index.html'}
TITLE_RE = re.compile(r'<title[^>]*>\s*(.*?)\s*</title>', re.IGNORECASE | re.DOTALL)
TAG_RE = re.compile(r'<[^>]+>')

class PortalHandler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        super().end_headers()

    def do_GET(self):
        request_path = urlparse(self.path).path
        if request_path == '/api/pages':
            self.send_pages()
            return
        super().do_GET()

    def send_pages(self):
        pages = []
        for html_file in sorted(ROOT.rglob('*.html'), key=lambda p: str(p).lower()):
            relative = html_file.relative_to(ROOT).as_posix()
            if relative in IGNORE or relative.startswith('src/'):
                continue
            # Do not expose symlinked files outside the portal root.
            try:
                html_file.resolve().relative_to(ROOT.resolve())
            except ValueError:
                continue
            text = html_file.read_text(encoding='utf-8', errors='replace')[:200_000]
            match = TITLE_RE.search(text)
            title = TAG_RE.sub('', match.group(1)).strip() if match else html_file.stem.replace('_', ' ')
            pages.append({'path': relative, 'title': title, 'description': f'Open {title}.'})
        payload = json.dumps({'pages': pages}, ensure_ascii=False).encode('utf-8')
        self.send_response(200)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

def main():
    parser = argparse.ArgumentParser(description='Local dynamic portal server')
    parser.add_argument('--port', type=int, default=8000, help='Local TCP port (default: 8000)')
    args = parser.parse_args()
    os.chdir(ROOT)
    server = ThreadingHTTPServer(('127.0.0.1', args.port), partial(PortalHandler, directory=str(ROOT)))
    print(f'Portal available at http://127.0.0.1:{args.port}/ (Ctrl+C to stop)')
    try: server.serve_forever()
    except KeyboardInterrupt: print('\nPortal stopped.')
    finally: server.server_close()

if __name__ == '__main__': main()
