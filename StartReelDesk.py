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
         "/scene.webp": ("scene.webp", "image/webp"),
         "/figure.webp": ("figure.webp", "image/webp"),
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
    enums = {"mood": ("Joy", "Wonder", "Concern", "Calm", "Angry", "Sad", "Confused", "Laugh"),
             "cut": ("Sweep", "Buns", "Bob"), "accessory": ("Headphones", "Glasses", "None"),
             "lighting": ("Sunset", "Cozy"), "quality": ("Draft", "Fine")}
    defaults = {"eyes":"Standard", "brows":"Natural", "nose":"Medium",
                "freckles":"On", "jaw":"Soft", "framing": "Portrait", "age": "Youth", "build": "Regular",
                "outfit": "Hoodie", "trousers": "303552", "trim": "F5AC49"}
    enums.update(eyes=("Compact","Standard","Large"), brows=("Fine","Natural","Bold"),
                 nose=("Small","Medium","Wide"), freckles=("On","Off"),
                 jaw=("Tapered","Soft","Round"), framing=("Portrait", "Full body"), age=("Child","Youth","Adult","Elder"),
                 build=("Slim","Regular","Broad"), outfit=("Hoodie","Varsity","Turtleneck"))
    raw = {**defaults, **raw}
    out = {}
    for name, values in enums.items():
        if raw.get(name) not in values:
            raise ValueError()
        out[name] = raw[name]
    for name in ("skin", "hair", "coat", "iris", "trousers", "trim"):
        if not re.fullmatch("[A-Fa-f0-9]{6}", raw.get(name, "")):
            raise ValueError()
        out[name] = raw[name]
    if type(raw.get("yaw")) is not int or not -180 <= raw["yaw"] <= 180:
        raise ValueError()
    out["yaw"] = raw["yaw"]
    out["width"], out["samples"] = (640, 32) if out["quality"] == "Fine" else (320, 10)
    return out


def check_scene(raw):
    """Accept bounded numeric placement data and validated character settings only."""
    if not isinstance(raw,dict):
        raise ValueError()

    def number(item,key,low,high):
        value=item.get(key)
        if type(value) not in (int,float) or not low <= value <= high:
            raise ValueError()
        return value

    def choice(item,key,options):
        if item.get(key) not in options:
            raise ValueError()
        return item[key]

    def place(item):
        if not isinstance(item,dict):
            raise ValueError()
        return dict(x=number(item,'x',-5,5), depth=number(item,'depth',-2,4))

    out=dict(location=choice(raw,'location',('Classroom','Bedroom','Office','Street')),
             time=choice(raw,'time',('Day','Night')), angle=number(raw,'angle',-22,22),
             lens=number(raw,'lens',42,84), height=number(raw,'height',2,10),
             actors=[], props=[])
    if not isinstance(raw.get('actors'),list) or len(raw['actors'])>4:
        raise ValueError()
    if not isinstance(raw.get('props'),list) or len(raw['props'])>8:
        raise ValueError()
    for item in raw['actors']:
        entry=place(item)
        entry['scale']=number(item,'scale',60,125)
        entry['design']=check(item.get('design'))
        out['actors'].append(entry)
    for item in raw['props']:
        entry=place(item)
        entry['kind']=choice(item,'kind',('Plant','Lamp','Bench','Bookshelf'))
        out['props'].append(entry)
    quality=choice(raw,'quality',('Draft','Fine'))
    out['width'],out['samples']=(288,8) if quality=='Draft' else (540,24)
    return out


def render(executable, settings, editable=False):
    with TemporaryDirectory() as tmp:
        cfg = Path(tmp) / "settings.json"
        target = Path(tmp) / ("character.blend" if editable else "still.png")
        cfg.write_text(json.dumps(settings), encoding="utf8")
        subprocess.run([executable, "--background", "--factory-startup", "-t",
                        str(min(os.cpu_count() or 2, 8)), "--python-exit-code", "1",
                        "-P", str(ROOT / "portrait.py"), "--", str(cfg), str(target)],
                       check=True, timeout=900, cwd=tmp)
        return target.read_bytes()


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
        if self.path not in ("/still", "/model", "/scene", "/scene-model") or self.headers.get("Host") != HOST or self.headers.get("Origin") != URL:
            return self.reply(403, "Open the studio at " + URL)
        try:
            size = int(self.headers.get("Content-Length", 0))
            is_set = self.path in ("/scene", "/scene-model")
            if not 0 < size <= (16384 if is_set else 2048) or self.headers.get_content_type() != "application/json":
                raise ValueError()
            settings = (check_scene if is_set else check)(json.loads(self.rfile.read(size)))
        except (TypeError, ValueError):
            return self.reply(400, "Invalid render settings")
        exe = blender()
        if not exe:
            return self.reply(503, "Install Blender 4.3 or set BLENDER_PATH to the Blender executable.")
        if not BUSY.acquire(False):
            return self.reply(409, "Another still is rendering. Try again after it finishes.")
        try:
            data = render(exe, settings, editable=self.path in ("/model", "/scene-model"))
        except (subprocess.SubprocessError, OSError):
            return self.reply(500, "Blender could not render. Check the launcher window for details.")
        finally:
            BUSY.release()
        self.reply(200, data, "application/octet-stream" if self.path in ("/model", "/scene-model") else "image/png")


if __name__ == "__main__":
    with ThreadingHTTPServer(ADDRESS, Editor) as server:
        print("Studio:", URL, "| Blender:", blender() or "not detected", "| Ctrl+C to stop")
        webbrowser.open(URL)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
