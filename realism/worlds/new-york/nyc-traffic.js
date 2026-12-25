/* Realism Roleplay: New York City region, street network + traffic (v7.8).
 * Cars drive the New York street network (N.geo.nav: the source's street centrelines split where streets
 * cross, one-way streets kept). Lanes come from each street's width and lane count, cars keep to the right,
 * follow the car ahead (IDM car-following), stop at red lights (avenues and cross streets take turns, like the
 * source's signalPhase), wait when the street they turn into is full, brake for pedestrians and for you.
 * Numbers follow js/traffic.js where it has them (spawn 250 m, retire 380 m, FLEET_MIX, paints).
 * Rendering: one instanced draw for each body kind plus one for its lamps, so 60 cars cost about 12 draw calls.
 * Collision: the cars nearest you carry a kinematic box collider each, so you can't drive or walk through them.
 * Press F next to a New York car (on foot) to take it: it becomes a real game vehicle with a New York body.
 */
(function () {
  'use strict';
  var N = window.RRNYC; if (!N || N.TR) return;
  var CFG = N.cfg, TC = CFG.TRAFFIC || {};
  var NET = N.NET = { built: false };
  var HWY = /FDR|HWY|HIGHWAY|EXPWY|EXPRESSWAY|PKWY|PARKWAY|HENRY HUDSON|WEST SIDE|RAMP|EXIT|ENTRANCE|TUNNEL|APPROACH|BRIDGE|VIADUCT/i;

  // ---------------- street network ----------------
  NET.build = function () {
    if (NET.built) return NET; var R = N.geo.nav, G = N.geo; if (!R) return null;
    var n = R.nodes.length / 2, E = [], out = [], adj = [], i;
    for (i = 0; i < n; i++) { out.push([]); adj.push([]); }
    for (var k = 0; k < R.edges.length; k += 5) {
      var a = R.edges[k], b = R.edges[k + 1], road = G.roads[R.edges[k + 3]] || ['', 9, 'TW', 0], ax = R.nodes[a * 2], az = R.nodes[a * 2 + 1], bx = R.nodes[b * 2], bz = R.nodes[b * 2 + 1];
      var len = Math.hypot(bx - ax, bz - az); if (len < 0.5) continue;
      var e = { id: E.length, a: a, b: b, ax: ax, az: az, bx: bx, bz: bz, len: len, ux: (bx - ax) / len, uz: (bz - az) / len, dir: R.edges[k + 4], w: road[1] > 3 ? road[1] : 9, lanes: road[3] || 0, name: road[0] || '', hwy: HWY.test(road[0] || '') };
      e.ns = Math.abs(e.uz) > Math.abs(e.ux); e.mx = (ax + bx) / 2; e.mz = (az + bz) / 2;
      E.push(e); if (e.dir !== -1) out[a].push({ e: e, fwd: true }); if (e.dir !== 1) out[b].push({ e: e, fwd: false });
      adj[a].push({ e: e, fwd: true }); adj[b].push({ e: e, fwd: false });
    }
    var cells = {}, C = 100; E.forEach(function (e) { var key = Math.floor(e.mx / C) + ',' + Math.floor(e.mz / C); (cells[key] = cells[key] || []).push(e); });
    NET.n = n; NET.E = E; NET.out = out; NET.adj = adj; NET.cells = cells; NET.C = C; NET.nodes = R.nodes;
    NET.sig = []; for (i = 0; i < n; i++) NET.sig.push(adj[i].length >= 3);
    NET.built = true; return NET;
  };
  NET.near = function (x, z, r) { var C = NET.C, o = [], x0 = Math.floor((x - r) / C), x1 = Math.floor((x + r) / C), z0 = Math.floor((z - r) / C), z1 = Math.floor((z + r) / C); for (var cx = x0; cx <= x1; cx++) for (var cz = z0; cz <= z1; cz++) { var L = NET.cells[cx + ',' + cz]; if (L) for (var i = 0; i < L.length; i++) o.push(L[i]); } return o; };
  // traffic lights: 40 s cycle, avenues (grid north-south) 0-20 s, cross streets 21-40 s, offset per corner
  NET.clock = 0;
  NET.green = function (node, ns, margin) {
    var x = NET.nodes[node * 2], z = NET.nodes[node * 2 + 1], C = TC.SIGNAL_CYCLE || 40, t = ((NET.clock + x * 0.031 + z * 0.012) % C + C) % C, m = margin || 0;
    return ns ? t < C / 2 - m : (t > C / 2 + 1 && t < C - m);
  };
  NET.lanes = function (e) { var base = e.lanes || Math.round(e.w / 3.3); return e.dir !== 0 ? Math.max(1, Math.min(4, base)) : Math.max(1, Math.min(3, Math.floor(base / 2) || 1)); };
  NET.laneOff = function (e, lane) { var L = NET.lanes(e); lane = Math.min(lane, L - 1); return e.dir !== 0 ? -e.w / 2 + (lane + 0.5) * e.w / L : (lane + 0.5) * (e.w / 2) / L; };
  // point on a directed edge: s metres from its start, off metres to the right of travel
  NET.at = function (e, fwd, s, off) { var dx = fwd ? e.ux : -e.ux, dz = fwd ? e.uz : -e.uz, sx = fwd ? e.ax : e.bx, sz = fwd ? e.az : e.bz; return { x: sx + dx * s - dz * off, z: sz + dz * s + dx * off, dx: dx, dz: dz }; };
  NET.endNode = function (e, fwd) { return fwd ? e.b : e.a; };
  NET.inset = function (e, node) { return NET.sig[node] ? Math.min(7, e.len * 0.3) : Math.min(1.5, e.len * 0.2); };

  // ---------------- traffic ----------------
  var TR = N.TR = { cars: [], nextId: 1, meshes: null, bodies: [] };
  TR.preset = function () { var q = N.S.preset().name; var D = TC.DENSITY == null ? 1 : TC.DENSITY; var base = { low: 22, medium: 36, high: 56 }[q] || 30; return { count: Math.round(base * D), spawn: TC.SPAWN_RADIUS || (q === 'low' ? 200 : 250), retire: TC.RETIRE_RADIUS || (q === 'low' ? 300 : 380), colliders: TC.COLLIDERS == null ? 6 : TC.COLLIDERS }; };
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function chooseNext(c) {
    var node = NET.endNode(c.e, c.fwd), opts = NET.out[node].filter(function (o) { return o.e !== c.e; });
    if (!opts.length) return null;
    // mostly straight on, sometimes turn (like the source's route picker, minus its planned trips)
    var dx = c.fwd ? c.e.ux : -c.e.ux, dz = c.fwd ? c.e.uz : -c.e.uz, best = null, bs = -9;
    opts.forEach(function (o) { var ox = o.fwd ? o.e.ux : -o.e.ux, oz = o.fwd ? o.e.uz : -o.e.uz, d = dx * ox + dz * oz, sc = d + Math.random() * 1.2 - (o.e.hwy && !c.e.hwy ? 0.8 : 0); if (d < -0.7) sc -= 3; if (sc > bs) { bs = sc; best = o; } });
    return best;
  }
  function laneKey(e, fwd, lane) { return e.id * 8 + (fwd ? 4 : 0) + Math.min(lane, 3); }
  function spawn(sp, P) {
    var es = NET.near(sp.x, sp.z, P.spawn), tries = 0;
    while (tries++ < 12 && es.length) {
      var e = es[(Math.random() * es.length) | 0], d = Math.hypot(e.mx - sp.x, e.mz - sp.z); if (d < 45 || d > P.spawn || e.len < 14) continue;
      var fwd = e.dir === 1 ? true : e.dir === -1 ? false : Math.random() < 0.5, lane = (Math.random() * NET.lanes(e)) | 0;
      var i0 = NET.inset(e, fwd ? e.a : e.b), i1 = NET.inset(e, fwd ? e.b : e.a), s = rnd(i0, Math.max(i0 + 0.1, e.len - i1 - 2)), key = laneKey(e, fwd, lane), clash = false;
      TR.cars.forEach(function (o) { if (o.key === key && Math.abs(o.s - s) < 14) clash = true; }); if (clash) continue;
      var n = TR.nextId++, kind = N.VEH.MIX[n % N.VEH.MIX.length], spec = N.VEH.KINDS[kind];
      var c = { id: n, kind: kind, paint: N.VEH.pickPaint(kind, (n * 7) % 97), e: e, fwd: fwd, lane: lane, key: key, s: s, v: rnd(4, 9), v0: e.hwy ? rnd(17, 21) : e.w >= 15 ? rnd(11, 13.5) : rnd(8.5, 11), half: spec.half, hw: spec.hw, stuck: 0, turn: null };
      c.plate = kind === 'taxi' ? (n % 9 + 1) + String.fromCharCode(65 + n % 26) + (10 + n % 90) : 'NY ' + (1000 + n * 37 % 9000);
      c.next = chooseNext(c); TR.cars.push(c); return c;
    }
    return null;
  }
  function pose(c) {
    if (c.turn) { var t = c.turn, u = t.t, a = (1 - u) * (1 - u), b = 2 * (1 - u) * u, q = u * u; var x = a * t.p0.x + b * t.p1.x + q * t.p2.x, z = a * t.p0.z + b * t.p1.z + q * t.p2.z, dx = 2 * (1 - u) * (t.p1.x - t.p0.x) + 2 * u * (t.p2.x - t.p1.x), dz = 2 * (1 - u) * (t.p1.z - t.p0.z) + 2 * u * (t.p2.z - t.p1.z), l = Math.hypot(dx, dz) || 1; return { x: x, z: z, dx: dx / l, dz: dz / l }; }
    return NET.at(c.e, c.fwd, c.s, NET.laneOff(c.e, c.lane));
  }
  TR.pose = pose;
  function startTurn(c) {
    var nx = c.next, node = NET.endNode(c.e, c.fwd), off = NET.laneOff(c.e, c.lane), p0 = NET.at(c.e, c.fwd, c.s, off);
    var lane2 = Math.min(c.lane, NET.lanes(nx.e) - 1), off2 = NET.laneOff(nx.e, lane2), i2 = NET.inset(nx.e, node), p2 = NET.at(nx.e, nx.fwd, i2, off2);
    var d = p0.dx * p2.dx + p0.dz * p2.dz, p1;
    if (d > 0.85) p1 = { x: (p0.x + p2.x) / 2, z: (p0.z + p2.z) / 2 };
    else { // corner: where the two lane lines cross
      var den = p0.dx * p2.dz - p0.dz * p2.dx, t = den ? ((p2.x - p0.x) * p2.dz - (p2.z - p0.z) * p2.dx) / den : 0; t = Math.max(0, Math.min(30, t)); p1 = { x: p0.x + p0.dx * t, z: p0.z + p0.dz * t };
    }
    var len = Math.hypot(p1.x - p0.x, p1.z - p0.z) + Math.hypot(p2.x - p1.x, p2.z - p1.z);
    c.turn = { p0: p0, p1: p1, p2: p2, t: 0, len: Math.max(1, len), sharp: d < 0.85, to: nx, lane2: lane2, s2: i2 };
  }
  // obstacles ahead within `look` metres of a point heading (dx,dz): pedestrians and the player
  function blockedAhead(p, look, half) {
    var best = Infinity, me = TR._me;
    if (me) { var rx = me.x - p.x, rz = me.z - p.z, al = rx * p.dx + rz * p.dz, lat = Math.abs(rx * p.dz - rz * p.dx); if (al > 0 && al < look && lat < (me.car ? 2.4 : 1.6)) best = Math.min(best, al - half - (me.car ? 2.3 : 0.5)); }
    if (N.PED && N.PED.near) N.PED.near(p.x + p.dx * look / 2, p.z + p.dz * look / 2, look / 2 + 2, function (q) { var rx = q.x - p.x, rz = q.z - p.z, al = rx * p.dx + rz * p.dz, lat = Math.abs(rx * p.dz - rz * p.dx); if (al > 0 && al < look && lat < 1.9) best = Math.min(best, al - half - 0.8); });
    return best;
  }
  TR.frame = function (dt, sp, me) {
    if (!NET.built && !NET.build()) return; var P = TR.preset(); TR._me = me; NET.clock += dt;
    // retire far / stuck cars
    TR.cars = TR.cars.filter(function (c) { if (c.taken) return false; var p = c.p || pose(c), d = Math.hypot(p.x - sp.x, p.z - sp.z); if (d > P.retire || (c.stuck > 45 && d > 60) || c.dead) return false; return true; });
    var guard = 0; while (TR.cars.length < P.count && guard++ < 2) spawn(sp, P);
    // lanes, sorted by distance along
    var lanes = {}; TR.cars.forEach(function (c) { var k = c.turn ? laneKey(c.turn.to.e, c.turn.to.fwd, c.turn.lane2) : c.key, s = c.turn ? c.turn.s2 - (1 - c.turn.t) * c.turn.len : c.s; c._k = k; c._s = s; (lanes[k] = lanes[k] || []).push(c); });
    Object.keys(lanes).forEach(function (k) { lanes[k].sort(function (a, b) { return a._s - b._s; }); });
    TR.cars.forEach(function (c) {
      var L = lanes[c._k], idx = L.indexOf(c), lead = L[idx + 1], gap = Infinity, vl = 0, p = pose(c);
      if (lead) { gap = lead._s - c._s - lead.half - c.half; vl = lead.v; }
      if (!c.turn) {
        var node = NET.endNode(c.e, c.fwd), i1 = NET.inset(c.e, node), rem = c.e.len - i1 - c.s;
        if (!c.next) { if (rem < 1) c.dead = true; }
        else {
          // red light: stop at the line (unless already too close to stop)
          if (NET.sig[node] && !NET.green(node, c.e.ns, 2) && rem > 1.5 && rem - c.half < 40) { var g1 = rem - 1.0 - c.half; if (g1 < gap) { gap = g1; vl = 0; } }
          // the street ahead is full: wait at the line
          var nk = laneKey(c.next.e, c.next.fwd, Math.min(c.lane, NET.lanes(c.next.e) - 1)), NL = lanes[nk];
          if (NL && NL.length && rem < 30) { var first = NL[0], room = first._s - NET.inset(c.next.e, node) - first.half; if (room < c.half * 2 + 3 && first !== c) { var g2 = rem + room - c.half - 2; if (g2 < gap) { gap = g2; vl = first.v; } } }
        }
      }
      var ob = blockedAhead(p, 14 + c.v, c.half); if (ob < gap) { gap = ob; vl = 0; }
      var v0 = c.turn && c.turn.sharp ? Math.min(c.v0, 6) : c.v0, a = 1.8, b = 3, s0 = 2, T = 1.2;
      var sStar = s0 + Math.max(0, c.v * T + c.v * (c.v - vl) / (2 * Math.sqrt(a * b))), acc = a * (1 - Math.pow(c.v / v0, 4) - (gap < Infinity ? Math.pow(sStar / Math.max(0.2, gap), 2) : 0));
      if (gap < 0.3) { c.v = 0; acc = 0; }
      c.v = Math.max(0, Math.min(v0 * 1.1, c.v + Math.max(-8, acc) * dt)); c.stuck = c.v < 0.2 ? c.stuck + dt : 0;
      var ds = c.v * dt;
      if (c.turn) { c.turn.t += ds / c.turn.len; if (c.turn.t >= 1) { var tt = c.turn; c.e = tt.to.e; c.fwd = tt.to.fwd; c.lane = tt.lane2; c.s = tt.s2; c.turn = null; c.key = laneKey(c.e, c.fwd, c.lane); c.next = chooseNext(c); } }
      else { c.s += ds; var n2 = NET.endNode(c.e, c.fwd); if (c.next && c.s >= c.e.len - NET.inset(c.e, n2)) startTurn(c); }
      c.p = pose(c);
    });
    TR.render(); TR.collide(me);
  };
  // ---------------- drawing (instanced, in the city's source frame under N.root) ----------------
  TR.render = function () {
    var T = N.T(); if (!T || !N.root) return; var cap = 80;
    if (!TR.meshes) {
      TR.meshes = {}; Object.keys(N.VEH.KINDS).forEach(function (k) {
        var g = N.VEH.get(k), body = new T.InstancedMesh(g.body, N.mats.plain, cap), lamps = new T.InstancedMesh(g.lamps, N.VEH.lampMat(), cap);
        body.count = 0; lamps.count = 0; body.frustumCulled = false; lamps.frustumCulled = false; N.root.add(body); N.root.add(lamps); TR.meshes[k] = { body: body, lamps: lamps };
      });
      TR._m = new T.Matrix4(); TR._q = new T.Quaternion(); TR._v = new T.Vector3(); TR._s = new T.Vector3(1, 1, 1); TR._y = new T.Vector3(0, 1, 0); TR._c = T.Color ? new T.Color() : null;
    }
    if (TR.meshes[Object.keys(TR.meshes)[0]].body.parent !== N.root) Object.keys(TR.meshes).forEach(function (k) { N.root.add(TR.meshes[k].body); N.root.add(TR.meshes[k].lamps); });
    var cnt = {}; Object.keys(TR.meshes).forEach(function (k) { cnt[k] = 0; });
    var y = N.X.ground + 0.02;
    TR.cars.forEach(function (c) {
      var M = TR.meshes[c.kind], i = cnt[c.kind]; if (!M || i >= cap) return; cnt[c.kind]++;
      TR._q.setFromAxisAngle(TR._y, Math.atan2(c.p.dx, c.p.dz)); TR._v.set(c.p.x, y, c.p.z); TR._m.compose(TR._v, TR._q, TR._s);
      M.body.setMatrixAt(i, TR._m); M.lamps.setMatrixAt(i, TR._m);
      if (TR._c && M.body.setColorAt) { var rgb = N.VEH.hexRGB(c.paint); TR._c.setRGB(rgb[0], rgb[1], rgb[2]); M.body.setColorAt(i, TR._c); }
    });
    Object.keys(TR.meshes).forEach(function (k) { var M = TR.meshes[k]; M.body.count = cnt[k]; M.lamps.count = cnt[k]; M.body.instanceMatrix.needsUpdate = true; M.lamps.instanceMatrix.needsUpdate = true; if (M.body.instanceColor) M.body.instanceColor.needsUpdate = true; });
  };
  // ---------------- collision: kinematic boxes on the cars nearest the player ----------------
  TR.collide = function (me) {
    var R = N.rapier(), w = N.world(), P = TR.preset(); if (!R || !w || !me || !R.RigidBodyDesc.kinematicPositionBased) return;
    if (TR._world !== w) { TR.bodies = []; TR._world = w; }
    while (TR.bodies.length < P.colliders) {
      try { var rb = w.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -500, 0)), col = w.createCollider(R.ColliderDesc.cuboid(0.92, 0.75, 2.3), rb); N.own.add(col); TR.bodies.push({ rb: rb, col: col }); }
      catch (e) { N.say('car collider: ' + e.message); TR.bodies.push(null); }
    }
    var near = TR.cars.map(function (c) { return { c: c, d: Math.hypot(c.p.x - me.x, c.p.z - me.z) }; }).filter(function (o) { return o.d < 45; }).sort(function (a, b) { return a.d - b.d; });
    TR.bodies.forEach(function (B, i) {
      if (!B) return; var o = near[i];
      try {
        if (!o) { B.rb.setNextKinematicTranslation({ x: 0, y: -500 - i * 10, z: 0 }); return; }
        var e = N.s2e(o.c.p.x, o.c.p.z), yaw = Math.atan2(o.c.p.dx, o.c.p.dz) - N.X.theta;
        B.rb.setNextKinematicTranslation({ x: e.x, y: N.X.ground + 0.8, z: e.z }); B.rb.setNextKinematicRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });
      } catch (x) {}
    });
  };
  TR.clear = function () {
    TR.cars = []; var w = N.world();
    TR.bodies.forEach(function (B) { if (!B) return; N.own.delete(B.col); try { if (w === TR._world) w.removeRigidBody(B.rb); } catch (e) {} }); TR.bodies = [];
    if (TR.meshes) Object.keys(TR.meshes).forEach(function (k) { TR.meshes[k].body.count = 0; TR.meshes[k].lamps.count = 0; });
  };
  TR.dispose = function () { TR.clear(); if (TR.meshes) Object.keys(TR.meshes).forEach(function (k) { var M = TR.meshes[k]; [M.body, M.lamps].forEach(function (m) { if (m.parent) m.parent.remove(m); if (m.dispose) m.dispose(); }); }); TR.meshes = null; };
  // ---------------- take a New York car (on foot, press F next to it) ----------------
  TR.take = function (me) {
    if (N.online()) { N.chat('Taking New York traffic cars is single player only for now.'); return false; }
    if (!me || me.car) return false; var best = null, bd = 3.4;
    TR.cars.forEach(function (c) { var d = Math.hypot(c.p.x - me.x, c.p.z - me.z) - c.half * 0.5; if (d < bd) { bd = d; best = c; } });
    if (!best || best.taking) return false; best.taking = true; best.v = 0; best.v0 = 0;
    var c = best, model = N.VEH.BASE[c.kind];
    N.VEH.spawnEngine(model, c.p.x, c.p.z, Math.atan2(c.p.dx, c.p.dz), function (car, why) {
      if (!car) { c.taking = false; c.v0 = 9; return N.chat('Could not take that car: ' + why + '.'); }
      c.taken = true; N.VEH.dress(car, c.kind, c.paint);
      N.chat((c.kind === 'taxi' ? 'NYC taxi ' + c.plate : 'New York ' + c.kind + ' (' + c.plate + ')') + ' is yours. Press F again to get in.');
    });
    return true;
  };
  window.addEventListener('keydown', function (ev) {
    if (ev.code !== (TC.TAKE_KEY || 'KeyF') || ev.repeat) return; var t = ev.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (!N.ready || !TR.cars.length) return; var p = N.pos(); if (!p || p.car) return;
    // a real game car right next to you wins: the game's own F handles it
    try { var f = N.RR().fleet, list = (f && f.cars) || []; for (var i = 0; i < list.length; i++) { var b = N.VEH.carBody(list[i]); if (b) { var t2 = b.translation(); if (Math.hypot(t2.x - p.x, t2.z - p.z) < 4) return; } } } catch (e) {}
    var s = N.e2s(p.x, p.z); TR.take({ x: s.x, z: s.z, car: false });
  });
})();
