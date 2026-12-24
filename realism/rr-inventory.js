// Realism Roleplay · FiveM-style inventory, hotbar HUD and world drops (v23)
// - Pockets panel (items + weapons) and a Ground panel (items dropped near you), drag & drop between them.
// - Weight limit, Use / Equip / Drop / Split / Hotbar actions, item search.
// - Main-screen HUD: 5 quick slots (keys 1 3 4 5 6; 2 stays the game's mission key), equipped weapon + ammo, weight.
// - Dropped items/weapons are real 3D props in the world, saved in localStorage (rr_drops_v1). O = pick up nearest.
// - Keys: I = inventory (on foot; in a car I stays the engine key). Also in the roleplay menu as "Inventory".
// Item counts stay in the roleplay save (RRRP.data().inv) so shops, jobs and needs keep working unchanged.
// Weapons stay in the ORIGINAL game's weapon inventory (weapon wheel); dropping one removes it there and
// picking it up gives it back with the same clip + reserve ammo.
(function () {
  'use strict';
  if (window.RRInventory) return;
  var VERSION = '1.1'; // v33: bottom quick-bar HUD and the I key removed; TAB inventory (RRSlots) shows pockets
  var MAX_W = 30, SLOTS = 40, PICK_R = 2.4, HOT_KEYS = ['Digit1', 'Digit3', 'Digit4', 'Digit5', 'Digit6'], HOT_LBL = ['1', '3', '4', '5', '6'];
  function A() { return window.__WG_API || {}; }
  function RP() { return window.RRRP; }
  function UI() { return window.RRUI; }
  function T() { return window.__RR_THREE || window.__WG_THREE || (window.RRCustomCore && window.RRCustomCore.THREE) || null; }
  function toast(m, k, ms) { try { if (UI() && UI().toast) return UI().toast(m, k || 'ok', ms); } catch (e) { } console.log('[RR inv] ' + m); }
  function ls(k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function started() { try { return !!(RP() && RP().started && RP().started()); } catch (e) { return !!A().position; } }
  function inCar() { try { return !!(A().inCar && A().inCar()); } catch (e) { return false; } }
  function typing(e) { var t = e.target; return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable); }

  // ------------------------------------------------------------------ item definitions
  // Extra items (gifts, tools…) are added to the roleplay item table so useItem/shops see them too.
  var EXTRA = {
    gift: { name: 'Gift box', icon: '🎁', gift: true, weight: 0.5, price: 25 },
    flowers: { name: 'Flowers', icon: '💐', gift: true, weight: 0.3, price: 15 },
    chocolates: { name: 'Chocolates', icon: '🍫', gift: true, food: 8, weight: 0.2, price: 10 },
    teddy: { name: 'Teddy bear', icon: '🧸', gift: true, weight: 0.4, price: 20 },
    toolbox: { name: 'Toolbox', icon: '🧰', tool: true, weight: 4, price: 80 },
    wrench: { name: 'Wrench', icon: '🔧', tool: true, weight: 0.8, price: 25 },
    repairkit: { name: 'Repair kit', icon: '🛠️', tool: true, repair: true, weight: 2.5, price: 250 },
    lockpick: { name: 'Lockpick', icon: '🗝️', tool: true, weight: 0.1, price: 60 },
    flashlight: { name: 'Flashlight', icon: '🔦', tool: true, weight: 0.4, price: 20 },
    rope: { name: 'Rope', icon: '🪢', tool: true, weight: 1, price: 15 },
    jerrycan: { name: 'Jerry can', icon: '⛽', tool: true, fuel: true, weight: 5, price: 40 },
    radio: { name: 'Handheld radio', icon: '📻', tool: true, weight: 0.5, price: 90 },
    cigarettes: { name: 'Cigarettes', icon: '🚬', energy: 4, weight: 0.1, price: 8 },
    lighter: { name: 'Lighter', icon: '🔥', tool: true, weight: 0.05, price: 3 },
    bodyarmor: { name: 'Body armour', icon: '🦺', armour: 100, weight: 3, price: 300 }
  };
  var ICON = { burger: '🍔', fries: '🍟', chicken: '🍗', pizza: '🍕', sandwich: '🥪', chips: '🥔', water: '💧', soda: '🥤', coffee: '☕', energy: '⚡', medkit: '🩺', bandage: '🩹', rod: '🎣', bait: '🪱', phonecard: '🎟️', beer: '🍺', wine: '🍷', whiskey: '🥃', vodka: '🍾' };
  var WICON = { melee: '🔪', pistol: '🔫', handgun: '🔫', shotgun: '🔫', smg: '🔫', rifle: '🔫', assault: '🔫', sniper: '🎯', thrown: '💣', heavy: '🚀' };
  var defs = {}, changeCbs = [];
  function items() { var rp = RP(); return rp && rp.items ? rp.items : defs; }
  function def(id) { var it = items()[id] || defs[id]; return it || null; }
  function define(id, d) {
    id = String(id); d = d || {}; d.name = d.name || id; defs[id] = d;
    var rp = RP(); if (rp && rp.items && !rp.items[id]) rp.items[id] = d;
    return d;
  }
  function weightOf(id) { var d = def(id); if (!d) return 0.2; if (d.weight != null) return +d.weight; if (d.food || d.drink) return 0.3; if (d.alc) return 0.5; if (d.heal) return 0.4; return 0.2; }
  function iconOf(id) { var d = def(id); return (d && d.icon) || ICON[id] || '📦'; }

  // ------------------------------------------------------------------ pockets (roleplay inventory)
  function inv() { try { var d = RP().data(); d.inv = d.inv || {}; return d.inv; } catch (e) { return {}; } }
  function save() { try { RP().save(); } catch (e) { } fire(); }
  function fire() { changeCbs.forEach(function (f) { try { f(); } catch (e) { } }); render(); hud(); }
  function count(id) { return inv()[id] | 0; }
  function add(id, qty) {
    qty = Math.max(1, qty | 0 || 1); if (!def(id)) define(id, { name: id });
    if (totalWeight() + weightOf(id) * qty > MAX_W + 1e-6) { toast('Too heavy: you can carry ' + MAX_W + ' kg', 'err'); return false; }
    var v = inv(); v[id] = (v[id] | 0) + qty; save(); return true;
  }
  function remove(id, qty) {
    qty = Math.max(1, qty | 0 || 1); var v = inv(); if ((v[id] | 0) < qty) return false;
    v[id] -= qty; if (v[id] <= 0) delete v[id]; save(); return true;
  }

  // ------------------------------------------------------------------ weapons (original game inventory)
  function wdefs() { var m = {}; try { (A().rrWeapons ? A().rrWeapons() : []).forEach(function (w) { m[w.id] = w; }); } catch (e) { } return m; }
  function wname(id, m) { var w = (m || wdefs())[id]; return w ? w.name : 'Weapon ' + id; }
  function wweight(w) { if (!w) return 1.5; var k = String(w.kind || w.group || '').toLowerCase(); if (/melee/.test(k)) return 1; if (/pistol|hand/.test(k)) return 1.2; if (/thrown|grenade/.test(k)) return 0.6; if (/smg/.test(k)) return 2.5; if (/sniper|rifle|assault/.test(k)) return 4; if (/shot/.test(k)) return 3.5; if (/heavy/.test(k)) return 8; return 2; }
  function weapons() {
    var m = wdefs(), out = [];
    try { (A().rrOwnedWeapons ? A().rrOwnedWeapons() : []).forEach(function (o) { if (!o || !o.id || o.id === 46) return; var w = m[o.id]; out.push({ id: o.id, name: wname(o.id, m), clip: o.clip, reserve: o.reserve, weight: wweight(w), custom: !!(w && w.custom), kind: w && (w.kind || w.group) }); }); } catch (e) { }
    return out;
  }

  // ------------------------------------------------------------------ unified list
  // ref: 'i:<itemId>' or 'w:<weaponId>'
  function list() {
    var out = [], v = inv();
    Object.keys(v).forEach(function (id) { if ((v[id] | 0) > 0) { var d = def(id) || { name: id }; out.push({ ref: 'i:' + id, kind: 'item', id: id, name: d.name, qty: v[id] | 0, weight: weightOf(id), icon: iconOf(id), d: d }); } });
    weapons().forEach(function (w) { out.push({ ref: 'w:' + w.id, kind: 'weapon', id: w.id, name: w.name, qty: 1, ammo: w.clip + w.reserve, clip: w.clip, reserve: w.reserve, weight: w.weight, icon: WICON[String(w.kind || '').toLowerCase()] || '🔫', custom: w.custom }); });
    return out;
  }
  function totalWeight() { var t = 0, v = inv(); Object.keys(v).forEach(function (id) { t += weightOf(id) * (v[id] | 0); }); weapons().forEach(function (w) { t += w.weight; }); return Math.round(t * 100) / 100; }
  function byRef(ref) { if (typeof ref === 'number' || /^\d+$/.test(String(ref))) ref = 'w:' + ref; else if (String(ref).indexOf(':') < 0) ref = 'i:' + ref; var l = list(); for (var i = 0; i < l.length; i++) if (l[i].ref === ref) return l[i]; return null; }

  // ------------------------------------------------------------------ use
  function use(ref) {
    var e = byRef(ref); if (!e) return toast('You don\'t have that anymore', 'err');
    if (e.kind === 'weapon') { try { A().selectWeapon(e.id); toast('Equipped ' + e.name, 'ok', 1200); } catch (x) { toast('Start the game first', 'err'); } return hud(); }
    var d = e.d || {};
    if (d.gift) { if (d.food && RP() && RP().useItem) return RP().useItem(e.id); return toast(d.name + ': drop it near someone or keep it as a gift', 'm'); }
    if (d.armour) { try { A().setArmour(d.armour); remove(e.id, 1); toast('Put on ' + d.name, 'ok'); } catch (x) { } return; }
    if (d.repair) { if (!inCar()) return toast('Get in the vehicle you want to repair', 'warn'); var ok = false; try { ok = A().fixVehicle && A().fixVehicle(); } catch (x) { } if (ok === false) return toast('This vehicle can\'t be repaired here', 'err'); remove(e.id, 1); return toast('Vehicle repaired', 'ok'); }
    if (d.fuel) { var v = null; try { v = (window.__WG && window.__WG.vehicle) || null; } catch (x) { } if (!inCar() || !v || !window.RRFuel || !window.RRFuel.add) return toast('Sit in your vehicle to use the jerry can', 'warn'); var put = window.RRFuel.add(v, 15); if (put <= 0.05) return toast('The tank is already full', 'm'); remove(e.id, 1); return toast('Poured ' + put.toFixed(1) + ' L of fuel', 'ok'); }
    if (RP() && RP().useItem && (d.food || d.drink || d.energy || d.heal || d.alc || d.lottery || d.tool)) { RP().useItem(e.id); return fire(); }
    toast(e.name + ' can\'t be used directly', 'm');
  }

  // ------------------------------------------------------------------ world drops
  var drops = ls('rr_drops_v1', []), meshes = {}, uidN = Date.now() % 100000;
  function saveDrops() { lsSet('rr_drops_v1', drops.slice(-200)); }
  function pos() { try { var p = A().position(); return { x: p.x, y: p.y, z: p.z }; } catch (e) { return null; } }
  function area() { try { return A().area ? (A().area() | 0) : 0; } catch (e) { return 0; } }
  function groundAt(x, z, y) { try { if (A().groundY) { var g = A().groundY(x, z, y + 1.2); if (g != null && isFinite(g) && Math.abs(g - y) < 3) return g; } } catch (e) { } return y - 0.95; }
  function drop(ref, qty) {
    var e = byRef(ref), p = pos(); if (!e) return toast('Nothing to drop', 'err'); if (!p) return toast('Start the game first', 'err');
    if (inCar()) return toast('Get out of the vehicle to drop things', 'warn');
    var a = Math.random() * Math.PI * 2, x = p.x + Math.cos(a) * 0.8, z = p.z + Math.sin(a) * 0.8, rec;
    if (e.kind === 'weapon') {
      var got = A().rrTakeWeapon ? A().rrTakeWeapon(e.id) : null; if (!got) return toast('This game build can\'t drop weapons yet', 'err');
      rec = { uid: 'd' + (uidN++), k: 'w', id: e.id, name: e.name, clip: got.clip, reserve: got.reserve, qty: 1 };
    } else {
      qty = Math.max(1, Math.min(e.qty, qty | 0 || e.qty)); if (!remove(e.id, qty)) return;
      rec = { uid: 'd' + (uidN++), k: 'i', id: e.id, name: e.name, qty: qty };
    }
    rec.x = x; rec.z = z; rec.y = groundAt(x, z, p.y); rec.area = area(); rec.t = Date.now(); rec.r = Math.random() * 6.28;
    drops.push(rec); saveDrops(); spawnMesh(rec); toast('Dropped ' + (rec.qty > 1 ? rec.qty + '× ' : '') + rec.name, 'ok', 1400); fire();
    return rec;
  }
  function nearby(r) {
    var p = pos(), ar = area(); if (!p) return [];
    return drops.filter(function (d) { return (d.area | 0) === ar && Math.hypot(d.x - p.x, d.z - p.z) <= (r || PICK_R) && Math.abs(d.y - p.y) < 3; })
      .sort(function (a, b) { return Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z); });
  }
  function pickup(uid, qty) {
    var i = -1; for (var j = 0; j < drops.length; j++) if (drops[j].uid === uid) i = j; if (i < 0) return false;
    var d = drops[i];
    if (d.k === 'w') {
      var cur = weapons(), w = wdefs()[d.id]; if (totalWeight() + wweight(w) > MAX_W) { toast('Too heavy', 'err'); return false; }
      try { A().giveWeapon(d.id, Math.max(1, (d.clip | 0) + (d.reserve | 0))); } catch (e) { toast('Start the game first', 'err'); return false; }
      if (cur.some(function (o) { return o.id === d.id; })) toast('Took the ammo from ' + d.name, 'ok'); else toast('Picked up ' + d.name, 'ok', 1400);
      drops.splice(i, 1);
    } else {
      qty = Math.max(1, Math.min(d.qty, qty | 0 || d.qty)); if (!add(d.id, qty)) return false;
      d.qty -= qty; if (d.qty <= 0) drops.splice(i, 1); toast('Picked up ' + qty + '× ' + d.name, 'ok', 1400);
    }
    saveDrops(); killMesh(d.uid); if (d.qty > 0 && d.k === 'i' && drops.indexOf(d) >= 0) spawnMesh(d); fire(); return true;
  }
  function spawnMesh(d) {
    var TH = T(), sc = null; try { sc = A().scene && A().scene(); } catch (e) { } if (!TH || !sc || meshes[d.uid]) return;
    var g = new TH.Group(), isW = d.k === 'w', gift = !isW && def(d.id) && def(d.id).gift;
    var box = new TH.Mesh(isW ? new TH.BoxGeometry(0.75, 0.07, 0.18) : new TH.BoxGeometry(0.32, 0.2, 0.26), new TH.MeshStandardMaterial({ color: isW ? 0x222428 : gift ? 0xd8263c : 0x8a6a3e, roughness: 0.7, metalness: isW ? 0.6 : 0 }));
    box.position.y = isW ? 0.04 : 0.1; g.add(box);
    // v25: a dropped Taser X26P shows the real geometric X26P model
    if (isW && (d.id | 0) === 301 && window.RRTaser && window.RRTaser.buildModel) { try { var tz = window.RRTaser.buildModel(true); if (tz) { box.visible = false; tz.scale.setScalar(1.8); tz.position.y = 0.06; tz.rotation.z = Math.PI / 2; g.add(tz); } } catch (e) { } }
    if (gift) { var rib = new TH.Mesh(new TH.BoxGeometry(0.34, 0.215, 0.05), new TH.MeshStandardMaterial({ color: 0xf2d15b })); rib.position.y = 0.1; g.add(rib); }
    var ring = new TH.Mesh(new TH.RingGeometry(0.5, 0.58, 48), new TH.MeshBasicMaterial({ color: 0xff3030, transparent: true, opacity: 0.71, side: TH.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.02; g.add(ring);
    g.position.set(d.x, d.y, d.z); g.rotation.y = d.r || 0; g.userData.rrDrop = d.uid; sc.add(g); meshes[d.uid] = g;
  }
  function killMesh(uid) { var m = meshes[uid]; if (!m) return; try { m.parent && m.parent.remove(m); m.traverse(function (o) { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); } catch (e) { } delete meshes[uid]; }
  // keep only props near the player in the scene (drops can be anywhere on the map)
  function streamDrops() {
    var p = pos(), ar = area(); if (!p) return;
    drops.forEach(function (d) { var near = (d.area | 0) === ar && Math.hypot(d.x - p.x, d.z - p.z) < 150; if (near && !meshes[d.uid]) spawnMesh(d); else if (!near && meshes[d.uid]) killMesh(d.uid); });
    var t = performance.now() / 1000; Object.keys(meshes).forEach(function (k) { var m = meshes[k]; if (m && m.children[m.children.length - 1]) m.children[m.children.length - 1].material.opacity = 0.35 + 0.25 * Math.sin(t * 3); });
  }

  // ------------------------------------------------------------------ hotbar
  var hot = ls('rr_inv_hotbar_v1', [null, null, null, null, null]);
  function setHot(i, ref) { hot = hot.map(function (r) { return r === ref ? null : r; }); hot[i] = ref; lsSet('rr_inv_hotbar_v1', hot); fire(); }

  // ------------------------------------------------------------------ styles
  var css = document.createElement('style');
  css.textContent = [
    '#rr-inv{position:fixed;inset:0;z-index:99990;display:none;align-items:center;justify-content:center;background:radial-gradient(ellipse at center,rgba(0,0,0,.35),rgba(0,0,0,.75));font:13px/1.25 "Segoe UI",Roboto,Arial,sans-serif;color:#e8edf2;user-select:none}',
    '#rr-inv.on{display:flex}#rr-inv .wrap{display:flex;gap:22px;align-items:flex-start;max-width:96vw}',
    '#rr-inv .pn{width:min(440px,46vw);background:rgba(16,20,26,.86);border:1px solid rgba(255,255,255,.08);border-radius:10px;padding:14px;box-shadow:0 12px 40px rgba(0,0,0,.5)}',
    '#rr-inv h3{margin:0 0 4px;font-size:14px;letter-spacing:.08em;text-transform:uppercase;color:#fff;display:flex;justify-content:space-between}#rr-inv h3 small{color:#9fb0c0;font-weight:400;letter-spacing:0}',
    '#rr-inv .wb{height:5px;background:rgba(255,255,255,.08);border-radius:3px;margin:6px 0 10px;overflow:hidden}#rr-inv .wb i{display:block;height:100%;background:linear-gradient(90deg,#3fb6ff,#2ee59d)}#rr-inv .wb i.hv{background:linear-gradient(90deg,#ffb23f,#ff4f4f)}',
    '#rr-inv .grid{display:grid;grid-template-columns:repeat(5,1fr);gap:6px;max-height:52vh;overflow:auto;padding-right:2px}',
    '#rr-inv .sl{position:relative;aspect-ratio:1/1;background:rgba(255,255,255,.045);border:1px solid rgba(255,255,255,.07);border-radius:6px;display:flex;align-items:center;justify-content:center;font-size:30px;cursor:pointer;transition:background .12s,border-color .12s}',
    '#rr-inv .sl:hover{background:rgba(63,182,255,.14);border-color:rgba(63,182,255,.5)}#rr-inv .sl.sel{border-color:#3fb6ff;box-shadow:0 0 0 1px #3fb6ff inset}#rr-inv .sl.drag{outline:2px dashed #2ee59d}',
    '#rr-inv .sl .q{position:absolute;top:3px;right:5px;font-size:11px;color:#fff;text-shadow:0 1px 2px #000}#rr-inv .sl .n{position:absolute;left:0;right:0;bottom:0;font-size:10px;padding:2px 3px;background:rgba(0,0,0,.55);border-radius:0 0 6px 6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:center}',
    '#rr-inv .sl .hk{position:absolute;top:3px;left:5px;font-size:10px;color:#2ee59d}#rr-inv .sl.w{background:rgba(255,90,79,.08)}#rr-inv .sl.empty{cursor:default;opacity:.45}',
    '#rr-inv .mid{width:190px;display:flex;flex-direction:column;gap:8px;padding-top:30px}#rr-inv .mid input{width:100%;box-sizing:border-box;background:rgba(0,0,0,.5);border:1px solid rgba(255,255,255,.15);color:#fff;border-radius:6px;padding:8px;text-align:center;font-size:14px}',
    '#rr-inv button{background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.12);color:#fff;border-radius:6px;padding:9px;font:inherit;cursor:pointer;text-transform:uppercase;letter-spacing:.06em;font-size:12px}#rr-inv button:hover{background:#3fb6ff;color:#001522}',
    '#rr-inv .info{font-size:12px;color:#c4d0da;min-height:48px;background:rgba(0,0,0,.35);border-radius:6px;padding:8px}#rr-inv .info b{color:#fff}#rr-inv .hint{font-size:11px;color:#8193a3;text-align:center}',
    '#rr-inv .hot{display:flex;gap:6px;margin-top:10px}#rr-inv .hot .sl{flex:1;font-size:22px}',
    '#rr-invhud{position:fixed;left:50%;bottom:14px;transform:translateX(-50%);z-index:9000;display:flex;gap:6px;align-items:flex-end;pointer-events:none;font:12px "Segoe UI",Roboto,Arial,sans-serif;color:#fff}',
    '#rr-invhud .hs{pointer-events:auto;width:52px;height:52px;border-radius:7px;background:rgba(10,14,18,.62);border:1px solid rgba(255,255,255,.12);position:relative;display:flex;align-items:center;justify-content:center;font-size:24px;cursor:pointer}',
    '#rr-invhud .hs.on{border-color:#2ee59d;box-shadow:0 0 10px rgba(46,229,157,.45)}#rr-invhud .hs .k{position:absolute;top:2px;left:4px;font-size:10px;color:#9fb0c0}#rr-invhud .hs .q{position:absolute;bottom:2px;right:4px;font-size:10px;text-shadow:0 1px 2px #000}',
    '#rr-invhud .wp{margin-left:10px;padding:6px 10px;background:rgba(10,14,18,.62);border-radius:7px;border:1px solid rgba(255,255,255,.12);min-width:110px}#rr-invhud .wp b{display:block;font-size:13px}#rr-invhud .wp span{color:#9fb0c0}',
    '#rr-invhud.car{left:18px;transform:none}@media (max-width:820px){#rr-invhud.car{display:none!important}}#rr-invhud .pk{position:fixed;left:50%;bottom:78px;transform:translateX(-50%);background:rgba(10,14,18,.7);padding:5px 12px;border-radius:14px;white-space:nowrap;display:none}#rr-invhud .pk.on{display:block}',
    'html.rr-invhud-off #rr-invhud{display:none}'
  ].join('\n');
  (document.head || document.documentElement).appendChild(css);

  // ------------------------------------------------------------------ overlay UI
  var root = null, sel = null, filter = '';
  function build() {
    if (root) return root;
    root = document.createElement('div'); root.id = 'rr-inv';
    root.innerHTML = '<div class="wrap"><div class="pn" data-side="me"><h3>Pockets <small class="wt"></small></h3><div class="wb"><i></i></div><div class="grid g-me"></div><div class="hot"></div></div>' +
      '<div class="mid"><input class="amt" type="number" min="1" value="1" title="Amount"><input class="srch" placeholder="Search…" style="font-size:12px"><button data-a="use">Use / Equip</button><button data-a="drop">Drop</button><button data-a="dropall">Drop all</button><button data-a="pick">Pick up</button><button data-a="close">Close</button><div class="info">Click an item.</div><div class="hint">Drag items between Pockets and Ground. Drag onto a quick slot to bind keys 1 3 4 5 6. Double-click = use.</div></div>' +
      '<div class="pn" data-side="gr"><h3>Ground <small class="gc"></small></h3><div class="wb" style="visibility:hidden"><i></i></div><div class="grid g-gr"></div></div></div>';
    document.body.appendChild(root);
    root.addEventListener('mousedown', function (e) { if (e.target === root) close(); });
    root.querySelector('.srch').addEventListener('input', function (e) { filter = e.target.value.toLowerCase(); render(); });
    root.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.code === 'Escape' || (e.code === 'Tab' && !typing(e))) { e.preventDefault(); close(); } }, true);
    root.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return; var a = b.getAttribute('data-a'), n = +root.querySelector('.amt').value || 1;
      if (a === 'close') return close();
      if (!sel) return toast('Select an item first', 'warn');
      if (sel.side === 'me') { if (a === 'use') use(sel.ref); else if (a === 'drop') drop(sel.ref, n); else if (a === 'dropall') drop(sel.ref, 9999); else toast('That item is already in your pockets', 'm'); }
      else { if (a === 'pick') pickup(sel.ref, n); else if (a === 'dropall' || a === 'drop') toast('It\'s already on the ground', 'm'); else pickup(sel.ref, a === 'use' ? 9999 : n); }
    });
    return root;
  }
  function slot(e, side, extra) {
    var el = document.createElement('div'); el.className = 'sl' + (e.kind === 'weapon' || e.k === 'w' ? ' w' : '') + (sel && sel.ref === (e.ref || e.uid) ? ' sel' : '');
    var q = e.kind === 'weapon' ? (e.ammo + '') : e.k === 'w' ? ((e.clip | 0) + (e.reserve | 0)) + '' : '×' + e.qty;
    var hk = side === 'me' ? hot.indexOf(e.ref) : -1;
    el.innerHTML = (e.icon || (e.k === 'w' ? '🔫' : iconOf(e.id))) + '<span class="q">' + esc(q) + '</span><span class="n">' + esc(e.name) + '</span>' + (hk >= 0 ? '<span class="hk">' + HOT_LBL[hk] + '</span>' : '') + (extra || '');
    var ref = e.ref || e.uid; el.draggable = true;
    el.addEventListener('dragstart', function (ev) { ev.dataTransfer.setData('text/plain', side + '|' + ref); });
    el.addEventListener('click', function () { sel = { side: side, ref: ref, e: e }; info(e, side); render(); });
    el.addEventListener('dblclick', function () { if (side === 'me') use(ref); else pickup(ref, 9999); });
    return el;
  }
  function dropZone(el, side, hotIdx) {
    el.addEventListener('dragover', function (ev) { ev.preventDefault(); el.classList.add('drag'); });
    el.addEventListener('dragleave', function () { el.classList.remove('drag'); });
    el.addEventListener('drop', function (ev) {
      ev.preventDefault(); el.classList.remove('drag'); var v = (ev.dataTransfer.getData('text/plain') || '').split('|'), from = v[0], ref = v.slice(1).join('|'), n = +root.querySelector('.amt').value || 9999;
      if (hotIdx != null) { if (from === 'me') setHot(hotIdx, ref); return; }
      if (from === 'me' && side === 'gr') drop(ref, ev.shiftKey ? 9999 : n); else if (from === 'gr' && side === 'me') pickup(ref, ev.shiftKey ? 9999 : n);
    });
  }
  function info(e, side) {
    if (!root) return; var d = e.d || def(e.id) || {}, w = e.kind === 'weapon' || e.k === 'w';
    root.querySelector('.info').innerHTML = '<b>' + esc(e.name) + '</b><br>' + (w ? 'Ammo ' + ((e.clip | 0) + ' / ' + (e.reserve | 0)) + (e.custom ? ' · custom weapon' : '') : 'Qty ' + e.qty + ' · ' + weightOf(e.id) + ' kg each' + (d.price ? ' · $' + d.price : '') + (d.food ? ' · food +' + d.food : '') + (d.drink ? ' · drink +' + d.drink : '') + (d.heal ? ' · heals ' + d.heal : '')) + (side === 'gr' ? '<br><i>On the ground</i>' : '');
    root.querySelector('.amt').value = w ? 1 : e.qty;
  }
  function render() {
    if (!root || !root.classList.contains('on')) return;
    var me = list().filter(function (e) { return !filter || e.name.toLowerCase().indexOf(filter) >= 0; }), gm = root.querySelector('.g-me'), gg = root.querySelector('.g-gr'), tw = totalWeight();
    gm.innerHTML = ''; me.forEach(function (e) { gm.appendChild(slot(e, 'me')); });
    for (var i = me.length; i < Math.max(SLOTS, me.length); i++) { var em = document.createElement('div'); em.className = 'sl empty'; gm.appendChild(em); }
    root.querySelector('.wt').textContent = tw.toFixed(1) + ' / ' + MAX_W + ' kg';
    var bar = root.querySelector('[data-side=me] .wb i'); bar.style.width = Math.min(100, tw / MAX_W * 100) + '%'; bar.className = tw > MAX_W * 0.85 ? 'hv' : '';
    var gr = nearby(); gg.innerHTML = ''; gr.forEach(function (d) { gg.appendChild(slot(d, 'gr')); });
    for (var j = gr.length; j < 20; j++) { var e2 = document.createElement('div'); e2.className = 'sl empty'; gg.appendChild(e2); }
    root.querySelector('.gc').textContent = gr.length ? gr.length + ' nearby' : 'nothing nearby';
    var hb = root.querySelector('.hot'); hb.innerHTML = '';
    hot.forEach(function (r, k) { var e = r && byRef(r), el = document.createElement('div'); el.className = 'sl' + (e ? '' : ' empty'); el.style.opacity = 1; el.innerHTML = (e ? e.icon : '') + '<span class="hk">' + HOT_LBL[k] + '</span>' + (e ? '<span class="q">' + (e.kind === 'weapon' ? e.ammo : '×' + e.qty) + '</span>' : ''); el.title = 'Quick slot ' + HOT_LBL[k] + (e ? ': ' + e.name + ' (right-click to clear)' : ''); el.addEventListener('contextmenu', function (ev) { ev.preventDefault(); hot[k] = null; lsSet('rr_inv_hotbar_v1', hot); fire(); }); dropZone(el, 'hot', k); hb.appendChild(el); });
  }
  function open() {
    if (!started()) return toast('Start the game first', 'warn');
    build(); sel = null; filter = ''; root.querySelector('.srch').value = ''; root.classList.add('on');
    if (!root._z) { dropZone(root.querySelector('[data-side=me]'), 'me'); dropZone(root.querySelector('[data-side=gr]'), 'gr'); root._z = 1; }
    try { if (UI() && UI().open) UI().open('rr-inv', { onClose: function () { root.classList.remove('on'); } }); } catch (e) { }
    try { document.exitPointerLock && document.exitPointerLock(); } catch (e) { }
    render();
  }
  function close() { if (!root) return; root.classList.remove('on'); try { if (UI() && UI().isOpen && UI().isOpen('rr-inv')) UI().close('rr-inv', true); } catch (e) { } }
  function isOpen() { return !!(root && root.classList.contains('on')); }
  function toggle() { if (isOpen()) close(); else open(); }

  // ------------------------------------------------------------------ main-screen HUD
  var hudEl = null, lastHud = '';
  // v33: the bottom-of-screen quick bar was a duplicate of the main HUD + TAB inventory, so it is no longer drawn.
  // Set window.RR_SHOW_INV_HUD = true (or terminal: inv hud on) to bring it back.
  function hud() {
    if (!window.RR_SHOW_INV_HUD) { if (hudEl) { if (hudEl.parentNode) hudEl.parentNode.removeChild(hudEl); hudEl = null; lastHud = ''; } return; }
    if (!started()) { if (hudEl) hudEl.style.display = 'none'; return; }
    if (!hudEl) { hudEl = document.createElement('div'); hudEl.id = 'rr-invhud'; document.body.appendChild(hudEl); hudEl.addEventListener('click', function (e) { var s = e.target.closest('.hs'); if (s) { var r = hot[+s.getAttribute('data-i')]; if (r) use(r); else open(); } }); }
    hudEl.style.display = '';
    hudEl.classList.toggle('car', inCar());
    var cur = 0; try { cur = A().selectedWeapon ? A().selectedWeapon() : 0; } catch (e) { }
    var ws = weapons(), cw = null; ws.forEach(function (w) { if (w.id === cur) cw = w; });
    var near = nearby(), html = '';
    hot.forEach(function (r, k) { var e = r && byRef(r); html += '<div class="hs' + (e && e.kind === 'weapon' && e.id === cur ? ' on' : '') + '" data-i="' + k + '" title="' + (e ? esc(e.name) : 'Empty quick slot · press I to assign') + '"><span class="k">' + HOT_LBL[k] + '</span>' + (e ? e.icon + '<span class="q">' + (e.kind === 'weapon' ? e.ammo : e.qty) + '</span>' : '') + '</div>'; });
    html += '<div class="wp"><b>' + (cw ? esc(cw.name) : 'Unarmed') + '</b><span>' + (cw ? cw.clip + ' / ' + cw.reserve : '—') + ' · ' + totalWeight().toFixed(1) + '/' + MAX_W + ' kg</span></div>';
    html += '<div class="pk' + (near.length && !inCar() && !isOpen() ? ' on' : '') + '">O · pick up ' + (near[0] ? esc((near[0].qty > 1 ? near[0].qty + '× ' : '') + near[0].name) : '') + (near.length > 1 ? ' (+' + (near.length - 1) + ')' : '') + ' · I · inventory</div>';
    if (html !== lastHud) { hudEl.innerHTML = html; lastHud = html; }
  }
  setInterval(function () { try { if (started()) { streamDrops(); hud(); if (isOpen()) { var n = nearby().map(function (d) { return d.uid + d.qty; }).join(); if (n !== render._g) { render._g = n; render(); } } } } catch (e) { } }, 500);

  // ------------------------------------------------------------------ keys
  window.addEventListener('keydown', function (e) {
    if (e.repeat || typing(e) || e.ctrlKey || e.metaKey || e.altKey || !started()) return;
    var other = false; try { other = UI() && UI().top && UI().top() && UI().top() !== 'rr-inv'; } catch (x) { }
    // v33: no I key here any more (TAB opens the one inventory; I stays the engine key in cars)
    if (isOpen() || other) return;
    if (e.code === 'KeyO' && !inCar()) { var n = nearby(); if (n[0]) { e.preventDefault(); pickup(n[0].uid, 9999); } return; }
    if (!window.RR_SHOW_INV_HUD) return; // quick-bar number keys only work while the quick bar is shown
    var k = HOT_KEYS.indexOf(e.code); if (k >= 0 && hot[k]) { if (byRef(hot[k])) { e.preventDefault(); use(hot[k]); } }
  }, true);

  // ------------------------------------------------------------------ roleplay menu + terminal + boot
  (function hook() {
    var rp = RP(); if (!rp || !rp.addMenu) return setTimeout(hook, 800);
    Object.keys(EXTRA).forEach(function (id) { define(id, EXTRA[id]); });
    // v33: no separate menu entry; the TAB inventory (RRSlots) lists pockets
    // starter gift so the new item types are visible once
    try { var d = rp.data(); if (!d.invSeeded) { d.invSeeded = 1; var v = inv(); v.gift = (v.gift | 0) + 1; v.wrench = (v.wrench | 0) + 1; v.flashlight = (v.flashlight | 0) + 1; rp.save(); } } catch (e) { }
    fire();
  })();
  (function reg() {
    var TT = window.RRTerminal; if (!TT || !TT.cmd) return setTimeout(reg, 900);
    TT.cmd(['inv', 'inventory'], 'inv [open|list|add <id> [n]|drop <id> [n]|drops|clear-drops|hud on|off]', 'FiveM-style inventory', function (a) {
      var s = (a[0] || 'open').toLowerCase();
      if (s === 'open') { if (window.RRSlots && window.RRSlots.open) return window.RRSlots.open(); return open(); }
      if (s === 'list') { list().forEach(function (e) { TT.print(e.ref + '  ' + e.name + '  ' + (e.kind === 'weapon' ? 'ammo ' + e.ammo : '×' + e.qty), 'm'); }); return TT.print('Weight ' + totalWeight() + '/' + MAX_W + ' kg', 'ok'); }
      if (s === 'items') return TT.print(Object.keys(items()).join(', '), 'm');
      if (s === 'add') return TT.print(add(a[1], +a[2] || 1) ? 'Added' : 'Failed', 'ok');
      if (s === 'drop') { var r = /^\d+$/.test(a[1] || '') ? 'w:' + a[1] : 'i:' + a[1]; return TT.print(drop(r, +a[2] || 1) ? 'Dropped' : 'Failed', 'ok'); }
      if (s === 'drops') return TT.print(drops.length + ' dropped item(s) saved, ' + nearby(10).length + ' within 10 m', 'm');
      if (s === 'clear-drops') { Object.keys(meshes).forEach(killMesh); drops = []; saveDrops(); return TT.print('All dropped items removed', 'ok'); }
      if (s === 'hud') { window.RR_SHOW_INV_HUD = a[1] !== 'off'; hud(); return TT.print('Inventory HUD ' + (a[1] === 'off' ? 'hidden' : 'shown'), 'ok'); }
      TT.print('Usage: inv open|list|items|add <id> [n]|drop <id|weaponId> [n]|drops|clear-drops|hud on|off', 'err');
    });
  })();

  var api = {
    version: VERSION, open: open, close: close, toggle: toggle, isOpen: isOpen,
    add: add, remove: remove, count: count, list: list, define: define, onChange: function (cb) { if (typeof cb === 'function') changeCbs.push(cb); },
    use: use, drop: drop, pickup: pickup, drops: function () { return drops.slice(); }, nearby: nearby, weight: totalWeight, maxWeight: function () { return MAX_W; },
    hotbar: function () { return hot.slice(); }, setHotbar: setHot, weapons: weapons
  };
  window.RRInventory = api;
  window.realismInventory = api; // same shape as RealismRoleplay's RealismInventory (add/remove/count/list/onChange/define)
})();
