/* RealismRoleplay · Housing v1.1 (v15)
 * v15: every house gets its OWN real interior (native SA door/interior pairs, never shared between two houses).
 *      Walk to the door and press E (or \ › Go inside). Leaving through the interior exit puts you back at the house.
 *      Every vanilla burglary house door is also a buyable property now. Door/interior can be changed in F6 › Markers.
 * SA-MP roleplay style housing, plugged into the roleplay core (RRRP) and the phone/sleep home list.
 * - Every house is a world marker: green = for sale, blue = for rent, yellow = yours / rented. Press \ at it.
 * - Buy (cash then bank), sell back for 70%, rent per payday, lock/unlock, set as spawn home.
 * - Inside your home: stash (items + cash), wardrobe, sleep & save, heal, garage store / take out.
 * - Property tax and rent are charged on payday. Owned homes stay in sync with the phone Homes app.
 * Terminal: house [list|buy <id>|sell <id>|rent <id>|unrent|tp <id>|status]
 */
(function () {
  'use strict';
  if (window.RRHousing) return;
  var R = function () { return window.RRUI; };
  var A = function () { return window.__WG_API; };

  function boot(n) {
    if (!window.RRRP || !window.RRUI || !R().profile) { if (n < 120) setTimeout(function () { boot(n + 1); }, 500); return; }
    init();
  }

  function init() {
    var rp = window.RRRP, toast = rp.toast, money = rp.money;
    var COL = { sale: '#3ddc84', rent: '#4aa3ff', mine: '#ffd23f', locked: '#ff5a5a' };

    // ---------------------------------------------------------------- properties
    // Extra properties (map coords). Phone homes are added below with their own ids.
    var EXTRA = [
      { id: 'ganton_shack', name: 'Ganton Shack', x: 2402, y: -1715, z: 13.6, price: 18000, garage: 1, rent: 350, tier: 'Shack' },
      { id: 'idlewood_apt', name: 'Idlewood Apartment', x: 2016, y: -1640, z: 13.5, price: 32000, garage: 1, rent: 600, tier: 'Apartment' },
      { id: 'east_ls_house', name: 'East Los Santos House', x: 2486, y: -1645, z: 14, price: 55000, garage: 2, rent: 900, tier: 'House' },
      { id: 'willowfield_house', name: 'Willowfield House', x: 2523, y: -1958, z: 13.6, price: 42000, garage: 1, rent: 750, tier: 'House' },
      { id: 'verona_condo', name: 'Verona Beach Condo', x: 896, y: -1720, z: 13.5, price: 140000, garage: 2, rent: 2200, tier: 'Condo' },
      { id: 'richman_villa', name: 'Richman Villa', x: 252, y: -1222, z: 75.4, price: 750000, garage: 6, rent: 9500, tier: 'Mansion' },
      { id: 'market_loft', name: 'Market Loft', x: 1124, y: -1385, z: 13.5, price: 95000, garage: 1, rent: 1600, tier: 'Apartment' },
      { id: 'dillimore_house', name: 'Dillimore House', x: 690, y: -540, z: 16.3, price: 38000, garage: 2, rent: 650, tier: 'House' },
      { id: 'blueberry_trailer', name: 'Blueberry Trailer', x: 262, y: -260, z: 1.6, price: 9000, garage: 1, rent: 200, tier: 'Trailer' },
      { id: 'sf_garcia_apt', name: 'Garcia Apartment (SF)', x: -2249, y: 152, z: 35.3, price: 85000, garage: 2, rent: 1400, tier: 'Apartment' },
      { id: 'sf_paradiso_house', name: 'Paradiso House (SF)', x: -2701, y: 820, z: 49.9, price: 210000, garage: 3, rent: 3200, tier: 'House' },
      { id: 'lv_redsands_house', name: 'Redsands House (LV)', x: 1530, y: 2775, z: 10.8, price: 120000, garage: 2, rent: 1900, tier: 'House' },
      { id: 'lv_rockshore_house', name: 'Rockshore House (LV)', x: 2583, y: 718, z: 10.8, price: 90000, garage: 2, rent: 1500, tier: 'House' },
      { id: 'fortcarson_trailer', name: 'Fort Carson Trailer', x: -86, y: 1215, z: 19.7, price: 12000, garage: 1, rent: 250, tier: 'Trailer' }
    ];
    var PROPS = [];

    // ---------------------------------------------------------------- v15 doors & unique interiors
    var DOORKEY = 'rr_house_doors_v1', DOORS = [], visit = null;
    var BUSINESS = /(PIZ|CHICK|BURG(?!L)|FDREST|AMMU|BARB|TATT|GYM|CLOTH|CSDES|CSCHP|CSSPRT|LACS|DS|SHOP|BAR\b|CLUB|CASINO|CAS|POL|PD|HOSP|BANK|GAR|MOD|PNS|LOCO|TRANSF|STAD|ARENA|BOWL|STRIP|RYDB|ZERO|WOOZ|DINER|RESTA|SEX|AIRP|AIR|ATRIUM|PLANE|MALL|OFF|FACT|WARE|BIKE|CAFE|MOTEL|HOTEL|CALIG|4DRAG|PLEAS|SVCAS|JUNK|ABATT|DOJO|SCHOOL|LIBR|CHURCH|BATT|POOL)/i;
    var HOMEY = /(HOUS|HOME|APT|APART|CARL|SWEET|SMOKE|RYDER|DENIS|MILLI|MADD|MDDOG|SAFE|HSE|CRIB|SAVE|FLAT|LOFT|CONDO|VILLA|MANS|TRAIL|SHACK|CABIN|SVHOT|SVLAMD|SVSFMD|SVVGHO|SVLASM|SVSFSM|SVLABIG|SVVGMD|BURHS|BURH|GF)/i;
    function doorStore() { try { return JSON.parse(localStorage.getItem(DOORKEY) || '{}') || {}; } catch (e) { return {}; } }
    function saveDoorStore(o) { try { localStorage.setItem(DOORKEY, JSON.stringify(o)); } catch (e) { } }
    function ikey(d) { return d.area + ':' + (d.exit ? d.exit.map(function (v) { return Math.round(v / 4); }).join(',') : 'L' + d.linkIndex); }
    function nativeDoors() { try { var a = A(); return (a && a.entryExits && a.entryExits()) || []; } catch (e) { return []; } }
    function isBurglary(d) { return !!(d.flags & 4096); }
    function homeyDoor(d) { return isBurglary(d) || HOMEY.test(d.name || '') || HOMEY.test(d.linkName || ''); }
    function businessDoor(d) { return !homeyDoor(d) && (BUSINESS.test(d.name || '') || BUSINESS.test(d.linkName || '')); }
    function doorByIndex(i) { for (var k = 0; k < DOORS.length; k++) if (DOORS[k].index === i) return DOORS[k]; return null; }
    function houseOfInterior(key, exceptId) { for (var k = 0; k < PROPS.length; k++) { var q = PROPS[k]; if (q.door && q.id !== exceptId && ikey(q.door) === key) return q; } return null; }
    function setMarkerFromDoor(p) {
      if (p.door && (p.autoDoor || Math.hypot(p.door.x - p.x, p.door.y - p.y) < 80)) { p.mx = p.door.x; p.my = p.door.y; p.mz = p.door.z; p.atDoor = true; }
      else { p.mx = p.x; p.my = p.y; p.mz = p.z; p.atDoor = false; }
    }
    // Gives every property exactly one interior. Order: your saved / editor choices, then the closest free door within
    // 80 m, then every free vanilla burglary-house door becomes a property of its own, then any remaining free home-like
    // interior for properties that are still without one. An interior already used by a house is never handed out twice.
    function assignDoors() {
      DOORS = nativeDoors();
      if (!DOORS.length) return false;
      var store = doorStore(), used = {}, changed = false;
      PROPS = PROPS.filter(function (p) { return !p.autoDoor; });
      PROPS.forEach(function (p) { p.door = null; });
      function take(p, d) { if (!d || used[ikey(d)]) return false; used[ikey(d)] = p.id; p.door = d; if (!store[p.id] || store[p.id].i !== d.index) { store[p.id] = { i: d.index, n: d.name }; changed = true; } return true; }
      // 1) saved choices (also the editor's)
      PROPS.forEach(function (p) { var s0 = store[p.id]; if (s0 && s0.none) return; if (s0) { var d = doorByIndex(s0.i); if (d && d.name === s0.n) take(p, d); } });
      // 2) nearest free door within 80 m
      PROPS.forEach(function (p) {
        if (p.door || (store[p.id] && store[p.id].none)) return;
        var best = null, bd = 80;
        DOORS.forEach(function (d) { if (used[ikey(d)] || businessDoor(d)) return; var dd = Math.hypot(d.x - p.x, d.y - p.y); if (dd < bd) { bd = dd; best = d; } });
        take(p, best);
      });
      // 3) every free burglary-house door is a property too
      var n = 0;
      DOORS.forEach(function (d) {
        if (!isBurglary(d) || used[ikey(d)]) return;
        n++;
        var price = 20000 + ((d.index * 7919) % 17) * 6000, id = 'door_' + d.index;
        var q = { id: id, name: 'House ' + (d.name ? d.name.replace(/[_-]+/g, ' ') : '#' + d.index) + ' (' + Math.round(d.x) + ', ' + Math.round(d.y) + ')', x: d.x, y: d.y, z: d.z,
          price: price, garage: price > 80000 ? 2 : 1, rent: Math.max(250, Math.round(price * 0.015)), tier: tierOf(price), autoDoor: true };
        PROPS.push(q); take(q, d);
      });
      // 4) leftovers: properties far from any door get a free home-like interior (closest first)
      PROPS.forEach(function (p) {
        if (p.door || (store[p.id] && store[p.id].none)) return;
        var best = null, bd = 1e9;
        DOORS.forEach(function (d) { if (used[ikey(d)] || businessDoor(d)) return; var dd = Math.hypot(d.x - p.x, d.y - p.y) - (homeyDoor(d) ? 5000 : 0); if (dd < bd) { bd = dd; best = d; } });
        take(p, best);
      });
      PROPS.forEach(setMarkerFromDoor);
      if (changed) saveDoorStore(store);
      return true;
    }
    function setDoor(id, index) {
      var p = prop(id); if (!p) return 'No such property';
      var store = doorStore();
      if (index === null || index === 'none') { store[p.id] = { none: true }; saveDoorStore(store); rebuild(); return 'OK'; }
      var d = doorByIndex(+index); if (!d) return 'No such door';
      var other = houseOfInterior(ikey(d), p.id);
      if (other) { // swap so the interior stays unique
        if (p.door) store[other.id] = { i: p.door.index, n: p.door.name }; else store[other.id] = { none: true };
      }
      store[p.id] = { i: d.index, n: d.name }; saveDoorStore(store); rebuild();
      return other ? 'Swapped interiors with ' + other.name : 'OK';
    }
    function rebuild() { PROPS.forEach(function (p) { rp.removePoint('house_' + p.id); rp.removePoint('housein_' + p.id); removeHomeSpots(p); }); buildProps(); assignDoors(); placeMarkers(); }
    function enterHouse(p, tour) {
      if (!p) return false;
      if (rp.inCar()) { toast('Get out of the vehicle first', 'err'); return false; }
      if (!p.door) { toast(p.name + ' has no interior of its own yet (every free interior is taken). Pick one in F6 › Markers.', 'warn', 4500); return false; }
      if (!hasAccess(p.id) && !tour) { toast('You do not have the keys to ' + p.name, 'err'); return false; }
      if (D().locked[p.id] && !hasAccess(p.id)) { toast('Locked', 'err'); return false; }
      var ok = false; try { ok = A().enterDoor(p.door.index); } catch (e) { }
      if (!ok) { toast('The door did not open. Try again in a second.', 'warn'); return false; }
      visit = { id: p.id, inside: false, t: Date.now(), tour: !!tour }; lastHouse = p; rp.close();
      return true;
    }
    function watchVisit() {
      if (!visit) return;
      var ar = 0; try { ar = A().area() | 0; } catch (e) { }
      if (ar !== 0) { visit.inside = true; return; }
      if (!visit.inside) { if (Date.now() - visit.t > 15000) visit = null; return; }
      var p = prop(visit.id); visit = null;
      if (!p) return;
      setTimeout(function () {
        var m = rp.me(); if (!m) return;
        var x = p.mx, y = p.my;
        if (Math.hypot(m.x - x, m.y - y) > 25) { try { R().teleport(x, y, (p.mz || p.z) + 1); } catch (e) { } }
      }, 900);
    }
    setInterval(watchVisit, 400);
    document.addEventListener('keydown', function (e) {
      if (e.code !== 'KeyE' || e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
      var t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (document.getElementById('rr-rp')) return;
      var ar = 0; try { ar = A().area() | 0; } catch (x) { }
      if (ar !== 0 || rp.inCar()) return;
      var m = rp.me(); if (!m) return;
      var best = null, bd = 3.6;
      PROPS.forEach(function (p) { if (p.mx == null) return; var d = Math.hypot(p.mx - m.x, p.my - m.y); if (d < bd && Math.abs((p.mz || 0) - m.z) < 6) { bd = d; best = p; } });
      if (!best) return;
      if (hasAccess(best.id)) enterHouse(best, false);
      else if (enterHouse(best, true)) toast('Viewing ' + best.name + ' · press \\ at the door to buy or rent it', 'ok', 3000);
    }, true);
    function tierOf(price) { return price <= 0 ? 'Family home' : price < 15000 ? 'Room' : price < 60000 ? 'House' : price < 200000 ? 'Large house' : 'Mansion'; }
    function buildProps() {
      PROPS = [];
      var ph = (window.RRPhone && window.RRPhone.homes) || [];
      ph.forEach(function (hm) {
        var l = null; try { l = window.RRPhone.homeLoc(hm); } catch (e) { }
        if (!l || !isFinite(l.x)) return;
        PROPS.push({ id: hm.id, name: hm.name, x: l.x, y: l.y, z: l.z, price: hm.price || 0, garage: hm.garage || 1,
          rent: hm.price > 0 ? Math.max(150, Math.round(hm.price * 0.015)) : 0, tier: tierOf(hm.price || 0), phone: true });
      });
      if (!PROPS.some(function (p) { return p.id === 'grove'; })) PROPS.unshift({ id: 'grove', name: 'Grove Street (family home)', x: 2495, y: -1688, z: 13.5, price: 0, garage: 2, rent: 0, tier: 'Family home', phone: true });
      EXTRA.forEach(function (e) { if (!PROPS.some(function (p) { return p.id === e.id; })) PROPS.push(e); });
    }
    function prop(id) { id = String(id || '').toLowerCase(); return PROPS.find(function (p) { return p.id === id; }) || PROPS.find(function (p) { return p.name.toLowerCase().indexOf(id) >= 0; }); }

    // ---------------------------------------------------------------- state
    function P() { return R().profile; }
    function D() {
      var d = rp.data();
      if (!d.housing || typeof d.housing !== 'object') d.housing = { rent: null, locked: {}, stash: {}, bought: 0, sold: 0 };
      var h = d.housing;
      if (!h.locked) h.locked = {}; if (!h.stash) h.stash = {};
      return h;
    }
    function ownedIds() { var p = P(); if (!Array.isArray(p.homes)) p.homes = []; if (p.homes.indexOf('grove') < 0) p.homes.unshift('grove'); return p.homes; }
    function owns(id) { return ownedIds().indexOf(id) >= 0; }
    function rented(id) { var r = D().rent; return !!(r && r.id === id); }
    function hasAccess(id) { return owns(id) || rented(id); }
    function stash(id) { var s = D().stash; if (!s[id]) s[id] = { cash: 0, items: {} }; return s[id]; }
    function save() { try { R().saveProfile(); } catch (e) { } rp.save(); }
    function state(p) { return owns(p.id) ? 'mine' : rented(p.id) ? 'mine' : (D().rent && D().rent.id === p.id) ? 'mine' : 'sale'; }

    // ---------------------------------------------------------------- markers
    function colorFor(p) { if (hasAccess(p.id)) return D().locked[p.id] ? COL.locked : COL.mine; return p.price > 0 && p.rent && !p.phone ? COL.rent : COL.sale; }
    function labelFor(p) {
      if (owns(p.id)) return p.name + ' (your home)';
      if (rented(p.id)) return p.name + ' (renting)';
      if (p.price <= 0) return p.name;
      return p.name + ' · ' + money(p.price) + (p.rent ? ' or ' + money(p.rent) + '/payday' : '');
    }
    function placeMarkers() { PROPS.forEach(refreshMarker); }
    function refreshMarker(p) {
      if (p.mx == null) setMarkerFromDoor(p);
      rp.point({ id: 'house_' + p.id, x: p.mx, y: p.my, z: p.mz, fixed: !!p.atDoor, color: colorFor(p), label: labelFor(p) + (p.door ? ' · E to enter' : ''), name: p.name, group: 'Houses', use: function () { houseMenu(p); } });
      if (p.door && p.door.exit) {
        var ex = p.door.exit; // interior spawn point: home menu marker, only shown while you are in THIS house
        rp.point({ id: 'housein_' + p.id, x: ex[0] + 1.5, y: ex[1], z: ex[2] - 1, area: p.door.area, fixed: true, r: 2, tall: 1.2, color: '#ffd23f', label: 'Home menu · ' + p.name, name: p.name + ' (inside)', group: 'House interiors',
          when: function () { return !!(visit && visit.id === p.id) || (lastHouse === p); }, use: function () { if (hasAccess(p.id)) homeMenu(p); else houseMenu(p); } });
        homeSpots(p, ex);
      }
    }
    // v23: usage markers INSIDE the house (bed, wardrobe / changing room, kitchen fridge + sink, shower, stash).
    // Offsets are metres from the interior spawn point; every one can be moved with the marker editor (F6), by id.
    var HOME_SPOTS = [
      ['bed', 3.0, 2.2, 'Bed · sleep / save', '#ffd23f'],
      ['wardrobe', 3.0, -1.2, 'Closet · changing room', '#b388ff'],
      ['fridge', -2.6, 2.0, 'Kitchen · fridge', '#4caf50'],
      ['sink', -2.6, 3.4, 'Kitchen · sink (drink water)', '#4fc3f7'],
      ['shower', 1.0, 4.0, 'Bathroom · shower', '#4fc3f7'],
      ['stash', -1.0, -2.2, 'Stash · storage', '#ff9800']
    ];
    var homeCd = {};
    function homeCool(k, sec) { var t = Date.now(); if (homeCd[k] && t - homeCd[k] < sec * 1000) { toast('Wait ' + Math.ceil((sec * 1000 - (t - homeCd[k])) / 1000) + ' s', 'err'); return false; } homeCd[k] = t; return true; }
    function homeNeed(k, v) { try { var n = D().needs || (D().needs = {}); n[k] = Math.max(0, Math.min(100, (n[k] || 0) + v)); save(); } catch (e) { } }
    function homeAction(p, kind) {
      lastHouse = p;
      if (!hasAccess(p.id)) return toast('Buy or rent ' + p.name + ' to use this', 'err');
      if (kind === 'bed') { if (window.RRSleep && window.RRSleep.menu) return window.RRSleep.menu(); return homeMenu(p); }
      if (kind === 'wardrobe') { if (window.RRClothing && window.RRClothing.wardrobe) return window.RRClothing.wardrobe(); return toast('Clothing is not loaded', 'err'); }
      if (kind === 'fridge') { if (!homeCool(p.id + ':fridge', 300)) return; homeNeed('food', 35); homeNeed('drink', 25); return toast('You grab a snack from the fridge', 'ok'); }
      if (kind === 'sink') { if (!homeCool(p.id + ':sink', 60)) return; homeNeed('drink', 30); return toast('You drink a glass of water', 'ok'); }
      if (kind === 'shower') { if (!homeCool(p.id + ':shower', 120)) return; homeNeed('energy', 15); return toast('You take a shower and feel fresh', 'ok'); }
      if (kind === 'stash') return stashMenu(p);
    }
    function homeSpots(p, ex) {
      HOME_SPOTS.forEach(function (s) {
        rp.point({ id: 'homeuse_' + p.id + '_' + s[0], x: ex[0] + s[1], y: ex[1] + s[2], z: ex[2] - 1, area: p.door.area, fixed: true, r: 1.3, prio: 2,
          color: s[4], label: s[3], name: p.name + ' · ' + s[3], group: 'House interiors',
          when: function () { return !!(visit && visit.id === p.id) || (lastHouse === p); },
          use: function () { homeAction(p, s[0]); } });
      });
    }
    function removeHomeSpots(p) { HOME_SPOTS.forEach(function (s) { rp.removePoint('homeuse_' + p.id + '_' + s[0]); }); }

    // ---------------------------------------------------------------- actions
    function buy(p) {
      if (!p) return toast('No such property', 'err');
      if (owns(p.id)) return toast('You already own ' + p.name, 'warn');
      if (p.price <= 0) { ownedIds().push(p.id); save(); refreshMarker(p); return toast(p.name + ' is yours', 'ok'); }
      var lvl = (rp.data().level || 1), need = p.price >= 200000 ? 3 : p.price >= 60000 ? 2 : 1;
      if (lvl < need) return toast('You need RP level ' + need + ' to buy this property (you are level ' + lvl + ')', 'err', 3500);
      if (!R().pay(p.price, 'House: ' + p.name)) return false;
      ownedIds().push(p.id); P().home = p.id;
      var h = D(); h.bought++; if (h.rent && h.rent.id === p.id) h.rent = null;
      save(); refreshMarker(p);
      toast('You bought ' + p.name + ' for ' + money(p.price) + '. It is now your spawn home.', 'ok', 4000);
      return true;
    }
    function sell(p) {
      if (!p || !owns(p.id)) return toast('You do not own that property', 'err');
      if (p.id === 'grove') return toast('The family home on Grove Street can not be sold', 'err');
      var back = Math.round(p.price * 0.7), ids = ownedIds();
      ids.splice(ids.indexOf(p.id), 1);
      if (P().home === p.id) P().home = 'grove';
      var s = D().stash[p.id];
      if (s) { if (s.cash) R().addCash(s.cash, 'Stash cash from ' + p.name); Object.keys(s.items || {}).forEach(function (k) { if (s.items[k] > 0) rp.addItem(k, s.items[k]); }); delete D().stash[p.id]; }
      delete D().locked[p.id];
      P().bank = Math.round((P().bank || 0) + back); R().logTx('Sold ' + p.name, back, 'bank');
      D().sold++; save(); refreshMarker(p);
      toast('Sold ' + p.name + ' for ' + money(back) + ' (70%) to your bank. Your stash was moved to your pockets.', 'ok', 4500);
      return true;
    }
    function rent(p) {
      if (!p || !p.rent) return toast('That property is not for rent', 'err');
      if (owns(p.id)) return toast('You own this place already', 'warn');
      var h = D();
      if (h.rent && h.rent.id !== p.id) return toast('You already rent ' + (prop(h.rent.id) || {}).name + '. Stop renting it first.', 'err', 3500);
      if (!R().pay(p.rent, 'Rent: ' + p.name)) return false;
      h.rent = { id: p.id, since: Date.now() }; save(); refreshMarker(p);
      toast('You rent ' + p.name + '. ' + money(p.rent) + ' is taken every payday.', 'ok', 3500);
      return true;
    }
    function unrent() {
      var h = D(); if (!h.rent) return toast('You are not renting anywhere', 'warn');
      var p = prop(h.rent.id); h.rent = null; save(); if (p) refreshMarker(p);
      toast('You moved out' + (p ? ' of ' + p.name : ''), 'ok');
    }
    function goTo(p) {
      if (!p) return;
      if (D().locked[p.id] && !hasAccess(p.id)) return toast('Locked', 'err');
      try { R().teleport(p.x, p.y, p.z + 1); toast('Arrived at ' + p.name, 'ok', 1500); } catch (e) { toast('Could not travel there', 'err'); }
    }
    function gps(p) { rp.setNav({ name: p.name, x: p.x, y: p.y, z: p.z, radius: 6 }); toast('GPS set: ' + p.name, 'ok', 1500); }

    // ---------------------------------------------------------------- inside-home features
    var lastHouse = null;
    function nearHouse(maxD) {
      var me = rp.me(); if (!me) return null;
      var best = null, bd = maxD || 15;
      PROPS.forEach(function (p) { var d = Math.hypot(p.x - me.x, p.y - me.y); if (d < bd) { bd = d; best = p; } });
      return best;
    }
    function inside() {
      try { if (lastHouse && (A().area() | 0) !== 0 && hasAccess(lastHouse.id)) return lastHouse; } catch (e) { }
      var p = nearHouse(15); if (p && hasAccess(p.id)) return p;
      try { var b = window.RRSleep && window.RRSleep.atBed(); if (b) return prop(b.id) || lastHouse; } catch (e) { }
      return null;
    }
    function stashMenu(p) {
      rp.page({ title: 'Stash · ' + p.name, build: function () {
        var s = stash(p.id), inv = rp.data().inv || {}, items = [];
        items.push({ label: 'Put cash in', right: money(R().cash()), fn: function () {
          rp.ask('Deposit to stash', 'Amount', Math.min(1000, R().cash()), function (v) {
            var n = Math.floor(+v); if (!(n > 0) || n > R().cash()) return toast('Not enough cash', 'err');
            R().addCash(-n, 'Stash deposit'); s.cash += n; save(); rp.refresh();
          });
        } });
        items.push({ label: 'Take cash out', right: money(s.cash), fn: function () {
          rp.ask('Take from stash', 'Amount', s.cash, function (v) {
            var n = Math.floor(+v); if (!(n > 0) || n > s.cash) return toast('Not that much in the stash', 'err');
            s.cash -= n; R().addCash(n, 'Stash withdrawal'); save(); rp.refresh();
          });
        } });
        Object.keys(inv).filter(function (k) { return inv[k] > 0 && rp.items[k]; }).forEach(function (k) {
          items.push({ label: 'Store ' + rp.items[k].name, right: 'pockets ×' + inv[k], fn: function () { inv[k]--; s.items[k] = (s.items[k] || 0) + 1; save(); rp.refresh(); } });
        });
        Object.keys(s.items).filter(function (k) { return s.items[k] > 0 && rp.items[k]; }).forEach(function (k) {
          items.push({ label: 'Take ' + rp.items[k].name, right: 'stash ×' + s.items[k], fn: function () { s.items[k]--; inv[k] = (inv[k] || 0) + 1; save(); rp.refresh(); } });
        });
        return { text: 'Stash cash ' + money(s.cash) + ' · items are safe here even if you die.', items: items };
      } });
    }
    function garageCap() {
      var sum = 0; ownedIds().forEach(function (id) { var p = prop(id); sum += p ? (p.garage || 1) : 1; });
      var r = D().rent; if (r) { var rp2 = prop(r.id); if (rp2) sum += Math.min(1, rp2.garage || 1); }
      return Math.max(2, sum);
    }
    function vname(id) { var v = null; try { v = R().findVehicle(id); } catch (e) { } return v ? v[3] : 'Vehicle ' + id; }
    function garageMenu(p) {
      rp.page({ title: 'Garage · ' + p.name, build: function () {
        var g = P().garage = P().garage || [], items = [];
        items.push({ label: 'Store the car I am in', fn: function () {
          var id = null; try { id = A().vehicleModel(); } catch (e) { }
          if (id == null || !rp.inCar()) return toast('Drive a vehicle to your home first', 'err');
          if (g.length >= garageCap()) return toast('Garage full (' + g.length + '/' + garageCap() + '). Buy a bigger home.', 'err');
          var v = null; try { v = R().findVehicle(id); } catch (e) { }
          g.push({ id: v ? v[0] : id, plate: 'RP' + Math.floor(1000 + Math.random() * 9000), price: v ? Math.round(R().price(v) * 0.6) : 5000, t: Date.now(), home: p.id });
          save(); toast(vname(id) + ' stored at ' + p.name, 'ok'); rp.refresh();
        } });
        g.forEach(function (c, i) {
          items.push({ label: vname(c.id), right: c.plate || '', fn: function () {
            if (rp.inCar()) return toast('Get out of your current vehicle first', 'err');
            Promise.resolve(R().spawn(c.id, { drive: true })).then(function (car) { if (car !== null) { g.splice(i, 1); save(); rp.close(); } });
          } });
        });
        return { text: g.length + '/' + garageCap() + ' spaces used (all your homes share one garage list).', items: items };
      } });
    }
    function homeMenu(p) {
      lastHouse = p;
      var h = D(), locked = !!h.locked[p.id];
      var items = [
        { label: 'Stash', fn: function () { stashMenu(p); } },
        { label: 'Wardrobe', fn: function () { if (window.RRClothing) window.RRClothing.wardrobe(); else toast('Clothing is not loaded', 'err'); } },
        { label: 'Sleep 8 h & save', fn: function () {
          if (window.RRSleep && window.RRSleep.sleep) { rp.close(); try { window.RRSleep.sleep(8); } catch (e) { toast('Could not sleep here', 'err'); } }
          else { try { R().autosave && R().autosave(); toast('Game saved', 'ok'); } catch (e) { } }
        } },
        { label: 'Rest (heal)', right: 'free', fn: function () {
          try { A().heal(); } catch (e) { }
          try { var d = rp.data(); d.energy = Math.min(100, (d.energy || 0) + 25); rp.save(); } catch (e) { }
          toast('You rested and feel better', 'ok');
        } },
        { label: 'Garage', fn: function () { garageMenu(p); } },
        { label: locked ? 'Unlock door' : 'Lock door', fn: function () { h.locked[p.id] = !locked; save(); refreshMarker(p); toast(p.name + (locked ? ' unlocked' : ' locked'), 'ok'); rp.back(); homeMenu(p); } },
        { label: P().home === p.id ? '● Spawn home' : 'Set as spawn home', fn: function () { P().home = p.id; save(); toast('You will spawn at ' + p.name, 'ok'); rp.back(); homeMenu(p); } }
      ];
      var inNow = 0; try { inNow = A().area() | 0; } catch (e) { }
      if (p.door && inNow === 0) items.unshift({ label: 'Go inside', right: 'E', fn: function () { enterHouse(p, false); } });
      if (owns(p.id) && p.id !== 'grove') items.push({ label: 'Sell for ' + money(Math.round(p.price * 0.7)), fn: function () { rp.confirm('Sell ' + p.name + '?', 'You get 70% back: ' + money(Math.round(p.price * 0.7)) + '.', function () { sell(p); rp.close(); }); } });
      if (rented(p.id)) items.push({ label: 'Stop renting', fn: function () { rp.confirm('Move out?', 'You stop paying ' + money(p.rent) + ' every payday.', function () { unrent(); rp.close(); }); } });
      rp.page({ title: p.name, text: (owns(p.id) ? 'Your home' : 'Rented · ' + money(p.rent) + '/payday') + ' · ' + p.tier + ' · garage ' + (p.garage || 1) + (locked ? ' · locked' : ''), items: items });
    }
    function houseMenu(p) {
      if (hasAccess(p.id)) return homeMenu(p);
      var items = [];
      if (p.price > 0) items.push({ label: 'Buy · ' + money(p.price), fn: function () { rp.confirm('Buy ' + p.name + '?', 'Price ' + money(p.price) + ' (cash first, then bank). Property tax is charged every payday.', function () { if (buy(p)) { rp.close(); homeMenu(p); } }); } });
      else items.push({ label: 'Claim (free)', fn: function () { buy(p); rp.close(); } });
      if (p.rent) items.push({ label: 'Rent · ' + money(p.rent) + ' per payday', fn: function () { if (rent(p)) { rp.close(); homeMenu(p); } } });
      if (p.door) items.push({ label: 'Tour inside', fn: function () { enterHouse(p, true); } });
      else items.push({ label: 'View inside (preview)', fn: function () { toast(p.tier + ' with ' + (p.garage || 1) + ' garage space' + ((p.garage || 1) > 1 ? 's' : '') + '. No free interior is assigned yet.', 'ok', 3500); } });
      rp.page({ title: p.name, text: p.tier + ' · ' + money(p.price) + (p.rent ? ' · rent ' + money(p.rent) + '/payday' : '') + '\nCash ' + money(R().cash()) + ' · Bank ' + money(P().bank || 0), items: items });
    }

    // ---------------------------------------------------------------- lists / F6 menu
    function listMenu(filter) {
      rp.page({ title: filter === 'mine' ? 'My properties' : 'Real estate', build: function () {
        var list = PROPS.filter(function (p) { return filter === 'mine' ? hasAccess(p.id) : !owns(p.id); });
        list.sort(function (a, b) { return a.price - b.price; });
        return {
          text: filter === 'mine' ? 'Tap one to set the GPS. Manage it at its door marker.' : 'Green markers are for sale. Tap one for options.',
          items: list.map(function (p) {
            return { label: p.name, right: filter === 'mine' ? (owns(p.id) ? 'owned' : 'rented') : money(p.price), fn: function () {
              rp.page({ title: p.name, text: p.tier + ' · ' + money(p.price) + (p.rent ? ' · rent ' + money(p.rent) : ''), items: [
                { label: 'Set GPS', fn: function () { gps(p); rp.close(); } },
                { label: 'Travel there (taxi · ' + money(150) + ')', fn: function () { if (R().pay(150, 'Taxi to ' + p.name)) { rp.close(); goTo(p); } } }
              ] });
            } };
          })
        };
      } });
    }
    function mainMenu() {
      var here = inside();
      var items = [
        { label: 'My properties', right: ownedIds().length + (D().rent ? ' +1 rented' : ''), fn: function () { listMenu('mine'); } },
        { label: 'Real estate listings', fn: function () { listMenu('sale'); } }
      ];
      if (here) items.unshift({ label: 'Home menu · ' + here.name, fn: function () { homeMenu(here); } });
      rp.page({ title: 'Housing', text: 'Property tax ' + money(taxDue()) + ' per payday' + (D().rent ? ' · rent ' + money((prop(D().rent.id) || {}).rent || 0) : ''), items: items });
    }
    function taxDue() {
      var t = 0; ownedIds().forEach(function (id) { var p = prop(id); if (p && p.price > 0) t += Math.min(1500, Math.round(p.price * 0.002)); });
      return t;
    }

    rp.addMenu('Housing', mainMenu, 35);
    rp.addGps(function () { return PROPS.filter(function (p) { return hasAccess(p.id); }).map(function (p) { return { name: 'Home · ' + p.name, x: p.x, y: p.y, z: p.z }; }); });
    rp.onPayday(function () {
      var out = [], t = taxDue(); if (t) out.push(['Property tax', -t]);
      var r = D().rent; if (r) { var p = prop(r.id); if (p && p.rent) out.push(['Rent ' + p.name, -p.rent]); }
      return out;
    });

    // ---------------------------------------------------------------- terminal
    (function term(n) {
      var TT = window.RRTerminal; if (!TT || !TT.cmd) { if (n < 60) setTimeout(function () { term(n + 1); }, 1000); return; }
      TT.cmd('house', 'house [list|mine|buy <id>|sell <id>|rent <id>|unrent|tp <id>|gps <id>|enter <id>|door <id>|menu|status]', 'Housing: buy, sell, rent and manage homes', function (a) {
        var c = (a[0] || 'status').toLowerCase(), p = a[1] ? prop(a.slice(1).join(' ')) : null;
        if (c === 'list') return PROPS.map(function (q) { return q.id + ' · ' + q.name + ' · ' + money(q.price) + (q.rent ? ' / rent ' + money(q.rent) : '') + (owns(q.id) ? ' [owned]' : rented(q.id) ? ' [rented]' : ''); }).join('\n');
        if (c === 'mine') return PROPS.filter(function (q) { return hasAccess(q.id); }).map(function (q) { return q.id + ' · ' + q.name; }).join('\n') || 'No homes';
        if (c === 'menu') { mainMenu(); return 'Opened'; }
        if (c === 'unrent') { unrent(); return 'OK'; }
        if (c === 'status') return 'Owned: ' + ownedIds().join(', ') + '\nRenting: ' + (D().rent ? D().rent.id : 'none') + '\nSpawn home: ' + (P().home || 'grove') + '\nTax per payday: ' + money(taxDue()) + '\nGarage: ' + (P().garage || []).length + '/' + garageCap();
        if (!p) return 'Unknown property. Try: house list';
        if (c === 'buy') return buy(p) ? 'Bought ' + p.name : 'Not bought';
        if (c === 'sell') return sell(p) ? 'Sold ' + p.name : 'Not sold';
        if (c === 'rent') return rent(p) ? 'Renting ' + p.name : 'Not rented';
        if (c === 'tp') { goTo(p); return 'Teleported to ' + p.name; }
        if (c === 'gps') { gps(p); return 'GPS set'; }
        if (c === 'enter') return enterHouse(p, true) ? 'Entering ' + p.name : 'Could not enter';
        if (c === 'door') return p.door ? p.name + ' → door ' + p.door.index + ' ' + p.door.name + ' (interior ' + p.door.area + ')' : p.name + ' has no interior';
        return 'Usage: house [list|mine|buy|sell|rent|unrent|tp|gps|menu|status]';
      });
    })(0);

    buildProps(); assignDoors(); placeMarkers();
    // the phone and the native door list may load after us: rebuild until both are there
    (function retry(n) {
      setTimeout(function () {
        var hadDoors = DOORS.length > 0, before = PROPS.length;
        var ph = ((window.RRPhone && window.RRPhone.homes) || []).length;
        if (!hadDoors || ph && !PROPS.some(function (p) { return p.phone && p.id !== 'grove'; })) { rebuild(); }
        if ((!DOORS.length || PROPS.length === before && !hadDoors) && n < 30) retry(n + 1);
      }, n ? 4000 : 3000);
    })(0);

    window.RRHousing = {
      version: '1.1', props: function () { return PROPS.slice(); }, prop: prop, enter: function (id) { return enterHouse(prop(id), true); },
      setDoor: setDoor, rebuild: rebuild, doors: function () { return DOORS.slice(); }, interiorKey: ikey, isBusinessDoor: businessDoor,
      interiorOwner: function (d) { var q = houseOfInterior(ikey(d)); return q ? q.id : null; }, buy: function (id) { return buy(prop(id)); },
      sell: function (id) { return sell(prop(id)); }, rent: function (id) { return rent(prop(id)); }, unrent: unrent,
      owned: function () { return ownedIds().slice(); }, inside: inside, menu: mainMenu, home: function (id) { var p = prop(id); if (p) houseMenu(p); }
    };
  }

  boot(0);
})();
