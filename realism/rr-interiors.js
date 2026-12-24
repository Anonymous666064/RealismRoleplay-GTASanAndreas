/* RealismRoleplay v18 · rr-interiors.js
 * Furnishes interiors with interaction markers (restaurant registers, gym ring/bag/bench,
 * Ammu-Nation counters + range, clothing changing rooms, barbers, tattoo & piercing,
 * police lobby/lockers/armory, beds/fridges/wardrobes, bars, clubs, betting, 24/7 registers),
 * entrance markers at every store door, gas-station store interiors (shared 24/7 interiors —
 * the engine cannot create new interiors), property "For Sale" signs, business purchases,
 * `tp/ x y z [area]` + `tplist` terminal commands and an F6 "Teleport locations" menu.
 * Interior positions are offsets from each interior's spawn point: tune any marker with F2.
 */
(function () {
  'use strict';
  if (window.RRInteriors) return;
  var RP = function () { return window.RRRP; }, A = function () { return window.__WG_API; }, R = function () { return window.RRUI; };
  var LS = window.localStorage;
  function toast(m, k, ms) { try { RP().toast(m, k, ms); } catch (e) { console.log('[RRInteriors]', m); } }
  function D() { var d = RP().data; return typeof d === 'function' ? d() : d; }
  function save() { try { RP().save(); } catch (e) { } }
  function money(n) { try { return RP().money(n); } catch (e) { return '$' + n; } }
  function pay(n, what) { try { return R().pay(n, what); } catch (e) { return false; } }
  function need(k, v) { try { RP().addNeed(k, v); } catch (e) { } }
  function respect(n) { var d = D(); d.respect = (d.respect || 0) + n; }
  function page(p) { return RP().page(p); }
  function replace(p) { return RP().replace(p); }

  // ---------- cooldowns ----------
  var CD = {}; try { CD = JSON.parse(LS.getItem('rr_int_cd') || '{}'); } catch (e) { }
  function cool(key, sec) {
    var now = Date.now(), t = CD[key] || 0;
    if (now < t) { toast('Wait ' + Math.ceil((t - now) / 1000) + 's before doing that again', 'err'); return false; }
    CD[key] = now + sec * 1000; try { LS.setItem('rr_int_cd', JSON.stringify(CD)); } catch (e) { } return true;
  }

  // ---------- generic menus ----------
  function foodMenu(title, items) {
    page({ title: title, build: function () {
      return { text: 'Cash ' + money(R().cash ? R().cash() : 0) + ' · Food ' + Math.round(D().needs.food) + ' · Drink ' + Math.round(D().needs.drink),
        items: items.map(function (it) { return { label: it[0], right: money(it[1]), fn: function () {
          if (!pay(it[1], title)) return toast('Not enough money', 'err');
          if (it[2]) need('food', it[2]); if (it[3]) need('drink', it[3]); if (it[4]) need('energy', it[4]);
          save(); toast(it[0] + ' — enjoyed', 'ok'); RP().refresh && RP().refresh();
        } }; }) };
    } });
  }
  var DINER = [['Breakfast plate', 12, 45, 5, 10], ['Burger & fries', 10, 40, 0, 0], ['Pancakes', 8, 30, 0, 5], ['Coffee', 3, 0, 15, 20], ['Milkshake', 5, 10, 25, 0], ['Apple pie', 6, 20, 0, 5]];
  var DONUTS = [['Glazed donut', 3, 15, 0, 5], ['Box of 6 donuts', 12, 50, 0, 10], ['Coffee', 3, 0, 15, 20], ['Hot chocolate', 4, 5, 20, 5]];
  var BAR = [['Beer', 6, 0, 20, -5], ['Whiskey', 12, 0, 10, -8], ['Cocktail', 14, 0, 15, -6], ['Soda', 3, 0, 25, 0], ['Bar snacks', 5, 20, 0, 0]];
  function restaurant(type, name) { return function () { RP().shopMenu({ name: name, type: type }); }; }
  function store247(name) { return function () { RP().shopMenu({ name: name || '24/7', type: 'store' }); }; }

  // ---------- gym ----------
  function gymStat(k) { var d = D(); d.gym = d.gym || { boxing: 0, bag: 0, bench: 0 }; d.gym[k] = (d.gym[k] || 0) + 1; return d.gym[k]; }
  function gymBoxing(id) { if (D().needs.energy < 20) return toast('Too tired to train', 'err'); if (!cool(id, 90)) return;
    RP().workout(120, -30, 200); respect(2); var n = gymStat('boxing'); save(); toast('Sparred in the ring · Boxing sessions ' + n + ' · +2 respect', 'ok'); }
  function gymBag(id) { if (D().needs.energy < 15) return toast('Too tired to train', 'err'); if (!cool(id, 45)) return;
    RP().workout(40, -25, 20); var n = gymStat('bag'); if (n % 5 === 0) respect(1); save(); toast('Punching bag workout · sessions ' + n, 'ok'); }
  function gymBench(id) { if (D().needs.energy < 20) return toast('Too tired to train', 'err'); if (!cool(id, 60)) return;
    RP().workout(60, -20, 50); var n = gymStat('bench'); save(); toast('Bench press set done · sessions ' + n, 'ok'); }

  // ---------- Ammu-Nation ----------
  var GUNS = [['Knife', 4, 1, 100, 0], ['Baseball bat', 5, 1, 60, 0], ['Pistol', 22, 60, 800, 1], ['Silenced pistol', 23, 60, 1000, 1], ['Desert Eagle', 24, 40, 2500, 1],
    ['Shotgun', 25, 30, 1500, 1], ['Sawn-off shotgun', 26, 30, 2000, 1], ['Combat shotgun', 27, 30, 4000, 1], ['Micro SMG', 28, 120, 3000, 1], ['MP5', 29, 120, 3500, 1],
    ['AK-47', 30, 120, 5000, 1], ['M4', 31, 120, 6000, 1], ['Country rifle', 33, 30, 4000, 1], ['Sniper rifle', 34, 20, 8000, 1]];
  function ammu(name) {
    return function () { page({ title: name, build: function () {
      var lic = RP().hasLic('weapon');
      var items = GUNS.map(function (g) { return { label: g[0] + (g[2] > 1 ? ' (' + g[2] + ' rds)' : ''), right: money(g[3]), disabled: g[4] && !lic, fn: function () {
        if (g[4] && !RP().hasLic('weapon')) return toast('You need a weapon licence', 'err');
        if (!pay(g[3], name + ' ' + g[0])) return toast('Not enough money', 'err');
        A().giveWeapon(g[1], g[2]); toast('Bought ' + g[0], 'ok'); } }; });
      items.push({ label: 'Body armour', right: money(1000), fn: function () { if (!pay(1000, name + ' armour')) return toast('Not enough money', 'err'); A().setArmour(100); toast('Armour 100', 'ok'); } });
      return { text: lic ? 'Weapon licence: valid' : 'No weapon licence — only melee weapons and armour (buy the licence at City Hall / F6).', items: items };
    } }); };
  }
  function range(id) {
    if (!RP().hasLic('weapon')) return toast('You need a weapon licence for the range', 'err');
    if (!cool(id, 60)) return; if (!pay(25, 'Shooting range')) return toast('Not enough money', 'err');
    A().giveWeapon(22, 50); var d = D(); d.range = (d.range || 0) + 1; if (d.range % 3 === 0) respect(1); save();
    toast('Range lane rented · 50 practice rounds · sessions ' + d.range, 'ok');
  }

  // ---------- clothing ----------
  function clothing(brand) { return function () { if (window.RRClothing && RRClothing.store) RRClothing.store(brand); else toast('Clothing store not loaded', 'err'); }; }

  // ---------- barber / tattoo / piercing ----------
  var HAIR = [['Buzz cut', 20], ['Fade', 35], ['Flat top', 40], ['Afro', 50], ['Cornrows', 60], ['Slicked back', 45], ['Mohawk', 55], ['Bald shave', 15], ['Beard trim', 15], ['Goatee', 20]];
  function barber(name) {
    return function () { page({ title: name, build: function () {
      var d = D(); return { text: 'Current style: ' + (d.hair || 'default') + (d.beard ? ' · ' + d.beard : '') + '. (Saved on your RP profile — the base skin model is unchanged.)',
        items: HAIR.map(function (h) { return { label: h[0], right: money(h[1]), fn: function () {
          if (!pay(h[1], name)) return toast('Not enough money', 'err'); var dd = D();
          if (/beard|goatee/i.test(h[0])) dd.beard = h[0]; else dd.hair = h[0]; respect(1); save(); toast('New look: ' + h[0] + ' · +1 respect', 'ok'); RP().refresh && RP().refresh(); } }; })
          .concat([{ label: 'Tattoos & piercings…', fn: function () { tattoo(name)(); } }]) };
    } }); };
  }
  var SPOTS = ['Left arm', 'Right arm', 'Chest', 'Back', 'Lower back', 'Neck', 'Left leg', 'Right leg'];
  var DESIGNS = [['Grove Street', 120], ['Los Santos script', 150], ['Skull', 180], ['Rose', 100], ['Dragon', 300], ['Tribal', 140], ['Praying hands', 200], ['Crown', 160], ['Name script', 90], ['Sleeve', 450]];
  var PIERCE = [['Ear stud', 'Ears', 40], ['Ear hoops', 'Ears', 60], ['Nose ring', 'Nose', 50], ['Eyebrow bar', 'Eyebrow', 50], ['Lip ring', 'Lip', 60], ['Tongue bar', 'Tongue', 70]];
  function tattoo(name) {
    return function () { page({ title: name + ' · Tattoos & piercings', build: function () {
      var d = D(); d.tattoos = d.tattoos || {}; d.piercings = d.piercings || {};
      var ink = Object.keys(d.tattoos).map(function (k) { return k + ': ' + d.tattoos[k]; }).concat(Object.keys(d.piercings).map(function (k) { return k + ': ' + d.piercings[k]; }));
      return { text: ink.length ? 'You have: ' + ink.join(' · ') : 'No tattoos or piercings yet.',
        items: [{ label: 'Get a tattoo', fn: tatSpot }, { label: 'Get a piercing', fn: pierceMenu }, { label: 'Laser removal (one tattoo)', right: money(100), fn: removeMenu }] };
    } }); };
  }
  function tatSpot() { page({ title: 'Tattoo · placement', items: SPOTS.map(function (s) { return { label: s, right: D().tattoos[s] || '', fn: function () { tatDesign(s); } }; }) }); }
  function tatDesign(spot) { page({ title: 'Tattoo · ' + spot, items: DESIGNS.map(function (g) { return { label: g[0], right: money(g[1]), fn: function () {
    if (!pay(g[1], 'Tattoo ' + g[0])) return toast('Not enough money', 'err'); D().tattoos[spot] = g[0]; respect(2); save(); toast(g[0] + ' tattoo on ' + spot.toLowerCase() + ' · +2 respect', 'ok'); RP().back(); } }; }) }); }
  function pierceMenu() { page({ title: 'Piercings', items: PIERCE.map(function (g) { return { label: g[0], right: money(g[2]), fn: function () {
    if (!pay(g[2], 'Piercing')) return toast('Not enough money', 'err'); D().piercings[g[1]] = g[0]; respect(1); save(); toast('Got a ' + g[0].toLowerCase(), 'ok'); } }; })
    .concat([{ label: 'Remove all piercings', fn: function () { D().piercings = {}; save(); toast('Piercings removed', 'ok'); } }]) }); }
  function removeMenu() { var t = D().tattoos || {}, k = Object.keys(t); if (!k.length) return toast('No tattoos to remove', 'err');
    page({ title: 'Laser removal', items: k.map(function (s) { return { label: s + ': ' + t[s], right: money(100), fn: function () { if (!pay(100, 'Tattoo removal')) return toast('Not enough money', 'err'); delete t[s]; save(); toast('Removed', 'ok'); RP().back(); } }; }) }); }

  // ---------- police ----------
  function isCop() { return D().job === 'police'; }
  function policeLobby() {
    page({ title: 'Police HQ · Front desk', build: function () {
      var d = D(); if (isCop()) return { text: 'You are a police officer. ' + (d.duty ? 'On duty.' : 'Off duty — change at the lockers.'),
        items: [{ label: 'Open police job menu', fn: function () { window.RRJobs && RRJobs.menu ? RRJobs.menu() : toast('Jobs not loaded', 'err'); } },
          { label: 'Resign from the force', fn: function () { RP().confirm('Resign?', 'Leave the police force?', function () { if (window.RRJobs) RRJobs.quit(); else { D().job = null; D().duty = false; save(); } toast('You resigned', 'ok'); RP().close(); }); } }] };
      return { text: 'Join the LSPD/SFPD/LVPD. Requirements: driving + weapon licence, level 3. Your level: ' + (d.level || 1) + '.',
        items: [{ label: 'Apply to become a police officer', fn: function () {
          if (window.RRJobs && RRJobs.join) { RRJobs.join('police'); if (isCop()) { toast('Welcome to the force! Go to the locker room to go on duty.', 'ok', 5000); RP().close(); } }
          else toast('Jobs module not loaded', 'err'); } }] };
    } });
  }
  function policeLocker() {
    if (!isCop()) return toast('Police only — apply at the front desk first', 'err');
    var d = D();
    if (!d.duty) { try { d.skinBefore = A().skin ? A().skin() : d.skinBefore; } catch (e) { } d.duty = true; try { R().applySkin('lapd1'); } catch (e) { try { A().setSkin('lapd1'); } catch (e2) { } }
      save(); toast('Uniform on · you are ON DUTY (grab your kit in the armory)', 'ok', 4000); }
    else { if (window.RRJobs && RRJobs.offDuty) { try { RRJobs.offDuty(true); } catch (e) { } } d.duty = false; try { if (d.skinBefore) R().applySkin(d.skinBefore); } catch (e) { } save(); toast('Off duty · civilian clothes back on', 'ok'); }
  }
  // v25: Taser X26P charging rack in each police locker room (native custom weapon 301, rr-taser.js)
  function policeTaserPickup(id) {
    if (!isCop()) return toast('Police only — apply at the front desk first', 'err');
    if (window.RRTaser && window.RRTaser.pickupLocker) return window.RRTaser.pickupLocker(id);
    toast('Taser module not loaded', 'err');
  }
  var KIT = [['Nightstick', 3, 1], ['Pistol', 22, 120], ['Desert Eagle', 24, 70], ['Shotgun', 25, 50], ['MP5', 29, 240], ['M4 carbine', 31, 240], ['Sniper rifle', 34, 30], ['Tear gas', 17, 5], ['Pepper spray', 41, 500], ['Taser X26P', 301, 1]];
  function policeArmory(id) {
    if (!isCop()) return toast('Police only — apply at the front desk first', 'err');
    if (!D().duty) return toast('Go on duty at the lockers first', 'err');
    page({ title: 'Police armory (free)', items: [{ label: 'Standard patrol kit + armour', fn: function () { if (!cool(id + '_kit', 120)) return;
      A().giveWeapon(3, 1); A().giveWeapon(24, 70); A().giveWeapon(25, 30); A().setArmour(100); toast('Patrol kit issued', 'ok'); } }]
      .concat(KIT.map(function (k) { return { label: k[0], right: 'free', fn: function () { if (!cool(id + '_' + k[1], 20)) return; if (k[1] === 301) return policeTaserPickup(id + '_taser'); A().giveWeapon(k[1], k[2]); toast(k[0] + ' issued', 'ok'); } }; }))
      .concat([{ label: 'Body armour', right: 'free', fn: function () { if (!cool(id + '_arm', 60)) return; A().setArmour(100); toast('Armour 100', 'ok'); } }]) });
  }

  // ---------- home furniture ----------
  function bed() { if (window.RRSleep && RRSleep.menu) RRSleep.menu(); else { need('energy', 100); save(); toast('You rested', 'ok'); } }
  function paidBed(name, price) { return function () { if (!pay(price, name + ' room')) return toast('Not enough money', 'err'); bed(); }; }
  function wardrobe() { if (window.RRClothing && RRClothing.wardrobe) RRClothing.wardrobe(); else toast('Clothing not loaded', 'err'); }
  function fridge(id) { if (!cool(id, 300)) return; need('food', 35); need('drink', 25); save(); toast('Grabbed a snack from the fridge', 'ok'); }
  function shower(id) { if (!cool(id, 120)) return; need('energy', 15); save(); toast('Took a shower · refreshed', 'ok'); }
  function stash() { if (window.RRHousing && RRHousing.menu) RRHousing.menu(); else toast('Housing not loaded', 'err'); }

  // ---------- nightlife / misc ----------
  function stripTip(id) { if (!cool(id, 15)) return; if (!pay(20, 'Tip')) return toast('Not enough money', 'err'); respect(1); save(); toast('You tipped the dancer $20', 'ok'); }
  function vip() { if (!pay(250, 'VIP room')) return toast('Not enough money', 'err'); need('energy', 20); respect(2); save(); toast('VIP booth · +2 respect', 'ok'); }
  function dance(id) { if (!cool(id, 60)) return; need('energy', -10); need('drink', -10); respect(1); save(); toast('You hit the dance floor · +1 respect', 'ok'); }
  function betting() {
    page({ title: 'Off-track betting', items: [[100, 2], [500, 3], [1000, 5], [2500, 10]].map(function (b) { return { label: 'Bet ' + money(b[0]) + ' at ' + b[1] + ':1', fn: function () {
      if (!pay(b[0], 'Horse bet')) return toast('Not enough money', 'err');
      if (Math.random() < 1 / (b[1] + 0.6)) { R().addCash(b[0] * b[1], 'Horse win'); toast('Your horse won! +' + money(b[0] * b[1]), 'ok', 4000); } else toast('Your horse lost', 'err'); } }; }) });
  }
  function sexShop() { foodGive('Sex shop', [['Flowers', 14, 1, 25], ['Cane', 15, 1, 60], ['Purple toy', 10, 1, 50]]); }
  function foodGive(title, list) { page({ title: title, items: list.map(function (g) { return { label: g[0], right: money(g[3]), fn: function () { if (!pay(g[3], title)) return toast('Not enough money', 'err'); A().giveWeapon(g[1], g[2]); toast('Bought ' + g[0], 'ok'); } }; }) }); }
  function rcShop() { foodGive("Zero's RC shop", [['Camera (film)', 43, 36, 150], ['Parachute', 46, 1, 300], ['Night vision goggles', 44, 1, 900]]); }
  function bank(atm) { return function () { RP().bankMenu(atm); }; }
  function ticketDesk() { page({ title: 'Airport ticket desk', items: [['Los Santos', 'sa_ls_airport_fallback', 1682, -2263, 13.5], ['San Fierro', '', -1422, -287, 14.1], ['Las Venturas', '', 1712, 1615, 10.8]].map(function (c) {
    return { label: 'Fly to ' + c[0], right: money(350), fn: function () { if (!pay(350, 'Flight')) return toast('Not enough money', 'err'); RP().close(); tpCoords(c[2], c[3], c[4], 0, c[0] + ' airport'); } }; }) }); }

  // ---------- interior definitions (offsets dx,dy,dz from the interior spawn point) ----------
  // m(idSuffix, dx, dy, label, color, action(id), group)
  function m(s, dx, dy, label, color, fn) { return { s: s, dx: dx, dy: dy, label: label, color: color, fn: fn }; }
  var Y = '#ffd23f', G = '#3ddc84', RD = '#ff4d4d', BL = '#4da3ff', PU = '#c77dff', OR = '#ff9f1c', PK = '#ff6fb5';
  var FOOD = function (t, n) { return [m('register', 0.6, -1.8, 'Order at the register · ' + n, OR, restaurant(t, n))]; };
  var GYM = function (n) { return [
    m('boxing', -12.5, 2.0, '1 · Boxing ring (spar) · $200', RD, function (id) { gymBoxing(id); }),
    m('bag', -11.0, -5.5, '2 · Punching bag · $20', OR, function (id) { gymBag(id); }),
    m('bench', -4.0, 6.5, '3 · Weight bench · $50', BL, function (id) { gymBench(id); }),
    m('desk', 1.5, 1.5, n + ' · membership & classes', G, function () { RP().gymMenu({ name: n }); })]; };
  var AMMU = function (n) { return [m('counter', 9.5, 2.0, n + ' · weapons counter', RD, ammu(n))]; };
  var CLOTH = function (brand, dx, dy) { return [m('changing', dx, dy, 'Changing room · ' + brand, PU, clothing(brand)), m('till', -dx * 0.4, 2.2, brand + ' · checkout / browse', PU, clothing(brand))]; };
  var BARB = function (n) { return [m('chair', 0.5, -3.5, 'Barber chair · haircuts', BL, barber(n)), m('ink', 2.5, -5.5, 'Tattoos & piercings', PK, tattoo(n))]; };
  var HOME = function (bx, by) { return [m('bed', bx, by, 'Bed · sleep / save', Y, bed), m('wardrobe', bx + 1.6, by, 'Wardrobe', PU, wardrobe), m('fridge', -2.0, 1.5, 'Kitchen · fridge', G, function (id) { fridge(id); }), m('sink', -2.0, 2.7, 'Kitchen · sink (water)', BL, function (id) { if (!cool(id + ':sink', 60)) return; need('drink', 30); save(); toast('You drink a glass of water', 'ok'); }), m('shower', bx - 1.2, by + 2.0, 'Bathroom · shower', BL, function (id) { shower(id); })]; }; // v23: kitchen sink + shower inside homes
  var S247 = function (n) { return [m('register', -2.5, 0.2, 'Register · ' + n, OR, store247(n))]; };
  var DEFS = [
    ['24_7_1', S247('24/7')], ['24_7_2', S247('24/7')], ['24_7_3', S247('24/7')], ['24_7_4', S247('24/7')], ['24_7_5', S247('24/7')], ['24_7_6', S247('24/7')],
    ['burger_shot', FOOD('burger', 'Burger Shot')], ['cluckin_bell', FOOD('chicken', "Cluckin' Bell")], ['well_stacked_pizza', FOOD('pizza', 'Well Stacked Pizza')],
    ['rusty_browns_donuts', [m('register', 0.5, -2.0, "Rusty Brown's counter", OR, function () { foodMenu("Rusty Brown's", DONUTS); })]],
    ['jays_diner', [m('register', 1.5, -2.0, "Jay's Diner counter", OR, function () { foodMenu("Jay's Diner", DINER); })]],
    ['gant_bridge_diner', [m('register', 1.5, -2.0, 'Diner counter', OR, function () { foodMenu('Gant Bridge Diner', DINER); })]],
    ['secret_valley_diner', [m('register', 1.5, -2.0, 'Diner counter', OR, function () { foodMenu('Secret Valley Diner', DINER); })]],
    ['world_of_coq', [m('register', 1.0, -2.0, 'Order at the counter', OR, restaurant('chicken', 'World of Coq'))]],
    ['welcome_pump', [m('bar', 1.5, -2.0, 'Bar · drinks', OR, function () { foodMenu('Welcome Pump', BAR); })]],
    ['lil_probe_inn', [m('bar', 1.5, -2.0, 'Bar · drinks', OR, function () { foodMenu("Lil' Probe Inn", BAR); })]],
    ['bar', [m('bar', 2.0, -1.5, 'Bar · drinks', OR, function () { foodMenu('Bar', BAR); })]],
    ['club', [m('bar', 3.0, -3.0, 'Club bar', OR, function () { foodMenu('Club bar', BAR); }), m('dance', -3.0, 5.0, 'Dance floor', PK, function (id) { dance(id); })]],
    ['strip_club', [m('bar', 2.0, -2.0, 'Bar · drinks', OR, function () { foodMenu('Strip club bar', BAR); }), m('stage', -2.5, 6.0, 'Stage · tip $20', PK, function (id) { stripTip(id); }), m('vip', 0, 10, 'VIP room · $250', PK, vip)]],
    ['ls_gym', GYM('Ganton Gym')], ['sf_gym', GYM('Cobra Martial Arts')], ['lv_gym', GYM('Below the Belt Gym')],
    ['ammunation_1', AMMU('Ammu-Nation')], ['ammunation_2', AMMU('Ammu-Nation')], ['ammunation_3', AMMU('Ammu-Nation')], ['ammunation_4', AMMU('Ammu-Nation')], ['ammunation_5', AMMU('Ammu-Nation')],
    ['ammunation_booths', [m('lane', 0, 2.0, 'Shooting booth · $25', RD, function (id) { range(id); })]],
    ['ammunation_range', [m('lane', 0, 2.0, 'Shooting range · $25', RD, function (id) { range(id); }), m('counter', 2.0, -1.0, 'Range counter · weapons', RD, ammu('Ammu-Nation range'))]],
    ['binco', CLOTH('Binco', -1.5, 8.0)], ['suburban', CLOTH('SubUrban', 2.0, 7.0)], ['prolaps', CLOTH('Pro-Laps', -2.0, 8.0)],
    ['victim', CLOTH('Victim', -3.0, 7.0)], ['zip', CLOTH('ZIP', 2.0, 9.0)], ['didier_sachs', CLOTH('Didier Sachs', -2.0, 8.0)],
    ['barber_1', BARB('Barber')], ['barber_2', BARB('Barber')], ['barber_3', BARB('Barber')],
    ['ls_police_hq', [m('lobby', 3.5, 3.5, 'Front desk · join the police', BL, policeLobby), m('locker', 9.0, 13.5, 'Locker room · uniform / duty', BL, policeLocker), m('taser', 7.4, 13.5, 'Taser X26P rack · take / refill', BL, function (id) { policeTaserPickup(id); }), m('armory', 7.5, 10.0, 'Armory · free police weapons', RD, function (id) { policeArmory(id); })]],
    ['sf_police_hq', [m('lobby', 3.5, 2.5, 'Front desk · join the police', BL, policeLobby), m('locker', 8.0, 12.0, 'Locker room · uniform / duty', BL, policeLocker), m('taser', 6.4, 12.0, 'Taser X26P rack · take / refill', BL, function (id) { policeTaserPickup(id); }), m('armory', 6.0, 9.0, 'Armory · free police weapons', RD, function (id) { policeArmory(id); })]],
    ['lv_police_hq', [m('lobby', -3.5, 3.0, 'Front desk · join the police', BL, policeLobby), m('locker', -9.0, 12.0, 'Locker room · uniform / duty', BL, policeLocker), m('taser', -7.4, 12.0, 'Taser X26P rack · take / refill', BL, function (id) { policeTaserPickup(id); }), m('armory', -6.0, 9.0, 'Armory · free police weapons', RD, function (id) { policeArmory(id); })]],
    ['budget_inn_motel_room', [m('bed', 2.0, 2.0, 'Motel bed · $40 a night', Y, paidBed('Budget Inn', 40)), m('shower', -2.0, 2.0, 'Shower', BL, function (id) { shower(id); })]],
    ['jefferson_motel', [m('desk', 2.0, 2.0, 'Reception · room $60 (sleep)', Y, paidBed('Jefferson Motel', 60))]],
    ['cjs_house', HOME(2.5, 3.0)], ['sweets_house', HOME(2.5, 3.0)], ['ryders_house', HOME(2.5, 3.0)], ['og_locs_house', HOME(2.0, 2.0)], ['b_dups_house', HOME(2.0, 2.0)],
    ['madd_doggs_mansion', HOME(3.0, 4.0)], ['unused_safe_house', HOME(2.0, 2.5)], ['gang_house', HOME(2.0, 2.0)], ['colonel_furhbergers', HOME(2.0, 2.0)],
    ['denise_room', HOME(1.5, 1.5)], ['katie_room', HOME(1.5, 1.5)], ['helena_room', HOME(1.5, 1.5)], ['michelle_room', HOME(1.5, 1.5)], ['barbara_room', HOME(1.5, 1.5)], ['millie_room', HOME(1.5, 1.5)],
    ['off_track_betting_shop', [m('bet', 2.0, -2.0, 'Betting counter', G, betting)]],
    ['sex_shop', [m('register', 2.0, -2.0, 'Register', PK, sexShop)]],
    ['zeros_rc_shop', [m('register', 2.0, -2.0, 'Counter', G, rcShop)]],
    ['airport_ticket_desk', [m('desk', 1.5, -1.5, 'Ticket desk · flights $350', BL, ticketDesk)]]
  ];
  // Tattoo parlours are not in the places list; classic SA interior positions (unverified, tune with F2).
  var EXTRA = [
    { id: 'sa_tattoo_1', name: 'Tattoo parlour 1', area: 16, x: -204.4, y: -23.4, z: 1002.3 },
    { id: 'sa_tattoo_2', name: 'Tattoo parlour 2', area: 17, x: -204.4, y: -8.4, z: 1002.3 },
    { id: 'sa_tattoo_3', name: 'Tattoo parlour 3', area: 3, x: -204.4, y: -43.6, z: 1002.3 }
  ];
  EXTRA.forEach(function (e) { DEFS.push([e.id.replace(/^sa_/, ''), [m('chair', 0.0, 3.0, 'Tattoo chair', PK, tattoo('Tattoo parlour')), m('pierce', 2.0, 3.0, 'Piercing', PK, function () { pierceMenu(); })], e]); });

  // ---------- business purchases ----------
  var BIZ = { burger_shot: 250000, cluckin_bell: 220000, well_stacked_pizza: 200000, rusty_browns_donuts: 120000, '24_7': 150000, binco: 180000, suburban: 220000, prolaps: 260000, victim: 300000, zip: 240000,
    didier_sachs: 450000, ammunation: 400000, barber: 90000, tattoo: 110000, bar: 160000, club: 500000, strip_club: 650000, diner: 130000, off_track_betting_shop: 350000, sex_shop: 140000 };
  function bizKey(slug) { if (/^24_7/.test(slug)) return '24_7'; if (/^ammunation/.test(slug)) return 'ammunation'; if (/^barber/.test(slug)) return 'barber'; if (/^tattoo/.test(slug)) return 'tattoo'; if (/diner$/.test(slug)) return 'diner'; return slug; }
  function bizOwned(key) { var d = D(); d.biz = d.biz || {}; return d.biz[key]; }
  // Owner-only back office: shown and usable only while you own the business deed.
  function backOffice(slug, name) {
    var key = bizKey(slug), price = BIZ[key];
    page({ title: 'Back office · ' + name, build: function () {
      var o = bizOwned(key); if (!o) return { text: 'Staff only. You do not own this business.', items: [] };
      var inc = Math.round(price * 0.004);
      return { text: 'Owner: you\nDeed covers every ' + name + ' location.\nIncome: ' + money(inc) + ' per payday\nTill: ' + money(o.till || 0) + '\nBought: ' + new Date(o.at || Date.now()).toLocaleDateString(),
        items: [
          { label: 'Collect till', right: money(o.till || 0), fn: function () { var t = o.till || 0; if (!t) return toast('The till is empty', 'warn'); o.till = 0; R().addCash(t, 'Till · ' + name); save(); toast('Collected ' + money(t), 'ok'); RP().refresh && RP().refresh(); } },
          { label: 'Restock shelves', right: money(Math.round(price * 0.002)), fn: function () { var c = Math.round(price * 0.002); RP().confirm('Restock?', 'Restock ' + name + ' for ' + money(c) + '?', function () { if (!pay(c, 'Restock ' + name)) return toast('Not enough money', 'err'); o.stockedAt = Date.now(); save(); toast('Shelves restocked', 'ok'); }); } },
          { label: 'Sell business', right: money(Math.round(price * 0.6)), fn: function () { bizMenu(slug, name); } }
        ] };
    } });
  }
  function bizMenu(slug, name) {
    var key = bizKey(slug), price = BIZ[key]; if (!price) return;
    page({ title: 'For sale · ' + name, build: function () {
      var o = bizOwned(key), inc = Math.round(price * 0.004);
      if (o) return { text: 'You own this business (all ' + name + ' locations share one deed). Income ' + money(inc) + ' every payday.',
        items: [{ label: 'Sell business', right: money(Math.round(price * 0.6)), fn: function () { RP().confirm('Sell?', 'Sell ' + name + ' for ' + money(Math.round(price * 0.6)) + '?', function () { delete D().biz[key]; R().addCash(Math.round(price * 0.6), 'Sold ' + name); save(); toast('Business sold', 'ok'); RP().close(); }); } }] };
      return { text: name + ' — business listing. Price ' + money(price) + ', pays about ' + money(inc) + ' each payday.',
        items: [{ label: 'Buy business', right: money(price), fn: function () { RP().confirm('Buy business?', 'Buy ' + name + ' for ' + money(price) + '? Paid from cash, then bank.', function () {
          if (bizOwned(key)) return toast('This business is already owned', 'err');
          if (!pay(price, 'Business ' + name)) return toast('Not enough money (cash + bank)', 'err');
          D().biz[key] = { name: name, price: price, at: Date.now(), till: 0 }; save(); toast('You now own ' + name + '!', 'ok', 4000); RP().close(); }); } }] };
    } });
  }

  // ---------- registration ----------
  var PL = {}; // slug -> place
  function placeBySlug(slug) {
    if (PL[slug]) return PL[slug];
    var l = (window.RRPlaces && RRPlaces.list) || []; for (var i = 0; i < l.length; i++) if (l[i].id === 'sa_' + slug) return (PL[slug] = l[i]);
    return null;
  }
  var REG = []; // registered interior markers for tp list
  function registerInteriors(rp) {
    REG = [];
    DEFS.forEach(function (def) {
      var slug = def[0], pl = def[2] || placeBySlug(slug); if (!pl) return;
      def[1].forEach(function (mk) {
        var id = 'int_' + slug + '_' + mk.s;
        rp.point({ id: id, x: pl.x + mk.dx, y: pl.y + mk.dy, z: pl.z, area: pl.area, fixed: true, r: 1.6, prio: 2, color: mk.color, label: mk.label, name: pl.name + ' · ' + mk.label, group: 'Interiors',
          use: function () { try { mk.fn(id); } catch (e) { console.warn(e); toast('That action failed: ' + e.message, 'err'); } } });
        REG.push({ id: id, name: pl.name + ' · ' + mk.label, area: pl.area, x: pl.x + mk.dx, y: pl.y + mk.dy, z: pl.z, group: 'Interior markers' });
      });
      var bk = bizKey(slug);
      if (BIZ[bk]) {
        var oid = 'office_' + slug;
        rp.point({ id: oid, x: pl.x - 1.8, y: pl.y - 2.6, z: pl.z, area: pl.area, fixed: true, r: 1.0, color: '#b388ff', label: 'Back office (owner) · ' + pl.name, name: pl.name + ' · back office', group: 'Owner', prio: 1,
          when: function () { return !!bizOwned(bk); }, use: function () { backOffice(slug, pl.name); } });
      }
    });
  }
  // Entrance markers + business sale signs beside every door that leads into a furnished interior.
  var DOORS = [];
  function registerDoors(rp) {
    var l = []; try { l = A().entryExits() || []; } catch (e) { return; } if (!l.length) return;
    DOORS = [];
    DEFS.forEach(function (def) {
      var slug = def[0], pl = def[2] || placeBySlug(slug); if (!pl || !pl.area) return;
      l.forEach(function (d) {
        if ((d.area | 0) !== pl.area || !d.exit) return;
        if (Math.hypot(d.exit[0] - pl.x, d.exit[1] - pl.y) > 60) return;
        var srcArea = 0; try { var lk = l[d.linkIndex]; if (lk && lk.exit && lk.area != null) srcArea = 0; } catch (e) { }
        if (Math.abs(d.z) > 500) return; // skip doors that themselves sit inside interiors
        var a = (d.angle || 0) * Math.PI / 180, ox = Math.cos(a) * 1.6, oy = Math.sin(a) * 1.6;
        var did = 'door_' + slug + '_' + d.index;
        rp.point({ id: did, x: d.x + ox, y: d.y + oy, z: d.z, area: srcArea, r: 1.0, color: '#ffffff', label: 'Enter ' + pl.name, name: pl.name + ' entrance', group: 'Entrances',
          use: function () { try { A().enterDoor(d.index); } catch (e) { RRPlaces.go(pl); } } });
        DOORS.push({ id: did, name: pl.name + ' entrance (' + Math.round(d.x) + ', ' + Math.round(d.y) + ')', area: 0, x: d.x + ox, y: d.y + oy, z: d.z, group: 'Entrances' });
        var key = bizKey(slug); if (BIZ[key]) {
          rp.point({ id: 'bizsale_' + slug + '_' + d.index, x: d.x - ox, y: d.y - oy, z: d.z, area: 0, r: 0.9, color: G, group: 'For sale',
            label: (bizOwned(key) ? 'Owned · ' : 'For Sale · ' + money(BIZ[key]) + ' · ') + pl.name, name: pl.name + ' business listing', use: function () { bizMenu(slug, pl.name); } });
        }
      });
    });
  }
  // Property sale signs beside every RRHousing entrance.
  function registerSigns(rp) {
    var H = window.RRHousing; if (!H || !H.props) return;
    var owned = []; try { owned = H.owned() || []; } catch (e) { }
    (H.props() || []).forEach(function (p) {
      if (p.mx == null) return;
      var mine = owned.indexOf(p.id) >= 0;
      rp.point({ id: 'sale_' + p.id, x: p.mx + 1.6, y: p.my + 0.6, z: p.mz, fixed: !!p.atDoor, r: 0.9, color: mine ? Y : G, group: 'For sale',
        label: mine ? 'Owned · ' + p.name : 'For Sale · ' + money(p.price || 0) + (p.rent ? ' · rent ' + money(p.rent) : ''), name: p.name + ' listing sign',
        use: function () { saleSign(p); } });
    });
  }
  function saleSign(p) {
    var H = window.RRHousing; page({ title: p.name, build: function () {
      var mine = (H.owned() || []).indexOf(p.id) >= 0;
      var items = [];
      if (mine) items.push({ label: 'Open home menu', fn: function () { H.home(p.id); } });
      else { items.push({ label: 'Buy property', right: money(p.price || 0), fn: function () { H.buy(p.id); setTimeout(function () { registerSigns(RP()); }, 300); } });
        if (p.rent) items.push({ label: 'Rent', right: money(p.rent) + '/payday', fn: function () { H.rent(p.id); } }); }
      if (p.door) items.push({ label: 'Go inside', fn: function () { RP().close(); H.enter(p.id); } });
      return { text: (p.tier ? p.tier + ' · ' : '') + (p.garage ? 'Garage included · ' : '') + (mine ? 'You own this property.' : 'Listed for ' + money(p.price || 0) + '.'), items: items };
    } });
  }
  // Gas stations: none have enterable stores in the base game, so each one links to its own
  // assigned 24/7 interior (a shared interior), with an exit marker that brings you back.
  var GAS = [
    ['Dillimore gas station', 663.836, -575.605, 16.343, '24_7_6'], ['Idlewood Xoomer', 1941.0, -1773.0, 13.6, '24_7_1'], ['Flint County gas', -91.0, -1169.0, 2.4, '24_7_2'],
    ['Montgomery gas', 1383.0, 465.0, 20.2, '24_7_3'], ['Whetstone gas', -1605.0, -2714.0, 48.5, '24_7_4'], ['Angel Pine gas', -2244.0, -2560.0, 32.0, '24_7_5'],
    ['Juniper Hollow gas', -2420.0, 969.0, 45.3, '24_7_6'], ['Easter Basin gas', -1676.0, 413.0, 7.2, '24_7_1'], ['Fort Carson gas', 70.0, 1218.0, 18.8, '24_7_2'],
    ['Tierra Robada gas', -1471.0, 1864.0, 32.6, '24_7_3'], ['Las Payasadas gas', -1328.0, 2677.0, 50.1, '24_7_4'], ['Bone County gas', 612.0, 1694.0, 7.0, '24_7_5'],
    ['Come-A-Lot gas', 2117.0, 920.0, 10.8, '24_7_6'], ['Spinybed gas', 2640.0, 1106.0, 10.8, '24_7_1'], ['Redsands East gas', 2187.0, 2469.0, 10.8, '24_7_2']];
  function gasEnter(g) {
    if (RP().inCar && RP().inCar()) return toast('Get out of the vehicle first', 'err');
    var pl = placeBySlug(g[4]); if (!pl) return toast('Store interior unavailable', 'err');
    try { LS.setItem('rr_gas_return', JSON.stringify({ name: g[0], x: g[1], y: g[2], z: g[3] })); } catch (e) { }
    toast('Entering ' + g[0] + ' store (shared 24/7 interior)', 'ok'); RRPlaces.go(pl);
  }
  function gasReturn() { try { return JSON.parse(LS.getItem('rr_gas_return') || 'null'); } catch (e) { return null; } }
  function gasExit() { var r = gasReturn(); if (!r) return; LS.removeItem('rr_gas_return'); tpCoords(r.x + 2, r.y, null, 0, r.name); }
  function registerGas(rp) {
    GAS.forEach(function (g, i) {
      var id = 'gas_' + i;
      rp.point({ id: id, x: g[1], y: g[2], z: g[3], r: 1.0, color: '#ffffff', label: 'Enter store · ' + g[0], name: g[0], group: 'Gas stations', use: function () { gasEnter(g); } });
    });
    ['24_7_1', '24_7_2', '24_7_3', '24_7_4', '24_7_5', '24_7_6'].forEach(function (s) {
      var pl = placeBySlug(s); if (!pl) return;
      rp.point({ id: 'gasexit_' + s, x: pl.x + 1.2, y: pl.y + 1.0, z: pl.z, area: pl.area, fixed: true, r: 1.0, color: '#ffffff', group: 'Gas stations',
        label: 'Exit to gas station', name: '24/7 exit', when: function () { return !!gasReturn(); }, use: gasExit });
    });
  }
  function registerAll() {
    var rp = RP(); if (!rp || !rp.point) return;
    try { registerInteriors(rp); } catch (e) { console.warn('[RRInteriors] interiors', e); }
    try { registerGas(rp); } catch (e) { console.warn('[RRInteriors] gas', e); }
    try { registerSigns(rp); } catch (e) { console.warn('[RRInteriors] signs', e); }
    try { registerDoors(rp); } catch (e) { console.warn('[RRInteriors] doors', e); }
    try { window.RRMarkers && RRMarkers.applyAll && RRMarkers.applyAll(); } catch (e) { }
  }
  RP() && RP().onPayday ? 0 : 0;
  function hookPayday() { try { RP().onPayday(function () { var b = D().biz || {}, out = []; Object.keys(b).forEach(function (k) { out.push(['Business · ' + (b[k].name || k), Math.round((b[k].price || BIZ[k] || 0) * 0.004)]); }); return out; }); } catch (e) { } }

  // ---------- teleport list / tp ----------
  function tpCoords(x, y, z, area, name) {
    var a = A(); if (!a) return toast('Start the game first', 'err');
    if (area) { if (window.RRPlaces) return RRPlaces.go({ id: 'tp_' + area + '_' + Math.round(x) + '_' + Math.round(y), name: name || 'Coordinates', area: area, x: x, y: y, z: z }); }
    try { a.teleport(x, z == null || isNaN(z) ? null : z, -y); toast('Teleported to ' + (name || (x.toFixed(1) + ', ' + y.toFixed(1) + (z != null ? ', ' + (+z).toFixed(1) : ''))), 'ok'); return true; } catch (e) { toast('Teleport failed', 'err'); }
  }
  function allLocations() {
    var out = [], seen = {};
    function add(o) { if (!o || o.x == null || seen[o.id]) return; seen[o.id] = 1; out.push(o); }
    ((window.RRPlaces && RRPlaces.list) || []).forEach(function (p) { add({ id: p.id, name: p.name, area: p.area | 0, x: p.x, y: p.y, z: p.z, group: p.area ? 'Interiors' : 'Places' }); });
    EXTRA.forEach(function (e) { add({ id: e.id, name: e.name, area: e.area, x: e.x, y: e.y, z: e.z, group: 'Interiors' }); });
    try { (RP().places || []).forEach(function (p) { add({ id: 'rp_' + p.id, name: p.name, area: 0, x: p.x, y: p.y, z: p.z, group: 'Roleplay places' }); }); } catch (e) { }
    try { (RP().shops || []).forEach(function (s) { add({ id: 'shop_' + s.id, name: s.name, area: 0, x: s.x, y: s.y, z: s.z, group: 'Shops' }); }); } catch (e) { }
    GAS.forEach(function (g, i) { add({ id: 'gas_' + i, name: g[0], area: 0, x: g[1], y: g[2], z: g[3], group: 'Gas stations' }); });
    try { (window.RRHousing ? RRHousing.props() : []).forEach(function (p) { add({ id: 'prop_' + p.id, name: p.name, area: 0, x: p.mx != null ? p.mx : p.x, y: p.my != null ? p.my : p.y, z: p.mz != null ? p.mz : p.z, group: 'Properties' }); }); } catch (e) { }
    REG.forEach(add); DOORS.forEach(add);
    out.forEach(function (o, i) { o.n = i + 1; });
    return out;
  }
  function fmt(o) { return '#' + o.n + ' ' + o.name + ' — ' + o.x.toFixed(1) + ', ' + o.y.toFixed(1) + ', ' + (o.z != null ? (+o.z).toFixed(1) : '?') + (o.area ? ' [area ' + o.area + ']' : ''); }
  function goLoc(o) { return tpCoords(o.x, o.y, o.z, o.area, o.name); }
  function findLoc(q) {
    var l = allLocations(), s = String(q).toLowerCase().trim(); if (!s) return null;
    if (/^#?\d+$/.test(s)) { var n = +s.replace('#', ''); return l[n - 1] || null; }
    for (var i = 0; i < l.length; i++) if (l[i].id.toLowerCase() === s || l[i].name.toLowerCase() === s) return l[i];
    for (i = 0; i < l.length; i++) if (l[i].name.toLowerCase().indexOf(s) >= 0 || l[i].id.toLowerCase().indexOf(s) >= 0) return l[i];
    return null;
  }
  function tpCommand(args, raw, T) {
    var s = String(raw || args.join(' ')).replace(/^\s*\/\s*/, '').trim();
    var print = function (m, k) { try { T.print(m, k); } catch (e) { toast(m, k === 'e' ? 'err' : 'ok'); } };
    if (!s) return print('Usage: tp/ x y [z] [area]  ·  tp <place name | #number | marker id>  ·  tplist [filter]', 'e');
    var nums = s.replace(/[(){}\[\]]/g, ' ').split(/[\s,]+/).filter(Boolean);
    if (nums.length >= 2 && nums.length <= 4 && nums.every(function (v) { return isFinite(+v); })) {
      var x = +nums[0], y = +nums[1], z = nums.length >= 3 ? +nums[2] : null, ar = nums.length === 4 ? (+nums[3] | 0) : 0;
      tpCoords(x, y, z, ar); return print('Teleporting to ' + x + ', ' + y + (z != null ? ', ' + z : '') + (ar ? ' (area ' + ar + ')' : ''));
    }
    if (/^(waypoint|wp)$/i.test(s) && window.RRUI && RRUI.tpLoc) { try { return RRUI.tpLoc('waypoint'); } catch (e) { } }
    var o = findLoc(s);
    if (o) { goLoc(o); return print('Teleporting to ' + fmt(o)); }
    try { if (R().findLoc && R().findLoc(s)) { R().tpLoc(s); return print('Teleporting to ' + s); } } catch (e) { }
    print('No location matches "' + s + '". Type tplist to see all.', 'e');
  }
  function tplistCommand(args, raw, T) {
    var f = String(raw || '').toLowerCase().trim(), l = allLocations().filter(function (o) { return !f || (o.name + ' ' + o.group + ' ' + o.id).toLowerCase().indexOf(f) >= 0; });
    var g = {}; l.forEach(function (o) { (g[o.group] = g[o.group] || []).push(o); });
    Object.keys(g).forEach(function (k) { T.print('— ' + k + ' (' + g[k].length + ') —', 'm'); g[k].forEach(function (o) { T.print(fmt(o)); }); });
    T.print(l.length + ' locations. Use: tp #number, tp <name> or tp/ x y z [area]', 'm');
  }
  function hookTerminal(n) {
    var T = window.RRTerminal; if (!T || !T.cmd) { if (n < 120) setTimeout(function () { hookTerminal(n + 1); }, 500); return; }
    T.cmd('tp', 'tp/ x y [z] [area] | tp <place | #n | marker>', 'Teleport to coordinates, a place, a list number or a marker', function (a, raw) { tpCommand(a, raw, T); });
    T.cmd('teleport', 'teleport x y [z] [area] | <place>', 'Same as tp', function (a, raw) { tpCommand(a, raw, T); });
    T.cmd('tplist', 'tplist [filter]', 'List every teleport location (places, interiors, markers, shops, gas stations, properties)', function (a, raw) { tplistCommand(a, raw, T); });
  }
  function tpMenu() {
    page({ title: 'Teleport locations', build: function () {
      var l = allLocations(), g = {}; l.forEach(function (o) { (g[o.group] = g[o.group] || []).push(o); });
      return { text: l.length + ' locations · terminal: tp/ x y z, tp #number, tplist', items: Object.keys(g).map(function (k) { return { label: k, right: String(g[k].length), fn: function () { groupMenu(k, g[k]); } }; }) };
    } });
  }
  function groupMenu(k, list) {
    var me = null; try { me = RP().me(); } catch (e) { }
    var rows = list.map(function (o) { var d = me && !o.area ? Math.round(Math.hypot(o.x - me.x, o.y - me.y)) : null; return { o: o, d: d }; });
    if (me) rows.sort(function (a, b) { return (a.d == null ? 1e9 : a.d) - (b.d == null ? 1e9 : b.d); });
    page({ title: k, items: rows.slice(0, 250).map(function (r) { return { label: '#' + r.o.n + ' ' + r.o.name, right: r.d != null ? r.d + 'm' : (r.o.area ? 'area ' + r.o.area : ''), fn: function () { RP().close(); goLoc(r.o); } }; }) });
  }

  // ---------- HUD / prompt refresh ----------
  function css() {
    var t = '#rr-rpprompt{bottom:16% !important;padding:5px 12px !important;font:600 12px/1.3 system-ui,sans-serif !important;border-radius:6px !important;background:rgba(10,12,16,.78) !important;border:1px solid rgba(255,255,255,.12) !important;box-shadow:0 4px 14px rgba(0,0,0,.35) !important;letter-spacing:.2px}' +
      '#rr-rphud{font:600 11px/1.35 system-ui,sans-serif !important;background:linear-gradient(180deg,rgba(12,14,20,.72),rgba(12,14,20,.55)) !important;border:1px solid rgba(255,255,255,.08) !important;border-radius:8px !important;backdrop-filter:blur(4px)}' +
      '.rr-rp-menu,.rr-menu{border-radius:8px}';
    try { if (R() && R().css) R().css('rr-interiors-hud', t); else { var s = document.createElement('style'); s.id = 'rr-interiors-hud'; s.textContent = t; document.head.appendChild(s); } } catch (e) { }
  }

  function menu() {
    page({ title: 'Interiors & properties', items: [
      { label: 'Teleport locations', fn: tpMenu },
      { label: 'My businesses', fn: function () { var b = D().biz || {}, k = Object.keys(b); page({ title: 'My businesses', text: k.length ? '' : 'You own no businesses yet — look for green For Sale signs beside store doors.', items: k.map(function (x) { return { label: b[x].name || x, right: money(Math.round((b[x].price || 0) * 0.004)) + '/payday' }; }) }); } },
      { label: 'My tattoos & piercings', fn: function () { tattoo('Body art')(); } },
      { label: 'Re-place all interior markers', fn: function () { registerAll(); toast('Markers refreshed', 'ok'); } }
    ] });
  }

  function taserSpots() {
    var out = [];
    DEFS.forEach(function (def) { def[1].forEach(function (mk) { if (mk.s !== 'taser') return; var pl = def[2] || placeBySlug(def[0]); if (!pl) return;
      out.push({ id: 'int_' + def[0] + '_taser', x: pl.x + mk.dx, y: pl.y + mk.dy + 0.6, z: pl.z, area: pl.area }); }); });
    return out;
  }
  // v32: one medkit spot per home interior (every interior with a bed = the HOME set), next to the kitchen.
  // Offsets come from rr-items-config.js (medkits.houseSpawns.offset, SA units: x/y = floor plane, z = height above the floor).
  function medkitSpots() {
    var out = [], c = {}; try { c = (window.RRItemsConfig && window.RRItemsConfig.medkits && window.RRItemsConfig.medkits.houseSpawns) || {}; } catch (e) { }
    var off = c.offset || {}, ox = off.x == null ? 0.8 : +off.x, oy = +off.y || 0, oz = off.z == null ? 0.05 : +off.z;
    DEFS.forEach(function (def) {
      var mk = def[1]; if (!mk.some(function (k) { return k.s === 'bed'; })) return;
      var pl = def[2] || placeBySlug(def[0]); if (!pl) return;
      var anchor = mk.filter(function (k) { return k.s === 'fridge'; })[0] || mk.filter(function (k) { return k.s === 'bed'; })[0];
      out.push({ id: 'int_' + def[0] + '_medkit', slug: def[0], x: pl.x + anchor.dx + ox, y: pl.y + anchor.dy + oy, z: pl.z + oz, area: pl.area });
    });
    return out;
  }
  window.RRInteriors = { version: '1.3', taserSpots: taserSpots, medkitSpots: medkitSpots, defs: DEFS, gas: GAS, locations: allLocations, find: findLoc, tp: tpCoords, go: goLoc, menu: menu, tpMenu: tpMenu, refresh: registerAll, tattoo: tattoo, barber: barber, biz: bizMenu, office: backOffice, bizKey: bizKey, bizOwned: bizOwned, bizPrice: function (slug) { return BIZ[bizKey(slug)] || 0; } };

  (function hook(n) {
    var rp = RP(); if (!rp || !rp.point || !window.RRPlaces) { if (n < 120) setTimeout(function () { hook(n + 1); }, 500); return; }
    css(); registerAll(); hookPayday();
    try { rp.addMenu('Interiors & teleports', menu, 46); rp.addMenu('Teleport locations', tpMenu, 47); } catch (e) { }
    setTimeout(registerAll, 7000); setInterval(function () { try { registerSigns(RP()); registerDoors(RP()); } catch (e) { } }, 15000);
  })(0);
  hookTerminal(0);
})();
