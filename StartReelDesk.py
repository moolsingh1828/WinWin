"""Local ReelDesk server. Render one still per explicit request."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Lock
import json
import os
import re
import shutil
import subprocess
import webbrowser

ROOT = Path(__file__).resolve().parent
ADDRESS = ("127.0.0.1", 8794)
HOST = "%s:%d" % ADDRESS
URL = "http://" + HOST
BUSY = Lock()
FILES = {"/": ("ReelDesk.html", "text/html; charset=utf-8"),
         "/portrait.webp": ("portrait.webp", "image/webp")}


def blender():
    candidates = sorted((Path(os.getenv("ProgramFiles", "C:/Program Files")) /
                         "Blender Foundation").glob("Blender */blender.exe"), reverse=True)
    for path in [os.getenv("BLENDER_PATH"), shutil.which("blender"), *candidates,
                 "/Applications/Blender.app/Contents/MacOS/Blender"]:
        if path and Path(path).is_file():
            return str(path)


def check(raw):
    if type(raw) is not dict:
        raise ValueError()
    enums = {"mood": ("Joy", "Wonder", "Concern", "Calm"),
             "cut": ("Sweep", "Buns", "Bob"), "accessory": ("Headphones", "None"),
             "lighting": ("Sunset", "Cozy"), "quality": ("Draft", "Fine")}
    out = {}
    for name, values in enums.items():
        if raw.get(name) not in values:
            raise ValueError()
        out[name] = raw[name]
    for name in ("skin", "hair", "coat", "iris"):
        if not re.fullmatch("[A-Fa-f0-9]{6}", raw.get(name, "")):
            raise ValueError()
        out[name] = raw[name]
    if type(raw.get("yaw")) is not int or not -32 <= raw["yaw"] <= 32:
        raise ValueError()
    out["yaw"] = raw["yaw"]
    out["width"], out["samples"] = (640, 32) if out["quality"] == "Fine" else (320, 10)
    return out


def render(executable, settings):
    with TemporaryDirectory() as tmp:
        cfg, png = Path(tmp) / "settings.json", Path(tmp) / "still.png"
        cfg.write_text(json.dumps(settings), encoding="utf8")
        subprocess.run([executable, "--background", "--factory-startup", "-t",
                        str(min(os.cpu_count() or 2, 8)), "--python-exit-code", "1",
                        "-P", str(ROOT / "portrait.py"), "--", str(cfg), str(png)],
                       check=True, timeout=900, cwd=tmp)
        return png.read_bytes()


class Editor(BaseHTTPRequestHandler):
    def reply(self, code, body, mime="text/plain; charset=utf-8"):
        if isinstance(body, str):
            body = body.encode()
        self.send_response(code)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.headers.get("Host") != HOST or self.path not in FILES:
            return self.reply(404, "Not found")
        path, mime = FILES[self.path]
        self.reply(200, (ROOT / path).read_bytes(), mime)

    def do_POST(self):
        if self.path != "/still" or self.headers.get("Host") != HOST or self.headers.get("Origin") != URL:
            return self.reply(403, "Open the studio at " + URL)
        try:
            size = int(self.headers.get("Content-Length", 0))
            if not 0 < size <= 2048 or self.headers.get_content_type() != "application/json":
                raise ValueError()
            settings = check(json.loads(self.rfile.read(size)))
        except (TypeError, ValueError):
            return self.reply(400, "Invalid portrait settings")
        exe = blender()
        if not exe:
            return self.reply(503, "Install Blender 4.3 or set BLENDER_PATH to the Blender executable.")
        if not BUSY.acquire(False):
            return self.reply(409, "Another still is rendering. Try again after it finishes.")
        try:
            data = render(exe, settings)
        except (subprocess.SubprocessError, OSError):
            return self.reply(500, "Blender could not render. Check the launcher window for details.")
        finally:
            BUSY.release()
        self.reply(200, data, "image/png")


if __name__ == "__main__":
    with ThreadingHTTPServer(ADDRESS, Editor) as server:
        print("Studio:", URL, "| Blender:", blender() or "not detected", "| Ctrl+C to stop")
        webbrowser.open(URL)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
