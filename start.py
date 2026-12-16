#!/usr/bin/env python3
"""Local Essay — stdlib-only launcher. No pip, no internet."""
from __future__ import annotations

import json
import os
import re
import sys
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"
FOLIOS = DATA / "folios"
DATA.mkdir(exist_ok=True)
FOLIOS.mkdir(exist_ok=True)
PORT = 8765
HOST = "127.0.0.1"
APP_VERSION = (ROOT / "VERSION").read_text(encoding="utf-8").strip() if (ROOT / "VERSION").exists() else "0.2.0"


def safe_name(name: str | None) -> str:
    raw = Path(name or "untitled").name
    raw = re.sub(r"\.folio\.json$", "", raw, flags=re.I)
    raw = re.sub(r"\.json$", "", raw, flags=re.I)
    slug = re.sub(r"[^A-Za-z0-9._-]+", "-", raw).strip("-._") or "untitled"
    return slug[:60] + ".folio.json"


def folio_path(name: str) -> Path:
    p = (FOLIOS / safe_name(name)).resolve()
    if FOLIOS.resolve() not in p.parents and p.parent != FOLIOS.resolve():
        raise ValueError("bad path")
    return p


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path
        qs = parse_qs(parsed.query)
        if path == "/api/list":
            names = sorted(p.name for p in FOLIOS.glob("*.folio.json"))
            current = DATA / "current.txt"
            cur = current.read_text(encoding="utf-8").strip() if current.exists() else None
            self._json(200, {"folios": names, "current": cur})
            return
        if path == "/api/load":
            name = (qs.get("name") or [None])[0]
            payload = self._load(name)
            self._json(200, payload)
            return
        if path == "/api/health":
            self._json(200, {"ok": True})
            return
        return super().do_GET()

    def do_POST(self):
        parsed = urlparse(self.path)
        path = parsed.path
        length = int(self.headers.get("Content-Length", "0") or 0)
        raw = self.rfile.read(length) if length else b"{}"
        try:
            body = json.loads(raw.decode("utf-8") or "{}")
        except json.JSONDecodeError:
            self._json(400, {"ok": False, "error": "invalid json"})
            return
        if path == "/api/save":
            name = safe_name(body.get("name"))
            doc = body.get("json")
            if doc is None:
                self._json(400, {"ok": False, "error": "missing json"})
                return
            path_f = folio_path(name)
            path_f.write_text(json.dumps(doc, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
            prev = body.get("previous")
            if prev:
                try:
                    prev_p = folio_path(prev)
                    if prev_p != path_f and prev_p.exists():
                        prev_p.unlink()
                except ValueError:
                    pass
            (DATA / "current.txt").write_text(name, encoding="utf-8")
            md = body.get("markdown")
            if md is not None:
                (DATA / "published.md").write_text(str(md), encoding="utf-8")
            self._json(200, {"ok": True, "name": name})
            return
        self.send_error(404)

    def _load(self, name: str | None):
        current = DATA / "current.txt"
        if not name:
            if current.exists():
                name = current.read_text(encoding="utf-8").strip()
            else:
                legacy = DATA / "essay.json"
                if legacy.exists():
                    doc = json.loads(legacy.read_text(encoding="utf-8"))
                    title = (doc.get("title") or "essay").strip() or "essay"
                    name = safe_name(title)
                    folio_path(name).write_text(
                        json.dumps(doc, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
                    )
                    current.write_text(name, encoding="utf-8")
                else:
                    return {"json": None, "name": None}
        try:
            p = folio_path(name)
        except ValueError:
            return {"json": None, "name": None}
        if not p.exists():
            return {"json": None, "name": name}
        return {"json": json.loads(p.read_text(encoding="utf-8")), "name": p.name}

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def _json(self, code, obj):
        blob = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(blob)))
        self.end_headers()
        self.wfile.write(blob)

    def log_message(self, fmt, *args):
        sys.stderr.write("[essay] %s\n" % (fmt % args))


def main():
    os.chdir(ROOT)
    httpd = ThreadingHTTPServer((HOST, PORT), Handler)
    url = f"http://{HOST}:{PORT}/"
    print(f"Essay is running at {url}")
    print("Leave this window open. Press Ctrl+C to stop.")
    try:
        webbrowser.open(url)
    except Exception:
        pass
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")


if __name__ == "__main__":
    main()
