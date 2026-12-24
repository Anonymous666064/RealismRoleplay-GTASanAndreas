/* RealismRoleplay v10 — rare / expensive modded cars.
 * - NPC traffic: a share of traffic picks become rare sports cars (Infernus, Cheetah, Banshee, Bullet, Turismo,
 *   Comet, Hotknife, Sultan, Elegy, Jester). Rare traffic cars near you get custom rims fitted.
 * - Parked: up to a few rare cars parked at the kerb near you (with rims + random paint), spawned near and
 *   removed far, never on top of the lane.
 * Terminal: rare [status|on|off|chance <0-50>|parked <0-6>|respawn]
 */
(function () {
  'use strict';
  var W = function () { return window.__WG; };
  var A = function () { return window.__WG_API || {}; };
  var LS = function (k, v) { try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || 'null'); localStorage.setItem(k, JSON.stringify(v)); } catch (e) { return null; } };

  var RARE = [411, 415, 429, 541, 451, 480, 434, 560, 562, 559];
  var NAMES = { 411: 'Infernus', 415: 'Cheetah', 429: 'Banshee', 541: 'Bullet', 451: 'Turismo', 480: 'Comet', 434: 'Hotknife', 560: 'Sultan', 562: 'Elegy', 559: 'Jester' };
  var RIMS = [1025, 1073, 1074, 1075, 1076, 1077, 1078, 1079, 1080, 1081, 1082, 1083, 1084, 1085, 1096, 1097, 1098];
  var OPT = Object.assign({ on: true, chance: 0.12, parked: 3 }, LS('rr.rare.opt.v9') || {});
  var st = { trafficSet: false, parked: [], busy: false, nextTry: 0, modded: (typeof WeakSet !== 'undefined') ? new WeakSet() : null, moddedCount: 0 };

  function save() { LS('rr.rare.opt.v9', OPT); }
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
  function player() { try { var p = A().position(); return p ? { x: p.x, y: p.y, z: p.z } : null; } catch (e) { return null; } }

  function applyTraffic() {
    try { var a = A(); if (!a.rrSetRareTraffic) return false; return !!a.rrSetRareTraffic(OPT.on ? RARE : [], OPT.on ? OPT.chance : 0); } catch (e) { return false; }
  }

  function modCar(car, colour) {
    var a = A();
    try { if (a.rrFitUpgradeOn) a.rrFitUpgradeOn(car, pick(RIMS)); } catch (e) {}
    if (colour) {
      try { var pal = a.palette ? a.palette() : []; if (pal.length && a.rrRecolour) { var p = Math.floor(Math.random() * pal.length); a.rrRecolour(car, p, Math.random() < 0.5 ? p : Math.floor(Math.random() * pal.length)); } } catch (e) {}
    }
  }

  // kerb spot: offset sideways from a road node, flat, and well clear of every other road node (so off the lane)
  function heading(fx, fz) { return (window.RRGrove && window.RRGrove.carHeading) ? window.RRGrove.carHeading(fx, fz) : Math.atan2(-fz, fx); }  // v11: nose along world (fx,fz)
  // v10: kerb spot from the real road edge (half-width + lane direction): parallel to the kerb,
  // facing the traffic direction of its side (right-hand traffic)
  function edgeSpot(n) {
    var a = A(); if (!a.rrRoadEdgesNear) return undefined;
    var edges = []; try { edges = a.rrRoadEdgesNear(n.x, n.z, 30, 6) || []; } catch (e) { return undefined; }
    var e = edges[0]; if (!e || !e.dirs || !e.dirs.length) return null;
    var u = e.dirs[0], ux = u[0], uz = u[1], L = Math.hypot(ux, uz) || 1; ux /= L; uz /= L;
    var rx = -uz, rz = ux; // right-hand side of the lane direction
    var sides = Math.random() < 0.5 ? [1, -1] : [-1, 1];
    for (var i = 0; i < 2; i++) {
      var sd = sides[i];
      for (var extra = -1.25; extra <= -0.75; extra += 0.25) {   // v11: inside the kerb line (parking strip), not on the sidewalk
        var off = Math.max(1.6, (e.width || 4) + extra), x = e.x + rx * off * sd, z = e.z + rz * off * sd;
        var h = null; try { h = a.groundY(x, z, e.y + 4); } catch (er) {}
        if (h == null || Math.abs(h - e.y) > 0.6) continue;
        var near = []; try { near = a.rrVehiclesNear(x, z, 6) || []; } catch (er) {}
        if (near.length) continue;
        return { x: x, y: h, z: z, h: heading(ux * sd, uz * sd) };
      }
    }
    return null;
  }
  function kerbSpot(nodes, n) {
    var es = edgeSpot(n); if (es !== undefined) return es;
    var a = A(), best = null, bd = 1e9;
    nodes.forEach(function (m) { if (m === n) return; var d = Math.hypot(m.x - n.x, m.z - n.z); if (d > 2 && d < bd) { bd = d; best = m; } });
    if (!best || bd > 40) return null;
    var dx = (best.x - n.x) / bd, dz = (best.z - n.z) / bd, px = -dz, pz = dx;
    var sides = Math.random() < 0.5 ? [1, -1] : [-1, 1];
    for (var i = 0; i < 2; i++) {
      var sd = sides[i];
      for (var off = 4.5; off <= 6; off += 0.75) {
        var x = n.x + px * off * sd, z = n.z + pz * off * sd;
        var clear = nodes.every(function (m) { return Math.hypot(m.x - x, m.z - z) > 5.5; });
        if (!clear) continue;
        var h = null; try { h = a.groundY(x, z, n.y + 4); } catch (e) {}
        if (h == null || Math.abs(h - n.y) > 0.6) continue;
        var near = []; try { near = a.rrVehiclesNear(x, z, 6) || []; } catch (e) {}
        if (near.length) continue;
        return { x: x, y: h, z: z, h: heading(dx * sd, dz * sd) };   // v11: right-hand traffic direction, no random flip
      }
    }
    return null;
  }

  async function spawnParked(p) {
    if (st.busy) return; st.busy = true;
    try {
      var a = A(); if (!a.roadNodesNear || !a.rrSpawnParked) return;
      var nodes = a.roadNodesNear(p.x, p.z, 150, 160) || [];
      var cand = nodes.filter(function (n) { var d = Math.hypot(n.x - p.x, n.z - p.z); return d > 45 && d < 140; }).sort(function () { return Math.random() - 0.5; });
      for (var i = 0; i < cand.length && st.parked.length < OPT.parked; i++) {
        var spot = kerbSpot(nodes, cand[i]); if (!spot) continue;
        if (st.parked.some(function (c) { return Math.hypot(c.x - spot.x, c.z - spot.z) < 35; })) continue;
        if (window.RRGrove && window.RRGrove.state && window.RRGrove.state.center && Math.hypot(window.RRGrove.state.center.x - spot.x, window.RRGrove.state.center.z - spot.z) < 45) continue;
        var m = pick(RARE), car = null;
        try { car = await a.rrSpawnParked(m, spot.x, spot.y, spot.z, spot.h, -1, -1); } catch (e) {}
        if (!car) continue;
        modCar(car, true);
        st.parked.push({ car: car, model: m, x: spot.x, z: spot.z });
      }
    } finally { st.busy = false; }
  }

  function despawn(p, all) {
    var a = A();
    st.parked = st.parked.filter(function (c) {
      if (!all && Math.hypot(c.x - p.x, c.z - p.z) < 230) return true;
      try {
        var v = (a.rrVehiclesNear(c.x, c.z, 6) || []).filter(function (o) { return o.car === c.car; })[0];
        if (v && v.occupied) return false;              // player took it: it's theirs now, stop tracking
        if (v) a.rrRemoveVehicle(c.car);
      } catch (e) {}
      return false;
    });
  }

  function modTraffic(p) {
    if (!st.modded) return;
    var near = []; try { near = A().rrVehiclesNear(p.x, p.z, 90) || []; } catch (e) {}
    near.forEach(function (v) {
      if (!v.traffic || v.occupied || RARE.indexOf(v.model) < 0 || st.modded.has(v.car)) return;
      st.modded.add(v.car); st.moddedCount++;
      if (!v.upgrades || !v.upgrades.length) modCar(v.car, false);
    });
  }

  var last = 0;
  function tick(now) {
    var a = A(); if (!a.isStarted || !a.isStarted()) return;
    now = now || performance.now(); if (now - last < 1500) return; last = now;
    if (!st.trafficSet) st.trafficSet = applyTraffic();
    var p = player(); if (!p) return;
    if (!OPT.on) { if (st.parked.length) despawn(p, true); return; }
    modTraffic(p);
    despawn(p, false);
    if (st.parked.length < OPT.parked && now > st.nextTry) { st.nextTry = now + 8000; spawnParked(p); }
  }

  (function reg(n) {
    var t = window.RRTerminal; if (!t || !t.cmd) { if (n < 120) setTimeout(function () { reg(n + 1); }, 500); return; }
    t.cmd('rare rarecars', 'rare [status|on|off|chance <0-50>|parked <0-6>|respawn]', 'Rare / expensive modded cars in traffic and parked', function (args) {
      var s = (args && args[0]) || 'status', p = player();
      if (s === 'on' || s === 'off') { OPT.on = s === 'on'; save(); applyTraffic(); if (!OPT.on && p) despawn(p, true); return t.print('Rare cars ' + s, 'ok'); }
      if (s === 'chance') { var c = Math.max(0, Math.min(50, +args[1] || 0)); OPT.chance = c / 100; save(); applyTraffic(); return t.print('Rare traffic chance ' + c + '%', 'ok'); }
      if (s === 'parked') { OPT.parked = Math.max(0, Math.min(6, (+args[1]) | 0)); save(); if (p) despawn(p, true); st.nextTry = 0; return t.print('Parked rare cars: ' + OPT.parked, 'ok'); }
      if (s === 'respawn') { if (p) despawn(p, true); st.nextTry = 0; return t.print('Parked rare cars will respawn', 'ok'); }
      t.print((OPT.on ? 'on' : 'off') + ' · traffic chance ' + Math.round(OPT.chance * 100) + '%' + (st.trafficSet ? '' : ' (waiting for traffic)') +
        ' · parked ' + st.parked.length + '/' + OPT.parked + (st.parked.length ? ' (' + st.parked.map(function (c) { return NAMES[c.model] || c.model; }).join(', ') + ')' : '') +
        ' · traffic cars modded ' + st.moddedCount, 'ok');
    });
  })(0);

  function boot() {
    if (window.RRCustom && window.RRCustom.onFrame) window.RRCustom.onFrame(tick);
    else { var prev = window.__WG_tick; window.__WG_tick = function (x, y) { if (prev) prev(x, y); tick(x); }; }
  }
  if (window.__WG) boot(); else window.addEventListener('webgta:ready', boot, { once: true });

  window.RRRareCars = { version: '13', options: OPT, state: st, models: RARE, apply: applyTraffic };
})();
