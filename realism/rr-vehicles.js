/* RealismRoleplay CUSTOM VEHICLES v1.3 (v37) - your own .glb car models, driven like any normal vehicle.
 * How it works: a real game car (the "base") is spawned for the physics, handling, collisions, damage and entering/exiting,
 * its own body is hidden, and YOUR model is attached on top of it. So your car drives exactly like a normal vehicle.
 *
 * HARD-CODED VEHICLES (v37): vehicles come ONLY from the config files shipped with the game:
 *   custom/vehicle_config.json  (main place: slots with a category, price, wheels...)  and  custom/vehicles.json.
 * Players can NOT add, import, drag & drop or adjust vehicles in game. There is no in-game .glb loader.
 *
 * Add a car (server owner / developer):
 *   1. Put the model in  custom/models/vehicles/  (e.g. custom/models/vehicles/my_supra.glb)
 *   2. Fill one of the open slots in custom/vehicle_config.json (set "enabled": true and "category")
 *   3. Reload the page. It appears in the vehicle spawner / dealer under the category you set.
 *
 * vehicles.json entry fields (only id + file are required):
 *   id, name, file (.glb path, relative to custom/), class (compact|sedan|sports|muscle|suv|pickup|van|truck|bike|police)
 *   or baseModel (any GTA SA vehicle id, overrides class), size (length in metres, default auto from base car),
 *   rot [x,y,z] degrees (use [0,180,0] if it drives backwards), offset [x,y,z] metres (raise/lower with y),
 *   scale (used when size is not set), hideBase (default true), color [primary,secondary] (base paint, for hideBase:false),
 *   wheels: { "lf": "node name", "rf": ..., "lb": ..., "rb": ... }  (optional; otherwise nodes whose name contains
 *   "wheel" are spun automatically), spinWheels (default true).
 *
 * Terminal (~):  vehicle list | vehicle spawn <id> | vehicle despawn | vehicle info   (read/spawn only, no editing)
 */
