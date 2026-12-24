// Realism Roleplay mod shop (RRModShop): respray, wheels/rims (v9), performance parts, nitro/hydraulics/stereo, repair.
// Opens with U while sitting in a car, and from the pause menu (RealismRoleplayEngine tab and Home tab).
// Performance parts change the car's live handling on top of its stored factory values, so they stack cleanly
// and can be removed again.
(function () {
  'use strict';
  var R = window.RRUI; if (!R || window.RRModShop) return;
  var h = R.h;
  R.css('rr-mod-css', [
    '#rr-mod{background:linear-gradient(90deg,rgba(0,0,0,.88) 0,rgba(0,0,0,.72) 420px,rgba(0,0,0,0) 560px)}',
    '#rr-mod .side{position:absolute;left:40px;top:40px;bottom:40px;width:400px;display:flex;flex-direction:column}',
    '#rr-mod .ban{height:86px;background:linear-gradient(135deg,#d9480f,#f59f00);display:flex;align-items:center;padding:0 20px;font:900 italic 34px/1 Impact,"Arial Black",sans-serif;letter-spacing:.02em;text-shadow:2px 2px 0 rgba(0,0,0,.35)}',
    '#rr-mod .sub{background:#000;padding:8px 14px;display:flex;justify-content:space-between;font-weight:700;font-size:13px;text-transform:uppercase}',
    '#rr-mod .list{flex:1;overflow:auto;background:rgba(0,0,0,.55)}',
    '#rr-mod .it{display:flex;justify-content:space-between;align-items:center;padding:10px 14px;cursor:pointer;border-bottom:1px solid rgba(255,255,255,.06)}',
    '#rr-mod .it:hover,#rr-mod .it.sel{background:#fff;color:#000}',
    '#rr-mod .it .p{opacity:.85;font-size:13px}#rr-mod .it.own .p{color:#2f9e5b;font-weight:700}',
    '#rr-mod .sw{display:grid;grid-template-columns:repeat(8,1fr);gap:4px;padding:10px}',
    '#rr-mod .sw button{height:30px;border:2px solid transparent;border-radius:2px;cursor:pointer}',
    '#rr-mod .sw button.on{border-color:#fff;box-shadow:0 0 0 2px #000 inset}',
    '#rr-mod .stats{background:rgba(0,0,0,.7);padding:10px 14px}',
    '#rr-mod .bar{height:8px;background:rgba(255,255,255,.15);margin:3px 0 8px;position:relative}',
    '#rr-mod .bar i{position:absolute;left:0;top:0;bottom:0;background:#fff}#rr-mod .bar b{position:absolute;top:0;bottom:0;background:#2f9e5b}',
    '#rr-mod .hint{font-size:12px;opacity:.7;padding:8px 14px;background:#000}'
  ].join('\n'));

  // [key, label, levels: [name, price, multipliers]]
  var PARTS = [
    ['engine', 'Engine', [['Stock', 0, 1], ['EMS Upgrade, Level 1', 9000, 1.12], ['EMS Upgrade, Level 2', 18000, 1.24], ['EMS Upgrade, Level 3', 32000, 1.38], ['EMS Upgrade, Level 4', 50000, 1.55]]],
    ['transmission', 'Transmission', [['Stock', 0, 1], ['Street', 12000, 1.06], ['Sport', 22000, 1.12], ['Race', 40000, 1.2]]],
    ['turbo', 'Turbo', [['None', 0, 1], ['Turbo Tuning', 35000, 1.15]]],
    ['brakes', 'Brakes', [['Stock', 0, 1], ['Street Brakes', 7000, 1.2], ['Sport Brakes', 14000, 1.4], ['Race Brakes', 26000, 1.65]]],
    ['tires', 'Tires & Grip', [['Stock', 0, 1], ['Street Tires', 5000, 1.08], ['Sport Tires', 11000, 1.16], ['Race Slicks', 22000, 1.28]]],
    ['suspension', 'Suspension', [['Stock', 0, 1], ['Lowered', 4000, 1.1], ['Street', 9000, 1.2], ['Sport', 16000, 1.3], ['Competition', 26000, 1.45]]],
    ['weight', 'Weight Reduction', [['Stock', 0, 1], ['Stage 1 (-8%)', 15000, 0.92], ['Stage 2 (-15%)', 30000, 0.85]]],
    ['armor', 'Armor', [['None', 0, 1], ['Armor 20%', 8000, 1.2], ['Armor 60%', 20000, 1.6], ['Armor 100%', 38000, 2]]]
  ];
  var EXTRAS = [['nitro', 'Nitrous x10', 6000], ['endless', 'Endless Nitrous', 45000], ['hydraulics', 'Hydraulics', 15000], ['stereo', 'Bass Boost Stereo', 3500]];

  // SA wheel part ids -> shop names / prices (any id the catalogue lists but this table doesn't still shows up).
  var RIM_NAMES = { 1025: 'Offroad', 1073: 'Shadow', 1074: 'Mega', 1075: 'Rimshine', 1076: 'Wires', 1077: 'Classic', 1078: 'Twist', 1079: 'Cutter', 1080: 'Switch', 1081: 'Grove', 1082: 'Import', 1083: 'Dollar', 1084: 'Trance', 1085: 'Atomic', 1096: 'Ahab', 1097: 'Virtual', 1098: 'Access' };
  var RIM_PRICE = { 1025: 1000, 1073: 1100, 1074: 1030, 1075: 980, 1076: 1560, 1077: 1620, 1078: 1200, 1079: 1030, 1080: 900, 1081: 1230, 1082: 820, 1083: 1560, 1084: 1350, 1085: 770, 1096: 1000, 1097: 620, 1098: 1140 };
  function rimName(id, raw) { return RIM_NAMES[id] || (raw ? String(raw).replace(/^wheel_?/i, '').replace(/_/g, ' ') : 'Rim ' + id); }
  var orig = typeof WeakMap !== 'undefined' ? new WeakMap() : null; // tuning -> factory values
  var mods = typeof WeakMap !== 'undefined' ? new WeakMap() : null; // car -> installed levels
  function api() { return R.api(); }
  function car() { var a = api(); return a && a.inCar && a.inCar() ? a.vehicle() : null; }
  function tun() { var a = api(); return a && a.tuning ? a.tuning() : null; }
  function vals(t) { return t && (t.values || t); }
  function state(c) { if (!c || typeof c !== 'object') c = car(); if (!c || !mods) return null; var s = mods.get(c); if (!s) { s = { lv: {}, ex: {} }; mods.set(c, s); } return s; }

  function snapshot(t) {
    if (!t || !orig) return null; var o = orig.get(t); if (o) return o;
    var v = vals(t);
    o = { v: {}, gears: (t.gears || []).map(function (g) { return Object.assign({}, g); }), maxFlat: t.maxFlatVelocity, maxRev: t.maxReverseVelocity, rm: t.reciprocalMass };
    ['engineAcceleration', 'maxVelocity', 'brakeDeceleration', 'tractionMultiplier', 'tractionLoss', 'suspensionForceLevel', 'suspensionDampingLevel',
      'suspensionLowerLimit', 'mass', 'turnMass', 'collisionDamageMultiplier', 'engineInertia'].forEach(function (k) { if (typeof v[k] === 'number') o.v[k] = v[k]; });
    orig.set(t, o); return o;
  }
  function m(s, key) { var p = PARTS.filter(function (x) { return x[0] === key; })[0]; return p[2][s.lv[key] | 0][2]; }
  // Applies every installed level on top of the factory values.
  function applyPerf(c) {
    var t = tun(), s = state(c); if (!t || !s) return false;
    var o = snapshot(t), v = vals(t);
    function setv(k, x) { if (k in o.v) v[k] = x; }
    var eng = m(s, 'engine') * m(s, 'turbo'), tr = m(s, 'transmission');
    setv('engineAcceleration', o.v.engineAcceleration * eng);
    if ('engineInertia' in o.v) setv('engineInertia', o.v.engineInertia / Math.sqrt(tr));
    var top = tr * (1 + (eng - 1) * 0.35);
    setv('maxVelocity', o.v.maxVelocity * top);
    if (typeof o.maxFlat === 'number') t.maxFlatVelocity = o.maxFlat * top;
    if (t.gears && o.gears.length === t.gears.length) t.gears.forEach(function (g, i) { var b = o.gears[i]; ['maxVelocity', 'changeUpVelocity', 'changeDownVelocity'].forEach(function (k) { if (typeof b[k] === 'number') g[k] = b[k] * (i === 0 ? 1 : top); }); });
    setv('brakeDeceleration', o.v.brakeDeceleration * m(s, 'brakes'));
    var grip = m(s, 'tires');
    setv('tractionMultiplier', o.v.tractionMultiplier * grip);
    if ('tractionLoss' in o.v) setv('tractionLoss', Math.min(1, o.v.tractionLoss * (1 + (grip - 1) * 0.5)));
    var sus = m(s, 'suspension');
    if ('suspensionDampingLevel' in o.v) setv('suspensionDampingLevel', o.v.suspensionDampingLevel * sus);
    if ('suspensionForceLevel' in o.v) setv('suspensionForceLevel', o.v.suspensionForceLevel * (1 + (sus - 1) * 0.5));
    if ('suspensionLowerLimit' in o.v && (s.lv.suspension | 0) > 0) setv('suspensionLowerLimit', o.v.suspensionLowerLimit * (1 - 0.06 * (s.lv.suspension | 0)));
    var wt = m(s, 'weight') * (1 + (m(s, 'armor') - 1) * 0.08);
    if ('mass' in o.v) { setv('mass', o.v.mass * wt); if (typeof o.rm === 'number') t.reciprocalMass = 1 / v.mass; }
    if ('turnMass' in o.v) setv('turnMass', o.v.turnMass * wt);
    if ('collisionDamageMultiplier' in o.v) setv('collisionDamageMultiplier', o.v.collisionDamageMultiplier / m(s, 'armor'));
    return true;
  }
  function stat(t) {
    var v = vals(t) || {}, o = t && orig && orig.get(t);
    function pct(x, lo, hi) { return Math.max(0.03, Math.min(1, (x - lo) / (hi - lo))); }
    var cur = { speed: pct(v.maxVelocity || 0, 80, 260), accel: pct(v.engineAcceleration || 0, 4, 22), brake: pct(v.brakeDeceleration || 0, 3, 16), grip: pct(v.tractionMultiplier || 0, 0.5, 1.6) };
    var base = o ? { speed: pct(o.v.maxVelocity || 0, 80, 260), accel: pct(o.v.engineAcceleration || 0, 4, 22), brake: pct(o.v.brakeDeceleration || 0, 3, 16), grip: pct(o.v.tractionMultiplier || 0, 0.5, 1.6) } : cur;
    return { cur: cur, base: base };
  }

  // ---------------------------------------------------------------- UI
  var root = null, page = 'main', sel = 0, prim = null, sec = null, embed = false;
  function close() { if (!root) return; R.close('modshop', true); root.remove(); root = null; }
  function open(opts) {
    var c = car();
    if (!c) { R.toast('Get in a car to use the mod shop', 'err'); return false; }
    embed = !!(opts && opts.fromPause);
    if (root) root.remove();
    snapshot(tun());
    page = 'main'; sel = 0;
    root = h('div', { class: 'rr-ov', id: 'rr-mod' });
    document.body.appendChild(root);
    R.open('modshop', { esc: function () { if (page !== 'main') { go('main'); return true; } close(); return true; } });
    var cols = api().colours && api().colours(); prim = cols ? cols[0] : 0; sec = cols ? cols[1] : 0;
    go('main');
    return true;
  }
  function row(label, price, fn, own) {
    var r = h('div', { class: 'it' + (own ? ' own' : ''), onclick: fn }, [h('span', null, label), h('span', { class: 'p' }, own ? (own === true ? 'Installed' : own) : price == null ? '›' : price === 0 ? 'Free' : R.money(price))]);
    return r;
  }
  function buy(price, what, fn) {
    if (price > 0 && !R.pay(price, 'Mod shop: ' + what)) return;
    var ok = fn(); if (ok === false) { if (price > 0) R.addCash(price, 'Refund: ' + what); R.toast(what + ' cannot be fitted to this vehicle', 'err'); return; }
    R.toast(what + ' installed', 'ok'); R.emit('modshop', what);
  }
  function go(p) {
    page = p; if (!root) return; root.innerHTML = '';
    var c = car(); if (!c) { close(); R.toast('You left the car', 'err'); return; }
    var a = api(), s = state(c), t = tun();
    var name = (function () { var id = a.vehicleModel && a.vehicleModel(); var v = R.findVehicle(String(id)); return v ? v[3] : 'Vehicle'; })();
    var list = h('div', { class: 'list rr-scroll' });
    var title = { main: 'Categories', paint: 'Respray', paint2: 'Secondary colour', extras: 'Upgrades', wheels: 'Wheels' }[p] || (PARTS.filter(function (x) { return x[0] === p; })[0] || [0, ''])[1];
    var side = h('div', { class: 'side' }, [h('div', { class: 'ban' }, 'LOS SANTOS CUSTOMS'), h('div', { class: 'sub' }, [h('span', null, name + ' · ' + title), h('span', null, R.money(R.cash()))]), list]);
    if (p === 'main') {
      list.appendChild(row('Repair', a.vehicleHealth && a.vehicleHealth() < 990 ? 500 : 0, function () { buy(a.vehicleHealth() < 990 ? 500 : 0, 'Repair', function () { return a.fixVehicle(); }); go('main'); }));
      list.appendChild(row('Respray (primary)', null, function () { go('paint'); }));
      list.appendChild(row('Respray (secondary)', null, function () { go('paint2'); }));
      PARTS.forEach(function (pt) { var lv = s.lv[pt[0]] | 0; list.appendChild(row(pt[1], null, function () { go(pt[0]); }, lv ? pt[2][lv][0] : null)); });
      list.appendChild(row('Wheels (rims)', null, function () { go('wheels'); }, s.rim ? rimName(s.rim) : null));
      list.appendChild(row('Upgrades (nitrous, hydraulics, stereo)', null, function () { go('extras'); }));
      list.appendChild(row('Remove all performance parts', 0, function () { s.lv = {}; applyPerf(c); R.toast('Back to factory spec', 'ok'); go('main'); }));
      list.appendChild(row(embed ? 'Back to pause menu' : 'Leave', null, function () { close(); }));
    } else if (p === 'paint' || p === 'paint2') {
      var pal = a.palette ? a.palette() : [];
      var sw = h('div', { class: 'sw' });
      pal.forEach(function (rgb, i) {
        if (!rgb) return;
        var cur = p === 'paint' ? prim : sec;
        sw.appendChild(h('button', { class: i === cur ? 'on' : '', title: 'Colour ' + i, style: { background: 'rgb(' + rgb.join(',') + ')' }, onclick: function () {
          buy(250, 'Respray', function () { if (p === 'paint') prim = i; else sec = i; return a.paint(prim, sec) !== false; }); go(p);
        } }));
      });
      if (!pal.length) list.appendChild(h('div', { class: 'it' }, 'Colours are still loading.'));
      list.appendChild(h('div', { class: 'hint' }, 'Each respray costs $250.'));
      list.appendChild(sw);
      list.appendChild(row('Back', null, function () { go('main'); }));
    } else if (p === 'wheels') {
      var wl = a.rrWheelList ? a.rrWheelList() : [];
      if (!wl.length) { list.appendChild(h('div', { class: 'it' }, 'Wheel catalogue is still loading...')); setTimeout(function () { if (root && page === 'wheels') go('wheels'); }, 800); }
      list.appendChild(row('Stock wheels', 0, function () { if (!s.rim) return; buy(0, 'Stock wheels', function () { var ok = a.rrStockWheels ? a.rrStockWheels() : false; if (ok) s.rim = 0; return ok; }); go(p); }, !s.rim));
      wl.forEach(function (w) {
        var own = s.rim === w.id, price = RIM_PRICE[w.id] || 2500;
        list.appendChild(row(rimName(w.id, w.name), price, function () {
          if (own) return;
          var prev = s.rim;
          buy(price, 'Rims: ' + rimName(w.id, w.name), function () { if (a.rrStockWheels) a.rrStockWheels(); var ok = a.rrFitUpgrade(w.id) !== false; s.rim = ok ? w.id : prev; if (!ok && prev && a.rrFitUpgrade) a.rrFitUpgrade(prev); return ok; }); go(p);
        }, own));
      });
      list.appendChild(h('div', { class: 'hint' }, 'Rims fit any car (not bikes). Re-fitted automatically when you get back in.'));
      list.appendChild(row('Back', null, function () { go('main'); }));
    } else if (p === 'extras') {
      EXTRAS.forEach(function (x) {
        var own = !!s.ex[x[0]];
        list.appendChild(row(x[1], x[2], function () {
          if (own && x[0] !== 'nitro') { if (x[0] !== 'endless') { a.upgrade(x[0], false); s.ex[x[0]] = false; R.toast(x[1] + ' removed'); } go(p); return; }
          buy(x[2], x[1], function () { var ok = x[0] === 'endless' ? a.endlessNitro() : a.upgrade(x[0], true); if (ok) s.ex[x[0]] = true; return ok; }); go(p);
        }, own ? (x[0] === 'nitro' ? 'Refill ' + R.money(x[2]) : x[0] === 'endless' ? true : 'Installed (click to remove)') : null));
      });
      list.appendChild(row('Back', null, function () { go('main'); }));
    } else {
      var pt = PARTS.filter(function (x) { return x[0] === p; })[0];
      pt[2].forEach(function (lvl, i) {
        var own = (s.lv[p] | 0) === i;
        list.appendChild(row(lvl[0], lvl[1], function () {
          if (own) return;
          var prev = s.lv[p] | 0;
          buy(lvl[1], pt[1] + ': ' + lvl[0], function () { s.lv[p] = i; var ok = applyPerf(c); if (!ok) s.lv[p] = prev; return ok; }); go(p);
        }, own));
      });
      list.appendChild(row('Back', null, function () { go('main'); }));
    }
    if (t) {
      var st = stat(t), box = h('div', { class: 'stats' });
      [['Top Speed', 'speed'], ['Acceleration', 'accel'], ['Braking', 'brake'], ['Traction', 'grip']].forEach(function (k) {
        var b = st.base[k[1]], cu = st.cur[k[1]];
        box.appendChild(h('div', { style: { fontSize: '12px', fontWeight: '700' } }, k[0]));
        box.appendChild(h('div', { class: 'bar' }, [h('b', { style: { width: (cu * 100) + '%' } }), h('i', { style: { width: (Math.min(b, cu) * 100) + '%' } })]));
      });
      side.appendChild(box);
    }
    side.appendChild(h('div', { class: 'hint' }, 'Esc: back · Paid from cash first, then bank'));
    root.appendChild(side);
  }

  R.key('KeyU', function () { if (root) close(); else open(); }, { when: function () { var a = api(); return a && a.isStarted() && !a.isPaused() && (!R.top() || R.top() === 'modshop'); } });
  // Re-apply parts when the player gets back into a car that was modded earlier (handling objects can be rebuilt).
  var lastCar = null;
  setInterval(function () {
    var c = car(); if (c && mods && mods.has(c)) { var t = tun(); if (t && orig && !orig.has(t)) applyPerf(c); }
    // rims: re-fit once each time the player gets back into a car that had rims bought for it
    if (c !== lastCar) { lastCar = c; var s = c && mods && mods.get(c); if (s && s.rim) { var a = api(); var fitted = a.rrFittedUpgrades ? a.rrFittedUpgrades() : null; if (!fitted || fitted.indexOf(s.rim) < 0) { try { if (a.rrStockWheels) a.rrStockWheels(); a.rrFitUpgrade(s.rim); } catch (e) { } } } }
  }, 2000);

  window.RRModShop = { rimName: rimName, open: open, close: close, isOpen: function () { return !!root; }, parts: PARTS, extras: EXTRAS, apply: applyPerf, state: state,
    install: function (key, level) { var c = car(), s = state(c), p = PARTS.filter(function (x) { return x[0] === key; })[0]; if (!c || !s || !p) return false; s.lv[key] = Math.max(0, Math.min(p[2].length - 1, level | 0)); return applyPerf(c) !== false; } };
})();
