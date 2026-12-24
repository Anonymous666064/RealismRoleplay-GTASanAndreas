/* RealismRoleplay police pack v1.0
 * ELS (emergency lights + siren stages and flash patterns), fixed speed cameras, vehicle radar, police MDT /
 * vehicle laptop (traffic stops, plate + ID checks, citations, records, penal code), handcuffs, Taser, tackle,
 * escorting suspects into your car and booking them into a cell at a police station.
 *
 * Keys
 *   O            ELS stage (in a vehicle): off > lights only > lights + wail > lights + yelp
 *   Shift+O      ELS flash pattern
 *   Taser        The Taser X26P is a real weapon now (rr-taser.js): it is in your weapon wheel while you are a Police Officer /
 *                Sheriff Deputy (or take one from a station locker room). Switch to it with Q / E, fire with the left mouse button.
 *   3            Handcuff / uncuff the nearest person (cuffed people follow you and ride in your car)
 *   4            Book suspects (at a police station)
 *   5            Traffic stop on the car in front of you (in a vehicle, lights on) / release it
 *   6            MDT (on foot) / vehicle laptop (in a vehicle)
 *   7            Radar on/off (Shift+7 locks the reading)
 *   8            Tackle the nearest person
 * Terminal: police, els [0-3], radar, mdt, speedcams [on|off], speedcam add [limit], speedlimit [mph], book
 */
