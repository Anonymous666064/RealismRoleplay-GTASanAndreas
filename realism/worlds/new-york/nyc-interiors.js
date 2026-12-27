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
  function Kit(ax, ay, az, fx, fz) { this.ax = ax; this.ay = ay; this.az = az; this.fx = fx; this.fz = fz; this.rx = fz; this.rz = -fx; this.g = {}; this.cv = []; this.ci = []; this.signs = []; this.portals = []; this.people = []; this.light = 1; this.spawn = null; }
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
  // v9.1: shop staff are real San Andreas peds (spawned by the game's ped engine after the room is built);
  // the box figure is only drawn when the ped engine isn't there, and for clothing-store mannequins.
  Kit.prototype.person = function (x, z, col, face) {
    if (IC.REAL_STAFF !== false && window.__RR2 && window.__RR2.peds && window.__RR2.peds.spawnScripted) { this.people.push({ x: x, z: z, face: face == null ? Math.PI : face }); return; }
    this.mannequin(x, z, col);
  };
  Kit.prototype.mannequin = function (x, z, col) { // simple mannequin figure (not solid)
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
    applyLight(); return MATS;
  }
  // v9.0: interiors were far too bright (unlit full-colour materials). One dimmer, warm multiplier on every
  // interior material; lamps and screens stay a little brighter than the room. /nyc interiors light 0.3..1.2
  var LIGHT = (function () { var v = IC.LIGHT; try { var st = window.localStorage && localStorage.getItem('rrnyc.intLight'); if (st) v = +st; } catch (e) {} return v > 0.15 && v <= 1.5 ? v : 0.6; })();
  var SIGNMATS = [];
  function applyLight() {
    var L = LIGHT, gl = Math.min(1, L * 1.4), sg = Math.min(1, L * 1.3);
    if (MATS) Object.keys(MATS).forEach(function (k) { var m = MATS[k]; if (!m || !m.color) return; if (k === 'glow') m.color.setRGB(gl, gl * 0.97, gl * 0.9); else m.color.setRGB(L, L * 0.95, L * 0.86); });
    SIGNMATS.forEach(function (m) { if (m && m.color) m.color.setRGB(sg, sg, sg * 0.95); });
  }
  I.setLight = function (v) {
    if (v == null || v === '') return 'Interior brightness is ' + LIGHT.toFixed(2) + ' (default 0.60). Use /nyc interiors light 0.3 to 1.2.';
    var n = parseFloat(v); if (!(n >= 0.3 && n <= 1.2)) return 'Pick a brightness from 0.3 (dark) to 1.2 (bright).';
    LIGHT = n; try { localStorage.setItem('rrnyc.intLight', String(n)); } catch (e) {} applyLight(); return 'Interior brightness set to ' + n.toFixed(2) + '.';
  };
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
        var sm = new T.MeshBasicMaterial({ map: signTexture(T, s), fog: false, side: T.DoubleSide }); SIGNMATS.push(sm); if (SIGNMATS.length > 400) SIGNMATS.splice(0, SIGNMATS.length - 400); applyLight(); var mesh = new T.Mesh(geo, sm); mesh.frustumCulled = false; mesh.renderOrder = 3; grp.add(mesh);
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
    gym: { names: ['Iron Works Gym', 'Muscle Factory'] },
    hardware: { names: ['Hardware'] }, books: { names: ['Books & Records'] }, cleaners: { names: ['Cleaners'] }, florist: { names: ['Flowers'] }, nails: { names: ['Nail Salon'] },
    bagels: { names: ['Bagels'] }, bakery: { names: ['Coffee & Bakery'] }, optician: { names: ['Optician'] }, shoerepair: { names: ['Shoe Repair'] }, thai: { names: ['Thai Kitchen'] },
    deli: { names: ['Neighborhood Deli'] }, checkcash: { names: ['Check Cashing'] }, dollar: { names: ['99c Store'] }, closed: { names: ['For Rent'] }
  };
  // v8.9: what the sign outside says decides what the shop is inside
  var DIST_SIGN = [['bodega', 'Deli Grocery'], ['laundry', 'Laundromat'], ['barber', 'Barber'], ['chicken', 'Fried Chicken'], ['liquor', 'Liquors'], ['checkcash', 'Check Cashing'], ['dollar', '99c Store'], null];
  var SLOP_SIGN = [['bodega', 'Corner Market'], ['bakery', 'Coffee & Bakery'], ['books', 'Books & Records'], ['deli', 'Neighborhood Deli'], ['cleaners', 'Cleaners'], ['florist', 'Flowers'], ['hardware', 'Hardware'], ['pizza', 'Pizza'],
    ['nails', 'Nail Salon'], ['liquor', 'Wine & Liquors'], ['pharmacy', 'Pharmacy'], ['bagels', 'Bagels'], ['laundry', 'Laundromat'], ['deli', 'Deli & Grocery'], ['shoerepair', 'Shoe Repair'], ['thai', 'Thai Kitchen']];
  function signShop(m, seed) { return { kind: 'shop', sub: m[0], name: m[1], seed: seed, scene: 'shop' }; }
  function distSign(door, b, R, seed) { // the sign panel of the district storefront nearest the door
    if (!b.signs || !b.signs.length || !N.e2s) return null; var p = N.e2s(door.x, door.z), best = null, bd = 1e9;
    b.signs.forEach(function (g) { var dx = g[2] - g[0], dz = g[3] - g[1], L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((p.x - g[0]) * dx + (p.z - g[1]) * dz) / L2)), qx = g[0] + dx * t, qz = g[1] + dz * t, dd = Math.hypot(p.x - qx, p.z - qz); if (dd < bd) { bd = dd; best = g; } });
    if (!best || bd > 3) return null; seed = (seed ^ hstr(Math.round(best[0]) + ',' + Math.round(best[1]))) >>> 0; var m = DIST_SIGN[best[4]]; if (m) return signShop(m, seed);
    return R() < 0.5 ? signShop(['closed', 'For Rent'], seed) : shopDesc(R, DIST_SHOPS, seed);
  }
  function slopSign(door, b, seed) { // which painted shop on this wall the door is in front of
    var l = b.shops && b.shops[door.edge]; if (!l || !l.length) return null; var best = null, bd = 1e9;
    l.forEach(function (q) { var dd = Math.hypot(door.x - q.x, door.z - q.z); if (dd < bd) { bd = dd; best = q; } });
    if (!best || bd > best.half + 1.5) return null; var m = SLOP_SIGN[best.row % 16]; return signShop(m, hstr(b.id + ':' + door.edge + ':' + best.seed));
  }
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
      if (front && b.gf === 'store') return distSign(door, b, R, seed) || shopDesc(R, DIST_SHOPS, seed);
      return { kind: 'apartments', name: (b.style === 'proj' || b.style === 'projC' || b.style === 'pg') ? pick(R, ['Housing Authority Building', 'Gardens Houses', 'Parkway Houses']) : (100 + (seed % 800)) + ' ' + pick(R, STREETS) + ' Ave Apartments', seed: seed, scene: 'lobby', poor: true, floors: Math.max(2, Math.min(14, Math.round(h / 3.1))) };
    }
    var r = R();
    if (b.src === 'slop' && b.shops) { var ss = slopSign(door, b, seed); if (ss) return ss; }
    if (b.src === 'slop' && (b.shops || !b.sf)) r = 0.8 + R() * 0.2; // a wall with no shop painted on it opens into the building, not a shop
    if (h >= 60 && b.src === 'slop' && (b.shops || !b.sf)) r = 0.25 + R() * 0.75;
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
      k.mannequin(x0 + 1.2, 1.0, pick(R, BRIGHT)); k.mannequin(x1 - 1.2, 1.0, pick(R, BRIGHT)); k.person(x1 - 1.6, D - 1.4, [0.2, 0.3, 0.6]);
      for (var fr2 = 0; fr2 < 2; fr2++) { var fx2 = x0 + 0.4 + fr2 * 1.3; k.part(fx2, D - 1.6, fx2, D, 2.3, [0.85, 0.85, 0.85]); k.box(fx2 + 0.05, 0.2, D - 1.62, fx2 + 1.25, 2.2, D - 1.58, [0.6, 0.1, 0.15]); }
      nameSign('#111111', '#ffffff');
    } else if (sub === 'laundry') {
      for (var wsh = x0 + 0.4; wsh < x1 - 0.8; wsh += 0.8) { k.box(wsh, 0, z1 - 0.75, wsh + 0.7, 0.95, z1 - 0.05, [0.95, 0.95, 0.95], { solid: true }); k.cyl(wsh + 0.35, z1 - 0.76, 0.2, 0.35, 0.75, [0.2, 0.25, 0.3], { n: 10 }); k.box(wsh, 0.95, z1 - 0.75, wsh + 0.7, 1.9, z1 - 0.05, [0.9, 0.9, 0.92], { solid: true }); }
      for (var w2 = 2.0; w2 < D - 2; w2 += 0.8) { k.box(x0 + 0.05, 0, w2, x0 + 0.75, 0.95, w2 + 0.7, [0.96, 0.96, 0.96], { solid: true }); k.box(x0 + 0.05, 0.95, w2, x0 + 0.75, 1.05, w2 + 0.7, [0.6, 0.6, 0.65]); k.box(x1 - 0.75, 0, w2, x1 - 0.05, 0.95, w2 + 0.7, [0.96, 0.96, 0.96], { solid: true }); }
      k.table(0, D / 2, 1.0, 3.0, 0.9, [0.85, 0.85, 0.85]); for (var ch = 1.5; ch < D / 2 - 1; ch += 0.6) k.chair(-0.9, ch, 'e', [0.9, 0.6, 0.1]);
      k.person(0.9, D / 2 + 1.0, [0.3, 0.5, 0.8], -Math.PI / 2); nameSign('#0d47a1', '#ffffff');
    } else if (sub === 'barber') {
      for (var bc = 0; bc < 3; bc++) { var bz = 2.5 + bc * 2.0; if (bz > D - 2) break; k.box(x1 - 0.06, 1.0, bz - 0.6, x1 - 0.03, 2.1, bz + 0.6, [0.8, 0.85, 0.9], { glow: true }); k.box(x1 - 0.5, 0, bz - 0.3, x1 - 0.06, 0.9, bz + 0.3, [0.9, 0.9, 0.9], { solid: true }); k.cyl(x1 - 1.4, bz, 0.18, 0, 0.5, [0.6, 0.6, 0.62]); k.box(x1 - 1.7, 0.5, bz - 0.3, x1 - 1.1, 0.65, bz + 0.3, [0.6, 0.05, 0.05]); k.box(x1 - 1.7, 0.65, bz - 0.3, x1 - 1.6, 1.3, bz + 0.3, [0.6, 0.05, 0.05]); }
      for (var wc2 = 1.5; wc2 < D - 1.5; wc2 += 0.7) k.chair(x0 + 0.4, wc2, 'w', [0.15, 0.15, 0.15]);
      k.box(x0 + 0.05, 1.6, 2.0, x0 + 0.08, 2.2, 3.2, [0.9, 0.9, 0.9], { glow: true }); k.person(x1 - 1.1, 3.2, [0.9, 0.9, 0.9], Math.PI / 2); nameSign('#111111', '#e53935');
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
      k.sign('BEER', x1 - 0.06, 2.4, D - 1.5, 1.0, 0.35, [-1, 0, 0], { bg: '#000000', fg: '#ff4081', font: 'italic bold ' }); k.person(x0 + 0.68, D / 2, [0.1, 0.1, 0.1], Math.PI / 2); nameSign('#1b0f08', '#ffb74d');
    } else if (sub === 'diner') {
      var dz = D - 2.6; k.box(x0 + 1.5, 0, dz, x1 - 1.5, 1.05, dz + 0.6, [0.75, 0.78, 0.8], { solid: true }); k.box(x0 + 1.45, 1.05, dz - 0.05, x1 - 1.45, 1.1, dz + 0.65, [0.9, 0.2, 0.2]);
      for (var ds = x0 + 1.8; ds < x1 - 1.6; ds += 0.75) k.stool(ds, dz - 0.5, [0.85, 0.1, 0.1]);
      for (var db = 0; db < 3; db++) { var dbz = 1.6 + db * 1.9; if (dbz > dz - 1.6) break; k.sofa(x0 + 0.05, dbz - 0.95, x0 + 1.5, dbz - 0.45, [0.85, 0.12, 0.12], 's'); k.sofa(x0 + 0.05, dbz + 0.45, x0 + 1.5, dbz + 0.95, [0.85, 0.12, 0.12], 'n'); k.table(x0 + 0.8, dbz, 1.2, 0.7, 0.75, [0.9, 0.9, 0.9], [0.7, 0.7, 0.72]); }
      k.box(x1 - 1.4, 1.1, dz, x1 - 0.8, 1.7, dz + 0.6, [0.85, 0.92, 0.95], { glow: true }); k.person(0, dz + 1.1, [0.95, 0.95, 0.95]); nameSign('#00838f', '#ffffff');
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
      k.person(x0 + 2.0, D - 1.6, [0.9, 0.3, 0.1]); nameSign('#212121', '#ff5722');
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
  // ================= v8.9: furnished homes and shops that match their signs =================
  // ================= v8.9: furniture built in its own frame (u = across, v = toward the side it faces) =================
  var DIRS = { n: [0, 1, 1, 0], s: [0, -1, -1, 0], e: [1, 0, 0, -1], w: [-1, 0, 0, 1] }; // fx, fz, ux, uz
  var CHROME = [0.78, 0.8, 0.83], WHITE = [0.97, 0.97, 0.96], DARK = [0.1, 0.1, 0.11], STEEL = [0.74, 0.76, 0.78];
  function F(k, cx, cz, face) {
    var d = DIRS[face] || DIRS.n, fx = d[0], fz = d[1], ux = d[2], uz = d[3];
    function P(u, v) { return [cx + ux * u + fx * v, cz + uz * u + fz * v]; }
    return {
      P: P,
      box: function (u0, u1, v0, v1, y0, y1, col, o) { var a = P(u0, v0), b = P(u1, v1); k.box(Math.min(a[0], b[0]), y0, Math.min(a[1], b[1]), Math.max(a[0], b[0]), y1, Math.max(a[1], b[1]), col, o); },
      col: function (u0, u1, v0, v1, y0, y1) { var a = P(u0, v0), b = P(u1, v1); k.cbox(Math.min(a[0], b[0]), y0, Math.min(a[1], b[1]), Math.max(a[0], b[0]), y1, Math.max(a[1], b[1])); },
      cyl: function (u, v, r, y0, y1, col, o) { var a = P(u, v); k.cyl(a[0], a[1], r, y0, y1, col, o); },
      sign: function (text, u, y, v, w, h, o) { var a = P(u, v); k.sign(text, a[0], y, a[1], w, h, [fx, 0, fz], o); }
    };
  }
  // ---- bathroom ----
  function toilet(k, cx, cz, face) {
    var f = F(k, cx, cz, face), w = WHITE, s = [0.92, 0.92, 0.91];
    f.box(-0.2, 0.2, -0.37, -0.17, 0.42, 0.8, w); f.box(-0.21, 0.21, -0.38, -0.16, 0.8, 0.83, s); f.box(0.1, 0.16, -0.16, -0.14, 0.72, 0.75, CHROME);
    f.box(-0.15, 0.15, -0.3, 0.28, 0, 0.38, w, { noTop: true }); f.box(-0.11, 0.11, -0.08, 0.27, 0.28, 0.29, [0.6, 0.74, 0.84]);
    f.box(-0.19, -0.11, -0.16, 0.36, 0.38, 0.42, s); f.box(0.11, 0.19, -0.16, 0.36, 0.38, 0.42, s); f.box(-0.11, 0.11, -0.16, -0.08, 0.38, 0.42, s); f.box(-0.11, 0.11, 0.28, 0.36, 0.38, 0.42, s);
    f.box(-0.19, 0.19, -0.16, -0.13, 0.42, 0.86, s); // seat lid, up
    f.col(-0.2, 0.2, -0.38, 0.36, 0, 0.6);
  }
  function vanity(k, cx, cz, face, w, cab) {
    var f = F(k, cx, cz, face), hw = w / 2; cab = cab || [0.95, 0.95, 0.94];
    f.box(-hw, hw, -0.27, 0.25, 0.1, 0.82, cab); f.box(-hw + 0.03, hw - 0.03, -0.27, 0.2, 0, 0.1, sh(cab, 0.45));
    f.box(-0.006, 0.006, 0.25, 0.258, 0.14, 0.78, sh(cab, 0.65)); f.box(-0.09, -0.04, 0.25, 0.28, 0.66, 0.69, CHROME); f.box(0.04, 0.09, 0.25, 0.28, 0.66, 0.69, CHROME);
    f.box(-hw - 0.02, hw + 0.02, -0.29, 0.28, 0.82, 0.86, [0.88, 0.87, 0.84]);
    f.box(-0.22, 0.22, -0.1, 0.17, 0.861, 0.864, [0.66, 0.68, 0.72]);
    f.box(-0.02, 0.02, -0.25, -0.2, 0.86, 1.08, CHROME); f.box(-0.02, 0.02, -0.25, -0.1, 1.04, 1.08, CHROME); f.box(-0.13, -0.09, -0.25, -0.2, 0.86, 0.93, CHROME); f.box(0.09, 0.13, -0.25, -0.2, 0.86, 0.93, CHROME);
    f.box(-hw + 0.06, hw - 0.06, -0.3, -0.28, 1.15, 1.95, [0.72, 0.8, 0.86], { glow: true }); // mirror
    f.box(-hw + 0.03, hw - 0.03, -0.3, -0.285, 1.12, 1.15, [0.3, 0.3, 0.32]); f.box(-hw + 0.03, hw - 0.03, -0.3, -0.285, 1.95, 1.98, [0.3, 0.3, 0.32]);
    f.box(-hw * 0.6, hw * 0.6, -0.3, -0.22, 2.03, 2.09, [1, 0.95, 0.85], { glow: true });
    f.box(hw - 0.2, hw - 0.13, 0.02, 0.09, 0.86, 1.02, [0.35, 0.65, 0.6]); f.box(-hw + 0.1, -hw + 0.24, -0.2, -0.06, 0.86, 0.95, [0.9, 0.9, 0.92]);
    f.col(-hw, hw, -0.29, 0.28, 0, 0.86);
  }
  // a tub that fills the space x0..x1 / z0..z1; open = the long side you step in from, head = the end with the shower
  function tub(k, x0, z0, x1, z1, open, head, cc) {
    var t = 0.08, h = 0.56, tc = [0.86, 0.9, 0.94], o = { m: 'tile' }, mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    k.box(x0, 0, z0, x1, h, z0 + t, WHITE); k.box(x0, 0, z1 - t, x1, h, z1, WHITE); k.box(x0, 0, z0 + t, x0 + t, h, z1 - t, WHITE); k.box(x1 - t, 0, z0 + t, x1, h, z1 - t, WHITE);
    k.box(x0 + t, 0, z0 + t, x1 - t, 0.14, z1 - t, [0.84, 0.88, 0.92]); k.cbox(x0, 0, z0, x1, h, z1);
    if (open !== 'n') k.box(x0, h, z1 - 0.015, x1, 2.05, z1, tc, o); if (open !== 's') k.box(x0, h, z0, x1, 2.05, z0 + 0.015, tc, o);
    if (open !== 'e') k.box(x1 - 0.015, h, z0, x1, 2.05, z1, tc, o); if (open !== 'w') k.box(x0, h, z0, x0 + 0.015, 2.05, z1, tc, o);
    // shower head, valve and spout on the head wall
    if (head === 'w' || head === 'e') { var hx = head === 'w' ? x0 + 0.015 : x1 - 0.015, sx = head === 'w' ? 1 : -1;
      k.box(Math.min(hx, hx + sx * 0.04), 1.5, mz - 0.025, Math.max(hx, hx + sx * 0.04), 2.0, mz + 0.025, CHROME); k.box(Math.min(hx, hx + sx * 0.22), 1.9, mz - 0.08, Math.max(hx, hx + sx * 0.22), 1.97, mz + 0.08, CHROME);
      k.box(Math.min(hx, hx + sx * 0.07), 1.0, mz - 0.07, Math.max(hx, hx + sx * 0.07), 1.12, mz + 0.07, CHROME); k.box(Math.min(hx, hx + sx * 0.18), 0.42, mz - 0.03, Math.max(hx, hx + sx * 0.18), 0.48, mz + 0.03, CHROME);
    } else { var hz = head === 's' ? z0 + 0.015 : z1 - 0.015, sz = head === 's' ? 1 : -1;
      k.box(mx - 0.025, 1.5, Math.min(hz, hz + sz * 0.04), mx + 0.025, 2.0, Math.max(hz, hz + sz * 0.04), CHROME); k.box(mx - 0.08, 1.9, Math.min(hz, hz + sz * 0.22), mx + 0.08, 1.97, Math.max(hz, hz + sz * 0.22), CHROME);
      k.box(mx - 0.07, 1.0, Math.min(hz, hz + sz * 0.07), mx + 0.07, 1.12, Math.max(hz, hz + sz * 0.07), CHROME); k.box(mx - 0.03, 0.42, Math.min(hz, hz + sz * 0.18), mx + 0.03, 0.48, Math.max(hz, hz + sz * 0.18), CHROME); }
    // curtain rod and the curtain, bunched at the far end from the shower
    if (open === 'n' || open === 's') { var zz = open === 'n' ? z1 - 0.03 : z0 + 0.03, L = x1 - x0; k.box(x0, 1.98, zz - 0.015, x1, 2.01, zz + 0.015, CHROME);
      var a = head === 'w' ? x0 + L * 0.5 : x0, b = head === 'w' ? x1 : x1 - L * 0.5; k.box(a, 0.62, zz - 0.012, b, 1.97, zz + 0.012, cc);
    } else { var xx = open === 'e' ? x1 - 0.03 : x0 + 0.03, Lz = z1 - z0; k.box(xx - 0.015, 1.98, z0, xx + 0.015, 2.01, z1, CHROME);
      var c0 = head === 's' ? z0 + Lz * 0.5 : z0, c1 = head === 's' ? z1 : z1 - Lz * 0.5; k.box(xx - 0.012, 0.62, c0, xx + 0.012, 1.97, c1, cc); }
  }
  function towelBar(k, x, z, face, len, col) { var f = F(k, x, z, face), l = len / 2; f.box(-l, l, 0.05, 0.075, 1.25, 1.28, CHROME); f.box(-l, -l + 0.02, 0, 0.075, 1.24, 1.29, CHROME); f.box(l - 0.02, l, 0, 0.075, 1.24, 1.29, CHROME); f.box(-l + 0.06, l - 0.06, 0.035, 0.09, 0.72, 1.3, col); }
  function bathMat(k, x0, z0, x1, z1, col) { k.box(x0, 0.004, z0, x1, 0.02, z1, col, { m: 'carpet' }); }
  // ---- bedroom ----
  function bedP(k, cx, cz, face, w, len, duvet, frameC, accent) { // face = where the foot points; the head sits on the wall behind
    var f = F(k, cx, cz, face), hw = w / 2, hl = len / 2, fc = frameC || [0.4, 0.28, 0.18], wh = [0.97, 0.97, 0.95];
    f.box(-hw, hw, -hl, hl, 0.1, 0.34, fc, { m: 'wood' }); f.box(-hw, -hw + 0.07, hl - 0.07, hl, 0, 0.1, sh(fc, 0.7)); f.box(hw - 0.07, hw, hl - 0.07, hl, 0, 0.1, sh(fc, 0.7));
    f.box(-hw - 0.03, hw + 0.03, -hl - 0.08, -hl, 0, 1.15, sh(fc, 0.9), { m: 'wood' });
    if (accent) f.box(-hw + 0.06, hw - 0.06, -hl, -hl + 0.04, 0.5, 1.08, accent);
    f.box(-hw + 0.02, hw - 0.02, -hl + 0.02, hl - 0.02, 0.34, 0.58, wh);
    f.box(-hw - 0.03, hw + 0.03, -hl + 0.62, hl + 0.03, 0.58, 0.63, duvet);
    f.box(-hw - 0.03, -hw - 0.005, -hl + 0.62, hl + 0.03, 0.36, 0.58, duvet); f.box(hw + 0.005, hw + 0.03, -hl + 0.62, hl + 0.03, 0.36, 0.58, duvet); f.box(-hw - 0.03, hw + 0.03, hl + 0.005, hl + 0.03, 0.36, 0.58, duvet);
    f.box(-hw - 0.03, hw + 0.03, -hl + 0.62, -hl + 0.88, 0.63, 0.66, wh);
    f.box(-hw - 0.035, hw + 0.035, hl - 0.6, hl - 0.28, 0.63, 0.65, sh(duvet, 0.6));
    if (w > 1.25) { f.box(-hw + 0.1, -0.04, -hl + 0.08, -hl + 0.5, 0.58, 0.73, wh); f.box(0.04, hw - 0.1, -hl + 0.08, -hl + 0.5, 0.58, 0.73, wh); if (accent) { f.box(-hw + 0.25, -0.12, -hl + 0.45, -hl + 0.58, 0.6, 0.8, accent); f.box(0.12, hw - 0.25, -hl + 0.45, -hl + 0.58, 0.6, 0.8, accent); } }
    else f.box(-hw + 0.1, hw - 0.1, -hl + 0.08, -hl + 0.5, 0.58, 0.73, wh);
    f.col(-hw - 0.03, hw + 0.03, -hl - 0.08, hl + 0.03, 0, 0.62);
  }
  function nightstand(k, cx, cz, face, col, lamp) {
    var f = F(k, cx, cz, face); col = col || [0.42, 0.29, 0.18];
    f.box(-0.24, 0.24, -0.2, 0.2, 0.05, 0.58, col, { m: 'wood' }); f.box(-0.22, 0.22, -0.18, 0.18, 0, 0.05, sh(col, 0.5));
    f.box(-0.21, 0.21, 0.2, 0.205, 0.38, 0.39, sh(col, 0.55)); f.box(-0.03, 0.03, 0.2, 0.23, 0.46, 0.49, CHROME);
    if (lamp !== false) { f.cyl(-0.05, -0.04, 0.07, 0.58, 0.62, [0.3, 0.3, 0.32], { n: 8 }); f.box(-0.065, -0.035, -0.055, -0.025, 0.62, 0.84, [0.3, 0.3, 0.32]); f.box(-0.18, 0.08, -0.17, 0.09, 0.82, 1.02, [1, 0.9, 0.7], { glow: true }); }
    f.box(0.06, 0.2, 0.0, 0.14, 0.58, 0.61, [0.15, 0.15, 0.16]); // phone / book
    f.col(-0.24, 0.24, -0.2, 0.2, 0, 0.6);
  }
  function dresser(k, cx, cz, face, w, col, mirror) {
    var f = F(k, cx, cz, face), hw = w / 2, dc = sh(col, 0.6);
    f.box(-hw, hw, -0.25, 0.25, 0.07, 0.86, col, { m: 'wood' }); f.box(-hw + 0.03, hw - 0.03, -0.23, 0.22, 0, 0.07, sh(col, 0.45));
    for (var r = 0; r < 3; r++) { var y = 0.07 + (r + 1) * 0.26; if (r < 2) f.box(-hw + 0.02, hw - 0.02, 0.25, 0.255, y - 0.005, y + 0.005, dc); f.box(-hw * 0.5 - 0.05, -hw * 0.5 + 0.05, 0.25, 0.28, y - 0.15, y - 0.12, CHROME); f.box(hw * 0.5 - 0.05, hw * 0.5 + 0.05, 0.25, 0.28, y - 0.15, y - 0.12, CHROME); }
    f.box(-0.004, 0.004, 0.25, 0.255, 0.08, 0.85, dc);
    f.box(-hw + 0.1, -hw + 0.3, -0.1, 0.1, 0.86, 0.9, [0.7, 0.3, 0.3]); f.cyl(hw - 0.2, 0, 0.05, 0.86, 1.06, [0.8, 0.75, 0.6], { n: 6 });
    if (mirror) { f.box(-hw * 0.7, hw * 0.7, -0.27, -0.25, 0.98, 1.78, [0.72, 0.8, 0.86], { glow: true }); f.box(-hw * 0.7 - 0.04, hw * 0.7 + 0.04, -0.28, -0.26, 0.94, 1.82, col, { m: 'wood' }); }
    f.col(-hw, hw, -0.25, 0.25, 0, 0.88);
  }
  // a built-in closet 0.66 deep: rod with clothes, a shelf with boxes, shoes. doors: 'slide' (half open), 'swing' (open), 'none'
  function closet(k, cx, cz, face, w, R, o) {
    o = o || {}; var f = F(k, cx, cz, face), hw = w / 2, car = o.col || [0.95, 0.95, 0.93], inner = sh(car, 0.82), dc = o.door || [0.93, 0.92, 0.88];
    f.box(-hw, hw, -0.33, -0.31, 0, 2.3, inner); f.box(-hw, -hw + 0.04, -0.33, 0.33, 0, 2.3, car); f.box(hw - 0.04, hw, -0.33, 0.33, 0, 2.3, car); f.box(-hw, hw, -0.33, 0.33, 2.25, 2.3, car, { bottom: true });
    f.box(-hw + 0.04, hw - 0.04, -0.31, 0.3, 0, 0.04, inner);
    f.box(-hw + 0.04, hw - 0.04, -0.02, 0.02, 1.74, 1.77, CHROME); f.box(-hw + 0.04, hw - 0.04, -0.31, 0.3, 1.9, 1.93, car);
    var CL = [[0.15, 0.2, 0.35], [0.8, 0.8, 0.82], [0.55, 0.15, 0.15], [0.2, 0.2, 0.22], [0.75, 0.65, 0.45], [0.3, 0.45, 0.3], [0.9, 0.85, 0.7], [0.35, 0.5, 0.75], [0.6, 0.4, 0.55]];
    for (var u = -hw + 0.1; u < hw - 0.1; u += 0.045 + R() * 0.05) { var len = 0.55 + R() * 0.5, c = pick(R, CL); f.box(u, u + 0.03, -0.24, 0.24, 1.74 - len, 1.72, c); f.box(u + 0.01, u + 0.02, -0.01, 0.01, 1.72, 1.77, CHROME); }
    for (var b = -hw + 0.08; b < hw - 0.35; b += 0.4 + R() * 0.2) f.box(b, b + 0.32, -0.25, 0.15, 1.93, 2.12 + R() * 0.08, pick(R, [[0.7, 0.55, 0.35], [0.85, 0.85, 0.85], [0.3, 0.3, 0.35]]));
    for (var s = -hw + 0.1; s < hw - 0.3; s += 0.32) { var sc = pick(R, [[0.1, 0.1, 0.1], [0.45, 0.28, 0.15], [0.9, 0.9, 0.9], [0.7, 0.2, 0.2]]); f.box(s, s + 0.1, -0.05, 0.22, 0.04, 0.12, sc); f.box(s + 0.12, s + 0.22, -0.05, 0.22, 0.04, 0.12, sc); }
    if (o.safe) { f.box(hw - 0.5, hw - 0.1, -0.3, 0.05, 0.9, 1.2, [0.2, 0.2, 0.22]); f.box(hw - 0.35, hw - 0.2, 0.05, 0.06, 1.0, 1.08, [0.3, 0.8, 0.4], { glow: true }); }
    if (o.doors === 'slide') {
      f.box(-hw, hw, 0.3, 0.33, 2.22, 2.25, sh(car, 0.7));
      f.box(-hw + 0.04, 0.04, 0.31, 0.335, 0.02, 2.22, dc); f.box(-hw + 0.06, 0.06, 0.28, 0.305, 0.02, 2.22, sh(dc, 0.95));
      if (o.mirror) f.box(-hw + 0.1, -0.02, 0.335, 0.34, 0.1, 2.12, [0.72, 0.8, 0.86], { glow: true });
      f.box(-0.03, -0.01, 0.335, 0.36, 0.9, 1.2, CHROME);
    } else if (o.doors === 'swing') {
      f.box(-hw - 0.04, -hw, 0.33, 0.33 + w - 0.06, 0.02, 2.12, dc); f.box(-hw - 0.08, -hw + 0.04, 0.33 + w - 0.2, 0.33 + w - 0.15, 0.95, 1.0, CHROME);
      f.box(-hw - 0.05, hw + 0.05, 0.31, 0.36, 2.15, 2.22, [0.95, 0.95, 0.93]);
    }
    f.col(-hw, hw, -0.33, 0.33, 0, 2.3);
  }
  // ---- living / kitchen ----
  function sofaF(k, cx, cz, face, w, col, pillow) {
    var f = F(k, cx, cz, face), hw = w / 2, c2 = sh(col, 1.08), c3 = sh(col, 0.9);
    f.box(-hw, hw, -0.45, 0.45, 0.1, 0.42, col); f.box(-hw + 0.05, -hw + 0.1, 0.35, 0.4, 0, 0.1, DARK); f.box(hw - 0.1, hw - 0.05, 0.35, 0.4, 0, 0.1, DARK);
    var n = w > 1.9 ? 3 : 2, iw = (w - 0.36) / n;
    for (var i = 0; i < n; i++) { var a = -hw + 0.18 + i * iw; f.box(a + 0.01, a + iw - 0.01, -0.25, 0.45, 0.42, 0.56, c2); f.box(a + 0.02, a + iw - 0.02, -0.33, -0.14, 0.56, 0.88, c2); }
    f.box(-hw + 0.18, hw - 0.18, -0.45, -0.3, 0.42, 0.92, col); f.box(-hw, -hw + 0.18, -0.45, 0.45, 0.42, 0.68, c3); f.box(hw - 0.18, hw, -0.45, 0.45, 0.42, 0.68, c3);
    if (pillow) { f.box(-hw + 0.2, -hw + 0.6, -0.15, -0.05, 0.56, 0.9, pillow); f.box(hw - 0.6, hw - 0.2, -0.15, -0.05, 0.56, 0.9, pillow); }
    f.col(-hw, hw, -0.45, 0.45, 0, 0.6);
  }
  function armchair(k, cx, cz, face, col) { sofaF(k, cx, cz, face, 0.95, col); }
  function coffeeTable(k, x, z, w, d, col, R) { k.table(x, z, w, d, 0.42, col); k.box(x - 0.25, 0.42, z - 0.12, x + 0.05, 0.44, z + 0.1, pick(R, BRIGHT)); k.box(x + 0.15, 0.42, z - 0.05, x + 0.32, 0.44, z + 0.0, DARK); k.cyl(x + 0.1, z + 0.12, 0.12, 0.42, 0.48, [0.85, 0.85, 0.82], { n: 8 }); }
  function rug(k, x0, z0, x1, z1, col, border) { k.box(x0, 0.004, z0, x1, 0.012, z1, border || sh(col, 0.6), { m: 'carpet' }); k.box(x0 + 0.15, 0.012, z0 + 0.15, x1 - 0.15, 0.014, z1 - 0.15, col, { m: 'carpet' }); }
  function floorLamp(k, x, z) { k.cyl(x, z, 0.16, 0, 0.03, DARK, { n: 8 }); k.box(x - 0.015, 0.03, z - 0.015, x + 0.015, 1.45, z + 0.015, DARK); k.cyl(x, z, 0.2, 1.38, 1.65, [1, 0.92, 0.75], { glow: true, n: 8 }); }
  function tvStand(k, cx, cz, face, w, col, tw, nt) {
    var f = F(k, cx, cz, face), hw = w / 2, th = tw * 0.57;
    f.box(-hw, hw, -0.22, 0.22, 0.05, 0.52, col, { m: 'wood' }); f.box(-hw + 0.03, hw - 0.03, -0.2, 0.2, 0, 0.05, DARK); f.box(-0.005, 0.005, 0.22, 0.225, 0.08, 0.5, sh(col, 0.6));
    f.box(-0.25, 0.25, -0.05, 0.15, 0.08, 0.14, DARK); f.box(-0.12, 0.12, -0.05, 0.05, 0.52, 0.56, DARK);
    f.box(-tw / 2, tw / 2, -0.06, -0.02, 0.58, 0.58 + th, DARK); f.box(-tw / 2 + 0.03, tw / 2 - 0.03, -0.02, -0.012, 0.61, 0.55 + th, nt ? [0.25, 0.4, 0.75] : [0.12, 0.16, 0.22], { glow: true });
    f.box(-0.04, 0.04, -0.08, -0.04, 0.52, 0.62, DARK);
    f.box(hw - 0.22, hw - 0.06, -0.1, 0.1, 0.52, 0.85, DARK); f.box(-hw + 0.06, -hw + 0.22, -0.1, 0.1, 0.52, 0.85, DARK);
    f.col(-hw, hw, -0.22, 0.22, 0, 0.55);
  }
  function bookcase(k, cx, cz, face, w, h, col, R) {
    var f = F(k, cx, cz, face), hw = w / 2, n = Math.max(3, Math.round((h - 0.1) / 0.36));
    f.box(-hw, hw, -0.18, -0.16, 0, h, sh(col, 0.8), { m: 'wood' }); f.box(-hw, -hw + 0.03, -0.18, 0.15, 0, h, col, { m: 'wood' }); f.box(hw - 0.03, hw, -0.18, 0.15, 0, h, col, { m: 'wood' }); f.box(-hw, hw, -0.18, 0.15, h - 0.03, h, col, { m: 'wood' });
    for (var l = 0; l < n; l++) { var y = 0.05 + l * (h - 0.1) / n; f.box(-hw + 0.03, hw - 0.03, -0.16, 0.15, y, y + 0.025, col, { m: 'wood' }); if (l === n - 1 && h > 2.3) continue;
      for (var u = -hw + 0.05; u < hw - 0.08;) { var bw = 0.025 + R() * 0.045, bh = 0.2 + R() * 0.12; if (u + bw > hw - 0.04) break; if (R() < 0.06) { u += 0.12; continue; } f.box(u, u + bw, -0.14, 0.1 - R() * 0.04, y + 0.025, y + 0.025 + bh, pick(R, BOOKC)); u += bw + 0.003; } }
    f.col(-hw, hw, -0.18, 0.15, 0, h);
  }
  var BOOKC = [[0.55, 0.12, 0.12], [0.12, 0.25, 0.5], [0.15, 0.4, 0.22], [0.85, 0.8, 0.65], [0.1, 0.1, 0.1], [0.75, 0.55, 0.2], [0.4, 0.2, 0.45], [0.9, 0.9, 0.88], [0.2, 0.55, 0.6], [0.8, 0.35, 0.15]];
  function wallArt(k, x, z, face, w, h, y, R) {
    var f = F(k, x, z, face), fr = pick(R, [[0.1, 0.1, 0.1], [0.75, 0.6, 0.3], [0.95, 0.95, 0.95], [0.4, 0.26, 0.15]]), bg = pick(R, [[0.9, 0.88, 0.8], [0.2, 0.3, 0.45], [0.85, 0.55, 0.35], [0.3, 0.45, 0.35], [0.95, 0.95, 0.95]]);
    f.box(-w / 2, w / 2, 0, 0.03, y - h / 2, y + h / 2, fr); f.box(-w / 2 + 0.05, w / 2 - 0.05, 0.03, 0.034, y - h / 2 + 0.05, y + h / 2 - 0.05, bg);
    f.box(-w / 2 + 0.05 + R() * w * 0.3, w * 0.1 + R() * w * 0.2, 0.034, 0.037, y - h / 2 + 0.08, y + R() * h * 0.3, pick(R, BRIGHT)); f.box(-w * 0.1, w / 2 - 0.1, 0.034, 0.038, y - h * 0.1, y + h / 2 - 0.1, pick(R, BRIGHT));
  }
  // curtains either side of a window opening a0..a1 along a wall; axis 'x' (wall at z = c) or 'z' (wall at x = c); dir = toward the room
  function curtains(k, axis, a0, a1, c, dir, col, sheer) {
    var t0 = c + dir * 0.06, t1 = c + dir * 0.1, lo = Math.min(t0, t1), hi = Math.max(t0, t1), r0 = c + dir * 0.11, r1 = c + dir * 0.13, rl = Math.min(r0, r1), rh = Math.max(r0, r1);
    if (axis === 'x') { k.box(a0 - 0.3, 0.15, lo, a0 + 0.08, 2.45, hi, col); k.box(a1 - 0.08, 0.15, lo, a1 + 0.3, 2.45, hi, col); k.box(a0 - 0.35, 2.45, rl, a1 + 0.35, 2.48, rh, DARK); if (sheer) k.box(a0 + 0.08, 0.6, Math.min(c + dir * 0.03, c + dir * 0.04), a1 - 0.08, 2.4, Math.max(c + dir * 0.03, c + dir * 0.04), [0.95, 0.95, 0.92], { glow: true }); }
    else { k.box(lo, 0.15, a0 - 0.3, hi, 2.45, a0 + 0.08, col); k.box(lo, 0.15, a1 - 0.08, hi, 2.45, a1 + 0.3, col); k.box(rl, 2.45, a0 - 0.35, rh, 2.48, a1 + 0.35, DARK); }
  }
  function deskSet(k, cx, cz, face, w, col, R, nt) {
    var f = F(k, cx, cz, face), hw = w / 2;
    f.box(-hw, hw, -0.3, 0.3, 0.72, 0.76, col, { m: 'wood' }); f.box(-hw, -hw + 0.04, -0.3, 0.3, 0, 0.72, sh(col, 0.85)); f.box(hw - 0.4, hw, -0.3, 0.3, 0, 0.72, sh(col, 0.85));
    f.box(hw - 0.38, hw - 0.02, 0.3, 0.305, 0.25, 0.26, sh(col, 0.5)); f.box(hw - 0.38, hw - 0.02, 0.3, 0.305, 0.5, 0.51, sh(col, 0.5));
    if (R() < 0.5) { f.box(-0.25, 0.25, -0.2, 0.15, 0.76, 0.775, [0.6, 0.62, 0.66]); f.box(-0.25, 0.25, -0.22, -0.2, 0.775, 1.07, [0.6, 0.62, 0.66]); f.box(-0.23, 0.23, -0.2, -0.195, 0.79, 1.05, nt ? [0.35, 0.5, 0.85] : [0.2, 0.25, 0.35], { glow: true }); }
    else { f.box(-0.3, 0.3, -0.27, -0.24, 0.85, 1.2, DARK); f.box(-0.28, 0.28, -0.24, -0.235, 0.87, 1.18, [0.3, 0.45, 0.75], { glow: true }); f.box(-0.04, 0.04, -0.27, -0.22, 0.76, 0.86, DARK); f.box(-0.22, 0.22, -0.05, 0.1, 0.76, 0.78, [0.85, 0.85, 0.85]); }
    f.box(-hw + 0.08, -hw + 0.12, -0.2, -0.16, 0.76, 1.15, DARK); f.box(-hw + 0.05, -hw + 0.25, -0.22, 0.0, 1.1, 1.2, [1, 0.92, 0.7], { glow: true });
    f.col(-hw, hw, -0.3, 0.3, 0, 0.76);
    // office chair in front
    var c = f.P(0, 0.65); k.cyl(c[0], c[1], 0.28, 0.02, 0.06, DARK, { n: 5 }); k.box(c[0] - 0.025, 0.06, c[1] - 0.025, c[0] + 0.025, 0.42, c[1] + 0.025, CHROME);
    var g = F(k, c[0], c[1], face === 'n' ? 's' : face === 's' ? 'n' : face === 'e' ? 'w' : 'e'); g.box(-0.24, 0.24, -0.22, 0.24, 0.42, 0.5, [0.12, 0.12, 0.14]); g.box(-0.22, 0.22, -0.26, -0.2, 0.55, 1.0, [0.12, 0.12, 0.14]);
  }
  function dining(k, x, z, w, d, col, chairC, along) { // table with chairs on the long sides (along 'x' or 'z')
    k.table(x, z, along === 'x' ? w : d, along === 'x' ? d : w, 0.76, col); var n = Math.max(1, Math.floor(w / 0.65));
    for (var i = 0; i < n; i++) { var o = -w / 2 + w * (i + 0.5) / n; if (along === 'x') { k.chair(x + o, z - d / 2 - 0.35, 'n', chairC); k.chair(x + o, z + d / 2 + 0.35, 's', chairC); } else { k.chair(x - d / 2 - 0.35, z + o, 'e', chairC); k.chair(x + d / 2 + 0.35, z + o, 'w', chairC); } }
    k.cyl(x, z, 0.12, 0.76, 0.86, [0.85, 0.85, 0.8], { n: 8 }); k.box(x - 0.05, 0.86, z - 0.05, x + 0.05, 1.05, z + 0.05, [0.25, 0.55, 0.3]);
  }
  // kitchen counters along one wall: plan = [['fridge',w],['base',w],['stove',w],['sink',w],['dish',w]]; 'base' with w 0 fills the rest
  function kitchenRun(k, cx, cz, face, len, plan, o) {
    o = o || {}; var f = F(k, cx, cz, face), cab = o.cab || [0.95, 0.95, 0.94], top = o.top || [0.25, 0.25, 0.27], steel = o.steel || STEEL, hl = len / 2;
    var fixed = 0, fill = 0; plan.forEach(function (p) { if (p[1]) fixed += p[1]; else fill++; }); var fw = fill ? Math.max(0.3, (len - fixed) / fill) : 0;
    var u = -hl;
    plan.forEach(function (p) {
      var w = p[1] || fw, u0 = u, u1 = Math.min(hl, u + w); u = u1; if (u1 - u0 < 0.1) return;
      var t = p[0];
      if (t === 'fridge') {
        f.box(u0 + 0.02, u1 - 0.02, -0.3, 0.36, 0, 1.86, steel); f.box(u0 + 0.03, u1 - 0.03, 0.36, 0.365, 1.19, 1.21, DARK); f.box(u0 + 0.03, u1 - 0.03, 0.36, 0.365, 0.02, 0.06, DARK);
        f.box(u1 - 0.12, u1 - 0.09, 0.365, 0.4, 0.55, 1.1, CHROME); f.box(u1 - 0.12, u1 - 0.09, 0.365, 0.4, 1.3, 1.7, CHROME); f.box(u0 + 0.15, u0 + 0.25, 0.365, 0.37, 1.4, 1.5, pick(Math.random, BRIGHT));
        f.box(u0, u1, -0.3, 0.05, 1.95, 2.2, cab); f.col(u0, u1, -0.3, 0.36, 0, 1.86); return;
      }
      if (t === 'stove') {
        f.box(u0, u1, -0.3, 0.3, 0, 0.9, steel); f.box(u0 + 0.06, u1 - 0.06, 0.3, 0.305, 0.18, 0.62, [0.06, 0.06, 0.07]); f.box(u0 + 0.1, u1 - 0.1, 0.305, 0.34, 0.68, 0.71, CHROME);
        for (var q = 0; q < 4; q++) { var qu = u0 + (u1 - u0) * (q + 0.5) / 4; f.box(qu - 0.025, qu + 0.025, 0.3, 0.33, 0.78, 0.83, DARK); }
        f.box(u0, u1, -0.3, 0.3, 0.9, 0.93, [0.08, 0.08, 0.09]); var mu = (u0 + u1) / 2;
        [[-0.17, -0.12], [0.17, -0.12], [-0.17, 0.12], [0.17, 0.12]].forEach(function (b) { f.cyl(mu + b[0], b[1], 0.08, 0.93, 0.94, [0.3, 0.3, 0.3], { n: 8 }); });
        f.cyl(mu + 0.17, 0.12, 0.11, 0.94, 1.1, [0.55, 0.55, 0.58], { n: 8 }); f.box(mu - 0.32, mu - 0.02, -0.25, 0.02, 0.94, 0.98, DARK);
        f.box(u0 - 0.02, u1 + 0.02, -0.3, 0.22, 1.6, 1.74, steel); f.box(mu - 0.16, mu + 0.16, -0.3, -0.06, 1.74, 2.4, steel); f.box(u0 + 0.05, u1 - 0.05, 0.0, 0.2, 1.595, 1.6, [1, 0.95, 0.8], { glow: true });
        f.col(u0, u1, -0.3, 0.3, 0, 0.93); return;
      }
      // base cabinet (also under the sink and the dishwasher)
      if (t === 'dish') { f.box(u0, u1, -0.3, 0.28, 0.08, 0.88, steel); f.box(u0 + 0.05, u1 - 0.05, 0.28, 0.31, 0.78, 0.81, CHROME); }
      else { f.box(u0, u1, -0.3, 0.28, 0.1, 0.88, cab); f.box(u0, u1, -0.3, 0.22, 0, 0.1, DARK); for (var g = u0 + 0.6; g < u1 - 0.1; g += 0.6) f.box(g - 0.004, g + 0.004, 0.28, 0.285, 0.14, 0.84, sh(cab, 0.7)); for (var h = u0 + 0.3; h < u1; h += 0.6) f.box(h - 0.06, h + 0.06, 0.28, 0.3, 0.74, 0.76, CHROME); }
      f.box(u0, u1, -0.3, 0.32, 0.88, 0.92, top);
      if (t === 'sink') { var su = (u0 + u1) / 2; f.box(su - 0.3, su + 0.3, -0.14, 0.2, 0.921, 0.924, [0.6, 0.62, 0.66]); f.box(su - 0.02, su + 0.02, -0.26, -0.22, 0.92, 1.2, CHROME); f.box(su - 0.02, su + 0.02, -0.26, -0.08, 1.16, 1.2, CHROME); f.box(su + 0.36, su + 0.42, -0.2, -0.12, 0.92, 1.08, [0.3, 0.6, 0.85]); }
      else if (t === 'base' && w > 0.7 && o.micro !== false && !o._m) { o._m = 1; f.box(u0 + 0.1, u0 + 0.6, -0.28, 0.08, 0.92, 1.22, DARK); f.box(u0 + 0.13, u0 + 0.45, 0.08, 0.085, 0.96, 1.18, [0.15, 0.17, 0.2], { glow: true }); }
      else if (t === 'base' && w > 0.5) { f.box(u0 + 0.1, u0 + 0.45, -0.2, 0.1, 0.92, 0.94, [0.6, 0.45, 0.28]); f.cyl(u1 - 0.2, -0.15, 0.08, 0.92, 1.15, pick(Math.random, [[0.8, 0.2, 0.2], [0.2, 0.2, 0.22], [0.85, 0.85, 0.85]]), { n: 8 }); }
      if (t !== 'sink' || !o.window) { f.box(u0, u1, -0.3, 0.05, 1.45, 2.2, cab); for (var g2 = u0 + 0.5; g2 < u1 - 0.1; g2 += 0.5) f.box(g2 - 0.004, g2 + 0.004, 0.05, 0.055, 1.48, 2.17, sh(cab, 0.7)); f.box(u0 + 0.03, u1 - 0.03, -0.05, 0.0, 1.44, 1.45, [1, 0.95, 0.8], { glow: true }); }
      f.col(u0, u1, -0.3, 0.32, 0, 0.92);
    });
  }
  // a partition with a door frame and a door leaf standing open (side +1/-1 = which side it swings to; hinge 'lo'/'hi' end of the gap)
  function pdoor(k, x0, z0, x1, z1, H, col, gap, o) {
    o = o || {}; k.part(x0, z0, x1, z1, H, col, gap);
    var alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0), tr = o.trim || [0.96, 0.96, 0.94], dc = o.door || [0.92, 0.9, 0.86], g0 = gap[0], g1 = gap[1], gw = g1 - g0, s = o.side || 1, hi = o.hinge === 'hi';
    if (alongX) { var z = z0; k.box(g0 - 0.06, 0, z - 0.08, g0, 2.21, z + 0.08, tr); k.box(g1, 0, z - 0.08, g1 + 0.06, 2.21, z + 0.08, tr); k.box(g0 - 0.06, 2.15, z - 0.08, g1 + 0.06, 2.21, z + 0.08, tr);
      if (o.closed) { k.box(g0, 0.01, z - 0.02, g1, 2.13, z + 0.02, dc); return; }
      var hx = hi ? g1 - 0.045 : g0, za = z + s * 0.08, zb = z + s * (gw + 0.04), zk = z + s * (gw - 0.04); k.box(hx, 0.01, Math.min(za, zb), hx + 0.045, 2.13, Math.max(za, zb), dc); k.box(hx - 0.035, 0.95, zk - 0.03, hx + 0.08, 1.0, zk + 0.03, CHROME);
    } else { var x = x0; k.box(x - 0.08, 0, g0 - 0.06, x + 0.08, 2.21, g0, tr); k.box(x - 0.08, 0, g1, x + 0.08, 2.21, g1 + 0.06, tr); k.box(x - 0.08, 2.15, g0 - 0.06, x + 0.08, 2.21, g1 + 0.06, tr);
      if (o.closed) { k.box(x - 0.02, 0.01, g0, x + 0.02, 2.13, g1, dc); return; }
      var hz = hi ? g1 - 0.045 : g0, xa = x + s * 0.08, xb = x + s * (gw + 0.04), xk = x + s * (gw - 0.04); k.box(Math.min(xa, xb), 0.01, hz, Math.max(xa, xb), 2.13, hz + 0.045, dc); k.box(xk - 0.03, 0.95, hz - 0.035, xk + 0.03, 1.0, hz + 0.08, CHROME); }
  }
  function ceilLight(k, x, z, H, c) { k.cyl(x, z, 0.22, H - 0.09, H - 0.01, c || [1, 0.95, 0.85], { glow: true, n: 10 }); }

  // ================= v8.9 apartments, hotel rooms and houses: fully furnished =================
  function fullBath(k, x0, z0, x1, z1, R, o) { // bathroom filling x0..x1 / z0..z1: tub along the back (z1), sink and toilet on the west wall
    o = o || {}; var cc = pick(R, [[0.9, 0.9, 0.92], [0.55, 0.7, 0.8], [0.85, 0.75, 0.6], [0.6, 0.75, 0.6], [0.95, 0.85, 0.85]]), towel = pick(R, [[0.95, 0.95, 0.95], [0.2, 0.35, 0.6], [0.75, 0.3, 0.3], [0.55, 0.7, 0.6]]);
    k.box(x0 + 0.01, 0.002, z0 + 0.01, x1 - 0.01, 0.004, z1 - 0.01, o.floor || [0.9, 0.91, 0.93], { m: 'tile' });
    var tubL = Math.min(x1 - x0, 1.75); tub(k, x0, z1 - 0.78, x0 + tubL, z1, 's', 'w', cc);
    if (x1 - x0 - tubL > 0.55) { var lf = F(k, x1 - (x1 - x0 - tubL) / 2, z1 - 0.25, 's'), lw = (x1 - x0 - tubL) / 2 - 0.03; lf.box(-lw, lw, -0.22, 0.22, 0, 1.9, o.cab || [0.95, 0.95, 0.94]); lf.box(-lw + 0.02, lw - 0.02, 0.22, 0.225, 0.95, 0.96, [0.7, 0.7, 0.7]); lf.box(lw - 0.1, lw - 0.06, 0.22, 0.25, 0.7, 0.85, CHROME); lf.col(-lw, lw, -0.22, 0.22, 0, 1.9); }
    vanity(k, x0 + 0.3, z0 + 0.75, 'e', o.double ? 1.5 : 0.9, o.cab);
    toilet(k, x0 + 0.38, z0 + (o.double ? 2.1 : 1.85), 'e');
    towelBar(k, x1 - 0.01, z1 - 1.25, 'w', 0.6, towel); k.box(x0 + 0.02, 0.66, z0 + 2.3, x0 + 0.06, 0.74, z0 + 2.4, CHROME); // paper holder
    bathMat(k, x0 + 0.3, z1 - 1.35, x0 + 1.1, z1 - 0.85, towel);
    k.box(x0 + 0.02, 1.0, z0 + 2.35, x0 + 0.04, 1.22, z0 + 2.37, [0.9, 0.9, 0.9]);
    ceilLight(k, (x0 + x1) / 2, (z0 + z1) / 2, o.H || 2.8);
  }
  function bedroom(k, rx0, rx1, z0, z1, R, o) { // bed against the back wall, closet on the east wall, dresser by the door wall
    var duv = pick(R, [[0.25, 0.35, 0.6], [0.6, 0.2, 0.25], [0.88, 0.88, 0.84], [0.3, 0.5, 0.35], [0.55, 0.5, 0.45], [0.35, 0.3, 0.45]]), fc = pick(R, [[0.4, 0.28, 0.18], [0.22, 0.16, 0.12], [0.7, 0.58, 0.42], [0.2, 0.2, 0.22]]);
    var bw = o.bw, bl = bw < 1.2 ? 1.95 : 2.05, bx = (rx0 + rx1 - 0.66) / 2, bz = z1 - 0.08 - bl / 2;
    if (o.mattress) { k.box(bx - bw / 2, 0, z1 - bl - 0.05, bx + bw / 2, 0.25, z1 - 0.05, [0.85, 0.82, 0.75], { solid: true }); k.box(bx - bw / 2 + 0.05, 0.25, z1 - bl + 0.5, bx + bw / 2 - 0.05, 0.29, z1 - 0.1, duv); k.box(bx - 0.3, 0.25, z1 - 0.5, bx + 0.3, 0.36, z1 - 0.15, [0.95, 0.95, 0.93]); }
    else bedP(k, bx, bz, 's', bw, bl, duv, fc, o.lux ? pick(R, [[0.75, 0.65, 0.45], [0.3, 0.3, 0.35], [0.6, 0.55, 0.5]]) : null);
    nightstand(k, bx - bw / 2 - 0.32, z1 - 0.26, 's', fc); if (bw > 1.2) nightstand(k, bx + bw / 2 + 0.32, z1 - 0.26, 's', fc);
    var cw = Math.max(1.0, Math.min(2.1, (z1 - bl - 0.7) - (z0 + 0.3))); closet(k, rx1 - 0.35, z0 + 0.3 + cw / 2, 'w', cw, R, { doors: 'slide', mirror: o.lux || R() < 0.4 });
    var dw = Math.min(1.2, rx1 - rx0 - 0.66 - 1.5); if (dw > 0.6) dresser(k, rx0 + 1.3 + dw / 2, z0 + 0.32, 'n', dw, fc, R() < 0.6);
    if (o.win) { var a0 = bx - 0.7, a1 = bx + 0.7; curtains(k, 'x', a0, a1, z1, -1, pick(R, [[0.85, 0.8, 0.7], [0.3, 0.35, 0.5], [0.6, 0.25, 0.25], [0.9, 0.9, 0.88]]), true); }
    if (!o.mattress) rug(k, bx - bw / 2 - 0.4, bz - 0.4, bx + bw / 2 + 0.4, bz + bl / 2 + 0.7, pick(R, [[0.8, 0.75, 0.65], [0.5, 0.5, 0.55], [0.6, 0.35, 0.3]]));
    if (o.desk && rx1 - rx0 > 3.8) deskSet(k, rx0 + 0.5, (z0 + z1) / 2 + 0.2, 'e', 1.1, fc, R, o.nt);
    if (o.poster) wallArt(k, rx0 + 0.01, z1 - 2.8, 'e', 0.6, 0.8, 1.6, R);
    ceilLight(k, (rx0 + rx1) / 2, (z0 + z1) / 2, o.H || 2.8);
  }
  function aptUnit(k, d, R) {
    var lux = d.lux, poor = d.poor, nt = night(), two = lux || (!poor && R() < 0.35), W = lux ? 12.4 : two ? 11.2 : poor ? 8.8 : 9.6, D = lux ? 12 : poor ? 9.6 : 10.6, H = 2.8, x0 = -W / 2, x1 = W / 2, FZ = Math.round(D * 0.5 * 10) / 10;
    var wallC = poor ? pick(R, [[0.78, 0.74, 0.6], [0.7, 0.72, 0.62], [0.8, 0.7, 0.6]]) : pick(R, [[0.93, 0.91, 0.86], [0.86, 0.89, 0.9], [0.91, 0.86, 0.79], [0.84, 0.87, 0.81]]);
    if (poor) k.light = 0.86;
    var bathW = 2.6, bx = x0 + bathW, bmid = two ? bx + (x1 - bx) / 2 : null, LW = [{ a0: 0.5, a1: 1.4, y0: 0.9, y1: 2.3 }, { a0: FZ - 1.4, a1: FZ - 0.5, y0: 0.9, y1: 2.3 }];
    var nHoles = [], cBed1 = two ? (bx + bmid - 0.66) / 2 : (bx + x1 - 0.66) / 2, cBed2 = two ? (bmid + x1 - 0.66) / 2 : 0;
    // the back wall's holes are measured from its east end (x1)
    nHoles.push({ a0: x1 - cBed1 - 0.7, a1: x1 - cBed1 + 0.7, y0: 1.2, y1: 2.3 }); if (two) nHoles.push({ a0: x1 - cBed2 - 0.7, a1: x1 - cBed2 + 0.7, y0: 1.2, y1: 2.3 });
    nHoles.push({ a0: W - 1.3, a1: W - 0.7, y0: 2.1, y1: 2.55 }); // small bathroom window above the shower tiles
    k.room(x0, 0, x1, D, H, { floor: lux ? [0.72, 0.57, 0.42] : poor ? [0.55, 0.45, 0.35] : [0.66, 0.5, 0.36], fm: 'wood', wall: wallC, holes: { n: nHoles, e: LW } });
    nHoles.forEach(function (hh) { k.win(x1 - hh.a1, hh.y0, D + 0.02, x1 - hh.a0, hh.y1, D + 0.05, nt); });
    LW.forEach(function (hh) { k.win(x1 + 0.02, hh.y0, hh.a0, x1 + 0.05, hh.y1, hh.a1, nt); curtains(k, 'z', hh.a0, hh.a1, x1, -1, pick(R, [[0.85, 0.8, 0.7], [0.3, 0.35, 0.5], [0.6, 0.25, 0.25]]), false); });
    // the front door (back to the corridor)
    k.box(-0.62, 0, 0, 0.62, 2.18, 0.08, [0.95, 0.95, 0.93]); k.box(-0.5, 0, 0.08, 0.5, 2.1, 0.11, poor ? [0.45, 0.3, 0.2] : [0.3, 0.32, 0.36]); k.box(0.32, 0.95, 0.11, 0.4, 1.02, 0.16, CHROME); k.box(-0.1, 1.5, 0.11, 0.1, 1.52, 0.13, [0.8, 0.7, 0.3]);
    k.portal(0, 0.7, 'go to the hallway', function () { go(Object.assign({}, d, { scene: 'hall', unit: null }), 'u' + d.unit); }, 'out', 0, 1);
    k.sign(lux ? 'Home' : 'Apt ' + d.unit, 0, 2.45, 0.12, 0.9, 0.2, [0, 0, 1], { bg: '#222', fg: '#eee' });
    // back rooms: bathroom (west), one or two bedrooms, each behind a door
    var gaps = [[bx - 1.05, bx - 0.22], [bx + 0.3, bx + 1.15]]; if (two) gaps.push([bmid + 0.3, bmid + 1.15]);
    pdoor(k, x0, FZ, bx, FZ, H, wallC, gaps[0], { side: 1, hinge: 'hi' });
    k.part(bx, FZ, bx, D, H, wallC); if (two) k.part(bmid, FZ, bmid, D, H, wallC);
    pdoor(k, bx, FZ, two ? bmid : x1, FZ, H, wallC, gaps[1], { side: 1, hinge: 'lo' });
    if (two) pdoor(k, gaps[2][0], FZ, x1, FZ, H, wallC, gaps[2], { side: 1, hinge: 'lo' });
    fullBath(k, x0, FZ + 0.06, bx - 0.06, D, R, { cab: poor ? [0.85, 0.8, 0.7] : lux ? [0.35, 0.25, 0.18] : null, double: lux, H: H });
    bedroom(k, bx + 0.06, two ? bmid - 0.06 : x1, FZ + 0.06, D, R, { bw: lux ? 1.85 : poor ? 1.4 : 1.55, lux: lux, win: true, mattress: poor && R() < 0.25, H: H });
    if (two) bedroom(k, bmid + 0.06, x1, FZ + 0.06, D, R, { bw: lux ? 1.45 : 1.0, win: true, desk: true, poster: !lux, nt: nt, H: H });
    // kitchen along the west wall, dining table, living room on the east side, coat closet by the door
    var kz0 = 1.0, kz1 = FZ - 0.12, cab = poor ? [0.86, 0.8, 0.68] : lux ? [0.22, 0.24, 0.28] : pick(R, [[0.95, 0.95, 0.94], [0.55, 0.42, 0.3], [0.75, 0.82, 0.86]]);
    kitchenRun(k, x0 + 0.3, (kz0 + kz1) / 2, 'e', kz1 - kz0, poor ? [['fridge', 0.8], ['base', 0], ['stove', 0.76], ['sink', 0.8]] : [['fridge', 0.9], ['base', 0], ['stove', 0.76], ['base', 0.5], ['sink', 0.8], ['dish', 0.6]], { cab: cab, top: lux ? [0.9, 0.9, 0.88] : poor ? [0.6, 0.5, 0.4] : [0.28, 0.28, 0.3], steel: poor ? [0.9, 0.88, 0.82] : STEEL });
    if (lux) { k.box(x0 + 1.6, 0, 1.6, x0 + 2.3, 0.9, FZ - 1.4, [0.22, 0.24, 0.28], { solid: true }); k.box(x0 + 1.55, 0.9, 1.55, x0 + 2.35, 0.94, FZ - 1.35, [0.92, 0.92, 0.9]); for (var st = 1.9; st < FZ - 1.5; st += 0.65) k.stool(x0 + 2.65, st, [0.15, 0.15, 0.17]); }
    else if (!poor || R() < 0.75) dining(k, x0 + 2.15, FZ / 2 + 0.2, 1.3, 0.85, [0.55, 0.38, 0.22], [0.4, 0.3, 0.2], 'z');
    ceilLight(k, x0 + 1.6, FZ / 2, H);
    closet(k, 1.35, 0.35, 'n', 1.0, R, { doors: 'swing', door: poor ? [0.6, 0.45, 0.3] : [0.94, 0.93, 0.9] });
    var sofaC = pick(R, [[0.3, 0.35, 0.45], [0.5, 0.3, 0.2], [0.35, 0.35, 0.35], [0.25, 0.4, 0.3], [0.6, 0.55, 0.45]]), lzc = FZ / 2;
    tvStand(k, x1 - 0.25, lzc, 'w', 1.4, [0.3, 0.22, 0.16], lux ? 1.6 : 1.2, nt);
    sofaF(k, x1 - 3.5, lzc, 'e', 2.1, sofaC, pick(R, BRIGHT)); coffeeTable(k, x1 - 2.25, lzc, 0.6, 1.1, [0.45, 0.3, 0.2], R);
    rug(k, x1 - 3.3, lzc - 1.4, x1 - 1.0, lzc + 1.4, pick(R, [[0.8, 0.75, 0.65], [0.45, 0.5, 0.6], [0.65, 0.3, 0.25], [0.35, 0.4, 0.35]]));
    floorLamp(k, x1 - 3.6, lzc + 1.35); bookcase(k, x1 - 1.0, 0.2, 'n', 0.9, 1.9, [0.4, 0.28, 0.18], R);
    if (!poor) { k.plant(x1 - 0.45, FZ - 0.45, 0.9); armchair(k, x1 - 2.25, lzc + 1.75 > FZ - 0.6 ? lzc - 1.75 : lzc + 1.75, lzc + 1.75 > FZ - 0.6 ? 'n' : 's', sh(sofaC, 1.2)); }
    else { k.box(x1 - 1.4, 0, FZ - 0.9, x1 - 0.9, 0.4, FZ - 0.4, [0.55, 0.45, 0.3]); k.box(x1 - 0.8, 0.003, 0.5, x1 - 0.4, 0.006, 0.9, [0.25, 0.22, 0.2]); }
    wallArt(k, x1 - 0.01, lzc, 'w', 1.1, 0.5, 2.15, R);
    ceilLight(k, x1 - 2.3, lzc, H);
  }
  function hotelRoom(k, d, R) {
    var nt = night(), lux = d.lux, W = lux ? 5.6 : 4.8, D = lux ? 9.4 : 8.6, H = 2.8, x0 = -W / 2, x1 = W / 2, pbx = x0 + 2.2, wallC = pick(R, [[0.93, 0.9, 0.84], [0.88, 0.86, 0.8], [0.85, 0.86, 0.88]]);
    k.room(x0, 0, x1, D, H, { floor: pick(R, [[0.45, 0.4, 0.38], [0.5, 0.35, 0.3], [0.35, 0.38, 0.45]]), fm: 'carpet', wall: wallC, holes: { n: [{ a0: 0.5, a1: W - 0.5, y0: 0.5, y1: 2.45 }] } });
    k.win(x0 + 0.5, 0.5, D + 0.02, x1 - 0.5, 2.45, D + 0.05, nt); curtains(k, 'x', x0 + 0.5, x1 - 0.5, D, -1, pick(R, [[0.7, 0.6, 0.45], [0.35, 0.3, 0.28], [0.5, 0.2, 0.2], [0.3, 0.35, 0.45]]), true);
    k.box(-0.62, 0, 0, 0.62, 2.18, 0.08, [0.95, 0.95, 0.93]); k.box(-0.5, 0, 0.08, 0.5, 2.1, 0.11, [0.35, 0.22, 0.14]); k.box(0.3, 0.95, 0.11, 0.42, 1.02, 0.16, [0.8, 0.7, 0.3]); k.box(0.3, 1.05, 0.11, 0.38, 1.2, 0.13, [0.1, 0.1, 0.1]); k.box(0.32, 1.15, 0.13, 0.36, 1.17, 0.135, [0.2, 0.9, 0.3], { glow: true });
    k.sign('Please do not smoke', 0, 1.6, 0.115, 0.5, 0.14, [0, 0, 1], { bg: '#f4efe4', fg: '#333', font: '' });
    k.portal(0, 0.7, 'go to the hallway', function () { go(Object.assign({}, d, { scene: 'hall', unit: null }), 'u' + d.unit); }, 'out', 0, 1);
    // ensuite bathroom at the front west, its door into the entry
    k.part(x0, 2.7, pbx, 2.7, H, wallC); pdoor(k, pbx, 0, pbx, 2.7, H, wallC, [1.6, 2.5], { side: 1, hinge: 'lo', door: [0.94, 0.93, 0.9] });
    var cc = [0.95, 0.95, 0.95], towel = [0.97, 0.97, 0.97]; k.box(x0 + 0.01, 0.002, 0.01, pbx - 0.07, 0.004, 2.64, [0.92, 0.9, 0.86], { m: 'tile' });
    tub(k, x0, 0.02, pbx - 0.06, 0.8, 'n', 'w', cc); vanity(k, x0 + 0.3, 1.55, 'e', 0.8, [0.35, 0.25, 0.18]); toilet(k, x0 + 1.55, 2.26, 's');
    towelBar(k, x0 + 0.9, 2.63, 's', 0.5, towel); towelBar(k, pbx - 0.07, 1.15, 'w', 0.5, towel); bathMat(k, x0 + 0.6, 0.85, x0 + 1.4, 1.3, towel);
    ceilLight(k, x0 + 1.1, 1.35, H);
    // closet opposite the bathroom, luggage rack
    closet(k, x1 - 0.35, 1.15, 'w', 1.6, R, { doors: 'none', safe: true, col: [0.4, 0.28, 0.18] });
    var lr = F(k, x1 - 0.5, 2.45, 'w'); lr.box(-0.42, 0.42, -0.2, 0.2, 0.48, 0.52, [0.4, 0.28, 0.18]); lr.box(-0.42, -0.38, -0.2, 0.2, 0, 0.48, [0.3, 0.3, 0.3]); lr.box(0.38, 0.42, -0.2, 0.2, 0, 0.48, [0.3, 0.3, 0.3]); lr.box(-0.35, 0.3, -0.18, 0.18, 0.52, 0.8, [0.15, 0.2, 0.35]); lr.col(-0.42, 0.42, -0.2, 0.2, 0, 0.6);
    // beds against the west wall, TV dresser on the east wall, desk and armchair by the window
    var duv = [0.97, 0.97, 0.96], fc = [0.35, 0.24, 0.15], acc = pick(R, [[0.6, 0.15, 0.15], [0.2, 0.3, 0.5], [0.75, 0.6, 0.3], [0.3, 0.3, 0.32]]), twin = !lux && R() < 0.5, bcx = x0 + 0.08 + 1.025;
    if (twin) { bedP(k, bcx, 4.2, 'e', 1.4, 2.05, duv, fc, acc); bedP(k, bcx, 6.25, 'e', 1.4, 2.05, duv, fc, acc); nightstand(k, x0 + 0.28, 5.22, 'e', fc); nightstand(k, x0 + 0.28, 3.17, 'e', fc); wallArt(k, x0 + 0.01, 5.22, 'e', 1.6, 0.7, 1.75, R); }
    else { var bz = lux ? 5.4 : 5.0; bedP(k, bcx, bz, 'e', 1.9, 2.1, duv, fc, acc); nightstand(k, x0 + 0.28, bz - 1.28, 'e', fc); nightstand(k, x0 + 0.28, bz + 1.28, 'e', fc); wallArt(k, x0 + 0.01, bz, 'e', 1.4, 0.7, 1.75, R); }
    var tz = twin ? 5.2 : (lux ? 5.4 : 5.0), tf = F(k, x1 - 0.27, tz, 'w');
    tf.box(-0.9, 0.9, -0.25, 0.25, 0.05, 0.8, fc, { m: 'wood' }); tf.box(-0.87, 0.87, -0.23, 0.22, 0, 0.05, DARK); for (var dr = 0; dr < 3; dr++) tf.box(-0.85 + dr * 0.58, -0.32 + dr * 0.58, 0.25, 0.255, 0.1, 0.75, sh(fc, 0.8));
    tf.box(0.32, 0.82, 0.255, 0.26, 0.15, 0.6, [0.1, 0.1, 0.1]); tf.box(0.36, 0.78, 0.26, 0.262, 0.5, 0.56, [0.9, 0.3, 0.2], { glow: true }); // minibar
    tf.box(-0.65, 0.65, -0.27, -0.23, 1.05, 1.8, DARK); tf.box(-0.62, 0.62, -0.23, -0.225, 1.08, 1.77, nt ? [0.25, 0.4, 0.75] : [0.12, 0.16, 0.22], { glow: true });
    tf.box(-0.75, -0.55, -0.1, 0.1, 0.8, 0.82, [0.85, 0.85, 0.85]); tf.cyl(0.6, 0, 0.09, 0.8, 1.0, CHROME, { n: 8 }); tf.col(-0.9, 0.9, -0.25, 0.25, 0, 0.8);
    deskSet(k, x1 - 0.9, D - 0.36, 's', 1.2, fc, R, nt);
    armchair(k, x0 + 0.75, D - 0.9, 'e', acc); k.cyl(x0 + 1.5, D - 0.5, 0.25, 0.55, 0.58, fc, { n: 10 }); k.cyl(x0 + 1.5, D - 0.5, 0.04, 0, 0.55, DARK, { n: 6, solid: true }); floorLamp(k, x0 + 0.3, D - 0.3);
    if (lux) armchair(k, x0 + 0.75, D - 2.0, 'e', acc);
    ceilLight(k, 0, 4.5, H); ceilLight(k, 0, D - 1.8, H); k.lightPanel(0.7, 1.3, H, 0.4, 0.4);
  }
  function houseUp(k, d, R, nt, wallC, sx0, D, H, x0, x1) {
    pdoor(k, x0, 4.4, 0, 4.4, H, wallC, [-1.3, -0.45], { side: -1, hinge: 'hi' }); pdoor(k, 0, 4.4, x1, 4.4, H, wallC, [0.45, 1.3], { side: -1, hinge: 'lo' });
    k.part(0, 0, 0, 4.4, H, wallC); pdoor(k, -1.2, 4.4, -1.2, D, H, wallC, [4.75, 5.6], { side: -1, hinge: 'lo' });
    // master bedroom (front east)
    var duv = pick(R, [[0.25, 0.35, 0.6], [0.6, 0.2, 0.25], [0.88, 0.88, 0.84], [0.3, 0.5, 0.35]]), fc = pick(R, [[0.4, 0.28, 0.18], [0.22, 0.16, 0.12], [0.7, 0.58, 0.42]]);
    bedP(k, x1 - 0.08 - 1.025, 2.2, 'w', 1.6, 2.05, duv, fc, pick(R, [[0.75, 0.65, 0.45], [0.3, 0.3, 0.35]])); nightstand(k, x1 - 0.3, 0.88, 'w', fc); nightstand(k, x1 - 0.3, 3.52, 'w', fc);
    closet(k, 0.41, 1.3, 'e', 2.0, R, { doors: 'slide', mirror: true }); dresser(k, 1.55, 0.31, 'n', 1.1, fc, true); rug(k, 1.6, 1.0, 3.6, 3.4, pick(R, [[0.8, 0.75, 0.65], [0.5, 0.5, 0.55]])); wallArt(k, x1 - 0.01, 2.2, 'w', 1.2, 0.6, 1.75, R);
    curtains(k, 'x', 1.5, 3.0, 0, 1, pick(R, [[0.85, 0.8, 0.7], [0.3, 0.35, 0.5]]), false);
    // kid's room (front west)
    var kc = pick(R, BRIGHT); bedP(k, x0 + 0.08 + 1.0, 1.4, 'e', 1.0, 1.95, kc, [0.9, 0.9, 0.9]); nightstand(k, x0 + 0.28, 2.3, 'e', [0.9, 0.9, 0.9]);
    closet(k, -0.41, 2.4, 'w', 1.8, R, { doors: 'slide' }); deskSet(k, -1.7, 0.32, 'n', 1.0, [0.9, 0.9, 0.9], R, nt);
    rug(k, -3.2, 2.4, -1.2, 3.9, pick(R, BRIGHT)); wallArt(k, x0 + 0.01, 3.3, 'e', 0.6, 0.8, 1.5, R); k.box(-1.0, 0, 3.6, -0.75, 0.3, 4.1, pick(R, BRIGHT), { solid: true }); // toy box
    curtains(k, 'x', -3.0, -1.5, 0, 1, pick(R, BRIGHT), false);
    // bathroom (back west)
    fullBath(k, x0, 4.46, -1.26, D, R, { H: H });
    k.lightPanel(2.2, 2.2, H, 0.5, 0.5); k.lightPanel(-2.2, 2.2, H, 0.5, 0.5); k.lightPanel(1.5, 7, H, 0.5, 0.5); k.plant(0, D - 0.5, 0.9);
  }

  // ================= v8.9 shops that match their sign =================
  var SHOPGEN = {};
  function shopShell(k, d, R, o) {
    var nt = night(), W = o.W || (7 + Math.floor(R() * 5)), D = o.D || (10 + Math.floor(R() * 6)), H = o.H || 3.4, x0 = -W / 2, x1 = W / 2;
    if (o.light) k.light = o.light;
    k.room(x0, 0, x1, D, H, { floor: o.floor, fm: o.fm, wall: o.wall, wm: o.wm, ceil: o.ceil });
    storefront(k, x0, x1, 0, nt); exitDoor(k, 0);
    for (var lz = 2; lz < D - 0.8; lz += 3) for (var lx = -W / 4; lx <= W / 4 + 0.01; lx += W / 2) k.lightPanel(lx, lz, H, 1.2, 0.5, o.lamp || null);
    if (o.sign !== false) k.sign(d.name, 0, H - 0.42, D - 0.03, Math.min(W - 1, 5), 0.56, [0, 0, -1], o.sign || { bg: '#222', fg: '#fff' });
    return { W: W, D: D, H: H, x0: x0, x1: x1, nt: nt };
  }
  function clerk(k, x, z, col) { k.person(x, z, col || pick(Math.random, [[0.2, 0.3, 0.6], [0.6, 0.15, 0.15], [0.15, 0.45, 0.3], [0.3, 0.3, 0.32]])); }
  // tools hanging on a pegboard wall (wall at coordinate w, face toward the room), from a0 to a1 along it
  function pegWall(k, axis, w, face, a0, a1, R) {
    var c = (a0 + a1) / 2, L = a1 - a0, f = F(k, axis === 'x' ? c : w, axis === 'x' ? w : c, face);
    f.box(-L / 2, L / 2, 0, 0.03, 0.9, 2.45, [0.62, 0.46, 0.3]);
    for (var u = -L / 2 + 0.15; u < L / 2 - 0.15; u += 0.22 + R() * 0.2) for (var r = 0; r < 3; r++) {
      var y = 1.05 + r * 0.48, t = Math.floor(R() * 7), mc = pick(R, [[0.85, 0.15, 0.1], [0.95, 0.75, 0.1], [0.1, 0.45, 0.75], [0.15, 0.15, 0.15], [0.2, 0.6, 0.3]]);
      if (t === 0) { f.box(u - 0.015, u + 0.015, 0.03, 0.06, y, y + 0.3, [0.6, 0.42, 0.22]); f.box(u - 0.07, u + 0.07, 0.03, 0.07, y + 0.27, y + 0.32, [0.35, 0.35, 0.37]); }
      else if (t === 1) { f.box(u - 0.012, u + 0.012, 0.03, 0.05, y, y + 0.26, STEEL); f.box(u - 0.035, u + 0.035, 0.03, 0.05, y + 0.24, y + 0.3, STEEL); }
      else if (t === 2) { f.box(u - 0.02, u + 0.02, 0.03, 0.07, y + 0.12, y + 0.24, mc); f.box(u - 0.005, u + 0.005, 0.03, 0.05, y, y + 0.12, STEEL); }
      else if (t === 3) { f.box(u - 0.16, u + 0.16, 0.03, 0.04, y + 0.06, y + 0.2, [0.8, 0.82, 0.85]); f.box(u + 0.16, u + 0.26, 0.03, 0.07, y + 0.08, y + 0.2, mc); }
      else if (t === 4) { f.box(u - 0.1, u + 0.1, 0.03, 0.1, y + 0.16, y + 0.27, mc); f.box(u - 0.03, u + 0.03, 0.03, 0.1, y, y + 0.17, DARK); f.box(u + 0.1, u + 0.15, 0.04, 0.08, y + 0.2, y + 0.23, STEEL); }
      else if (t === 5) { f.box(u - 0.05, u + 0.05, 0.03, 0.08, y + 0.05, y + 0.15, [0.95, 0.8, 0.1]); }
      else { f.box(u - 0.08, u + 0.08, 0.035, 0.05, y, y + 0.3, [0.9, 0.9, 0.9]); f.box(u - 0.06, u + 0.06, 0.05, 0.08, y + 0.04, y + 0.22, mc); } // blister pack
    }
  }
  function ladder(k, x, z, face, h, col) { var f = F(k, x, z, face); f.box(-0.24, -0.19, 0.02, 0.08, 0, h, col); f.box(0.19, 0.24, 0.02, 0.08, 0, h, col); for (var y = 0.3; y < h - 0.1; y += 0.3) f.box(-0.19, 0.19, 0.03, 0.07, y, y + 0.04, sh(col, 0.85)); }
  SHOPGEN.hardware = function (k, d, R) {
    var c = shopShell(k, d, R, { W: 10 + Math.floor(R() * 3), D: 15 + Math.floor(R() * 4), H: 4.2, floor: [0.55, 0.55, 0.53], fm: 'plain', wall: [0.9, 0.88, 0.82], sign: { bg: '#b71c1c', fg: '#fff' } });
    var x0 = c.x0, x1 = c.x1, D = c.D, H = c.H;
    pegWall(k, 'z', x0, 'e', 2.0, D - 5, R); pegWall(k, 'z', x1, 'w', 4.2, D - 5, R);
    k.sign('TOOLS', x0 + 0.05, 2.85, (D - 3) / 2, 1.6, 0.4, [1, 0, 0], { bg: '#b71c1c', fg: '#fff' }); k.sign('HAND TOOLS', x1 - 0.05, 2.85, (D + 0.2) / 2, 2.0, 0.4, [-1, 0, 0], { bg: '#b71c1c', fg: '#fff' });
    var types = ['PAINT', 'FASTENERS', 'PLUMBING', 'ELECTRICAL', 'GARDEN'], nA = Math.max(2, Math.floor((c.W - 3.4) / 2.0)), za = 4.0, zb = D - 5.6;
    for (var a = 0; a < nA; a++) {
      var gx = x0 + 1.9 + a * (c.W - 3.8) / Math.max(1, nA - 1), ty = types[(a + Math.floor(R() * 5)) % 5];
      k.box(gx - 0.45, 0, za, gx + 0.45, 1.95, zb, [0.82, 0.82, 0.8], { solid: true }); k.box(gx - 0.03, 1.95, za, gx + 0.03, 2.1, zb, [0.82, 0.82, 0.8]);
      k.sign(ty, gx, 2.75, za, 1.6, 0.36, [0, 0, -1], { bg: '#ffd600', fg: '#111' });
      for (var l = 0; l < 4; l++) { var y = 0.12 + l * 0.46; [-1, 1].forEach(function (s) { var xf = gx + s * 0.45;
        k.box(Math.min(xf, xf + s * 0.32), y - 0.03, za, Math.max(xf, xf + s * 0.32), y, zb, [0.7, 0.7, 0.7]);
        for (var z = za + 0.1; z < zb - 0.2;) {
          if (ty === 'PAINT') { var pc = pick(R, [[0.95, 0.95, 0.93], [0.85, 0.2, 0.15], [0.2, 0.4, 0.75], [0.95, 0.8, 0.2], [0.3, 0.6, 0.35], [0.9, 0.88, 0.8], [0.4, 0.4, 0.42]]); k.cyl(xf + s * 0.14, z + 0.1, 0.1, y, y + 0.24, pc, { n: 8 }); k.cyl(xf + s * 0.14, z + 0.1, 0.1, y + 0.24, y + 0.25, STEEL, { n: 8 }); z += 0.22; }
          else if (ty === 'FASTENERS') { var bc = pick(R, [[0.9, 0.5, 0.1], [0.2, 0.4, 0.75], [0.75, 0.75, 0.78], [0.85, 0.2, 0.15]]); k.box(Math.min(xf, xf + s * 0.28), y, z, Math.max(xf, xf + s * 0.28), y + 0.1 + R() * 0.08, z + 0.13, bc); z += 0.15; }
          else if (ty === 'PLUMBING') { var pl = R() < 0.6; if (pl) { for (var pp = 0; pp < 4; pp++) k.box(Math.min(xf + s * (0.03 + pp * 0.07), xf + s * (0.08 + pp * 0.07)), y, z, Math.max(xf + s * (0.03 + pp * 0.07), xf + s * (0.08 + pp * 0.07)), y + 0.05, z + 1.0, R() < 0.5 ? [0.95, 0.95, 0.95] : [0.8, 0.5, 0.3]); z += 1.05; } else { k.box(Math.min(xf, xf + s * 0.25), y, z, Math.max(xf, xf + s * 0.25), y + 0.12, z + 0.2, [0.75, 0.75, 0.78]); z += 0.25; } }
          else if (ty === 'ELECTRICAL') { if (R() < 0.4) { k.cyl(xf + s * 0.15, z + 0.13, 0.12, y, y + 0.12, pick(R, [[0.95, 0.45, 0.1], [0.95, 0.85, 0.1], [0.2, 0.6, 0.3]]), { n: 8 }); z += 0.28; } else { k.box(Math.min(xf, xf + s * 0.22), y, z, Math.max(xf, xf + s * 0.22), y + 0.2, z + 0.16, pick(R, [[0.95, 0.85, 0.2], [0.9, 0.9, 0.9], [0.2, 0.2, 0.22]])); z += 0.19; } }
          else { if (l === 0) { k.box(Math.min(xf, xf + s * 0.32), y, z, Math.max(xf, xf + s * 0.32), y + 0.28, z + 0.45, pick(R, [[0.45, 0.32, 0.2], [0.25, 0.45, 0.25], [0.6, 0.55, 0.4]])); z += 0.5; } else { k.cyl(xf + s * 0.15, z + 0.15, 0.14, y, y + 0.1, [0.2, 0.55, 0.25], { n: 10 }); z += 0.33; } }
        } }); }
    }
    // lumber yard along the back wall: rack of boards, sheets of plywood and drywall, a bin of 2x4s
    for (var ux = x0 + 0.5; ux < x1 - 0.3; ux += 2.0) { k.box(ux - 0.05, 0, D - 0.95, ux + 0.05, 2.9, D - 0.05, [0.25, 0.3, 0.5], { solid: true }); for (var al = 0; al < 5; al++) k.box(ux - 0.04, 0.2 + al * 0.55, D - 0.95, ux + 0.04, 0.25 + al * 0.55, D - 0.05, [0.25, 0.3, 0.5]); }
    for (var lv = 0; lv < 5; lv++) { var ly = 0.25 + lv * 0.55; for (var row = 0; row < 2 + Math.floor(R() * 2); row++) for (var bz = D - 0.9; bz < D - 0.12; bz += 0.15) { if (R() < 0.12) continue; var wc = pick(R, [[0.86, 0.72, 0.5], [0.8, 0.66, 0.44], [0.9, 0.78, 0.56], [0.62, 0.5, 0.35]]); k.box(x0 + 0.4, ly + row * 0.045, bz, x1 - 0.4, ly + row * 0.045 + 0.04, bz + 0.135, wc, { m: 'wood' }); } }
    k.sign('LUMBER', 0, 3.15, D - 0.04, 2.2, 0.45, [0, 0, -1], { bg: '#33691e', fg: '#fff' });
    for (var sp = 0; sp < 10; sp++) { var sc = sp < 4 ? [0.84, 0.7, 0.47] : sp < 7 ? [0.74, 0.6, 0.38] : [0.86, 0.86, 0.84]; k.box(x0 + 0.08 + sp * 0.028, 0, D - 4.6, x0 + 0.1 + sp * 0.028, 1.22, D - 2.16, sc, { m: sp < 7 ? 'wood' : 'plain' }); }
    k.cbox(x0, 0, D - 4.6, x0 + 0.4, 1.22, D - 2.16); k.sign('PLYWOOD  OSB  DRYWALL', x0 + 0.06, 1.6, D - 3.4, 1.8, 0.3, [1, 0, 0], { bg: '#fff', fg: '#222' });
    var bx0 = x1 - 1.3, bz0 = D - 4.4; k.box(bx0, 0, bz0, x1 - 0.1, 0.5, bz0 + 0.06, [0.3, 0.3, 0.32]); k.box(bx0, 0, bz0 + 1.94, x1 - 0.1, 0.5, bz0 + 2.0, [0.3, 0.3, 0.32]); k.box(bx0, 0, bz0, bx0 + 0.06, 0.5, bz0 + 2.0, [0.3, 0.3, 0.32]); k.cbox(bx0, 0, bz0, x1 - 0.1, 2.4, bz0 + 2.0);
    for (var sx = bx0 + 0.1; sx < x1 - 0.2; sx += 0.1) for (var sz = bz0 + 0.1; sz < bz0 + 1.9; sz += 0.12) if (R() < 0.8) k.box(sx, 0.05, sz, sx + 0.088, 2.44 - R() * 0.06, sz + 0.038, pick(R, [[0.88, 0.75, 0.52], [0.82, 0.68, 0.46]]), { m: 'wood', noTop: false });
    k.sign('2x4  2x6  STUDS', x1 - 0.7, 2.75, bz0 - 0.02, 1.2, 0.3, [0, 0, -1], { bg: '#33691e', fg: '#fff' });
    // ladders and a wheelbarrow up front, counter with register and key machine
    ladder(k, x0 + 0.3, 1.0, 'e', 2.4, [0.85, 0.75, 0.2]); ladder(k, x0 + 0.38, 1.0, 'e', 2.0, [0.75, 0.78, 0.8]); ladder(k, x0 + 0.3, 1.0, 'e', 1.8, [0.85, 0.3, 0.15]);
    k.box(-3.0, 0.35, 2.2, -2.2, 0.7, 2.9, [0.8, 0.15, 0.12], { solid: true }); k.box(-2.8, 0, 2.6, -2.4, 0.35, 2.68, DARK); k.box(-3.3, 0.6, 2.3, -3.0, 0.65, 2.35, DARK); k.box(-3.3, 0.6, 2.75, -3.0, 0.65, 2.8, DARK);
    counter(k, x1 - 2.4, 1.4, x1 - 1.3, 3.6, [0.45, 0.3, 0.18]); register(k, x1 - 1.85, 2.0); k.box(x1 - 2.25, 1.06, 2.9, x1 - 1.65, 1.35, 3.3, [0.3, 0.32, 0.36]); k.box(x1 - 2.15, 1.35, 3.0, x1 - 1.95, 1.45, 3.2, STEEL);
    clerk(k, x1 - 0.75, 2.4, [0.75, 0.1, 0.1]); pegWall(k, 'z', x1, 'w', 1.4, 3.8, R); k.sign('KEYS CUT HERE', x1 - 1.85, 2.0, 3.62, 0.9, 0.25, [0, 0, 1], { bg: '#ffd600', fg: '#111' });
    k.spawn = [0, 1.4];
  };
  SHOPGEN.books = function (k, d, R) {
    var c = shopShell(k, d, R, { W: 8 + Math.floor(R() * 3), D: 12 + Math.floor(R() * 4), floor: [0.55, 0.4, 0.28], fm: 'wood', wall: [0.82, 0.76, 0.66], lamp: [1, 0.9, 0.72], sign: { bg: '#3e2723', fg: '#f5e6c8', family: 'Georgia, serif' } });
    var x0 = c.x0, x1 = c.x1, D = c.D, bc = [0.38, 0.25, 0.15];
    for (var z = 2.2; z < D - 1.0; z += 1.2) { bookcase(k, x0 + 0.2, z + 0.55, 'e', 1.1, 2.4, bc, R); }
    for (var z2 = 4.2; z2 < D - 1.0; z2 += 1.2) { bookcase(k, x1 - 0.2, z2 + 0.55, 'w', 1.1, 2.4, bc, R); }
    for (var bx = x0 + 0.7; bx < x1 - 0.6; bx += 1.2) bookcase(k, bx + 0.55, D - 0.2, 's', 1.1, 2.4, bc, R);
    k.sign('FICTION', x0 + 0.05, 2.75, D / 2, 1.4, 0.3, [1, 0, 0], { bg: '#3e2723', fg: '#f5e6c8' }); k.sign('HISTORY  ART  POETRY', x1 - 0.05, 2.75, D / 2 + 1, 2.0, 0.3, [-1, 0, 0], { bg: '#3e2723', fg: '#f5e6c8' });
    // display table with stacks of books
    k.table(-1.0, 3.2, 1.6, 0.9, 0.78, [0.45, 0.3, 0.18]); for (var s = 0; s < 7; s++) { var sx = -1.6 + (s % 4) * 0.38, sz = 3.0 + Math.floor(s / 4) * 0.4, hh = 0.78; for (var b = 0; b < 2 + Math.floor(R() * 4); b++) { var bw = 0.15 + R() * 0.06; k.box(sx - bw, hh, sz - 0.12, sx + bw, hh + 0.035, sz + 0.12, pick(R, BOOKC)); hh += 0.035; } }
    // record bins with LP sleeves
    for (var rb = 0; rb < 2; rb++) { var rz = 5.0 + rb * 2.2; if (rz > D - 2.4) break; k.box(-1.6, 0, rz, 0.6, 0.75, rz + 0.75, [0.3, 0.2, 0.12], { solid: true, m: 'wood' }); k.box(-1.6, 0.75, rz, 0.6, 0.78, rz + 0.75, [0.3, 0.2, 0.12]);
      for (var lp = -1.55; lp < 0.55; lp += 0.035) k.box(lp, 0.6, rz + 0.06, lp + 0.012, 0.6 + 0.31, rz + 0.37, pick(R, [[0.1, 0.1, 0.1], [0.85, 0.2, 0.15], [0.95, 0.85, 0.2], [0.2, 0.4, 0.7], [0.9, 0.9, 0.9], [0.5, 0.2, 0.5]]));
      for (var lp2 = -1.55; lp2 < 0.55; lp2 += 0.035) k.box(lp2, 0.6, rz + 0.4, lp2 + 0.012, 0.6 + 0.31, rz + 0.71, pick(R, [[0.1, 0.1, 0.1], [0.85, 0.2, 0.15], [0.95, 0.85, 0.2], [0.2, 0.4, 0.7], [0.9, 0.9, 0.9], [0.5, 0.2, 0.5]]));
      k.sign(rb ? 'JAZZ  SOUL' : 'ROCK  HIP-HOP', -0.5, 1.15, rz - 0.01, 1.2, 0.2, [0, 0, -1], { bg: '#111', fg: '#ffcc80' }); }
    counter(k, x1 - 2.3, 1.4, x1 - 1.4, 3.2, [0.35, 0.22, 0.13]); register(k, x1 - 1.85, 1.9); var tf = F(k, x1 - 1.85, 2.75, 'w'); tf.box(-0.22, 0.22, -0.18, 0.18, 1.06, 1.14, [0.2, 0.15, 0.1]); tf.cyl(0, 0, 0.15, 1.14, 1.15, DARK, { n: 12 }); tf.cyl(0, 0, 0.04, 1.15, 1.16, [0.85, 0.2, 0.15], { n: 8 });
    clerk(k, x1 - 0.8, 2.3, [0.25, 0.25, 0.3]); armchair(k, x1 - 1.0, D - 1.6, 'w', [0.5, 0.2, 0.15]); floorLamp(k, x1 - 0.4, D - 0.9); rug(k, x1 - 2.6, D - 2.6, x1 - 0.4, D - 0.5, [0.55, 0.2, 0.18]);
    k.spawn = [0, 1.4];
  };
  SHOPGEN.cleaners = function (k, d, R) {
    var c = shopShell(k, d, R, { W: 7 + Math.floor(R() * 3), D: 11 + Math.floor(R() * 3), floor: [0.85, 0.85, 0.88], fm: 'tile', wall: [0.85, 0.9, 0.95], sign: { bg: '#0d47a1', fg: '#fff' } });
    var x0 = c.x0, x1 = c.x1, D = c.D, cz = 3.0;
    counter(k, x0 + 0.05, cz, x1 - 1.2, cz + 0.65, [0.2, 0.35, 0.6], [0.9, 0.9, 0.9]); k.box(x1 - 1.2, 0.95, cz, x1 - 0.05, 1.0, cz + 0.65, [0.9, 0.9, 0.9]); k.cbox(x1 - 1.2, 0, cz, x1 - 0.05, 1.0, cz + 0.65);
    register(k, -1.0, cz + 0.3); k.box(0.2, 1.06, cz + 0.15, 0.5, 1.1, cz + 0.45, [0.95, 0.95, 0.9]); k.cyl(0.9, cz + 0.3, 0.05, 1.06, 1.12, [0.85, 0.7, 0.2], { n: 8 });
    k.sign('SAME DAY SERVICE  ALTERATIONS', 0, 2.65, cz + 0.33, 3.2, 0.36, [0, 0, -1], { bg: '#fff', fg: '#0d47a1' });
    // motorised garment conveyor: an oval rail with clothes in plastic bags
    var rx0 = x0 + 0.9, rx1 = x1 - 0.9, rz0 = cz + 1.4, rz1 = D - 1.0;
    [rx0, rx1].forEach(function (rx) { k.box(rx - 0.03, 2.25, rz0, rx + 0.03, 2.3, rz1, CHROME); for (var z = rz0 + 0.05; z < rz1 - 0.05; z += 0.07 + R() * 0.04) { var gc = pick(R, [[0.15, 0.15, 0.2], [0.85, 0.85, 0.85], [0.5, 0.15, 0.15], [0.2, 0.3, 0.5], [0.6, 0.55, 0.45]]), L = 0.7 + R() * 0.5; k.box(rx - 0.25, 2.25 - L, z, rx + 0.25, 2.2, z + 0.035, [0.86, 0.9, 0.95]); k.box(rx - 0.2, 2.25 - L - 0.15, z + 0.005, rx + 0.2, 2.25 - L, z + 0.03, gc); k.box(rx - 0.005, 2.2, z + 0.01, rx + 0.005, 2.26, z + 0.02, CHROME); } });
    k.box(rx0, 2.25, rz1 - 0.03, rx1, 2.3, rz1 + 0.03, CHROME); for (var p = rz0 + 0.5; p < rz1; p += 2.0) { k.box(rx0 - 0.03, 2.3, p, rx0 + 0.03, c.H, p + 0.06, STEEL); k.box(rx1 - 0.03, 2.3, p, rx1 + 0.03, c.H, p + 0.06, STEEL); }
    // pressing machine, sewing table, folded shirts
    var pz = (rz0 + rz1) / 2; k.box(-0.6, 0, pz - 0.6, 0.6, 0.9, pz + 0.3, [0.85, 0.85, 0.82], { solid: true }); k.box(-0.5, 0.9, pz - 0.5, 0.5, 0.98, pz + 0.1, [0.75, 0.75, 0.75]); k.box(-0.45, 1.2, pz - 0.45, 0.45, 1.3, pz + 0.05, STEEL); k.box(-0.05, 0.9, pz + 0.1, 0.05, 1.3, pz + 0.25, STEEL);
    k.table(0.0, pz + 1.6, 1.2, 0.6, 0.76, [0.75, 0.7, 0.6]); k.box(-0.25, 0.76, pz + 1.45, 0.15, 0.82, pz + 1.7, [0.92, 0.92, 0.9]); k.box(0.05, 0.82, pz + 1.45, 0.15, 1.05, pz + 1.55, [0.92, 0.92, 0.9]); k.box(-0.25, 1.0, pz + 1.45, 0.15, 1.06, pz + 1.55, [0.92, 0.92, 0.9]); k.chair(0.0, pz + 2.2, 's', [0.3, 0.3, 0.32]);
    k.wallShelf(x1 - 0.5, cz + 0.9, x1 - 0.05, cz + 2.4, 1.8, [0.9, 0.9, 0.9], R, [[0.8, 0.85, 0.95], [0.95, 0.95, 0.95], [0.9, 0.85, 0.75]], 5, 'w');
    clerk(k, 0.0, cz + 1.0, [0.2, 0.35, 0.6]); k.chair(x0 + 0.6, 1.6, 'e', [0.5, 0.5, 0.55]);
    k.spawn = [0, 1.4];
  };
  function flowers(k, x, z, base, R) { // a bucket of cut flowers
    k.cyl(x, z, 0.14, base, base + 0.32, [0.2, 0.32, 0.25], { n: 8 }); var fc = pick(R, [[0.9, 0.15, 0.2], [0.98, 0.95, 0.95], [0.98, 0.8, 0.2], [0.9, 0.45, 0.65], [0.6, 0.3, 0.75], [0.98, 0.55, 0.2], [0.85, 0.2, 0.5]]);
    for (var i = 0; i < 9; i++) { var a = i / 9 * 6.283, r = 0.03 + R() * 0.08, fx = x + Math.cos(a) * r, fz = z + Math.sin(a) * r, h = base + 0.6 + R() * 0.25; k.box(fx - 0.006, base + 0.3, fz - 0.006, fx + 0.006, h, fz + 0.006, [0.25, 0.5, 0.2]); k.box(fx - 0.04, h, fz - 0.04, fx + 0.04, h + 0.07, fz + 0.04, sh(fc, 0.9 + R() * 0.2)); }
    k.box(x - 0.1, base + 0.3, z - 0.1, x + 0.1, base + 0.45, z + 0.1, [0.3, 0.55, 0.25]);
  }
  SHOPGEN.florist = function (k, d, R) {
    var c = shopShell(k, d, R, { W: 7 + Math.floor(R() * 3), D: 10 + Math.floor(R() * 3), floor: [0.62, 0.55, 0.5], fm: 'tile', wall: [0.93, 0.95, 0.9], sign: { bg: '#2e7d32', fg: '#fff', family: 'Georgia, serif' } });
    var x0 = c.x0, x1 = c.x1, D = c.D;
    // tiered stands of buckets along the west wall
    for (var t = 0; t < 3; t++) { var tx0 = x0 + 0.05 + t * 0.4; k.box(tx0, 0, 1.8, tx0 + 0.4, 0.3 + (2 - t) * 0.3, D - 2.0, [0.45, 0.32, 0.2], { solid: true, m: 'wood' }); for (var z = 2.0; z < D - 2.1; z += 0.36) flowers(k, tx0 + 0.2, z, 0.3 + (2 - t) * 0.3, R); }
    // walk-in flower cooler along the east wall: glass doors (frames), lit back, shelves of bouquets
    var cx0 = x1 - 1.1; k.box(x1 - 0.03, 0.1, 2.5, x1 - 0.01, 2.3, D - 1.6, [0.85, 0.95, 1.0], { glow: true }); k.cbox(cx0, 0, 2.5, x1, 2.5, D - 1.6);
    for (var lv = 0; lv < 3; lv++) { var ly = 0.1 + lv * 0.7; k.box(cx0 + 0.15, ly, 2.55, x1 - 0.05, ly + 0.04, D - 1.65, STEEL); for (var z2 = 2.75; z2 < D - 1.8; z2 += 0.34) flowers(k, x1 - 0.45, z2, ly + 0.04, R); }
    k.box(cx0, 2.3, 2.5, x1, 2.5, D - 1.6, [0.9, 0.9, 0.9]); for (var m = 2.5; m <= D - 1.6 + 0.01; m += (D - 4.1) / 3) k.box(cx0 - 0.03, 0, m - 0.03, cx0 + 0.03, 2.3, m + 0.03, [0.3, 0.3, 0.32]); k.box(cx0 - 0.03, 0, 2.5, cx0 + 0.03, 0.1, D - 1.6, [0.3, 0.3, 0.32]);
    k.sign('FRESH CUT', cx0 - 0.04, 2.4, (D + 0.9) / 2, 1.4, 0.18, [-1, 0, 0], { bg: '#2e7d32', fg: '#fff' });
    // work table with paper rolls and ribbon, counter, plants
    k.table(0.0, D - 1.4, 2.0, 0.9, 0.9, [0.5, 0.36, 0.22]); for (var r = 0; r < 4; r++) k.cyl(-0.8 + r * 0.18, D - 1.7, 0.06, 0.9, 1.7, pick(R, [[0.95, 0.9, 0.85], [0.85, 0.75, 0.6], [0.9, 0.6, 0.7], [0.75, 0.85, 0.75]]), { n: 8 });
    for (var rb = 0; rb < 3; rb++) k.cyl(0.3 + rb * 0.2, D - 1.3, 0.07, 0.9, 0.97, pick(R, BRIGHT), { n: 8 }); k.box(0.6, 0.9, D - 1.7, 0.75, 0.92, D - 1.55, CHROME);
    counter(k, -1.2, 3.0, 1.2, 3.6, [0.4, 0.55, 0.35]); register(k, 0.6, 3.3); flowers(k, -0.6, 3.3, 1.06, R); clerk(k, 0, 4.2, [0.25, 0.5, 0.3]);
    k.plant(x0 + 0.5, 1.0, 1.3); k.plant(x1 - 0.5, 1.0, 1.1); k.plant(-1.5, D - 0.5, 1.2); for (var hp = 0; hp < 3; hp++) { var hx = -1.5 + hp * 1.5; k.box(hx - 0.005, c.H - 0.8, 1.8 - 0.005, hx + 0.005, c.H, 1.8 + 0.005, DARK); k.cyl(hx, 1.8, 0.15, c.H - 1.0, c.H - 0.8, [0.6, 0.4, 0.25], { n: 8 }); k.box(hx - 0.22, c.H - 1.25, 1.58, hx + 0.22, c.H - 0.95, 2.02, [0.25, 0.55, 0.25]); }
    k.spawn = [0, 1.4];
  };
  SHOPGEN.nails = function (k, d, R) {
    var c = shopShell(k, d, R, { W: 8 + Math.floor(R() * 3), D: 12 + Math.floor(R() * 3), floor: [0.95, 0.93, 0.92], fm: 'tile', wall: [0.95, 0.85, 0.88], lamp: [1, 1, 1], sign: { bg: '#ad1457', fg: '#fff', font: 'italic bold ' } });
    var x0 = c.x0, x1 = c.x1, D = c.D;
    // polish wall at the back
    var pw = Math.min(c.W - 1.2, 5); k.box(-pw / 2, 0.8, D - 0.12, pw / 2, 2.5, D - 0.02, [0.98, 0.98, 0.98]);
    for (var r = 0; r < 8; r++) { var y = 0.86 + r * 0.205; k.box(-pw / 2, y - 0.01, D - 0.2, pw / 2, y, D - 0.12, [0.9, 0.9, 0.92]); for (var x = -pw / 2 + 0.03; x < pw / 2 - 0.04; x += 0.065) { var pc = pick(R, [[0.85, 0.1, 0.15], [0.95, 0.4, 0.6], [0.6, 0.1, 0.3], [0.95, 0.75, 0.75], [0.3, 0.1, 0.4], [0.1, 0.1, 0.1], [0.95, 0.95, 0.95], [0.9, 0.5, 0.2], [0.2, 0.5, 0.8], [0.4, 0.7, 0.5], [0.85, 0.7, 0.3]]); k.box(x, y, D - 0.19, x + 0.035, y + 0.08, D - 0.15, pc); k.box(x + 0.01, y + 0.08, D - 0.18, x + 0.025, y + 0.12, D - 0.16, DARK); } }
    k.sign('NAILS  SPA  WAXING', 0, 2.75, D - 0.04, 3, 0.3, [0, 0, -1], { bg: '#fff', fg: '#ad1457' });
    // manicure tables along the west wall
    for (var m = 0; m < 4; m++) { var mz = 2.6 + m * 1.6; if (mz > D - 1.6) break; var tf = F(k, x0 + 0.9, mz, 'e');
      tf.box(-0.3, 0.3, -0.55, 0.55, 0.72, 0.76, [0.95, 0.95, 0.95]); tf.box(-0.28, 0.28, -0.53, -0.4, 0, 0.72, [0.9, 0.9, 0.92]); tf.box(-0.28, 0.28, 0.4, 0.53, 0, 0.72, [0.9, 0.9, 0.92]); tf.col(-0.3, 0.3, -0.55, 0.55, 0, 0.76);
      tf.box(-0.12, 0.12, -0.05, 0.15, 0.76, 0.8, [0.98, 0.85, 0.88]); tf.box(0.12, 0.2, -0.5, -0.42, 0.76, 1.1, [0.9, 0.9, 0.9]); tf.box(0.0, 0.2, -0.5, -0.3, 1.08, 1.12, [1, 1, 0.95], { glow: true });
      for (var b = 0; b < 5; b++) tf.box(-0.25 + b * 0.05, -0.22 + b * 0.05, 0.3, 0.33, 0.76, 0.84, pick(R, [[0.85, 0.1, 0.15], [0.95, 0.4, 0.6], [0.6, 0.1, 0.3], [0.1, 0.1, 0.1]]));
      k.chair(x0 + 0.35, mz, 'e', [0.15, 0.15, 0.17]); k.chair(x0 + 1.45, mz, 'w', [0.9, 0.9, 0.92]); }
    // pedicure thrones on a platform along the east wall, with foot basins
    var pz0 = 2.6, pz1 = Math.min(D - 1.2, 2.6 + 3 * 1.4); k.box(x1 - 1.3, 0, pz0 - 0.5, x1 - 0.02, 0.4, pz1, [0.85, 0.8, 0.75], { solid: true, m: 'tile' });
    for (var p = pz0 + 0.2; p < pz1 - 0.5; p += 1.4) { var pf = F(k, x1 - 0.65, p, 'w'); pf.box(-0.4, 0.4, -0.4, 0.4, 0.4, 0.85, [0.2, 0.15, 0.12]); pf.box(-0.36, 0.36, -0.3, 0.4, 0.85, 0.98, [0.25, 0.18, 0.15]); pf.box(-0.36, 0.36, -0.4, -0.25, 0.85, 1.6, [0.25, 0.18, 0.15]); pf.box(-0.42, -0.32, -0.4, 0.4, 0.85, 1.12, [0.2, 0.15, 0.12]); pf.box(0.32, 0.42, -0.4, 0.4, 0.85, 1.12, [0.2, 0.15, 0.12]); pf.col(-0.42, 0.42, -0.4, 0.4, 0, 1.2);
      var bb = pf.P(0, 0.95); k.box(bb[0] - 0.28, 0, bb[1] - 0.25, bb[0] + 0.28, 0.3, bb[1] + 0.25, WHITE, { solid: true }); k.box(bb[0] - 0.22, 0.24, bb[1] - 0.19, bb[0] + 0.22, 0.301, bb[1] + 0.19, [0.55, 0.75, 0.9]); k.stool(bb[0] - 0.75, bb[1], [0.9, 0.9, 0.92]); }
    counter(k, x1 - 2.6, 1.2, x1 - 1.4, 1.9, [0.95, 0.95, 0.95], [0.9, 0.75, 0.8]); register(k, x1 - 2.0, 1.5); sofaF(k, x0 + 0.5, 1.4, 'e', 1.6, [0.85, 0.85, 0.88], [0.9, 0.6, 0.7]); k.plant(x1 - 0.5, 0.8, 1); clerk(k, x1 - 2.0, 2.3, [0.95, 0.6, 0.75]);
    k.spawn = [0, 1.4];
  };
  function bagel(k, x, z, y, col) { k.cyl(x, z, 0.055, y, y + 0.035, col, { n: 8 }); }
  SHOPGEN.bagels = function (k, d, R) {
    var c = shopShell(k, d, R, { W: 7 + Math.floor(R() * 4), D: 11 + Math.floor(R() * 3), floor: [0.9, 0.9, 0.88], fm: 'check', wall: [0.96, 0.92, 0.8], sign: { bg: '#e65100', fg: '#fff' } });
    var x0 = c.x0, x1 = c.x1, D = c.D, cz = D - 3.0, kinds = [['PLAIN', [0.85, 0.65, 0.38]], ['SESAME', [0.9, 0.75, 0.48]], ['EVERYTHING', [0.6, 0.45, 0.3]], ['POPPY', [0.45, 0.38, 0.32]], ['CINNAMON', [0.62, 0.36, 0.2]], ['ONION', [0.8, 0.6, 0.35]], ['PUMPERNICKEL', [0.32, 0.2, 0.14]], ['EGG', [0.95, 0.75, 0.35]]];
    // wire bins of bagels on the back wall
    var nb = Math.min(8, Math.floor((c.W - 1.2) / 0.75)); for (var i = 0; i < nb * 2; i++) { var bx = x0 + 0.6 + (i % nb) * 0.75, by = 1.1 + Math.floor(i / nb) * 0.55, kd = kinds[i % kinds.length];
      k.box(bx, by, D - 0.55, bx + 0.65, by + 0.03, D - 0.05, STEEL); k.box(bx, by, D - 0.57, bx + 0.65, by + 0.18, D - 0.55, STEEL);
      for (var bb = 0; bb < 9; bb++) bagel(k, bx + 0.1 + (bb % 3) * 0.22, D - 0.45 + Math.floor(bb / 3) * 0.13, by + 0.03 + (bb % 2) * 0.03, sh(kd[1], 0.92 + R() * 0.15));
      k.sign(kd[0], bx + 0.325, by - 0.06, D - 0.58, 0.6, 0.09, [0, 0, -1], { bg: '#fff', fg: '#bf360c' }); }
    // the counter: cream cheese case, slicer, register
    counter(k, x0 + 0.6, cz, x1 - 0.6, cz + 0.7, [0.6, 0.35, 0.2]); for (var t = 0; t < 8; t++) { var tx = x0 + 1.0 + t * 0.32; if (tx > x1 - 2.0) break; k.box(tx - 0.13, 1.06, cz + 0.15, tx + 0.13, 1.1, cz + 0.45, STEEL); k.box(tx - 0.11, 1.1, cz + 0.17, tx + 0.11, 1.14, cz + 0.43, pick(R, [[0.97, 0.96, 0.92], [0.95, 0.8, 0.8], [0.85, 0.9, 0.75], [0.98, 0.9, 0.75]])); }
    k.box(x0 + 0.9, 1.3, cz + 0.05, x1 - 2.0, 1.33, cz + 0.6, [0.85, 0.92, 0.95]); for (var g = x0 + 0.9; g < x1 - 1.95; g += 0.8) k.box(g, 1.06, cz + 0.55, g + 0.02, 1.33, cz + 0.6, CHROME);
    register(k, x1 - 1.1, cz + 0.35); k.box(x1 - 1.9, 1.06, cz + 0.1, x1 - 1.4, 1.3, cz + 0.55, STEEL); k.cyl(x1 - 1.65, cz + 0.33, 0.14, 1.3, 1.32, [0.85, 0.85, 0.88], { n: 10 });
    menuBoard(k, 0, D - 0.04, Math.min(c.W - 1, 4.5), 'BAGELS  SCHMEARS  COFFEE', ['BAGEL W/ CC $3.50', 'BEC $5.95', 'LOX $11', 'COFFEE $2'], { bg: '#212121', fg: '#ffcc80' });
    clerk(k, -0.4, D - 1.3, [0.9, 0.9, 0.9]); clerk(k, 1.0, D - 1.6, [0.9, 0.5, 0.1]);
    k.box(x1 - 0.5, 1.0, 2.0, x1 - 0.05, 1.04, D - 4.0, [0.55, 0.38, 0.22]); for (var u = 0; u < 3; u++) k.cyl(x1 - 0.27, 2.4 + u * 0.4, 0.1, 1.04, 1.5, STEEL, { n: 8 });
    k.box(x0 + 0.05, 1.05, 1.6, x0 + 0.45, 1.1, D - 3.6, [0.55, 0.38, 0.22]); for (var s = 2.0; s < D - 3.8; s += 0.7) k.stool(x0 + 0.75, s, [0.85, 0.3, 0.1]);
    cooler(k, x1 - 0.7, D - 3.8, x1 - 0.05, D - 3.2, 'w', R);
    k.spawn = [0, 1.4];
  };
  SHOPGEN.bakery = function (k, d, R) {
    var c = shopShell(k, d, R, { W: 7 + Math.floor(R() * 4), D: 11 + Math.floor(R() * 3), floor: [0.6, 0.45, 0.32], fm: 'wood', wall: [0.95, 0.9, 0.82], lamp: [1, 0.9, 0.72], sign: { bg: '#4e342e', fg: '#ffe0b2', family: 'Georgia, serif' } });
    var x0 = c.x0, x1 = c.x1, D = c.D, cz = D - 3.0, cw = Math.min(c.W - 2.4, 4.0);
    // pastry case: open-front shelves of pastries behind frame bars, glass top
    k.box(-cw / 2, 0, cz, cw / 2, 0.35, cz + 0.8, [0.35, 0.22, 0.14], { solid: true }); k.box(-cw / 2, 0.35, cz + 0.6, cw / 2, 1.3, cz + 0.8, [0.35, 0.22, 0.14]); k.cbox(-cw / 2, 0, cz, cw / 2, 1.3, cz + 0.8);
    k.box(-cw / 2, 0.35, cz - 0.02, cw / 2, 0.42, cz + 0.02, CHROME); k.box(-cw / 2, 1.28, cz - 0.02, cw / 2, 1.32, cz + 0.6, [0.85, 0.92, 0.95]); for (var g = -cw / 2; g <= cw / 2 + 0.01; g += cw / 4) k.box(g - 0.015, 0.35, cz - 0.02, g + 0.015, 1.3, cz + 0.02, CHROME);
    for (var lv = 0; lv < 2; lv++) { var ly = 0.42 + lv * 0.42; k.box(-cw / 2 + 0.03, ly, cz + 0.05, cw / 2 - 0.03, ly + 0.02, cz + 0.58, [0.95, 0.95, 0.95]); k.box(-cw / 2 + 0.03, ly + 0.3, cz + 0.05, cw / 2 - 0.03, ly + 0.32, cz + 0.58, [1, 0.95, 0.85], { glow: true });
      for (var x = -cw / 2 + 0.1; x < cw / 2 - 0.12; x += 0.16) for (var z = cz + 0.12; z < cz + 0.5; z += 0.16) { var pc = pick(R, [[0.85, 0.6, 0.3], [0.6, 0.35, 0.2], [0.95, 0.85, 0.6], [0.85, 0.3, 0.35], [0.95, 0.95, 0.9], [0.45, 0.25, 0.15]]); if (R() < 0.5) k.box(x - 0.05, ly + 0.02, z - 0.04, x + 0.05, ly + 0.07, z + 0.04, pc); else k.cyl(x, z, 0.05, ly + 0.02, ly + 0.08, pc, { n: 8 }); } }
    // cakes on stands on the counter, espresso machine, grinder, cups
    counter(k, x1 - 1.6, cz, x1 - 0.6, cz + 0.8, [0.35, 0.22, 0.14]); register(k, x1 - 1.1, cz + 0.4);
    k.box(x0 + 0.6, 0, D - 0.75, x1 - 0.6, 0.95, D - 0.05, [0.35, 0.22, 0.14], { solid: true }); k.box(x0 + 0.6, 0.95, D - 0.75, x1 - 0.6, 0.99, D - 0.05, [0.85, 0.85, 0.82]);
    k.box(-0.5, 0.99, D - 0.6, 0.3, 1.45, D - 0.15, STEEL); k.box(-0.45, 1.1, D - 0.62, 0.25, 1.15, D - 0.6, CHROME); k.box(-0.3, 1.45, D - 0.5, 0.1, 1.55, D - 0.2, [0.95, 0.95, 0.95]); k.box(0.5, 0.99, D - 0.5, 0.7, 1.35, D - 0.25, DARK); k.box(0.53, 1.35, D - 0.47, 0.67, 1.5, D - 0.28, [0.4, 0.25, 0.15]);
    for (var cs = 0; cs < 4; cs++) k.cyl(x0 + 1.0 + cs * 0.15, D - 0.4, 0.05, 0.99, 1.2, [0.95, 0.95, 0.95], { n: 8 });
    for (var ck = 0; ck < 2; ck++) { var kx = x0 + 0.9 + ck * 0.5; k.cyl(kx, cz + 0.4, 0.04, 0, 1.06, [0.4, 0.4, 0.42]); }
    // bread rack on the west wall
    var bf = F(k, x0 + 0.25, cz - 1.5, 'e'); bf.box(-0.9, 0.9, -0.25, -0.22, 0, 2.0, [0.4, 0.26, 0.15], { m: 'wood' }); bf.col(-0.9, 0.9, -0.25, 0.25, 0, 2.0);
    for (var bl = 0; bl < 4; bl++) { var by = 0.5 + bl * 0.4; bf.box(-0.9, 0.9, -0.22, 0.25, by, by + 0.03, [0.45, 0.3, 0.18], { m: 'wood' }); for (var lo = -0.8; lo < 0.75; lo += 0.32) bf.box(lo, lo + 0.26, -0.15, 0.15, by + 0.03, by + 0.14, pick(R, [[0.78, 0.55, 0.3], [0.65, 0.42, 0.22], [0.88, 0.7, 0.42], [0.4, 0.26, 0.16]])); }
    menuBoard(k, 0, D - 0.04, Math.min(c.W - 1, 4.5), 'COFFEE & BAKERY', ['LATTE $4.50', 'CROISSANT $3.75', 'SOURDOUGH $8'], { bg: '#3e2723', fg: '#ffe0b2' });
    for (var ct = 0; ct < 4; ct++) { var tx = (ct % 2 ? 1 : -1) * c.W / 4, tz = 2.0 + Math.floor(ct / 2) * 2.0; if (tz > cz - 1.2) continue; k.cyl(tx, tz, 0.4, 0.72, 0.76, [0.9, 0.88, 0.85], { n: 12 }); k.cyl(tx, tz, 0.05, 0, 0.72, DARK, { solid: true }); k.chair(tx - 0.65, tz, 'e', [0.45, 0.3, 0.2]); k.chair(tx + 0.65, tz, 'w', [0.45, 0.3, 0.2]); }
    clerk(k, -0.6, D - 1.3, [0.3, 0.2, 0.15]); k.plant(x1 - 0.5, 1.0);
    k.spawn = [0, 1.4];
  };
  function glasses(f, u, y, v, col) { f.box(u - 0.07, u - 0.01, v, v + 0.01, y, y + 0.035, col); f.box(u + 0.01, u + 0.07, v, v + 0.01, y, y + 0.035, col); f.box(u - 0.01, u + 0.01, v, v + 0.01, y + 0.02, y + 0.03, col); }
  SHOPGEN.optician = function (k, d, R) {
    var c = shopShell(k, d, R, { W: 7 + Math.floor(R() * 3), D: 12 + Math.floor(R() * 3), floor: [0.85, 0.82, 0.78], fm: 'wood', wall: [0.97, 0.97, 0.97], lamp: [1, 1, 1], sign: { bg: '#fff', fg: '#263238' } });
    var x0 = c.x0, x1 = c.x1, D = c.D, ez = D - 3.6;
    // lit frame walls on both sides
    [[x0, 'e'], [x1, 'w']].forEach(function (s) { var L = ez - 2.4, f = F(k, s[0], 1.8 + L / 2, s[1]); f.box(-L / 2, L / 2, 0, 0.03, 0.9, 2.3, [0.96, 0.96, 0.96], { glow: true });
      for (var r = 0; r < 6; r++) { var y = 1.0 + r * 0.22; f.box(-L / 2, L / 2, 0.03, 0.16, y - 0.012, y, [0.98, 0.98, 0.98]); for (var u = -L / 2 + 0.12; u < L / 2 - 0.1; u += 0.2) glasses(f, u, y + 0.02, 0.06, pick(R, [[0.08, 0.08, 0.08], [0.45, 0.25, 0.12], [0.75, 0.6, 0.3], [0.2, 0.3, 0.6], [0.7, 0.1, 0.15], [0.7, 0.7, 0.72]])); } });
    k.sign('DESIGNER FRAMES', x0 + 0.06, 2.55, ez / 2 + 0.6, 1.8, 0.25, [1, 0, 0], { bg: '#263238', fg: '#fff' });
    // fitting tables with mirrors
    for (var t = 0; t < 2; t++) { var tz = 3.2 + t * 2.4; if (tz > ez - 1.0) break; k.table(0, tz, 1.4, 0.7, 0.75, [0.95, 0.95, 0.95]); k.box(-0.15, 0.75, tz - 0.05, 0.15, 1.15, tz + 0.0, [0.72, 0.8, 0.86], { glow: true }); k.box(-0.03, 0.75, tz, 0.03, 0.9, tz + 0.04, CHROME); k.chair(0, tz - 0.6, 'n', [0.15, 0.15, 0.17]); k.chair(0, tz + 0.6, 's', [0.15, 0.15, 0.17]); }
    // exam room at the back behind a door: chair, refractor, eye chart
    pdoor(k, x0, ez, x1, ez, c.H, [0.92, 0.92, 0.92], [x1 - 1.8, x1 - 0.95], { side: 1, hinge: 'hi' });
    var ef = F(k, 0, ez + 1.6, 's'); ef.box(-0.35, 0.35, -0.35, 0.35, 0, 0.5, [0.15, 0.15, 0.17]); ef.box(-0.32, 0.32, -0.3, 0.35, 0.5, 0.62, [0.2, 0.2, 0.22]); ef.box(-0.32, 0.32, 0.25, 0.4, 0.62, 1.4, [0.2, 0.2, 0.22]); ef.col(-0.35, 0.4, -0.35, 0.4, 0, 1.0);
    ef.box(0.5, 0.58, 0.0, 0.08, 0, 1.6, STEEL); ef.box(-0.2, 0.58, -0.45, -0.35, 1.5, 1.56, STEEL); ef.box(-0.22, 0.22, -0.55, -0.42, 1.3, 1.5, DARK); ef.box(-0.14, -0.06, -0.56, -0.55, 1.36, 1.44, [0.5, 0.7, 0.9], { glow: true }); ef.box(0.06, 0.14, -0.56, -0.55, 1.36, 1.44, [0.5, 0.7, 0.9], { glow: true });
    k.sign('E\nF P\nT O Z\nL P E D\nP E C F D', 0, 1.6, ez + 0.08, 0.6, 0.9, [0, 0, 1], { bg: '#ffffff', fg: '#000', border: '#ddd' }); k.box(x1 - 1.4, 0, D - 0.6, x1 - 0.2, 0.75, D - 0.05, [0.9, 0.9, 0.9], { solid: true }); k.lightPanel(0, ez + 1.6, c.H, 0.8, 0.8);
    counter(k, x1 - 2.4, 1.4, x1 - 1.4, 2.4, [0.95, 0.95, 0.95], [0.3, 0.35, 0.4]); register(k, x1 - 1.9, 1.9); clerk(k, x1 - 0.8, 1.9, [0.95, 0.95, 0.95]); k.plant(x0 + 0.5, 1.0);
    k.spawn = [0, 1.4];
  };
  SHOPGEN.shoerepair = function (k, d, R) {
    var c = shopShell(k, d, R, { W: 6 + Math.floor(R() * 3), D: 9 + Math.floor(R() * 3), floor: [0.5, 0.42, 0.35], fm: 'tile', wall: [0.82, 0.78, 0.7], light: 0.92, sign: { bg: '#4e342e', fg: '#ffd54f' } });
    var x0 = c.x0, x1 = c.x1, D = c.D, cz = 3.2;
    counter(k, x0 + 1.4, cz, x1 - 0.05, cz + 0.6, [0.45, 0.3, 0.18]); register(k, 0.6, cz + 0.3); for (var t = 0; t < 4; t++) k.box(-0.6 + t * 0.14, 1.06, cz + 0.1, -0.52 + t * 0.14, 1.08, cz + 0.4, [0.95, 0.9, 0.6]);
    k.sign('SHOE REPAIR  SHINE  KEYS', 0.4, 2.6, cz + 0.3, 2.6, 0.32, [0, 0, -1], { bg: '#ffd54f', fg: '#3e2723' });
    // shelves of repaired shoes waiting with their tickets
    var sf = F(k, 0, D - 0.2, 's'), L = c.W - 1.0; sf.box(-L / 2, L / 2, -0.2, -0.17, 0, 2.3, [0.4, 0.28, 0.18], { m: 'wood' }); sf.col(-L / 2, L / 2, -0.2, 0.2, 0, 2.3);
    for (var r = 0; r < 6; r++) { var y = 0.2 + r * 0.36; sf.box(-L / 2, L / 2, -0.17, 0.2, y, y + 0.025, [0.45, 0.3, 0.18], { m: 'wood' }); for (var u = -L / 2 + 0.1; u < L / 2 - 0.3; u += 0.32 + R() * 0.1) { var sc = pick(R, [[0.1, 0.1, 0.1], [0.4, 0.22, 0.1], [0.55, 0.35, 0.2], [0.7, 0.1, 0.12], [0.85, 0.8, 0.7]]); [0, 0.13].forEach(function (o) { sf.box(u + o, u + o + 0.1, -0.1, 0.15, y + 0.025, y + 0.06, DARK); sf.box(u + o + 0.005, u + o + 0.095, -0.08, 0.06, y + 0.06, y + 0.15, sc); }); sf.box(u + 0.05, u + 0.12, 0.15, 0.16, y + 0.06, y + 0.12, [0.95, 0.9, 0.6]); } }
    // finishing machine with brushes, patcher, workbench
    var mf = F(k, x0 + 0.4, cz + 2.0, 'e'); mf.box(-1.0, 1.0, -0.35, 0.3, 0, 0.95, [0.3, 0.32, 0.3]); mf.col(-1.0, 1.0, -0.35, 0.3, 0, 1.3); for (var b = 0; b < 5; b++) { var p = mf.P(-0.8 + b * 0.38, 0.05); k.cyl(p[0], p[1], 0.11, 0.95, 1.15, b % 2 ? DARK : [0.6, 0.45, 0.3], { n: 8 }); } mf.box(-1.0, 1.0, -0.35, -0.2, 0.95, 1.5, [0.28, 0.3, 0.28]);
    k.table(1.0, cz + 2.0, 1.4, 0.7, 0.9, [0.45, 0.32, 0.2]); k.box(0.6, 0.9, cz + 1.8, 0.9, 1.3, cz + 2.1, [0.2, 0.2, 0.22]); k.box(0.6, 1.25, cz + 1.8, 1.2, 1.32, cz + 1.95, [0.2, 0.2, 0.22]); k.box(1.2, 0.9, cz + 1.9, 1.5, 0.95, cz + 2.1, [0.35, 0.2, 0.1]); k.stool(1.0, cz + 2.6, [0.2, 0.2, 0.22]);
    pegWall(k, 'z', x1, 'w', cz + 0.8, D - 0.8, R);
    // two shoe-shine chairs up front
    k.box(x0 + 0.05, 0, 1.2, x0 + 0.9, 0.45, cz - 0.1, [0.4, 0.28, 0.18], { solid: true, m: 'wood' }); for (var s = 0; s < 2; s++) { var sz = 1.6 + s * 0.9; if (sz > cz - 0.5) break; armchair(k, x0 + 0.47, sz, 'e', [0.5, 0.12, 0.1]); k.box(x0 + 1.0, 0.25, sz - 0.2, x0 + 1.15, 0.45, sz + 0.2, STEEL); }
    clerk(k, -0.3, cz + 1.1, [0.35, 0.25, 0.2]);
    k.spawn = [0, 1.4];
  };
  SHOPGEN.thai = function (k, d, R) {
    var c = shopShell(k, d, R, { W: 8 + Math.floor(R() * 3), D: 13 + Math.floor(R() * 3), floor: [0.35, 0.22, 0.14], fm: 'wood', wall: [0.62, 0.15, 0.12], light: 0.95, lamp: [1, 0.85, 0.6], sign: { bg: '#b8860b', fg: '#fff8e1', family: 'Georgia, serif' } });
    var x0 = c.x0, x1 = c.x1, D = c.D, kz = D - 2.8;
    // kitchen pass at the back with woks over burners and heat lamps
    k.part(x0, kz, x1, kz, c.H, [0.95, 0.92, 0.85], [-1.2, 1.2]); k.box(-1.2, 1.1, kz - 0.25, 1.2, 1.16, kz + 0.25, STEEL); k.cbox(-1.2, 0, kz - 0.25, 1.2, 1.16, kz + 0.25); k.box(-1.2, 0, kz - 0.06, 1.2, 1.1, kz + 0.06, [0.95, 0.92, 0.85]);
    for (var hl = -0.8; hl <= 0.81; hl += 0.8) k.box(hl - 0.15, 1.6, kz - 0.15, hl + 0.15, 1.68, kz + 0.15, [1, 0.45, 0.2], { glow: true });
    k.box(-1.8, 0, D - 0.75, 1.8, 0.9, D - 0.05, STEEL, { solid: true }); for (var w = 0; w < 3; w++) { var wx = -1.2 + w * 1.2; k.cyl(wx, D - 0.4, 0.22, 0.9, 0.92, [0.15, 0.15, 0.15], { n: 10 }); k.cyl(wx, D - 0.4, 0.2, 0.92, 1.02, [0.2, 0.2, 0.22], { n: 10 }); k.box(wx + 0.18, 0.98, D - 0.42, wx + 0.45, 1.0, D - 0.38, DARK); } k.box(-1.8, 1.7, D - 0.75, 1.8, 1.85, D - 0.05, STEEL); clerk(k, 0, D - 1.3, [0.95, 0.95, 0.95]);
    // dining room: tables, booth along the east wall, lanterns
    for (var b = 0; b < 4; b++) { var bz = 1.9 + b * 1.7; if (bz > kz - 1.0) break; sofaF(k, x1 - 0.42, bz - 0.55, 'w', 1.0, [0.7, 0.55, 0.15]); sofaF(k, x1 - 0.42, bz + 0.55, 'w', 1.0, [0.7, 0.55, 0.15]); k.table(x1 - 1.3, bz, 0.7, 0.9, 0.75, [0.25, 0.15, 0.1]); k.chair(x1 - 1.95, bz, 'e', [0.25, 0.15, 0.1]); }
    for (var t = 0; t < 3; t++) { var tz = 2.4 + t * 2.0; if (tz > kz - 1.2) break; var tx = x0 + 1.6; k.table(tx, tz, 0.9, 0.9, 0.75, [0.25, 0.15, 0.1]); k.chair(tx - 0.65, tz, 'e', [0.25, 0.15, 0.1]); k.chair(tx + 0.65, tz, 'w', [0.25, 0.15, 0.1]); k.chair(tx, tz - 0.65, 'n', [0.25, 0.15, 0.1]); k.chair(tx, tz + 0.65, 's', [0.25, 0.15, 0.1]); k.cyl(tx, tz, 0.08, 0.75, 0.83, [0.95, 0.95, 0.95], { n: 8 }); k.cyl(tx + 0.2, tz + 0.1, 0.03, 0.75, 0.9, [0.8, 0.2, 0.1], { n: 6 }); }
    for (var l = 0; l < 6; l++) { var lx = (l % 2 ? 1 : -1) * c.W / 4, lz = 1.8 + Math.floor(l / 2) * 2.4; if (lz > kz - 0.5) continue; k.box(lx - 0.005, c.H - 0.6, lz - 0.005, lx + 0.005, c.H, lz + 0.005, DARK); k.cyl(lx, lz, 0.18, c.H - 0.95, c.H - 0.6, pick(R, [[1, 0.25, 0.15], [1, 0.6, 0.15]]), { glow: true, n: 10 }); }
    for (var a = 0; a < 3; a++) wallArt(k, x0 + 0.01, 2.2 + a * 2.2, 'e', 0.8, 0.6, 1.8, R);
    counter(k, x0 + 0.05, 1.2, x0 + 0.8, 1.9, [0.45, 0.3, 0.12], [0.75, 0.6, 0.25]); register(k, x0 + 0.42, 1.55);
    menuBoard(k, 0, kz - 0.07, Math.min(c.W - 1, 4), 'THAI KITCHEN', ['PAD THAI $13', 'GREEN CURRY $14', 'TOM YUM $9', 'THAI ICED TEA $4'], { bg: '#1b0f08', fg: '#ffcc80' });
    k.plant(x1 - 0.5, 0.8, 1.1); k.plant(x0 + 1.2, 0.8, 0.9);
    k.spawn = [0, 1.4];
  };
  SHOPGEN.deli = function (k, d, R) {
    var c = shopShell(k, d, R, { W: 8 + Math.floor(R() * 3), D: 12 + Math.floor(R() * 3), floor: [0.9, 0.9, 0.9], fm: 'check', wall: [0.93, 0.88, 0.7], sign: { bg: '#c62828', fg: '#fff' } });
    var x0 = c.x0, x1 = c.x1, D = c.D, dz = D - 2.4;
    for (var a = 0; a < 2; a++) { var ax = -1.4 + a * 2.0; k.shelf(ax - 0.35, 3.4, ax + 0.35, dz - 1.4, 1.7, [0.85, 0.85, 0.85], R, null, 4); }
    cooler(k, x1 - 0.7, 3.0, x1 - 0.05, dz - 0.4, 'w', R);
    // deli counter: case of cold cuts and cheeses, slicer, sandwich board
    var dx0 = x0 + 0.6, dx1 = x1 - 1.6; k.box(dx0, 0, dz, dx1, 0.5, dz + 0.75, [0.85, 0.86, 0.88], { solid: true }); k.box(dx0, 0.5, dz + 0.55, dx1, 1.25, dz + 0.75, [0.85, 0.86, 0.88]); k.cbox(dx0, 0, dz, dx1, 1.25, dz + 0.75);
    k.box(dx0, 1.23, dz - 0.02, dx1, 1.27, dz + 0.55, [0.85, 0.92, 0.95]); for (var g = dx0; g <= dx1 + 0.01; g += (dx1 - dx0) / 4) k.box(g - 0.015, 0.5, dz - 0.02, g + 0.015, 1.25, dz + 0.02, CHROME); k.box(dx0, 0.5, dz - 0.02, dx1, 0.56, dz + 0.02, CHROME);
    k.box(dx0 + 0.03, 1.15, dz + 0.05, dx1 - 0.03, 1.17, dz + 0.5, [1, 0.97, 0.9], { glow: true });
    for (var x = dx0 + 0.15; x < dx1 - 0.2; x += 0.32) { var mc = pick(R, [[0.9, 0.55, 0.55], [0.85, 0.4, 0.35], [0.95, 0.85, 0.4], [0.98, 0.95, 0.8], [0.75, 0.3, 0.25], [0.9, 0.7, 0.6]]); k.box(x - 0.12, 0.56, dz + 0.1, x + 0.12, 0.7, dz + 0.45, mc); k.box(x - 0.1, 0.56, dz + 0.1, x - 0.06, 0.7, dz + 0.45, sh(mc, 0.8)); k.box(x - 0.13, 0.82, dz + 0.12, x + 0.13, 0.86, dz + 0.42, STEEL); k.box(x - 0.11, 0.86, dz + 0.14, x + 0.11, 0.9, dz + 0.4, pick(R, [[0.95, 0.9, 0.6], [0.4, 0.6, 0.25], [0.9, 0.3, 0.2], [0.95, 0.95, 0.9]])); }
    k.box(dx0 + 0.2, 1.25, dz + 0.55, dx0 + 0.6, 1.5, dz + 0.75, STEEL); k.cyl(dx0 + 0.4, dz + 0.5, 0.15, 1.3, 1.33, [0.85, 0.85, 0.88], { n: 10 });
    menuBoard(k, (dx0 + dx1) / 2, D - 0.04, Math.min(dx1 - dx0, 4.5), 'DELI  HEROS  WRAPS', ['BACON EGG & CHEESE $5', 'CHOPPED CHEESE $8', 'TURKEY CLUB $10', 'COFFEE $1.50'], { bg: '#212121', fg: '#ffeb3b' });
    k.box(x0 + 0.6, 0, D - 0.7, x1 - 1.6, 0.95, D - 0.05, [0.85, 0.86, 0.88], { solid: true }); k.box(x0 + 0.8, 0.95, D - 0.6, x0 + 1.5, 1.2, D - 0.2, STEEL); clerk(k, (dx0 + dx1) / 2, D - 1.2, [0.95, 0.95, 0.95]);
    counter(k, x0 + 0.05, 1.5, x0 + 0.75, 3.2, [0.55, 0.35, 0.2]); register(k, x0 + 0.4, 2.2); k.box(x0 + 0.05, 1.2, 1.5, x0 + 0.35, 2.4, 3.2, [0.3, 0.3, 0.3]); for (var cg = 1.55; cg < 3.15; cg += 0.06) k.box(x0 + 0.35, 1.3, cg, x0 + 0.37, 2.3, cg + 0.05, pick(R, [[0.9, 0.9, 0.9], [0.8, 0.15, 0.15], [0.2, 0.3, 0.6], [0.2, 0.5, 0.3]]));
    k.box(x0 + 0.45, 1.06, 2.75, x0 + 0.65, 1.2, 2.95, [0.9, 0.55, 0.2]); k.box(x0 + 0.5, 1.2, 2.8, x0 + 0.6, 1.3, 2.9, [0.9, 0.55, 0.2]); // the deli cat
    k.spawn = [0, 1.4];
  };
  SHOPGEN.checkcash = function (k, d, R) {
    var c = shopShell(k, d, R, { W: 7 + Math.floor(R() * 3), D: 9 + Math.floor(R() * 3), floor: [0.6, 0.6, 0.62], fm: 'tile', wall: [0.9, 0.92, 0.85], light: 0.95, sign: { bg: '#1b5e20', fg: '#fff' } });
    var x0 = c.x0, x1 = c.x1, D = c.D, tz = Math.round(D * 0.55 * 10) / 10, nW = Math.max(2, Math.min(4, Math.floor(c.W / 2)));
    // teller wall: counter, bulletproof window frames, pass-through trays
    k.box(x0, 0, tz, x1, 1.05, tz + 0.5, [0.25, 0.4, 0.3]); k.box(x0, 1.05, tz - 0.05, x1, 1.1, tz + 0.55, [0.85, 0.85, 0.82]); k.box(x0, 2.45, tz + 0.2, x1, c.H, tz + 0.3, [0.25, 0.4, 0.3]); k.cbox(x0, 0, tz, x1, c.H, tz + 0.5);
    for (var w = 0; w <= nW; w++) { var gx = x0 + w * c.W / nW; k.box(gx - 0.06, 1.1, tz + 0.18, gx + 0.06, 2.45, tz + 0.32, [0.25, 0.4, 0.3]); }
    for (var i = 0; i < nW; i++) { var wx = x0 + (i + 0.5) * c.W / nW; k.box(wx - 0.6, 1.1, tz + 0.24, wx + 0.6, 2.45, tz + 0.26, [0.78, 0.86, 0.9], { glow: true }); k.box(wx - 0.25, 1.1, tz - 0.1, wx + 0.25, 1.15, tz + 0.24, STEEL); k.box(wx - 0.1, 1.55, tz + 0.22, wx + 0.1, 1.62, tz + 0.27, DARK); k.sign('WINDOW ' + (i + 1), wx, 2.3, tz + 0.18, 0.8, 0.2, [0, 0, -1], { bg: '#1b5e20', fg: '#fff' }); }
    k.sign('CHECKS CASHED  MONEY ORDERS  BILL PAY  MONEY TRANSFERS', 0, 2.8, tz + 0.17, Math.min(c.W - 0.4, 6), 0.4, [0, 0, -1], { bg: '#ffeb3b', fg: '#1b5e20' });
    // queue posts and ropes, chairs, ATM, posters
    for (var p = 0; p < 3; p++) { var px = -1.0 + p * 1.0; k.cyl(px, tz - 1.2, 0.15, 0, 0.03, CHROME, { n: 8 }); k.box(px - 0.025, 0.03, tz - 1.225, px + 0.025, 0.95, tz - 1.175, CHROME); if (p < 2) k.box(px, 0.85, tz - 1.21, px + 1.0, 0.88, tz - 1.19, [0.6, 0.1, 0.12]); }
    for (var ch = 0; ch < 3; ch++) k.chair(x0 + 0.5, 1.6 + ch * 0.6, 'e', [0.3, 0.45, 0.75]);
    k.box(x1 - 0.85, 0, tz - 1.0, x1 - 0.05, 1.7, tz - 0.3, [0.3, 0.32, 0.36], { solid: true }); k.box(x1 - 0.86, 1.1, tz - 0.9, x1 - 0.85, 1.45, tz - 0.4, [0.3, 0.6, 0.9], { glow: true }); k.sign('ATM', x1 - 0.86, 1.6, tz - 0.65, 0.4, 0.12, [-1, 0, 0], { bg: '#0d47a1', fg: '#fff' });
    wallArt(k, x0 + 0.01, tz - 1.0, 'e', 0.7, 0.9, 1.6, R);
    // behind the glass: desks and a safe
    k.box(x0 + 0.6, 0, D - 0.9, x0 + 1.5, 1.2, D - 0.1, [0.3, 0.3, 0.32]); k.box(x0 + 0.95, 0.5, D - 0.92, x0 + 1.15, 0.7, D - 0.9, CHROME); for (var dk = 0; dk < nW; dk++) { var dxk = x0 + (dk + 0.5) * c.W / nW; k.box(dxk - 0.5, 0.72, tz + 0.9, dxk + 0.5, 0.76, tz + 1.5, [0.6, 0.5, 0.4]); clerk(k, dxk, tz + 1.0, [0.2, 0.4, 0.3]); }
    k.spawn = [0, 1.4];
  };
  SHOPGEN.dollar = function (k, d, R) {
    var c = shopShell(k, d, R, { W: 8 + Math.floor(R() * 4), D: 13 + Math.floor(R() * 4), floor: [0.88, 0.88, 0.85], fm: 'tile', wall: [0.95, 0.95, 0.9], lamp: [1, 1, 1], sign: { bg: '#ad1457', fg: '#ffeb3b' } });
    var x0 = c.x0, x1 = c.x1, D = c.D, nA = Math.max(2, Math.floor((c.W - 2.6) / 1.8));
    for (var a = 0; a < nA; a++) { var ax = x0 + 1.7 + a * (c.W - 3.4) / Math.max(1, nA - 1); k.shelf(ax - 0.35, 3.0, ax + 0.35, D - 1.6, 1.8, [0.9, 0.9, 0.9], R, null, 5); k.sign(pick(R, ['PARTY', 'KITCHEN', 'CLEANING', 'TOYS', 'SNACKS', 'BEAUTY', 'HARDWARE', 'SCHOOL']), ax, 2.7, 3.0, 1.2, 0.3, [0, 0, -1], { bg: '#ffeb3b', fg: '#ad1457' }); }
    k.wallShelf(x0 + 0.05, 2.0, x0 + 0.6, D - 0.6, 2.2, [0.9, 0.9, 0.9], R, null, 6, 'e'); k.wallShelf(x1 - 0.6, 3.5, x1 - 0.05, D - 0.6, 2.2, [0.9, 0.9, 0.9], R, null, 6, 'w'); k.wallShelf(x0 + 0.8, D - 0.6, x1 - 0.8, D - 0.05, 2.2, [0.9, 0.9, 0.9], R, null, 6, 's');
    k.sign('EVERYTHING 99¢ AND UP', 0, 2.9, D - 0.62, Math.min(c.W - 2, 4), 0.35, [0, 0, -1], { bg: '#ad1457', fg: '#ffeb3b' });
    for (var b = 0; b < 3; b++) { var bx = -0.9 + b * 0.9; k.box(bx - 0.4, 0, 2.0, bx + 0.4, 0.6, 2.6, [0.3, 0.5, 0.8], { solid: true }); for (var t = 0; t < 10; t++) k.box(bx - 0.35 + R() * 0.55, 0.6, 2.05 + R() * 0.4, bx - 0.2 + R() * 0.55, 0.65 + R() * 0.15, 2.15 + R() * 0.4, pick(R, BRIGHT)); }
    counter(k, x1 - 2.0, 1.4, x1 - 1.1, 3.0, [0.85, 0.2, 0.4]); register(k, x1 - 1.55, 2.0); for (var bl = 0; bl < 7; bl++) { var bxx = x1 - 0.7 + (R() - 0.5) * 0.5, bzz = 1.6 + (R() - 0.5) * 0.5, by = 1.9 + R() * 0.6; k.box(bxx - 0.005, 1.06, bzz - 0.005, bxx + 0.005, by, bzz + 0.005, [0.9, 0.9, 0.9]); k.box(bxx - 0.14, by, bzz - 0.14, bxx + 0.14, by + 0.3, bzz + 0.14, pick(R, BRIGHT)); }
    clerk(k, x1 - 0.6, 2.3, [0.85, 0.2, 0.4]);
    k.spawn = [0, 1.4];
  };
  SHOPGEN.closed = function (k, d, R) {
    var c = shopShell(k, d, R, { W: 7 + Math.floor(R() * 4), D: 10 + Math.floor(R() * 4), floor: [0.55, 0.52, 0.48], fm: 'plain', wall: [0.75, 0.73, 0.68], light: 0.7, sign: false });
    var x0 = c.x0, x1 = c.x1, D = c.D;
    k.sign('FOR LEASE  RETAIL SPACE AVAILABLE', 0, 2.2, D - 0.03, Math.min(c.W - 1, 4), 0.5, [0, 0, -1], { bg: '#fff', fg: '#c62828' });
    k.box(x0 + 1, 0.005, 2, x1 - 1.5, 0.012, 5, [0.85, 0.85, 0.8]); ladder(k, x0 + 0.3, 3.0, 'e', 2.4, [0.85, 0.75, 0.2]);
    for (var p = 0; p < 4; p++) k.cyl(x1 - 1.2 + (p % 2) * 0.35, D - 1.2 + Math.floor(p / 2) * 0.35, 0.14, 0, 0.36, [0.95, 0.95, 0.93], { n: 8 });
    k.box(x0 + 0.05, 0, D - 3.5, x0 + 0.5, 1.8, D - 0.6, [0.6, 0.6, 0.6], { solid: true }); k.box(-1.0, 0, D - 2.8, 0.8, 1.0, D - 2.2, [0.5, 0.42, 0.35], { solid: true });
    for (var i = 0; i < 12; i++) { var x = x0 + 0.5 + R() * (c.W - 1), z = 1.6 + R() * (D - 2.6); k.box(x - 0.2, 0, z - 0.15, x + 0.2, 0.1 + R() * 0.3, z + 0.15, pick(R, [[0.6, 0.5, 0.35], [0.4, 0.4, 0.4], [0.75, 0.7, 0.6]])); }
    k.spawn = [0, 1.4];
  };

  // ---- the new rooms replace the v8.8 ones ----
  GEN.apt = function (k, d, R) { aptUnit(k, d, R); k.spawn = [0, 1.4]; };
  GEN.hotelroom = function (k, d, R) { hotelRoom(k, d, R); k.spawn = [0, 1.4]; };
  GEN.house = function (k, d, R) {
    var nt = night(), W = 9, D = 10, H = 2.8, x0 = -W / 2, x1 = W / 2, up = d.floor === 1;
    var wallC = pick(R, [[0.93, 0.9, 0.82], [0.85, 0.88, 0.82], [0.9, 0.86, 0.8], [0.86, 0.88, 0.92]]), fC = pick(R, [[0.7, 0.52, 0.35], [0.55, 0.4, 0.28], [0.78, 0.65, 0.48]]);
    var holes = up ? { s: [{ a0: 1.5, a1: 3.0, y0: 0.9, y1: 2.2 }, { a0: 6.0, a1: 7.5, y0: 0.9, y1: 2.2 }], e: [{ a0: 6, a1: 8, y0: 0.9, y1: 2.2 }], w: [{ a0: 2.5, a1: 3.5, y0: 1.5, y1: 2.2 }] }
      : { w: [{ a0: 2, a1: 4, y0: 0.9, y1: 2.2 }, { a0: 6, a1: 8, y0: 0.9, y1: 2.2 }], e: [{ a0: 2, a1: 4, y0: 0.9, y1: 2.2 }, { a0: 6, a1: 8, y0: 0.9, y1: 2.2 }] };
    k.room(x0, 0, x1, D, H, { floor: fC, fm: up ? 'carpet' : 'wood', wall: wallC, holes: holes });
    if (up) { k.win(x0 + 1.5, 0.9, -0.05, x0 + 3.0, 2.2, -0.02, nt); k.win(x0 + 6.0, 0.9, -0.05, x0 + 7.5, 2.2, -0.02, nt); k.win(x1 + 0.02, 0.9, 6, x1 + 0.05, 2.2, 8, nt); k.win(x0 - 0.05, 1.5, D - 3.5, x0 - 0.02, 2.2, D - 2.5, nt); }
    else { k.win(x0 - 0.05, 0.9, D - 4, x0 - 0.02, 2.2, D - 2, nt); k.win(x0 - 0.05, 0.9, D - 8, x0 - 0.02, 2.2, D - 6, nt); k.win(x1 + 0.02, 0.9, 2, x1 + 0.05, 2.2, 4, nt); k.win(x1 + 0.02, 0.9, 6, x1 + 0.05, 2.2, 8, nt); }
    var sx0 = x1 - 1.1, sx1 = x1 - 0.05;
    if (!up) {
      exitDoor(k, 0, 'leave the house');
      for (var s = 0; s < 10; s++) k.box(sx0, s * 0.27, D - 4.6 + s * 0.42, sx1, (s + 1) * 0.27, D - 4.6 + (s + 1) * 0.42, [0.5, 0.35, 0.22], { m: 'wood' });
      k.box(sx0 - 0.05, 0, D - 4.6, sx0, 2.9, D - 0.05, wallC, { solid: true });
      k.cbox(sx0, 0, D - 4.6, sx1, 2.0, D); k.portal(sx0 - 0.5, D - 4.9, 'go upstairs', function () { go(Object.assign({}, d, { floor: 1 }), 'stairs'); }, 'stairs', -1, 0);
      // living room at the front
      var sofaC = pick(R, [[0.35, 0.4, 0.5], [0.55, 0.35, 0.25], [0.4, 0.4, 0.38], [0.3, 0.45, 0.32]]), wood = [0.4, 0.28, 0.18];
      sofaF(k, x1 - 2.2, 2.6, 'w', 2.4, sofaC, pick(R, BRIGHT)); coffeeTable(k, x1 - 3.6, 2.6, 0.6, 1.1, wood, R); tvStand(k, x0 + 0.25, 2.6, 'e', 1.8, [0.3, 0.22, 0.16], 1.3, nt);
      rug(k, x1 - 4.6, 1.3, x1 - 2.0, 3.9, pick(R, [[0.8, 0.75, 0.65], [0.5, 0.35, 0.3], [0.35, 0.4, 0.5]])); floorLamp(k, x1 - 1.7, 4.2); armchair(k, x0 + 2.3, 4.4, 's', sh(sofaC, 1.15));
      bookcase(k, -2.4, 0.2, 'n', 1.0, 2.0, wood, R); closet(k, 1.9, 0.35, 'n', 1.0, R, { doors: 'swing' }); k.plant(x0 + 0.5, 0.6, 0.9); wallArt(k, x1 - 0.01, 2.6, 'w', 1.2, 0.7, 1.7, R);
      k.part(x0, 5.4, x1 - 1.3, 5.4, H, wallC, [-1.0, 0.6]);
      // kitchen along the back wall, dining table
      kitchenRun(k, x0 + 0.05 + 2.1, D - 0.3, 's', 4.2, [['fridge', 0.9], ['base', 0], ['stove', 0.76], ['base', 0.5], ['sink', 0.8], ['dish', 0.6]], { cab: pick(R, [[0.95, 0.95, 0.94], [0.55, 0.42, 0.3], [0.7, 0.78, 0.72]]) });
      dining(k, -0.6, 7.4, 1.6, 0.95, [0.5, 0.33, 0.2], [0.45, 0.3, 0.18], 'x');
      ceilLight(k, -0.6, 7.4, H, [1, 0.9, 0.7]); ceilLight(k, 0.5, 2.6, H); ceilLight(k, -2.6, D - 1.4, H);
      k.spawn = [0, 1.4];
    } else {
      k.box(sx0, 0, D - 4.6, sx1, 0.05, D - 0.4, [0.5, 0.35, 0.22]); k.box(sx0 - 0.05, 0, D - 4.6, sx0, 1.0, D - 0.4, [0.9, 0.9, 0.9], { solid: true });
      k.portal(sx0 - 0.5, D - 0.9, 'go downstairs', function () { go(Object.assign({}, d, { floor: 0 }), 'stairs'); }, 'stairs', -1, 0);
      houseUp(k, d, R, nt, wallC, sx0, D, H, x0, x1);
      k.spawn = [sx0 - 0.6, D - 1.2];
    }
  };

  var shopV88 = GEN.shop;
  GEN.shop = function (k, d, R) { var g = SHOPGEN[d.sub]; if (g) { g(k, d, R); if (!k.spawn) k.spawn = [0, 1.4]; return; } return shopV88(k, d, R); };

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
    dropStaff(A);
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
      spawnStaff(k, A, spec);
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
  // ---------------- v9.1: real SA peds as shop staff ----------------
  var STAFF_STREET = ['bmyst', 'wmyst', 'hmyst', 'bfyst', 'wfyst', 'hfyst', 'bmori', 'wmori', 'hmori', 'bfori', 'hfori', 'omyst', 'ofyst', 'bmost', 'wmost', 'hmost', 'bmycr', 'wmybu', 'bfybu', 'wfybu'];
  var STAFF_BY = { burger: ['wfyburg', 'wmyburg'], pizza: ['wmypizz'], chicken: ['wmybell', 'wfybell'] };
  var STAFF_BAD = {};
  I.staff = { spawned: 0, failed: 0, bad: STAFF_BAD };
  function staffModel(spec, R) {
    var sub = (spec && (spec.sub || spec.shop || spec.type)) || '';
    var l = STAFF_BY[sub]; if (l && Math.random() < 0.8) { var m = pick(Math.random, l); if (!STAFF_BAD[m]) return m; }
    if (Math.random() < 0.06 && !STAFF_BAD.ryder) return 'ryder';
    for (var i = 0; i < 6; i++) { var n = pick(Math.random, STAFF_STREET); if (!STAFF_BAD[n]) return n; }
    return 'MALE01';
  }
  function saHeading(dx, dz) { return Math.atan2(-dx, -dz) * 180 / Math.PI; } // engine dir (x, z) -> SA heading degrees (0 = north = -z)
  function spawnStaff(k, A, spec) {
    A.peds = []; var tok = A.staffTok = (A.staffTok || 0) + 1, grp = A.group; var P = window.__RR2 && window.__RR2.peds; if (!P || !P.spawnScripted || !k.people.length) return;
    k.people.slice(0, 4).forEach(function (pp) {
      var w = k.W(pp.x, 0, pp.z), lf = pp.face; // local facing angle: PI = towards the door (-z)
      var lx = Math.sin(lf), lz = Math.cos(lf), dx = k.rx * lx + k.fx * lz, dz = k.rz * lx + k.fz * lz;
      var model = staffModel(spec), hd = saHeading(dx, dz);
      var go1 = function (m, retry) {
        Promise.resolve().then(function () { return P.spawnScripted(m, { x: w[0], y: w[1] + 1.1, z: w[2] }, Math.atan2(dx, dz), true); }).then(function (ped) {
          if (!ped) throw new Error('no ped');
          if (I.active !== A || !A.group || A.group !== grp || A.staffTok !== tok) { try { P.removeScripted(ped); } catch (e) {} return; }
          A.peds.push(ped); I.staff.spawned++;
          try { ped.flee = 0; P.giveSequence ? P.giveSequence(ped, [{ kind: 'achieveHeading', degrees: hd }, { kind: 'standStill', seconds: 100000 }], false) : P.giveOrder(ped, { kind: 'standStill', seconds: 100000 }); } catch (e) {}
        }).catch(function () { STAFF_BAD[m] = 1; I.staff.failed++; if (retry) go1('MALE01', false); });
      };
      go1(model, model !== 'MALE01');
    });
  }
  function dropStaff(A) {
    var P = window.__RR2 && window.__RR2.peds; (A.peds || []).forEach(function (ped) { try { P && P.removeScripted(ped); } catch (e) {} }); A.peds = [];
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
          out.push({ id: b.id, ring: ring, h: b.h, base: b.y0, src: 'district', style: b.style, gf: b.gf, front: b.front, signs: b.signs }); }); }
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

  // ================= v9.0: lobbies, hallways and homes in the style of the original Realism Roleplay =================
  // (warm beige walls, wood floors, burgundy rugs, blue-grey couches, potted plants, framed prints, pendant lights;
  //  hotel lobby: front desk with monitors and a bell, wood feature wall with the hotel's name, facing sofas, armchairs,
  //  luggage cart, pendant lights, elevators either side)
  var OLDWALL = [[0.85, 0.79, 0.71], [0.79, 0.73, 0.65], [0.82, 0.78, 0.7], [0.76, 0.74, 0.68]];
  function pendant(k, x, z, H, drop) { drop = drop || 0.9; k.box(x - 0.012, H - drop, z - 0.012, x + 0.012, H, z + 0.012, DARK); k.cyl(x, z, 0.28, H - drop - 0.28, H - drop, [1, 0.88, 0.68], { glow: true, n: 10 }); }
  function bareBulb(k, x, z, H) { k.box(x - 0.01, H - 0.45, z - 0.01, x + 0.01, H, z + 0.01, DARK); k.cyl(x, z, 0.07, H - 0.6, H - 0.45, [1, 0.85, 0.55], { glow: true, n: 8 }); }
  function luggageCart(k, x, z) {
    var gold = [0.82, 0.66, 0.3]; k.box(x - 0.5, 0.12, z - 0.3, x + 0.5, 0.18, z + 0.3, [0.55, 0.12, 0.12], { m: 'carpet' });
    k.box(x - 0.5, 0.18, z - 0.03, x - 0.45, 1.8, z + 0.03, gold); k.box(x + 0.45, 0.18, z - 0.03, x + 0.5, 1.8, z + 0.03, gold); k.box(x - 0.5, 1.75, z - 0.03, x + 0.5, 1.82, z + 0.03, gold);
    k.box(x - 0.42, 0.18, z - 0.22, x - 0.05, 0.78, z + 0.05, [0.2, 0.25, 0.4]); k.box(x + 0.02, 0.18, z - 0.15, x + 0.42, 0.62, z + 0.22, [0.45, 0.3, 0.18]); k.box(x - 0.3, 0.78, z - 0.12, x - 0.15, 0.84, z - 0.05, DARK);
    for (var w = 0; w < 4; w++) k.cyl(x + (w % 2 ? 0.42 : -0.42), z + (w < 2 ? 0.22 : -0.22), 0.06, 0, 0.12, DARK, { n: 6 });
    k.cbox(x - 0.5, 0, z - 0.3, x + 0.5, 1.8, z + 0.3);
  }
  function buildingSign(d) { var nm = String(d.name || ''), top = nm.replace(/\s+(Apartments|Walk-up)$/i, '');
    return (top || nm).toUpperCase() + '\n' + (d.kind === 'hotel' ? 'HOTEL' : /housing|houses|gardens/i.test(nm) ? 'PUBLIC HOUSING' : d.lux ? 'LUXURY APARTMENTS' : 'APARTMENTS'); }
  function aptLobby9(k, d, R) {
    var poor = d.poor, lux = d.lux, nt = night(), W = lux ? 10 : 9, D = lux ? 11 : 10, H = 3.4;
    var wallC = poor ? [0.72, 0.66, 0.55] : lux ? [0.86, 0.8, 0.7] : pick(R, OLDWALL), floorC = poor ? [0.5, 0.46, 0.4] : lux ? [0.88, 0.86, 0.82] : [0.66, 0.6, 0.52];
    if (poor) k.light = 0.8;
    k.room(-W / 2, 0, W / 2, D, H, { floor: floorC, fm: lux ? 'tile' : poor ? 'tile' : 'check', wall: wallC });
    storefront(k, -W / 2, W / 2, 0, nt); exitDoor(k, 0, 'leave the building');
    // feature wall with the building's name, like the old game's hotel lobby
    var wood = poor ? [0.4, 0.32, 0.24] : [0.5, 0.35, 0.22], fx0 = -W / 2 + 1.7, fx1 = 0.9;
    k.box(fx0, 0, D - 0.08, fx1, H - 0.25, D, wood, { m: 'wood' }); k.box(fx0 + 0.2, 1.95, D - 0.1, fx1 - 0.2, 2.85, D - 0.08, DARK);
    k.sign(buildingSign(d), (fx0 + fx1) / 2, 2.4, D - 0.11, fx1 - fx0 - 0.5, 0.75, [0, 0, -1], { bg: '#141414', fg: lux ? '#d4af37' : '#efe4cc' });
    // stairs up the west side + sign, the elevator on the back wall
    for (var st = 0; st < 8; st++) k.box(-W / 2 + 0.2, st * 0.18, D - 3.4 + st * 0.3, -W / 2 + 1.4, (st + 1) * 0.18, D, poor ? [0.5, 0.48, 0.45] : [0.62, 0.5, 0.38], { solid: true, m: poor ? 'plain' : 'wood' });
    k.sign('STAIRS', -W / 2 + 0.05, 2.6, D - 1.8, 0.9, 0.22, [1, 0, 0], { bg: '#0a3a12', fg: '#ffffff' });
    var ex = W / 2 - 1.6; elevator(k, ex, D, 'take the elevator', function () { floorPick(d); }, 'elev'); k.sign('ELEVATOR', ex, 2.75, D - 0.06, 1.2, 0.22, [0, 0, -1], { bg: '#222', fg: '#eee' });
    // brass mailboxes on the west wall
    k.box(-W / 2, 0.85, 1.5, -W / 2 + 0.05, 2.0, 3.6, [0.35, 0.28, 0.2]);
    for (var mb = 0; mb < 4; mb++) for (var mr = 0; mr < 7; mr++) { k.box(-W / 2 + 0.05, 0.92 + mb * 0.26, 1.58 + mr * 0.28, -W / 2 + 0.09, 1.14 + mb * 0.26, 1.82 + mr * 0.28, [0.78, 0.64, 0.36]); k.box(-W / 2 + 0.09, 1.08 + mb * 0.26, 1.66 + mr * 0.28, -W / 2 + 0.1, 1.1 + mb * 0.26, 1.74 + mr * 0.28, DARK); }
    k.sign('MAIL', -W / 2 + 0.06, 2.2, 2.55, 0.7, 0.2, [1, 0, 0], { bg: '#3a2a18', fg: '#e8d29a' });
    // notice board on the east wall
    k.box(W / 2 - 0.05, 1.2, 1.4, W / 2, 2.1, 2.8, [0.62, 0.45, 0.28]);
    k.sign('NOTICES\nRent is due on the 1st', W / 2 - 0.06, 1.65, 2.1, 1.2, 0.7, [-1, 0, 0], { bg: '#efe8d8', fg: '#333' });
    // lights: pendants (bare bulbs in a rundown building)
    for (var lz = 2.4; lz < D - 1; lz += 3.2) { if (poor) bareBulb(k, 0, lz, H); else pendant(k, 0, lz, H, 0.7); }
    if (poor) {
      k.sign('NO LOITERING', W / 2 - 0.06, 1.8, 4.6, 1.4, 0.3, [-1, 0, 0], { bg: '#fff', fg: '#b00' });
      k.cyl(W / 2 - 0.5, 0.6, 0.22, 0, 0.75, [0.25, 0.3, 0.28], { n: 8, solid: true }); k.box(W / 2 - 0.65, 0, 0.9, W / 2 - 0.35, 0.2, 1.3, [0.12, 0.12, 0.12]);
      k.box(-0.9, 0.003, 4.5, -0.2, 0.006, 5.0, [0.3, 0.27, 0.22]);
    } else {
      rug(k, 0.2, 3.4, W / 2 - 0.4, 6.2, [0.48, 0.2, 0.22]); // burgundy rug
      armchair(k, 1.3, 4.8, 'e', [0.3, 0.35, 0.45]); armchair(k, W / 2 - 1.1, 4.8, 'w', [0.3, 0.35, 0.45]);
      k.cyl((1.3 + W / 2 - 1.1) / 2, 4.8, 0.28, 0, 0.55, [0.45, 0.3, 0.2], { n: 10, solid: true });
      k.plant(-1.8, 0.7, 1.1); k.plant(1.8, 0.7, 1.1); k.plant(W / 2 - 0.6, D - 0.6, 1.2);
      wallArt(k, W / 2 - 0.01, 7.2, 'w', 1.0, 0.7, 1.7, R);
      if (lux) { // concierge desk
        var f = F(k, -1.0, D - 2.8, 's'); f.box(-1.1, 1.1, -0.35, 0.35, 0, 1.0, [0.35, 0.22, 0.14], { m: 'wood' }); f.box(-1.15, 1.15, -0.4, 0.45, 1.0, 1.05, [0.9, 0.88, 0.84]);
        f.box(0.3, 0.7, -0.3, -0.28, 1.05, 1.35, DARK); f.box(0.33, 0.67, -0.28, -0.27, 1.08, 1.32, [0.3, 0.45, 0.7], { glow: true }); f.col(-1.1, 1.1, -0.35, 0.45, 0, 1.05);
        k.person(-1.0, D - 2.0, [0.1, 0.1, 0.15]);
      }
    }
  }
  function hotelLobby9(k, d, R) {
    var nt = night(), W = 14, D = 13, H = 5.5, L = 4.2, dz = D - 2.4, wood = [0.48, 0.32, 0.2], sofa = pick(R, [[0.3, 0.35, 0.45], [0.42, 0.2, 0.2], [0.3, 0.38, 0.3]]), gold = [0.85, 0.68, 0.3];
    k.room(-W / 2, 0, W / 2, D, H, { floor: [0.84, 0.8, 0.72], fm: 'tile', wall: [0.86, 0.8, 0.68] });
    storefront(k, -W / 2, W / 2, 0, nt); exitDoor(k, 0, 'leave the hotel');
    // front desk (guests' side faces the entrance)
    var f = F(k, 0, dz, 's');
    f.box(-L / 2, L / 2, -0.45, 0.45, 0, 1.0, wood, { m: 'wood' }); f.box(-L / 2 - 0.05, L / 2 + 0.05, -0.45, 0.6, 1.0, 1.06, [0.9, 0.88, 0.84]);
    f.box(-L / 2 + 0.05, L / 2 - 0.05, -0.75, -0.45, 0.72, 0.76, wood); f.box(-L / 2 + 0.1, L / 2 - 0.1, 0.45, 0.46, 0.08, 0.12, [1, 0.88, 0.6], { glow: true });
    f.box(-L / 2 + 0.1, L / 2 - 0.1, 0.45, 0.47, 0.25, 0.85, [0.55, 0.14, 0.14]);
    [-1, 1].forEach(function (q) { var u = q * L / 4; f.box(u - 0.25, u + 0.25, -0.62, -0.6, 0.8, 1.12, DARK); f.box(u - 0.22, u + 0.22, -0.6, -0.59, 0.83, 1.09, [0.3, 0.45, 0.7], { glow: true }); k.chair(-u, dz + 1.05, 's', DARK); });
    f.col(-L / 2, L / 2, -0.45, 0.6, 0, 1.06);
    k.cyl(-0.4, dz - 0.4, 0.06, 1.06, 1.12, gold, { n: 8 }); k.sign('RECEPTION', 0, 0.55, dz - 0.48, 2.4, 0.3, [0, 0, -1], { bg: '#3b0d0d', fg: '#f3d27a' });
    k.person(0.6, dz + 0.8, [0.4, 0.1, 0.1]);
    // wood feature wall with the hotel's name
    k.box(-L / 2 - 0.6, 0, D - 0.08, L / 2 + 0.6, 3.5, D, sh(wood, 0.85), { m: 'wood' }); k.box(-L / 2 - 0.4, 2.0, D - 0.1, L / 2 + 0.4, 2.9, D - 0.08, DARK);
    k.sign(String(d.name || 'HOTEL').toUpperCase(), 0, 2.45, D - 0.11, L + 0.6, 0.8, [0, 0, -1], { bg: '#141414', fg: '#d4af37' });
    // elevators either side of the feature wall
    [-5, 5].forEach(function (ex) { elevator(k, ex, D, 'take the elevator', function () { floorPick(d); }, 'elev' + ex); });
    // seating group right of the entrance: facing sofas on a rug around a coffee table
    var gx = 4.6, gz = 4.4; rug(k, gx - 1.8, gz - 2.2, gx + 1.8, gz + 2.2, sh(sofa, 0.8));
    sofaF(k, gx, gz - 1.45, 'n', 2.1, sofa); sofaF(k, gx, gz + 1.45, 's', 2.1, sofa); coffeeTable(k, gx, gz, 1.1, 0.6, wood, R);
    // armchairs and a round side table left of the entrance
    var ax = -4.6; armchair(k, ax - 0.75, 3.4, 'e', sofa); armchair(k, ax + 0.75, 3.4, 'w', sofa); k.cyl(ax, 3.4, 0.28, 0, 0.55, wood, { n: 10, solid: true });
    rug(k, ax - 1.6, 2.2, ax + 1.6, 4.6, [0.48, 0.2, 0.22]);
    // plants by the entrance and in the corners, the luggage cart by the desk
    k.plant(-2.0, 0.6, 1.2); k.plant(2.0, 0.6, 1.2); k.plant(W / 2 - 0.6, D - 0.6, 1.3); k.plant(-W / 2 + 0.6, D - 0.6, 1.3); k.plant(W / 2 - 0.6, 0.7, 1.1);
    luggageCart(k, L / 2 + 1.4, dz - 0.4);
    // pendant lights
    for (var q = -1; q <= 1; q++) { pendant(k, q * 3.6, D / 2 - 0.6, H, 1.3); }
    pendant(k, 0, dz - 1.6, H, 1.6);
  }
  var lobby88 = GEN.lobby;
  GEN.lobby = function (k, d, R) {
    if (d.kind === 'apartments') { aptLobby9(k, d, R); k.spawn = [0, 1.4]; return; }
    if (d.kind === 'hotel') { hotelLobby9(k, d, R); k.spawn = [0, 1.4]; return; }
    return lobby88(k, d, R);
  };
  // hallway details: carpet runner, baseboards, sconces, doormats, exit sign, extinguisher, ice machine in hotels
  var hall88 = GEN.hall;
  GEN.hall = function (k, d, R) {
    hall88(k, d, R); if (d.kind === 'office') return;
    var L = 26, W = 3, hotel = d.kind === 'hotel', poor = d.poor;
    if (!poor) rug(k, -0.6, 1.3, 0.6, L - 0.5, hotel ? [0.5, 0.15, 0.15] : [0.42, 0.3, 0.26], hotel ? [0.8, 0.62, 0.3] : null);
    var bb = poor ? [0.35, 0.3, 0.25] : [0.92, 0.9, 0.86];
    k.box(-W / 2, 0, 0.2, -W / 2 + 0.02, 0.1, L, bb); k.box(W / 2 - 0.02, 0, 0.2, W / 2, 0.1, L, bb);
    for (var i = 0; i < 4; i++) {
      var z = 4 + i * 5.5, sz = z + 2.75;
      if (sz < L - 1) [-1, 1].forEach(function (q) { var x = q * (W / 2 - 0.03); k.box(x - 0.05, 1.75, sz - 0.12, x + 0.05, 2.05, sz + 0.12, poor ? [0.85, 0.8, 0.6] : [1, 0.86, 0.62], { glow: true }); });
      if (!hotel && R() < 0.6) k.box(-W / 2 + 0.1, 0.004, z - 0.4, -W / 2 + 0.6, 0.012, z + 0.4, pick(R, [[0.4, 0.3, 0.2], [0.3, 0.32, 0.38], [0.5, 0.2, 0.2]]), { m: 'carpet' });
      if (!hotel && R() < 0.6) k.box(W / 2 - 0.6, 0.004, z - 0.4, W / 2 - 0.1, 0.012, z + 0.4, pick(R, [[0.4, 0.3, 0.2], [0.3, 0.32, 0.38], [0.5, 0.2, 0.2]]), { m: 'carpet' });
    }
    k.sign('EXIT', 0, 2.6, L - 0.06, 0.6, 0.2, [0, 0, -1], { bg: '#1a0000', fg: '#ff3030' });
    k.cyl(W / 2 - 0.12, 1.4, 0.08, 0.55, 1.05, [0.75, 0.1, 0.1], { n: 8 }); k.box(W / 2 - 0.03, 0.5, 1.2, W / 2, 1.15, 1.6, [0.85, 0.85, 0.82]);
    if (hotel) { k.box(-W / 2 + 0.02, 0, L - 1.0, -W / 2 + 0.77, 1.7, L - 0.3, [0.78, 0.8, 0.82], { solid: true }); k.sign('ICE', -W / 2 + 0.78, 1.45, L - 0.65, 0.5, 0.2, [1, 0, 0], { bg: '#1e4fa0', fg: '#fff' }); }
    else k.sign(poor ? 'TRASH' : 'TRASH / RECYCLING', -W / 2 + 0.03, 2.3, L - 1.3, 1.0, 0.2, [1, 0, 0], { bg: '#333', fg: '#ddd' });
  };
  // the old game's apartment touches on top of the v8.9 layout: warm walls, a plant or trash bags by the door, moving boxes
  var apt89 = GEN.apt;
  GEN.apt = function (k, d, R) {
    apt89(k, d, R); var W = d.lux ? 12.4 : 9.6, x0 = -4.4, R2 = rng(hstr('extra' + d.seed + d.unit));
    if (d.poor) { k.box(x0 - 0.05 + 0.25, 0, 0.25, x0 + 0.75, 0.55, 0.75, [0.12, 0.12, 0.12]); k.box(x0 + 0.3, 0.55, 0.4, x0 + 0.55, 0.62, 0.6, [0.12, 0.12, 0.12]); }
    else k.plant(x0 + 0.45, 0.5, 0.9);
    if (R2() < 0.35) { k.box(2.0, 0, 0.15, 2.55, 0.42, 0.6, [0.72, 0.56, 0.36], { solid: true }); k.box(2.05, 0.42, 0.2, 2.5, 0.78, 0.55, [0.7, 0.55, 0.35]); k.box(2.05, 0.43, 0.36, 2.5, 0.44, 0.4, [0.8, 0.75, 0.6]); }
  };

  // ================= v9.0: wording on every home, apartment building and hotel outside =================
  // The nearest residential buildings get an entrance on their street side: a door, a canopy and a lit sign
  // ("412 LINDEN AVE / APARTMENTS", "PUBLIC HOUSING", "HOTEL", house number plaques). Built only near the player.
  var WS = { on: IC.SIGNS !== false, map: new Map(), info: new Map(), last: null, lastT: 0, tex: new Map(), mats: new Map(), sp: null, shown: 0 };
  function wsT(slop) { var L = N.LAYER; var t3 = slop && L && L.three ? L.three() : null; return t3 || N.T(); }
  function wsEdge(b, i) {
    var R = b.ring, n = R.length, a = R[i], c = R[(i + 1) % n], dx = c[0] - a[0], dz = c[1] - a[1], L = Math.hypot(dx, dz); if (L < 0.01) return null;
    var mx = (a[0] + c[0]) / 2, mz = (a[1] + c[1]) / 2, nx = -dz / L, nz = dx / L; if (inPoly(mx + nx * 0.4, mz + nz * 0.4, R)) { nx = -nx; nz = -nz; }
    return { i: i, L: L, mx: mx, mz: mz, nx: nx, nz: nz, ux: dx / L, uz: dz / L };
  }
  function wsInfo(b, bs) {
    var R = b.ring, n = R.length, c = [];
    if (n < 3 || !(b.h > 4)) return null;
    for (var i = 0; i < n; i++) {
      var e = wsEdge(b, i); if (!e || e.L < 4.5) continue;
      if (b.shops && b.shops[i] && b.shops[i].length) continue; // painted shops on this wall: they carry their own signs
      var px = e.mx + e.nx * 3, pz = e.mz + e.nz * 3, open = true;
      for (var j = 0; j < bs.length && open; j++) if (bs[j] !== b && bs[j].ring && bs[j].ring.length > 2 && inPoly(px, pz, bs[j].ring)) open = false;
      if (!open) continue;
      c.push({ e: e, s: e.L + (b.src === 'district' && 'nesw'.indexOf(b.front) === i ? 1000 : 0) });
    }
    c.sort(function (p, q) { return q.s - p.s; });
    for (var k = 0; k < c.length && k < 4; k++) {
      var e2 = c[k].e, d; try { d = classify({ b: b, edge: e2.i, x: e2.mx, z: e2.mz }); } catch (er) { d = null; }
      if (d && (d.kind === 'apartments' || d.kind === 'hotel' || d.kind === 'house' || d.kind === 'office')) return { e: e2, d: d };
    }
    return null;
  }
  function wsText(d) {
    if (d.kind === 'house') { var m = String(d.name).match(/^(\d+)\s+(.*)$/); return m ? m[1] + '\n' + m[2].replace(/\bStreet\b/, 'St').toUpperCase() : String(d.name).toUpperCase(); }
    if (d.kind === 'office') return String(d.name).toUpperCase() + '\nOFFICES';
    return buildingSign(d);
  }
  function wsStyle(d) {
    if (d.kind === 'hotel') return { bg: '#3b0d0d', fg: '#f3d27a', canopy: [0.45, 0.08, 0.08] };
    if (d.kind === 'office') return { bg: '#0b1d3a', fg: '#ffffff', canopy: [0.15, 0.2, 0.3] };
    if (d.kind === 'house') return { bg: '#f4f1e8', fg: '#1a1a1a' };
    if (/housing|houses|gardens/i.test(d.name)) return { bg: '#1d3d6b', fg: '#ffffff', canopy: [0.2, 0.22, 0.25] };
    if (d.lux) return { bg: '#111111', fg: '#d4af37', canopy: [0.1, 0.1, 0.1] };
    if (d.poor) return { bg: '#1f3b2a', fg: '#f2f2f2', canopy: [0.18, 0.3, 0.2] };
    return { bg: '#1c2a44', fg: '#f4efe2', canopy: [0.16, 0.28, 0.2] };
  }
  function wsTex(T, text, st, w, h) {
    var key = text + '|' + st.bg + st.fg + '|' + w + 'x' + h + (T === N.T() ? 'e' : 's'), t = WS.tex.get(key); if (t) { t.n++; return t; }
    t = { tex: signTexture(T, { text: text, w: w, h: h, o: { bg: st.bg, fg: st.fg, border: st.fg } }), n: 1, key: key }; WS.tex.set(key, t); return t;
  }
  function wsMat(T, key, o) { var k2 = key + (T === N.T() ? 'e' : 's'), m = WS.mats.get(k2); if (!m) { m = new T.MeshBasicMaterial(o); WS.mats.set(k2, m); } return m; }
  function wsBuild(b, inf) {
    var slop = b.src === 'slop', T = wsT(slop), e = inf.e, d = inf.d, st = wsStyle(d), nt = night(), y0 = b.base || 0;
    var grp = new T.Group(); grp.name = 'RRNYC-homesign'; grp.position.set(e.mx + e.nx * 0.02, y0, e.mz + e.nz * 0.02); grp.rotation.y = Math.atan2(e.nx, e.nz);
    var P = [], C = [], I2 = [];
    function bx(x0, y0b, z0, x1, y1, z1, c) { // axis box in the sign's frame: x along the wall, z out from the wall
      var v = [[x0, y0b, z0], [x1, y0b, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0b, z1], [x1, y0b, z1], [x1, y1, z1], [x0, y1, z1]], F2 = [[4, 5, 6, 7, 0.95], [1, 0, 3, 2, 0.6], [0, 4, 7, 3, 0.8], [5, 1, 2, 6, 0.8], [3, 7, 6, 2, 1], [0, 1, 5, 4, 0.55]];
      F2.forEach(function (f) { var o = P.length / 3; for (var q = 0; q < 4; q++) { var p = v[f[q]]; P.push(p[0], p[1], p[2]); C.push(c[0] * f[4], c[1] * f[4], c[2] * f[4]); } I2.push(o, o + 1, o + 2, o, o + 2, o + 3); });
    }
    var glass = nt ? [0.95, 0.85, 0.55] : [0.35, 0.45, 0.5], frame = [0.12, 0.12, 0.13], lamp = nt ? [1, 0.92, 0.7] : [0.85, 0.82, 0.72];
    var house = d.kind === 'house', signs = [];
    if (house) { // a house number plaque and porch light beside the front door
      var px0 = Math.min(1.6, e.L / 2 - 0.6); bx(px0 - 0.5, 1.75, 0, px0 + 0.5, 2.3, 0.05, [0.3, 0.25, 0.2]); signs.push({ text: wsText(d), x: px0, y: 2.025, z: 0.055, w: 0.92, h: 0.47 });
      bx(-px0 - 0.12, 2.1, 0, -px0 + 0.12, 2.45, 0.18, lamp);
    } else {
      var hw = Math.min(1.5, e.L / 2 - 0.4), sw = Math.min(3.8, e.L - 1);
      bx(-0.8, 0, 0, 0.8, 2.6, 0.1, frame); bx(-0.65, 0.05, 0.1, -0.02, 2.4, 0.12, glass); bx(0.02, 0.05, 0.1, 0.65, 2.4, 0.12, glass); bx(-0.08, 1.0, 0.12, -0.04, 1.4, 0.16, [0.8, 0.8, 0.82]); bx(0.04, 1.0, 0.12, 0.08, 1.4, 0.16, [0.8, 0.8, 0.82]);
      bx(-1.1, 0, 0, 1.1, 0.12, 0.9, [0.55, 0.53, 0.5]); // step
      bx(-hw, 2.75, 0, hw, 2.9, 1.5, st.canopy); bx(-hw, 2.5, 1.45, hw, 2.9, 1.52, st.canopy); bx(-hw, 2.5, 0, -hw + 0.05, 2.9, 1.5, st.canopy); bx(hw - 0.05, 2.5, 0, hw, 2.9, 1.5, st.canopy);
      bx(-hw + 0.1, 2.73, 0.3, -hw + 0.4, 2.75, 0.6, lamp); bx(hw - 0.4, 2.73, 0.3, hw - 0.1, 2.75, 0.6, lamp);
      bx(-0.95, 2.0, 0, -0.85, 2.3, 0.15, lamp); bx(0.85, 2.0, 0, 0.95, 2.3, 0.15, lamp);
      var lbl = d.kind === 'hotel' ? 'HOTEL' : d.kind === 'office' ? 'OFFICES' : /housing|houses|gardens/i.test(d.name) ? 'HOUSING' : 'APARTMENTS';
      signs.push({ text: lbl, x: 0, y: 2.7, z: 1.53, w: hw * 2 - 0.2, h: 0.36 });
      bx(-sw / 2 - 0.06, 3.0, 0, sw / 2 + 0.06, 4.1, 0.08, [0.1, 0.1, 0.1]); signs.push({ text: wsText(d), x: 0, y: 3.55, z: 0.085, w: sw, h: 0.95 });
    }
    var geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(P, 3)); geo.setAttribute('color', new T.Float32BufferAttribute(C, 3)); geo.setIndex(I2); geo.computeBoundingSphere();
    grp.add(new T.Mesh(geo, wsMat(T, 'box', { vertexColors: true })));
    var texs = [];
    signs.forEach(function (sg) { var tt = wsTex(T, sg.text, st, sg.w, sg.h); texs.push(tt); var m = new T.Mesh(new T.PlaneGeometry(sg.w, sg.h), new T.MeshBasicMaterial({ map: tt.tex })); m.position.set(sg.x, sg.y, sg.z); grp.add(m); });
    var parent = null;
    if (slop) { var L = N.LAYER, sc = L && L._scene && L._scene(), Gi = L && L.Ginv && L.Ginv(); if (!sc || !Gi) return null;
      if (!WS.sp || WS.sp.parent !== sc) { WS.sp = new T.Group(); WS.sp.name = 'RRNYC-homesigns'; WS.sp.matrixAutoUpdate = false; sc.add(WS.sp); }
      WS.sp.matrix.copy(Gi); parent = WS.sp; }
    else parent = N.scene();
    if (!parent) return null; parent.add(grp);
    return { grp: grp, texs: texs, parent: parent, geo: geo, d: d };
  }
  function wsDrop(id) {
    var s2 = WS.map.get(id); if (!s2) return; WS.map.delete(id);
    try { if (s2.grp.parent) s2.grp.parent.remove(s2.grp); s2.geo.dispose(); s2.grp.children.forEach(function (m) { if (m.material && m.material.map) { m.geometry.dispose(); m.material.dispose(); } });
      s2.texs.forEach(function (t) { if (--t.n <= 0) { t.tex.dispose(); WS.tex.delete(t.key); } }); } catch (e) {}
  }
  I.wsUpdate = function (force) {
    var pos = N.pos(); if (!pos) return;
    var vis = !I.active && WS.on; WS.map.forEach(function (s2) { s2.grp.visible = vis; }); if (!vis) return;
    var now = Date.now(); if (!force && WS.last && Math.hypot(pos.x - WS.last.x, pos.z - WS.last.z) < 6 && now - WS.lastT < 4000) return;
    WS.last = { x: pos.x, z: pos.z }; WS.lastT = now;
    var bs = nearbyBuildings(pos, IC.SIGN_RANGE || 75), keep = [], max = IC.SIGN_MAX || 16;
    bs.forEach(function (b) {
      var inf = WS.info.get(b.id); if (inf === undefined) { inf = wsInfo(b, bs); WS.info.set(b.id, inf); if (WS.info.size > 4000) WS.info.clear(); }
      if (!inf) return; keep.push({ b: b, inf: inf, dd: Math.hypot(inf.e.mx - pos.x, inf.e.mz - pos.z) });
    });
    keep.sort(function (p, q) { return p.dd - q.dd; }); keep = keep.slice(0, max);
    var want = new Set(keep.map(function (q) { return q.b.id; }));
    Array.from(WS.map.keys()).forEach(function (id) { if (!want.has(id)) wsDrop(id); });
    keep.forEach(function (q) { if (WS.map.has(q.b.id)) return; try { var s2 = wsBuild(q.b, q.inf); if (s2) WS.map.set(q.b.id, s2); } catch (e) { if (!WS._e) { WS._e = 1; N.say('[interiors] signs: ' + e.message); } } });
    WS.shown = WS.map.size;
  };
  I.signs = function (v) {
    if (v === 'off') { WS.on = false; I.wsUpdate(true); return 'Building signs are off.'; }
    if (v === 'on') { WS.on = true; WS.last = null; I.wsUpdate(true); return 'Building signs are on.'; }
    return 'Building signs: ' + (WS.on ? 'on' : 'off') + ', ' + WS.shown + ' shown near you. Use /nyc interiors signs on|off.';
  };
  I._ws = WS;
  setInterval(function () { try { if (I.enabled) I.wsUpdate(false); } catch (e) { if (!WS._te) { WS._te = 1; N.say('[interiors] signs tick: ' + e.message); } } }, 700);

  // ---------------- /nyc interiors ----------------
  I.status = function () { var D = N.D; return 'Interiors: ' + (I.active ? 'inside ' + (I.shownName || '') : 'outside') + ', entered ' + I.entered + ' times, district buildings ' + (D && D.bmap ? D.bmap.size : 0) + ', houses ' + (D && D.stats ? D.stats.houses || 0 : 0); };
  N.say('interiors ready');
})();
