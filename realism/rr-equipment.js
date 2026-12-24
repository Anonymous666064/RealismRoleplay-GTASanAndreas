/* Realism Roleplay · Equipment & UI framework (v27)
   Implements "Weapon System Fixes & Complete UI Redesign v1.0" as a browser add-on on top of the
   prebuilt game (assets/game.js) and the existing add-ons (rr-weapons, rr-taser, rr-inventory, rr-ui-core).

   Rules it follows (spec §18):
   - Gameplay owns the truth. The UI only displays and REQUESTS. Nothing shows success until the game confirms.
   - The weapon registry (built from __WG_API.rrWeapons() + overrides) is the single source of truth for items.
   - The taser is a dedicated NON-LETHAL item with its own temporary-state / recovery flow (never damage).
   - Widgets never poll the game: one gameplay watcher publishes events (§13), widgets subscribe.

   Public API: window.RREquip  (see docs/Equipment_UI_README.md)
   Terminal:   equip [status|list|select <id>|holster|restore|flashlight|bind <action> <KeyCode>|settings|reset-ui]
*/
(function () {
  'use strict';
  if (window.RREquip) return;
  var VERSION = '27';
  var SAVE_KEY = 'rr_equipment_v1', PREF_KEY = 'rr_ui_prefs_v1', BIND_KEY = 'rr_input_bind_v1', SAVE_VER = 1;

  // ------------------------------------------------------------------ helpers
  function A() { return window.__WG_API || {}; }
  function W() { return window.__WG; }
  function UI() { return window.RRUI; }
  function now() { return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now(); }
  function started() { try { var a = A(); return a.isStarted ? !!a.isStarted() : !!a.selectWeapon; } catch (e) { return false; } }
  function inCar() { try { var a = A(); if (a.inCar) return !!a.inCar(); var w = W(); return !!(w && w.inVehicle); } catch (e) { return false; } }
  function menuOpen() { try { return !!(window.__WG_uiAnyOpen && window.__WG_uiAnyOpen()) || !!(W() && W().menuOpen) || !!(UI() && UI().top && UI().top()); } catch (e) { return false; } }
  function T3() { return window.THREE || (W() && W().THREE) || null; }
  function load(k, d) { try { var s = localStorage.getItem(k); return s ? JSON.parse(s) : d; } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function isText(t) { return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable); }
  function log() { try { console.info.apply(console, ['[RREquip]'].concat([].slice.call(arguments))); } catch (e) { } }

  // ------------------------------------------------------------------ §13 event bus
  var EVENTS = ['EQUIPMENT_CHANGED', 'INVENTORY_UPDATED', 'PLAYER_STATUS_CHANGED', 'PLAYER_MONEY_CHANGED',
    'VEHICLE_ENTERED', 'VEHICLE_EXITED', 'VEHICLE_STATUS_CHANGED', 'VEHICLE_LIGHTS_CHANGED', 'OBJECTIVE_CHANGED',
    'NOTIFICATION_CREATED', 'UI_SCALE_CHANGED', 'INPUT_DEVICE_CHANGED',
    // extra (non-spec) events used internally
    'EQUIPMENT_REQUEST_REJECTED', 'NONLETHAL_STATE_CHANGED', 'UI_PREFS_CHANGED'];
  var subs = {}, history = [];
  function on(n, f) { if (typeof f !== 'function') return function () { }; (subs[n] = subs[n] || []).push(f); return function () { off(n, f); }; }
  function off(n, f) { var l = subs[n]; if (!l) return; var i = l.indexOf(f); if (i >= 0) l.splice(i, 1); }
  function emit(n, d) {
    history.push({ e: n, t: Date.now() }); if (history.length > 60) history.shift();
    (subs[n] || []).slice().forEach(function (f) { try { f(d); } catch (e) { console.warn('[RREquip] listener', n, e); } });
    (subs['*'] || []).slice().forEach(function (f) { try { f(n, d); } catch (e) { } });
    try { if (UI() && UI().emit) UI().emit('equip:' + n, d); } catch (e) { }
  }

  // ------------------------------------------------------------------ weapon registry (source of truth)
  var TASER_ID = (window.RRTaser && window.RRTaser.id) || 301;
  var OVERRIDES = {};                // id -> partial def, from custom/weapon_registry.json or RREquip.registry.define()
  OVERRIDES[TASER_ID] = { item_id: TASER_ID, display_name: 'Taser X26P', category: 'non_lethal', gameplay_class: 'NON_LETHAL',
    role_availability: ['police', 'sheriff', 'cop', 'officer', 'trooper', 'deputy'], default_for_roles: ['police', 'sheriff'],
    visual: { laser: 'red', flashlight: 'white' }, lethal: false };
  // ids renamed/removed across versions -> replacement (null = removed, drop it with a note)
  var MIGRATIONS = { 'taser': TASER_ID, 'rr_taser': TASER_ID, 'x26': TASER_ID, '9001': TASER_ID };
  var CAT_BY_SLOT = { 0: 'unarmed', 1: 'melee', 2: 'handgun', 3: 'shotgun', 4: 'smg', 5: 'rifle', 6: 'rifle', 7: 'heavy', 8: 'thrown', 9: 'tool', 10: 'tool', 11: 'tool', 12: 'tool' };
  function guessCategory(w) {
    var n = String(w.name || w.display_name || '').toLowerCase();
    if (w.slot != null && CAT_BY_SLOT[w.slot]) return CAT_BY_SLOT[w.slot];
    if (/taser|stun/.test(n)) return 'non_lethal';
    if (/knife|bat|club|katana|shovel|cue|chainsaw|dildo|cane|nightstick|baton/.test(n)) return 'melee';
    if (/pistol|deagle|eagle|colt|9mm|revolver/.test(n)) return 'handgun';
    if (/shotgun|sawn|spas|combat sg/.test(n)) return 'shotgun';
    if (/uzi|mp5|tec|smg/.test(n)) return 'smg';
    if (/ak|m4|rifle|sniper/.test(n)) return 'rifle';
    if (/rpg|rocket|flame|minigun/.test(n)) return 'heavy';
    if (/grenade|molotov|tear|satchel/.test(n)) return 'thrown';
    return 'other';
  }
  function rawWeapons() {
    var a = A(), out = {}, list = null;
    try { list = a.rrWeapons ? a.rrWeapons() : null; } catch (e) { }
    if (list && !Array.isArray(list) && typeof list === 'object') list = Object.keys(list).map(function (k) { var v = list[k]; if (v && v.id == null) v.id = +k; return v; });
    (list || []).forEach(function (w) { if (w && w.id != null) out[w.id] = w; });
    return out;
  }
  var regCache = null, regAt = 0;
  function registry(force) {
    if (!force && regCache && now() - regAt < 2000) return regCache;
    var raw = rawWeapons(), r = {};
    Object.keys(raw).forEach(function (k) {
      var w = raw[k], id = isNaN(+k) ? k : +k;
      r[id] = { item_id: id, display_name: w.name || w.display_name || ('Weapon ' + id), category: guessCategory(w),
        gameplay_class: (w.damage === 0 ? 'NON_LETHAL' : 'LETHAL'), slot: w.slot, role_availability: null, lethal: w.damage !== 0,
        ammo: w.ammo || w.clip || null, source: 'game' };
    });
    Object.keys(OVERRIDES).forEach(function (k) {
      var id = isNaN(+k) ? k : +k; if (!r[id] && !OVERRIDES[k].allow_unregistered && id !== TASER_ID) return;
      r[id] = Object.assign({}, r[id] || { item_id: id, source: 'override' }, OVERRIDES[k]);
    });
    if (!r[0]) r[0] = { item_id: 0, display_name: 'Unarmed', category: 'unarmed', gameplay_class: 'NONE', lethal: false, source: 'builtin' };
    regCache = r; regAt = now(); return r;
  }
  function def(id) { return registry()[id] || null; }
  function loadRegistryFile() {
    try {
      if (typeof fetch !== 'function') return;
      fetch('custom/weapon_registry.json', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
        if (!j) return; (j.items || []).forEach(function (it) { if (it && it.item_id != null) OVERRIDES[it.item_id] = Object.assign({}, OVERRIDES[it.item_id] || {}, it); });
        if (j.migrations) Object.keys(j.migrations).forEach(function (k) { MIGRATIONS[k] = j.migrations[k]; });
        regCache = null; log('registry overrides loaded', (j.items || []).length);
      }).catch(function () { });
    } catch (e) { }
  }

  // ------------------------------------------------------------------ role (who is police)
  function role() {
    var j = '';
    try { var p = window.RRPhone; j = (p && (p.job && (typeof p.job === 'function' ? p.job() : p.job))) || ''; } catch (e) { }
    try { if (!j && UI() && UI().activeCharacter) { var c = typeof UI().activeCharacter === 'function' ? UI().activeCharacter() : UI().activeCharacter; j = (c && c.job) || ''; } } catch (e) { }
    try { if (!j && window.RRRP && window.RRRP.data) j = window.RRRP.data.job || ''; } catch (e) { }
    if (j && typeof j === 'object') j = j.id || j.name || '';
    return String(j || '').toLowerCase();
  }
  function roleAllowed(d) {
    if (!d || !d.role_availability || !d.role_availability.length) return true;
    if (d.item_id === TASER_ID && window.RRTaser && window.RRTaser.allowed) { try { if (window.RRTaser.allowed()) return true; } catch (e) { } }
    var r = role(); return d.role_availability.some(function (x) { return r.indexOf(x) >= 0; });
  }

  // ------------------------------------------------------------------ gameplay reads
  function owned() {
    var list = []; try { list = (A().rrOwnedWeapons && A().rrOwnedWeapons()) || []; } catch (e) { }
    var m = {}; list.forEach(function (o) { if (o && o.id != null) m[o.id] = { id: o.id, clip: o.clip | 0, reserve: o.reserve | 0 }; });
    m[0] = m[0] || { id: 0, clip: 0, reserve: 0 };
    return m;
  }
  function selectedId() { try { var s = A().selectedWeapon && A().selectedWeapon(); if (s && typeof s === 'object') s = s.id; return s == null ? 0 : s; } catch (e) { return 0; } }

  // ------------------------------------------------------------------ equipment manager
  var eq = { selected: null, prevSelected: 0, footSelected: null, carSnapshot: null, owned: {}, sig: '', pending: null, lastReq: { id: null, t: 0 }, rejected: 0, migrations: [], restoredSave: false };
  var BLOCKERS = [];                 // fn(id) -> reason string | null; other add-ons can add rules
  function blockedReason(id, opt) {
    if (!started()) return 'not_started';
    var d = def(id); if (!d) return 'unknown_item';
    if (!eq.owned[id] && id !== 0) return 'not_owned';
    if (!roleAllowed(d)) return 'role_not_allowed';
    if (!(opt && opt.allowInMenu) && menuOpen()) return 'menu_open';
    if (inCar() && d.category !== 'unarmed' && !(opt && opt.allowInCar)) return 'in_vehicle';
    try { var a = A(); if (a.rrPlayerCuffed && a.rrPlayerCuffed()) return 'restrained'; if (a.health && a.health() <= 0) return 'dead'; } catch (e) { }
    for (var i = 0; i < BLOCKERS.length; i++) { try { var r = BLOCKERS[i](id); if (r) return r; } catch (e) { } }
    return null;
  }
  var REASON_TEXT = { not_started: 'Start the game first', unknown_item: 'That item does not exist', not_owned: 'You don\'t own that item',
    role_not_allowed: 'Only on-duty police can use that', menu_open: 'Close the menu first', in_vehicle: 'You can\'t switch that while in a vehicle',
    restrained: 'You are restrained', dead: 'You are down', duplicate: 'Already switching', pending: 'Already switching', not_confirmed: 'The game did not confirm the switch' };
  function reasonText(r) { return REASON_TEXT[r] || ('Not available (' + r + ')'); }

  // request -> validate -> weapon system equips -> watcher confirms -> EQUIPMENT_CHANGED
  function requestEquip(id, opt) {
    opt = opt || {}; id = (id == null) ? 0 : (isNaN(+id) ? id : +id);
    var t = now();
    if (eq.lastReq.id === id && t - eq.lastReq.t < 150) return { ok: false, reason: 'duplicate' };   // de-dupe double input
    eq.lastReq = { id: id, t: t };
    eq.owned = owned();
    if (selectedId() === id) return { ok: true, already: true, id: id };
    var why = blockedReason(id, opt);
    if (why) { eq.rejected++; emit('EQUIPMENT_REQUEST_REJECTED', { id: id, reason: why, text: reasonText(why) }); if (!opt.silent) notify(reasonText(why), { kind: 'warn', key: 'eqrej:' + why }); return { ok: false, reason: why }; }
    try { A().selectWeapon(id); } catch (e) { return { ok: false, reason: 'not_confirmed' }; }
    eq.pending = { id: id, t: t, src: opt.source || 'request' };
    // confirmation happens in the watcher; resolve immediately if the game already switched
    if (selectedId() === id) { watch(); return { ok: true, id: id }; }
    return { ok: true, pending: true, id: id };
  }
  function holster() { return requestEquip(0, { source: 'holster', silent: true }); }
  function restorePrevious() {
    var p = eq.prevSelected; eq.owned = owned();
    if (p == null || (!eq.owned[p] && p !== 0)) return { ok: false, reason: 'not_owned' };
    return requestEquip(p, { source: 'restore' });
  }

  // one gameplay watcher; everything else subscribes to events
  var stat = { hp: null, armor: null, money: null, car: null, wanted: null };
  function invSig(m) { return Object.keys(m).sort().map(function (k) { return k + ':' + m[k].clip + '/' + m[k].reserve; }).join('|'); }
  function watch() {
    if (!started()) return;
    var m = owned(), sig = invSig(m), sel = selectedId();
    if (sig !== eq.sig) {
      var before = eq.owned || {}, added = [], removed = [];
      Object.keys(m).forEach(function (k) { if (!before[k]) added.push(+k); });
      Object.keys(before).forEach(function (k) { if (!m[k]) removed.push(+k); });
      eq.owned = m; eq.sig = sig;
      emit('INVENTORY_UPDATED', { owned: clone(m), added: added, removed: removed, source: 'weapons' });
      persistSoon();
    }
    if (sel !== eq.selected) {
      var prev = eq.selected; if (prev != null) eq.prevSelected = prev;
      eq.selected = sel;
      var src = (eq.pending && eq.pending.id === sel) ? eq.pending.src : 'game'; eq.pending = null;
      if (!inCar()) eq.footSelected = sel;
      emit('EQUIPMENT_CHANGED', { id: sel, previous: prev, def: def(sel), state: m[sel] || null, source: src });
      persistSoon();
    } else if (eq.pending && now() - eq.pending.t > 1200) {
      var p = eq.pending; eq.pending = null;
      emit('EQUIPMENT_REQUEST_REJECTED', { id: p.id, reason: 'not_confirmed', text: reasonText('not_confirmed') });
    }
    // vehicle
    var c = inCar();
    if (c !== stat.car) {
      var was = stat.car; stat.car = c;
      if (was !== null) {
        if (c) { eq.carSnapshot = eq.footSelected; emit('VEHICLE_ENTERED', { selectedBefore: eq.carSnapshot }); }
        else {
          emit('VEHICLE_EXITED', {});
          // restore the on-foot selection the vehicle took away (only if still owned and still allowed)
          var want = eq.carSnapshot; eq.carSnapshot = null;
          if (want != null && want !== 0 && selectedId() !== want) setTimeout(function () { eq.owned = owned(); if (eq.owned[want] && !blockedReason(want)) requestEquip(want, { source: 'restore', silent: true }); }, 350);
        }
      }
    }
    // player status / money
    var a = A(), hp = null, ar = null, mo = null, wl = null;
    try { hp = a.health ? Math.round(a.health()) : null; } catch (e) { }
    try { ar = a.armor ? Math.round(a.armor()) : null; } catch (e) { }
    try { wl = a.wanted ? a.wanted() : null; } catch (e) { }
    try { mo = a.money ? Math.floor(a.money()) : null; } catch (e) { }
    if (hp !== stat.hp || ar !== stat.armor || wl !== stat.wanted) { stat.hp = hp; stat.armor = ar; stat.wanted = wl; emit('PLAYER_STATUS_CHANGED', { health: hp, armor: ar, wanted: wl }); }
    if (mo !== stat.money) { var pm = stat.money; stat.money = mo; if (mo != null) emit('PLAYER_MONEY_CHANGED', { money: mo, previous: pm, delta: pm == null ? 0 : mo - pm }); }
  }

  // ------------------------------------------------------------------ §14 save / load with ID validation + migration
  var persistT = 0;
  function persistSoon() { if (persistT) return; persistT = setTimeout(function () { persistT = 0; persist(); }, 400); }
  function persist() {
    var s = load(SAVE_KEY, {}) || {};
    var o = eq.owned || {};
    var data = { version: SAVE_VER, saved_at: Date.now(),
      owned_item_ids: Object.keys(o).map(function (k) { return isNaN(+k) ? k : +k; }).filter(function (k) { return k !== 0; }),
      selected_item_id: inCar() ? (eq.footSelected == null ? 0 : eq.footSelected) : (eq.selected == null ? 0 : eq.selected),
      equipment_slot_assignments: s.equipment_slot_assignments || {},
      // only persistent item states; temporary effects (stun, cooldowns, active laser) are never saved
      item_states: { flashlight_on: !!fl.on } };
    save(SAVE_KEY, data); return data;
  }
  function validateSave(data, reg) {
    var notes = [], out = { owned: [], selected: 0 };
    if (!data || typeof data !== 'object') return { owned: [], selected: 0, notes: ['no save'] };
    (Array.isArray(data.owned_item_ids) ? data.owned_item_ids : []).forEach(function (id) {
      var key = String(id), mapped = id;
      if (Object.prototype.hasOwnProperty.call(MIGRATIONS, key)) { mapped = MIGRATIONS[key]; notes.push('migrated ' + key + ' -> ' + mapped); }
      if (mapped == null) { notes.push('removed item dropped: ' + key); return; }
      if (!reg[mapped]) { notes.push('unknown item ignored: ' + key); return; }
      if (out.owned.indexOf(mapped) < 0) out.owned.push(mapped);
    });
    var s = data.selected_item_id; if (s != null && Object.prototype.hasOwnProperty.call(MIGRATIONS, String(s))) s = MIGRATIONS[String(s)];
    out.selected = (s != null && reg[s]) ? s : 0; if (s != null && !reg[s]) notes.push('selected item invalid, reset to unarmed');
    out.notes = notes; out.flashlight_on = !!(data.item_states && data.item_states.flashlight_on);
    return out;
  }
  function restoreSave() {
    if (eq.restoredSave || !started()) return; eq.restoredSave = true;
    var v = validateSave(load(SAVE_KEY, null), registry(true)); eq.migrations = v.notes || [];
    if (v.notes && v.notes.length) log('save checks:', v.notes.join('; '));
    fl.on = !!v.flashlight_on;
    // ownership itself is restored by the game / rr-weapons; we only restore the selection if it is still valid
    eq.owned = owned();
    if (v.selected && eq.owned[v.selected] && selectedId() !== v.selected && !blockedReason(v.selected, { allowInMenu: true })) requestEquip(v.selected, { source: 'load', silent: true, allowInMenu: true });
  }

  // ------------------------------------------------------------------ §4 non-lethal temporary state machine
  // unaffected -> incapacitated -> recovering -> recovered (immune for a while) -> unaffected. Never deals damage.
  var NL = { recoverMs: 2500, immuneMs: 3000, maxStunMs: 8000 }, nlState = {};
  function nlSet(id, phase, extra) { var s = nlState[id] = Object.assign(nlState[id] || {}, { phase: phase, at: Date.now() }, extra || {}); emit('NONLETHAL_STATE_CHANGED', { id: id, phase: phase, until: s.until || null }); }
  function nlApply(id, ms, opt) {
    ms = Math.max(500, Math.min(NL.maxStunMs, +ms || 5000));
    var s = nlState[id], t = Date.now();
    if (s && s.phase === 'incapacitated' && t < s.until) return { ok: false, reason: 'already_incapacitated' };   // no stacking
    if (s && s.phase === 'recovered' && t < s.immuneUntil) return { ok: false, reason: 'immune' };
    try { var a = A(); if (a.rrTase) a.rrTase(id, ms); } catch (e) { return { ok: false, reason: 'game_refused' }; }
    nlSet(id, 'incapacitated', { until: t + ms, source: (opt && opt.source) || 'taser' });
    setTimeout(function () { nlSet(id, 'recovering', { until: Date.now() + NL.recoverMs }); }, ms);
    setTimeout(function () { nlSet(id, 'recovered', { immuneUntil: Date.now() + NL.immuneMs }); }, ms + NL.recoverMs);
    setTimeout(function () { var q = nlState[id]; if (q && q.phase === 'recovered' && Date.now() >= q.immuneUntil) delete nlState[id]; }, ms + NL.recoverMs + NL.immuneMs + 50);
    return { ok: true, until: t + ms };
  }

  // ------------------------------------------------------------------ white flashlight (taser visual)
  var fl = { on: true, light: null, target: null, cone: null, spot: null, built: false };
  function flQuality() { var q = prefs.flashlight_quality; if (q === 'auto') { try { var e = window.RREngine; var lvl = e && e.quality && (typeof e.quality === 'function' ? e.quality() : e.quality); if (lvl != null && +lvl <= 1) return 'low'; } catch (x) { } return 'high'; } return q; }
  function flBuild() {
    var THREE = T3(), sc = null; try { sc = A().scene && A().scene(); } catch (e) { } if (!THREE || !sc) return false;
    fl.light = new THREE.SpotLight(0xffffff, 2.2, 26, Math.PI / 11, 0.45, 1.4); fl.light.castShadow = false;
    fl.target = new THREE.Object3D(); fl.light.target = fl.target; sc.add(fl.light); sc.add(fl.target);
    // visible beam + floor spot: works even where the renderer's materials ignore scene lights
    var cg = new THREE.ConeGeometry(1, 1, 18, 1, true); cg.translate(0, -0.5, 0); cg.rotateX(-Math.PI / 2);
    fl.cone = new THREE.Mesh(cg, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.07, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    fl.cone.frustumCulled = false; fl.cone.renderOrder = 997;
    fl.spot = new THREE.Mesh(new THREE.CircleGeometry(1, 20), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending }));
    fl.spot.frustumCulled = false; fl.spot.renderOrder = 998;
    sc.add(fl.cone); sc.add(fl.spot); fl.built = true; return true;
  }
  function flHide() { if (!fl.built) return; fl.light.visible = fl.cone.visible = fl.spot.visible = false; }
  function flFrame() {
    var tz = window.RRTaser;
    var want = fl.on && prefs.flashlight_enabled && started() && !inCar() && !menuOpen() && eq.selected === TASER_ID && tz && tz.aim;
    if (!want) return flHide();
    if (!fl.built && !flBuild()) return;
    var tr = tz.aim(22), from = (tz.muzzle && tz.muzzle()) || null; if (!tr || !from) return flHide();
    var q = flQuality(), THREE = T3();
    fl.light.visible = q !== 'off'; fl.light.intensity = prefs.flashlight_brightness * 2.6; fl.light.distance = 26;
    fl.light.position.copy(from); fl.target.position.copy(tr.point); fl.target.updateMatrixWorld && fl.target.updateMatrixWorld();
    var d = from.distanceTo(tr.point), r = Math.max(0.15, Math.tan(Math.PI / 11) * d);
    fl.cone.visible = q === 'high' && !prefs.reduced_motion ? true : q === 'high';
    fl.cone.position.copy(from); fl.cone.lookAt(tr.point); fl.cone.scale.set(r, r, d);
    fl.cone.material.opacity = 0.035 + 0.05 * prefs.flashlight_brightness;
    fl.spot.visible = true; fl.spot.position.copy(tr.point).addScaledVector(tr.dir, -0.04);
    fl.spot.lookAt(new THREE.Vector3().copy(tr.point).sub(tr.dir)); fl.spot.scale.set(r, r, 1);
    fl.spot.material.opacity = Math.max(0.06, 0.32 * prefs.flashlight_brightness * Math.min(1, 8 / Math.max(1, d)));
  }
  function toggleFlashlight(force) {
    if (eq.selected !== TASER_ID) { notify('Flashlight is on the taser: draw it first', { kind: 'info', key: 'fl-need' }); return false; }
    fl.on = force == null ? !fl.on : !!force; persistSoon();
    emit('EQUIPMENT_CHANGED', { id: eq.selected, previous: eq.selected, def: def(eq.selected), state: (eq.owned || {})[eq.selected] || null, source: 'flashlight', flashlight: fl.on });
    return fl.on;
  }

  // ------------------------------------------------------------------ UI preferences + theme tokens (§11, §14)
  var PREF_DEFAULTS = { hud_enabled: true, hud_scale: 1, ui_scale: 1, minimap_enabled: true, selected_accent_theme: 'amber',
    reduced_motion: false, high_contrast: false, text_size: 'normal', colorblind_safe: false, notifications_enabled: true,
    equipment_indicator: false, flashlight_enabled: true, flashlight_brightness: 0.8, flashlight_quality: 'auto', show_input_hints: true };
  var prefs = Object.assign({}, PREF_DEFAULTS, load(PREF_KEY, {}) || {});
  // v33: the bottom-right weapon box duplicated the game's own weapon + ammo HUD, so it is off by default (Settings > Equipment indicator turns it back on)
  if (!prefs.ui_v33) { prefs.equipment_indicator = false; prefs.ui_v33 = true; save(PREF_KEY, prefs); }
  var ACCENTS = { amber: '#ffb02e', blue: '#3fa9ff', green: '#3ad17a', red: '#ff4d5e', purple: '#a77bff', white: '#e9eef5' };
  function applyPrefs() {
    var root = document.documentElement; if (!root || !root.style || !root.style.setProperty) return;
    var acc = ACCENTS[prefs.selected_accent_theme] || ACCENTS.amber;
    var vars = { '--rr-accent': acc, '--rr-ui-scale': prefs.ui_scale, '--rr-hud-scale': prefs.hud_scale,
      '--rr-bg': prefs.high_contrast ? 'rgba(0,0,0,.97)' : 'rgba(12,14,18,.88)', '--rr-fg': '#fff', '--rr-muted': prefs.high_contrast ? '#e6e6e6' : '#a9b1bc',
      '--rr-border': prefs.high_contrast ? '#fff' : 'rgba(255,255,255,.12)', '--rr-ok': prefs.colorblind_safe ? '#3fa9ff' : '#3ad17a',
      '--rr-warn': prefs.colorblind_safe ? '#ffb02e' : '#ffb02e', '--rr-err': prefs.colorblind_safe ? '#ff7f0e' : '#ff4d5e',
      '--rr-nonlethal': '#ff2a2a', '--rr-radius': '10px', '--rr-font': { small: '13px', normal: '14px', large: '16px', xlarge: '18px' }[prefs.text_size] || '14px',
      '--rr-touch-min': inputMode === 'touch' ? '48px' : '32px', '--rr-dur': prefs.reduced_motion ? '0ms' : '180ms' };
    Object.keys(vars).forEach(function (k) { root.style.setProperty(k, String(vars[k])); });
    if (root.classList) { root.classList.toggle('rr-reduced-motion', !!prefs.reduced_motion); root.classList.toggle('rr-high-contrast', !!prefs.high_contrast); }
  }
  function setPref(k, v) {
    if (!(k in PREF_DEFAULTS)) return false;
    var d = PREF_DEFAULTS[k];
    if (typeof d === 'number') { v = +v; if (isNaN(v)) return false; if (/scale/.test(k)) v = Math.max(0.6, Math.min(1.6, v)); if (k === 'flashlight_brightness') v = Math.max(0, Math.min(1, v)); }
    else if (typeof d === 'boolean') v = (v === true || v === 'true' || v === 'on' || v === 1 || v === '1');
    var old = prefs[k]; prefs[k] = v; save(PREF_KEY, prefs); applyPrefs();
    if (/scale/.test(k) && old !== v) emit('UI_SCALE_CHANGED', { key: k, value: v, hud_scale: prefs.hud_scale, ui_scale: prefs.ui_scale });
    emit('UI_PREFS_CHANGED', { key: k, value: v }); renderIndicator(); return true;
  }

  // ------------------------------------------------------------------ input: device detection, mapping, focus rules (§11, §3.3)
  var inputMode = 'kbm';
  function setMode(m) { if (m === inputMode) return; var p = inputMode; inputMode = m; if (document.documentElement && document.documentElement.classList) { ['kbm', 'controller', 'touch'].forEach(function (x) { document.documentElement.classList.toggle('rr-input-' + x, x === m); }); } applyPrefs(); emit('INPUT_DEVICE_CHANGED', { mode: m, previous: p }); renderIndicator(); }
  var DEFAULT_BINDS = { flashlight_toggle: { kbm: 'KeyL', pad: 12, label: 'Flashlight' }, holster_toggle: { kbm: 'KeyH', pad: null, label: 'Holster / restore' } };
  var binds = (function () { var b = clone(DEFAULT_BINDS), s = load(BIND_KEY, {}) || {}; Object.keys(s).forEach(function (k) { if (b[k]) Object.assign(b[k], s[k]); }); return b; })();
  function bind(action, code) {
    if (!binds[action] || !/^(Key[A-Z]|Digit\d|F\d{1,2}|Numpad\d)$/.test(String(code))) return { ok: false, reason: 'invalid' };
    var RESERVED = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyE', 'KeyQ', 'KeyI', 'KeyO', 'KeyU', 'KeyT', 'KeyM', 'KeyP', 'KeyR', 'KeyC'];
    if (RESERVED.indexOf(code) >= 0) return { ok: false, reason: 'reserved' };
    var clash = Object.keys(binds).filter(function (k) { return k !== action && binds[k].kbm === code; });
    if (clash.length) return { ok: false, reason: 'used_by_' + clash[0] };
    binds[action].kbm = code; var s = {}; Object.keys(binds).forEach(function (k) { s[k] = { kbm: binds[k].kbm, pad: binds[k].pad }; }); save(BIND_KEY, s); renderIndicator();
    return { ok: true };
  }
  function hint(action) { var b = binds[action]; if (!b) return ''; if (inputMode === 'controller') return b.pad === 12 ? 'D-pad ↑' : (b.pad != null ? 'Btn ' + b.pad : ''); if (inputMode === 'touch') return 'tap'; return String(b.kbm || '').replace(/^Key|^Digit/, ''); }

  // text fields: gameplay listeners on window/document must not see keys typed into a field
  function guardField(t) { if (!t || t.__rrGuard || !t.addEventListener) return; t.__rrGuard = true; ['keydown', 'keyup', 'keypress'].forEach(function (ev) { t.addEventListener(ev, function (e) { if (e.key !== 'Escape') e.stopPropagation(); }); }); }
  var ONE_SHOT = ['KeyO', 'KeyI', 'Digit1', 'Digit3', 'Digit4', 'Digit5', 'Digit6'];
  function onKey(e) {
    setMode('kbm');
    if (isText(e.target)) { guardField(e.target); return; }
    // drop auto-repeat of one-shot gameplay keys (pickup, inventory, hotbar) so one press = one action
    if (e.repeat && ONE_SHOT.indexOf(e.code) >= 0) { e.stopImmediatePropagation(); return; }
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || !started() || menuOpen()) return;
    if (e.code === binds.flashlight_toggle.kbm && eq.selected === TASER_ID && !inCar()) { e.preventDefault(); toggleFlashlight(); return; }
    if (e.code === binds.holster_toggle.kbm && !inCar()) { e.preventDefault(); if (eq.selected && eq.selected !== 0) holster(); else restorePrevious(); }
  }
  var padPrev = {};
  function pollPad() {
    var pads = []; try { pads = (navigator.getGamepads && navigator.getGamepads()) || []; } catch (e) { }
    for (var i = 0; i < pads.length; i++) {
      var p = pads[i]; if (!p || !p.buttons) continue;
      var any = p.buttons.some(function (b) { return b && b.pressed; }) || (p.axes || []).some(function (a) { return Math.abs(a) > 0.5; });
      if (any) setMode('controller');
      var fb = binds.flashlight_toggle.pad, pressed = fb != null && p.buttons[fb] && p.buttons[fb].pressed;
      if (pressed && !padPrev[i] && !menuOpen() && eq.selected === TASER_ID && !inCar()) toggleFlashlight();
      padPrev[i] = pressed;
    }
  }

  // ------------------------------------------------------------------ shared component kit (§12) + notifications
  var CSS = [
    '.rrk{font:var(--rr-font,14px)/1.35 "Segoe UI",Roboto,Arial,sans-serif;color:var(--rr-fg,#fff)}',
    '.rrk-panel{background:var(--rr-bg);border:1px solid var(--rr-border);border-radius:var(--rr-radius);padding:14px 16px;box-shadow:0 8px 28px rgba(0,0,0,.45)}',
    '.rrk-modal-wrap{position:fixed;inset:0;z-index:9500;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.45)}',
    '.rrk-modal{min-width:320px;max-width:min(560px,92vw);max-height:86vh;overflow:auto;transform:scale(var(--rr-ui-scale,1))}',
    '.rrk-title{font-weight:700;font-size:1.15em;margin:0 0 10px;display:flex;justify-content:space-between;align-items:center}',
    '.rrk-btn{min-height:var(--rr-touch-min,32px);padding:6px 14px;border-radius:8px;border:1px solid var(--rr-border);background:rgba(255,255,255,.06);color:inherit;font:inherit;cursor:pointer}',
    '.rrk-btn:focus-visible,.rrk-tog:focus-visible,.rrk-sel:focus-visible,.rrk-sld:focus-visible{outline:2px solid var(--rr-accent);outline-offset:2px}',
    '.rrk-btn.primary{background:var(--rr-accent);color:#111;border-color:transparent;font-weight:600}',
    '.rrk-row{display:flex;align-items:center;justify-content:space-between;gap:14px;min-height:var(--rr-touch-min,32px);padding:4px 0;border-bottom:1px solid rgba(255,255,255,.05)}',
    '.rrk-row small{color:var(--rr-muted)}',
    '.rrk-tog{width:44px;height:24px;border-radius:12px;border:1px solid var(--rr-border);background:rgba(255,255,255,.12);position:relative;cursor:pointer;padding:0}',
    '.rrk-tog::after{content:"";position:absolute;top:2px;left:2px;width:18px;height:18px;border-radius:50%;background:#fff;transition:left var(--rr-dur,180ms)}',
    '.rrk-tog[aria-checked="true"]{background:var(--rr-accent)}.rrk-tog[aria-checked="true"]::after{left:22px}',
    '.rrk-sld{width:150px;accent-color:var(--rr-accent)}.rrk-sel{background:#1a1d23;color:#fff;border:1px solid var(--rr-border);border-radius:6px;padding:4px 8px;font:inherit;min-height:var(--rr-touch-min,28px)}',
    '#rrk-toasts{position:fixed;right:18px;top:18px;z-index:9650;display:flex;flex-direction:column;gap:6px;pointer-events:none;transform-origin:top right;transform:scale(var(--rr-hud-scale,1))}',
    '.rrk-toast{background:var(--rr-bg);border-left:4px solid var(--rr-accent);padding:9px 14px;min-width:220px;max-width:360px;border-radius:6px;box-shadow:0 4px 18px rgba(0,0,0,.5);animation:rrkIn var(--rr-dur,180ms) ease-out}',
    '.rrk-toast.ok{border-color:var(--rr-ok)}.rrk-toast.warn{border-color:var(--rr-warn)}.rrk-toast.err{border-color:var(--rr-err)}.rrk-toast.info{border-color:var(--rr-accent)}',
    '@keyframes rrkIn{from{opacity:0;transform:translateX(18px)}to{opacity:1;transform:none}}',
    '.rr-reduced-motion .rrk-toast,.rr-reduced-motion .rrk-tog::after{animation:none!important;transition:none!important}',
    '#rrk-equip{position:fixed;right:22px;bottom:22px;z-index:8800;pointer-events:none;transform-origin:bottom right;transform:scale(var(--rr-hud-scale,1));min-width:170px}',
    '#rrk-equip .nm{font-weight:700;font-size:1.05em}#rrk-equip .am{font-variant-numeric:tabular-nums;color:var(--rr-muted)}',
    '#rrk-equip .badge{display:inline-block;font-size:.72em;font-weight:700;padding:1px 6px;border-radius:4px;margin-left:6px;vertical-align:middle;background:var(--rr-nonlethal);color:#fff}',
    '#rrk-equip .badge.fl{background:#fff;color:#111}#rrk-equip .hint{font-size:.8em;color:var(--rr-muted);margin-top:3px}',
    '.rr-high-contrast #rrk-equip,.rr-high-contrast .rrk-toast{border:2px solid #fff}'
  ].join('\n');
  var cssDone = false;
  function ensureCss() { if (cssDone || !document.head || !document.createElement) return; cssDone = true; try { var s = document.createElement('style'); s.id = 'rrk-css'; s.textContent = CSS; document.head.appendChild(s); } catch (e) { } }
  function h(tag, attrs, kids) {
    var el = document.createElement(tag); attrs = attrs || {};
    Object.keys(attrs).forEach(function (k) { var v = attrs[k]; if (k === 'class') el.className = v; else if (k === 'text') el.textContent = v; else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2), v); else if (v != null && el.setAttribute) el.setAttribute(k, v); });
    (kids || []).forEach(function (c) { if (c == null) return; el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return el;
  }
  var Kit = {
    h: h,
    Panel: function (kids, cls) { ensureCss(); return h('div', { class: 'rrk rrk-panel ' + (cls || '') }, kids); },
    Button: function (label, onClick, primary) { return h('button', { class: 'rrk-btn' + (primary ? ' primary' : ''), type: 'button', onclick: onClick, text: label }); },
    Toggle: function (value, onChange, label) {
      var b = h('button', { class: 'rrk-tog', type: 'button', role: 'switch', 'aria-checked': String(!!value), 'aria-label': label || 'toggle' });
      b.addEventListener('click', function () { var v = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', String(v)); onChange && onChange(v); }); return b;
    },
    Slider: function (value, min, max, step, onChange, label) { var s = h('input', { class: 'rrk-sld', type: 'range', min: min, max: max, step: step, value: value, 'aria-label': label || 'slider' }); s.addEventListener('input', function () { onChange && onChange(+s.value); }); return s; },
    Dropdown: function (options, value, onChange, label) {
      var s = h('select', { class: 'rrk-sel', 'aria-label': label || 'choose' });
      options.forEach(function (o) { var op = h('option', { value: o[0], text: o[1] }); if (String(o[0]) === String(value)) op.selected = true; s.appendChild(op); });
      s.addEventListener('change', function () { onChange && onChange(s.value); }); return s;
    },
    Row: function (label, control, sub) { return h('div', { class: 'rrk-row' }, [h('div', {}, [h('div', { text: label }), sub ? h('small', { text: sub }) : null]), control]); },
    Modal: function (id, title, body, onClose) {
      ensureCss(); var wrap, close = function () { try { wrap.remove(); } catch (e) { } try { UI() && UI().close && UI().close(id, true); } catch (e) { } onClose && onClose(); };
      var panel = Kit.Panel([h('div', { class: 'rrk-title' }, [h('span', { text: title }), Kit.Button('Close', close)]), body], 'rrk-modal');
      wrap = h('div', { class: 'rrk-modal-wrap', id: id, role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, [panel]);
      wrap.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
      document.body.appendChild(wrap);
      try { UI() && UI().open && UI().open(id, { onClose: function () { try { wrap.remove(); } catch (e) { } } }); } catch (e) { }   // blocks game input while open
      return { el: wrap, close: close };
    },
    ConfirmationDialog: function (title, text, onYes) { var m = Kit.Modal('rrk-confirm', title, h('div', {}, [h('p', { text: text }), h('div', { style: 'display:flex;gap:8px;justify-content:flex-end' }, [Kit.Button('Cancel', function () { m.close(); }), Kit.Button('Confirm', function () { m.close(); onYes && onYes(); }, true)])])); return m; }
  };

  var toastBox = null, shown = [], recentKeys = {};
  var PRIORITY = { err: 3, warn: 2, ok: 1, info: 1 };
  function notify(text, opt) {
    opt = opt || {}; var kind = opt.kind || 'info', key = opt.key || (kind + ':' + text), t = Date.now();
    if (recentKeys[key] && t - recentKeys[key] < (opt.dedupeMs || 3000)) return false;       // no duplicate spam
    recentKeys[key] = t;
    var n = { text: String(text), kind: kind, priority: opt.priority != null ? opt.priority : (PRIORITY[kind] || 1), key: key, t: t };
    emit('NOTIFICATION_CREATED', n);
    if (!prefs.notifications_enabled && kind !== 'err') return true;
    if (!document.body || !document.createElement) return true;
    ensureCss();
    if (!toastBox) { toastBox = h('div', { id: 'rrk-toasts', 'aria-live': 'polite', role: 'status' }); document.body.appendChild(toastBox); }
    var el = h('div', { class: 'rrk rrk-toast ' + kind, text: n.text }); n.el = el;
    shown.push(n); shown.sort(function (a, b) { return b.priority - a.priority || a.t - b.t; });
    while (shown.length > 3) { var x = shown.pop(); try { x.el.remove(); } catch (e) { } }   // at most 3 on screen, lowest priority goes first
    try { toastBox.innerHTML = ''; shown.forEach(function (s) { toastBox.appendChild(s.el); }); } catch (e) { }
    setTimeout(function () { var i = shown.indexOf(n); if (i >= 0) shown.splice(i, 1); try { el.remove(); } catch (e) { } }, opt.ms || (kind === 'err' ? 4200 : 2600));
    return true;
  }

  // ------------------------------------------------------------------ HUD equipment indicator (subscribes, never polls)
  var ind = null;
  function renderIndicator() {
    if (!document.body || !document.createElement) return;
    var show = prefs.hud_enabled && prefs.equipment_indicator && started() && !inCar() && eq.selected != null && eq.selected !== 0;
    if (!show) { if (ind) ind.style.display = 'none'; return; }
    ensureCss();
    if (!ind) { ind = h('div', { id: 'rrk-equip', class: 'rrk rrk-panel', 'aria-live': 'polite' }); document.body.appendChild(ind); }
    var d = def(eq.selected) || { display_name: 'Weapon ' + eq.selected }, s = (eq.owned || {})[eq.selected] || {};
    var isT = eq.selected === TASER_ID, kids = [h('div', { class: 'nm' }, [d.display_name, (d.gameplay_class === 'NON_LETHAL') ? h('span', { class: 'badge', text: 'NON-LETHAL' }) : null, (isT && fl.on && prefs.flashlight_enabled) ? h('span', { class: 'badge fl', text: 'LIGHT' }) : null])];
    if (isT && window.RRTaser && window.RRTaser.state) { try { var ts = window.RRTaser.state(); kids.push(h('div', { class: 'am', text: 'Cartridge ' + (ts.loaded ? 'loaded' : 'empty') + ' · ' + (ts.spare | 0) + ' spare' })); } catch (e) { } }
    else if (d.category !== 'melee' && (s.clip || s.reserve)) kids.push(h('div', { class: 'am', text: (s.clip | 0) + ' / ' + (s.reserve | 0) }));
    if (prefs.show_input_hints) kids.push(h('div', { class: 'hint', text: (isT ? '[' + hint('flashlight_toggle') + '] light   ' : '') + '[' + hint('holster_toggle') + '] holster' }));
    ind.innerHTML = ''; kids.forEach(function (k) { ind.appendChild(k); }); ind.style.display = '';
  }

  // ------------------------------------------------------------------ settings screen (uses the kit)
  function openSettings() {
    if (!document.body) return null;
    var P = prefs, rows = [
      Kit.Row('HUD', Kit.Toggle(P.hud_enabled, function (v) { setPref('hud_enabled', v); })),
      Kit.Row('HUD scale', Kit.Slider(P.hud_scale, 0.6, 1.6, 0.05, function (v) { setPref('hud_scale', v); })),
      Kit.Row('Menu scale', Kit.Slider(P.ui_scale, 0.6, 1.6, 0.05, function (v) { setPref('ui_scale', v); })),
      Kit.Row('Text size', Kit.Dropdown([['small', 'Small'], ['normal', 'Normal'], ['large', 'Large'], ['xlarge', 'Extra large']], P.text_size, function (v) { setPref('text_size', v); })),
      Kit.Row('Accent colour', Kit.Dropdown(Object.keys(ACCENTS).map(function (k) { return [k, k[0].toUpperCase() + k.slice(1)]; }), P.selected_accent_theme, function (v) { setPref('selected_accent_theme', v); })),
      Kit.Row('High contrast', Kit.Toggle(P.high_contrast, function (v) { setPref('high_contrast', v); })),
      Kit.Row('Colour-blind safe colours', Kit.Toggle(P.colorblind_safe, function (v) { setPref('colorblind_safe', v); })),
      Kit.Row('Reduced motion', Kit.Toggle(P.reduced_motion, function (v) { setPref('reduced_motion', v); })),
      Kit.Row('Notifications', Kit.Toggle(P.notifications_enabled, function (v) { setPref('notifications_enabled', v); }), 'Errors always show'),
      Kit.Row('Equipment indicator', Kit.Toggle(P.equipment_indicator, function (v) { setPref('equipment_indicator', v); })),
      Kit.Row('Input hints', Kit.Toggle(P.show_input_hints, function (v) { setPref('show_input_hints', v); })),
      Kit.Row('Taser flashlight', Kit.Toggle(P.flashlight_enabled, function (v) { setPref('flashlight_enabled', v); })),
      Kit.Row('Flashlight brightness', Kit.Slider(P.flashlight_brightness, 0, 1, 0.05, function (v) { setPref('flashlight_brightness', v); })),
      Kit.Row('Flashlight quality', Kit.Dropdown([['auto', 'Auto'], ['high', 'High'], ['low', 'Low (no beam)'], ['off', 'Spot only']], P.flashlight_quality, function (v) { setPref('flashlight_quality', v); })),
      h('div', { style: 'display:flex;justify-content:flex-end;margin-top:10px' }, [Kit.Button('Reset to defaults', function () { Kit.ConfirmationDialog('Reset interface', 'Put every interface setting back to default?', function () { resetPrefs(); notify('Interface settings reset', { kind: 'ok' }); }); })])
    ];
    return Kit.Modal('rrk-settings', 'Interface & equipment', h('div', {}, rows));
  }
  function resetPrefs() { prefs = Object.assign({}, PREF_DEFAULTS); save(PREF_KEY, prefs); applyPrefs(); emit('UI_SCALE_CHANGED', { hud_scale: prefs.hud_scale, ui_scale: prefs.ui_scale }); renderIndicator(); }

  // ------------------------------------------------------------------ external reporters (dashboard / objectives feed these)
  var veh = { status: null, lights: null };
  function reportVehicle(status) { if (!status || typeof status !== 'object') return false; veh.status = Object.assign({}, status); emit('VEHICLE_STATUS_CHANGED', veh.status); return true; }
  function reportLights(lights) { veh.lights = lights; emit('VEHICLE_LIGHTS_CHANGED', { lights: lights }); return true; }
  function setObjective(o) { emit('OBJECTIVE_CHANGED', o || null); if (o && o.title) notify('Objective: ' + o.title, { kind: 'info', key: 'obj:' + o.title }); return true; }

  // ------------------------------------------------------------------ wiring
  on('EQUIPMENT_CHANGED', function (e) { renderIndicator(); if (e.id !== TASER_ID) flHide(); });
  on('INVENTORY_UPDATED', renderIndicator);
  on('VEHICLE_ENTERED', function () { flHide(); renderIndicator(); });
  on('VEHICLE_EXITED', renderIndicator);
  try { if (window.RRInventory && window.RRInventory.onChange) window.RRInventory.onChange(function () { emit('INVENTORY_UPDATED', { source: 'items' }); }); } catch (e) { }

  var started0 = false;
  function tick() {
    try {
      if (!started()) return;
      if (!started0) { started0 = true; registry(true); eq.owned = owned(); eq.sig = invSig(eq.owned); setTimeout(restoreSave, 1500); }
      watch(); pollPad();
      if (eq.selected === TASER_ID && window.RRTaser && window.RRTaser.state) renderIndicator();
    } catch (e) { console.warn('[RREquip] tick', e); }
  }
  function frame() { try { flFrame(); } catch (e) { } if (typeof requestAnimationFrame === 'function') requestAnimationFrame(frame); }

  try {
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('touchstart', function () { setMode('touch'); }, { passive: true, capture: true });
    window.addEventListener('mousedown', function () { setMode('kbm'); }, true);
    document.addEventListener && document.addEventListener('focusin', function (e) { if (isText(e.target)) guardField(e.target); }, true);
  } catch (e) { }
  setInterval(tick, 150);
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(frame);
  applyPrefs(); loadRegistryFile();

  // ------------------------------------------------------------------ terminal
  function term(args) {
    var T = window.RRTerminal, p = function (s, c) { try { T && T.print && T.print(s, c || 'c'); } catch (e) { } };
    var a = (args || []).map(String), c = a[0] || 'status';
    if (c === 'status') p('Equip v' + VERSION + ' · selected ' + eq.selected + ' (' + ((def(eq.selected) || {}).display_name || '?') + ') · prev ' + eq.prevSelected + ' · owned ' + Object.keys(eq.owned || {}).length + ' · input ' + inputMode + ' · flashlight ' + (fl.on ? 'on' : 'off') + ' · role "' + role() + '"' + (eq.migrations.length ? ' · save notes: ' + eq.migrations.join('; ') : ''));
    else if (c === 'list') { var r = registry(true); Object.keys(r).forEach(function (k) { var d = r[k]; p(k + ' · ' + d.display_name + ' · ' + d.category + ' · ' + d.gameplay_class + (eq.owned[k] ? ' · OWNED' : '') + (roleAllowed(d) ? '' : ' · role-locked')); }); }
    else if (c === 'select') { var res = requestEquip(a[1], { source: 'terminal' }); p(res.ok ? 'Requested ' + a[1] : 'Refused: ' + reasonText(res.reason)); }
    else if (c === 'holster') { holster(); p('Holstered'); }
    else if (c === 'restore') { var rr = restorePrevious(); p(rr.ok ? 'Restoring ' + eq.prevSelected : 'Refused: ' + reasonText(rr.reason)); }
    else if (c === 'flashlight') p('Flashlight ' + (toggleFlashlight() ? 'on' : 'off'));
    else if (c === 'bind') { var b = bind(a[1], a[2]); p(b.ok ? a[1] + ' -> ' + a[2] : 'Bind refused: ' + b.reason); }
    else if (c === 'settings') openSettings();
    else if (c === 'reset-ui') { resetPrefs(); p('Interface settings reset'); }
    else if (c === 'set') p(setPref(a[1], a[2]) ? a[1] + ' = ' + prefs[a[1]] : 'Unknown setting');
    else p('equip [status|list|select <id>|holster|restore|flashlight|bind <action> <KeyCode>|settings|set <pref> <value>|reset-ui]');
  }
  var TERM = ['equip', 'equip [status|list|select|holster|restore|flashlight|bind|settings|set|reset-ui]', 'Equipment manager & interface settings (v27)', term];
  if (window.RRTerminal && window.RRTerminal.cmd) window.RRTerminal.cmd.apply(null, TERM); else (window.__RR_TERM_QUEUE = window.__RR_TERM_QUEUE || []).push(TERM);

  window.RREquip = {
    version: VERSION, EVENTS: EVENTS.slice(), on: on, off: off, emit: emit, history: function () { return history.slice(); },
    registry: { all: function () { return registry(true); }, get: def, define: function (id, d) { OVERRIDES[id] = Object.assign({}, OVERRIDES[id] || {}, d, { item_id: id }); regCache = null; return def(id); }, migrations: MIGRATIONS },
    equipment: { request: requestEquip, holster: holster, restorePrevious: restorePrevious, selected: function () { return eq.selected; }, previous: function () { return eq.prevSelected; }, owned: function () { return clone(eq.owned || {}); }, canEquip: function (id) { eq.owned = owned(); return blockedReason(id) || true; }, addBlocker: function (f) { if (typeof f === 'function') BLOCKERS.push(f); } },
    nonLethal: { apply: nlApply, state: function (id) { return id == null ? clone(nlState) : (nlState[id] ? clone(nlState[id]) : { phase: 'unaffected' }); }, config: NL },
    flashlight: { toggle: toggleFlashlight, on: function () { return fl.on; } },
    save: { persist: persist, validate: function (d) { return validateSave(d, registry(true)); }, key: SAVE_KEY },
    prefs: { get: function () { return clone(prefs); }, set: setPref, reset: resetPrefs, defaults: clone(PREF_DEFAULTS) },
    input: { mode: function () { return inputMode; }, setMode: setMode, bind: bind, binds: function () { return clone(binds); }, hint: hint },
    vehicle: { report: reportVehicle, lights: reportLights, status: function () { return veh.status; } },
    objective: setObjective, notify: notify, kit: Kit, openSettings: openSettings, role: role,
    _tick: tick, _watch: watch
  };
  log('v' + VERSION + ' ready');
})();
