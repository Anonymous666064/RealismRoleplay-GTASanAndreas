/* Realism Roleplay v8.4: the sides of New York.
 * Manhattan (the middle of the map) stays as it is. Either side of it, the old low-detail skyline blocks are gone
 * (slop-newyork's boroughs.js leaves them out, see window.RRNYC_SLOP_CLEAR) and the game builds its own run-down
 * neighbourhoods, in three.js with Rapier collision, streamed in chunks around the player:
 *   west: "Westside Bottoms" on the New Jersey side of the Hudson,
 *   east: "Eastbank" on the Brooklyn/Queens side of the East River, with Parkway Gardens (a bigger copy of the
 *         Chicago complex: three-storey walk-up courts and nine-storey towers in buff brick).
 * Street grid (asphalt, faded paint, crosswalks), sidewalks, walk-ups, tenements with fire escapes, projects towers,
 * corner stores, boarded and burned-out buildings, vacant lots behind chain-link, warehouses, basketball courts,
 * pocket parks, street lights (some broken), wooden utility poles with sagging power lines, street trees (some dead),
 * trash, dumpsters and burned-out cars. Lit windows and lamps at night.
 * Roads and bridges: a new bridge on 34th St links Manhattan to the west side; the Queensboro, Williamsburg, Manhattan
 * and Brooklyn bridges get driveable decks and land on the east side's grid.
 * Coordinates: slop-newyork's source frame (x = grid east, z = grid south, metres), y = engine height.
 */
