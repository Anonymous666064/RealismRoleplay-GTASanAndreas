/* Realism Roleplay: New York City region, core (v7.8).
 * Coordinate transform, engine access, data loading/decoding, geometry + collider helpers.
 * Data and decoders adapted from mrdoob/slop-newyork (MIT, see THIRD-PARTY-NOTICES.txt):
 * building footprints = NYC Open Data (OTI Building Footprints), trees = NYC Parks Forestry Tree Points,
 * streets/blocks/parks = NYC DCP + CSCL (NYC Open Data), Central Park, piers, landmarks = (c) OpenStreetMap
 * contributors (ODbL).
 */
(function () {
  'use strict';
  if (window.RRNYC) return;
  var N = window.RRNYC = { version: '8.0', ready: false, loaded: false, log: [] };
  var CFG = N.cfg = window.RRNYC_CONFIG || {};
  var BASE = (function () {
    var s = document.currentScript && document.currentScript.src;
    return s ? s.replace(/[^\/]*$/, '') : './realism/worlds/new-york/';
  })();
  N.base = BASE;
  N.say = function (m) { N.log.push(m); if (N.log.length > 60) N.log.shift(); if (CFG.DEBUG) try { console.log('[NYC] ' + m); } catch (e) {} };

  // ---------------- engine access ----------------
  N.RR = function () { return window.__RR || null; };
  N.T = function () { var r = N.RR(); return (r && r.THREE) || window.THREE || null; };
  N.sim = function () { var r = N.RR(); try { return r && r.sim; } catch (e) { return null; } };
  N.scene = function () {
    var r = N.RR(); try { if (r && r.render && r.render.scene) return r.render.scene; } catch (e) {}
    try { return window.__WG_API && window.__WG_API.scene; } catch (e) { return null; }
  };
  N.camera = function () {
    var r = N.RR(); try { if (r && r.render && r.render.camera) return r.render.camera; } catch (e) {}
    try { return window.__WG_API && window.__WG_API.camera; } catch (e) { return null; }
  };
  N.rapier = function () { var g = window.__game; return (g && g.RAPIER) || window.__RR_RAPIER || null; };
  N.world = function () { var s = N.sim(); return s && s.world; };
  N.online = function () { try { return !!(window.__RR_ONLINE && window.__RR_ONLINE.live()); } catch (e) { return false; } };
  N.vehicle = function () { var r = N.RR(); try { return r && r.currentVehicle ? r.currentVehicle() : null; } catch (e) { return null; } };
  N.vbody = function (v) { v = v || N.vehicle(); if (!v) return null; var b = (v.car && v.car.body) || v.body || (v.car && v.car.car && v.car.car.body) || null; return b && b.translation ? b : null; };
  // engine position of whatever the player controls
  N.pos = function () {
    var b = N.vbody(); if (b) { var t = b.translation(); return { x: t.x, y: t.y, z: t.z, car: true }; }
    var s = N.sim(), p = s && s.player; if (p && p.position) return { x: p.position.x, y: p.position.y, z: p.position.z, car: false };
    return null;
  };
  N.heading = function () { // engine yaw of the player, radians (for map arrows)
    try { var c = N.camera(); if (c) { var d = new (N.T().Vector3)(); c.getWorldDirection(d); return Math.atan2(d.x, -d.z); } } catch (e) {}
    return 0;
  };

  // ---------------- coordinate transform ----------------
  // source frame (s): metres, x = grid east, z = grid south. Engine frame (e): x = GTA x, y = up, z = -GTA y.
  // GTA heading h (compass, clockwise from north). Source "uptown" (-z) is turned to point at heading h.
  var X = N.X = {};
  N.setupTransform = function () {
    var o = CFG.NYC_WORLD_ORIGIN || { x: 451.34, y: -2969.32, z: -1.95, heading: 14 };
    var pv = CFG.SOURCE_PIVOT || { x: -859.7, z: -7090 };
    var th = (o.heading || 0) * Math.PI / 180 * (CFG.HEADING_CLOCKWISE === false ? -1 : 1);
    X.c = Math.cos(th); X.s = Math.sin(th); X.theta = th;
    X.ax = o.x; X.az = -o.y; X.px = pv.x; X.pz = pv.z;
    X.ground = (o.z || 0) + (CFG.STREET_LIFT == null ? 4 : CFG.STREET_LIFT);
    X.origin = o;
  };
  N.setupTransform();
  N.s2e = function (sx, sz) { var dx = sx - X.px, dz = sz - X.pz; return { x: X.ax + dx * X.c - dz * X.s, z: X.az + dx * X.s + dz * X.c }; };
  N.e2s = function (ex, ez) { var dx = ex - X.ax, dz = ez - X.az; return { x: X.px + dx * X.c + dz * X.s, z: X.pz - dx * X.s + dz * X.c }; };
  N.gta2e = function (g) { return { x: g.x, y: g.z, z: -g.y }; };
  N.e2gta = function (e) { return { x: e.x, y: -e.z, z: e.y }; };
  // the Three.js group every NYC mesh hangs from: rotate by -theta about y, then move the pivot onto the anchor
  N.root = null;
  N.makeRoot = function () {
    var T = N.T(), sc = N.scene(); if (!T || !sc) return null;
    if (N.root && N.root.parent === sc) return N.root;
    var g = N.root || new T.Group(); g.name = 'RR_NYC';
    g.rotation.set(0, -X.theta, 0);
    var p0 = { x: X.px * X.c - X.pz * X.s, z: X.px * X.s + X.pz * X.c };
    g.position.set(X.ax - p0.x, 0, X.az - p0.z);
    g.matrixAutoUpdate = false; g.updateMatrix();
    sc.add(g); N.root = g; return g;
  };

  // ---------------- data ----------------
  function gunzipMaybe(buf) {
    var body = new Uint8Array(buf);
    if (!(body[0] === 0x1f && body[1] === 0x8b)) return Promise.resolve(body);
    if (typeof DecompressionStream === 'undefined') return Promise.reject(new Error('This browser cannot unpack the New York data (no DecompressionStream).'));
    return new Response(new Response(body).body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer().then(function (b) { return new Uint8Array(b); });
  }
  function get(name) { return fetch(BASE + 'data/' + name, { cache: 'force-cache' }).then(function (r) { if (!r.ok) throw new Error(name + ': HTTP ' + r.status); return r; }); }
  // building-geodata.bin.gz decoder, from slop-newyork js/building-geodata.js (MIT)
  function decodeBuildings(data) {
    if (data.length < 12) throw new Error('Invalid building data.');
    var h = new DataView(data.buffer, data.byteOffset, data.byteLength);
    var xStart = 12 + h.getUint32(4, true), zStart = xStart + h.getUint32(8, true);
    function stream(a, b) { var c = a; return { uint: function () { var v = 0, s = 0, by; do { by = data[c++]; v |= (by & 127) << s; s += 7; } while (by & 128); return v >>> 0; }, done: function () { return c === b; } }; }
    var m = stream(12, xStart), xs = stream(xStart, zStart), zs = stream(zStart, data.length);
    function delta(s) { var v = s.uint(); return (v >>> 1) ^ -(v & 1); }
    var count = m.uint(), out = new Array(count), x = 0, z = 0;
    for (var i = 0; i < count; i++) {
      var height = m.uint(), decade = m.uint(), polys = [], mnx = 1e9, mxx = -1e9, mnz = 1e9, mxz = -1e9;
      for (var np = m.uint(); np > 0; np--) {
        var rings = [];
        for (var nr = m.uint(); nr > 0; nr--) {
          var ring = [];
          for (var k = m.uint(); k > 0; k--) {
            x += delta(xs); z += delta(zs); var px = x * 0.5, pz = z * 0.5; ring.push(px, pz);
            if (px < mnx) mnx = px; if (px > mxx) mxx = px; if (pz < mnz) mnz = pz; if (pz > mxz) mxz = pz;
          }
          rings.push(ring);
        }
        polys.push(rings);
      }
      out[i] = { h: height, year: decade ? (decade + 159) * 10 : 0, polys: polys, cx: (mnx + mxx) / 2, cz: (mnz + mxz) / 2, r: Math.hypot(mxx - mnx, mxz - mnz) / 2 };
    }
    if (!m.done() || !xs.done() || !zs.done()) throw new Error('Invalid building data.');
    return out;
  }
  // tree-geodata.bin.gz decoder, from slop-newyork js/tree-geodata.js (MIT)
  function decodeTrees(data) {
    var h = new DataView(data.buffer, data.byteOffset, data.byteLength);
    var count = h.getUint32(4, true), zStart = 12 + h.getUint32(8, true);
    if (h.getUint32(0, true) !== 0x3154594e) throw new Error('Invalid tree data.');
    function stream(a) { var c = a; return function () { var v = 0, s = 0, by; do { by = data[c++]; v |= (by & 127) << s; s += 7; } while (by & 128); return (v >>> 1) ^ -(v & 1); }; }
    var xs = stream(12), zs = stream(zStart), out = new Float32Array(count * 2), x = 0, z = 0;
    for (var i = 0; i < out.length; i += 2) { x += xs(); z += zs(); out[i] = x * 0.5; out[i + 1] = z * 0.5; }
    return out;
  }
  N.decodeBuildings = decodeBuildings; N.decodeTrees = decodeTrees;
  N.load = function () {
    if (N._loading) return N._loading;
    N.say('loading data');
    N._loading = Promise.all([
      get('nyc-geo.json').then(function (r) { return r.json(); }),
      get('building-geodata.bin.gz').then(function (r) { return r.arrayBuffer(); }).then(gunzipMaybe).then(decodeBuildings),
      get('tree-geodata.bin.gz').then(function (r) { return r.arrayBuffer(); }).then(gunzipMaybe).then(decodeTrees)
    ]).then(function (a) {
      N.geo = a[0]; N.buildings = a[1]; N.trees = a[2]; N.loaded = true; N._bix = null;
      N.say('data: ' + N.buildings.length + ' buildings, ' + (N.trees.length / 2) + ' trees, ' + N.geo.roads.length + ' road segments');
      return N;
    });
    return N._loading;
  };

  // ---------------- geometry helpers ----------------
  N.ring2v = function (flat) { var T = N.T(), o = []; for (var i = 0; i + 1 < flat.length; i += 2) o.push(new T.Vector2(flat[i], flat[i + 1])); return o; };
  // triangulate a flat ring (+ holes); returns triangles as index triples into the concatenated point list
  N.triangulate = function (outer, holes) {
    var T = N.T(); var o = N.ring2v(outer), hs = (holes || []).map(N.ring2v);
    if (o.length > 2 && o[0].equals(o[o.length - 1])) o.pop();
    hs.forEach(function (h) { if (h.length > 2 && h[0].equals(h[h.length - 1])) h.pop(); });
    var tris = []; try { tris = T.ShapeUtils.triangulateShape(o, hs); } catch (e) { tris = []; }
    var pts = o.slice(); hs.forEach(function (h) { pts = pts.concat(h); });
    return { pts: pts, tris: tris };
  };
  N.isClockwise = function (flat) { var a = 0; for (var i = 0, n = flat.length; i < n; i += 2) { var j = (i + 2) % n; a += flat[i] * flat[j + 1] - flat[j] * flat[i + 1]; } return a < 0; };
  // keep only the part of a polygon on the city side of the northern cut (z >= zMin), Sutherland-Hodgman
  N.clipZ = function (flat, zMin) {
    var out = [], n = flat.length / 2; if (n < 3) return out;
    for (var i = 0; i < n; i++) {
      var ax = flat[i * 2], az = flat[i * 2 + 1], j = (i + 1) % n, bx = flat[j * 2], bz = flat[j * 2 + 1];
      var ain = az >= zMin, bin = bz >= zMin;
      if (ain) out.push(ax, az);
      if (ain !== bin) { var t = (zMin - az) / (bz - az); out.push(ax + (bx - ax) * t, zMin); }
    }
    return out.length >= 6 ? out : [];
  };
  // simple geometry builder (source coords, y up), colours 0..1
  function GB() { this.p = []; this.c = []; this.u = []; this.i = []; }
  GB.prototype.v = function (x, y, z, r, g, b, u, w) { this.p.push(x, y, z); this.c.push(r, g, b); this.u.push(u || 0, w || 0); return this.p.length / 3 - 1; };
  GB.prototype.tri = function (a, b, c) { this.i.push(a, b, c); };
  GB.prototype.quad = function (a, b, c, d) { this.i.push(a, b, c, a, c, d); };
  GB.prototype.empty = function () { return this.i.length === 0; };
  GB.prototype.geometry = function () {
    var T = N.T(), g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(this.c, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(this.u, 2));
    var n = this.p.length / 3; g.setIndex(n > 65535 ? new T.Uint32BufferAttribute(this.i, 1) : new T.Uint16BufferAttribute(this.i, 1));
    g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  };
  // positions converted to engine world space, for Rapier
  GB.prototype.worldVerts = function () {
    var out = new Float32Array(this.p.length);
    for (var i = 0; i < this.p.length; i += 3) { var e = N.s2e(this.p[i], this.p[i + 2]); out[i] = e.x; out[i + 1] = this.p[i + 1]; out[i + 2] = e.z; }
    return out;
  };
  N.GB = GB;
  // flat polygon (top only) at height y
  N.addFlat = function (gb, outer, holes, y, col) {
    var t = N.triangulate(outer, holes); if (!t.tris.length) return 0;
    var base = gb.p.length / 3;
    t.pts.forEach(function (p) { gb.v(p.x, y, p.y, col[0], col[1], col[2], p.x / 8, p.y / 8); });
    t.tris.forEach(function (f) { // always facing up, whatever order the triangulator returned
      var a = t.pts[f[0]], b = t.pts[f[1]], c = t.pts[f[2]];
      var cr = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
      if (cr > 0) gb.tri(base + f[0], base + f[2], base + f[1]); else gb.tri(base + f[0], base + f[1], base + f[2]);
    });
    return t.tris.length;
  };
  // a strip along a polyline (road markings, curbs), width w, height y
  N.addStrip = function (gb, pts, w, y, col, dash, gap) {
    for (var i = 0; i + 3 < pts.length; i += 2) {
      var x0 = pts[i], z0 = pts[i + 1], x1 = pts[i + 2], z1 = pts[i + 3], L = Math.hypot(x1 - x0, z1 - z0); if (L < 0.5) continue;
      var ux = (x1 - x0) / L, uz = (z1 - z0) / L, nx = -uz * w / 2, nz = ux * w / 2;
      var step = dash ? dash + gap : L, len = dash || L;
      for (var s = 0; s < L; s += step) {
        var e = Math.min(L, s + len), ax = x0 + ux * s, az = z0 + uz * s, bx = x0 + ux * e, bz = z0 + uz * e, b = gb.p.length / 3;
        gb.v(ax + nx, y, az + nz, col[0], col[1], col[2]); gb.v(bx + nx, y, bz + nz, col[0], col[1], col[2]);
        gb.v(bx - nx, y, bz - nz, col[0], col[1], col[2]); gb.v(ax - nx, y, az - nz, col[0], col[1], col[2]);
        gb.tri(b, b + 2, b + 1); gb.tri(b, b + 3, b + 2);
      }
    }
  };

  // ---------------- physics ----------------
  N.addStatic = function (verts, indices, tag) {
    var R = N.rapier(), w = N.world(); if (!R || !w || !verts.length || !indices.length) return null;
    try {
      var rb = w.createRigidBody(R.RigidBodyDesc.fixed());
      var desc = R.ColliderDesc.trimesh(verts, indices instanceof Uint32Array ? indices : new Uint32Array(indices)).setFriction(0.9);
      var col = w.createCollider(desc, rb); N.own.add(col);
      return { rb: rb, col: col, tag: tag };
    } catch (e) { N.say('collider ' + tag + ': ' + e.message); return null; }
  };
  N.own = new Set(); // every collider New York added, so San Andreas-only rays can skip them
  N.removeStatic = function (h) { if (!h) return; N.own.delete(h.col); var w = N.world(); try { if (w) w.removeRigidBody(h.rb); } catch (e) {} };
  // downward ray against everything solid; returns the hit height or null
  // is a source-frame point inside a building footprint? (lazy 20 m grid of footprints; used to keep walkers off building corners)
  N.inBld = function (x, z) {
    if (!N.buildings) return false;
    if (!N._bix) { var ix = {}; N.buildings.forEach(function (b) { var r = b.polys && b.polys[0] && b.polys[0][0]; if (!r || r.length < 6) return; var x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (var i = 0; i < r.length; i += 2) { x0 = Math.min(x0, r[i]); x1 = Math.max(x1, r[i]); z0 = Math.min(z0, r[i + 1]); z1 = Math.max(z1, r[i + 1]); } var it = { r: r, x0: x0, x1: x1, z0: z0, z1: z1 }; for (var a = Math.floor(x0 / 20); a <= Math.floor(x1 / 20); a++) for (var c = Math.floor(z0 / 20); c <= Math.floor(z1 / 20); c++) (ix[a + ',' + c] = ix[a + ',' + c] || []).push(it); }); N._bix = ix; }
    var L = N._bix[Math.floor(x / 20) + ',' + Math.floor(z / 20)]; if (!L) return false;
    for (var k = 0; k < L.length; k++) { var B = L[k]; if (x < B.x0 || x > B.x1 || z < B.z0 || z > B.z1) continue; var r = B.r, c2 = false; for (var i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (((r[i + 1] > z) !== (r[j + 1] > z)) && x < (r[j] - r[i]) * (z - r[i + 1]) / (r[j + 1] - r[i + 1]) + r[i]) c2 = !c2; if (c2) return true; }
    return false;
  };
  N.groundAt = function (ex, fromY, ez, len, saOnly) { // (x, startHeight, z, rayLength), engine coordinates
    var R = N.rapier(), w = N.world(); if (!R || !w) return null;
    try {
      var hit = w.castRay(new R.Ray({ x: ex, y: fromY, z: ez }, { x: 0, y: -1, z: 0 }), len || 600, true, R.QueryFilterFlags ? R.QueryFilterFlags.ONLY_FIXED : undefined, undefined, undefined, undefined, saOnly ? function (c) { return !N.own.has(c); } : undefined);
      if (!hit) return null; var t = hit.timeOfImpact != null ? hit.timeOfImpact : hit.toi; return fromY - t;
    } catch (e) { return null; }
  };
  // same ray, but only San Andreas collision (ignores the city and bridge this overlay built)
  N.saGroundAt = function (x, y, z, len) { return N.groundAt(x, y, z, len, true); };

  // ---------------- materials (WebGL, shared) ----------------
  N.mats = null;
  N.makeMaterials = function () {
    if (N.mats) return N.mats; var T = N.T();
    // window pattern drawn once on a small canvas, repeated on every facade (u = metres/4, v = metres/3.5)
    var cv = document.createElement('canvas'); cv.width = 64; cv.height = 64; var x = cv.getContext('2d');
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, 64, 64);
    x.fillStyle = '#5b6573'; x.fillRect(8, 10, 48, 34);
    x.fillStyle = '#8796a8'; x.fillRect(8, 10, 48, 6);
    x.fillStyle = '#d8d2c6'; x.fillRect(30, 10, 4, 34);
    var tex = new T.CanvasTexture(cv); tex.wrapS = tex.wrapT = T.RepeatWrapping;
    if (T.SRGBColorSpace) tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = 2; tex.generateMipmaps = true;
    N.mats = {
      facade: new T.MeshBasicMaterial({ vertexColors: true, map: tex, fog: true }),
      plain: new T.MeshBasicMaterial({ vertexColors: true, fog: true }),
      water: new T.MeshBasicMaterial({ color: 0x2c4a5a, fog: true, transparent: true, opacity: 0.92, depthWrite: true }),
      lamp: new T.MeshBasicMaterial({ color: 0xfff1c4, fog: true })
    };
    N.mats.all = [N.mats.facade, N.mats.plain, N.mats.water, N.mats.lamp];
    return N.mats;
  };
  // follow the game's day/night a little: dim the unlit NYC materials when the sky is dark
  N.updateLight = function () {
    var sc = N.scene(), m = N.mats; if (!sc || !m || !m.facade || !m.facade.color || m.facade.isShaderMaterial) return;
    var k = 1, bg = sc.background;
    try { if (bg && bg.isColor) { var l = 0.2126 * bg.r + 0.7152 * bg.g + 0.0722 * bg.b; k = Math.max(0.28, Math.min(1, 0.3 + l * 1.4)); } } catch (e) {}
    k *= (CFG.CLASSIC_BRIGHTNESS == null ? 0.72 : CFG.CLASSIC_BRIGHTNESS);
    if (Math.abs((N._light || 1) - k) < 0.02) return; N._light = k;
    m.facade.color.setScalar(k); m.plain.color.setScalar(k); m.water.color.setRGB(0.17 * k, 0.29 * k, 0.35 * k);
  };
})();
