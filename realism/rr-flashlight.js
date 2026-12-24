// Realism Roleplay · hand-held flashlight (v32)
//  - Equipping the "Flashlight" item (5-slot inventory) puts a .glb flashlight model in the character's right hand
//    and turns on a bright white light aimed at the ground in front of the character (+ optional visible beam
//    cone and a glow spot on the ground).
//  - Every setting (model path, scale, offset, rotation, light type, colour, intensity, angle, reach…) lives in
//    realism/rr-items-config.js → window.RRItemsConfig.flashlight. Missing keys fall back to the defaults below.
//  - The model loads through RRCustomCore.loadGLB (same loader as custom weapons). Path is relative to custom/.
//    If the file is missing or broken, a simple built-in flashlight mesh is used, so the item always works.
//  - Attaches to the native character's hand bone (same method as the taser); falls back to the camera.
//  - API: window.RRFlashlight.on(), off(), isOn(), reload(), config(), status(). Terminal: flashlight [on|off|reload|status]
(function () {
  'use strict';
  if (window.RRFlashlight) return;
  var VERSION = '1.0';
  var A = function () { return window.__WG_API || {}; };
  var W = function () { return window.__WG; };
  function TH() { var c = window.RRCustomCore; return (c && c.THREE) || window.__RR_THREE || window.__WG_THREE || null; }

  var DEF = {
    modelPath: 'models/flashlight.glb', modelScale: 1, modelOffset: { x: 0.04, y: 0.02, z: 0.05 }, modelRotation: { x: 0, y: 0, z: -90 },
    handBone: 24, proceduralFallback: true, glbLoadTimeoutMs: 15000, cameraOffset: { x: 0.22, y: -0.2, z: -0.45 },
    light: { type: 'spot', color: '#ffffff', intensity: 6, distance: 28, angleDeg: 22, penumbra: 0.35, decay: 1, castShadow: false, groundTargetDistance: 6, originHeight: 1.15, followHand: true },
    beam: { visible: true, opacity: 0.10, color: '#ffffff' },
    groundSpot: { enabled: true, radius: 1.6, opacity: 0.35, color: '#ffffff' }
  };
  function merge(d, u) {
    if (u == null || typeof u !== 'object' || Array.isArray(u)) return u === undefined ? d : u;
    var o = {}, k; for (k in d) o[k] = d[k]; for (k in u) o[k] = (d && typeof d[k] === 'object' && d[k] !== null) ? merge(d[k], u[k]) : u[k]; return o;
  }
  function cfg() { var u = null; try { u = window.RRItemsConfig && window.RRItemsConfig.flashlight; } catch (e) { } return merge(DEF, u || {}); }
  function col(c) { if (typeof c === 'number') return c; var n = parseInt(String(c || '#ffffff').replace('#', ''), 16); return isFinite(n) ? n : 0xffffff; }
  var RAD = Math.PI / 180;

  function resolve(u) {
    if (!u) return null; if (/^(https?:|blob:|data:|\/)/.test(u)) return u;
    var base = window.__RR_CUSTOM_BASE;
    if (!base) { try { var sc = document.querySelector('script[src*="rr-flashlight.js"]'); if (sc) base = sc.src.replace(/rr-flashlight\.js.*$/, '') + '../custom/'; } catch (e) { } }
    return (base || 'custom/') + u;
  }
  function hand(bone) { try { var v = W().render.nativeCharacter; return v && v.hand ? v.hand(bone) : null; } catch (e) { return null; } }
  function camera() { var a = A(); try { return (a.camera && a.camera()) || (a.render && a.render().camera) || (W() && W().camera) || null; } catch (e) { return null; } }
  function scene() { var a = A(); try { return (a.scene && a.scene()) || (a.render && a.render().scene) || (W() && W().scene) || null; } catch (e) { return null; } }
  function pos() { try { return A().position(); } catch (e) { return null; } }
  function groundY(x, z, y) { try { var g = A().groundY && A().groundY(x, z, y + 1.2); if (typeof g === 'number' && isFinite(g)) return g; } catch (e) { } return y - 0.95; }

  var st = { on: false, raf: 0, model: null, modelSrc: 'none', glb: null, glbPath: null, loading: null, light: null, target: null, beam: null, spot: null, c: null, err: null };

  // ---------------------------------------------------------------- model
  function procedural(T) { // simple torch: black body + metal head + glowing lens, ~22 cm long, along -Z
    var g = new T.Group(); g.name = 'rr-flashlight-fallback';
    var body = new T.Mesh(new T.CylinderGeometry(0.016, 0.016, 0.16, 12), new T.MeshStandardMaterial({ color: 0x1d1f22, roughness: 0.6, metalness: 0.3 }));
    body.rotation.x = Math.PI / 2; g.add(body);
    var head = new T.Mesh(new T.CylinderGeometry(0.026, 0.018, 0.05, 14), new T.MeshStandardMaterial({ color: 0x55585e, roughness: 0.35, metalness: 0.8 }));
    head.rotation.x = Math.PI / 2; head.position.z = -0.1; g.add(head);
    var lens = new T.Mesh(new T.CircleGeometry(0.023, 14), new T.MeshBasicMaterial({ color: 0xffffff }));
    lens.position.z = -0.1251; lens.rotation.y = Math.PI; g.add(lens);
    return g;
  }
  function withTimeout(p, ms) { return new Promise(function (res, rej) { var t = setTimeout(function () { rej(new Error('timeout')); }, ms); p.then(function (v) { clearTimeout(t); res(v); }, function (e) { clearTimeout(t); rej(e); }); }); }
  function loadGLB(c) {
    var core = window.RRCustomCore, url = resolve(c.modelPath);
    if (!url || !core || !core.loadGLB) return Promise.reject(new Error(!url ? 'no modelPath' : 'GLB loader not ready'));
    if (st.glb && st.glbPath === url) return Promise.resolve(st.glb);
    if (st.loading && st.glbPath === url) return st.loading;
    st.glbPath = url;
    st.loading = withTimeout(Promise.resolve(core.loadGLB(url)), c.glbLoadTimeoutMs || 15000).then(function (g) {
      var s = g && (g.scene || g); if (!s) throw new Error('empty model'); st.glb = s; st.loading = null; st.err = null; return s;
    }, function (e) { st.loading = null; st.err = String(e && e.message || e); throw e; });
    return st.loading;
  }
  function applyTransform(o, c, inHand) {
    var sc = c.modelScale, s = typeof sc === 'object' ? sc : { x: sc, y: sc, z: sc };
    o.scale.set(+s.x || 1, +s.y || 1, +s.z || 1);
    if (inHand) { var of = c.modelOffset || {}, r = c.modelRotation || {}; o.position.set(+of.x || 0, +of.y || 0, +of.z || 0); o.rotation.set((+r.x || 0) * RAD, (+r.y || 0) * RAD, (+r.z || 0) * RAD); }
    else { var co = c.cameraOffset || {}; o.position.set(+co.x || 0, +co.y || 0, +co.z || 0); o.rotation.set(0, Math.PI, 0); }
  }
  function setModel(obj, src) {
    if (st.model && st.model.parent) st.model.parent.remove(st.model);
    st.model = obj; st.modelSrc = src; if (obj) { obj.userData.rrFlashlight = true; obj.traverse && obj.traverse(function (m) { if (m.isMesh) { m.castShadow = false; m.frustumCulled = false; } }); }
  }
  function ensureModel(c) {
    var T = TH(); if (!T) return;
    if (!st.model && c.proceduralFallback !== false) setModel(procedural(T), 'fallback');
    loadGLB(c).then(function (s) { if (!st.on) return; setModel(s.clone ? s.clone(true) : s, 'glb'); }, function () { /* keep fallback */ });
  }
  function attachModel(c) {
    if (!st.model) return null;
    var h = hand(c.handBone), cam = camera(), parent = h || cam; if (!parent) return null;
    if (st.model.parent !== parent) { if (st.model.parent) st.model.parent.remove(st.model); parent.add(st.model); }
    applyTransform(st.model, c, !!h); return h;
  }

  // ---------------------------------------------------------------- light + beam
  function buildLight(c) {
    var T = TH(), sc = scene(); if (!T || !sc) return false;
    var L = c.light || {};
    if (L.type === 'directional') { st.light = new T.DirectionalLight(col(L.color), +L.intensity || 1); }
    else { st.light = new T.SpotLight(col(L.color), +L.intensity || 1, +L.distance || 0, (+L.angleDeg || 22) * RAD, +L.penumbra || 0, L.decay == null ? 1 : +L.decay); }
    st.light.castShadow = !!L.castShadow; st.light.name = 'rr-flashlight-light';
    st.target = st.light.target || new T.Object3D(); st.light.target = st.target;
    sc.add(st.light); sc.add(st.target);
    var B = c.beam || {};
    if (B.visible && T.ConeGeometry) {
      var cg = new T.ConeGeometry(1, 1, 24, 1, true);
      st.beam = new T.Mesh(cg, new T.MeshBasicMaterial({ color: col(B.color), transparent: true, opacity: +B.opacity || 0.1, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending }));
      st.beam.name = 'rr-flashlight-beam'; st.beam.frustumCulled = false; sc.add(st.beam);
    }
    var G = c.groundSpot || {};
    if (G.enabled && T.CircleGeometry) {
      st.spot = new T.Mesh(new T.CircleGeometry(1, 28), new T.MeshBasicMaterial({ color: col(G.color), transparent: true, opacity: +G.opacity || 0.3, depthWrite: false, blending: T.AdditiveBlending }));
      st.spot.rotation.x = -Math.PI / 2; st.spot.name = 'rr-flashlight-spot'; st.spot.frustumCulled = false; sc.add(st.spot);
    }
    return true;
  }
  function removeLight() {
    [st.light, st.target, st.beam, st.spot].forEach(function (o) { if (!o) return; try { if (o.parent) o.parent.remove(o); if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); if (o.dispose && o.isLight) o.dispose(); } catch (e) { } });
    st.light = st.target = st.beam = st.spot = null;
  }
  function facing() { // horizontal direction the character looks: camera direction flattened (same as the old torch)
    var T = TH(), cam = camera(), d = { x: 0, z: -1 };
    try { if (T && cam && cam.getWorldDirection) { var v = new T.Vector3(); cam.getWorldDirection(v); var l = Math.hypot(v.x, v.z); if (l > 1e-4) d = { x: v.x / l, z: v.z / l }; } } catch (e) { }
    return d;
  }
  function update() {
    var c = st.c || cfg(), T = TH(), p = pos(); if (!T || !p || !st.light) return;
    var h = attachModel(c), L = c.light || {}, f = facing(), o = { x: p.x + f.x * 0.25, y: p.y + (L.originHeight == null ? 1.15 : +L.originHeight) - 1, z: p.z + f.z * 0.25 };
    if (h && L.followHand !== false && st.model && st.model.getWorldPosition) { try { var w = new T.Vector3(); st.model.getWorldPosition(w); if (isFinite(w.x)) o = { x: w.x, y: w.y, z: w.z }; } catch (e) { } }
    var dist = +L.groundTargetDistance || 6, tx = p.x + f.x * dist, tz = p.z + f.z * dist, ty = groundY(tx, tz, p.y);
    st.light.position.set(o.x, o.y, o.z); st.target.position.set(tx, ty, tz); st.target.updateMatrixWorld && st.target.updateMatrixWorld();
    var dx = o.x - tx, dy = o.y - ty, dz = o.z - tz, len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    var rad = Math.tan((+L.angleDeg || 22) * RAD) * len;
    if (st.beam) { st.beam.position.set((o.x + tx) / 2, (o.y + ty) / 2, (o.z + tz) / 2); st.beam.scale.set(rad, len, rad); st.beam.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), new T.Vector3(dx / len, dy / len, dz / len)); }
    if (st.spot) { var r = +(c.groundSpot && c.groundSpot.radius) || rad; st.spot.position.set(tx, ty + 0.03, tz); st.spot.scale.set(r, r, r); }
  }
  function loop() { if (!st.on) { st.raf = 0; return; } try { update(); } catch (e) { } st.raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(loop) : 0; }

  // ---------------------------------------------------------------- public
  function on() {
    if (st.on) return true; st.c = cfg(); st.on = true;
    ensureModel(st.c); if (!buildLight(st.c)) { st.on = false; return false; }
    attachModel(st.c); update();
    if (!st.raf && typeof requestAnimationFrame === 'function') st.raf = requestAnimationFrame(loop);
    return true;
  }
  function off() {
    st.on = false; if (st.raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(st.raf); st.raf = 0;
    removeLight(); if (st.model && st.model.parent) st.model.parent.remove(st.model); return true;
  }
  function reload() { var was = st.on; off(); st.model = null; st.modelSrc = 'none'; st.glb = null; st.glbPath = null; if (was) on(); return was; }
  function status() { return { version: VERSION, on: st.on, model: st.modelSrc, modelPath: resolve(cfg().modelPath), error: st.err, light: st.light ? st.light.type || 'light' : null, inHand: !!(st.model && st.model.parent && hand(cfg().handBone) === st.model.parent) }; }

  var TERM = [['flashlight', 'torch'], 'flashlight [on|off|reload|status]', 'Hand-held flashlight (settings: realism/rr-items-config.js)', function (args) {
    var c = String((args && args[0]) || 'status');
    if (c === 'on') return on() ? 'Flashlight on' : 'Flashlight could not start (scene not ready)';
    if (c === 'off') { off(); return 'Flashlight off'; }
    if (c === 'reload') { reload(); return 'Flashlight settings reloaded'; }
    var s = status(); return 'Flashlight ' + (s.on ? 'ON' : 'off') + ' · model: ' + s.model + (s.error ? ' (glb: ' + s.error + ')' : '') + ' · path: ' + s.modelPath + ' · in hand: ' + (s.inHand ? 'yes' : 'no');
  }];
  if (window.RRTerminal && window.RRTerminal.cmd) window.RRTerminal.cmd.apply(null, TERM); else (window.__RR_TERM_QUEUE = window.__RR_TERM_QUEUE || []).push(TERM);

  window.RRFlashlight = { version: VERSION, on: on, off: off, isOn: function () { return st.on; }, reload: reload, config: cfg, status: status, _update: update, _state: st };

  // if the flashlight was already equipped before this module loaded, take over from the old torch
  try { var S = window.RRSlots, e = S && S.equipped && S.equipped(); if (e && e.itemId === 'flashlight') { S.unequip && S.equip && (S.unequip(true), S.equip(e.instanceId)); } } catch (e2) { }
})();
