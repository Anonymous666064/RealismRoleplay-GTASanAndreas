// Realism Roleplay v12 · Grove Street dressing + CJ's garage.
//   - trash (wheelie bins, metal cans, trash bags) in front of some houses, with collision
//   - extra vegetation (bushes, small trees) and street lights (lit at night) around the cul-de-sac
//   - a few Grove-green gang cars parked at the cul-de-sac curb and in some driveways (spawned near, removed far)
//   - CJ's garage: open/close with 8 near the door, a solid garage floor, and vehicle storage that persists
// Everything is placed at runtime from the real ground (ray casts), so nothing floats or sits inside a house.
// Terminal: grove [status|center|reset|respawn|off|on]   garage [open|close|list|next|clear]
(function () {
  'use strict';
  if (window.RRGrove) return;
  var W = function () { return window.__WG; };
  var A = function () { return window.__WG_API || {}; };
  var T = function () { return window.__RR_THREE || window.__WG_THREE || (window.RRCustomCore && window.RRCustomCore.THREE); };
  var R = function () { return window.RRUI; };
  var toast = function (m, k, ms) { try { R() && R().toast ? R().toast(m, k || 'info', ms || 2600) : console.log('[RR]', m); } catch (e) {} };
  var night = function () { try { return window.RRLights ? window.RRLights.night() : 0; } catch (e) { return 0; } };
  var LS = function (k, v) { try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || 'null'); localStorage.setItem(k, JSON.stringify(v)); } catch (e) { return null; } };

  // Game coords: x = SA x, y = up, z = -SA y. CJ's house is SA (2495,-1688,13.5).
  var HOUSE = { x: 2495, z: 1688 };
  var GUESS = { x: 2487, z: 1663 };              // first guess for the cul-de-sac centre (refined from road nodes + curb scan)
  var LAMP_COLOR = [255, 190, 90];
  var OPT = Object.assign({ on: true, gangCars: 4, drivewayCars: 3, carYaw: 0, flipCurb: false, realModels: true, lampYaw: 0, lampKerb: 2.2, propKerb: 2.6, lampAutoAlign: true }, LS('rr.grove.opt.v11') || {}, LS('rr.grove.opt.v12') || {}, LS('rr.grove.opt.v13') || {});
  if (!(OPT.lampKerb >= 1.2)) OPT.lampKerb = 2.2;
  var GANG_MODELS = [492, 412, 567, 566, 536, 518, 492, 412];  // Greenwood, Voodoo, Savanna, Tahoma, Blade, Buccaneer
  var GREENS = [[32, 96, 40], [58, 128, 60], [22, 70, 36], [90, 150, 80]];

  var st = { center: null, centerY: null, curb: null, entrance: null, built: false, group: null, lamps: [], bodies: [],
    cars: [], carsBusy: false, carsNext: 0, door: null, garage: null, prompted: false };

  function rng(seed) { var s = (seed >>> 0) || 1; return function () { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return (s >>> 0) / 4294967296; }; }
  function gy(x, z, top) { try { var a = A(); var v = a.groundY ? a.groundY(x, z, top == null ? 120 : top) : null; return (typeof v === 'number' && isFinite(v)) ? v : null; } catch (e) { return null; } }
  function addBox(x, y, z, hx, hy, hz, rot) { try { var h = A().rrAddBox(x, y, z, hx, hy, hz, rot || 0); if (h != null) st.bodies.push(h); return h; } catch (e) { return null; } }
  function angDiff(a, b) { var d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return Math.abs(d); }
  function player() { try { var p = A().position(); return p ? { x: p.x, z: p.z } : null; } catch (e) { return null; } }
  function dist(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }

  // ---------------------------------------------------------------- locate the cul-de-sac
  function carHeading(fx, fz) { if (OPT.carYaw == null) OPT.carYaw = 0; return Math.atan2(-fz, fx) + OPT.carYaw * Math.PI / 180; }
  function locate() {
    var saved = LS('rr.grove.center.v9'), a = A(), c = { x: GUESS.x, z: GUESS.z };
    if (saved && isFinite(saved.x)) c = { x: saved.x, z: saved.z };
    else if (a.roadNodesNear) {
      var nodes = a.roadNodesNear(GUESS.x, GUESS.z, 45, 120) || [];
      for (var it = 0; it < 6 && nodes.length; it++) {
        var sx = 0, sz = 0, n = 0;
        nodes.forEach(function (p) { if (Math.hypot(p.x - c.x, p.z - c.z) < 24) { sx += p.x; sz += p.z; n++; } });
        if (!n) break; c = { x: sx / n, z: sz / n };
      }
      if (dist(c, GUESS) > 25) c = { x: GUESS.x, z: GUESS.z };
    }
    var cy = gy(c.x, c.z, 60); if (cy == null) return false;
    st.center = c; st.centerY = cy;
    // entrance = where road nodes leave the circle
    st.entrance = null;
    try {
      var far = (a.roadNodesNear ? a.roadNodesNear(c.x, c.z, 60, 120) : []).filter(function (p) { var d = Math.hypot(p.x - c.x, p.z - c.z); return d > 28 && d < 60; });
      if (far.length) { var ex = 0, ez = 0; far.forEach(function (p) { var d = Math.hypot(p.x - c.x, p.z - c.z); ex += (p.x - c.x) / d; ez += (p.z - c.z) / d; }); st.entrance = Math.atan2(ez, ex); }
    } catch (e) {}
    // curb scan (v12): march out along 24 rays and find the real kerb = a sudden local step up,
    // compared with the ground just before it (not with the centre height, so a sloped road can't fool it)
    var radii = [];
    st.curb = []; st.curbY = [];
    for (var i = 0; i < 24; i++) {
      var th = i / 24 * Math.PI * 2, k = stepOut(c.x + Math.cos(th) * 7, c.z + Math.sin(th) * 7, Math.cos(th), Math.sin(th), 24);
      st.curb.push(k ? 7 + k.d : null); st.curbY.push(k ? k.roadY : null); if (k) radii.push(7 + k.d);
    }
    radii.sort(function (p, q) { return p - q; });
    st.curbR = radii.length ? radii[Math.floor(radii.length / 2)] : 16;
    if (st.curbR < 9 || st.curbR > 30) st.curbR = 16;
    return true;
  }
  function curbAt(th) { var i = Math.round(((th % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) / (2 * Math.PI) * 24) % 24, v = st.curb && st.curb[i]; return (v && Math.abs(v - st.curbR) < 7) ? v : st.curbR; }
  // v12: from radius r0 on ray th, step outward until the spot is up on the kerb/sidewalk (max +4 m)
  function clearR(th, r0, roadY) { var c = st.center; for (var e = 0; e <= 4; e += 0.5) { var rr = r0 + e; if (aboveRoad(c.x + Math.cos(th) * rr, c.z + Math.sin(th) * rr, roadY)) return rr; } return null; }
  function curbYAt(th) { var i = Math.round(((th % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) / (2 * Math.PI) * 24) % 24, v = st.curbY && st.curbY[i]; return v != null ? v : st.centerY; }
  // v12: walk from a point on the road along (ux,uz) until the ground steps up (a kerb). Returns distance + road height.
  function stepOut(x0, z0, ux, uz, maxD) {
    var top = (st.centerY != null ? st.centerY : 20) + 8, hs = [];
    for (var d = 0; d <= maxD; d += 0.25) {
      var h = gy(x0 + ux * d, z0 + uz * d, top); hs.push(h);
      var n = hs.length; if (n < 3 || h == null) continue;
      var p2 = hs[n - 3], p1 = hs[n - 2]; if (p2 == null || p1 == null) continue;
      var jump = h - p2; // over 0.5 m: a kerb is ~0.1-0.2 m, a road slope is a few cm
      if (jump > 0.07) return { d: d, roadY: p2, topY: h, wall: jump > 0.8 };
    }
    return null;
  }
  // v12: is this spot really up on the sidewalk / lawn (raised over the road next to it)?
  function aboveRoad(x, z, roadY) { var h = gy(x, z, (st.centerY || 20) + 8); return h != null && roadY != null && h - roadY > 0.06; }
  function nearEntrance(th, w) { return st.entrance != null && angDiff(th, st.entrance) < (w || 0.75); }
  function nearCJDrive(x, z) { var g = st.garage; if (!g) return false; var ox = g.door.x - g.n.x * 4, oz = g.door.z - g.n.z * 4; return Math.hypot(x - ox, z - oz) < 6.5; }
  // usable lawn/sidewalk spot: real ground, not on a roof or inside a wall
  function okSpot(x, z) { var h = gy(x, z, st.centerY + 12); if (h == null) return null; if (h - st.centerY > 1.3 || h - st.centerY < -1.5) return null; return h; }

  // ---------------------------------------------------------------- shared meshes
  var MAT = null, GEO = null;
  function shared() {
    if (GEO) return; var THREE = T();
    var std = function (c, r, m) { return new THREE.MeshStandardMaterial({ color: c, roughness: r == null ? 0.85 : r, metalness: m || 0 }); };
    MAT = { bin: std(0x24502c, 0.7), binDark: std(0x202326, 0.7), can: std(0x8a8f94, 0.45, 0.6), 
      bag: std(0x111214, 0.4), pole: std(0x55595e, 0.5, 0.6),
      lampHead: new THREE.MeshStandardMaterial({ color: 0x333333, emissive: 0xffd9a0, emissiveIntensity: 0, roughness: 0.5 }) };
    GEO = { bin: new THREE.BoxGeometry(0.62, 1.0, 0.72), lid: new THREE.BoxGeometry(0.66, 0.06, 0.78), can: new THREE.CylinderGeometry(0.28, 0.25, 0.9, 12),
      bag: new THREE.SphereGeometry(0.35, 8, 6), pole: new THREE.CylinderGeometry(0.08, 0.12, 1, 8), arm: new THREE.BoxGeometry(1, 0.08, 0.08), head: new THREE.BoxGeometry(0.6, 0.16, 0.3) };
  }
  function mesh(geo, mat, x, y, z, sx, sy, sz, ry) { var THREE = T(), m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx || 1, sy || 1, sz || 1); m.rotation.y = ry || 0; m.castShadow = true; m.receiveShadow = true; st.group.add(m); return m; }

  // ---------------------------------------------------------------- props
  function trashCluster(x, z, face, r, roadY) {
    // v12: every piece must be up on the sidewalk/lawn, never on the tarmac
    var sp = function (px, pz) { if (roadY != null && !aboveRoad(px, pz, roadY)) return null; return okSpot(px, pz); };
    var h = sp(x, z); if (h == null) return 0;
    var put = function (lx, lz) { var c = Math.cos(face), s = Math.sin(face); return { x: x + lx * c - lz * s, z: z + lx * s + lz * c }; };
    var n = 0, p, k = r();
    if (k < 0.7) { p = put(0, 0); var y0 = sp(p.x, p.z); if (y0 != null) { var mt = r() < 0.6 ? MAT.bin : MAT.binDark; mesh(GEO.bin, mt, p.x, y0 + 0.5, p.z, 1, 1, 1, -face); mesh(GEO.lid, mt, p.x, y0 + 1.03, p.z, 1, 1, 1, -face); addBox(p.x, y0 + 0.5, p.z, 0.33, 0.5, 0.38, -face); n++; } }
    if (k > 0.4 || r() < 0.5) { p = put(0.9, 0.1); var y1 = sp(p.x, p.z); if (y1 != null) { mesh(GEO.can, MAT.can, p.x, y1 + 0.45, p.z); addBox(p.x, y1 + 0.45, p.z, 0.27, 0.45, 0.27, 0); n++; } }
    var bags = 1 + Math.floor(r() * 3);
    for (var j = 0; j < bags; j++) { p = put(0.3 + r() * 1.2, 0.7 + r() * 0.5); var yg = sp(p.x, p.z); if (yg == null) continue; mesh(GEO.bag, MAT.bag, p.x, yg + 0.22, p.z, 0.9 + r() * 0.4, 0.6 + r() * 0.3, 0.8 + r() * 0.4, r() * 3); n++; }
    return n;
  }
  // ---- v10: real San Andreas models (vegetation + lamp posts) with primitive fallback ----
  // v13: bushes/trees are only ever the user's own .glb models (public/custom/models/)
  var LAMP_PREF = ['lamppost1', 'lamppost2', 'lamppost3', 'mlamppost', 'doublestreetlght1'];
  var REAL = { all: null, lamp: null };
  function modelList(kind) {
    if (REAL[kind]) return REAL[kind];
    if (!REAL.all) { try { REAL.all = (A().rrModelNames && A().rrModelNames()) || []; } catch (e) { REAL.all = []; } }
    var lower = {}; REAL.all.forEach(function (n) { lower[String(n).toLowerCase()] = n; });
    var out = LAMP_PREF.filter(function (n) { return lower[n]; }).map(function (n) { return lower[n]; });
    if (REAL.all.length) REAL[kind] = out; // only cache once the name list is available
    return out;
  }
  function spawnReal(list, x, y, z, heading, scale, collide, fallback, after) {
    var a = A(); if (!OPT.realModels || !a.rrSpawnModel || !list.length) return false;
    var tok = st.token, name = list[Math.floor(Math.random() * list.length)];
    Promise.resolve(a.rrSpawnModel(name, x, y, z, heading, scale || 1, collide !== false)).then(function (hd) {
      if (tok !== st.token) { if (hd) try { hd.dispose(); } catch (e) {} return; }
      if (!hd) { if (fallback && st.group) fallback(); return; }
      st.handles.push(hd); if (after) try { after(hd); } catch (e) { console.warn('[RR grove]', e); }
    }).catch(function () { if (tok === st.token && fallback && st.group) fallback(); });
    return true;
  }
  // snap a point to the real kerb using the road graph (width = half-width), returns face pointing at the road
  function kerbSnap(x, z, off) {
    var a = A(); if (!a.rrRoadEdgesNear) return null;
    var es; try { es = a.rrRoadEdgesNear(x, z, 40, 24) || []; } catch (e) { return null; }
    var best = null;
    es.forEach(function (e) {
      (e.dirs || []).forEach(function (u) {
        var vx = x - e.x, vz = z - e.z, al = vx * u[0] + vz * u[1]; if (al < -2) return;
        var px = vx - al * u[0], pz = vz - al * u[1], pl = Math.hypot(px, pz);
        if (pl < 0.01) { px = -u[1]; pz = u[0]; pl = 1; }
        if (!best || pl < best.pl) best = { e: e, u: u, al: al, px: px / pl, pz: pz / pl, pl: pl };
      });
    });
    if (!best) return null;
    var ox = best.e.x + best.u[0] * best.al, oz = best.e.z + best.u[1] * best.al, hw = best.e.width || 4, in0 = Math.max(0, hw - 2);
    // v12: the graph half-width is only a guess; find the real kerb step and use whichever is further out
    var ks = stepOut(ox + best.px * in0, oz + best.pz * in0, best.px, best.pz, 9), roadY = null;
    if (ks && !ks.wall) { hw = Math.max(hw, in0 + ks.d); roadY = ks.roadY; }
    else roadY = gy(ox + best.px * Math.max(0, hw - 1), oz + best.pz * Math.max(0, hw - 1), (st.centerY || 20) + 8);
    var w = hw + off, tx = ox + best.px * w, tz = oz + best.pz * w;
    if (Math.hypot(tx - x, tz - z) > 10) return null;
    if (!aboveRoad(tx, tz, roadY)) {
      // still on the tarmac (junction corner, driveway apron...): push out a little, else give up
      var ok = false; for (var ex = 1; ex <= 3 && !ok; ex++) { var qx = tx + best.px * ex, qz = tz + best.pz * ex; if (aboveRoad(qx, qz, roadY)) { tx = qx; tz = qz; ok = true; } }
      if (!ok) return null;
    }
    return { x: tx, z: tz, face: Math.atan2(-best.pz, -best.px), tx: best.u[0], tz: best.u[1], roadY: roadY };
  }
  function bush(x, z, r) { var l = customOf('bush'); return l.length ? placeCustom(pick(l, r), x, z, r() * Math.PI * 2) : false; }
  function lampPrim(x, z, face) {
    var h = okSpot(x, z); if (h == null) return false; var H = 6.4, armL = 1.5, c = Math.cos(face), s = Math.sin(face);
    mesh(GEO.pole, MAT.pole, x, h + H / 2, z, 1, H, 1);
    var ax = x + c * armL / 2, az = z + s * armL / 2; mesh(GEO.arm, MAT.pole, ax, h + H - 0.05, az, armL, 1, 1, -face);
    var hx = x + c * armL, hz = z + s * armL; mesh(GEO.head, MAT.lampHead, hx, h + H - 0.15, hz, 1, 1, 1, -face);
    addBox(x, h + H / 2, z, 0.16, H / 2, 0.16, 0);
    st.lamps.push({ id: 0x6a000 + st.lamps.length, kind: 'lamp', p: [hx, h + H - 0.3, hz], color: LAMP_COLOR.slice(), size: 0.9 });
    return true;
  }
  // after a real lamp post loads: turn its arm toward the road and put the light where its head really is
  function alignLamp(hd, x, h, z, face, yaw, name) {
    var THREE = T(), g = hd.group; if (!g || !THREE) return;
    g.updateMatrixWorld(true);
    var b = new THREE.Box3().setFromObject(g); if (b.isEmpty()) return;
    var cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2, ox = cx - x, oz = cz - z, ol = Math.hypot(ox, oz), top = b.max.y - 0.35;
    if (ol > 0.25) {
      if (OPT.lampAutoAlign) {
        var delta = Math.atan2(Math.sin(face - Math.atan2(oz, ox)), Math.cos(face - Math.atan2(oz, ox)));
        if (Math.abs(delta) > 0.05 && name && A().rrSpawnModel) {
          // put the post back with its arm over the road; the pole stays on the sidewalk spot (pivot at x,z)
          var tok = st.token;
          try { hd.dispose(); } catch (e) {} var ix = st.handles.indexOf(hd); if (ix >= 0) st.handles.splice(ix, 1);
          Promise.resolve(A().rrSpawnModel(name, x, h, z, yaw - delta, 1, true)).then(function (h2) { if (!h2) return; if (tok !== st.token) { try { h2.dispose(); } catch (e) {} return; } st.handles.push(h2); });
        }
        ox = Math.cos(face) * ol; oz = Math.sin(face) * ol;
      }
      var id = 0x6a000 + st.lamps.length;
      st.lamps.push({ id: id, kind: 'lamp', p: [x + ox * 1.9, top, z + oz * 1.9], color: LAMP_COLOR.slice(), size: 0.9 });
    } else {
      // double-headed post: one light at each end of the long axis
      var wx = b.max.x - b.min.x, wz = b.max.z - b.min.z, ex = wx >= wz ? wx / 2 * 0.9 : 0, ez = wx >= wz ? 0 : wz / 2 * 0.9;
      st.lamps.push({ id: 0x6a000 + st.lamps.length, kind: 'lamp', p: [cx + ex, top, cz + ez], color: LAMP_COLOR.slice(), size: 0.9 });
      st.lamps.push({ id: 0x6a000 + st.lamps.length, kind: 'lamp', p: [cx - ex, top, cz - ez], color: LAMP_COLOR.slice(), size: 0.9 });
    }
  }
  function lamp(x, z, face, onCircle, roadY) {
    if (!onCircle) { var k = kerbSnap(x, z, OPT.lampKerb || 2.2); if (!k) return false; x = k.x; z = k.z; face = k.face; }
    else if (roadY != null && !aboveRoad(x, z, roadY)) return false;
    if (nearCJDrive(x, z)) return false;
    for (var i = 0; i < st.lampSpots.length; i++) if (Math.hypot(st.lampSpots[i].x - x, st.lampSpots[i].z - z) < 9) return false;
    var h = okSpot(x, z); if (h == null) return false;
    st.lampSpots.push({ x: x, z: z });
    var yaw = -face + (OPT.lampYaw || 0) * Math.PI / 180;
    var ll = modelList('lamp'); if (spawnReal(ll.slice(0, 1), x, h, z, yaw, 1, true, function () { lampPrim(x, z, face); }, function (hd) { alignLamp(hd, x, h, z, face, yaw, ll[0]); })) return true;
    return lampPrim(x, z, face);
  }
  // ---- v10: user-supplied .glb hedges / bushes (public/custom/grove-vegetation.json) ----
  var CV = { loaded: false, items: [], templates: {}, error: null };
  function pick(list, r) { return list[Math.floor(r() * list.length) % list.length]; }
  function customOf(type) { return CV.items.filter(function (it) { return it.type === type && CV.templates[it._key]; }); }
  function cvUrl(f) { try { if (window.RRCustom && RRCustom.url) return RRCustom.url(f); } catch (e) {} return /^(https?:|blob:|data:|\/)/.test(f) ? f : 'custom/' + f; }
  // v13: the user's .glb bushes / hedges are always used. Config is optional: if grove-vegetation.json is
  // missing, disabled or empty, the loader still looks for models/my-bush.glb, models/my-hedge.glb (and
  // models/bush*.glb, models/hedge*.glb listed in custom/models/index.json if present).
  var VEG_GUESS = [
    { name: 'myBush', type: 'bush', file: 'models/my-bush.glb', scale: 1, collision: false },
    { name: 'myHedge', type: 'hedge', file: 'models/my-hedge.glb', scale: 1, spacing: 2.5, setback: 3.4, max: 160, collision: true, collisionSize: [1.2, 0.6, 0.4] }
  ];
  function getJSON(f, force) { return fetch(cvUrl(f) + (force ? '?t=' + Date.now() : ''), { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }); }
  function loadCustomVeg(force) {
    if (CV.loading) return CV.loading;
    CV.loaded = false; CV.items = []; CV.templates = {}; CV.error = null;
    CV.loading = Promise.all([getJSON('grove-vegetation.json', force), getJSON('models/index.json', force)]).then(function (res) {
      var cfg = res[0] || {}, idx = res[1], items = (cfg.items || []).filter(function (it) { return it && it.file && (it.type === 'hedge' || it.type === 'bush'); });
      // "enabled:false" no longer switches your models off: v13 always uses them when the file exists
      var have = {}; items.forEach(function (it) { have[it.file] = 1; });
      VEG_GUESS.forEach(function (g) { if (!have[g.file]) items.push(Object.assign({ _guess: true }, g)); });
      var list = idx && (Array.isArray(idx) ? idx : idx.files) || [];
      list.forEach(function (f) { f = String(f); var m = /(^|\/)(bush|hedge)[^\/]*\.glb$/i.exec(f); if (!m) return; var file = /^models\//.test(f) ? f : 'models/' + f; if (have[file]) return; have[file] = 1;
        items.push({ name: file.replace(/^.*\//, '').replace(/\.glb$/i, ''), type: m[2].toLowerCase(), file: file, scale: 1, _guess: true, collision: m[2].toLowerCase() === 'hedge', collisionSize: [1.2, 0.6, 0.4] }); });
      var core = window.RRCustomCore; if (!items.length) return;
      if (!core || !core.loadGLB) { CV.error = 'custom asset loader not available'; return; }
      return Promise.all(items.map(function (it, i) {
        it._key = it.name || ('veg' + i);
        // every file is probed first so a model you haven't added yet is skipped quietly
        var probe = fetch(cvUrl(it.file), { method: 'HEAD', cache: 'no-cache' }).then(function (r) { return r.ok; }).catch(function () { return false; });
        return probe.then(function (ok) { if (!ok) return;
          return Promise.resolve(core.loadGLB(cvUrl(it.file))).then(function (g) { var sc = g && (g.scene || g); if (sc) { CV.templates[it._key] = prepTemplate(sc, it); CV.items.push(it); } }); })
          .catch(function (e) { console.warn('[RR grove] could not load', it.file, e); CV.error = 'could not load ' + it.file; });
      }));
    }).catch(function (e) { CV.error = String(e && e.message || e); }).then(function () {
      CV.loaded = true; CV.loading = null;
      if (CV.items.length) { console.log('[RR grove] custom vegetation:', CV.items.map(function (i) { return i._key + ' (' + i.type + ')'; }).join(', ')); clearProps(); }
      try { window.RRWorld && RRWorld.rebuild && RRWorld.rebuild(); } catch (e) {}
    });
    return CV.loading;
  }
  // share geometry/material across every clone (clone(true) already shares them) and mark as static
  function prepTemplate(sc, it) {
    sc.traverse(function (m) { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.userData.rrSharedGeo = true; } });
    // v13 vegetation fix: many exported .glb bushes have their pivot in the middle or far below the mesh, which made
    // them float or sink into the ground. Re-centre the model so its footprint is centred and its lowest point sits
    // exactly on the ground (minus a small "sink" so the base never shows a gap on slopes). "autoGround": false in
    // grove-vegetation.json keeps the model's own pivot.
    var THREE = T(); if (!THREE || (it && it.autoGround === false)) return sc;
    try {
      sc.updateMatrixWorld(true);
      var box = new THREE.Box3().setFromObject(sc); if (box.isEmpty()) return sc;
      var c = box.getCenter(new THREE.Vector3()), sink = it && it.sink != null ? +it.sink : 0.08;
      var g = new THREE.Group(); g.name = 'rr-veg-' + ((it && it._key) || 'glb');
      sc.position.x -= c.x; sc.position.z -= c.z; sc.position.y -= box.min.y + sink;
      g.add(sc); g.updateMatrixWorld(true);
      g.userData.rrHeight = box.max.y - box.min.y;
      return g;
    } catch (e) { return sc; }
  }
  // v13: used by rr-world to scatter your bush/hedge .glb through the whole map. Returns an Object3D or null.
  function vegObject(x, y, z, yaw, type) {
    var l = customOf(type || 'bush'); if (!l.length && type === 'bush') l = customOf('hedge'); if (!l.length) return null;
    var it = l[Math.abs(Math.floor(x * 7.31 + z * 3.17)) % l.length], tpl = CV.templates[it._key];
    var o = tpl.clone(true), sc = vec3(it.scale, 1), off = vec3(it.offset, 0), rot = vec3(it.rotation, 0), D = Math.PI / 180, c = Math.cos(yaw), s = Math.sin(yaw);
    var j = 0.85 + (Math.abs(Math.sin(x * 12.9 + z * 78.2)) % 0.3);
    // v13: on a slope use the lowest ground under the footprint so no edge of the bush hangs in the air
    var fr = 0.7 * sc[0] * j, lowY = y;
    [[fr, 0], [-fr, 0], [0, fr], [0, -fr]].forEach(function (d) { var g = gy(x + d[0], z + d[1], y + 3); if (g != null && g < lowY && y - g < 0.9) lowY = g; });
    y = lowY;
    o.scale.set(sc[0] * j, sc[1] * j, sc[2] * j);
    o.position.set(x + off[0] * c + off[2] * s, y + off[1], z - off[0] * s + off[2] * c);
    o.rotation.set(rot[0] * D, yaw + rot[1] * D, rot[2] * D);
    o.userData.rrVeg = true; o.updateMatrixWorld(true);
    return o;
  }
  function vegReady() { return CV.items.length ? 'glb ready (' + CV.items.map(function (i) { return i._key; }).join(', ') + ')' : (CV.loaded ? 'no glb found in custom/models' : 'loading'); }
  function vec3(v, d) { if (typeof v === 'number') return [v, v, v]; v = v || []; return [v[0] == null ? d : +v[0], v[1] == null ? d : +v[1], v[2] == null ? d : +v[2]]; }
  function placeCustom(it, x, z, yaw) {
    var tpl = CV.templates[it._key]; if (!tpl || !st.group) return false;
    var h = okSpot(x, z); if (h == null) return false;
    var o = tpl.clone(true), sc = vec3(it.scale, 1), off = vec3(it.offset, 0), rot = vec3(it.rotation, 0), D = Math.PI / 180;
    // offset is in the item's own frame (x = along, z = sideways), so it follows the yaw
    var c = Math.cos(yaw), s = Math.sin(yaw);
    o.scale.set(sc[0], sc[1], sc[2]);
    o.position.set(x + off[0] * c + off[2] * s, h + off[1], z - off[0] * s + off[2] * c);
    o.rotation.set(rot[0] * D, yaw + rot[1] * D, rot[2] * D);
    o.traverse(function (m) { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    st.group.add(o);
    if (it.collision) { var cs = vec3(it.collisionSize, 0.5); addBox(o.position.x, h + cs[1], o.position.z, cs[0], cs[1], cs[2], yaw); }
    return true;
  }
  function buildHedges(counts) {
    var c = st.center, hedges = customOf('hedge'); if (!hedges.length) return;
    hedges.forEach(function (it) {
      var sp = Math.max(0.5, +it.spacing || 2.5), back = it.setback == null ? 3.4 : +it.setback, n = 0, max = it.max || 160;
      for (var a = 0; a < Math.PI * 2 && n < max; ) {
        var R = curbAt(a) + back, step = sp / R;
        if (!nearEntrance(a, 0.5)) {
          var x = c.x + Math.cos(a) * R, z = c.z + Math.sin(a) * R;
          // local +x of the model runs along the kerb (tangent of the circle)
          if (!nearCJDrive(x, z) && placeCustom(it, x, z, -(a + Math.PI / 2))) { n++; counts.veg++; }
        }
        a += step;
      }
    });
  }
  function buildProps() {
    shared(); var THREE = T(); st.group = new THREE.Group(); st.group.name = 'rr-grove';
    var c = st.center, r = rng(0x9e07e), counts = { trash: 0, veg: 0, lamps: 0 };
    st.token = (st.token || 0) + 1; st.handles = st.handles || []; st.lampSpots = [];
    // trash in front of some houses (back of the sidewalk), 7 clusters
    for (var i = 0; i < 12 && counts.trash < 7; i++) {
      var th = (i / 12) * Math.PI * 2 + 0.2; if (nearEntrance(th, 0.7) || r() < 0.3) continue;
      var rr = clearR(th, curbAt(th) + (OPT.propKerb || 2.6), curbYAt(th)); if (rr == null) continue; var x = c.x + Math.cos(th) * rr, z = c.z + Math.sin(th) * rr; if (nearCJDrive(x, z)) continue;
      // face = th - 90deg: the cluster's local +z (where the bags go) points away from the road
      if (trashCluster(x, z, th - Math.PI / 2, r, curbYAt(th))) counts.trash++;
    }
    // vegetation on the front lawns
    var customBush = customOf('bush').length > 0;
    for (var j = 0; customBush && j < 40; j++) {
      var a = r() * Math.PI * 2; if (nearEntrance(a, 0.55)) continue;
      var d = curbAt(a) + 4.5 + r() * 5, vx = c.x + Math.cos(a) * d, vz = c.z + Math.sin(a) * d; if (nearCJDrive(vx, vz)) continue;
      if (bush(vx, vz, r)) counts.veg++;
    }
    buildHedges(counts);
    // street lights round the circle (just behind the curb) and up the access road
    for (var k = 0; k < 7; k++) {
      var t2 = (k / 7) * Math.PI * 2 + 0.45; if (nearEntrance(t2, 0.5)) continue;
      var lr = clearR(t2, curbAt(t2) + (OPT.lampKerb || 2.2), curbYAt(t2)); if (lr == null) continue; var lx = c.x + Math.cos(t2) * lr, lz = c.z + Math.sin(t2) * lr; if (nearCJDrive(lx, lz)) continue;
      if (lamp(lx, lz, t2 + Math.PI, true, curbYAt(t2))) counts.lamps++;
    }
    if (st.entrance != null) {
      var e = st.entrance, px = -Math.sin(e), pz = Math.cos(e);
      for (var m = 0; m < 4; m++) { var dd = st.curbR + 12 + m * 22, side = m % 2 ? 1 : -1; var bx = c.x + Math.cos(e) * dd + px * side * 6.5, bz = c.z + Math.sin(e) * dd + pz * side * 6.5; if (lamp(bx, bz, Math.atan2(-pz * side, -px * side))) counts.lamps++; }
    }
    W().render.scene.add(st.group); st.group.updateMatrixWorld(true);
    st.built = true; st.counts = counts;
    console.log('[RR grove] built', counts, 'centre', c, 'curb', st.curbR.toFixed(1));
  }
  function clearProps() {
    st.token = (st.token || 0) + 1;
    (st.handles || []).forEach(function (hd) { try { hd.dispose(); } catch (e) {} }); st.handles = []; st.lampSpots = [];
    if (st.group) { try { st.group.parent && st.group.parent.remove(st.group); } catch (e) {} st.group = null; }
    st.bodies.forEach(function (h) { try { A().rrRemoveBody(h); } catch (e) {} }); st.bodies = []; st.lamps = []; st.built = false;
  }
  function lightProvider(c, n) {
    if (!st.built || n < 0.05 || !st.lamps.length) return null;
    var cor = [], pts = [], pools = [], k = Math.min(1, n * 1.2);
    st.lamps.forEach(function (it) {
      var d = Math.sqrt(Math.pow(it.p[0] - c.x, 2) + Math.pow(it.p[1] - c.y, 2) + Math.pow(it.p[2] - c.z, 2)); if (d > 260) return;
      cor.push({ _d: d, id: it.id, color: [Math.round(it.color[0] * k), Math.round(it.color[1] * k), Math.round(it.color[2] * k)], intensity: Math.round(200 * k), position: [it.p[0], -it.p[2], it.p[1]], size: it.size, range: 200, flareType: 0, reflection: true, checkObstacles: false, pullTowardsCamera: 1.5 });
      if (d < 90) pts.push({ _d: d, position: [it.p[0], -it.p[2], it.p[1] - 0.6], radius: 12, color: [it.color[0] / 255 * k, it.color[1] / 255 * k, it.color[2] / 255 * k] });
      if (d < 60) pools.push({ _d: d, id: it.id + 0x4000, position: [it.p[0], -it.p[2], it.p[1]], size: 5, color: [Math.round(it.color[0] * 0.85 * k), Math.round(it.color[1] * 0.85 * k), Math.round(it.color[2] * 0.85 * k)], intensity: Math.round(90 * k), maxHeight: 12 });
    });
    return { coronas: cor, lights: pts, pools: pools };
  }

  // ---------------------------------------------------------------- gang cars
  var greenIdx = null;
  function greens() {
    if (greenIdx) return greenIdx;
    try {
      var pal = A().palette ? A().palette() : [];
      if (pal && pal.length) {
        greenIdx = GREENS.map(function (t) { var best = -1, bd = 1e9; pal.forEach(function (rgb, i) { if (!rgb) return; var d = Math.pow(rgb[0] - t[0], 2) + Math.pow(rgb[1] - t[1], 2) + Math.pow(rgb[2] - t[2], 2); if (d < bd) { bd = d; best = i; } }); return best; });
        return greenIdx;
      }
    } catch (e) {}
    return [-1];
  }
  function carSpots() {
    var c = st.center, out = [], r = rng(0x60e5), cj = st.garage ? Math.atan2(st.garage.door.z - c.z, st.garage.door.x - c.x) : null;
    var base = st.entrance != null ? st.entrance : 0;
    var picks = [1.9, 2.6, 3.5, 4.3, 1.3, 5.0];   // offsets from the entrance, round the far side of the circle
    for (var i = 0; i < picks.length && out.length < OPT.gangCars; i++) {
      var th = base + picks[i]; if (nearEntrance(th, 0.8) || (cj != null && angDiff(th, cj) < 0.45)) continue;
      var R0 = curbAt(th) - 1.7, x = c.x + Math.cos(th) * R0, z = c.z + Math.sin(th) * R0;
      out.push({ x: x, z: z, h: carHeading(Math.sin(th), -Math.cos(th)) + (OPT.flipCurb ? Math.PI : 0)   /* nose along right-hand traffic round the circle, parallel to the kerb */, m: GANG_MODELS[i % GANG_MODELS.length] });
    }
    // driveways: in front of the neighbours' garage doors
    try {
      var doors = (A().rrGarageDoorsNear(c.x, -c.z, 70) || []).map(function (d) { return { key: d.key, x: d.position[0], z: -d.position[1] }; });
      var n = 0;
      doors.forEach(function (d) {
        if (n >= OPT.drivewayCars || (st.garage && d.key === st.garage.key)) return; if (r() < 0.25) return;
        var dx = c.x - d.x, dz = c.z - d.z, L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
        out.push({ x: d.x + dx * 5.5, z: d.z + dz * 5.5, h: carHeading(-dx, -dz), m: GANG_MODELS[(n + 3) % GANG_MODELS.length], drive: true }); n++;
      });
    } catch (e) {}
    return out;
  }
  async function spawnCars() {
    if (st.carsBusy || st.cars.length) return; st.carsBusy = true;
    try {
      var g = greens(), spots = carSpots();
      for (var i = 0; i < spots.length; i++) {
        var s = spots[i], p = g[i % g.length], q = g[(i + 1) % g.length];
        var car = await A().rrSpawnParked(s.m, s.x, st.centerY, s.z, s.h, p, Math.random() < 0.5 ? p : q);
        if (car) st.cars.push({ car: car, x: s.x, z: s.z });
      }
    } catch (e) { console.warn('[RR grove] cars', e); }
    st.carsBusy = false;
  }
  function despawnCars() {
    var a = A();
    st.cars.forEach(function (c) {
      try { var v = (a.rrVehiclesNear(c.x, c.z, 3) || []).filter(function (o) { return o.car === c.car; })[0]; if (v && !v.occupied) a.rrRemoveVehicle(c.car); } catch (e) {}
    });
    st.cars = [];
  }

  // ---------------------------------------------------------------- CJ's garage
  function findGarage() {
    var a = A(); if (!a.rrGarageDoorsNear) return null;
    var doors = a.rrGarageDoorsNear(HOUSE.x, -HOUSE.z, 30) || []; if (!doors.length) return null;
    doors.sort(function (p, q) { return Math.hypot(p.position[0] - HOUSE.x, p.position[1] + HOUSE.z) - Math.hypot(q.position[0] - HOUSE.x, q.position[1] + HOUSE.z); });
    var d = doors[0], door = { x: d.position[0], y: d.position[2], z: -d.position[1] }, h = (d.heading || 0) * Math.PI / 180;
    var c = st.center || GUESS, out = { x: door.x - c.x, z: door.z - c.z }, L = Math.hypot(out.x, out.z) || 1; out.x /= L; out.z /= L;
    var cands = [{ x: Math.cos(h), z: -Math.sin(h) }, { x: -Math.sin(h), z: -Math.cos(h) }], best = null, bd = -2;
    cands.forEach(function (v) { [1, -1].forEach(function (sg) { var dd = (v.x * sg) * out.x + (v.z * sg) * out.z; if (dd > bd) { bd = dd; best = { x: v.x * sg, z: v.z * sg }; } }); });
    // confirm with the roof: inside the garage a ray from above hits the roof (or nothing, where the floor is missing)
    var outside = gy(door.x - best.x * 2.5, door.z - best.z * 2.5, door.y + 12);
    var inA = gy(door.x + best.x * 3.5, door.z + best.z * 3.5, door.y + 15), inB = gy(door.x - best.x * 3.5, door.z - best.z * 3.5, door.y + 15);
    var roofy = function (v) { return v == null || (outside != null && v - outside > 2); };
    if (!roofy(inA) && roofy(inB)) { best = { x: -best.x, z: -best.z }; outside = gy(door.x - best.x * 2.5, door.z - best.z * 2.5, door.y + 12); }
    var floorY = outside != null ? outside : (st.centerY != null ? st.centerY : door.y - 1.5);
    return { key: d.key, model: d.model, door: door, n: best, floorY: floorY, open: false, floorBody: null, floorMesh: null,
      bay: { x: door.x + best.x * 3.4, z: door.z + best.z * 3.4 }, heading: Math.atan2(-best.z, best.x) /* v11: nose into the garage (corrected yaw convention) */, bayCar: null };
  }
  function buildFloor(g) {
    shared(); var THREE = T(), rot = Math.atan2(g.n.x, g.n.z), cx = g.door.x + g.n.x * 3.5, cz = g.door.z + g.n.z * 3.5;
    try { g.floorBody = A().rrAddBox(cx, g.floorY - 0.25, cz, 2.6, 0.25, 3.4, rot); } catch (e) {}
    g.floorMesh = null; // v13: invisible collision floor only (no geometric slab)
  }
  function storage() { return LS('rr.grove.garage.v9') || []; }
  function setStorage(v) { LS('rr.grove.garage.v9', v.slice(0, 6)); }
  function bayCars() { var g = st.garage, a = A(); try { return (a.rrVehiclesNear(g.bay.x, g.bay.z, 3.4) || []).filter(function (o) { return !o.traffic; }); } catch (e) { return []; } }
  async function fillBay() {
    var g = st.garage, list = storage(); if (!list.length || g.bayCar) return;
    var s = list[0], car = await A().rrSpawnParked(s.model, g.bay.x, g.floorY - 2.4, g.bay.z, g.heading, s.p == null ? -1 : s.p, s.s == null ? -1 : s.s);
    if (!car) { toast('Your stored car could not be brought out (the bay is blocked).', 'warn'); return; }
    (s.up || []).forEach(function (u) { try { A().rrFitUpgradeOn(car, u); } catch (e) {} });
    g.bayCar = car;
  }
  function openGarage() {
    var g = st.garage; if (!g || g.open) return;
    A().rrTakeWorldObject(g.key, true); g.open = true; toast('Garage open' + (storage().length ? ' · ' + storage().length + ' stored' : '') + ' · press 8 to close', 'ok');
    fillBay();
  }
  function closeGarage(silent) {
    var g = st.garage; if (!g || !g.open) return true;
    var inBay = bayCars();
    if (inBay.some(function (o) { return o.occupied; })) { toast('Get out of the car first, then press 8 to close and store it.', 'warn'); return false; }
    var list = storage(), a = A(), msg = 'Garage closed';
    var mine = inBay.filter(function (o) { return o.car === g.bayCar; })[0], other = inBay.filter(function (o) { return o.car !== g.bayCar; });
    if (g.bayCar && !mine) list.shift();                       // the stored car was driven out
    other.forEach(function (o) { list.unshift({ model: o.model, p: o.p, s: o.s, up: o.upgrades || [] }); try { a.rrRemoveVehicle(o.car); } catch (e) {} msg = 'Vehicle stored'; });
    if (mine) { try { a.rrRemoveVehicle(mine.car); } catch (e) {} }
    g.bayCar = null; setStorage(list);
    a.rrTakeWorldObject(g.key, false); g.open = false;
    if (!silent) toast(msg + ' · ' + list.length + ' in garage', 'ok');
    return true;
  }
  function toggleGarage() { if (!st.garage) { toast('CJ\'s garage door was not found yet.', 'warn'); return; } if (st.garage.open) closeGarage(); else openGarage(); }
  function nextStored() { var l = storage(); if (l.length < 2) { toast(l.length ? 'Only one car stored.' : 'No cars stored.', 'info'); return; } var g = st.garage, wasOpen = g && g.open; if (wasOpen) { var mine = bayCars().filter(function (o) { return o.car === g.bayCar; })[0]; if (mine) A().rrRemoveVehicle(mine.car); g.bayCar = null; } l.push(l.shift()); setStorage(l); if (wasOpen) fillBay(); toast('Next stored car: model ' + l[0].model, 'ok'); }

  window.addEventListener('keydown', function (e) {
    var t = e.target; if (e.repeat || e.code !== 'Digit8' || e.ctrlKey || e.altKey || e.metaKey) return;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    try { if ((window.__WG_uiAnyOpen && window.__WG_uiAnyOpen()) || (W() && W().menuOpen)) return; } catch (x) {}
    var p = player(); if (!p || !st.garage) return;
    if (dist(p, st.garage.door) < 9 || dist(p, st.garage.bay) < 5) { e.preventDefault(); toggleGarage(); }
  }, true);

  // ---------------------------------------------------------------- tick
  var lastSlow = 0;
  function tick(now) {
    var a = A(); if (!a.isStarted || !a.isStarted() || !T()) return;
    now = now || performance.now(); if (now - lastSlow < 500) return; lastSlow = now;
    var p = player(); if (!p) return;
    var dH = dist(p, HOUSE);
    if (!OPT.on) return;
    if (!st.center && dH < 400) { if (!locate()) return; }
    if (!st.center) return;
    if (!st.garage && dH < 300) { st.garage = findGarage(); if (st.garage) buildFloor(st.garage); }
    if (!st.built && dH < 350) buildProps();
    if (MAT) MAT.lampHead.emissiveIntensity = night() > 0.05 ? 1.6 * Math.min(1, night() * 1.2) : 0;
    // gang cars
    var dC = dist(p, st.center);
    if (dC < 140 && !st.cars.length && now > st.carsNext) { st.carsNext = now + 20000; spawnCars(); }
    else if (dC > 260 && st.cars.length) despawnCars();
    // garage prompt / auto-close when leaving
    var g = st.garage; if (g) {
      var dd = dist(p, g.door);
      if (dd < 8 && !st.prompted) { st.prompted = true; toast('Press 8 to ' + (g.open ? 'close' : 'open') + ' your garage', 'info', 3000); }
      if (dd > 14) st.prompted = false;
      if (g.open && dd > 120) closeGarage(true);
    }
  }

  // ---------------------------------------------------------------- terminal
  (function reg(n) {
    var t = window.RRTerminal; if (!t || !t.cmd) { if (n < 120) setTimeout(function () { reg(n + 1); }, 500); return; }
    t.cmd('grove', 'grove [status|center|reset|respawn|off|on|caryaw <deg>|flip|lampyaw <deg>|lampoff <m>|propoff <m>|veg reload]', 'Grove Street dressing: props, lights, gang cars', function (args) {
      var s = (args && args[0]) || 'status';
      if (s === 'center') { var p = player(); if (!p) return t.print('Not in game', 'err'); LS('rr.grove.center.v9', p); clearProps(); despawnCars(); st.center = null; return t.print('Cul-de-sac centre saved here; rebuilding', 'ok'); }
      if (s === 'reset') { try { localStorage.removeItem('rr.grove.center.v9'); } catch (e) {} clearProps(); despawnCars(); st.center = null; return t.print('Centre reset to automatic; rebuilding', 'ok'); }
      if (s === 'respawn') { despawnCars(); st.carsNext = 0; return t.print('Gang cars will respawn', 'ok'); }
      if (s === 'caryaw') { var dg = Number(args[1]); if (!isFinite(dg)) return t.print('Usage: grove caryaw <degrees>  (current ' + (OPT.carYaw || 0) + ')', 'err'); OPT.carYaw = dg; LS('rr.grove.opt.v13', OPT); despawnCars(); st.carsNext = 0; return t.print('Parked-car yaw offset = ' + dg + '°; respawning gang cars', 'ok'); }
      if (s === 'flip') { OPT.flipCurb = !OPT.flipCurb; LS('rr.grove.opt.v13', OPT); despawnCars(); st.carsNext = 0; return t.print('Kerb side flipped (' + (OPT.flipCurb ? 'on' : 'off') + '); respawning gang cars', 'ok'); }
      if (s === 'lampyaw') { var ly = Number(args[1]); if (!isFinite(ly)) return t.print('Usage: grove lampyaw <degrees>  (current ' + (OPT.lampYaw || 0) + ')', 'err'); OPT.lampYaw = ly; LS('rr.grove.opt.v13', OPT); clearProps(); return t.print('Street-light turn ' + ly + '°; rebuilding', 'ok'); }
      if (s === 'lampoff') { var lo = Number(args[1]); if (!isFinite(lo)) return t.print('Usage: grove lampoff <metres behind the kerb>  (current ' + OPT.lampKerb + ')', 'err'); OPT.lampKerb = Math.max(0, Math.min(6, lo)); LS('rr.grove.opt.v13', OPT); clearProps(); return t.print('Street lights ' + OPT.lampKerb + ' m behind the kerb; rebuilding', 'ok'); }
      if (s === 'veg') { CV.loading = null; t.print('Reloading custom/grove-vegetation.json…', 'ok'); loadCustomVeg(true).then(function () { clearProps(); t.print(CV.error ? 'Custom vegetation: ' + CV.error : 'Custom vegetation: ' + (CV.items.length ? CV.items.map(function (i) { return i._key + ' (' + i.type + ')'; }).join(', ') : 'no bush/hedge .glb found (put my-bush.glb / my-hedge.glb in public/custom/models/)'), CV.error ? 'err' : 'ok'); }); return; }
      if (s === 'propoff') { var po = Number(args[1]); if (!isFinite(po)) return t.print('Usage: grove propoff <metres behind the kerb>  (current ' + OPT.propKerb + ')', 'err'); OPT.propKerb = Math.max(0.5, Math.min(8, po)); LS('rr.grove.opt.v13', OPT); clearProps(); return t.print('Trash props ' + OPT.propKerb + ' m behind the kerb; rebuilding', 'ok'); }
      if (s === 'off' || s === 'on') { OPT.on = s === 'on'; LS('rr.grove.opt.v13', OPT); if (!OPT.on) { clearProps(); despawnCars(); } return t.print('Grove dressing ' + s, 'ok'); }
      t.print('centre ' + (st.center ? st.center.x.toFixed(1) + ',' + (-st.center.z).toFixed(1) + ' (SA)' : 'not found yet') + ' · curb ' + (st.curbR ? st.curbR.toFixed(1) + ' m' : '-') + ' · props ' + JSON.stringify(st.counts || {}) + ' · custom veg ' + CV.items.length + (CV.error ? ' (' + CV.error + ')' : '') + ' · car yaw ' + (OPT.carYaw || 0) + (OPT.flipCurb ? ' flipped' : '') + ' · gang cars ' + st.cars.length + ' · garage ' + (st.garage ? (st.garage.open ? 'open' : 'closed') : 'not found'), 'ok');
    });
    t.cmd('garage', 'garage [open|close|list|next|clear]', 'CJ\'s garage on Grove Street (key 8 near the door)', function (args) {
      var s = (args && args[0]) || 'list';
      if (s === 'open') { openGarage(); return t.print('ok', 'ok'); }
      if (s === 'close') { closeGarage(); return t.print('ok', 'ok'); }
      if (s === 'next') { nextStored(); return t.print('ok', 'ok'); }
      if (s === 'clear') { setStorage([]); return t.print('Garage storage cleared', 'ok'); }
      var l = storage(); t.print(l.length ? l.map(function (c, i) { return (i + 1) + '. model ' + c.model + (c.up && c.up.length ? ' (' + c.up.length + ' upgrades)' : ''); }).join('\n') : 'Garage is empty', 'ok');
    });
  })(0);

  // ---------------------------------------------------------------- boot
  function boot() {
    if (!T()) { window.addEventListener('rr-three-ready', boot, { once: true }); return; }
    if (window.RRLights) window.RRLights.add(lightProvider);
    setTimeout(function () { loadCustomVeg(false); }, 1500);
    if (window.RRCustom && window.RRCustom.onFrame) window.RRCustom.onFrame(tick);
    else { var prev = window.__WG_tick; window.__WG_tick = function (x, y) { if (prev) prev(x, y); tick(x); }; }
  }
  if (window.__WG) boot(); else window.addEventListener('webgta:ready', boot, { once: true });

  window.RRGrove = { version: '13', vegObject: vegObject, vegReady: vegReady, reloadVeg: function () { CV.loading = null; return loadCustomVeg(true); }, carHeading: carHeading, options: OPT, state: st, toggleGarage: toggleGarage, openGarage: openGarage, closeGarage: closeGarage, storage: storage, rebuild: function () { clearProps(); st.center = null; } };
})();
