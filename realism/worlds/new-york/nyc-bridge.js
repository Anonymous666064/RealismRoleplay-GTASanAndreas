/* Realism Roleplay: the San Andreas <-> New York bridge (v7.8).
 * A real, continuous road: one lofted deck (road, curbs, walkways, rails, fascia) with one matching
 * trimesh collider, lane markings, piers, street lamps and sign gantries at both ends.
 * NYC end: the anchor (8th Ave / Frederick Douglass Blvd at the city's northern edge), leaving along the
 * heading. San Andreas end: the first dry land found along the heading (or the point saved with
 * /nyc bridge here), joined with a curve when it is off the straight line.
 */
(function () {
  'use strict';
  var N = window.RRNYC; if (!N || N.B) return;
  var B = N.B = { built: false };
  var CFG = N.cfg, BC = CFG.BRIDGE || {};
  function store() { return window.RRNYC_STORE || {}; }

  // ---------------- path ----------------
  // v8.3: the bridge runs from the blank United States land (N.US) into San Andreas; without it, from New York's anchor
  function start() { var u = N.US && N.US.enabled && N.US.bridgeStart ? N.US.bridgeStart() : null; return u || { x: N.X.ax, y: N.X.ground, z: N.X.az, d: { x: N.X.s, z: -N.X.c } }; }
  function dirUp() { return start().d; } // direction from the start into San Andreas, engine x/z
  B.saEnd = function () {
    var st = store();
    if (st.usBridgeEnd) return { x: st.usBridgeEnd.x, y: st.usBridgeEnd.y, z: st.usBridgeEnd.z, src: st.usBridgeEnd.src || 'saved' };
    if (N.US && N.US.enabled) return N.US.bridgeFallback();
    if (BC.SA_END) { var e = N.gta2e(BC.SA_END); return { x: e.x, y: e.y, z: e.z, src: 'config' }; }
    var f = N.gta2e(BC.FALLBACK_SA_END || { x: 681.1, y: -2047.5, z: 4 }); return { x: f.x, y: f.y, z: f.z, src: 'fallback' };
  };
  // look for dry land along the heading (San Andreas collision only exists near the player, so this runs when close)
  B.search = function () {
    var S0 = start(), d = S0.d, a = { x: S0.x, z: S0.z }, run = 0, first = null, us = N.US && N.US.enabled;
    for (var s = us ? 30 : (BC.SEARCH_FROM || 250); s <= (us ? 900 : (BC.SEARCH_TO || 1800)); s += 10) {
      var x = a.x + d.x * s, z = a.z + d.z * s, y = N.saGroundAt(x, 400, z, 800);
      if (y != null && y > 0.8) { if (!run) first = s; run++; if (run >= 3) { var s2 = first + 25, ex = a.x + d.x * s2, ez = a.z + d.z * s2, ey = N.saGroundAt(ex, 400, ez, 800); return { x: ex, y: (ey != null ? ey : y), z: ez, src: 'found' }; } }
      else run = 0;
    }
    return null;
  };
  function bez(p0, p1, p2, p3, t) { var u = 1 - t; return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3; }
  // sampled centreline: [{x,y,z,tx,tz,s}] every ~5 m, NYC inland ramp -> water span -> SA inland ramp
  B.path = function (E) {
    var S0 = start(), d = S0.d, A = { x: S0.x, y: S0.y, z: S0.z }, ramp = BC.LAND_RAMP || 45, pts = [];
    var L = Math.hypot(E.x - A.x, E.z - A.z), ux = (E.x - A.x) / L, uz = (E.z - A.z) / L;
    // the SA end arrives along a blend of the heading and the straight line, so a sideways offset becomes a gentle curve
    var ex = d.x * 0.5 + ux * 0.5, ez = d.z * 0.5 + uz * 0.5, el = Math.hypot(ex, ez); ex /= el; ez /= el;
    var c1 = { x: A.x + d.x * L / 3, z: A.z + d.z * L / 3 }, c2 = { x: E.x - ex * L / 3, z: E.z - ez * L / 3 };
    var step = 5, i;
    for (i = Math.round(ramp / step); i > 0; i--) pts.push({ x: A.x - d.x * i * step, z: A.z - d.z * i * step, y: A.y, land: 'nyc' });
    var n = Math.max(20, Math.round(L / step)), clr = Math.min(BC.CLEARANCE == null ? 14 : BC.CLEARANCE, L * 0.05); // a short span gets a low arch
    for (i = 0; i <= n; i++) {
      var t = i / n, x = bez(A.x, c1.x, c2.x, E.x, t), z = bez(A.z, c1.z, c2.z, E.z, t), sm = t * t * (3 - 2 * t), sn = Math.sin(Math.PI * t);
      pts.push({ x: x, z: z, y: A.y + (E.y - A.y) * sm + clr * sn * sn, span: true });
    }
    for (i = 1; i <= Math.round(ramp / step); i++) { var gx = E.x + ex * i * step, gz = E.z + ez * i * step, gy = N.saGroundAt(gx, E.y + 60, gz, 120); pts.push({ x: gx, z: gz, y: gy != null && Math.abs(gy - E.y) < 8 ? gy : E.y, land: 'sa' }); }
    // short tails that dip 0.3 m under the road at both ends, so wheels never meet a lip where the deck stops
    var p0 = pts[0], p1 = pts[1], q0 = pts[pts.length - 1], q1 = pts[pts.length - 2], l0 = Math.hypot(p0.x - p1.x, p0.z - p1.z) || 1, l1 = Math.hypot(q0.x - q1.x, q0.z - q1.z) || 1;
    pts.unshift({ x: p0.x + (p0.x - p1.x) / l0 * 4, z: p0.z + (p0.z - p1.z) / l0 * 4, y: p0.y - 0.3, land: 'nyc', tail: true });
    pts.push({ x: q0.x + (q0.x - q1.x) / l1 * 4, z: q0.z + (q0.z - q1.z) / l1 * 4, y: q0.y - 0.3, land: 'sa', tail: true });
    var s = 0;
    for (i = 0; i < pts.length; i++) {
      var a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], tx = b.x - a.x, tz = b.z - a.z, tl = Math.hypot(tx, tz) || 1;
      pts[i].tx = tx / tl; pts[i].tz = tz / tl; if (i) s += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z); pts[i].s = s;
    }
    return pts;
  };

  // ---------------- geometry ----------------
  var ASPH = [0.24, 0.24, 0.25], CURB = [0.55, 0.55, 0.53], WALK = [0.66, 0.65, 0.62], RAIL = [0.78, 0.79, 0.80], FASC = [0.47, 0.48, 0.50], YEL = [0.88, 0.70, 0.12], WHT = [0.9, 0.9, 0.86];
  function loft(gb, pts, prof, off) {
    // prof: [[o0,h0],[o1,h1],...,col] each consecutive pair is one surface strip
    for (var k = 0; k + 1 < prof.length; k++) {
      var p0 = prof[k], p1 = prof[k + 1], col = p1[2] || p0[2] || ASPH;
      for (var i = 0; i + 1 < pts.length; i++) {
        if (off && off(i, k)) continue;
        var a = pts[i], b = pts[i + 1], na = { x: -a.tz, z: a.tx }, nb = { x: -b.tz, z: b.tx }, s = gb.p.length / 3;
        gb.v(a.x + na.x * p0[0], a.y + p0[1], a.z + na.z * p0[0], col[0], col[1], col[2]);
        gb.v(b.x + nb.x * p0[0], b.y + p0[1], b.z + nb.z * p0[0], col[0], col[1], col[2]);
        gb.v(b.x + nb.x * p1[0], b.y + p1[1], b.z + nb.z * p1[0], col[0], col[1], col[2]);
        gb.v(a.x + na.x * p1[0], a.y + p1[1], a.z + na.z * p1[0], col[0], col[1], col[2]);
        gb.tri(s, s + 1, s + 2); gb.tri(s, s + 2, s + 3);
      }
    }
  }
  function box(gb, cx, cy, cz, hx, hy, hz, yaw, col) {
    var c = Math.cos(yaw), s = Math.sin(yaw), base = gb.p.length / 3, P = [];
    [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]].forEach(function (v) {
      var x = v[0] * hx, z = v[2] * hz; P.push([cx + x * c - z * s, cy + v[1] * hy, cz + x * s + z * c]);
    });
    [[0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 3, 7], [1, 5, 6, 2], [3, 2, 6, 7], [4, 5, 1, 0]].forEach(function (f, fi) {
      var sh = fi === 4 ? 1 : fi === 5 ? 0.6 : 0.82, b = gb.p.length / 3;
      f.forEach(function (ix) { var q = P[ix]; gb.v(q[0], q[1], q[2], col[0] * sh, col[1] * sh, col[2] * sh); });
      gb.tri(b, b + 1, b + 2); gb.tri(b, b + 2, b + 3);
    });
    return base;
  }
  function signTexture(lines, bg) {
    var T = N.T(), cv = document.createElement('canvas'); cv.width = 512; cv.height = 128; var x = cv.getContext('2d');
    x.fillStyle = bg || '#0b6b3a'; x.fillRect(0, 0, 512, 128); x.strokeStyle = '#fff'; x.lineWidth = 6; x.strokeRect(6, 6, 500, 116);
    x.fillStyle = '#fff'; x.textAlign = 'center'; x.font = 'bold 44px Arial, sans-serif'; x.fillText(lines[0], 256, 58);
    x.font = 'bold 30px Arial, sans-serif'; if (lines[1]) x.fillText(lines[1], 256, 100);
    var t = new T.CanvasTexture(cv); if (T.SRGBColorSpace) t.colorSpace = T.SRGBColorSpace; return t;
  }
  function gantry(grp, gb, p, half, lines, facing) {
    var T = N.T(), nx = -p.tz, nz = p.tx, yaw = Math.atan2(p.tz, p.tx), h = 7.5;
    box(gb, p.x + nx * (half + 0.6), p.y + h / 2, p.z + nz * (half + 0.6), 0.25, h / 2, 0.25, yaw, RAIL);
    box(gb, p.x - nx * (half + 0.6), p.y + h / 2, p.z - nz * (half + 0.6), 0.25, h / 2, 0.25, yaw, RAIL);
    box(gb, p.x, p.y + h, p.z, 0.3, 0.3, half + 0.9, yaw, RAIL);
    var sign = new T.Mesh(new T.PlaneGeometry(9, 2.25), new T.MeshBasicMaterial({ map: signTexture(lines), side: T.DoubleSide, fog: true }));
    sign.position.set(p.x, p.y + h + 1.5, p.z); sign.rotation.y = Math.atan2(p.tx * facing, p.tz * facing); grp.add(sign);
  }

  B.build = function (E) {
    var T = N.T(), sc = N.scene(); if (!T || !sc) return false;
    B.remove();
    E = E || B.saEnd();
    var pts = B.path(E), lanes = BC.LANES_EACH_WAY || 2, lw = BC.LANE_WIDTH || 3.6, med = BC.MEDIAN == null ? 1.2 : BC.MEDIAN, walk = BC.WALKWAY || 2.4, RH = BC.RAIL_HEIGHT || 1.15;
    var wr = lanes * lw * 2 + med, h = wr / 2, hw = h + walk + 0.3, under = -1.4;
    var prof = [[-hw, under, FASC], [-hw, RH + 0.2, FASC], [-hw + 0.3, RH + 0.2, RAIL], [-hw + 0.3, 0.2, RAIL], [-h, 0.2, WALK], [-h, 0, CURB], [h, 0, ASPH], [h, 0.2, CURB], [hw - 0.3, 0.2, WALK], [hw - 0.3, RH + 0.2, RAIL], [hw, RH + 0.2, RAIL], [hw, under, FASC], [-hw, under, FASC]];
    var deck = new N.GB(); loft(deck, pts, prof);
    // lane markings (visual only)
    var mk = new N.GB(), y = 0.03;
    function line(o, w, col, dashed) { loft(mk, pts, [[o - w / 2, y, col], [o + w / 2, y, col]], dashed ? function (i) { return i % 3 !== 0; } : null); }
    line(-med / 2, 0.12, YEL); line(med / 2, 0.12, YEL); line(-h + 0.35, 0.15, WHT); line(h - 0.35, 0.15, WHT);
    for (var k = 1; k < lanes; k++) { line(-(med / 2 + lw * k), 0.12, WHT, true); line(med / 2 + lw * k, 0.12, WHT, true); }
    // piers over the water, lamps along both walkways
    var fx = new N.GB(), floor = CFG.SEA_FLOOR == null ? -8 : CFG.SEA_FLOOR, pe = BC.PIER_EVERY || 60, le = BC.LAMP_EVERY || 40, nextP = 0, nextL = 0, side = 1;
    pts.forEach(function (p, i) {
      var nx = -p.tz, nz = p.tx, yaw = Math.atan2(p.tz, p.tx);
      if (p.span && p.s >= nextP && i > 2 && i < pts.length - 3) {
        nextP = p.s + pe; var top = p.y + under, bot = floor, hh = (top - bot) / 2;
        if (hh > 0.5) { [-1, 1].forEach(function (sg) { box(fx, p.x + nx * sg * (h - 2), bot + hh, p.z + nz * sg * (h - 2), 1.1, hh, 1.1, yaw, FASC); }); box(fx, p.x, top - 0.6, p.z, 1.2, 0.6, h + 0.5, yaw, FASC); }
      }
      if (p.s >= nextL) {
        nextL = p.s + le / 2; side = -side; var o = side * (hw - 0.8), bx = p.x + nx * o, bz = p.z + nz * o, by = p.y + 0.2;
        box(fx, bx, by + 4.5, bz, 0.12, 4.5, 0.12, yaw, RAIL);
        box(fx, bx - nx * side * 1.1, by + 9, bz - nz * side * 1.1, 0.1, 0.08, 1.2, yaw + Math.PI / 2, RAIL);
        var lb = fx.p.length / 3; box(fx, bx - nx * side * 2.1, by + 8.85, bz - nz * side * 2.1, 0.35, 0.12, 0.6, yaw + Math.PI / 2, [1.2, 1.15, 0.95]);
      }
    });
    var grp = new T.Group(); grp.name = 'RR_NYC_BRIDGE';
    var mat = N.mats.bridge || (N.mats.bridge = new T.MeshBasicMaterial({ vertexColors: true, fog: true, side: T.DoubleSide }));
    [deck, mk, fx].forEach(function (g) { if (!g.empty()) grp.add(new T.Mesh(g.geometry(), mat)); });
    // gantries: entering New York (seen from San Andreas) and entering San Andreas (seen from New York)
    var sg = new N.GB(), iSA = pts.length - Math.round((BC.LAND_RAMP || 45) / 5) - 2, iNY = Math.round((BC.LAND_RAMP || 45) / 5) + 2;
    var usB = N.US && N.US.enabled;
    gantry(grp, sg, pts[Math.max(0, iSA)], hw, usB ? ['UNITED STATES', 'New York City  \u2192  east'] : ['NEW YORK CITY', 'Manhattan  \u2193  Harlem / Midtown'], 1);
    gantry(grp, sg, pts[Math.min(pts.length - 1, iNY)], hw, usB ? ['SAN ANDREAS', 'Las Venturas  \u2190  Los Santos'] : ['SAN ANDREAS', 'Los Santos  \u2191  Santa Maria Beach'], -1);
    if (!sg.empty()) grp.add(new T.Mesh(sg.geometry(), mat));
    sc.add(grp); grp.children.forEach(function (o) { o.matrixAutoUpdate = false; o.updateMatrix(); }); grp.updateMatrixWorld(true);
    B.group = grp; B.pts = pts; B.end = E; B.width = hw * 2;
    B.col = N.addStatic(new Float32Array(deck.p), deck.i, 'bridge');
    B.built = !!B.col;
    N.say('bridge: ' + Math.round(pts[pts.length - 1].s) + ' m, SA end ' + E.src + ' at GTA ' + JSON.stringify(N.e2gta(E)) + (B.col ? '' : ' (NO COLLIDER)'));
    return B.built;
  };
  B.remove = function () {
    if (B.group) { if (B.group.parent) B.group.parent.remove(B.group); B.group.traverse(function (o) { if (o.geometry) o.geometry.dispose(); if (o.material && o.material !== N.mats.bridge) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } }); }
    N.removeStatic(B.col); B.group = null; B.col = null; B.built = false;
  };
  // distance (m) from an engine point to the bridge centreline, and the nearest sample
  B.near = function (x, z) {
    var best = 1e9, bi = -1; (B.pts || []).forEach(function (p, i) { var d = Math.hypot(p.x - x, p.z - z); if (d < best) { best = d; bi = i; } });
    return { d: best, i: bi, p: bi >= 0 ? B.pts[bi] : null };
  };
  // auto-find the San Andreas landing once San Andreas collision is loaded near it
  B.maybeSearch = function (pos) {
    var st = store(); if (st.usBridgeEnd || (BC.SA_END && !(N.US && N.US.enabled)) || B.searched) return;
    var f = B.saEnd(); if (Math.hypot(pos.x - f.x, pos.z - f.z) > 500) return;
    B.tries = (B.tries || 0) + 1; var r = B.search();
    if (r) { B.searched = true; st.usBridgeEnd = r; N.saveStore(); N.say('bridge landing found on San Andreas at GTA ' + JSON.stringify(N.e2gta(r))); if (Math.hypot(r.x - B.end.x, r.z - B.end.z) > 5 || Math.abs(r.y - B.end.y) > 1) B.build(r); }
    else if (B.tries > 40) B.searched = true;
  };
})();
