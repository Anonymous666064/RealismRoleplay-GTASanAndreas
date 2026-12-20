#!/usr/bin/env python3
"""Local launcher for web-gta. Python stdlib only (Tkinter if installed).

Put this file in the web-gta folder and run:  python3 launcher.py

- Serves the built game (dist/) on 127.0.0.1 only. Nothing outside this
  computer can connect to it.
- Sends a strict Content-Security-Policy with every page, so the browser
  itself refuses to load or contact anything that isn't this local server.
  Any blocked attempt is reported back and printed in the launcher log.
- Buttons: Launch Game, Verify Game Files, Repair Installation,
  Rebuild Game, Open Game Folder, Exit.
- Never goes online on its own. A first-time install of build tools asks
  you first.
"""
import http.server
import json
import mimetypes
import os
import shutil
import socketserver
import subprocess
import sys
import threading
import webbrowser

ROOT = os.path.dirname(os.path.abspath(__file__))
DIST = os.path.join(ROOT, "dist")
HOST = "127.0.0.1"
PORT = int(os.environ.get("WEBGTA_PORT", "8765"))
MIN_FREE_GB = 3

CSP = "; ".join([
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:",
    "worker-src 'self' blob:",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "media-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self' data: blob:",
    "manifest-src 'self'",
    "object-src 'none'",
    "frame-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "report-uri /__csp-report",
])

for ext, mt in {".wasm": "application/wasm", ".bin": "application/octet-stream",
                ".js": "text/javascript", ".mjs": "text/javascript",
                ".webmanifest": "application/manifest+json", ".json": "application/json",
                ".svg": "image/svg+xml", ".ttf": "font/ttf", ".woff2": "font/woff2"}.items():
    mimetypes.add_type(mt, ext)

violations = []
log = lambda m: print(m, flush=True)


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=DIST, **kw)

    def end_headers(self):
        self.send_header("Content-Security-Policy", CSP)
        self.send_header("X-Content-Type-Options", "nosniff")
        if self.path.endswith("sw.js") or self.path.endswith(".html") or self.path in ("/", ""):
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def do_POST(self):
        if self.path.startswith("/__csp-report"):
            n = int(self.headers.get("Content-Length", "0") or 0)
            body = self.rfile.read(min(n, 65536)).decode("utf-8", "replace")
            try:
                r = json.loads(body).get("csp-report", {})
                msg = f"BLOCKED outside request: {r.get('blocked-uri')} ({r.get('violated-directive')})"
            except ValueError:
                msg = "BLOCKED outside request (unreadable report)"
            violations.append(msg)
            log(msg)
            self.send_response(204)
            self.end_headers()
        else:
            self.send_error(405)

    def log_message(self, fmt, *args):
        pass  # keep the log quiet; violations are logged separately


class Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


_server = None


def start_server():
    global _server
    if _server:
        return True
    if not os.path.isfile(os.path.join(DIST, "index.html")):
        log("The game isn't built yet (no dist/index.html). Press Rebuild Game first.")
        return False
    _server = Server((HOST, PORT), Handler)
    threading.Thread(target=_server.serve_forever, daemon=True).start()
    log(f"Serving {DIST} on http://{HOST}:{PORT}/ (this computer only)")
    return True


def launch():
    if start_server():
        webbrowser.open(f"http://localhost:{PORT}/")


def verify():
    sys.path.insert(0, ROOT)
    try:
        import offline_audit
    except ImportError:
        log("offline_audit.py isn't next to launcher.py.")
        return 1
    old = sys.argv
    sys.argv = ["offline_audit.py", ROOT]
    try:
        return offline_audit.main()
    finally:
        sys.argv = old


