
#!/usr/bin/env python3

import os
import sys
import json
import time
import shutil
import signal
import socket
import threading
import subprocess
import tkinter as tk
import mimetypes
import webbrowser

from pathlib import Path
from urllib.parse import unquote, urlsplit, quote
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from tkinter import filedialog, messagebox, ttk


# ============================================================
# CONFIGURATION
# ============================================================

APP_NAME = "GAME LAUNCHER PRO"
VERSION = "5.2"

CONFIG_DIR = Path.home() / ".game_launcher_pro"
CONFIG_FILE = CONFIG_DIR / "settings.json"
PROFILE_DIR = CONFIG_DIR / "chromium_profile"

CONFIG_DIR.mkdir(parents=True, exist_ok=True)

DEFAULT_SIZE = "1280,800"


# ============================================================
# MIME TYPES
# ============================================================

CUSTOM_MIME = {
    ".js": "application/javascript",
    ".mjs": "application/javascript",
    ".css": "text/css",
    ".wasm": "application/wasm",
    ".glb": "model/gltf-binary",
    ".gltf": "model/gltf+json",
    ".bin": "application/octet-stream",
    ".json": "application/json",
    ".webmanifest": "application/manifest+json",
    ".svg": "image/svg+xml",
    ".ktx2": "image/ktx2",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".avif": "image/avif",
    ".mp4": "video/mp4",
    ".webm": "video/webm",
    ".mp3": "audio/mpeg",
    ".ogg": "audio/ogg",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
    ".ttf": "font/ttf",
}


for ext, mime in CUSTOM_MIME.items():
    mimetypes.add_type(mime, ext, strict=True)


# ============================================================
# GAME SERVER
# ============================================================

class GameServer:

    def __init__(self, directory):

        self.directory = Path(directory).resolve()
        self.server = None
        self.thread = None
        self.port = None

        self.requests = 0
        self.errors = 0
        self.lock = threading.Lock()

    def start(self, host="127.0.0.1"):

        if self.server:
            return self.port

        if not (self.directory / "index.html").is_file():
            raise FileNotFoundError("index.html was not found.")

        root = self.directory
        owner = self

        class Handler(SimpleHTTPRequestHandler):

            def __init__(self, *args, **kwargs):
                super().__init__(
                    *args,
                    directory=str(root),
                    **kwargs
                )

            def log_message(self, fmt, *args):
                print("[HTTP]", fmt % args)

            def translate_path(self, path):

                parsed = urlsplit(path)
                requested = unquote(parsed.path)

                requested = requested.lstrip("/")

                # Accept both deployment-prefixed and root paths.
                folder = root.name

                if requested == folder:
                    requested = ""

                elif requested.startswith(folder + "/"):
                    requested = requested[len(folder) + 1:]

                parts = [
                    p for p in requested.split("/")
                    if p not in ("", ".", "..")
                ]

                target = root.joinpath(*parts)

                try:
                    resolved = target.resolve()
                    resolved.relative_to(root)
                    return str(resolved)

                except (ValueError, OSError):
                    return str(root / "__invalid_path__")

            def do_GET(self):

                with owner.lock:
                    owner.requests += 1

                self.handle_request()

            def do_HEAD(self):
                self.handle_request()

            def handle_request(self):

                parsed = urlsplit(self.path)
                target = Path(self.translate_path(self.path))

                # SPA fallback only for extensionless navigation.
                if not target.exists():

                    suffix = Path(parsed.path).suffix

                    if not suffix:

                        index = root / "index.html"

                        if index.is_file():
                            self.path = "/index.html"

                    else:

                        with owner.lock:
                            owner.errors += 1

                if self.command == "HEAD":
                    super().do_HEAD()
                else:
                    super().do_GET()

            def guess_type(self, path):

                return CUSTOM_MIME.get(
                    Path(path).suffix.lower(),
                    mimetypes.guess_type(path)[0]
                    or "application/octet-stream"
                )

            def end_headers(self):

                self.send_header(
                    "Cache-Control",
                    "no-cache, must-revalidate"
                )

                super().end_headers()

        self.server = ThreadingHTTPServer(
            (host, 0),
            Handler
        )

        self.server.daemon_threads = True

        self.port = self.server.server_address[1]

        self.thread = threading.Thread(
            target=self.server.serve_forever,
            daemon=True
        )

        self.thread.start()

        return self.port

    def stop(self):

        if self.server:

            server = self.server
            self.server = None

            server.shutdown()
            server.server_close()

            if self.thread:
                self.thread.join(timeout=3)

            self.thread = None
            self.port = None