(function () {
  'use strict';
  if (window.RRPolice) return;
  var R = function () { return window.RRUI; };
  var W = function () { return window.__WG; };
  var A = function () { return window.__WG_API; };
  var T3 = function () { return window.__WG_THREE; };
  var toast = function (m, k, ms) { try { R().toast(m, k || 'ok', ms || 2600); } catch (e) { } };
  var typing = function (e) { var t = e.target; return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable); };
  var busy = function () { try { return !!(window.__WG_uiAnyOpen && window.__WG_uiAnyOpen()) || !!(W() && W().menuOpen); } catch (e) { return false; } };
  var veh = function () { try { return (W() && W().vehicle) || null; } catch (e) { return null; } };
  var bodyOf = function (v) { return (v && ((v.car && v.car.body) || v.body)) || null; };
  var money = function (n) { return '$' + Math.round(n).toLocaleString('en-US'); };
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem('rr.police.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem('rr.police.' + k, JSON.stringify(v)); } catch (e) { } }
  };
  function me() { try { var p = A().position(); return p ? { x: p.x, y: p.y, z: p.z } : null; } catch (e) { return null; } }   // browser space
  function mapPos() { var p = me(); return p ? { x: p.x, y: -p.z } : null; }                                         // San Andreas map space
  function speedOf(v) { try { var l = bodyOf(v).linvel(); return Math.hypot(l.x, l.z); } catch (e) { return 0; } }
  var MPH = 2.23694;

  var cfg = { cams: store.get('cams', true), limit: store.get('limit', 45), callsign: store.get('callsign', '1-ADAM-12') };
  var stats = store.get('stats', { stops: 0, tickets: 0, warnings: 0, arrests: 0, fines: 0, camFines: 0 });
  var records = store.get('records', []);
  function saveAll() { store.set('stats', stats); store.set('records', records.slice(0, 200)); store.set('cfg', 1); }
  function addRecord(r) { r.t = Date.now(); records.unshift(r); if (records.length > 200) records.length = 200; saveAll(); }

  // ---------------------------------------------------------------- facing direction (camera, flattened)
  var _v3 = null;
  function facing() {
    try {
      var cam = W().camera, T = T3(); if (!cam || !T) return null;
      _v3 = _v3 || new T.Vector3(); cam.getWorldDirection(_v3);
      var l = Math.hypot(_v3.x, _v3.z); if (l < 1e-4) return null;
      return { x: _v3.x / l, z: _v3.z / l };
    } catch (e) { return null; }
  }
  function inCone(px, pz, tx, tz, dir, deg) {
    var dx = tx - px, dz = tz - pz, d = Math.hypot(dx, dz); if (d < 0.01) return true;
    return (dx * dir.x + dz * dir.z) / d >= Math.cos(deg * Math.PI / 180);
  }

  // ---------------------------------------------------------------- identities (stable per ped / car)
  var FIRST = ['James', 'Maria', 'Carlos', 'Keisha', 'Tyrone', 'Emily', 'Luis', 'Sarah', 'Darnell', 'Ashley', 'Miguel', 'Brittany', 'Andre', 'Jessica', 'Marcus', 'Rosa', 'Kevin', 'Tanya', 'Victor', 'Nicole', 'Dwayne', 'Lena', 'Hector', 'Amber'];
  var LAST = ['Johnson', 'Garcia', 'Williams', 'Martinez', 'Brown', 'Lopez', 'Davis', 'Hernandez', 'Wilson', 'Thompson', 'Jackson', 'Ramirez', 'Lee', 'Walker', 'Robinson', 'Young', 'King', 'Sanchez', 'Wright', 'Torres'];
  var WARRANTS = ['Failure to appear', 'Grand theft auto', 'Assault', 'Possession of narcotics', 'Unpaid citations', 'Burglary', 'Probation violation'];
  function rng(seed) { var s = (seed >>> 0) || 1; return function () { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 100000) / 100000; }; }
  var people = {};
  function person(id) {
    if (people[id]) return people[id];
    var r = rng(id * 2654435761 + 7), y = 1960 + Math.floor(r() * 45);
    var p = {
      id: id, name: FIRST[Math.floor(r() * FIRST.length)] + ' ' + LAST[Math.floor(r() * LAST.length)],
      dob: (1 + Math.floor(r() * 12)) + '/' + (1 + Math.floor(r() * 28)) + '/' + y,
      license: r() < 0.82 ? 'Valid' : (r() < 0.5 ? 'Suspended' : 'None'),
      warrant: r() < 0.14 ? WARRANTS[Math.floor(r() * WARRANTS.length)] : '',
      priors: Math.floor(r() * r() * 6), gang: r() < 0.1
    };
    return (people[id] = p);
  }
  var carIds = typeof WeakMap === 'function' ? new WeakMap() : null, carSeq = 1;
  function carInfo(car) {
    var c = carIds && carIds.get(car); if (c) return c;
    var r = rng((carSeq++) * 40503 + Date.now() % 9973), L = 'ABCDEFGHJKLMNPRSTUVWXYZ';
    var plate = Math.floor(r() * 9 + 1) + L[Math.floor(r() * L.length)] + L[Math.floor(r() * L.length)] + L[Math.floor(r() * L.length)] + Math.floor(1000 + r() * 8999);
    c = { plate: plate, model: (car && car.name) || 'Vehicle', owner: person(100000 + Math.floor(r() * 899999)), registration: r() < 0.88 ? 'Valid' : 'Expired', insurance: r() < 0.85 ? 'Insured' : 'Uninsured', stolen: r() < 0.05 };
    if (carIds) carIds.set(car, c); return c;
  }

  // ---------------------------------------------------------------- ELS
  var POLICE_MODELS = [596, 597, 598, 599, 523, 427, 490, 528, 601, 497, 430, 416, 407, 544];
  var PATTERNS = [
    { name: 'Wig-wag', fn: function (t) { var a = Math.floor(t / 180) % 2; return [a ? 1 : 0, a ? 0 : 1]; } },
    { name: 'Quad flash', fn: function (t) { var c = Math.floor(t / 70) % 12; return c < 6 ? [c % 2 ? 0 : 1, 0] : [0, c % 2 ? 0 : 1]; } },
    { name: 'Alternating strobe', fn: function (t) { var c = Math.floor(t / 50) % 8; return [c === 0 || c === 2 ? 1 : 0, c === 4 || c === 6 ? 1 : 0]; } },
    { name: 'Steady burn', fn: function () { return [1, 1]; } },
    { name: 'Rotator', fn: function (t) { var s = Math.sin(t / 120); return [Math.max(0, s), Math.max(0, -s)]; } }
  ];
  var STAGES = ['Off', 'Lights only', 'Lights + wail', 'Lights + yelp'];
  var els = new Map();   // car -> { stage, pattern, mesh }
  var pattern = store.get('pattern', 0);
  function elsState(car) { var s = els.get(car); if (!s) { s = { stage: 0, pattern: pattern, mesh: null }; els.set(car, s); } return s; }
  function isPoliceModel(car) { return POLICE_MODELS.indexOf(+(car && car.modelId)) >= 0; }
  function setStage(car, n) {
    if (!car) return false;
    var s = elsState(car); s.stage = ((n % 4) + 4) % 4;
    try {
      car.siren = s.stage > 0;
      car.rrSilent = s.stage === 1;
      car.rrYelp = s.stage === 3;
    } catch (e) { }
    if (s.stage === 0) { removeMesh(s); els.delete(car); }
    return s.stage;
  }
  function elsOn() { var v = veh(); var s = v && els.get(v); return !!(s && s.stage > 0); }
  function buildMesh(car) {
    var T = T3(), scene = W() && W().scene; if (!T || !scene) return null;
    var g = new T.Group(); g.name = 'rr-els-bar'; g.renderOrder = 7;
    var base = new T.Mesh(new T.BoxGeometry(1.3, 0.09, 0.26), new T.MeshBasicMaterial({ color: 0x111111 }));
    g.add(base);
    var mk = function (col, x) {
      var m = new T.Mesh(new T.BoxGeometry(0.55, 0.12, 0.24), new T.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.25, toneMapped: false }));
      m.position.set(x, 0.07, 0); g.add(m);
      var glow = new T.Mesh(new T.SphereGeometry(0.55, 10, 8), new T.MeshBasicMaterial({ color: col, transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false }));
      glow.position.set(x, 0.1, 0); g.add(glow);
      return { lamp: m, glow: glow };
    };
    g.userData.l = mk(0xff1a1a, -0.36); g.userData.r = mk(0x1a4dff, 0.36);
    g.traverse(function (o) { o.frustumCulled = false; });
    scene.add(g); return g;
  }
  function removeMesh(s) { if (s && s.mesh) { try { s.mesh.removeFromParent(); s.mesh.traverse(function (o) { o.geometry && o.geometry.dispose(); o.material && o.material.dispose(); }); } catch (e) { } s.mesh = null; } }
  function rotate(q, x, y, z) {   // rotate vector by quaternion
    var ix = q.w * x + q.y * z - q.z * y, iy = q.w * y + q.z * x - q.x * z, iz = q.w * z + q.x * y - q.y * x, iw = -q.x * x - q.y * y - q.z * z;
    return { x: ix * q.w + iw * -q.x + iy * -q.z - iz * -q.y, y: iy * q.w + iw * -q.y + iz * -q.x - ix * -q.z, z: iz * q.w + iw * -q.z + ix * -q.y - iy * -q.x };
  }
  function elsFrame(now) {
    els.forEach(function (s, car) {
      if (!car || car.disposed || car.wrecked) { removeMesh(s); els.delete(car); return; }
      if (s.stage === 0) return;
      if (!car.siren) car.siren = true;   // the native siren key may have switched it off; ELS keeps it while staged
      if (isPoliceModel(car)) return;      // police models draw their own siren lights
      var b = bodyOf(car); if (!b) return;
      if (!s.mesh) s.mesh = buildMesh(car); if (!s.mesh) return;
      var t = b.translation(), q = b.rotation(), up = rotate(q, 0, 1, 0);
      var lift = 1.05;
      s.mesh.position.set(t.x + up.x * lift, t.y + up.y * lift, t.z + up.z * lift);
      s.mesh.quaternion.set(q.x, q.y, q.z, q.w);
      var f = PATTERNS[s.pattern % PATTERNS.length].fn(now), L = s.mesh.userData.l, Rr = s.mesh.userData.r;
      L.lamp.material.opacity = 0.25 + 0.75 * f[0]; L.glow.material.opacity = 0.55 * f[0];
      Rr.lamp.material.opacity = 0.25 + 0.75 * f[1]; Rr.glow.material.opacity = 0.55 * f[1];
    });
  }
  function cycleStage() {
    var v = veh(); if (!v) { toast('Get in a vehicle to use the emergency lights', 'err'); return; }
    var n = setStage(v, elsState(v).stage + 1);
    toast('ELS: ' + STAGES[n] + (n ? ' · ' + PATTERNS[elsState(v).pattern % PATTERNS.length].name : ''), 'ok', 1600);
  }
  function cyclePattern() {
    pattern = (pattern + 1) % PATTERNS.length; store.set('pattern', pattern);
    var v = veh(); if (v && els.get(v)) els.get(v).pattern = pattern;
    toast('ELS pattern: ' + PATTERNS[pattern].name, 'ok', 1500);
  }

  // ---------------------------------------------------------------- speed cameras (fixed)
  var CAMS = [
    { name: 'The Strip (south), Las Venturas', x: 2040, y: 1180, limit: 45 },
    { name: 'The Strip (north), Las Venturas', x: 2040, y: 1900, limit: 45 },
    { name: 'Pershing Square, Los Santos', x: 1540, y: -1740, limit: 35 },
    { name: 'Ganton, Los Santos', x: 2400, y: -1735, limit: 35 },
    { name: 'Rodeo, Los Santos', x: 420, y: -1440, limit: 40 },
    { name: 'Downtown, San Fierro', x: -1990, y: 600, limit: 40 },
    { name: 'Doherty, San Fierro', x: -2050, y: 150, limit: 40 },
    { name: 'Commerce, Los Santos', x: 1700, y: -1600, limit: 40 }
  ].concat(store.get('customCams', []));
  var camHit = {};
  function camFrame(now) {
    if (!cfg.cams) return;
    var v = veh(); if (!v || elsOn()) return;
    var p = mapPos(); if (!p) return;
    var mph = speedOf(v) * MPH;
    for (var i = 0; i < CAMS.length; i++) {
      var c = CAMS[i]; if (Math.hypot(c.x - p.x, c.y - p.y) > 20) continue;
      if (camHit[i] && now - camHit[i] < 30000) continue;
      if (mph > c.limit + 7) {
        camHit[i] = now;
        var over = Math.round(mph - c.limit), fine = over > 30 ? 400 : over > 20 ? 250 : over > 10 ? 150 : 90;
        flash('#fff', 260);
        var paid = false; try { paid = R().pay(fine, 'Speed camera fine'); } catch (e) { }
        stats.camFines += fine; saveAll();
        toast('📸 Speed camera: ' + Math.round(mph) + ' mph in a ' + c.limit + ' zone (' + c.name + '). Fine ' + money(fine) + (paid ? '' : ' (unpaid)'), 'err', 4500);
      }
    }
  }

  // ---------------------------------------------------------------- vehicle radar
  var radar = { on: false, lock: false, front: 0, fast: 0, el: null, target: null };
  function radarEl() {
    if (radar.el) return radar.el;
    var e = document.createElement('div'); e.id = 'rr-radar';
    e.style.cssText = 'position:fixed;top:70px;right:18px;z-index:9450;background:rgba(5,8,6,.9);border:1px solid #2c4;border-radius:8px;padding:8px 12px;color:#7f7;font:12px/1.25 Consolas,monospace;pointer-events:none;min-width:210px;display:none';
    document.body.appendChild(e); return (radar.el = e);
  }
  function radarFrame() {
    var e = radarEl(), v = veh();
    if (!radar.on || !v) { e.style.display = 'none'; return; }
    e.style.display = 'block';
    if (!radar.lock) {
      var p = me(), dir = facing(), list = []; try { list = A().rrCarsNear(110) || []; } catch (er) { }
      var best = null, bestD = 1e9, fast = 0;
      list.forEach(function (it) {
        if (!it.car || it.car === v) return; var b = bodyOf(it.car); if (!b) return;
        var t = b.translation(); if (dir && !inCone(p.x, p.z, t.x, t.z, dir, 22)) return;
        var s = speedOf(it.car) * MPH; if (s > fast) fast = s;
        if (it.distance < bestD) { bestD = it.distance; best = it.car; }
      });
      radar.target = best; radar.front = best ? speedOf(best) * MPH : 0; radar.fast = fast;
    }
    var patrol = speedOf(v) * MPH, over = radar.front > cfg.limit + 5;
    var info = radar.target ? carInfo(radar.target) : null;
    e.style.borderColor = over ? '#f44' : '#2c4';
    e.innerHTML = '<div style="color:#9f9;letter-spacing:.12em">FRONT ANTENNA ' + (radar.lock ? '<b style="color:#ff0">LOCK</b>' : 'XMIT') + '</div>' +
      '<div style="font-size:30px;color:' + (over ? '#f55' : '#7f7') + '">' + String(Math.round(radar.front)).padStart(3, '0') + '<span style="font-size:12px"> TGT</span></div>' +
      '<div>FAST ' + String(Math.round(radar.fast)).padStart(3, '0') + ' · PATROL ' + String(Math.round(patrol)).padStart(3, '0') + ' · LIMIT ' + cfg.limit + '</div>' +
      (info ? '<div style="color:#bfb">PLATE ' + info.plate + ' · ' + info.model + '</div>' : '<div style="opacity:.6">no target</div>');
  }

  // ---------------------------------------------------------------- traffic stops
  var stop = null;   // { car, info, started, ticketed }
  function startStop() {
    var v = veh(); if (!v) { toast('Traffic stops are made from a vehicle', 'err'); return; }
    if (stop) { endStop('Released'); return; }
    if (!elsOn()) { toast('Turn your lights on first (O)', 'err'); return; }
    var p = me(), dir = facing(), list = []; try { list = A().rrCarsNear(40) || []; } catch (e) { }
    var pick = null;
    for (var i = 0; i < list.length; i++) {
      var it = list[i]; if (!it.car || it.car === v) continue; var b = bodyOf(it.car); if (!b) continue;
      var t = b.translation(); if (!dir || inCone(p.x, p.z, t.x, t.z, dir, 40) || it.distance < 9) { pick = it.car; break; }
    }
    if (!pick) { toast('No car in front of you to pull over', 'err'); return; }
    try { A().rrStopCar(pick, 9000); } catch (e) { }
    stop = { car: pick, info: carInfo(pick), started: performance.now(), checked: false };
    stats.stops++; saveAll();
    toast('Traffic stop: ' + stop.info.model + ', plate ' + stop.info.plate + '. Press 6 for the laptop', 'ok', 4000);
  }
  function endStop(why) {
    if (!stop) return;
    try { A().rrStopCar(stop.car, 0); } catch (e) { }
    toast('Traffic stop ended' + (why ? ': ' + why : ''), 'ok', 1800); stop = null;
  }
  var lastHold = 0;
  function stopFrame(now) {
    if (!stop) return;
    if (!stop.car || stop.car.disposed || stop.car.wrecked) { stop = null; return; }
    var b = bodyOf(stop.car), p = me(); if (!b || !p) return;
    var t = b.translation(); if (Math.hypot(t.x - p.x, t.z - p.z) > 160) { endStop('You left the scene'); return; }
    if (now - lastHold > 3000) { lastHold = now; try { A().rrStopCar(stop.car, 9000); } catch (e) { } }
  }

  // ---------------------------------------------------------------- penal code / citations
  var CODE = [
    { id: 'spd1', name: 'Speeding (1 to 15 over)', fine: 150, type: 'traffic' },
    { id: 'spd2', name: 'Speeding (16 to 30 over)', fine: 300, type: 'traffic' },
    { id: 'spd3', name: 'Excessive speeding (31+ over)', fine: 600, type: 'traffic' },
    { id: 'red', name: 'Running a red light / stop sign', fine: 200, type: 'traffic' },
    { id: 'reck', name: 'Reckless driving', fine: 450, type: 'traffic' },
    { id: 'lane', name: 'Unsafe lane change', fine: 120, type: 'traffic' },
    { id: 'reg', name: 'Expired registration', fine: 100, type: 'traffic' },
    { id: 'ins', name: 'No proof of insurance', fine: 250, type: 'traffic' },
    { id: 'lic', name: 'Driving without a valid license', fine: 350, type: 'traffic' },
    { id: 'lights', name: 'Headlights off at night', fine: 90, type: 'traffic' },
    { id: 'jay', name: 'Jaywalking', fine: 60, type: 'civil' },
    { id: 'loiter', name: 'Loitering', fine: 80, type: 'civil' },
    { id: 'disturb', name: 'Disturbing the peace', fine: 150, type: 'misdemeanor', jail: 5 },
    { id: 'tresp', name: 'Trespassing', fine: 200, type: 'misdemeanor', jail: 10 },
    { id: 'resist', name: 'Resisting arrest', fine: 500, type: 'misdemeanor', jail: 15 },
    { id: 'assault', name: 'Assault', fine: 800, type: 'felony', jail: 30 },
    { id: 'drugs', name: 'Possession of narcotics', fine: 1000, type: 'felony', jail: 30 },
    { id: 'gta', name: 'Grand theft auto', fine: 1500, type: 'felony', jail: 45 },
    { id: 'warrant', name: 'Outstanding warrant', fine: 0, type: 'felony', jail: 20 },
    { id: 'evade', name: 'Evading police', fine: 1200, type: 'felony', jail: 40 }
  ];

  // v21: merge the full penal code (CompuLite Charges.xml / Citations.xml from the LSPDFR mods, + RealismRoleplay extras)
  var LEGACY_GROUP = { traffic: 'Quick traffic', civil: 'Quick civil', misdemeanor: 'Quick misdemeanors', felony: 'Quick felonies', other: 'Quick other' };
  CODE.forEach(function (k) { k.group = k.group || LEGACY_GROUP[k.type] || 'Quick'; });
  (function mergePenal() {
    var RC = window.RRCharges; if (!RC || !RC.charges) return;
    var have = {}; CODE.forEach(function (k) { have[k.name.toLowerCase()] = 1; });
    var sc = (RC.cfg && RC.cfg.fineScale) || 0.1;
    var VEH = /speed|moving|parking|vehicle|documents/i;
    RC.charges.forEach(function (c) {
      if (have[c.name.toLowerCase()]) return; have[c.name.toLowerCase()] = 1;
      CODE.push({ id: 'pc-' + c.id, name: c.name, fine: Math.max(50, Math.round(c.fine * sc)), type: c.type, jail: c.jail, group: c.group, sentence: c.sentence });
    });
    RC.citations.forEach(function (c) {
      if (have[c.name.toLowerCase()]) return; have[c.name.toLowerCase()] = 1;
      CODE.push({ id: c.id, name: c.name, fine: c.fine, type: VEH.test(c.group) ? 'traffic' : 'civil', group: c.group, arrestable: !!c.arrestable });
    });
  })();
  function codeById(id) { for (var i = 0; i < CODE.length; i++) if (CODE[i].id === id) return CODE[i]; return null; }
  // searchable, grouped checkbox picker used by the citation form and booking page
  function pickList(items, chosen, onChange) {
    var wrap = el('div'), q = el('input', null, 'rr-in'); q.placeholder = 'Search ' + items.length + ' offenses (e.g. DUI, officer, stolen, firearm)'; q.style.width = '100%';
    var box = el('div'); box.style.cssText = 'max-height:300px;overflow:auto;margin-top:6px';
    wrap.appendChild(q); wrap.appendChild(box);
    function draw() {
      var t = q.value.toLowerCase().trim(), groups = {}, order = [];
      items.forEach(function (k) {
        if (t && (k.name + ' ' + k.group + ' ' + k.type).toLowerCase().indexOf(t) < 0) return;
        if (!groups[k.group]) { groups[k.group] = []; order.push(k.group); } groups[k.group].push(k);
      });
      box.innerHTML = ''; if (!order.length) { box.appendChild(el('div', 'No match', 'rr-muted')); return; }
      order.forEach(function (g) {
        var det = document.createElement('details'), sum = document.createElement('summary'), list = groups[g];
        det.open = !!t || list.some(function (k) { return chosen[k.id]; }) || /^Quick/.test(g);
        sum.textContent = g + ' (' + list.length + ')'; sum.style.cssText = 'cursor:pointer;font-weight:600;margin:4px 0'; det.appendChild(sum);
        list.forEach(function (k) {
          var row = el('label', null, 'chk'), cb = el('input'); cb.type = 'checkbox'; cb.checked = !!chosen[k.id];
          cb.onchange = function () { if (cb.checked) chosen[k.id] = k; else delete chosen[k.id]; onChange && onChange(); };
          row.appendChild(cb); row.appendChild(el('span', esc(k.name) + ' <span class="rr-muted">' + k.type + ' · ' + money(k.fine) + (k.jail ? ' · ' + k.jail + ' min' : '') + '</span>'));
          det.appendChild(row);
        });
        box.appendChild(det);
      });
    }
    q.oninput = draw; draw(); return wrap;
  }

  // ---------------------------------------------------------------- handcuffs, Taser, tackle
  function nearestPed(max) { try { return A().rrNearestPed(max); } catch (e) { return null; } }
  function cuffNearest() {
    if (veh()) { toast('Get out of the vehicle first', 'err'); return; }
    var p = nearestPed(2.6); if (!p) { toast('Nobody close enough to cuff', 'err'); return; }
    if (p.cuffed) { A().rrUncuff(p.id); toast(person(p.id).name + ' uncuffed and released', 'ok'); return; }
    if (!p.down && Math.random() < 0.3) { toast(person(p.id).name + ' pulled away! Tase or tackle them first', 'err'); return; }
    if (A().rrCuff(p.id)) { toast('🔗 ' + person(p.id).name + ' is in handcuffs. They follow you and get in your car', 'ok', 3600); click(900, 0.05); }
    else toast('Can\'t cuff that person', 'err');
  }
  var lastTase = 0;
  // v25: the Taser is a native weapon (rr-taser.js). Nothing happens just because it is selected; it only fires
  // from the weapon trigger. Kept for other scripts that call tase(): fires only when the Taser is the selected weapon.
  function tase() {
    if (window.RRTaser && window.RRTaser.state().selected) window.RRTaser.fire();
  }
  function tackle() {
    if (veh()) return;
    var p = me(), q = nearestPed(2.2); if (!q || !p) { toast('Nobody close enough to tackle', 'err', 1200); return; }
    A().rrKnock(q.id, q.x - p.x, q.z - p.z, 5); toast('Tackled ' + person(q.id).name, 'ok', 1500);
  }
  // Taser visuals: two yellow probe wires for a moment, a white flash and an electric crackle.
  function zap(from, to) {
    flash('rgba(160,200,255,.9)', 90); crackle(to ? 0.9 : 0.25);
    try {
      var T = T3(), scene = W().scene; if (!T || !scene || !from) return;
      var end = to ? { x: to.x, y: to.y + 0.9, z: to.z } : (function () { var d = facing() || { x: 0, z: 1 }; return { x: from.x + d.x * 10, y: from.y + 0.6, z: from.z + d.z * 10 }; })();
      var g = new T.Group();
      [-0.06, 0.06].forEach(function (o) {
        var geo = new T.BufferGeometry().setFromPoints([new T.Vector3(from.x + o, from.y + 1.1, from.z), new T.Vector3(end.x + o, end.y, end.z)]);
        g.add(new T.Line(geo, new T.LineBasicMaterial({ color: 0xffee55, toneMapped: false })));
      });
      scene.add(g);
      setTimeout(function () { g.removeFromParent(); g.traverse(function (o) { o.geometry && o.geometry.dispose(); o.material && o.material.dispose(); }); }, to ? 1600 : 350);
    } catch (e) { }
  }
  var ac = null;
  function audio() { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); return ac; } catch (e) { return null; } }
  function crackle(sec) {
    var c = audio(); if (!c) return;
    var n = Math.floor(c.sampleRate * sec), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (Math.sin(i / c.sampleRate * 2 * Math.PI * 18) > 0.2 ? 0.6 : 0.08);
    var s = c.createBufferSource(), g = c.createGain(); g.gain.value = 0.25; s.buffer = buf; s.connect(g); g.connect(c.destination); s.start();
  }
  function click(freq, sec) {
    var c = audio(); if (!c) return;
    var o = c.createOscillator(), g = c.createGain(); o.frequency.value = freq; g.gain.setValueAtTime(0.2, c.currentTime); g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + sec);
    o.connect(g); g.connect(c.destination); o.start(); o.stop(c.currentTime + sec);
  }
  var flashEl = null;
  function flash(col, ms) {
    if (!flashEl) { flashEl = document.createElement('div'); flashEl.style.cssText = 'position:fixed;inset:0;z-index:9690;pointer-events:none;opacity:0;transition:opacity .25s'; document.body.appendChild(flashEl); }
    flashEl.style.background = col; flashEl.style.transition = 'none'; flashEl.style.opacity = '0.75';
    setTimeout(function () { flashEl.style.transition = 'opacity .35s'; flashEl.style.opacity = '0'; }, ms || 120);
  }

  // ---------------------------------------------------------------- police stations, booking, cells
  var STATIONS = [
    { name: 'LSPD Pershing Square', x: 1553, y: -1675 },
    { name: 'SFPD Downtown', x: -1605, y: 712 },
    { name: 'LVPD Roca Escalante', x: 2287, y: 2432 },
    { name: 'Dillimore Sheriff', x: 627, y: -571 },
    { name: 'Fort Carson Sheriff', x: -217, y: 979 },
    { name: 'El Quebrados Sheriff', x: -1390, y: 2638 },
    { name: 'Angel Pine Sheriff', x: -2161, y: -2385 }
  ];
  function atStation() {
    var p = mapPos(); if (!p) return null;
    for (var i = 0; i < STATIONS.length; i++) if (Math.hypot(STATIONS[i].x - p.x, STATIONS[i].y - p.y) < 35) return STATIONS[i];
    return null;
  }
  function suspects() { try { return (A().rrCuffedIds() || []).slice(); } catch (e) { return []; } }
  var cellNo = store.get('cell', 1);

  // ---------------------------------------------------------------- MDT / vehicle laptop UI
  var MID = 'rr-mdt', tab = 'home';
  R() && R().css && R().css('rr-mdt-css',
    '#rr-mdt{position:fixed;inset:0;z-index:9600;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.45)}' +
    '#rr-mdt .lap{width:min(860px,96vw);height:min(560px,90vh);display:flex;flex-direction:column;background:#0d1622;border:10px solid #1d232b;border-radius:14px;box-shadow:0 20px 60px rgba(0,0,0,.7);color:#dce8f5;font:13px/1.35 "Segoe UI",Arial,sans-serif}' +
    '#rr-mdt .bar{display:flex;align-items:center;gap:10px;padding:8px 12px;background:linear-gradient(90deg,#0b2a55,#123d77);border-bottom:2px solid #2b5ea8}' +
    '#rr-mdt .bar b{letter-spacing:.12em}#rr-mdt .bar .sp{flex:1}' +
    '#rr-mdt .body{display:flex;flex:1;min-height:0}#rr-mdt .nav{width:150px;background:#0a111a;border-right:1px solid #1f2d3d;padding:8px;display:flex;flex-direction:column;gap:4px}' +
    '#rr-mdt .nav button{all:unset;cursor:pointer;padding:8px 10px;border-radius:5px;color:#9fb6cf}#rr-mdt .nav button.on,#rr-mdt .nav button:hover{background:#16314f;color:#fff}' +
    '#rr-mdt .pg{flex:1;overflow:auto;padding:14px 16px}#rr-mdt h3{margin:0 0 10px;font-size:16px;letter-spacing:.06em}' +
    '#rr-mdt .card{background:#111f30;border:1px solid #213650;border-radius:7px;padding:10px 12px;margin-bottom:10px}' +
    '#rr-mdt .kv{display:grid;grid-template-columns:140px 1fr;gap:3px 10px}#rr-mdt .kv span:nth-child(odd){color:#8aa3bd}' +
    '#rr-mdt .bad{color:#ff6b6b;font-weight:700}#rr-mdt .good{color:#5fd38d}#rr-mdt .chk{display:flex;gap:8px;align-items:center;padding:3px 0}' +
    '#rr-mdt table{width:100%;border-collapse:collapse}#rr-mdt td,#rr-mdt th{padding:4px 6px;border-bottom:1px solid #1d2f45;text-align:left;font-size:12px}' +
    '#rr-mdt .row{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}');
  function el(tag, html, cls) { var e = document.createElement(tag); if (html != null) e.innerHTML = html; if (cls) e.className = cls; return e; }
  function btn(label, fn, on) { var b = el('button', null, 'rr-btn' + (on ? ' on' : '')); b.textContent = label; b.onclick = fn; return b; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  var root = null, page = null;
  function openMDT(t) {
    if (t) tab = t;
    if (!R()) return;
    if (root) { render(); return; }
    root = el('div'); root.id = 'rr-mdt';
    var lap = el('div', null, 'lap'); root.appendChild(lap);
    var bar = el('div', '<b>' + (veh() ? 'VEHICLE LAPTOP' : 'POLICE MDT') + '</b><span class="rr-muted">San Andreas Law Enforcement Network</span><span class="sp"></span><span>Unit ' + esc(cfg.callsign) + '</span>', 'bar');
    var x = btn('Close (Esc)', closeMDT); bar.appendChild(x); lap.appendChild(bar);
    var body = el('div', null, 'body'); lap.appendChild(body);
    var nav = el('div', null, 'nav'); body.appendChild(nav);
    [['home', 'Dashboard'], ['stop', 'Traffic stop'], ['radar', 'Radar'], ['person', 'Person check'], ['book', 'Booking'], ['records', 'Records'], ['code', 'Penal code'], ['els', 'ELS']].forEach(function (n) {
      var b = el('button', n[1]); b.dataset.t = n[0]; b.onclick = function () { tab = n[0]; render(); }; nav.appendChild(b);
    });
    page = el('div', null, 'pg'); body.appendChild(page);
    root.addEventListener('mousedown', function (e) { if (e.target === root) closeMDT(); });
    root.addEventListener('keydown', function (e) { if (e.code !== 'Escape') e.stopPropagation(); });
    document.body.appendChild(root);
    R().open(MID, { onClose: function () { if (root) { root.remove(); root = null; } }, esc: true });
    render();
  }
  function closeMDT() { if (R() && R().isOpen(MID)) R().close(MID); else if (root) { root.remove(); root = null; } }
  function render() {
    if (!root) return;
    Array.prototype.forEach.call(root.querySelectorAll('.nav button'), function (b) { b.classList.toggle('on', b.dataset.t === tab); });
    page.innerHTML = '';
    (PAGES[tab] || PAGES.home)(page);
  }
  function citationForm(box, who, kind, onDone) {
    var chosen = {};
    var list = el('div', null, 'card'); list.appendChild(el('div', '<b>Select offenses</b>'));
    list.appendChild(pickList(CODE.filter(function (c) { return kind === 'traffic' ? c.type === 'traffic' : c.type !== 'traffic' || c.id === 'lic'; }), chosen, function () { total.textContent = 'Total fine: ' + money(sum()); }));
    function sum() { return Object.keys(chosen).reduce(function (a, k) { return a + chosen[k].fine; }, 0); }
    var total = el('div', 'Total fine: $0'); total.style.marginTop = '6px'; list.appendChild(total);
    var notes = el('input', null, 'rr-in'); notes.placeholder = 'Officer notes (optional)'; notes.style.width = '100%'; notes.style.marginTop = '6px'; list.appendChild(notes);
    var row = el('div', null, 'row');
    row.appendChild(btn('Issue citation', function () {
      var ks = Object.keys(chosen); if (!ks.length) { toast('Pick at least one offense', 'err'); return; }
      var fine = sum(), pay = Math.round(fine * 0.1);
      addRecord({ type: 'Citation', name: who, offenses: ks.map(function (k) { return chosen[k].name; }), fine: fine, notes: notes.value || '' });
      stats.tickets++; stats.fines += fine; saveAll();
      try { if (pay > 0) R().addCash(pay, 'Citation duty pay'); } catch (e) { }
      toast('Citation issued to ' + who + ': ' + money(fine) + (pay ? ' (duty pay +' + money(pay) + ')' : ''), 'ok', 3500);
      onDone && onDone();
    }, true));
    row.appendChild(btn('Verbal warning', function () {
      addRecord({ type: 'Warning', name: who, offenses: Object.keys(chosen).map(function (k) { return chosen[k].name; }), fine: 0, notes: notes.value || '' });
      stats.warnings++; saveAll(); toast('Warning given to ' + who, 'ok'); onDone && onDone();
    }));
    list.appendChild(row); box.appendChild(list);
  }
  function personCard(p) {
    return '<div class="kv"><span>Name</span><span><b>' + esc(p.name) + '</b></span><span>Date of birth</span><span>' + p.dob + '</span>' +
      '<span>Driver license</span><span class="' + (p.license === 'Valid' ? 'good' : 'bad') + '">' + p.license + '</span>' +
      '<span>Warrants</span><span class="' + (p.warrant ? 'bad' : 'good') + '">' + (p.warrant || 'None') + '</span>' +
      '<span>Prior arrests</span><span>' + p.priors + '</span><span>Gang affiliation</span><span>' + (p.gang ? '<span class="bad">Flagged</span>' : 'None known') + '</span></div>';
  }
  var PAGES = {
    home: function (pg) {
      var st = atStation();
      pg.appendChild(el('h3', 'Shift overview'));
      pg.appendChild(el('div', '<div class="kv"><span>Unit</span><span>' + esc(cfg.callsign) + '</span><span>Traffic stops</span><span>' + stats.stops + '</span><span>Citations</span><span>' + stats.tickets + '</span><span>Warnings</span><span>' + stats.warnings + '</span><span>Arrests booked</span><span>' + stats.arrests + '</span><span>Fines written</span><span>' + money(stats.fines) + '</span><span>Your camera fines</span><span>' + money(stats.camFines) + '</span></div>', 'card'));
      pg.appendChild(el('div', '<b>Status</b><div class="kv" style="margin-top:6px"><span>ELS</span><span>' + (elsOn() ? '<span class="bad">ACTIVE</span>' : 'Off') + '</span><span>Active stop</span><span>' + (stop ? esc(stop.info.model + ' · ' + stop.info.plate) : 'None') + '</span><span>Suspects in custody</span><span>' + suspects().length + '</span><span>Nearest station</span><span>' + (st ? '<span class="good">At ' + esc(st.name) + '</span>' : 'Not at a station') + '</span></div>', 'card'));
      var cs = el('input', null, 'rr-in'); cs.value = cfg.callsign;
      var c = el('div', '<b>Callsign</b> ', 'card'); c.appendChild(cs); c.appendChild(btn('Save', function () { cfg.callsign = cs.value.trim() || cfg.callsign; store.set('callsign', cfg.callsign); toast('Callsign: ' + cfg.callsign); }));
      pg.appendChild(c);
      pg.appendChild(el('div', '<b>Keys</b><div class="rr-muted" style="margin-top:4px">O lights/siren stage · Shift+O pattern · 1 Taser · 3 cuff/uncuff · 4 book at station · 5 traffic stop · 6 MDT · 7 radar (Shift+7 lock) · 8 tackle</div>', 'card'));
    },
    stop: function (pg) {
      pg.appendChild(el('h3', 'Traffic stop'));
      if (!stop) { pg.appendChild(el('div', 'No active stop. In your car, turn the lights on (O), get behind a car and press 5.', 'card')); return; }
      var i = stop.info;
      pg.appendChild(el('div', '<b>Vehicle</b><div class="kv" style="margin-top:6px"><span>Plate</span><span><b>' + i.plate + '</b></span><span>Model</span><span>' + esc(i.model) + '</span><span>Registered owner</span><span>' + esc(i.owner.name) + '</span>' +
        '<span>Registration</span><span class="' + (i.registration === 'Valid' ? 'good' : 'bad') + '">' + i.registration + '</span><span>Insurance</span><span class="' + (i.insurance === 'Insured' ? 'good' : 'bad') + '">' + i.insurance + '</span>' +
        '<span>Stolen</span><span class="' + (i.stolen ? 'bad' : 'good') + '">' + (i.stolen ? 'REPORTED STOLEN' : 'No') + '</span></div>', 'card'));
      var d = el('div', null, 'card');
      if (stop.checked) d.innerHTML = '<b>Driver (owner)</b><div style="margin-top:6px">' + personCard(i.owner) + '</div>';
      else { d.appendChild(el('div', '<b>Driver</b> <span class="rr-muted">ID not checked yet</span>')); d.appendChild(btn('Run driver ID', function () { stop.checked = true; if (i.owner.warrant || i.stolen) toast('⚠ Hit on the driver: ' + (i.owner.warrant || 'stolen vehicle'), 'err', 4000); render(); }, true)); }
      pg.appendChild(d);
      citationForm(pg, i.owner.name + ' (' + i.plate + ')', 'traffic', function () { stop.ticketed = true; render(); });
      var r = el('div', null, 'row'); r.appendChild(btn('Release vehicle', function () { endStop('Released'); render(); })); pg.appendChild(r);
    },
    radar: function (pg) {
      pg.appendChild(el('h3', 'Radar'));
      var c = el('div', '<div class="kv"><span>Radar</span><span>' + (radar.on ? 'On' : 'Off') + '</span><span>Target speed</span><span>' + Math.round(radar.front) + ' mph</span><span>Fastest</span><span>' + Math.round(radar.fast) + ' mph</span><span>Posted limit</span><span>' + cfg.limit + ' mph</span></div>', 'card');
      var r = el('div', null, 'row');
      r.appendChild(btn(radar.on ? 'Radar off' : 'Radar on', function () { radar.on = !radar.on; render(); }, radar.on));
      r.appendChild(btn(radar.lock ? 'Unlock' : 'Lock', function () { radar.lock = !radar.lock; render(); }, radar.lock));
      [25, 35, 45, 55, 65, 75].forEach(function (n) { r.appendChild(btn(n + ' mph', function () { cfg.limit = n; store.set('limit', n); render(); }, cfg.limit === n)); });
      c.appendChild(r); pg.appendChild(c);
      pg.appendChild(el('div', '<b>Speed cameras</b> (' + (cfg.cams ? 'on' : 'off') + ')<table style="margin-top:6px"><tr><th>Location</th><th>Limit</th></tr>' + CAMS.map(function (k) { return '<tr><td>' + esc(k.name) + '</td><td>' + k.limit + ' mph</td></tr>'; }).join('') + '</table>', 'card'));
    },
    person: function (pg) {
      pg.appendChild(el('h3', 'Person check'));
      var near = []; try { near = (A().rrPedsNear(8) || []).slice(0, 6); } catch (e) { }
      if (!near.length) { pg.appendChild(el('div', 'Nobody within 8 m. Walk up to someone and open the MDT (6).', 'card')); return; }
      near.forEach(function (q) {
        var p = person(q.id), c = el('div', personCard(p) + '<div class="rr-muted" style="margin-top:4px">' + Math.round(q.distance) + ' m away' + (q.cuffed ? ' · <b>CUFFED</b>' : '') + (q.down ? ' · on the ground' : '') + '</div>', 'card');
        var r = el('div', null, 'row');
        r.appendChild(btn(q.cuffed ? 'Uncuff' : 'Handcuff', function () { if (q.cuffed) A().rrUncuff(q.id); else A().rrCuff(q.id); render(); }, !q.cuffed));
        if (q.cuffed) r.appendChild(btn('Hold here', function () { A().rrHold(q.id, true); toast(p.name + ' stays here'); }));
        if (q.cuffed) r.appendChild(btn('Escort', function () { A().rrHold(q.id, false); toast(p.name + ' follows you'); }));
        r.appendChild(btn('Write citation', function () { pg.innerHTML = ''; pg.appendChild(el('h3', 'Citation: ' + esc(p.name))); citationForm(pg, p.name, 'civil', function () { render(); }); }));
        c.appendChild(r); pg.appendChild(c);
      });
    },
    book: function (pg) {
      pg.appendChild(el('h3', 'Booking'));
      var st = atStation(), ids = suspects();
      if (!ids.length) { pg.appendChild(el('div', 'No one in custody. Cuff a suspect (3); they follow you and ride in your car.', 'card')); return; }
      if (!st) pg.appendChild(el('div', '<span class="bad">Drive to a police station to book.</span> Stations: ' + STATIONS.map(function (s) { return esc(s.name); }).join(', '), 'card'));
      ids.forEach(function (id) {
        var p = person(id), chosen = {}, c = el('div', personCard(p), 'card');
        var picks = el('div'); picks.style.marginTop = '6px';
        if (p.warrant) { var wk = codeById('warrant'); if (wk) chosen.warrant = wk; }
        picks.appendChild(pickList(CODE.filter(function (k) { return k.type !== 'traffic' && k.type !== 'civil' || k.arrestable; }), chosen));
        c.appendChild(picks);
        var r = el('div', null, 'row');
        r.appendChild(btn('Book and place in cell', function () {
          if (!atStation()) { toast('You need to be at a police station', 'err'); return; }
          var ks = Object.keys(chosen); if (!ks.length) { toast('Pick at least one charge', 'err'); return; }
          bookOne(id, ks.map(function (k) { return chosen[k]; }), function () { render(); });
        }, true));
        r.appendChild(btn('Release', function () { A().rrUncuff(id); toast(p.name + ' released'); render(); }));
        c.appendChild(r); pg.appendChild(c);
      });
    },
    records: function (pg) {
      pg.appendChild(el('h3', 'Records'));
      if (!records.length) { pg.appendChild(el('div', 'No records yet.', 'card')); return; }
      pg.appendChild(el('div', '<table><tr><th>When</th><th>Type</th><th>Name</th><th>Details</th><th>Fine</th></tr>' + records.slice(0, 80).map(function (r) {
        return '<tr><td>' + new Date(r.t).toLocaleString() + '</td><td>' + r.type + '</td><td>' + esc(r.name) + '</td><td>' + esc((r.offenses || []).join(', ') + (r.cell ? ' · cell ' + r.cell + ', ' + r.jail + ' min' : '') + (r.notes ? ' · ' + r.notes : '')) + '</td><td>' + (r.fine ? money(r.fine) : '') + '</td></tr>';
      }).join('') + '</table>', 'card'));
      var r = el('div', null, 'row'); r.appendChild(btn('Clear records', function () { records = []; saveAll(); render(); })); pg.appendChild(r);
    },
    code: function (pg) {
      pg.appendChild(el('h3', 'Penal code'));
      var q = el('input', null, 'rr-in'); q.placeholder = 'Search ' + CODE.length + ' offenses'; q.style.width = '100%'; pg.appendChild(q);
      var tb = el('div', null, 'card'); pg.appendChild(tb);
      function drawCode() {
        var t = q.value.toLowerCase().trim(), rows = CODE.filter(function (k) { return !t || (k.name + ' ' + k.group + ' ' + k.type).toLowerCase().indexOf(t) >= 0; }), g = '';
        tb.innerHTML = '<table><tr><th>Offense</th><th>Class</th><th>Fine</th><th>Jail</th></tr>' + rows.slice(0, 400).map(function (k) {
          var head = k.group !== g ? '<tr><td colspan="4" style="padding-top:8px;color:#9cc3ff;font-weight:600">' + esc(k.group) + '</td></tr>' : ''; g = k.group;
          return head + '<tr><td>' + esc(k.name) + '</td><td>' + k.type + '</td><td>' + money(k.fine) + '</td><td>' + (k.jail ? k.jail + ' min' : '') + '</td></tr>';
        }).join('') + '</table>' + (rows.length ? '' : '<div class="rr-muted">No match</div>');
      }
      q.oninput = drawCode; drawCode();
    },
    els: function (pg) {
      pg.appendChild(el('h3', 'Emergency lighting'));
      var v = veh(), s = v && els.get(v), c = el('div', null, 'card');
      c.appendChild(el('div', 'Stage: <b>' + STAGES[s ? s.stage : 0] + '</b>' + (v ? '' : ' <span class="rr-muted">(get in a vehicle)</span>')));
      var r = el('div', null, 'row');
      STAGES.forEach(function (n, i) { r.appendChild(btn(n, function () { if (v) setStage(v, i); render(); }, (s ? s.stage : 0) === i)); });
      c.appendChild(r);
      var r2 = el('div', null, 'row');
      PATTERNS.forEach(function (p, i) { r2.appendChild(btn(p.name, function () { pattern = i; store.set('pattern', i); if (s) s.pattern = i; render(); }, pattern === i)); });
      c.appendChild(el('div', 'Flash pattern (light bar on non-police cars)')); c.appendChild(r2);
      pg.appendChild(c);
    }
  };
  function bookOne(id, charges, done) {
    var p = person(id), jail = Math.min(360, charges.reduce(function (a, k) { return a + (k.jail || 0); }, 0)), fine = charges.reduce(function (a, k) { return a + k.fine; }, 0);
    var f = document.createElement('div');
    f.style.cssText = 'position:fixed;inset:0;z-index:9700;background:#000;opacity:0;transition:opacity .8s;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#fff;font:600 18px "Segoe UI",Arial;letter-spacing:.12em';
    document.body.appendChild(f); requestAnimationFrame(function () { f.style.opacity = '1'; });
    var cell = cellNo; cellNo = cellNo % 12 + 1; store.set('cell', cellNo);
    var steps = ['BOOKING ' + p.name.toUpperCase(), 'MUGSHOT · FINGERPRINTS', 'PROPERTY LOGGED', 'PLACED IN CELL ' + cell];
    var i = 0;
    var iv = setInterval(function () {
      f.textContent = steps[i++];
      if (i > steps.length) {
        clearInterval(iv);
        try { A().rrBook(id); } catch (e) { }
        stats.arrests++; stats.fines += fine;
        addRecord({ type: 'Arrest', name: p.name, offenses: charges.map(function (k) { return k.name; }), fine: fine, jail: jail, cell: cell });
        var pay = 150 + Math.round(jail * 6); try { R().addCash(pay, 'Arrest booking pay'); } catch (e) { }
        f.style.opacity = '0'; setTimeout(function () { f.remove(); }, 900);
        toast(p.name + ' booked into cell ' + cell + ' for ' + jail + ' min. Duty pay +' + money(pay), 'ok', 4500);
        done && done();
      }
    }, 900);
  }

  // ---------------------------------------------------------------- station prompt
  var pr = null, lastPr = 0;
  function promptFrame(now) {
    if (now - lastPr < 300) return; lastPr = now;
    if (!pr) { pr = document.createElement('div'); pr.style.cssText = 'position:fixed;left:50%;bottom:185px;transform:translateX(-50%);z-index:9400;background:rgba(10,30,70,.85);color:#fff;padding:7px 14px;border-radius:4px;font:14px "Segoe UI",Arial;pointer-events:none;display:none'; document.body.appendChild(pr); }
    var st = !busy() && atStation(), n = st ? suspects().length : 0;
    pr.style.display = st && n ? 'block' : 'none';
    if (st && n) pr.textContent = st.name + ': press 4 to book ' + n + ' suspect' + (n > 1 ? 's' : '');
  }
  function bookKey() {
    var st = atStation();
    if (!suspects().length) { toast('No suspects in custody', 'err'); return; }
    if (!st) { toast('Take your suspects to a police station to book them', 'err'); return; }
    openMDT('book');
  }

  // ---------------------------------------------------------------- keys + tick
  window.addEventListener('keydown', function (e) {
    if (e.repeat || typing(e) || e.ctrlKey || e.altKey || e.metaKey) return;
    var c = e.code, mdtOpen = !!root;
    if (c === 'Digit6' && mdtOpen) { e.preventDefault(); closeMDT(); return; }
    if (busy() || !W()) return;
    var map = { KeyO: e.shiftKey ? cyclePattern : cycleStage, Digit3: cuffNearest, Digit4: bookKey, Digit5: startStop, Digit6: function () { openMDT(); }, Digit7: function () { if (e.shiftKey) { radar.lock = !radar.lock; toast('Radar ' + (radar.lock ? 'locked' : 'unlocked'), 'ok', 1000); } else { radar.on = !radar.on; toast('Radar ' + (radar.on ? 'on' : 'off'), 'ok', 1000); } }, Digit8: tackle };
    var fn = map[c]; if (!fn) return;
    e.preventDefault(); try { fn(); } catch (er) { console.warn('[RRPolice]', er); }
  }, true);

  function frame(now) {
    now = now || performance.now();
    try { elsFrame(now); } catch (e) { }
    try { camFrame(now); } catch (e) { }
    try { radarFrame(); } catch (e) { }
    try { stopFrame(now); } catch (e) { }
    try { promptFrame(now); } catch (e) { }
  }
  function hook() { var prev = window.__WG_tick; window.__WG_tick = function (a, b) { prev && prev(a, b); frame(a); }; }
  if (window.__WG) hook(); else window.addEventListener('webgta:ready', hook, { once: true });

  window.RRPolice = {
    version: '1.0', elsOn: elsOn, setStage: function (n) { return setStage(veh(), n); }, stage: function () { var v = veh(), s = v && els.get(v); return s ? s.stage : 0; },
    openMDT: openMDT, closeMDT: closeMDT, tase: tase, cuff: cuffNearest, tackle: tackle, trafficStop: startStop, endStop: endStop,
    radar: radar, cams: CAMS, stations: STATIONS, records: function () { return records; }, stats: function () { return stats; }, code: CODE
  };

  // ---------------------------------------------------------------- terminal
  var cmds = [
    [['police', 'cop'], 'police', 'Police pack keys and status', function () {
      var T = window.RRTerminal;
      T.print('O lights/siren stage · Shift+O pattern · 1 Taser · 3 cuff · 4 book · 5 traffic stop · 6 MDT/laptop · 7 radar · 8 tackle', 'c');
      T.print('Stops ' + stats.stops + ' · citations ' + stats.tickets + ' · arrests ' + stats.arrests + ' · in custody ' + suspects().length, 'm');
    }],
    ['els', 'els [0-3]', 'Set the ELS stage of your vehicle', function (a) { var v = veh(); if (!v) { window.RRTerminal.print('Not in a vehicle', 'm'); return; } var n = setStage(v, a[0] != null ? +a[0] : elsState(v).stage + 1); window.RRTerminal.print('ELS: ' + STAGES[n], 'c'); }],
    ['radar', 'radar', 'Toggle the vehicle radar', function () { radar.on = !radar.on; window.RRTerminal.print('Radar ' + (radar.on ? 'on' : 'off'), 'c'); }],
    [['mdt', 'laptop'], 'mdt', 'Open the police MDT / vehicle laptop', function () { window.RRTerminal.close && window.RRTerminal.close(); setTimeout(function () { openMDT(); }, 50); }],
    ['speedcams', 'speedcams [on|off]', 'Fixed speed cameras on or off', function (a) { cfg.cams = a[0] ? a[0] === 'on' : !cfg.cams; store.set('cams', cfg.cams); window.RRTerminal.print('Speed cameras ' + (cfg.cams ? 'on' : 'off'), 'c'); }],
    ['speedcam', 'speedcam add [limit]', 'Add a speed camera where you stand', function (a) {
      var p = mapPos(); if (!p || a[0] !== 'add') { window.RRTerminal.print('Usage: speedcam add [limit mph]', 'm'); return; }
      var c = { name: 'Custom camera ' + (store.get('customCams', []).length + 1), x: Math.round(p.x), y: Math.round(p.y), limit: +a[1] || 40 };
      var list = store.get('customCams', []); list.push(c); store.set('customCams', list); CAMS.push(c);
      window.RRTerminal.print('Added ' + c.name + ' at ' + c.x + ', ' + c.y + ' (' + c.limit + ' mph)', 'c');
    }],
    ['speedlimit', 'speedlimit [mph]', 'Posted limit used by the radar', function (a) { if (+a[0]) { cfg.limit = +a[0]; store.set('limit', cfg.limit); } window.RRTerminal.print('Radar limit ' + cfg.limit + ' mph', 'c'); }],
    ['book', 'book', 'Book cuffed suspects (dev: anywhere)', function () {
      var ids = suspects(); if (!ids.length) { window.RRTerminal.print('No suspects in custody', 'm'); return; }
      ids.forEach(function (id) { bookOne(id, [codeById('drugs') || CODE[0]]); }); window.RRTerminal.print('Booking ' + ids.length + ' suspect(s)', 'c');
    }, true]
  ];
  (function term(n) { var TT = window.RRTerminal; if (!TT || !TT.cmd) { if (n < 60) setTimeout(function () { term(n + 1); }, 1000); return; } cmds.forEach(function (c) { TT.cmd(Array.isArray(c[0]) ? c[0].join(' ') : c[0], c[1], c[2], c[3], c[4]); }); })(0);
})();
