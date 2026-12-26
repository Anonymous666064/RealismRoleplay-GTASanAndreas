/* Realism Roleplay v8.8: enterable buildings in New York.
   Walk up to the wall of any building (Manhattan or the districts), press E at the prompt and you go inside.
   Every interior is built on the fly from colours and simple shapes (no game assets), picked by building type
   (house, apartments, office tower, hotel, store of many kinds, warehouse, abandoned) and seeded by the building,
   so the same door always leads to the same place. Interiors sit far above the street; E at the door takes you
   back out where you came in. Config: RRNYC_CONFIG.INTERIORS = { ENABLED, HEIGHT, REACH }. */
(function () {
  'use strict';
  var N = window.RRNYC; if (!N || N.INT) return;
  var CFG = N.cfg || {}, IC = CFG.INTERIORS || {};
  var I = N.INT = { enabled: IC.ENABLED !== false, active: null, cand: null, entered: 0 };
  if (!I.enabled) return;

  // ---------------- small helpers ----------------
  function hstr(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15; return h >>> 0; }
  function rng(seed) { var s = (seed >>> 0) || 1; return function () { s = (s + 0x6D2B79F5) | 0; var t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function pick(R, a) { return a[Math.floor(R() * a.length) % a.length]; }
  function sh(c, k) { return [c[0] * k, c[1] * k, c[2] * k]; }
  function mx(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  function hex(c) { return [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255]; }
  var BRIGHT = [hex(0xd93a3a), hex(0x3a7bd9), hex(0xe6c229), hex(0x3cb371), hex(0xff8c1a), hex(0x8e44ad), hex(0xf2f2f2), hex(0x1abc9c), hex(0xe84393), hex(0x6d4c41)];
  function inPoly(x, z, R) { var c = false; for (var i = 0, j = R.length - 1; i < R.length; j = i++) { var a = R[i], b = R[j]; if (((a[1] > z) !== (b[1] > z)) && (x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0])) c = !c; } return c; }

  // ---------------- textures (drawn once, near-white so vertex colours tint them) ----------------
  var TEX = null;
  function textures(T) {
    if (TEX) return TEX; TEX = {};
    function mk(draw, rep) { var c = document.createElement('canvas'); c.width = c.height = 128; var g = c.getContext('2d'); draw(g); var t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; if (T.SRGBColorSpace) t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t; }
    function noise(g, a, b) { g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 128); for (var i = 0; i < 1400; i++) { var v = a + Math.random() * (b - a); g.fillStyle = 'rgba(0,0,0,' + v + ')'; g.fillRect(Math.random() * 128, Math.random() * 128, 2, 2); } }
    try {
      TEX.plain = mk(function (g) { noise(g, 0.01, 0.05); });
      TEX.tile = mk(function (g) { noise(g, 0.0, 0.03); g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 3; g.strokeRect(0, 0, 128, 128); });
      TEX.check = mk(function (g) { g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#333'; g.fillRect(0, 0, 64, 64); g.fillRect(64, 64, 64, 64); });
      TEX.wood = mk(function (g) { g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 128); for (var i = 0; i < 8; i++) { g.fillStyle = 'rgba(80,40,0,' + (0.05 + Math.random() * 0.12) + ')'; g.fillRect(0, i * 16, 128, 16); g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, i * 16, 128, 1); g.fillRect(((i * 53) % 128), i * 16, 1, 16); } for (var k = 0; k < 300; k++) { g.fillStyle = 'rgba(60,30,0,0.08)'; g.fillRect(Math.random() * 128, Math.random() * 128, 6 + Math.random() * 20, 1); } });
      TEX.carpet = mk(function (g) { noise(g, 0.03, 0.12); });
      TEX.brick = mk(function (g) { g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 128); g.fillStyle = 'rgba(0,0,0,0.3)'; for (var r = 0; r < 8; r++) { g.fillRect(0, r * 16, 128, 2); for (var k = 0; k < 4; k++) g.fillRect(((k * 32) + (r % 2) * 16) % 128, r * 16, 2, 16); } });
    } catch (e) { N.say('[interiors] textures: ' + e.message); }
    return TEX;
  }
  var UVS = { plain: 1.6, tile: 0.6, check: 0.6, wood: 1.4, carpet: 2, brick: 1.2, glow: 1 };

  // ---------------- kit: builds one interior in a local frame (x across, y up, z = into the building) ----------------
  function Kit(ax, ay, az, fx, fz) { this.ax = ax; this.ay = ay; this.az = az; this.fx = fx; this.fz = fz; this.rx = fz; this.rz = -fx; this.g = {}; this.cv = []; this.ci = []; this.signs = []; this.portals = []; this.light = 1; this.spawn = null; }
  Kit.prototype.W = function (x, y, z) { return [this.ax + this.rx * x + this.fx * z, this.ay + y, this.az + this.rz * x + this.fz * z]; };
  Kit.prototype.buf = function (m) { return this.g[m] || (this.g[m] = { p: [], c: [], u: [], i: [] }); };
  // quad p0..p3 (local); flips so it faces wantN; m = material key
  Kit.prototype.quad = function (P, col, m, n, glow, solid) {
    var e1 = [P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]], e2 = [P[2][0] - P[0][0], P[2][1] - P[0][1], P[2][2] - P[0][2]];
    var cn = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    if (cn[0] * n[0] + cn[1] * n[1] + cn[2] * n[2] < 0) P = [P[0], P[3], P[2], P[1]];
    var k = glow ? 1 : (n[1] > 0.5 ? 1 : n[1] < -0.5 ? 0.66 : n[0] > 0.5 ? 0.86 : n[0] < -0.5 ? 0.8 : n[2] > 0.5 ? 0.92 : 0.76) * this.light;
    var b = this.buf(m || 'plain'), base = b.p.length / 3, s = UVS[m] || 1.5;
    for (var i = 0; i < 4; i++) {
      var p = P[i], w = this.W(p[0], p[1], p[2]), ao = (!glow && p[1] < 0.12 && Math.abs(n[1]) < 0.5) ? 0.85 : 1;
      b.p.push(w[0], w[1], w[2]); b.c.push(col[0] * k * ao, col[1] * k * ao, col[2] * k * ao);
      if (Math.abs(n[1]) > 0.5) b.u.push(p[0] / s, p[2] / s); else if (Math.abs(n[0]) > 0.5) b.u.push(p[2] / s, p[1] / s); else b.u.push(p[0] / s, p[1] / s);
    }
    b.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
    if (solid) this.colQuad(P);
  };
  Kit.prototype.colQuad = function (P) { var b = this.cv.length / 3; for (var i = 0; i < 4; i++) { var w = this.W(P[i][0], P[i][1], P[i][2]); this.cv.push(w[0], w[1], w[2]); } this.ci.push(b, b + 1, b + 2, b, b + 2, b + 3); };
  // axis box; o = { m, solid, glow, noTop, noBottom }
  Kit.prototype.box = function (x0, y0, z0, x1, y1, z1, col, o) {
    o = o || {}; var m = o.m, g = o.glow, s = o.solid;
    if (!o.noTop) this.quad([[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]], col, m, [0, 1, 0], g, s);
    if (o.bottom) this.quad([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], col, m, [0, -1, 0], g, s);
    this.quad([[x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0]], col, m, [0, 0, -1], g, s);
    this.quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], col, m, [0, 0, 1], g, s);
    this.quad([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], col, m, [-1, 0, 0], g, s);
    this.quad([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], col, m, [1, 0, 0], g, s);
  };
  Kit.prototype.cbox = function (x0, y0, z0, x1, y1, z1) { // collider only
    var Q = [[[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]], [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [[x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0]], [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]]];
    for (var i = 0; i < 6; i++) this.colQuad(Q[i]);
  };
  Kit.prototype.cyl = function (x, z, r, y0, y1, col, o) { // 8-sided prism
    o = o || {}; var n = o.n || 8;
    for (var i = 0; i < n; i++) {
      var a = i / n * Math.PI * 2, b = (i + 1) / n * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cm = Math.cos((a + b) / 2), sm = Math.sin((a + b) / 2);
      this.quad([[x + ca * r, y0, z + sa * r], [x + ca * r, y1, z + sa * r], [x + cb * r, y1, z + sb * r], [x + cb * r, y0, z + sb * r]], col, o.m, [cm, 0, sm], o.glow);
      var bb = this.buf(o.m || 'plain'), base = bb.p.length / 3, k = o.glow ? 1 : this.light;
      [[x, z], [x + cb * r, z + sb * r], [x + ca * r, z + sa * r]].forEach(function (p) { var w = this.W(p[0], y1, p[1]); bb.p.push(w[0], w[1], w[2]); bb.c.push(col[0] * k, col[1] * k, col[2] * k); bb.u.push(p[0], p[1]); }, this);
      // winding: check against up
      var A = [x, z], B = [x + cb * r, z + sb * r], C = [x + ca * r, z + sa * r];
      var cr = (B[1] - A[1]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[1] - A[1]); // y of (B-A)x(C-A)
      if (cr >= 0) bb.i.push(base, base + 1, base + 2); else bb.i.push(base, base + 2, base + 1);
    }
    if (o.solid) this.cbox(x - r * 0.8, y0, z - r * 0.8, x + r * 0.8, y1, z + r * 0.8);
  };
  // inward-facing wall from (ax,az) to (bx,bz) with holes [{a0,a1,y0,y1}] measured along the wall; collider slab behind it
  Kit.prototype.wall = function (ax, az, bx, bz, h, col, m, holes, inN) {
    var L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L, n = [inN[0], 0, inN[1]], self = this;
    holes = (holes || []).slice().sort(function (p, q) { return p.a0 - q.a0; });
    function seg(a0, a1, y0, y1) { if (a1 - a0 < 0.01 || y1 - y0 < 0.01) return; self.quad([[ax + ux * a0, y0, az + uz * a0], [ax + ux * a0, y1, az + uz * a0], [ax + ux * a1, y1, az + uz * a1], [ax + ux * a1, y0, az + uz * a1]], col, m, n); }
    var p = 0; holes.forEach(function (hh) { seg(p, hh.a0, 0, h); seg(hh.a0, hh.a1, 0, hh.y0 || 0); seg(hh.a0, hh.a1, hh.y1, h); p = hh.a1; }); seg(p, L, 0, h);
    // thick collider behind (outside) the face, full length (holes stay closed: they are windows or fake doors)
    var t = 0.5, ox = -inN[0] * t, oz = -inN[1] * t, P = [[ax, 0, az], [bx, 0, bz], [bx + ox, 0, bz + oz], [ax + ox, 0, az + oz]];
    var xs = P.map(function (q) { return q[0]; }), zs = P.map(function (q) { return q[2]; });
    this.cbox(Math.min.apply(null, xs), -0.5, Math.min.apply(null, zs), Math.max.apply(null, xs), h + 0.5, Math.max.apply(null, zs));
  };
  // a whole room: floor, ceiling and four inward walls. Walls: s (z=z0), n (z=z1), w (x=x0), e (x=x1). holes per side
  Kit.prototype.room = function (x0, z0, x1, z1, h, o) {
    o = o || {}; var H = o.holes || {}, wc = o.wall || [0.85, 0.83, 0.78];
    this.quad([[x0, 0, z0], [x0, 0, z1], [x1, 0, z1], [x1, 0, z0]], o.floor || [0.6, 0.6, 0.6], o.fm || 'tile', [0, 1, 0]);
    this.cbox(x0 - 0.5, -0.6, z0 - 0.5, x1 + 0.5, 0, z1 + 0.5);
    this.quad([[x0, h, z0], [x1, h, z0], [x1, h, z1], [x0, h, z1]], o.ceil || [0.92, 0.92, 0.9], 'plain', [0, -1, 0]);
    this.cbox(x0 - 0.5, h, z0 - 0.5, x1 + 0.5, h + 0.5, z1 + 0.5);
    this.wall(x0, z0, x1, z0, h, o.ws || wc, o.wm, H.s, [0, 1]);
    this.wall(x1, z1, x0, z1, h, o.wn || wc, o.wm, H.n, [0, -1]);
    this.wall(x0, z1, x0, z0, h, o.ww || wc, o.wm, H.w, [1, 0]);
    this.wall(x1, z0, x1, z1, h, o.we || wc, o.wm, H.e, [-1, 0]);
    if (o.base !== false) { var bc = o.baseCol || sh(wc, 0.55); this.box(x0, 0, z0, x1, 0.1, z0 + 0.03, bc, { noTop: true }); this.box(x0, 0, z1 - 0.03, x1, 0.1, z1, bc, { noTop: true }); this.box(x0, 0, z0, x0 + 0.03, 0.1, z1, bc, { noTop: true }); this.box(x1 - 0.03, 0, z0, x1, 0.1, z1, bc, { noTop: true }); }
  };
  // interior partition (both faces), along x or z; door gap [g0,g1]
  Kit.prototype.part = function (x0, z0, x1, z1, h, col, gap) {
    var t = 0.06, alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0), self = this;
    function piece(a, b) { if (b - a < 0.05) return; if (alongX) self.box(a, 0, z0 - t, b, h, z0 + t, col, { solid: true, noTop: true }); else self.box(x0 - t, 0, a, x0 + t, h, b, col, { solid: true, noTop: true }); }
    var lo = alongX ? Math.min(x0, x1) : Math.min(z0, z1), hi = alongX ? Math.max(x0, x1) : Math.max(z0, z1);
    if (gap) { piece(lo, gap[0]); piece(gap[1], hi); if (alongX) self.box(gap[0], 2.15, z0 - t, gap[1], h, z0 + t, col, { noTop: true }); else self.box(x0 - t, 2.15, gap[0], x0 + t, h, gap[1], col, { noTop: true }); }
    else piece(lo, hi);
  };
  Kit.prototype.door = function (x, z, side, col, label, go, id) { // a door panel on a wall (side: 's','n','w','e' = which wall) + portal
    var w = 0.95, h = 2.1, d = 0.04, fc = [0.9, 0.9, 0.88];
    if (side === 's' || side === 'n') { var zz = side === 's' ? z + d : z - d; this.box(x - w / 2 - 0.08, 0, Math.min(z, zz) - 0.01, x + w / 2 + 0.08, h + 0.08, Math.max(z, zz) + 0.01, fc, { noTop: true }); var z2 = side === 's' ? z + d * 2 : z - d * 2; this.box(x - w / 2, 0, Math.min(z, z2), x + w / 2, h, Math.max(z, z2), col); this.box(x + w * 0.3, 1.0, Math.min(z2, z2 + (side === 's' ? 0.06 : -0.06)), x + w * 0.36, 1.06, Math.max(z2, z2 + (side === 's' ? 0.06 : -0.06)), [0.8, 0.7, 0.3]); }
    else { var xx = side === 'w' ? x + d : x - d; this.box(Math.min(x, xx) - 0.01, 0, z - w / 2 - 0.08, Math.max(x, xx) + 0.01, h + 0.08, z + w / 2 + 0.08, fc, { noTop: true }); var x2 = side === 'w' ? x + d * 2 : x - d * 2; this.box(Math.min(x, x2), 0, z - w / 2, Math.max(x, x2), h, z + w / 2, col); }
    var nx = side === 'w' ? 1 : side === 'e' ? -1 : 0, nz = side === 's' ? 1 : side === 'n' ? -1 : 0;
    if (label) this.portal(x + nx * 0.6, z + nz * 0.6, label, go, id, nx, nz);
  };
  Kit.prototype.portal = function (x, z, label, go, id, nx, nz) { this.portals.push({ x: x, z: z, label: label, go: go, id: id || label, nx: nx || 0, nz: nz || 0 }); };
  Kit.prototype.sign = function (text, x, y, z, w, h, n, o) { this.signs.push({ text: text, x: x, y: y, z: z, w: w, h: h, n: n, o: o || {} }); };
  Kit.prototype.win = function (x0, y0, z0, x1, y1, z1, night) { // glowing window pane with frame
    var c = night ? [0.06, 0.08, 0.16] : [0.62, 0.76, 0.9]; this.box(x0, y0, z0, x1, y1, z1, c, { glow: true });
  };
  Kit.prototype.lightPanel = function (x, z, h, w, d, c) { this.box(x - w / 2, h - 0.04, z - d / 2, x + w / 2, h, z + d / 2, c || [1, 0.98, 0.9], { glow: true, bottom: true, noTop: true }); };
  // furniture
  Kit.prototype.table = function (x, z, w, d, h, col, legs) { this.box(x - w / 2, h - 0.05, z - d / 2, x + w / 2, h, z + d / 2, col, { solid: false, m: 'wood' }); var lc = legs || sh(col, 0.6), dx = w / 2 - 0.06, dz = d / 2 - 0.06; for (var i = 0; i < 4; i++) { var px = x + (i % 2 ? dx : -dx), pz = z + (i < 2 ? dz : -dz); this.box(px - 0.03, 0, pz - 0.03, px + 0.03, h - 0.05, pz + 0.03, lc); } this.cbox(x - w / 2, 0, z - d / 2, x + w / 2, h, z + d / 2); };
  Kit.prototype.chair = function (x, z, face, col) { var s = 0.22; this.box(x - s, 0.42, z - s, x + s, 0.47, z + s, col); var lc = sh(col, 0.5); for (var i = 0; i < 4; i++) this.box(x + (i % 2 ? s - 0.04 : -s), 0, z + (i < 2 ? s - 0.04 : -s), x + (i % 2 ? s : -s + 0.04), 0.42, z + (i < 2 ? s : -s + 0.04), lc); var bx = face === 'e' ? -1 : face === 'w' ? 1 : 0, bz = face === 'n' ? -1 : face === 's' ? 1 : 0; if (bx) this.box(x + bx * s - 0.03, 0.47, z - s, x + bx * s + 0.03, 0.95, z + s, col); else this.box(x - s, 0.47, z + bz * s - 0.03, x + s, 0.95, z + bz * s + 0.03, col); };
  Kit.prototype.stool = function (x, z, col) { this.cyl(x, z, 0.04, 0, 0.72, [0.7, 0.7, 0.72], { n: 6 }); this.cyl(x, z, 0.2, 0.72, 0.8, col, { n: 10 }); };
  Kit.prototype.sofa = function (x0, z0, x1, z1, col, back) { // back: which side has the backrest
    this.box(x0, 0, z0, x1, 0.45, z1, col, { solid: true }); var t = 0.22, k = sh(col, 0.85);
    if (back === 'n') this.box(x0, 0.45, z1 - t, x1, 0.9, z1, k); if (back === 's') this.box(x0, 0.45, z0, x1, 0.9, z0 + t, k); if (back === 'e') this.box(x1 - t, 0.45, z0, x1, 0.9, z1, k); if (back === 'w') this.box(x0, 0.45, z0, x0 + t, 0.9, z1, k);
    if (back === 'n' || back === 's') { this.box(x0, 0.45, z0, x0 + t, 0.68, z1, k); this.box(x1 - t, 0.45, z0, x1, 0.68, z1, k); } else { this.box(x0, 0.45, z0, x1, 0.68, z0 + t, k); this.box(x0, 0.45, z1 - t, x1, 0.68, z1, k); }
  };
  Kit.prototype.bed = function (x0, z0, x1, z1, col, head) {
    this.box(x0, 0, z0, x1, 0.32, z1, [0.4, 0.28, 0.18], { solid: true, m: 'wood' }); this.box(x0 + 0.03, 0.32, z0 + 0.03, x1 - 0.03, 0.55, z1 - 0.03, [0.95, 0.95, 0.93]);
    var hz = head === 'n', hs = head === 's', hw = head === 'w';
    if (hz || hs) { var zb = hz ? z1 - 0.06 : z0, zc = hz ? z0 : z0 + 0.5; this.box(x0, 0, zb, x1, 1.1, zb + 0.06, [0.35, 0.24, 0.15], { m: 'wood' }); this.box(x0 + 0.03, 0.55, hz ? z0 + 0.03 : z0 + 0.6, x1 - 0.03, 0.6, hz ? z1 - 0.6 : z1 - 0.03, col); var pz = hz ? z1 - 0.45 : z0 + 0.15; this.box(x0 + 0.15, 0.55, pz, (x0 + x1) / 2 - 0.05, 0.68, pz + 0.3, [0.98, 0.98, 0.98]); this.box((x0 + x1) / 2 + 0.05, 0.55, pz, x1 - 0.15, 0.68, pz + 0.3, [0.98, 0.98, 0.98]); }
    else { var xb = hw ? x0 : x1 - 0.06; this.box(xb, 0, z0, xb + 0.06, 1.1, z1, [0.35, 0.24, 0.15], { m: 'wood' }); this.box(hw ? x0 + 0.6 : x0 + 0.03, 0.55, z0 + 0.03, hw ? x1 - 0.03 : x1 - 0.6, 0.6, z1 - 0.03, col); var px = hw ? x0 + 0.15 : x1 - 0.45; this.box(px, 0.55, z0 + 0.15, px + 0.3, 0.68, (z0 + z1) / 2 - 0.05, [0.98, 0.98, 0.98]); this.box(px, 0.55, (z0 + z1) / 2 + 0.05, px + 0.3, 0.68, z1 - 0.15, [0.98, 0.98, 0.98]); }
  };
  Kit.prototype.tv = function (x, z, face, w, night) { var h = w * 0.58, nx = face === 'e' ? 1 : face === 'w' ? -1 : 0, nz = face === 'n' ? 1 : face === 's' ? -1 : 0; if (nz) { this.box(x - w / 2, 1.0, z - 0.04, x + w / 2, 1.0 + h, z + 0.04, [0.05, 0.05, 0.06]); this.box(x - w / 2 + 0.04, 1.04, z + nz * 0.045 - 0.005, x + w / 2 - 0.04, 0.96 + h, z + nz * 0.045 + 0.005, pick(Math.random, [[0.2, 0.4, 0.8], [0.3, 0.6, 0.4], [0.7, 0.4, 0.3]]), { glow: true }); } else { this.box(x - 0.04, 1.0, z - w / 2, x + 0.04, 1.0 + h, z + w / 2, [0.05, 0.05, 0.06]); this.box(x + nx * 0.045 - 0.005, 1.04, z - w / 2 + 0.04, x + nx * 0.045 + 0.005, 0.96 + h, z + w / 2 - 0.04, [0.25, 0.45, 0.8], { glow: true }); } };
  Kit.prototype.plant = function (x, z, s) { s = s || 1; this.cyl(x, z, 0.2 * s, 0, 0.4 * s, [0.55, 0.35, 0.25], { n: 8 }); this.box(x - 0.25 * s, 0.4 * s, z - 0.25 * s, x + 0.25 * s, 1.1 * s, z + 0.25 * s, [0.2, 0.5, 0.22]); this.box(x - 0.18 * s, 1.1 * s, z - 0.18 * s, x + 0.18 * s, 1.4 * s, z + 0.18 * s, [0.25, 0.58, 0.26]); };
  Kit.prototype.shelf = function (x0, z0, x1, z1, h, col, R, items, levels) { // shelf unit with products on both long sides
    this.box(x0, 0, z0, x1, h, z1, col, { solid: true }); levels = levels || 4; var alongX = x1 - x0 > z1 - z0;
    for (var l = 0; l < levels; l++) { var yb = 0.15 + l * (h - 0.2) / levels, ih = (h - 0.2) / levels * (0.5 + R() * 0.35);
      var L = alongX ? x1 - x0 : z1 - z0, p = 0.05;
      while (p < L - 0.15) { var w = 0.12 + R() * 0.25, c = items ? pick(R, items) : pick(R, BRIGHT), hh = ih * (0.6 + R() * 0.4); if (p + w > L - 0.05) break;
        if (alongX) { this.box(x0 + p, yb, z0 - 0.22, x0 + p + w, yb + hh, z0, c); this.box(x0 + p, yb, z1, x0 + p + w, yb + hh, z1 + 0.22, sh(c, 0.95)); }
        else { this.box(x0 - 0.22, yb, z0 + p, x0, yb + hh, z0 + p + w, c); this.box(x1, yb, z0 + p, x1 + 0.22, yb + hh, z0 + p + w, sh(c, 0.95)); }
        p += w + 0.03; } }
  };
  Kit.prototype.wallShelf = function (x0, z0, x1, z1, h, col, R, items, levels, face) { // shelf against a wall, products on one face
    this.box(x0, 0, z0, x1, h, z1, col, { solid: true }); levels = levels || 5; var alongX = x1 - x0 > z1 - z0;
    for (var l = 0; l < levels; l++) { var yb = 0.15 + l * (h - 0.2) / levels, ih = (h - 0.2) / levels * 0.7, L = alongX ? x1 - x0 : z1 - z0, p = 0.05;
      while (p < L - 0.15) { var w = 0.1 + R() * 0.2, c = items ? pick(R, items) : pick(R, BRIGHT), hh = ih * (0.6 + R() * 0.4); if (p + w > L - 0.05) break;
        if (alongX) { if (face === 'n') this.box(x0 + p, yb, z1, x0 + p + w, yb + hh, z1 + 0.25, c); else this.box(x0 + p, yb, z0 - 0.25, x0 + p + w, yb + hh, z0, c); }
        else { if (face === 'e') this.box(x1, yb, z0 + p, x1 + 0.25, yb + hh, z0 + p + w, c); else this.box(x0 - 0.25, yb, z0 + p, x0, yb + hh, z0 + p + w, c); }
        p += w + 0.03; } }
  };
  Kit.prototype.person = function (x, z, col, face) { // simple mannequin / clerk figure (not solid)
    var sk = [0.78, 0.6, 0.45]; this.box(x - 0.16, 0, z - 0.1, x - 0.02, 0.85, z + 0.1, [0.2, 0.22, 0.3]); this.box(x + 0.02, 0, z - 0.1, x + 0.16, 0.85, z + 0.1, [0.2, 0.22, 0.3]);
    this.box(x - 0.22, 0.85, z - 0.13, x + 0.22, 1.45, z + 0.13, col); this.box(x - 0.1, 1.45, z - 0.1, x + 0.1, 1.72, z + 0.1, sk); this.box(x - 0.11, 1.66, z - 0.11, x + 0.11, 1.75, z + 0.11, [0.15, 0.1, 0.08]);
    this.box(x - 0.3, 0.9, z - 0.07, x - 0.22, 1.42, z + 0.07, col); this.box(x + 0.22, 0.9, z - 0.07, x + 0.3, 1.42, z + 0.07, col);
  };

  // ---------------- mesh output ----------------
  var MATS = null;
  function mats(T) {
    if (MATS) return MATS; var tx = textures(T); MATS = {};
    ['plain', 'tile', 'check', 'wood', 'carpet', 'brick'].forEach(function (k) { MATS[k] = new T.MeshBasicMaterial({ vertexColors: true, map: tx[k] || null, fog: false }); });
    MATS.glow = new T.MeshBasicMaterial({ vertexColors: true, fog: false });
    return MATS;
  }
  function signTexture(T, s) {
    var o = s.o, ar = s.w / s.h, H = 128, W = Math.min(1024, Math.max(128, Math.round(H * ar / 32) * 32)), c = document.createElement('canvas'); c.width = W; c.height = H;
    var g = c.getContext('2d'); g.fillStyle = o.bg || '#202020'; g.fillRect(0, 0, W, H);
    if (o.border) { g.strokeStyle = o.border; g.lineWidth = 8; g.strokeRect(4, 4, W - 8, H - 8); }
    var lines = String(s.text).split('\n'), fs = Math.min(H * 0.7 / lines.length, 200); g.fillStyle = o.fg || '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (var i = 0; i < lines.length; i++) { var f = fs; g.font = (o.font || 'bold ') + f + 'px ' + (o.family || 'Arial, sans-serif'); while (g.measureText(lines[i]).width > W * 0.92 && f > 8) { f -= 2; g.font = (o.font || 'bold ') + f + 'px ' + (o.family || 'Arial, sans-serif'); } g.fillText(lines[i], W / 2, H * (i + 0.5) / lines.length); }
    var t = new T.CanvasTexture(c); if (T.SRGBColorSpace) t.colorSpace = T.SRGBColorSpace; return t;
  }
  Kit.prototype.finish = function (T) {
    var grp = new T.Group(); grp.name = 'RRNYC-interior'; var M = mats(T), self = this;
    Object.keys(this.g).forEach(function (k) {
      var b = self.g[k]; if (!b.i.length) return; var geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.Float32BufferAttribute(b.p, 3)); geo.setAttribute('color', new T.Float32BufferAttribute(b.c, 3)); geo.setAttribute('uv', new T.Float32BufferAttribute(b.u, 2));
      geo.setIndex(b.i); geo.computeBoundingSphere(); var m = new T.Mesh(geo, M[k] || M.plain); m.frustumCulled = false; m.renderOrder = 2; grp.add(m);
    });
    this.signs.forEach(function (s) {
      try {
        var n = s.n, rx = n[2], rz = -n[0]; // viewer's right along the sign: (-n) x up = (n.z, 0, -n.x)
        var hw = s.w / 2, hh = s.h / 2, P = [[s.x - rx * hw, s.y - hh, s.z - rz * hw], [s.x + rx * hw, s.y - hh, s.z + rz * hw], [s.x + rx * hw, s.y + hh, s.z + rz * hw], [s.x - rx * hw, s.y + hh, s.z - rz * hw]];
        var UV = [[0, 0], [1, 0], [1, 1], [0, 1]];
        var e1 = [P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]], e2 = [P[2][0] - P[0][0], P[2][1] - P[0][1], P[2][2] - P[0][2]], cn = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
        var idx = (cn[0] * n[0] + cn[1] * n[1] + cn[2] * n[2]) >= 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
        var pos = []; P.forEach(function (p) { var w = self.W(p[0] + n[0] * 0.02, p[1], p[2] + n[2] * 0.02); pos.push(w[0], w[1], w[2]); });
        var geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new T.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); geo.setIndex(idx);
        var mesh = new T.Mesh(geo, new T.MeshBasicMaterial({ map: signTexture(T, s), fog: false, side: T.DoubleSide })); mesh.frustumCulled = false; mesh.renderOrder = 3; grp.add(mesh);
      } catch (e) { N.say('[interiors] sign: ' + e.message); }
    });
    return grp;
  };

  // ---------------- names and types ----------------
  var SHOPS = {
    bodega: { names: ["Joe's Deli & Grocery", 'Sunrise Bodega', 'Corner Mart', 'Lucky Star Deli', '24/7 Food Mart', 'Bronx Best Deli'] },
    pizza: { names: ['Well Stacked Pizza Co.', "Tony's Pizza", 'Slice Kings', "Mama Rosa's Pizzeria"] },
    chicken: { names: ["Cluckin' Bell"] },
    burger: { names: ['Burger Shot'] },
    clothes: { names: ['Binco', 'ZIP', 'SubUrban', 'Victim', 'Didier Sachs', 'Perseus'] },
    liquor: { names: ['Ace Liquors', 'Liquor & Wine', 'Corner Liquors'] },
    laundry: { names: ['Suds Laundromat', 'Clean Spin Laundry', 'Bubbles Wash & Fold'] },
    barber: { names: ['Fresh Cutz Barbershop', 'Kings Barber Shop', 'Sharp Fades'] },
    pharmacy: { names: ['CityCare Pharmacy', 'Metro Drugs', 'Duane Care'] },
    phone: { names: ['iPear Store', 'Whiz Wireless', 'Badger Mobile'] },
    bar: { names: ['The Rusty Anchor', 'Midtown Tavern', 'Comrades Bar', 'The Steinway Beer Garden'] },
    diner: { names: ['Empire Diner', 'Lucky Diner', 'Uptown Diner'] },
    cafe: { names: ['Bean Machine Coffee', 'Daily Grind Cafe'] },
    gym: { names: ['Iron Works Gym', 'Muscle Factory'] }
  };
  var DIST_SHOPS = ['bodega', 'bodega', 'bodega', 'liquor', 'chicken', 'laundry', 'barber', 'pizza', 'burger', 'phone'];
  var CITY_SHOPS = ['bodega', 'pizza', 'chicken', 'burger', 'clothes', 'clothes', 'liquor', 'laundry', 'barber', 'pharmacy', 'phone', 'bar', 'bar', 'diner', 'cafe', 'cafe', 'gym'];
  function shopDesc(R, list, seed) { var k = pick(R, list); return { kind: 'shop', sub: k, name: pick(R, SHOPS[k].names), seed: seed, scene: 'shop' }; }
  var STREETS = ['Grove', 'Maple', 'Linden', 'Hudson', 'Bedford', 'Union', 'Kingston', 'Franklin', 'Lenox', 'Prospect'];
  function classify(door) {
    var b = door.b, seed = hstr(b.id + ':' + door.edge), R = rng(seed), h = b.h || 10;
    if (b.src === 'district') {
      if (b.style === 'house') return { kind: 'house', name: (100 + (seed % 900)) + ' ' + pick(R, STREETS) + ' Street', seed: seed, scene: 'house', floor: 0 };
      if (b.style === 'ware') return { kind: 'warehouse', name: 'Warehouse', seed: seed, scene: 'warehouse' };
      if (b.style === 'burnt' || b.gf === 'burnt') return { kind: 'abandoned', name: 'Abandoned building', seed: seed, scene: 'abandoned' };
      var front = 'nesw'.indexOf(b.front) === door.edge;
      if (front && b.gf === 'store') return shopDesc(R, DIST_SHOPS, seed);
      return { kind: 'apartments', name: (b.style === 'proj' || b.style === 'projC' || b.style === 'pg') ? pick(R, ['Housing Authority Building', 'Gardens Houses', 'Parkway Houses']) : (100 + (seed % 800)) + ' ' + pick(R, STREETS) + ' Ave Apartments', seed: seed, scene: 'lobby', poor: true, floors: Math.max(2, Math.min(14, Math.round(h / 3.1))) };
    }
    var r = R();
    if (h < 14) return r < 0.8 ? shopDesc(R, CITY_SHOPS, seed) : { kind: 'apartments', name: (10 + (seed % 400)) + ' ' + pick(R, STREETS) + ' Walk-up', seed: seed, scene: 'lobby', floors: Math.max(2, Math.round(h / 3.2)) };
    if (h < 60) return r < 0.45 ? shopDesc(R, CITY_SHOPS, seed) : { kind: 'apartments', name: (10 + (seed % 900)) + ' ' + pick(R, STREETS) + ' Apartments', seed: seed, scene: 'lobby', floors: Math.max(3, Math.round(h / 3.2)) };
    if (r < 0.25) return shopDesc(R, CITY_SHOPS, seed);
    if (r < 0.6) return { kind: 'office', name: pick(R, ['Ammu-Nation Tower', 'Zit Building', 'Bawsaq Plaza', 'Libertonian Trust', 'Goldberg Ligner & Shyster', 'Rockford Plaza', 'Banner Media']), seed: seed, scene: 'lobby', floors: Math.round(h / 3.8) };
    if (r < 0.78) return { kind: 'hotel', name: pick(R, ['The Majestic Hotel', 'Grand Liberty Hotel', 'Hotel Algonquin', 'The Rotterdam']), seed: seed, scene: 'lobby', floors: Math.round(h / 3.2) };
    return { kind: 'apartments', name: pick(R, ['The ', '']) + pick(R, ['Bellevue', 'Ansonia', 'Dakota', 'Westbury', 'Kensington', 'Parkview']) + ' Residences', seed: seed, scene: 'lobby', lux: true, floors: Math.round(h / 3.3) };
  }

  // ---------------- generators ----------------
  function night() { try { var s = N.sim(), m = s && (s.timeMinutes != null ? s.timeMinutes : s.time && s.time.minutes); if (m == null && window.__RR_TIME) m = window.__RR_TIME(); if (m == null) return false; m = ((m % 1440) + 1440) % 1440; return m < 6 * 60 || m > 20 * 60; } catch (e) { return false; } }
  function exitDoor(k, z0, label) { // the street door at the front wall (z = z0), x = 0
    k.box(-0.65, 0, z0, 0.65, 2.3, z0 + 0.05, [0.12, 0.12, 0.14]); k.box(-0.55, 0.1, z0 + 0.05, 0.55, 2.2, z0 + 0.07, [0.45, 0.55, 0.62], { glow: true });
    k.sign('EXIT', 0, 2.55, z0 + 0.05, 0.7, 0.22, [0, 0, 1], { bg: '#1a0000', fg: '#ff3030' });
    k.portal(0, z0 + 0.7, label || 'leave', 'out', 'out', 0, 1);
  }
  function storefront(k, x0, x1, z0, nt) { // big front windows either side of the door
    if (x0 < -1.2) k.win(x0 + 0.3, 0.6, z0 + 0.01, -1.0, 2.7, z0 + 0.04, nt); if (x1 > 1.2) k.win(1.0, 0.6, z0 + 0.01, x1 - 0.3, 2.7, z0 + 0.04, nt);
  }
  function counter(k, x0, z0, x1, z1, col, topC) { k.box(x0, 0, z0, x1, 1.0, z1, col, { solid: true }); k.box(x0 - 0.03, 1.0, z0 - 0.03, x1 + 0.03, 1.06, z1 + 0.03, topC || [0.85, 0.85, 0.82]); }
  function register(k, x, z) { k.box(x - 0.2, 1.06, z - 0.15, x + 0.2, 1.2, z + 0.15, [0.15, 0.15, 0.17]); k.box(x - 0.15, 1.2, z - 0.05, x + 0.15, 1.42, z + 0.0, [0.1, 0.1, 0.12]); k.box(x - 0.12, 1.24, z - 0.06, x + 0.12, 1.38, z - 0.05, [0.3, 0.8, 0.5], { glow: true }); }
  function cooler(k, x0, z0, x1, z1, face, R, drinks) { // glass-door fridge against a wall
    k.box(x0, 0, z0, x1, 2.2, z1, [0.85, 0.86, 0.88], { solid: true }); var alongX = x1 - x0 > z1 - z0, L = alongX ? x1 - x0 : z1 - z0, nd = Math.max(1, Math.round(L / 0.9));
    for (var d = 0; d < nd; d++) { var a = (alongX ? x0 : z0) + L * d / nd + 0.05, b = (alongX ? x0 : z0) + L * (d + 1) / nd - 0.05;
      for (var l = 0; l < 5; l++) { var y = 0.25 + l * 0.38; for (var p = a + 0.04; p < b - 0.08; p += 0.1) { var c = pick(R, drinks || BRIGHT);
        if (alongX) { if (face === 'n') k.box(p, y, z1 + 0.01, p + 0.07, y + 0.25, z1 + 0.06, c); else k.box(p, y, z0 - 0.06, p + 0.07, y + 0.25, z0 - 0.01, c); }
        else { if (face === 'e') k.box(x1 + 0.01, y, p, x1 + 0.06, y + 0.25, p + 0.07, c); else k.box(x0 - 0.06, y, p, x0 - 0.01, y + 0.25, p + 0.07, c); } } }
      if (alongX) k.box(a, 0.15, face === 'n' ? z1 + 0.07 : z0 - 0.08, b, 2.1, face === 'n' ? z1 + 0.08 : z0 - 0.07, [0.75, 0.88, 0.95], { glow: true }); }
  }
  function menuBoard(k, x, z, w, title, items, colors) { k.sign(title + '\n' + items.join('   '), x, 2.5, z, w, 0.8, [0, 0, -1], colors); }

  var GEN = {};
  GEN.shop = function (k, d, R) {
    var nt = night(), sub = d.sub, W = 7 + Math.floor(R() * 5), D = 10 + Math.floor(R() * 6), H = 3.4, x0 = -W / 2, x1 = W / 2, z0 = 0, z1 = D;
    var P = {
      bodega: { floor: [0.9, 0.9, 0.9], fm: 'check', wall: [0.93, 0.88, 0.7] }, pizza: { floor: [0.85, 0.3, 0.25], fm: 'check', wall: [0.95, 0.9, 0.8] }, chicken: { floor: [0.85, 0.75, 0.45], fm: 'tile', wall: [0.95, 0.82, 0.35] },
      burger: { floor: [0.7, 0.2, 0.18], fm: 'tile', wall: [0.95, 0.75, 0.3] }, clothes: { floor: [0.7, 0.55, 0.4], fm: 'wood', wall: [0.95, 0.95, 0.95] }, liquor: { floor: [0.6, 0.58, 0.55], fm: 'tile', wall: [0.75, 0.82, 0.7] },
      laundry: { floor: [0.85, 0.85, 0.9], fm: 'tile', wall: [0.65, 0.82, 0.92] }, barber: { floor: [0.95, 0.95, 0.95], fm: 'check', wall: [0.35, 0.35, 0.4] }, pharmacy: { floor: [0.95, 0.95, 0.95], fm: 'tile', wall: [0.97, 0.97, 0.97] },
      phone: { floor: [0.92, 0.92, 0.92], fm: 'tile', wall: [0.98, 0.98, 0.98] }, bar: { floor: [0.4, 0.26, 0.16], fm: 'wood', wall: [0.35, 0.18, 0.14] }, diner: { floor: [0.95, 0.95, 0.95], fm: 'check', wall: [0.85, 0.9, 0.92] },
      cafe: { floor: [0.6, 0.42, 0.28], fm: 'wood', wall: [0.9, 0.82, 0.7] }, gym: { floor: [0.25, 0.25, 0.27], fm: 'carpet', wall: [0.55, 0.55, 0.6] }
    }[sub] || { floor: [0.8, 0.8, 0.8], fm: 'tile', wall: [0.9, 0.9, 0.9] };
    if (sub === 'bar') k.light = 0.75;
    k.room(x0, z0, x1, z1, H, { floor: P.floor, fm: P.fm, wall: P.wall, wm: sub === 'bar' || sub === 'cafe' ? 'brick' : 'plain' });
    storefront(k, x0, x1, z0, nt); exitDoor(k, z0);
    for (var lz = 2; lz < D - 1; lz += 3) for (var lx = -W / 4; lx <= W / 4 + 0.01; lx += W / 2) k.lightPanel(lx, lz, H, 1.2, 0.5, sub === 'bar' ? [1, 0.7, 0.4] : null);
    var nameSign = function (bg, fg) { k.sign(d.name, 0, H - 0.45, z1 - 0.03, Math.min(W - 1, 5), 0.6, [0, 0, -1], { bg: bg, fg: fg }); };
    if (sub === 'bodega' || sub === 'liquor' || sub === 'pharmacy') {
      var cx = x1 - 1.0; counter(k, cx - 0.4, 1.4, cx + 0.4, 4.2, [0.55, 0.4, 0.3]); register(k, cx, 2.0);
      if (sub === 'liquor') k.box(cx - 0.45, 1.06, 1.4, cx - 0.41, H - 0.3, 4.2, [0.8, 0.9, 0.95], { glow: true });
      k.wallShelf(x1 - 0.35, 1.4, x1 - 0.05, 4.2, 2.2, [0.4, 0.4, 0.42], R, sub === 'liquor' ? [[0.5, 0.3, 0.1], [0.2, 0.4, 0.15], [0.8, 0.75, 0.6], [0.3, 0.1, 0.1]] : null, 6, 'w');
      if (sub === 'bodega') { k.box(cx - 0.3, 1.06, 3.6, cx + 0.15, 1.24, 3.95, [0.9, 0.5, 0.15]); k.box(cx - 0.2, 1.24, 3.85, cx + 0.05, 1.42, 4.0, [0.9, 0.5, 0.15]); /* the bodega cat */ k.sign('LOTTO', cx - 0.45, 1.6, 2.8, 0.6, 0.25, [-1, 0, 0], { bg: '#003399', fg: '#ffdd00' }); k.box(x0 + 0.1, 0, 1.2, x0 + 0.9, 1.6, 1.9, [0.2, 0.22, 0.25], { solid: true }); k.box(x0 + 0.9, 0.9, 1.35, x0 + 0.92, 1.3, 1.75, [0.3, 0.6, 0.8], { glow: true }); }
      var shelfItems = sub === 'liquor' ? [[0.5, 0.3, 0.1], [0.2, 0.4, 0.15], [0.8, 0.75, 0.6], [0.3, 0.1, 0.1], [0.6, 0.6, 0.65]] : sub === 'pharmacy' ? [[0.95, 0.95, 0.95], [0.3, 0.55, 0.9], [0.9, 0.3, 0.35], [0.4, 0.75, 0.5]] : null;
      var ax0 = x0 + 1.6, ax1 = x1 - 2.4, nA = Math.max(1, Math.floor((ax1 - ax0) / 1.9));
      for (var a = 0; a < nA; a++) { var sx = ax0 + (a + 0.5) * (ax1 - ax0) / nA; k.shelf(sx - 0.3, 5.0, sx + 0.3, D - 2.2, 1.7, [0.75, 0.75, 0.78], R, shelfItems, 4); }
      if (sub === 'pharmacy') { counter(k, x0 + 1, D - 1.3, x1 - 1, D - 0.8, [0.9, 0.9, 0.92]); k.sign('PHARMACY', 0, 2.6, D - 0.05, 3, 0.45, [0, 0, -1], { bg: '#ffffff', fg: '#cc0000' }); }
      else cooler(k, x0 + 0.3, D - 0.75, x1 - 0.3, D - 0.05, 's', R, null);
      k.wallShelf(x0 + 0.05, 2.6, x0 + 0.4, D - 1.2, 2.0, [0.7, 0.7, 0.72], R, shelfItems, 5, 'e');
      k.person(cx + 0.6, 2.8, pick(R, BRIGHT));
      if (sub !== 'pharmacy') nameSign('#1b3d8f', '#ffffff'); else nameSign('#cc0000', '#ffffff');
    } else if (sub === 'pizza' || sub === 'chicken' || sub === 'burger') {
      var br = { pizza: { bg: '#b71c1c', fg: '#fff3c4', menu: ['SLICE $3', 'PIE $18', 'CALZONE $9', 'SODA $2'] }, chicken: { bg: '#ffcc00', fg: '#c62828', menu: ['CLUCKIN LITTLE MEAL $4', 'BIG MEAL $7', 'WINGS $6'] }, burger: { bg: '#c62828', fg: '#ffd54f', menu: ['BLEEDER MEAL $5', 'MONEY SHOT $8', 'FRIES $2', 'COLA $2'] } }[sub];
      var cz = D - 3.2; counter(k, x0 + 0.8, cz, x1 - 0.8, cz + 0.7, sub === 'pizza' ? [0.6, 0.15, 0.12] : [0.85, 0.2, 0.15]);
      register(k, -1, cz + 0.3); register(k, 1, cz + 0.3);
      if (sub === 'pizza') { k.box(x0 + 1, 1.06, cz, -1.6, 1.5, cz + 0.6, [0.8, 0.9, 0.95], { glow: true }); for (var pz = 0; pz < 3; pz++) k.cyl(x0 + 1.5 + pz * 0.6, cz + 0.3, 0.25, 1.08, 1.12, [0.95, 0.75, 0.35]); k.box(x0 + 1.2, 0, D - 1.2, x0 + 3.2, 1.6, D - 0.1, [0.55, 0.55, 0.58], { solid: true }); k.box(x0 + 1.6, 0.6, D - 1.22, x0 + 2.8, 1.1, D - 1.2, [1, 0.45, 0.1], { glow: true }); }
      else { for (var fr = 0; fr < 3; fr++) { var fx = x0 + 1.2 + fr * 1.0; k.box(fx, 0, D - 1.0, fx + 0.8, 0.95, D - 0.2, [0.7, 0.7, 0.72], { solid: true }); k.box(fx + 0.1, 0.95, D - 0.9, fx + 0.7, 0.97, D - 0.3, [0.8, 0.6, 0.2], { glow: true }); } }
      menuBoard(k, 0, D - 0.04, Math.min(W - 1, 5.5), d.name.toUpperCase(), br.menu, { bg: br.bg, fg: br.fg });
      for (var t = 0; t < 4; t++) { var tx = (t % 2 ? 1 : -1) * (W / 4), tz = 2.2 + Math.floor(t / 2) * 2.4; if (tz > cz - 1) continue; k.table(tx, tz, 0.9, 0.8, 0.75, [0.9, 0.9, 0.85]); k.chair(tx - 0.7, tz, 'e', sub === 'pizza' ? [0.8, 0.15, 0.1] : [0.95, 0.75, 0.1]); k.chair(tx + 0.7, tz, 'w', sub === 'pizza' ? [0.8, 0.15, 0.1] : [0.95, 0.75, 0.1]); }
      k.box(x1 - 0.7, 0, 1.2, x1 - 0.1, 1.5, 2.0, [0.3, 0.3, 0.32], { solid: true }); k.box(x1 - 0.72, 1.0, 1.3, x1 - 0.7, 1.4, 1.9, [0.9, 0.2, 0.2], { glow: true });
      k.person(-1, cz + 1.1, sub === 'chicken' ? [0.95, 0.8, 0.1] : [0.8, 0.15, 0.1]);
    } else if (sub === 'clothes') {
      counter(k, x1 - 2.6, D - 2.4, x1 - 0.6, D - 1.8, [0.95, 0.95, 0.95], [0.3, 0.3, 0.32]); register(k, x1 - 1.6, D - 2.1);
      for (var rr = 0; rr < 4; rr++) { var rz = 2.2 + rr * 2.0; if (rz > D - 3) break; [-1, 1].forEach(function (sg) { var rx = sg * W / 4; k.box(rx - 0.9, 1.45, rz - 0.02, rx + 0.9, 1.5, rz + 0.02, [0.7, 0.7, 0.72]); k.box(rx - 0.9, 0, rz - 0.02, rx - 0.86, 1.5, rz + 0.02, [0.7, 0.7, 0.72]); k.box(rx + 0.86, 0, rz - 0.02, rx + 0.9, 1.5, rz + 0.02, [0.7, 0.7, 0.72]); for (var c = -0.8; c < 0.8; c += 0.12) k.box(rx + c, 0.7, rz - 0.22, rx + c + 0.05, 1.42, rz + 0.22, pick(R, BRIGHT)); k.cbox(rx - 0.9, 0, rz - 0.25, rx + 0.9, 1.5, rz + 0.25); }); }
      k.wallShelf(x0 + 0.05, 1.5, x0 + 0.5, D - 1.5, 2.2, [0.9, 0.9, 0.9], R, null, 5, 'e');
      k.person(x0 + 1.2, 1.0, pick(R, BRIGHT)); k.person(x1 - 1.2, 1.0, pick(R, BRIGHT));
      for (var fr2 = 0; fr2 < 2; fr2++) { var fx2 = x0 + 0.4 + fr2 * 1.3; k.part(fx2, D - 1.6, fx2, D, 2.3, [0.85, 0.85, 0.85]); k.box(fx2 + 0.05, 0.2, D - 1.62, fx2 + 1.25, 2.2, D - 1.58, [0.6, 0.1, 0.15]); }
      nameSign('#111111', '#ffffff');
    } else if (sub === 'laundry') {
      for (var wsh = x0 + 0.4; wsh < x1 - 0.8; wsh += 0.8) { k.box(wsh, 0, z1 - 0.75, wsh + 0.7, 0.95, z1 - 0.05, [0.95, 0.95, 0.95], { solid: true }); k.cyl(wsh + 0.35, z1 - 0.76, 0.2, 0.35, 0.75, [0.2, 0.25, 0.3], { n: 10 }); k.box(wsh, 0.95, z1 - 0.75, wsh + 0.7, 1.9, z1 - 0.05, [0.9, 0.9, 0.92], { solid: true }); }
      for (var w2 = 2.0; w2 < D - 2; w2 += 0.8) { k.box(x0 + 0.05, 0, w2, x0 + 0.75, 0.95, w2 + 0.7, [0.96, 0.96, 0.96], { solid: true }); k.box(x0 + 0.05, 0.95, w2, x0 + 0.75, 1.05, w2 + 0.7, [0.6, 0.6, 0.65]); k.box(x1 - 0.75, 0, w2, x1 - 0.05, 0.95, w2 + 0.7, [0.96, 0.96, 0.96], { solid: true }); }
      k.table(0, D / 2, 1.0, 3.0, 0.9, [0.85, 0.85, 0.85]); for (var ch = 1.5; ch < D / 2 - 1; ch += 0.6) k.chair(-0.9, ch, 'e', [0.9, 0.6, 0.1]);
      nameSign('#0d47a1', '#ffffff');
    } else if (sub === 'barber') {
      for (var bc = 0; bc < 3; bc++) { var bz = 2.5 + bc * 2.0; if (bz > D - 2) break; k.box(x1 - 0.06, 1.0, bz - 0.6, x1 - 0.03, 2.1, bz + 0.6, [0.8, 0.85, 0.9], { glow: true }); k.box(x1 - 0.5, 0, bz - 0.3, x1 - 0.06, 0.9, bz + 0.3, [0.9, 0.9, 0.9], { solid: true }); k.cyl(x1 - 1.4, bz, 0.18, 0, 0.5, [0.6, 0.6, 0.62]); k.box(x1 - 1.7, 0.5, bz - 0.3, x1 - 1.1, 0.65, bz + 0.3, [0.6, 0.05, 0.05]); k.box(x1 - 1.7, 0.65, bz - 0.3, x1 - 1.6, 1.3, bz + 0.3, [0.6, 0.05, 0.05]); }
      for (var wc2 = 1.5; wc2 < D - 1.5; wc2 += 0.7) k.chair(x0 + 0.4, wc2, 'w', [0.15, 0.15, 0.15]);
      k.box(x0 + 0.05, 1.6, 2.0, x0 + 0.08, 2.2, 3.2, [0.9, 0.9, 0.9], { glow: true }); nameSign('#111111', '#e53935');
    } else if (sub === 'phone') {
      for (var tb = 0; tb < 3; tb++) { var tz2 = 2.5 + tb * 2.3; if (tz2 > D - 2) break; k.box(-1.6, 0, tz2 - 0.5, 1.6, 0.85, tz2 + 0.5, [0.75, 0.6, 0.45], { solid: true, m: 'wood' }); for (var dv = -1.3; dv < 1.4; dv += 0.65) { k.box(dv, 0.85, tz2 - 0.1, dv + 0.08, 0.86, tz2 + 0.06, [0.05, 0.05, 0.05]); k.box(dv + 0.01, 0.861, tz2 - 0.09, dv + 0.07, 0.862, tz2 + 0.05, [0.3, 0.5, 0.9], { glow: true }); } }
      k.box(x0 + 0.5, 0.8, z1 - 0.06, x1 - 0.5, 2.8, z1 - 0.03, [0.85, 0.9, 0.98], { glow: true }); k.sign(d.name, 0, 1.8, z1 - 0.1, 3, 0.6, [0, 0, -1], { bg: '#ffffff', fg: '#222222' });
      k.person(1.8, 3.5, [0.1, 0.3, 0.7]);
    } else if (sub === 'bar') {
      var bx = x0 + 1.0; k.box(bx, 0, 1.8, bx + 0.7, 1.1, D - 1.5, [0.3, 0.17, 0.1], { solid: true, m: 'wood' }); k.box(bx - 0.05, 1.1, 1.75, bx + 0.75, 1.16, D - 1.45, [0.45, 0.28, 0.16], { m: 'wood' });
      k.wallShelf(x0 + 0.05, 2.0, x0 + 0.35, D - 1.7, 2.4, [0.25, 0.15, 0.1], R, [[0.5, 0.3, 0.1], [0.2, 0.45, 0.15], [0.85, 0.8, 0.6], [0.6, 0.6, 0.7]], 5, 'e');
      k.box(x0 + 0.04, 0.9, 2.0, x0 + 0.05, 2.6, D - 1.7, [1, 0.6, 0.25], { glow: true });
      for (var sz = 2.2; sz < D - 1.6; sz += 0.8) k.stool(bx + 1.1, sz, [0.5, 0.1, 0.08]);
      k.box(1.0, 0, D / 2 - 1.2, 2.2, 0.8, D / 2 + 1.2, [0.35, 0.2, 0.1], { solid: true, m: 'wood' }); k.box(1.05, 0.8, D / 2 - 1.15, 2.15, 0.82, D / 2 + 1.15, [0.1, 0.45, 0.2]);
      for (var bt = 0; bt < 2; bt++) { var bbz = 2.0 + bt * 2.4; k.sofa(x1 - 0.7, bbz - 0.8, x1 - 0.1, bbz + 0.8, [0.5, 0.08, 0.08], 'e'); k.table(x1 - 1.2, bbz, 0.7, 1.2, 0.75, [0.3, 0.18, 0.1]); }
      k.sign('BEER', x1 - 0.06, 2.4, D - 1.5, 1.0, 0.35, [-1, 0, 0], { bg: '#000000', fg: '#ff4081', font: 'italic bold ' }); nameSign('#1b0f08', '#ffb74d');
    } else if (sub === 'diner') {
      var dz = D - 2.6; k.box(x0 + 1.5, 0, dz, x1 - 1.5, 1.05, dz + 0.6, [0.75, 0.78, 0.8], { solid: true }); k.box(x0 + 1.45, 1.05, dz - 0.05, x1 - 1.45, 1.1, dz + 0.65, [0.9, 0.2, 0.2]);
      for (var ds = x0 + 1.8; ds < x1 - 1.6; ds += 0.75) k.stool(ds, dz - 0.5, [0.85, 0.1, 0.1]);
      for (var db = 0; db < 3; db++) { var dbz = 1.6 + db * 1.9; if (dbz > dz - 1.6) break; k.sofa(x0 + 0.05, dbz - 0.95, x0 + 1.5, dbz - 0.45, [0.85, 0.12, 0.12], 's'); k.sofa(x0 + 0.05, dbz + 0.45, x0 + 1.5, dbz + 0.95, [0.85, 0.12, 0.12], 'n'); k.table(x0 + 0.8, dbz, 1.2, 0.7, 0.75, [0.9, 0.9, 0.9], [0.7, 0.7, 0.72]); }
      k.box(x1 - 1.4, 1.1, dz, x1 - 0.8, 1.7, dz + 0.6, [0.85, 0.92, 0.95], { glow: true }); nameSign('#00838f', '#ffffff');
    } else if (sub === 'cafe') {
      counter(k, x0 + 0.8, D - 2.2, x1 - 0.8, D - 1.6, [0.35, 0.22, 0.14]); register(k, x1 - 1.3, D - 1.9); k.box(x0 + 1.2, 1.06, D - 2.1, x0 + 1.8, 1.5, D - 1.7, [0.7, 0.7, 0.72]);
      menuBoard(k, 0, D - 0.04, Math.min(W - 1, 4.5), d.name.toUpperCase(), ['LATTE $4', 'ESPRESSO $3', 'MUFFIN $3'], { bg: '#2e1b0e', fg: '#f5e6c8' });
      for (var ct = 0; ct < 4; ct++) { var ctx = (ct % 2 ? 1 : -1) * W / 4, ctz = 1.8 + Math.floor(ct / 2) * 2.2; if (ctz > D - 3.2) continue; k.cyl(ctx, ctz, 0.4, 0.72, 0.76, [0.5, 0.35, 0.22]); k.cyl(ctx, ctz, 0.05, 0, 0.72, [0.2, 0.2, 0.2], { solid: true }); k.chair(ctx - 0.6, ctz, 'e', [0.25, 0.2, 0.18]); k.chair(ctx + 0.6, ctz, 'w', [0.25, 0.2, 0.18]); }
      k.plant(x1 - 0.5, 1.0); k.person(0, D - 1.2, [0.15, 0.4, 0.25]);
    } else if (sub === 'gym') {
      k.box(x0 + 0.04, 0.4, 1.5, x0 + 0.06, 2.4, D - 1.5, [0.8, 0.85, 0.9], { glow: true });
      for (var tm = 0; tm < 3; tm++) { var tmz = 2.0 + tm * 1.5; if (tmz > D - 2) break; k.box(x1 - 2.0, 0, tmz - 0.35, x1 - 0.4, 0.2, tmz + 0.35, [0.15, 0.15, 0.15], { solid: true }); k.box(x1 - 0.6, 0.2, tmz - 0.35, x1 - 0.5, 1.3, tmz + 0.35, [0.3, 0.3, 0.32]); k.box(x1 - 0.7, 1.15, tmz - 0.3, x1 - 0.45, 1.35, tmz + 0.3, [0.2, 0.6, 0.9], { glow: true }); }
      for (var bn = 0; bn < 3; bn++) { var bnz = 2.0 + bn * 2.0; if (bnz > D - 2) break; k.box(-0.3, 0, bnz - 0.7, 0.3, 0.45, bnz + 0.7, [0.1, 0.1, 0.12], { solid: true }); k.box(-0.9, 1.15, bnz - 0.6, 0.9, 1.2, bnz - 0.55, [0.6, 0.6, 0.62]); k.cyl(-0.9, bnz - 0.575, 0.22, 1.05, 1.3, [0.12, 0.12, 0.12]); k.cyl(0.9, bnz - 0.575, 0.22, 1.05, 1.3, [0.12, 0.12, 0.12]); }
      k.box(x0 + 0.5, 0, D - 1.0, x0 + 3.5, 1.0, D - 0.6, [0.3, 0.3, 0.32], { solid: true }); for (var dbl = 0; dbl < 8; dbl++) k.box(x0 + 0.6 + dbl * 0.35, 1.0, D - 0.95, x0 + 0.85 + dbl * 0.35, 1.12, D - 0.65, [0.1, 0.1, 0.1]);
      nameSign('#212121', '#ff5722');
    }
    k.spawn = [0, 1.4];
  };

  function lobbyCommon(k, d, R, W, D, H, pal) {
    var nt = night(); k.room(-W / 2, 0, W / 2, D, H, { floor: pal.floor, fm: pal.fm, wall: pal.wall, wm: pal.wm });
    storefront(k, -W / 2, W / 2, 0, nt); exitDoor(k, 0);
    for (var lz = 2; lz < D; lz += 3) k.lightPanel(0, lz, H, 1.0, 1.0, [1, 0.95, 0.85]);
    k.sign(d.name, 0, H - 0.6, D - 0.03, Math.min(W - 1, 5), 0.6, [0, 0, -1], pal.sign);
  }
  function elevator(k, x, z, label, go, id) { k.box(x - 0.9, 0, z - 0.04, x + 0.9, 2.5, z, [0.6, 0.6, 0.62]); k.box(x - 0.6, 0, z - 0.06, x - 0.01, 2.2, z - 0.04, [0.78, 0.8, 0.82]); k.box(x + 0.01, 0, z - 0.06, x + 0.6, 2.2, z - 0.04, [0.78, 0.8, 0.82]); k.box(x + 0.7, 1.1, z - 0.07, x + 0.8, 1.3, z - 0.05, [1, 0.8, 0.3], { glow: true }); k.portal(x, z - 0.8, label, go, id, 0, -1); }
  GEN.lobby = function (k, d, R) {
    var kind = d.kind;
    if (kind === 'apartments') {
      var poor = d.poor, W = 8, D = 9, H = 3.4, pal = poor ? { floor: [0.55, 0.5, 0.42], fm: 'tile', wall: [0.72, 0.68, 0.55], sign: { bg: '#333', fg: '#ddd' } } : d.lux ? { floor: [0.92, 0.9, 0.86], fm: 'tile', wall: [0.85, 0.8, 0.7], sign: { bg: '#1a1a1a', fg: '#d4af37' } } : { floor: [0.8, 0.78, 0.74], fm: 'check', wall: [0.86, 0.84, 0.78], sign: { bg: '#2b2b2b', fg: '#ffffff' } };
      if (poor) k.light = 0.82;
      lobbyCommon(k, d, R, W, D, H, pal);
      for (var mb = 0; mb < 4; mb++) for (var mr = 0; mr < 6; mr++) k.box(-W / 2 + 0.04, 0.9 + mb * 0.25, 2 + mr * 0.25, -W / 2 + 0.1, 1.12 + mb * 0.25, 2.22 + mr * 0.25, [0.75, 0.7, 0.55]);
      elevator(k, 1.5, D, 'take the elevator', function () { floorPick(d); }, 'elev');
      for (var st = 0; st < 8; st++) k.box(-W / 2 + 0.2, st * 0.18, D - 3.4 + st * 0.3, -W / 2 + 1.4, (st + 1) * 0.18, D, poor ? [0.5, 0.48, 0.45] : [0.75, 0.7, 0.62], { solid: true });
      if (!poor) { k.plant(W / 2 - 0.6, 1.0); k.sofa(W / 2 - 1.0, 3, W / 2 - 0.2, 5, [0.3, 0.3, 0.35], 'e'); }
      else { k.box(W / 2 - 1.2, 0.0, 1.0, W / 2 - 0.5, 0.25, 1.4, [0.3, 0.25, 0.2]); k.sign('NO LOITERING', W / 2 - 0.04, 1.8, 3.5, 1.4, 0.3, [-1, 0, 0], { bg: '#fff', fg: '#b00' }); }
      if (d.lux) { k.box(-1.6, 0, 3.5, 0.4, 1.05, 4.2, [0.35, 0.22, 0.14], { solid: true, m: 'wood' }); k.person(-0.6, 4.6, [0.1, 0.1, 0.15]); }
    } else if (kind === 'office') {
      var W2 = 14, D2 = 12, H2 = 5;
      lobbyCommon(k, d, R, W2, D2, H2, { floor: [0.9, 0.9, 0.92], fm: 'tile', wall: [0.75, 0.76, 0.78], sign: { bg: '#0b1d3a', fg: '#ffffff' } });
      k.box(-2.5, 0, 4.0, 2.5, 1.1, 4.8, [0.2, 0.2, 0.22], { solid: true }); k.box(-2.5, 1.1, 4.0, 2.5, 1.15, 4.8, [0.85, 0.85, 0.85]); k.person(0, 5.3, [0.1, 0.1, 0.15]);
      for (var g = -2; g <= 2; g++) k.box(g * 1.2 - 0.08, 0, 6.5, g * 1.2 + 0.08, 1.0, 7.2, [0.5, 0.5, 0.52], { solid: true });
      [-4, 0, 4].forEach(function (ex) { elevator(k, ex, D2, 'take the elevator', function () { floorPick(d); }, 'elev' + ex); });
      k.plant(-W2 / 2 + 1, 1.2, 1.3); k.plant(W2 / 2 - 1, 1.2, 1.3);
    } else if (kind === 'hotel') {
      var W3 = 14, D3 = 13, H3 = 5.5;
      lobbyCommon(k, d, R, W3, D3, H3, { floor: [0.6, 0.12, 0.12], fm: 'carpet', wall: [0.85, 0.78, 0.62], sign: { bg: '#3b0d0d', fg: '#f3d27a' } });
      k.box(-0.9, H3 - 1.2, 5.5, 0.9, H3 - 0.6, 7.3, [1, 0.9, 0.6], { glow: true }); // chandelier
      k.box(W3 / 2 - 2.6, 0, 3.5, W3 / 2 - 1.8, 1.1, 8.5, [0.4, 0.25, 0.15], { solid: true, m: 'wood' }); k.person(W3 / 2 - 1.2, 6, [0.4, 0.1, 0.1]); k.sign('RECEPTION', W3 / 2 - 2.65, 1.6, 6, 1.8, 0.35, [-1, 0, 0], { bg: '#3b0d0d', fg: '#f3d27a' });
      k.sofa(-W3 / 2 + 0.4, 3, -W3 / 2 + 1.3, 6, [0.25, 0.3, 0.45], 'w'); k.table(-W3 / 2 + 2.2, 4.5, 0.8, 1.6, 0.45, [0.3, 0.2, 0.12]);
      [-2, 2].forEach(function (ex) { elevator(k, ex, D3, 'take the elevator', function () { floorPick(d); }, 'elev' + ex); });
      k.plant(-W3 / 2 + 1, D3 - 1, 1.3); k.plant(W3 / 2 - 1, D3 - 1, 1.3);
    }
    k.spawn = [0, 1.4];
  };
  // corridor on floor d.floor with numbered doors
  GEN.hall = function (k, d, R) {
    var L = 26, W = 3, H = 2.9, poor = d.poor, hotel = d.kind === 'hotel', office = d.kind === 'office';
    if (office) return GEN.office(k, d, R);
    var floorC = hotel ? [0.55, 0.15, 0.15] : poor ? [0.5, 0.45, 0.38] : d.lux ? [0.5, 0.45, 0.6] : [0.45, 0.4, 0.35];
    if (poor) k.light = 0.8;
    k.room(-W / 2, 0, W / 2, L, H, { floor: floorC, fm: poor ? 'tile' : 'carpet', wall: poor ? [0.75, 0.72, 0.6] : [0.88, 0.85, 0.78] });
    elevator(k, 0, 0.05, 'take the elevator', function () { floorPick(d); }, 'elev');
    // the elevator sits on the south wall here: fix its portal to face into the hall
    k.portals[k.portals.length - 1].z = 0.9; k.portals[k.portals.length - 1].nz = 1;
    k.sign('FLOOR ' + d.floor, 0, 2.55, 0.06, 1.2, 0.3, [0, 0, 1], { bg: '#222', fg: '#fff' });
    for (var lz = 2; lz < L; lz += 4) k.lightPanel(0, lz, H, 0.5, 0.5, poor && R() < 0.3 ? [0.4, 0.38, 0.3] : null);
    var letters = 'ABCDEFGH', n = 0;
    for (var i = 0; i < 4; i++) {
      var z = 4 + i * 5.5;
      ['w', 'e'].forEach(function (side) {
        var num = hotel ? (d.floor * 100 + n + 1) : (d.floor + letters[n]), lab = hotel ? 'Room ' + num : 'Apt ' + num, x = side === 'w' ? -W / 2 : W / 2, sub = { kind: d.kind, name: d.name, seed: d.seed, poor: poor, lux: d.lux, floor: d.floor, floors: d.floors, unit: String(num), scene: hotel ? 'hotelroom' : 'apt' };
        k.door(x, z, side, poor ? [0.45, 0.3, 0.2] : hotel ? [0.35, 0.22, 0.14] : [0.3, 0.32, 0.36], 'enter ' + lab, (function (s) { return function () { go(s, null); }; })(sub), 'u' + num);
        k.sign(String(num), x + (side === 'w' ? 0.06 : -0.06), 2.3, z, 0.35, 0.16, [side === 'w' ? 1 : -1, 0, 0], { bg: '#d4af37', fg: '#111' });
        n++;
      });
    }
    k.win(-0.8, 1.0, L - 0.04, 0.8, 2.3, L - 0.01, night());
    k.spawn = d.arrive ? null : [0, 1.5];
  };
  GEN.office = function (k, d, R) {
    var W = 20, D = 18, H = 3.2, nt = night();
    k.room(-W / 2, 0, W / 2, D, H, { floor: [0.45, 0.5, 0.58], fm: 'carpet', wall: [0.9, 0.9, 0.9], holes: { w: [{ a0: 1, a1: D - 1, y0: 0.9, y1: 2.8 }], e: [{ a0: 1, a1: D - 1, y0: 0.9, y1: 2.8 }], n: [{ a0: 1, a1: W - 1, y0: 0.9, y1: 2.8 }] } });
    k.win(-W / 2 - 0.05, 0.9, 1, -W / 2 - 0.02, 2.8, D - 1, nt); k.win(W / 2 + 0.02, 0.9, 1, W / 2 + 0.05, 2.8, D - 1, nt); k.win(-W / 2 + 1, 0.9, D + 0.02, W / 2 - 1, 2.8, D + 0.05, nt);
    elevator(k, 0, 0.05, 'take the elevator', function () { floorPick(d); }, 'elev'); k.portals[k.portals.length - 1].z = 0.9; k.portals[k.portals.length - 1].nz = 1;
    k.sign(d.name + '  FLOOR ' + d.floor, 0, 2.7, 0.06, 3, 0.3, [0, 0, 1], { bg: '#0b1d3a', fg: '#fff' });
    for (var lx = -6; lx <= 6; lx += 4) for (var lz = 3; lz < D; lz += 4) k.lightPanel(lx, lz, H, 1.2, 0.6);
    for (var cx = -7; cx <= 3; cx += 3.4) for (var cz = 3; cz <= 11; cz += 2.6) {
      k.part(cx - 1.5, cz + 1.0, cx + 1.5, cz + 1.0, 1.3, [0.55, 0.6, 0.65]); k.part(cx - 1.5, cz - 1.0, cx - 1.5, cz + 1.0, 1.3, [0.55, 0.6, 0.65]);
      [-0.75, 0.75].forEach(function (o) { k.box(cx + o - 0.6, 0.72, cz + 0.3, cx + o + 0.6, 0.76, cz + 0.95, [0.85, 0.82, 0.75]); k.cbox(cx + o - 0.6, 0, cz + 0.3, cx + o + 0.6, 0.76, cz + 0.95); k.box(cx + o - 0.25, 0.76, cz + 0.75, cx + o + 0.25, 1.1, cz + 0.8, [0.08, 0.08, 0.08]); k.box(cx + o - 0.22, 0.79, cz + 0.745, cx + o + 0.22, 1.07, cz + 0.75, pick(R, [[0.3, 0.5, 0.9], [0.9, 0.9, 0.95], [0.2, 0.6, 0.4]]), { glow: true }); k.chair(cx + o, cz, 'n', [0.15, 0.15, 0.18]); });
    }
    // glass meeting room
    var mx0 = 5.5, mx1 = 9.6, mz0 = 9, mz1 = 16.5; k.box(mx0 - 0.03, 0, mz0, mx0, 2.6, mz1 - 1.2, [0.7, 0.82, 0.9], { glow: true, solid: true }); k.box(mx0, 0, mz0 - 0.03, mx1, 2.6, mz0, [0.7, 0.82, 0.9], { glow: true, solid: true });
    k.table((mx0 + mx1) / 2, (mz0 + mz1) / 2, 1.4, 4, 0.75, [0.4, 0.26, 0.16]); for (var mc = 0; mc < 3; mc++) { k.chair(mx0 + 0.6, mz0 + 1.6 + mc * 1.3, 'w', [0.1, 0.1, 0.1]); k.chair(mx1 - 0.6, mz0 + 1.6 + mc * 1.3, 'e', [0.1, 0.1, 0.1]); }
    k.plant(-W / 2 + 0.8, 1.2, 1.2); k.plant(W / 2 - 0.8, 1.2, 1.2); k.box(6, 0, 2, 7, 1.0, 2.7, [0.85, 0.85, 0.85], { solid: true }); // printer
    k.spawn = [0, 1.6];
  };
  function aptRooms(k, d, R, hotel) {
    var lux = d.lux, poor = d.poor, nt = night(), W = hotel ? 5 : lux ? 11 : 8.5, D = hotel ? 8 : lux ? 12 : 10, H = 2.8, x0 = -W / 2, x1 = W / 2;
    var wallC = poor ? pick(R, [[0.78, 0.74, 0.6], [0.7, 0.72, 0.62], [0.8, 0.7, 0.6]]) : pick(R, [[0.92, 0.9, 0.85], [0.85, 0.88, 0.9], [0.9, 0.85, 0.78], [0.82, 0.86, 0.8]]);
    if (poor) k.light = 0.86;
    k.room(x0, 0, x1, D, H, { floor: lux ? [0.7, 0.55, 0.4] : poor ? [0.55, 0.45, 0.35] : [0.65, 0.5, 0.36], fm: hotel ? 'carpet' : 'wood', wall: wallC, holes: { n: [{ a0: 1.2, a1: W / 2 - 0.6, y0: 0.9, y1: 2.3 }, { a0: W / 2 + 0.6, a1: W - 1.2, y0: 0.9, y1: 2.3 }] } });
    k.win(x0 + 1.2, 0.9, D + 0.02, -0.6, 2.3, D + 0.05, nt); k.win(0.6, 0.9, D + 0.02, x1 - 1.2, 2.3, D + 0.05, nt);
    // the front door (back to the corridor)
    k.box(-0.55, 0, 0.0, 0.55, 2.1, 0.05, poor ? [0.45, 0.3, 0.2] : [0.3, 0.32, 0.36]); k.portal(0, 0.7, hotel ? 'go to the hallway' : 'go to the hallway', function () { go(Object.assign({}, d, { scene: 'hall', unit: null }), 'u' + d.unit); }, 'out', 0, 1);
    k.sign(hotel ? d.name : (lux ? 'Home' : 'Apt ' + d.unit), 0, 2.4, 0.06, 0.9, 0.22, [0, 0, 1], { bg: '#222', fg: '#eee' });
    k.lightPanel(0, D / 2, H, 0.6, 0.6, [1, 0.92, 0.75]);
    if (hotel) {
      k.part(x0, 2.6, x0 + 2.2, 2.6, H, wallC, [x0 + 1.2, x0 + 2.1]); k.part(x0 + 2.2, 0, x0 + 2.2, 2.6, H, wallC); bathroom(k, x0, 0.05, x0 + 2.2, 2.6, R);
      k.bed(x0 + 0.4, D - 3.8, x0 + 2.6, D - 1.6, pick(R, [[0.9, 0.85, 0.7], [0.6, 0.15, 0.15], [0.25, 0.3, 0.5]]), 'w');
      k.box(x0 + 0.05, 0, D - 4.4, x0 + 0.5, 0.55, D - 3.9, [0.4, 0.25, 0.15], { solid: true, m: 'wood' }); k.box(x0 + 0.1, 0.55, D - 4.3, x0 + 0.4, 0.95, D - 4.0, [1, 0.85, 0.6], { glow: true });
      k.box(x1 - 0.5, 0, D - 4.2, x1 - 0.05, 0.75, D - 1.8, [0.4, 0.25, 0.15], { solid: true, m: 'wood' }); k.tv(x1 - 0.06, D - 3.0, 'w', 1.0, nt); k.chair(x1 - 1.0, 4.0, 'e', [0.35, 0.3, 0.28]);
      return;
    }
    // living room front-right, kitchen front-left, bedroom + bath at the back
    var bz = D * 0.55; k.part(x0, bz, x1, bz, H, wallC, [0.2, 1.1]);
    var kx = x0 + 2.8; // kitchen strip along west wall
    k.box(x0 + 0.05, 0, 1.0, x0 + 0.7, 0.9, bz - 0.6, poor ? [0.85, 0.8, 0.7] : [0.95, 0.95, 0.95], { solid: true }); k.box(x0 + 0.03, 0.9, 1.0, x0 + 0.72, 0.95, bz - 0.6, poor ? [0.6, 0.5, 0.4] : [0.25, 0.25, 0.27]);
    k.box(x0 + 0.05, 1.5, 1.0, x0 + 0.4, 2.2, bz - 0.6, poor ? [0.8, 0.75, 0.65] : [0.95, 0.95, 0.95]);
    k.box(x0 + 0.15, 0.95, 2.0, x0 + 0.6, 0.97, 2.6, [0.12, 0.12, 0.12]); [2.15, 2.45].forEach(function (z) { k.cyl(x0 + 0.37, z, 0.09, 0.97, 0.98, [0.4, 0.4, 0.4], { n: 8 }); });
    k.box(x0 + 0.15, 0.9, 3.0, x0 + 0.6, 0.93, 3.5, [0.6, 0.62, 0.65]); // sink
    k.box(x0 + 0.05, 0, bz - 0.6, x0 + 0.8, 1.9, bz - 0.05, [0.85, 0.86, 0.88], { solid: true }); // fridge
    if (!poor || R() < 0.7) { k.table(kx, 2.6, 0.9, 1.2, 0.75, [0.55, 0.38, 0.22]); k.chair(kx - 0.7, 2.3, 'w', [0.4, 0.3, 0.2]); k.chair(kx + 0.7, 2.9, 'e', [0.4, 0.3, 0.2]); }
    var sofaC = pick(R, [[0.3, 0.35, 0.45], [0.5, 0.3, 0.2], [0.35, 0.35, 0.35], [0.25, 0.4, 0.3], [0.6, 0.55, 0.45]]);
    k.sofa(x1 - 0.95, 1.4, x1 - 0.05, 3.8, sofaC, 'e'); k.box(x1 - 2.2, 0, 2.1, x1 - 1.5, 0.42, 3.1, [0.45, 0.3, 0.2], { m: 'wood' });
    k.box(x1 - 3.2, 0.005, 1.0, x1 - 0.3, 0.01, 4.2, pick(R, BRIGHT));
    k.box(1.0, 0, 1.3, 1.6, 0.55, 3.8, [0.3, 0.25, 0.2], { solid: true }); k.tv(1.3, 2.55, 'e', 1.1, nt);
    if (!poor) k.plant(x1 - 0.5, bz - 0.6, 0.9); else { k.box(x1 - 1.4, 0, bz - 0.9, x1 - 0.9, 0.4, bz - 0.4, [0.55, 0.45, 0.3]); k.box(x1 - 0.8, 0, 0.5, x1 - 0.4, 0.3, 0.9, [0.4, 0.35, 0.3]); }
    // bedroom (east part of back) and bathroom (west part)
    var bw = x0 + 2.6; k.part(bw, bz, bw, D, H, wallC, [bz + 0.3, bz + 1.2]);
    bathroom(k, x0, bz, bw, D, R);
    var bedC = pick(R, [[0.25, 0.35, 0.6], [0.6, 0.2, 0.25], [0.85, 0.85, 0.8], [0.3, 0.5, 0.35]]);
    if (poor && R() < 0.4) k.box(x1 - 2.2, 0, D - 2.2, x1 - 0.2, 0.25, D - 0.2, [0.85, 0.82, 0.75], { solid: true }); else k.bed(x1 - 2.1, D - 2.4, x1 - 0.2, D - 0.1, bedC, 'n');
    k.box(bw + 0.1, 0, D - 0.6, bw + 1.2, 0.9, D - 0.1, [0.45, 0.3, 0.2], { solid: true, m: 'wood' }); k.box(bw + 0.4, 0.9, D - 0.4, bw + 0.6, 1.3, D - 0.2, [1, 0.88, 0.6], { glow: true });
    k.box(x1 - 0.6, 0, bz + 0.3, x1 - 0.05, 2.0, bz + 1.6, [0.5, 0.35, 0.22], { solid: true, m: 'wood' });
    if (lux) { k.box(-1.5, 0.004, bz + 1.0, 1.5, 0.008, D - 2.5, [0.85, 0.8, 0.7]); k.plant(bw + 0.5, bz + 0.5, 1); }
  }
  function bathroom(k, x0, z0, x1, z1, R) {
    k.box(x0 + 0.02, 0.003, z0 + 0.08, x1 - 0.08, 0.006, z1 - 0.02, [0.9, 0.92, 0.95]); // tiles
    k.box(x0 + 0.05, 0, z1 - 0.8, x0 + 1.7, 0.55, z1 - 0.05, [0.97, 0.97, 0.97], { solid: true }); k.box(x0 + 0.15, 0.4, z1 - 0.7, x0 + 1.6, 0.56, z1 - 0.15, [0.6, 0.75, 0.85]);
    k.box(x1 - 0.55, 0, z0 + 0.4, x1 - 0.15, 0.4, z0 + 0.8, [0.98, 0.98, 0.98], { solid: true }); k.box(x1 - 0.25, 0.4, z0 + 0.4, x1 - 0.12, 0.8, z0 + 0.8, [0.98, 0.98, 0.98]);
    k.box(x0 + 0.05, 0.75, z0 + 0.4, x0 + 0.5, 0.85, z0 + 0.9, [0.98, 0.98, 0.98]); k.box(x0 + 0.04, 1.2, z0 + 0.45, x0 + 0.06, 1.8, z0 + 0.85, [0.8, 0.85, 0.9], { glow: true });
  }
  GEN.apt = function (k, d, R) { aptRooms(k, d, R, false); k.spawn = [0, 1.4]; };
  GEN.hotelroom = function (k, d, R) { aptRooms(k, d, R, true); k.spawn = [0, 1.4]; };
  GEN.house = function (k, d, R) {
    var nt = night(), W = 9, D = 10, H = 2.8, x0 = -W / 2, x1 = W / 2, up = d.floor === 1;
    var wallC = pick(R, [[0.93, 0.9, 0.82], [0.85, 0.88, 0.82], [0.9, 0.86, 0.8], [0.86, 0.88, 0.92]]), fC = pick(R, [[0.7, 0.52, 0.35], [0.55, 0.4, 0.28], [0.78, 0.65, 0.48]]);
    k.room(x0, 0, x1, D, H, { floor: fC, fm: up ? 'carpet' : 'wood', wall: wallC, holes: { w: [{ a0: 2, a1: 4, y0: 0.9, y1: 2.2 }, { a0: 6, a1: 8, y0: 0.9, y1: 2.2 }], e: [{ a0: 2, a1: 4, y0: 0.9, y1: 2.2 }, { a0: 6, a1: 8, y0: 0.9, y1: 2.2 }] } });
    k.win(x0 - 0.05, 0.9, D - 4, x0 - 0.02, 2.2, D - 2, nt); k.win(x0 - 0.05, 0.9, D - 8, x0 - 0.02, 2.2, D - 6, nt); k.win(x1 + 0.02, 0.9, 2, x1 + 0.05, 2.2, 4, nt); k.win(x1 + 0.02, 0.9, 6, x1 + 0.05, 2.2, 8, nt);
    // stairs along the east wall at the back
    var sx0 = x1 - 1.1, sx1 = x1 - 0.05;
    if (!up) {
      exitDoor(k, 0, 'leave the house');
      for (var s = 0; s < 10; s++) k.box(sx0, s * 0.27, D - 4.6 + s * 0.42, sx1, (s + 1) * 0.27, D - 4.6 + (s + 1) * 0.42, [0.5, 0.35, 0.22], { m: 'wood' });
      k.cbox(sx0, 0, D - 4.6, sx1, 2.0, D); k.portal(sx0 - 0.5, D - 4.9, 'go upstairs', function () { go(Object.assign({}, d, { floor: 1 }), 'stairs'); }, 'stairs', -1, 0);
      // living room (front), kitchen + dining (back west)
      var sofaC = pick(R, [[0.35, 0.4, 0.5], [0.55, 0.35, 0.25], [0.4, 0.4, 0.38], [0.3, 0.45, 0.32]]);
      k.sofa(x1 - 2.8, 1.2, x1 - 1.6, 4.0, sofaC, 'e'); k.box(x1 - 4.0, 0, 2.0, x1 - 3.3, 0.42, 3.2, [0.45, 0.3, 0.2], { m: 'wood' }); k.box(x0 + 0.05, 0, 1.4, x0 + 0.55, 0.55, 3.8, [0.3, 0.22, 0.16], { solid: true, m: 'wood' }); k.tv(x0 + 0.06, 2.6, 'e', 1.3, nt);
      k.box(x1 - 4.8, 0.005, 1.0, x1 - 1.2, 0.01, 4.4, pick(R, BRIGHT)); k.plant(x0 + 0.5, 0.6, 0.9);
      k.part(x0, 5.4, x1 - 1.3, 5.4, H, wallC, [-1.0, 0.6]);
      k.box(x0 + 0.05, 0, 5.6, x0 + 0.7, 0.9, D - 0.05, [0.95, 0.95, 0.95], { solid: true }); k.box(x0 + 0.03, 0.9, 5.6, x0 + 0.72, 0.95, D - 0.05, [0.3, 0.28, 0.27]); k.box(x0 + 0.05, 0, D - 0.75, x0 + 1.4, 0.9, D - 0.05, [0.95, 0.95, 0.95], { solid: true }); k.box(x0 + 0.05, 1.5, 5.6, x0 + 0.4, 2.2, D - 0.05, [0.9, 0.9, 0.9]);
      k.box(x0 + 1.5, 0, D - 0.8, x0 + 2.3, 1.9, D - 0.05, [0.85, 0.86, 0.88], { solid: true }); k.box(x0 + 0.15, 0.95, 6.4, x0 + 0.6, 0.97, 7.0, [0.12, 0.12, 0.12]);
      k.table(-0.6, 7.4, 1.6, 1.0, 0.75, [0.5, 0.33, 0.2]); k.chair(-1.2, 6.6, 'n', [0.45, 0.3, 0.18]); k.chair(0.0, 6.6, 'n', [0.45, 0.3, 0.18]); k.chair(-1.2, 8.2, 's', [0.45, 0.3, 0.18]); k.chair(0.0, 8.2, 's', [0.45, 0.3, 0.18]);
      k.lightPanel(-0.6, 7.4, H, 0.5, 0.5, [1, 0.9, 0.7]); k.lightPanel(1, 2.6, H, 0.6, 0.6, [1, 0.92, 0.75]);
      k.spawn = [0, 1.4];
    } else {
      k.box(sx0, 0, D - 4.6, sx1, 0.05, D - 0.4, [0.5, 0.35, 0.22]); k.box(sx0 - 0.05, 0, D - 4.6, sx0, 1.0, D - 0.4, [0.9, 0.9, 0.9], { solid: true });
      k.portal(sx0 - 0.5, D - 0.9, 'go downstairs', function () { go(Object.assign({}, d, { floor: 0 }), 'stairs'); }, 'stairs', -1, 0);
      k.part(x0, 4.6, x1 - 1.3, 4.6, H, wallC, [-0.4, 0.5]); k.part(0, 0, 0, 4.6, H, wallC); k.part(0, 4.6, 0, D, H, wallC, [5.0, 5.9]);
      // master bedroom (front east), kid's room (front west), bathroom (back west), back east = landing
      var bedC = pick(R, [[0.25, 0.35, 0.6], [0.6, 0.2, 0.25], [0.85, 0.85, 0.8], [0.3, 0.5, 0.35]]);
      k.bed(1.2, 0.1, 3.2, 2.3, bedC, 's'); k.box(0.3, 0, 0.1, 1.0, 0.55, 0.6, [0.45, 0.3, 0.2], { solid: true, m: 'wood' }); k.box(x1 - 0.6, 0, 3.0, x1 - 0.05, 2.0, 4.4, [0.5, 0.35, 0.22], { solid: true, m: 'wood' });
      k.bed(x0 + 0.2, 0.2, x0 + 1.2, 2.2, pick(R, BRIGHT), 's'); k.box(-1.4, 0, 0.1, -0.2, 0.75, 0.7, [0.85, 0.85, 0.85], { solid: true }); k.chair(-0.8, 1.1, 's', pick(R, BRIGHT)); k.box(x0 + 0.06, 0.004, 2.6, -0.3, 0.008, 4.2, pick(R, BRIGHT));
      bathroom(k, x0, 4.6, 0, D, R);
      k.lightPanel(2, 2, H, 0.5, 0.5); k.lightPanel(-2.2, 2, H, 0.5, 0.5); k.lightPanel(2.2, 7, H, 0.5, 0.5);
      k.spawn = [sx0 - 0.6, D - 1.2];
    }
  };
  GEN.warehouse = function (k, d, R) {
    var W = 24, D = 30, H = 8; k.light = 0.85;
    k.room(-W / 2, 0, W / 2, D, H, { floor: [0.5, 0.5, 0.5], fm: 'plain', wall: [0.6, 0.58, 0.55], wm: 'brick' }); exitDoor(k, 0);
    for (var lz = 4; lz < D; lz += 6) k.lightPanel(0, lz, H, 3, 0.4);
    for (var r = 0; r < 3; r++) { var rx = -8 + r * 8; k.box(rx - 0.6, 0, 6, rx + 0.6, 5, D - 4, [0.25, 0.35, 0.6], { solid: true }); for (var l = 0; l < 4; l++) for (var p = 6.3; p < D - 4.5; p += 1.3) if (R() < 0.75) k.box(rx - 0.55, 0.2 + l * 1.2, p, rx + 0.55, 0.2 + l * 1.2 + 0.9, p + 1.1, R() < 0.5 ? [0.6, 0.45, 0.3] : [0.75, 0.6, 0.4]); }
    for (var c = 0; c < 10; c++) { var cx = -W / 2 + 1 + R() * (W - 2), cz = 2 + R() * 3; k.box(cx - 0.5, 0, cz - 0.5, cx + 0.5, 0.15, cz + 0.5, [0.6, 0.45, 0.28]); k.box(cx - 0.45, 0.15, cz - 0.45, cx + 0.45, 1.0, cz + 0.45, [0.72, 0.58, 0.38], { solid: true }); }
    k.box(W / 2 - 4, 0, 3, W / 2 - 2.6, 1.4, 5.2, [0.95, 0.7, 0.1], { solid: true }); k.box(W / 2 - 4, 1.4, 4.2, W / 2 - 2.6, 2.4, 5.2, [0.2, 0.2, 0.2]); k.box(W / 2 - 3.9, 0, 2.6, W / 2 - 2.7, 2.6, 2.7, [0.3, 0.3, 0.3]);
    k.spawn = [0, 1.5];
  };
  GEN.abandoned = function (k, d, R) {
    var W = 9, D = 11, H = 3.2; k.light = 0.55;
    k.room(-W / 2, 0, W / 2, D, H, { floor: [0.4, 0.36, 0.3], fm: 'plain', wall: [0.45, 0.42, 0.36], wm: 'brick' }); exitDoor(k, 0);
    k.win(-1.5, 0.9, D + 0.02, 1.5, 2.3, D + 0.05, night()); for (var b = 0; b < 4; b++) k.box(-1.6, 1.0 + b * 0.35, D - 0.08, 1.6, 1.12 + b * 0.35, D - 0.02, [0.35, 0.25, 0.15]);
    for (var i = 0; i < 26; i++) { var x = -W / 2 + 0.5 + R() * (W - 1), z = 1.5 + R() * (D - 2.5), s = 0.1 + R() * 0.4; k.box(x - s, 0, z - s * 0.7, x + s, s * (0.3 + R()), z + s * 0.7, pick(R, [[0.3, 0.28, 0.25], [0.45, 0.35, 0.22], [0.2, 0.2, 0.2], [0.5, 0.5, 0.48]])); }
    for (var g = 0; g < 5; g++) { var gz = 1 + R() * (D - 2); k.box(R() < 0.5 ? -W / 2 + 0.01 : W / 2 - 0.02, 0.6 + R(), gz, R() < 0.5 ? -W / 2 + 0.02 : W / 2 - 0.01, 1.4 + R(), gz + 1 + R() * 2, pick(R, BRIGHT)); }
    k.sofa(1.5, 5, 3.5, 5.9, [0.3, 0.25, 0.2], 'n'); k.box(-3, 0, 7, -1.2, 0.25, 8.8, [0.6, 0.55, 0.45]); k.box(-2, 0, 3, -1.2, 0.9, 3.5, [0.25, 0.25, 0.22], { solid: true });
    k.spawn = [0, 1.4];
  };

  // ---------------- floor picker (elevator) ----------------
  var picker = null;
  function floorPick(d) {
    var floors = Math.max(2, Math.min(d.kind === 'office' ? 60 : 40, d.floors || 5));
    if (!picker) { picker = document.createElement('div'); picker.id = 'rrnyc-floorpick'; picker.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:99999;background:rgba(15,15,20,0.94);color:#fff;font:15px Arial,sans-serif;padding:16px;border-radius:10px;max-width:420px;box-shadow:0 6px 30px #000a;text-align:center'; document.body.appendChild(picker); }
    var html = '<div style="font-weight:bold;margin-bottom:8px">' + d.name.replace(/</g, '') + '</div><div style="margin-bottom:10px;opacity:.8">Pick a floor (number keys + Enter, or click). Esc to cancel.</div><div style="display:flex;flex-wrap:wrap;gap:6px;justify-content:center">';
    html += '<button data-f="0" style="padding:6px 10px">Lobby</button>';
    for (var f = 2; f <= floors; f++) html += '<button data-f="' + f + '" style="padding:6px 10px;min-width:40px">' + f + '</button>';
    picker.innerHTML = html + '</div><div id="rrnyc-fp-typed" style="margin-top:8px;opacity:.8"></div>'; picker.style.display = 'block'; I.picking = { d: d, typed: '', max: floors };
    picker.querySelectorAll('button').forEach(function (b) { b.onclick = function (e) { e.stopPropagation(); choose(+b.getAttribute('data-f')); }; });
    try { if (document.exitPointerLock) document.exitPointerLock(); } catch (e) {}
  }
  function choose(f) {
    var p = I.picking; if (!p) return; I.picking = null; if (picker) picker.style.display = 'none';
    if (f == null || isNaN(f)) return;
    if (f === 0) go(Object.assign({}, p.d, { scene: 'lobby', floor: 0 }), 'elev');
    else go(Object.assign({}, p.d, { scene: 'hall', floor: Math.max(2, Math.min(p.max, f)) }), 'elev');
  }

  // ---------------- open / close a scene ----------------
  var root = null;
  function baseY() { return (N.X && N.X.ground || 0) + (IC.HEIGHT || 700); }
  function place(x, y, z) { try { var s = N.sim(); if (s && s.placePlayerFeet) s.placePlayerFeet(x, y, z); else window.__game.placePlayer(x, y, z); var p = s && s.player; if (p && p.velocity && p.velocity.set) p.velocity.set(0, 0, 0); } catch (e) { N.say('[interiors] place: ' + e.message); } }
  function face(x, z) { try { var s = N.sim(), p = s && s.player; if (p && p.rotation && typeof p.rotation.y === 'number') p.rotation.y = Math.atan2(x, z); } catch (e) {} }
  function clearScene() {
    var A = I.active; if (!A) return;
    try { if (A.group && A.group.parent) A.group.parent.remove(A.group); A.group.traverse(function (o) { if (o.geometry) o.geometry.dispose(); if (o.material && !isShared(o.material)) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } }); } catch (e) {}
    if (A.col) N.removeStatic(A.col);
    A.group = null; A.col = null;
  }
  function isShared(m) { for (var k in MATS) if (MATS[k] === m) return true; return false; }
  // build scene `spec` (descriptor + scene key) and put the player at portal `arrive` (or the default spawn)
  function go(spec, arrive) {
    var T = N.T(), sc = N.scene(); if (!T || !sc || !I.active) return;
    fade(function () {
      clearScene();
      var A = I.active, k = new Kit(A.ax, baseY(), A.az, A.fx, A.fz);
      var R = rng(spec.seed ^ hstr((spec.scene || '') + ':' + (spec.floor || 0) + ':' + (spec.unit || '')));
      try { (GEN[spec.scene] || GEN.shop)(k, spec, R); } catch (e) { N.say('[interiors] build ' + spec.scene + ': ' + e.message); }
      var grp = k.finish(T); sc.add(grp); A.group = grp; A.spec = spec;
      A.col = k.ci.length ? N.addStatic(new Float32Array(k.cv), new Uint32Array(k.ci), 'interior') : null;
      A.portals = k.portals.map(function (p) { var w = k.W(p.x, 0, p.z); return { x: w[0], z: w[2], y: w[1], label: p.label, go: p.go, id: p.id, ox: k.rx * p.nx + k.fx * p.nz, oz: k.rz * p.nx + k.fz * p.nz }; });
      var sp = null; if (arrive) A.portals.forEach(function (p) { if (p.id === arrive) sp = [p.x + p.ox * 0.9, p.z + p.oz * 0.9]; });
      if (!sp) { var s0 = k.spawn || [0, 1.4], w = k.W(s0[0], 0, s0[1]); sp = [w[0], w[2]]; }
      place(sp[0], baseY() + 0.15, sp[1]); A.y = baseY();
      I.shownName = spec.name + (spec.unit ? ', ' + (spec.kind === 'hotel' ? 'Room ' : 'Apt ') + spec.unit : spec.floor && spec.scene !== 'house' ? ', floor ' + spec.floor : '');
      toast(I.shownName);
    });
  }
  function enter(door) {
    var pos = N.pos(); if (!pos || pos.car) return;
    var desc = classify(door); I.entered++;
    I.active = { door: door, desc: desc, ax: door.x, az: door.z, fx: -door.nx, fz: -door.nz, back: { x: door.x + door.nx * 1.3, y: pos.y + 0.2, z: door.z + door.nz * 1.3 }, portals: [] };
    window.RRNYC_INTERIOR = true;
    try { var st = N.store(); st.interior = { x: I.active.back.x, y: I.active.back.y, z: I.active.back.z }; N.saveStore && N.saveStore(); } catch (e) {}
    go(desc, null);
  }
  function leave() {
    var A = I.active; if (!A) return;
    fade(function () {
      clearScene(); I.active = null; window.RRNYC_INTERIOR = false;
      try { var st = N.store(); delete st.interior; N.saveStore && N.saveStore(); } catch (e) {}
      place(A.back.x, A.back.y, A.back.z); face(A.door.nx, A.door.nz);
      try { if (N.LAYER && N.LAYER.request) N.LAYER.request(); } catch (e) {}
    });
  }
  I.leave = leave; I.enterAt = enter; I.classify = classify; I.go = go;

  // ---------------- UI: prompt, fade, toast ----------------
  var ui = null, fadeEl = null, toastEl = null;
  function el(id, css) { var e = document.getElementById(id); if (!e) { e = document.createElement('div'); e.id = id; e.style.cssText = css; document.body.appendChild(e); } return e; }
  function prompt(text) {
    ui = ui || el('rrnyc-int-prompt', 'position:fixed;left:50%;bottom:22%;transform:translateX(-50%);z-index:9999;background:rgba(0,0,0,0.72);color:#fff;font:bold 16px Arial,sans-serif;padding:8px 16px;border-radius:6px;pointer-events:none;display:none;text-shadow:0 1px 2px #000');
    if (!text) { ui.style.display = 'none'; return; } ui.textContent = text; ui.style.display = 'block';
  }
  function fade(fn) {
    fadeEl = fadeEl || el('rrnyc-int-fade', 'position:fixed;inset:0;background:#000;opacity:0;transition:opacity .18s;z-index:9998;pointer-events:none');
    fadeEl.style.opacity = '1'; setTimeout(function () { try { fn(); } catch (e) { N.say('[interiors] ' + e.message); } setTimeout(function () { fadeEl.style.opacity = '0'; }, 120); }, 190);
  }
  function toast(t) {
    toastEl = toastEl || el('rrnyc-int-toast', 'position:fixed;left:50%;top:14%;transform:translateX(-50%);z-index:9999;color:#fff;font:bold 22px Arial,sans-serif;text-shadow:0 2px 4px #000;pointer-events:none;transition:opacity .6s;opacity:0');
    toastEl.textContent = t; toastEl.style.opacity = '1'; clearTimeout(toastEl._t); toastEl._t = setTimeout(function () { toastEl.style.opacity = '0'; }, 2500);
  }

  // ---------------- finding a door next to the player ----------------
  function nearbyBuildings(pos, r) {
    var out = [];
    try { var L = N.LAYER; if (L && L.buildingsNearE && N.cityReady && N.cityReady()) out = out.concat(L.buildingsNearE(pos.x, pos.z, r)); } catch (e) {}
    try {
      var D = N.D; if (D && D.bmap && D.bmap.size) { var s = N.e2s(pos.x, pos.z);
        D.bmap.forEach(function (b) { if (b.x1 < s.x - r || b.x0 > s.x + r || b.z1 < s.z - r || b.z0 > s.z + r) return;
          var ring = [[b.x0, b.z0], [b.x1, b.z0], [b.x1, b.z1], [b.x0, b.z1]].map(function (p) { var e = N.s2e(p[0], p[1]); return [e.x, e.z]; });
          out.push({ id: b.id, ring: ring, h: b.h, base: b.y0, src: 'district', style: b.style, gf: b.gf, front: b.front }); }); }
    } catch (e) {}
    return out;
  }
  function findDoor(pos) {
    var reach = IC.REACH || 1.6, best = null, bs = nearbyBuildings(pos, 25);
    for (var bi = 0; bi < bs.length; bi++) {
      var b = bs[bi], R = b.ring, n = R.length; if (n < 3 || !(b.h > 2.5)) continue;
      if (b.base != null && (pos.y < b.base - 2.5 || pos.y > b.base + 4)) continue;
      if (inPoly(pos.x, pos.z, R)) continue;
      for (var i = 0; i < n; i++) {
        var a = R[i], c = R[(i + 1) % n], dx = c[0] - a[0], dz = c[1] - a[1], L = Math.hypot(dx, dz); if (L < 2.5) continue;
        var t = ((pos.x - a[0]) * dx + (pos.z - a[1]) * dz) / (L * L); if (t * L < 0.6 || (1 - t) * L < 0.6) continue;
        var px = a[0] + dx * t, pz = a[1] + dz * t, dd = Math.hypot(pos.x - px, pos.z - pz); if (dd > reach) continue;
        var nx = -dz / L, nz = dx / L; if ((pos.x - px) * nx + (pos.z - pz) * nz < 0) { nx = -nx; nz = -nz; }
        if (!best || dd < best.d) best = { d: dd, b: b, edge: i, x: px, z: pz, nx: nx, nz: nz };
      }
    }
    return best;
  }
  var lastLook = null, lookT = 0;
  function tick() {
    if (I.picking) { prompt(null); return; }
    var pos = N.pos(); if (!pos) { prompt(null); return; }
    var A = I.active;
    if (A) {
      // left the interior some other way (death, teleport, map warp): tidy up
      if (A.y && (Math.abs(pos.y - A.y) > 60 || Math.hypot(pos.x - A.ax, pos.z - A.az) > 400)) { clearScene(); I.active = null; window.RRNYC_INTERIOR = false; try { var st0 = N.store(); delete st0.interior; } catch (e) {} prompt(null); return; }
      if (A.y && pos.y < A.y - 8) { place(A.back.x, A.back.y, A.back.z); clearScene(); I.active = null; window.RRNYC_INTERIOR = false; return; } // fell out
      var best = null, bd = 1.3;
      (A.portals || []).forEach(function (p) { var d = Math.hypot(pos.x - p.x, pos.z - p.z); if (d < bd) { bd = d; best = p; } });
      I.cand = best ? { portal: best } : null; prompt(best ? 'Press E: ' + best.label : null); return;
    }
    // not inside: a save from inside an interior? put the player back on the street
    try { var st = N.store && N.store(); if (st && st.interior && pos.y > baseY() - 200) { var b = st.interior; delete st.interior; N.saveStore && N.saveStore(); window.RRNYC_INTERIOR = false; place(b.x, b.y, b.z); return; } } catch (e) {}
    if (pos.car || N.distToNyc(pos) > 30) { I.cand = null; prompt(null); return; }
    var now = Date.now(); if (now - lookT > 250) { lookT = now; lastLook = findDoor(pos); }
    I.cand = lastLook ? { door: lastLook } : null;
    var other = document.getElementById('rr6-prompt'); if (other && other.style.display !== 'none' && other.offsetParent !== null && other.textContent) { prompt(null); return; }
    if (lastLook) { prompt('Press E: go inside (' + classify(lastLook).name + ')'); } else prompt(null);
  }
  setInterval(function () { try { tick(); } catch (e) { if (!I._te) { I._te = 1; N.say('[interiors] tick: ' + e.message); } } }, 120);
  window.addEventListener('keydown', function (e) {
    var t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (I.picking) {
      if (e.code === 'Escape') { choose(null); } else if (/^Digit\d$|^Numpad\d$/.test(e.code)) { I.picking.typed += e.code.slice(-1); var tp = document.getElementById('rrnyc-fp-typed'); if (tp) tp.textContent = 'Floor ' + I.picking.typed; } else if (e.code === 'Backspace') { I.picking.typed = I.picking.typed.slice(0, -1); } else if (e.code === 'Enter' || e.code === 'NumpadEnter') { choose(I.picking.typed ? +I.picking.typed : null); } else return;
      e.preventDefault(); e.stopImmediatePropagation(); return;
    }
    if (e.code !== 'KeyE' || e.repeat || !I.cand) return;
    var c = I.cand; I.cand = null; e.preventDefault(); e.stopImmediatePropagation();
    if (c.door) enter(c.door);
    else if (c.portal) { if (c.portal.go === 'out') leave(); else if (typeof c.portal.go === 'function') c.portal.go(); }
  }, true);

  // ---------------- /nyc interiors ----------------
  I.status = function () { var D = N.D; return 'Interiors: ' + (I.active ? 'inside ' + (I.shownName || '') : 'outside') + ', entered ' + I.entered + ' times, district buildings ' + (D && D.bmap ? D.bmap.size : 0) + ', houses ' + (D && D.stats ? D.stats.houses || 0 : 0); };
  N.say('interiors ready');
})();