# ============================================================
# MAIN APPLICATION
# ============================================================

class GameLauncher:

    def __init__(self, root):

        self.root = root

        self.root.title(
            f"{APP_NAME} v{VERSION}"
        )

        self.root.geometry("1120x780")
        self.root.minsize(900, 650)
        self.root.configure(bg="#0a0f18")

        self.settings = self.load_settings()

        self.game_directory = Path(
            self.settings.get(
                "game_directory",
                str(Path.home())
            )
        )

        self.browser = None
        self.browser_version = "Not detected"

        self.game_server = None
        self.game_process = None

        self.game_url = None
        self.server_host_mode = "local"
        self.lan_url = None

        self.create_styles()
        self.create_interface()

        self.detect_browser()
        self.scan_game()

        self.root.protocol(
            "WM_DELETE_WINDOW",
            self.close_application
        )

        self.monitor()

    # ========================================================
    # SETTINGS
    # ========================================================

    def load_settings(self):

        try:
            if CONFIG_FILE.exists():
                return json.loads(
                    CONFIG_FILE.read_text()
                )
        except Exception:
            pass

        return {}

    def save_settings(self):

        self.settings.update({
            "game_directory": str(self.game_directory),
            "graphics_profile": self.graphics_var.get(),
            "window_width": self.width_var.get(),
            "window_height": self.height_var.get(),
        })

        CONFIG_FILE.write_text(
            json.dumps(self.settings, indent=4)
        )

    # ========================================================
    # STYLES
    # ========================================================

    def create_styles(self):

        style = ttk.Style()

        style.theme_use("clam")

        style.configure(
            "TCombobox",
            fieldbackground="#172334",
            background="#26364a",
            foreground="white"
        )

    def label(self, parent, text, size=10, color="#d8e0eb",
              bold=False):

        return tk.Label(
            parent,
            text=text,
            font=(
                "Arial",
                size,
                "bold" if bold else "normal"
            ),
            fg=color,
            bg=parent.cget("bg")
        )

    def button(self, parent, text, command,
               color="#263b54", width=20):

        return tk.Button(
            parent,
            text=text,
            command=command,
            bg=color,
            fg="white",
            activebackground="#385779",
            activeforeground="white",
            relief="flat",
            bd=0,
            font=("Arial", 10, "bold"),
            width=width,
            height=2,
            cursor="hand2"
        )

    # ========================================================
    # INTERFACE
    # ========================================================

    def create_interface(self):

        header = tk.Frame(
            self.root,
            bg="#121c2a",
            height=75
        )

        header.pack(fill="x")
        header.pack_propagate(False)

        self.label(
            header,
            "GAME LAUNCHER PRO",
            20,
            "#ffffff",
            True
        ).pack(
            side="left",
            padx=25,
            pady=18
        )

        self.label(
            header,
            "VERSION 5.2",
            9,
            "#f28a43",
            True
        ).pack(
            side="left"
        )

        self.browser_status = self.label(
            header,
            "BROWSER CHECKING",
            9,
            "#e5ad55",
            True
        )

        self.browser_status.pack(
            side="right",
            padx=25
        )

        # Scrollable content area: keeps the Serve Local controls visible
        # even on smaller Chromebook displays and compact desktop windows.
        content = tk.Frame(self.root, bg="#0a0f18")
        content.pack(fill="both", expand=True, padx=12, pady=10)

        canvas = tk.Canvas(
            content,
            bg="#0a0f18",
            highlightthickness=0,
            borderwidth=0
        )
        scrollbar = ttk.Scrollbar(content, orient="vertical", command=canvas.yview)
        canvas.configure(yscrollcommand=scrollbar.set)
        scrollbar.pack(side="right", fill="y")
        canvas.pack(side="left", fill="both", expand=True)

        body = tk.Frame(canvas, bg="#0a0f18")
        body_window = canvas.create_window((0, 0), window=body, anchor="nw")

        def update_scroll_region(_event=None):
            canvas.configure(scrollregion=canvas.bbox("all"))

        def resize_body(event):
            canvas.itemconfigure(body_window, width=event.width)
            update_scroll_region()

        body.bind("<Configure>", update_scroll_region)
        canvas.bind("<Configure>", resize_body)

        # Mouse-wheel support on Windows/macOS and Linux/ChromeOS.
        def scroll_content(event):
            if getattr(event, "num", None) == 4:
                canvas.yview_scroll(-3, "units")
            elif getattr(event, "num", None) == 5:
                canvas.yview_scroll(3, "units")
            else:
                canvas.yview_scroll(int(-event.delta / 120), "units")

        canvas.bind_all("<MouseWheel>", scroll_content)
        canvas.bind_all("<Button-4>", scroll_content)
        canvas.bind_all("<Button-5>", scroll_content)

        # GAME DIRECTORY

        folder = self.panel(body)

        self.label(
            folder,
            "GAME INSTALLATION",
            12,
            "#ffffff",
            True
        ).pack(
            anchor="w",
            padx=18,
            pady=(15, 10)
        )

        self.path_label = self.label(
            folder,
            "",
            10,
            "#a9b8ca"
        )

        self.path_label.pack(
            anchor="w",
            padx=18
        )

        folder_buttons = tk.Frame(
            folder,
            bg="#121c2a"
        )

        folder_buttons.pack(
            anchor="w",
            padx=18,
            pady=12
        )

        self.button(
            folder_buttons,
            "SELECT GAME FOLDER",
            self.select_folder,
            "#344d6c"
        ).pack(side="left", padx=(0, 8))

        self.button(
            folder_buttons,
            "RESCAN",
            self.scan_game
        ).pack(side="left")

        self.game_status = self.label(
            folder,
            "Waiting...",
            10,
            "#57d68d",
            True
        )

        self.game_status.pack(
            anchor="w",
            padx=18,
            pady=(0, 15)
        )

        # LAUNCH PANEL

        launch = self.panel(body)

        self.label(
            launch,
            "LAUNCH YOUR GAME",
            12,
            "#ffffff",
            True
        ).pack(
            anchor="w",
            padx=18,
            pady=(15, 12)
        )

        launch_buttons = tk.Frame(
            launch,
            bg="#121c2a"
        )

        launch_buttons.pack(
            anchor="w",
            padx=18,
            pady=(0, 18)
        )

        self.window_button = self.button(
            launch_buttons,
            "PLAY CHROMIUM WINDOWED",
            lambda: self.launch_game(False),
            "#e87832",
            22
        )

        self.window_button.pack(
            side="left",
            padx=(0, 10)
        )

        self.fullscreen_button = self.button(
            launch_buttons,
            "PLAY CHROMIUM FULLSCREEN",
            lambda: self.launch_game(True),
            "#c75b2c",
            22
        )

        self.fullscreen_button.pack(
            side="left",
            padx=(0, 10)
        )

        self.button(
            launch_buttons,
            "CLOSE GAME",
            self.close_game,
            "#34465c",
            17
        ).pack(side="left")

        # GRAPHICS SETTINGS

        graphics = self.panel(body)

        self.label(
            graphics,
            "GRAPHICS CONFIGURATION",
            12,
            "#ffffff",
            True
        ).pack(
            anchor="w",
            padx=18,
            pady=(15, 10)
        )

        settings_row = tk.Frame(
            graphics,
            bg="#121c2a"
        )

        settings_row.pack(
            anchor="w",
            padx=18,
            pady=(0, 15)
        )

        self.label(
            settings_row,
            "Graphics profile:",
            10
        ).pack(
            side="left",
            padx=(0, 10)
        )

        self.graphics_var = tk.StringVar(
            value=self.settings.get(
                "graphics_profile",
                "Automatic"
            )
        )

        self.graphics_select = ttk.Combobox(
            settings_row,
            textvariable=self.graphics_var,
            values=[
                "Automatic",
                "Hardware Acceleration",
                "Compatibility",
                "Software Rendering"
            ],
            state="readonly",
            width=27
        )

        self.graphics_select.pack(
            side="left",
            padx=(0, 20)
        )

        self.label(
            settings_row,
            "Resolution:",
            10
        ).pack(
            side="left",
            padx=(0, 8)
        )

        self.width_var = tk.StringVar(
            value=str(
                self.settings.get(
                    "window_width",
                    1280
                )
            )
        )

        self.height_var = tk.StringVar(
            value=str(
                self.settings.get(
                    "window_height",
                    800
                )
            )
        )

        tk.Entry(
            settings_row,
            textvariable=self.width_var,
            width=6,
            bg="#1c2a3a",
            fg="white",
            insertbackground="white",
            relief="flat"
        ).pack(side="left", padx=3)

        self.label(
            settings_row,
            "x",
            10
        ).pack(side="left")

        tk.Entry(
            settings_row,
            textvariable=self.height_var,
            width=6,
            bg="#1c2a3a",
            fg="white",
            insertbackground="white",
            relief="flat"
        ).pack(side="left", padx=3)

        # DIAGNOSTICS

        diagnostics = self.panel(body)

        self.label(
            diagnostics,
            "TOOLS & DIAGNOSTICS",
            12,
            "#ffffff",
            True
        ).pack(
            anchor="w",
            padx=18,
            pady=(15, 10)
        )

        tools = tk.Frame(
            diagnostics,
            bg="#121c2a"
        )

        tools.pack(
            anchor="w",
            padx=18,
            pady=(0, 15)
        )

        self.button(
            tools,
            "GPU DIAGNOSTICS",
            self.gpu_diagnostics
        ).pack(side="left", padx=(0, 8))

        self.button(
            tools,
            "GAME FILE CHECK",
            self.game_diagnostics
        ).pack(side="left", padx=(0, 8))

        self.button(
            tools,
            "SAVE SETTINGS",
            self.save_settings
        ).pack(side="left")

        # SERVER / BROWSER OPTIONS

        server = self.panel(body)

        self.label(
            server,
            "SERVE LOCAL - PLAY IN ANY BROWSER",
            11,
            "#ffffff",
            True
        ).pack(anchor="w", padx=18, pady=(12, 8))

        # Put the controls directly below the heading so they are not
        # pushed below the visible area on shorter screens.
        server_buttons = tk.Frame(server, bg="#121c2a")
        server_buttons.pack(anchor="w", padx=18, pady=(0, 10))

        self.button(
            server_buttons, "SERVE LOCAL", self.host_on_lan,
            "#23865c", 17
        ).pack(side="left", padx=(0, 8))

        self.button(
            server_buttons, "COPY WEB URL", self.copy_server_url,
            "#345b82", 17
        ).pack(side="left", padx=(0, 8))

        self.button(
            server_buttons, "OPEN DEFAULT BROWSER", self.open_default_browser,
            "#345b82", 22
        ).pack(side="left", padx=(0, 8))

        self.button(
            server_buttons, "STOP SERVER", self.stop_server,
            "#814343", 15
        ).pack(side="left")

        self.server_label = self.label(
            server, "Server offline.", 9, "#9eabba"
        )
        self.server_label.pack(anchor="w", padx=18, pady=(0, 4))

        self.url_label = self.label(
            server, "Web URL: server is offline.", 9, "#57b9ed"
        )
        self.url_label.pack(anchor="w", padx=18, pady=3)

        self.lan_label = self.label(
            server, "LAN URL: start Serve Local to create an address.", 9, "#57b9ed"
        )
        self.lan_label.pack(anchor="w", padx=18, pady=3)

        self.server_help = self.label(
            server,
            "Serve Local does not open Chromium. Copy the LAN URL into Firefox, Chrome, Brave, Safari, or another browser on the same network.",
            9, "#a9b8ca"
        )
        self.server_help.pack(anchor="w", padx=18, pady=(4, 12))

        # FOOTER

        self.status = self.label(
            body,
            "Launcher ready.",
            9,
            "#a5b5c8"
        )

        self.status.pack(
            anchor="w",
            pady=12
        )

    def panel(self, parent):

        frame = tk.Frame(
            parent,
            bg="#121c2a",
            highlightbackground="#26384c",
            highlightthickness=1
        )

        frame.pack(
            fill="x",
            pady=7
        )

        return frame

    # ========================================================
    # BROWSER DETECTION
    # ========================================================

    def detect_browser(self):

        saved = self.settings.get(
            "browser_command"
        )

        candidates = []

        if isinstance(saved, list):
            candidates.append(saved)

        for name in [
            "chromium",
            "chromium-browser",
            "google-chrome",
            "google-chrome-stable",
            "brave-browser"
        ]:

            path = shutil.which(name)

            if path:
                candidates.append([path])

        for command in candidates:

            try:

                result = subprocess.run(
                    command + ["--version"],
                    capture_output=True,
                    text=True,
                    timeout=5
                )

                if result.returncode == 0:

                    self.browser = command

                    self.browser_version = (
                        result.stdout.strip()
                        or result.stderr.strip()
                    )

                    self.browser_status.config(
                        text="BROWSER READY",
                        fg="#57d68d"
                    )

                    return True

            except Exception:
                continue

        self.browser = None

        self.browser_status.config(
            text="BROWSER NOT FOUND",
            fg="#ff6464"
        )

        return False

    # ========================================================
    # GAME FILES
    # ========================================================

    def select_folder(self):

        folder = filedialog.askdirectory(
            title="Select complete game directory"
        )

        if folder:

            self.game_directory = Path(folder)

            self.save_settings()
            self.scan_game()

    def scan_game(self):

        self.path_label.config(
            text=str(self.game_directory)
        )

        index = self.game_directory / "index.html"

        if index.is_file():

            self.game_status.config(
                text="GAME DETECTED - READY",
                fg="#57d68d"
            )

            self.status.config(
                text="Game directory verified."
            )

        else:

            self.game_status.config(
                text="INDEX.HTML NOT FOUND",
                fg="#ff6464"
            )

    # ========================================================
    # START SERVER
    # ========================================================

    def get_lan_ip(self):

        # Determine the active LAN interface without sending traffic.
        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        try:
            sock.connect(("192.0.2.1", 80))
            address = sock.getsockname()[0]
        except OSError:
            address = "127.0.0.1"
        finally:
            sock.close()
        return address

    def start_server(self, host="127.0.0.1"):

        if self.game_server:
            self.game_server.stop()

        self.game_server = GameServer(self.game_directory)
        port = self.game_server.start(host=host)

        folder = quote(self.game_directory.name, safe="")
        self.game_url = f"http://127.0.0.1:{port}/{folder}/"

        self.server_label.config(
            text="SERVER RUNNING" if host == "127.0.0.1" else "SERVE LOCAL ACTIVE - READY FOR BROWSER CONNECTIONS",
            fg="#57d68d"
        )
        self.url_label.config(text="Host URL: " + self.game_url)

        if host == "0.0.0.0":
            self.lan_url = f"http://{self.get_lan_ip()}:{port}/{folder}/"
            self.lan_label.config(text="LAN URL (paste into another device): " + self.lan_url)
        else:
            self.lan_url = None
            self.lan_label.config(text="LAN URL: Serve Local is not active.")

        return self.game_url

    def host_on_lan(self):

        if not (self.game_directory / "index.html").is_file():
            messagebox.showerror("Game Missing", "Select a game folder containing index.html first.")
            return

        try:
            # Bind to all network interfaces so other devices on the same
            # local network can reach the game. No browser is launched here.
            if self.game_server:
                self.game_server.stop()
                self.game_server = None

            self.start_server(host="0.0.0.0")
            self.status.config(text="Serve Local is active. Paste the LAN URL into any browser on this network.")
            messagebox.showinfo(
                "Serve Local is running",
                "Your game is now being served locally. This does NOT open Chromium or any other browser.\n\n"
                f"Copy/paste this URL into the browser of your choice:\n{self.lan_url}\n\n"
                "For another device, use this LAN URL while connected to the same Wi-Fi/LAN. "
                "Keep the launcher open. A firewall may ask you to allow local network access."
            )
        except Exception as error:
            self.stop_server()
            messagebox.showerror("Server Error", str(error))

    def copy_server_url(self):
        """Copy the LAN URL when hosting, otherwise the local URL."""
        url = self.lan_url or self.game_url
        if not url:
            messagebox.showwarning(
                "Server is not running",
                "Click SERVE LOCAL first to start the server and create a URL."
            )
            return

        self.root.clipboard_clear()
        self.root.clipboard_append(url)
        self.root.update_idletasks()
        self.status.config(text="Game URL copied. Paste it into your preferred browser.")
        messagebox.showinfo("URL copied", f"Copied this game URL:\n\n{url}")

    def open_default_browser(self):

        if not (self.game_directory / "index.html").is_file():
            messagebox.showerror("Game Missing", "Select a game folder containing index.html first.")
            return

        try:
            if not self.game_server:
                self.start_server(host="127.0.0.1")
            webbrowser.open(self.game_url, new=2)
            self.status.config(text="Game opened using the system default browser.")
        except Exception as error:
            messagebox.showerror("Browser Error", str(error))

    def stop_server(self):

        if self.game_server:
            self.game_server.stop()
            self.game_server = None

        self.game_url = None
        self.lan_url = None
        self.server_label.config(text="Server offline.", fg="#9eabba")
        self.url_label.config(text="Host URL: server is offline.")
        self.lan_label.config(text="LAN URL: start Serve Local to create an address.")

    # ========================================================
    # GPU PROFILES
    # ========================================================

    def get_gpu_arguments(self):

        profile = self.graphics_var.get()

        # Automatic: let Chromium select its
        # supported rendering backend.

        if profile == "Automatic":
            return [
                "--enable-webgl",
                "--enable-webgl2",
                "--enable-gpu",
            ]

        if profile == "Hardware Acceleration":

            return [
                "--enable-webgl",
                "--enable-webgl2",
                "--enable-gpu",
                "--ignore-gpu-blocklist",
                "--enable-gpu-rasterization",
                "--enable-accelerated-2d-canvas",
            ]

        if profile == "Compatibility":

            return [
                "--enable-webgl",
                "--enable-webgl2",
                "--use-gl=angle",
                "--use-angle=swiftshader",
            ]

        if profile == "Software Rendering":

            return [
                "--enable-webgl",
                "--enable-webgl2",
                "--use-gl=angle",
                "--use-angle=swiftshader",
            ]

        return []

    # ========================================================
    # LAUNCH GAME
    # ========================================================

    def launch_game(self, fullscreen=False):

        if not (self.game_directory / "index.html").is_file():

            messagebox.showerror(
                "Game Missing",
                "Select a directory containing index.html."
            )

            return

        if self.game_process:

            if self.game_process.poll() is None:

                messagebox.showwarning(
                    "Game Running",
                    "Close the current game first."
                )

                return

            self.game_process = None
            self.stop_server()

        if not self.detect_browser():

            messagebox.showerror(
                "Browser Missing",
                "Install Chromium with:\n\n"
                "sudo apt update\n"
                "sudo apt install chromium"
            )

            return

        try:

            self.save_settings()

            self.status.config(
                text="Starting complete game server..."
            )

            game_url = self.start_server()

            PROFILE_DIR.mkdir(
                parents=True,
                exist_ok=True
            )

            try:

                width = int(self.width_var.get())
                height = int(self.height_var.get())

                if not (
                    640 <= width <= 7680
                    and 480 <= height <= 4320
                ):
                    raise ValueError()

            except ValueError:

                raise ValueError(
                    "Invalid window resolution."
                )

            command = list(self.browser)

            command.extend([
                "--app=" + game_url,
                "--user-data-dir=" + str(PROFILE_DIR),
                "--no-first-run",
                "--no-default-browser-check",
                "--disable-session-crashed-bubble",
                "--disable-dev-shm-usage",
                "--enable-webgl",
                "--enable-webgl2",
            ])

            command.extend(
                self.get_gpu_arguments()
            )

            if fullscreen:

                command.append(
                    "--start-fullscreen"
                )

            else:

                command.append(
                    f"--window-size={width},{height}"
                )

            self.game_process = subprocess.Popen(
                command,
                cwd=str(self.game_directory),
                start_new_session=True
            )

            self.status.config(
                text=(
                    "Game running in fullscreen."
                    if fullscreen
                    else "Game running in windowed mode."
                )
            )

        except Exception as error:

            self.stop_server()

            messagebox.showerror(
                "Launch Error",
                str(error)
            )

            self.status.config(
                text="Launch failed."
            )

    # ========================================================
    # GPU DIAGNOSTICS
    # ========================================================

    def gpu_diagnostics(self):

        window = tk.Toplevel(self.root)

        window.title("GPU Diagnostics")
        window.geometry("760x580")
        window.configure(bg="#101722")

        output = tk.Text(
            window,
            bg="#080e16",
            fg="#d7e4f2",
            font=("Courier", 10),
            wrap="word"
        )

        output.pack(
            fill="both",
            expand=True,
            padx=12,
            pady=12
        )

        output.insert(
            "end",
            "GAME LAUNCHER GPU DIAGNOSTICS\n"
            "================================\n\n"
        )

        output.insert(
            "end",
            f"Browser: {self.browser_version}\n\n"
        )

        output.insert(
            "end",
            "GPU DEVICES\n"
            "--------------------------------\n"
        )

        dri = Path("/dev/dri")

        if dri.exists():

            for device in dri.iterdir():

                output.insert(
                    "end",
                    f"{device}\n"
                )

        else:

            output.insert(
                "end",
                "No /dev/dri directory exposed.\n"
            )

        output.insert(
            "end",
            "\nOPENGL INFORMATION\n"
            "--------------------------------\n"
        )

        glxinfo = shutil.which("glxinfo")

        if glxinfo:

            try:

                result = subprocess.run(
                    [glxinfo, "-B"],
                    capture_output=True,
                    text=True,
                    timeout=10
                )

                output.insert(
                    "end",
                    result.stdout[:12000]
                )

                if result.stderr:
                    output.insert(
                        "end",
                        result.stderr[:3000]
                    )

            except Exception as error:

                output.insert(
                    "end",
                    str(error)
                )

        else:

            output.insert(
                "end",
                "glxinfo not installed.\n"
                "Install with: sudo apt install mesa-utils\n"
            )

        output.insert(
            "end",
            "\n\nGRAPHICS PROFILE\n"
            "--------------------------------\n"
            + self.graphics_var.get()
        )

        output.config(
            state="disabled"
        )

    # ========================================================
    # GAME DIAGNOSTICS
    # ========================================================

    def game_diagnostics(self):

        window = tk.Toplevel(self.root)

        window.title("Game Diagnostics")
        window.geometry("750x580")
        window.configure(bg="#101722")

        output = tk.Text(
            window,
            bg="#080e16",
            fg="#d7e4f2",
            font=("Courier", 10),
            wrap="word"
        )

        output.pack(
            fill="both",
            expand=True,
            padx=12,
            pady=12
        )

        output.insert(
            "end",
            "GAME INSTALLATION DIAGNOSTICS\n"
            "================================\n\n"
        )

        output.insert(
            "end",
            f"Directory: {self.game_directory}\n\n"
        )

        important = [
            "index.html",
            "manifest.webmanifest",
            "favicon.svg",
            "assets",
            "play"
        ]

        for name in important:

            item = self.game_directory / name

            output.insert(
                "end",
                f"{'FOUND' if item.exists() else 'MISSING':10} {name}\n"
            )

        output.insert(
            "end",
            "\nASSET FILES\n"
            "--------------------------------\n"
        )

        assets = self.game_directory / "assets"

        if assets.exists():

            files = sorted(
                assets.rglob("*")
            )

            for item in files[:500]:

                if item.is_file():

                    output.insert(
                        "end",
                        str(item.relative_to(self.game_directory))
                        + "\n"
                    )

        else:

            output.insert(
                "end",
                "Assets directory missing.\n"
            )

        output.config(
            state="disabled"
        )

    # ========================================================
    # PROCESS MANAGEMENT
    # ========================================================

    def close_game(self):

        if self.game_process:

            try:

                if self.game_process.poll() is None:

                    os.killpg(
                        self.game_process.pid,
                        signal.SIGTERM
                    )

                    try:

                        self.game_process.wait(
                            timeout=5
                        )

                    except subprocess.TimeoutExpired:

                        os.killpg(
                            self.game_process.pid,
                            signal.SIGKILL
                        )

            except (
                ProcessLookupError,
                OSError
            ):
                pass

            self.game_process = None

        self.stop_server()

        self.status.config(
            text="Game closed."
        )

    def monitor(self):

        if self.game_process:

            if self.game_process.poll() is not None:

                self.game_process = None

                self.stop_server()

                self.status.config(
                    text="Game browser exited."
                )

        self.root.after(
            1500,
            self.monitor
        )

    # ========================================================
    # APPLICATION EXIT
    # ========================================================

    def close_application(self):

        if self.game_process:

            if self.game_process.poll() is None:

                if not messagebox.askyesno(
                    "Exit",
                    "The game is running. Close it and exit?"
                ):
                    return

        self.close_game()
        self.save_settings()

        self.root.destroy()


# ============================================================
# ENTRY POINT
# ============================================================

def main():

    root = tk.Tk()

    app = GameLauncher(root)

    root.mainloop()


if __name__ == "__main__":
    main()
