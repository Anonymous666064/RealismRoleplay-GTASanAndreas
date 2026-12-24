// Realism Roleplay · 5-slot player inventory, weapon management, world pickups and vehicle storage (v31)
// Layout follows the "Player Inventory, Weapon Management & Vehicle Storage" spec:
//  - Exactly 5 personal slots, enforced centrally in addToInventory(). A 6th pickup is rejected ("INVENTORY FULL");
//    nothing is ever replaced or deleted to make room.
//  - Item DEFINITIONS (DEFS, weapons come from the game's own weapon table) are kept apart from item INSTANCES
//    ({instanceId,itemId,quantity,metadata}). A dropped/stored weapon keeps its clip + reserve in metadata.
//  - Weapons use the ORIGINAL game's weapon system for the model, hand attachment and animations:
//    equipping gives the weapon to the game (giveWeapon + selectWeapon); unequipping takes it back (rrTakeWeapon)
//    and stores the remaining ammo on the slot item. Models are never re-created by this module.
//  - Vehicle storage is a separate inventory per vehicle with a capacity by vehicle type (bike 2 … truck 30).
//    All moves go through transfer(), which validates first and rolls back on any error (atomic).
//  - World pickups/vehicle access use the RP framework's interaction manager ([E] prompts) when it is loaded,
//    so there is no second interaction system; otherwise a small fallback E handler + prompt is used.
//  - Keys: I open (on foot), E interact, G drop selected (panel open), 1–5 select slot (panel open), Esc close.
//    Touch: backpack button, pick-up / trunk button, touch-size panel buttons.
//  - Saved in localStorage 'rr.slots.v1' (inventory, equipped item, vehicle storages, owners, metadata, world drops).
//  - Multiplayer: NOT implemented. Every mutation goes through validate(op, ctx), which calls an optional
//    pluggable validator (RRSlots.setValidator) so a server-authoritative adapter can be plugged in later.
(function () {
  'use strict';
  if (window.RRSlots) return;
  var VERSION = '1.2', KEY = 'rr.slots.v1', MAX_SLOTS = 5, PICK_R = 2.5, VEH_R = 4.0, VEH_CLOSE_R = 5.5, STREAM_R = 90;
  var PLAYER_ID = 'local';

  function A() { return window.__WG_API || {}; }
  function UI() { return window.RRUI; }
  function RPF() { return window.RRFramework; }
  function T() { return window.__RR_THREE || window.__WG_THREE || null; }
  function toast(m, k, ms) { try { if (UI() && UI().toast) return UI().toast(m, k || 'ok', ms); } catch (e) { } try { console.log('[RR slots] ' + m); } catch (e) { } }
  function started() { try { var rp = window.RRRP; return rp && rp.started ? !!rp.started() : !!A().position; } catch (e) { return false; } }
  function inCar() { try { return !!(A().inCar && A().inCar()); } catch (e) { return false; } }
  function typing(e) { var t = e && e.target; return !!(t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)); }
  function pos() { try { var p = A().position && A().position(); if (p) return { x: +p.x || 0, y: +p.y || 0, z: +p.z || 0 }; } catch (e) { } return null; }
  function area() { try { return A().area ? A().area() : null; } catch (e) { return null; } }
  function dist2(a, b) { var dx = a.x - b.x, dz = a.z - b.z; return dx * dx + dz * dz; }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  // ------------------------------------------------------------------ item definitions
  // ItemDefinition { id, name, category, description, icon, modelPath, stackable, droppable, storable, usable, equippable }
  var DEFS = {};
  function define(d) {
    if (!d || !d.id) return false;
    DEFS[d.id] = {
      id: String(d.id), name: d.name || d.id, category: d.category || 'misc', description: d.description || '',
      icon: d.icon || '📦', modelPath: d.modelPath || '', stackable: !!d.stackable, maxStack: d.maxStack || 1,
      droppable: d.droppable !== false, storable: d.storable !== false, usable: !!d.usable, equippable: !!d.equippable,
      use: d.use || null, color: d.color || 0x8a6a3e, shape: d.shape || 'box'
    };
    return true;
  }
  function heal(n) { var a = A(); try { a.setHealth(Math.min(100, (+a.health() || 0) + n)); return true; } catch (e) { return false; } }
  define({ id: 'medkit', name: 'Medkit', category: 'medical', icon: '🩹', color: 0xd8d8d8, usable: true, description: 'Full first-aid kit. Restores health to 100.', use: function () { return heal(100) || 'Cannot heal right now'; } });
  define({ id: 'bandage', name: 'Bandage', category: 'medical', icon: '🩹', color: 0xe9dfc8, usable: true, stackable: true, maxStack: 5, description: 'Stops bleeding. Restores 30 health. Stacks up to 5.', use: function () { return heal(30) || 'Cannot heal right now'; } });
  define({ id: 'armor', name: 'Body armour', category: 'armour', icon: '🦺', color: 0x3c4a32, usable: true, description: 'Kevlar vest. Sets armour to 100.', use: function () { try { A().setArmour(100); return true; } catch (e) { return 'Armour not supported here'; } } });
  define({ id: 'flashlight', name: 'Flashlight', category: 'tool', icon: '🔦', color: 0x1d1f22, equippable: true, description: 'Handheld torch. Equip it to light the way at night.' });
  define({ id: 'ammo_box', name: 'Ammunition', category: 'ammo', icon: '🧰', color: 0x4b5320, usable: true, stackable: true, maxStack: 4, description: 'Box of 30 rounds. Use it with a gun equipped to load the rounds into that gun.', use: function () {
    var it = equippedItem(); if (!it || !isWeaponItem(it)) return 'Equip a gun first';
    try { A().giveWeapon(it.metadata.weaponId, 30); return true; } catch (e) { return 'Could not load the ammo'; }
  } });
  define({ id: 'lockpick', name: 'Lockpick set', category: 'tool', icon: '🗝️', color: 0x777777, description: 'Picks and tension wrench. Carried for jobs; it cannot be used directly.' });
  define({ id: 'radio', name: 'Handheld radio', category: 'tool', icon: '📻', color: 0x222222, description: 'Two-way radio for your crew.' });

  var WCACHE = null, WCACHE_T = 0;
  function weaponTable() {
    var now = Date.now(); if (WCACHE && now - WCACHE_T < 15000) return WCACHE;
    try { var l = A().rrWeapons && A().rrWeapons(); if (l && l.length) { WCACHE = {}; l.forEach(function (w) { WCACHE[w.id] = w; }); WCACHE_T = now; } } catch (e) { }
    return WCACHE || {};
  }
  var GROUP_ICON = { pistol: '🔫', smg: '🔫', shotgun: '🔫', rifle: '🎯', assault: '🎯', sniper: '🎯', heavy: '💣', thrown: '💣', melee: '🔪', gift: '🎁' };
  function def(itemId) {
    if (DEFS[itemId]) return DEFS[itemId];
    var m = /^w:(\d+)$/.exec(itemId || ''); if (!m) return null;
    var wid = +m[1], w = weaponTable()[wid] || {}, grp = String(w.group || w.kind || 'weapon').toLowerCase();
    return {
      id: itemId, name: w.name || ('Weapon #' + wid), category: 'weapon', group: grp, weaponId: wid, icon: GROUP_ICON[grp] || '🔫',
      description: (w.name || 'Weapon') + (w.damage ? ' · damage ' + w.damage : '') + (w.magazine ? ' · magazine ' + w.magazine : '') + (w.automatic ? ' · automatic' : ''),
      modelPath: 'game:weapon/' + wid, stackable: false, maxStack: 1, droppable: true, storable: true, usable: false, equippable: true,
      color: 0x222428, shape: 'weapon'
    };
  }
  function isWeaponItem(it) { return !!(it && /^w:\d+$/.test(it.itemId)); }

  // ------------------------------------------------------------------ state
  // PlayerInventory { playerId, maxSlots: 5, items: (InventoryItem|null)[5], equippedItemId }
  // VehicleStorage  { vehicleId, ownerId, maxSlots, items: (InventoryItem|null)[], locked, modelId, last:{x,z,area} }
  var S;
  function fresh() { return { v: 1, seq: 0, inv: { playerId: PLAYER_ID, maxSlots: MAX_SLOTS, items: [null, null, null, null, null], equippedItemId: null }, vehicles: {}, drops: [], seeded: false, starterKit: false }; }
  function load() {
    var d = null; try { d = JSON.parse(localStorage.getItem(KEY)); } catch (e) { }
    S = fresh();
    if (d && d.inv && Array.isArray(d.inv.items)) {
      S.seq = d.seq | 0; S.seeded = !!d.seeded; S.starterKit = !!d.starterKit;
      for (var i = 0; i < MAX_SLOTS; i++) S.inv.items[i] = d.inv.items[i] || null; // never more than 5, even from an edited save
      S.inv.equippedItemId = d.inv.equippedItemId || null;
      S.vehicles = d.vehicles || {}; S.drops = Array.isArray(d.drops) ? d.drops : [];
    }
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { } }
  function newId(p) { S.seq++; return (p || 'it') + '-' + Date.now().toString(36) + '-' + S.seq; }
  function makeItem(itemId, qty, meta) { return { instanceId: newId('it'), itemId: itemId, quantity: Math.max(1, qty | 0 || 1), metadata: meta || {} }; }

  var listeners = [];
  function fire() { save(); listeners.forEach(function (f) { try { f(); } catch (e) { } }); try { if (isOpen()) render(); } catch (e) { } }

  // pluggable validator: fn(op, ctx) -> true | 'REASON' (a server adapter can deny/approve)
  var validator = null;
  function validate(op, ctx) { if (!validator) return true; try { var r = validator(op, ctx); return r === undefined || r === true ? true : (r || 'DENIED'); } catch (e) { return 'VALIDATOR_ERROR'; } }

  // ------------------------------------------------------------------ container helpers (central capacity rules)
  function freeSlot(items) { for (var i = 0; i < items.length; i++) if (!items[i]) return i; return -1; }
  function stackSlot(items, it) {
    var d = def(it.itemId); if (!d || !d.stackable) return -1;
    for (var i = 0; i < items.length; i++) { var o = items[i]; if (o && o.itemId === it.itemId && o.quantity + it.quantity <= d.maxStack) return i; }
    return -1;
  }
  function canAccept(items, it) { return stackSlot(items, it) >= 0 || freeSlot(items) >= 0; }
  function put(items, it) { // caller validated canAccept
    var s = stackSlot(items, it); if (s >= 0) { items[s].quantity += it.quantity; return s; }
    var f = freeSlot(items); if (f < 0) throw new Error('NO_SPACE'); items[f] = it; return f;
  }
  function invItems() { return S.inv.items; }
  function countItems(items) { return items.filter(Boolean).length; }
  function addToInventory(itemId, qty, meta) {
    if (!def(itemId)) return { ok: false, code: 'UNKNOWN_ITEM' };
    var it = makeItem(itemId, qty, meta);
    if (!canAccept(invItems(), it)) { toast('INVENTORY FULL', 'err'); return { ok: false, code: 'INVENTORY_FULL' }; }
    var v = validate('add', { item: it }); if (v !== true) return { ok: false, code: v };
    var slot = put(invItems(), it); fire(); return { ok: true, slot: slot, item: it };
  }
  function findInv(instanceId) { var a = invItems(); for (var i = 0; i < a.length; i++) if (a[i] && a[i].instanceId === instanceId) return i; return -1; }
  function equippedItem() { var i = findInv(S.inv.equippedItemId); return i >= 0 ? invItems()[i] : null; }

  // ------------------------------------------------------------------ weapons (original game system does the model + animation)
  function gameOwns(wid) { try { return (A().rrOwnedWeapons() || []).some(function (o) { return o.id === wid; }); } catch (e) { return false; } }
  function refreshAmmo() { // copy live clip/reserve of the equipped gun into its slot item
    var it = equippedItem(); if (!isWeaponItem(it)) return;
    try { (A().rrOwnedWeapons() || []).forEach(function (o) { if (o.id === it.metadata.weaponId) { it.metadata.clip = o.clip | 0; it.metadata.reserve = o.reserve | 0; } }); } catch (e) { }
  }
  function takeFromGame(it) { // removes the gun from the game's hands, keeps ammo in metadata
    try { var r = A().rrTakeWeapon(it.metadata.weaponId); if (r) { it.metadata.clip = r.clip | 0; it.metadata.reserve = r.reserve | 0; } } catch (e) { }
  }
  function giveToGame(it) {
    var m = it.metadata || {}, total = (m.clip | 0) + (m.reserve | 0);
    try { if (!gameOwns(m.weaponId)) A().giveWeapon(m.weaponId, Math.max(total, 1)); A().selectWeapon && A().selectWeapon(m.weaponId); return true; } catch (e) { return false; }
  }
  var torch = { light: null, on: false, raf: 0 };
  function torchSet(on) {
    // v32: the flashlight module (hand-held .glb + white ground beam, settings in rr-items-config.js) takes over when loaded
    var FL = window.RRFlashlight; if (FL && FL.on && FL.off) { torch.on = on; try { if (on) FL.on(); else FL.off(); } catch (e) { } return; }
    torch.on = on; var TH = T(), R = null; try { R = A().render && A().render(); } catch (e) { }
    if (on && TH && R && R.scene && !torch.light) {
      torch.light = new TH.SpotLight(0xfff3d6, 2.2, 32, Math.PI / 7, 0.45, 1.2); torch.light.castShadow = false;
      R.scene.add(torch.light); R.scene.add(torch.light.target);
    }
    if (torch.light) torch.light.visible = on;
    if (on && !torch.raf && typeof requestAnimationFrame === 'function') {
      var step = function () {
        if (!torch.on) { torch.raf = 0; return; }
        try {
          var R2 = A().render(), cam = R2.camera, p = pos(); if (cam && p && torch.light) {
            var dir = new (T().Vector3)(); cam.getWorldDirection(dir);
            torch.light.position.set(p.x + dir.x * 0.4, p.y + 0.35, p.z + dir.z * 0.4);
            torch.light.target.position.set(p.x + dir.x * 12, p.y + dir.y * 12 - 0.6, p.z + dir.z * 12);
          }
        } catch (e) { }
        torch.raf = requestAnimationFrame(step);
      };
      torch.raf = requestAnimationFrame(step);
    }
  }
  function unequip(silent) {
    var it = equippedItem(); if (!it) { S.inv.equippedItemId = null; return false; }
    if (isWeaponItem(it)) takeFromGame(it); else if (it.itemId === 'flashlight') torchSet(false);
    S.inv.equippedItemId = null; if (!silent) toast(def(it.itemId).name + ' put away', 'ok', 1200); fire(); return true;
  }
  function equip(slot) {
    var it = invItems()[slot]; if (!it) return { ok: false, code: 'EMPTY_SLOT' };
    var d = def(it.itemId); if (!d || !d.equippable) return { ok: false, code: 'NOT_EQUIPPABLE' };
    if (inCar() && isWeaponItem(it)) { toast('Get out of the vehicle to switch weapons', 'err'); return { ok: false, code: 'IN_VEHICLE' }; }
    var v = validate('equip', { item: it }); if (v !== true) return { ok: false, code: v };
    if (S.inv.equippedItemId === it.instanceId) return { ok: true, already: true };
    if (S.inv.equippedItemId) unequip(true); // switching: the previous one goes back to its slot with its ammo
    if (isWeaponItem(it)) { if (!giveToGame(it)) { toast('Could not equip ' + d.name, 'err'); return { ok: false, code: 'GAME_REFUSED' }; } }
    else if (it.itemId === 'flashlight') torchSet(true);
    S.inv.equippedItemId = it.instanceId; toast(d.name + ' equipped', 'ok', 1200); fire(); return { ok: true };
  }
  function use(slot) {
    var it = invItems()[slot]; if (!it) return { ok: false, code: 'EMPTY_SLOT' };
    var d = def(it.itemId); if (!d || !d.usable || !d.use) return { ok: false, code: 'NOT_USABLE' };
    var v = validate('use', { item: it }); if (v !== true) return { ok: false, code: v };
    var r = d.use(it); if (r !== true) { toast(typeof r === 'string' ? r : 'Cannot use ' + d.name, 'err'); return { ok: false, code: 'USE_FAILED' }; }
    it.quantity -= 1; if (it.quantity <= 0) invItems()[slot] = null;
    toast('Used ' + d.name, 'ok', 1200); fire(); return { ok: true };
  }
  // A gun the game gave you elsewhere (shop, mission, weapon wheel) can be put into a slot.
  function untrackedWeapons() {
    var eq = equippedItem(), eqW = isWeaponItem(eq) ? eq.metadata.weaponId : -1;
    try { return (A().rrOwnedWeapons() || []).filter(function (o) { return o.id !== eqW && o.id !== 46; }); } catch (e) { return []; }
  }
  function adoptWeapon(wid) {
    var it = makeItem('w:' + wid, 1, { weaponId: wid, clip: 0, reserve: 0 });
    if (!canAccept(invItems(), it)) { toast('INVENTORY FULL', 'err'); return { ok: false, code: 'INVENTORY_FULL' }; }
    var v = validate('adopt', { item: it }); if (v !== true) return { ok: false, code: v };
    var r = null; try { r = A().rrTakeWeapon(wid); } catch (e) { }
    if (!r) return { ok: false, code: 'NOT_OWNED' };
    it.metadata.clip = r.clip | 0; it.metadata.reserve = r.reserve | 0; put(invItems(), it); fire(); return { ok: true, item: it };
  }

  // ------------------------------------------------------------------ world drops + pickups
  function groundAt(x, z, y) { try { var g = A().groundY && A().groundY(x, z, y + 1.2); if (typeof g === 'number' && isFinite(g)) return g; } catch (e) { } return y - 0.95; }
  function placeDrop(item, at) {
    var p = at || pos(); if (!p) return null;
    var ang = Math.random() * Math.PI * 2, x = p.x + Math.cos(ang) * (at ? 0 : 0.9), z = p.z + Math.sin(ang) * (at ? 0 : 0.9);
    var rec = { instanceId: item.instanceId, item: item, x: x, z: z, y: at && at.exact ? p.y : groundAt(x, z, p.y), area: at && at.area !== undefined ? at.area : area(), r: Math.random() * Math.PI * 2, t: Date.now() };
    S.drops.push(rec); return rec;
  }
  function drop(slot, qty) {
    var it = invItems()[slot]; if (!it) return { ok: false, code: 'EMPTY_SLOT' };
    var d = def(it.itemId); if (!d || !d.droppable) return { ok: false, code: 'NOT_DROPPABLE' };
    if (inCar()) { toast('Get out of the vehicle to drop items', 'err'); return { ok: false, code: 'IN_VEHICLE' }; }
    if (!pos()) return { ok: false, code: 'NO_POSITION' };
    var v = validate('drop', { item: it }); if (v !== true) return { ok: false, code: v };
    if (S.inv.equippedItemId === it.instanceId) unequip(true);
    var out = it; qty = qty | 0;
    if (qty > 0 && qty < it.quantity) { it.quantity -= qty; out = makeItem(it.itemId, qty, clone(it.metadata)); } else invItems()[slot] = null;
    var rec = placeDrop(out); toast('Dropped ' + d.name, 'ok', 1200); fire(); return { ok: true, drop: rec };
  }
  var pickingNow = {};
  function pickup(instanceId) {
    if (pickingNow[instanceId]) return { ok: false, code: 'BUSY' }; // duplicate press in the same tick
    var i = -1; for (var k = 0; k < S.drops.length; k++) if (S.drops[k].instanceId === instanceId) { i = k; break; }
    if (i < 0) return { ok: false, code: 'GONE' }; // already picked up (or never existed): no duplicates
    var rec = S.drops[i], it = rec.item, d = def(it.itemId);
    if (!canAccept(invItems(), it)) { toast('INVENTORY FULL', 'err'); return { ok: false, code: 'INVENTORY_FULL' }; }
    var v = validate('pickup', { item: it, drop: rec }); if (v !== true) return { ok: false, code: v };
    pickingNow[instanceId] = 1;
    try { S.drops.splice(i, 1); put(invItems(), it); } finally { delete pickingNow[instanceId]; }
    killWorld(instanceId); toast('Picked up ' + (d ? d.name : it.itemId), 'ok', 1200); fire(); return { ok: true, item: it };
  }
  // Centralized spawning: any item id can be placed in the world as a collectible; no per-item button needed.
  function spawn(itemId, at, qty, meta) {
    if (!def(itemId)) return { ok: false, code: 'UNKNOWN_ITEM' };
    var m = meta || {}; var w = /^w:(\d+)$/.exec(itemId); if (w) { var wt = weaponTable()[+w[1]] || {}, mag = Math.max(1, wt.magazine | 0 || 17); m.weaponId = +w[1]; if (m.clip == null) m.clip = mag; if (m.reserve == null) m.reserve = mag * 2; } // a found gun comes loaded
    var rec = placeDrop(makeItem(itemId, qty, m), at); if (!rec) return { ok: false, code: 'NO_POSITION' };
    fire(); return { ok: true, drop: rec };
  }

  // ------------------------------------------------------------------ vehicle storage
  var CAP = {};
  [[2, [462, 461, 463, 468, 521, 522, 581, 586, 509, 481, 510, 448, 471]], [20, [482, 413, 414, 440, 459, 498, 499, 609, 508, 588]],
   [30, [403, 514, 515, 455, 578, 408, 573, 524, 456, 500]], [12, [400, 579, 489, 505, 470, 424, 495, 556, 557]],
   [8, [405, 420, 421, 426, 445, 466, 467, 492, 507, 516, 517, 518, 529, 540, 546, 547, 550, 551, 566, 580, 585, 604, 438, 409, 597, 596, 598]]
  ].forEach(function (g) { g[1].forEach(function (id) { CAP[id] = g[0]; }); });
  var CATEGORY = { 2: 'Motorcycle', 5: 'Small car', 8: 'Sedan', 12: 'SUV', 20: 'Van', 30: 'Truck' };
  function capacityOf(car) {
    if (!car) return 0; var t = String(car.type || '').toLowerCase();
    if (t === 'boat' || t === 'trailer') return 0;
    if (t === 'bike' || t === 'bmx' || t === 'quad') return 2;
    var m = car.modelId; if (CAP[m]) return CAP[m];
    var n = String(car.name || car.modelName || m || '').toLowerCase();
    if (/truck|tanker|linerun|roadtrain|flatbed|dumper/.test(n)) return 30; if (/van|burrito|rumpo|pony|boxville|mule/.test(n)) return 20;
    if (/huntley|landstalker|rancher|mesa|patriot|sandking/.test(n)) return 12; if (/bike|pcj|fcr|nrg|sanchez|freeway|faggio/.test(n)) return 2;
    return 5;
  }
  var vSeq = 0, vMap = typeof WeakMap !== 'undefined' ? new WeakMap() : null;
  function carPos(c) { try { var t = c.car && c.car.body ? c.car.body.translation() : c.body ? c.body.translation() : null; return t ? { x: t.x, y: t.y, z: t.z } : null; } catch (e) { return null; } }
  function vehicleIdOf(car) {
    if (car.id != null) return 'VEH-' + car.id;
    if (car.__rrSlotsId) return car.__rrSlotsId;
    var id = null, p = carPos(car), ar = area();
    // a car parked where a stored car was left (same model, within 6 m) gets its storage back after a reload
    if (p) Object.keys(S.vehicles).forEach(function (k) { var v = S.vehicles[k]; if (!id && v.modelId === car.modelId && v.last && v.last.area === ar && dist2(v.last, p) < 36 && !v.bound) id = k; });
    if (!id) id = 'VEH-R' + Date.now().toString(36) + (++vSeq);
    try { car.__rrSlotsId = id; } catch (e) { } if (vMap) try { vMap.set(car, id); } catch (e) { }
    if (S.vehicles[id]) S.vehicles[id].bound = true;
    return id;
  }
  function storageFor(car, create) {
    var cap = capacityOf(car); if (!cap) return null;
    var id = vehicleIdOf(car), st = S.vehicles[id];
    if (!st && create) { st = S.vehicles[id] = { vehicleId: id, ownerId: null, maxSlots: cap, items: [], locked: false, modelId: car.modelId, last: null, bound: true }; for (var i = 0; i < cap; i++) st.items.push(null); }
    return st || null;
  }
  function canAccessVehicle(st) {
    if (!st) return 'NO_STORAGE';
    if (st.locked && st.ownerId && st.ownerId !== PLAYER_ID) return 'LOCKED';
    var v = validate('vehicle.access', { storage: st }); return v;
  }
  var cur = { car: null, st: null }; // vehicle storage currently open
  function accessVehicle(car) {
    if (inCar()) { toast('Step out of the vehicle to open its storage', 'err'); return { ok: false, code: 'IN_VEHICLE' }; }
    var p = pos(), cp = carPos(car); if (p && cp && dist2(p, cp) > VEH_R * VEH_R) return { ok: false, code: 'TOO_FAR' };
    var st = storageFor(car, true); if (!st) { toast('This vehicle has no storage', 'err'); return { ok: false, code: 'NO_STORAGE' }; }
    var acc = canAccessVehicle(st); if (acc !== true) { toast(acc === 'LOCKED' ? 'VEHICLE LOCKED' : 'Access denied', 'err'); return { ok: false, code: acc }; }
    if (!st.ownerId) st.ownerId = PLAYER_ID; // first owner: the local player
    if (cp) st.last = { x: cp.x, z: cp.z, area: area() };
    cur.car = car; cur.st = st; save(); open(); return { ok: true, storage: st };
  }
  function closeVehicle() { cur.car = null; cur.st = null; try { if (isOpen()) render(); } catch (e) { } }
  function setLocked(on) { if (!cur.st) return false; if (cur.st.ownerId && cur.st.ownerId !== PLAYER_ID) return false; cur.st.locked = !!on; fire(); return true; }

  // ------------------------------------------------------------------ atomic transfer manager
  var _failCommit = false; // test hook: makes the next commit throw to prove the rollback
  function transfer(from, slot, to) { // from/to: 'inv' | 'veh'
    if (from === to || (from !== 'inv' && from !== 'veh') || (to !== 'inv' && to !== 'veh')) return { ok: false, code: 'BAD_ROUTE' };
    var st = cur.st; if (!st) return { ok: false, code: 'NO_VEHICLE_OPEN' };
    var src = from === 'inv' ? invItems() : st.items, dst = to === 'inv' ? invItems() : st.items, it = src[slot];
    // 1. validate everything before touching anything
    if (!it) return { ok: false, code: 'EMPTY_SLOT' };
    var d = def(it.itemId); if (to === 'veh' && (!d || !d.storable)) return { ok: false, code: 'NOT_STORABLE' };
    var acc = canAccessVehicle(st); if (acc !== true) { toast(acc === 'LOCKED' ? 'VEHICLE LOCKED' : 'Access denied', 'err'); return { ok: false, code: acc }; }
    var cp = cur.car && carPos(cur.car), p = pos(); if (cp && p && dist2(p, cp) > VEH_CLOSE_R * VEH_CLOSE_R) { closeVehicle(); return { ok: false, code: 'TOO_FAR' }; }
    if (!canAccept(dst, it)) { toast(to === 'veh' ? 'VEHICLE STORAGE FULL' : 'INVENTORY FULL', 'err'); return { ok: false, code: to === 'veh' ? 'VEHICLE_FULL' : 'INVENTORY_FULL' }; }
    var v = validate('transfer', { from: from, to: to, item: it, storage: st }); if (v !== true) return { ok: false, code: v };
    // 2. commit on a snapshot; restore it if anything throws
    var wasEq = from === 'inv' && S.inv.equippedItemId === it.instanceId;
    if (wasEq) unequip(true); // pulls the gun out of the player's hands first so its ammo is saved in the snapshot
    var snapInv = clone(S.inv), snapSt = clone(st.items);
    try {
      src[slot] = null; put(dst, it);
      if (_failCommit) { _failCommit = false; throw new Error('SIMULATED_COMMIT_FAILURE'); }
      if (countItems(invItems()) > MAX_SLOTS) throw new Error('INVARIANT');
    } catch (e) {
      S.inv.items = snapInv.items; S.inv.equippedItemId = snapInv.equippedItemId; st.items = snapSt;
      if (wasEq) { var j = findInv(it.instanceId); if (j >= 0) equip(j); }
      save(); toast('Transfer failed, nothing was moved', 'err'); return { ok: false, code: 'ROLLED_BACK', error: String(e.message || e) };
    }
    toast((to === 'veh' ? 'Stored ' : 'Took ') + d.name, 'ok', 1100); fire(); return { ok: true };
  }

  // ------------------------------------------------------------------ 3D props for world drops (cached geometry + materials)
  var GEO = {}, MAT = {}, worldMesh = {}, worldInt = {};
  function geo(k, TH) {
    if (GEO[k]) return GEO[k];
    GEO[k] = k === 'weapon' ? new TH.BoxGeometry(0.75, 0.07, 0.18) : k === 'ring' ? new TH.RingGeometry(0.5, 0.58, 48) : new TH.BoxGeometry(0.32, 0.2, 0.26);
    return GEO[k];
  }
  function mat(k, color, TH) {
    if (MAT[k]) return MAT[k];
    MAT[k] = k.indexOf('ring') === 0 ? new TH.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.71, side: TH.DoubleSide, depthWrite: false })
      : new TH.MeshStandardMaterial({ color: color, roughness: 0.7, metalness: k === 'weapon' ? 0.6 : 0.05 });
    return MAT[k];
  }
  function spawnMesh(rec) {
    var TH = T(), sc = null; try { sc = A().scene && A().scene(); } catch (e) { } if (!TH || !sc || worldMesh[rec.instanceId]) return;
    var d = def(rec.item.itemId) || {}, isW = d.shape === 'weapon', g = new TH.Group();
    var box = new TH.Mesh(geo(isW ? 'weapon' : 'box', TH), mat(isW ? 'weapon' : 'item-' + d.id, d.color || 0x8a6a3e, TH)); box.position.y = isW ? 0.04 : 0.1; box.castShadow = true; g.add(box);
    var ring = new TH.Mesh(geo('ring', TH), mat('ring-pick', 0xff3030, TH)); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.02; g.add(ring);
    g.position.set(rec.x, rec.y, rec.z); g.rotation.y = rec.r || 0; g.userData.rrSlotsDrop = rec.instanceId; sc.add(g); worldMesh[rec.instanceId] = g;
  }
  function killWorld(id) {
    var g = worldMesh[id]; if (g) { try { if (g.parent) g.parent.remove(g); g.clear && g.clear(); } catch (e) { } delete worldMesh[id]; } // shared geometry/material stay cached
    if (worldInt[id]) { try { RPF().interactions.unregister('slots-pick-' + id); } catch (e) { } delete worldInt[id]; }
  }
  function streamWorld() {
    var p = pos(), ar = area(), keep = {};
    if (p) S.drops.forEach(function (rec) {
      if (rec.area != null && ar != null && rec.area !== ar) return;
      if (dist2(rec, p) > STREAM_R * STREAM_R) return;
      keep[rec.instanceId] = 1; spawnMesh(rec);
      if (!worldInt[rec.instanceId] && RPF() && RPF().interactions) {
        var d = def(rec.item.itemId) || { name: rec.item.itemId };
        try {
          var r = RPF().interactions.register({ id: 'slots-pick-' + rec.instanceId, x: rec.x, y: -rec.z, category: 'pickup', name: d.name, label: 'PICK UP ' + String(d.name).toUpperCase(), distance: PICK_R, repeatable: true, run: function () { pickup(rec.instanceId); } });
          if (!r || r.ok !== false) worldInt[rec.instanceId] = 1;
        } catch (e) { }
      }
    });
    Object.keys(worldMesh).concat(Object.keys(worldInt)).forEach(function (id) { if (!keep[id]) killWorld(id); });
  }
  function nearestDrop() {
    var p = pos(), ar = area(), best = null, bd = PICK_R * PICK_R; if (!p) return null;
    S.drops.forEach(function (r) { if (r.area != null && ar != null && r.area !== ar) return; var d = dist2(r, p); if (d <= bd && Math.abs((r.y || 0) - p.y) < 3) { bd = d; best = r; } });
    return best;
  }
  function nearestCar() {
    if (inCar()) return null; var l = []; try { l = A().rrCarsNear ? A().rrCarsNear(VEH_R + 2) : []; } catch (e) { }
    for (var i = 0; i < l.length; i++) { var c = l[i].car || l[i]; if (l[i].distance <= VEH_R && capacityOf(c) > 0) return c; }
    return null;
  }

  // ------------------------------------------------------------------ UI (left: 5 slots · center: selected item · right: vehicle storage)
  var root = null, sel = { side: 'inv', idx: 0 }, inspect = false, touchBtns = null, ownPrompt = null;
  var CSS = '#rr-slots{position:fixed;left:50%;bottom:4vh;transform:translateX(-50%) translateY(8px);opacity:0;transition:opacity .14s,transform .14s;z-index:9500;width:min(1000px,96vw);max-height:72vh;display:grid;grid-template-columns:1fr 1.15fr 1fr;gap:10px;font:13px/1.35 system-ui,Segoe UI,Arial,sans-serif;color:#e9edf2;pointer-events:auto}' +
    '#rr-slots.on{opacity:1;transform:translateX(-50%)}#rr-slots .sec{background:rgba(12,14,18,.82);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);border:1px solid rgba(255,255,255,.08);border-radius:10px;padding:10px;overflow:auto;max-height:70vh}' +
    '#rr-slots h3{margin:0 0 8px;font-size:11px;letter-spacing:.14em;color:#9fb0c2;font-weight:700;display:flex;justify-content:space-between}#rr-slots .slot{display:flex;align-items:center;gap:9px;min-height:44px;padding:6px 8px;margin-bottom:6px;border-radius:7px;background:rgba(255,255,255,.04);border:1px solid transparent;cursor:pointer}' +
    '#rr-slots .slot.pocket{padding:4px 8px;font-size:12px}#rr-slots .slot.pocket button{padding:3px 7px;font-size:10px}#rr-slots .sec h3+h3,#rr-slots .slot+h3{margin-top:12px}' +
    '#rr-slots .slot.sel{border-color:#4fc3ff;background:rgba(79,195,255,.12)}#rr-slots .slot.empty{color:#66717d}#rr-slots .ic{width:30px;text-align:center;font-size:20px}#rr-slots .k{font-size:10px;color:#7c8a99;width:12px}#rr-slots .nm{flex:1}#rr-slots .cat{font-size:10px;color:#8fa2b5;text-transform:uppercase;letter-spacing:.08em}#rr-slots .eq{font-size:10px;color:#7dff9a}' +
    '#rr-slots .acts{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}#rr-slots button{min-height:38px;padding:0 12px;border-radius:7px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.07);color:#e9edf2;font:700 11px system-ui,Arial;letter-spacing:.08em;cursor:pointer}#rr-slots button:hover{background:rgba(79,195,255,.22)}#rr-slots button.danger:hover{background:rgba(255,90,79,.3)}' +
    '#rr-slots .big{font-size:40px;text-align:center;margin:6px 0}#rr-slots .title{font-size:17px;font-weight:700;text-align:center}#rr-slots .desc{color:#b9c4cf;margin-top:6px}#rr-slots .meta{margin-top:8px;font-size:12px;color:#9fb0c2}#rr-slots .muted{color:#7c8a99;font-size:12px}' +
    '@media (max-width:760px){#rr-slots{grid-template-columns:1fr;bottom:2vh;max-height:84vh;overflow:auto}#rr-slots .sec{max-height:none}}' +
    '#rr-slots-touch{position:fixed;right:14px;bottom:38%;z-index:9400;display:flex;flex-direction:column;gap:8px}#rr-slots-touch button{width:56px;height:56px;border-radius:50%;border:1px solid rgba(255,255,255,.2);background:rgba(12,14,18,.7);color:#fff;font:700 10px system-ui;display:none}' +
    '#rr-slots-prompt{position:fixed;left:50%;bottom:16vh;transform:translateX(-50%);z-index:9300;background:rgba(12,14,18,.8);color:#fff;padding:7px 14px;border-radius:7px;font:700 12px system-ui;letter-spacing:.08em;display:none}';
  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function btn(label, fn, cls) { var b = el('button', cls || '', label); b.onclick = function (ev) { try { ev && ev.stopPropagation && ev.stopPropagation(); } catch (e) { } fn(); }; return b; }
  function ensureCss() { if (document.getElementById && document.getElementById('rr-slots-css')) return; var s = el('style'); s.id = 'rr-slots-css'; s.textContent = CSS; (document.head || document.documentElement).appendChild(s); }
  function isOpen() { return !!(root && root.parentNode); }
  function open() {
    if (isOpen()) { render(); return; } ensureCss(); refreshAmmo();
    root = el('div'); root.id = 'rr-slots'; document.body.appendChild(root);
    try { UI() && UI().open && UI().open('rr-slots', { onClose: function () { teardown(); }, esc: function () { if (inspect) { inspect = false; render(); return true; } return false; } }); } catch (e) { }
    try { document.exitPointerLock && document.exitPointerLock(); } catch (e) { }
    render(); setTimeout(function () { if (root) root.className = 'on'; }, 10);
  }
  function teardown() { if (root && root.parentNode) root.parentNode.removeChild(root); root = null; inspect = false; cur.car = null; cur.st = null; }
  function close() { if (!isOpen()) return; try { if (UI() && UI().isOpen && UI().isOpen('rr-slots')) return UI().close('rr-slots'); } catch (e) { } teardown(); }
  function toggle() { if (isOpen()) close(); else open(); }
  function selItem() { var a = sel.side === 'veh' ? (cur.st ? cur.st.items : []) : invItems(); return a[sel.idx] || null; }
  function slotRow(it, i, side, keyLbl) {
    var d = it ? def(it.itemId) : null, r = el('div', 'slot' + (it ? '' : ' empty') + (sel.side === side && sel.idx === i ? ' sel' : ''));
    r.appendChild(el('span', 'k', keyLbl)); r.appendChild(el('span', 'ic', d ? d.icon : '·'));
    var nm = el('span', 'nm'); nm.appendChild(el('div', '', d ? d.name + (it.quantity > 1 ? ' ×' + it.quantity : '') : 'Empty'));
    if (d) nm.appendChild(el('div', 'cat', d.category + (isWeaponItem(it) ? ' · ' + ((it.metadata.clip | 0) + (it.metadata.reserve | 0)) + ' rds' : '')));
    r.appendChild(nm); if (it && side === 'inv' && S.inv.equippedItemId === it.instanceId) r.appendChild(el('span', 'eq', 'EQUIPPED'));
    r.onclick = function () { sel = { side: side, idx: i }; inspect = false; render(); };
    return r;
  }
  // v33: the old pockets/weight panel was merged in here, so TAB is the one inventory.
  // Food, drinks, tools and other RP items still live in RRInventory; this lists them with USE / DROP / PICK UP.
  function OI() { return window.RRInventory; }
  function pocketsSection(L) {
    var I = OI(); if (!I || !I.list) return;
    var rows = []; try { rows = I.list().filter(function (e) { return e && e.kind !== 'weapon'; }); } catch (e) { }
    var near = []; try { near = I.nearby ? I.nearby() : []; } catch (e) { }
    var h = el('h3'); h.appendChild(el('span', '', 'POCKETS'));
    try { h.appendChild(el('span', '', (+I.weight()).toFixed(1) + ' / ' + I.maxWeight() + ' kg')); } catch (e) { }
    L.appendChild(h);
    if (!rows.length) L.appendChild(el('div', 'muted', 'Nothing in your pockets.'));
    rows.slice(0, 24).forEach(function (e) {
      var r = el('div', 'slot pocket'); r.appendChild(el('span', 'ic', e.icon || '·'));
      r.appendChild(el('span', 'nm', (e.name || e.ref) + (e.qty > 1 ? ' ×' + e.qty : '')));
      r.appendChild(btn('USE', function () { try { I.use(e.ref); } catch (x) { } render(); }));
      r.appendChild(btn('DROP', function () { try { I.drop(e.ref, 1); } catch (x) { } render(); }, 'danger'));
      L.appendChild(r);
    });
    near.slice(0, 4).forEach(function (d) {
      var r = el('div', 'slot pocket'); r.appendChild(el('span', 'ic', d.icon || '⬇'));
      r.appendChild(el('span', 'nm', 'On the ground: ' + (d.qty > 1 ? d.qty + '× ' : '') + (d.name || 'item')));
      r.appendChild(btn('PICK UP', function () { try { I.pickup(d.uid, 9999); } catch (x) { } render(); })); L.appendChild(r);
    });
  }
  var pocketsHooked = false;
  function hookPockets() { if (pocketsHooked) return; var I = OI(); if (I && I.onChange) { pocketsHooked = true; I.onChange(function () { if (isOpen()) render(); }); } }
  function render() {
    hookPockets();
    if (!root) return; root.innerHTML = '';
    var L = el('div', 'sec'), C = el('div', 'sec'), R = el('div', 'sec'), h;
    h = el('h3'); h.appendChild(el('span', '', 'INVENTORY')); h.appendChild(el('span', '', countItems(invItems()) + ' / ' + MAX_SLOTS)); L.appendChild(h);
    invItems().forEach(function (it, i) { L.appendChild(slotRow(it, i, 'inv', String(i + 1))); });
    var un = untrackedWeapons(); if (un.length) {
      L.appendChild(el('div', 'muted', 'In your weapon wheel (not in a slot):'));
      un.slice(0, 6).forEach(function (o) { var d = def('w:' + o.id); var r = el('div', 'slot'); r.appendChild(el('span', 'ic', d.icon)); r.appendChild(el('span', 'nm', d.name)); r.appendChild(btn('PUT IN SLOT', function () { adoptWeapon(o.id); })); L.appendChild(r); });
    }
    pocketsSection(L);
    // center: selected item
    var it = selItem(), d = it ? def(it.itemId) : null;
    h = el('h3'); h.appendChild(el('span', '', 'SELECTED ITEM')); h.appendChild(btn('CLOSE', close)); C.appendChild(h);
    if (!it) C.appendChild(el('div', 'muted', 'Select a slot. Walk up to items in the world and press E to pick them up.'));
    else {
      C.appendChild(el('div', 'big', d.icon)); C.appendChild(el('div', 'title', d.name)); C.appendChild(el('div', 'cat', d.category));
      C.appendChild(el('div', 'desc', d.description));
      if (isWeaponItem(it)) C.appendChild(el('div', 'meta', 'Ammo: ' + (it.metadata.clip | 0) + ' in clip · ' + (it.metadata.reserve | 0) + ' reserve'));
      if (inspect) C.appendChild(el('div', 'meta', 'Quantity ' + it.quantity + (d.stackable ? ' (stacks to ' + d.maxStack + ')' : '') + ' · ' + [d.droppable ? 'droppable' : 'cannot drop', d.storable ? 'storable' : 'cannot store', d.usable ? 'usable' : '', d.equippable ? 'equippable' : ''].filter(Boolean).join(' · ')));
      var acts = el('div', 'acts'), i2 = sel.idx;
      if (sel.side === 'inv') {
        if (d.equippable) acts.appendChild(S.inv.equippedItemId === it.instanceId ? btn('UNEQUIP', function () { unequip(); }) : btn('EQUIP', function () { equip(i2); }));
        if (d.usable) acts.appendChild(btn('USE', function () { use(i2); }));
        if (d.droppable) acts.appendChild(btn('DROP [G]', function () { drop(i2); }, 'danger'));
        if (cur.st && d.storable) acts.appendChild(btn('STORE IN VEHICLE', function () { transfer('inv', i2, 'veh'); }));
      } else acts.appendChild(btn('MOVE TO INVENTORY', function () { transfer('veh', i2, 'inv'); }));
      acts.appendChild(btn(inspect ? 'HIDE DETAILS' : 'INSPECT', function () { inspect = !inspect; render(); }));
      C.appendChild(acts);
    }
    // right: vehicle storage
    h = el('h3'); h.appendChild(el('span', '', 'VEHICLE STORAGE'));
    if (cur.st) h.appendChild(el('span', '', countItems(cur.st.items) + ' / ' + cur.st.maxSlots)); R.appendChild(h);
    if (!cur.st) R.appendChild(el('div', 'muted', 'Stand next to a vehicle and press E (ACCESS VEHICLE STORAGE) to use its storage. Bikes 2 · small cars 5 · sedans 8 · SUVs 12 · vans 20 · trucks 30.'));
    else {
      R.appendChild(el('div', 'muted', (CATEGORY[cur.st.maxSlots] || 'Vehicle') + (cur.st.locked ? ' · locked' : ' · unlocked')));
      cur.st.items.forEach(function (x, i) { R.appendChild(slotRow(x, i, 'veh', '')); });
      var a2 = el('div', 'acts'); a2.appendChild(btn(cur.st.locked ? 'UNLOCK' : 'LOCK', function () { setLocked(!cur.st.locked); }));
      a2.appendChild(btn('CLOSE STORAGE', function () { closeVehicle(); sel = { side: 'inv', idx: 0 }; render(); })); R.appendChild(a2);
    }
    root.appendChild(L); root.appendChild(C); root.appendChild(R);
  }

  // touch buttons + fallback prompt
  var isTouch = false; try { isTouch = ('ontouchstart' in window) || (window.matchMedia && window.matchMedia('(pointer:coarse)').matches); } catch (e) { }
  function ensureTouch() {
    if (touchBtns || !isTouch || !document.body) return; ensureCss();
    touchBtns = el('div'); touchBtns.id = 'rr-slots-touch';
    touchBtns.bag = btn('🎒 BAG', toggle); touchBtns.act = btn('PICK UP', function () { interact(); });
    touchBtns.appendChild(touchBtns.act); touchBtns.appendChild(touchBtns.bag); document.body.appendChild(touchBtns);
  }
  function interact() {
    var dr = nearestDrop(); if (dr) return pickup(dr.instanceId);
    var c = nearestCar(); if (c) return accessVehicle(c);
    return { ok: false, code: 'NOTHING_NEAR' };
  }

  // ------------------------------------------------------------------ tick: streaming, vehicle prompt, auto-close
  function vehInteraction(c) {
    var I = RPF() && RPF().interactions; if (!I) return;
    var r = I.get && I.get('slots-vehicle');
    if (!r) { try { I.register({ id: 'slots-vehicle', x: 0, y: 0, category: 'vehicle', name: 'Vehicle storage', label: 'ACCESS VEHICLE STORAGE', distance: VEH_R, repeatable: true, run: function () { var cc = nearestCar(); if (cc) accessVehicle(cc); } }); } catch (e) { } r = I.get && I.get('slots-vehicle'); }
    if (!r) return;
    if (c) { var p = carPos(c); if (p) { r.x = p.x; r.y = -p.z; } var st = storageFor(c, false); r.label = st && st.locked && st.ownerId !== PLAYER_ID ? 'VEHICLE LOCKED' : 'ACCESS VEHICLE STORAGE'; }
    if (r.enabled !== !!c) { try { I.enable('slots-vehicle', !!c); } catch (e) { r.enabled = !!c; } }
  }
  function tick() {
    if (!started()) return;
    streamWorld();
    var c = isOpen() ? null : nearestCar(); vehInteraction(c);
    if (cur.st && cur.car) { var cp = carPos(cur.car), p = pos(); if (inCar() || (cp && p && dist2(cp, p) > VEH_CLOSE_R * VEH_CLOSE_R)) { closeVehicle(); toast('Vehicle storage closed (out of range)', '', 1400); } }
    if (S.inv.equippedItemId && Math.random() < 0.25) refreshAmmo();
    var dr = isOpen() ? null : nearestDrop(), label = dr ? 'PICK UP ' + String((def(dr.item.itemId) || {}).name || '').toUpperCase() : c ? 'ACCESS VEHICLE STORAGE' : '';
    if (!(RPF() && RPF().interactions)) {
      if (!ownPrompt && document.body) { ensureCss(); ownPrompt = el('div'); ownPrompt.id = 'rr-slots-prompt'; document.body.appendChild(ownPrompt); }
      if (ownPrompt) { ownPrompt.textContent = '[ ' + KEYS.interact.replace('Key', '') + ' ] ' + label; ownPrompt.style.display = label ? 'block' : 'none'; }
    }
    ensureTouch(); if (touchBtns) { touchBtns.bag.style.display = inCar() ? 'none' : 'block'; touchBtns.act.textContent = dr ? 'PICK UP' : 'TRUNK'; touchBtns.act.style.display = label ? 'block' : 'none'; }
  }
  function seedStarter() { // one-time starter items next to the player so the system can be tried at once
    if (S.seeded) return; var p = pos(); if (!p) return; S.seeded = true;
    [['flashlight', 2.2, 1.2], ['ammo_box', 2.2, -1.2]].forEach(function (s) { var x = p.x + s[1], z = p.z + s[2]; placeDrop(makeItem(s[0], 1, {}), { x: x, z: z, y: groundAt(x, z, p.y), exact: true }); });
    fire(); toast('A few items were left near you. Walk up and press E to pick them up · TAB = inventory', '', 4500);
  }
  function cfgStartMedkits() { try { var c = window.RRItemsConfig; if (c && c.medkits && c.medkits.startCount != null) return Math.max(0, c.medkits.startCount | 0); } catch (e) { } return 2; }
  function giveStarterKit() { // v32: every player starts with N medkits (default 2) in the inventory, once per save
    if (S.starterKit) return false; var n = cfgStartMedkits(), p = pos(), given = 0, dropped = 0;
    for (var i = 0; i < n; i++) {
      var it = makeItem('medkit', 1, { starter: true });
      if (canAccept(invItems(), it)) { put(invItems(), it); given++; }
      else if (p) { var x = p.x + 1.6, z = p.z + i * 0.8; placeDrop(it, { x: x, z: z, y: groundAt(x, z, p.y), exact: true }); dropped++; }
    }
    S.starterKit = true; fire();
    if (n) toast('Starter kit: ' + given + ' medkit' + (given === 1 ? '' : 's') + ' in your inventory' + (dropped ? ' (' + dropped + ' left on the ground, inventory full)' : '') + ' · TAB = inventory', '', 4000);
    return true;
  }
  function restoreEquipped() { // after a reload the equipped gun goes back into the game's hands with its ammo
    var it = equippedItem(); if (!it) { S.inv.equippedItemId = null; return; }
    if (isWeaponItem(it)) { if (!gameOwns(it.metadata.weaponId)) giveToGame(it); } else if (it.itemId === 'flashlight') torchSet(true);
  }

  // ------------------------------------------------------------------ keys
  // v33: the separate "I" inventory is gone. TAB opens this panel (the RP framework routes TAB here; this
  // fallback only fires if the framework is missing). I is left alone on foot and stays the engine key in cars.
  var KEYS = { open: 'Tab', interact: 'KeyE', drop: 'KeyG' }; try { var kk = JSON.parse(localStorage.getItem(KEY + '.keys')); if (kk) for (var q in kk) KEYS[q] = kk[q]; } catch (e) { }
  if (KEYS.open === 'KeyI') KEYS.open = 'Tab'; // migrate old saved binding
  function ownsKeyI() { return false; }
  window.addEventListener('keydown', function (e) {
    if (e.repeat || typing(e) || e.ctrlKey || e.metaKey || e.altKey || !started()) return;
    var top = null; try { top = UI() && UI().top && UI().top(); } catch (x) { }
    var other = top && top !== 'rr-slots';
    var fwTab = KEYS.open === 'Tab' && RPF() && RPF().config && RPF().config.tabInventory; // the framework owns TAB when present
    if (e.code === KEYS.open && !fwTab && !inCar() && !other) { e.preventDefault(); e.stopImmediatePropagation(); return toggle(); }
    if (isOpen()) {
      var n = /^Digit([1-5])$/.exec(e.code);
      if (n) { e.preventDefault(); e.stopImmediatePropagation(); sel = { side: 'inv', idx: +n[1] - 1 }; inspect = false; return render(); }
      if (e.code === KEYS.drop) { e.preventDefault(); e.stopImmediatePropagation(); if (sel.side === 'inv') drop(sel.idx); return; }
      return;
    }
    if (other || inCar()) return;
    // the RP framework handles E for registered interactions; this fallback only runs without it (or a custom key)
    if (e.code === KEYS.interact && (!(RPF() && RPF().interactions) || KEYS.interact !== 'KeyE')) { var r = interact(); if (r && r.code !== 'NOTHING_NEAR') { e.preventDefault(); e.stopImmediatePropagation(); } }
  }, true);

  // ------------------------------------------------------------------ terminal
  var TERM = [['slots'], 'slots [open|list|give <item>|spawn <item>|weapons|car|lock|unlock|key <action> <code>|clear-drops|old]', '5-slot inventory, world pickups and vehicle storage', function (args) {
    var a = (args && args.length ? args : ['open']).map(String), c = a[0];
    if (c === 'open') { open(); return 'Inventory opened'; }
    if (c === 'list') return invItems().map(function (it, i) { return (i + 1) + '. ' + (it ? def(it.itemId).name + (it.quantity > 1 ? ' ×' + it.quantity : '') + (S.inv.equippedItemId === it.instanceId ? ' (equipped)' : '') : 'Empty'); }).join('\n');
    if (c === 'give') { var g = addToInventory(a[1], +a[2] || 1); return g.ok ? 'Added ' + def(a[1]).name : 'Not added: ' + g.code; }
    if (c === 'spawn') { var s = spawn(a[1]); return s.ok ? 'Placed ' + def(a[1]).name + ' near you' : 'Not placed: ' + s.code; }
    if (c === 'items') return Object.keys(DEFS).join(', ') + ', w:<weaponId>';
    if (c === 'weapons') { var t = weaponTable(); return Object.keys(t).map(function (k) { return 'w:' + k + ' ' + t[k].name; }).join('\n') || 'Weapon table not available'; }
    if (c === 'car') { var nc = nearestCar(); if (!nc) return 'No vehicle with storage within ' + VEH_R + ' m'; var r = accessVehicle(nc); return r.ok ? 'Vehicle storage opened' : 'Denied: ' + r.code; }
    if (c === 'lock' || c === 'unlock') return setLocked(c === 'lock') ? 'Vehicle ' + c + 'ed' : 'Open the storage of your own vehicle first';
    if (c === 'key' && KEYS[a[1]] && a[2]) { KEYS[a[1]] = a[2]; try { localStorage.setItem(KEY + '.keys', JSON.stringify(KEYS)); } catch (e) { } return a[1] + ' key = ' + a[2]; }
    if (c === 'clear-drops') { S.drops.slice().forEach(function (r) { killWorld(r.instanceId); }); S.drops = []; fire(); return 'World drops cleared'; }
    if (c === 'old') return 'The old pockets panel was merged into the TAB inventory in v33';
    return TERM[1];
  }];
  if (window.RRTerminal && window.RRTerminal.cmd) window.RRTerminal.cmd.apply(null, TERM); else (window.__RR_TERM_QUEUE = window.__RR_TERM_QUEUE || []).push(TERM);

  // ------------------------------------------------------------------ boot
  load();
  var booted = false;
  setInterval(function () { try { if (!started()) return; if (!booted) { booted = true; restoreEquipped(); giveStarterKit(); seedStarter(); } tick(); } catch (e) { } }, 250);
  try { if (window.RRRP && window.RRRP.addMenu) window.RRRP.addMenu('Inventory (Tab)', open, 1); } catch (e) { }

  window.RRSlots = {
    version: VERSION, maxSlots: MAX_SLOTS, keys: KEYS,
    open: open, close: close, toggle: toggle, isOpen: isOpen, ownsKeyI: ownsKeyI,
    define: define, def: def, definitions: function () { return Object.keys(DEFS).map(function (k) { return DEFS[k]; }); },
    inventory: function () { refreshAmmo(); return clone(S.inv); }, add: addToInventory,
    equip: equip, unequip: unequip, equipped: function () { var it = equippedItem(); return it ? clone(it) : null; }, use: use,
    drop: drop, pickup: pickup, spawn: spawn, drops: function () { return clone(S.drops); }, nearestDrop: nearestDrop, interact: interact,
    adoptWeapon: adoptWeapon, untrackedWeapons: untrackedWeapons,
    capacityOf: capacityOf, accessVehicle: accessVehicle, closeVehicle: closeVehicle, vehicle: function () { return cur.st ? clone(cur.st) : null; },
    vehicles: function () { return clone(S.vehicles); }, setLocked: setLocked,
    store: function (slot) { return transfer('inv', slot, 'veh'); }, retrieve: function (slot) { return transfer('veh', slot, 'inv'); }, transfer: transfer,
    setValidator: function (fn) { validator = typeof fn === 'function' ? fn : null; },
    onChange: function (f) { if (typeof f === 'function') listeners.push(f); },
    save: save, _reloadFromStorage: function () { load(); cur.car = null; cur.st = null; }, _failNextCommit: function () { _failCommit = true; }, _tick: tick, _starterKit: giveStarterKit
  };
})();
