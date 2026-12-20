#!/usr/bin/env python3
"""
Texture Studio for the local web-gta project.

Personal, local-only tool. It edits RenderWare .txd texture dictionaries that
live either inside the project's streamed world archive (public/play/world:
manifest.json + directory.bin + chunks/*.bin) or as loose files.

Everything stays on your machine. The textures come from Rockstar's game
files: don't upload or share edited textures or the files this writes.

Run:   python3 texture_studio.py            (from ~/web-gta)
Needs: Python 3.8+, Tk (sudo apt install python3-tk). No other packages.

The core (PNG, DXT, TXD, world archive) has no Tk dependency so it can be
tested on its own:  python3 texture_studio.py --selftest
"""
import base64
import datetime
import gzip
import hashlib
import json
import os
import re
import shutil
import struct
import sys
import zlib

APP = "Texture Studio"
SECTOR = 2048

# ---------------------------------------------------------------------------
# PNG read / write (stdlib only)
# ---------------------------------------------------------------------------

PNG_SIG = b"\x89PNG\r\n\x1a\n"


def _paeth(a, b, c):
    p = a + b - c
    pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
    if pa <= pb and pa <= pc:
        return a
    return b if pb <= pc else c


def png_decode(data):
    """Return (width, height, RGBA bytearray)."""
    if data[:8] != PNG_SIG:
        raise ValueError("Not a PNG file")
    pos = 8
    idat = []
    plte = trns = None
    w = h = bd = ct = interlace = None
    while pos + 8 <= len(data):
        ln, typ = struct.unpack(">I4s", data[pos:pos + 8])
        body = data[pos + 8:pos + 8 + ln]
        pos += 12 + ln
        if typ == b"IHDR":
            w, h, bd, ct, _c, _f, interlace = struct.unpack(">IIBBBBB", body)
        elif typ == b"PLTE":
            plte = body
        elif typ == b"tRNS":
            trns = body
        elif typ == b"IDAT":
            idat.append(body)
        elif typ == b"IEND":
            break
    if w is None:
        raise ValueError("PNG has no header")
    if interlace:
        raise ValueError("Interlaced PNGs aren't supported. Re-save it without interlacing.")
    channels = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4}[ct]
    bitspp = channels * bd
    bpp = max(1, bitspp // 8)
    stride = (w * bitspp + 7) // 8
    raw = zlib.decompress(b"".join(idat))
    rows = []
    prev = bytearray(stride)
    p = 0
    for _y in range(h):
        ft = raw[p]
        line = bytearray(raw[p + 1:p + 1 + stride])
        p += 1 + stride
        if ft == 1:
            for i in range(bpp, stride):
                line[i] = (line[i] + line[i - bpp]) & 255
        elif ft == 2:
            for i in range(stride):
                line[i] = (line[i] + prev[i]) & 255
        elif ft == 3:
            for i in range(stride):
                left = line[i - bpp] if i >= bpp else 0
                line[i] = (line[i] + ((left + prev[i]) >> 1)) & 255
        elif ft == 4:
            for i in range(stride):
                left = line[i - bpp] if i >= bpp else 0
                ul = prev[i - bpp] if i >= bpp else 0
                line[i] = (line[i] + _paeth(left, prev[i], ul)) & 255
        rows.append(line)
        prev = line
    out = bytearray(w * h * 4)
    o = 0
    for line in rows:
        if bd == 16:
            line = line[0::2]  # keep high bytes
            sbd = 8
        else:
            sbd = bd
        if sbd < 8:  # unpack sub-byte samples
            vals = []
            mask = (1 << sbd) - 1
            for byte in line:
                for s in range(8 - sbd, -1, -sbd):
                    vals.append((byte >> s) & mask)
            vals = vals[:w * channels]
            if ct == 0:
                scale = 255 // mask
                vals = [v * scale for v in vals]
            line = vals
        for x in range(w):
            if ct == 6:
                r, g, b, a = line[x * 4:x * 4 + 4]
            elif ct == 2:
                r, g, b = line[x * 3:x * 3 + 3]
                a = 255
                if trns and len(trns) >= 6 and bd == 8:
                    tr, tg, tb = trns[1], trns[3], trns[5]
                    if (r, g, b) == (tr, tg, tb):
                        a = 0
            elif ct == 0:
                r = g = b = line[x]
                a = 255
            elif ct == 4:
                r = g = b = line[x * 2]
                a = line[x * 2 + 1]
            else:  # palette
                i = line[x]
                r, g, b = plte[i * 3:i * 3 + 3]
                a = trns[i] if trns and i < len(trns) else 255
            out[o] = r
            out[o + 1] = g
            out[o + 2] = b
            out[o + 3] = a
            o += 4
    return w, h, out


def png_encode(w, h, rgba, level=6):
    def chunk(t, b):
        return struct.pack(">I", len(b)) + t + b + struct.pack(">I", zlib.crc32(t + b) & 0xFFFFFFFF)
    stride = w * 4
    raw = bytearray()
    for y in range(h):
        raw.append(0)
        raw += rgba[y * stride:(y + 1) * stride]
    return (PNG_SIG + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(bytes(raw), level)) + chunk(b"IEND", b""))


# ---------------------------------------------------------------------------
# Image helpers
# ---------------------------------------------------------------------------

def resize_rgba(src, sw, sh, dw, dh):
    """Bilinear resize; area-average when shrinking by 2x or more."""
    if (sw, sh) == (dw, dh):
        return bytearray(src)
    while sw >= dw * 2 and sh >= dh * 2:
        src, sw, sh = half_rgba(src, sw, sh)
    if (sw, sh) == (dw, dh):
        return src
    out = bytearray(dw * dh * 4)
    for y in range(dh):
        fy = (y + 0.5) * sh / dh - 0.5
        y0 = min(max(int(fy), 0), sh - 1)
        y1 = min(y0 + 1, sh - 1)
        ty = min(max(fy - y0, 0.0), 1.0)
        for x in range(dw):
            fx = (x + 0.5) * sw / dw - 0.5
            x0 = min(max(int(fx), 0), sw - 1)
            x1 = min(x0 + 1, sw - 1)
            tx = min(max(fx - x0, 0.0), 1.0)
            i00 = (y0 * sw + x0) * 4
            i01 = (y0 * sw + x1) * 4
            i10 = (y1 * sw + x0) * 4
            i11 = (y1 * sw + x1) * 4
            o = (y * dw + x) * 4
            for c in range(4):
                top = src[i00 + c] + (src[i01 + c] - src[i00 + c]) * tx
                bot = src[i10 + c] + (src[i11 + c] - src[i10 + c]) * tx
                out[o + c] = int(top + (bot - top) * ty + 0.5)
    return out


