// Realism Roleplay · Custom weapons (v23)
// Adds your own weapons straight into the ORIGINAL game's weapon list, so they show up in the original
// weapon switch / weapon wheel. Definitions: custom/weapons.json (and custom/manifest.json weapons that set "nativeId").
// Uses the bundle API added in v23: __WG_API.rrRegisterWeapon / rrRemoveWeapon / rrWeapons / rrOwnedWeapons.
(function () {
  'use strict';
  if (window.RRWeapons) return;
  var A = function () { return window.__WG_API || {}; };
  var KEY = 'rr_weapons_v1';          // { extra:[defs added from the terminal], owned:{id:ammo} }
  var BASE = function () { return window.__RR_CUSTOM_BASE || (function () { var s = document.querySelector('script[src*="realism/boot.js"]'); return s ? s.src.replace(/realism\/boot\.js.*$/, 'custom/') : 'custom/'; })(); };
  var defs = {}, registered = {}, nativeOk = {}, ready = false;
  function toast(m, k) { try { if (window.RRUI && window.RRUI.toast) return window.RRUI.toast(m, k); } catch (e) { } console.log('[RR weapons] ' + m); }
  function st() { try { var j = JSON.parse(localStorage.getItem(KEY) || '{}'); j.extra = Array.isArray(j.extra) ? j.extra : []; j.owned = j.owned || {}; return j; } catch (e) { return { extra: [], owned: {} }; } }
  function put(j) { try { localStorage.setItem(KEY, JSON.stringify(j)); } catch (e) { } }

  function norm(d) {
    if (!d) return null;
    var id = d.nativeId != null ? d.nativeId : d.id;
    if (typeof id === 'string' && id.charAt(0) === '_') return null;
    id = id | 0; var base = (d.base != null ? d.base : d.baseWeapon) | 0;
    if (id < 100 || id > 999 || !base) return null;
    var o = Object.assign({}, d, { id: id, base: base, name: String(d.name || 'Custom ' + id).slice(0, 40) });
    delete o.nativeId; return o;
  }
  function add(d, why) { d = norm(d); if (!d) return null; d.src = why || d.src || 'api'; defs[d.id] = d; return d; }

  function loadFiles() {
    var b = BASE();
    var a = fetch(b + 'weapons.json?v=' + Date.now()).then(function (r) { return r.ok ? r.json() : {}; }).then(function (j) { (Array.isArray(j) ? j : (j.weapons || [])).forEach(function (d) { add(d, 'weapons.json'); }); }).catch(function () { });
    var m = fetch(b + 'manifest.json?v=' + Date.now()).then(function (r) { return r.ok ? r.json() : {}; }).then(function (j) { (j.weapons || []).forEach(function (d) { if (d && d.nativeId != null) add(d, 'manifest.json'); }); }).catch(function () { });
    st().extra.forEach(function (d) { add(d, 'terminal'); });
    return Promise.all([a, m]);
  }

  function regOne(d) {
    var a = A(); if (!a.rrRegisterWeapon) return false;
    var r = a.rrRegisterWeapon(d);
    if (r && r.ok) { registered[d.id] = true; nativeOk[d.id] = !!r.native; return true; }
    console.warn('[RR weapons] could not add', d.id, r && r.error); return false;
  }
  function registerAll() { Object.keys(defs).forEach(function (k) { regOne(defs[k]); }); }

  // Keep custom weapons you carry across reloads (the game's own save may not know ids it hasn't seen yet).
  function snapshot() {
    var a = A(); if (!a.rrOwnedWeapons) return;
    try {
      var j = st(), own = {};
      a.rrOwnedWeapons().forEach(function (w) { if (w.id >= 100 && defs[w.id]) own[w.id] = (w.clip | 0) + (w.reserve | 0); });
      j.owned = own; put(j);
    } catch (e) { }
  }
  function restoreOwned() {
    var a = A(); if (!a.giveWeapon || !a.rrOwnedWeapons) return;
    var have = {}; try { a.rrOwnedWeapons().forEach(function (w) { have[w.id] = 1; }); } catch (e) { }
    var j = st(), prev = null; try { prev = a.selectedWeapon && a.selectedWeapon(); } catch (e) { }
    var gave = false;
    Object.keys(j.owned).forEach(function (k) { var id = k | 0; if (!have[id] && registered[id]) { try { a.giveWeapon(id, Math.max(1, j.owned[k] | 0)); gave = true; } catch (e) { } } });
    Object.keys(defs).forEach(function (k) { var d = defs[k]; if (d.give && !have[d.id] && !j.owned[d.id] && registered[d.id]) { try { a.giveWeapon(d.id, d.ammo || 100); gave = true; } catch (e) { } } });
    if (gave && prev != null && a.selectWeapon) { try { a.selectWeapon(prev); } catch (e) { } }
  }

  function give(id, ammo) {
    id = id | 0; var d = defs[id], a = A();
    if (!d && id < 100) { if (a.giveWeapon) { a.giveWeapon(id, ammo || 200); return true; } return false; }
    if (!d) { toast('No custom weapon ' + id, 'err'); return false; }
    if (!registered[id] && !regOne(d)) { toast('Start the game first', 'err'); return false; }
    a.giveWeapon(id, ammo || d.ammo || 100); setTimeout(snapshot, 300); toast(d.name + ' added to your weapon wheel', 'ok'); return true;
  }
  function remove(id) { var ok = !!(A().rrRemoveWeapon && A().rrRemoveWeapon(id | 0)); setTimeout(snapshot, 300); return ok; }
  function register(d, persist) {
    d = add(d, persist ? 'terminal' : 'api'); if (!d) return { ok: false, error: 'id must be 100-999 and base an original weapon id' };
    if (persist) { var j = st(); j.extra = j.extra.filter(function (x) { return (x.id | 0) !== d.id; }); j.extra.push(d); put(j); }
    var ok = ready ? regOne(d) : false; return { ok: ok || !ready, queued: !ready, id: d.id };
  }
  function list() {
    var a = A(), all = []; try { all = a.rrWeapons ? a.rrWeapons() : []; } catch (e) { }
    return Object.keys(defs).map(function (k) { var d = defs[k]; return { id: d.id, name: d.name, base: d.base, registered: !!registered[d.id], native: !!nativeOk[d.id], price: d.price || 0, src: d.src }; }).concat(all.filter(function (w) { return !w.custom; }).map(function (w) { return { id: w.id, name: w.name, base: null, registered: true, native: true, original: true }; }));
  }

  // Wait for the bundle API and its native weapon tables, then register.
  var files = loadFiles();
  (function wait(n) {
    var a = A();
    if (a.rrRegisterWeapon && (a.rrWeaponNativeReady ? a.rrWeaponNativeReady() : true)) {
      files.then(function () { registerAll(); ready = true; setTimeout(restoreOwned, 1500); setInterval(snapshot, 5000); try { window.dispatchEvent(new CustomEvent('rr-weapons-ready')); } catch (e) { } });
      return;
    }
    if (n > 600) { files.then(function () { if (A().rrRegisterWeapon) { registerAll(); ready = true; } }); return; }
    setTimeout(function () { wait(n + 1); }, 1000);
  })(0);

  // Gun-shop page: buy your custom weapons (adds them to the original wheel).
  function shop() {
    var rp = window.RRRP; if (!rp || !rp.page) return;
    var items = Object.keys(defs).map(function (k) { var d = defs[k]; return { label: d.name, right: d.price ? '$' + d.price : 'free', fn: function () {
      if (d.price) { var paid = false; try { paid = window.RRUI && window.RRUI.pay ? window.RRUI.pay(d.price, d.name) : false; } catch (e) { } if (!paid) return toast('Not enough cash', 'err'); }
      give(d.id, d.ammo); } }; });
    rp.page({ title: 'Custom weapons', text: items.length ? 'Bought weapons go into your weapon wheel.' : 'No custom weapons yet. Add them to custom/weapons.json.', items: items });
  }

  (function term() {
    var TT = window.RRTerminal; if (!TT || !TT.cmd) return setTimeout(term, 1500);
    TT.cmd(['weapons', 'wlist'], 'weapons', 'List custom + original weapons', function () { list().forEach(function (w) { TT.print(w.id + '  ' + w.name + (w.original ? '' : '  (base ' + w.base + (w.registered ? ', in wheel list' : ', waiting') + (w.native ? '' : ', stats from base') + ')')); }); });
    TT.cmd(['wgive'], 'wgive <id> [ammo]', 'Give a weapon (custom or original)', function (args) { TT.print(give(args[0], +args[1] || 0) ? 'Given' : 'Failed', 'm'); });
    TT.cmd(['wadd'], 'wadd <id 100-999> <base id> <name...>', 'Add your own weapon to the original list (saved)', function (args) { var r = register({ id: +args[0], base: +args[1], name: args.slice(2).join(' ') || ('Custom ' + args[0]) }, true); TT.print(r.ok ? 'Added ' + r.id + (r.queued ? ' (registers when the game is ready)' : '') + '. wgive ' + r.id + ' to carry it.' : r.error, r.ok ? 'ok' : 'err'); });
    TT.cmd(['wremove'], 'wremove <id>', 'Take a weapon away', function (args) { TT.print(remove(args[0]) ? 'Removed' : 'You do not carry it', 'm'); });
    TT.cmd(['wreload'], 'wreload', 'Reload custom/weapons.json', function () { loadFiles().then(function () { registerAll(); TT.print(Object.keys(defs).length + ' custom weapon(s)', 'ok'); }); });
    TT.cmd(['wshop'], 'wshop', 'Open the custom weapon shop', shop);
  })();

  window.RRWeapons = { version: '1.0', register: register, give: give, remove: remove, list: list, defs: function () { return Object.assign({}, defs); }, ready: function () { return ready; }, shop: shop, snapshot: snapshot };
})();