def run(cmd):
    log("$ " + " ".join(cmd))
    p = subprocess.Popen(cmd, cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    for line in p.stdout:
        log(line.rstrip())
    return p.wait()


def repair():
    """Restores broken world files from the local git copy. No download."""
    if not os.path.isdir(os.path.join(ROOT, ".git")):
        log("No .git folder, so there's no local copy to restore from.")
        return
    code = run(["git", "status", "--porcelain", "--", "public", "src", "index.html"])
    code = run(["git", "restore", "--source=HEAD", "--", "public", "src", "index.html"])
    log("Repair finished." if code == 0 else "Repair failed; see the lines above.")


def free_gb():
    return shutil.disk_usage(ROOT).free / 1024 ** 3


def rebuild(confirm):
    if free_gb() < MIN_FREE_GB:
        log(f"Only {free_gb():.1f} GB free; the build needs about {MIN_FREE_GB} GB. Free up space first.")
        return
    if not shutil.which("npm"):
        log("npm isn't installed. In the Linux terminal run: sudo apt install nodejs npm (Node 20 or newer).")
        return
    if not os.path.isdir(os.path.join(ROOT, "node_modules")):
        if not confirm("The build tools (three, rapier, vite...) aren't installed yet.\n"
                       "Installing them downloads packages from the npm registry once, "
                       "using the exact versions in package-lock.json.\n"
                       "After that, building and playing never go online.\n\nInstall now?"):
            log("Install skipped. Nothing was downloaded.")
            return
        if run(["npm", "ci", "--no-audit", "--no-fund"]) != 0:
            log("Install failed; see the lines above.")
            return
    # BASE_PATH=/ so the game is served from the root of the local server.
    env_cmd = ["env", "BASE_PATH=/", "npm", "run", "build"]
    log("Build finished." if run(env_cmd) == 0 else "Build failed; see the lines above.")


def open_folder():
    opener = shutil.which("xdg-open") or shutil.which("open")
    if opener:
        subprocess.Popen([opener, ROOT])
    else:
        log(f"Game folder: {ROOT}")


def gui():
    import tkinter as tk
    from tkinter import messagebox, scrolledtext

    win = tk.Tk()
    win.title("Web GTA, local launcher")
    win.geometry("640x420")
    box = scrolledtext.ScrolledText(win, height=16, state="disabled")

    def gui_log(msg):
        def put():
            box.configure(state="normal")
            box.insert("end", str(msg) + "\n")
            box.see("end")
            box.configure(state="disabled")
        win.after(0, put)

    global log
    log = gui_log

    def bg(fn):
        return lambda: threading.Thread(target=fn, daemon=True).start()

    def ask(q):
        result = {}
        ev = threading.Event()
        def show():
            result["v"] = messagebox.askyesno("Web GTA", q)
            ev.set()
        win.after(0, show)
        ev.wait()
        return result["v"]

    bar = tk.Frame(win)
    bar.pack(fill="x", padx=6, pady=6)
    for text, fn in [("Launch Game", launch), ("Verify Game Files", bg(verify)),
                     ("Repair Installation", bg(repair)), ("Rebuild Game", bg(lambda: rebuild(ask))),
                     ("Open Game Folder", open_folder), ("Exit", win.destroy)]:
        tk.Button(bar, text=text, command=fn).pack(side="left", padx=2)
    box.pack(fill="both", expand=True, padx=6, pady=(0, 6))
    gui_log(f"Game folder: {ROOT}")
    gui_log(f"Free space: {free_gb():.1f} GB")
    win.mainloop()


def text_menu():
    def ask(q):
        return input(q + " [y/N] ").strip().lower().startswith("y")
    acts = {"1": launch, "2": verify, "3": repair, "4": lambda: rebuild(ask), "5": open_folder}
    while True:
        c = input("\n1 Launch  2 Verify  3 Repair  4 Rebuild  5 Open folder  6 Exit > ").strip()
        if c == "6":
            break
        if c in acts:
            acts[c]()


if __name__ == "__main__":
    if "--serve" in sys.argv:          # headless: just serve until Ctrl+C
        if start_server():
            threading.Event().wait()
    else:
        try:
            gui()
        except Exception as e:  # no Tkinter or no display
            print(f"(No window available: {e}. Using the text menu.)")
            text_menu()
