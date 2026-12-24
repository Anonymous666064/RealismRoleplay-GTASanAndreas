// Realism Roleplay · rr-cloth.js v1.0 (v23) — XPBD cloth (flags, banners, curtains, capes) + fixed-step physics clock.
// Solver: small-step XPBD (Macklin, Müller et al. 2016/2019; Müller et al. 2020 "Detailed Rigid Body Simulation with XPBD"):
//   per substep h: predict x* = x + v·h + g·h², then for each constraint Δλ = (−C − α̃λ)/(Σw + α̃), α̃ = α/h², x += w·∇C·Δλ, v = (x − x_prev)/h.
//   Stretch = distance constraints between neighbours (compliance ~0), bend = distance constraints between particles two apart (soft compliance).
// Ideas adopted from (independent re-implementation, no code copied):
//   - BrandeisPatrick/web-engine (MIT, © 2026 Patrick Li): XPBD substep/compliance structure from src/physics/dynamics/xpbd.js.
//   - Anonymous666064/WebGameEngine: fixed timestep STEP = 1/60 with accumulator capped at 3 substeps, Verlet flag cloth layout, pole pinning, wind.
// Verlet mode (the WebGameEngine method) is kept as a fallback: `cloth mode verlet`.
// Coordinates: game space (y up). Collides with the player (capsule) and the ground (A.groundY).
(function () {
  'use strict';
  if (window.RRCloth) return;
  function A() { return window.__WG_API || {}; }
  function T() { return window.__RR_THREE || window.__WG_THREE || (window.RRCustomCore && window.RRCustomCore.THREE) || null; }

  var STEP = 1 / 60, MAX_SUB = 3, G = -9.8;
  var cfg = { mode: 'xpbd', substeps: 4, stretch: 0.0, bend: 0.002, damping: 0.995, iterations: 12, wind: [3.0, 0, 1.0], gust: 0.6, enabled: true };
  var cloths = [], acc = 0, last = 0, time = 0, stats = { steps: 0, ms: 0 };

  // ---------- pure solver (no THREE, testable in Node) ----------
  function Cloth(o) {
    o = o || {};
    var cw = this.cw = Math.max(2, o.cols || 16), ch = this.ch = Math.max(2, o.rows || 10);
    var W = o.width || 2.4, H = o.height || 1.5, ox = o.x || 0, oy = o.y || 0, oz = o.z || 0, yaw = o.yaw || 0;
    var n = this.n = (cw + 1) * (ch + 1);
    this.x = new Float32Array(n * 3); this.p = new Float32Array(n * 3); this.v = new Float32Array(n * 3); this.w = new Float32Array(n);
    var cs = Math.cos(yaw), sn = Math.sin(yaw);
    for (var j = 0; j <= ch; j++) for (var i = 0; i <= cw; i++) {
      var k = j * (cw + 1) + i, u = i / cw * W, h = (o.hang ? 0 : -j / ch * H), d = o.hang ? -j / ch * H : 0;
      // flag: plane x/y (hanging from a vertical pole). curtain/cape ("hang"): top row pinned, falls downward.
      this.x[k * 3] = ox + u * cs; this.x[k * 3 + 1] = oy + (o.hang ? d : h); this.x[k * 3 + 2] = oz + u * sn;
      this.w[k] = 1;
    }
    this.p.set(this.x);
    var pin = o.pin || 'left';
    for (j = 0; j <= ch; j++) for (i = 0; i <= cw; i++) {
      var id = j * (cw + 1) + i;
      if ((pin === 'left' && i === 0) || (pin === 'top' && j === 0) || (pin === 'corners' && j === 0 && (i === 0 || i === cw))) this.w[id] = 0;
    }
    this.pinned = []; for (k = 0; k < n; k++) if (this.w[k] === 0) this.pinned.push([k, this.x[k * 3], this.x[k * 3 + 1], this.x[k * 3 + 2]]);
    var c = [], self = this;
    function add(a, b, kind) { var dx = self.x[a * 3] - self.x[b * 3], dy = self.x[a * 3 + 1] - self.x[b * 3 + 1], dz = self.x[a * 3 + 2] - self.x[b * 3 + 2]; c.push(a, b, Math.sqrt(dx * dx + dy * dy + dz * dz), kind); }
    function idx(x, y) { return y * (cw + 1) + x; }
    for (j = 0; j <= ch; j++) for (i = 0; i <= cw; i++) {
      if (i < cw) add(idx(i, j), idx(i + 1, j), 0);
      if (j < ch) add(idx(i, j), idx(i, j + 1), 0);
      if (i < cw && j < ch) { add(idx(i, j), idx(i + 1, j + 1), 0); add(idx(i + 1, j), idx(i, j + 1), 0); }
      if (i < cw - 1) add(idx(i, j), idx(i + 2, j), 1);
      if (j < ch - 1) add(idx(i, j), idx(i, j + 2), 1);
    }
    this.c = c; this.colliders = []; this.mass = o.mass || 0.08; this.windScale = o.windScale == null ? 1 : o.windScale;
    this.name = o.name || ('cloth' + (cloths.length + 1)); this.follow = o.follow || null;
  }
  Cloth.prototype.repin = function (fn) { // fn(index, rest[x,y,z]) -> [x,y,z] (used for capes following the player)
    for (var q = 0; q < this.pinned.length; q++) { var r = this.pinned[q], k = r[0], t = fn ? fn(k, [r[1], r[2], r[3]]) : [r[1], r[2], r[3]]; this.x[k * 3] = t[0]; this.x[k * 3 + 1] = t[1]; this.x[k * 3 + 2] = t[2]; }
  };
  Cloth.prototype.step = function (dt, t, groundY) {
    var sub = cfg.mode === 'xpbd' ? cfg.substeps : 1, h = dt / sub, n = this.n, x = this.x, p = this.p, v = this.v, w = this.w, c = this.c;
    var wx = cfg.wind[0] * this.windScale, wy = cfg.wind[1] * this.windScale, wz = cfg.wind[2] * this.windScale;
    var g1 = 1 + cfg.gust * Math.sin(t * 1.7) * Math.sin(t * 0.63);
    for (var s = 0; s < sub; s++) {
      for (var k = 0; k < n; k++) {
        if (!w[k]) continue;
        var o = k * 3, flut = 0.5 + 0.5 * Math.sin(t * 6 + k * 0.37);
        if (cfg.mode === 'verlet') { // position Verlet (WebGameEngine style)
          var nx = x[o] + (x[o] - p[o]) * cfg.damping + wx * g1 * flut * h * h;
          var ny = x[o + 1] + (x[o + 1] - p[o + 1]) * cfg.damping + (G + wy) * h * h;
          var nz = x[o + 2] + (x[o + 2] - p[o + 2]) * cfg.damping + wz * g1 * flut * h * h;
          p[o] = x[o]; p[o + 1] = x[o + 1]; p[o + 2] = x[o + 2]; x[o] = nx; x[o + 1] = ny; x[o + 2] = nz;
        } else {
          v[o] = v[o] * cfg.damping + wx * g1 * flut * h; v[o + 1] = v[o + 1] * cfg.damping + (G + wy) * h; v[o + 2] = v[o + 2] * cfg.damping + wz * g1 * flut * h;
          p[o] = x[o]; p[o + 1] = x[o + 1]; p[o + 2] = x[o + 2];
          x[o] += v[o] * h; x[o + 1] += v[o + 1] * h; x[o + 2] += v[o + 2] * h;
        }
      }
      var aS = cfg.stretch / (h * h), aB = cfg.bend / (h * h), iters = cfg.mode === 'verlet' ? cfg.iterations : 1;
      for (var it = 0; it < iters; it++)
      for (var q = 0; q < c.length; q += 4) {
        var a = c[q], b = c[q + 1], L = c[q + 2], wa = w[a], wb = w[b], ws = wa + wb;
        if (!ws) continue;
        var ia = a * 3, ib = b * 3, dx = x[ia] - x[ib], dy = x[ia + 1] - x[ib + 1], dz = x[ia + 2] - x[ib + 2];
        var len = Math.sqrt(dx * dx + dy * dy + dz * dz); if (len < 1e-7) continue;
        var C = len - L, at = c[q + 3] ? aB : aS;
        if (cfg.mode === 'verlet' && c[q + 3]) continue;
        var dl = -C / (ws + (cfg.mode === 'xpbd' ? at : 0)); // λ starts at 0 each substep (small-step XPBD, 1 iteration)
        dx /= len; dy /= len; dz /= len;
        x[ia] += dx * dl * wa; x[ia + 1] += dy * dl * wa; x[ia + 2] += dz * dl * wa;
        x[ib] -= dx * dl * wb; x[ib + 1] -= dy * dl * wb; x[ib + 2] -= dz * dl * wb;
      }
      this.collide(groundY);
      if (cfg.mode === 'xpbd') for (k = 0; k < n; k++) { if (!w[k]) continue; o = k * 3; v[o] = (x[o] - p[o]) / h; v[o + 1] = (x[o + 1] - p[o + 1]) / h; v[o + 2] = (x[o + 2] - p[o + 2]) / h; }
    }
  };
  Cloth.prototype.collide = function (groundY) {
    var x = this.x, w = this.w, n = this.n, cols = this.colliders;
    for (var k = 0; k < n; k++) {
      if (!w[k]) continue;
      var o = k * 3;
      if (groundY != null && x[o + 1] < groundY + 0.02) x[o + 1] = groundY + 0.02;
      for (var m = 0; m < cols.length; m++) {
        var cl = cols[m], cy = cl.y, r = cl.r;
        if (cl.h) cy = Math.max(cl.y, Math.min(cl.y + cl.h, x[o + 1])); // vertical capsule
        var dx = x[o] - cl.x, dy = x[o + 1] - cy, dz = x[o + 2] - cl.z, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < r * r && d2 > 1e-10) { var d = Math.sqrt(d2), s = (r - d) / d; x[o] += dx * s; x[o + 1] += dy * s; x[o + 2] += dz * s; }
      }
    }
  };
  Cloth.prototype.maxStretch = function () { // worst neighbour stretch ratio (for tests / stats)
    var worst = 0, x = this.x, c = this.c;
    for (var q = 0; q < c.length; q += 4) { if (c[q + 3]) continue; var a = c[q] * 3, b = c[q + 1] * 3, dx = x[a] - x[b], dy = x[a + 1] - x[b + 1], dz = x[a + 2] - x[b + 2]; worst = Math.max(worst, Math.abs(Math.sqrt(dx * dx + dy * dy + dz * dz) / c[q + 2] - 1)); }
    return worst;
  };

  // ---------- fixed-step clock (WebGameEngine accumulator) ----------
  function tick(dt) {
    if (!cfg.enabled || !cloths.length) return 0;
    acc += Math.min(dt, 0.25); var sub = 0, t0 = (typeof performance !== 'undefined' ? performance.now() : Date.now());
    var pl = playerCollider();
    while (acc >= STEP && sub < MAX_SUB) {
      time += STEP;
      for (var i = 0; i < cloths.length; i++) {
        var cl = cloths[i];
        cl.colliders = pl ? [pl] : [];
        if (cl.follow) cl.follow(cl);
        cl.step(STEP, time, cl.ground);
      }
      acc -= STEP; sub++; stats.steps++;
    }
    if (sub === MAX_SUB) acc = 0; // drop backlog instead of spiralling
    stats.ms = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
    return sub;
  }
  function playerCollider() {
    try { var p = A().position && A().position(); if (!p) return null; return { x: p.x, y: p.y - 0.9, z: p.z, h: 1.4, r: 0.32 }; } catch (e) { return null; }
  }

  // ---------- rendering (THREE) ----------
  function mesh(cl, color) {
    var TH = T(); if (!TH) return null;
    var geo = new TH.BufferGeometry(), pos = new TH.BufferAttribute(cl.x, 3), uv = [], ind = [], cw = cl.cw, ch = cl.ch;
    for (var j = 0; j <= ch; j++) for (var i = 0; i <= cw; i++) uv.push(i / cw, 1 - j / ch);
    for (j = 0; j < ch; j++) for (i = 0; i < cw; i++) { var a = j * (cw + 1) + i, b = a + 1, c = a + cw + 1, d = c + 1; ind.push(a, c, b, b, c, d); }
    geo.setAttribute('position', pos); geo.setAttribute('uv', new TH.Float32BufferAttribute(uv, 2)); geo.setIndex(ind); geo.computeVertexNormals();
    var mat = new TH.MeshStandardMaterial({ color: color || 0xcc2222, side: TH.DoubleSide, roughness: 0.85 });
    var m = new TH.Mesh(geo, mat); m.frustumCulled = false; m.castShadow = true; m.name = 'rr-cloth-' + cl.name;
    return m;
  }
  function add(o) {
    var cl = new Cloth(o); cl.ground = o.ground;
    if (cl.ground == null) { try { cl.ground = A().groundY(o.x, o.z, (o.y || 0) + 50); } catch (e) { cl.ground = null; } }
    cl.mesh = mesh(cl, o.color);
    try { if (cl.mesh && A().scene) A().scene().add(cl.mesh); } catch (e) { }
    cloths.push(cl); return cl;
  }
  function remove(cl) { var i = cloths.indexOf(cl); if (i < 0) return false; cloths.splice(i, 1); try { if (cl.mesh) { cl.mesh.parent && cl.mesh.parent.remove(cl.mesh); cl.mesh.geometry.dispose(); cl.mesh.material.dispose(); } } catch (e) { } return true; }
  function clear() { while (cloths.length) remove(cloths[0]); }
  function render() {
    for (var i = 0; i < cloths.length; i++) { var m = cloths[i].mesh; if (!m) continue; m.geometry.attributes.position.needsUpdate = true; m.geometry.computeVertexNormals(); m.geometry.computeBoundingSphere(); }
  }

  function flagHere(color) {
    var p = A().position && A().position(); if (!p) return null;
    var cam = A().camera && A().camera(), yaw = 0; if (cam && cam.rotation) yaw = -cam.rotation.y;
    var px = p.x + Math.sin(-yaw) * 3, pz = p.z - Math.cos(-yaw) * 3, g = p.y - 1; try { g = A().groundY(px, pz, p.y + 20); } catch (e) { }
    var TH = T();
    if (TH) try { var pole = new TH.Mesh(new TH.CylinderGeometry(0.05, 0.05, 6, 8), new TH.MeshStandardMaterial({ color: 0xaaaaaa, metalness: 0.6 })); pole.position.set(px, g + 3, pz); A().scene().add(pole); } catch (e) { }
    var cl = add({ x: px, y: g + 5.9, z: pz, yaw: yaw, width: 2.4, height: 1.5, cols: 20, rows: 12, pin: 'left', color: color || 0xcc2222, ground: g, name: 'flag' + (cloths.length + 1) });
    return cl;
  }
  function capeOn(color) {
    var p = A().position && A().position(); if (!p) return null;
    var cl = add({ x: p.x - 0.25, y: p.y + 0.45, z: p.z - 0.18, width: 0.5, height: 1.0, cols: 8, rows: 12, pin: 'top', hang: true, color: color || 0x222266, windScale: 0.25, name: 'cape' });
    cl.follow = function (c) { // keep the top row on the shoulders
      var q = A().position && A().position(); if (!q) return;
      var cam = A().camera && A().camera(), yaw = cam && cam.rotation ? cam.rotation.y : 0, cs = Math.cos(yaw), sn = Math.sin(yaw);
      c.ground = null; try { c.ground = A().groundY(q.x, q.z, q.y + 3); } catch (e) { }
      c.repin(function (k) { var i = k % (c.cw + 1), u = (i / c.cw - 0.5) * 0.5; return [q.x + u * cs + 0.22 * sn, q.y + 0.45, q.z - u * sn + 0.22 * cs]; });
    };
    return cl;
  }

  // ---------- loop ----------
  if (typeof requestAnimationFrame === 'function' && typeof document !== 'undefined') {
    (function loop(ts) {
      requestAnimationFrame(loop);
      var dt = last ? (ts - last) / 1000 : 0; last = ts;
      try { if (A().pause && A().state && A().state().paused) return; } catch (e) { }
      if (tick(dt)) render();
    })(0);
  }

  // ---------- terminal ----------
  (function reg(tries) {
    var TT = window.RRTerminal; if (!TT || !TT.cmd) { if (tries < 60) setTimeout(function () { reg(tries + 1); }, 500); return; }
    TT.cmd(['cloth'], 'cloth flag [hex] | cape [hex] | clear | list | wind <x> <z> | mode xpbd|verlet | substeps <n> | stiff <bend> | on|off | stats', 'XPBD cloth simulation (flags, capes)', function (args) {
      var sub = args[0] || 'stats', col = args[1] ? parseInt(String(args[1]).replace('#', ''), 16) : undefined;
      if (sub === 'flag') { var f = flagHere(col); return TT.print(f ? 'Flag placed in front of you.' : 'Could not place a flag.', f ? 'ok' : 'err'); }
      if (sub === 'cape') { var c = capeOn(col); return TT.print(c ? 'Cape on (follows you). "cloth clear" removes it.' : 'Could not add a cape.', c ? 'ok' : 'err'); }
      if (sub === 'clear') { clear(); return TT.print('All cloth removed.', 'ok'); }
      if (sub === 'list') return TT.print(cloths.map(function (c) { return c.name + ' (' + c.n + ' pts)'; }).join(', ') || 'no cloth', 'm');
      if (sub === 'wind') { cfg.wind[0] = +args[1] || 0; cfg.wind[2] = +args[2] || 0; return TT.print('Wind ' + cfg.wind[0] + ', ' + cfg.wind[2], 'ok'); }
      if (sub === 'mode') { cfg.mode = args[1] === 'verlet' ? 'verlet' : 'xpbd'; return TT.print('Cloth solver: ' + cfg.mode, 'ok'); }
      if (sub === 'substeps') { cfg.substeps = Math.max(1, Math.min(12, +args[1] || 4)); return TT.print('Substeps ' + cfg.substeps, 'ok'); }
      if (sub === 'stiff') { cfg.bend = Math.max(0, +args[1] || 0); return TT.print('Bend compliance ' + cfg.bend, 'ok'); }
      if (sub === 'on' || sub === 'off') { cfg.enabled = sub === 'on'; return TT.print('Cloth ' + sub, 'ok'); }
      TT.print('mode ' + cfg.mode + ', substeps ' + cfg.substeps + ', cloths ' + cloths.length + ', last frame ' + stats.ms.toFixed(2) + ' ms, steps ' + stats.steps, 'm');
    });
  })(0);

  window.RRCloth = { version: '1.0', Cloth: Cloth, cfg: cfg, add: add, remove: remove, clear: clear, list: function () { return cloths.slice(); }, tick: tick, flag: flagHere, cape: capeOn, STEP: STEP, stats: stats };
})();
