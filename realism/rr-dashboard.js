/* RealismRoleplay dashboard + fuel v1.0
 * Vehicle dashboard (speedometer, RPM, gear, fuel gauge, engine/headlights/blinkers/ELS lamps),
 * fuel use (a full tank lasts roughly 45 to 60 minutes of real driving), engine cuts out when the tank is empty,
 * 18 gas stations across San Andreas: drive in, stop, press J to refuel (paid from cash, then bank).
 * Jerry can: buy one at any station (J on foot near the pumps) and press J in an empty car to add 15 L.
 * Terminal: fuel [0-100], units, dash
 */
(function () {
  'use strict';
  if (window.RRFuel) return;
  const R = () => window.RRUI;
  const W = () => window.__WG;
  const A = () => window.__WG_API;
  const toast = (m, k, ms) => { try { R()?.toast?.(m, k || 'ok', ms || 2200); } catch {} };
  const veh = () => { try { return W()?.vehicle || null; } catch { return null; } };
  const bodyOf = v => v?.car?.body || v?.body || null;
  const typing = e => { const t = e.target; return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable); };
  const busy = () => { try { return !!(window.__WG_uiAnyOpen?.() || W()?.menuOpen); } catch { return false; } };
  const isOn = v => !!(v && (v.engineRunning === true || v.engineOn === true) && v.engineRunning !== false);
  const store = { get: (k, d) => { try { const v = localStorage.getItem('rr.dash.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set: (k, v) => { try { localStorage.setItem('rr.dash.' + k, JSON.stringify(v)); } catch {} } };
  const cfg = { mph: store.get('mph', true), show: store.get('show', true), burn: store.get('burn', 1) };

  // ---------------------------------------------------------------- fuel model
  const PRICE = 1.6;          // $ per litre
  const fuel = new WeakMap(); // vehicle -> { cap, l }
  function capOf(v) {
    const m = +(v?.modelId ?? v?.model ?? 0);
    if ([462, 448, 461, 463, 468, 471, 521, 522, 523, 581, 586].includes(m)) return 14; // bikes / scooters
    if ([403, 406, 407, 408, 414, 431, 433, 437, 443, 455, 456, 498, 514, 515, 524, 544, 578].includes(m)) return 160; // trucks, buses
    if (v?.fly || v?.plane || v?.heli) return 300;
    return 60;
  }
  function rec(v) {
    if (!v || (typeof v !== 'object' && typeof v !== 'function')) return null;
    let r = fuel.get(v);
    if (!r) { const cap = capOf(v); r = { cap, l: cap * (0.55 + Math.random() * 0.45) }; fuel.set(v, r); }
    return r;
  }
  function level(v) { const r = rec(v); return r ? r.l / r.cap : 1; }
  function empty(v) { const r = rec(v); return !!r && r.l <= 0.01; }
  function add(v, litres) { const r = rec(v); if (!r) return 0; const put = Math.max(0, Math.min(r.cap - r.l, litres)); r.l += put; return put; }
  function setPct(v, p) { const r = rec(v); if (r) r.l = r.cap * Math.max(0, Math.min(1, p)); }
  function speedOf(v) { try { const b = bodyOf(v); if (!b) return 0; const l = b.linvel(); return Math.hypot(l.x, l.z); } catch { return 0; } }
  // litres per real minute: idle 0.06, cruise ~1 L/min, flat-out ~1.6 L/min (60 L = 40 to 60 min of driving)
  function burnRate(v, spd) {
    let rpm = 0; try { rpm = window.RRVehiclePhysics?.telemetry?.()?.rpm || 0; } catch {}
    const load = Math.min(1, spd / 45);
    let r = 0.06 + 1.1 * Math.pow(load, 1.2);
    if (rpm > 0) r += 0.35 * Math.max(0, Math.min(1, (rpm - 1500) / 6000));
    return r * (rec(v).cap / 60) * cfg.burn;
  }
  let lastT = 0, lowWarned = new WeakSet(), outWarned = new WeakSet();
  function burn(now) {
    const dt = lastT ? Math.min(0.5, (now - lastT) / 1000) : 0; lastT = now;
    const v = veh(); if (!v || !dt) return;
    let paused = false; try { paused = !!A()?.isPaused?.(); } catch {}
    if (paused) return;
    const r = rec(v);
    if (isOn(v)) r.l = Math.max(0, r.l - burnRate(v, speedOf(v)) * dt / 60);
    const p = r.l / r.cap;
    if (p < 0.12 && p > 0 && !lowWarned.has(v)) { lowWarned.add(v); toast('Low fuel. Find a gas station (marked on the dashboard).', 'err', 4000); }
    if (p > 0.2) lowWarned.delete(v);
    if (r.l <= 0.01 && isOn(v)) {
      v.engineRunning = false; try { A()?.engineOn?.(false); } catch {}
      if (!outWarned.has(v)) { outWarned.add(v); toast('Out of fuel. The engine cut out.', 'err', 4000); }
    }
    if (r.l > 0.5) outWarned.delete(v);
  }

  // ---------------------------------------------------------------- gas stations (San Andreas map coordinates)
  const STATIONS = [
    ['Idlewood Xoomer', 1941.6, -1771.3, 13.6], ['Mulholland Intersection', 1004.0, -939.3, 42.2], ['Flint County', -90.5, -1169.4, 2.4],
    ['Dillimore', 655.6, -565.0, 16.3], ['Montgomery', 1381.8, 459.1, 20.3], ['Come-A-Lot', 2202.0, 2475.0, 10.8],
    ['Las Venturas Strip South', 2114.9, 920.0, 10.8], ['Linden Side', 2639.6, 1106.0, 10.8], ['El Quebrados', -1328.5, 2677.2, 50.1],
    ['Tierra Robada', -1471.5, 1863.8, 32.6], ['Juniper Hollow', -2410.8, 976.2, 45.4], ['Easter Basin', -1675.8, 412.3, 7.2],
    ['Doherty', -2029.8, 156.9, 28.8], ['Whetstone', -1606.6, -2714.2, 48.5], ['Angel Pine', -2243.9, -2560.6, 32.0],
    ['Redsands East', 1596.0, 2199.0, 10.8], ['Bone County', 611.5, 1694.4, 7.0], ['Fort Carson', 70.4, 1218.6, 18.8]
  ].map(s => ({ name: s[0], x: s[1], y: s[2], z: s[3] }));
  function me() { try { const p = A()?.position?.(); return p ? { x: p.x, y: -p.z, z: p.y } : null; } catch { return null; } }
  function nearestStation() {
    const p = me(); if (!p) return null; let b = null, bd = 1e12;
    for (const s of STATIONS) { const d = Math.hypot(s.x - p.x, s.y - p.y); if (d < bd) { bd = d; b = s; } }
    return b ? { s: b, d: bd } : null;
  }
  const AT_PUMP = 16;
  let filling = null, jerry = store.get('jerry', 0);
  function startFill() {
    const v = veh(); if (!v) return;
    const n = nearestStation(); if (!n || n.d > AT_PUMP) return false;
    if (speedOf(v) > 0.6) { toast('Stop the vehicle first'); return true; }
    if (isOn(v)) { toast('Turn the engine off first (I)'); return true; }
    const r = rec(v); if (r.l >= r.cap - 0.2) { toast('Tank is already full'); return true; }
    filling = { v, station: n.s, put: 0, t: performance.now() };
    toast('Refuelling at ' + n.s.name + '… (J to stop)', 'ok', 1800); return true;
  }
  function stopFill(why) {
    if (!filling) return; const f = filling; filling = null;
    const cost = Math.max(1, Math.round(f.put * PRICE));
    if (f.put < 0.05) return;
    const ok = R()?.pay ? R().pay(cost, 'Fuel ' + f.put.toFixed(1) + ' L, ' + f.station.name) : true;
    if (!ok) { const r = rec(f.v); r.l = Math.max(0, r.l - f.put); toast('Card declined. Fuel returned to the pump.', 'err'); return; }
    toast((why || 'Done') + ': ' + f.put.toFixed(1) + ' L for $' + cost + '. Tank ' + Math.round(level(f.v) * 100) + '%', 'ok', 3200);
  }
  function fillTick(now) {
    if (!filling) return;
    const v = veh();
    if (v !== filling.v || speedOf(v) > 0.8 || isOn(v)) { stopFill('Stopped'); return; }
    const dt = Math.min(0.2, (now - filling.t) / 1000); filling.t = now;
    const put = add(v, 6 * dt); filling.put += put; // 6 L a second
    const cashLeft = (R()?.cash?.() || 0) + (R()?.profile?.bank || 0);
    if (filling.put * PRICE >= cashLeft) { stopFill('Out of money'); return; }
    if (put <= 0) stopFill('Full tank');
  }
  function onFootAtStation() {
    const n = nearestStation(); if (!n || n.d > AT_PUMP + 6) return false;
    if (jerry >= 3) { toast('You already carry 3 jerry cans'); return true; }
    if (R()?.pay && !R().pay(40, 'Jerry can, ' + n.s.name)) return true;
    jerry++; store.set('jerry', jerry); toast('Bought a jerry can (15 L). You carry ' + jerry + '. Press J in an empty car to use it.', 'ok', 3500); return true;
  }
  function useJerry() {
    const v = veh(); if (!v || jerry <= 0) return false;
    const put = add(v, 15); if (put <= 0) { toast('Tank is full'); return true; }
    jerry--; store.set('jerry', jerry); toast('Poured ' + put.toFixed(1) + ' L from a jerry can. ' + jerry + ' left.', 'ok', 3000); return true;
  }
  function onJ() {
    if (filling) { stopFill('Stopped'); return; }
    const v = veh();
    if (v) { if (startFill()) return; if (level(v) < 0.25 && useJerry()) return; const n = nearestStation(); if (n) toast('Nearest gas station: ' + n.s.name + ', ' + fmtDist(n.d), 'ok', 2600); return; }
    if (onFootAtStation()) return;
  }
  function fmtDist(m) { return cfg.mph ? (m / 1609.34 < 0.2 ? Math.round(m * 1.094) + ' yd' : (m / 1609.34).toFixed(1) + ' mi') : (m < 1000 ? Math.round(m) + ' m' : (m / 1000).toFixed(1) + ' km'); }
  // J is shared with rr-sleep.js: sleep only claims it near a bed, so the dashboard skips when RRSleep says it is at a bed.
  window.addEventListener('keydown', e => {
    if (e.code !== 'KeyJ' || e.repeat || typing(e) || busy()) return;
    if (!veh() && window.RRSleep?.atBed?.()) return;
    if (!W()) return;
    onJ();
  }, true);

  // ---------------------------------------------------------------- dashboard HUD
  const CSS = `
#rr-dash{position:fixed;right:18px;bottom:22px;z-index:9450;width:250px;padding:10px 12px 9px;border-radius:14px;
 background:radial-gradient(120% 140% at 50% 0%,rgba(30,34,42,.92),rgba(6,8,12,.92));border:1px solid rgba(255,255,255,.14);
 box-shadow:0 6px 24px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.06);color:#e8f1ff;font:12px/1.2 "Segoe UI",Roboto,Arial,sans-serif;
 pointer-events:none;user-select:none;display:none}
#rr-dash .top{display:flex;align-items:flex-end;justify-content:space-between}
#rr-dash .spd{font:700 44px/0.95 "Segoe UI",Arial;letter-spacing:-1px;text-shadow:0 0 10px rgba(120,190,255,.35)}
#rr-dash .unit{font-size:11px;opacity:.7;margin-left:3px}
#rr-dash .gear{font:700 26px/1 "Segoe UI",Arial;color:#ffcf4a;min-width:30px;text-align:center;border:1px solid rgba(255,207,74,.35);border-radius:6px;padding:3px 4px}
#rr-dash .bar{height:7px;border-radius:4px;background:rgba(255,255,255,.1);overflow:hidden;margin-top:6px}
#rr-dash .bar i{display:block;height:100%;width:0;border-radius:4px;transition:width .12s linear}
#rr-dash .rpm i{background:linear-gradient(90deg,#3fd38b,#ffd34a 70%,#ff4f4f)}
#rr-dash .fuel i{background:linear-gradient(90deg,#ff5050,#ffb02e 25%,#4fc3ff 45%)}
#rr-dash .lbl{display:flex;justify-content:space-between;margin-top:3px;font-size:10px;opacity:.75;letter-spacing:.04em;text-transform:uppercase}
#rr-dash .lamps{display:flex;gap:5px;margin-top:7px;flex-wrap:wrap}
#rr-dash .lp{font:700 10px/1 Arial;padding:3px 5px;border-radius:4px;background:rgba(255,255,255,.07);color:rgba(255,255,255,.28);letter-spacing:.04em}
#rr-dash .lp.on{color:#fff}
#rr-dash .lp.eng.on{background:#2f9e5b}#rr-dash .lp.hl.on{background:#2f7ed8}#rr-dash .lp.bl.on{background:#e09a1e}
#rr-dash .lp.low.on{background:#d9483b}#rr-dash .lp.els.on{background:linear-gradient(90deg,#d92c2c 50%,#2c5cd9 50%)}
#rr-dash .lp.brk.on{background:#b33}
#rr-dash .st{margin-top:6px;font-size:10.5px;opacity:.8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
@media (pointer:coarse){#rr-dash{right:auto;left:50%;transform:translateX(-50%) scale(.82);transform-origin:bottom center;bottom:6px}}
`;
  let el = null, q = {};
  function build() {
    if (el) return el;
    const s = document.createElement('style'); s.id = 'rr-dash-css'; s.textContent = CSS; document.head.appendChild(s);
    el = document.createElement('div'); el.id = 'rr-dash';
    el.innerHTML = '<div class="top"><div><span class="spd">0</span><span class="unit">MPH</span></div><div class="gear">N</div></div>' +
      '<div class="bar rpm"><i></i></div><div class="lbl"><span>RPM</span><span class="rpmv">0</span></div>' +
      '<div class="bar fuel"><i></i></div><div class="lbl"><span>⛽ Fuel</span><span class="fuelv">0%</span></div>' +
      '<div class="lamps"><span class="lp eng">ENG</span><span class="lp hl">LIGHTS</span><span class="lp bl bll">◀</span><span class="lp bl blr">▶</span><span class="lp low">LOW FUEL</span><span class="lp els">ELS</span><span class="lp brk">DMG</span></div>' +
      '<div class="st"></div>';
    document.body.appendChild(el);
    ['spd', 'unit', 'gear', 'rpmv', 'fuelv', 'st', 'eng', 'hl', 'bll', 'blr', 'low', 'els', 'brk'].forEach(k => q[k] = el.querySelector('.' + k));
    q.rpm = el.querySelector('.rpm i'); q.fuel = el.querySelector('.fuel i');
    return el;
  }
  let lastHud = 0;
  function hud(now) {
    const v = veh();
    if (!v || !cfg.show) { if (el) el.style.display = 'none'; return; }
    if (now - lastHud < 66) return; lastHud = now;
    build(); el.style.display = 'block';
    const spd = speedOf(v), on = isOn(v);
    let t = {}; try { t = window.RRVehiclePhysics?.telemetry?.() || {}; } catch {}
    q.spd.textContent = Math.round(spd * (cfg.mph ? 2.23694 : 3.6));
    q.unit.textContent = cfg.mph ? 'MPH' : 'KM/H';
    const rpm = on ? (t.rpm || (900 + Math.min(1, spd / 50) * 5000)) : 0;
    q.rpm.style.width = Math.min(100, rpm / 80) + '%'; q.rpmv.textContent = Math.round(rpm);
    const g = t.gear; q.gear.textContent = !on ? 'P' : g === -1 || g === 'R' ? 'R' : g ? String(g) : (spd < 0.5 ? 'N' : 'D');
    const p = level(v); q.fuel.style.width = Math.round(p * 100) + '%';
    q.fuelv.textContent = Math.round(p * 100) + '%  ' + rec(v).l.toFixed(0) + '/' + rec(v).cap + ' L' + (jerry ? '  +' + jerry + ' can' : '');
    const blink = Math.floor(now / 400) % 2 === 0, b = v.rrBlinker | 0;
    q.eng.classList.toggle('on', on);
    q.hl.classList.toggle('on', v.rrHeadlights === undefined ? !!v.lightsOn : !!v.rrHeadlights);
    q.bll.classList.toggle('on', blink && (b === 1 || b === 3)); q.blr.classList.toggle('on', blink && (b === 2 || b === 3));
    q.low.classList.toggle('on', p < 0.12 && blink);
    q.els.classList.toggle('on', !!v.siren || !!(window.RRPolice?.elsOn?.()));
    q.brk.classList.toggle('on', (v.health ?? 1000) < 400);
    const n = nearestStation();
    q.st.textContent = filling ? 'Refuelling… ' + filling.put.toFixed(1) + ' L  $' + Math.round(filling.put * PRICE)
      : n && n.d < AT_PUMP ? (on ? 'At the pump: turn the engine off (I), then J to refuel' : 'At the pump: J to refuel ($' + PRICE.toFixed(2) + '/L)')
      : n ? '⛽ ' + n.s.name + ' · ' + fmtDist(n.d) : '';
  }
  // On-foot prompt near pumps
  let pr = null, lastPr = 0;
  function footPrompt(now) {
    if (now - lastPr < 300) return; lastPr = now;
    const n = !veh() && nearestStation(); const show = n && n.d < AT_PUMP + 6;
    if (!pr) { pr = document.createElement('div'); pr.style.cssText = 'position:fixed;left:50%;bottom:120px;transform:translateX(-50%);z-index:9400;background:rgba(0,0,0,.7);color:#fff;padding:7px 14px;border-radius:4px;font:14px Segoe UI,Arial;pointer-events:none;display:none'; document.body.appendChild(pr); }
    pr.style.display = show ? 'block' : 'none';
    if (show) pr.textContent = n.s.name + ' gas station: press J to buy a jerry can ($40)';
  }

  function frame(now) { now = now || performance.now(); try { burn(now); fillTick(now); hud(now); footPrompt(now); } catch (e) { } }
  function hook() { const prev = window.__WG_tick; window.__WG_tick = (a, c) => { prev && prev(a, c); frame(a); }; }
  if (window.__WG) hook(); else window.addEventListener('webgta:ready', hook, { once: true });

  // v34: red ground ring at every fuel station (outside interaction marker).
  function pumpMarkers(n) {
    const rp = window.RRRP;
    if (!rp || !rp.point) { if ((n || 0) < 120) setTimeout(() => pumpMarkers((n || 0) + 1), 1000); return; }
    STATIONS.forEach((st, i) => {
      try {
        rp.point({ id: 'pump_' + i, x: st[1], y: st[2], z: st[3], r: 2.4, kind: 'fuel', color: '#ff3030', label: st[0] + ' fuel pumps', name: st[0] + ' fuel', group: 'Fuel', prio: -1,
          use: () => { try { rp.toast && rp.toast('Pull up next to a pump and press J to refuel'); } catch (e) { } } });
      } catch (e) { }
    });
  }
  setTimeout(pumpMarkers, 1500);

  window.RRFuel = { version: '1.0', empty: v => empty(v || veh()), level: v => level(v || veh()), add, set: (v, p) => (typeof v === 'number' ? setPct(veh(), v > 1 ? v / 100 : v) : setPct(v, p)), stations: STATIONS, nearest: nearestStation, price: PRICE,
    jerry: () => jerry, units: m => { if (m != null) { cfg.mph = !!m; store.set('mph', cfg.mph); } return cfg.mph ? 'mph' : 'km/h'; },
    show: s => { if (s != null) { cfg.show = !!s; store.set('show', cfg.show); } return cfg.show; },
    burnMultiplier: m => { if (m != null) { cfg.burn = Math.max(0, Math.min(5, +m)); store.set('burn', cfg.burn); } return cfg.burn; } };

  const T = window.RRTerminal;
  if (T && T.cmd) {
    T.cmd('fuel', 'fuel [0-100]', 'Show or set the fuel level of your vehicle (%)', a => { const v = veh(); if (!v) return T.print('Get in a vehicle first', 'm'); if (a[0] != null) setPct(v, (+a[0]) / 100); T.print('Fuel ' + Math.round(level(v) * 100) + '% (' + rec(v).l.toFixed(1) + ' / ' + rec(v).cap + ' L)', 'c'); }, true);
    T.cmd('units', 'units [mph|kmh]', 'Dashboard speed units', a => { const x = (a[0] || '').toLowerCase(); window.RRFuel.units(x ? x === 'mph' : !cfg.mph); T.print('Units: ' + window.RRFuel.units(), 'c'); });
    T.cmd('dash', 'dash [on|off]', 'Show or hide the vehicle dashboard', a => { window.RRFuel.show(a[0] ? a[0] === 'on' : !cfg.show); T.print('Dashboard ' + (cfg.show ? 'on' : 'off'), 'c'); });
    T.cmd('gas', 'gas', 'List gas stations, nearest first', () => { const p = me(); STATIONS.map(s => ({ s, d: p ? Math.hypot(s.x - p.x, s.y - p.y) : 0 })).sort((a, b) => a.d - b.d).forEach(o => T.print(o.s.name + '  ' + fmtDist(o.d))); });
    T.cmd('fuelrate', 'fuelrate [0-5]', 'Fuel burn multiplier (1 = default, 0 = never runs out)', a => T.print('Fuel burn x' + window.RRFuel.burnMultiplier(a[0] != null ? +a[0] : null), 'c'));
  }
})();
