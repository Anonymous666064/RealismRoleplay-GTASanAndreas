// Realism Roleplay · medkits in houses (v32)
//  - Every home interior (RRInteriors.medkitSpots(): interiors with a bed) gets a medkit lying near the kitchen.
//  - They are normal 5-slot inventory world items (RRSlots.spawn), so the player picks them up with E like any drop.
//  - A taken medkit comes back after houseSpawns.respawnMinutes (0 = never). Never duplicated: a spot only spawns
//    again once its previous medkit is gone from the world.
//  - Settings: realism/rr-items-config.js → RRItemsConfig.medkits.houseSpawns { enabled, perHouse, respawnMinutes, streamRadius, offset, spacing }
//  - Terminal: medkits [list|reset]
(function () {
  'use strict';
  if (window.RRMedkits) return;
  var VERSION = '1.0', KEY = 'rr.medkitspots.v1';
  var A = function () { return window.__WG_API || {}; };
  function cfg() {
    var d = { enabled: true, perHouse: 1, respawnMinutes: 30, streamRadius: 60, spacing: 0.45 }, u = {};
    try { u = (window.RRItemsConfig && window.RRItemsConfig.medkits && window.RRItemsConfig.medkits.houseSpawns) || {}; } catch (e) { }
    for (var k in u) d[k] = u[k]; return d;
  }
  var mem = {};
  function loadState() { try { var r = window.localStorage && localStorage.getItem(KEY); return r ? JSON.parse(r) || {} : {}; } catch (e) { return mem[KEY] || {}; } }
  function saveState() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { mem[KEY] = state; } }
  var state = loadState(); // spotId -> { id: instanceId|null, takenAt: ms|0 }

  function spots() {
    var c = cfg(), base = [], out = [], n = Math.max(0, c.perHouse | 0), sp = +c.spacing || 0.45;
    try { base = (window.RRInteriors && window.RRInteriors.medkitSpots && window.RRInteriors.medkitSpots()) || []; } catch (e) { }
    base.forEach(function (s) { for (var i = 0; i < n; i++) out.push({ id: i ? s.id + '_' + i : s.id, slug: s.slug, x: s.x + i * sp, y: s.y, z: s.z, area: s.area }); });
    return out;
  }
  function dropIds() { var o = {}; try { (window.RRSlots.drops() || []).forEach(function (d) { o[d.instanceId] = 1; }); } catch (e) { } return o; }

  function tick(now) {
    var S = window.RRSlots, a = A(), c = cfg(); if (!S || !S.spawn || !S.drops || !a.position) return 0;
    var p; try { p = a.position(); } catch (e) { return 0; } if (!p) return 0;
    var area = null; try { area = a.area ? a.area() : null; } catch (e) { }
    now = now || Date.now(); var live = dropIds(), changed = false, spawned = 0, R = +c.streamRadius || 60;
    spots().forEach(function (r) {
      var rec = state[r.id] || (state[r.id] = { id: null, takenAt: 0 });
      if (rec.id && !live[rec.id]) { rec.id = null; rec.takenAt = now; changed = true; } // picked up (or removed)
      if (rec.id || !c.enabled) return;
      if (rec.takenAt) { var m = +c.respawnMinutes || 0; if (m <= 0 || now - rec.takenAt < m * 60000) return; }
      var wx = r.x, wy = r.z, wz = -r.y, dx = wx - p.x, dz = wz - p.z;
      if (dx * dx + dz * dz > R * R) return;
      if (r.area != null && area != null && r.area !== area) return;
      var res = S.spawn('medkit', { x: wx, y: wy, z: wz, area: r.area, exact: true }, 1, { house: r.slug });
      if (res && res.ok) { rec.id = res.drop.instanceId; rec.takenAt = 0; changed = true; spawned++; }
    });
    if (changed) saveState();
    return spawned;
  }
  function reset() { state = {}; saveState(); return true; } // forget every timer (medkits already lying around stay)
  function status() {
    var live = dropIds(), c = cfg(), list = spots().map(function (r) { var s = state[r.id] || {}; return { id: r.id, house: r.slug, placed: !!(s.id && live[s.id]), takenAt: s.takenAt || 0 }; });
    return { version: VERSION, enabled: !!c.enabled, spots: list.length, placed: list.filter(function (x) { return x.placed; }).length, list: list };
  }

  var TERM = [['medkits'], 'medkits [list|reset]', 'House medkit spawns (settings: realism/rr-items-config.js)', function (args) {
    var c = String((args && args[0]) || 'list');
    if (c === 'reset') { reset(); return 'House medkit timers reset'; }
    var s = status(); return 'House medkits: ' + s.placed + '/' + s.spots + ' placed' + (s.enabled ? '' : ' (disabled)') + '\n' + s.list.map(function (x) { return ' ' + x.house + ': ' + (x.placed ? 'placed' : x.takenAt ? 'taken ' + Math.round((Date.now() - x.takenAt) / 60000) + ' min ago' : 'not yet placed'); }).join('\n');
  }];
  if (window.RRTerminal && window.RRTerminal.cmd) window.RRTerminal.cmd.apply(null, TERM); else (window.__RR_TERM_QUEUE = window.__RR_TERM_QUEUE || []).push(TERM);

  window.RRMedkits = { version: VERSION, spots: spots, status: status, reset: reset, _tick: tick, _state: function () { return state; } };
  setInterval(function () { try { tick(); } catch (e) { } }, 1000);
})();
