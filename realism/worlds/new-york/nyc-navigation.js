/* Realism Roleplay: New York City region, navigation (v7.8).
 * Region + district + street name readout, entering/leaving notices, NYC drawn on the radar and on
 * the San Andreas map edge, a full New York map (key N) with landmarks, and turn-by-turn-free GPS
 * routes along the source's real road graph (one-way streets respected when possible).
 */
(function () {
  'use strict';
  var N = window.RRNYC; if (!N || N.NAV) return;
  var V = N.NAV = { route: null, dest: null };
  var CFG = N.cfg;
  function title(s) { return String(s || '').toLowerCase().replace(/\b([a-z])/g, function (m) { return m.toUpperCase(); }).replace(/\b(\d+)(St|Nd|Rd|Th)\b/g, function (m, a, b) { return a + b.toLowerCase(); }); }

  // ---------------- where am I ----------------
  V.region = function (pos) {
    if (!pos || !N.loaded) return null;
    var s = N.e2s(pos.x, pos.z), cut = N.geo.frame.cutZ || -7090;
    if (N.B && N.B.pts) { var nb = N.B.near(pos.x, pos.z); if (nb.d < (N.B.width || 24) && nb.p && !nb.p.land) return { area: 'bridge', name: 'San Andreas - New York Bridge', s: s }; if (nb.d < 30 && nb.p && nb.p.land === 'sa') return { area: 'bridge', name: 'Bridge approach (San Andreas)', s: s }; }
    var dn = N.D && N.D.where ? N.D.where(s) : null; // v8.4: the rebuilt sides and their bridges
    if (dn) return { area: 'nyc', name: dn, s: s };
    if (s.z < cut - 5 || s.z > 9500 || s.x < -4000 || s.x > 6000) return null;
    return { area: 'nyc', name: 'New York City', s: s };
  };
  var streetZ = null;
  function streetAt(z) { // nearest numbered street
    if (!streetZ) streetZ = (N.geo.streets || []).slice().sort(function (a, b) { return b[1] - a[1]; });
    var best = null, bd = 1e9; for (var i = 0; i < streetZ.length; i++) { var d = Math.abs(streetZ[i][1] - z); if (d < bd) { bd = d; best = streetZ[i]; } }
    return best && bd < 400 ? best[0] : null;
  }
  function zOf(n) { var a = (N.geo.streets || []).filter(function (s) { return s[0] === n; })[0]; return a ? a[1] : null; }
  V.district = function (s) {
    var G = N.geo, lm = G.landmarks || {}, k, best = null, bd = 140;
    for (k in lm) { var d = Math.hypot(lm[k].x - s.x, lm[k].z - s.z); if (d < bd) { bd = d; best = k; } }
    if (best) return best;
    var pl = G.plazas || []; for (var i = 0; i < pl.length; i++) { var p = pl[i], mx = (p.a[0] + p.b[0]) / 2, mz = (p.a[1] + p.b[1]) / 2; if (Math.hypot(mx - s.x, mz - s.z) < 180) return p.name; }
    var cp = G.centralPark && G.centralPark.bounds; if (cp && s.x > cp.minX && s.x < cp.maxX && s.z > cp.minZ && s.z < cp.maxZ) return 'Central Park';
    var n = streetAt(s.z), z1 = zOf(1), z14 = zOf(14), z34 = zOf(34), z59 = zOf(59), z110 = zOf(110);
    if (z1 != null && s.z > z1 + 60) return s.z > 5000 ? 'Financial District' : (s.x < -300 ? 'Tribeca / SoHo' : 'Lower East Side');
    if (z14 != null && s.z > z14) return s.x < 0 ? 'Greenwich Village' : 'East Village';
    if (z34 != null && s.z > z34) return s.x < -500 ? 'Chelsea' : (s.x < 300 ? 'Flatiron' : 'Gramercy');
    if (z59 != null && s.z > z59) return s.x < -700 ? "Hell's Kitchen" : (s.x > 200 ? 'Midtown East' : 'Midtown');
    if (z110 != null && s.z > z110) return s.x < -845 ? 'Upper West Side' : 'Upper East Side';
    return n && n >= 110 ? 'Harlem' : 'Upper Manhattan';
  };
  V.streetName = function (s) {
    var S = N.S; if (!S || !S.chunks) return null; var C = CFG.CHUNK || 250, ix = Math.floor(s.x / C), iz = Math.floor(s.z / C), best = null, bd = 25;
    for (var dx = -1; dx <= 1; dx++) for (var dz = -1; dz <= 1; dz++) {
      var c = S.chunks[(ix + dx) + ',' + (iz + dz)]; if (!c) continue;
      c.r.forEach(function (ri) { var r = N.geo.roads[ri], p = r[4]; for (var i = 0; i + 3 < p.length; i += 2) { var d = segDist(s.x, s.z, p[i], p[i + 1], p[i + 2], p[i + 3]); if (d < bd) { bd = d; best = r[0]; } } });
    }
    return best ? title(best) : null;
  };
  function segDist(px, pz, ax, az, bx, bz) { var dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz, t = L ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / L)) : 0; return Math.hypot(px - ax - dx * t, pz - az - dz * t); }

  // ---------------- HUD pill + notices ----------------
  var pill = null, lastArea = null, toastT = 0;
  function ui() {
    if (pill) return pill; pill = document.createElement('div'); pill.id = 'rr-nyc-pill';
    pill.style.cssText = 'position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:40;pointer-events:none;font:600 13px system-ui,sans-serif;color:#fff;background:rgba(10,14,20,.72);padding:5px 12px;border-radius:14px;display:none;white-space:nowrap;text-shadow:0 1px 2px #000';
    document.body.appendChild(pill);
    var t = document.createElement('div'); t.id = 'rr-nyc-toast';
    t.style.cssText = 'position:fixed;top:22%;left:50%;transform:translateX(-50%);z-index:41;pointer-events:none;font:800 34px Georgia,serif;color:#fff;text-shadow:0 2px 8px #000;opacity:0;transition:opacity .8s;text-align:center';
    document.body.appendChild(t); V.toastEl = t; return pill;
  }
  function toast(a, b) { ui(); var t = V.toastEl; t.innerHTML = a + (b ? '<div style="font:600 16px system-ui,sans-serif;margin-top:4px">' + b + '</div>' : ''); t.style.opacity = '1'; toastT = performance.now(); setTimeout(function () { if (performance.now() - toastT >= 3900) t.style.opacity = '0'; }, 4000); }
  V.hud = function (pos) {
    ui(); var r = V.region(pos);
    var area = r ? r.area : null;
    if (area !== lastArea) {
      if (area === 'nyc' && lastArea !== 'nyc') toast('New York City', 'Manhattan');
      else if (area === 'bridge' && lastArea === null) toast('San Andreas - New York Bridge', 'New York City ahead');
      else if (!area && lastArea) toast('San Andreas', 'Los Santos');
      lastArea = area;
    }
    if (!r) { pill.style.display = 'none'; V.where = null; return null; }
    var txt = r.name;
    if (r.area === 'nyc') { var d = V.district(r.s), st = V.streetName(r.s); txt = 'New York City \u00b7 ' + d + (st ? ' \u00b7 ' + st : ''); }
    if (V.route) { var dd = Math.round(V.routeLeft(pos)); txt += '  \u2192 ' + V.dest.name + ' ' + (dd > 999 ? (dd / 1000).toFixed(1) + ' km' : dd + ' m'); }
    pill.textContent = txt; pill.style.display = ''; V.where = txt; return r;
  };

  // ---------------- routing on the source road graph ----------------
  var graph = null;
  function buildGraph() {
    // N.geo.nav: the street network split where streets cross (made from the source's street centrelines)
    if (graph) return graph; var R = N.geo.nav, n = R.nodes.length / 2, adj = [], adjU = [];
    for (var i = 0; i < n; i++) { adj.push([]); adjU.push([]); }
    for (var k = 0; k < R.edges.length; k += 5) {
      var a = R.edges[k], b = R.edges[k + 1], e = { a: a, b: b, len: R.edges[k + 2], road: R.edges[k + 3], pts: [R.nodes[a * 2], R.nodes[a * 2 + 1], R.nodes[b * 2], R.nodes[b * 2 + 1]] }, d = R.edges[k + 4];
      if (d !== -1) adj[a].push({ to: b, e: e, fwd: true }); if (d !== 1) adj[b].push({ to: a, e: e, fwd: false });
      adjU[a].push({ to: b, e: e, fwd: true }); adjU[b].push({ to: a, e: e, fwd: false });
    }
    graph = { n: n, adj: adj, adjU: adjU, nodes: R.nodes }; return graph;
  }
  function nearestNode(s) { var g = buildGraph(), best = -1, bd = 1e18; for (var i = 0; i < g.n; i++) { if (!g.adjU[i].length) continue; var d = (g.nodes[i * 2] - s.x) * (g.nodes[i * 2] - s.x) + (g.nodes[i * 2 + 1] - s.z) * (g.nodes[i * 2 + 1] - s.z); if (d < bd) { bd = d; best = i; } } return best; }
  function dijkstra(a, b, adj) {
    var g = buildGraph(), dist = new Float64Array(g.n).fill(Infinity), prev = new Array(g.n), done = new Uint8Array(g.n), heap = [[0, a]]; dist[a] = 0;
    function push(x) { heap.push(x); var i = heap.length - 1; while (i) { var p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; var t = heap[p]; heap[p] = heap[i]; heap[i] = t; i = p; } }
    function pop() { var top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; var i = 0; for (;;) { var l = i * 2 + 1, r = l + 1, m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; var t = heap[m]; heap[m] = heap[i]; heap[i] = t; i = m; } } return top; }
    heap = []; push([0, a]);
    while (heap.length) { var cur = pop(), u = cur[1]; if (done[u]) continue; done[u] = 1; if (u === b) break; adj[u].forEach(function (x) { var nd = dist[u] + x.e.len; if (nd < dist[x.to]) { dist[x.to] = nd; prev[x.to] = x; push([nd, x.to]); } }); }
    if (!isFinite(dist[b])) return null;
    var line = [], u2 = b; while (u2 !== a) { var x = prev[u2], p = x.e.pts.slice(); if (!x.fwd) { var r = []; for (var k = p.length - 2; k >= 0; k -= 2) r.push(p[k], p[k + 1]); p = r; } line = p.concat(line.slice(2)); u2 = x.fwd ? x.e.a : x.e.b; }
    return { pts: line, len: dist[b] };
  }
  // v9.7: a route from anywhere: San Andreas -> the Las Venturas bridge -> the highway -> New York's streets (or back)
  function hwSrc(fromEnd) { var h = N.US && N.US.highway; if (!h || !h.pts) return null; var o = []; h.pts.forEach(function (p) { var q = N.e2s(p.x, p.z); o.push(q.x, q.z); }); if (fromEnd) { var r = []; for (var i = o.length - 2; i >= 0; i -= 2) r.push(o[i], o[i + 1]); return r; } return o; }
  function bridgeSrc() { if (!N.B || !N.B.pts) return []; var o = []; for (var i = N.B.pts.length - 1; i >= 0; i--) { var q = N.e2s(N.B.pts[i].x, N.B.pts[i].z); o.push(q.x, q.z); } return o; } // San Andreas end first
  function plen(a) { var l = 0; for (var i = 2; i < a.length; i += 2) l += Math.hypot(a[i] - a[i - 2], a[i + 1] - a[i - 1]); return l; }
  function inCity(pos) { var r = V.region(pos); return !!(r && r.area === 'nyc'); }
  V.routeTo = function (s, name) {
    var pos = N.pos(); if (!pos) return 'No player position yet.';
    var U = N.US;
    if (s && s.sa) { // to San Andreas
      var hw = hwSrc(true); if (!hw) return 'The highway is not built yet.';
      var head = [], from = N.e2s(pos.x, pos.z);
      if (inCity(pos)) { var na0 = nearestNode(from), nb0 = nearestNode({ x: hw[0], z: hw[1] }); var r0 = na0 >= 0 && nb0 >= 0 ? (dijkstra(na0, nb0, buildGraph().adj) || dijkstra(na0, nb0, buildGraph().adjU)) : null; head = r0 ? r0.pts : [from.x, from.z]; }
      else { var nh = U.hwNear(pos.x, pos.z); var q0 = N.e2s(nh.x, nh.z); head = [from.x, from.z, q0.x, q0.z]; var cut = nh.i * 2, hp = hwSrc(false); hw = []; for (var k = cut; k >= 0; k -= 2) hw.push(hp[k], hp[k + 1]); }
      var b = bridgeSrc().slice().reverse(), br = []; for (var j = 0; j < b.length; j += 2) br.push(b[j + 1], b[j]);
      var pts = head.concat(hw, br); V.route = { pts: pts, len: plen(pts), oneWay: true, cross: true }; V.dest = { s: { x: pts[pts.length - 2], z: pts[pts.length - 1] }, name: name };
      return 'Route to ' + name + ': ' + (plen(pts) / 1000).toFixed(1) + ' km, over the highway and the Las Venturas bridge.';
    }
    if (U && U.highway && !inCity(pos) && N.distToNyc(pos) > 400) { // to New York from outside it
      var hwp = hwSrc(false), endS = { x: hwp[hwp.length - 2], z: hwp[hwp.length - 1] }, nA = nearestNode(endS), nB = nearestNode(s);
      var rc = nA >= 0 && nB >= 0 ? (dijkstra(nA, nB, buildGraph().adj) || dijkstra(nA, nB, buildGraph().adjU)) : null; if (!rc) return 'No road route to ' + name + '.';
      var me = N.e2s(pos.x, pos.z), pre;
      if (U.outsideSA(pos.x, pos.z) <= 2) pre = [me.x, me.z].concat(bridgeSrc(), hwp);
      else { var nh2 = U.hwNear(pos.x, pos.z), q2 = N.e2s(nh2.x, nh2.z); pre = [me.x, me.z, q2.x, q2.z].concat(hwp.slice((nh2.i + 1) * 2)); }
      var all = pre.concat(rc.pts); V.route = { pts: all, len: plen(all), oneWay: true, cross: true }; V.dest = { s: s, name: name };
      return 'Route to ' + name + ': ' + (plen(all) / 1000).toFixed(1) + ' km' + (U.outsideSA(pos.x, pos.z) <= 2 ? ': head for the bridge on Las Venturas\' east shore, then the highway east' : ' along the highway') + '.';
    }
    var from = N.e2s(pos.x, pos.z), na = nearestNode(from), nb = nearestNode(s); if (na < 0 || nb < 0) return 'No roads found there.';
    var r = dijkstra(na, nb, buildGraph().adj), oneWay = true; if (!r) { r = dijkstra(na, nb, buildGraph().adjU); oneWay = false; }
    if (!r) return 'No road route to ' + name + ' (it may be on a separate road network, like a park drive).';
    V.route = { pts: r.pts, len: r.len, oneWay: oneWay }; V.dest = { s: s, name: name };
    return 'Route to ' + name + ': ' + (r.len > 999 ? (r.len / 1000).toFixed(1) + ' km' : Math.round(r.len) + ' m') + (oneWay ? '' : ' (ignores one-way streets: no legal route found)') + '.';
  };
  V.clearRoute = function () { V.route = null; V.dest = null; };
  V.routeLeft = function (pos) {
    if (!V.route) return 0; var s = N.e2s(pos.x, pos.z), p = V.route.pts, bi = 0, bd = 1e9;
    for (var i = 0; i < p.length; i += 2) { var d = Math.hypot(p[i] - s.x, p[i + 1] - s.z); if (d < bd) { bd = d; bi = i; } }
    var left = 0; for (var k = bi; k + 3 < p.length; k += 2) left += Math.hypot(p[k + 2] - p[k], p[k + 3] - p[k + 1]);
    if (Math.hypot(V.dest.s.x - s.x, V.dest.s.z - s.z) < 30) { toast('Arrived', V.dest.name); V.clearRoute(); }
    return left;
  };
  V.places = function () {
    var G = N.geo, out = [];
    Object.keys(G.landmarks || {}).forEach(function (k) { out.push({ name: k, x: G.landmarks[k].x, z: G.landmarks[k].z }); });
    (G.plazas || []).forEach(function (p) { out.push({ name: p.name, x: (p.a[0] + p.b[0]) / 2, z: (p.a[1] + p.b[1]) / 2 }); });
    ((G.centralPark && G.centralPark.sites) || []).forEach(function (p) { out.push({ name: p.name, x: p.x, z: p.z }); });
    (G.parks || []).forEach(function (p) { if (p[1] >= 5 && p[2] && p[2][0]) { var r = p[2][0], x = 0, z = 0, n = r.length / 2; for (var i = 0; i < r.length; i += 2) { x += r[i]; z += r[i + 1]; } out.push({ name: p[0], x: x / n, z: z / n }); } });
    var pt = G.points || {}; if (pt.pier17) out.push({ name: 'Pier 17 (East River waterfront)', x: pt.pier17[0], z: pt.pier17[1] });
    if (pt.castleClinton) out.push({ name: 'Battery Park / Castle Clinton', x: pt.castleClinton[0], z: pt.castleClinton[1] });
    if (N.B && N.B.pts && N.US && N.US.highway) { var sae = N.B.pts[N.B.pts.length - 1], sq = N.e2s(sae.x, sae.z); out.unshift({ name: 'San Andreas (Las Venturas bridge)', x: sq.x, z: sq.z, sa: true }); }
    return out;
  };
  V.find = function (q) { q = String(q || '').toLowerCase().trim(); var all = V.places(), f = function (t) { return all.filter(t)[0]; }; return f(function (p) { return p.name.toLowerCase() === q; }) || f(function (p) { return p.name.toLowerCase().indexOf(q) === 0; }) || f(function (p) { return p.name.toLowerCase().indexOf(q) >= 0; }) || null; };

  // ---------------- radar ----------------
  var blockIdx = null;
  function blocksNear(s, r) {
    if (!blockIdx) { blockIdx = {}; N.geo.blocks.forEach(function (b, i) { var x = 0, z = 0, n = b.length / 2; for (var k = 0; k < b.length; k += 2) { x += b[k]; z += b[k + 1]; } var key = Math.floor(x / n / 200) + ',' + Math.floor(z / n / 200); (blockIdx[key] = blockIdx[key] || []).push(i); }); }
    var out = [], c = Math.ceil(r / 200), ix = Math.floor(s.x / 200), iz = Math.floor(s.z / 200);
    for (var dx = -c; dx <= c; dx++) for (var dz = -c; dz <= c; dz++) { var a = blockIdx[(ix + dx) + ',' + (iz + dz)]; if (a) out = out.concat(a); }
    return out;
  }
  function polyPx(ctx, flat, toPx) { var ok = false; for (var i = 0; i < flat.length; i += 2) { var e = N.s2e(flat[i], flat[i + 1]), p = toPx({ x: e.x, z: e.z }); if (!p) continue; if (!ok) { ctx.moveTo(p.x, p.y); ok = true; } else ctx.lineTo(p.x, p.y); } if (ok) ctx.closePath(); }
  V.radar = function (ctx, toPx) {
    var pos = N.pos(); if (!pos || !N.loaded) return; var s = N.e2s(pos.x, pos.z);
    // v9.7: one map for both worlds: the highway, the bridge and the GPS route show on the radar everywhere
    try {
      var hw = N.US && N.US.highway; if (hw && hw.pts) { ctx.save(); ctx.strokeStyle = 'rgba(205,205,195,.95)'; ctx.lineWidth = 5; ctx.beginPath(); hw.pts.forEach(function (p, i) { var q = toPx({ x: p.x, z: p.z }); if (!q) return; if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); }); ctx.stroke(); ctx.restore(); }
      if (N.distToNyc && N.distToNyc(pos) > 2500) {
        if (N.B && N.B.pts) { ctx.save(); ctx.strokeStyle = 'rgba(210,210,200,.95)'; ctx.lineWidth = 4; ctx.beginPath(); N.B.pts.forEach(function (p, i) { var q = toPx({ x: p.x, z: p.z }); if (!q) return; if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); }); ctx.stroke(); ctx.restore(); }
        if (V.route) { ctx.save(); ctx.strokeStyle = '#c63df0'; ctx.lineWidth = 3.5; ctx.beginPath(); var rp = V.route.pts, f0 = true; for (var ri = 0; ri < rp.length; ri += 2) { var re = N.s2e(rp[ri], rp[ri + 1]), rq = toPx({ x: re.x, z: re.z }); if (!rq) continue; if (f0) { ctx.moveTo(rq.x, rq.y); f0 = false; } else ctx.lineTo(rq.x, rq.y); } ctx.stroke(); ctx.restore(); }
        return;
      }
    } catch (e) {}
    ctx.save();
    try {
      ctx.fillStyle = 'rgba(70,72,78,.9)'; ctx.beginPath(); (N.S.lands || []).forEach(function (r) { polyPx(ctx, r, toPx); }); ctx.fill();
      ctx.fillStyle = 'rgba(150,148,140,.95)'; ctx.beginPath(); blocksNear(s, 500).forEach(function (i) { polyPx(ctx, N.geo.blocks[i], toPx); }); ctx.fill();
      if (N.D && N.D.mapDraw) N.D.mapDraw(ctx, function (sx, sz) { var e = N.s2e(sx, sz), q = toPx({ x: e.x, z: e.z }); return q ? [q.x, q.y] : [-9999, -9999]; }, 1, { x0: s.x - 500, x1: s.x + 500, z0: s.z - 500, z1: s.z + 500 }); // v8.4 sides
      if (N.B && N.B.pts) { ctx.strokeStyle = 'rgba(210,210,200,.95)'; ctx.lineWidth = 4; ctx.beginPath(); N.B.pts.forEach(function (p, i) { var q = toPx({ x: p.x, z: p.z }); if (!q) return; if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); }); ctx.stroke(); }
      if (V.route) { ctx.strokeStyle = '#c63df0'; ctx.lineWidth = 3.5; ctx.beginPath(); var p = V.route.pts, f = true; for (var i = 0; i < p.length; i += 2) { var e = N.s2e(p[i], p[i + 1]), q = toPx({ x: e.x, z: e.z }); if (!q) continue; if (f) { ctx.moveTo(q.x, q.y); f = false; } else ctx.lineTo(q.x, q.y); } ctx.stroke(); }
    } catch (e) {}
    ctx.restore();
  };
  // the San Andreas full map: NYC lies south of its bottom edge, so draw the bridge and a pointer there
  V.saMap = function (ctx, wx, wy, sc) {
    if (!N.loaded) return;
    function px(e) { return { x: ((e.x + 3000) / 6000 - wx) * sc, y: ((e.z + 3000) / 6000 - wy) * sc }; }
    ctx.save();
    try {
      if (N.B && N.B.pts) { ctx.strokeStyle = '#d8d8cc'; ctx.lineWidth = 3; ctx.beginPath(); N.B.pts.forEach(function (p, i) { var q = px(p); if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); }); ctx.stroke(); }
      ctx.fillStyle = 'rgba(70,72,78,.85)'; ctx.beginPath(); (N.S.lands || []).forEach(function (r) { for (var i = 0; i < r.length; i += 2) { var e = N.s2e(r[i], r[i + 1]), q = px(e); if (!i) ctx.moveTo(q.x, q.y); else ctx.lineTo(q.x, q.y); } ctx.closePath(); }); ctx.fill();
      var a = px({ x: N.X.ax, z: N.X.az }); ctx.font = 'bold 13px system-ui,sans-serif'; ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.textAlign = 'center';
      ctx.strokeText('NEW YORK CITY \u2193  (press N for its map)', a.x, a.y + 18); ctx.fillText('NEW YORK CITY \u2193  (press N for its map)', a.x, a.y + 18);
    } catch (e) {}
    ctx.restore();
  };

  // ---------------- full New York map (key N) ----------------
  var M = { open: false, zoom: 0.12, cx: 0, cz: -500 };
  function mapEl() {
    if (M.el) return M.el;
    var el = document.createElement('div'); el.id = 'rr-nyc-map';
    el.style.cssText = 'position:fixed;inset:4vh 4vw;z-index:60;background:#1c2a33;border-radius:12px;box-shadow:0 10px 40px #000a;display:none;overflow:hidden;font:13px system-ui,sans-serif;color:#fff';
    el.innerHTML = '<canvas style="width:100%;height:100%;display:block;touch-action:none"></canvas>' +
      '<div style="position:absolute;top:8px;left:12px;font-weight:700;font-size:16px;text-shadow:0 1px 3px #000">Map: San Andreas, the highway and New York <span style="font-weight:400;font-size:12px;opacity:.8">drag to move, wheel to zoom, click a street to set a route</span></div>' +
      '<button data-x style="position:absolute;top:8px;right:10px;background:#000a;color:#fff;border:1px solid #fff5;border-radius:8px;padding:4px 10px;cursor:pointer">Close (N)</button>' +
      '<div data-list style="position:absolute;top:40px;right:10px;bottom:40px;width:210px;overflow:auto;background:#0009;border-radius:8px;padding:6px"></div>' +
      '<div style="position:absolute;left:12px;bottom:8px;font-size:11px;opacity:.75">Map data: NYC Open Data; \u00a9 OpenStreetMap contributors (ODbL). City data from slop-newyork (MIT).</div>';
    document.body.appendChild(el); M.el = el; M.cv = el.querySelector('canvas');
    el.querySelector('[data-x]').onclick = function () { V.toggleMap(false); };
    var list = el.querySelector('[data-list]');
    list.innerHTML = '<div style="font-weight:700;margin:2px 4px 6px">Places</div>';
    V.places().forEach(function (p) {
      var b = document.createElement('div'); b.textContent = p.name; b.style.cssText = 'padding:4px 6px;border-radius:6px;cursor:pointer';
      b.onmouseenter = function () { b.style.background = '#fff2'; }; b.onmouseleave = function () { b.style.background = ''; };
      b.onclick = function () { M.cx = p.x; M.cz = p.z; var msg = V.routeTo({ x: p.x, z: p.z, sa: p.sa }, p.name); N.chat(msg); draw(); };
      list.appendChild(b);
    });
    var drag = null;
    M.cv.addEventListener('pointerdown', function (e) { drag = { x: e.clientX, y: e.clientY, cx: M.cx, cz: M.cz, moved: false }; M.cv.setPointerCapture(e.pointerId); });
    M.cv.addEventListener('pointermove', function (e) { if (!drag) return; var dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true; M.cx = drag.cx - dx / M.zoom; M.cz = drag.cz - dy / M.zoom; draw(); });
    M.cv.addEventListener('pointerup', function (e) {
      if (drag && !drag.moved) { var r = M.cv.getBoundingClientRect(), x = M.cx + (e.clientX - r.left - r.width / 2) / M.zoom, z = M.cz + (e.clientY - r.top - r.height / 2) / M.zoom, st = V.streetName({ x: x, z: z }) || 'the marked spot'; N.chat(V.routeTo({ x: x, z: z }, st)); draw(); }
      drag = null;
    });
    M.cv.addEventListener('wheel', function (e) { e.preventDefault(); M.zoom = Math.max(0.004, Math.min(2.5, M.zoom * (e.deltaY < 0 ? 1.2 : 1 / 1.2))); draw(); }, { passive: false });
    return el;
  }
  // the map is drawn in the source frame: Manhattan grid up = uptown (towards the bridge and San Andreas)
  function draw() {
    if (!M.open) return; var cv = M.cv, r = cv.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr); var x = cv.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0);
    var W = r.width, H = r.height, z = M.zoom; function P(sx, sz) { return [W / 2 + (sx - M.cx) * z, H / 2 + (sz - M.cz) * z]; }
    function poly(f, fill) { x.beginPath(); for (var i = 0; i < f.length; i += 2) { var p = P(f[i], f[i + 1]); if (!i) x.moveTo(p[0], p[1]); else x.lineTo(p[0], p[1]); } x.closePath(); x.fillStyle = fill; x.fill(); }
    x.fillStyle = '#1c2a33'; x.fillRect(0, 0, W, H);
    try { // v9.7: the whole map: the United States land, San Andreas, the highway
      var U = N.US; function eFlat(r) { var o = []; for (var i = 0; i < r.length; i += 2) { var q = N.e2s(r[i], r[i + 1]); o.push(q.x, q.z); } return o; }
      if (U && U.ring) { if (!M.ring) M.ring = eFlat(U.ring()); poly(M.ring, '#56524a'); }
      var sb = (N.cfg.US || {}).SA_BOX || { x0: -3000, y0: -3000, x1: 3000, y1: 3000 }; var saP = eFlat([sb.x0, -sb.y0, sb.x1, -sb.y0, sb.x1, -sb.y1, sb.x0, -sb.y1]); poly(saP, '#4e6a46');
      var sc0 = N.e2s(0, 0), sq = P(sc0.x, sc0.z); x.fillStyle = '#fff'; x.font = 'bold 14px system-ui'; x.textAlign = 'center'; x.fillText('SAN ANDREAS', sq[0], sq[1]);
      if (U && U.highway) { x.strokeStyle = '#d9d6c8'; x.lineWidth = Math.max(2, 24 * z); x.beginPath(); U.highway.pts.forEach(function (p, i) { var q = N.e2s(p.x, p.z), w = P(q.x, q.z); if (i) x.lineTo(w[0], w[1]); else x.moveTo(w[0], w[1]); }); x.stroke(); var mid = U.highway.pts[3], mq = N.e2s(mid.x, mid.z), mw = P(mq.x, mq.z); x.fillStyle = '#ffd34d'; x.fillText('Highway to New York', mw[0], mw[1] - 8); }
    } catch (e) {}
    (N.S.lands || []).forEach(function (f) { poly(f, '#3b3d42'); });
    var G = N.geo; G.blocks.forEach(function (f) { poly(f, '#8c8a84'); });
    if (N.D && N.D.mapDraw) N.D.mapDraw(x, P, z, { x0: M.cx - W / 2 / z, x1: M.cx + W / 2 / z, z0: M.cz - H / 2 / z, z1: M.cz + H / 2 / z }); // v8.4 sides
    (G.parks || []).forEach(function (p) { (p[2] || []).forEach(function (f) { poly(f, '#4f7a42'); }); });
    if (G.centralPark) { if (G.centralPark.outline) poly(G.centralPark.outline, '#4f7a42'); (G.centralPark.water || []).forEach(function (w) { if (w.ring) poly(w.ring, '#2b5266'); }); }
    if (z > 0.35) { x.strokeStyle = '#ffffff22'; x.lineWidth = 1; G.roads.forEach(function (rd) { var p = rd[4]; x.beginPath(); for (var i = 0; i < p.length; i += 2) { var q = P(p[i], p[i + 1]); if (!i) x.moveTo(q[0], q[1]); else x.lineTo(q[0], q[1]); } x.stroke(); }); }
    if (N.B && N.B.pts) { x.strokeStyle = '#e0e0d4'; x.lineWidth = Math.max(2, 22 * z); x.beginPath(); N.B.pts.forEach(function (p, i) { var s = N.e2s(p.x, p.z), q = P(s.x, s.z); if (i) x.lineTo(q[0], q[1]); else x.moveTo(q[0], q[1]); }); x.stroke(); var e = N.B.pts[N.B.pts.length - 1], se = N.e2s(e.x, e.z), qe = P(se.x, se.z); x.fillStyle = '#fff'; x.font = 'bold 12px system-ui'; x.textAlign = 'center'; x.fillText('to San Andreas', qe[0], qe[1] - 8); }
    if (V.route) { x.strokeStyle = '#d14af5'; x.lineWidth = 4; x.beginPath(); var rp = V.route.pts; for (var i = 0; i < rp.length; i += 2) { var q = P(rp[i], rp[i + 1]); if (!i) x.moveTo(q[0], q[1]); else x.lineTo(q[0], q[1]); } x.stroke(); }
    x.textAlign = 'center'; x.font = (z > 0.3 ? 'bold 12px' : 'bold 10px') + ' system-ui';
    V.places().forEach(function (p) { if (z < 0.1 && !G.landmarks[p.name]) return; var q = P(p.x, p.z); x.fillStyle = '#ffd34d'; x.beginPath(); x.arc(q[0], q[1], 3.5, 0, 7); x.fill(); x.lineWidth = 3; x.strokeStyle = '#000c'; x.strokeText(p.name, q[0], q[1] - 7); x.fillStyle = '#fff'; x.fillText(p.name, q[0], q[1] - 7); });
    if (z > 0.2) (G.avenues || []).forEach(function (a) { var q = P(a[1], Math.max(a[2], Math.min(a[3], M.cz))); x.save(); x.translate(q[0], q[1]); x.rotate(-Math.PI / 2); x.fillStyle = '#fffc'; x.font = '11px system-ui'; x.fillText(a[0], 0, -4); x.restore(); });
    var pos = N.pos(); if (pos) { var s = N.e2s(pos.x, pos.z), q = P(s.x, s.z), hd = N.heading() - N.X.theta; x.save(); x.translate(q[0], q[1]); x.rotate(hd); x.fillStyle = '#fff'; x.strokeStyle = '#000'; x.lineWidth = 2; x.beginPath(); x.moveTo(0, -11); x.lineTo(7, 8); x.lineTo(0, 4); x.lineTo(-7, 8); x.closePath(); x.fill(); x.stroke(); x.restore(); }
  }
  V.toggleMap = function (on) {
    mapEl(); M.open = on == null ? !M.open : !!on; M.el.style.display = M.open ? '' : 'none';
    if (M.open) { var pos = N.pos(); if (pos) { var s = N.e2s(pos.x, pos.z); M.cx = s.x; M.cz = s.z; if (N.distToNyc(pos) > 3000) M.zoom = Math.min(M.zoom, 0.02); } try { document.exitPointerLock && document.exitPointerLock(); } catch (e) {} draw(); if (!M.timer) M.timer = setInterval(draw, 1000); }
    else if (M.timer) { clearInterval(M.timer); M.timer = null; }
  };
  window.addEventListener('keydown', function (e) {
    if (e.code !== (CFG.MAP_KEY || 'KeyN') || e.repeat) return;
    var t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (!N.loaded) return; var pos = N.pos(); if (!M.open && !pos) return;
    e.preventDefault(); e.stopPropagation(); V.toggleMap();
  }, true);
})();
