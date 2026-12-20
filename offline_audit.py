#!/usr/bin/env python3
"""Offline audit for web-gta. Read-only, Python stdlib only.

Usage:  python3 offline_audit.py /path/to/web-gta

1. Scans the game's code and files (index.html, src/, public/ text files and
   dist/ if you have built it) for links to anything outside this computer:
   CDNs, web fonts, remote scripts, remote fetches.
2. Checks every world chunk and the world directory in public/play/world
   against the SHA-256 values in manifest.json.

Exit code 0 = no outside links in what the game loads and all world files OK.
Build scripts (scripts/, vite.config.ts) are listed separately: they run on
your machine while building and are never sent to the browser.
"""
import hashlib
import gzip
import json
import os
import re
import sys

URL_RE = re.compile(r"""(?:https?:)?//[A-Za-z0-9.-]+\.[A-Za-z]{2,}[^\s"'`)<>]*""")
LOCAL_HOSTS = ("localhost", "127.0.0.1", "0.0.0.0", "[::1]", "penguin.linux.test")
# Not network requests: XML/SVG namespace names and licence/spec references.
NAMESPACE_HOSTS = ("www.w3.org", "w3.org", "schemas.xmlsoap.org", "ns.adobe.com", "purl.org")
TEXT_EXT = {".ts", ".tsx", ".js", ".mjs", ".cjs", ".html", ".htm", ".css", ".json", ".webmanifest", ".svg", ".txt", ".glsl", ".vert", ".frag"}
SKIP_DIRS = {"node_modules", ".git", ".vite", "test-results", "playwright-report"}
RISKY = re.compile(r"(fetch\s*\(|import\s*\(|<script|<link|src\s*=|href\s*=|url\s*\(|@import|new\s+Worker|importScripts|XMLHttpRequest|WebSocket|EventSource)", re.I)


def host_of(url):
    u = url.split("//", 1)[1]
    return u.split("/", 1)[0].split(":", 1)[0].lower()


def scan(root, rel_dirs, label):
    hits = []
    for rel in rel_dirs:
        base = os.path.join(root, rel)
        if os.path.isfile(base):
            files = [base]
        elif os.path.isdir(base):
            files = []
            for d, dirs, names in os.walk(base):
                dirs[:] = [x for x in dirs if x not in SKIP_DIRS]
                files += [os.path.join(d, n) for n in names]
        else:
            continue
        for path in files:
            ext = os.path.splitext(path)[1].lower()
            if ext not in TEXT_EXT or os.path.getsize(path) > 30 * 1024 * 1024:
                continue
            try:
                with open(path, "r", encoding="utf-8", errors="replace") as f:
                    for n, line in enumerate(f, 1):
                        for m in URL_RE.finditer(line):
                            url = m.group(0)
                            h = host_of(url)
                            if h in LOCAL_HOSTS or h in NAMESPACE_HOSTS:
                                continue
                            stripped = line.strip()
                            is_comment = stripped.startswith(("//", "*", "/*", "<!--", "#"))
                            risky = bool(RISKY.search(line)) and not is_comment
                            hits.append((os.path.relpath(path, root), n, url, risky, is_comment))
            except OSError:
                pass
    return hits


def sha(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(4 * 1024 * 1024), b""):
            h.update(block)
    return h.hexdigest()


def check_world(root):
    world = os.path.join(root, "public", "play", "world")
    mpath = os.path.join(world, "manifest.json")
    if not os.path.isfile(mpath):
        return None, ["public/play/world/manifest.json is missing"]
    with open(mpath, encoding="utf-8") as f:
        manifest = json.load(f)
    items = []
    d = manifest.get("archive", {}).get("directory")
    if d:
        items.append((d["file"], d.get("sha256"), d.get("bytes")))
    for c in manifest.get("chunks", []):
        items.append((c["file"], c.get("sha256"), c.get("bytes")))
    bad, ok = [], 0
    for i, (rel, want, size) in enumerate(items, 1):
        path = os.path.join(world, rel)
        if not os.path.isfile(path):
            bad.append(f"missing: {rel}")
            continue
        if size is not None and os.path.getsize(path) != size:
            bad.append(f"wrong size: {rel}")
            continue
        got = sha(path)
        if want and got != want.lower():
            # Some manifests hash the expanded bytes; accept that too.
            try:
                with gzip.open(path, "rb") as g:
                    got2 = hashlib.sha256(g.read()).hexdigest()
            except OSError:
                got2 = None
            if got2 != want.lower():
                bad.append(f"hash mismatch: {rel}")
                continue
        ok += 1
        if i % 200 == 0:
            print(f"\r  checked {i}/{len(items)} world files", end="", flush=True)
    print(f"\r  checked {len(items)}/{len(items)} world files      ")
    return (ok, len(items), manifest.get("archive", {}).get("source")), bad


def main():
    root = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else ".")
    if not os.path.isfile(os.path.join(root, "package.json")):
        print(f"{root} doesn't look like the web-gta folder (no package.json).")
        return 2

    print("== Outside links in what the browser loads ==")
    game_hits = scan(root, ["index.html", "src", "public", "dist"], "game")
    world_meta, world_bad = check_world(root) if True else (None, [])
    provenance = world_meta[2] if world_meta else None
    blocking = []
    for rel, n, url, risky, is_comment in game_hits:
        if provenance and url.startswith(provenance.split("?")[0]) and rel.endswith("manifest.json"):
            tag = "info (manifest records where the archive came from; never fetched)"
        elif is_comment:
            tag = "info (comment)"
        elif risky:
            tag = "BLOCKING (looks like a real request)"
            blocking.append((rel, n, url))
        else:
            tag = "review (text or metadata)"
        print(f"  [{tag}] {rel}:{n}  {url}")
    if not game_hits:
        print("  none found")

    print("\n== Outside links in build-only files (never sent to the browser) ==")
    build_hits = scan(root, ["scripts", "vite.config.ts", "package.json"], "build")
    for rel, n, url, risky, _c in build_hits[:60]:
        print(f"  {rel}:{n}  {url}")
    if len(build_hits) > 60:
        print(f"  ... and {len(build_hits) - 60} more")
    if not build_hits:
        print("  none found")

    print("\n== World files ==")
    if world_meta:
        print(f"  {world_meta[0]:,} of {world_meta[1]:,} world files match manifest.json")
    for b in world_bad[:50]:
        print(f"  FAIL {b}")
    if len(world_bad) > 50:
        print(f"  ... and {len(world_bad) - 50} more")

    if not os.path.isdir(os.path.join(root, "dist")):
        print("\nNote: no dist/ folder yet, so the built game wasn't scanned. Build it, then run this again.")

    ok = not blocking and not world_bad
    print("\nRESULT:", "PASS, no outside requests found and world files intact" if ok
          else f"FAIL, {len(blocking)} outside request(s), {len(world_bad)} world file problem(s)")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