def half_rgba(src, w, h):
    nw, nh = max(1, w // 2), max(1, h // 2)
    out = bytearray(nw * nh * 4)
    for y in range(nh):
        ya, yb = min(y * 2, h - 1), min(y * 2 + 1, h - 1)
        for x in range(nw):
            xa, xb = min(x * 2, w - 1), min(x * 2 + 1, w - 1)
            a = (ya * w + xa) * 4
            b = (ya * w + xb) * 4
            c = (yb * w + xa) * 4
            d = (yb * w + xb) * 4
            o = (y * nw + x) * 4
            for k in range(4):
                out[o + k] = (src[a + k] + src[b + k] + src[c + k] + src[d + k] + 2) >> 2
    return out, nw, nh


def has_alpha(rgba):
    return any(a != 255 for a in rgba[3::4])


def pow2_floor(n, cap=2048):
    p = 1
    while p * 2 <= min(n, cap):
        p *= 2
    return p


# ---------------------------------------------------------------------------
# DXT (S3TC) decode / encode
# ---------------------------------------------------------------------------

def _c565(v):
    r = (v >> 11) & 31
    g = (v >> 5) & 63
    b = v & 31
    return ((r << 3) | (r >> 2), (g << 2) | (g >> 4), (b << 3) | (b >> 2))


def _to565(r, g, b):
    return ((r * 31 + 127) // 255) << 11 | ((g * 63 + 127) // 255) << 5 | ((b * 31 + 127) // 255)


def _color_palette(c0, c1, four):
    a, b = _c565(c0), _c565(c1)
    if four:
        return [a + (255,), b + (255,),
                tuple((2 * a[i] + b[i] + 1) // 3 for i in range(3)) + (255,),
                tuple((a[i] + 2 * b[i] + 1) // 3 for i in range(3)) + (255,)]
    return [a + (255,), b + (255,),
            tuple((a[i] + b[i]) // 2 for i in range(3)) + (255,), (0, 0, 0, 0)]


def dxt_decode(data, w, h, kind):
    out = bytearray(w * h * 4)
    bw, bh = max(1, (w + 3) // 4), max(1, (h + 3) // 4)
    bsize = 8 if kind == "DXT1" else 16
    p = 0
    for by in range(bh):
        for bx in range(bw):
            alphas = None
            if kind in ("DXT3", "DXT2"):
                bits = int.from_bytes(data[p:p + 8], "little")
                alphas = [((bits >> (4 * i)) & 15) * 17 for i in range(16)]
                p += 8
            elif kind in ("DXT5", "DXT4"):
                a0, a1 = data[p], data[p + 1]
                bits = int.from_bytes(data[p + 2:p + 8], "little")
                if a0 > a1:
                    pal = [a0, a1] + [((7 - i) * a0 + i * a1 + 3) // 7 for i in range(1, 7)]
                else:
                    pal = [a0, a1] + [((5 - i) * a0 + i * a1 + 2) // 5 for i in range(1, 5)] + [0, 255]
                alphas = [pal[(bits >> (3 * i)) & 7] for i in range(16)]
                p += 8
            c0, c1, idx = struct.unpack_from("<HHI", data, p)
            p += 8
            pal = _color_palette(c0, c1, kind != "DXT1" or c0 > c1)
            for i in range(16):
                x = bx * 4 + (i & 3)
                y = by * 4 + (i >> 2)
                if x >= w or y >= h:
                    continue
                col = pal[(idx >> (2 * i)) & 3]
                o = (y * w + x) * 4
                out[o] = col[0]
                out[o + 1] = col[1]
                out[o + 2] = col[2]
                out[o + 3] = alphas[i] if alphas is not None else col[3]
    return out


def _block(rgba, w, h, bx, by):
    px = []
    for i in range(16):
        x = min(bx * 4 + (i & 3), w - 1)
        y = min(by * 4 + (i >> 2), h - 1)
        o = (y * w + x) * 4
        px.append((rgba[o], rgba[o + 1], rgba[o + 2], rgba[o + 3]))
    return px


def _encode_color(px, dxt1_alpha):
    use = [p for p in px if not (dxt1_alpha and p[3] < 128)] or px
    mn = [min(p[i] for p in use) for i in range(3)]
    mx = [max(p[i] for p in use) for i in range(3)]
    inset = [(mx[i] - mn[i]) >> 4 for i in range(3)]
    mn = [min(255, mn[i] + inset[i]) for i in range(3)]
    mx = [max(0, mx[i] - inset[i]) for i in range(3)]
    c0, c1 = _to565(*mx), _to565(*mn)
    transparent = dxt1_alpha and any(p[3] < 128 for p in px)
    if transparent:
        if c0 > c1:
            c0, c1 = c1, c0
        pal = _color_palette(c0, c1, False)[:3]
    else:
        if c0 < c1:
            c0, c1 = c1, c0
        if c0 == c1:
            return struct.pack("<HHI", c0, c1, 0)
        pal = _color_palette(c0, c1, True)
    idx = 0
    for i, p in enumerate(px):
        if transparent and p[3] < 128:
            k = 3
        else:
            best = None
            k = 0
            for j, q in enumerate(pal):
                d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2
                if best is None or d < best:
                    best, k = d, j
        idx |= k << (2 * i)
    return struct.pack("<HHI", c0, c1, idx)


def _encode_alpha5(px):
    al = [p[3] for p in px]
    a0, a1 = max(al), min(al)
    if a0 == a1:
        return bytes([a0, a1]) + bytes(6)
    pal = [a0, a1] + [((7 - i) * a0 + i * a1 + 3) // 7 for i in range(1, 7)]
    bits = 0
    for i, a in enumerate(al):
        k = min(range(8), key=lambda j: abs(pal[j] - a))
        bits |= k << (3 * i)
    return bytes([a0, a1]) + bits.to_bytes(6, "little")


def dxt_encode(rgba, w, h, kind, dxt1_alpha=False):
    out = bytearray()
    for by in range(max(1, (h + 3) // 4)):
        for bx in range(max(1, (w + 3) // 4)):
            px = _block(rgba, w, h, bx, by)
            if kind == "DXT3":
                bits = 0
                for i, p in enumerate(px):
                    bits |= (p[3] >> 4) << (4 * i)
                out += bits.to_bytes(8, "little")
            elif kind == "DXT5":
                out += _encode_alpha5(px)
            out += _encode_color(px, kind == "DXT1" and dxt1_alpha)
    return out


# ---------------------------------------------------------------------------
# Uncompressed pixel formats (as RenderWare D3D9 stores them)
# ---------------------------------------------------------------------------

FOURCC = {0x31545844: "DXT1", 0x32545844: "DXT2", 0x33545844: "DXT3",
          0x34545844: "DXT4", 0x35545844: "DXT5"}
FOURCC_REV = {v: k for k, v in FOURCC.items()}
D3D = {20: "RGB888", 21: "ARGB8888", 22: "XRGB8888", 23: "RGB565", 24: "XRGB1555",
       25: "ARGB1555", 26: "ARGB4444", 50: "L8", 41: "P8"}
D3D_REV = {v: k for k, v in D3D.items()}
# rasterFormat base, depth per format we can write
WRITE_INFO = {
    "DXT1": (0x0200, 16), "DXT1A": (0x0100, 16), "DXT3": (0x0300, 16), "DXT5": (0x0300, 16),
    "ARGB8888": (0x0500, 32), "XRGB8888": (0x0600, 32), "RGB888": (0x0600, 24),
    "RGB565": (0x0200, 16), "ARGB1555": (0x0100, 16), "XRGB1555": (0x0A00, 16),
    "ARGB4444": (0x0300, 16), "L8": (0x0400, 8),
}
WRITABLE = ["DXT1", "DXT3", "DXT5", "ARGB8888", "XRGB8888", "RGB888", "RGB565",
            "ARGB1555", "XRGB1555", "ARGB4444", "L8"]


def level_size(fmt, w, h):
    if fmt == "DXT1":
        return max(1, (w + 3) // 4) * max(1, (h + 3) // 4) * 8
    if fmt in ("DXT2", "DXT3", "DXT4", "DXT5"):
        return max(1, (w + 3) // 4) * max(1, (h + 3) // 4) * 16
    return w * h * {"ARGB8888": 4, "XRGB8888": 4, "RGB888": 3, "L8": 1, "PAL8": 1}.get(fmt, 2)


def raw_decode(data, w, h, fmt, palette=None):
    n = w * h
    out = bytearray(n * 4)
    if fmt in ("ARGB8888", "XRGB8888", "RGB888"):
        step = 3 if fmt == "RGB888" else 4
        for i in range(n):
            s = i * step
            out[i * 4] = data[s + 2]
            out[i * 4 + 1] = data[s + 1]
            out[i * 4 + 2] = data[s]
            out[i * 4 + 3] = data[s + 3] if fmt == "ARGB8888" else 255
        return out
    if fmt == "L8":
        for i in range(n):
            out[i * 4:i * 4 + 4] = bytes((data[i],) * 3 + (255,))
        return out
    if fmt == "PAL8":
        for i in range(n):
            k = data[i] * 4
            out[i * 4:i * 4 + 4] = palette[k:k + 4]
        return out
    for i in range(n):
        v = data[i * 2] | (data[i * 2 + 1] << 8)
        if fmt == "RGB565":
            r, g, b, a = (v >> 11) * 255 // 31, ((v >> 5) & 63) * 255 // 63, (v & 31) * 255 // 31, 255
        elif fmt == "ARGB4444":
            a, r, g, b = (v >> 12) * 17, ((v >> 8) & 15) * 17, ((v >> 4) & 15) * 17, (v & 15) * 17
        else:
            r, g, b = ((v >> 10) & 31) * 255 // 31, ((v >> 5) & 31) * 255 // 31, (v & 31) * 255 // 31
            a = (255 if v & 0x8000 else 0) if fmt == "ARGB1555" else 255
        out[i * 4:i * 4 + 4] = bytes((r, g, b, a))
    return out


def raw_encode(rgba, w, h, fmt):
    n = w * h
    if fmt in ("ARGB8888", "XRGB8888", "RGB888"):
        step = 3 if fmt == "RGB888" else 4
        out = bytearray(n * step)
        for i in range(n):
            r, g, b, a = rgba[i * 4:i * 4 + 4]
            out[i * step:i * step + 3] = bytes((b, g, r))
            if step == 4:
                out[i * 4 + 3] = a if fmt == "ARGB8888" else 255
        return out
    if fmt == "L8":
        return bytearray((rgba[i * 4] * 77 + rgba[i * 4 + 1] * 150 + rgba[i * 4 + 2] * 29) >> 8 for i in range(n))
    out = bytearray(n * 2)
    for i in range(n):
        r, g, b, a = rgba[i * 4:i * 4 + 4]
        if fmt == "RGB565":
            v = _to565(r, g, b)
        elif fmt == "ARGB4444":
            v = (a >> 4) << 12 | (r >> 4) << 8 | (g >> 4) << 4 | (b >> 4)
        else:
            v = (r >> 3) << 10 | (g >> 3) << 5 | (b >> 3)
            if fmt == "XRGB1555" or a >= 128:
                v |= 0x8000
        out[i * 2] = v & 255
        out[i * 2 + 1] = v >> 8
    return out


# ---------------------------------------------------------------------------
# RenderWare TXD (GTA San Andreas, PC / D3D9 natives)
# ---------------------------------------------------------------------------

RW_STRUCT, RW_EXT, RW_TEXNATIVE, RW_TXD = 0x01, 0x03, 0x15, 0x16
NAME_OK = re.compile(r"^[A-Za-z0-9_\-]{1,31}$")


def rw_chunk(typ, body, version):
    return struct.pack("<III", typ, len(body), version) + body


def sanitize_name(name, limit=31):
    name = os.path.splitext(os.path.basename(name))[0]
    name = re.sub(r"[^A-Za-z0-9_\-]", "_", name.strip().replace(" ", "_"))
    return name[:limit]


class Texture:
    """One D3D9 texture native. Unknown platforms are kept as opaque bytes."""

    def __init__(self):
        self.raw = None          # opaque bytes (non-D3D9 platform)
        self.platform = 9
        self.filter_flags = 0x1106
        self.name = ""
        self.mask = ""
        self.raster = 0
        self.d3d = 0
        self.width = self.height = 0
        self.depth = 0
        self.levels = 1
        self.rtype = 4
        self.flags = 0
        self.palette = b""
        self.mips = []
        self.tail = b""
        self.ext = None
        self._preview = None

    @property
    def fmt(self):
        if self.raw is not None:
            return "UNKNOWN"
        if self.raster & 0x2000:
            return "PAL8"
        if self.raster & 0x4000:
            return "PAL4"
        return FOURCC.get(self.d3d) or D3D.get(self.d3d) or "D3D%d" % self.d3d

    @property
    def has_alpha_flag(self):
        return bool(self.flags & 1)

    def decode(self):
        """Top mip level as RGBA."""
        if self._preview is not None:
            return self._preview
        f = self.fmt
        data = self.mips[0] if self.mips else b""
        if f.startswith("DXT"):
            img = dxt_decode(data, self.width, self.height, f)
        elif f in ("PAL8",):
            img = raw_decode(data, self.width, self.height, f, self.palette)
        elif f in ("ARGB8888", "XRGB8888", "RGB888", "RGB565", "ARGB1555", "XRGB1555", "ARGB4444", "L8"):
            img = raw_decode(data, self.width, self.height, f)
        else:
            raise ValueError("Can't show format %s" % f)
        self._preview = img
        return img

    def serialize(self, version):
        if self.raw is not None:
            return self.raw
        body = struct.pack("<II", self.platform, self.filter_flags)
        body += self.name.encode("ascii", "replace")[:31].ljust(32, b"\0")
        body += self.mask.encode("ascii", "replace")[:31].ljust(32, b"\0")
        body += struct.pack("<IIHHBBBB", self.raster, self.d3d, self.width, self.height,
                            self.depth, len(self.mips), self.rtype, self.flags)
        body += self.palette
        for m in self.mips:
            body += struct.pack("<I", len(m)) + bytes(m)
        body += self.tail
        ext = self.ext if self.ext is not None else rw_chunk(RW_EXT, b"", version)
        return rw_chunk(RW_TEXNATIVE, rw_chunk(RW_STRUCT, body, version) + ext, version)


def _cstr(b):
    b = bytes(b)
    return b.split(b"\0", 1)[0].decode("ascii", "replace")


def parse_texture(buf, start, end, version):
    t = Texture()
    typ, size, _v = struct.unpack_from("<III", buf, start + 12)
    if typ != RW_STRUCT:
        t.raw = bytes(buf[start:end])
        return t
    s = start + 24
    send = s + size
    platform, = struct.unpack_from("<I", buf, s)
    if platform != 9:
        t.raw = bytes(buf[start:end])
        return t
    t.platform, t.filter_flags = struct.unpack_from("<II", buf, s)
    t.name = _cstr(buf[s + 8:s + 40])
    t.mask = _cstr(buf[s + 40:s + 72])
    (t.raster, t.d3d, t.width, t.height, t.depth, t.levels,
     t.rtype, t.flags) = struct.unpack_from("<IIHHBBBB", buf, s + 72)
    p = s + 88
    if t.raster & 0x2000:
        t.palette = bytes(buf[p:p + 1024])
        p += 1024
    elif t.raster & 0x4000:
        t.palette = bytes(buf[p:p + 64])
        p += 64
    for _ in range(t.levels):
        n, = struct.unpack_from("<I", buf, p)
        t.mips.append(bytes(buf[p + 4:p + 4 + n]))
        p += 4 + n
    t.tail = bytes(buf[p:send])
    t.ext = bytes(buf[send:end]) if send < end else None
    return t


class Txd:
    def __init__(self):
        self.version = 0x1803FFFF
        self.device = 2
        self.textures = []
        self.ext = None

    @classmethod
    def parse(cls, data):
        buf = bytes(data)
        typ, size, ver = struct.unpack_from("<III", buf, 0)
        if typ != RW_TXD:
            raise ValueError("Not a TXD (chunk type 0x%X)" % typ)
        txd = cls()
        txd.version = ver
        end = 12 + size
        st, ss, _ = struct.unpack_from("<III", buf, 12)
        if st != RW_STRUCT:
            raise ValueError("TXD has no struct chunk")
        count, txd.device = struct.unpack_from("<HH", buf, 24)
        p = 24 + ss
        while p + 12 <= end:
            ct, cs, _ = struct.unpack_from("<III", buf, p)
            if ct == RW_TEXNATIVE:
                txd.textures.append(parse_texture(buf, p, p + 12 + cs, ver))
            elif ct == RW_EXT:
                txd.ext = bytes(buf[p:p + 12 + cs])
            p += 12 + cs
        if len(txd.textures) != count:
            raise ValueError("TXD says %d textures but holds %d" % (count, len(txd.textures)))
        return txd

    def serialize(self):
        body = rw_chunk(RW_STRUCT, struct.pack("<HH", len(self.textures), self.device), self.version)
        for t in self.textures:
            body += t.serialize(self.version)
        body += self.ext if self.ext is not None else rw_chunk(RW_EXT, b"", self.version)
        return rw_chunk(RW_TXD, body, self.version)

    def find(self, name):
        for t in self.textures:
            if t.name.lower() == name.lower():
                return t
        return None


def build_texture(rgba, w, h, fmt, name, levels=0, template=None):
    """Make a D3D9 texture from RGBA. levels=0 means a full mip chain.
    fmt: one of WRITABLE, or 'keep' with a template."""
    if fmt == "keep":
        fmt = template.fmt if template is not None and template.fmt in WRITABLE else "ARGB8888"
    if fmt not in WRITABLE:
        raise ValueError("Can't write format %s" % fmt)
    alpha = has_alpha(rgba)
    t = Texture()
    if template is not None and template.raw is None:
        t.filter_flags = template.filter_flags
        t.mask = template.mask
    t.name = name
    chain = [(w, h, rgba)]
    cw, ch, img = w, h, rgba
    while (levels == 0 or len(chain) < levels) and (cw > 1 or ch > 1):
        img, cw, ch = half_rgba(img, cw, ch)
        chain.append((cw, ch, img))
    for lw, lh, li in chain:
        if fmt.startswith("DXT"):
            t.mips.append(bytes(dxt_encode(li, lw, lh, fmt, dxt1_alpha=alpha)))
        else:
            t.mips.append(bytes(raw_encode(li, lw, lh, fmt)))
    key = "DXT1A" if fmt == "DXT1" and alpha else fmt
    base, depth = WRITE_INFO[key]
    t.raster = base | (0x8000 if len(chain) > 1 else 0)
    if template is not None and template.raw is None and len(chain) > 1:
        t.raster |= template.raster & 0x1000
    t.d3d = FOURCC_REV[fmt] if fmt.startswith("DXT") else D3D_REV[fmt]
    t.width, t.height, t.depth = w, h, depth
    t.levels = len(chain)
    t.flags = (1 if alpha and fmt not in ("XRGB8888", "RGB888", "RGB565", "XRGB1555", "L8") else 0)
    if fmt.startswith("DXT"):
        t.flags |= 8
    if template is None and len(chain) == 1:
        t.filter_flags = 0x1102
    return t


# ---------------------------------------------------------------------------
# IMG (VER2) directory
# ---------------------------------------------------------------------------

class ImgEntry:
    __slots__ = ("name", "offset", "length", "sectors", "archived")

    def __init__(self, name, offset, length, sectors=0, archived=0):
        self.name, self.offset, self.length = name, offset, length
        self.sectors, self.archived = sectors, archived


def parse_ver2(directory):
    if directory[:4] != b"VER2":
        raise ValueError("Not a VER2 IMG directory")
    count, = struct.unpack_from("<I", directory, 4)
    out = []
    for i in range(count):
        off, sec, arch = struct.unpack_from("<IHH", directory, 8 + i * 32)
        name = _cstr(directory[16 + i * 32:40 + i * 32])
        out.append(ImgEntry(name, off * SECTOR, (arch or sec) * SECTOR, sec, arch))
    return out


def build_ver2(entries):
    b = bytearray(b"VER2" + struct.pack("<I", len(entries)))
    for e in entries:
        b += struct.pack("<IHH", e.offset // SECTOR, e.length // SECTOR, 0)
        b += e.name.encode("ascii")[:23].ljust(24, b"\0")
    return bytes(b)


ENTRY_NAME_OK = re.compile(r"^[A-Za-z0-9_\-\.]{1,23}$")


class ImgFile:
    """A plain .img file on disk, opened read-only (e.g. your own gta3.img)."""
    writable = False

    def __init__(self, path):
        self.path = path
        with open(path, "rb") as f:
            head = f.read(8)
            count, = struct.unpack_from("<I", head, 4)
            directory = head + f.read(count * 32)
        self.entries = parse_ver2(directory)
        self.label = os.path.basename(path) + " (read-only)"

    def read(self, entry):
        with open(self.path, "rb") as f:
            f.seek(entry.offset)
            return f.read(entry.length)


# ---------------------------------------------------------------------------
# The project's streamed world archive
# ---------------------------------------------------------------------------

def sha256(b):
    return hashlib.sha256(b).hexdigest()


def detect_codec(head):
    if head[:2] == b"\x1f\x8b":
        return "gzip"
    if head[:1] == b"\x78":
        return "zlib"
    return "raw"


def unpack_chunk(data, expected=None):
    """Decompress a stored chunk, picking the codec from its first bytes.
    If expected (expandedBytes) is given, the result must be that long."""
    c = detect_codec(data)
    out = None
    try:
        if c == "gzip":
            out = gzip.decompress(data)
        elif c == "zlib":
            out = zlib.decompress(data)
    except (OSError, zlib.error, EOFError):
        out = None
    if out is None:
        out = bytes(data)
    if expected is not None and len(out) != expected:
        raise ValueError(
            "Can't unpack this chunk: got %d bytes, the manifest expects %d. "
            "It may use a compression this tool doesn't know (first bytes: %s)."
            % (len(out), expected, bytes(data[:4]).hex()))
    return out


def pack_chunk(data, codec):
    if codec == "gzip":
        return gzip.compress(data, 9, mtime=0)
    if codec == "zlib":
        return zlib.compress(data, 9)
    return bytes(data)


def find_project_root(path):
    p = os.path.abspath(path)
    while True:
        if os.path.exists(os.path.join(p, "package.json")):
            return p
        parent = os.path.dirname(p)
        if parent == p:
            return os.path.abspath(path)
        p = parent


def validate_world(manifest, directory):
    """The same checks the game runs when it opens the archive."""
    problems = []
    arc = manifest["archive"]
    if len(directory) != arc["directory"]["bytes"]:
        problems.append("directory.bin size doesn't match the manifest")
    if sha256(directory) != arc["directory"]["sha256"]:
        problems.append("directory.bin hash doesn't match the manifest")
    chunks = manifest["chunks"]
    if not 0 < len(chunks) <= 4096:
        problems.append("chunk count out of range (%d)" % len(chunks))
    prev_end = len(directory)
    by_off = {}
    for r in manifest["ranges"]:
        if r["offset"] % SECTOR or r["length"] % SECTOR or r["length"] <= 0:
            problems.append("range at %d isn't sector-aligned" % r["offset"])
        if r["offset"] < prev_end:
            problems.append("range at %d overlaps or is out of order" % r["offset"])
        if r["offset"] + r["length"] > arc["bytes"]:
            problems.append("range at %d runs past the archive end" % r["offset"])
        if not 0 <= r["chunk"] < len(chunks):
            problems.append("range at %d points at a missing chunk" % r["offset"])
        elif r["start"] + r["length"] > chunks[r["chunk"]]["expandedBytes"]:
            problems.append("range at %d runs past its chunk" % r["offset"])
        prev_end = r["offset"] + r["length"]
        by_off[r["offset"]] = r["length"]
    try:
        entries = parse_ver2(directory)
    except ValueError as e:
        return problems + [str(e)]
    if len(entries) != len(manifest["ranges"]):
        problems.append("directory has %d entries but %d ranges" % (len(entries), len(manifest["ranges"])))
    for e in entries:
        if not e.name or re.search(r"[\x00-\x1f\\/]", e.name):
            problems.append("bad entry name %r" % e.name)
        if by_off.get(e.offset) != e.length:
            problems.append("entry %s has no matching range" % e.name)
    return problems[:50]


class WorldArchive:
    """manifest.json + directory.bin + chunks/*.bin for one IMG.

    Edits are kept in memory until save(). Saving never rewrites an existing
    chunk: each changed entry gets its own new chunk, and chunks nothing points
    at any more are moved into the backup folder."""
    writable = True

    def __init__(self, world_dir, label=None):
        self.dir = os.path.abspath(world_dir)
        self.root = find_project_root(self.dir)
        self.manifest_path = os.path.join(self.dir, "manifest.json")
        with open(self.manifest_path) as f:
            self.manifest = json.load(f)
        arc = self.manifest["archive"]
        with open(os.path.join(self.dir, arc["directory"]["file"]), "rb") as f:
            self.directory = f.read()
        self.entries = parse_ver2(self.directory)
        self.label = label or arc["name"]
        self._cache = {}
        self.pending = {}      # entry name lower -> bytes
        self.renamed = {}      # new lower -> ImgEntry (names already changed on entries)
        self.deleted = set()   # lower names
        self.added = []        # ImgEntry list (offset filled at save)
        first = self.manifest["chunks"][0]["file"]
        with open(os.path.join(self.dir, first), "rb") as f:
            self.codec = detect_codec(f.read(4))

    # -- reading -------------------------------------------------------
    def _range_for(self, entry):
        idx = getattr(self, "_rindex", None)
        if idx is None:
            idx = self._rindex = {r["offset"]: r for r in self.manifest["ranges"]}
        r = idx.get(entry.offset)
        if r is not None:
            return r
        # fall back to a range that contains the entry
        for r in self.manifest["ranges"]:
            if r["offset"] <= entry.offset and entry.offset + entry.length <= r["offset"] + r["length"]:
                return dict(r, offset=entry.offset, length=entry.length,
                            start=r["start"] + entry.offset - r["offset"])
        raise KeyError(entry.name)

    def _chunk(self, idx):
        if idx not in self._cache:
            if len(self._cache) > 4:
                self._cache.pop(next(iter(self._cache)))
            spec = self.manifest["chunks"][idx]
            with open(os.path.join(self.dir, spec["file"]), "rb") as f:
                self._cache[idx] = unpack_chunk(f.read(), spec.get("expandedBytes"))
        return self._cache[idx]

    def read(self, entry):
        key = entry.name.lower()
        if key in self.pending:
            return self.pending[key]
        r = self._range_for(entry)
        data = self._chunk(r["chunk"])
        return data[r["start"]:r["start"] + r["length"]]

    # -- editing (in memory) ---------------------------------------------
    @property
    def dirty(self):
        return bool(self.pending or self.renamed or self.deleted or self.added)

    def write(self, entry, data):
        self.pending[entry.name.lower()] = bytes(data)

    def get(self, name):
        for e in self.entries:
            if e.name.lower() == name.lower():
                return e
        return None

    def rename_entry(self, entry, new):
        if not ENTRY_NAME_OK.match(new):
            raise ValueError("Entry names need 1 to 23 letters, digits, _ - or .")
        if self.get(new) and self.get(new) is not entry:
            raise ValueError("%s already exists" % new)
        old = entry.name.lower()
        if old in self.pending:
            self.pending[new.lower()] = self.pending.pop(old)
        entry.name = new
        self.renamed[new.lower()] = entry

    def delete_entry(self, entry):
        self.entries.remove(entry)
        self.pending.pop(entry.name.lower(), None)
        if entry in self.added:
            self.added.remove(entry)
        else:
            self.deleted.add(entry.offset)

    def add_entry(self, name, data):
        if not ENTRY_NAME_OK.match(name):
            raise ValueError("Entry names need 1 to 23 letters, digits, _ - or .")
        if self.get(name):
            raise ValueError("%s already exists" % name)
        first = min(r["offset"] for r in self.manifest["ranges"])
        if 8 + (len(self.entries) + 1) * 32 > first:
            raise ValueError("The archive's directory has no room for another entry.")
        e = ImgEntry(name, -1, 0)
        self.entries.append(e)
        self.added.append(e)
        self.pending[name.lower()] = bytes(data)
        return e

    # -- saving ------------------------------------------------------------
    def save(self, backup_dir, mirror_dist=True, log=print):
        m = json.loads(json.dumps(self.manifest))
        arc = m["archive"]
        ranges = [r for r in m["ranges"] if r["offset"] not in self.deleted]
        by_off = {r["offset"]: r for r in ranges}
        os.makedirs(backup_dir, exist_ok=True)
        shutil.copy2(self.manifest_path, os.path.join(backup_dir, "manifest.json"))
        dpath = os.path.join(self.dir, arc["directory"]["file"])
        shutil.copy2(dpath, os.path.join(backup_dir, "directory.bin"))
        new_files = []
        end = arc["bytes"]
        for e in self.entries:
            key = e.name.lower()
            if key not in self.pending:
                continue
            data = self.pending[key]
            alloc = -(-len(data) // SECTOR) * SECTOR
            if e.offset >= 0 and alloc <= e.length:
                r = by_off[e.offset]
                data = data.ljust(e.length, b"\0")
            else:
                if e.offset >= 0:
                    ranges.remove(by_off.pop(e.offset))
                if alloc // SECTOR > 0xFFFF:
                    raise ValueError("%s is too big for an IMG entry" % e.name)
                e.offset = -(-end // SECTOR) * SECTOR
                e.length = alloc
                end = e.offset + alloc
                data = data.ljust(alloc, b"\0")
                r = {"offset": e.offset, "length": alloc, "chunk": 0, "start": 0}
                ranges.append(r)
                by_off[e.offset] = r
            stored = pack_chunk(data, self.codec)
            digest = sha256(stored)
            rel = "chunks/%s.bin" % digest[:20]
            path = os.path.join(self.dir, rel)
            if not os.path.exists(path):
                with open(path, "wb") as f:
                    f.write(stored)
                new_files.append(rel)
            m["chunks"].append({"file": rel, "bytes": len(stored),
                                "expandedBytes": len(data), "sha256": digest})
            r["chunk"] = len(m["chunks"]) - 1
            r["start"] = 0
            r["length"] = len(data)
            log("Packed %s into %s" % (e.name, rel))
        arc["bytes"] = max(arc["bytes"], end)
        ranges.sort(key=lambda r: r["offset"])
        # drop chunks nothing points at, and renumber
        used = sorted({r["chunk"] for r in ranges})
        remap = {old: i for i, old in enumerate(used)}
        orphans = [c["file"] for i, c in enumerate(m["chunks"]) if i not in remap]
        m["chunks"] = [m["chunks"][i] for i in used]
        for r in ranges:
            r["chunk"] = remap[r["chunk"]]
        m["ranges"] = ranges
        directory = build_ver2(sorted(self.entries, key=lambda e: e.offset)
                               if False else self.entries)
        arc["directory"]["bytes"] = len(directory)
        arc["directory"]["sha256"] = sha256(directory)
        problems = validate_world(m, directory)
        if problems:
            for rel in new_files:
                os.remove(os.path.join(self.dir, rel))
            raise ValueError("Save stopped, nothing changed:\n" + "\n".join(problems))
        orphan_dir = os.path.join(backup_dir, "chunks")
        os.makedirs(orphan_dir, exist_ok=True)
        still_used = {c["file"] for c in m["chunks"]}
        for rel in orphans:
            if rel in still_used:
                continue
            src = os.path.join(self.dir, rel)
            if os.path.exists(src):
                shutil.move(src, os.path.join(orphan_dir, os.path.basename(rel)))
        with open(os.path.join(backup_dir, "info.json"), "w") as f:
            json.dump({"world": self.dir, "added_chunks": new_files,
                       "removed_chunks": orphans,
                       "saved": datetime.datetime.now().isoformat()}, f, indent=1)
        tmp = self.manifest_path + ".tmp"
        with open(tmp, "w") as f:
            json.dump(m, f, separators=(",", ":"))
        with open(dpath + ".tmp", "wb") as f:
            f.write(directory)
        os.replace(dpath + ".tmp", dpath)
        os.replace(tmp, self.manifest_path)
        self.manifest, self.directory = m, directory
        self.entries = parse_ver2(directory)
        self.pending.clear()
        self.renamed.clear()
        self.deleted.clear()
        self.added.clear()
        self._rindex = None
        self._cache.clear()
        if mirror_dist:
            mirror_to_dist(self.dir, ["manifest.json", arc["directory"]["file"]] + new_files,
                           orphans, log)
        return new_files, orphans


def dist_twin(path):
    parts = os.path.abspath(path).split(os.sep)
    if "public" not in parts:
        return None
    i = len(parts) - 1 - parts[::-1].index("public")
    twin = os.sep.join(parts[:i] + ["dist"] + parts[i + 1:])
    return twin


def mirror_to_dist(world_dir, changed, removed, log=print):
    twin = dist_twin(world_dir)
    if not twin or not os.path.isdir(twin):
        return
    for rel in changed:
        dst = os.path.join(twin, rel)
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        shutil.copy2(os.path.join(world_dir, rel), dst)
    for rel in removed:
        p = os.path.join(twin, rel)
        if os.path.exists(p):
            os.remove(p)
    log("Copied the changes into %s too" % twin)


def restore_backup(backup_dir, log=print):
    with open(os.path.join(backup_dir, "info.json")) as f:
        info = json.load(f)
    world = info["world"]
    if "loose" in info:
        for rel, packed in info["loose"]:
            shutil.copy2(os.path.join(backup_dir, "files", rel), os.path.join(world, "files", rel))
            if packed:
                shutil.copy2(os.path.join(backup_dir, "packed", packed), os.path.join(world, packed))
        shutil.copy2(os.path.join(backup_dir, "manifest.json"), os.path.join(world, "manifest.json"))
        mirror_to_dist(world, ["manifest.json"] + ["files/" + r for r, _ in info["loose"]]
                       + [p for _, p in info["loose"] if p], [], log)
        return
    with open(os.path.join(backup_dir, "manifest.json")) as f:
        m = json.load(f)
    for name in os.listdir(os.path.join(backup_dir, "chunks")):
        shutil.copy2(os.path.join(backup_dir, "chunks", name), os.path.join(world, "chunks", name))
    shutil.copy2(os.path.join(backup_dir, "manifest.json"), os.path.join(world, "manifest.json"))
    dfile = m["archive"]["directory"]["file"]
    shutil.copy2(os.path.join(backup_dir, "directory.bin"), os.path.join(world, dfile))
    used = {c["file"] for c in m["chunks"]}
    removed = []
    for rel in info["added_chunks"]:
        if rel not in used and os.path.exists(os.path.join(world, rel)):
            os.remove(os.path.join(world, rel))
            removed.append(rel)
    mirror_to_dist(world, ["manifest.json", dfile] + ["chunks/" + n for n in
                   os.listdir(os.path.join(backup_dir, "chunks"))], removed, log)


def verify_world(world_dir, full=False, log=print):
    w = WorldArchive(world_dir)
    problems = validate_world(w.manifest, w.directory)
    for i, c in enumerate(w.manifest["chunks"]):
        p = os.path.join(w.dir, c["file"])
        if not os.path.exists(p):
            problems.append("missing " + c["file"])
            continue
        if os.path.getsize(p) != c["bytes"]:
            problems.append("wrong size " + c["file"])
        elif full:
            with open(p, "rb") as f:
                if sha256(f.read()) != c["sha256"]:
                    problems.append("wrong hash " + c["file"])
        if full and i % 100 == 0:
            log("Checked %d of %d chunks" % (i, len(w.manifest["chunks"])))
    for res in w.manifest.get("resources", []):
        p = os.path.join(w.dir, "files", res["path"])
        if os.path.exists(p) and full:
            with open(p, "rb") as f:
                if sha256(f.read()) != res["sha256"]:
                    problems.append("wrong hash files/" + res["path"])
    return problems


class LooseFiles:
    """Loose .txd files listed in manifest.resources (files/<path>)."""
    writable = True

    def __init__(self, world_dir):
        self.dir = os.path.abspath(world_dir)
        self.root = find_project_root(self.dir)
        self.manifest_path = os.path.join(self.dir, "manifest.json")
        with open(self.manifest_path) as f:
            self.manifest = json.load(f)
        self.entries = []
        self._res = {}
        for res in self.manifest.get("resources", []):
            if res["path"].lower().endswith(".txd") and \
                    os.path.exists(os.path.join(self.dir, "files", res["path"])):
                e = ImgEntry(res["path"], 0, res["bytes"])
                self.entries.append(e)
                self._res[res["path"].lower()] = res
        self.label = "Loose TXD files"
        self.pending = {}

    @property
    def dirty(self):
        return bool(self.pending)

    def read(self, entry):
        if entry.name.lower() in self.pending:
            return self.pending[entry.name.lower()]
        with open(os.path.join(self.dir, "files", entry.name), "rb") as f:
            return f.read()

    def write(self, entry, data):
        self.pending[entry.name.lower()] = bytes(data)

    def save(self, backup_dir, mirror_dist=True, log=print):
        os.makedirs(os.path.join(backup_dir, "files"), exist_ok=True)
        os.makedirs(os.path.join(backup_dir, "packed"), exist_ok=True)
        shutil.copy2(self.manifest_path, os.path.join(backup_dir, "manifest.json"))
        loose, changed = [], ["manifest.json"]
        for key, data in self.pending.items():
            res = self._res[key]
            rel = res["path"]
            dst = os.path.join(backup_dir, "files", rel)
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            shutil.copy2(os.path.join(self.dir, "files", rel), dst)
            packed = None
            if res.get("packed"):
                packed = res["packed"]["file"]
                pdst = os.path.join(backup_dir, "packed", packed)
                os.makedirs(os.path.dirname(pdst), exist_ok=True)
                shutil.copy2(os.path.join(self.dir, packed), pdst)
            loose.append((rel, packed))
            with open(os.path.join(self.dir, "files", rel), "wb") as f:
                f.write(data)
            res["bytes"], res["sha256"] = len(data), sha256(data)
            changed.append("files/" + rel)
            if packed:
                gz = gzip.compress(data, 9, mtime=0)
                with open(os.path.join(self.dir, packed), "wb") as f:
                    f.write(gz)
                res["packed"]["bytes"] = len(gz)
                changed.append(packed)
            log("Saved files/" + rel)
        with open(os.path.join(backup_dir, "info.json"), "w") as f:
            json.dump({"world": self.dir, "loose": loose,
                       "saved": datetime.datetime.now().isoformat()}, f, indent=1)
        with open(self.manifest_path + ".tmp", "w") as f:
            json.dump(self.manifest, f, separators=(",", ":"))
        os.replace(self.manifest_path + ".tmp", self.manifest_path)
        self.pending.clear()
        if mirror_dist:
            mirror_to_dist(self.dir, changed, [], log)


class TxdFileSource:
    """A single .txd file anywhere on disk."""
    writable = True

    def __init__(self, path):
        self.path = path
        self.entries = [ImgEntry(os.path.basename(path), 0, os.path.getsize(path))]
        self.label = os.path.basename(path)
        self.pending = {}

    @property
    def dirty(self):
        return bool(self.pending)

    def read(self, entry):
        if entry.name.lower() in self.pending:
            return self.pending[entry.name.lower()]
        with open(self.path, "rb") as f:
            return f.read()

    def write(self, entry, data):
        self.pending[entry.name.lower()] = bytes(data)

    def save(self, backup_dir, mirror_dist=False, log=print):
        for data in self.pending.values():
            os.makedirs(backup_dir, exist_ok=True)
            shutil.copy2(self.path, os.path.join(backup_dir, os.path.basename(self.path)))
            with open(self.path, "wb") as f:
                f.write(data)
            log("Saved " + self.path + " (old copy in " + backup_dir + ")")
        self.pending.clear()


def default_world_dir():
    for cand in (os.path.join(os.getcwd(), "public", "play", "world"),
                 os.path.expanduser("~/web-gta/public/play/world")):
        if os.path.exists(os.path.join(cand, "manifest.json")):
            return cand
    return None


def backup_root(project_root):
    return os.path.join(project_root, ".texture_backups")


def new_backup_dir(project_root):
    stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
    d = os.path.join(backup_root(project_root), stamp)
    n = 1
    while os.path.exists(d):
        n += 1
        d = os.path.join(backup_root(project_root), "%s-%d" % (stamp, n))
    return d


# ---------------------------------------------------------------------------
# GUI (Tk is only imported here)
# ---------------------------------------------------------------------------

def run_gui():
    try:
        import tkinter as tk
        from tkinter import ttk, filedialog, messagebox, simpledialog
    except ImportError:
        print("Tk isn't installed. Run:  sudo apt install python3-tk")
        sys.exit(1)
    import threading
    import queue

    class ImportDialog(simpledialog.Dialog):
        def __init__(self, parent, title, w, h, png_w, png_h, ask_name=None):
            self.info = (w, h, png_w, png_h)
            self.ask_name = ask_name
            self.result = None
            super().__init__(parent, title)

        def body(self, f):
            w, h, pw, ph = self.info
            row = 0
            if self.ask_name is not None:
                ttk.Label(f, text="Texture name (max 31):").grid(row=row, column=0, sticky="w")
                self.name = tk.StringVar(value=self.ask_name)
                ttk.Entry(f, textvariable=self.name, width=32).grid(row=row, column=1, sticky="w")
                row += 1
            ttk.Label(f, text="Format:").grid(row=row, column=0, sticky="w")
            self.fmt = tk.StringVar(value="keep" if w else "auto (DXT1 / DXT5)")
            opts = (["keep"] if w else []) + ["auto (DXT1 / DXT5)"] + WRITABLE
            ttk.Combobox(f, textvariable=self.fmt, values=opts, state="readonly",
                         width=22).grid(row=row, column=1, sticky="w")
            row += 1
            ttk.Label(f, text="Size:").grid(row=row, column=0, sticky="w")
            p2 = "%dx%d" % (pow2_floor(pw), pow2_floor(ph))
            sizes = (["original %dx%d" % (w, h)] if w else []) + ["PNG rounded %s" % p2]
            self.size = tk.StringVar(value=sizes[0])
            ttk.Combobox(f, textvariable=self.size, values=sizes, state="readonly",
                         width=22).grid(row=row, column=1, sticky="w")
            row += 1
            ttk.Label(f, text="Mipmaps:").grid(row=row, column=0, sticky="w")
            self.mips = tk.StringVar(value="full chain")
            ttk.Combobox(f, textvariable=self.mips, values=["full chain", "same count as before", "none"],
                         state="readonly", width=22).grid(row=row, column=1, sticky="w")

        def apply(self):
            w, h, pw, ph = self.info
            size = (w, h) if self.size.get().startswith("original") else (pow2_floor(pw), pow2_floor(ph))
            fmt = self.fmt.get()
            self.result = {
                "fmt": "auto" if fmt.startswith("auto") else fmt,
                "size": size,
                "mips": {"full chain": 0, "none": 1}.get(self.mips.get(), -1),
                "name": sanitize_name(self.name.get()) if self.ask_name is not None else None,
            }

    class App:
        def __init__(self, root):
            self.root = root
            root.title(APP)
            root.geometry("1250x720")
            self.sources = []
            self.source = None
            self.entry = None
            self.txd = None
            self.undo = []
            self.photo = None
            self.q = queue.Queue()
            self.busy = False
            self.world_dir = default_world_dir()
            self.project_root = find_project_root(self.world_dir or os.getcwd())
            self._build()
            if self.world_dir:
                self.open_world(self.world_dir)
            else:
                self.status("Open your project's public/play/world folder (File > Open project world).")
            root.after(100, self._poll)
            root.protocol("WM_DELETE_WINDOW", self.quit)

        # ---- layout ----------------------------------------------------
        def _build(self):
            menubar = tk.Menu(self.root)
            fm = tk.Menu(menubar, tearoff=0)
            fm.add_command(label="Open project world…", command=self.ask_world)
            fm.add_command(label="Open .img (read-only)…", command=self.ask_img)
            fm.add_command(label="Open .txd file…", command=self.ask_txd)
            fm.add_separator()
            fm.add_command(label="New .txd from PNG files…", command=self.new_txd_from_pngs)
            fm.add_separator()
            fm.add_command(label="Save changes", command=self.save, accelerator="Ctrl+S")
            fm.add_command(label="Undo", command=self.do_undo, accelerator="Ctrl+Z")
            fm.add_separator()
            fm.add_command(label="Backups / restore…", command=self.show_backups)
            fm.add_command(label="Verify project (quick)", command=lambda: self.verify(False))
            fm.add_command(label="Verify project (full, hashes every chunk)", command=lambda: self.verify(True))
            fm.add_separator()
            fm.add_command(label="Exit", command=self.quit)
            menubar.add_cascade(label="File", menu=fm)
            self.root.config(menu=menubar)
            self.root.bind("<Control-s>", lambda e: self.save())
            self.root.bind("<Control-z>", lambda e: self.do_undo())

            top = ttk.Frame(self.root, padding=4)
            top.pack(fill="x")
            ttk.Label(top, text="Source:").pack(side="left")
            self.src_var = tk.StringVar()
            self.src_box = ttk.Combobox(top, textvariable=self.src_var, state="readonly", width=40)
            self.src_box.pack(side="left", padx=4)
            self.src_box.bind("<<ComboboxSelected>>", lambda e: self.pick_source(self.src_box.current()))
            self.mirror = tk.BooleanVar(value=True)
            ttk.Checkbutton(top, text="Also update dist/ on save", variable=self.mirror).pack(side="left", padx=8)
            ttk.Button(top, text="Save changes", command=self.save).pack(side="right")
            ttk.Button(top, text="Undo", command=self.do_undo).pack(side="right", padx=4)

            panes = ttk.PanedWindow(self.root, orient="horizontal")
            panes.pack(fill="both", expand=True)

            left = ttk.Frame(panes, padding=4)
            fl = ttk.Frame(left)
            fl.pack(fill="x")
            ttk.Label(fl, text="Filter:").pack(side="left")
            self.filter = tk.StringVar()
            self.filter.trace_add("write", lambda *a: self.fill_entries())
            ttk.Entry(fl, textvariable=self.filter).pack(side="left", fill="x", expand=True)
            self.txd_only = tk.BooleanVar(value=True)
            ttk.Checkbutton(fl, text=".txd only", variable=self.txd_only,
                            command=self.fill_entries).pack(side="left")
            self.entry_tree = ttk.Treeview(left, columns=("size", "state"), selectmode="browse")
            self.entry_tree.heading("#0", text="Archive entry")
            self.entry_tree.heading("size", text="Size")
            self.entry_tree.heading("state", text="")
            self.entry_tree.column("#0", width=200)
            self.entry_tree.column("size", width=80, anchor="e")
            self.entry_tree.column("state", width=60)
            sb = ttk.Scrollbar(left, command=self.entry_tree.yview)
            self.entry_tree.configure(yscrollcommand=sb.set)
            sb.pack(side="right", fill="y")
            self.entry_tree.pack(fill="both", expand=True)
            self.entry_tree.bind("<<TreeviewSelect>>", lambda e: self.pick_entry())
            eb = ttk.Frame(left)
            eb.pack(fill="x", pady=2)
            for text, cmd in (("Export file", self.export_entry), ("Replace file…", self.replace_entry),
                              ("Add file…", self.add_entry), ("Rename", self.rename_entry),
                              ("Delete", self.delete_entry)):
                ttk.Button(eb, text=text, command=cmd).pack(side="left", padx=1)
            panes.add(left, weight=1)

            mid = ttk.Frame(panes, padding=4)
            self.tex_tree = ttk.Treeview(mid, columns=("size", "fmt", "mips", "alpha"), selectmode="extended")
            for col, text, wd in (("#0", "Texture", 160), ("size", "Size", 80), ("fmt", "Format", 80),
                                  ("mips", "Mips", 40), ("alpha", "Alpha", 45)):
                self.tex_tree.heading(col, text=text)
                self.tex_tree.column(col, width=wd)
            self.tex_tree.pack(fill="both", expand=True)
            self.tex_tree.bind("<<TreeviewSelect>>", lambda e: self.show_texture())
            tb = ttk.Frame(mid)
            tb.pack(fill="x", pady=2)
            buttons = (("Export PNG", self.export_png), ("Export all PNGs", self.export_all),
                       ("Replace from PNG…", self.replace_png),
                       ("Import PNG folder (match names)…", self.import_folder),
                       ("Add texture from PNG…", self.add_texture), ("Rename", self.rename_texture),
                       ("Duplicate", self.duplicate_texture), ("Delete", self.delete_texture))
            for i, (text, cmd) in enumerate(buttons):
                ttk.Button(tb, text=text, command=cmd).grid(row=i // 4, column=i % 4, sticky="ew", padx=1, pady=1)
            panes.add(mid, weight=1)

            right = ttk.Frame(panes, padding=4)
            zr = ttk.Frame(right)
            zr.pack(fill="x")
            ttk.Label(zr, text="Zoom:").pack(side="left")
            self.zoom = tk.StringVar(value="fit")
            z = ttk.Combobox(zr, textvariable=self.zoom, values=["fit", "1x", "2x", "4x", "8x"],
                             state="readonly", width=6)
            z.pack(side="left")
            z.bind("<<ComboboxSelected>>", lambda e: self.show_texture())
            self.canvas = tk.Canvas(right, background="#333", highlightthickness=0)
            self.canvas.pack(fill="both", expand=True)
            self.canvas.bind("<Configure>", lambda e: self.show_texture())
            self.info = ttk.Label(right, text="", justify="left")
            self.info.pack(fill="x")
            panes.add(right, weight=2)

            self.status_var = tk.StringVar()
            ttk.Label(self.root, textvariable=self.status_var, relief="sunken", anchor="w").pack(fill="x")

        # ---- helpers ---------------------------------------------------
        def status(self, text):
            self.status_var.set(text)

        def _poll(self):
            try:
                while True:
                    kind, payload = self.q.get_nowait()
                    if kind == "status":
                        self.status(payload)
                    elif kind == "done":
                        fn, res = payload
                        self.busy = False
                        self.root.config(cursor="")
                        fn(res)
                    elif kind == "error":
                        self.busy = False
                        self.root.config(cursor="")
                        messagebox.showerror(APP, str(payload))
                        self.status("Stopped: " + str(payload).splitlines()[0])
            except queue.Empty:
                pass
            self.root.after(100, self._poll)

        def bg(self, work, done, msg):
            if self.busy:
                messagebox.showinfo(APP, "Still working on the last step, give it a moment.")
                return
            self.busy = True
            self.root.config(cursor="watch")
            self.status(msg)

            def run():
                try:
                    self.q.put(("done", (done, work(lambda s: self.q.put(("status", s))))))
                except Exception as e:  # noqa
                    self.q.put(("error", e))
            threading.Thread(target=run, daemon=True).start()

        def selected_textures(self):
            if not self.txd:
                return []
            return [self.txd.textures[int(i)] for i in self.tex_tree.selection()]

        def need_texture(self):
            t = self.selected_textures()
            if not t:
                messagebox.showinfo(APP, "Pick a texture first.")
            return t

        def need_writable(self):
            if not self.source or not getattr(self.source, "writable", False):
                messagebox.showinfo(APP, "This source is read-only. Export the .txd and open it as a file, "
                                         "or open your project world.")
                return False
            if not self.entry:
                messagebox.showinfo(APP, "Pick a .txd first.")
                return False
            return True

        def commit_txd(self, note):
            """Store the edited TXD back into its source (in memory)."""
            data = self.txd.serialize()
            self.undo.append((self.source, self.entry, self.source.read(self.entry)))
            self.source.write(self.entry, data)
            self.txd = Txd.parse(data)
            self.fill_textures()
            self.mark_entry()
            self.status(note + " (not saved yet)")

        # ---- sources ---------------------------------------------------
        def ask_world(self):
            d = filedialog.askdirectory(title="Pick public/play/world", initialdir=self.world_dir or os.getcwd())
            if d:
                self.open_world(d)

        def open_world(self, d):
            if not self.confirm_discard():
                return
            try:
                main = WorldArchive(d, "World archive: gta3.img")
            except Exception as e:
                messagebox.showerror(APP, "That folder isn't a world folder:\n%s" % e)
                return
            self.world_dir = main.dir
            self.project_root = main.root
            self.sources = [main]
            for a in main.manifest.get("archives") or []:
                try:
                    self.sources.append(WorldArchive(os.path.join(main.dir, a["base"]),
                                                     "World archive: " + a["name"]))
                except Exception as e:  # noqa
                    print("Skipped", a, e)
            loose = LooseFiles(main.dir)
            if loose.entries:
                self.sources.append(loose)
            self.refresh_sources(0)

        def ask_img(self):
            p = filedialog.askopenfilename(title="Open .img", filetypes=[("IMG", "*.img *.IMG"), ("All", "*")])
            if p:
                try:
                    self.sources.append(ImgFile(p))
                except Exception as e:
                    messagebox.showerror(APP, str(e))
                    return
                self.refresh_sources(len(self.sources) - 1)

        def ask_txd(self):
            p = filedialog.askopenfilename(title="Open .txd", filetypes=[("TXD", "*.txd *.TXD"), ("All", "*")])
            if p:
                self.sources.append(TxdFileSource(p))
                self.refresh_sources(len(self.sources) - 1)

        def refresh_sources(self, pick):
            self.src_box["values"] = [s.label for s in self.sources]
            self.src_box.current(pick)
            self.pick_source(pick)

        def pick_source(self, i):
            self.source = self.sources[i]
            self.entry = None
            self.txd = None
            self.fill_entries()
            self.fill_textures()
            self.status("%s: %d entries" % (self.source.label, len(self.source.entries)))

        def fill_entries(self):
            t = self.entry_tree
            t.delete(*t.get_children())
            if not self.source:
                return
            f = self.filter.get().lower()
            pend = getattr(self.source, "pending", {})
            for i, e in enumerate(self.source.entries):
                if self.txd_only.get() and not e.name.lower().endswith(".txd"):
                    continue
                if f and f not in e.name.lower():
                    continue
                t.insert("", "end", iid=str(i), text=e.name,
                         values=("%d KB" % (e.length // 1024), "edited" if e.name.lower() in pend else ""))

        def mark_entry(self):
            if self.entry in self.source.entries:
                iid = str(self.source.entries.index(self.entry))
                if self.entry_tree.exists(iid):
                    self.entry_tree.set(iid, "state", "edited")

        def pick_entry(self):
            sel = self.entry_tree.selection()
            if not sel:
                return
            self.entry = self.source.entries[int(sel[0])]
            self.txd = None
            if self.entry.name.lower().endswith(".txd"):
                try:
                    self.txd = Txd.parse(self.source.read(self.entry))
                except Exception as e:
                    self.status("Couldn't read %s: %s" % (self.entry.name, e))
            self.fill_textures()

        def fill_textures(self):
            t = self.tex_tree
            t.delete(*t.get_children())
            self.canvas.delete("all")
            self.info.config(text="")
            if not self.txd:
                return
            for i, x in enumerate(self.txd.textures):
                t.insert("", "end", iid=str(i), text=x.name or "(raw)",
                         values=("%dx%d" % (x.width, x.height), x.fmt, len(x.mips),
                                 "yes" if x.has_alpha_flag else ""))
            self.status("%s: %d textures" % (self.entry.name, len(self.txd.textures)))

        # ---- preview ---------------------------------------------------
        def show_texture(self):
            sel = self.selected_textures()
            self.canvas.delete("all")
            if not sel:
                return
            t = sel[0]
            self.info.config(text="%s   mask: %s\n%dx%d  %s  %d mip(s)  alpha flag: %s  filter 0x%X"
                             % (t.name, t.mask or "-", t.width, t.height, t.fmt, len(t.mips),
                                "yes" if t.has_alpha_flag else "no", t.filter_flags))
            try:
                rgba = t.decode()
            except Exception as e:
                self.canvas.create_text(10, 10, anchor="nw", fill="white", text=str(e))
                return
            photo = tk.PhotoImage(data=base64.b64encode(png_encode(t.width, t.height, rgba, 1)))
            cw, ch = max(self.canvas.winfo_width(), 50), max(self.canvas.winfo_height(), 50)
            z = self.zoom.get()
            if z == "fit":
                if t.width > cw or t.height > ch:
                    s = max(-(-t.width // cw), -(-t.height // ch))
                    photo = photo.subsample(s)
                else:
                    k = max(1, min(cw // t.width, ch // t.height, 8))
                    photo = photo.zoom(k) if k > 1 else photo
            else:
                k = int(z[:-1])
                photo = photo.zoom(k) if k > 1 else photo
            pw, ph = photo.width(), photo.height()
            for y in range(0, ph, 16):  # checkerboard so alpha shows
                for x in range(0, pw, 16):
                    c = "#bbb" if (x // 16 + y // 16) % 2 else "#888"
                    self.canvas.create_rectangle(x, y, min(x + 16, pw), min(y + 16, ph), fill=c, width=0)
            self.canvas.create_image(0, 0, anchor="nw", image=photo)
            self.photo = photo

        # ---- texture actions -------------------------------------------
        def export_png(self):
            for t in self.need_texture():
                p = filedialog.asksaveasfilename(defaultextension=".png", initialfile=t.name + ".png")
                if p:
                    with open(p, "wb") as f:
                        f.write(png_encode(t.width, t.height, t.decode()))
                    self.status("Exported " + p)

        def export_all(self):
            if not self.txd:
                return
            d = filedialog.askdirectory(title="Export every texture to…")
            if not d:
                return
            txd = self.txd

            def work(log):
                n = 0
                for t in txd.textures:
                    try:
                        rgba = t.decode()
                    except Exception:
                        continue
                    with open(os.path.join(d, t.name + ".png"), "wb") as f:
                        f.write(png_encode(t.width, t.height, rgba))
                    n += 1
                return n
            self.bg(work, lambda n: self.status("Exported %d PNGs to %s" % (n, d)), "Exporting…")

        def _encode_png(self, path, template, opts, name):
            with open(path, "rb") as f:
                pw, ph, rgba = png_decode(f.read())
            w, h = opts["size"]
            rgba = resize_rgba(rgba, pw, ph, w, h)
            fmt = opts["fmt"]
            if fmt == "auto":
                fmt = "DXT5" if has_alpha(rgba) else "DXT1"
            levels = opts["mips"]
            if levels == -1:
                levels = len(template.mips) if template is not None else 0
            return build_texture(rgba, w, h, fmt, name, levels, template)

        def replace_png(self):
            if not self.need_writable():
                return
            sel = self.need_texture()
            if not sel:
                return
            t = sel[0]
            p = filedialog.askopenfilename(title="PNG for " + t.name, filetypes=[("PNG", "*.png")])
            if not p:
                return
            with open(p, "rb") as f:
                head = f.read(24)
            pw, ph = struct.unpack(">II", head[16:24])
            dlg = ImportDialog(self.root, "Replace " + t.name, t.width, t.height, pw, ph)
            if not dlg.result:
                return
            idx = self.txd.textures.index(t)

            def done(nt):
                self.txd.textures[idx] = nt
                self.commit_txd("Replaced %s" % t.name)
            self.bg(lambda log: self._encode_png(p, t, dlg.result, t.name), done, "Encoding %s…" % t.name)

        def import_folder(self):
            if not self.need_writable() or not self.txd:
                return
            d = filedialog.askdirectory(title="Folder of PNGs named like the textures")
            if not d:
                return
            matches = []
            for fn in sorted(os.listdir(d)):
                if fn.lower().endswith(".png"):
                    t = self.txd.find(os.path.splitext(fn)[0])
                    if t is not None:
                        matches.append((os.path.join(d, fn), t))
            if not matches:
                messagebox.showinfo(APP, "No PNG in that folder matches a texture name in %s." % self.entry.name)
                return
            if not messagebox.askyesno(APP, "Replace %d texture(s)?\n%s\n\nSame size, format and mipmap count "
                                       "as the originals." % (len(matches), ", ".join(t.name for _, t in matches)[:600])):
                return

            def work(log):
                out = []
                for i, (path, t) in enumerate(matches):
                    log("Encoding %s (%d of %d)…" % (t.name, i + 1, len(matches)))
                    out.append((t, self._encode_png(path, t, {"fmt": "keep", "size": (t.width, t.height),
                                                              "mips": -1}, t.name)))
                return out

            def done(out):
                for old, new in out:
                    self.txd.textures[self.txd.textures.index(old)] = new
                self.commit_txd("Replaced %d textures" % len(out))
            self.bg(work, done, "Encoding…")

        def add_texture(self):
            if not self.need_writable() or not self.txd:
                return
            p = filedialog.askopenfilename(title="PNG to add", filetypes=[("PNG", "*.png")])
            if not p:
                return
            with open(p, "rb") as f:
                head = f.read(24)
            pw, ph = struct.unpack(">II", head[16:24])
            dlg = ImportDialog(self.root, "Add texture", 0, 0, pw, ph, ask_name=sanitize_name(p))
            if not dlg.result:
                return
            name = dlg.result["name"]
            if not NAME_OK.match(name or ""):
                messagebox.showerror(APP, "Names need 1 to 31 letters, digits, _ or -.")
                return
            if self.txd.find(name):
                messagebox.showerror(APP, "%s already has a texture called %s." % (self.entry.name, name))
                return

            def done(nt):
                self.txd.textures.append(nt)
                self.commit_txd("Added %s" % name)
            self.bg(lambda log: self._encode_png(p, None, dlg.result, name), done, "Encoding %s…" % name)

        def rename_texture(self):
            if not self.need_writable():
                return
            sel = self.need_texture()
            if not sel:
                return
            t = sel[0]
            new = simpledialog.askstring(APP, "New name for %s (max 31; models look textures up by name, "
                                              "so a rename stops models that use the old name from finding it):"
                                         % t.name, initialvalue=t.name)
            if not new:
                return
            new = sanitize_name(new)
            if not NAME_OK.match(new):
                messagebox.showerror(APP, "Names need 1 to 31 letters, digits, _ or -.")
                return
            if self.txd.find(new) and self.txd.find(new) is not t:
                messagebox.showerror(APP, "That name is taken in this .txd.")
                return
            old = t.name
            t.name = new
            self.commit_txd("Renamed %s to %s" % (old, new))

        def duplicate_texture(self):
            if not self.need_writable():
                return
            sel = self.need_texture()
            if not sel:
                return
            t = sel[0]
            new = simpledialog.askstring(APP, "Name for the copy:", initialvalue=(t.name + "_copy")[:31])
            if not new:
                return
            new = sanitize_name(new)
            if not NAME_OK.match(new) or self.txd.find(new):
                messagebox.showerror(APP, "That name isn't valid or is taken.")
                return
            buf = t.serialize(self.txd.version)
            nt = parse_texture(bytes(buf), 0, len(buf), self.txd.version)
            nt.name = new
            self.txd.textures.append(nt)
            self.commit_txd("Copied %s as %s" % (t.name, new))

        def delete_texture(self):
            if not self.need_writable():
                return
            sel = self.need_texture()
            if not sel:
                return
            if not messagebox.askyesno(APP, "Delete %s from %s? Models that use it will show it missing."
                                       % (", ".join(t.name for t in sel), self.entry.name)):
                return
            for t in sel:
                self.txd.textures.remove(t)
            self.commit_txd("Deleted %d texture(s)" % len(sel))

        def new_txd_from_pngs(self):
            paths = filedialog.askopenfilenames(title="PNGs for the new .txd", filetypes=[("PNG", "*.png")])
            if not paths:
                return
            out = filedialog.asksaveasfilename(title="Save new .txd as", defaultextension=".txd",
                                               filetypes=[("TXD", "*.txd")])
            if not out:
                return

            def work(log):
                txd = Txd()
                for i, p in enumerate(paths):
                    log("Encoding %s (%d of %d)…" % (os.path.basename(p), i + 1, len(paths)))
                    with open(p, "rb") as f:
                        pw, ph, rgba = png_decode(f.read())
                    w, h = pow2_floor(pw), pow2_floor(ph)
                    rgba = resize_rgba(rgba, pw, ph, w, h)
                    txd.textures.append(build_texture(rgba, w, h, "DXT5" if has_alpha(rgba) else "DXT1",
                                                      sanitize_name(p)))
                with open(out, "wb") as f:
                    f.write(txd.serialize())
                return out

            def done(path):
                self.sources.append(TxdFileSource(path))
                self.refresh_sources(len(self.sources) - 1)
                self.status("Made %s. Use Replace file… on an archive entry to put it in the game." % path)
            self.bg(work, done, "Building .txd…")

        # ---- entry actions ---------------------------------------------
        def export_entry(self):
            if not self.entry:
                return
            p = filedialog.asksaveasfilename(initialfile=self.entry.name)
            if p:
                data = self.source.read(self.entry)
                if self.entry.name.lower().endswith(".txd"):
                    try:
                        data = Txd.parse(data).serialize()  # trims sector padding
                    except Exception:
                        pass
                with open(p, "wb") as f:
                    f.write(data)
                self.status("Exported " + p)

        def replace_entry(self):
            if not self.need_writable():
                return
            p = filedialog.askopenfilename(title="File to put in place of " + self.entry.name)
            if not p:
                return
            with open(p, "rb") as f:
                data = f.read()
            if self.entry.name.lower().endswith(".txd"):
                try:
                    Txd.parse(data)
                except Exception as e:
                    messagebox.showerror(APP, "That isn't a readable .txd: %s" % e)
                    return
            self.undo.append((self.source, self.entry, self.source.read(self.entry)))
            self.source.write(self.entry, data)
            self.mark_entry()
            self.pick_entry()
            self.status("Replaced %s (not saved yet)" % self.entry.name)

        def add_entry(self):
            if not isinstance(self.source, WorldArchive):
                messagebox.showinfo(APP, "Adding files works on the project world archives.")
                return
            p = filedialog.askopenfilename(title="File to add to the archive")
            if not p:
                return
            name = simpledialog.askstring(APP, "Name inside the archive (max 23):",
                                          initialvalue=os.path.basename(p)[:23])
            if not name:
                return
            with open(p, "rb") as f:
                data = f.read()
            try:
                self.source.add_entry(name, data)
            except ValueError as e:
                messagebox.showerror(APP, str(e))
                return
            self.fill_entries()
            self.status("Added %s (not saved yet). The game only uses it if a model or map file names it." % name)

        def rename_entry(self):
            if not isinstance(self.source, WorldArchive) or not self.entry:
                messagebox.showinfo(APP, "Pick an entry in a project world archive first.")
                return
            new = simpledialog.askstring(APP, "New name (max 23). The game looks files up by name, so "
                                              "anything that uses the old name stops finding it.",
                                         initialvalue=self.entry.name)
            if not new or new == self.entry.name:
                return
            try:
                self.source.rename_entry(self.entry, new)
            except ValueError as e:
                messagebox.showerror(APP, str(e))
                return
            self.fill_entries()
            self.status("Renamed to %s (not saved yet)" % new)

        def delete_entry(self):
            if not isinstance(self.source, WorldArchive) or not self.entry:
                messagebox.showinfo(APP, "Pick an entry in a project world archive first.")
                return
            if not messagebox.askyesno(APP, "Remove %s from the archive? Anything that uses it will fail to "
                                       "load. A backup is kept when you save." % self.entry.name):
                return
            self.source.delete_entry(self.entry)
            self.entry = None
            self.txd = None
            self.fill_entries()
            self.fill_textures()
            self.status("Removed (not saved yet)")

        # ---- undo / save / backups ---------------------------------------
        def do_undo(self):
            if not self.undo:
                self.status("Nothing to undo")
                return
            src, entry, data = self.undo.pop()
            src.write(entry, data)
            if src is self.source and entry is self.entry:
                self.pick_entry()
            self.status("Undone (not saved yet)")

        def save(self):
            dirty = [s for s in self.sources if getattr(s, "dirty", False)]
            if not dirty:
                self.status("Nothing to save")
                return
            mirror = self.mirror.get()

            def work(log):
                dirs = []
                for s in dirty:
                    d = new_backup_dir(self.project_root)
                    s.save(d, mirror_dist=mirror, log=log)
                    dirs.append(d)
                return dirs

            def done(dirs):
                self.undo.clear()
                self.fill_entries()
                messagebox.showinfo(APP, "Saved. Backup in:\n%s\n\nReload the game page (Ctrl+Shift+R)."
                                    % "\n".join(dirs))
                self.status("Saved")
            self.bg(work, done, "Saving…")

        def show_backups(self):
            root = backup_root(self.project_root)
            items = sorted(os.listdir(root), reverse=True) if os.path.isdir(root) else []
            if not items:
                messagebox.showinfo(APP, "No backups yet.")
                return
            win = tk.Toplevel(self.root)
            win.title("Backups")
            lb = tk.Listbox(win, width=50, height=15)
            lb.pack(fill="both", expand=True)
            for i in items:
                lb.insert("end", i)

            def restore():
                if not lb.curselection():
                    return
                d = os.path.join(root, items[lb.curselection()[0]])
                if not messagebox.askyesno(APP, "Put the project back to how it was before the save at %s?\n"
                                           "Restore newer backups first if there are any." % items[lb.curselection()[0]],
                                           parent=win):
                    return
                try:
                    restore_backup(d, log=self.status)
                except Exception as e:
                    messagebox.showerror(APP, str(e), parent=win)
                    return
                win.destroy()
                self.open_world(self.world_dir) if self.world_dir else None
                messagebox.showinfo(APP, "Restored.")
            ttk.Button(win, text="Restore selected", command=restore).pack(pady=4)

        def verify(self, full):
            if not self.world_dir:
                return
            dirs = [s.dir for s in self.sources if isinstance(s, WorldArchive)]

            def work(log):
                out = []
                for d in dirs:
                    out += [os.path.basename(d) + ": " + p for p in verify_world(d, full, log)]
                return out

            def done(problems):
                if problems:
                    messagebox.showwarning(APP, "Problems found:\n" + "\n".join(problems[:30]))
                else:
                    messagebox.showinfo(APP, "Everything checks out.")
                self.status("Verify finished")
            self.bg(work, done, "Verifying…")

        def confirm_discard(self):
            if any(getattr(s, "dirty", False) for s in self.sources):
                return messagebox.askyesno(APP, "You have unsaved changes. Drop them?")
            return True

        def quit(self):
            if self.confirm_discard():
                self.root.destroy()

    root = tk.Tk()
    App(root)
    root.mainloop()


# ---------------------------------------------------------------------------
# Self-test (no Tk needed)
# ---------------------------------------------------------------------------

def selftest():
    import random
    import tempfile
    rnd = random.Random(1)
    w, h = 16, 8
    img = bytearray(rnd.randrange(256) for _ in range(w * h * 4))
    pw, ph, back = png_decode(png_encode(w, h, img))
    assert (pw, ph) == (w, h) and back == img, "png roundtrip"
    flat = bytearray([200, 100, 50, 255] * (w * h))
    for fmt in WRITABLE:
        t = build_texture(flat, w, h, fmt, "t_" + fmt)
        dec = t.decode()
        err = max(abs(dec[i] - flat[i]) for i in range(len(flat)) if i % 4 != 3)
        assert err <= 12 or fmt == "L8", (fmt, err)
        assert len(t.mips) == 5, (fmt, len(t.mips))
        for lv, m in enumerate(t.mips):
            assert len(m) == level_size(fmt, max(1, w >> lv), max(1, h >> lv)), (fmt, lv)
    grad = bytearray()
    for y in range(h):
        for x in range(w):
            grad += bytes((x * 16, y * 32, 128, 255 if x < 8 else 0))
    t1 = build_texture(grad, w, h, "DXT1", "a")
    d = t1.decode()
    assert d[3] == 255 and d[(0 * w + 12) * 4 + 3] == 0, "dxt1 alpha"
    t5 = build_texture(grad, w, h, "DXT5", "b")
    assert t5.decode()[(0 * w + 12) * 4 + 3] == 0
    txd = Txd()
    txd.textures = [t1, t5, build_texture(grad, w, h, "ARGB8888", "c", 1)]
    data = txd.serialize()
    again = Txd.parse(data + bytes(100))
    assert again.serialize() == data and [t.name for t in again.textures] == ["a", "b", "c"]
    assert again.textures[2].decode() == grad

    # fake world: 3 entries across 2 gzip chunks
    tmp = tempfile.mkdtemp()
    world = os.path.join(tmp, "proj", "public", "play", "world")
    os.makedirs(os.path.join(world, "chunks"))
    open(os.path.join(tmp, "proj", "package.json"), "w").write("{}")
    blobs = [data.ljust(-(-len(data) // SECTOR) * SECTOR, b"\0"), b"x" * SECTOR, b"y" * SECTOR * 2]
    names = ["tags_test.txd", "a.dff", "b.dff"]
    entries, off = [], 4 * SECTOR
    for n, b in zip(names, blobs):
        entries.append(ImgEntry(n, off, len(b)))
        off += len(b)
    directory = build_ver2(entries)
    chunks, ranges = [], []
    groups = [[0, 1], [2]]
    for gi, g in enumerate(groups):
        exp = b"".join(blobs[i] for i in g)
        st = gzip.compress(exp, mtime=0)
        dg = sha256(st)
        rel = "chunks/%s.bin" % dg[:20]
        open(os.path.join(world, rel), "wb").write(st)
        chunks.append({"file": rel, "bytes": len(st), "expandedBytes": len(exp), "sha256": dg})
        s = 0
        for i in g:
            ranges.append({"offset": entries[i].offset, "length": len(blobs[i]), "chunk": gi, "start": s})
            s += len(blobs[i])
    open(os.path.join(world, "directory.bin"), "wb").write(directory)
    man = {"version": 1, "archive": {"name": "gta3.img", "bytes": off, "sha256": "0" * 64,
                                     "directory": {"file": "directory.bin", "bytes": len(directory),
                                                   "sha256": sha256(directory)}},
           "chunks": chunks, "ranges": ranges, "resources": []}
    json.dump(man, open(os.path.join(world, "manifest.json"), "w"))
    assert verify_world(world, True) == []
    wa = WorldArchive(world)
    assert wa.codec == "gzip"
    e = wa.get("tags_test.txd")
    tx = Txd.parse(wa.read(e))
    tx.textures[0].name = "renamed"
    wa.write(e, tx.serialize())                       # same size: stays in place
    big = Txd()
    big.textures = [build_texture(bytearray([1, 2, 3, 255] * 64 * 64), 64, 64, "ARGB8888", "big")]
    wa.write(wa.get("b.dff"), big.serialize())        # grows: moved to the end
    wa.add_entry("new.txd", big.serialize())
    wa.rename_entry(wa.get("a.dff"), "a2.dff")
    bdir = new_backup_dir(find_project_root(world))
    wa.save(bdir, log=lambda s: None)
    assert verify_world(world, True) == [], verify_world(world, True)
    wb = WorldArchive(world)
    assert Txd.parse(wb.read(wb.get("tags_test.txd"))).textures[0].name == "renamed"
    assert Txd.parse(wb.read(wb.get("b.dff"))).textures[0].name == "big"
    assert wb.read(wb.get("a2.dff")) == b"x" * SECTOR
    assert Txd.parse(wb.read(wb.get("new.txd"))).textures[0].width == 64
    wb.delete_entry(wb.get("a2.dff"))
    wb.save(new_backup_dir(find_project_root(world)), log=lambda s: None)
    assert verify_world(world, True) == []
    assert len(WorldArchive(world).entries) == 3
    for d in sorted(os.listdir(backup_root(find_project_root(world))), reverse=True):
        restore_backup(os.path.join(backup_root(find_project_root(world)), d), log=lambda s: None)
    assert verify_world(world, True) == []
    wc = WorldArchive(world)
    assert [x.name for x in wc.entries] == names
    assert Txd.parse(wc.read(wc.get("tags_test.txd"))).textures[0].name == "a"
    shutil.rmtree(tmp)
    print("Self-test passed.")


if __name__ == "__main__":
    if "--selftest" in sys.argv:
        selftest()
    else:
        run_gui()
