/* RealismRoleplay · Roleplay core v1.0 (v14)
 * SA-MP style roleplay layer for Free Roam: character ID card, hunger / thirst / energy, bank + ATMs + savings,
 * hourly-style paydays, RP level and respect, licences (driving test, truck, boat, pilot, weapon), shops
 * (24/7, Burger Shot, Cluckin' Bell, Well Stacked Pizza, Ammu-Nation), hospitals, gyms and a small RP HUD.
 * World markers: walk into a coloured pillar and press  \  (Backslash) to use it.
 * Main RP menu: F6.  Terminal: rp, bank, needs, eat <item>, gps <place>
 * Jobs, clothing and housing are separate add-ons (rr-jobs.js, rr-clothing.js, rr-housing.js) that plug into RRRP.
 * Everything is single-player: other "players" in SA-MP terms do not exist here.
 */
(function () {
  'use strict';
  if (window.RRRP) return;
  var R = function () { return window.RRUI; };
  var W = function () { return window.__WG; };
  var A = function () { return window.__WG_API; };
  function T() { return window.__RR_THREE || window.__WG_THREE || (window.RRCustomCore && window.RRCustomCore.THREE) || null; }
  function toast(m, k, ms) { try { R().toast(m, k || 'ok', ms || 2800); } catch (e) { } }
  function money(n) { try { return R().money(n); } catch (e) { return '$' + Math.round(n); } }
  function started() { try { return !!(A() && A().isStarted && A().isStarted()); } catch (e) { return false; } }
  function paused() { try { return !!(A().isPaused && A().isPaused()); } catch (e) { return false; } }
  function me() { try { var p = A().position(); return { x: p.x, y: -p.z, z: p.y }; } catch (e) { return null; } }
  function inCar() { try { return !!A().inCar(); } catch (e) { return false; } }
  function typing(e) { var t = e.target; return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable); }
  function otherUi() { try { return !!(window.__WG_uiAnyOpen && window.__WG_uiAnyOpen()) && !R().isOpen('rr-rp'); } catch (e) { return false; } }
  function save() { try { R().saveProfile(); } catch (e) { } }
  function rnd(a, b) { return a + Math.random() * (b - a); }

  // ------------------------------------------------------------------ data (lives in the profile, so it saves with every slot)
  function defaults() {
    return {
      v: 1, name: '', age: 25, gender: 'Male', idno: 'SA-' + Math.floor(100000 + Math.random() * 899999),
      level: 1, respect: 0, needs: { food: 100, drink: 100, energy: 100 }, lic: {}, savings: 0,
      inv: { burger: 1, water: 2 }, playSec: 0, paySec: 0, paydays: 0, job: null, duty: false, jobs: {},
      wardrobe: [], outfits: [], houses: {}, rents: {}, hud: true, created: Date.now()
    };
  }
  function D() {
    var p = R() && R().profile; if (!p) return defaults();
    if (!p.rp || typeof p.rp !== 'object') p.rp = defaults();
    var d = defaults(), r = p.rp;
    for (var k in d) if (r[k] === undefined) r[k] = d[k];
    if (!r.needs || typeof r.needs !== 'object') r.needs = d.needs;
    ['food', 'drink', 'energy'].forEach(function (n) { if (!isFinite(r.needs[n])) r.needs[n] = 100; });
    if (!isFinite(p.bank)) p.bank = 0;
    return r;
  }
  function bank(v) { var p = R().profile; if (v !== undefined) { p.bank = Math.round(v); save(); } return p.bank; }
  function cash(v) { try { return R().cash(v); } catch (e) { return 0; } }

  // ------------------------------------------------------------------ menu panel (one reusable window with a page stack)
  R() && R().css('rr-rp-css', [
    '#rr-rp{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);width:min(440px,94vw);max-height:84vh;display:flex;flex-direction:column;background:rgba(10,12,16,.94);color:#fff;border:1px solid rgba(255,255,255,.14);border-radius:6px;z-index:9500;font:14px/1.35 system-ui,sans-serif;box-shadow:0 10px 40px rgba(0,0,0,.6)}',
    '#rr-rp .hd{display:flex;align-items:center;gap:8px;padding:12px 14px;border-bottom:1px solid rgba(255,255,255,.1);font-weight:700;font-size:16px}',
    '#rr-rp .hd .x{margin-left:auto;cursor:pointer;opacity:.7;padding:0 6px}#rr-rp .hd .bk{cursor:pointer;opacity:.8;padding:0 6px}',
    '#rr-rp .bd{overflow:auto;padding:10px 14px 14px;display:flex;flex-direction:column;gap:6px}',
    '#rr-rp .tx{white-space:pre-wrap;color:#cfd6dc;font-size:13px;margin-bottom:4px}',
    '#rr-rp .it{display:flex;align-items:center;gap:8px;width:100%}#rr-rp .it .r{margin-left:auto;opacity:.75;font-size:12px}',
    '#rr-rp input{background:#1b1f26;color:#fff;border:1px solid #444;border-radius:3px;padding:7px 9px;font:inherit;width:100%;box-sizing:border-box}',
    '#rr-rphud{position:fixed;right:14px;top:132px;z-index:900;font:12px/1.3 system-ui,sans-serif;color:#fff;text-shadow:0 1px 2px #000;pointer-events:none;min-width:150px;text-align:right}',
    '#rr-rphud .bar{height:5px;background:rgba(0,0,0,.5);border-radius:3px;margin:2px 0 4px;overflow:hidden}#rr-rphud .bar i{display:block;height:100%}',
    '#rr-rpprompt{position:fixed;left:50%;bottom:18%;transform:translateX(-50%);z-index:901;background:rgba(10,12,16,.78);color:#fff;padding:4px 10px;border-radius:4px;border-left:3px solid #ffd23f;font:12px system-ui,sans-serif;pointer-events:none;display:none}',
    '#rr-rpprompt b{color:#ffd23f}',
    '#rr-rpnav{position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:901;background:rgba(0,0,0,.6);color:#fff;padding:5px 12px;border-radius:4px;font:13px system-ui,sans-serif;pointer-events:none;display:none}',
    '#rr-rpnav .ar{display:inline-block;color:#ffd23f;font-weight:900}'
  ].join('\n'));

  var panel = null, pages = [];
  function el(tag, attrs, kids) { return R().h(tag, attrs, kids); }
  function closeMenu() { if (panel) { panel.remove(); panel = null; } pages = []; try { R().close('rr-rp', true); } catch (e) { } }
  function render() {
    var pg = pages[pages.length - 1]; if (!pg) return closeMenu();
    if (!panel) { panel = el('div', { id: 'rr-rp' }); document.body.appendChild(panel); }
    panel.innerHTML = '';
    var hd = el('div', { class: 'hd' }, [pages.length > 1 ? el('span', { class: 'bk', text: '‹', onclick: back }) : null, el('span', { text: pg.title || 'Roleplay' }), el('span', { class: 'x', text: '✕', onclick: closeMenu })].filter(Boolean));
    var bd = el('div', { class: 'bd' });
    var spec = typeof pg.build === 'function' ? pg.build() : pg;
    if (spec.text) bd.appendChild(el('div', { class: 'tx', text: spec.text }));
    (spec.nodes || []).forEach(function (n) { bd.appendChild(n); });
    (spec.items || []).forEach(function (it) {
      if (!it) return;
      var b = el('button', { class: 'rr-btn it' + (it.on ? ' on' : ''), onclick: function () { try { it.fn && it.fn(); } catch (e) { console.warn('[RRRP]', e); toast('Something went wrong: ' + e.message, 'err'); } } },
        [el('span', { text: it.label }), it.right != null ? el('span', { class: 'r', text: String(it.right) }) : null].filter(Boolean));
      if (it.disabled) b.setAttribute('disabled', '');
      bd.appendChild(b);
    });
    panel.appendChild(hd); panel.appendChild(bd);
  }
  function page(pg) {
    if (!pages.length) R().open('rr-rp', { onClose: function () { if (panel) { panel.remove(); panel = null; } pages = []; }, esc: function () { if (pages.length > 1) { back(); return true; } return false; } });
    pages.push(pg); render();
  }
  function replace(pg) { pages.pop(); pages.push(pg); render(); }
  function back() { pages.pop(); if (!pages.length) closeMenu(); else render(); }
  function refresh() { if (panel) render(); }
  function ask(title, label, def, cb) {
    var inp = el('input', { value: def == null ? '' : String(def) });
    page({ title: title, nodes: [el('div', { class: 'tx', text: label }), inp], items: [{ label: 'OK', fn: function () { var v = inp.value; back(); cb(v); } }] });
    setTimeout(function () { try { inp.focus(); inp.select(); } catch (e) { } }, 30);
  }
  function confirmBox(title, text, cb) { page({ title: title, text: text, items: [{ label: 'Yes', fn: function () { back(); cb(); } }, { label: 'No', fn: back }] }); }

  // ------------------------------------------------------------------ world points (markers + "press \ to use")
  var points = [], geo = null, mats = {}, promptEl = null, navEl = null, nearPt = null, nav = null;
  function point(p) {
    p.r = p.r || 1.6; p.color = p.color || '#ffd23f';
    if (p.ox == null) { p.ox = p.x; p.oy = p.y; p.oz = p.z; p.oarea = p.area || 0; }
    try { if (window.RRMarkers && RRMarkers.apply) RRMarkers.apply(p); } catch (e) { console.warn('[RRRP] marker config', e); }
    try { if (window.RRMarkerStyle && RRMarkerStyle.style) RRMarkerStyle.style(p); } catch (e) { console.warn('[RRRP] marker style', e); }
    var i = points.findIndex(function (q) { return q.id === p.id; });
    if (i >= 0) { removeMesh(points[i]); points[i] = p; } else points.push(p);
    return p;
  }
  function removePoint(id) { var i = points.findIndex(function (q) { return q.id === id; }); if (i >= 0) { removeMesh(points[i]); points.splice(i, 1); } }
  function removeMesh(p) { if (p && p.mesh) { try { p.mesh.parent && p.mesh.parent.remove(p.mesh); } catch (e) { } p.mesh = null; } }
  function scene() { try { return W().render.scene; } catch (e) { return null; } }
  // v34: thin flat ground circle (FiveM DrawMarker type 25 look) instead of the old open pillar.
  function makeMesh(p) {
    var TH = T(), sc = scene(); if (!TH || !sc) return;
    var MS = window.RRMarkerStyle && RRMarkerStyle.cfg ? RRMarkerStyle.cfg() : { width: 0.14, alpha: 180 / 255, fill: 0.1, size: 1 };
    var inner = Math.max(0.5, Math.min(0.97, 1 - MS.width));
    if (!geo || geo.__rrInner !== inner) { geo = { ring: new TH.RingGeometry(inner, 1, 64), disc: new TH.CircleGeometry(inner, 48), __rrInner: inner }; mats = {}; }
    var key = p.color + '|' + MS.alpha + '|' + MS.fill, m = mats[key];
    if (!m) {
      var base = { color: new TH.Color(p.color), transparent: true, depthWrite: false, side: TH.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };
      m = mats[key] = { ring: new TH.MeshBasicMaterial(Object.assign({ opacity: MS.alpha }, base)), disc: new TH.MeshBasicMaterial(Object.assign({ opacity: MS.fill }, base)) };
    }
    var mesh = new TH.Group(), ring = new TH.Mesh(geo.ring, m.ring); ring.renderOrder = 5; mesh.add(ring);
    if (MS.fill > 0) { var disc = new TH.Mesh(geo.disc, m.disc); disc.renderOrder = 4; mesh.add(disc); }
    var y = markerBaseY(p); p.gz = y;
    var rad = ringRadius(p);
    mesh.rotation.x = -Math.PI / 2;
    mesh.scale.set(rad, rad, 1);
    mesh.position.set(p.x, y + 0.04, -p.y);
    mesh.renderOrder = 5; mesh.frustumCulled = true; mesh.name = 'rr-rp-marker'; mesh.userData.rrKind = p.kind || '';
    sc.add(mesh); p.mesh = mesh;
  }
  // Radius in metres: the reference marker is 2.0 wide (radius 1) for a normal point; scales with p.r and the marker-size setting.
  function ringRadius(p) {
    var S = window.RRMarkerStyle && RRMarkerStyle.radius ? RRMarkerStyle.radius(p, mscale()) : null;
    if (S) return S;
    return Math.max(0.6, Math.min(2.5, (p.r || 1.6) / 1.6)) * (mscale() / 0.5);
  }
  // v15: ground snap that never lands on roofs/bridges above the marker. Exact z when the marker was placed by hand
  // (fixed) or sits inside an interior.
  // v18: global marker size (0.3..1.5, default 0.5 = half the old size). localStorage rr_marker_scale.
  function mscale() { var v = +(window.RR_MARKER_SCALE || localStorage.getItem('rr_marker_scale') || 0.5); return isFinite(v) ? Math.max(0.3, Math.min(1.5, v)) : 0.5; }
  function setMarkerScale(v) { v = Math.max(0.3, Math.min(1.5, +v || 0.5)); try { localStorage.setItem('rr_marker_scale', String(v)); } catch (e) { } window.RR_MARKER_SCALE = v; points.forEach(removeMesh); return v; }
  function curArea() { try { var a = A(); return a && a.area ? (a.area() | 0) : 0; } catch (e) { return 0; } }
  function markerBaseY(p) {
    var a = A(), gy = null;
    if (p.fixed || (p.area | 0) !== 0) return p.z != null ? p.z : 0;
    if (p.z != null) {
      try { gy = a.groundY ? a.groundY(p.x, -p.y, p.z + 4) : a.groundAt(p.x, -p.y); } catch (e) { }
      if (gy != null && isFinite(gy) && Math.abs(gy - p.z) < 10) return gy;
      return p.z - 1;
    }
    try { gy = a.groundAt(p.x, -p.y); } catch (e) { }
    return (gy != null && isFinite(gy)) ? gy : 0;
  }
  function areaOk(p) { return ((p.area | 0) === curArea()); }
  function refreshPoint(p) { removeMesh(p); }
  function visiblePoint(p) { try { return areaOk(p) && (!p.when || p.when()); } catch (e) { return false; } }
  function tickPoints(pos) {
    var best = null, bd = 1e9;
    for (var i = 0; i < points.length; i++) {
      var p = points[i], vis = visiblePoint(p);
      var d = Math.hypot(p.x - pos.x, p.y - pos.y);
      var show = vis && d < 180 && (p.z == null || Math.abs(p.z - pos.z) < 40);
      if (show && !p.mesh) makeMesh(p);
      if (p.mesh) p.mesh.visible = show;
      if (p.mesh && !show && d > 400) removeMesh(p);
      if (!vis) continue;
      var rr = inCar() ? p.r + 3 : Math.max(1.2, p.r);
      var pr = p.prio != null ? p.prio : (p.group === 'SA places' ? -1 : 0), de = d - pr * 0.6;
      if (d < rr && de < bd && (p.z == null || Math.abs((p.gz != null ? p.gz : p.z) - pos.z) < 6 || Math.abs(p.z - pos.z) < 6)) { best = p; bd = de; }
    }
    if (best && best.auto) { var f = best.auto; best = null; try { f(); } catch (e) { console.warn('[RRRP]', e); } }
    nearPt = best;
    if (!promptEl) { promptEl = el('div', { id: 'rr-rpprompt' }); document.body.appendChild(promptEl); }
    if (best && !panel) { var t = 'Press <b>\\</b> · ' + esc(best.label); if (promptEl._t !== t) { promptEl.innerHTML = t; promptEl._t = t; } promptEl.style.display = 'block'; }
    else promptEl.style.display = 'none';
  }
  function esc(s) { return String(s).replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; }); }
  function useNear() { if (nearPt && nearPt.use) { try { nearPt.use(nearPt); } catch (e) { console.warn('[RRRP]', e); toast('Could not use that: ' + e.message, 'err'); } return true; } return false; }

  // GPS target: { name, x, y, z, onArrive, radius }
  function setNav(t) { nav = t || null; if (!nav && navEl) navEl.style.display = 'none'; }
  function tickNav(pos) {
    if (!navEl) { navEl = el('div', { id: 'rr-rpnav' }); document.body.appendChild(navEl); }
    if (!nav) { navEl.style.display = 'none'; return; }
    var dx = nav.x - pos.x, dy = nav.y - pos.y, d = Math.hypot(dx, dy);
    var hd = 0; try { hd = A().heading() || 0; } catch (e) { }
    var rel = ((Math.atan2(dx, dy) + hd) * 180 / Math.PI) % 360;
    navEl.innerHTML = '<span class="ar" style="transform:rotate(' + rel.toFixed(0) + 'deg)">⬆</span> ' + esc(nav.name) + ' · ' + Math.round(d) + ' m';
    navEl.style.display = 'block';
    if (d < (nav.radius || 8) && nav.onArrive) { var f = nav.onArrive; nav.onArrive = null; try { f(); } catch (e) { console.warn(e); } }
  }

  // ------------------------------------------------------------------ places
  var PLACES = {
    cityhall: { name: 'Los Santos City Hall', x: 1481, y: -1771, z: 18.8, color: '#5fb7d9' },
    cityhallsf: { name: 'San Fierro City Hall', x: -2766, y: 375, z: 6.3, color: '#5fb7d9' },
    cityhalllv: { name: 'Las Venturas City Hall', x: 2388, y: 2466, z: 10.8, color: '#5fb7d9' },
    dmv: { name: 'Driving School (SF)', x: -2026, y: -114, z: 35.2, color: '#5fb7d9' },
    dmvls: { name: 'DMV Los Santos', x: 1350, y: -1755, z: 13.5, color: '#5fb7d9' },
    bankls: { name: 'Bank of San Andreas (LS)', x: 1462, y: -1011, z: 26.8, color: '#2f9e5b' },
    banksf: { name: 'Bank of San Andreas (SF)', x: -1705, y: 785, z: 25, color: '#2f9e5b' },
    banklv: { name: 'Bank of San Andreas (LV)', x: 2182, y: 1115, z: 12.6, color: '#2f9e5b' },
    hospls: { name: 'All Saints Hospital', x: 1172, y: -1323, z: 15.4, color: '#e07aa8' },
    hospls2: { name: 'County General Hospital', x: 2034, y: -1404, z: 17.2, color: '#e07aa8' },
    hospsf: { name: 'San Fierro Medical Center', x: -2655, y: 636, z: 14.5, color: '#e07aa8' },
    hosplv: { name: 'Las Venturas Hospital', x: 1607, y: 1818, z: 10.8, color: '#e07aa8' },
    gymls: { name: 'Ganton Gym', x: 2229, y: -1722, z: 13.6, color: '#e0a630' },
    gymsf: { name: 'Cobra Gym (SF)', x: -2270, y: -155, z: 35.3, color: '#e0a630' },
    gymlv: { name: 'Below The Belt Gym (LV)', x: 1968, y: 2295, z: 16.4, color: '#e0a630' },
    ammu1: { name: 'Ammu-Nation Market', x: 1368, y: -1279, z: 13.5, color: '#d9534f' },
    ammu2: { name: 'Ammu-Nation Willowfield', x: 2400, y: -1981, z: 13.5, color: '#d9534f' },
    ammusf: { name: 'Ammu-Nation Ocean Flats', x: -2626, y: 209, z: 4.6, color: '#d9534f' }
  };
  var SHOPS = [
    { id: 's247_idle', name: '24/7 Idlewood', type: 'store', x: 1833, y: -1842, z: 13.6 },
    { id: 's247_mul', name: '24/7 Mulholland', type: 'store', x: 1000, y: -920, z: 42.3 },
    { id: 's247_temple', name: '24/7 Temple', type: 'store', x: 1315, y: -900, z: 39.6 },
    { id: 's247_sf', name: '24/7 Juniper Hollow', type: 'store', x: -2442, y: 755, z: 35.2 },
    { id: 's247_lv', name: '24/7 The Emerald Isle', type: 'store', x: 2097, y: 2224, z: 11 },
    { id: 's247_ap', name: '24/7 Angel Pine', type: 'store', x: -2103, y: -2342, z: 30.6 },
    { id: 'bs_marina', name: 'Burger Shot Marina', type: 'burger', x: 810, y: -1616, z: 13.5 },
    { id: 'bs_temple', name: 'Burger Shot Temple', type: 'burger', x: 1199, y: -918, z: 43.1 },
    { id: 'bs_sf', name: 'Burger Shot Garcia', type: 'burger', x: -2336, y: -167, z: 35.5 },
    { id: 'bs_lv', name: 'Burger Shot Old Venturas', type: 'burger', x: 2472, y: 2034, z: 11 },
    { id: 'cb_market', name: "Cluckin' Bell Market", type: 'chicken', x: 928, y: -1352, z: 13.3 },
    { id: 'cb_willow', name: "Cluckin' Bell Willowfield", type: 'chicken', x: 2397, y: -1898, z: 13.5 },
    { id: 'cb_sf', name: "Cluckin' Bell Ocean Flats", type: 'chicken', x: -2671, y: 258, z: 4.6 },
    { id: 'pz_idle', name: 'Well Stacked Pizza Idlewood', type: 'pizza', x: 2105, y: -1806, z: 13.6 },
    { id: 'pz_sf', name: 'Well Stacked Pizza Esplanade', type: 'pizza', x: -1808, y: 945, z: 24.9 },
    { id: 'pz_lv', name: 'Well Stacked Pizza Redsands', type: 'pizza', x: 2083, y: 2224, z: 11 }
  ];
  var ATMS = [[1497, -1749, 15.4], [1928, -1776, 13.5], [2233, -1333, 24], [1102, -1438, 15.8], [387, -1817, 7.8], [2423, -1219, 25.4], [-1982, 160, 27.7], [-2453, 750, 35.2], [2019, 1007, 10.8], [2199, 1675, 12.4], [-2164, -2389, 30.6], [664, -562, 16.3], [1324, 280, 19.6]];

  var ITEMS = {
    burger: { name: 'Burger', food: 35, price: 8 }, fries: { name: 'Fries', food: 18, price: 4 }, chicken: { name: 'Chicken bucket', food: 45, price: 14 },
    pizza: { name: 'Pizza slice', food: 30, price: 6 }, sandwich: { name: 'Sandwich', food: 25, price: 5 }, chips: { name: 'Chips', food: 10, price: 2 },
    water: { name: 'Water', drink: 40, price: 3 }, soda: { name: 'Sprunk', drink: 30, energy: 6, price: 4 }, coffee: { name: 'Coffee', drink: 15, energy: 25, price: 5 },
    energy: { name: 'Energy drink', drink: 20, energy: 40, price: 9 }, medkit: { name: 'Medkit', heal: 100, price: 150 }, bandage: { name: 'Bandage', heal: 30, price: 40 },
    rod: { name: 'Fishing rod', tool: true, price: 120 }, bait: { name: 'Bait', tool: true, price: 5 }, phonecard: { name: 'Lottery ticket', lottery: true, price: 25 },
    beer: { name: 'Pißwasser beer', drink: 15, alc: 0.03, price: 6 }, wine: { name: 'Glass of wine', drink: 10, alc: 0.035, price: 9 },
    whiskey: { name: 'Shot of whiskey', alc: 0.045, price: 12 }, vodka: { name: 'Vodka bottle', alc: 0.12, price: 30 }
  };
  // blood alcohol: each drink adds BAC, it wears off at ~0.015 per in-game-real minute (sped up x4 so it's playable)
  function bac() { var d = D(); if (!d.bac) return 0; var el = (Date.now() - (d.bacT || Date.now())) / 60000; var v = Math.max(0, d.bac - el * 0.015 * 4); if (v <= 0) { d.bac = 0; } return v; }
  function drink(alc) { var d = D(), cur = bac(); d.bac = Math.min(0.4, cur + alc); d.bacT = Date.now(); save(); var b = d.bac; toast('BAC ' + b.toFixed(3) + (b >= 0.08 ? ' · over the legal limit, do NOT drive' : ''), b >= 0.08 ? 'warn' : 'ok', 3500); }
  var MENU = {
    store: ['sandwich', 'chips', 'water', 'soda', 'coffee', 'energy', 'beer', 'wine', 'whiskey', 'vodka', 'bandage', 'medkit', 'rod', 'bait', 'phonecard'],
    burger: ['burger', 'fries', 'soda', 'water'], chicken: ['chicken', 'fries', 'soda'], pizza: ['pizza', 'soda', 'water']
  };

  // ------------------------------------------------------------------ needs
  function addNeed(k, v) { var n = D().needs; n[k] = Math.max(0, Math.min(100, (n[k] || 0) + v)); }
  function useItem(id, silent) {
    var d = D(), it = ITEMS[id]; if (!it) return toast('Unknown item', 'err');
    if (!(d.inv[id] > 0)) return toast('You have no ' + it.name, 'err');
    if (it.tool) return toast(it.name + ' is used by the fisherman job', 'warn');
    d.inv[id]--;
    if (it.food) addNeed('food', it.food); if (it.drink) addNeed('drink', it.drink); if (it.energy) addNeed('energy', it.energy);
    if (it.alc) drink(it.alc);
    if (it.heal) { try { var a = A(); a.setHealth(Math.min(100, (a.health() || 0) + it.heal)); } catch (e) { } }
    if (it.lottery) { var r = Math.random(), win = r < 0.002 ? 50000 : r < 0.03 ? 1000 : r < 0.15 ? 50 : 0; if (win) { R().addCash(win, 'Lottery win'); toast('Lottery: you won ' + money(win) + '!', 'ok', 4000); } else toast('Lottery: no luck this time', 'warn'); }
    else if (!silent) toast('Used ' + it.name, 'ok', 1500);
    save(); refresh();
  }
  function buyItem(id, n) {
    var it = ITEMS[id]; n = n || 1; if (!it) return;
    if (!R().pay(it.price * n, 'Bought ' + it.name)) return;
    var d = D(); d.inv[id] = (d.inv[id] || 0) + n; save(); toast('Bought ' + n + '× ' + it.name, 'ok', 1500); refresh();
  }
  function eatHere(id) { var it = ITEMS[id]; if (!R().pay(it.price, it.name)) return; D().inv[id] = (D().inv[id] || 0) + 1; useItem(id, true); toast('Ate ' + it.name, 'ok', 1500); }

  var lastWarn = 0, starveT = 0;
  function tickNeeds(dt) {
    var d = D(), n = d.needs, run = 1;
    try { if (inCar()) run = 0.7; } catch (e) { }
    n.food = Math.max(0, n.food - dt * 100 / (50 * 60) * run);
    n.drink = Math.max(0, n.drink - dt * 100 / (35 * 60) * run);
    n.energy = Math.max(0, n.energy - dt * 100 / (70 * 60));
    var low = n.food < 15 || n.drink < 15 || n.energy < 10;
    if (low && Date.now() - lastWarn > 90000) {
      lastWarn = Date.now();
      toast(n.food < 15 ? 'You are hungry. Eat something (F6 › Inventory or a food shop).' : n.drink < 15 ? 'You are thirsty. Grab a drink.' : 'You are exhausted. Sleep at home (J) or drink coffee.', 'warn', 5000);
    }
    if (n.food <= 0 || n.drink <= 0) {
      starveT += dt;
      if (starveT > 6) { starveT = 0; try { var a = A(), h = a.health(); if (h > 12) a.setHealth(h - 3); } catch (e) { } }
    }
  }

  // ------------------------------------------------------------------ RP level + payday
  var paydayHooks = [];
  function onPayday(fn) { paydayHooks.push(fn); }
  function respectNeeded(l) { return l * 4; }
  var PAY_INTERVAL = 20 * 60; // seconds of real play between paydays
  function payday() {
    var d = D(), lines = [], total = 0;
    paydayHooks.forEach(function (fn) { try { var r = fn(d); if (r) (Array.isArray(r) ? r : [r]).forEach(function (x) { lines.push(x[0] + ': ' + money(x[1])); total += x[1]; }); } catch (e) { console.warn('[RRRP] payday hook', e); } });
    var interest = Math.round(Math.min(d.savings * 0.005, 25000));
    if (interest) { d.savings += interest; lines.push('Savings interest: ' + money(interest)); }
    var tax = total > 0 ? Math.round(total * 0.08) : 0;
    if (tax) { lines.push('Income tax (8%): ' + money(-tax)); total -= tax; }
    var p = R().profile; p.bank = Math.round(p.bank + total);
    d.respect++; d.paydays++;
    var lvlMsg = '';
    if (d.respect >= respectNeeded(d.level)) { d.respect -= respectNeeded(d.level); d.level++; lvlMsg = '\nLevel up! You are now level ' + d.level + '.'; }
    R().logTx('Payday', total, 'bank'); save();
    toast('PAYDAY · ' + money(total) + ' to your bank' + (lines.length ? '\n' + lines.join('\n') : '') + lvlMsg, total >= 0 ? 'ok' : 'warn', 9000);
  }

  // ------------------------------------------------------------------ HUD
  var hud = null, hudKey = '';
  function bar(v, c) { return '<div class="bar"><i style="width:' + Math.round(v) + '%;background:' + c + '"></i></div>'; }
  function tickHud() {
    var d = D();
    if (!hud) { hud = el('div', { id: 'rr-rphud' }); document.body.appendChild(hud); }
    if (!d.hud || !started()) { hud.style.display = 'none'; return; }
    hud.style.display = 'block';
    var n = d.needs, j = d.job ? (window.RRJobs && window.RRJobs.label ? window.RRJobs.label() : d.job) : 'Unemployed';
    var mins = Math.max(0, Math.ceil((PAY_INTERVAL - d.paySec) / 60));
    var key = [Math.round(n.food), Math.round(n.drink), Math.round(n.energy), d.level, d.respect, j, d.duty, mins, R().profile.bank].join('|');
    if (key === hudKey) return; hudKey = key;
    hud.innerHTML = '<b>' + esc(d.name || 'Citizen') + '</b> · Lv ' + d.level + ' (' + d.respect + '/' + respectNeeded(d.level) + ')<br>' +
      esc(j) + (d.job ? (d.duty ? ' · on duty' : ' · off duty') : '') + '<br>Bank ' + money(R().profile.bank) + ' · payday ' + mins + 'm' +
      '<div class="needs">Food' + bar(n.food, '#e0a630') + 'Drink' + bar(n.drink, '#5fb7d9') + 'Energy' + bar(n.energy, '#2f9e5b') + '</div>';
    hud.setAttribute('data-food', Math.round(n.food)); hud.setAttribute('data-drink', Math.round(n.drink)); hud.setAttribute('data-energy', Math.round(n.energy));
  }

  // ------------------------------------------------------------------ main loop (cheap: 4 times a second, no per-frame work)
  var lastT = Date.now(), slow = 0;
  setInterval(function () {
    var now = Date.now(), dt = Math.min(2, (now - lastT) / 1000); lastT = now;
    if (!R() || !started() || paused()) { if (promptEl) promptEl.style.display = 'none'; if (navEl) navEl.style.display = 'none'; if (hud) hud.style.display = started() ? hud.style.display : 'none'; return; }
    var pos = me(); if (!pos) return;
    tickPoints(pos); tickNav(pos);
    slow += dt;
    if (slow >= 1) {
      var s = slow; slow = 0; var d = D();
      d.playSec += s; d.paySec += s;
      tickNeeds(s);
      if (d.paySec >= PAY_INTERVAL) { d.paySec = 0; payday(); }
      if (Math.floor(d.playSec) % 30 === 0) save();
      tickHud();
    }
  }, 250);

  // Sleeping refills energy.
  (function hookSleep(n) {
    var S = window.RRSleep; if (!S || !S.sleep) { if (n < 60) setTimeout(function () { hookSleep(n + 1); }, 1000); return; }
    if (S.__rpHooked) return; S.__rpHooked = true;
    var orig = S.sleep; S.sleep = function () { var r = orig.apply(this, arguments); try { var d = D(); d.needs.energy = 100; d.needs.food = Math.max(10, d.needs.food - 15); d.needs.drink = Math.max(10, d.needs.drink - 20); save(); } catch (e) { } return r; };
  })(0);

  // ------------------------------------------------------------------ service menus
  function shopMenu(s) {
    var list = MENU[s.type] || MENU.store, sit = s.type !== 'store';
    page({ title: s.name, build: function () {
      return { text: 'Cash ' + money(cash()) + ' · Bank ' + money(R().profile.bank) + (sit ? '\nEat here refills you right away; Take away goes to your inventory.' : ''),
        items: list.map(function (id) { var it = ITEMS[id]; return { label: (sit ? 'Eat ' : 'Buy ') + it.name, right: money(it.price) + ' · have ' + (D().inv[id] || 0), fn: function () { sit && !it.tool && !it.lottery ? eatHere(id) : buyItem(id, 1); } }; })
          .concat(sit ? list.map(function (id) { var it = ITEMS[id]; return { label: 'Take away ' + it.name, right: money(it.price), fn: function () { buyItem(id, 1); } }; }) : []) };
    } });
  }
  function bankMenu(isAtm) {
    page({ title: isAtm ? 'ATM' : 'Bank of San Andreas', build: function () {
      var d = D(), p = R().profile;
      var items = [
        { label: 'Deposit cash', right: money(cash()), fn: function () { ask('Deposit', 'Amount to deposit (cash ' + money(cash()) + ')', cash(), function (v) { v = Math.floor(+v); if (!(v > 0) || v > cash()) return toast('Invalid amount', 'err'); cash(cash() - v); p.bank += v; R().logTx('Deposit', v, 'bank'); save(); toast('Deposited ' + money(v)); refresh(); }); } },
        { label: 'Withdraw cash', right: money(p.bank), fn: function () { ask('Withdraw', 'Amount to withdraw (bank ' + money(p.bank) + ')', Math.min(p.bank, 1000), function (v) { v = Math.floor(+v); if (!(v > 0) || v > p.bank) return toast('Invalid amount', 'err'); p.bank -= v; cash(cash() + v); R().logTx('Withdraw', -v, 'bank'); save(); toast('Withdrew ' + money(v)); refresh(); }); } },
        { label: 'Balance & statement', fn: function () { page({ title: 'Statement', text: 'Bank ' + money(p.bank) + '\nSavings ' + money(d.savings) + '\nCash ' + money(cash()) + '\n\n' + (p.log || []).slice(0, 20).map(function (l) { return new Date(l.t).toLocaleDateString() + '  ' + l.what + '  ' + money(l.amt) + ' (' + l.acct + ')'; }).join('\n') }); } }
      ];
      if (!isAtm) items.push(
        { label: 'Move to savings (0.5% per payday)', right: money(d.savings), fn: function () { ask('Savings', 'Amount to move from bank to savings', Math.min(p.bank, 10000), function (v) { v = Math.floor(+v); if (!(v > 0) || v > p.bank) return toast('Invalid amount', 'err'); p.bank -= v; d.savings += v; save(); toast('Moved ' + money(v) + ' to savings'); refresh(); }); } },
        { label: 'Take from savings', fn: function () { ask('Savings', 'Amount to move back to the bank', d.savings, function (v) { v = Math.floor(+v); if (!(v > 0) || v > d.savings) return toast('Invalid amount', 'err'); d.savings -= v; p.bank += v; save(); toast('Moved ' + money(v) + ' to your bank'); refresh(); }); } },
        { label: 'Wire transfer (pay a bill / fine)', fn: function () { ask('Transfer', 'Amount to transfer out of your account', 100, function (v) { v = Math.floor(+v); if (!(v > 0) || v > p.bank) return toast('Invalid amount', 'err'); p.bank -= v; R().logTx('Transfer out', -v, 'bank'); save(); toast('Transferred ' + money(v)); refresh(); }); } });
      return { text: 'Account ' + d.idno + '\nBank ' + money(p.bank) + ' · Cash ' + money(cash()) + (isAtm ? '' : ' · Savings ' + money(d.savings)), items: items };
    } });
  }

  var LIC = {
    driver: { name: 'Driving licence', price: 500, test: true }, truck: { name: 'Truck (CDL) licence', price: 2500, needs: 'driver', lvl: 2 },
    bike: { name: 'Motorbike licence', price: 400 }, boat: { name: 'Boating licence', price: 3000, lvl: 2 },
    pilot: { name: 'Pilot licence', price: 25000, lvl: 3 }, weapon: { name: 'Weapon licence', price: 10000, lvl: 2, clean: true },
    fishing: { name: 'Fishing permit', price: 200 }
  };
  function hasLic(k) { return !!D().lic[k]; }
  function revokeLic(k) { var d = D(); if (d.lic[k]) { delete d.lic[k]; save(); toast(LIC[k] ? LIC[k].name + ' suspended' : 'Licence suspended', 'warn', 5000); return true; } return false; }
  function buyLic(k) {
    var L = LIC[k], d = D();
    if (d.lic[k]) return toast('You already have a ' + L.name, 'warn');
    if (L.lvl && d.level < L.lvl) return toast(L.name + ' needs RP level ' + L.lvl, 'err');
    if (L.needs && !d.lic[L.needs]) return toast('Get a ' + LIC[L.needs].name + ' first', 'err');
    if (L.clean) { try { if (A().wanted() > 0) return toast('Not while you are wanted', 'err'); } catch (e) { } }
    if (L.test) return drivingTest();
    if (!R().pay(L.price, L.name)) return;
    d.lic[k] = Date.now(); save(); toast('You now have a ' + L.name, 'ok'); refresh();
  }
  var test = null;
  function drivingTest() {
    if (test) return toast('Test already running', 'warn');
    if (!R().pay(LIC.driver.price, 'Driving test')) return;
    closeMenu();
    var base = me() || PLACES.dmvls, cps = [];
    for (var i = 0; i < 5; i++) { var a = i / 5 * Math.PI * 2 + rnd(-0.3, 0.3), r = rnd(90, 160); cps.push({ x: base.x + Math.cos(a) * r, y: base.y + Math.sin(a) * r }); }
    cps.push({ x: base.x, y: base.y });
    test = { i: 0, cps: cps, start: Date.now(), limit: 240 };
    Promise.resolve(A().spawnVehicle(410, { drive: true })).then(function (ok) { if (!ok) toast('Could not spawn the test car, use any car you have', 'warn'); });
    toast('Driving test: drive through 6 checkpoints in 4 minutes without wrecking the car.', 'ok', 6000);
    nextCp();
  }
  function nextCp() {
    if (!test) return;
    var c = test.cps[test.i];
    setNav({ name: 'Driving test ' + (test.i + 1) + '/' + test.cps.length, x: c.x, y: c.y, radius: 10, onArrive: function () {
      if (!test) return;
      if ((Date.now() - test.start) / 1000 > test.limit) { test = null; setNav(null); return toast('Driving test failed: too slow. Try again at City Hall / DMV.', 'err', 5000); }
      var vh = 1000; try { vh = A().vehicleHealth(); } catch (e) { }
      if (!inCar()) { test.i = Math.max(0, test.i); toast('Stay in a car for the test', 'warn'); }
      if (vh != null && vh < 550) { test = null; setNav(null); return toast('Driving test failed: the car is too damaged.', 'err', 5000); }
      test.i++;
      if (test.i >= test.cps.length) { test = null; setNav(null); D().lic.driver = Date.now(); save(); return toast('Driving test passed! You have a driving licence.', 'ok', 5000); }
      nextCp();
    } });
  }
  function cityHallMenu() {
    page({ title: 'City Hall', build: function () {
      var d = D();
      return { text: 'Name ' + (d.name || '(not registered)') + ' · Age ' + d.age + ' · ' + d.gender + '\nID ' + d.idno + ' · Level ' + d.level,
        items: [
          { label: d.name ? 'Change name ($1,000)' : 'Register ID card (free)', fn: function () { ask('ID card', 'Firstname_Lastname', d.name || 'John_Doe', function (v) { v = String(v).trim().slice(0, 24); if (!/^[A-Za-z]+[_ ][A-Za-z]+$/.test(v)) return toast('Use Firstname_Lastname (RP name)', 'err'); if (d.name && !R().pay(1000, 'Name change')) return; d.name = v.replace(' ', '_'); ask('ID card', 'Age (16 to 90)', d.age, function (a) { a = Math.round(+a); if (a >= 16 && a <= 90) d.age = a; d.gender = d.gender || 'Male'; save(); toast('Registered: ' + d.name); refresh(); }); }); } },
          { label: 'Gender: ' + d.gender, fn: function () { d.gender = d.gender === 'Male' ? 'Female' : 'Male'; save(); refresh(); } },
          { label: 'Licences', fn: licMenu },
          window.RRJobs ? { label: 'Job Center', fn: function () { window.RRJobs.menu(); } } : null,
          window.RRHousing ? { label: 'Real estate office', fn: function () { window.RRHousing.menu(); } } : null,
          { label: 'Pay off wanted level (bail)', right: (function () { try { return '★' + A().wanted(); } catch (e) { return ''; } })(), fn: function () { var w = 0; try { w = A().wanted(); } catch (e) { } if (!w) return toast('You are not wanted', 'warn'); var cost = w * 1500; confirmBox('Bail', 'Pay ' + money(cost) + ' to clear ' + w + ' star(s)?', function () { if (R().pay(cost, 'Bail / fine')) { A().wanted(0); toast('Record cleared'); } }); } }
        ] };
    } });
  }
  function licMenu() {
    page({ title: 'Licences', build: function () {
      return { text: 'Licences are checked by jobs (and a warning when you drive without one).', items: Object.keys(LIC).map(function (k) { var L = LIC[k]; return { label: (D().lic[k] ? '✓ ' : '') + L.name + (L.test ? ' (driving test)' : ''), right: D().lic[k] ? 'owned' : money(L.price) + (L.lvl ? ' · Lv' + L.lvl : ''), fn: function () { buyLic(k); } }; }) };
    } });
  }
  function hospitalMenu(pl) {
    page({ title: pl.name, build: function () {
      var h = 100; try { h = A().health(); } catch (e) { }
      return { text: 'Health ' + Math.round(h), items: [
        { label: 'Treatment (full health)', right: money(250), fn: function () { if (R().pay(250, 'Hospital treatment')) { try { A().heal(); } catch (e) { } toast('You feel better'); refresh(); } } },
        { label: 'Buy medkit', right: money(ITEMS.medkit.price), fn: function () { buyItem('medkit', 1); } },
        { label: 'Body armour vest', right: money(1200), fn: function () { if (R().pay(1200, 'Armour')) { try { A().setArmour(100); } catch (e) { } toast('Armour on'); } } }
      ] };
    } });
  }
  function gymMenu(pl) {
    page({ title: pl.name, text: 'Workouts change CJ\'s body (muscle / fat). Other skins only get the energy and level effects.', items: [
      { label: 'Weights session (+muscle, -energy)', right: money(50), fn: function () { workout(60, -20); } },
      { label: 'Treadmill (-fat, -energy)', right: money(30), fn: function () { workout(0, -60); } },
      { label: 'Boxing class (+muscle)', right: money(200), fn: function () { workout(120, -30, 200); } }
    ] });
  }
  var body = { fat: 200, muscle: 100 };
  function workout(mus, fat, price) {
    var d = D(); if (d.needs.energy < 20) return toast('Too tired to train. Rest first.', 'err');
    if (!R().pay(price || (mus ? 50 : 30), 'Gym')) return;
    try { var c = A().character && A().character(); if (c && isFinite(c.fat)) { body.fat = c.fat; body.muscle = c.muscle; } } catch (e) { }
    body.muscle = Math.max(0, Math.min(1000, body.muscle + mus)); body.fat = Math.max(0, Math.min(1000, body.fat + fat));
    d.body = { fat: body.fat, muscle: body.muscle };
    var ok = false; try { ok = A().body ? A().body(body.fat, body.muscle) : false; } catch (e) { }
    addNeed('energy', -25); addNeed('drink', -15); save();
    toast('Workout done' + (ok ? ' · muscle ' + body.muscle + ' · fat ' + body.fat : ' (body change needs the CJ model)'), 'ok');
  }
  function ammuMenu(pl) {
    var G = [['Pistol', 22, 60, 800], ['Desert Eagle', 24, 40, 2500], ['Shotgun', 25, 30, 1800], ['MP5', 29, 120, 4000], ['AK-47', 30, 120, 7000], ['M4', 31, 120, 8000], ['Country rifle', 33, 30, 5000], ['Baseball bat', 5, 1, 100], ['Knife', 4, 1, 150]];
    page({ title: pl.name, build: function () {
      var ok = hasLic('weapon');
      return { text: ok ? 'Weapon licence on file.' : 'Firearms need a weapon licence (City Hall, level 2). Melee is fine.',
        items: G.map(function (g) { var melee = g[1] < 10; return { label: g[0] + (melee ? '' : ' + ' + g[2] + ' rounds'), right: money(g[3]), disabled: !melee && !ok, fn: function () { if (R().pay(g[3], 'Ammu-Nation ' + g[0])) { try { A().giveWeapon(g[1], g[2]); } catch (e) { } toast('Bought ' + g[0]); } } }; })
          .concat([{ label: 'Armour', right: money(1000), fn: function () { if (R().pay(1000, 'Armour')) { try { A().setArmour(100); } catch (e) { } } } }]) };
    } });
  }
  function inventoryMenu() {
    page({ title: 'Inventory', build: function () {
      var d = D(), ids = Object.keys(d.inv).filter(function (k) { return d.inv[k] > 0 && ITEMS[k]; });
      return { text: ids.length ? 'Tap an item to use it.' : 'Your pockets are empty. Shops are marked on the GPS list.', items: ids.map(function (k) { return { label: ITEMS[k].name, right: '×' + d.inv[k], fn: function () { useItem(k); } }; }) };
    } });
  }
  function gpsMenu() {
    var all = gpsList();
    page({ title: 'GPS', build: function () {
      return { text: 'Pick a place to get an arrow at the top of the screen. Taxi teleports you there for a fare.', items: [nav ? { label: 'Clear GPS (' + nav.name + ')', fn: function () { setNav(null); refresh(); } } : null].concat(all.map(function (p) {
        var dist = (function () { var m = me(); return m ? Math.round(Math.hypot(p.x - m.x, p.y - m.y)) : 0; })();
        return { label: p.name, right: dist + ' m', fn: function () { page({ title: p.name, items: [
          { label: 'Set GPS', fn: function () { setNav({ name: p.name, x: p.x, y: p.y }); closeMenu(); } },
          { label: 'Taxi there', right: money(Math.round(20 + dist * 0.08)), fn: function () { if (!R().pay(Math.round(20 + dist * 0.08), 'Taxi')) return; closeMenu(); R().teleport(p.x, p.y, p.z); } }
        ] }); } };
      })) };
    } });
  }
  var extraGps = [];
  function gpsList() {
    var l = [];
    Object.keys(PLACES).forEach(function (k) { l.push(PLACES[k]); });
    SHOPS.forEach(function (s) { l.push(s); });
    extraGps.forEach(function (f) { try { (f() || []).forEach(function (x) { l.push(x); }); } catch (e) { } });
    var m = me(); if (m) l.sort(function (a, b) { return Math.hypot(a.x - m.x, a.y - m.y) - Math.hypot(b.x - m.x, b.y - m.y); });
    return l;
  }

  // ------------------------------------------------------------------ main RP menu (F6)
  var menuItems = [];
  function addMenu(label, fn, order) { menuItems.push({ label: label, fn: fn, order: order || 50 }); menuItems.sort(function (a, b) { return a.order - b.order; }); }
  function mainMenu() {
    if (!started()) return toast('Start the game first', 'err');
    if (panel) return closeMenu();
    page({ title: 'Roleplay (F6)', build: function () {
      var d = D(), w = 0; try { w = A().wanted(); } catch (e) { }
      return { text: (d.name || 'Unregistered citizen') + ' · Lv ' + d.level + ' · ' + d.respect + '/' + respectNeeded(d.level) + ' respect\nCash ' + money(cash()) + ' · Bank ' + money(R().profile.bank) + (w ? ' · ★' + w : '') + '\nNext payday in ' + Math.ceil((PAY_INTERVAL - d.paySec) / 60) + ' min',
        items: [
          { label: 'My character / ID card', fn: cityHallInfo },
          { label: 'Inventory', right: Object.keys(d.inv).reduce(function (s, k) { return s + (d.inv[k] > 0 ? d.inv[k] : 0); }, 0), fn: inventoryMenu },
          { label: 'GPS · places', fn: gpsMenu },
          { label: 'Licences', fn: licMenu },
          { label: 'Bank (phone banking)', fn: function () { bankMenu(true); } }
        ].concat(menuItems.map(function (m) { return { label: m.label, fn: m.fn }; })).concat([
          { label: 'HUD: ' + (d.hud ? 'on' : 'off'), fn: function () { d.hud = !d.hud; save(); hudKey = ''; tickHud(); refresh(); } },
          { label: 'Help', fn: function () { page({ title: 'Help', text: 'F6  this menu\n\\  (Backslash) use the marker you are standing in\nJ  sleep at home\nF7  FPS counter\nP  phone\n\nNeeds drop over time; at zero you lose health. Paydays come every 20 minutes of play: job salary, rent and house upkeep, savings interest, 8% tax and +1 respect. Respect levels you up and unlocks licences, jobs and houses.\n\nTerminal (F8): rp, bank, needs, eat <item>, gps <place>, job, house, clothes, boost, fps' }); } }
        ]) };
    } });
  }
  function cityHallInfo() {
    var d = D();
    page({ title: 'ID card', build: function () {
      return { text: 'Name: ' + (d.name || '(register at City Hall)') + '\nAge: ' + d.age + ' · ' + d.gender + '\nID: ' + d.idno + '\nLevel ' + d.level + ' · respect ' + d.respect + '/' + respectNeeded(d.level) + '\nPlayed: ' + Math.round(d.playSec / 3600 * 10) / 10 + ' h · paydays ' + d.paydays + '\nJob: ' + (d.job || 'none') + '\nLicences: ' + (Object.keys(d.lic).map(function (k) { return LIC[k] ? LIC[k].name : k; }).join(', ') || 'none') + '\nHomes: ' + ((R().profile.homes || []).length || 1),
        items: [{ label: 'Go to City Hall (GPS)', fn: function () { setNav(PLACES.cityhall); closeMenu(); } }] };
    } });
  }

  // ------------------------------------------------------------------ register world points
  function registerAll() {
    ['cityhall', 'cityhallsf', 'cityhalllv'].forEach(function (k) { var p = PLACES[k]; point({ id: k, x: p.x, y: p.y, z: p.z, color: p.color, label: p.name, use: cityHallMenu }); });
    ['dmv', 'dmvls'].forEach(function (k) { var p = PLACES[k]; point({ id: k, x: p.x, y: p.y, z: p.z, color: p.color, label: p.name + ' (licences)', use: licMenu }); });
    ['bankls', 'banksf', 'banklv'].forEach(function (k) { var p = PLACES[k]; point({ id: k, x: p.x, y: p.y, z: p.z, color: p.color, label: p.name, use: function () { bankMenu(false); } }); });
    ['hospls', 'hospls2', 'hospsf', 'hosplv'].forEach(function (k) { var p = PLACES[k]; point({ id: k, x: p.x, y: p.y, z: p.z, color: p.color, label: p.name, use: function () { hospitalMenu(p); } }); });
    ['gymls', 'gymsf', 'gymlv'].forEach(function (k) { var p = PLACES[k]; point({ id: k, x: p.x, y: p.y, z: p.z, color: p.color, label: p.name, use: function () { gymMenu(p); } }); });
    ['ammu1', 'ammu2', 'ammusf'].forEach(function (k) { var p = PLACES[k]; point({ id: k, x: p.x, y: p.y, z: p.z, color: p.color, label: p.name, use: function () { ammuMenu(p); } }); });
    SHOPS.forEach(function (s) { point({ id: s.id, x: s.x, y: s.y, z: s.z, color: s.type === 'store' ? '#9aa3a8' : '#e0a630', label: s.name, use: function () { shopMenu(s); } }); });
    ATMS.forEach(function (a, i) { point({ id: 'atm' + i, x: a[0], y: a[1], z: a[2], r: 2, tall: 1.4, color: '#2f9e5b', label: 'ATM', use: function () { bankMenu(true); } }); });
  }
  registerAll();

  // Driving without a licence: a one-time-per-session reminder.
  var warnedLic = false;
  setInterval(function () { if (!started() || warnedLic) return; if (inCar() && !hasLic('driver')) { warnedLic = true; toast('Roleplay: you have no driving licence. Take the test at City Hall / DMV (F6 › Licences).', 'warn', 6000); } }, 3000);

  // ------------------------------------------------------------------ keys
  window.addEventListener('keydown', function (e) {
    if (typing(e) || e.repeat) return;
    if (e.code === 'F6') { e.preventDefault(); if (otherUi()) return; mainMenu(); }
    else if (e.code === 'Backslash' || e.code === 'IntlBackslash') { if (panel || otherUi() || !started()) return; if (useNear()) e.preventDefault(); }
  }, true);

  // ------------------------------------------------------------------ terminal
  (function term(n) {
    var TT = window.RRTerminal; if (!TT || !TT.cmd) { if (n < 60) setTimeout(function () { term(n + 1); }, 1000); return; }
    TT.cmd('rp', 'rp [menu|status|payday|name First_Last|level n]', 'Roleplay menu and status', function (a) {
      var d = D(), c = (a[0] || 'status').toLowerCase();
      if (c === 'menu') { mainMenu(); return 'Opened'; }
      if (c === 'payday') { payday(); d.paySec = 0; return 'Payday given'; }
      if (c === 'name' && a[1]) { d.name = a[1]; save(); return 'Name set: ' + d.name; }
      if (c === 'level' && a[1]) { d.level = Math.max(1, +a[1] | 0); save(); return 'Level ' + d.level; }
      return (d.name || 'Unregistered') + ' · Lv ' + d.level + ' · respect ' + d.respect + '/' + respectNeeded(d.level) + ' · job ' + (d.job || 'none') + ' · licences ' + (Object.keys(d.lic).join(', ') || 'none') + ' · next payday ' + Math.ceil((PAY_INTERVAL - d.paySec) / 60) + ' min';
    });
    TT.cmd('bank', 'bank [deposit n|withdraw n]', 'Bank account', function (a) {
      var p = R().profile, n = Math.floor(+a[1]);
      if (a[0] === 'deposit' && n > 0 && n <= cash()) { cash(cash() - n); p.bank += n; save(); }
      else if (a[0] === 'withdraw' && n > 0 && n <= p.bank) { p.bank -= n; cash(cash() + n); save(); }
      return 'Bank ' + money(p.bank) + ' · savings ' + money(D().savings) + ' · cash ' + money(cash());
    });
    TT.cmd('needs', 'needs [fill]', 'Hunger / thirst / energy', function (a) { var n = D().needs; if (a[0] === 'fill') { n.food = n.drink = n.energy = 100; save(); } return 'Food ' + Math.round(n.food) + ' · drink ' + Math.round(n.drink) + ' · energy ' + Math.round(n.energy); });
    TT.cmd('eat', 'eat <item>', 'Use an inventory item', function (a) { useItem((a[0] || '').toLowerCase()); return 'Inventory: ' + JSON.stringify(D().inv); });
    TT.cmd('gps', 'gps <place|off>', 'Set the RP GPS', function (a) { if (a[0] === 'off') { setNav(null); return 'GPS off'; } var q = a.join(' ').toLowerCase(), p = gpsList().find(function (x) { return x.name.toLowerCase().indexOf(q) >= 0; }); if (!p) return 'No place matches'; setNav({ name: p.name, x: p.x, y: p.y }); return 'GPS: ' + p.name; });
  })(0);

  window.RRRP = {
    version: '1.1', data: D, save: save, page: page, replace: replace, back: back, close: closeMenu, refresh: refresh, ask: ask, confirm: confirmBox,
    point: point, removePoint: removePoint, points: function () { return points; }, refreshPoint: refreshPoint, area: curArea, groundFor: markerBaseY, setNav: setNav, nav: function () { return nav; }, onPayday: onPayday, addMenu: addMenu, addGps: function (f) { extraGps.push(f); },
    menu: mainMenu, hasLic: hasLic, revokeLic: revokeLic, bac: bac, drinkAlcohol: drink, lic: LIC, items: ITEMS, addItem: function (id, n) { var d = D(); d.inv[id] = (d.inv[id] || 0) + (n || 1); save(); }, useItem: useItem,
    places: PLACES, shops: SHOPS, me: me, inCar: inCar, started: started, payday: payday, addNeed: addNeed, toast: toast, money: money,
    shopMenu: shopMenu, bankMenu: bankMenu, gymMenu: gymMenu, hospitalMenu: hospitalMenu, workout: workout, buyItem: buyItem, eatHere: eatHere, cash: cash, menuTypes: MENU,
    markerScale: mscale, setMarkerScale: setMarkerScale, useNear: useNear, near: function () { return nearPt; }
  };
})();
