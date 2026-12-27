/* Realism Roleplay: New York City region, world building + streaming (v8.1: invisible collision/depth copy only; the real city draws New York).
 * Global (built once): land, water, sidewalks/blocks, parks, Central Park, piers, ground + sea-floor colliders.
 * Streamed per 250 m chunk: full building geometry, road markings, street trees, building colliders.
 * Far skyline: buildings >= TALL_LOD_MIN_HEIGHT as simple extrusions out to the far radius.
 */
(function () {
  'use strict';
  var N = window.RRNYC; if (!N || N.S) return;
  var S = N.S = { chunks: {}, built: 0, globalDone: false, stats: {} };
  var CFG = N.cfg, C = CFG.CHUNK || 250;
  function key(ix, iz) { return ix + ',' + iz; }
  function cell(x) { return Math.floor(x / C); }
  function ch(ix, iz) { var k = key(ix, iz); return S.chunks[k] || (S.chunks[k] = { k: k, ix: ix, iz: iz, b: [], t: [], r: [], cx: (ix + 0.5) * C, cz: (iz + 0.5) * C }); }
  function now() { return performance.now(); }

  // ---------------- index ----------------
  S.index = function () {
    if (S.keys) return;
    N.buildings.forEach(function (b, i) { ch(cell(b.cx), cell(b.cz)).b.push(i); });
    var T = N.trees; for (var i = 0; i < T.length; i += 2) ch(cell(T[i]), cell(T[i + 1])).t.push(i);
    N.geo.roads.forEach(function (r, i) { var p = r[4]; if (!p || p.length < 4) return; var m = Math.floor(p.length / 4) * 2; ch(cell(p[m]), cell(p[m + 1])).r.push(i); });
    S.keys = Object.keys(S.chunks);
    N.say('chunks: ' + S.keys.length);
  };
  S.preset = function () {
    var q = (window.RRNYC_STORE && window.RRNYC_STORE.quality) || CFG.QUALITY || 'auto';
    if (q === 'auto') { var mem = navigator.deviceMemory || 4, saver = false; try { saver = JSON.parse(localStorage.getItem('rrUltimate') || '{}').rrMemSaver === true; } catch (e) {} q = (saver || mem <= 4) ? 'low' : (mem >= 8 ? 'high' : 'medium'); }
    var p = (CFG.PRESETS || {})[q] || { near: 450, far: 2000, trees: 250, colliders: 150, chunkBudgetMs: 5 };
    p.name = q;
    // v9.3: nothing streams past the cull distance (fog end, 400 m max)
    var d = window.__RR_DIST; if (d) { var c = Math.max(100, Math.min(400, +d.cull || 400)), o = Math.max(50, Math.min(c, +d.objects || c)); p = Object.assign({}, p, { near: Math.min(p.near || 450, o), far: Math.min(p.far || 2000, c + 60), trees: Math.min(p.trees || 250, o), colliders: Math.min(p.colliders || 150, o) }); }
    return p;
  };

  // ---------------- buildings ----------------
  function hash(i) { var x = Math.sin(i * 12.9898) * 43758.5453; return x - Math.floor(x); }
  function facadeColor(b, i) {
    var r = hash(i), c;
    if (b.h >= 120) c = r < 0.5 ? [0.56, 0.63, 0.71] : [0.64, 0.68, 0.72];
    else if (b.year >= 1960 && b.h >= 40) c = r < 0.5 ? [0.66, 0.67, 0.68] : [0.58, 0.62, 0.66];
    else if (b.year && b.year < 1940 && b.h < 30) c = r < 0.33 ? [0.55, 0.38, 0.30] : r < 0.66 ? [0.63, 0.47, 0.36] : [0.71, 0.63, 0.53];
    else c = r < 0.5 ? [0.75, 0.71, 0.64] : [0.68, 0.62, 0.55];
    var v = 0.92 + hash(i + 7) * 0.16; return [c[0] * v, c[1] * v, c[2] * v];
  }
  function ringArea(f) { var a = 0; for (var i = 0, n = f.length; i < n; i += 2) { var j = (i + 2) % n; a += f[i] * f[j + 1] - f[j] * f[i + 1]; } return a / 2; }
  // extrude one building into gb. simple = outer ring of the first polygon only (far skyline)
  function extrude(gb, b, i, g, simple) {
    var h = Math.max(3, b.h), y0 = g - 0.3, y1 = g + h, col = facadeColor(b, i), roof = [col[0] * 0.62, col[1] * 0.62, col[2] * 0.64];
    var polys = simple ? [b.polys[0].slice(0, 1)] : b.polys;
    polys.forEach(function (rings) {
      rings.forEach(function (ring, ri) {
        var n = ring.length / 2; if (n < 3) return;
        var ccw = ringArea(ring) > 0, flip = (ccw !== (ri > 0)), u = 0;
        for (var k = 0; k < n; k++) {
          var j = (k + 1) % n, ax = ring[k * 2], az = ring[k * 2 + 1], bx = ring[j * 2], bz = ring[j * 2 + 1], L = Math.hypot(bx - ax, bz - az);
          if (L < 0.05) continue;
          var nx = flip ? (bz - az) / L : -(bz - az) / L, nz = flip ? -(bx - ax) / L : (bx - ax) / L;
          var sh = 0.8 + 0.2 * (nx * 0.6 - nz * 0.8), r = col[0] * sh, gg = col[1] * sh, bb = col[2] * sh;
          var u0 = u / 4, u1 = (u + L) / 4, v1 = h / 3.5, s = gb.p.length / 3; u += L;
          gb.v(ax, y0, az, r, gg, bb, u0, 0); gb.v(bx, y0, bz, r, gg, bb, u1, 0); gb.v(bx, y1, bz, r, gg, bb, u1, v1); gb.v(ax, y1, az, r, gg, bb, u0, v1);
          if (flip) { gb.tri(s, s + 2, s + 1); gb.tri(s, s + 3, s + 2); } else { gb.tri(s, s + 1, s + 2); gb.tri(s, s + 2, s + 3); }
        }
      });
      N.addFlat(gb, rings[0], simple ? [] : rings.slice(1), y1, roof);
    });
  }
  S.extrude = extrude;

  // ---------------- road markings ----------------
  function offsetLine(p, off) {
    var o = [];
    for (var i = 0; i < p.length; i += 2) {
      var a = Math.max(0, i - 2), b = Math.min(p.length - 2, i + 2), dx = p[b] - p[a], dz = p[b + 1] - p[a + 1], L = Math.hypot(dx, dz) || 1;
      o.push(p[i] - dz / L * off, p[i + 1] + dx / L * off);
    }
    return o;
  }
  var YEL = [0.86, 0.68, 0.12], WHT = [0.86, 0.86, 0.82];
  function markings(gb, r, g) {
    var w = r[1], kind = r[2], lanes = Math.max(1, r[3] | 0), p = r[4], y = g + 0.035;
    if (!p || p.length < 4 || kind === 'NV') return;
    if (kind === 'TW') {
      N.addStrip(gb, offsetLine(p, 0.13), 0.11, y, YEL); N.addStrip(gb, offsetLine(p, -0.13), 0.11, y, YEL);
      var each = Math.max(1, Math.floor(lanes / 2)); if (each > 1) for (var k = 1; k < each; k++) { var o = (w / 2) * k / each; N.addStrip(gb, offsetLine(p, o), 0.12, y, WHT, 3, 9); N.addStrip(gb, offsetLine(p, -o), 0.12, y, WHT, 3, 9); }
    } else if (lanes > 1) {
      for (var j = 1; j < lanes; j++) N.addStrip(gb, offsetLine(p, -w / 2 + w * j / lanes), 0.12, y, WHT, 3, 9);
    }
  }

  // ---------------- trees (instanced, one draw per chunk) ----------------
  var treeGeo = null;
  function makeTreeGeo() {
    if (treeGeo) return treeGeo; var T = N.T(), gb = new N.GB();
    function add(geo, col, dy) {
      var g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position.array, base = gb.p.length / 3;
      for (var i = 0; i < p.length; i += 3) { var s = 0.85 + 0.15 * Math.sin(i); gb.v(p[i], p[i + 1] + dy, p[i + 2], col[0] * s, col[1] * s, col[2] * s); }
      for (var j = 0; j < p.length / 3; j++) gb.i.push(base + j); geo.dispose(); if (g !== geo) g.dispose();
    }
    add(new T.CylinderGeometry(0.16, 0.24, 3.2, 5), [0.34, 0.25, 0.17], 1.6);
    add(new T.IcosahedronGeometry(2.4, 0), [0.25, 0.42, 0.2], 4.9);
    treeGeo = gb.geometry(); return treeGeo;
  }
  function buildTrees(c, g) {
    if (!c.t.length) return null; var T = N.T(), m = new T.InstancedMesh(makeTreeGeo(), N.mats.plain, c.t.length), M = new T.Matrix4(), Q = new T.Quaternion(), V = new T.Vector3(), Sc = new T.Vector3(), Y = new T.Vector3(0, 1, 0);
    for (var i = 0; i < c.t.length; i++) {
      var j = c.t[i], x = N.trees[j], z = N.trees[j + 1], s = 0.8 + hash(j) * 0.5;
      V.set(x, g, z); Q.setFromAxisAngle(Y, hash(j + 3) * 6.28); Sc.set(s, s, s); M.compose(V, Q, Sc); m.setMatrixAt(i, M);
    }
    m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere && m.computeBoundingSphere(); m.name = 'nyc-trees-' + c.k; return m;
  }

  // ---------------- chunk build / free ----------------
  function buildDetail(c) {
    var g = N.X.ground, gb = new N.GB();
    c.b.forEach(function (i) { extrude(gb, N.buildings[i], i, g, false); });
    var T = N.T(), grp = new T.Group(); grp.name = 'nyc-chunk-' + c.k;
    if (!gb.empty()) { var mb = new T.Mesh(gb.geometry(), N.mats.facade); grp.add(mb); c.bp = new Float32Array(gb.p); c.bi = new Uint32Array(gb.i); }
    grp.matrixAutoUpdate = false; grp.children.forEach(function (o) { o.matrixAutoUpdate = false; });
    N.root.add(grp); grp.updateMatrixWorld(true); c.detail = grp;
  }
  function buildTall(c) {
    var g = N.X.ground, gb = new N.GB(), min = CFG.TALL_LOD_MIN_HEIGHT || 45;
    c.b.forEach(function (i) { var b = N.buildings[i]; if (b.h >= min) extrude(gb, b, i, g, true); });
    if (gb.empty()) { c.tall = 'none'; return; }
    var T = N.T(), m = new T.Mesh(gb.geometry(), N.mats.facade); m.name = 'nyc-tall-' + c.k; m.matrixAutoUpdate = false;
    N.root.add(m); m.updateMatrixWorld(true); c.tall = m;
  }
  function disposeObj(o) { if (!o || o === 'none') return; if (o.parent) o.parent.remove(o); o.traverse(function (x) { if (x.geometry && x.geometry !== treeGeo) x.geometry.dispose(); if (x.isInstancedMesh && x.dispose) x.dispose(); }); }
  function buildCollider(c) {
    if (!c.bp || c.col) return;
    var w = new Float32Array(c.bp.length);
    for (var i = 0; i < c.bp.length; i += 3) { var e = N.s2e(c.bp[i], c.bp[i + 2]); w[i] = e.x; w[i + 1] = c.bp[i + 1]; w[i + 2] = e.z; }
    c.col = N.addStatic(w, c.bi, 'buildings ' + c.k);
  }

  // ---------------- global ground ----------------
  S.buildGlobal = function () {
    if (S.globalDone) return; var T = N.T(), G = N.geo, g = N.X.ground, cut = G.frame.cutZ || -7090;
    var land = new N.GB(), det = new N.GB(), ASPH = [0.27, 0.27, 0.28], SIDE = [0.58, 0.57, 0.54], PARK = [0.30, 0.46, 0.25], LAWN = [0.36, 0.52, 0.29], WATER = [0.18, 0.31, 0.38], PIER = [0.45, 0.43, 0.40];
    var lands = [N.clipZ(G.manhattan, cut)];
    Object.keys(G.islands || {}).forEach(function (k) { var v = G.islands[k]; (Array.isArray(v[0]) ? v : [v]).forEach(function (r) { lands.push(N.clipZ(r, cut)); }); });
    ['brooklyn', 'queens', 'bronx'].forEach(function (k) { var v = G.boroughs && G.boroughs[k]; if (!v) return; (Array.isArray(v[0]) ? v : [v]).forEach(function (r) { lands.push(N.clipZ(r, cut)); }); });
    lands = lands.filter(function (r) { return r.length >= 6; });
    lands.forEach(function (r) { N.addFlat(land, r, [], g, ASPH); });
    (G.piers || []).forEach(function (p) { if (p.ring) N.addFlat(land, p.ring, [], g + 0.05, PIER); });
    // blocks = the sidewalk/curb islands between the streets
    G.blocks.forEach(function (r) { N.addFlat(det, r, [], g + 0.15, SIDE); });
    (G.parks || []).forEach(function (p) { (p[2] || []).forEach(function (r) { N.addFlat(det, r, [], g + 0.17, PARK); }); });
    var cp = G.centralPark;
    if (cp) {
      if (cp.outline) N.addFlat(det, cp.outline, [], g + 0.18, LAWN);
      (cp.lawns || []).forEach(function (l) { if (l.ring) N.addFlat(det, l.ring, [], g + 0.19, [0.40, 0.58, 0.31]); });
      (cp.drives || []).forEach(function (d) { var p = d.line || d.pts || d.ring; if (p) N.addStrip(det, p, d.w || 7, g + 0.2, ASPH); });
      (cp.paths || []).forEach(function (d) { var p = d.line || d.pts || d.ring || (Array.isArray(d) ? d : null); if (p) N.addStrip(det, p, (d && d.w) || 2.5, g + 0.2, [0.62, 0.58, 0.50]); });
      (cp.water || []).forEach(function (wt) { if (wt.ring) N.addFlat(det, wt.ring, [], g + 0.21, WATER); });
    }
    (G.plazas || []).forEach(function (pl) { if (pl.a && pl.b) N.addStrip(det, [pl.a[0], pl.a[1], pl.b[0], pl.b[1]], pl.w || 18, g + 0.16, [0.52, 0.50, 0.48]); });
    var lm = new T.Mesh(land.geometry(), N.mats.plain); lm.name = 'nyc-land';
    var dm = new T.Mesh(det.geometry(), N.mats.plain); dm.name = 'nyc-blocks-parks';
    // water: the bays and rivers around the city, from the northern cut southwards
    var wl = (CFG.WATER_LEVEL || 0) - 0.08, wgb = new N.GB(), x0 = -9000, x1 = 9000, z0 = cut, z1 = 12000;
    var a = wgb.v(x0, wl, z0, 1, 1, 1), b = wgb.v(x1, wl, z0, 1, 1, 1), c = wgb.v(x1, wl, z1, 1, 1, 1), d = wgb.v(x0, wl, z1, 1, 1, 1); wgb.tri(a, c, b); wgb.tri(a, d, c);
    var wm = new T.Mesh(wgb.geometry(), N.mats.water); wm.name = 'nyc-water'; wm.renderOrder = -1;
    [lm, dm, wm].forEach(function (m) { m.matrixAutoUpdate = false; N.root.add(m); m.updateMatrixWorld(true); });
    S.globalMeshes = [lm, dm, wm];
    // colliders: the land surface, and a sea floor so nobody falls out of the world in the rivers
    S.groundCol = N.addStatic(land.worldVerts(), land.i, 'land');
    var sf = new N.GB(), fy = CFG.SEA_FLOOR == null ? -8 : CFG.SEA_FLOOR;
    a = sf.v(x0, fy, z0, 0, 0, 0); b = sf.v(x1, fy, z0, 0, 0, 0); c = sf.v(x1, fy, z1, 0, 0, 0); d = sf.v(x0, fy, z1, 0, 0, 0); sf.tri(a, c, b); sf.tri(a, d, c);
    S.floorCol = N.addStatic(sf.worldVerts(), sf.i, 'sea floor');
    S.lands = lands; S.globalDone = !!(S.groundCol);
    N.say('ground: ' + (land.i.length / 3) + ' land tris, ' + (det.i.length / 3) + ' block/park tris, collider ' + (S.groundCol ? 'ok' : 'FAILED'));
  };
  // is a source-frame point on land (for spawning, rescue, map)?
  S.onLand = function (x, z) {
    var L = S.lands || []; for (var k = 0; k < L.length; k++) { var r = L[k], ins = false; for (var i = 0, j = r.length - 2; i < r.length; j = i, i += 2) { if ((r[i + 1] > z) !== (r[j + 1] > z) && x < (r[j] - r[i]) * (z - r[i + 1]) / (r[j + 1] - r[i + 1]) + r[i]) ins = !ins; } if (ins) return true; }
    return false;
  };

  // ---------------- streaming tick ----------------
  S.tick = function (sp) {
    if (!S.keys || !N.root) return; var P = S.preset(), t0 = now(), budget = P.chunkBudgetMs || 5, half = C * 0.7071;
    var cam = N.camera(), far = P.far; if (cam && cam.far) far = Math.min(far, cam.far * 0.98);
    var want = [];
    for (var i = 0; i < S.keys.length; i++) {
      var c = S.chunks[S.keys[i]], d = Math.max(0, Math.hypot(c.cx - sp.x, c.cz - sp.z) - half); c.d = d;
      var nd = d < P.near, td = d < far, tr = false, cl = d < P.colliders; // v8.1: no tree copies (the real city draws its own)
      // free what is out of range (15% hysteresis)
      if (c.detail && d > P.near * 1.15) { disposeObj(c.detail); c.detail = null; c.bp = c.bi = null; }
      if (c.trees && d > P.trees * 1.15) { disposeObj(c.trees); c.trees = null; }
      if (c.col && (d > P.colliders * 1.3 || N.slopCollision)) { N.removeStatic(c.col); c.col = null; } // v8.1.2: the real city's own collision replaces these boxes
      if (c.tall && c.tall !== 'none' && d > far * 1.1) { disposeObj(c.tall); c.tall = null; }
      if (c.tall && c.tall !== 'none') c.tall.visible = !c.detail;
      if ((nd && !c.detail) || (td && !c.tall && !nd) || (tr && !c.trees && c.t.length) || (cl && !c.col && c.b.length && !N.slopCollision)) want.push(c);
    }
    want.sort(function (a, b) { return a.d - b.d; });
    for (var k = 0; k < want.length && now() - t0 < budget; k++) {
      var w = want[k];
      try {
        if (w.d < P.near && !w.detail) { buildDetail(w); S.built++; if (w.tall && w.tall !== 'none') w.tall.visible = false; }
        else if (w.d < far && !w.tall && w.d >= P.near) buildTall(w);
        if (tr && w.d < P.trees && !w.trees && w.t.length) { w.trees = buildTrees(w, N.X.ground); if (w.trees) { N.root.add(w.trees); w.trees.matrixAutoUpdate = false; w.trees.updateMatrixWorld(true); } }
        if (w.d < P.colliders && !w.col && w.b.length) { if (!w.detail) buildDetail(w); if (!N.slopCollision) buildCollider(w); }
      } catch (e) { N.say('chunk ' + w.k + ': ' + e.message); w.tall = w.tall || 'none'; }
    }
    var st = S.stats; st.detail = st.tall = st.trees = st.cols = 0;
    S.keys.forEach(function (k2) { var c2 = S.chunks[k2]; if (c2.detail) st.detail++; if (c2.tall && c2.tall !== 'none' && c2.tall.visible) st.tall++; if (c2.trees) st.trees++; if (c2.col) st.cols++; });
    st.pending = want.length; st.preset = P.name;
  };
  // drop everything that streams (NYC turned off, or far away for a long time)
  S.unloadAll = function () {
    (S.keys || []).forEach(function (k) { var c = S.chunks[k]; disposeObj(c.detail); disposeObj(c.trees); disposeObj(c.tall); N.removeStatic(c.col); c.detail = c.trees = c.tall = c.col = null; c.bp = c.bi = null; });
  };
  S.dropGlobal = function () {
    (S.globalMeshes || []).forEach(disposeObj); S.globalMeshes = null; N.removeStatic(S.groundCol); N.removeStatic(S.floorCol); S.groundCol = S.floorCol = null; S.globalDone = false;
  };
})();
