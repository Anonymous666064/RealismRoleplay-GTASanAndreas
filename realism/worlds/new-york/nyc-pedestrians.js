/* Realism Roleplay: New York City region, pedestrians (v7.8).
 * New Yorkers walk the sidewalks of the street network (both sides of every street except highways and ramps),
 * turn corners, wait for the walk signal before crossing (the same light cycle the cars obey) and cross on the
 * crosswalk, keep right when passing each other, stand around in Times Square / Herald Square and outside the
 * landmarks, step out of your way, run from a car coming at them, and get knocked down if you hit them.
 * Every pedestrian has a fixed id tied to the stretch of sidewalk they belong to, and their state is kept when
 * you leave, so the same people are where you left them when you come back (this session).
 * The source's people (js/pedestrians.js) are a GPU-skinned TSL model that only runs on WebGPU; here they are
 * a low-poly figure drawn with 4 instanced meshes (body, head, left leg, right leg, swinging as they walk),
 * dressed from the source's clothing palettes.
 */
(function () {
  'use strict';
  var N = window.RRNYC; if (!N || N.PED) return;
  var CFG = N.cfg, PC = CFG.PEDESTRIANS || {};
  var PED = N.PED = { list: [], store: new Map(), meshes: null };
  // js/pedestrians.js palettes
  var COAT = ['#2b3a52', '#33332f', '#8a6a44', '#5a2f2f', '#4f5238', '#6a6a66', '#222024', '#7d3f22', '#7a2630', '#b89a72', '#2e3e5c', '#1f1d22', '#c9c1b2', '#5b6b4a', '#8c5a7a', '#3c3c40', '#e6e4de', '#1d1d1f', '#8b8e94', '#9a3434', '#9db4cf', '#d3c3a2'];
  var LEGS = ['#22242c', '#35485b', '#51473d', '#7c7160', '#252526'];
  var SKIN = ['#f1c8a8', '#e0ac69', '#c68642', '#8d5524', '#5c3a21', '#ffdbac', '#d1a17a'];
  var NOPED = /FDR|HWY|HIGHWAY|EXPWY|EXPRESSWAY|PKWY|PARKWAY|HENRY HUDSON|WEST SIDE|RAMP|EXIT|ENTRANCE|TUNNEL|APPROACH|BRIDGE|VIADUCT/i;
  PED.preset = function () { var q = N.S.preset().name, D = PC.DENSITY == null ? 1 : PC.DENSITY; return { spacing: ({ low: 34, medium: 24, high: 17 }[q] || 26) / D, radius: PC.RADIUS || ({ low: 110, medium: 150, high: 190 }[q] || 140), cap: Math.round(({ low: 70, medium: 130, high: 200 }[q] || 120) * D) }; };
  function hash(n) { n = (n ^ 61) ^ (n >>> 16); n = n + (n << 3); n = n ^ (n >>> 4); n = Math.imul(n, 0x27d4eb2d); n = n ^ (n >>> 15); return (n >>> 0) / 4294967296; }
  function look(id) { return { coat: COAT[(hash(id * 3 + 1) * COAT.length) | 0], legs: LEGS[(hash(id * 5 + 2) * LEGS.length) | 0], skin: SKIN[(hash(id * 7 + 3) * SKIN.length) | 0], sp: 1.05 + hash(id * 11 + 4) * 0.5, h: 0.93 + hash(id * 13 + 5) * 0.14 }; }
  var NET = function () { return N.NET; };
  function pedOK(e) { return !e.hwy && !NOPED.test(e.name) && e.len > 8; }
  // how far from a corner node the sidewalk corner sits (half the widest street there, plus the sidewalk)
  var insetCache = {};
  function inset(node) { if (insetCache[node] != null) return insetCache[node]; var m = 4; NET().adj[node].forEach(function (o) { m = Math.max(m, o.e.w / 2 + 2.4); }); return (insetCache[node] = Math.min(14, m)); }
  function sideOff(e, side, lat) { return side * (e.w / 2 + 2.2 + (lat || 0)); }
  // pull walkers toward the kerb where a building corner sticks into the sidewalk (cached per 2 m of sidewalk)
  function kerbFix(e, side, s) { var C = e.__pf || (e.__pf = {}), k = side + ':' + Math.floor(s / 2); if (C[k] != null) return C[k]; var base = e.w / 2 + 2.2, ss = (Math.floor(s / 2) + 0.5) * 2, bx = e.ax + e.ux * ss, bz = e.az + e.uz * ss, o; for (o = base + 0.7; o > e.w / 2 + 0.6; o -= 0.4) { if (!N.inBld(bx - e.uz * side * o, bz + e.ux * side * o) && !N.inBld(bx - e.uz * side * (o - 0.6), bz + e.ux * side * (o - 0.6))) break; } return (C[k] = Math.max(0, base + 0.7 - o)); }
  function onWalk(p) { var e = p.e, x = e.ax + e.ux * p.s, z = e.az + e.uz * p.s, o = sideOff(e, p.side, p.lat) - p.side * kerbFix(e, p.side, p.s); return { x: x - e.uz * o, z: z + e.ux * o }; }
  function entry(e, node, side) { var s = node === e.a ? inset(node) : e.len - inset(node), o = sideOff(e, side, 0), x = e.ax + e.ux * s, z = e.az + e.uz * s; return { x: x - e.uz * o, z: z + e.ux * o, s: s, dir: node === e.a ? 1 : -1 }; }
  function make(id, e, side, s, idle) { var L = look(id); return { id: id, e: e, side: side, s: s, dir: hash(id * 17) < 0.5 ? 1 : -1, lat: (hash(id * 19) - 0.5) * 1.2, mode: idle ? 'idle' : 'walk', sp: L.sp, L: L, t: 0, ph: hash(id * 23) * 6, yaw: 0, x: 0, z: 0 }; }

  // ---------------- population ----------------
  var hashGrid = {};
  PED.near = function (x, z, r, f) { var x0 = Math.floor((x - r) / 4), x1 = Math.floor((x + r) / 4), z0 = Math.floor((z - r) / 4), z1 = Math.floor((z + r) / 4); for (var i = x0; i <= x1; i++) for (var j = z0; j <= z1; j++) { var L = hashGrid[i + ',' + j]; if (L) for (var k = 0; k < L.length; k++) f(L[k]); } };
  function want(sp, P) {
    var ids = {}, list = [], es = NET().near(sp.x, sp.z, P.radius);
    es.forEach(function (e) {
      if (!pedOK(e) || Math.hypot(e.mx - sp.x, e.mz - sp.z) > P.radius) return;
      var n = Math.min(31, Math.floor(e.len / P.spacing) + (hash(e.id) < (e.len / P.spacing) % 1 ? 1 : 0));
      for (var side = 0; side < 2; side++) for (var k = 0; k < n; k++) { var id = e.id * 64 + side * 32 + k; ids[id] = 1; list.push({ id: id, e: e, side: side ? 1 : -1, s: (k + 0.5) / n * e.len }); }
    });
    // people standing around the plazas and outside landmarks
    (N.geo.plazas || []).forEach(function (pl, pi) {
      var mx = (pl.a[0] + pl.b[0]) / 2, mz = (pl.a[1] + pl.b[1]) / 2; if (Math.hypot(mx - sp.x, mz - sp.z) > P.radius + 200) return;
      var len = Math.hypot(pl.b[0] - pl.a[0], pl.b[1] - pl.a[1]), n = Math.min(30, Math.round(len * (pl.w || 18) / 260 * (PC.DENSITY == null ? 1 : PC.DENSITY)));
      for (var k = 0; k < n; k++) { var id = 9e6 + pi * 100 + k, t = hash(id), x = pl.a[0] + (pl.b[0] - pl.a[0]) * t, z = pl.a[1] + (pl.b[1] - pl.a[1]) * t, ux = (pl.b[0] - pl.a[0]) / len, uz = (pl.b[1] - pl.a[1]) / len, l = (hash(id + 1) - 0.5) * (pl.w || 18) * 0.8; x -= uz * l; z += ux * l; if (Math.hypot(x - sp.x, z - sp.z) > P.radius) continue; ids[id] = 1; list.push({ id: id, idle: true, x: x, z: z }); }
    });
    var L = N.geo.landmarks || {}; Object.keys(L).forEach(function (name, li) {
      var lm = L[name]; if (Math.hypot(lm.x - sp.x, lm.z - sp.z) > P.radius + 60) return;
      var best = null, bd = 1e9; NET().near(lm.x, lm.z, 120).forEach(function (e) { if (!pedOK(e)) return; var t = Math.max(0, Math.min(e.len, (lm.x - e.ax) * e.ux + (lm.z - e.az) * e.uz)), x = e.ax + e.ux * t, z = e.az + e.uz * t, d = Math.hypot(x - lm.x, z - lm.z); if (d < bd) { bd = d; best = { e: e, s: t, side: ((lm.x - x) * -e.uz + (lm.z - z) * e.ux) > 0 ? 1 : -1 }; } });
      if (!best) return; for (var k = 0; k < 4; k++) { var id = 9.5e6 + li * 10 + k; ids[id] = 1; list.push({ id: id, e: best.e, side: best.side, s: Math.max(1, Math.min(best.e.len - 1, best.s + (k - 1.5) * 2.5)), idle: true, stand: true }); }
    });
    return { ids: ids, list: list };
  }
  PED.populate = function (sp, P) {
    var W = want(sp, P), have = {};
    PED.list = PED.list.filter(function (p) {
      var keep = Math.hypot(p.x - sp.x, p.z - sp.z) < P.radius + 25 || W.ids[p.id];
      if (!keep) { PED.store.set(p.id, p); if (PED.store.size > 3000) PED.store.delete(PED.store.keys().next().value); return false; }
      have[p.id] = 1; return true;
    });
    // people you met before come back first, then new ones fill the rest
    var fresh = W.list.filter(function (w) { return !PED.store.has(w.id); }); fresh.sort(function (a, b) { return hash(a.id * 41) - hash(b.id * 41); });
    var order = W.list.filter(function (w) { return PED.store.has(w.id); }).concat(fresh);
    for (var i = 0; i < order.length && PED.list.length < P.cap; i++) {
      var w = order[i]; if (have[w.id]) continue; have[w.id] = 1;
      var p = PED.store.get(w.id);
      if (p) { PED.store.delete(w.id); if (Math.hypot(p.x - sp.x, p.z - sp.z) > P.radius + 25) continue; }
      else if (w.idle && !w.e) { p = make(w.id, null, 1, 0, true); p.x = w.x; p.z = w.z; p.yaw = hash(w.id * 29) * 6.28; }
      else { p = make(w.id, w.e, w.side, w.s, !!w.idle); var q = onWalk(p); p.x = q.x; p.z = q.z; p.yaw = Math.atan2(w.e.ux * p.dir, w.e.uz * p.dir); if (w.stand) p.yaw = Math.atan2(-w.e.uz * -w.side, w.e.ux * -w.side); }
      PED.list.push(p);
    }
  };
  // ---------------- behaviour ----------------
  function atCorner(p) {
    var e = p.e, node = p.dir > 0 ? e.b : e.a, opts = NET().adj[node].filter(function (o) { return o.e !== e && pedOK(o.e); });
    if (!opts.length) { p.dir = -p.dir; return; }
    var o = opts[(hash(p.id * 31 + (p.legs = (p.legs || 0) + 1)) * opts.length) | 0], here = { x: p.x, z: p.z };
    var a = entry(o.e, node, 1), b = entry(o.e, node, -1), da = Math.hypot(a.x - here.x, a.z - here.z), db = Math.hypot(b.x - here.x, b.z - here.z);
    var pick = da < db ? a : b, side = da < db ? 1 : -1, far = da < db ? b : a;
    if (hash(p.id * 37 + p.legs) < 0.3) { pick = far; side = -side; } // cross over
    var d = Math.hypot(pick.x - here.x, pick.z - here.z);
    p.next = { e: o.e, side: side, s: pick.s, dir: pick.dir, node: node };
    if (d < 4) { finish(p); return; }
    p.cross = { x0: here.x, z0: here.z, x1: pick.x, z1: pick.z, len: d, t: 0, ns: Math.abs(pick.z - here.z) > Math.abs(pick.x - here.x) };
    p.mode = 'wait';
  }
  function finish(p) { var n = p.next; p.e = n.e; p.side = n.side; p.s = n.s; p.dir = n.dir; p.next = null; p.cross = null; p.mode = 'walk'; }
  function carsNear(x, z, r) { var hit = false; if (N.TR) N.TR.cars.forEach(function (c) { if (c.p && Math.abs(c.p.x - x) < r && Math.abs(c.p.z - z) < r && c.v > 1) hit = true; }); return hit; }
  PED.frame = function (dt, sp, me) {
    if (!NET() || !NET().built) return; var P = PED.preset();
    PED._acc = (PED._acc || 0) + dt; if (PED._acc > 0.5 || !PED.list.length) { PED._acc = 0; PED.populate(sp, P); }
    // the player's speed, for running from cars
    var mv = 0; if (me && PED._last) mv = Math.hypot(me.x - PED._last.x, me.z - PED._last.z) / Math.max(0.016, dt); PED._last = me ? { x: me.x, z: me.z } : null;
    hashGrid = {}; PED.list.forEach(function (p) { var k = Math.floor(p.x / 4) + ',' + Math.floor(p.z / 4); (hashGrid[k] = hashGrid[k] || []).push(p); });
    PED.list.forEach(function (p) {
      p.t += dt;
      // the player
      if (me && p.mode !== 'down') {
        var rx = p.x - me.x, rz = p.z - me.z, d = Math.hypot(rx, rz);
        if (me.car && mv > 4 && d < 1.6) { p.mode = 'down'; p.t = 0; p.cross = null; p.next = null; N.PED.knocked = (N.PED.knocked || 0) + 1; }
        else if (me.car && mv > 3 && d < 10) { p.flee = 1.5; p.fx = rx / (d || 1); p.fz = rz / (d || 1); }
        else if (!me.car && d < 1.2 && p.mode !== 'cross') p.lat += 0.03 * (p.lat > 0 ? 1 : -1);
      }
      if (p.mode === 'down') { if (p.t > 5) { p.mode = p.e ? 'walk' : 'idle'; p.t = 0; } return; }
      if (p.flee > 0) { p.flee -= dt; p.x += p.fx * 3.2 * dt; p.z += p.fz * 3.2 * dt; p.yaw = Math.atan2(p.fx, p.fz); if (p.flee <= 0 && p.e && p.mode === 'walk') { p.s = Math.max(0, Math.min(p.e.len, (p.x - p.e.ax) * p.e.ux + (p.z - p.e.az) * p.e.uz)); } return; }
      if (p.mode === 'idle') { if (hash(p.id + Math.floor(p.t / 6)) < 0.004) p.yaw += 0.6; p.walk = 0; return; }
      if (p.mode === 'wait') {
        p.walk = 0; var c = p.cross, node = p.next.node, go = NET().sig[node] ? NET().green(node, c.ns, 5) : !carsNear((c.x0 + c.x1) / 2, (c.z0 + c.z1) / 2, 14);
        p.yaw = Math.atan2(c.x1 - c.x0, c.z1 - c.z0); if (go) p.mode = 'cross'; return;
      }
      if (p.mode === 'cross') {
        var cr = p.cross; cr.t += p.sp * 1.15 * dt / cr.len; p.walk = 1;
        p.x = cr.x0 + (cr.x1 - cr.x0) * Math.min(1, cr.t); p.z = cr.z0 + (cr.z1 - cr.z0) * Math.min(1, cr.t); p.yaw = Math.atan2(cr.x1 - cr.x0, cr.z1 - cr.z0);
        if (cr.t >= 1) finish(p); return;
      }
      // walking: slow behind someone, keep right when meeting someone
      var v = p.sp, e = p.e, hx = e.ux * p.dir, hz = e.uz * p.dir;
      PED.near(p.x, p.z, 1.6, function (q) { if (q === p) return; var rx = q.x - p.x, rz = q.z - p.z, al = rx * hx + rz * hz, lat = Math.abs(rx * hz - rz * hx); if (al > 0 && al < 1.4 && lat < 0.7) { if (q.mode === 'walk' && q.e === e && q.dir === p.dir) v = Math.min(v, q.sp * 0.95); else p.lat += 0.9 * dt * p.dir * p.side; } });
      p.lat = Math.max(-1.3, Math.min(1.3, p.lat * (1 - 0.1 * dt)));
      p.s += v * p.dir * dt; p.walk = v;
      var nodeIn = p.dir > 0 ? e.b : e.a, lim = inset(nodeIn);
      if ((p.dir > 0 && p.s > e.len - lim) || (p.dir < 0 && p.s < lim)) atCorner(p);
      if (p.mode === 'walk') { var q2 = onWalk(p); p.x = q2.x; p.z = q2.z; p.yaw = Math.atan2(hx, hz); }
    });
    PED.render();
  };
  // ---------------- drawing ----------------
  function figGeo() {
    var B = new N.GB(), H = new N.GB(), L = new N.GB(), W = [1, 1, 1], box = N.VEH.boxG;
    box(B, 0, 1.17, 0, 0.19, 0.31, 0.12, W); box(B, 0.25, 1.12, 0, 0.055, 0.29, 0.06, W); box(B, -0.25, 1.12, 0, 0.055, 0.29, 0.06, W);
    box(B, 0.25, 0.8, 0, 0.045, 0.05, 0.045, [0.9, 0.72, 0.6]); box(B, -0.25, 0.8, 0, 0.045, 0.05, 0.045, [0.9, 0.72, 0.6]);
    box(H, 0, 1.6, 0, 0.1, 0.12, 0.11, W); box(H, 0, 1.72, -0.01, 0.105, 0.035, 0.115, [0.12, 0.1, 0.09]); box(H, 0, 1.48, 0, 0.05, 0.03, 0.05, W);
    box(L, 0, -0.42, 0, 0.075, 0.42, 0.08, W); box(L, 0, -0.84, 0.04, 0.075, 0.03, 0.12, [0.25, 0.25, 0.27]);
    return { body: B.geometry(), head: H.geometry(), leg: L.geometry() };
  }
  PED.render = function () {
    var T = N.T(); if (!T || !N.root) return; var cap = 240;
    if (!PED.meshes) {
      var g = PED.geo = PED.geo || figGeo(); PED.meshes = { body: new T.InstancedMesh(g.body, N.mats.plain, cap), head: new T.InstancedMesh(g.head, N.mats.plain, cap), l: new T.InstancedMesh(g.leg, N.mats.plain, cap), r: new T.InstancedMesh(g.leg, N.mats.plain, cap) };
      Object.keys(PED.meshes).forEach(function (k) { var m = PED.meshes[k]; m.count = 0; m.frustumCulled = false; N.root.add(m); });
      PED._m = new T.Matrix4(); PED._b = new T.Matrix4(); PED._l = new T.Matrix4(); PED._q = new T.Quaternion(); PED._q2 = new T.Quaternion(); PED._v = new T.Vector3(); PED._s = new T.Vector3(1, 1, 1); PED._y = new T.Vector3(0, 1, 0); PED._x = new T.Vector3(1, 0, 0); PED._c = T.Color ? new T.Color() : null; PED._o = new T.Vector3();
    }
    var M = PED.meshes; if (M.body.parent !== N.root) Object.keys(M).forEach(function (k) { N.root.add(M[k]); });
    var i = 0, y0 = N.X.ground + 0.15;
    PED.list.forEach(function (p) {
      if (i >= cap) return; var down = p.mode === 'down', h = p.L.h;
      PED._q.setFromAxisAngle(PED._y, p.yaw); if (down) { PED._q2.setFromAxisAngle(PED._x, -Math.PI / 2); PED._q.multiply(PED._q2); }
      PED._s.set(h, h, h); PED._v.set(p.x, y0 + (down ? 0.12 : 0), p.z); PED._b.compose(PED._v, PED._q, PED._s);
      M.body.setMatrixAt(i, PED._b); M.head.setMatrixAt(i, PED._b);
      var sw = p.walk ? Math.sin(p.t * p.sp * 5.2 + p.ph) * 0.45 : 0;
      [[M.l, 0.1, sw], [M.r, -0.1, -sw]].forEach(function (a) { PED._q2.setFromAxisAngle(PED._x, a[2]); PED._o.set(a[1], 0.85, 0); PED._l.compose(PED._o, PED._q2, PED._s.set(1, 1, 1)); PED._m.multiplyMatrices(PED._b, PED._l); a[0].setMatrixAt(i, PED._m); });
      if (PED._c && M.body.setColorAt) { var c = N.VEH.hexRGB(p.L.coat), s = N.VEH.hexRGB(p.L.skin), l = N.VEH.hexRGB(p.L.legs); PED._c.setRGB(c[0], c[1], c[2]); M.body.setColorAt(i, PED._c); PED._c.setRGB(s[0], s[1], s[2]); M.head.setColorAt(i, PED._c); PED._c.setRGB(l[0], l[1], l[2]); M.l.setColorAt(i, PED._c); M.r.setColorAt(i, PED._c); }
      i++;
    });
    Object.keys(M).forEach(function (k) { M[k].count = i; M[k].instanceMatrix.needsUpdate = true; if (M[k].instanceColor) M[k].instanceColor.needsUpdate = true; });
  };
  PED.clear = function () { PED.list.forEach(function (p) { PED.store.set(p.id, p); }); PED.list = []; if (PED.meshes) Object.keys(PED.meshes).forEach(function (k) { PED.meshes[k].count = 0; }); };
  PED.dispose = function () { PED.clear(); if (PED.meshes) Object.keys(PED.meshes).forEach(function (k) { var m = PED.meshes[k]; if (m.parent) m.parent.remove(m); if (m.dispose) m.dispose(); }); PED.meshes = null; };
})();
