/* Realism Roleplay v29: RP Framework (GTA SA Full Roleplay Layout & Systems Schematic v1.0)
   ---------------------------------------------------------------------------------------
   Layers (schematic section 1):
     WORLD             : interaction points, police station markers, cells, vehicles, NPC entities (game engine)
     GAMEPLAY SERVICES : InteractionRegistry, InventoryService, LoadoutService, BusinessService, NpcRegistry,
                         DialogueService, IncidentService, CommsService (dispatch), SeatService, CustodyService
     PRESENTATION      : HUD mode manager + RP HUD strips, prompts, panels (talk, booking desk, vehicle, radio)
   Rule: the UI never edits saved data. Every panel button calls a service request; the service validates,
   commits once (atomic, rolled back on error) and persists. All law-enforcement mechanics are fictional gameplay.

   Public API: window.RRFramework  (terminal: `rpf help`)
*/
(function () {
  'use strict';
  if (window.RRFramework) return;
  var VERSION = '33'; // v33: TAB opens the single inventory (RRSlots, which now also lists pockets)
  var A = function () { return window.__WG_API; };
  var R = function () { return window.RRUI; };
  var LS = (function () { try { return window.localStorage; } catch (e) { return null; } })();
  var KEY = 'rr.rpf.db', CFG_KEY = 'rr.rpf.cfg';

  // ------------------------------------------------------------------ config (player-tunable, persisted)
  var CFG = {
    tabInventory: true,        // TAB toggles inventory (game's own Tab action still works while driving)
    tabInVehicle: false,
    talk: true,                // E to talk to the nearest NPC
    talkRange: 2.6,
    vehicleKey: 'Backslash',   // vehicle interaction panel (rebindable: rpf set vehicleKey KeyJ)
    radioKey: 'Period',        // radio / dispatch panel
    hudScale: 1, hudOpacity: 1, hudSafeArea: 12, hudFadeIdle: true,
    rearMiddleSeat: false,     // vehicles in SA have 4 seats; enable only for custom vans
    leaveRole: 'locker',       // 'locker' (temp equipment kept in role locker) or 'remove'
    ambientChatter: true,
    placementTimeoutMs: 4000,
    cellsPerStation: 6
  };
  (function () { try { var s = LS && JSON.parse(LS.getItem(CFG_KEY) || 'null'); if (s) for (var k in s) if (k in CFG) CFG[k] = s[k]; } catch (e) { } })();
  function saveCfg() { try { LS && LS.setItem(CFG_KEY, JSON.stringify(CFG)); } catch (e) { } }
  var clock = { now: function () { return Date.now(); } };

  // ------------------------------------------------------------------ data model (schematic section 16)
  function emptyDb() {
    return {
      v: 1, seq: {},
      characters: {},          // character_id -> {name, job, grade, outfit, updated_at}
      npcs: {},                // npc_id -> NPCS row
      npc_memory: {},          // npc_id -> NPC_MEMORY row
      incidents: {},           // incident_id -> INCIDENTS row
      participants: [],        // INCIDENT_PARTICIPANTS {incident_id, npc_id, role}
      bookings: {},            // booking_id -> BOOKINGS row
      cells: {},               // cell_id -> {cell_id, station_id, label, door, occupant_npc_id, x, y}
      seats: {},               // vehicle_id:seat_index -> VEHICLE_SEATS row
      transactions: {},        // tx_id -> business transaction record
      messages: [],            // persisted important comms
      issued: {},              // role equipment issued by LoadoutService {items:{id:qty}, weapons:{id:true}, taser}
      locker: {},              // role locker contents
      roleLog: [],             // role changes
      pendingPlacements: []    // queued cell placements (station interior not loaded)
    };
  }
  var db = load();
  function load() {
    var d = null;
    try { d = LS && JSON.parse(LS.getItem(KEY) || 'null'); } catch (e) { d = null; }
    var base = emptyDb();
    if (!d || typeof d !== 'object') return base;
    for (var k in base) if (!(k in d)) d[k] = base[k];
    return d;
  }
  function persist() {
    if (db.messages.length > 200) db.messages = db.messages.slice(-200);
    var tx = Object.keys(db.transactions); if (tx.length > 300) tx.slice(0, tx.length - 300).forEach(function (k) { delete db.transactions[k]; });
    try { LS && LS.setItem(KEY, JSON.stringify(db)); } catch (e) { }
  }
  // atomic commit: everything inside fn lands together or not at all
  function commit(fn) {
    var snap = JSON.stringify(db), out;
    try { out = fn(); persist(); return out; }
    catch (e) { db = JSON.parse(snap); console.warn('[RRFramework] rolled back:', e && e.message); return { ok: false, code: 'ERROR_COMMIT', error: String(e && e.message || e) }; }
  }
  function nextId(prefix) { db.seq[prefix] = (db.seq[prefix] | 0) + 1; return prefix + '-' + String(db.seq[prefix]).padStart(5, '0'); }
  function iso() { return new Date(clock.now()).toISOString(); }

  // ------------------------------------------------------------------ small helpers
  function toast(m, k) { try { R() ? R().toast(m, k) : console.log('[RP]', m); } catch (e) { } }
  function api(name) { try { var a = A(); return a && typeof a[name] === 'function' ? a : null; } catch (e) { return null; } }
  function call(name) { var a = api(name); if (!a) return undefined; try { return a[name].apply(a, [].slice.call(arguments, 1)); } catch (e) { return undefined; } }
  function mapPos() { var p = call('position'); return p ? { x: p.x, y: -p.z } : null; }
  function dist(a, b) { return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : Infinity; }
  function inCar() { return !!call('inCar'); }
  function rpData() { try { return window.RRRP && window.RRRP.data ? window.RRRP.data() : null; } catch (e) { return null; } }
  function hash(s) { var h = 2166136261; s = String(s); for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function pick(arr, seed) { return arr[hash(seed) % arr.length]; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  // ================================================================== InteractionRegistry (section 2)
  var registry = {};
  var Interactions = {
    register: function (d) {
      if (!d || !d.id) throw new Error('interaction needs an id');
      if (registry[d.id]) return { ok: false, code: 'DUPLICATE_ID', id: d.id };
      registry[d.id] = {
        id: d.id, x: +d.x, y: +d.y, category: d.category || 'misc', name: d.name || d.id,
        label: d.label || ('Use ' + (d.name || d.id)), distance: d.distance || 2.5,
        requiredJob: d.requiredJob || null, requiredItem: d.requiredItem || null,
        actions: d.actions || [], interior: d.interior || null, business: d.business || null,
        enabled: d.enabled !== false, repeatable: d.repeatable !== false, used: false, run: d.run || null
      };
      return { ok: true, id: d.id };
    },
    unregister: function (id) { return delete registry[id]; },
    enable: function (id, on) { if (registry[id]) registry[id].enabled = on !== false; return !!registry[id]; },
    get: function (id) { return registry[id] || null; },
    list: function (cat) { return Object.keys(registry).map(function (k) { return registry[k]; }).filter(function (r) { return !cat || r.category === cat; }); },
    allowed: function (r) {
      if (!r.enabled || (!r.repeatable && r.used)) return false;
      if (r.requiredJob && !Roles.isJob(r.requiredJob)) return false;
      if (r.requiredItem && Inventory.count(r.requiredItem) < 1) return false;
      return true;
    },
    nearest: function (pos) {
      pos = pos || mapPos(); if (!pos) return null;
      var best = null, bd = Infinity;
      for (var k in registry) { var r = registry[k], d = dist(pos, r); if (d <= r.distance && d < bd && Interactions.allowed(r)) { best = r; bd = d; } }
      return best;
    },
    prompt: function (r) { return r ? '[E] ' + r.label : ''; },
    use: function (id) {
      var r = registry[id]; if (!r) return { ok: false, code: 'NOT_FOUND' };
      if (!Interactions.allowed(r)) return { ok: false, code: 'NOT_ALLOWED' };
      if (!r.repeatable) r.used = true;
      try { r.run && r.run(r); } catch (e) { console.warn('[RRFramework] interaction', id, e); }
      return { ok: true };
    }
  };

  // ================================================================== InventoryService (section 4)
  // The only code in this framework allowed to grant, remove or equip. Wraps the existing RRInventory pockets.
  var ITEM_DEFS = {
    handcuffs: { name: 'Handcuffs', category: 'Job equipment', icon: '⛓️', stack_limit: 2, usable: false, equippable: true, job_restriction: 'police', weight: 0.3, description: 'Role-issued restraints (fictional gameplay).' },
    police_radio: { name: 'Police Radio', category: 'Job equipment', icon: '📻', stack_limit: 1, usable: true, equippable: true, job_restriction: 'police', weight: 0.4, description: 'Opens the radio / dispatch panel.' },
    badge: { name: 'Badge & ID', category: 'Documents', icon: '🪪', stack_limit: 1, usable: true, equippable: false, job_restriction: 'police', weight: 0.1, description: 'Department identification.' },
    evidence_bag: { name: 'Evidence Bag', category: 'Job equipment', icon: '🛍️', stack_limit: 20, usable: false, equippable: false, job_restriction: 'police', weight: 0.05, description: 'For the evidence counter.' },
    citation_book: { name: 'Citation Book', category: 'Documents', icon: '📒', stack_limit: 1, usable: false, equippable: false, job_restriction: 'police', weight: 0.2, description: 'Traffic stop paperwork.' },
    donut: { name: 'Donut', category: 'Food and drink', icon: '🍩', stack_limit: 10, usable: true, food: 15, weight: 0.1, description: 'Station vending machine.' }
  };
  var CATEGORIES = ['All', 'Equipment', 'Tools', 'Food and drink', 'Documents', 'Job equipment', 'Keys', 'Misc'];
  var Inventory = {
    defs: ITEM_DEFS, categories: CATEGORIES,
    defineAll: function () { var I = window.RRInventory; if (!I || !I.define) return false; for (var k in ITEM_DEFS) { var d = {}; for (var j in ITEM_DEFS[k]) d[j] = ITEM_DEFS[k][j]; d.item_id = k; d.display_name = d.name; I.define(k, d); } return true; },
    count: function (id) { var I = window.RRInventory; try { return I ? I.count(id) | 0 : 0; } catch (e) { return 0; } },
    grant: function (id, qty, why) {
      qty = Math.max(1, qty | 0 || 1); var I = window.RRInventory; if (!I) return { ok: false, code: 'NO_INVENTORY' };
      var d = ITEM_DEFS[id];
      if (d && d.job_restriction && !Roles.isJob(d.job_restriction) && why !== 'system') return { ok: false, code: 'JOB_RESTRICTED' };
      if (d && d.stack_limit && Inventory.count(id) + qty > d.stack_limit) qty = d.stack_limit - Inventory.count(id);
      if (qty <= 0) return { ok: true, added: 0, code: 'AT_LIMIT' };
      return I.add(id, qty) === false ? { ok: false, code: 'NO_SPACE' } : { ok: true, added: qty };
    },
    take: function (id, qty) { var I = window.RRInventory; if (!I) return { ok: false, code: 'NO_INVENTORY' }; qty = Math.max(1, qty | 0 || 1); return I.remove(id, qty) ? { ok: true } : { ok: false, code: 'NOT_ENOUGH' }; },
    ownsWeapon: function (wid) { var w = call('rrOwnedWeapons') || []; return w.some(function (x) { return (x.id === wid || x === wid); }); },
    giveWeapon: function (wid, ammo) { if (Inventory.ownsWeapon(wid)) return { ok: true, already: true }; return call('giveWeapon', wid, ammo || 1) === undefined && !api('giveWeapon') ? { ok: false } : { ok: true }; },
    takeWeapon: function (wid) { return api('rrTakeWeapon') ? (call('rrTakeWeapon', wid), { ok: true }) : { ok: false }; }
  };

  // ================================================================== Roles + LoadoutService (section 5)
  var GRADES = {
    cadet: { label: 'Cadet', outfit: 'lapd1', rank: 0 },
    officer: { label: 'Officer', outfit: 'lapd1', rank: 1 },
    senior: { label: 'Senior Officer', outfit: 'lapd1', rank: 2 },
    sergeant: { label: 'Sergeant', outfit: 'lvpd1', rank: 3 },
    lieutenant: { label: 'Lieutenant', outfit: 'sfpd1', rank: 4 },
    detective: { label: 'Detective', outfit: 'fbi', rank: 3 },
    deputy: { label: 'Deputy', outfit: 'dsher', rank: 1 },
    sheriff: { label: 'Sheriff', outfit: 'csher', rank: 5 }
  };
  var LOADOUT = {
    items: { handcuffs: 1, police_radio: 1, badge: 1, citation_book: 1, evidence_bag: 3 },
    weapons: [{ id: 24, ammo: 70, name: 'Pistol' }, { id: 3, ammo: 1, name: 'Baton' }],
    taser: true
  };
  var FALLBACK_OUTFIT = 'lapd1';
  var Roles = {
    grades: GRADES,
    current: function () {
      var d = rpData(); var job = d && d.job || null, duty = !!(d && d.duty);
      var lvl = d && d.jobs && job && d.jobs[job] ? d.jobs[job].lvl | 0 : 1;
      var ch = db.characters.me || {};
      return { job: job, duty: duty, level: lvl, grade: ch.grade || Roles.gradeFor(lvl), name: ch.name || Roles.charName() };
    },
    gradeFor: function (lvl) { return lvl >= 6 ? 'lieutenant' : lvl >= 4 ? 'sergeant' : lvl >= 2 ? 'senior' : 'officer'; },
    charName: function () { try { var c = R() && R().activeCharacter && R().activeCharacter(); return c && (c.name || c.first && (c.first + ' ' + (c.last || ''))) || 'Player'; } catch (e) { return 'Player'; } },
    isJob: function (j) { var c = Roles.current(); return c.job === j && c.duty; },
    isLaw: function () { var c = Roles.current(); return c.duty && /police|sheriff|cop/.test(String(c.job)); }
  };
  var Loadout = {
    config: LOADOUT,
    // validate -> outfit -> equipment -> job/grade -> HUD+inventory refresh -> role log. Safe to call again: never duplicates.
    apply: function (grade) {
      var cur = Roles.current();
      if (!(cur.duty && /police|sheriff/.test(String(cur.job)))) return { ok: false, code: 'NOT_ASSIGNED' };
      grade = GRADES[grade] ? grade : (db.characters.me && db.characters.me.grade) || Roles.gradeFor(cur.level);
      var g = GRADES[grade];
      return commit(function () {
        var iss = db.issued.police = db.issued.police || { items: {}, weapons: {}, taser: false };
        var locker = db.locker.police || { items: {}, weapons: {} };
        var outfitOk = true;
        try { if (R() && R().applySkin) R().applySkin(g.outfit); else outfitOk = false; } catch (e) { outfitOk = false; }
        if (!outfitOk) { try { R() && R().applySkin && R().applySkin(FALLBACK_OUTFIT); } catch (e) { } toast('Uniform ' + g.outfit + ' unavailable, using the standard patrol uniform', 'warn'); }
        var added = [];
        for (var id in LOADOUT.items) {
          var want = LOADOUT.items[id], fromLocker = Math.min(locker.items[id] | 0, want);
          var have = Inventory.count(id), give = Math.max(0, want - have);
          if (give > 0) { var r = Inventory.grant(id, give, 'system'); if (r.ok && r.added) { iss.items[id] = (iss.items[id] | 0) + r.added; added.push(id); } }
          if (fromLocker) locker.items[id] -= fromLocker;
        }
        LOADOUT.weapons.forEach(function (w) {
          if (!iss.weapons[w.id] && !Inventory.ownsWeapon(w.id)) { var r = Inventory.giveWeapon(w.id, w.ammo); if (r.ok && !r.already) { iss.weapons[w.id] = true; added.push(w.name); } }
          if (locker.weapons) delete locker.weapons[w.id];
        });
        if (LOADOUT.taser && window.RRTaser) {
          var t = window.RRTaser.state ? window.RRTaser.state() : {};
          if (!t.owned && window.RRTaser.issue) { try { window.RRTaser.issue(); iss.taser = true; added.push('Taser'); } catch (e) { } }
        }
        db.locker.police = locker;
        db.characters.me = { name: cur.name, job: cur.job, grade: grade, outfit: outfitOk ? g.outfit : FALLBACK_OUTFIT, updated_at: iso() };
        db.roleLog.push({ at: iso(), action: 'apply', job: cur.job, grade: grade, added: added });
        if (db.roleLog.length > 50) db.roleLog.shift();
        Hud.refresh();
        return { ok: true, grade: grade, added: added };
      });
    },
    // leaving the role: role-issued equipment goes to the locker (or is removed); personal items stay.
    leave: function () {
      return commit(function () {
        var iss = db.issued.police; if (!iss) return { ok: true, moved: [] };
        var locker = db.locker.police = db.locker.police || { items: {}, weapons: {} }, moved = [];
        for (var id in iss.items) {
          var n = Math.min(iss.items[id] | 0, Inventory.count(id));
          if (n > 0 && Inventory.take(id, n).ok) { moved.push(id); if (CFG.leaveRole === 'locker') locker.items[id] = (locker.items[id] | 0) + n; }
        }
        for (var w in iss.weapons) { Inventory.takeWeapon(+w); moved.push('weapon ' + w); if (CFG.leaveRole === 'locker') locker.weapons[w] = true; }
        if (iss.taser && window.RRTaser && window.RRTaser.take) { try { window.RRTaser.take(); } catch (e) { } moved.push('Taser'); }
        delete db.issued.police;
        db.roleLog.push({ at: iso(), action: 'leave', moved: moved });
        Hud.refresh();
        return { ok: true, moved: moved };
      });
    },
    issued: function () { return db.issued.police || null; }
  };
  // watch the job/duty flag (rr-jobs menus call onDuty internally, so poll rather than wrap)
  var lastDuty = null;
  function watchRole() {
    var c = Roles.current(), law = c.duty && /police|sheriff/.test(String(c.job));
    if (lastDuty === null) { lastDuty = law; if (law && !db.issued.police) Loadout.apply(); return; }
    if (law !== lastDuty) { lastDuty = law; if (law) setTimeout(function () { Loadout.apply(); }, 300); else Loadout.leave(); }
  }

  // ================================================================== BusinessService (section 2 register flow)
  var BUSINESSES = {
    station_vending: { name: 'Station Vending Machine', catalog: [{ item: 'coffee', name: 'Coffee', price: 3 }, { item: 'donut', name: 'Donut', price: 2 }, { item: 'water', name: 'Water', price: 1 }], stock: { coffee: 50, donut: 50, water: 50 } }
  };
  var inflight = {};
  var Business = {
    businesses: BUSINESSES,
    define: function (id, b) { BUSINESSES[id] = b; return b; },
    newTransactionId: function () { return 'TX-' + clock.now().toString(36) + '-' + Math.floor(Math.random() * 1e6).toString(36); },
    // purchase is applied exactly once per transaction id; a second press with the same id is answered from the record
    purchase: function (businessId, itemId, qty, txId) {
      qty = Math.max(1, qty | 0 || 1); txId = txId || Business.newTransactionId();
      if (db.transactions[txId]) return { ok: true, duplicate: true, tx: db.transactions[txId] };
      if (inflight[txId]) return { ok: false, code: 'IN_PROGRESS' };
      var b = BUSINESSES[businessId]; if (!b) return { ok: false, code: 'NO_BUSINESS' };
      var line = b.catalog.filter(function (c) { return c.item === itemId; })[0]; if (!line) return { ok: false, code: 'NOT_SOLD_HERE' };
      var stock = db['stock_' + businessId] || (db['stock_' + businessId] = JSON.parse(JSON.stringify(b.stock || {})));
      if (stock[itemId] != null && stock[itemId] < qty) return { ok: false, code: 'OUT_OF_STOCK' };
      var total = line.price * qty;
      inflight[txId] = true;
      try {
        var paid = R() && R().pay ? R().pay(total, b.name + ': ' + line.name) : false;
        if (!paid) return { ok: false, code: 'INSUFFICIENT_FUNDS' };
        return commit(function () {
          var g = Inventory.grant(itemId, qty, 'system');
          if (!g.ok) { try { R().addCash(total, 'Refund: ' + b.name); } catch (e) { } throw new Error('grant failed ' + g.code); }
          if (stock[itemId] != null) stock[itemId] -= qty;
          var rec = { tx_id: txId, business_id: businessId, item_id: itemId, quantity: qty, total: total, at: iso() };
          db.transactions[txId] = rec;
          return { ok: true, tx: rec };
        });
      } finally { delete inflight[txId]; }
    }
  };

  // ================================================================== NpcRegistry: persistent identities (section 6)
  var FIRST = ['Carlos', 'Denise', 'Marcus', 'Tasha', 'Kevin', 'Rosa', 'Darnell', 'Maria', 'Jerome', 'Lena', 'Andre', 'Keisha', 'Victor', 'Monique', 'Tony', 'Brenda', 'Luis', 'Sasha', 'Derek', 'Nina'];
  var LAST = ['Johnson', 'Ramirez', 'Washington', 'Kim', 'Lopez', 'Brooks', 'Carter', 'Nguyen', 'Mitchell', 'Reyes', 'Hayes', 'Patel', 'Turner', 'Ortiz', 'Coleman', 'Price'];
  var JOBS = ['mechanic', 'nurse', 'cashier', 'student', 'delivery driver', 'construction worker', 'bartender', 'security guard', 'unemployed', 'cook', 'taxi driver', 'teacher'];
  var AREAS = ['Ganton', 'Idlewood', 'Downtown Los Santos', 'Vinewood', 'Santa Maria Beach', 'East Los Santos', 'Willowfield', 'Jefferson', 'Market', 'Verona Beach'];
  var BEHAVIOR = ['CALM', 'UNEASY', 'COMPLIANT', 'REFUSING', 'FLEEING', 'STOPPING', 'CUFFED', 'ESCORTED'];
  var runtime = {};      // runtime ped handle -> npc_id (session only; handles are temporary)
  var Npcs = {
    behaviorStates: BEHAVIOR,
    // runtime handle -> stable npc_id. Same handle in the same session always maps to the same identity.
    forHandle: function (handle, model) {
      if (handle == null) return null;
      if (runtime[handle] && db.npcs[runtime[handle]]) return db.npcs[runtime[handle]];
      var id = nextId('NPC'), seed = id + ':' + model;
      var n = {
        npc_id: id, display_name: pick(FIRST, seed + 'f') + ' ' + pick(LAST, seed + 'l'), appearance: model == null ? 'unknown' : 'model:' + model,
        home_area: pick(AREAS, seed + 'h'), occupation: pick(JOBS, seed + 'o'), schedule: pick(['day', 'night', 'evening'], seed + 's'),
        personality: pick(['calm', 'nervous', 'friendly', 'hostile', 'chatty', 'quiet'], seed + 'p'),
        disposition: 0, behavior: 'CALM', custody_state: 'FREE', incident_refs: [], last_location: null, vehicle_id: null, seat_index: null,
        dob: (1960 + hash(seed) % 40) + '-' + String(1 + hash(seed + 'm') % 12).padStart(2, '0') + '-' + String(1 + hash(seed + 'd') % 28).padStart(2, '0'),
        created_at: iso(), updated_at: iso()
      };
      db.npcs[id] = n; db.npc_memory[id] = { npc_id: id, topics: {}, facts: [], trust: 0, role: 'uninvolved', last_talk: 0, incident_id: null, greeted_at: 0 };
      runtime[handle] = id; persist();
      return n;
    },
    get: function (id) { return db.npcs[id] || null; },
    handleOf: function (id) { for (var h in runtime) if (runtime[h] === id) return isNaN(+h) ? h : +h; return null; },
    memory: function (id) { return db.npc_memory[id] || null; },
    list: function () { return Object.keys(db.npcs).map(function (k) { return db.npcs[k]; }); },
    touch: function (id, pos) { var n = db.npcs[id]; if (n) { if (pos) n.last_location = pos; n.updated_at = iso(); } },
    // AI task gate (section 12/19): the authoritative custody state rejects conflicting tasks
    canTask: function (id, task) {
      var n = db.npcs[id]; if (!n) return false;
      var held = ['CUFFING', 'CUFFED', 'ESCORTED', 'VEHICLE_PENDING', 'IN_VEHICLE', 'BOOKING_PENDING', 'BOOKED', 'IN_CELL'];
      if (held.indexOf(n.custody_state) >= 0) return task === 'follow' || task === 'idle' || task === 'sit_in_vehicle';
      if (task === 'drive') return n.custody_state === 'FREE';
      return true;
    },
    setBehavior: function (id, b) { var n = db.npcs[id]; if (!n || BEHAVIOR.indexOf(b) < 0) return false; if (!Npcs.canTask(id, b === 'FLEEING' ? 'flee' : 'idle') && b === 'FLEEING') return false; n.behavior = b; n.updated_at = iso(); persist(); return true; },
    nearby: function (r) {
      var peds = call('rrPedsNear', r || 12) || [];
      return peds.map(function (p) { var n = Npcs.forHandle(p.id, p.model); return { npc: n, ped: p }; });
    }
  };

  // ================================================================== IncidentService (section 12)
  var Incidents = {
    create: function (type, loc, npcRoles, note) {
      return commit(function () {
        var id = nextId('INC');
        db.incidents[id] = { incident_id: id, event_type: type, involved_npc_ids: [], location: loc || mapPos(), timestamp: iso(), witness_list: [], evidence_references: [], statements: [], status: 'open', note: note || '' };
        (npcRoles || []).forEach(function (r) { Incidents._add(id, r.npc_id, r.role); });
        return db.incidents[id];
      });
    },
    _add: function (incId, npcId, role) {
      var inc = db.incidents[incId]; if (!inc || !npcId) return;
      if (inc.involved_npc_ids.indexOf(npcId) < 0) inc.involved_npc_ids.push(npcId);
      if (role === 'witness' && inc.witness_list.indexOf(npcId) < 0) inc.witness_list.push(npcId);
      var ex = db.participants.filter(function (p) { return p.incident_id === incId && p.npc_id === npcId; })[0];
      if (ex) ex.role = role; else db.participants.push({ incident_id: incId, npc_id: npcId, role: role });
      var n = db.npcs[npcId]; if (n && n.incident_refs.indexOf(incId) < 0) n.incident_refs.push(incId);
      var m = db.npc_memory[npcId]; if (m) { m.role = role; m.incident_id = incId; }
    },
    addParticipant: function (incId, npcId, role) { return commit(function () { Incidents._add(incId, npcId, role); return { ok: !!db.incidents[incId] }; }); },
    roleOf: function (incId, npcId) { var p = db.participants.filter(function (x) { return x.incident_id === incId && x.npc_id === npcId; })[0]; return p ? p.role : null; },
    get: function (id) { return db.incidents[id] || null; },
    list: function (status) { return Object.keys(db.incidents).map(function (k) { return db.incidents[k]; }).filter(function (i) { return !status || i.status === status; }); },
    close: function (id) { return commit(function () { var i = db.incidents[id]; if (i) i.status = 'closed'; return { ok: !!i }; }); },
    addStatement: function (id, npcId, text) { return commit(function () { var i = db.incidents[id]; if (!i) return { ok: false }; i.statements.push({ npc_id: npcId, text: text, at: iso() }); return { ok: true }; }); },
    // dedupe: same type within 80 m and 3 minutes joins the open incident
    findSimilar: function (type, loc) {
      var now = clock.now();
      return Incidents.list('open').filter(function (i) { return i.event_type === type && dist(i.location, loc) < 80 && now - Date.parse(i.timestamp) < 180000; })[0] || null;
    }
  };

  // ================================================================== CommsService + dispatch (section 13)
  var unread = [], lastAmbientBy = {}, lastAmbientAt = 0, acks = {};
  var Comms = {
    channels: ['dispatch', 'police-1', 'police-2', 'ambient'],
    channel: 'police-1', unit: '1-ADAM-12',
    send: function (m) {
      var now = clock.now();
      var msg = { message_id: m.message_id || ('MSG-' + now.toString(36) + '-' + (++Comms._n).toString(36)), sender_id: m.sender_id || 'system', receiver_or_channel_id: m.channel || 'dispatch', message_type: m.type || 'chatter', text_key_or_text: m.text, context_id: m.context_id || null, timestamp: iso(), priority: m.priority | 0, read_status: false };
      if (unread.some(function (x) { return x.message_id === msg.message_id; }) || db.messages.some(function (x) { return x.message_id === msg.message_id; })) return { ok: false, code: 'DUPLICATE' };
      if (msg.message_type === 'ambient') {
        if (now - lastAmbientAt < 5000 || now - (lastAmbientBy[msg.sender_id] || 0) < 20000) return { ok: false, code: 'RATE_LIMITED' };
        lastAmbientAt = now; lastAmbientBy[msg.sender_id] = now;
      }
      unread.push(msg); if (unread.length > 60) unread.shift();
      if (msg.priority >= 2 || msg.message_type === 'dispatch' || msg.message_type === 'witness_report') { db.messages.push(msg); persist(); }
      if (msg.priority >= 2) { toast('📻 ' + msg.text_key_or_text, 'warn'); Hud.edge('📻 ' + msg.text_key_or_text, true); }
      else if (msg.message_type !== 'ambient') Hud.edge(msg.text_key_or_text, false);
      if (RadioPanel.isOpen()) RadioPanel.render();
      return { ok: true, message: msg };
    },
    _n: 0,
    inbox: function () { return unread.slice().reverse(); },
    history: function () { return db.messages.slice().reverse(); },
    markRead: function () { unread.forEach(function (m) { m.read_status = true; }); },
    acknowledge: function (incidentId) { acks[incidentId] = Comms.unit; var i = db.incidents[incidentId]; if (i) { i.acknowledged_by = Comms.unit; persist(); } return true; },
    clear: function () { unread.length = 0; },
    // witness report -> dispatch creates or joins an incident, notifies eligible units, tracks acknowledgement
    witnessReport: function (npcId, type, loc) {
      loc = loc || mapPos();
      var inc = Incidents.findSimilar(type, loc), dup = !!inc;
      if (!inc) inc = Incidents.create(type, loc, npcId ? [{ npc_id: npcId, role: 'witness' }] : []);
      else if (npcId) Incidents.addParticipant(inc.incident_id, npcId, 'witness');
      if (!dup && Roles.isLaw()) Comms.send({ sender_id: 'DISPATCH', channel: 'dispatch', type: 'dispatch', priority: 2, context_id: inc.incident_id, text: 'Dispatch: ' + type + ' reported near ' + where(loc) + ' (' + inc.incident_id + '). Units respond and acknowledge.' });
      return { incident: inc, duplicate: dup };
    }
  };
  function where(loc) { try { var n = R() && R().nearest ? R().nearest(loc) : null; return n && n.name || (Math.round(loc.x) + ', ' + Math.round(loc.y)); } catch (e) { return loc ? Math.round(loc.x) + ', ' + Math.round(loc.y) : 'unknown'; } }

  // ================================================================== Stations + cells (section 14)
  var STATIONS = [
    { id: 'lspd', name: 'LSPD Pershing Square', x: 1553, y: -1675 }, { id: 'sfpd', name: 'SFPD Downtown', x: -1605, y: 712 },
    { id: 'lvpd', name: 'LVPD Roca Escalante', x: 2287, y: 2432 }, { id: 'dillimore', name: 'Dillimore Sheriff', x: 627, y: -571 },
    { id: 'fortcarson', name: 'Fort Carson Sheriff', x: -217, y: 979 }, { id: 'elquebrados', name: 'El Quebrados Sheriff', x: -1390, y: 2638 },
    { id: 'angelpine', name: 'Angel Pine Sheriff', x: -2161, y: -2385 }
  ];
  function ensureCells() {
    STATIONS.forEach(function (s) {
      for (var i = 1; i <= CFG.cellsPerStation; i++) {
        var id = s.id + '-C' + i;
        if (!db.cells[id]) db.cells[id] = { cell_id: id, station_id: s.id, label: 'Cell ' + i, door: 'closed', occupant_npc_id: null, x: s.x - 12 + i * 2, y: s.y + 10 };
      }
    });
  }
  ensureCells();
  function station(id) { return STATIONS.filter(function (s) { return s.id === id; })[0] || null; }
  function nearestStation(pos) { pos = pos || mapPos(); var b = null, bd = Infinity; STATIONS.forEach(function (s) { var d = dist(pos, s); if (d < bd) { bd = d; b = s; } }); return { station: b, distance: bd }; }
  function stationLoaded(id) { var s = station(id), p = mapPos(); return !!(s && p && dist(s, p) < 60); }

  // ================================================================== SeatService (section 8): reserve -> animate -> commit / release
  var vehIds = typeof WeakMap === 'function' ? new WeakMap() : null, vehSeq = 0;
  function vehicleIdOf(car) { if (!car) return null; if (car.id != null) return 'VEH-' + car.id; if (!vehIds) return 'VEH-1'; if (!vehIds.has(car)) vehIds.set(car, 'VEH-R' + (++vehSeq)); return vehIds.get(car); }
  var SEAT_NAMES = { 1: 'Front passenger', 2: 'Rear left', 3: 'Rear right', 4: 'Rear middle' };
  var Seats = {
    names: SEAT_NAMES,
    // the driver seat (0) is never offered for anyone in custody
    validSeats: function (vehicleId) {
      var idx = [1, 2, 3]; if (CFG.rearMiddleSeat) idx.push(4);
      return idx.filter(function (i) { var s = db.seats[vehicleId + ':' + i]; return !s || (!s.occupant_npc_id && !s.reservation_id); });
    },
    occupants: function (vehicleId) { var out = []; for (var k in db.seats) { var s = db.seats[k]; if (s.vehicle_id === vehicleId && (s.occupant_npc_id || s.reservation_id)) out.push(s); } return out; },
    reserve: function (vehicleId, seatIndex, npcId) {
      if (seatIndex === 0) return { ok: false, code: 'DRIVER_SEAT_FORBIDDEN' };
      if (Seats.validSeats(vehicleId).indexOf(seatIndex) < 0) return { ok: false, code: 'SEAT_TAKEN' };
      return commit(function () {
        var rid = nextId('RSV');
        db.seats[vehicleId + ':' + seatIndex] = { vehicle_id: vehicleId, seat_index: seatIndex, occupant_npc_id: null, reservation_id: rid, reserved_for: npcId, reserved_at: clock.now() };
        return { ok: true, reservation_id: rid };
      });
    },
    release: function (vehicleId, seatIndex, rid) {
      var k = vehicleId + ':' + seatIndex, s = db.seats[k]; if (!s) return false;
      if (rid && s.reservation_id !== rid) return false;
      delete db.seats[k]; persist(); return true;
    },
    clearNpc: function (npcId) { for (var k in db.seats) if (db.seats[k].occupant_npc_id === npcId || db.seats[k].reserved_for === npcId) delete db.seats[k]; },
    sweepStale: function () { var now = clock.now(), ch = false; for (var k in db.seats) { var s = db.seats[k]; if (s.reservation_id && !s.occupant_npc_id && now - s.reserved_at > CFG.placementTimeoutMs * 2) { delete db.seats[k]; ch = true; } } if (ch) persist(); }
  };

  // ================================================================== CustodyService (sections 7, 8, 9, 19) - sole owner of custody state
  var FLOW = {
    FREE: ['QUESTIONING', 'COMPLIANT', 'RESISTING', 'FLEEING', 'CUFFING'],
    QUESTIONING: ['FREE', 'COMPLIANT', 'RESISTING', 'FLEEING', 'CUFFING'],
    COMPLIANT: ['FREE', 'QUESTIONING', 'CUFFING', 'RESISTING', 'FLEEING'],
    RESISTING: ['COMPLIANT', 'FLEEING', 'CUFFING', 'FREE'],
    FLEEING: ['COMPLIANT', 'CUFFING', 'FREE'],
    CUFFING: ['CUFFED', 'RESISTING', 'FREE'],
    CUFFED: ['ESCORTED', 'VEHICLE_PENDING', 'BOOKING_PENDING', 'RELEASED'],
    ESCORTED: ['CUFFED', 'VEHICLE_PENDING', 'BOOKING_PENDING', 'RELEASED'],
    VEHICLE_PENDING: ['IN_VEHICLE', 'CUFFED', 'ESCORTED'],
    IN_VEHICLE: ['CUFFED', 'ESCORTED', 'BOOKING_PENDING'],
    BOOKING_PENDING: ['BOOKED', 'CUFFED'],
    BOOKED: ['IN_CELL', 'RELEASED'],
    IN_CELL: ['RELEASED'],
    RELEASED: ['FREE']
  };
  var BOOKABLE = ['CUFFED', 'ESCORTED', 'IN_VEHICLE', 'BOOKING_PENDING'];
  function setState(n, to) {
    if (n.custody_state === to) return true;
    if ((FLOW[n.custody_state] || []).indexOf(to) < 0) throw new Error('invalid transition ' + n.custody_state + ' -> ' + to);
    n.custody_state = to; n.updated_at = iso();
    if (to === 'CUFFED' || to === 'IN_VEHICLE' || to === 'BOOKED' || to === 'IN_CELL') n.behavior = 'CUFFED';
    if (to === 'ESCORTED') n.behavior = 'ESCORTED';
    if (to === 'FREE') n.behavior = 'CALM';
    return true;
  }
  function activeBooking(npcId) { for (var k in db.bookings) { var b = db.bookings[k]; if (b.npc_id === npcId && (b.booking_status === 'active' || b.booking_status === 'pending_placement')) return b; } return null; }
  function freeCell(stationId, except) { for (var k in db.cells) { var c = db.cells[k]; if (c.station_id === stationId && !c.occupant_npc_id && k !== except) return c; } return null; }
  function cellOf(npcId) { for (var k in db.cells) if (db.cells[k].occupant_npc_id === npcId) return db.cells[k]; return null; }
  var origBook = null;   // engine rrBook (removes the ped entity); wrapped below so every booking path goes through here
  function removeEntity(npcId) { var h = Npcs.handleOf(npcId); if (h == null || !origBook) return false; try { origBook.call(A(), h); } catch (e) { } delete runtime[h]; return true; }

  var Custody = {
    flow: FLOW,
    state: function (npcId) { var n = db.npcs[npcId]; return n ? n.custody_state : null; },
    transition: function (npcId, to) { return commit(function () { var n = db.npcs[npcId]; if (!n) return { ok: false, code: 'ERROR_NPC_NOT_FOUND' }; setState(n, to); return { ok: true, state: to }; }); },
    // a ped the engine already cuffed: bring its record to CUFFED through valid states
    syncCuffed: function (npcId) {
      var n = db.npcs[npcId]; if (!n) return false;
      if (n.custody_state === 'FREE' || n.custody_state === 'QUESTIONING' || n.custody_state === 'COMPLIANT' || n.custody_state === 'RESISTING' || n.custody_state === 'FLEEING') {
        commit(function () { setState(n, 'CUFFING'); setState(n, 'CUFFED'); return true; });
      }
      return true;
    },
    cuff: function (npcId) {
      var n = db.npcs[npcId]; if (!n) return { ok: false, code: 'ERROR_NPC_NOT_FOUND' };
      if (BOOKABLE.indexOf(n.custody_state) >= 0) return { ok: true, already: true };
      var h = Npcs.handleOf(npcId); if (h == null) return { ok: false, code: 'NOT_IN_WORLD' };
      return commit(function () { setState(n, 'CUFFING'); call('rrCuff', h); setState(n, 'CUFFED'); return { ok: true }; });
    },
    // escort start/stop: cuffed peds follow the player natively; hold = stand still
    escort: function (npcId, on) {
      var n = db.npcs[npcId]; if (!n) return { ok: false, code: 'ERROR_NPC_NOT_FOUND' };
      var h = Npcs.handleOf(npcId);
      return commit(function () {
        if (on) { setState(n, 'ESCORTED'); if (h != null) call('rrHold', h, false); }
        else { setState(n, 'CUFFED'); if (h != null) call('rrHold', h, true); }
        return { ok: true, state: n.custody_state };
      });
    },
    // section 8 flow. done(result) is called after the placement settles (async, with timeout recovery).
    placeInVehicle: function (npcId, vehicleId, seatIndex, done) {
      done = done || function () { };
      var n = db.npcs[npcId]; if (!n) { done({ ok: false, code: 'ERROR_NPC_NOT_FOUND' }); return; }
      if (['CUFFED', 'ESCORTED'].indexOf(n.custody_state) < 0) { done({ ok: false, code: 'ERROR_INVALID_STATE' }); return; }
      if (activeBooking(npcId)) { done({ ok: false, code: 'ALREADY_BOOKED' }); return; }
      var r = Seats.reserve(vehicleId, seatIndex, npcId); if (!r.ok) { done(r); return; }
      commit(function () { setState(n, 'VEHICLE_PENDING'); return true; });
      var settled = false;
      var timer = setTimeout(function () { finish(false, 'TIMEOUT'); }, CFG.placementTimeoutMs);
      function finish(ok, code) {
        if (settled) return; settled = true; clearTimeout(timer);
        n = db.npcs[npcId] || n;   // re-resolve: another commit may have rolled db back while we waited
        if (!ok) {
          Seats.release(vehicleId, seatIndex, r.reservation_id);
          commit(function () { setState(n, 'CUFFED'); return true; });
          done({ ok: false, code: code || 'PLACEMENT_FAILED' }); return;
        }
        var res = commit(function () {
          var s = db.seats[vehicleId + ':' + seatIndex];
          if (!s || s.reservation_id !== r.reservation_id) throw new Error('reservation lost');
          s.occupant_npc_id = npcId; s.reservation_id = null;
          n.vehicle_id = vehicleId; n.seat_index = seatIndex; setState(n, 'IN_VEHICLE');
          return { ok: true, vehicle_id: vehicleId, seat_index: seatIndex };
        });
        done(res);
      }
      // "animation" stage: the engine seats cuffed followers itself; we wait a beat and verify the ped is still with us
      setTimeout(function () {
        var h = Npcs.handleOf(npcId), peds = call('rrPedsNear', 15) || [];
        var near = h == null ? true : peds.some(function (p) { return p.id === h; }) || (call('rrCuffedIds') || []).indexOf(h) >= 0;
        finish(near, near ? null : 'NPC_OUT_OF_RANGE');
      }, 600);
    },
    removeFromVehicle: function (npcId) {
      var n = db.npcs[npcId]; if (!n) return { ok: false, code: 'ERROR_NPC_NOT_FOUND' };
      if (n.custody_state !== 'IN_VEHICLE') return { ok: false, code: 'ERROR_INVALID_STATE' };
      return commit(function () { Seats.clearNpc(npcId); n.vehicle_id = null; n.seat_index = null; setState(n, 'CUFFED'); return { ok: true }; });
    },
    activeBooking: activeBooking,
    // section 9: idempotent. One active booking per NPC, ever.
    bookSuspect: function (npcId, incidentId, stationId, opts) {
      opts = opts || {};
      var n = db.npcs[npcId]; if (!n) return { ok: false, code: 'ERROR_NPC_NOT_FOUND' };
      var existing = activeBooking(npcId);
      if (existing) { Custody.ensureNpcIsAtAssignedCell(existing.booking_id); return { ok: true, code: 'ALREADY_BOOKED', booking_id: existing.booking_id, booking: existing }; }
      if (BOOKABLE.indexOf(n.custody_state) < 0) return { ok: false, code: 'ERROR_INVALID_STATE', state: n.custody_state };
      stationId = station(stationId) ? stationId : nearestStation(n.last_location || mapPos()).station.id;
      var res = commit(function () {
        if (n.custody_state !== 'BOOKING_PENDING') setState(n, 'BOOKING_PENDING');
        if (!incidentId || !db.incidents[incidentId]) {
          incidentId = nextId('INC');
          db.incidents[incidentId] = { incident_id: incidentId, event_type: opts.charges || 'Arrest', involved_npc_ids: [], location: n.last_location || mapPos(), timestamp: iso(), witness_list: [], evidence_references: [], statements: [], status: 'open', note: 'created at booking' };
        }
        Incidents._add(incidentId, npcId, 'suspect');
        var id = nextId('BKG');
        var b = { booking_id: id, npc_id: npcId, arresting_character_id: 'me', incident_id: incidentId, booking_status: 'active', booking_timestamp: iso(), assigned_station_id: stationId, assigned_cell_id: null, charges: opts.charges || '', created_at: iso(), updated_at: iso() };
        db.bookings[id] = b;
        // booked NPCs are never in vehicle seats
        Seats.clearNpc(npcId); n.vehicle_id = null; n.seat_index = null;
        setState(n, 'BOOKED');
        var cell = freeCell(stationId);
        if (!cell) { b.booking_status = 'pending_placement'; b.note = 'all cells full'; }
        else { b.assigned_cell_id = cell.cell_id; cell.occupant_npc_id = npcId; }   // reserve the cell inside the same commit
        return { ok: true, code: 'BOOKED', booking_id: id, booking: b };
      });
      if (!res.ok) return res;
      removeEntity(npcId);   // the ped leaves the street (once)
      Custody.ensureNpcIsAtAssignedCell(res.booking_id);
      return res;
    },
    // reconcile: the booked NPC ends up in exactly one valid cell; queue if the station interior isn't loaded
    ensureNpcIsAtAssignedCell: function (bookingId) {
      var b = db.bookings[bookingId]; if (!b) return { ok: false, code: 'NO_BOOKING' };
      var n = db.npcs[b.npc_id]; if (!n) return { ok: false, code: 'ERROR_NPC_NOT_FOUND' };
      return commit(function () {
        // one NPC, one cell: drop any stray occupancy elsewhere
        for (var k in db.cells) if (db.cells[k].occupant_npc_id === n.npc_id && k !== b.assigned_cell_id) db.cells[k].occupant_npc_id = null;
        var cell = b.assigned_cell_id && db.cells[b.assigned_cell_id];
        if (!cell || (cell.occupant_npc_id && cell.occupant_npc_id !== n.npc_id)) {
          var alt = freeCell(b.assigned_station_id, b.assigned_cell_id);
          if (!alt) { b.booking_status = 'pending_placement'; b.assigned_cell_id = null; b.updated_at = iso(); queuePlacement(bookingId); return { ok: true, queued: true, reason: 'FULL' }; }
          cell = alt; b.assigned_cell_id = alt.cell_id;
        }
        cell.occupant_npc_id = n.npc_id;
        if (!stationLoaded(b.assigned_station_id) && !Custody._forceLoaded) {
          b.booking_status = 'pending_placement'; b.updated_at = iso(); queuePlacement(bookingId);
          return { ok: true, queued: true, reason: 'INTERIOR_NOT_LOADED', cell_id: cell.cell_id };
        }
        Seats.clearNpc(n.npc_id); n.vehicle_id = null; n.seat_index = null;
        if (n.custody_state !== 'IN_CELL') setState(n, 'IN_CELL');
        n.last_location = { x: cell.x, y: cell.y, cell_id: cell.cell_id };
        cell.door = 'locked'; b.booking_status = 'active'; b.updated_at = iso();
        db.pendingPlacements = db.pendingPlacements.filter(function (q) { return q !== bookingId; });
        return { ok: true, cell_id: cell.cell_id };
      });
    },
    processQueue: function () { db.pendingPlacements.slice().forEach(function (bid) { var b = db.bookings[bid]; if (!b) return; if (stationLoaded(b.assigned_station_id) || Custody._forceLoaded) Custody.ensureNpcIsAtAssignedCell(bid); }); },
    release: function (bookingId) {
      var b = db.bookings[bookingId]; if (!b) return { ok: false, code: 'NO_BOOKING' };
      return commit(function () {
        var n = db.npcs[b.npc_id], c = b.assigned_cell_id && db.cells[b.assigned_cell_id];
        if (c && c.occupant_npc_id === b.npc_id) { c.occupant_npc_id = null; c.door = 'closed'; }
        b.booking_status = 'released'; b.updated_at = iso();
        db.pendingPlacements = db.pendingPlacements.filter(function (q) { return q !== bookingId; });
        if (n) { setState(n, 'RELEASED'); setState(n, 'FREE'); }
        return { ok: true };
      });
    },
    cells: function (stationId) { return Object.keys(db.cells).map(function (k) { return db.cells[k]; }).filter(function (c) { return !stationId || c.station_id === stationId; }); },
    setDoor: function (cellId, door) { var c = db.cells[cellId]; if (!c || ['open', 'closed', 'locked'].indexOf(door) < 0) return false; if (door === 'open' && c.occupant_npc_id) return false; c.door = door; persist(); return true; },
    bookings: function () { return Object.keys(db.bookings).map(function (k) { return db.bookings[k]; }); },
    cellOf: cellOf,
    // after a reload: vehicles and peds are new, so seat references and in-car states are cleared; cells stay
    reconcileAfterLoad: function () {
      commit(function () {
        db.seats = {};
        Object.keys(db.npcs).forEach(function (k) {
          var n = db.npcs[k];
          if (n.custody_state === 'VEHICLE_PENDING' || n.custody_state === 'IN_VEHICLE' || n.custody_state === 'CUFFING') { n.custody_state = 'CUFFED'; n.vehicle_id = null; n.seat_index = null; n.note = 'custody restored after reload (not in world)'; }
          if (n.custody_state === 'BOOKING_PENDING' && !activeBooking(n.npc_id)) n.custody_state = 'CUFFED';
        });
        return true;
      });
      Custody.bookings().forEach(function (b) { if (b.booking_status === 'active' || b.booking_status === 'pending_placement') Custody.ensureNpcIsAtAssignedCell(b.booking_id); });
    }
  };
  function queuePlacement(bid) { if (db.pendingPlacements.indexOf(bid) < 0) db.pendingPlacements.push(bid); }

  // every engine booking (including rr-police's key 4) goes through CustodyService: no second booking, ever
  function wrapEngineBook() {
    var a = A(); if (!a || typeof a.rrBook !== 'function' || a.rrBook.__rpf) return !!(a && a.rrBook && a.rrBook.__rpf);
    origBook = a.rrBook;
    var w = function (handle) {
      var model = null; try { var p = (call('rrPedsNear', 40) || []).filter(function (x) { return x.id === handle; })[0]; model = p && p.model; } catch (e) { }
      var n = Npcs.forHandle(handle, model); if (!n) return origBook.apply(this, arguments);
      Custody.syncCuffed(n.npc_id);
      var r = Custody.bookSuspect(n.npc_id, null, null, { charges: 'Booked at station' });
      if (r.code === 'ALREADY_BOOKED') { removeEntity(n.npc_id); return true; }
      return r.ok;
    };
    w.__rpf = true;
    try { a.rrBook = w; } catch (e) { return false; }
    return a.rrBook === w;
  }

  // ================================================================== DialogueService (section 10)
  var T = {
    greeting: ['Hey.', 'Hi there.', 'Yeah? What\'s up?', 'Afternoon.', 'Can I help you?'],
    greeting_again: ['You again.', 'Back already?', 'Still here?'],
    name: ['I\'m {name}.', 'Name\'s {name}.', '{name}. Why?'],
    going: ['Heading home to {home}.', 'Just going to work. I\'m a {job}.', 'Walking over to {place}.'],
    nearby: ['{place} is close by.', 'There\'s {place} just around here.', 'Try {place}, it\'s not far.'],
    saw: ['Didn\'t see anything, sorry.', 'Saw a car speeding off a minute ago.', 'Some guys were arguing over by {place}.'],
    incident: ['I heard about {incident}. Crazy.', 'Nothing I know of.', 'People are talking about {incident}.'],
    identify: ['{name}, born {dob}. I live in {home}.', 'It\'s {name}. Do I have to tell you more?'],
    what_happened: ['I was just standing here when it started.', 'I don\'t really know what happened.', 'It all happened fast near {place}.'],
    coming_from: ['Coming from {home}.', 'From work. I\'m a {job}.', 'From {place}.'],
    witnessed: ['Yeah, I saw it. Happy to give a statement.', 'I saw part of it.', 'No, I got here after.'],
    statement: ['Okay. I saw someone run toward {place}. That\'s all I know.', 'Write this down: a dark car, driving fast, heading toward {place}.'],
    screening: ['(Simulated screening) {result}'],
    reason: ['Alright, I understand why you stopped me.', 'Fine. Thanks for explaining.'],
    refuse: ['I don\'t want to talk to you.', 'Am I being detained? Then I\'m leaving.', 'Not answering that.'],
    repeat: ['Like I said: ', 'I told you already. '],
    end: ['Take care.', 'Bye.', 'See you.']
  };
  var GENERAL = [['greeting', 'Greeting'], ['name', 'Ask name'], ['going', 'Where are you going?'], ['nearby', 'Nearby locations'], ['saw', 'Did you see anything?'], ['incident', 'Ask about a recent incident'], ['end', 'End conversation']];
  var POLICE = [['identify', 'Identify yourself'], ['what_happened', 'What happened here?'], ['coming_from', 'Where are you coming from?'], ['witnessed', 'Did you witness anything?'], ['statement', 'Request statement'], ['screening', 'Simulated impairment screening'], ['reason', 'Explain reason for contact'], ['end', 'End conversation']];
  var PRESSURE = { identify: -2, statement: -1, screening: -4, what_happened: -1, coming_from: -1 };
  var GREET_COOLDOWN = 10 * 60 * 1000;
  var Dialogue = {
    templates: T, generalTopics: GENERAL, policeTopics: POLICE,
    topicsFor: function (ctx) { return ctx && ctx.police ? POLICE : GENERAL; },
    // DialogueService input: npc_id, player_character_id, context, topic (disposition, facts and history come from memory)
    respond: function (npcId, topic, ctx) {
      ctx = ctx || {};
      var n = db.npcs[npcId], m = db.npc_memory[npcId]; if (!n || !m) return { ok: false, code: 'ERROR_NPC_NOT_FOUND' };
      var now = clock.now(), times = m.topics[topic] | 0, inc = m.incident_id && db.incidents[m.incident_id];
      var vars = { name: n.display_name, home: n.home_area, job: n.occupation, dob: n.dob, place: ctx.place || where(n.last_location || mapPos()), incident: inc ? inc.event_type.toLowerCase() + ' (' + inc.incident_id + ')' : 'the trouble downtown', result: '' };
      if (topic === 'screening') vars.result = hash(npcId + 'imp') % 4 === 0 ? 'Fictional indicators observed; officer may proceed with the RP traffic-stop flow.' : 'No fictional indicators observed.';
      var key = topic, seed = npcId + topic + times;
      if (topic === 'greeting' && m.greeted_at && now - m.greeted_at < GREET_COOLDOWN) key = 'greeting_again';
      var mood = n.disposition + m.trust;
      var refusing = ctx.police && PRESSURE[topic] != null && (mood < -12 || n.behavior === 'REFUSING');
      if (refusing) key = 'refuse';
      var line = (times > 0 && !refusing && topic !== 'greeting' && topic !== 'end' && m.facts.length ? pick(T.repeat, seed) : '') + pick(T[key] || T.end, seed).replace(/\{(\w+)\}/g, function (_, v) { return vars[v] != null ? vars[v] : ''; });
      commit(function () {
        m.topics[topic] = times + 1; m.last_talk = now;
        if (topic === 'greeting') m.greeted_at = now;
        if (topic === 'name' || topic === 'identify') { if (m.facts.indexOf('name') < 0) m.facts.push('name'); }
        if (topic === 'statement' && !refusing) { if (m.facts.indexOf('statement') < 0) m.facts.push('statement'); if (inc) inc.statements.push({ npc_id: npcId, text: line, at: iso() }); }
        if (ctx.police && PRESSURE[topic] != null) m.trust += PRESSURE[topic]; else if (topic !== 'end') m.trust += 1;
        if (refusing && n.custody_state === 'QUESTIONING') { n.behavior = 'REFUSING'; }
        return true;
      });
      // section 12: a suspect under pressure may try to flee (only when the authoritative state allows it)
      var fled = false;
      if (ctx.police && inc && Incidents.roleOf(inc.incident_id, npcId) === 'suspect' && Npcs.canTask(npcId, 'flee') && (n.personality === 'nervous' || n.personality === 'hostile') && (hash(seed + 'flee') % 3 === 0)) {
        fled = Behavior.flee(npcId).ok;
      }
      return { ok: true, npc_id: npcId, topic: topic, text: line, refused: !!refusing, fled: fled, trust: m.trust };
    }
  };

  // ================================================================== Behavior (section 12)
  var Behavior = {
    // contextual flee: decided by the authoritative state; may stop/surrender or be caught
    flee: function (npcId) {
      var n = db.npcs[npcId]; if (!n || !Npcs.canTask(npcId, 'flee')) return { ok: false, code: 'REJECTED' };
      var r = commit(function () { if (n.custody_state !== 'FLEEING') setState(n, 'FLEEING'); n.behavior = 'FLEEING'; return { ok: true }; });
      if (r.ok) { toast(n.display_name + ' is trying to get away', 'warn'); setTimeout(function () { Behavior.resolveFlee(npcId); }, 6000); }
      return r;
    },
    resolveFlee: function (npcId) {
      var n = db.npcs[npcId]; if (!n || n.custody_state !== 'FLEEING') return;
      var h = Npcs.handleOf(npcId), ped = (call('rrPedsNear', 10) || []).filter(function (p) { return p.id === h; })[0];
      commit(function () {
        if (ped && ped.cuffed) { setState(n, 'CUFFING'); setState(n, 'CUFFED'); }
        else if (ped || hash(npcId + clock.now()) % 2) { n.behavior = 'STOPPING'; setState(n, 'COMPLIANT'); n.behavior = 'COMPLIANT'; }
        else { setState(n, 'FREE'); n.behavior = 'UNEASY'; n.note = 'got away'; }
        return true;
      });
      toast(n.display_name + (n.custody_state === 'COMPLIANT' ? ' stopped and is complying' : n.custody_state === 'FREE' ? ' got away' : ' was caught'), n.custody_state === 'FREE' ? 'warn' : 'ok');
    }
  };

  // ================================================================== Presentation: tiny panel kit (UI sends requests only)
  var doc = window.document;
  function el(tag, attrs, html) { var e = doc.createElement(tag); if (attrs) for (var k in attrs) { if (k === 'style') e.style.cssText = attrs[k]; else e.setAttribute(k, attrs[k]); } if (html != null) e.innerHTML = html; return e; }
  var CSS = [
    '#rpf-root{--rpf-scale:1;--rpf-op:1;--rpf-safe:12px;position:fixed;inset:0;pointer-events:none;z-index:9400;font:13px/1.35 system-ui,Segoe UI,sans-serif;color:#fff}',
    '#rpf-root .rpf-strip{position:absolute;opacity:var(--rpf-op);transform:scale(var(--rpf-scale));background:rgba(8,12,20,.62);border-radius:8px;padding:6px 10px;transition:opacity .4s}',
    '#rpf-tl{top:var(--rpf-safe);left:var(--rpf-safe);transform-origin:top left}',
    '#rpf-bc{bottom:calc(var(--rpf-safe) + 70px);left:50%;transform:translateX(-50%) scale(var(--rpf-scale))!important;text-align:center;display:none}',
    '#rpf-br{bottom:calc(var(--rpf-safe) + 150px);right:var(--rpf-safe);transform-origin:bottom right;display:none}',
    '#rpf-edge{position:absolute;top:30%;right:var(--rpf-safe);width:280px;display:flex;flex-direction:column;gap:6px}',
    '#rpf-edge div{background:rgba(10,30,70,.85);border-left:3px solid #4aa3ff;padding:6px 9px;border-radius:6px;font-size:12px}',
    '#rpf-edge div.urgent{border-left-color:#ff4d4d;background:rgba(70,10,10,.88)}',
    '.rpf-idle #rpf-tl{opacity:calc(var(--rpf-op) * .35)}',
    '.rpf-mode-pause #rpf-root .rpf-strip,.rpf-mode-inventory #rpf-bc{display:none!important}',
    '.rpf-key{display:inline-block;background:#fff;color:#000;border-radius:4px;padding:0 6px;font-weight:700;margin-right:6px}',
    '.rpf-panel{position:fixed;z-index:9500;pointer-events:auto;background:rgba(12,16,26,.95);border:1px solid rgba(255,255,255,.15);border-radius:12px;color:#fff;font:13px system-ui,sans-serif;box-shadow:0 10px 40px rgba(0,0,0,.6);max-height:78vh;overflow:auto}',
    '.rpf-panel.talk{left:50%;bottom:90px;transform:translateX(-50%);width:min(460px,94vw)}',
    '.rpf-panel.side{right:20px;top:12vh;width:min(420px,94vw)}',
    '.rpf-panel h3{margin:0;padding:10px 14px;font-size:14px;border-bottom:1px solid rgba(255,255,255,.1);display:flex;justify-content:space-between}',
    '.rpf-panel .rpf-body{padding:10px 14px}',
    '.rpf-panel button{display:block;width:100%;text-align:left;margin:4px 0;padding:7px 10px;border-radius:7px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.06);color:#fff;cursor:pointer;font:inherit}',
    '.rpf-panel button:hover{background:rgba(74,163,255,.25)}.rpf-panel button[disabled]{opacity:.4;cursor:default}',
    '.rpf-say{background:rgba(255,255,255,.07);border-radius:8px;padding:8px 10px;margin-bottom:8px}',
    '.rpf-muted{opacity:.65;font-size:12px}'
  ].join('\n');
  var root = null, nodes = {};
  function mountHud() {
    if (root || !doc || !doc.body) return;
    try { var st = el('style', { id: 'rpf-css' }); st.textContent = CSS; doc.head.appendChild(st); } catch (e) { }
    root = el('div', { id: 'rpf-root' });
    ['tl', 'bc', 'br', 'edge'].forEach(function (k) { var n = el('div', { id: 'rpf-' + k, class: k === 'edge' ? '' : 'rpf-strip' }); nodes[k] = n; root.appendChild(n); });
    doc.body.appendChild(root); Hud.applySettings();
  }
  var openPanel = null;
  function panel(id, cls, title, bodyHtml, buttons, onClose) {
    closePanel(true);
    var p = el('div', { class: 'rpf-panel ' + cls, id: 'rpf-' + id });
    p.innerHTML = '<h3><span>' + esc(title) + '</span><span class="rpf-muted">ESC</span></h3><div class="rpf-body">' + (bodyHtml || '') + '</div>';
    var body = p.lastChild;
    (buttons || []).forEach(function (b) {
      var btn = el('button', b.disabled ? { disabled: 'disabled' } : null, esc(b.label) + (b.note ? ' <span class="rpf-muted">' + esc(b.note) + '</span>' : ''));
      btn.addEventListener('click', function () { if (!b.disabled) b.fn(); });
      body.appendChild(btn);
    });
    doc.body.appendChild(p);
    openPanel = { id: id, el: p, onClose: onClose };
    try { R() && R().open('rpf-' + id, { onClose: function () { closePanel(false, true); } }); } catch (e) { }
    return p;
  }
  function closePanel(silent, fromStack) {
    if (!openPanel) return; var o = openPanel; openPanel = null;
    try { o.el.remove(); } catch (e) { }
    if (!fromStack) try { R() && R().close('rpf-' + o.id, true); } catch (e) { }
    if (!silent && o.onClose) try { o.onClose(); } catch (e) { }
    Hud.setMode(null);
  }

  // ================================================================== HUD mode manager + RP HUD (section 3)
  var MODES = ['NORMAL', 'ON_FOOT', 'DIALOGUE', 'POLICE', 'INVENTORY', 'VEHICLE', 'PAUSE'];
  var forced = null, mode = 'NORMAL', lastInput = 0, edgeQ = [];
  var Hud = {
    modes: MODES,
    mode: function () { return mode; },
    setMode: function (m) { forced = m && MODES.indexOf(m) >= 0 ? m : null; Hud.refresh(); },
    compute: function () {
      if (forced) return forced;
      var a = A(); try { if (a && a.isPaused && a.isPaused()) return 'PAUSE'; } catch (e) { }
      if (invIsOpen()) return 'INVENTORY';
      if (inCar()) return 'VEHICLE';
      if (Roles.isLaw()) return 'POLICE';
      return 'ON_FOOT';
    },
    // input suppression: world interactions are ignored in DIALOGUE / INVENTORY / PAUSE
    worldInput: function () { return ['DIALOGUE', 'INVENTORY', 'PAUSE'].indexOf(mode) < 0; },
    applySettings: function () { if (!root) return; root.style.setProperty('--rpf-scale', CFG.hudScale); root.style.setProperty('--rpf-op', CFG.hudOpacity); root.style.setProperty('--rpf-safe', CFG.hudSafeArea + 'px'); },
    edge: function (text, urgent) { edgeQ.push({ t: text, u: urgent, at: clock.now() }); if (edgeQ.length > 4) edgeQ.shift(); Hud.renderEdge(); },
    renderEdge: function () { if (!nodes.edge) return; var now = clock.now(); edgeQ = edgeQ.filter(function (e) { return now - e.at < (e.u ? 12000 : 6000); }); nodes.edge.innerHTML = edgeQ.map(function (e) { return '<div class="' + (e.u ? 'urgent' : '') + '">' + esc(e.t) + '</div>'; }).join(''); },
    prompt: function (text) { if (!nodes.bc) return; nodes.bc.style.display = text ? 'block' : 'none'; nodes.bc.innerHTML = text ? text.replace(/^\[(\w+)\]/, '<span class="rpf-key">$1</span>') : ''; },
    refresh: function () {
      mode = Hud.compute();
      try { var cl = doc.documentElement.classList; MODES.forEach(function (m) { cl.remove('rpf-mode-' + m.toLowerCase()); }); cl.add('rpf-mode-' + mode.toLowerCase()); cl.toggle('rpf-idle', CFG.hudFadeIdle && clock.now() - lastInput > 8000); } catch (e) { }
      if (!root) return;
      var c = Roles.current(), g = GRADES[c.grade];
      var job = c.job ? (c.job + (c.duty ? ' · ' + (g ? g.label : c.grade) : ' (off duty)')) : 'Civilian';
      nodes.tl.innerHTML = '<b>' + esc(c.name) + '</b> <span class="rpf-muted">ID ' + esc((db.characters.me && db.characters.me.id) || 'C-0001') + '</span><br>' + esc(job) + (Roles.isLaw() ? '<br><span class="rpf-muted">Radio ' + esc(Comms.channel) + ' · ' + esc(Comms.unit) + (unread.filter(function (m) { return !m.read_status && m.priority >= 2; }).length ? ' · <b style="color:#ff7070">ALERT</b>' : '') + '</span>' : '');
      var esc0 = Object.keys(db.npcs).map(function (k) { return db.npcs[k]; }).filter(function (n) { return n.custody_state === 'ESCORTED' || n.custody_state === 'CUFFED' && Npcs.handleOf(n.npc_id) != null; });
      if (mode === 'VEHICLE') {
        var v = currentVehicleId(), occ = v ? Seats.occupants(v) : [];
        nodes.br.style.display = 'block';
        nodes.br.innerHTML = '<b>Vehicle</b> · passengers in custody: ' + occ.length + (occ.length ? '<br>' + occ.map(function (s) { var n = db.npcs[s.occupant_npc_id || s.reserved_for]; return esc(SEAT_NAMES[s.seat_index]) + ': ' + esc(n ? n.display_name : '?') + (s.reservation_id ? ' (seating…)' : ''); }).join('<br>') : '') + '<br><span class="rpf-muted"><span class="rpf-key">\\</span>vehicle panel</span>';
      } else nodes.br.style.display = 'none';
      if (!promptText && esc0.length && Hud.worldInput()) Hud.prompt('Escorting: ' + esc0.map(function (n) { return n.display_name; }).join(', '));
    }
  };
  var promptText = '';

  // ================================================================== Panels
  function currentVehicleId() {
    if (inCar()) { var cars = call('rrCarsNear', 4) || []; return cars[0] ? vehicleIdOf(cars[0].car) : 'VEH-PLAYER'; }
    var near = call('rrCarsNear', 8) || []; return near[0] ? vehicleIdOf(near[0].car) : null;
  }
  var talkTarget = null;
  var TalkPanel = {
    open: function (npcId, handle) {
      var n = db.npcs[npcId]; if (!n) return;
      talkTarget = { npc: npcId, handle: handle };
      if (Roles.isLaw() && n.custody_state === 'FREE') Custody.transition(npcId, 'QUESTIONING');
      Hud.setMode('DIALOGUE');
      try { if (handle != null) call('rrHold', handle, true); } catch (e) { }
      TalkPanel.render(null);
    },
    render: function (say) {
      var n = db.npcs[talkTarget.npc], police = Roles.isLaw();
      var html = '<div class="rpf-muted">' + esc(n.occupation) + ' · ' + esc(n.behavior) + (police ? ' · ' + esc(n.custody_state) : '') + '</div>' + (say ? '<div class="rpf-say">' + esc(say) + '</div>' : '');
      var topics = Dialogue.topicsFor({ police: police });
      var btns = topics.map(function (t) { return { label: t[1], fn: function () { if (t[0] === 'end') { var r = Dialogue.respond(n.npc_id, 'end', { police: police }); toast(n.display_name + ': ' + r.text); closePanel(); return; } var res = Dialogue.respond(n.npc_id, t[0], { police: police }); if (res.fled) { closePanel(); return; } TalkPanel.render(res.text); } }; });
      if (police) {
        btns.push({ label: 'Report as witness to incident', fn: function () { var r = Comms.witnessReport(n.npc_id, 'Disturbance', n.last_location || mapPos()); TalkPanel.render('Added to ' + r.incident.incident_id + (r.duplicate ? ' (existing incident)' : '')); } });
        btns.push({ label: 'Mark as suspect', fn: function () { var inc = Incidents.list('open')[0] || Incidents.create('Disturbance', mapPos()); Incidents.addParticipant(inc.incident_id, n.npc_id, 'suspect'); TalkPanel.render('Linked to ' + inc.incident_id + ' as suspect.'); } });
      }
      panel('talk', 'talk', n.display_name, html, btns, function () {
        var t = talkTarget; talkTarget = null;
        if (t) { var nn = db.npcs[t.npc]; if (nn && nn.custody_state === 'QUESTIONING') Custody.transition(t.npc, 'FREE'); if (t.handle != null && nn && (nn.custody_state === 'FREE' || nn.custody_state === 'COMPLIANT')) call('rrHold', t.handle, false); }
      });
    }
  };
  function custodyList() {
    var ids = call('rrCuffedIds') || [];
    ids.forEach(function (h) { var n = Npcs.forHandle(h, null); if (n) Custody.syncCuffed(n.npc_id); });
    return Npcs.list().filter(function (n) { return BOOKABLE.indexOf(n.custody_state) >= 0; });
  }
  var VehiclePanel = {
    open: function () {
      var vid = currentVehicleId();
      if (!vid) return toast('No vehicle nearby', 'warn');
      var occ = Seats.occupants(vid), valid = Seats.validSeats(vid);
      var html = '<div class="rpf-muted">' + esc(vid) + ' · ' + (inCar() ? 'you are inside' : 'beside vehicle') + '</div><div>Seats: ' + [1, 2, 3].concat(CFG.rearMiddleSeat ? [4] : []).map(function (i) { var s = db.seats[vid + ':' + i]; var n = s && db.npcs[s.occupant_npc_id || s.reserved_for]; return SEAT_NAMES[i] + ' ' + (n ? '(' + esc(n.display_name) + ')' : '(empty)'); }).join(' · ') + '</div>';
      var btns = [];
      if (Roles.isLaw()) {
        custodyList().filter(function (n) { return n.custody_state === 'CUFFED' || n.custody_state === 'ESCORTED'; }).forEach(function (n) {
          valid.forEach(function (i) { btns.push({ label: 'Place ' + n.display_name + ' → ' + SEAT_NAMES[i], fn: function () { closePanel(); Custody.placeInVehicle(n.npc_id, vid, i, function (r) { toast(r.ok ? n.display_name + ' placed in ' + SEAT_NAMES[i].toLowerCase() : 'Could not seat ' + n.display_name + ' (' + r.code + ')', r.ok ? 'ok' : 'err'); }); } }); });
        });
        occ.filter(function (s) { return s.occupant_npc_id; }).forEach(function (s) { var n = db.npcs[s.occupant_npc_id]; btns.push({ label: 'Remove passenger: ' + (n ? n.display_name : '?'), fn: function () { var r = Custody.removeFromVehicle(s.occupant_npc_id); toast(r.ok ? 'Passenger removed' : r.code, r.ok ? 'ok' : 'err'); closePanel(); } }); });
        // transport panel (section 15)
        occ.forEach(function (s) { var n = db.npcs[s.occupant_npc_id]; if (n) html += '<div class="rpf-say">Transport: ' + esc(n.display_name) + ' (' + esc(n.npc_id) + ') · ' + esc(SEAT_NAMES[s.seat_index]) + ' · booking: ' + (activeBooking(n.npc_id) ? 'booked' : 'not booked') + ' · destination: ' + esc(nearestStation().station.name) + '</div>'; });
      }
      btns.push({ label: 'Vehicle status', note: inCar() ? 'engine/fuel on dashboard' : '', fn: function () { var f = window.RRFuel && window.RRFuel.level ? Math.round(window.RRFuel.level()) + '% fuel' : ''; toast('Vehicle ' + vid + (f ? ' · ' + f : '') + ' · custody passengers ' + occ.length); } });
      if (!Roles.isLaw()) html += '<div class="rpf-muted">Custody seating is available to on-duty police.</div>';
      Hud.setMode('DIALOGUE'); panel('veh', 'side', 'Vehicle interaction', html, btns);
    }
  };
  var RadioPanel = {
    isOpen: function () { return !!(openPanel && openPanel.id === 'radio'); },
    open: function () { Hud.setMode('DIALOGUE'); RadioPanel.render(); },
    render: function () {
      var msgs = Comms.inbox().slice(0, 12), html = '<div class="rpf-muted">Channel ' + esc(Comms.channel) + ' · unit ' + esc(Comms.unit) + '</div>' + (msgs.length ? msgs.map(function (m) { return '<div class="rpf-say' + (m.priority >= 2 ? '" style="border-left:3px solid #ff5050' : '') + '">' + esc(m.text_key_or_text) + (m.context_id ? ' <span class="rpf-muted">' + esc(m.context_id) + (db.incidents[m.context_id] && db.incidents[m.context_id].acknowledged_by ? ' · ACK' : '') + '</span>' : '') + '</div>'; }).join('') : '<div class="rpf-muted">No messages</div>');
      var btns = [];
      var open = Incidents.list('open').filter(function (i) { return !i.acknowledged_by; }).slice(0, 3);
      open.forEach(function (i) { btns.push({ label: 'Acknowledge ' + i.incident_id + ' (' + i.event_type + ')', fn: function () { Comms.acknowledge(i.incident_id); Comms.send({ sender_id: Comms.unit, channel: 'dispatch', type: 'ack', text: Comms.unit + ' responding to ' + i.incident_id }); RadioPanel.render(); } }); });
      Comms.channels.forEach(function (c) { if (c !== Comms.channel) btns.push({ label: 'Switch to ' + c, fn: function () { Comms.channel = c; RadioPanel.render(); Hud.refresh(); } }); });
      btns.push({ label: 'Clear messages', fn: function () { Comms.clear(); RadioPanel.render(); } });
      Comms.markRead();
      panel('radio', 'side', 'Radio / Dispatch', html, btns);
    }
  };
  function stationMenu(kind, s) {
    var c, html = '', btns = [];
    if (kind === 'booking') {
      var list = custodyList();
      html = '<div class="rpf-muted">' + esc(s.name) + ' booking desk</div>' + (list.length ? '' : '<div class="rpf-say">No one in your custody.</div>');
      list.forEach(function (n) { btns.push({ label: 'Book ' + n.display_name, note: n.custody_state, fn: function () { var inc = n.incident_refs[n.incident_refs.length - 1] || null; var r = Custody.bookSuspect(n.npc_id, inc, s.id); toast(r.code === 'ALREADY_BOOKED' ? n.display_name + ' is already booked (' + r.booking_id + ')' : r.ok ? n.display_name + ' booked: ' + r.booking_id + (r.booking.assigned_cell_id ? ', ' + r.booking.assigned_cell_id : ', waiting for a free cell') : 'Booking refused: ' + r.code, r.ok ? 'ok' : 'err'); closePanel(); } }); });
    } else if (kind === 'cells') {
      Custody.cells(s.id).forEach(function (cl) { var n = cl.occupant_npc_id && db.npcs[cl.occupant_npc_id]; html += '<div>' + esc(cl.label) + ': ' + (n ? esc(n.display_name) : 'empty') + ' · door ' + esc(cl.door) + '</div>'; });
      Custody.bookings().filter(function (b) { return b.assigned_station_id === s.id && b.booking_status !== 'released'; }).forEach(function (b) { var n = db.npcs[b.npc_id]; btns.push({ label: 'Release ' + (n ? n.display_name : b.npc_id), note: b.booking_id, fn: function () { Custody.release(b.booking_id); toast('Released'); closePanel(); } }); });
    } else if (kind === 'records') {
      Incidents.list().slice(-8).reverse().forEach(function (i) { html += '<div class="rpf-say"><b>' + esc(i.incident_id) + '</b> ' + esc(i.event_type) + ' · ' + esc(i.status) + ' · ' + i.involved_npc_ids.length + ' people · ' + i.statements.length + ' statements</div>'; });
      if (!html) html = '<div class="rpf-muted">No incidents yet.</div>';
    } else if (kind === 'reception') {
      html = '<div class="rpf-say">"Welcome to ' + esc(s.name) + '. How can I help?"</div>';
      btns.push({ label: 'Report a crime', fn: function () { var r = Comms.witnessReport(null, 'Citizen report', mapPos()); toast('Report filed: ' + r.incident.incident_id, 'ok'); closePanel(); } });
    } else if (kind === 'property') {
      html = '<div class="rpf-muted">Evidence/property counter</div>';
      btns.push({ label: 'Store evidence bag', disabled: Inventory.count('evidence_bag') < 1, fn: function () { var r = Inventory.take('evidence_bag', 1); toast(r.ok ? 'Evidence logged' : 'No evidence bags', r.ok ? 'ok' : 'err'); closePanel(); } });
    } else if (kind === 'locker') {
      var l = db.locker.police || { items: {} };
      html = '<div class="rpf-muted">Grade: ' + esc((GRADES[Roles.current().grade] || {}).label || '') + '</div><div>Locker: ' + (Object.keys(l.items || {}).filter(function (k) { return l.items[k] > 0; }).map(function (k) { return k + ' ×' + l.items[k]; }).join(', ') || 'empty') + '</div>';
      Object.keys(GRADES).forEach(function (g) { btns.push({ label: 'Uniform: ' + GRADES[g].label, fn: function () { var r = Loadout.apply(g); toast(r.ok ? 'Uniform: ' + GRADES[g].label + (r.added.length ? ' · issued ' + r.added.join(', ') : '') : 'Go on duty as police first', r.ok ? 'ok' : 'err'); closePanel(); } }); });
    } else if (kind === 'vending') {
      var b = BUSINESSES.station_vending; html = '<div class="rpf-muted">' + esc(b.name) + '</div>';
      b.catalog.forEach(function (line) { var tx = Business.newTransactionId(); btns.push({ label: line.name + ' · $' + line.price, fn: function () { var r = Business.purchase('station_vending', line.item, 1, tx); toast(r.ok ? (r.duplicate ? 'Already bought' : 'Bought ' + line.name) : r.code === 'INSUFFICIENT_FUNDS' ? 'Not enough money' : 'Could not buy (' + r.code + ')', r.ok ? 'ok' : 'err'); closePanel(); } }); });
    }
    Hud.setMode('DIALOGUE'); panel('station', 'side', s.name, html, btns);
  }
  // station markers: offsets from the station entrance (exterior; SA interiors are separate worlds)
  var STATION_POINTS = [
    ['reception', 'Speak to Reception', 0, 6, null], ['booking', 'Open Booking Desk', 6, 6, 'police'], ['cells', 'Assign Cell', 9, 9, 'police'],
    ['records', 'View Incident Record', -6, 6, 'police'], ['property', 'Store Property', -9, 9, 'police'], ['locker', 'Change Uniform', 12, 3, 'police'],
    ['vending', 'Use Vending Machine', -3, 3, null]
  ];
  STATIONS.forEach(function (s) {
    STATION_POINTS.forEach(function (p) {
      Interactions.register({ id: s.id + ':' + p[0], x: s.x + p[2], y: s.y + p[3], category: p[0] === 'vending' ? 'business' : 'public_service', name: p[1], label: p[1], distance: 2.2, requiredJob: p[4], interior: s.id, business: p[0] === 'vending' ? 'station_vending' : null, run: function () { stationMenu(p[0], s); } });
    });
  });

  // ================================================================== input (capture phase, so we win only when we act)
  function typingTarget(e) { var t = e.target; return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable); }
  // v33: one inventory. RRSlots (TAB) is preferred; the old RRInventory panel is only a fallback.
  function TabInv() { var S = window.RRSlots; if (S && S.open && S.isOpen) return S; return window.RRInventory || null; }
  function invIsOpen() { try { var S = window.RRSlots; if (S && S.isOpen && S.isOpen()) return true; var I = window.RRInventory; return !!(I && I.isOpen && I.isOpen()); } catch (e) { return false; } }
  function otherModalOpen() { try { var top = R() && R().top && R().top(); return !!(top && !/^rpf-/.test(top) && top !== 'rr-slots'); } catch (e) { return false; } }
  var confirmOpen = false;
  function onKey(e) {
    lastInput = clock.now();
    if (typingTarget(e) || e.repeat) return;
    var code = e.code;
    if (code === 'Tab' && CFG.tabInventory) {
      var I = TabInv(); if (!I || confirmOpen) return;
      var invOpen = invIsOpen();
      if (!invOpen && (otherModalOpen() || openPanel || (inCar() && !CFG.tabInVehicle))) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (invOpen) { try { if (window.RRSlots && window.RRSlots.isOpen && window.RRSlots.isOpen()) window.RRSlots.close(); } catch (x) { } try { if (window.RRInventory && window.RRInventory.isOpen && window.RRInventory.isOpen()) window.RRInventory.close(); } catch (x) { } Hud.setMode(null); } else { I.open(); Hud.setMode('INVENTORY'); }
      return;
    }
    if (code === 'Escape' && openPanel) { e.preventDefault(); e.stopImmediatePropagation(); closePanel(); return; }
    if (code === CFG.vehicleKey && !openPanel && !otherModalOpen()) { e.preventDefault(); e.stopImmediatePropagation(); VehiclePanel.open(); return; }
    if (code === CFG.radioKey && !openPanel && !otherModalOpen() && (Roles.isLaw() || Inventory.count('police_radio'))) { e.preventDefault(); e.stopImmediatePropagation(); RadioPanel.open(); return; }
    if (code === 'KeyE' && !openPanel && !otherModalOpen() && Hud.worldInput() && !inCar()) {
      var r = Interactions.nearest();
      if (r) { e.preventDefault(); e.stopImmediatePropagation(); Interactions.use(r.id); return; }
      var t = talkCandidate();
      if (t) {
        e.preventDefault(); e.stopImmediatePropagation();
        if (t.ped.cuffed && Roles.isLaw()) { Custody.syncCuffed(t.npc.npc_id); var on = t.npc.custody_state !== 'ESCORTED'; var res = Custody.escort(t.npc.npc_id, on); toast(res.ok ? (on ? 'Escorting ' : 'Holding ') + t.npc.display_name : res.code, res.ok ? 'ok' : 'err'); }
        else TalkPanel.open(t.npc.npc_id, t.ped.id);
      }
    }
  }
  function talkCandidate() {
    if (!CFG.talk) return null;
    var p = call('rrNearestPed', CFG.talkRange); if (!p || p.down) return null;
    var n = Npcs.forHandle(p.id, p.model); if (!n) return null;
    if (['BOOKED', 'IN_CELL'].indexOf(n.custody_state) >= 0) return null;
    Npcs.touch(n.npc_id, { x: p.x, y: -p.z });
    return { npc: n, ped: p };
  }

  // ================================================================== tick
  var lastWanted = 0, tickN = 0;
  function tick() {
    tickN++;
    try {
      if (!origBook) wrapEngineBook();
      watchRole();
      if (!openPanel && forced === 'DIALOGUE') forced = null;
      if (forced === 'INVENTORY' && !invIsOpen()) forced = null;
      // prompt
      promptText = '';
      if (!openPanel && Hud.worldInput() && !inCar()) {
        var r = Interactions.nearest();
        if (r) promptText = Interactions.prompt(r);
        else if (CFG.talk) { var p = call('rrNearestPed', CFG.talkRange); if (p && !p.down) promptText = p.cuffed && Roles.isLaw() ? '[E] Escort / Hold' : '[E] Talk'; }
      }
      Hud.prompt(promptText);
      Hud.refresh(); Hud.renderEdge();
      if (tickN % 8 === 0) { Custody.processQueue(); Seats.sweepStale(); }
      // section 13: a witness reports a crime when the player's wanted level rises near NPCs
      var w = call('wanted') | 0;
      if (w > lastWanted) { var near = (call('rrPedsNear', 25) || [])[0]; if (near) { var n = Npcs.forHandle(near.id, near.model); Comms.witnessReport(n.npc_id, 'Crime in progress', mapPos()); Comms.send({ sender_id: n.npc_id, channel: 'ambient', type: 'witness_report', priority: 1, text: n.display_name + ' is calling the police' }); } }
      lastWanted = w;
      if (CFG.ambientChatter && tickN % 20 === 0) { var two = (call('rrPedsNear', 15) || []).slice(0, 2); if (two.length === 2) { var a1 = Npcs.forHandle(two[0].id, two[0].model), a2 = Npcs.forHandle(two[1].id, two[1].model); Comms.send({ sender_id: a1.npc_id, channel: 'ambient', type: 'ambient', text: a1.display_name + ' to ' + a2.display_name + ': ' + pick(['Nice day, huh?', 'You hear those sirens?', 'Traffic is crazy today.'], a1.npc_id + tickN) }); } }
    } catch (e) { console.warn('[RRFramework] tick', e); }
  }

  // ================================================================== boot
  function start() {
    mountHud(); Inventory.defineAll(); wrapEngineBook(); Custody.reconcileAfterLoad();
    try { window.addEventListener('keydown', onKey, true); } catch (e) { }
    setInterval(tick, 250);
    setTimeout(function () { Inventory.defineAll(); }, 3000);
  }
  if (!doc || doc.readyState === 'complete' || doc.readyState === 'interactive') start(); else doc.addEventListener('DOMContentLoaded', start);

  // ================================================================== terminal
  function term(a) {
    var p = function (t) { try { window.RRTerminal.print(t); } catch (e) { console.log(t); } };
    var c = a[0];
    if (c === 'status') { var cur = Roles.current(); p('RP Framework v' + VERSION + ' · mode ' + Hud.mode() + ' · job ' + (cur.job || 'none') + (cur.duty ? ' on duty (' + cur.grade + ')' : '') + ' · NPCs ' + Object.keys(db.npcs).length + ' · bookings ' + Custody.bookings().filter(function (b) { return b.booking_status !== 'released'; }).length + ' · incidents ' + Incidents.list('open').length + ' open · queued placements ' + db.pendingPlacements.length); }
    else if (c === 'loadout') { var r = Loadout.apply(a[1]); p(r.ok ? 'Loadout ' + r.grade + (r.added.length ? ': issued ' + r.added.join(', ') : ': nothing missing') : 'Not on duty as police'); }
    else if (c === 'leave') { var l = Loadout.leave(); p('Role equipment returned: ' + (l.moved.join(', ') || 'none')); }
    else if (c === 'cells') { Custody.cells(a[1] || nearestStation().station.id).forEach(function (cl) { p(cl.cell_id + ' ' + cl.door + ' ' + (cl.occupant_npc_id ? db.npcs[cl.occupant_npc_id].display_name : 'empty')); }); }
    else if (c === 'bookings') { Custody.bookings().forEach(function (b) { p(b.booking_id + ' ' + (db.npcs[b.npc_id] || {}).display_name + ' ' + b.booking_status + ' ' + (b.assigned_cell_id || '-')); }); }
    else if (c === 'incidents') { Incidents.list().forEach(function (i) { p(i.incident_id + ' ' + i.event_type + ' ' + i.status + ' ' + i.involved_npc_ids.length + ' npcs'); }); }
    else if (c === 'radio') RadioPanel.open();
    else if (c === 'vehicle') VehiclePanel.open();
    else if (c === 'set') { if (!(a[1] in CFG)) return p('Unknown setting. Settings: ' + Object.keys(CFG).join(', ')); var v = a[2]; CFG[a[1]] = v === 'true' ? true : v === 'false' ? false : isNaN(+v) ? v : +v; saveCfg(); Hud.applySettings(); p(a[1] + ' = ' + CFG[a[1]]); }
    else if (c === 'reset') { db = emptyDb(); ensureCells(); persist(); p('RP Framework data reset'); }
    else p('rpf [status|loadout <grade>|leave|cells [station]|bookings|incidents|radio|vehicle|set <key> <value>|reset]');
  }
  var TERM = [['rpf', 'rp'], 'rpf [status|loadout|leave|cells|bookings|incidents|radio|vehicle|set|reset]', 'RP framework: custody, cells, loadout, dispatch, HUD (v29)', term];
  if (window.RRTerminal && window.RRTerminal.cmd) window.RRTerminal.cmd.apply(null, TERM); else (window.__RR_TERM_QUEUE = window.__RR_TERM_QUEUE || []).push(TERM);

  window.RRFramework = {
    version: VERSION, config: CFG, saveConfig: saveCfg, clock: clock,
    interactions: Interactions, inventory: Inventory, roles: Roles, loadout: Loadout, business: Business,
    npcs: Npcs, dialogue: Dialogue, behavior: Behavior, incidents: Incidents, comms: Comms,
    seats: Seats, custody: Custody, hud: Hud, stations: STATIONS,
    panels: { talk: TalkPanel, vehicle: VehiclePanel, radio: RadioPanel, close: closePanel },
    data: function () { return db; }, reload: function () { db = load(); ensureCells(); Custody.reconcileAfterLoad(); return db; },
    _tick: tick, _key: onKey
  };
})();
