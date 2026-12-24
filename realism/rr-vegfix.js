/* RealismRoleplay vegetation placement fix v1.0 (v13)
 * The map's procedural plants/objects (the "native-procedural-objects" layer: bushes, trees, rocks and weeds the
 * game scatters on surfaces) are sometimes placed wrong: floating above the ground, sunk under it, or sitting in
 * the middle of a road. This add-on checks every one that streams in near you against the real ground height and
 * the road graph and hides the bad ones (render layer switch, so the game's own visibility code can't bring them
 * back). The map grass layer ("native-grass") gets the same road check per patch.
 *  Terminal: "vegfix" (status), "vegfix on|off", "vegfix show" (bring back everything it hid), "vegfix rescan",
 *            "vegfix strict" / "vegfix normal" (tolerances).
 * Settings persist in localStorage (rr.vegfix.v13).
 */
(function () {
  'use strict';
  if (window.RRVegFix) return;
  var W = function () { return window.__WG; };
  var A = function () { return window.__WG_API || {}; };
  var THREE = function () { return window.__RR_THREE || window.__WG_THREE; };
  var HIDDEN_LAYER = 30;

  var CFG = { enabled: true, strict: false, radius: 140, perTick: 60 };
  try { var sv = JSON.parse(localStorage.getItem('rr.vegfix.v13') || 'null'); if (sv) for (var k in sv) if (k in CFG) CFG[k] = sv[k]; } catch (e) { }
  function save() { try { localStorage.setItem('rr.vegfix.v13', JSON.stringify(CFG)); } catch (e) { } }
  function tol() { return CFG.strict ? { float: 0.7, sink: 1.0, road: 0.4 } : { float: 1.3, sink: 1.8, road: 0.0 }; }

  // checked: object -> 'ok' | 'hid:<reason>' ; retry: objects whose ground wasn't loaded yet
  var checked = new WeakMap(), hidden = [], stats = { checked: 0, floating: 0, buried: 0, road: 0, grass: 0 };
  var roots = { proc: null, grass: null, last: 0 };

  function findRoots() {
    var w = W(), sc = w && w.render && w.render.scene; if (!sc) return;
    var now = performance.now(); if (roots.proc && roots.proc.parent && roots.grass && roots.grass.parent && now - roots.last < 15000) return;
    roots.last = now; roots.proc = null; roots.grass = null;
    sc.traverse(function (o) { if (o.name === 'native-procedural-objects') roots.proc = o; else if (o.name === 'native-grass') roots.grass = o; });
  }
  function player() { try { var p = A().position && A().position(); if (p) return { x: p.x, y: p.y, z: p.z }; } catch (e) { } var c = W() && W().render && W().render.camera; return c ? { x: c.position.x, y: c.position.y, z: c.position.z } : null; }
  function gy(x, z, top) { try { var v = A().groundY ? A().groundY(x, z, top) : null; return (typeof v === 'number' && isFinite(v)) ? v : null; } catch (e) { return null; } }

  // ground under a plant: the plant's own trunk collider would answer the raycast, so sample a ring around it and
  // take the median of what comes back.
  function groundUnder(x, y, z, r) {
    var vals = [], d = [[r, 0], [-r, 0], [0, r], [0, -r], [r * 0.7, r * 0.7], [-r * 0.7, -r * 0.7]];
    for (var i = 0; i < d.length; i++) { var g = gy(x + d[i][0], z + d[i][1], y + 4); /* start just above the plant so bridges/overpasses never count as ground */ if (g != null) vals.push(g); }
    if (vals.length < 3) return null;
    vals.sort(function (a, b) { return a - b; }); return vals[vals.length >> 1];
  }
  function onRoad(x, z, pad) {
    var es; try { es = A().rrRoadEdgesNear ? A().rrRoadEdgesNear(x, z, 30, 16) || [] : []; } catch (e) { return false; }
    for (var i = 0; i < es.length; i++) {
      var e = es[i], hw = (e.width || 4) - 0.6 + pad; // graph half-width runs a little wide: keep pavements
      var dirs = e.dirs || [];
      if (!dirs.length && Math.hypot(x - e.x, z - e.z) < hw) return true;
      for (var j = 0; j < dirs.length; j++) {
        var u = dirs[j], vx = x - e.x, vz = z - e.z, al = vx * u[0] + vz * u[1];
        if (al < 0 || al > (e.d || 20)) continue;
        var px = vx - al * u[0], pz = vz - al * u[1];
        if (Math.hypot(px, pz) < hw) return true;
      }
    }
    return false;
  }
  function hide(o, why) {
    o.traverse(function (m) { if (m.layers) { m.userData.rrVegFixMask = m.layers.mask; m.layers.set(HIDDEN_LAYER); } });
    checked.set(o, 'hid:' + why); hidden.push(o); stats[why]++;
  }
  function unhideAll() {
    hidden.forEach(function (o) { o.traverse(function (m) { if (m.layers && m.userData.rrVegFixMask != null) { m.layers.mask = m.userData.rrVegFixMask; delete m.userData.rrVegFixMask; } }); });
    var n = hidden.length; hidden = []; checked = new WeakMap(); return n;
  }

  var tmp = null;
  function checkProc(p) {
    var root = roots.proc; if (!root) return;
    var T = THREE(); if (!T) return; if (!tmp) tmp = new T.Vector3();
    var t = tol(), n = 0, R2 = CFG.radius * CFG.radius;
    var kids = root.children;
    for (var i = 0; i < kids.length && n < CFG.perTick; i++) {
      var o = kids[i]; if (checked.has(o)) continue;
      var info = o.userData && o.userData.nativeProcedural; if (!info) { checked.set(o, 'skip'); continue; }
      o.updateMatrixWorld(true); tmp.setFromMatrixPosition(o.matrixWorld);
      var dx = tmp.x - p.x, dz = tmp.z - p.z; if (dx * dx + dz * dz > R2) continue; // ground only valid near the player
      n++;
      var g = groundUnder(tmp.x, tmp.y, tmp.z, 1.6); if (g == null) continue; // collision not streamed yet: retry later
      stats.checked++;
      var diff = tmp.y - g;
      if (diff > t.float) { hide(o, 'floating'); continue; }
      if (diff < -t.sink) { hide(o, 'buried'); continue; }
      if (onRoad(tmp.x, tmp.z, t.road)) { hide(o, 'road'); continue; }
      checked.set(o, 'ok');
    }
  }
  // grass patches are instanced per ground triangle; hide a whole patch only when its centre sits on a road
  function checkGrass(p) {
    var root = roots.grass; if (!root) return;
    var T = THREE(); if (!T) return; var box = new T.Box3(), c = new T.Vector3(), n = 0;
    root.children.forEach(function (m) {
      if (n > 20 || checked.has(m) || !m.isInstancedMesh || !m.count) return;
      try { if (m.computeBoundingBox) { m.computeBoundingBox(); box.copy(m.boundingBox).applyMatrix4(m.matrixWorld); } else box.setFromObject(m); } catch (e) { return; }
      if (box.isEmpty()) return; box.getCenter(c);
      if (Math.hypot(c.x - p.x, c.z - p.z) > 70) return; n++;
      if (onRoad(c.x, c.z, -0.5)) { hide(m, 'grass'); } else checked.set(m, 'ok');
    });
  }
  function tick() {
    if (!CFG.enabled) return;
    var a = A(); if (!a.isStarted || !a.isStarted()) return;
    findRoots(); var p = player(); if (!p) return;
    try { checkProc(p); } catch (e) { console.warn('[RR vegfix]', e); }
    try { checkGrass(p); } catch (e) { }
    if (hidden.length > 4000) hidden = hidden.filter(function (o) { return !!o.parent; }); // forget streamed-out objects
  }
  setInterval(tick, 1500); // v14: less main-thread work

  function status() {
    return 'Vegetation fix ' + (CFG.enabled ? 'ON' : 'off') + (CFG.strict ? ' (strict)' : '') + ' | checked ' + stats.checked + ' | hidden: ' +
      stats.floating + ' floating, ' + stats.buried + ' buried, ' + stats.road + ' on roads, ' + stats.grass + ' grass patches on roads';
  }
  window.RRVegFix = { config: CFG, status: status, rescan: function () { return unhideAll(); }, showAll: unhideAll, stats: stats };

  function term() {
    var T = window.RRTerminal; if (!T || !T.cmd) return false;
    T.cmd('vegfix', 'vegfix [on|off|show|rescan|strict|normal]', 'v13 hide map plants that float, are buried or sit on roads', function (a) {
      var c = ((a || [])[0] || 'status').toLowerCase();
      if (c === 'on' || c === 'off') { CFG.enabled = c === 'on'; save(); if (!CFG.enabled) unhideAll(); }
      else if (c === 'show') T.print('Brought back ' + unhideAll() + ' hidden objects (fix paused until "vegfix on").'), CFG.enabled = false, save();
      else if (c === 'rescan') T.print('Rescanning (' + unhideAll() + ' objects re-checked).');
      else if (c === 'strict' || c === 'normal') { CFG.strict = c === 'strict'; save(); unhideAll(); }
      T.print(status());
    });
    return true;
  }
  if (!term()) { var tries = 0, iv = setInterval(function () { if (term() || ++tries > 40) clearInterval(iv); }, 300); }
})();