(function () {
  'use strict';
  var N = window.RRNYC; if (!N || N.D) return;
  var CFG = N.cfg, DC = CFG.DISTRICTS || {};
  var D = N.D = { enabled: DC.ENABLED !== false, ready: false, areas: [], decks: [], chunks: new Map(), stats: { chunks: 0, colChunks: 0, buildings: 0, lamps: 0, poles: 0, trees: 0 } };
  if (!D.enabled) return;
  var GR = DC.GRID || {}, SX = GR.SX || 150, SZ = GR.SZ || 100, W_ST = GR.STREET || 12, W_AV = GR.AVENUE || 20,
    AVE_EVERY = GR.AVE_EVERY || 4, BLVD_EVERY = GR.BLVD_EVERY || 6, SW = GR.SIDEWALK || 4;
  var CH = DC.CHUNK || 400, CELL = 10, FLOOR = 3.1, GFH = 4.0, BAY = 3.4;
  var Y_ROAD = 0.10, Y_WALK = 0.28, Y_LOT = 0.29, Y_PAINT = 0.13;

  // ---------------- small helpers ----------------
  function hash(a, b, c) { var h = 2166136261 ^ (a | 0); h = Math.imul(h ^ (b | 0), 16777619); h = Math.imul(h ^ (c | 0), 16777619); h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15; return h >>> 0; }
  function rng(seed) { var s = (seed >>> 0) || 1; return function () { s = (s + 0x6D2B79F5) | 0; var t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function segDist(px, pz, ax, az, bx, bz) { var dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz, t = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l)) : 0; return Math.hypot(px - ax - dx * t, pz - az - dz * t); }
  function g0() { return N.X.ground || 0; }
  function mix(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  function shade(c, k) { return [c[0] * k, c[1] * k, c[2] * k]; }

  var COL = {
    asphalt: [0.30, 0.30, 0.31], asphaltOld: [0.36, 0.35, 0.34], walk: [0.62, 0.60, 0.56], walkDirty: [0.52, 0.50, 0.46], curb: [0.55, 0.54, 0.51],
    dirt: [0.40, 0.34, 0.26], grass: [0.33, 0.40, 0.22], grassDead: [0.47, 0.44, 0.28], court: [0.34, 0.36, 0.40], courtLine: [0.85, 0.85, 0.80],
    paintY: [0.78, 0.66, 0.30], paintW: [0.80, 0.80, 0.76], roof: [0.22, 0.21, 0.21], roofGravel: [0.36, 0.35, 0.33], pole: [0.33, 0.26, 0.19],
    metal: [0.22, 0.23, 0.24], rust: [0.40, 0.24, 0.16], trunk: [0.30, 0.23, 0.17], leaf: [0.22, 0.33, 0.15], leaf2: [0.29, 0.38, 0.17], dead: [0.33, 0.28, 0.22],
    trash: [0.10, 0.10, 0.11], dumpster: [0.17, 0.30, 0.22], burnt: [0.13, 0.11, 0.10], bench: [0.36, 0.27, 0.18], concrete: [0.58, 0.57, 0.54], steel: [0.30, 0.32, 0.34],
    water: [0.35, 0.28, 0.22], path: [0.55, 0.53, 0.49]
  };

  // ---------------- land masks (10 m cells) ----------------
  function Mask(A, rings) {
    var c = CELL, nx = Math.ceil((A.x1 - A.x0) / c), nz = Math.ceil((A.z1 - A.z0) / c), d = new Uint8Array(nx * nz);
    rings.forEach(function (r) {
      var rows = new Array(nz), n = r.length;
      for (var i = 0; i < n; i += 2) {
        var k = (i + 2) % n, ax = r[i], az = r[i + 1], bx = r[k], bz = r[k + 1]; if (az === bz) continue;
        var lo = Math.min(az, bz), hi = Math.max(az, bz);
        var j0 = Math.max(0, Math.ceil((lo - A.z0) / c - 0.5)), j1 = Math.min(nz - 1, Math.floor((hi - A.z0) / c - 0.5));
        for (var j = j0; j <= j1; j++) { var zc = A.z0 + (j + 0.5) * c; if (zc < lo || zc >= hi) continue; (rows[j] = rows[j] || []).push(ax + (zc - az) * (bx - ax) / (bz - az)); }
      }
      for (var j2 = 0; j2 < nz; j2++) {
        var xs = rows[j2]; if (!xs) continue; xs.sort(function (a, b) { return a - b; });
        for (var q = 0; q + 1 < xs.length; q += 2) {
          var i0 = Math.max(0, Math.ceil((xs[q] - A.x0) / c - 0.5)), i1 = Math.min(nx - 1, Math.floor((xs[q + 1] - A.x0) / c - 0.5));
          for (var ii = i0; ii <= i1; ii++) d[j2 * nx + ii] = 1;
        }
      }
    });
    this.x0 = A.x0; this.z0 = A.z0; this.nx = nx; this.nz = nz; this.d = d;
  }
  Mask.prototype.at = function (x, z) { var i = Math.floor((x - this.x0) / CELL), j = Math.floor((z - this.z0) / CELL); return i >= 0 && j >= 0 && i < this.nx && j < this.nz && this.d[j * this.nx + i] === 1; };
  Mask.prototype.rect = function (x0, z0, x1, z1, step) { // every sample of a rectangle on land
    step = step || 10; for (var x = x0; x <= x1 + 0.01; x += Math.max(1, Math.min(step, (x1 - x0) / 2 || 1))) for (var z = z0; z <= z1 + 0.01; z += Math.max(1, Math.min(step, (z1 - z0) / 2 || 1))) if (!this.at(Math.min(x, x1), Math.min(z, z1))) return false;
    return true;
  };

  // ---------------- grid ----------------
  function xLine(A, i) { return A.xAlign + i * SX; }
  function zLine(A, j) { return A.zAlign + j * SZ; }
  function xW(i) { return (((i % AVE_EVERY) + AVE_EVERY) % AVE_EVERY) === 0 ? W_AV : W_ST; }
  function zW(j) { return (((j % BLVD_EVERY) + BLVD_EVERY) % BLVD_EVERY) === 0 ? 18 : W_ST; }
  function curbRect(A, i, j) { var a = xLine(A, i), b = xLine(A, i + 1), c = zLine(A, j), d = zLine(A, j + 1); return { x0: a + xW(i) / 2, x1: b - xW(i + 1) / 2, z0: c + zW(j) / 2, z1: d - zW(j + 1) / 2 }; }
  function nodeOn(A, i, j) { var x = xLine(A, i), z = zLine(A, j); return A.mask.at(x, z) && A.mask.at(x + 6, z) && A.mask.at(x - 6, z) && A.mask.at(x, z + 6) && A.mask.at(x, z - 6); }

  // keep-outs: bridge decks and their landings (capsules) and Parkway Gardens
  function inKeepOut(A, x0, z0, x1, z1, pad) {
    pad = pad || 0;
    for (var k = 0; k < A.keep.length; k++) {
      var c = A.keep[k], hw = c.hw + pad;
      if (Math.max(c.ax, c.bx) + hw < x0 || Math.min(c.ax, c.bx) - hw > x1 || Math.max(c.az, c.bz) + hw < z0 || Math.min(c.az, c.bz) - hw > z1) continue;
      var L = Math.hypot(c.bx - c.ax, c.bz - c.az), n = Math.max(1, Math.ceil(L / 4));
      for (var s = 0; s <= n; s++) {
        var px = c.ax + (c.bx - c.ax) * s / n, pz = c.az + (c.bz - c.az) * s / n;
        var dx = Math.max(x0 - px, 0, px - x1), dz = Math.max(z0 - pz, 0, pz - z1);
        if (dx * dx + dz * dz < hw * hw) return true;
      }
    }
    return false;
  }
  function inPG(x0, z0, x1, z1) { var P = D.pg; return !!(P && x1 > P.x0 && x0 < P.x1 && z1 > P.z0 && z0 < P.z1); }

  // ---------------- facade atlas (8 x 8 cells, drawn once) ----------------
  // rows: 0 red brick walk-up, 1 brown brick, 2 grey/painted tenement, 3 projects (0-3 tan brick, 4-7 grey concrete),
  // 4 storefronts (1 floor, 4 bays), 5 plain ground floors (0-3) and warehouse (4-7, 16 m x 8 m),
  // 6 burned-out (0-3) and siding houses (4-7), 7 Parkway Gardens buff brick (0-5 upper, 6-7 entrances)
  var AT = 1024, CC = 128;
  function atlasUV(col, row, fu0, fu1, fv0, fv1) {
    var e = 0.6 / AT, u0 = col / 8 + e, u1 = (col + 1) / 8 - e, vb = 1 - (row + 1) / 8 + e, vt = 1 - row / 8 - e;
    return [u0 + (u1 - u0) * fu0, u0 + (u1 - u0) * fu1, vb + (vt - vb) * fv0, vb + (vt - vb) * fv1];
  }
  function makeAtlas(T) {
    var doc = window.document; if (!doc || !doc.createElement) return null;
    var cv = doc.createElement('canvas'), ev = doc.createElement('canvas'); cv.width = cv.height = ev.width = ev.height = AT;
    var x = cv.getContext && cv.getContext('2d'), e = ev.getContext && ev.getContext('2d'); if (!x || !e || !x.fillRect) return null;
    var R = rng(8401);
    e.fillStyle = '#000'; e.fillRect(0, 0, AT, AT);
    function rgb(c, k) { k = k || 1; return 'rgb(' + Math.round(Math.min(255, c[0] * k)) + ',' + Math.round(Math.min(255, c[1] * k)) + ',' + Math.round(Math.min(255, c[2] * k)) + ')'; }
    function wall(cx, cy, base, w, h, bricks) {
      x.fillStyle = rgb(base); x.fillRect(cx, cy, w || CC, h || CC);
      for (var i = 0; i < 260; i++) { x.fillStyle = rgb(base, 0.82 + R() * 0.3); x.fillRect(cx + R() * (w || CC), cy + R() * (h || CC), 2 + R() * 4, 1 + R() * 2); }
      if (bricks) { x.fillStyle = 'rgba(0,0,0,0.10)'; for (var yy = 0; yy < (h || CC); yy += 3) x.fillRect(cx, cy + yy, w || CC, 1); }
      var gr = x.createLinearGradient && x.createLinearGradient(0, cy, 0, cy + (h || CC));
      for (var s = 0; s < 5; s++) { x.fillStyle = 'rgba(20,18,16,' + (0.05 + R() * 0.1) + ')'; x.fillRect(cx + R() * (w || CC), cy, 3 + R() * 10, (h || CC) * (0.3 + R() * 0.7)); }
      return gr;
    }
    function windows(cx, cy, floors, opt) {
      opt = opt || {};
      for (var f = 0; f < floors; f++) for (var b = 0; b < 4; b++) {
        var wx = cx + b * 32 + 9, wy = cy + (floors - 1 - f) * (CC / floors) + 6, ww = 14, wh = CC / floors - 13;
        if (opt.big) { wx -= 3; ww += 6; }
        x.fillStyle = rgb(opt.trim || [205, 196, 180]); x.fillRect(wx - 2, wy - 3, ww + 4, 3); x.fillRect(wx - 1, wy + wh, ww + 2, 2);
        var r = R(), kind = r < (opt.board || 0.08) ? 'board' : r < (opt.board || 0.08) + (opt.broken || 0.05) ? 'broken' : 'glass';
        if (kind === 'board') { x.fillStyle = rgb([150 + R() * 30, 118, 74]); x.fillRect(wx, wy, ww, wh); x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(wx + ww / 2, wy, 1, wh); }
        else if (kind === 'broken') { x.fillStyle = '#0b0b0c'; x.fillRect(wx, wy, ww, wh); x.fillStyle = 'rgba(160,170,180,.5)'; x.fillRect(wx + 2, wy + 2, 4, 5); }
        else {
          x.fillStyle = rgb([40 + R() * 25, 48 + R() * 25, 58 + R() * 25]); x.fillRect(wx, wy, ww, wh);
          if (R() < 0.5) { x.fillStyle = rgb([120 + R() * 120, 100 + R() * 100, 80 + R() * 90]); x.fillRect(wx, wy, ww, wh * (0.3 + R() * 0.5)); }
          x.fillStyle = rgb(opt.frame || [190, 186, 176]); x.fillRect(wx + ww / 2 - 0.5, wy, 1, wh); x.fillRect(wx, wy + wh / 2, ww, 1);
          if (R() < 0.12) { x.fillStyle = '#9a9a96'; x.fillRect(wx + 2, wy + wh - 5, ww - 4, 5); }
          if (R() < (opt.lit == null ? 0.34 : opt.lit)) { e.fillStyle = rgb([255, 190 + R() * 50, 110 + R() * 60]); e.fillRect(wx, wy, ww, wh); }
        }
      }
    }
    function fireEscape(cx, cy, floors) {
      x.fillStyle = 'rgba(15,15,15,.9)';
      for (var f = 0; f < floors; f++) {
        var py = cy + (floors - f) * (CC / floors) - 6; x.fillRect(cx + 34, py, 60, 2);
        for (var k = 0; k < 6; k++) x.fillRect(cx + 34 + k * 12, py - 7, 1, 7);
        x.fillRect(cx + 34, py - 7, 60, 1);
        x.save && x.save(); x.beginPath && x.beginPath(); if (x.moveTo) { x.moveTo(cx + 40, py); x.lineTo(cx + 86, py - CC / floors + 2); x.lineWidth = 1.5; x.strokeStyle = 'rgba(15,15,15,.85)'; x.stroke(); } x.restore && x.restore();
      }
    }
    function graffiti(cx, cy, w, h) {
      var cols = ['#e03a3a', '#3a7be0', '#f2f2f2', '#2ad16a', '#e0c03a', '#c040e0', '#111'];
      for (var g = 0; g < 3; g++) {
        x.fillStyle = cols[Math.floor(R() * cols.length)]; x.font = 'bold ' + (10 + Math.floor(R() * 10)) + 'px sans-serif';
        if (x.fillText) x.fillText(['NYK', 'BX', 'RIP', '718', 'KING', 'GZ', 'TRAP', 'OG', 'BKLYN', 'SAGA'][Math.floor(R() * 10)], cx + R() * (w - 40), cy + h * (0.4 + R() * 0.5));
      }
    }
    var reds = [[132, 58, 44], [118, 52, 40], [146, 70, 52], [124, 66, 50], [110, 48, 38], [140, 62, 46], [128, 74, 58], [104, 56, 46]];
    var browns = [[96, 72, 58], [108, 84, 66], [88, 66, 52], [120, 96, 74], [92, 78, 66], [100, 70, 54], [116, 90, 72], [84, 70, 60]];
    var greys = [[150, 146, 138], [132, 128, 120], [170, 160, 140], [118, 124, 128], [160, 150, 128], [140, 120, 100], [126, 134, 120], [154, 140, 120]];
    for (var c = 0; c < 8; c++) {
      wall(c * CC, 0, reds[c], CC, CC, true); windows(c * CC, 0, 4, { board: c > 5 ? 0.25 : 0.07 }); if (c % 2 === 0) fireEscape(c * CC, 0, 4);
      wall(c * CC, CC, browns[c], CC, CC, true); windows(c * CC, CC, 4, { board: c > 5 ? 0.22 : 0.06 }); if (c % 3 === 0) fireEscape(c * CC, CC, 4);
      wall(c * CC, 2 * CC, greys[c], CC, CC, c < 4); windows(c * CC, 2 * CC, 4, { board: 0.1, trim: [150, 146, 140] }); if (c % 2 === 1) fireEscape(c * CC, 2 * CC, 4);
      if (c < 4) { wall(c * CC, 3 * CC, [[158, 120, 88], [150, 108, 80], [166, 128, 96], [140, 104, 78]][c], CC, CC, true); windows(c * CC, 3 * CC, 4, { board: 0.05, lit: 0.4, trim: [180, 170, 150] }); }
      else { wall(c * CC, 3 * CC, [[140, 138, 132], [128, 126, 120], [150, 146, 136], [120, 118, 114]][c - 4], CC, CC, false); windows(c * CC, 3 * CC, 4, { board: 0.06, lit: 0.4, trim: [120, 118, 112], frame: [90, 92, 94] }); }
    }
    // storefronts
    var signs = [['DELI GROCERY', [200, 40, 40]], ['LAUNDROMAT', [40, 90, 170]], ['BARBER', [30, 30, 30]], ['FRIED CHICKEN', [220, 150, 30]], ['LIQUORS', [120, 20, 30]], ['CHECK CASHING', [30, 120, 60]], ['99c STORE', [200, 60, 140]], ['', [60, 60, 60]]];
    for (var s = 0; s < 8; s++) {
      var sx = s * CC, sy = 4 * CC; wall(sx, sy, reds[(s + 3) % 8], CC, CC, true);
      x.fillStyle = rgb(signs[s][1]); x.fillRect(sx + 2, sy + 10, CC - 4, 26);
      if (signs[s][0]) { x.fillStyle = '#fff'; x.font = 'bold 13px sans-serif'; if (x.fillText) x.fillText(signs[s][0], sx + 6, sy + 28); e.fillStyle = rgb(signs[s][1], 1.4); e.fillRect(sx + 2, sy + 10, CC - 4, 26); }
      var shut = s === 7 ? 1 : R() * 0.8;
      for (var b2 = 0; b2 < 3; b2++) {
        var bx2 = sx + 6 + b2 * 41, by2 = sy + 44, bw2 = 36, bh2 = 78;
        x.fillStyle = '#20262b'; x.fillRect(bx2, by2, bw2, bh2);
        if (R() > shut) { e.fillStyle = 'rgb(240,220,170)'; e.fillRect(bx2, by2, bw2, bh2 * 0.8); x.fillStyle = 'rgba(200,190,150,.35)'; x.fillRect(bx2, by2, bw2, bh2); }
        x.fillStyle = '#7c7f80'; var sh = bh2 * (R() < shut ? 1 : 0.25); x.fillRect(bx2, by2, bw2, sh); x.fillStyle = 'rgba(0,0,0,.25)'; for (var l2 = 0; l2 < sh; l2 += 4) x.fillRect(bx2, by2 + l2, bw2, 1);
      }
      graffiti(sx, sy + 40, CC, 88);
    }
    // plain ground floors + warehouses
    for (var p = 0; p < 4; p++) {
      var px = p * CC, py = 5 * CC; wall(px, py, reds[p * 2], CC, CC, true);
      for (var d = 0; d < 4; d++) {
        var dx = px + d * 32 + 8;
        if (d === 1) { x.fillStyle = '#2a1e16'; x.fillRect(dx, py + 40, 16, 88); x.fillStyle = '#8a8478'; x.fillRect(dx - 4, py + 118, 24, 10); }
        else { x.fillStyle = R() < 0.4 ? '#8a6a44' : '#22282e'; x.fillRect(dx, py + 46, 16, 52); x.fillStyle = 'rgba(20,20,20,.9)'; for (var gb = 0; gb < 5; gb++) x.fillRect(dx + gb * 4, py + 46, 1, 52); }
      }
      graffiti(px, py + 50, CC, 78);
      var wx2 = (p + 4) * CC; x.fillStyle = rgb([[120, 118, 112], [112, 84, 64], [100, 104, 108], [130, 120, 100]][p]); x.fillRect(wx2, py, CC, CC);
      x.fillStyle = 'rgba(0,0,0,.18)'; for (var v = 0; v < CC; v += 4) x.fillRect(wx2 + v, py, 1, CC);
      for (var r2 = 0; r2 < 3; r2++) { x.fillStyle = 'rgba(110,60,30,' + (0.15 + R() * 0.2) + ')'; x.fillRect(wx2 + R() * CC, py + R() * 40, 20 + R() * 30, 40 + R() * 80); }
      x.fillStyle = '#5c5e5e'; x.fillRect(wx2 + 18, py + 52, 48, 76); x.fillStyle = 'rgba(0,0,0,.3)'; for (var q2 = 0; q2 < 76; q2 += 5) x.fillRect(wx2 + 18, py + 52 + q2, 48, 1);
      x.fillStyle = '#2a3036'; x.fillRect(wx2 + 80, py + 84, 14, 44); x.fillStyle = 'rgba(60,70,80,.9)'; for (var w2 = 0; w2 < 5; w2++) x.fillRect(wx2 + 8 + w2 * 24, py + 14, 16, 10);
      graffiti(wx2, py + 60, CC, 68);
    }
    // burned-out and siding houses
    for (var bnum = 0; bnum < 4; bnum++) {
      var bx = bnum * CC, by = 6 * CC; wall(bx, by, reds[bnum + 4], CC, CC, true);
      for (var f2 = 0; f2 < 4; f2++) for (var b3 = 0; b3 < 4; b3++) {
        var wxx = bx + b3 * 32 + 9, wyy = by + f2 * 32 + 6; x.fillStyle = R() < 0.5 ? '#050505' : '#7a5c3a'; x.fillRect(wxx, wyy, 14, 19);
        x.fillStyle = 'rgba(0,0,0,.55)'; x.fillRect(wxx - 3, wyy - 10, 20, 12);
      }
      x.fillStyle = 'rgba(10,8,6,.45)'; x.fillRect(bx, by, CC, CC * 0.5);
      var hx = (bnum + 4) * CC, sc = [[176, 168, 140], [150, 160, 150], [170, 150, 130], [140, 150, 168]][bnum];
      x.fillStyle = rgb(sc); x.fillRect(hx, by, CC, CC); x.fillStyle = 'rgba(0,0,0,.12)'; for (var l3 = 0; l3 < CC; l3 += 4) x.fillRect(hx, by + l3, CC, 1);
      windows(hx, by, 4, { board: 0.15, trim: [230, 228, 220] });
    }
    // Parkway Gardens: buff brick, steel windows in pairs, light stone bands
    for (var pg = 0; pg < 8; pg++) {
      var gx = pg * CC, gy = 7 * CC; wall(gx, gy, [[196, 168, 126], [188, 160, 118], [202, 176, 134], [190, 164, 124], [184, 156, 116], [198, 170, 130], [192, 166, 126], [186, 160, 120]][pg], CC, CC, true);
      x.fillStyle = 'rgba(235,228,210,.8)'; for (var band = 0; band < 4; band++) x.fillRect(gx, gy + band * 32 + 28, CC, 3);
      windows(gx, gy, 4, { board: 0.06, broken: 0.03, lit: 0.38, trim: [226, 220, 204], frame: [70, 72, 74], big: true });
      if (pg >= 6) { x.fillStyle = '#d8d0bc'; x.fillRect(gx + 40, gy + 92, 48, 36); x.fillStyle = '#1c1a18'; x.fillRect(gx + 50, gy + 100, 28, 28); e.fillStyle = 'rgb(255,215,150)'; e.fillRect(gx + 58, gy + 94, 12, 5); }
    }
    var map = new T.CanvasTexture(cv), em = new T.CanvasTexture(ev);
    [map, em].forEach(function (t) { if (T.SRGBColorSpace) t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true; });
    return { map: map, em: em };
  }
  function makeNoise(T, kind) {
    var doc = window.document; if (!doc || !doc.createElement) return null;
    var cv = doc.createElement('canvas'), n = 128; cv.width = cv.height = n; var x = cv.getContext && cv.getContext('2d'); if (!x || !x.fillRect) return null;
    var R = rng(kind === 'fence' ? 77 : kind === 'pool' ? 78 : 79);
    if (kind === 'fence') { // chain-link diamonds with alpha
      x.clearRect && x.clearRect(0, 0, n, n); x.strokeStyle = 'rgba(150,152,150,1)'; x.lineWidth = 2;
      if (x.beginPath) { x.beginPath(); for (var k = -n; k < n * 2; k += 16) { x.moveTo(k, 0); x.lineTo(k + n, n); x.moveTo(k, n); x.lineTo(k + n, 0); } x.stroke(); }
      x.fillStyle = 'rgba(120,120,118,1)'; x.fillRect(0, 0, n, 4);
    } else if (kind === 'pool') { // radial light pool
      var gr = x.createRadialGradient && x.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
      if (gr) { gr.addColorStop(0, 'rgba(255,200,130,0.9)'); gr.addColorStop(0.5, 'rgba(255,170,90,0.35)'); gr.addColorStop(1, 'rgba(255,160,80,0)'); x.fillStyle = gr; x.fillRect(0, 0, n, n); }
    } else { // grime for ground
      x.fillStyle = '#c8c8c8'; x.fillRect(0, 0, n, n);
      for (var i = 0; i < 1400; i++) { var v = Math.round(150 + R() * 100); x.fillStyle = 'rgb(' + v + ',' + v + ',' + v + ')'; x.fillRect(R() * n, R() * n, 1 + R() * 3, 1 + R() * 3); }
      for (var c = 0; c < 6; c++) { x.fillStyle = 'rgba(60,60,60,.25)'; x.fillRect(R() * n, R() * n, 1, 10 + R() * 40); }
    }
    var t = new T.CanvasTexture(cv); if (kind !== 'pool' && T.RepeatWrapping) { t.wrapS = t.wrapT = T.RepeatWrapping; } t.needsUpdate = true; return t;
  }
  var MAT = null;
  function mats() {
    if (MAT) return MAT;
    var T = N.T(), A = null, gn = null, fn = null, pn = null;
    try { A = makeAtlas(T); } catch (e) { N.say('districts atlas: ' + e.message); }
    try { gn = makeNoise(T, 'ground'); fn = makeNoise(T, 'fence'); pn = makeNoise(T, 'pool'); } catch (e) { N.say('districts textures: ' + e.message); }
    var L = T.MeshLambertMaterial || T.MeshBasicMaterial;
    MAT = {
      fac: new L(A ? { map: A.map, emissiveMap: A.em, emissive: T.Color ? new T.Color(1, 0.85, 0.6) : undefined, emissiveIntensity: 0, vertexColors: true } : { vertexColors: true }),
      ground: new L({ map: gn || undefined, vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }),
      solid: new L({ vertexColors: true }),
      fence: new L({ map: fn || undefined, color: fn ? undefined : 0x8a8c8a, transparent: !!fn, alphaTest: 0.4, side: T.DoubleSide, depthWrite: true, opacity: fn ? 1 : 0.35 }),
      lamp: new T.MeshBasicMaterial({ color: 0x5a5448 }),
      pool: new T.MeshBasicMaterial({ map: pn || undefined, transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }),
      wire: T.LineBasicMaterial ? new T.LineBasicMaterial({ color: 0x141414 }) : null
    };
    if (MAT.fac.emissive === undefined) delete MAT.fac.emissive;
    return MAT;
  }

  // ---------------- geometry emitters ----------------
  function Buckets() { this.fac = new N.GB(); this.ground = new N.GB(); this.solid = new N.GB(); this.fence = new N.GB(); this.lamp = new N.GB(); this.pool = new N.GB(); this.wire = []; this.cols = { tri: new N.GB(), box: [] }; }
  // flat top quad (faces up)
  function top(gb, x0, z0, x1, z1, y, c, uvScale) { var s = uvScale || 6, b = gb.v(x0, y, z0, c[0], c[1], c[2], x0 / s, z0 / s); gb.v(x0, y, z1, c[0], c[1], c[2], x0 / s, z1 / s); gb.v(x1, y, z1, c[0], c[1], c[2], x1 / s, z1 / s); gb.v(x1, y, z0, c[0], c[1], c[2], x1 / s, z0 / s); gb.quad(b, b + 1, b + 2, b + 3); }
  // vertical quad from (ax,az) to (bx,bz) (outward normal on the left of travel when z points down), y0..y1
  function wallQ(gb, ax, az, bx, bz, y0, y1, c, uv) {
    uv = uv || [0, 1, 0, 1]; var b = gb.v(ax, y0, az, c[0], c[1], c[2], uv[0], uv[2]); gb.v(ax, y1, az, c[0], c[1], c[2], uv[0], uv[3]); gb.v(bx, y1, bz, c[0], c[1], c[2], uv[1], uv[3]); gb.v(bx, y0, bz, c[0], c[1], c[2], uv[1], uv[2]); gb.quad(b, b + 1, b + 2, b + 3);
  }
  function box(gb, x0, y0, z0, x1, y1, z1, c, bottom) {
    var k = [c, shade(c, 0.86), shade(c, 0.78), shade(c, 0.92), shade(c, 0.82)];
    top(gb, x0, z0, x1, z1, y1, k[0], 4);
    wallQ(gb, x0, z0, x1, z0, y0, y1, k[1]); wallQ(gb, x1, z0, x1, z1, y0, y1, k[2]); wallQ(gb, x1, z1, x0, z1, y0, y1, k[3]); wallQ(gb, x0, z1, x0, z0, y0, y1, k[4]);
    if (bottom) { var b = gb.v(x0, y0, z0, c[0], c[1], c[2]); gb.v(x1, y0, z0, c[0], c[1], c[2]); gb.v(x1, y0, z1, c[0], c[1], c[2]); gb.v(x0, y0, z1, c[0], c[1], c[2]); gb.quad(b, b + 1, b + 2, b + 3); }
  }
  // oriented box: centre, half sizes, direction (unit) along x
  function obox(gb, cx, cz, y0, y1, hx, hz, ux, uz, c) {
    var px = -uz, pz = ux;
    var P = [[cx - ux * hx - px * hz, cz - uz * hx - pz * hz], [cx + ux * hx - px * hz, cz + uz * hx - pz * hz], [cx + ux * hx + px * hz, cz + uz * hx + pz * hz], [cx - ux * hx + px * hz, cz - uz * hx + pz * hz]];
    // make the order match the axis-aligned box (x0z0 -> x1z0 -> x1z1 -> x0z1): check orientation
    var cr = (P[1][0] - P[0][0]) * (P[2][1] - P[0][1]) - (P[1][1] - P[0][1]) * (P[2][0] - P[0][0]); if (cr < 0) P.reverse();
    var b = gb.v(P[0][0], y1, P[0][1], c[0], c[1], c[2]); gb.v(P[3][0], y1, P[3][1], c[0], c[1], c[2]); gb.v(P[2][0], y1, P[2][1], c[0], c[1], c[2]); gb.v(P[1][0], y1, P[1][1], c[0], c[1], c[2]); gb.quad(b, b + 1, b + 2, b + 3);
    for (var i = 0; i < 4; i++) { var a = P[i], q = P[(i + 1) % 4]; wallQ(gb, a[0], a[1], q[0], q[1], y0, y1, shade(c, 0.8 + 0.05 * i)); }
  }
  function colBox(B, x0, y0, z0, x1, y1, z1, theta) { B.cols.box.push({ cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, hx: (x1 - x0) / 2, hz: (z1 - z0) / 2, y0: y0, y1: y1, th: theta || 0 }); }

  // a facade wall with whole bays and floors from the atlas
  function facade(B, ax, az, bx, bz, y0, floors, style, gfKind, tint, R) {
    var gb = B.fac, L = Math.hypot(bx - ax, bz - az); if (L < 2) return;
    var nb = Math.max(1, Math.round(L / BAY)), ux = (bx - ax) / nb, uz = (bz - az) / nb;
    var row = style.row, cols = style.cols, y = y0;
    if (gfKind) { // ground floor band
      for (var t = 0; t < nb; t += 4) {
        var k = Math.min(4, nb - t), sx = ax + ux * t, sz = az + uz * t, ex = ax + ux * (t + k), ez = az + uz * (t + k);
        var cell = gfKind === 'store' ? [D._deli || R() < 0.3 ? 0 : Math.floor(R() * 8), 4] : gfKind === 'ware' ? [4 + Math.floor(R() * 4), 5] : gfKind === 'pg' ? [6 + Math.floor(R() * 2), 7] : gfKind === 'burnt' ? [Math.floor(R() * 4), 6] : [Math.floor(R() * 4), 5];
        var hh = gfKind === 'pg' ? FLOOR : GFH;
        var uv = gfKind === 'pg' ? atlasUV(cell[0], cell[1], 0, k / 4, 0, 0.25) : atlasUV(cell[0], cell[1], 0, k / 4, 0, 1);
        wallQ(gb, sx, sz, ex, ez, y, y + hh, tint, uv);
        if (gfKind === 'store') (D._sg || (D._sg = [])).push([sx, sz, ex, ez, cell[0]]); // v8.9: which sign hangs where (interiors match it)
      }
      y += gfKind === 'pg' ? FLOOR : GFH; floors -= 1;
    }
    var vt = 0;
    while (floors > 0) {
      var fl = Math.min(4, floors);
      for (var t2 = 0; t2 < nb; t2 += 4) {
        var k2 = Math.min(4, nb - t2), c = cols[Math.floor(R() * cols.length)];
        var sx2 = ax + ux * t2, sz2 = az + uz * t2, ex2 = ax + ux * (t2 + k2), ez2 = az + uz * (t2 + k2);
        wallQ(gb, sx2, sz2, ex2, ez2, y, y + fl * FLOOR, tint, atlasUV(c, row, 0, k2 / 4, 0, fl / 4));
      }
      y += fl * FLOOR; floors -= fl; vt++;
    }
    return y;
  }
  var STYLES = {
    red: { row: 0, cols: [0, 1, 2, 3, 4, 5] }, redBad: { row: 0, cols: [6, 7] }, brown: { row: 1, cols: [0, 1, 2, 3, 4, 5, 6, 7] },
    grey: { row: 2, cols: [0, 1, 2, 3, 4, 5, 6, 7] }, proj: { row: 3, cols: [0, 1, 2, 3] }, projC: { row: 3, cols: [4, 5, 6, 7] },
    burnt: { row: 6, cols: [0, 1, 2, 3] }, siding: { row: 6, cols: [4, 5, 6, 7] }, pg: { row: 7, cols: [0, 1, 2, 3, 4, 5] }
  };
  // a building: axis-aligned footprint, flat roof with parapet and clutter
  function building(B, b, R) {
    var y0 = g0() + Y_WALK, x0 = b.x0, x1 = b.x1, z0 = b.z0, z1 = b.z1, fl = b.floors;
    var st = STYLES[b.style] || STYLES.red, gf = b.gf, tint = b.tint || [1, 1, 1];
    var ytop = y0;
    if (b.style === 'ware') {
      var H = b.h || 9, sides = [[x0, z0, x1, z0], [x1, z0, x1, z1], [x1, z1, x0, z1], [x0, z1, x0, z0]];
      sides.forEach(function (s) {
        var L = Math.hypot(s[2] - s[0], s[3] - s[1]), n = Math.max(1, Math.round(L / 16));
        for (var i = 0; i < n; i++) { var c = 4 + Math.floor(R() * 4); wallQ(B.fac, s[0] + (s[2] - s[0]) * i / n, s[1] + (s[3] - s[1]) * i / n, s[0] + (s[2] - s[0]) * (i + 1) / n, s[1] + (s[3] - s[1]) * (i + 1) / n, y0, y0 + H, tint, atlasUV(c, 5, 0, 1, 0, 1)); }
      });
      ytop = y0 + H;
    } else {
      var sides2 = [[x0, z0, x1, z0, b.front === 'n'], [x1, z0, x1, z1, b.front === 'e'], [x1, z1, x0, z1, b.front === 's'], [x0, z1, x0, z0, b.front === 'w']];
      sides2.forEach(function (s) { ytop = facade(B, s[0], s[1], s[2], s[3], y0, fl, st, gf === 'none' ? null : s[4] ? gf : (gf === 'pg' ? 'pg' : gf === 'burnt' ? 'burnt' : 'plain'), tint, R) || ytop; });
    }
    // v9.8: apartments look built, not boxed: a cornice, fire escapes, window AC units, an entrance with a canopy
    if (b.style !== 'ware' && b.style !== 'burnt' && b.style !== 'pg' && fl >= 2 && b.front) {
      var fr = b.front, fA = fr === 'n' || fr === 's', fn = fr === 'n' || fr === 'w' ? -1 : 1, fline = fr === 'n' ? z0 : fr === 's' ? z1 : fr === 'w' ? x0 : x1;
      var lo = fA ? x0 : z0, hi = fA ? x1 : z1, flen = hi - lo;
      var fb = function (a0, a1, yA, yB, o0, o1, c) { var p0 = fline + fn * o0, p1 = fline + fn * o1; if (fA) box(B.solid, a0, yA, Math.min(p0, p1), a1, yB, Math.max(p0, p1), c); else box(B.solid, Math.min(p0, p1), yA, a0, Math.max(p0, p1), yB, a1, c); };
      var cc2 = shade(b.parapet || [0.62, 0.56, 0.48], 1.05);
      fb(lo - 0.1, hi + 0.1, ytop - 0.55, ytop - 0.1, 0, 0.45, cc2); fb(lo - 0.15, hi + 0.15, ytop - 0.1, ytop + 0.05, 0, 0.55, shade(cc2, 0.9));
      var y1st = y0 + (gf && gf !== 'none' ? GFH : 0);
      if ((b.style === 'red' || b.style === 'redBad' || b.style === 'brown' || b.style === 'grey' || b.style === 'siding') && fl >= 4 && flen > 7 && R() < 0.65) {
        var ea = lo + flen * (0.3 + R() * 0.4) - 2.2, eb = ea + 4.4, iron2 = [0.09, 0.09, 0.1];
        for (var fy = y1st + FLOOR - 0.1; fy < ytop - 1.5; fy += FLOOR) {
          fb(ea, eb, fy, fy + 0.08, 0, 1.2, iron2); fb(ea, eb, fy + 0.95, fy + 1.0, 1.15, 1.22, iron2);
          fb(ea, ea + 0.06, fy, fy + 1.0, 0, 1.22, iron2); fb(eb - 0.06, eb, fy, fy + 1.0, 0, 1.22, iron2);
          for (var bb = ea + 0.4; bb < eb; bb += 0.4) fb(bb, bb + 0.03, fy, fy + 0.95, 1.17, 1.22, iron2);
          fb(ea + 0.6, ea + 0.66, fy - FLOOR + 1.0, fy, 0.5, 0.56, iron2); fb(ea + 1.2, ea + 1.26, fy - FLOOR + 1.0, fy, 0.5, 0.56, iron2); // ladder
        }
      }
      for (var ay = y1st + 0.9; ay < ytop - 1.5; ay += FLOOR) for (var aa = lo + 1.7; aa < hi - 1.5; aa += BAY) if (R() < 0.09) fb(aa - 0.35, aa + 0.35, ay, ay + 0.45, 0, 0.42, [0.72, 0.72, 0.7]);
      if (gf !== 'store' && gf !== 'none' && flen > 6) { var da = lo + flen / 2; fb(da - 0.7, da + 0.7, y0, y0 + 2.4, 0, 0.06, [0.2, 0.14, 0.1]); fb(da - 1.2, da + 1.2, y0 + 2.6, y0 + 2.75, 0, 1.4, [0.12, 0.14, 0.18]); fb(da - 1.0, da + 1.0, y0, y0 + 0.15, 0, 1.0, [0.6, 0.58, 0.55]); }
    }
    // roof + parapet
    top(B.solid, x0, z0, x1, z1, ytop, R() < 0.5 ? COL.roof : COL.roofGravel, 4);
    var p = 0.35, ph = b.style === 'ware' ? 0.6 : 0.9, pc = shade(b.parapet || [0.42, 0.36, 0.32], 1);
    box(B.solid, x0, ytop, z0, x1, ytop + ph, z0 + p, pc); box(B.solid, x0, ytop, z1 - p, x1, ytop + ph, z1, pc);
    box(B.solid, x0, ytop, z0 + p, x0 + p, ytop + ph, z1 - p, pc); box(B.solid, x1 - p, ytop, z0 + p, x1, ytop + ph, z1 - p, pc);
    var w = x1 - x0, d = z1 - z0;
    if (b.style !== 'ware' && w > 8 && d > 8) {
      if (R() < 0.7) { var hx = x0 + w * (0.2 + R() * 0.5), hz = z0 + d * (0.2 + R() * 0.5); box(B.solid, hx, ytop, hz, hx + 3, ytop + 2.6, hz + 3.5, [0.40, 0.36, 0.33]); }
      if (R() < 0.5) { var ax = x0 + w * (0.1 + R() * 0.7), az = z0 + d * (0.1 + R() * 0.7); box(B.solid, ax, ytop, az, ax + 1.4, ytop + 1.1, az + 1.0, [0.55, 0.56, 0.55]); }
      if (b.tank) waterTower(B, x0 + w * 0.6, z0 + d * 0.4, ytop);
    }
    // collider (one box per building)
    colBox(B, x0, g0(), z0, x1, ytop, z1);
    D.stats.buildings++; reg(x0, z0, x1, z1, y0, ytop - y0, b.style, gf, b.front);
    return ytop;
  }
  // v8.8: every building is registered so nyc-interiors.js can find its doors
  D.bmap = new Map();
  function reg(x0, z0, x1, z1, y0, h, style, gf, front) { var k = Math.round(x0 * 2) + ',' + Math.round(z0 * 2), sg = D._sg && D._sg.length ? D._sg : null; D._sg = []; if (!D.bmap.has(k)) D.bmap.set(k, { id: 'd' + k, x0: x0, z0: z0, x1: x1, z1: z1, y0: y0, h: h, style: style, gf: gf, front: front, signs: sg }); }
  // v8.8: detached houses (siding, gable roof, porch, yard, picket fence)
  var HOUSE_COLS = [[0.86, 0.84, 0.78], [0.62, 0.72, 0.80], [0.78, 0.70, 0.55], [0.70, 0.78, 0.66], [0.86, 0.80, 0.62], [0.74, 0.62, 0.58], [0.92, 0.92, 0.90], [0.55, 0.58, 0.62]];
  var ROOF_COLS = [[0.28, 0.27, 0.28], [0.40, 0.25, 0.20], [0.22, 0.26, 0.32], [0.35, 0.33, 0.30]];
  function quadPts(gb, P, c) { var b = gb.v(P[0][0], P[0][1], P[0][2], c[0], c[1], c[2]); for (var i = 1; i < 4; i++) gb.v(P[i][0], P[i][1], P[i][2], c[0], c[1], c[2]); gb.quad(b, b + 1, b + 2, b + 3); }
  function triPts(gb, P, c) { var b = gb.v(P[0][0], P[0][1], P[0][2], c[0], c[1], c[2]); gb.v(P[1][0], P[1][1], P[1][2], c[0], c[1], c[2]); gb.v(P[2][0], P[2][1], P[2][2], c[0], c[1], c[2]); gb.tri(b, b + 1, b + 2); }
  function gable(gb, x0, z0, x1, z1, ye, yr, alongX, c, wallC) { // roof over the rectangle, ridge along x (alongX) or z
    var o = 0.45, X0 = x0 - o, X1 = x1 + o, Z0 = z0 - o, Z1 = z1 + o, k1 = shade(c, 0.92), k2 = shade(c, 0.75);
    if (alongX) { var zm = (z0 + z1) / 2;
      quadPts(gb, [[X0, ye, Z0], [X0, yr, zm], [X1, yr, zm], [X1, ye, Z0]], k1); quadPts(gb, [[X0, yr, zm], [X0, ye, Z1], [X1, ye, Z1], [X1, yr, zm]], k2);
      triPts(gb, [[x0, ye, z1], [x0, yr, zm], [x0, ye, z0]], shade(wallC, 0.8)); triPts(gb, [[x1, ye, z0], [x1, yr, zm], [x1, ye, z1]], shade(wallC, 0.85));
    } else { var xm = (x0 + x1) / 2;
      quadPts(gb, [[X0, ye, Z0], [X0, ye, Z1], [xm, yr, Z1], [xm, yr, Z0]], k1); quadPts(gb, [[xm, yr, Z0], [xm, yr, Z1], [X1, ye, Z1], [X1, ye, Z0]], k2);
      triPts(gb, [[x0, ye, z0], [xm, yr, z0], [x1, ye, z0]], shade(wallC, 0.86)); triPts(gb, [[x1, ye, z1], [xm, yr, z1], [x0, ye, z1]], shade(wallC, 0.9));
    }
  }
  // v9.8: houses redesigned: stone foundation, corner boards and frieze, shutters and sills on every window, a chimney,
  // a porch with railings, an attached garage with a driveway on about half of them (a real car can park there),
  // a mailbox at the gate and trash cans by the side
  var SHUTTER_COLS = [[0.1, 0.18, 0.12], [0.08, 0.08, 0.09], [0.38, 0.1, 0.1], [0.14, 0.2, 0.32], [0.35, 0.33, 0.3]];
  function house(B, lx0, lz0, lx1, lz1, side, R) {
    var y = g0() + Y_WALK, alongX = side === 'n' || side === 's', set = 4.5 + R() * 1.5, dep = 9 + R() * 2.5;
    var wl = (alongX ? lx1 - lx0 : lz1 - lz0) - 4.2, x0, x1, z0, z1;
    var gar = alongX && wl > 10.5 && R() < 0.5, gw = 3.8; if (gar) wl -= gw + 0.3;
    var garLeft = R() < 0.5;
    if (alongX) { x0 = lx0 + 1.2 + (gar && garLeft ? gw + 0.3 : 0); x1 = x0 + wl; if (side === 'n') { z0 = lz0 + set; z1 = z0 + dep; } else { z1 = lz1 - set; z0 = z1 - dep; } }
    else { z0 = lz0 + 1.2; z1 = z0 + wl; if (side === 'w') { x0 = lx0 + set; x1 = x0 + dep; } else { x1 = lx1 - set; x0 = x1 - dep; } }
    var fl = R() < 0.3 ? 1 : 2, H = fl * 3.0 + 0.5, wc = HOUSE_COLS[Math.floor(R() * HOUSE_COLS.length)], rc = ROOF_COLS[Math.floor(R() * ROOF_COLS.length)], trim = [0.93, 0.93, 0.9];
    var shc = SHUTTER_COLS[Math.floor(R() * SHUTTER_COLS.length)], stone = R() < 0.5 ? [0.55, 0.53, 0.5] : [0.5, 0.38, 0.32];
    box(B.solid, x0 - 0.05, y, z0 - 0.05, x1 + 0.05, y + 0.6, z1 + 0.05, stone); box(B.solid, x0, y + 0.6, z0, x1, y + H, z1, wc);
    // corner boards and a frieze band under the eaves
    [[x0, z0], [x1, z0], [x0, z1], [x1, z1]].forEach(function (c) { box(B.solid, c[0] - 0.08, y + 0.6, c[1] - 0.08, c[0] + 0.08, y + H, c[1] + 0.08, trim); });
    box(B.solid, x0 - 0.06, y + H - 0.32, z0 - 0.06, x1 + 0.06, y + H, z1 + 0.06, trim);
    if (fl === 2) box(B.solid, x0 - 0.04, y + 3.35, z0 - 0.04, x1 + 0.04, y + 3.47, z1 + 0.04, shade(wc, 0.85));
    var ridge = y + H + 2.4 + R() * 0.8;
    gable(B.solid, x0, z0, x1, z1, y + H, ridge, alongX, rc, wc);
    // chimney through the roof near one gable end
    var chx = alongX ? (R() < 0.5 ? x0 + 1.2 : x1 - 1.9) : (x0 + x1) / 2 + 0.6, chz = alongX ? (z0 + z1) / 2 + 0.6 : (R() < 0.5 ? z0 + 1.2 : z1 - 1.9);
    box(B.solid, chx, y + H - 0.5, chz, chx + 0.75, ridge + 1.0, chz + 0.75, [0.48, 0.26, 0.2]); box(B.solid, chx - 0.06, ridge + 1.0, chz - 0.06, chx + 0.81, ridge + 1.12, chz + 0.81, [0.35, 0.33, 0.32]);
    // front face: door, windows with shutters and sills, porch
    var fx, fz, nx, nz;
    if (side === 'n') { fz = z0; nx = 0; nz = -1; } else if (side === 's') { fz = z1; nx = 0; nz = 1; } else if (side === 'w') { fx = x0; nx = -1; nz = 0; } else { fx = x1; nx = 1; nz = 0; }
    var a0 = alongX ? x0 : z0, a1 = alongX ? x1 : z1, L = a1 - a0, dpos = a0 + L * (R() < 0.5 ? 0.3 : 0.7);
    function at(a, off) { return alongX ? [a, fz + nz * off] : [fx + nx * off, a]; }
    function pane(a, yb, w, h, c, off) { var p = at(a, off || 0.06), hw = w / 2; if (alongX) box(B.solid, p[0] - hw, yb, Math.min(p[1], fz), p[0] + hw, yb + h, Math.max(p[1], fz), c); else box(B.solid, Math.min(p[0], fx), yb, p[1] - hw, Math.max(p[0], fx), yb + h, p[1] + hw, c); }
    pane(dpos, y + 0.6, 1.3, 2.3, trim, 0.05); pane(dpos, y + 0.65, 1.0, 2.1, [0.35 + R() * 0.3, 0.18, 0.12], 0.09); pane(dpos + 0.32, y + 1.6, 0.1, 0.1, [0.8, 0.7, 0.3], 0.12);
    var nw = Math.max(2, Math.min(4, Math.round(L / 2.6)));
    for (var f = 0; f < fl; f++) for (var wi = 0; wi < nw; wi++) {
      var a = a0 + L * (wi + 0.5) / nw; if (f === 0 && Math.abs(a - dpos) < 1.6) continue; var yb = y + 1.5 + f * 3.0;
      pane(a, yb - 0.08, 1.3, 1.62, trim, 0.05); pane(a, yb, 1.1, 1.46, [0.16, 0.2, 0.26], 0.08); pane(a, yb + 0.7, 1.1, 0.06, trim, 0.1); pane(a, yb, 0.05, 1.46, trim, 0.1);
      pane(a, yb - 0.2, 1.5, 0.12, trim, 0.16); // sill
      pane(a - 0.95, yb - 0.05, 0.45, 1.56, shc, 0.1); pane(a + 0.95, yb - 0.05, 0.45, 1.56, shc, 0.1);
      if (f === 1 && R() < 0.15) pane(a, yb, 0.7, 0.45, [0.7, 0.7, 0.68], 0.4); // window AC unit
    }
    // porch slab, steps, posts, railings and roof
    var pw = 3.8, pd = 2.3, pc = at(dpos, pd / 2), q0 = alongX ? pc[0] - pw / 2 : pc[0] - pd / 2, q1 = alongX ? pc[0] + pw / 2 : pc[0] + pd / 2, r0 = alongX ? pc[1] - pd / 2 : pc[1] - pw / 2, r1 = alongX ? pc[1] + pd / 2 : pc[1] + pw / 2;
    box(B.solid, q0, y, r0, q1, y + 0.55, r1, stone);
    var st = at(dpos, pd + 0.45); box(B.solid, st[0] - (alongX ? 0.9 : 0.4), y, st[1] - (alongX ? 0.4 : 0.9), st[0] + (alongX ? 0.9 : 0.4), y + 0.28, st[1] + (alongX ? 0.4 : 0.9), stone);
    [-1, 1].forEach(function (sg) {
      var pp = at(dpos + sg * (pw / 2 - 0.15), pd - 0.15); box(B.solid, pp[0] - 0.11, y + 0.55, pp[1] - 0.11, pp[0] + 0.11, y + 3.1, pp[1] + 0.11, trim);
      var ra = at(dpos + sg * (pw / 2 - 0.15) - sg * 0.6, pd - 0.15), rb = at(dpos + sg * 0.75, pd - 0.15); // railing from the post toward the steps
      box(B.solid, Math.min(ra[0], rb[0]) - 0.04, y + 1.35, Math.min(ra[1], rb[1]) - 0.04, Math.max(ra[0], rb[0]) + 0.04, y + 1.45, Math.max(ra[1], rb[1]) + 0.04, trim);
      box(B.solid, Math.min(ra[0], rb[0]) - 0.03, y + 0.55, Math.min(ra[1], rb[1]) - 0.03, Math.max(ra[0], rb[0]) + 0.03, y + 0.62, Math.max(ra[1], rb[1]) + 0.03, trim);
    });
    box(B.solid, q0 - 0.15, y + 3.1, r0 - 0.15, q1 + 0.15, y + 3.32, r1 + 0.15, rc);
    // walk to the sidewalk, picket fence with a gate gap, mailbox post by the gate
    var e0 = at(dpos, pd + 0.9), e1 = at(dpos, set - 0.2);
    top(B.ground, Math.min(e0[0], e1[0]) - (alongX ? 0.7 : 0), Math.min(e0[1], e1[1]) - (alongX ? 0 : 0.7), Math.max(e0[0], e1[0]) + (alongX ? 0.7 : 0), Math.max(e0[1], e1[1]) + (alongX ? 0 : 0.7), g0() + Y_LOT + 0.02, COL.path);
    var fcol = R() < 0.6 ? trim : [0.45, 0.33, 0.22], la0 = alongX ? lx0 : lz0, la1 = alongX ? lx1 : lz1;
    // garage + driveway on one end
    var dr0 = 1e9, dr1 = -1e9;
    if (gar) {
      var gx0 = garLeft ? lx0 + 1.2 : x1 + 0.3, gx1 = gx0 + gw, gz0 = side === 'n' ? z0 + 0.4 : z1 - 6.6, gz1 = gz0 + 6.2;
      box(B.solid, gx0, y, gz0, gx1, y + 3.0, gz1, wc); box(B.solid, gx0 - 0.15, y + 3.0, gz0 - 0.15, gx1 + 0.15, y + 3.25, gz1 + 0.15, rc);
      var gfz = side === 'n' ? gz0 : gz1; box(B.solid, gx0 + 0.3, y + 0.05, Math.min(gfz, gfz + nz * 0.06), gx1 - 0.3, y + 2.4, Math.max(gfz, gfz + nz * 0.06), [0.86, 0.85, 0.82]);
      for (var gl = 0; gl < 4; gl++) box(B.solid, gx0 + 0.3, y + 0.5 + gl * 0.55, Math.min(gfz, gfz + nz * 0.08), gx1 - 0.3, y + 0.54 + gl * 0.55, Math.max(gfz, gfz + nz * 0.08), [0.7, 0.7, 0.68]);
      var dzA = side === 'n' ? lz0 : gz1, dzB = side === 'n' ? gz0 : lz1; top(B.ground, gx0 + 0.1, Math.min(dzA, dzB), gx1 - 0.1, Math.max(dzA, dzB), g0() + Y_LOT + 0.025, [0.42, 0.42, 0.42]);
      colBox(B, gx0, g0(), gz0, gx1, y + 3.25, gz1);
      dr0 = gx0; dr1 = gx1;
      if (R() < 0.55) parkedCar(B, (gx0 + gx1) / 2, side === 'n' ? lz0 + set * 0.5 : lz1 - set * 0.5, false, R); // car in the driveway
      can(B, gx1 + (garLeft ? 0.5 : -gw - 0.5), side === 'n' ? lz0 + 1.0 : lz1 - 1.0, R, 'bin'); can(B, gx1 + (garLeft ? 1.3 : -gw - 1.3), side === 'n' ? lz0 + 1.0 : lz1 - 1.0, R, 'bin');
    } else if (R() < 0.6) { var tc = at(a1 + 0.9, 1.5); can(B, tc[0], tc[1], R, 'can'); }
    for (var pa = la0 + 0.3; pa < la1 - 0.2; pa += 0.32) { if (Math.abs(pa - dpos) < 0.9 || (pa > dr0 - 0.2 && pa < dr1 + 0.2)) continue; var fp = at(pa, set - 0.4); box(B.solid, fp[0] - 0.05, y, fp[1] - 0.05, fp[0] + 0.05, y + 0.95, fp[1] + 0.05, fcol); }
    var mb = at(dpos + 1.3, set - 0.7); box(B.solid, mb[0] - 0.05, y, mb[1] - 0.05, mb[0] + 0.05, y + 1.1, mb[1] + 0.05, [0.3, 0.25, 0.2]); box(B.solid, mb[0] - 0.14, y + 1.1, mb[1] - 0.24, mb[0] + 0.14, y + 1.36, mb[1] + 0.24, [0.15, 0.15, 0.16]);
    if (R() < 0.6) { var tp = at(a0 + (dpos < a0 + L / 2 ? L * 0.85 : L * 0.15), set * 0.5); tree(B, tp[0], tp[1], 0.8 + R() * 0.4, false, R); }
    if (R() < 0.5) { var hb = at(a0 + 0.8, 0.6); box(B.solid, hb[0] - 0.5, y, hb[1] - 0.5, hb[0] + 0.5, y + 0.8, hb[1] + 0.5, [0.2, 0.38, 0.18]); } // shrub by the corner
    colBox(B, x0, g0(), z0, x1, y + H + 1.2, z1);
    D.stats.buildings++; D.stats.houses = (D.stats.houses || 0) + 1;
    reg(x0, z0, x1, z1, y, H, 'house', 'house', side);
  }
  function houseRow(B, A, lot, side, R) {
    var dep = Math.min(24, (lot.z1 - lot.z0) / 2 - 1), p = lot.x0;
    while (p < lot.x1 - 11) {
      var w = 12 + R() * 5; if (lot.x1 - (p + w) < 11) w = lot.x1 - p;
      var z0 = side === 'n' ? lot.z0 : lot.z1 - dep, z1 = z0 + dep;
      if (!inKeepOut(A, p, z0, p + w, z1, 3)) { if (R() < 0.08) top(B.ground, p + 0.3, z0 + 0.3, p + w - 0.3, z1 - 0.3, g0() + Y_LOT + 0.01, COL.grassDead); else house(B, p, z0, p + w, z1, side, R); }
      p += w;
    }
  }
  // v9.2: brownstone Brooklyn (Park Slope / West Village look): stoops, cornices, iron railings, tree-lined
  // sidewalks with autumn colours and cars parked along both curbs
  var BS_TINTS = { brown: [[1.18, 0.86, 0.72], [1.10, 0.80, 0.66], [1.24, 0.92, 0.76]], grey: [[1.20, 1.12, 0.96], [1.14, 1.08, 0.94]], red: [[1.08, 0.92, 0.86], [1.0, 0.86, 0.8]] };
  var CAR_COLS = [[0.15, 0.22, 0.45], [0.85, 0.85, 0.84], [0.10, 0.10, 0.11], [0.55, 0.56, 0.58], [0.45, 0.10, 0.10], [0.30, 0.36, 0.30], [0.72, 0.70, 0.62], [0.20, 0.20, 0.24]];
  // v9.8: no more box-model cars. Each spot is a kerb slot; slop-layer.js parks a real game car (one you can get in) in the
  // slots near you and takes it away again when you leave.
  function parkedCar(B, x, z, alongX, R, dx, dz) {
    var hx = dx != null ? dx : alongX ? 1 : 0, hz = dz != null ? dz : alongX ? 0 : 1; if (R() < 0.5) { hx = -hx; hz = -hz; }
    (B.slots || (B.slots = [])).push({ x: x, z: z, dx: hx, dz: hz, y: g0() + Y_ROAD }); D.stats.carSlots = (D.stats.carSlots || 0) + 1;
  }
  function brownRow(B, A, cr, side, R) {
    var lo = cr.x0 + SW, hi = cr.x1 - SW, SET = 3, DEP = 14, p = lo, iron = [0.07, 0.07, 0.08];
    var fz = side === 'n' ? cr.z0 + SW : cr.z1 - SW, nz = side === 'n' ? -1 : 1; // sidewalk edge of the lot, outward normal
    var by = fz - nz * SET; // building front line
    var run = 0, style = 'brown', tint = BS_TINTS.brown[0];
    while (p < hi - 5) {
      var w = 6 + R() * 1.6; if (hi - (p + w) < 5) w = hi - p;
      if (run <= 0) { var r = R(); style = r < 0.6 ? 'brown' : r < 0.85 ? 'grey' : 'red'; tint = BS_TINTS[style][Math.floor(R() * BS_TINTS[style].length)]; run = 2 + Math.floor(R() * 4); }
      run--;
      var x0 = p, x1 = p + w, z0 = side === 'n' ? by : by - DEP, z1 = side === 'n' ? by + DEP : by;
      if (!inKeepOut(A, x0, z0 - SET, x1, z1 + SET, 2)) {
        var fl = R() < 0.15 ? 3 : R() < 0.85 ? 4 : 5, k = 0.9 + R() * 0.15;
        var ytop = building(B, { x0: x0, x1: x1, z0: z0, z1: z1, floors: fl, style: style, gf: 'none', front: side, tint: shade(tint, k), tank: false }, R);
        // cornice
        var cc = style === 'grey' ? [0.70, 0.66, 0.58] : [0.30, 0.22, 0.17];
        if (side === 'n') box(B.solid, x0, ytop - 0.7, by - 0.55, x1, ytop + 0.15, by, cc); else box(B.solid, x0, ytop - 0.7, by, x1, ytop + 0.15, by + 0.55, cc);
        // stoop: steps out from the door (middle of the front) to the sidewalk
        var y0 = g0() + Y_WALK, dx = (x0 + x1) / 2, sw2 = 0.95, n = 6, rise = 0.3, runL = (SET - 0.3) / n, stc = style === 'grey' ? [0.62, 0.58, 0.52] : [0.36, 0.26, 0.20];
        for (var i = 0; i < n; i++) {
          var za = by + nz * (i * runL), zb = by + nz * ((i + 1) * runL), yt = y0 + rise * (n - i);
          box(B.solid, dx - sw2, y0, Math.min(za, zb), dx + sw2, yt, Math.max(za, zb), stc);
          [-1, 1].forEach(function (sg) { box(B.solid, dx + sg * sw2 - 0.04, yt, Math.min(za, zb), dx + sg * sw2 + 0.04, yt + 0.9, Math.max(za, zb), iron); });
        }
        box(B.solid, dx - 0.6, y0 + rise * n, side === 'n' ? by - 0.02 : by - 0.02, dx + 0.6, y0 + rise * n + 2.3, side === 'n' ? by + 0.02 : by + 0.02, [0.18, 0.10, 0.06]); // front door
        colBox(B, dx - sw2, g0(), Math.min(by, by + nz * SET), dx + sw2, y0 + 1.0, Math.max(by, by + nz * SET));
        // areaway: little garden / railing between the house and the sidewalk
        top(B.ground, x0 + 0.1, Math.min(by, fz), dx - sw2 - 0.05, Math.max(by, fz), y0 + 0.01, R() < 0.5 ? COL.grass : COL.dirt);
        top(B.ground, dx + sw2 + 0.05, Math.min(by, fz), x1 - 0.1, Math.max(by, fz), y0 + 0.01, R() < 0.5 ? COL.grass : COL.dirt);
        box(B.solid, x0, y0, fz - 0.04, dx - sw2, y0 + 1.0, fz + 0.04, iron); box(B.solid, dx + sw2, y0, fz - 0.04, x1, y0 + 1.0, fz + 0.04, iron);
        colBox(B, x0, g0(), fz - 0.1, dx - sw2, y0 + 1.0, fz + 0.1); colBox(B, dx + sw2, g0(), fz - 0.1, x1, y0 + 1.0, fz + 0.1);
        D.stats.brownstones = (D.stats.brownstones || 0) + 1;
      }
      p += w;
    }
  }
  function leafyStreet(B, A, cr, R) {
    // trees on the north and south sidewalks every ~8 m, cars parked along both curbs
    var autumn = [COL.leaf, COL.leaf2, [0.62, 0.52, 0.14], [0.66, 0.40, 0.14], [0.50, 0.46, 0.12]];
    [['n', cr.z0 + 1.0, cr.z0 - 1.6], ['s', cr.z1 - 1.0, cr.z1 + 1.6]].forEach(function (s) {
      for (var x = cr.x0 + 6; x < cr.x1 - 6; x += 7 + R() * 3) {
        if (inKeepOut(A, x - 2, s[1] - 2, x + 2, s[1] + 2, 1)) continue;
        var keep = COL.leaf; COL.leaf = autumn[Math.floor(R() * autumn.length)]; var l2 = COL.leaf2; COL.leaf2 = COL.leaf;
        tree(B, x, s[1], 1.6 + R() * 0.9, false, R); COL.leaf = keep; COL.leaf2 = l2;
      }
      for (var x2 = cr.x0 + 5; x2 < cr.x1 - 5; x2 += 5.4 + R() * 1.2) { if (R() < 0.85 && !inKeepOut(A, x2 - 3, s[2] - 2, x2 + 3, s[2] + 2, 0)) parkedCar(B, x2, s[2], true, R); }
    });
  }
  function waterTower(B, x, z, y) {
    for (var i = 0; i < 4; i++) { var lx = x + (i % 2 ? 1.6 : -1.6), lz = z + (i < 2 ? 1.6 : -1.6); box(B.solid, lx - 0.15, y, lz - 0.15, lx + 0.15, y + 4, lz + 0.15, COL.metal); }
    var r = 2.2, n = 8, y1 = y + 4, y2 = y + 8.5, c = [0.42, 0.32, 0.24];
    for (var k = 0; k < n; k++) { var a = k / n * Math.PI * 2, b = (k + 1) / n * Math.PI * 2; wallQ(B.solid, x + Math.cos(b) * r, z + Math.sin(b) * r, x + Math.cos(a) * r, z + Math.sin(a) * r, y1, y2, shade(c, 0.8 + 0.2 * Math.cos(a))); }
    for (var k2 = 0; k2 < n; k2++) { var a2 = k2 / n * Math.PI * 2, b2 = (k2 + 1) / n * Math.PI * 2, v = B.solid.v(x, y2 + 2, z, 0.3, 0.3, 0.3); B.solid.v(x + Math.cos(b2) * r * 1.05, y2, z + Math.sin(b2) * r * 1.05, 0.3, 0.3, 0.3); B.solid.v(x + Math.cos(a2) * r * 1.05, y2, z + Math.sin(a2) * r * 1.05, 0.3, 0.3, 0.3); B.solid.tri(v, v + 1, v + 2); }
  }

  // ---------------- props ----------------
  function lamp(B, x, z, ux, uz, broken, tall) {
    var y = g0() + Y_WALK, h = tall ? 9 : 7.5, c = COL.metal;
    box(B.solid, x - 0.12, y, z - 0.12, x + 0.12, y + h, z + 0.12, c);
    var hx = x + ux * 2.2, hz = z + uz * 2.2;
    obox(B.solid, x + ux * 1.1, z + uz * 1.1, y + h - 0.15, y + h + 0.05, 1.2, 0.07, ux, uz, c);
    var gb = broken ? B.solid : B.lamp, lc = broken ? [0.2, 0.2, 0.2] : [1, 1, 1];
    box(gb, hx - 0.35, y + h - 0.45, hz - 0.22, hx + 0.35, y + h - 0.1, hz + 0.22, lc);
    if (!broken) { var r = tall ? 9 : 7.5, py = g0() + Y_ROAD + 0.05; var b = B.pool.v(hx - r, py, hz - r, 1, 1, 1, 0, 0); B.pool.v(hx - r, py, hz + r, 1, 1, 1, 0, 1); B.pool.v(hx + r, py, hz + r, 1, 1, 1, 1, 1); B.pool.v(hx + r, py, hz - r, 1, 1, 1, 1, 0); B.pool.quad(b, b + 1, b + 2, b + 3); }
    colBox(B, x - 0.15, g0(), z - 0.15, x + 0.15, y + h, z + 0.15); D.stats.lamps++;
  }
  function pole(B, x, z, ax) { // wooden utility pole with a crossarm along ax ('x' or 'z'); returns attachment points
    var y = g0() + Y_WALK, h = 10.5;
    box(B.solid, x - 0.16, y, z - 0.16, x + 0.16, y + h, z + 0.16, COL.pole);
    if (ax === 'x') box(B.solid, x - 0.1, y + h - 0.9, z - 1.3, x + 0.1, y + h - 0.7, z + 1.3, COL.pole); else box(B.solid, x - 1.3, y + h - 0.9, z - 0.1, x + 1.3, y + h - 0.7, z + 0.1, COL.pole);
    if (Math.abs(hash(x | 0, z | 0, 5) % 5) === 0) box(B.solid, x + 0.2, y + h - 2.6, z - 0.35, x + 0.85, y + h - 1.4, z + 0.35, [0.45, 0.46, 0.44]); // transformer
    colBox(B, x - 0.2, g0(), z - 0.2, x + 0.2, y + h, z + 0.2); D.stats.poles++;
    var t = y + h - 0.65; return ax === 'x' ? [[x, t, z - 1.1], [x, t, z], [x, t, z + 1.1]] : [[x - 1.1, t, z], [x, t, z], [x + 1.1, t, z]];
  }
  function wires(B, P, Q) { // sagging lines between two poles' attachment points
    for (var k = 0; k < 3; k++) {
      var a = P[k], b = Q[k], n = 6, sag = 0.9 + 0.3 * k;
      for (var i = 0; i < n; i++) { var t0 = i / n, t1 = (i + 1) / n; B.wire.push(a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0 - sag * 4 * t0 * (1 - t0), a[2] + (b[2] - a[2]) * t0, a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1 - sag * 4 * t1 * (1 - t1), a[2] + (b[2] - a[2]) * t1); }
    }
  }
  function tree(B, x, z, s, dead, R) {
    var y = g0() + Y_WALK, h = 3 + s * 2.2;
    box(B.solid, x - 0.18, y, z - 0.18, x + 0.18, y + h, z + 0.18, COL.trunk);
    if (dead) { for (var k = 0; k < 3; k++) { var a = R() * 6.28; obox(B.solid, x + Math.cos(a) * 0.8, z + Math.sin(a) * 0.8, y + h - 0.6 - k * 0.4, y + h - 0.45 - k * 0.4, 1.0, 0.06, Math.cos(a), Math.sin(a), COL.dead); } }
    else {
      var c = R() < 0.5 ? COL.leaf : COL.leaf2, r = 1.6 + s * 1.1, cy = y + h + r * 0.4, n = 6;
      for (var i = 0; i < n; i++) { var a0 = i / n * 6.283, a1 = (i + 1) / n * 6.283, k2 = 0.75 + 0.25 * Math.cos(a0 - 0.7);
        var p = B.solid.v(x, cy + r, z, c[0] * 1.1, c[1] * 1.1, c[2]); B.solid.v(x + Math.cos(a1) * r, cy, z + Math.sin(a1) * r, c[0] * k2, c[1] * k2, c[2] * k2); B.solid.v(x + Math.cos(a0) * r, cy, z + Math.sin(a0) * r, c[0] * k2, c[1] * k2, c[2] * k2); B.solid.tri(p, p + 1, p + 2);
        var q = B.solid.v(x, cy - r * 0.8, z, c[0] * 0.6, c[1] * 0.6, c[2] * 0.6); B.solid.v(x + Math.cos(a0) * r, cy, z + Math.sin(a0) * r, c[0] * k2 * 0.8, c[1] * k2 * 0.8, c[2] * k2 * 0.8); B.solid.v(x + Math.cos(a1) * r, cy, z + Math.sin(a1) * r, c[0] * k2 * 0.8, c[1] * k2 * 0.8, c[2] * k2 * 0.8); B.solid.tri(q, q + 1, q + 2); }
    }
    colBox(B, x - 0.25, g0(), z - 0.25, x + 0.25, y + h, z + 0.25); D.stats.trees++;
  }
  function fence(B, x0, z0, x1, z1, h, gapAt) { // chain-link around a rectangle (one gap on the side gapAt)
    var y = g0() + Y_LOT, sides = [[x0, z0, x1, z0, 'n'], [x1, z0, x1, z1, 'e'], [x1, z1, x0, z1, 's'], [x0, z1, x0, z0, 'w']];
    sides.forEach(function (s) {
      var L = Math.hypot(s[2] - s[0], s[3] - s[1]), ux = (s[2] - s[0]) / L, uz = (s[3] - s[1]) / L, a = 0, b = L;
      var segs = s[4] === gapAt ? [[0, L / 2 - 3], [L / 2 + 3, L]] : [[a, b]];
      segs.forEach(function (g) {
        var ax = s[0] + ux * g[0], az = s[1] + uz * g[0], bx = s[0] + ux * g[1], bz = s[1] + uz * g[1], l = g[1] - g[0]; if (l < 1) return;
        wallQ(B.fence, ax, az, bx, bz, y, y + h, [1, 1, 1], [0, l / 2.5, 0, h / 2.5]);
        for (var p = 0; p <= l; p += 3) box(B.solid, ax + ux * p - 0.04, y, az + uz * p - 0.04, ax + ux * p + 0.04, y + h + 0.1, az + uz * p + 0.04, COL.steel);
        colBox(B, Math.min(ax, bx) - 0.06, g0(), Math.min(az, bz) - 0.06, Math.max(ax, bx) + 0.06, y + h, Math.max(az, bz) + 0.06);
      });
    });
  }
  function carHulk(B, x, z, ux, uz, R) { parkedCar(B, x, z, ux !== 0, R, ux, uz); } // v9.8: a real parked car instead of a fake wreck
  // v9.8: real street props instead of grey cubes: metal and plastic trash cans with lids, black bags, cardboard boxes,
  // wooden crates and pallets
  function can(B, x, z, R, kind) {
    var y = g0() + Y_WALK, r = kind === 'bin' ? 0.36 : 0.3, h = kind === 'bin' ? 1.05 : 0.9;
    var c = kind === 'bin' ? [[0.12, 0.25, 0.16], [0.08, 0.09, 0.1], [0.15, 0.2, 0.38]][Math.floor(R() * 3)] : [[0.42, 0.44, 0.45], [0.16, 0.3, 0.18], [0.2, 0.2, 0.22]][Math.floor(R() * 3)];
    box(B.solid, x - r, y, z - r * 0.42, x + r, y + h, z + r * 0.42, c); box(B.solid, x - r * 0.42, y, z - r, x + r * 0.42, y + h, z + r, c);
    obox(B.solid, x, z, y, y + h, r * 0.86, r * 0.86, 0.7071, 0.7071, shade(c, 0.92));
    box(B.solid, x - r * 1.06, y + h, z - r * 1.06, x + r * 1.06, y + h + 0.08, z + r * 1.06, shade(c, kind === 'bin' ? 0.8 : 1.15));
    if (kind !== 'bin') { box(B.solid, x - 0.1, y + h + 0.08, z - 0.03, x + 0.1, y + h + 0.16, z + 0.03, shade(c, 1.2)); [-1, 1].forEach(function (sg) { box(B.solid, x + sg * r - 0.03, y + h * 0.7, z - 0.08, x + sg * r + 0.05, y + h * 0.78, z + 0.08, shade(c, 1.2)); }); }
    colBox(B, x - r, g0(), z - r, x + r, y + h + 0.1, z + r);
  }
  function bag(B, x, z, R) {
    var y = g0() + Y_WALK, s = 0.28 + R() * 0.12, c = R() < 0.8 ? [0.05, 0.05, 0.06] : [0.75, 0.75, 0.72];
    obox(B.solid, x, z, y, y + s * 1.3, s, s * 0.85, Math.cos(R() * 3), Math.sin(R() * 3), c);
    box(B.solid, x - s * 0.55, y + s * 1.3, z - s * 0.5, x + s * 0.55, y + s * 1.6, z + s * 0.5, shade(c, 1.3)); box(B.solid, x - 0.05, y + s * 1.6, z - 0.05, x + 0.05, y + s * 1.8, z + 0.05, shade(c, 1.4));
  }
  function carton(B, x, z, R, y0) {
    var y = y0 != null ? y0 : g0() + Y_WALK, w = 0.35 + R() * 0.3, d = 0.3 + R() * 0.25, h = 0.3 + R() * 0.35, c = mix([0.6, 0.45, 0.28], [0.72, 0.58, 0.4], R());
    obox(B.solid, x, z, y, y + h, w, d, Math.cos(R() * 0.6), Math.sin(R() * 0.6), c);
    obox(B.solid, x, z, y + h - 0.02, y + h + 0.005, w * 0.98, 0.04, Math.cos(0), Math.sin(0), [0.78, 0.7, 0.5]); // tape
    return y + h;
  }
  function crate(B, x, z, R, alongX) {
    var y = g0() + Y_LOT, s = 0.55 + R() * 0.2, c = mix([0.55, 0.42, 0.26], [0.45, 0.34, 0.2], R());
    box(B.solid, x - s, y, z - s, x + s, y + s * 1.6, z + s, c);
    for (var k = 0; k < 3; k++) { var yy = y + 0.1 + k * s * 0.7; box(B.solid, x - s - 0.03, yy, z - s - 0.03, x + s + 0.03, yy + 0.12, z + s + 0.03, shade(c, 0.78)); }
    colBox(B, x - s, g0(), z - s, x + s, y + s * 1.6, z + s);
    if (R() < 0.4) { var p = 0.6; box(B.solid, x + s + 0.2, y, z - p, x + s + 0.2 + 2 * p, y + 0.15, z + p, [0.62, 0.5, 0.33]); } // pallet beside it
  }
  function hydrant(B, x, z) {
    var y = g0() + Y_WALK, c = [0.78, 0.12, 0.1];
    box(B.solid, x - 0.17, y, z - 0.17, x + 0.17, y + 0.62, z + 0.17, c); box(B.solid, x - 0.22, y + 0.62, z - 0.22, x + 0.22, y + 0.7, z + 0.22, c);
    box(B.solid, x - 0.12, y + 0.7, z - 0.12, x + 0.12, y + 0.85, z + 0.12, c); box(B.solid, x - 0.3, y + 0.38, z - 0.07, x + 0.3, y + 0.5, z + 0.07, shade(c, 0.85));
    colBox(B, x - 0.2, g0(), z - 0.2, x + 0.2, y + 0.85, z + 0.2);
  }
  function mailbox(B, x, z) {
    var y = g0() + Y_WALK, c = [0.12, 0.2, 0.45];
    box(B.solid, x - 0.33, y + 0.15, z - 0.3, x + 0.33, y + 1.15, z + 0.3, c); box(B.solid, x - 0.35, y + 1.15, z - 0.32, x + 0.35, y + 1.25, z + 0.32, shade(c, 1.2));
    [-1, 1].forEach(function (a) { [-1, 1].forEach(function (b) { box(B.solid, x + a * 0.26 - 0.04, y, z + b * 0.23 - 0.04, x + a * 0.26 + 0.04, y + 0.15, z + b * 0.23 + 0.04, [0.08, 0.08, 0.1]); }); });
    colBox(B, x - 0.33, g0(), z - 0.3, x + 0.33, y + 1.25, z + 0.3);
  }
  // a pile by the kerb or in a lot: a couple of cans, bags around them, some boxes
  function trash(B, x, z, n, R) {
    var cans = Math.min(3, 1 + Math.floor(R() * 2)), kind = R() < 0.5 ? 'bin' : 'can';
    for (var i = 0; i < cans; i++) can(B, x - 0.8 + i * 0.85, z + (R() - 0.5) * 0.3, R, kind);
    for (var j = 0; j < n; j++) { var px = x + (R() - 0.5) * 2.8, pz = z + (R() - 0.5) * 1.8, r = R(); if (r < 0.55) bag(B, px, pz, R); else if (r < 0.9) { var top2 = carton(B, px, pz, R); if (R() < 0.35) carton(B, px, pz, R, top2); } else crate(B, px, pz, R, true); }
  }
  function dumpster(B, x, z, alongX) { var y = g0() + Y_LOT, hx = alongX ? 1.0 : 0.85, hz = alongX ? 0.85 : 1.0; box(B.solid, x - hx, y, z - hz, x + hx, y + 1.3, z + hz, COL.dumpster); colBox(B, x - hx, g0(), z - hz, x + hx, y + 1.3, z + hz); }
  function bench(B, x, z, alongX) { var y = g0() + Y_LOT; if (alongX) { box(B.solid, x - 1, y + 0.42, z - 0.22, x + 1, y + 0.5, z + 0.22, COL.bench); box(B.solid, x - 1, y + 0.5, z + 0.18, x + 1, y + 0.95, z + 0.24, COL.bench); } else { box(B.solid, x - 0.22, y + 0.42, z - 1, x + 0.22, y + 0.5, z + 1, COL.bench); box(B.solid, x + 0.18, y + 0.5, z - 1, x + 0.24, y + 0.95, z + 1, COL.bench); } }
  function court(B, x0, z0, x1, z1) {
    var y = g0() + Y_LOT + 0.01; top(B.ground, x0, z0, x1, z1, y, COL.court, 8);
    var L = COL.courtLine, cx = (x0 + x1) / 2, w = 0.12, yy = y + 0.01, along = (x1 - x0) > (z1 - z0);
    top(B.ground, x0 + 1, z0 + 1, x1 - 1, z0 + 1 + w, yy, L); top(B.ground, x0 + 1, z1 - 1 - w, x1 - 1, z1 - 1, yy, L); top(B.ground, x0 + 1, z0 + 1, x0 + 1 + w, z1 - 1, yy, L); top(B.ground, x1 - 1 - w, z0 + 1, x1 - 1, z1 - 1, yy, L);
    if (along) top(B.ground, cx - w / 2, z0 + 1, cx + w / 2, z1 - 1, yy, L); else { var cz = (z0 + z1) / 2; top(B.ground, x0 + 1, cz - w / 2, x1 - 1, cz + w / 2, yy, L); }
    var hp = along ? [[x0 + 1.6, (z0 + z1) / 2, 1, 0], [x1 - 1.6, (z0 + z1) / 2, -1, 0]] : [[(x0 + x1) / 2, z0 + 1.6, 0, 1], [(x0 + x1) / 2, z1 - 1.6, 0, -1]];
    hp.forEach(function (h) { box(B.solid, h[0] - 0.1, y, h[1] - 0.1, h[0] + 0.1, y + 3.4, h[1] + 0.1, COL.steel); var bx = h[0] + h[2] * 0.4, bz = h[1] + h[3] * 0.4; box(B.solid, bx - (h[2] ? 0.05 : 0.9), y + 2.9, bz - (h[3] ? 0.05 : 0.9), bx + (h[2] ? 0.05 : 0.9), y + 3.95, bz + (h[3] ? 0.05 : 0.9), [0.85, 0.85, 0.85]); colBox(B, h[0] - 0.12, g0(), h[1] - 0.12, h[0] + 0.12, y + 3.4, h[1] + 0.12); });
  }

  // ---------------- block planning ----------------
  var TYPES = ['rows', 'rows', 'rows', 'tenements', 'tenements', 'projects', 'vacant', 'vacant', 'park', 'court', 'industrial', 'mixed', 'mixed'];
  function blockType(A, i, j, R, cr) {
    var nearShore = !A.mask.at(cr.x0 - 260, (cr.z0 + cr.z1) / 2) || !A.mask.at(cr.x1 + 260, (cr.z0 + cr.z1) / 2) || !A.mask.at((cr.x0 + cr.x1) / 2, cr.z0 - 260) || !A.mask.at((cr.x0 + cr.x1) / 2, cr.z1 + 260);
    if (nearShore && R() < 0.55) return 'industrial';
    var t = TYPES[Math.floor(R() * TYPES.length)];
    if (t === 'projects' && A.id === 'west' && R() < 0.5) t = 'rows';
    return t;
  }
  // lots along one side of the block, facing a street; dir: 'n','s' (along x) or 'e','w' (along z)
  function rowOfLots(B, A, cr, side, depth, opts, R, clear) {
    var lo, hi, alongX = side === 'n' || side === 's';
    lo = alongX ? cr.x0 + SW : cr.z0 + SW + (clear || depth) + 0.5; hi = alongX ? cr.x1 - SW : cr.z1 - SW - (clear || depth) - 0.5;
    var p = lo;
    while (p < hi - 4) {
      var w = Math.min(hi - p, opts.minW + R() * (opts.maxW - opts.minW)); if (hi - (p + w) < opts.minW * 0.7) w = hi - p;
      var r = R(), x0, x1, z0, z1;
      if (alongX) { x0 = p; x1 = p + w; if (side === 'n') { z0 = cr.z0 + SW; z1 = z0 + depth; } else { z1 = cr.z1 - SW; z0 = z1 - depth; } }
      else { z0 = p; z1 = p + w; if (side === 'w') { x0 = cr.x0 + SW; x1 = x0 + depth; } else { x1 = cr.x1 - SW; x0 = x1 - depth; } }
      var keep = !inKeepOut(A, x0, z0, x1, z1, 3);
      if (keep && r < opts.gap) { // vacant lot in the row: rubble, weeds, trash
        top(B.ground, x0 + 0.3, z0 + 0.3, x1 - 0.3, z1 - 0.3, g0() + Y_LOT, COL.dirt); trash(B, (x0 + x1) / 2, (z0 + z1) / 2, 4 + Math.floor(R() * 6), R);
        if (R() < 0.5) fence(B, x0 + 0.4, z0 + 0.4, x1 - 0.4, z1 - 0.4, 2.4, side);
      } else if (keep) {
        var corner = (alongX && (p === lo || p + w >= hi - 0.01)) || (!alongX && false);
        var burnt = R() < opts.burnt, fl = opts.f0 + Math.floor(R() * (opts.f1 - opts.f0 + 1));
        var style = burnt ? 'burnt' : opts.styles[Math.floor(R() * opts.styles.length)];
        var tint = shade([1, 1, 1], 0.85 + R() * 0.25);
        building(B, { x0: x0, x1: x1, z0: z0, z1: z1, floors: fl, style: style, gf: burnt ? 'burnt' : (corner || R() < opts.store) ? 'store' : 'plain', front: side, tint: tint, tank: fl >= 5 && R() < 0.5 }, R);
        if (R() < 0.35) trash(B, alongX ? (x0 + x1) / 2 : (side === 'w' ? x0 - 1.4 : x1 + 1.4), alongX ? (side === 'n' ? z0 - 1.4 : z1 + 1.4) : (z0 + z1) / 2, 3 + Math.floor(R() * 4), R);
      }
      p += w;
    }
  }
  // v9.8: a gas station with a deli on the corner: canopy with lights, pump islands, price pylon, the store at the back
  var GAS_COLS = [[[0.12, 0.3, 0.66], [0.85, 0.15, 0.18]], [[0.95, 0.78, 0.07], [0.85, 0.15, 0.18]], [[0.1, 0.54, 0.23], [0.95, 0.9, 0.0]], [[0.1, 0.23, 0.54], [0.95, 0.78, 0.07]], [[0.94, 0.48, 0.1], [0.1, 0.23, 0.54]]];
  function gasStation(B, A, x0, z0, x1, z1, R, key) {
    var y = g0() + Y_LOT, br = GAS_COLS[Math.floor(R() * GAS_COLS.length)], white = [0.93, 0.93, 0.9];
    top(B.ground, x0, z0, x1, z1, y + 0.01, [0.24, 0.24, 0.25]);
    // store along the back (south) edge, its front facing the pumps; a DELI GROCERY sign over the door
    var sx0 = x0 + 4, sx1 = Math.min(x1 - 4, sx0 + 20), sz1 = z1 - 1, sz0 = sz1 - 11;
    D._deli = true; building(B, { x0: sx0, x1: sx1, z0: sz0, z1: sz1, floors: 1, style: 'grey', gf: 'store', front: 'n', tint: [1.1, 1.08, 1.02] }, R); D._deli = false;
    box(B.solid, sx0 - 0.2, y + GFH - 0.1, sz0 - 0.4, sx1 + 0.2, y + GFH + 0.5, sz0, br[0]);
    // canopy on six columns over two islands of pumps
    var cx0 = x0 + 6, cx1 = Math.min(x1 - 6, cx0 + 24), cz0 = z0 + 5, cz1 = cz0 + 12, h = 5.4;
    box(B.solid, cx0, y + h, cz0, cx1, y + h + 0.7, cz1, br[0]); box(B.solid, cx0, y + h + 0.7, cz0, cx1, y + h + 0.78, cz1, white);
    box(B.lamp, cx0 + 0.3, y + h - 0.06, cz0 + 0.3, cx1 - 0.3, y + h, cz1 - 0.3, [1, 1, 1]);
    [cx0 + 1, (cx0 + cx1) / 2, cx1 - 1].forEach(function (px) { [cz0 + 1.5, cz1 - 1.5].forEach(function (pz) { box(B.solid, px - 0.22, y, pz - 0.22, px + 0.22, y + h, pz + 0.22, white); colBox(B, px - 0.25, g0(), pz - 0.25, px + 0.25, y + h, pz + 0.25); }); });
    [cz0 + 4, cz1 - 4].forEach(function (iz) {
      box(B.solid, cx0 + 3, y, iz - 0.6, cx1 - 3, y + 0.2, iz + 0.6, [0.7, 0.7, 0.68]);
      for (var px = cx0 + 6; px < cx1 - 4; px += 6) { box(B.solid, px - 0.4, y + 0.2, iz - 0.3, px + 0.4, y + 1.85, iz + 0.3, white); box(B.solid, px - 0.42, y + 1.4, iz - 0.32, px + 0.42, y + 1.85, iz + 0.32, br[1]); colBox(B, px - 0.45, g0(), iz - 0.35, px + 0.45, y + 1.85, iz + 0.35); }
      can(B, cx0 + 4, iz, R, 'bin');
    });
    // price pylon on the corner, air pump, ice box and a few cartons by the store
    box(B.solid, x0 + 1.4, y, z0 + 1.4, x0 + 1.8, y + 6.5, z0 + 1.8, [0.45, 0.45, 0.45]); box(B.solid, x0 + 0.6, y + 6.5, z0 + 1.2, x0 + 2.6, y + 9.2, z0 + 2.0, br[0]); box(B.lamp, x0 + 0.7, y + 6.7, z0 + 1.15, x0 + 2.5, y + 7.9, z0 + 2.05, [1, 0.75, 0.2]);
    colBox(B, x0 + 1.3, g0(), z0 + 1.3, x0 + 1.9, y + 6.5, z0 + 1.9);
    box(B.solid, sx1 - 2.6, y, sz0 - 1.1, sx1 - 0.6, y + 1.4, sz0 - 0.2, [0.85, 0.88, 0.92]);
    box(B.solid, sx0 + 0.6, y, sz0 - 0.9, sx0 + 1.2, y + 1.3, sz0 - 0.3, [0.8, 0.15, 0.12]);
    for (var k = 0; k < 3; k++) carton(B, sx0 + 2.5 + k * 0.9, sz0 - 0.7, R, y);
    // where the pumps are: the fuel system (press J) knows this station
    var gx = (cx0 + cx1) / 2, gz = (cz0 + cz1) / 2; (B.gas || (B.gas = [])).push({ x: gx, z: gz, key: key });
    D.gasAll = D.gasAll || new Map();
    if (!D.gasAll.has(key)) { var e = N.s2e(gx, gz); D.gasAll.set(key, { name: (A.id === 'west' ? 'Jersey' : 'Brooklyn') + ' gas & deli', x: e.x, y: -e.z, z: g0() + 0.5, nycD: true });
      window.__RR_GAS_EXTRA = (window.__RR_GAS_EXTRA || []).filter(function (q) { return !q.nycD; }).concat(Array.from(D.gasAll.values())); }
    D.stats.gas = D.gasAll.size;
    if (R() < 0.6) parkedCar(B, cx0 + 9, cz0 + 4 + 1.8, true, R);
  }
  function planBlock(B, A, i, j) {
    var cr = curbRect(A, i, j), R = rng(hash(A.seed, i, j)), y = g0();
    // sidewalk slab (curb) with its sides
    top(B.ground, cr.x0, cr.z0, cr.x1, cr.z1, y + Y_WALK, R() < 0.5 ? COL.walk : COL.walkDirty, 3);
    var cc = COL.curb; wallQ(B.ground, cr.x0, cr.z0, cr.x1, cr.z0, y + Y_ROAD, y + Y_WALK, cc); wallQ(B.ground, cr.x1, cr.z0, cr.x1, cr.z1, y + Y_ROAD, y + Y_WALK, cc); wallQ(B.ground, cr.x1, cr.z1, cr.x0, cr.z1, y + Y_ROAD, y + Y_WALK, cc); wallQ(B.ground, cr.x0, cr.z1, cr.x0, cr.z0, y + Y_ROAD, y + Y_WALK, cc);
    var ct = B.cols.tri; top(ct, cr.x0, cr.z0, cr.x1, cr.z1, y + Y_WALK, cc); wallQ(ct, cr.x0, cr.z0, cr.x1, cr.z0, y, y + Y_WALK, cc); wallQ(ct, cr.x1, cr.z0, cr.x1, cr.z1, y, y + Y_WALK, cc); wallQ(ct, cr.x1, cr.z1, cr.x0, cr.z1, y, y + Y_WALK, cc); wallQ(ct, cr.x0, cr.z1, cr.x0, cr.z0, y, y + Y_WALK, cc);
    var lot = { x0: cr.x0 + SW, z0: cr.z0 + SW, x1: cr.x1 - SW, z1: cr.z1 - SW };
    var type = A.typeOf(i, j, R, cr);
    if ((type === 'rows' || type === 'vacant') && DC.HOUSES !== false && hash(A.seed + 911, i, j) % 100 < (typeof DC.HOUSES === 'number' ? DC.HOUSES : 35) && lot.z1 - lot.z0 > 24 && lot.x1 - lot.x0 > 26) type = 'houses';
    // v9.0: most parks and empty lots become homes (houses or apartment buildings)
    if ((type === 'park' || type === 'vacant') && DC.PARKS_TO_HOMES !== false) {
      var ph = hash(A.seed + 1307, i, j) % 100, pct = typeof DC.PARKS_TO_HOMES === 'number' ? DC.PARKS_TO_HOMES : (type === 'park' ? 75 : 65);
      if (ph < pct) { type = (ph % 2 === 0 && lot.z1 - lot.z0 > 24 && lot.x1 - lot.x0 > 26) ? 'houses' : 'tenements'; D.stats.homesFromLots = (D.stats.homesFromLots || 0) + 1; }
    }
    // v9.2: brownstone blocks (tree-lined, stoops, parked cars)
    if ((type === 'rows' || type === 'mixed') && DC.BROWNSTONES !== false && hash(A.seed + 2203, i, j) % 100 < (typeof DC.BROWNSTONES === 'number' ? DC.BROWNSTONES : (A.id === 'east' ? 45 : 20)) && lot.z1 - lot.z0 > 36) type = 'brownstones';
    // v9.8: gas stations (with a deli) on about one block in ten
    if ((type === 'rows' || type === 'mixed' || type === 'tenements' || type === 'vacant' || type === 'industrial') && hash(A.seed + 4409, i, j) % 100 < 10 && lot.x1 - lot.x0 > 60 && lot.z1 - lot.z0 > 50 && !inKeepOut(A, lot.x0, lot.z0, lot.x0 + 44, lot.z0 + 32, 3)) {
      top(B.ground, lot.x0, lot.z0, lot.x1, lot.z1, y + Y_LOT, mix(COL.dirt, COL.grassDead, 0.5));
      gasStation(B, A, lot.x0, lot.z0, lot.x0 + 44, lot.z0 + 32, R, A.id + ':' + i + ',' + j);
      var so = { minW: 7, maxW: 11, f0: 3, f1: 5, gap: 0.05, burnt: 0.03, store: 0.6, styles: ['red', 'grey', 'brown'] };
      for (var gx2 = lot.x0 + 46; gx2 < lot.x1 - 7; ) { var gw = Math.min(lot.x1 - gx2, 7 + R() * 4); if (lot.x1 - (gx2 + gw) < 6) gw = lot.x1 - gx2; if (!inKeepOut(A, gx2, lot.z0, gx2 + gw, lot.z0 + 15, 3)) building(B, { x0: gx2, x1: gx2 + gw, z0: lot.z0, z1: lot.z0 + 15, floors: 3 + Math.floor(R() * 3), style: so.styles[Math.floor(R() * 3)], gf: 'store', front: 'n', tint: shade([1, 1, 1], 0.9 + R() * 0.2) }, R); gx2 += gw; }
      rowOfLots(B, A, cr, 's', 15, so, R);
      type = 'gas';
    } else
    if (type === 'brownstones') {
      top(B.ground, lot.x0, lot.z0 + 17, lot.x1, lot.z1 - 17, y + Y_LOT, mix(COL.grass, COL.dirt, R() * 0.4));
      brownRow(B, A, cr, 'n', R); brownRow(B, A, cr, 's', R); leafyStreet(B, A, cr, R);
    } else
    if (type === 'houses') {
      top(B.ground, lot.x0, lot.z0, lot.x1, lot.z1, y + Y_LOT, mix(COL.grass, COL.grassDead, R() * 0.4));
      houseRow(B, A, lot, 'n', R); houseRow(B, A, lot, 's', R);
    } else if (type === 'rows' || type === 'mixed' || type === 'tenements') {
      var o = type === 'tenements' ? { minW: 16, maxW: 26, f0: 5, f1: 6, gap: 0.08, burnt: 0.08, store: 0.25, styles: ['brown', 'grey', 'red', 'redBad'] }
        : type === 'mixed' ? { minW: 7, maxW: 12, f0: 3, f1: 5, gap: 0.12, burnt: 0.1, store: 0.55, styles: ['red', 'grey', 'brown', 'redBad'] }
          : { minW: 6, maxW: 9, f0: 3, f1: 4, gap: 0.14, burnt: 0.09, store: 0.12, styles: A.id === 'west' ? ['siding', 'red', 'redBad', 'grey'] : ['red', 'brown', 'redBad', 'siding'] };
      var dep = type === 'tenements' ? 20 : 15;
      rowOfLots(B, A, cr, 'n', dep, o, R); rowOfLots(B, A, cr, 's', dep, o, R);
      if (cr.z1 - cr.z0 - 2 * SW - 2 * dep > 14) { rowOfLots(B, A, cr, 'w', Math.min(dep, 13), o, R, dep); rowOfLots(B, A, cr, 'e', Math.min(dep, 13), o, R, dep); }
      // back yards: dirt and weeds, a dumpster
      var by0 = lot.z0 + dep, by1 = lot.z1 - dep; if (by1 - by0 > 4) { top(B.ground, lot.x0 + 14, by0, lot.x1 - 14, by1, y + Y_LOT, mix(COL.dirt, COL.grassDead, R())); if (R() < 0.7) dumpster(B, lot.x0 + 20 + R() * (lot.x1 - lot.x0 - 40), (by0 + by1) / 2, true); }
    } else if (type === 'projects') {
      top(B.ground, lot.x0, lot.z0, lot.x1, lot.z1, y + Y_LOT, R() < 0.6 ? COL.grassDead : COL.grass);
      var n = 2, w = lot.x1 - lot.x0;
      for (var k = 0; k < n; k++) {
        var cx = lot.x0 + w * (k + 0.5) / n, cz = (lot.z0 + lot.z1) / 2, fl = 10 + Math.floor(R() * 5), sty = R() < 0.6 ? 'proj' : 'projC';
        var a = { x0: cx - 22, x1: cx + 22, z0: cz - 7, z1: cz + 7 }, b = { x0: cx - 7, x1: cx + 7, z0: cz - 22, z1: cz + 22 };
        if (b.z0 < lot.z0 + 3) { b.z0 = lot.z0 + 3; b.z1 = lot.z1 - 3; }
        if (inKeepOut(A, Math.min(a.x0, b.x0), Math.min(a.z0, b.z0), Math.max(a.x1, b.x1), Math.max(a.z1, b.z1), 3)) continue;
        building(B, { x0: a.x0, x1: a.x1, z0: a.z0, z1: a.z1, floors: fl, style: sty, gf: 'plain', front: 'n', tint: shade([1, 1, 1], 0.9 + R() * 0.15), parapet: [0.5, 0.47, 0.42] }, R);
        building(B, { x0: b.x0, x1: a.x0 > b.x0 ? b.x1 : b.x1, z0: b.z0, z1: a.z0, floors: fl, style: sty, gf: 'plain', front: 'n', tint: [1, 1, 1], parapet: [0.5, 0.47, 0.42] }, R);
        building(B, { x0: b.x0, x1: b.x1, z0: a.z1, z1: b.z1, floors: fl, style: sty, gf: 'plain', front: 's', tint: [1, 1, 1], parapet: [0.5, 0.47, 0.42] }, R);
        bench(B, cx - 14, cz + 12, true); bench(B, cx + 14, cz - 12, true); trash(B, cx + 12, cz + 12, 3, R);
        if (k === 0) fence(B, lot.x0 + 2, lot.z0 + 2, lot.x1 - 2, lot.z1 - 2, 1.2, 'n');
      }
      top(B.ground, lot.x0 + 2, (lot.z0 + lot.z1) / 2 - 1.5, lot.x1 - 2, (lot.z0 + lot.z1) / 2 + 1.5, y + Y_LOT + 0.01, COL.path);
      for (var t = 0; t < 6; t++) tree(B, lot.x0 + 5 + R() * (w - 10), lot.z0 + 4 + R() * (lot.z1 - lot.z0 - 8), 0.6 + R() * 0.8, R() < 0.25, R);
    } else if (type === 'vacant') {
      top(B.ground, lot.x0, lot.z0, lot.x1, lot.z1, y + Y_LOT, COL.dirt);
      fence(B, lot.x0 + 0.5, lot.z0 + 0.5, lot.x1 - 0.5, lot.z1 - 0.5, 2.6, ['n', 's', 'e', 'w'][Math.floor(R() * 4)]);
      for (var q = 0; q < 10; q++) { var rx = lot.x0 + 3 + R() * (lot.x1 - lot.x0 - 6), rz = lot.z0 + 3 + R() * (lot.z1 - lot.z0 - 6); if (R() < 0.5) trash(B, rx, rz, 3 + Math.floor(R() * 5), R); else box(B.solid, rx - 1.5, y + Y_LOT, rz - 1, rx + 1.5, y + Y_LOT + 0.4 + R() * 0.8, rz + 1, [0.45, 0.40, 0.34]); }
      for (var q2 = 0; q2 < 5; q2++) tree(B, lot.x0 + 4 + R() * (lot.x1 - lot.x0 - 8), lot.z0 + 4 + R() * (lot.z1 - lot.z0 - 8), 0.3 + R() * 0.6, R() < 0.5, R);
      if (R() < 0.5) carHulk(B, lot.x0 + 10 + R() * 20, lot.z0 + 10 + R() * 10, 1, 0, R);
      if (R() < 0.6) building(B, { x0: lot.x1 - 14, x1: lot.x1 - 3, z0: lot.z0 + 3, z1: lot.z0 + 16, floors: 3, style: 'burnt', gf: 'burnt', front: 'n', tint: [1, 1, 1] }, R);
    } else if (type === 'park') {
      top(B.ground, lot.x0, lot.z0, lot.x1, lot.z1, y + Y_LOT, mix(COL.grass, COL.grassDead, R() * 0.7));
      top(B.ground, lot.x0, (lot.z0 + lot.z1) / 2 - 1.5, lot.x1, (lot.z0 + lot.z1) / 2 + 1.5, y + Y_LOT + 0.01, COL.path);
      top(B.ground, (lot.x0 + lot.x1) / 2 - 1.5, lot.z0, (lot.x0 + lot.x1) / 2 + 1.5, lot.z1, y + Y_LOT + 0.01, COL.path);
      for (var t2 = 0; t2 < 18; t2++) { var tx = lot.x0 + 3 + R() * (lot.x1 - lot.x0 - 6), tz = lot.z0 + 3 + R() * (lot.z1 - lot.z0 - 6); if (Math.abs(tz - (lot.z0 + lot.z1) / 2) < 3 || Math.abs(tx - (lot.x0 + lot.x1) / 2) < 3) continue; tree(B, tx, tz, 0.6 + R(), R() < 0.15, R); }
      for (var bq = 0; bq < 4; bq++) bench(B, (lot.x0 + lot.x1) / 2 + (bq < 2 ? -8 : 8), (lot.z0 + lot.z1) / 2 + (bq % 2 ? 3 : -3), true);
      lamp(B, (lot.x0 + lot.x1) / 2 + 4, (lot.z0 + lot.z1) / 2 + 4, 0, -1, R() < 0.3, false);
      fence(B, lot.x0 + 0.5, lot.z0 + 0.5, lot.x1 - 0.5, lot.z1 - 0.5, 1.1, 'n');
    } else if (type === 'court') {
      top(B.ground, lot.x0, lot.z0, lot.x1, lot.z1, y + Y_LOT, COL.asphaltOld);
      var cw = Math.min(30, (lot.x1 - lot.x0) / 2 - 4), cd = Math.min(17, lot.z1 - lot.z0 - 8), mx = (lot.x0 + lot.x1) / 2, mz = (lot.z0 + lot.z1) / 2;
      court(B, mx - cw - 2, mz - cd / 2, mx - 2, mz + cd / 2); court(B, mx + 2, mz - cd / 2, mx + cw + 2, mz + cd / 2);
      fence(B, mx - cw - 4, mz - cd / 2 - 2, mx + cw + 4, mz + cd / 2 + 2, 3.6, 's');
      bench(B, mx - 10, lot.z1 - 3, true); bench(B, mx + 10, lot.z1 - 3, true); trash(B, mx, lot.z1 - 2, 4, R);
      for (var t3 = 0; t3 < 4; t3++) tree(B, lot.x0 + 4 + t3 * (lot.x1 - lot.x0 - 8) / 3, lot.z0 + 3, 0.7 + R() * 0.5, R() < 0.2, R);
    } else { // industrial
      top(B.ground, lot.x0, lot.z0, lot.x1, lot.z1, y + Y_LOT, COL.asphaltOld);
      var ww = (lot.x1 - lot.x0), split = R() < 0.5 ? 1 : 2;
      for (var s2 = 0; s2 < split; s2++) {
        var x0 = lot.x0 + 3 + s2 * ww / split, x1 = lot.x0 + (s2 + 1) * ww / split - 3, z0 = lot.z0 + 3, z1 = lot.z1 - 14;
        if (inKeepOut(A, x0, z0, x1, z1, 3)) continue;
        building(B, { x0: x0, x1: x1, z0: z0, z1: z1, style: 'ware', h: 7 + Math.floor(R() * 6), tint: shade([1, 1, 1], 0.85 + R() * 0.2) }, R);
      }
      fence(B, lot.x0 + 0.5, lot.z1 - 12, lot.x1 - 0.5, lot.z1 - 0.5, 2.8, 's');
      for (var h2 = 0; h2 < 2; h2++) if (R() < 0.6) carHulk(B, lot.x0 + 12 + R() * (ww - 24), lot.z1 - 6, 1, 0, R);
      dumpster(B, lot.x0 + 6, lot.z1 - 6, true);
    }
    // street furniture on the sidewalk: lamps, poles + wires (south side), trees
    var R2 = rng(hash(A.seed, i, j) ^ 0x55aa);
    // lamps along north (facing street north) and east sides, staggered
    for (var lx = cr.x0 + 10; lx < cr.x1 - 6; lx += 36) { if (!inKeepOut(A, lx - 1, cr.z0, lx + 1, cr.z0 + 1, 1)) lamp(B, lx, cr.z0 + 0.8, 0, -1, R2() < 0.2, xW(i) > 14); }
    for (var lz = cr.z0 + 18; lz < cr.z1 - 6; lz += 36) { if (!inKeepOut(A, cr.x1 - 1, lz - 1, cr.x1, lz + 1, 1)) lamp(B, cr.x1 - 0.8, lz, 1, 0, R2() < 0.2, xW(i + 1) > 14); }
    // utility poles along the south curb with power lines (and a drop line across to the next block)
    var prev = null;
    for (var px = cr.x0 + 6; px <= cr.x1 - 4; px += 38) {
      if (inKeepOut(A, px - 1, cr.z1 - 2, px + 1, cr.z1, 1)) { prev = null; continue; }
      var at = pole(B, px, cr.z1 - 1.0, 'z'); if (prev) wires(B, prev, at); prev = at;
    }
    if (prev && A.blockOn(i + 1, j)) { var nx = curbRect(A, i + 1, j).x0 + 6; if (!inKeepOut(A, nx - 1, cr.z1 - 2, nx + 1, cr.z1, 1)) { var y2 = prev[1][1]; wires(B, prev, [[nx - 1.1, y2, cr.z1 - 1.0], [nx, y2, cr.z1 - 1.0], [nx + 1.1, y2, cr.z1 - 1.0]]); } }
    // street trees on the west side, some dead
    for (var tz2 = cr.z0 + 12; tz2 < cr.z1 - 8; tz2 += 15) if (R2() < 0.45 && !inKeepOut(A, cr.x0, tz2 - 1, cr.x0 + 2, tz2 + 1, 1)) tree(B, cr.x0 + 1.2, tz2, 0.4 + R2() * 0.7, R2() < 0.25, R2);
    // v9.8: kerbside parking (real game cars get parked in these slots near you), hydrants, mailboxes, cans
    if (type !== 'brownstones') {
      [[cr.z0 - 1.35, 0.42], [cr.z1 + 1.35, 0.42]].forEach(function (c) { for (var x3 = cr.x0 + 9; x3 < cr.x1 - 9; x3 += 6.2 + R2() * 1.5) if (R2() < c[1] && !inKeepOut(A, x3 - 3, c[0] - 1.5, x3 + 3, c[0] + 1.5, 0)) parkedCar(B, x3, c[0], true, R2); });
      [[cr.x0 - 1.35], [cr.x1 + 1.35]].forEach(function (c) { for (var z3 = cr.z0 + 9; z3 < cr.z1 - 9; z3 += 6.2 + R2() * 1.5) if (R2() < 0.3 && !inKeepOut(A, c[0] - 1.5, z3 - 3, c[0] + 1.5, z3 + 3, 0)) parkedCar(B, c[0], z3, false, R2); });
    }
    if (!inKeepOut(A, cr.x1 - 3, cr.z0, cr.x1 - 1, cr.z0 + 2, 0)) hydrant(B, cr.x1 - 2.2, cr.z0 + 0.7);
    if (R2() < 0.5 && !inKeepOut(A, cr.x0 + 1, cr.z1 - 2, cr.x0 + 3, cr.z1, 0)) hydrant(B, cr.x0 + 2.2, cr.z1 - 0.7);
    if (R2() < 0.35) { var mx2 = cr.x0 + 14 + R2() * 8; if (!inKeepOut(A, mx2 - 1, cr.z0, mx2 + 1, cr.z0 + 2, 0)) mailbox(B, mx2, cr.z0 + 0.9); }
    for (var cz3 = 0; cz3 < 2; cz3++) if (R2() < 0.55) { var tx3 = cr.x0 + 20 + R2() * (cr.x1 - cr.x0 - 40), tz3 = cz3 ? cr.z1 - 0.9 : cr.z0 + 0.9; if (!inKeepOut(A, tx3 - 2, tz3 - 1, tx3 + 2, tz3 + 1, 0)) can(B, tx3, tz3, R2, R2() < 0.5 ? 'can' : 'bin'); }
    if (R2() < 0.12) carHulk(B, cr.x0 + 20 + R2() * (cr.x1 - cr.x0 - 40), cr.z0 - 1.35, 1, 0, R2);
  }

  // ---------------- Parkway Gardens ----------------
  // The real complex (Chicago, 1950s): low three-storey walk-up buildings grouped round grass courts with paths and
  // trees, plus taller (8-9 storey) towers, buff brick with light bands. Laid out here about twice as big.
  function planPG(B, P) {
    var R = rng(6247), y = g0(), x0 = P.x0, z0 = P.z0, x1 = P.x1, z1 = P.z1;
    // base: lawn, an inner loop drive (asphalt) and the sidewalk round the edge
    top(B.ground, x0, z0, x1, z1, y + Y_WALK, COL.walk, 3);
    var ct = B.cols.tri; top(ct, x0, z0, x1, z1, y + Y_WALK, COL.walk); wallQ(ct, x0, z0, x1, z0, y, y + Y_WALK, COL.curb); wallQ(ct, x1, z0, x1, z1, y, y + Y_WALK, COL.curb); wallQ(ct, x1, z1, x0, z1, y, y + Y_WALK, COL.curb); wallQ(ct, x0, z1, x0, z0, y, y + Y_WALK, COL.curb);
    wallQ(B.ground, x0, z0, x1, z0, y + Y_ROAD, y + Y_WALK, COL.curb); wallQ(B.ground, x1, z0, x1, z1, y + Y_ROAD, y + Y_WALK, COL.curb); wallQ(B.ground, x1, z1, x0, z1, y + Y_ROAD, y + Y_WALK, COL.curb); wallQ(B.ground, x0, z1, x0, z0, y + Y_ROAD, y + Y_WALK, COL.curb);
    var ix0 = x0 + 6, iz0 = z0 + 6, ix1 = x1 - 6, iz1 = z1 - 6;
    top(B.ground, ix0, iz0, ix1, iz1, y + Y_LOT, mix(COL.grass, COL.grassDead, 0.45));
    // loop drive 8 m wide inside the edge, and two cross drives
    var dw = 8, cxm = (x0 + x1) / 2, czm = (z0 + z1) / 2;
    [[ix0, iz0, ix1, iz0 + dw], [ix0, iz1 - dw, ix1, iz1], [ix0, iz0, ix0 + dw, iz1], [ix1 - dw, iz0, ix1, iz1], [cxm - dw / 2, iz0, cxm + dw / 2, iz1], [ix0, czm - dw / 2, ix1, czm + dw / 2]].forEach(function (r) { top(B.ground, r[0], r[1], r[2], r[3], y + Y_LOT + 0.01, COL.asphaltOld); });
    // four quadrants, each: two U-shaped courts of three-storey walk-ups and two nine-storey towers
    var quads = [[ix0 + dw, iz0 + dw, cxm - dw / 2, czm - dw / 2], [cxm + dw / 2, iz0 + dw, ix1 - dw, czm - dw / 2], [ix0 + dw, czm + dw / 2, cxm - dw / 2, iz1 - dw], [cxm + dw / 2, czm + dw / 2, ix1 - dw, iz1 - dw]];
    var tint = function () { return shade([1, 1, 1], 0.92 + R() * 0.12); };
    quads.forEach(function (q, qi) {
      var qw = q[2] - q[0], qd = q[3] - q[1], courtW = (qw - 30) / 2;
      for (var c = 0; c < 2; c++) { // U courts open towards the inner drive
        var cx0 = q[0] + 8 + c * (courtW + 14), cx1 = cx0 + courtW, cz0 = q[1] + 8, cz1 = q[1] + qd * 0.58, d = 12;
        var openS = qi < 2; // north quadrants open south, south quadrants open north
        if (!openS) { var t = cz0; cz0 = q[3] - qd * 0.58 + 8; cz1 = q[3] - 8; void t; }
        building(B, { x0: cx0, x1: cx0 + d, z0: cz0, z1: cz1, floors: 3, style: 'pg', gf: 'pg', front: 'e', tint: tint(), parapet: [0.7, 0.66, 0.58] }, R);
        building(B, { x0: cx1 - d, x1: cx1, z0: cz0, z1: cz1, floors: 3, style: 'pg', gf: 'pg', front: 'w', tint: tint(), parapet: [0.7, 0.66, 0.58] }, R);
        if (openS) building(B, { x0: cx0 + d, x1: cx1 - d, z0: cz0, z1: cz0 + d, floors: 3, style: 'pg', gf: 'pg', front: 's', tint: tint(), parapet: [0.7, 0.66, 0.58] }, R);
        else building(B, { x0: cx0 + d, x1: cx1 - d, z0: cz1 - d, z1: cz1, floors: 3, style: 'pg', gf: 'pg', front: 'n', tint: tint(), parapet: [0.7, 0.66, 0.58] }, R);
        // the court: paths, benches, clothes-line poles, trees
        var gx0 = cx0 + d + 2, gx1 = cx1 - d - 2, gz0 = openS ? cz0 + d + 2 : cz0 + 2, gz1 = openS ? cz1 - 2 : cz1 - d - 2, gm = (gx0 + gx1) / 2;
        top(B.ground, gm - 1.5, openS ? gz0 : gz0 - 8, gm + 1.5, openS ? gz1 + 8 : gz1, y + Y_LOT + 0.02, COL.path);
        for (var k = 0; k < 4; k++) tree(B, gx0 + 3 + R() * (gx1 - gx0 - 6), gz0 + 3 + R() * (gz1 - gz0 - 6), 0.7 + R() * 0.8, R() < 0.12, R);
        bench(B, gm - 4, (gz0 + gz1) / 2, false); bench(B, gm + 4, (gz0 + gz1) / 2 + 6, false);
        lamp(B, gm + 2.5, gz0 + (gz1 - gz0) * 0.3, 0, 1, R() < 0.25, false); lamp(B, gm - 2.5, gz0 + (gz1 - gz0) * 0.75, 0, -1, R() < 0.25, false);
        trash(B, gx0 + 2, gz1 - 2, 3, R);
      }
      // towers: rectangular slabs, 9 storeys
      var tz0 = qi < 2 ? q[1] + qd * 0.58 + 16 : q[1] + 8, tz1 = tz0 + 16;
      for (var t2 = 0; t2 < 2; t2++) {
        var tx0 = q[0] + 14 + t2 * (qw / 2), tx1 = tx0 + Math.min(52, qw / 2 - 20);
        building(B, { x0: tx0, x1: tx1, z0: tz0, z1: tz1, floors: 9, style: 'pg', gf: 'pg', front: qi < 2 ? 's' : 'n', tint: tint(), parapet: [0.7, 0.66, 0.58], tank: false }, R);
        // parking strip in front of the towers with a couple of wrecks
        var pz0 = qi < 2 ? tz1 + 3 : tz0 - 15, pz1 = pz0 + 12; top(B.ground, tx0, pz0, tx1, pz1, y + Y_LOT + 0.015, COL.asphaltOld);
        for (var pl = tx0 + 3; pl < tx1 - 2; pl += 3) top(B.ground, pl, pz0 + 0.5, pl + 0.12, pz1 - 0.5, y + Y_LOT + 0.025, COL.paintW);
        if (R() < 0.6) carHulk(B, tx0 + 6 + R() * (tx1 - tx0 - 12), (pz0 + pz1) / 2, 0, 1, R);
        dumpster(B, tx1 - 3, (pz0 + pz1) / 2, false);
      }
      // a playground slab and a fenced basketball court per quadrant
      var bx0 = q[2] - 40, bz0 = qi < 2 ? q[3] - 22 : q[1] + 4; court(B, bx0, bz0, bx0 + 30, bz0 + 17); fence(B, bx0 - 2, bz0 - 2, bx0 + 32, bz0 + 19, 3.4, qi < 2 ? 'n' : 's');
    });
    // perimeter: lamps, poles + wires, iron fence along the lawn edge
    var prev = null;
    for (var px = x0 + 8; px < x1 - 4; px += 38) { lamp(B, px, z0 + 1, 0, -1, R() < 0.2, true); var a = pole(B, px + 19, z1 - 1, 'z'); if (prev) wires(B, prev, a); prev = a; }
    for (var pz = z0 + 20; pz < z1 - 6; pz += 38) { lamp(B, x0 + 1, pz, -1, 0, R() < 0.2, true); lamp(B, x1 - 1, pz + 19, 1, 0, R() < 0.2, true); }
    for (var tz = z0 + 10; tz < z1 - 6; tz += 16) { tree(B, x0 + 3, tz, 0.8, R() < 0.15, R); tree(B, x1 - 3, tz + 8, 0.8, R() < 0.15, R); }
  }

  // ---------------- streets: asphalt, paint, crosswalks ----------------
  function groundRuns(B, A, x0, z0, x1, z1) {
    var y = g0() + Y_ROAD, ct = B.cols.tri;
    for (var z = z0; z < z1; z += CELL) {
      var run = null;
      for (var x = x0; x <= x1; x += CELL) {
        var on = x < x1 && A.mask.at(x + CELL / 2, z + CELL / 2);
        if (on && run == null) run = x;
        if ((!on || x >= x1) && run != null) { top(B.ground, run, z, x, z + CELL, y, COL.asphalt, 6); top(ct, run, z, x, z + CELL, y, COL.asphalt); run = null; }
      }
    }
  }
  function paint(B, A, ci, cj) {
    var cx0 = ci * CH, cz0 = cj * CH, y = g0() + Y_PAINT, R = rng(hash(A.seed, ci * 7, cj * 13));
    var i0 = Math.floor((cx0 - A.xAlign) / SX) - 1, i1 = Math.ceil((cx0 + CH - A.xAlign) / SX) + 1, j0 = Math.floor((cz0 - A.zAlign) / SZ) - 1, j1 = Math.ceil((cz0 + CH - A.zAlign) / SZ) + 1;
    for (var i = i0; i <= i1; i++) for (var j = j0; j <= j1; j++) {
      var x = xLine(A, i), z = zLine(A, j); if (x < cx0 || x >= cx0 + CH || z < cz0 || z >= cz0 + CH) continue;
      if (!nodeOn(A, i, j)) continue;
      // centre lines towards east and south neighbours
      if (nodeOn(A, i + 1, j)) { var xa = x + xW(i) / 2 + 2, xb = xLine(A, i + 1) - xW(i + 1) / 2 - 2; if (zW(j) > 14) { N.addStrip(B.ground, [xa, z - 0.2, xb, z - 0.2], 0.12, y, COL.paintY); N.addStrip(B.ground, [xa, z + 0.2, xb, z + 0.2], 0.12, y, COL.paintY); } else N.addStrip(B.ground, [xa, z, xb, z], 0.12, y, COL.paintY, 3, 6); }
      if (nodeOn(A, i, j + 1)) { var za = z + zW(j) / 2 + 2, zb = zLine(A, j + 1) - zW(j + 1) / 2 - 2; if (xW(i) > 14) { N.addStrip(B.ground, [x - 0.2, za, x - 0.2, zb], 0.12, y, COL.paintY); N.addStrip(B.ground, [x + 0.2, za, x + 0.2, zb], 0.12, y, COL.paintY); } else N.addStrip(B.ground, [x, za, x, zb], 0.12, y, COL.paintY, 3, 6); }
      // faded crosswalks on about half the corners
      if (R() < 0.55) {
        var hx = xW(i) / 2, hz = zW(j) / 2, fade = mix(COL.paintW, COL.asphalt, 0.2 + R() * 0.5);
        for (var s = -hx + 1; s < hx - 0.5; s += 1.4) { top(B.ground, x + s, z - hz - 3.2, x + s + 0.6, z - hz - 0.4, y, fade); top(B.ground, x + s, z + hz + 0.4, x + s + 0.6, z + hz + 3.2, y, fade); }
        for (var t = -hz + 1; t < hz - 0.5; t += 1.4) { top(B.ground, x - hx - 3.2, z + t, x - hx - 0.4, z + t + 0.6, y, fade); top(B.ground, x + hx + 0.4, z + t, x + hx + 3.2, z + t + 0.6, y, fade); }
      }
      // corner stop sign or a dead traffic signal on boulevards
      if (R() < 0.35) { var sx = x + xW(i) / 2 + 1.2, sz = z + zW(j) / 2 + 1.2, yy = g0() + Y_WALK; box(B.solid, sx - 0.05, yy, sz - 0.05, sx + 0.05, yy + 2.6, sz + 0.05, COL.steel); box(B.solid, sx - 0.38, yy + 2.3, sz - 0.03, sx + 0.38, yy + 3.06, sz + 0.03, [0.7, 0.1, 0.1]); }
    }
  }

  // ---------------- bridges: driveable decks ----------------
  // deck = polyline of {x, z, y} points (y above street level), width w. Visual for the Hudson bridge; colliders for all.
  function deckCollider(dk) {
    var gb = new N.GB(), w = dk.w / 2, P = dk.pts, g = g0();
    for (var i = 0; i + 1 < P.length; i++) {
      var a = P[i], b = P[i + 1], L = Math.hypot(b.x - a.x, b.z - a.z); if (L < 0.01) continue;
      var nx = -(b.z - a.z) / L * w, nz = (b.x - a.x) / L * w, ya = g + a.y + 0.02, yb = g + b.y + 0.02;
      var v = gb.v(a.x + nx, ya, a.z + nz); gb.v(b.x + nx, yb, b.z + nz); gb.v(b.x - nx, yb, b.z - nz); gb.v(a.x - nx, ya, a.z - nz);
      gb.tri(v, v + 1, v + 2); gb.tri(v, v + 2, v + 3); gb.tri(v, v + 2, v + 1); gb.tri(v, v + 3, v + 2); // both faces (top and underside)
      if (a.y > 0.8 || b.y > 0.8) [1, -1].forEach(function (sg) { // parapets 1.2 m
        var q = gb.v(a.x + nx * sg, ya, a.z + nz * sg); gb.v(a.x + nx * sg, ya + 1.2, a.z + nz * sg); gb.v(b.x + nx * sg, yb + 1.2, b.z + nz * sg); gb.v(b.x + nx * sg, yb, b.z + nz * sg);
        gb.tri(q, q + 1, q + 2); gb.tri(q, q + 2, q + 3); gb.tri(q, q + 2, q + 1); gb.tri(q, q + 3, q + 2);
      });
    }
    return gb;
  }
  function slopProfile(spec, r1, r2, rampFrac) { // same as slop-newyork's makeDeckProfile
    var yR = spec.deckY * rampFrac, s01 = function (x) { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }, ease = function (x) { return 0.55 * x + 0.45 * s01(x); };
    return function (t) { if (t <= 0 || t >= 1) return 0; if (t < r1) return yR * ease(t / r1); if (t > r2) return yR * ease((1 - t) / (1 - r2)); return yR + (spec.deckY - yR) * Math.sin(Math.PI * (t - r1) / (r2 - r1)); };
  }
  // the four East River bridges (geometry from slop-newyork's city-config.js; decks are drawn by the city picture)
  var ER = [ // towers: fractions of the length (slop-newyork measures them from Manhattan's shore)
    { id: 'queensboro', name: 'Queensboro Bridge', a: [910.5, -1425.2], dir: [0.99979, 0.02031], L: 1720, towers: [0.2407, 0.45, 0.5547, 0.7291], deckY: 41, width: 27, kind: 'q' },
    { id: 'williamsburg', name: 'Williamsburg Bridge', a: [1565.1, 3666.4], dir: [0.99315, -0.11682], L: 2040, towers: [0.4873, 0.7265], deckY: 41, width: 36, side: 182, rf: 0.86 },
    { id: 'manhattan', name: 'Manhattan Bridge', a: [902.9, 4217.2], dir: [0.79346, 0.60862], L: 1700, towers: [0.4994, 0.7629], deckY: 41, width: 37, side: 220, rf: 0.86 },
    { id: 'brooklyn', name: 'Brooklyn Bridge', a: [408.4, 4975.9], dir: [0.96244, 0.27148], L: 1480, towers: [0.5014, 0.8297], deckY: 38, width: 26, side: 284, rf: 0.84 }
  ];
  function pip(r, x, z) { var ins = false; for (var i = 0, j = r.length - 2; i < r.length; j = i, i += 2) { if ((r[i + 1] > z) !== (r[j + 1] > z) && x < (r[j] - r[i]) * (z - r[i + 1]) / (r[j + 1] - r[i + 1]) + r[i]) ins = !ins; } return ins; }
  function erDeck(br) {
    var L = br.L, tw = br.towers, prof;
    if (br.kind === 'q') prof = slopProfile({ deckY: br.deckY }, tw[0], tw[3], 0.95);
    else { var sideT = br.side / L, a1 = tw[0] - sideT, a2 = br.id === 'brooklyn' ? Math.min(0.86, tw[1] + sideT) : tw[1] + sideT; prof = slopProfile({ deckY: br.deckY }, a1, a2, br.rf); } // (anchorage kept short of the landing: see boroughs.js)
    var n = Math.ceil(L / 5), pts = [];
    for (var i = 0; i <= n; i++) { var t = i / n; pts.push({ x: br.a[0] + br.dir[0] * L * t, z: br.a[1] + br.dir[1] * L * t, y: prof(t) }); }
    return { id: br.id, name: br.name, w: br.width - 2, pts: pts, b: { x: br.a[0] + br.dir[0] * L, z: br.a[1] + br.dir[1] * L }, dir: br.dir };
  }
  // the new bridge across the Hudson on 34th St (straight, along x)
  function hudsonDeck(west) {
    var HB = DC.HUDSON_BRIDGE || {}, z = HB.z == null ? 640.5 : HB.z, H = HB.HEIGHT || 24, gr = HB.GRADE || 0.06, w = HB.WIDTH || 18;
    var M = N.geo.manhattan, mx = null, njx = null;
    for (var x = -1000; x > -4200; x -= 2) { if (!pip(M, x, z)) { mx = x + 2; break; } } // Manhattan's west shore on 34th St
    if (mx == null) return null;
    for (var x2 = mx - 20; x2 > mx - 4000; x2 -= 2) { if (west.mask.at(x2, z)) { njx = x2; break; } } // New Jersey shore
    if (njx == null) return null;
    var xa = njx - 70, xb = mx + 14, pts = [];
    for (var x3 = xa; x3 <= xb + 0.01; x3 += 5) { var y = Math.max(0, Math.min(H, (x3 - xa) * gr, (xb - x3) * gr)); pts.push({ x: Math.min(x3, xb), z: z, y: y }); }
    if (pts[pts.length - 1].x < xb) pts.push({ x: xb, z: z, y: 0 });
    return { id: 'hudson', name: '34th Street Bridge', w: w, pts: pts, z: z, b: { x: xa, z: z }, dir: [-1, 0], visual: true, njx: njx, mx: mx };
  }
  function bridgeVisual(dk) { // deck slab, paint, parapets, girders, piers, lamps (any direction)
    var B = new Buckets(), g = g0(), P = dk.pts, w = dk.w / 2, AS = COL.asphalt;
    function q4(gb, p0, p1, p2, p3, c, two) { var v = gb.v(p0[0], p0[1], p0[2], c[0], c[1], c[2], p0[0] / 6, p0[2] / 6); gb.v(p1[0], p1[1], p1[2], c[0], c[1], c[2], p1[0] / 6, p1[2] / 6); gb.v(p2[0], p2[1], p2[2], c[0], c[1], c[2], p2[0] / 6, p2[2] / 6); gb.v(p3[0], p3[1], p3[2], c[0], c[1], c[2], p3[0] / 6, p3[2] / 6); gb.quad(v, v + 1, v + 2, v + 3); if (two) gb.quad(v, v + 3, v + 2, v + 1); }
    for (var i = 0; i + 1 < P.length; i++) {
      var a = P[i], b = P[i + 1], L = Math.hypot(b.x - a.x, b.z - a.z); if (L < 0.01) continue;
      var ux = (b.x - a.x) / L, uz = (b.z - a.z) / L, nx = -uz, nz = ux, ya = g + a.y, yb = g + b.y;
      var aL = [a.x + nx * w, a.z + nz * w], aR = [a.x - nx * w, a.z - nz * w], bL = [b.x + nx * w, b.z + nz * w], bR = [b.x - nx * w, b.z - nz * w];
      q4(B.ground, [aR[0], ya + 0.04, aR[1]], [aL[0], ya + 0.04, aL[1]], [bL[0], yb + 0.04, bL[1]], [bR[0], yb + 0.04, bR[1]], AS, true);
      if (i % 2 === 0) N.addStrip(B.ground, [a.x, a.z, b.x, b.z], 0.15, (ya + yb) / 2 + 0.07, COL.paintY);
      if (a.y > 0.5 || b.y > 0.5) {
        [aL, aR].forEach(function (s0, k) { var s1 = k ? bR : bL; q4(B.solid, [s0[0], ya, s0[1]], [s0[0], ya + 1.15, s0[1]], [s1[0], yb + 1.15, s1[1]], [s1[0], yb, s1[1]], [0.6, 0.6, 0.58], true); q4(B.solid, [s0[0], ya - 2.4, s0[1]], [s0[0], ya, s0[1]], [s1[0], yb, s1[1]], [s1[0], yb - 2.4, s1[1]], [0.28, 0.3, 0.33], true); });
        q4(B.solid, [aR[0], ya - 2.4, aR[1]], [bR[0], yb - 2.4, bR[1]], [bL[0], yb - 2.4, bL[1]], [aL[0], ya - 2.4, aL[1]], [0.25, 0.27, 0.3], true);
      }
      if (i % 18 === 9 && a.y > 6) [w - 2.5, -(w - 2.5)].forEach(function (o) { obox(B.solid, a.x + nx * o, a.z + nz * o, g - 12, ya - 2.4, 2, 1.5, ux, uz, COL.concrete); });
      if (i % 9 === 4 && a.y > 0.5) {
        var sg = (i % 18 === 4) ? 1 : -1, lx = a.x + nx * sg * (w - 0.4), lz = a.z + nz * sg * (w - 0.4), hx = lx - nx * sg * 1.6, hz = lz - nz * sg * 1.6;
        box(B.solid, lx - 0.12, ya, lz - 0.12, lx + 0.12, ya + 8, lz + 0.12, COL.metal); box(B.lamp, hx - 0.3, ya + 7.6, hz - 0.3, hx + 0.3, ya + 7.95, hz + 0.3, [1, 1, 1]);
        var r = 9, py = ya + 0.09, pv = B.pool.v(hx - r, py, hz - r, 1, 1, 1, 0, 0); B.pool.v(hx - r, py, hz + r, 1, 1, 1, 0, 1); B.pool.v(hx + r, py, hz + r, 1, 1, 1, 1, 1); B.pool.v(hx + r, py, hz - r, 1, 1, 1, 1, 0); B.pool.quad(pv, pv + 1, pv + 2, pv + 3);
      }
    }
    return B;
  }
  // a low bridge between two street corners (joins pieces of a side split by a creek)
  function linkDeck(id, name, p, q) {
    var L = Math.hypot(q.x - p.x, q.z - p.z), H = 8, gr = 0.07, n = Math.max(2, Math.ceil(L / 5)), pts = [];
    for (var k = 0; k <= n; k++) { var s = L * k / n; pts.push({ x: p.x + (q.x - p.x) * k / n, z: p.z + (q.z - p.z) * k / n, y: Math.max(0, Math.min(H, s * gr, (L - s) * gr)) }); }
    return { id: id, name: name, w: 14, pts: pts, b: q, dir: [(q.x - p.x) / L, (q.z - p.z) / L], visual: true, link: true };
  }
  // street network pieces of one side (corners joined by streets over land), biggest first
  function components(A) {
    var nodes = new Map(), i0 = Math.floor((A.x0 - A.xAlign) / SX), i1 = Math.ceil((A.x1 - A.xAlign) / SX), j0 = Math.floor((A.z0 - A.zAlign) / SZ), j1 = Math.ceil((A.z1 - A.zAlign) / SZ);
    for (var i = i0; i <= i1; i++) for (var j = j0; j <= j1; j++) if (nodeOn(A, i, j)) nodes.set(i * 100000 + j, [i, j]);
    function segOk(i, j, i2, j2) { var ax = xLine(A, i), az = zLine(A, j), bx = xLine(A, i2), bz = zLine(A, j2); for (var t = 0; t <= 1.0001; t += 0.05) if (!A.mask.at(ax + (bx - ax) * t, az + (bz - az) * t)) return false; return true; }
    var comp = new Map(), list = [];
    nodes.forEach(function (v, k) {
      if (comp.has(k)) return; var id = list.length, mem = [], st = [v]; comp.set(k, id);
      while (st.length) { var c = st.pop(); mem.push(c); [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) { var kk = (c[0] + d[0]) * 100000 + c[1] + d[1]; if (!nodes.has(kk) || comp.has(kk) || !segOk(c[0], c[1], c[0] + d[0], c[1] + d[1])) return; comp.set(kk, id); st.push([c[0] + d[0], c[1] + d[1]]); }); }
      list.push(mem);
    });
    list.sort(function (a, b) { return b.length - a.length; });
    return list;
  }

  // ---------------- meshes ----------------
  function meshes(B, group) {
    var T = N.T(), M = mats(), out = [];
    [['fac', M.fac], ['ground', M.ground], ['solid', M.solid], ['fence', M.fence], ['lamp', M.lamp], ['pool', M.pool]].forEach(function (k) {
      var gb = B[k[0]]; if (!gb || gb.empty()) return;
      var g = gb.geometry(); if (g.computeVertexNormals && k[0] !== 'lamp' && k[0] !== 'pool') g.computeVertexNormals();
      var m = new T.Mesh(g, k[1]); m.name = 'RR_D_' + k[0]; m.matrixAutoUpdate = false; if (m.updateMatrix) m.updateMatrix(); if (k[0] === 'pool') m.renderOrder = 2;
      group.add(m); out.push(m);
    });
    if (B.wire.length && T.LineSegments && M.wire) { var lg = new T.BufferGeometry(); lg.setAttribute('position', new T.Float32BufferAttribute(B.wire, 3)); if (lg.computeBoundingSphere) lg.computeBoundingSphere(); var ls = new T.LineSegments(lg, M.wire); ls.matrixAutoUpdate = false; group.add(ls); out.push(ls); }
    return out;
  }
  function colliders(B, tag) {
    var R = N.rapier(), w = N.world(), made = { tri: null, rb: null, cols: [] }; if (!R || !w) return made;
    if (!B.cols.tri.empty()) made.tri = N.addStatic(B.cols.tri.worldVerts(), new Uint32Array(B.cols.tri.i), tag);
    if (B.cols.box.length) {
      try {
        var rb = w.createRigidBody(R.RigidBodyDesc.fixed()); made.rb = rb;
        B.cols.box.forEach(function (c) {
          var e = N.s2e(c.cx, c.cz), ph = (c.th || 0) - N.X.theta;
          var d = R.ColliderDesc.cuboid(Math.max(0.05, c.hx), Math.max(0.05, (c.y1 - c.y0) / 2), Math.max(0.05, c.hz));
          if (d.setTranslation) d = d.setTranslation(e.x, (c.y0 + c.y1) / 2, e.z);
          if (d.setRotation) d = d.setRotation({ x: 0, y: Math.sin(ph / 2), z: 0, w: Math.cos(ph / 2) });
          if (d.setFriction) d = d.setFriction(0.8);
          var col = w.createCollider(d, rb); N.own.add(col); made.cols.push(col);
        });
      } catch (e) { N.say('districts colliders ' + tag + ': ' + e.message); }
    }
    return made;
  }
  function dropColliders(made) { if (!made) return; if (made.tri) N.removeStatic(made.tri); if (made.rb) { made.cols.forEach(function (c) { N.own.delete(c); }); try { N.world().removeRigidBody(made.rb); } catch (e) {} } }

  // ---------------- setup ----------------
  function setup() {
    var G = N.geo, T = N.T(); if (!G || !T || !G.boroughs) return false;
    var t0 = Date.now();
    (DC.AREAS || []).forEach(function (a, k) {
      var rings = []; (a.lands || []).forEach(function (l) { var v = G.boroughs[l]; if (v) (Array.isArray(v[0]) ? v : [v]).forEach(function (r) { rings.push(r); }); });
      var A = { id: a.id, name: a.name, side: a.side, x0: a.x0, x1: a.x1, z0: a.z0, z1: a.z1, xAlign: a.xAlign || 0, zAlign: a.zAlign || 0, seed: 8400 + k * 101, keep: [] };
      A.mask = new Mask(A, rings);
      A.rings = rings; A.onCache = new Map();
      A.blockOn = function (i, j) {
        var ck = i * 100000 + j; if (A.onCache.has(ck)) return A.onCache.get(ck); var r = A._blockOn(i, j); A.onCache.set(ck, r); return r;
      };
      A._blockOn = function (i, j) {
        var cr = curbRect(A, i, j); if (cr.x0 < A.x0 || cr.x1 > A.x1 || cr.z0 < A.z0 || cr.z1 > A.z1) return false;
        if (inPG(cr.x0 - 2, cr.z0 - 2, cr.x1 + 2, cr.z1 + 2)) return false;
        return A.mask.rect(cr.x0, cr.z0, cr.x1, cr.z1, 12);
      };
      A.typeOf = function (i, j, R, cr) { return blockType(A, i, j, R, cr); };
      D.areas.push(A);
    });
    var west = D.areas.filter(function (a) { return a.id === 'west'; })[0], east = D.areas.filter(function (a) { return a.id === 'east'; })[0];
    // East River bridge decks: keep their landings clear on the east side
    ER.forEach(function (br) {
      var dk = erDeck(br); D.decks.push(dk);
      if (east) {
        var first = null; dk.pts.forEach(function (p) { if (first == null && east.mask.at(p.x, p.z)) first = p; });
        if (first) east.keep.push({ ax: first.x, az: first.z, bx: dk.b.x, bz: dk.b.z, hw: dk.w / 2 + 6 });
        // join the landing to the grid: straight on for 40 m, then to the nearest street corner
        var c = { x: dk.b.x + br.dir[0] * 40, z: dk.b.z + br.dir[1] * 40 }, best = null, bd = 1e9;
        for (var i = Math.floor((c.x - east.xAlign) / SX) - 2; i <= Math.ceil((c.x - east.xAlign) / SX) + 2; i++) for (var j = Math.floor((c.z - east.zAlign) / SZ) - 3; j <= Math.ceil((c.z - east.zAlign) / SZ) + 3; j++) { if (!nodeOn(east, i, j)) continue; var d = Math.hypot(xLine(east, i) - c.x, zLine(east, j) - c.z); if (d < bd) { bd = d; best = { x: xLine(east, i), z: zLine(east, j) }; } }
        east.keep.push({ ax: dk.b.x, az: dk.b.z, bx: c.x, bz: c.z, hw: 10 }); if (best) east.keep.push({ ax: c.x, az: c.z, bx: best.x, bz: best.z, hw: 10 });
        dk.landing = best;
      }
    });
    // the Hudson bridge on 34th St
    if (west) {
      var hd = hudsonDeck(west);
      if (hd) { D.decks.push(hd); D.hudson = hd; west.keep.push({ ax: hd.pts[0].x, az: hd.z, bx: hd.njx + 30, bz: hd.z, hw: hd.w / 2 + 6 }); }
    }
    // a side split by a creek (Newtown Creek between Queens and Brooklyn): join every big piece to the main one with a
    // low bridge between the two closest street corners
    D.areas.forEach(function (A) {
      var parts = components(A); A.pieces = parts.map(function (p) { return p.length; });
      for (var k = 1; k < parts.length; k++) {
        if (parts[k].length < 40) continue; var best = null, bd = 1e9;
        parts[k].forEach(function (u) { var ux = xLine(A, u[0]), uz = zLine(A, u[1]); parts[0].forEach(function (v) { var d = Math.hypot(xLine(A, v[0]) - ux, zLine(A, v[1]) - uz); if (d < bd) { bd = d; best = [{ x: ux, z: uz }, { x: xLine(A, v[0]), z: zLine(A, v[1]) }]; } }); });
        if (!best || bd > 900) continue;
        var dk = linkDeck(A.id + '-link-' + k, A.id === 'east' ? 'Creek Bridge' : 'Link Bridge', best[0], best[1]); D.decks.push(dk);
        A.keep.push({ ax: best[0].x, az: best[0].z, bx: best[1].x, bz: best[1].z, hw: dk.w / 2 + 5 });
      }
    });
    // Parkway Gardens: snap to the east grid (whole blocks), centred on the configured spot
    var PGC = DC.PARKWAY_GARDENS || {};
    if (PGC.ENABLED !== false && east) {
      var cx = PGC.cx, cz = PGC.cz, w = PGC.w || 840, d2 = PGC.d || 560;
      var i0 = Math.round((cx - w / 2 - east.xAlign) / SX), i1 = Math.round((cx + w / 2 - east.xAlign) / SX), j0 = Math.round((cz - d2 / 2 - east.zAlign) / SZ), j1 = Math.round((cz + d2 / 2 - east.zAlign) / SZ);
      D.pg = { x0: xLine(east, i0) + xW(i0) / 2, x1: xLine(east, i1) - xW(i1) / 2, z0: zLine(east, j0) + zW(j0) / 2, z1: zLine(east, j1) - zW(j1) / 2, area: east, name: 'Parkway Gardens' };
      D.pg.cx = (D.pg.x0 + D.pg.x1) / 2; D.pg.cz = (D.pg.z0 + D.pg.z1) / 2;
      if (!east.mask.rect(D.pg.x0, D.pg.z0, D.pg.x1, D.pg.z1, 20)) { N.say('Parkway Gardens: site not all on land, skipped'); D.pg = null; }
    }
    D.ready = true; D.ms = Date.now() - t0;
    N.say('Districts ready (' + D.areas.map(function (a) { return a.name; }).join(', ') + (D.pg ? ', Parkway Gardens' : '') + ', ' + D.decks.length + ' bridge decks) in ' + D.ms + ' ms');
    return true;
  }

  // ---------------- chunk streaming ----------------
  function chunkKey(A, ci, cj) { return A.id + ':' + ci + ',' + cj; }
  function buildChunk(A, ci, cj) {
    var B = new Buckets(), x0 = ci * CH, z0 = cj * CH, x1 = x0 + CH, z1 = z0 + CH;
    groundRuns(B, A, Math.max(x0, A.x0), Math.max(z0, A.z0), Math.min(x1, A.x1), Math.min(z1, A.z1));
    var i0 = Math.floor((x0 - A.xAlign) / SX) - 1, i1 = Math.ceil((x1 - A.xAlign) / SX), j0 = Math.floor((z0 - A.zAlign) / SZ) - 1, j1 = Math.ceil((z1 - A.zAlign) / SZ);
    for (var i = i0; i <= i1; i++) for (var j = j0; j <= j1; j++) {
      var cr = curbRect(A, i, j), mx = (cr.x0 + cr.x1) / 2, mz = (cr.z0 + cr.z1) / 2;
      if (mx < x0 || mx >= x1 || mz < z0 || mz >= z1) continue;
      if (!A.blockOn(i, j)) continue;
      planBlock(B, A, i, j);
    }
    paint(B, A, ci, cj);
    if (D.pg && D.pg.area === A && D.pg.cx >= x0 && D.pg.cx < x1 && D.pg.cz >= z0 && D.pg.cz < z1) planPG(B, D.pg);
    return B;
  }
  function ensureRoot() {
    var T = N.T(), sc = N.scene(), nr = N.root; if (!T || !sc || !nr) return null;
    if (!D.root) { D.root = new T.Group(); D.root.name = 'RR_NYC_DISTRICTS'; }
    if (D.root.parent !== sc) sc.add(D.root);
    D.root.rotation.set(nr.rotation.x, nr.rotation.y, nr.rotation.z); D.root.position.set(nr.position.x, nr.position.y, nr.position.z);
    D.root.matrixAutoUpdate = false; if (D.root.updateMatrix) D.root.updateMatrix();
    return D.root;
  }
  function decksUp() {
    if (D.decksBuilt) return; D.decksBuilt = true;
    D.deckCols = D.decks.map(function (dk) { var gb = deckCollider(dk); return N.addStatic(gb.worldVerts(), new Uint32Array(gb.i), 'deck ' + dk.id); });
    if (D.root) D.decks.forEach(function (dk) { if (!dk.visual) return; var g = new (N.T().Group)(); g.name = 'RR_D_bridge_' + dk.id; meshes(bridgeVisual(dk), g); D.root.add(g); });
  }
  D.nightFactor = function () {
    var s = N.sim(), m = s && (s.timeMinutes != null ? s.timeMinutes : s.time && s.time.minutes); if (m == null) return 0;
    var h = ((m / 60) % 24 + 24) % 24; return h >= 20.5 || h < 5.5 ? 1 : h > 19 && h < 20.5 ? (h - 19) / 1.5 : h >= 5.5 && h < 7 ? 1 - (h - 5.5) / 1.5 : 0;
  };
  var lastNight = -1;
  function lights() {
    if (!MAT) return; var n = D.nightFactor(); if (Math.abs(n - lastNight) < 0.02) return; lastNight = n;
    if (MAT.fac.emissiveIntensity != null) MAT.fac.emissiveIntensity = 0.95 * n;
    if (MAT.lamp.color && MAT.lamp.color.setRGB) MAT.lamp.color.setRGB(0.35 + 0.65 * n, 0.33 + 0.55 * n, 0.28 + 0.32 * n);
    MAT.pool.opacity = 0.55 * n; MAT.pool.visible = n > 0.02;
  }
  D.quality = function () { var q = (CFG.SLOP && CFG.SLOP.QUALITY) || 'auto', low = q === 'low' || (q === 'auto' && (/CrOS|Android|iPhone|iPad/.test((window.navigator && window.navigator.userAgent) || '') || ((window.navigator && window.navigator.deviceMemory) || 8) <= 4)); return low ? 'low' : 'high'; };
  D.where = function (s) { // name of the place at a source-frame point, or null
    if (!D.ready) return null;
    var P = D.pg; if (P && s.x >= P.x0 - 15 && s.x <= P.x1 + 15 && s.z >= P.z0 - 15 && s.z <= P.z1 + 15) return 'Parkway Gardens';
    for (var k = 0; k < D.decks.length; k++) { var dk = D.decks[k], a = dk.pts[0], b = dk.pts[dk.pts.length - 1]; if (segDist(s.x, s.z, a.x, a.z, b.x, b.z) < dk.w / 2 + 2) return dk.name; }
    for (var i = 0; i < D.areas.length; i++) { var A = D.areas[i]; if (s.x >= A.x0 && s.x <= A.x1 && s.z >= A.z0 && s.z <= A.z1 && A.mask.at(s.x, s.z)) return A.name + ' (' + A.side + ')'; }
    return null;
  };
  // map drawing hooks for nyc-navigation.js (P: source -> pixels)
  D.mapDraw = function (ctx, P, zoom, bounds) {
    if (!D.ready || !ctx) return;
    D.areas.forEach(function (A) { // New Jersey's land is not in the map's land layer
      if (A.id !== 'west' || !ctx.beginPath) return; ctx.fillStyle = '#3b3d42';
      A.rings.forEach(function (r) { ctx.beginPath(); for (var i = 0; i < r.length; i += 2) { var p = P(Math.max(-12000, Math.min(4000, r[i])), Math.max(-12000, Math.min(14000, r[i + 1]))); if (!i) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]); } ctx.closePath && ctx.closePath(); ctx.fill(); });
    });
    D.areas.forEach(function (A) {
      var c0 = Math.max(A.x0, bounds ? bounds.x0 : A.x0), c1 = Math.min(A.x1, bounds ? bounds.x1 : A.x1), r0 = Math.max(A.z0, bounds ? bounds.z0 : A.z0), r1 = Math.min(A.z1, bounds ? bounds.z1 : A.z1);
      var i0 = Math.floor((c0 - A.xAlign) / SX) - 1, i1 = Math.ceil((c1 - A.xAlign) / SX), j0 = Math.floor((r0 - A.zAlign) / SZ) - 1, j1 = Math.ceil((r1 - A.zAlign) / SZ);
      if ((i1 - i0) * (j1 - j0) > 9000) return;
      ctx.fillStyle = '#5b5b5e';
      for (var i = i0; i <= i1; i++) for (var j = j0; j <= j1; j++) { if (!A.blockOn(i, j)) continue; var cr = curbRect(A, i, j), a = P(cr.x0 - 6, cr.z0 - 6), b = P(cr.x1 + 6, cr.z1 + 6); ctx.fillRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])); }
      ctx.fillStyle = '#7d7a72';
      for (var i2 = i0; i2 <= i1; i2++) for (var j2 = j0; j2 <= j1; j2++) { if (!A.blockOn(i2, j2)) continue; var c = curbRect(A, i2, j2), p = P(c.x0, c.z0), q = P(c.x1, c.z1); ctx.fillRect(Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.abs(q[0] - p[0]), Math.abs(q[1] - p[1])); }
    });
    if (D.pg) { var a2 = P(D.pg.x0, D.pg.z0), b2 = P(D.pg.x1, D.pg.z1); ctx.fillStyle = '#8a9a6a'; ctx.fillRect(Math.min(a2[0], b2[0]), Math.min(a2[1], b2[1]), Math.abs(b2[0] - a2[0]), Math.abs(b2[1] - a2[1])); var m = P(D.pg.cx, D.pg.cz); ctx.fillStyle = '#fff'; ctx.font = 'bold 12px system-ui'; ctx.textAlign = 'center'; if (ctx.fillText) ctx.fillText('Parkway Gardens', m[0], m[1]); }
    D.decks.forEach(function (dk) { var a = P(dk.pts[0].x, dk.pts[0].z), b = P(dk.pts[dk.pts.length - 1].x, dk.pts[dk.pts.length - 1].z); ctx.strokeStyle = '#d8d4c4'; ctx.lineWidth = Math.max(2, dk.w * (zoom || 0.1)); if (ctx.beginPath) { ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); } });
    if (zoom != null && zoom < 0.5) D.areas.forEach(function (A) { var cxy = A.id === 'west' ? [-3900, 0] : [3900, 1500], m2 = P(cxy[0], cxy[1]); ctx.fillStyle = '#ffffffcc'; ctx.font = 'bold 13px system-ui'; ctx.textAlign = 'center'; if (ctx.fillText) ctx.fillText(A.name.toUpperCase(), m2[0], m2[1]); });
  };

  var pending = [];
  function tick() {
    try {
      if (!D.ready) { if (N.loaded && N.geo && N.T() && N.root) setup(); return; }
      var pos = N.pos && N.pos(); if (!pos) return;
      var root = ensureRoot(); if (!root) return;
      var far = N.distToNyc ? N.distToNyc(pos) > 6000 : false;
      root.visible = !far; if (far) return;
      decksUp(); lights();
      var s = N.e2s(pos.x, pos.z), view = (DC.VIEW || 1500) * (D.quality() === 'low' ? 0.67 : 1), colR = DC.COLLIDE || 260, dset = window.__RR_DIST;
      if (dset) view = Math.min(view, Math.max(100, Math.min(400, +dset.cull || 185)) + 8); // v9.8: only the chunks inside the cull circle stay loaded
      var want = new Set(), near = [];
      D.areas.forEach(function (A) {
        if (s.x < A.x0 - view || s.x > A.x1 + view || s.z < A.z0 - view || s.z > A.z1 + view) return;
        for (var ci = Math.floor((s.x - view) / CH); ci <= Math.floor((s.x + view) / CH); ci++) for (var cj = Math.floor((s.z - view) / CH); cj <= Math.floor((s.z + view) / CH); cj++) {
          var cx0 = ci * CH, cz0 = cj * CH; if (cx0 + CH < A.x0 || cx0 > A.x1 || cz0 + CH < A.z0 || cz0 > A.z1) continue;
          var dx = Math.max(cx0 - s.x, 0, s.x - cx0 - CH), dz = Math.max(cz0 - s.z, 0, s.z - cz0 - CH), d = Math.hypot(dx, dz); if (d > view) continue;
          var k = chunkKey(A, ci, cj); want.add(k); near.push({ k: k, A: A, ci: ci, cj: cj, d: d });
        }
      });
      near.sort(function (a, b) { return a.d - b.d; });
      // build: the nearest missing chunk (two when close), colliders within reach
      var built = 0;
      for (var n = 0; n < near.length && built < (near[n].d < colR ? 2 : 1); n++) {
        var e = near[n], c = D.chunks.get(e.k);
        if (!c) { var B = buildChunk(e.A, e.ci, e.cj), g = new (N.T().Group)(); g.name = 'RR_D_' + e.k; meshes(B, g); root.add(g); c = { B: B, g: g, cols: null }; D.chunks.set(e.k, c); D.stats.chunks++; built++; }
      }
      near.forEach(function (e) { var c = D.chunks.get(e.k); if (!c) return; if (e.d <= colR && !c.cols) { c.cols = colliders(c.B, 'district ' + e.k); D.stats.colChunks++; } else if (e.d > colR + 160 && c.cols) { dropColliders(c.cols); c.cols = null; D.stats.colChunks--; } });
      // drop chunks out of range
      D.chunks.forEach(function (c, k) { if (want.has(k)) return; var keep = false; if (!keep) { if (c.cols) { dropColliders(c.cols); D.stats.colChunks--; } if (c.g.parent) c.g.parent.remove(c.g); c.g.traverse(function (o) { if (o.geometry && o.geometry.dispose) o.geometry.dispose(); }); D.chunks.delete(k); D.stats.chunks--; } });
      void pending;
    } catch (e) { N.say('Districts: ' + e.message); }
  }
  D.tick = tick;
  // v9.8: kerb slots of the loaded chunks near a source-frame point (slop-layer.js parks real cars in them)
  D.parkSlots = function (sx, sz, r) {
    var out = [], r2 = r * r;
    D.chunks.forEach(function (c) { var L = c.B && c.B.slots; if (!L) return; for (var i = 0; i < L.length; i++) { var q = L[i], dx = q.x - sx, dz = q.z - sz; if (dx * dx + dz * dz < r2) out.push(q); } });
    return out;
  };
  D.gasNear = function (sx, sz, r) { var out = []; D.chunks.forEach(function (c) { (c.B && c.B.gas || []).forEach(function (g) { if (Math.hypot(g.x - sx, g.z - sz) < r) out.push(g); }); }); return out; };
  // build everything near a point right now (for teleports and spawning)
  D.prime = function (sx, sz) {
    if (!D.ready) return 0; var root = ensureRoot(); if (!root) return 0; decksUp(); var n = 0;
    D.areas.forEach(function (A) {
      for (var ci = Math.floor((sx - 300) / CH); ci <= Math.floor((sx + 300) / CH); ci++) for (var cj = Math.floor((sz - 300) / CH); cj <= Math.floor((sz + 300) / CH); cj++) {
        var cx0 = ci * CH, cz0 = cj * CH; if (cx0 + CH < A.x0 || cx0 > A.x1 || cz0 + CH < A.z0 || cz0 > A.z1) continue;
        var k = chunkKey(A, ci, cj), c = D.chunks.get(k);
        if (!c) { var B = buildChunk(A, ci, cj), g = new (N.T().Group)(); g.name = 'RR_D_' + k; meshes(B, g); root.add(g); c = { B: B, g: g, cols: null }; D.chunks.set(k, c); D.stats.chunks++; }
        if (!c.cols) { c.cols = colliders(c.B, 'district ' + k); D.stats.colChunks++; }
        n++;
      }
    });
    return n;
  };
  D.status = function () { return D.ready ? 'Districts: ' + D.stats.chunks + ' chunks shown, ' + D.stats.colChunks + ' solid, ' + D.decks.length + ' bridge decks' + (D.pg ? ', Parkway Gardens at ' + Math.round(D.pg.cx) + ',' + Math.round(D.pg.cz) : '') : 'Districts: waiting for New York'; };
  D._test = { buildChunk: buildChunk, curbRect: curbRect, xLine: xLine, zLine: zLine, nodeOn: nodeOn, inKeepOut: inKeepOut, Buckets: Buckets, planPG: planPG, deckCollider: deckCollider };
  setInterval(tick, 200);
})();