(function () {
  'use strict';
  if (window.RRVehicles) return;
  var A = function () { return window.__WG_API || {}; };
  var T = function () { return window.__RR_THREE || window.__WG_THREE || (window.RRCustomCore && window.RRCustomCore.THREE); };
  var BASE = function () { return window.__RR_CUSTOM_BASE || (function () { var s = document.querySelector('script[src*="realism/boot.js"]'); return s ? s.src.replace(/realism\/boot\.js.*$/, 'custom/') : 'custom/'; })(); };
  function url(u) { return /^(https?:|\/)/.test(u) ? u : BASE() + u; }
  function toast(m) { try { if (window.RRUI && window.RRUI.toast) return window.RRUI.toast(m); } catch (e) { } console.log('[RR vehicles] ' + m); }

  // GTA SA base cars used for physics, by class (size / handling closest to the class)
  var CLASS = { compact: 496, sedan: 405, sports: 411, super: 411, muscle: 402, suv: 400, pickup: 422, van: 482, truck: 455, bike: 522, motorbike: 522, police: 596, taxi: 420, coupe: 475 };
  var list = [], byId = {}, spawned = []; // spawned: {car, e, root, wrap, wheels:[], last, base dummies}

  function norm(e) {
    if (!e || !(e.file || e.glb)) return null;
    e.id = String(e.id || (e.file || e.glb).split('/').pop().replace(/\.glb$/i, '')).toLowerCase();
    e.name = e.name || e.id; e.file = e.file || e.glb;
    return e;
  }
  function load() {
    return fetch(BASE() + 'vehicles.json?v=' + Date.now()).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (j) {
        var arr = Array.isArray(j) ? j : (j.vehicles || []);
        list = []; byId = {};
        arr.forEach(function (e) { if (e && String(e.id || '').charAt(0) === '_') return; e = norm(Object.assign({}, e)); if (e) { list.push(e); byId[e.id] = e; } });
        return list;
      }).catch(function (err) { console.warn('[RR vehicles] vehicles.json not loaded:', err); list = []; byId = {}; return list; });
  }
  var ready = load();

  var extra = {}; // v36: vehicles added at runtime by the config system (rr-vehicle-config.js)
  function baseFor(e) { return e.baseModel || CLASS[String(e['class'] || '').toLowerCase()] || 411; }

  // ---- v36: wheel detection, auto-facing and wheel pivots -----------------
  var WRE = /wheel|tire|tyre|rim/, WNOT = /steer|arch|well|cover|caliper|brake|disc|fender|guard/;
  var YAW = { '+z': 0, z: 0, '-z': 180, '+x': -90, x: -90, '-x': 90 };
  function v3(a) { return Array.isArray(a) ? [+a[0] || 0, +a[1] || 0, +a[2] || 0] : [0, 0, 0]; }
  function boxOf(THREE, o) { o.updateMatrixWorld(true); return new THREE.Box3().setFromObject(o); }
  function byName(obj, n) {
    if (!n) return null; var x = obj.getObjectByName(n); if (x) return x;
    var low = String(n).toLowerCase(); obj.traverse(function (m) { if (!x && String(m.name || '').toLowerCase() === low) x = m; });
    return x;
  }
  function isFrontName(n) {
    if (/rear|back|(^|[^a-z])(lb|rb|rl|rr|bl|br)([^a-z]|$)/.test(n)) return false;
    return /front|(^|[^a-z])(f|fl|fr|lf|rf)([^a-z0-9]|$)/.test(n);
  }
  function findWheels(obj, e) {
    var out = [], named = e.wheels && typeof e.wheels === 'object' ? e.wheels : null, seen = [];
    function add(node, key, front, tagged) { if (node && seen.indexOf(node) < 0) { seen.push(node); out.push({ node: node, key: key, front: front, tagged: tagged, side: key.charAt(0) }); } }
    if (named) Object.keys(named).forEach(function (k) {
      [].concat(named[k] || []).forEach(function (n) { add(byName(obj, n), k, k.charAt(1) === 'f' || /front/.test(k), true); });
    });
    [].concat(e.extraWheels || []).forEach(function (n) { add(byName(obj, n), 'x:' + n, false, false); });
    if (out.length) return out;
    var hits = [];
    obj.traverse(function (m) { var n = String(m.name || '').toLowerCase(); if (n && WRE.test(n) && !WNOT.test(n)) hits.push(m); });
    hits.filter(function (m) { var p = m.parent; while (p && p !== obj) { if (hits.indexOf(p) >= 0) return false; p = p.parent; } return true; })
      .forEach(function (m) { var n = String(m.name).toLowerCase(); add(m, n, isFrontName(n), isFrontName(n) || /rear|back/.test(n)); });
    return out;
  }
  // which way the model's nose points: front wheels vs rear wheels, else long side of the box
  function autoYaw(THREE, root, e) {
    var f = [], b = [];
    findWheels(root, e).forEach(function (w) { if (!w.tagged) return; var c = boxOf(THREE, w.node).getCenter(new THREE.Vector3()); (w.front ? f : b).push(c); });
    if (f.length && b.length) {
      var avg = function (arr) { var s = new THREE.Vector3(); arr.forEach(function (c) { s.add(c); }); return s.multiplyScalar(1 / arr.length); };
      var d = avg(f).sub(avg(b));
      if (Math.abs(d.z) >= Math.abs(d.x)) return d.z >= 0 ? 0 : 180;
      return d.x >= 0 ? -90 : 90;
    }
    var s = boxOf(THREE, root).getSize(new THREE.Vector3());
    return s.x > s.z * 1.15 ? -90 : 0;
  }
  function yawFor(THREE, root, e) {
    var fw = String(e.forward == null || e.forward === '' ? 'auto' : e.forward).toLowerCase().replace(/\s/g, '');
    var y = fw === 'auto' ? autoYaw(THREE, root, e) : (fw in YAW ? YAW[fw] : (+fw || 0));
    return y + (+e.yaw || 0);
  }
  // put every wheel inside steer + spin groups placed at the wheel's own centre,
  // so it rolls around its hub instead of the model's origin / whole axle
  function rigWheels(THREE, wrap, e) {
    var whole = boxOf(THREE, wrap), wc = whole.getCenter(new THREE.Vector3()), ws = whole.getSize(new THREE.Vector3()), out = [];
    findWheels(wrap, e).forEach(function (w) {
      var bb = boxOf(THREE, w.node); if (bb.isEmpty()) return;
      var c = bb.getCenter(new THREE.Vector3()), s = bb.getSize(new THREE.Vector3());
      if (s.z > ws.z * 0.45) return; // node holds front AND rear wheels: can't roll about one hub
      var steerG = new THREE.Group(), spinG = new THREE.Group();
      steerG.name = 'rr-wheel-steer:' + w.key; spinG.name = 'rr-wheel-spin:' + w.key;
      steerG.position.copy(c); steerG.add(spinG); wrap.add(steerG); wrap.updateMatrixWorld(true);
      if (spinG.attach) spinG.attach(w.node); else { w.node.parent.remove(w.node); w.node.position.sub(c); spinG.add(w.node); }
      var front = w.tagged ? w.front : c.z > wc.z; // after facing, +Z is the nose
      out.push({ node: w.node, key: w.key, steerG: steerG, spinG: spinG, front: front, axle: s.x > ws.x * 0.6,
        radius: +e.wheelRadius || Math.max(0.08, Math.max(s.y, Math.min(s.x, s.z)) / 2) });
    });
    return out;
  }

  function buildModel(e, carLength) {
    var core = window.RRCustomCore, THREE = T();
    if (!core || !THREE) return Promise.reject(new Error('Start the game first (model loader not ready).'));
    return core.loadGLB(url(e.file)).then(function (g) {
      var obj = g.scene, wrap = new THREE.Group(), turn = new THREE.Group(), d = Math.PI / 180;
      wrap.name = 'rr-vehicle:' + e.id; turn.name = 'rr-vehicle-turn';
      wrap.add(turn); turn.add(obj);
      var r = v3(e.rot); obj.rotation.x += r[0] * d; obj.rotation.y += r[1] * d; obj.rotation.z += r[2] * d;
      turn.rotation.y = yawFor(THREE, turn, e) * d;
      var b = boxOf(THREE, wrap), s = b.getSize(new THREE.Vector3());
      var size = +e.size || carLength || 0, mx = Math.max(s.x, s.z) || 1;
      if (size) obj.scale.multiplyScalar(size / mx);
      if (+e.scale) obj.scale.multiplyScalar(+e.scale);
      b = boxOf(THREE, wrap);
      var c = b.getCenter(new THREE.Vector3());
      turn.position.y -= b.min.y;
      if (e.center !== false) { turn.position.x -= c.x; turn.position.z -= c.z; }
      var o = v3(e.offset); turn.position.x += o[0]; turn.position.y += o[1] + (+e.groundY || 0); turn.position.z += o[2];
      obj.traverse(function (m) { if (m.isMesh) { m.castShadow = e.shadows !== false; m.receiveShadow = true; m.frustumCulled = false; } });
      wrap.userData.rrKeep = true;
      wrap.userData.rrWheels = e.spinWheels === false ? [] : rigWheels(THREE, wrap, e);
      return wrap;
    });
  }

  function measure(root) {
    var THREE = T(); if (!THREE) return { len: 0, minY: 0 };
    try {
      var b = new THREE.Box3(), inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), tmp = new THREE.Box3();
      root.updateMatrixWorld(true);
      root.traverse(function (m) { if (m.isMesh && m.geometry) { if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); tmp.copy(m.geometry.boundingBox).applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld)); b.union(tmp); } });
      if (b.isEmpty()) return { len: 0, minY: 0 };
      var s = b.getSize(new THREE.Vector3());
      return { len: Math.max(s.x, s.z), minY: b.min.y };
    } catch (x) { return { len: 0, minY: 0 }; }
  }

  function hideBase(rec) {
    rec.root.children.forEach(function (c) { if (c !== rec.wrap && c.visible) c.visible = false; });
  }

  function spawn(id, opts) {
    opts = opts || {};
    return ready.then(function () {
      var k = String(id || '').toLowerCase().replace(/^custom:/, ''); var e = extra[k] || byId[k];
      if (!e) throw new Error('No custom vehicle "' + id + '". Type: vehicle list');
      var a = A(); if (!a.spawnVehicle) throw new Error('Start the game first.');
      return Promise.resolve(a.spawnVehicle(baseFor(e), { drive: opts.drive !== false && e.drive !== false })).then(function (car) {
        var root = car && (car.root || (car.car && car.car.root));
        if (!root) throw new Error((a.lastSpawnError && a.lastSpawnError()) || window.__WG_lastSpawnError || 'No free space to spawn here.');
        var m = measure(root);
        return buildModel(e, m.len).then(function (wrap) {
          wrap.position.y = m.minY || 0;
          if (e.hideBase !== false) root.children.forEach(function (c) { c.visible = false; });
          else if (e.color && a.paintCar) { try { a.paintCar(car, e.color[0], e.color[1] != null ? e.color[1] : e.color[0]); } catch (x) { } }
          root.add(wrap); wrap.updateMatrixWorld(true);
          car.rrCustom = e.id; car.rrCustomVehicle = e.id;
          var rec = { car: car, e: e, root: root, wrap: wrap, wheels: wrap.userData.rrWheels || [], last: null, spin: 0, dist: 0,
            dummies: ['wheel_lf_dummy', 'wheel_rf_dummy'].map(function (n) { return root.getObjectByName(n); }).filter(Boolean) };
          spawned.push(rec);
          while (spawned.length > 6) despawnRec(spawned.shift()); // keep memory in check
          toast(e.name + ' spawned' + (rec.wheels.length ? ' (' + rec.wheels.length + ' wheels animated)' : ''));
          return car;
        });
      });
    });
  }

  function despawnRec(rec) {
    try { rec.wrap.parent && rec.wrap.parent.remove(rec.wrap); } catch (x) { }
    try { rec.wrap.traverse(function (m) { if (m.isMesh) { m.geometry && m.geometry.dispose(); var ms = Array.isArray(m.material) ? m.material : [m.material]; ms.forEach(function (mt) { if (!mt) return; for (var k in mt) if (mt[k] && mt[k].isTexture) mt[k].dispose(); mt.dispose && mt.dispose(); }); } }); } catch (x) { }
  }

  // per-frame: keep the base body hidden, spin + steer wheels, drop records whose car was removed from the world
  var tmpV = null, frameN = 0;
  function tick() {
    if (!spawned.length) return;
    var THREE = T(); if (!THREE) return; tmpV = tmpV || new THREE.Vector3();
    frameN++;
    for (var i = spawned.length - 1; i >= 0; i--) {
      var rec = spawned[i];
      var attached = false, p = rec.root; while (p) { if (p.isScene) { attached = true; break; } p = p.parent; }
      if (!attached) { if (frameN % 120 === 0 && !rec.root.parent) { despawnRec(rec); spawned.splice(i, 1); } continue; }
      if (rec.e.hideBase !== false && frameN % 15 === 0) hideBase(rec);
      if (!rec.wheels.length) continue;
      rec.root.getWorldPosition(tmpV);
      if (rec.last) {
        var dx = tmpV.x - rec.last.x, dz = tmpV.z - rec.last.z, dist = Math.sqrt(dx * dx + dz * dz);
        if (dist < 5) {
          var fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(rec.root.getWorldQuaternion(new THREE.Quaternion()));
          var sign = (dx * fwd.x + dz * fwd.z) >= 0 ? 1 : -1;
          rec.dist += sign * dist;
        }
      }
      rec.last = tmpV.clone();
      var steer = 0; if (rec.dummies[0]) steer = rec.dummies[0].rotation.z || rec.dummies[0].rotation.y || 0;
      var E = rec.e, ax = /^[xyz]$/.test(E.wheelAxis) ? E.wheelAxis : 'x', sd = +E.spinDir || 1, st = E.steerAxis && /^[xyz]$/.test(E.steerAxis) ? E.steerAxis : 'y';
      var mxs = (E.maxSteer != null ? +E.maxSteer : 35) * Math.PI / 180;
      steer = Math.max(-mxs, Math.min(mxs, steer * (+E.steerDir || 1)));
      rec.wheels.forEach(function (w) {
        if (!w.spinG) return;
        w.spinG.rotation.set(0, 0, 0); w.spinG.rotation[ax] = sd * rec.dist / (w.radius || 0.35);
        if (w.front && !w.axle && E.steer !== false) { w.steerG.rotation.set(0, 0, 0); w.steerG.rotation[st] = steer; }
      });
    }
  }
  (function hook() {
    if (window.RRCustom && window.RRCustom.onFrame) { window.RRCustom.onFrame(tick); return; }
    var prev = window.__WG_tick; if (typeof prev === 'function' || window.__WG) { window.__WG_tick = function () { try { prev && prev.apply(this, arguments); } catch (x) { } tick(); }; return; }
    setTimeout(hook, 1000);
  })();

  function despawnLast() {
    var rec = spawned.pop(); if (!rec) return false;
    despawnRec(rec); try { A().despawnLast && A().despawnLast(); } catch (x) { }
    return true;
  }

  // ---------------------------------------------------------------- garage menu (key 0)

  var menu = null;
  function closeMenu() { if (menu) { menu.remove(); menu = null; } }
  function openMenu() {
    if (menu) return closeMenu();
    ready.then(function () {
      menu = document.createElement('div');
      menu.style.cssText = 'position:fixed;right:20px;top:80px;z-index:99999;background:rgba(10,12,16,.92);color:#fff;font:14px system-ui,sans-serif;padding:14px;border-radius:10px;min-width:240px;max-height:70vh;overflow:auto;box-shadow:0 6px 24px rgba(0,0,0,.5)';
      var h = '<div style="font-weight:700;margin-bottom:8px">My Vehicles <span style="opacity:.6;font-weight:400">(0 to close)</span></div>';
      if (!list.length) h += '<div style="opacity:.8;line-height:1.4">No custom vehicles on this server yet.</div>';
      menu.innerHTML = h;
      list.forEach(function (e) {
        var b = document.createElement('button');
        b.textContent = e.name; b.style.cssText = 'display:block;width:100%;margin:4px 0;padding:8px;border:0;border-radius:6px;background:#2a7de1;color:#fff;cursor:pointer;text-align:left';
        b.onclick = function () { closeMenu(); spawn(e.id).catch(function (err) { toast(err.message); }); };
        menu.appendChild(b);
      });
      document.body.appendChild(menu);
    });
  }
  window.addEventListener('keydown', function (ev) {
    if (ev.code !== 'Digit0' || ev.repeat) return;
    var t = ev.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    openMenu();
  });

  // ---------------------------------------------------------------- terminal
  (function reg() {
    var TT = window.RRTerminal; if (!TT || !TT.cmd) return setTimeout(reg, 800);
    TT.cmd('vehicle', 'vehicle list|spawn <id>|despawn|info', 'Server vehicles from the config files (read only)', function (args) {
      var sub = (args[0] || 'list').toLowerCase();
      var all = function () { return list.concat(Object.keys(extra).map(function (k) { return extra[k]; })); };
      if (sub === 'list') return ready.then(function () { var a = all(); if (!a.length) return TT.print('No custom vehicles on this server.', 'm'); a.forEach(function (e) { TT.print(e.id + '  ' + e.name + '  (base ' + baseFor(e) + ')'); }); });
      if (sub === 'spawn') return spawn(args[1], { drive: args[2] !== 'park' }).then(function () { TT.print('Spawned ' + args[1], 'ok'); }).catch(function (err) { TT.print(err.message, 'err'); });
      if (sub === 'despawn') return TT.print(despawnLast() ? 'Removed your last custom vehicle' : 'Nothing to remove', 'm');
      if (sub === 'info') return TT.print(spawned.length + ' custom vehicle(s) in the world: ' + spawned.map(function (r) { return r.e.id + ' (' + r.wheels.length + ' wheels)'; }).join(', '));
      if (sub === 'load' || sub === 'fit' || sub === 'scan' || sub === 'import') return TT.print('Vehicles are set by the server config (custom/vehicle_config.json). They cannot be added or changed in game.', 'err');
      TT.print('Usage: vehicle list|spawn <id>|despawn|info', 'err');
    });
  })();

  window.RRVehicles = {
    version: '1.3', hardcoded: true,
    list: function () { return list.concat(Object.keys(extra).map(function (k) { return extra[k]; })); },
    // v36 config system hooks
    register: function (e) { var cp = norm(Object.assign({}, e)); if (!cp) return null; cp.fromConfig = true; extra[cp.id] = cp; return cp; },
    unregister: function (id) { var k = String(id || '').toLowerCase().replace(/^custom:/, ''); var had = !!extra[k]; delete extra[k]; return had; },
    get: function (id) { var k = String(id || '').toLowerCase().replace(/^custom:/, ''); return extra[k] || byId[k] || null; },
    clearRegistered: function () { extra = {}; }, ready: function () { return ready; }, spawn: spawn, reload: function () { ready = load(); return ready; },
    despawnLast: despawnLast, spawned: function () { return spawned.map(function (r) { return r.e.id; }); },
    trim: function () { while (spawned.length > 2) despawnRec(spawned.shift()); }, classes: CLASS, menu: openMenu
  };
})();
