/* RealismRoleplay v25: Taser X26P (native weapon)
 * The Taser is a real weapon in the game's own weapon system (custom weapon id 301, "Taser X26P").
 *  - It shows up in the native weapon wheel / HUD and you switch to it with Q and E like any gun.
 *  - It is put in your weapons automatically when your character becomes a Police Officer or Sheriff Deputy,
 *    and taken back when you stop being one (only if it was issued that way).
 *  - Spare Tasers sit on a charging rack in every police HQ locker room (LSPD, SFPD, LVPD): walk up and use it.
 *  - Drop it / pick it up from the inventory (I) like any weapon. On the ground it shows as an X26P model.
 *  - Selecting it does nothing by itself: no messages, no automatic tasing. Only the left mouse button fires.
 *
 * Firing: left mouse (mouse locked to the game). A red laser shows where you aim. Two probes fly out on thin
 * wires; the lower probe spreads like the real cartridge. If both probes land on a person they are
 * electrocuted for a 5 s cycle (arcs + crackle) and drop. Wires stay visible, then the spent cartridge is
 * swapped (R reloads, or it reloads by itself while you still have spare cartridges).
 * Terminal: taser [give|take|refill|status]
 */
(function () {
  if (window.RRTaser && window.RRTaser.version === '25') return;
  var ID = 301;
  var CFG = { id: ID, base: 22, range: 10.6, cone: 9, spreadDeg: 8, stunMs: 5000, cycleMs: 5000, spare: 6,
    reloadMs: 1400, cooldownMs: 700, probeSpeed: 55, wireLifeHit: 9000, wireLifeMiss: 3500, laserRange: 25, rackRespawnMs: 60000 };
  var KEY = 'rr_taser_v25';
  var W = function () { return window.__WG; }, A = function () { return window.__WG_API || {}; };
  var T3 = function () { return window.__RR_THREE || window.__WG_THREE || (window.RRCustomCore && window.RRCustomCore.THREE) || null; };
  var now = function () { return (window.performance && performance.now) ? performance.now() : Date.now(); };
  function quiet(m, k) { try { window.RRUI && window.RRUI.toast ? window.RRUI.toast(m, k || 'ok', 1800) : console.log('[Taser]', m); } catch (e) { } }

  // ---------------------------------------------------------------- saved state
  function ls() { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; } }
  var save = ls();
  var st = {
    registered: false, native: false, autoIssued: !!save.autoIssued, owned: !!save.owned, restored: false,
    wasLaw: null, selected: false, loaded: save.loaded !== false, spare: save.spare == null ? CFG.spare : save.spare | 0,
    reloadAt: 0, lastShot: 0, selAt: 0, obj: null, hidden: [], laser: null, dot: null, rackTaken: save.rackTaken || {}
  };
  function persist() {
    try { localStorage.setItem(KEY, JSON.stringify({ autoIssued: st.autoIssued, owned: st.owned, loaded: st.loaded, spare: st.spare, rackTaken: st.rackTaken })); } catch (e) { }
  }

  // ---------------------------------------------------------------- who is law enforcement
  function isLaw() {
    try { var j = window.RRPhone && window.RRPhone.job && window.RRPhone.job(); if (j && /^(cop|police|sheriff)$/i.test(j.id || '')) return true; } catch (e) { }
    try { var ch = window.RRUI && window.RRUI.activeCharacter && window.RRUI.activeCharacter(); if (ch && /police|cop|sheriff|deputy|officer|law enforcement|trooper|marshal/i.test(ch.job || ch.occupation || '')) return true; } catch (e) { }
    try { var d = window.RRRP && window.RRRP.data && window.RRRP.data(); if (d && /police|sheriff/i.test(d.job || '')) return true; } catch (e) { }
    return false;
  }

  // ---------------------------------------------------------------- native weapon
  function register() {
    if (st.registered) return true;
    var a = A(); if (!a.rrRegisterWeapon) return false;
    if (a.rrWeaponNativeReady && !a.rrWeaponNativeReady()) return false;
    var r = a.rrRegisterWeapon({ id: ID, base: CFG.base, name: 'Taser X26P', damage: 0, range: CFG.range, interval: CFG.cooldownMs,
      magazine: 1, clip: 1, reload: CFG.reloadMs / 1000, pellets: 1, spread: 0, automatic: false, accuracy: 1 });
    if (r && (r.ok || r.error === 'id in use')) { st.registered = true; st.native = !!(r && r.native); return true; }
    return false;
  }
  function ownedList() { try { return A().rrOwnedWeapons ? A().rrOwnedWeapons() : []; } catch (e) { return []; } }
  function owns() { return ownedList().some(function (w) { return (w.id | 0) === ID; }); }
  function selected() { try { return A().selectedWeapon && (A().selectedWeapon() | 0) === ID; } catch (e) { return false; } }
  function inCar() { try { var a = A(); if (a.inCar) return !!a.inCar(); var w = W(); return !!(w && w.inVehicle); } catch (e) { return false; } }

  // Put the Taser in the weapon wheel without selecting it or showing anything.
  function issue(opts) {
    opts = opts || {};
    if (!register()) return false;
    var a = A(); if (!a.giveWeapon) return false;
    if (owns()) { if (opts.refill) { st.spare = CFG.spare; st.loaded = true; persist(); } return true; }
    var prev = null; try { prev = a.selectedWeapon && a.selectedWeapon(); } catch (e) { }
    try { a.giveWeapon(ID, 1 + st.spare); } catch (e) { return false; }
    if (opts.refill) { st.spare = CFG.spare; st.loaded = true; }
    if (prev != null && (prev | 0) !== ID && a.selectWeapon && !opts.select) { try { a.selectWeapon(prev); } catch (e) { } }
    if (opts.select && a.selectWeapon) { try { a.selectWeapon(ID); } catch (e) { } }
    st.owned = true; persist(); return true;
  }
  function take() {
    var a = A(), ok = false;
    try { if (a.rrTakeWeapon) ok = !!a.rrTakeWeapon(ID); else if (a.rrRemoveWeapon) ok = !!a.rrRemoveWeapon(ID); } catch (e) { }
    st.owned = owns(); persist(); return ok;
  }

  // Runs every 1.2 s: register, restore after reload, auto-issue / remove with the police job.
  function poll() {
    if (!register()) return;
    var law = isLaw(), have = owns();
    if (!st.restored) { st.restored = true; if (st.owned && !have) { issue(); have = owns(); } }
    if (st.wasLaw === null) st.wasLaw = st.autoIssued;
    if (law && !st.wasLaw) { if (!have) { issue({ refill: true }); have = owns(); } st.autoIssued = true; }
    if (!law && st.wasLaw) { if (st.autoIssued && have) { take(); have = owns(); } st.autoIssued = false; }
    st.wasLaw = law;
    st.owned = have; persist();
  }

  // ---------------------------------------------------------------- X26P geometry
  function buildModel(forWorld) {
    var THREE = T3(); if (!THREE) return null;
    var g = new THREE.Group(); g.name = 'rr-taser-x26p';
    var M = function (c, r, e) { return new THREE.MeshStandardMaterial({ color: c, roughness: r == null ? 0.55 : r, metalness: 0.05, emissive: e || '#000000' }); };
    var yellow = M('#f3c400', 0.45), black = M('#141414', 0.75), grey = M('#3a3a3a', 0.6), cart = M('#202020', 0.5);
    function box(w, h, d, m, x, y, z, rx) { var o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); if (rx) o.rotation.x = rx; g.add(o); return o; }
    // frame (yellow upper with black side panels), +z = forward
    box(0.034, 0.042, 0.150, yellow, 0, 0.032, 0.040);
    box(0.036, 0.012, 0.120, black, 0, 0.010, 0.045);              // lower rail
    box(0.0365, 0.018, 0.070, black, 0, 0.034, 0.010);             // side grip panel
    box(0.028, 0.010, 0.040, black, 0, 0.056, -0.015);             // rear sight block
    box(0.008, 0.006, 0.010, black, 0, 0.057, 0.100);              // front sight
    // grip
    var grip = box(0.030, 0.095, 0.042, black, 0, -0.036, -0.010, -0.28);
    for (var i = 0; i < 4; i++) box(0.031, 0.004, 0.036, grey, 0, -0.012 - i * 0.018, -0.004 - i * 0.005, -0.28);
    // trigger guard + trigger
    var guard = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.0035, 6, 14, Math.PI), black);
    guard.position.set(0, 0.004, 0.038); guard.rotation.set(Math.PI / 2, Math.PI / 2, 0); g.add(guard);
    box(0.006, 0.020, 0.006, grey, 0, -0.002, 0.035, 0.3);
    // ambidextrous safety + CID (central information display) at the rear
    box(0.040, 0.006, 0.010, grey, 0, 0.044, -0.008);
    var cid = box(0.020, 0.012, 0.002, M('#06240c', 0.3, '#0b5a18'), 0, 0.040, -0.0355);
    // cartridge (black, with two blast doors)
    var c = box(0.042, 0.046, 0.036, cart, 0, 0.032, 0.132); st.cartMesh = forWorld ? st.cartMesh : c;
    box(0.032, 0.012, 0.003, M('#555555', 0.4), 0, 0.044, 0.1515);
    box(0.032, 0.012, 0.003, M('#555555', 0.4), 0, 0.020, 0.1515);
    // laser + LED emitters under the cartridge
    box(0.010, 0.008, 0.012, black, 0, 0.003, 0.112);
    var lens = box(0.006, 0.006, 0.002, new THREE.MeshBasicMaterial({ color: '#ff2020' }), 0, 0.003, 0.1185);
    // anchor points
    var muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.032, 0.152); g.add(muzzle);
    var laserPt = new THREE.Object3D(); laserPt.position.set(0, 0.003, 0.120); g.add(laserPt);
    g.userData.muzzle = muzzle; g.userData.laser = laserPt; g.userData.cart = c;
    g.traverse(function (o) { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    void grip; void cid; void lens;
    return g;
  }
  window.RRWeaponModels = window.RRWeaponModels || {};
  window.RRWeaponModels[ID] = function () { return buildModel(true); };

  // ---------------------------------------------------------------- held model (overlays the native hand)
  function hand() { try { var v = W().render.nativeCharacter; return v && v.hand ? v.hand(24) : null; } catch (e) { return null; } }
  function camera() { try { var a = A(); return (a.camera && a.camera()) || (W() && W().camera) || null; } catch (e) { return null; } }
  function scene() { try { var a = A(); return (a.scene && a.scene()) || (W() && W().scene) || null; } catch (e) { return null; } }
  function showHeld(on) {
    if (on && !st.obj) st.obj = buildModel(false);
    if (!st.obj) return;
    if (!on) {
      st.obj.visible = false;
      st.hidden.forEach(function (o) { o.visible = true; }); st.hidden = [];
      return;
    }
    var h = hand(), cam = camera();
    if (h) {
      if (st.obj.parent !== h) { st.obj.parent && st.obj.parent.remove(st.obj); h.add(st.obj); st.obj.position.set(0.04, 0.02, 0.05); st.obj.rotation.set(0, 0, -Math.PI / 2); }
      // hide whatever the native weapon put in the hand (the base pistol model)
      (h.children || []).forEach(function (o) { if (o !== st.obj && o.visible && st.hidden.indexOf(o) < 0) { o.visible = false; st.hidden.push(o); } });
    } else if (cam && st.obj.parent !== cam) {
      st.obj.parent && st.obj.parent.remove(st.obj); cam.add(st.obj); st.obj.position.set(0.22, -0.2, -0.45); st.obj.rotation.set(0, Math.PI, 0);
    }
    st.obj.visible = true;
    if (st.obj.userData.cart) st.obj.userData.cart.visible = st.loaded;
  }
  function worldOf(o) { var THREE = T3(); if (!THREE || !o) return null; var v = new THREE.Vector3(); o.updateWorldMatrix && o.updateWorldMatrix(true, false); o.getWorldPosition(v); return v; }
  function muzzle() {
    var m = st.obj && st.obj.visible && worldOf(st.obj.userData.muzzle);
    if (m) return m;
    var THREE = T3(), p = A().position && A().position(); if (!THREE || !p) return null;
    var d = aimDir(); var v = new THREE.Vector3(p.x, p.y + 1.35, p.z); if (d) v.addScaledVector(d, 0.5); return v;
  }
  function aimDir() { var THREE = T3(), cam = camera(); if (!THREE || !cam) return null; var v = new THREE.Vector3(); cam.getWorldDirection(v); return v; }

  // ---------------------------------------------------------------- aiming (laser + hit test)
  function peds(r) { try { return (A().rrPedsNear && A().rrPedsNear(r)) || []; } catch (e) { return []; } }
  function groundAt(x, z, y) { try { var g = A().groundY && A().groundY(x, z, y + 3); return (g == null || isNaN(g)) ? null : g; } catch (e) { return null; } }
  // March along the camera ray from the camera; returns the aimed point and the person it hits (if any).
  function trace(maxD) {
    var THREE = T3(), cam = camera(), dir = aimDir(); if (!THREE || !cam || !dir) return null;
    var o = worldOf(cam) || cam.position, list = peds(maxD + 6), step = 0.25, hitPed = null, pt = null;
    for (var t = 0.5; t <= maxD + 6; t += step) {
      var x = o.x + dir.x * t, y = o.y + dir.y * t, z = o.z + dir.z * t;
      for (var i = 0; i < list.length; i++) {
        var q = list[i]; if (q.down && !q.stunned) continue;
        var dx = x - q.x, dz = z - q.z, h = y - q.y;
        if (dx * dx + dz * dz < 0.16 && h > 0.05 && h < 1.85) { hitPed = q; pt = new THREE.Vector3(x, y, z); break; }
      }
      if (hitPed) break;
      if ((t * 4 | 0) % 4 === 0) { var g = groundAt(x, z, y); if (g != null && y <= g) { pt = new THREE.Vector3(x, g + 0.02, z); break; } }
    }
    if (!pt) pt = new THREE.Vector3(o.x + dir.x * (maxD + 6), o.y + dir.y * (maxD + 6), o.z + dir.z * (maxD + 6));
    return { point: pt, ped: hitPed, dir: dir };
  }

  function laserFrame() {
    var THREE = T3(), sc = scene(); if (!THREE || !sc) return;
    var on = st.selected && !inCar() && st.obj && st.obj.visible;
    if (!st.laser) {
      var geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
      st.laser = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xff1a1a, transparent: true, opacity: 0.55, depthWrite: false }));
      st.laser.frustumCulled = false; st.laser.renderOrder = 998;
      st.dot = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2020, depthTest: false }));
      st.dot.renderOrder = 999;
      sc.add(st.laser); sc.add(st.dot);
    }
    st.laser.visible = st.dot.visible = !!on;
    if (!on) return;
    var from = worldOf(st.obj.userData.laser), tr = trace(CFG.laserRange);
    if (!from || !tr) { st.laser.visible = st.dot.visible = false; return; }
    var a = st.laser.geometry.attributes.position.array;
    a[0] = from.x; a[1] = from.y; a[2] = from.z; a[3] = tr.point.x; a[4] = tr.point.y; a[5] = tr.point.z;
    st.laser.geometry.attributes.position.needsUpdate = true; st.laser.geometry.computeBoundingSphere();
    st.dot.position.copy(tr.point);
    // the upper probe follows the laser; the lower probe drops 8 degrees below it
  }

  // ---------------------------------------------------------------- probes, wires, arcs
  var fx = [];
  function mkProbe(THREE) {
    var g = new THREE.Group();
    var dart = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.05, 6), new THREE.MeshStandardMaterial({ color: '#c8c8c8', metalness: 0.6, roughness: 0.3 }));
    dart.rotation.x = Math.PI / 2; g.add(dart);
    var tail = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.02, 6), new THREE.MeshStandardMaterial({ color: '#1e5bd8' }));
    tail.rotation.x = -Math.PI / 2; tail.position.z = -0.03; g.add(tail);
    return g;
  }
  function mkWire(THREE) {
    var n = 18, geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    var l = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xd9d9d9, transparent: true, opacity: 0.9 })); l.frustumCulled = false; l.userData.n = n; return l;
  }
  function setWire(l, a, b, sag) {
    var p = l.geometry.attributes.position.array, n = l.userData.n;
    for (var i = 0; i < n; i++) { var t = i / (n - 1); p[i * 3] = a.x + (b.x - a.x) * t; p[i * 3 + 1] = a.y + (b.y - a.y) * t - Math.sin(Math.PI * t) * sag; p[i * 3 + 2] = a.z + (b.z - a.z) * t; }
    l.geometry.attributes.position.needsUpdate = true; l.geometry.computeBoundingSphere();
  }
  function mkArc(THREE) {
    var geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(8 * 3), 3));
    var l = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: 1, depthTest: false })); l.frustumCulled = false; l.renderOrder = 999; return l;
  }
  function jitterArc(l, a, b) {
    var p = l.geometry.attributes.position.array;
    for (var i = 0; i < 8; i++) { var t = i / 7, j = (i === 0 || i === 7) ? 0 : 0.05;
      p[i * 3] = a.x + (b.x - a.x) * t + (Math.random() - 0.5) * j; p[i * 3 + 1] = a.y + (b.y - a.y) * t + (Math.random() - 0.5) * j; p[i * 3 + 2] = a.z + (b.z - a.z) * t + (Math.random() - 0.5) * j; }
    l.geometry.attributes.position.needsUpdate = true;
  }
  function pedById(id) { var l = peds(CFG.range + 30); for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i]; return null; }

  function spawnShot(from, targets, ped) {
    var THREE = T3(), sc = scene(); if (!THREE || !sc || !from) return;
    var grp = new THREE.Group(); grp.name = 'rr-taser-shot'; sc.add(grp);
    var f = { grp: grp, t0: now(), hit: !!ped, ped: ped ? ped.id : null, probes: [], life: ped ? CFG.wireLifeHit : CFG.wireLifeMiss, arcs: [] };
    targets.forEach(function (to, k) {
      var pr = mkProbe(THREE), w = mkWire(THREE); grp.add(pr); grp.add(w);
      var dist = from.distanceTo(to.pos);
      f.probes.push({ mesh: pr, wire: w, from: from.clone(), to: to.pos.clone(), off: to.off, flight: Math.max(60, dist / CFG.probeSpeed * 1000), k: k });
      pr.position.copy(from); pr.lookAt(to.pos);
    });
    if (ped) for (var i = 0; i < 3; i++) { var arc = mkArc(THREE); grp.add(arc); f.arcs.push(arc); }
    fx.push(f);
  }
  function fxFrame() {
    var t = now(), m = (st.obj && st.obj.visible && worldOf(st.obj.userData.muzzle)) || null;
    for (var i = fx.length - 1; i >= 0; i--) {
      var f = fx[i], age = t - f.t0;
      var q = f.ped != null ? pedById(f.ped) : null;
      f.probes.forEach(function (p) {
        var k = Math.min(1, age / p.flight), end = p.to;
        if (k >= 1 && q && p.off) { end = p.to.clone(); end.set(q.x + p.off.x, (q.down ? q.y + 0.25 + p.off.y * 0.15 : q.y + p.off.y), q.z + p.off.z); }
        var cur = k < 1 ? p.from.clone().lerp(p.to, k) : end;
        p.mesh.position.copy(cur);
        var a = m || p.from;
        setWire(p.wire, a, cur, k < 1 ? 0.02 : Math.min(0.6, a.distanceTo(cur) * 0.06));
        p.cur = cur;
      });
      var flown = f.probes.every(function (p) { return age >= p.flight; });
      if (f.hit && flown && age < f.probes[0].flight + CFG.cycleMs && f.probes.length === 2) {
        f.arcs.forEach(function (arc, n) { arc.visible = Math.random() > 0.25; var a = f.probes[n % 2].cur, b = f.probes[(n + 1) % 2].cur; if (a && b) jitterArc(arc, n === 2 ? a : a, n === 2 ? a.clone().add({ x: (Math.random() - .5) * .15, y: (Math.random() - .5) * .15, z: (Math.random() - .5) * .15 }) : b); });
      } else f.arcs.forEach(function (arc) { arc.visible = false; });
      var fade = age > f.life - 800 ? Math.max(0, (f.life - age) / 800) : 1;
      f.grp.traverse(function (o) { if (o.material && o.material.transparent) o.material.opacity = (o.isLine ? 0.9 : 1) * fade; });
      if (age > f.life) {
        f.grp.parent && f.grp.parent.remove(f.grp);
        f.grp.traverse(function (o) { o.geometry && o.geometry.dispose(); o.material && o.material.dispose && o.material.dispose(); });
        fx.splice(i, 1);
      }
    }
  }

  // ---------------------------------------------------------------- sound
  var ctx = null;
  function ac() { try { ctx = ctx || new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state === 'suspended') ctx.resume(); return ctx; } catch (e) { return null; } }
  function pop() {
    var c = ac(); if (!c) return; var n = c.createBufferSource(), b = c.createBuffer(1, c.sampleRate * 0.12, c.sampleRate), d = b.getChannelData(0);
    for (var i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
    var g = c.createGain(); g.gain.value = 0.5; n.buffer = b; n.connect(g); g.connect(c.destination); n.start();
  }
  function crackle(sec) {
    var c = ac(); if (!c) return; var len = c.sampleRate * sec, b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0), ph = 0;
    for (var i = 0; i < len; i++) { ph += 19 / c.sampleRate; var on = (ph % 1) < 0.35; d[i] = on ? (Math.random() * 2 - 1) * 0.55 : (Math.random() * 2 - 1) * 0.04; }
    var n = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); f.type = 'highpass'; f.frequency.value = 1400; g.gain.value = 0.35;
    n.buffer = b; n.connect(f); f.connect(g); g.connect(c.destination); n.start();
  }
  function click() { var c = ac(); if (!c) return; var o = c.createOscillator(), g = c.createGain(); o.frequency.value = 2400; g.gain.value = 0.08; o.connect(g); g.connect(c.destination); o.start(); o.stop(c.currentTime + 0.03); }

  // ---------------------------------------------------------------- fire / reload
  function reload() {
    if (st.loaded || st.spare <= 0 || st.reloadAt) return false;
    st.reloadAt = now() + CFG.reloadMs; click(); return true;
  }
  function fire() {
    if (!selected() || inCar()) return false;            // never fires unless the Taser is the selected weapon
    var t = now(); if (t - st.lastShot < CFG.cooldownMs || st.reloadAt) return false;
    if (!st.loaded) { click(); reload(); return false; }
    var THREE = T3(), a = A(), p = a.position && a.position(); if (!p) return false;
    st.lastShot = t; st.loaded = false; persist(); pop();
    var tr = trace(CFG.range), from = muzzle(), hit = null;
    if (tr && tr.ped) { var dx = tr.ped.x - p.x, dz = tr.ped.z - p.z; if (Math.sqrt(dx * dx + dz * dz) <= CFG.range && !tr.ped.cuffed) hit = tr.ped; }
    if (THREE && tr && from) {
      var top = tr.point.clone(), dist = from.distanceTo(top), drop = Math.tan(CFG.spreadDeg * Math.PI / 180) * dist;
      var low = top.clone(); low.y -= drop;
      var bottomOk = true;
      if (hit) { var h = low.y - hit.y; bottomOk = h > -0.05; if (!bottomOk) low.y = (groundAt(low.x, low.z, low.y + 2) || low.y); }
      else { var g = groundAt(low.x, low.z, low.y + 1); if (g != null && low.y < g) low.y = g + 0.02; }
      var targets = [
        { pos: top, off: hit ? { x: top.x - hit.x, y: top.y - hit.y, z: top.z - hit.z } : null },
        { pos: low, off: hit && bottomOk ? { x: low.x - hit.x, y: low.y - hit.y, z: low.z - hit.z } : null }
      ];
      if (hit && !bottomOk) hit = null;                     // one probe on the ground: no circuit, no effect
      spawnShot(from, targets, hit);
    }
    if (hit) {
      var delay = Math.min(250, from && tr ? from.distanceTo(tr.point) / CFG.probeSpeed * 1000 : 100);
      var id = hit.id, kx = hit.x - p.x, kz = hit.z - p.z;
      setTimeout(function () {
        // v27: route the hit through the shared non-lethal state machine (rr-equipment.js) when present:
        // one active state per person, a recovery phase and a short immunity window, never damage.
        var nl = window.RREquip && window.RREquip.nonLethal, res = null;
        try { res = nl ? nl.apply(id, CFG.stunMs, { source: 'taser' }) : (a.rrTase && a.rrTase(id, CFG.stunMs), { ok: true }); } catch (e) { }
        if (res && res.ok === false) { st.lastHit = { id: id, at: now(), ignored: res.reason }; return; }
        try { a.rrKnock && a.rrKnock(id, kx, kz, 1.2); } catch (e) { }
        crackle(CFG.cycleMs / 1000);
        st.lastHit = { id: id, at: now() };
      }, delay);
    }
    if (st.spare > 0) setTimeout(function () { if (!st.loaded) reload(); }, 900);
    return true;
  }
  function refill() { st.spare = CFG.spare; st.loaded = true; st.reloadAt = 0; persist(); return true; }

  // ---------------------------------------------------------------- police HQ locker racks
  function racks() { try { return (window.RRInteriors && window.RRInteriors.taserSpots && window.RRInteriors.taserSpots()) || []; } catch (e) { return []; } }
  var rackMeshes = {};
  function rackFrame() {
    var THREE = T3(), sc = scene(), a = A(); if (!THREE || !sc || !a.position) return;
    var p = a.position(), area = a.area ? a.area() : null, t = Date.now();
    racks().forEach(function (r) {
      var wx = r.x, wy = r.z, wz = -r.y, dx = wx - p.x, dz = wz - p.z, near = dx * dx + dz * dz < 60 * 60 && (r.area == null || area == null || r.area === area);
      var m = rackMeshes[r.id];
      if (near && !m) {
        m = new THREE.Group(); m.name = 'rr-taser-rack';
        var cab = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.1, 0.35), new THREE.MeshStandardMaterial({ color: '#4a5560', roughness: 0.6, metalness: 0.3 })); cab.position.y = 0.55; m.add(cab);
        var dock = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 0.25), new THREE.MeshStandardMaterial({ color: '#111' })); dock.position.y = 1.13; m.add(dock);
        var led = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.02, 0.01), new THREE.MeshBasicMaterial({ color: '#21d04a' })); led.position.set(0.2, 1.15, 0.13); m.add(led);
        var tz = buildModel(true); if (tz) { tz.position.set(0, 1.19, 0); tz.rotation.set(0, Math.PI / 2, 0); tz.scale.setScalar(1.6); m.add(tz); m.userData.taser = tz; }
        var gy = groundAt(wx, wz, wy + 1); m.position.set(wx, gy != null && Math.abs(gy - wy) < 3 ? gy : wy, wz);
        sc.add(m); rackMeshes[r.id] = m;
      } else if (!near && m) { sc.remove(m); delete rackMeshes[r.id]; m = null; }
      if (m && m.userData.taser) m.userData.taser.visible = !(st.rackTaken[r.id] && t - st.rackTaken[r.id] < CFG.rackRespawnMs);
    });
  }
  // Called by the locker-room marker ("Taser X26P rack").
  function pickupLocker(spotId) {
    if (!isLaw()) { quiet('Police Officers and Sheriff Deputies only', 'err'); return false; }
    var t = Date.now();
    if (spotId && st.rackTaken[spotId] && t - st.rackTaken[spotId] < CFG.rackRespawnMs && owns()) { refill(); quiet('Taser cartridges refilled'); return true; }
    var had = owns();
    if (!issue({ refill: true })) { quiet('Start the game first', 'err'); return false; }
    if (spotId) st.rackTaken[spotId] = t; persist();
    quiet(had ? 'Taser cartridges refilled' : 'Took a Taser X26P');
    return true;
  }

  // ---------------------------------------------------------------- input
  function locked() { try { return !!document.pointerLockElement; } catch (e) { return false; } }
  function typing(e) { var t = e.target; return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable); }
  window.addEventListener('mousedown', function (e) {
    if (e.button !== 0 || !selected()) return;
    if (!locked() || now() - st.selAt < 250) return;      // clicks on menus / the weapon wheel never fire
    e.preventDefault(); e.stopPropagation(); fire();
  }, true);
  window.addEventListener('keydown', function (e) {
    if (e.code !== 'KeyR' || e.repeat || typing(e) || !selected()) return;
    e.preventDefault(); e.stopPropagation(); reload();
  }, true);

  // ---------------------------------------------------------------- frame loop
  function frame() {
    var t = now(), sel = selected() && !inCar();
    if (sel !== st.selected) { st.selected = sel; st.selAt = t; }
    if (sel) { window.__RR_BLOCK_FIRE = true; window.__RR_BLOCK_FIRE_OWNER = 'taser'; }
    else if (window.__RR_BLOCK_FIRE_OWNER === 'taser') { window.__RR_BLOCK_FIRE = false; window.__RR_BLOCK_FIRE_OWNER = null; }
    if (st.reloadAt && t >= st.reloadAt) { st.reloadAt = 0; if (st.spare > 0) { st.spare--; st.loaded = true; persist(); click(); } }
    try { showHeld(sel); } catch (e) { }
    try { laserFrame(); } catch (e) { }
    try { fxFrame(); } catch (e) { }
    try { rackFrame(); } catch (e) { }
  }
  function loop() { try { frame(); } catch (e) { } (window.requestAnimationFrame || function (f) { setTimeout(f, 16); })(loop); }
  loop();
  setInterval(function () { try { poll(); } catch (e) { } }, 1200);

  // ---------------------------------------------------------------- terminal
  function handle(args) {
    var T = window.RRTerminal || { print: function (m) { console.log(m); } };
    var s = (args && args[0]) || 'status';
    if (s === 'give') { var ok = issue({ refill: true, select: true }); T.print(ok ? 'Taser X26P added to your weapons' : 'Start the game first', ok ? 'c' : 'm'); }
    else if (s === 'take') { T.print(take() ? 'Taser removed' : 'You do not have the Taser', 'c'); }
    else if (s === 'refill') { refill(); T.print('Cartridges: 1 loaded + ' + st.spare + ' spare', 'c'); }
    else T.print('Taser X26P · registered ' + st.registered + ' · owned ' + owns() + ' · selected ' + selected() + ' · loaded ' + st.loaded + ' · spare ' + st.spare + ' · law ' + isLaw(), 'c');
  }
  var TERM = ['taser', 'taser [give|take|refill|status]', 'Taser X26P (native weapon 301)', handle];
  if (window.RRTerminal && window.RRTerminal.cmd) window.RRTerminal.cmd.apply(null, TERM);
  else (window.__RR_TERM_QUEUE = window.__RR_TERM_QUEUE || []).push(TERM);

  window.RRTaser = {
    version: '27', id: ID, config: CFG, allowed: isLaw,
    state: function () { return { registered: st.registered, owned: owns(), drawn: selected(), selected: selected(), loaded: st.loaded, spare: st.spare, autoIssued: st.autoIssued, lastHit: st.lastHit || null }; },
    issue: issue, take: take, fire: fire, reload: reload, refill: refill, pickupLocker: pickupLocker, buildModel: buildModel,
    // old (v8) API kept so other scripts don't break; none of these show messages any more
    draw: function () { if (issue()) { try { A().selectWeapon(ID); } catch (e) { } return true; } return false; },
    holster: function () { try { if (selected()) A().selectWeapon(0); } catch (e) { } return true; },
    // v27: aim helpers for the flashlight in rr-equipment.js (read-only)
    aim: function (r) { try { return trace(r || CFG.laserRange); } catch (e) { return null; } }, muzzle: function () { try { return muzzle(); } catch (e) { return null; } },
    laserVisible: function () { return !!(st.laser && st.laser.visible); },
    _poll: poll, _frame: frame
  };
})();
