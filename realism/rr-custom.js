// RealismRoleplay v8 · Custom content (Three.js / WebGL).
// - Shared light hub (window.RRLights) feeding the native renderer's point lights, coronas and ground pools.
// - Custom content registry from custom/manifest.json: your own .glb models (vehicles, weapons, tools, props)
//   and procedural Three.js objects described in JSON (or built from the console with RRCustom.three).
// - Terminal commands: custom, cspawn, cgive, cdrop, cclear, creload.
(function () {
  'use strict';
  if (window.RRCustom) return;

  var W = function () { return window.__WG; };
  var A = function () { return window.__WG_API || {}; };
  var T = function () { return window.__RR_THREE || window.__WG_THREE || (window.RRCustomCore && window.RRCustomCore.THREE); };
  var R = function () { return window.RRUI; };
  var toast = function (m, k, ms) { try { R() && R().toast ? R().toast(m, k || 'info', ms || 2600) : console.log('[RR]', m); } catch (e) { } };
  var realismBase = (document.currentScript && document.currentScript.src) ? document.currentScript.src.replace(/rr-custom\.js(\?.*)?$/, '') : './realism/';
  var CUSTOM_BASE = realismBase + '../custom/';
  window.__RR_CUSTOM_BASE = CUSTOM_BASE;

  // ---------------------------------------------------------------- frame hook (shared helper)
  var frameFns = [];
  function onFrame(fn) { frameFns.push(fn); }
  function hookTick() {
    var prev = window.__WG_tick;
    window.__WG_tick = function (a, b) { if (prev) prev(a, b); for (var i = 0; i < frameFns.length; i++) { try { frameFns[i](a); } catch (e) { console.warn('[RR custom] frame', e); frameFns.splice(i, 1); i--; } } };
  }
  if (window.__WG) hookTick(); else window.addEventListener('webgta:ready', hookTick, { once: true });

  // ---------------------------------------------------------------- night factor (0 day … 1 night)
  function night() {
    var t = 720; try { var v = A().time && A().time(); if (typeof v === 'number') t = v; } catch (e) { }
    var h = t / 60;
    if (h >= 20.5 || h < 5) return 1;
    if (h >= 19 && h < 20.5) return (h - 19) / 1.5;
    if (h >= 5 && h < 6.5) return 1 - (h - 5) / 1.5;
    return 0;
  }

  // ---------------------------------------------------------------- light hub
  // Providers: fn(camBrowserPos, nightFactor) -> {lights:[], coronas:[], pools:[]} in native axes [x, -z, y].
  // Each item may carry _d (distance to camera); the hub keeps the nearest within the budget.
  var providers = [];
  var BUDGET = { lights: 8, coronas: 22, pools: 6 };
  function camPos() { try { return W().render.camera.position; } catch (e) { return null; } }
  window.RRLights = {
    add: function (fn) { providers.push(fn); },
    budget: BUDGET,
    native: function (x, y, z) { return [x, -z, y]; },
    night: night
  };
  var prevLights = window.__RR_LIGHTS;
  window.__RR_LIGHTS = {
    frame: function (cam, t) {
      var out = { lights: [], coronas: [], pools: [] };
      if (prevLights && prevLights.frame) { try { var p = prevLights.frame(cam, t); if (p) { (p.lights || []).forEach(function (l) { out.lights.push(l); }); (p.coronas || []).forEach(function (c) { out.coronas.push(c); }); (p.pools || []).forEach(function (q) { out.pools.push(q); }); } } catch (e) { prevLights = null; } }
      var c = camPos(); if (!c) return out;
      var n = night(), L = [], C = [], P = [];
      for (var i = 0; i < providers.length; i++) {
        var r; try { r = providers[i](c, n); } catch (e) { console.warn('[RR lights] provider', e); providers.splice(i, 1); i--; continue; }
        if (!r) continue;
        if (r.lights) L = L.concat(r.lights); if (r.coronas) C = C.concat(r.coronas); if (r.pools) P = P.concat(r.pools);
      }
      var by = function (a, b) { return (a._d || 0) - (b._d || 0); };
      L.sort(by).slice(0, BUDGET.lights).forEach(function (l) { delete l._d; out.lights.push(l); });
      C.sort(by).slice(0, BUDGET.coronas).forEach(function (l) { delete l._d; out.coronas.push(l); });
      P.sort(by).slice(0, BUDGET.pools).forEach(function (l) { delete l._d; out.pools.push(l); });
      return out;
    }
  };

  // ---------------------------------------------------------------- procedural objects (JSON spec -> THREE.Group)
  // spec = { parts:[ { shape:'box'|'cylinder'|'sphere'|'cone'|'torus'|'capsule'|'plane', size:[..], pos:[x,y,z], rot:[deg,deg,deg],
  //                    color:'#hex', emissive:'#hex', emissiveIntensity:1, metal:0..1, rough:0..1, opacity:1, basic:false, name:'muzzle' } ] }
  function buildProcedural(spec) {
    var THREE = T(); var g = new THREE.Group(); g.name = spec.name || 'rr-procedural';
    (spec.parts || []).forEach(function (p) {
      var s = p.size || [1, 1, 1], geo;
      switch (p.shape) {
        case 'cylinder': geo = new THREE.CylinderGeometry(s[0], s[1] != null ? s[1] : s[0], s[2] || 1, p.segments || 16); break;
        case 'sphere': geo = new THREE.SphereGeometry(s[0], p.segments || 16, Math.max(8, (p.segments || 16) >> 1)); break;
        case 'cone': geo = new THREE.ConeGeometry(s[0], s[1] || 1, p.segments || 16); break;
        case 'torus': geo = new THREE.TorusGeometry(s[0], s[1] || 0.1, 8, p.segments || 24); break;
        case 'capsule': geo = new THREE.CapsuleGeometry(s[0], s[1] || 1, 4, p.segments || 12); break;
        case 'plane': geo = new THREE.PlaneGeometry(s[0], s[1] || s[0]); break;
        case 'empty': geo = null; break;
        default: geo = new THREE.BoxGeometry(s[0], s[1] != null ? s[1] : s[0], s[2] != null ? s[2] : s[0]);
      }
      var o;
      if (geo) {
        var mat = p.basic ? new THREE.MeshBasicMaterial({ color: p.color || '#cccccc', transparent: p.opacity != null && p.opacity < 1, opacity: p.opacity != null ? p.opacity : 1, side: p.shape === 'plane' ? THREE.DoubleSide : THREE.FrontSide })
          : new THREE.MeshStandardMaterial({ color: p.color || '#cccccc', emissive: p.emissive || '#000000', emissiveIntensity: p.emissiveIntensity != null ? p.emissiveIntensity : 1, metalness: p.metal != null ? p.metal : 0.2, roughness: p.rough != null ? p.rough : 0.6, transparent: p.opacity != null && p.opacity < 1, opacity: p.opacity != null ? p.opacity : 1, side: p.shape === 'plane' ? THREE.DoubleSide : THREE.FrontSide });
        o = new THREE.Mesh(geo, mat);
      } else o = new THREE.Object3D();
      if (p.name) o.name = p.name;
      var q = p.pos || [0, 0, 0]; o.position.set(q[0], q[1], q[2]);
      var r = p.rot || [0, 0, 0], d = Math.PI / 180; o.rotation.set(r[0] * d, r[1] * d, r[2] * d);
      g.add(o);
    });
    return g;
  }

  // ---------------------------------------------------------------- registry
  var DEFAULT_MANIFEST = { vehicles: [], weapons: [], tools: [], props: [], procedural: {} };
  var manifest = DEFAULT_MANIFEST, byId = {};
  function url(u) { return /^(https?:|blob:|data:|\/)/.test(u) ? u : CUSTOM_BASE + u; }
  function index() {
    byId = {};
    ['vehicles', 'weapons', 'tools', 'props'].forEach(function (k) { (manifest[k] || []).forEach(function (e) { e._kind = k; byId[String(e.id).toLowerCase()] = e; }); });
  }
  function loadManifest() {
    var get = typeof fetch === 'function' ? fetch(CUSTOM_BASE + 'manifest.json?v=' + Date.now()) : Promise.reject(new Error('fetch unavailable'));
    return get.then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (m) { manifest = Object.assign({}, DEFAULT_MANIFEST, m); index(); return manifest; })
      .catch(function (e) { console.warn('[RR custom] manifest.json not loaded:', e); manifest = DEFAULT_MANIFEST; index(); return manifest; });
  }
  var ready = loadManifest();

  /** Builds the visual for an entry: its .glb (your own model) or its procedural spec. Resolves to a THREE.Object3D. */
  function makeObject(e) {
    var core = window.RRCustomCore; var THREE = T();
    if (!THREE) return Promise.reject(new Error('Three.js is not ready yet (start the game first).'));
    var p;
    if (e.glb) {
      if (!core) return Promise.reject(new Error('GLB loader not ready.'));
      p = core.loadGLB(url(e.glb)).then(function (g) { return g.scene; });
    } else {
      var spec = typeof e.procedural === 'string' ? (manifest.procedural || {})[e.procedural] : e.procedural;
      if (!spec) return Promise.reject(new Error('Entry "' + e.id + '" has neither "glb" nor "procedural".'));
      p = Promise.resolve(buildProcedural(spec));
    }
    return p.then(function (obj) {
      var wrap = new THREE.Group(); wrap.name = 'rr-custom:' + e.id; wrap.add(obj);
      if (e.size && core) core.fit(obj, e.size); else if (e.scale) obj.scale.setScalar(e.scale);
      var o = e.offset || [0, 0, 0], r = e.rot || [0, 0, 0], d = Math.PI / 180;
      obj.position.x += o[0]; obj.position.y += o[1]; obj.position.z += o[2];
      obj.rotation.x += r[0] * d; obj.rotation.y += r[1] * d; obj.rotation.z += r[2] * d;
      obj.traverse(function (m) { if (m.isMesh) { m.castShadow = false; m.frustumCulled = true; } });
      return wrap;
    });
  }

  // ---------------------------------------------------------------- vehicles: real SA physics base + your model on top
  function spawnVehicle(e) {
    var a = A(); if (!a.spawnVehicle) return Promise.reject(new Error('Game not started.'));
    var base = e.baseModel || 411;
    return Promise.all([makeObject(e), Promise.resolve(a.spawnVehicle(base, { drive: e.drive !== false }))]).then(function (res) {
      var obj = res[0], car = res[1];
      var root = car && (car.root || (car.car && car.car.root));
      if (!root) throw new Error(window.__WG_lastSpawnError || 'No free space to spawn here.');
      if (e.hideBase !== false) root.children.forEach(function (c) { c.visible = false; });
      root.add(obj); obj.updateMatrixWorld(true);
      car.rrCustom = e.id;
      return car;
    });
  }

  // ---------------------------------------------------------------- held weapons / tools (right hand bone 24)
  var held = null; // {e, obj, baseId, hidden:[]}
  function hand() { try { var v = W().render.nativeCharacter; return v && v.hand ? v.hand(24) : null; } catch (e) { return null; } }
  function dropHeld(silent) {
    if (!held) return;
    try { held.obj.parent && held.obj.parent.remove(held.obj); } catch (e) { }
    held.hidden.forEach(function (o) { o.visible = true; });
    if (held.e._kind === 'tools') window.__RR_BLOCK_FIRE = false;
    if (!silent) toast('Put away ' + (held.e.name || held.e.id));
    held = null;
  }
  function giveHeld(e) {
    var a = A(); dropHeld(true);
    if (e._kind === 'weapons' && e.baseWeapon) { try { a.giveWeapon(e.baseWeapon, e.ammo || 500); a.selectWeapon && a.selectWeapon(e.baseWeapon); } catch (x) { } }
    if (e._kind === 'tools') { try { a.selectWeapon && a.selectWeapon(0); } catch (x) { } window.__RR_BLOCK_FIRE = true; }
    return makeObject(e).then(function (obj) {
      held = { e: e, obj: obj, baseId: e.baseWeapon || 0, hidden: [], attachTries: 0 };
      attach();
      toast('Equipped ' + (e.name || e.id) + (e._kind === 'tools' ? ' (tool)' : ''), 'ok');
      return obj;
    });
  }
  function attach() {
    if (!held) return;
    var h = hand();
    if (h && held.obj.parent !== h) { h.add(held.obj); var hp = held.e.hold || {}; var p = hp.pos || [0.04, 0.02, 0.06], r = hp.rot || [0, 0, 0], d = Math.PI / 180; held.obj.position.set(p[0], p[1], p[2]); held.obj.rotation.set(r[0] * d, r[1] * d, r[2] * d); }
  }
  onFrame(function () {
    if (!held) return;
    var w = W(); if (!w) return;
    if (w.inVehicle) { held.obj.visible = false; return; } held.obj.visible = true;
    attach();
    // Hide the native weapon model the game put in the same hand, so only your model shows.
    var h = held.obj.parent; if (h && held.e.hideNative !== false) h.children.forEach(function (c) { if (c !== held.obj && c.visible && !c.isBone) { c.visible = false; held.hidden.push(c); } });
    // Weapon swapped away natively -> put the custom model away too.
    if (held.e._kind === 'weapons' && held.baseId) { try { var s = A().selectedWeapon && A().selectedWeapon(); if (s != null && s !== held.baseId) dropHeld(); } catch (e) { } }
    // Tool light (flashlight etc.)
  });
  window.RRLights.add(function (c, n) {
    if (!held || !held.e.light || !held.obj.parent || !held.obj.visible) return null;
    var THREE = T(), p = new THREE.Vector3(); held.obj.getWorldPosition(p);
    var col = held.e.light.color || [1, 0.95, 0.8];
    return { lights: [{ position: [p.x, -p.z, p.y], radius: held.e.light.radius || 9, color: col, _d: 0 }] };
  });

  // ---------------------------------------------------------------- props
  var props = [];
  function spawnProp(e) {
    var a = A(), THREE = T(); if (!a.position) return Promise.reject(new Error('Game not started.'));
    return makeObject(e).then(function (obj) {
      var p = a.position(), cam = W().render.camera, dir = new THREE.Vector3(); cam.getWorldDirection(dir); dir.y = 0; if (dir.lengthSq() < 1e-4) dir.set(0, 0, -1); dir.normalize();
      var x = p.x + dir.x * (e.distance || 4), z = p.z + dir.z * (e.distance || 4);
      var g = a.groundY ? a.groundY(x, z, p.y + 6) : null; var y = g != null ? g : p.y - 1;
      obj.position.set(x, y, z); obj.rotation.y = Math.atan2(dir.x, dir.z);
      W().scene.add(obj); obj.updateMatrixWorld(true);
      var handle = null;
      if (e.collide && a.rrAddBox) {
        var box = new THREE.Box3().setFromObject(obj), s = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
        handle = a.rrAddBox(c.x, c.y, c.z, Math.max(0.05, s.x / 2), Math.max(0.05, s.y / 2), Math.max(0.05, s.z / 2), 0);
      }
      props.push({ obj: obj, handle: handle });
      return obj;
    });
  }
  function clearProps() { var a = A(); props.forEach(function (p) { p.obj.parent && p.obj.parent.remove(p.obj); if (p.handle != null && a.rrRemoveBody) a.rrRemoveBody(p.handle); }); var n = props.length; props = []; return n; }

  function use(id) {
    var e = byId[String(id || '').toLowerCase()];
    if (!e) return Promise.reject(new Error('Unknown custom id "' + id + '". Type: custom'));
    if (e._kind === 'vehicles') return spawnVehicle(e);
    if (e._kind === 'props') return spawnProp(e);
    return giveHeld(e);
  }

  // ---------------------------------------------------------------- terminal
  function registerTerminal() {
    var RT = window.RRTerminal; if (!RT || !RT.cmd) return false;
    var P = function (t, c) { RT.print(t, c); };
    RT.cmd('custom', 'custom [vehicles|weapons|tools|props]', 'List your custom content (custom/manifest.json)', function (a) {
      var f = (a[0] || '').toLowerCase(); var n = 0;
      ['vehicles', 'weapons', 'tools', 'props'].forEach(function (k) {
        if (f && k.indexOf(f) !== 0) return; var l = manifest[k] || []; if (!l.length) return;
        P(k.toUpperCase(), 'c'); l.forEach(function (e) { n++; P('  ' + e.id + '  ·  ' + (e.name || '') + (e.glb ? '  [glb: ' + e.glb + ']' : '  [procedural]'), ''); });
      });
      P(n + ' item(s). Vehicles/props: cspawn <id> · weapons/tools: cgive <id>', 'm');
    });
    var go = function (a) {
      if (!a[0]) return P('Usage: cspawn <id>  (see: custom)', 'e');
      ready.then(function () { return use(a[0]); }).then(function () { P('OK: ' + a[0], 'ok'); }).catch(function (e) { P(String(e.message || e), 'e'); });
    };
    RT.cmd('cspawn', 'cspawn <id>', 'Spawn a custom vehicle or prop', go);
    RT.cmd('cgive', 'cgive <id>', 'Equip a custom weapon or tool', go);
    RT.cmd('cdrop', 'cdrop', 'Put away the custom weapon/tool you hold', function () { if (!held) return P('Nothing custom in hand.', 'm'); dropHeld(); P('Put away.', 'ok'); });
    RT.cmd('cclear', 'cclear', 'Remove all custom props you placed', function () { P('Removed ' + clearProps() + ' prop(s).', 'ok'); });
    RT.cmd('creload', 'creload', 'Reload custom/manifest.json', function () { ready = loadManifest(); ready.then(function () { P('Manifest reloaded: ' + Object.keys(byId).length + ' item(s).', 'ok'); }); });
    return true;
  }
  if (!registerTerminal()) { var tries = 0, iv = setInterval(function () { if (registerTerminal() || ++tries > 40) clearInterval(iv); }, 500); }

  window.RRCustom = {
    version: '8',
    base: CUSTOM_BASE,
    get three() { return T(); },
    get core() { return window.RRCustomCore; },
    get manifest() { return manifest; },
    ready: function () { return ready; },
    reload: function () { ready = loadManifest(); return ready; },
    register: function (kind, entry) { manifest[kind] = manifest[kind] || []; manifest[kind].push(entry); index(); return entry; },
    buildProcedural: buildProcedural,
    makeObject: makeObject,
    use: use, spawnVehicle: spawnVehicle, giveHeld: giveHeld, dropHeld: dropHeld, spawnProp: spawnProp, clearProps: clearProps,
    held: function () { return held && held.e; },
    onFrame: onFrame, night: night, url: url
  };
})();
