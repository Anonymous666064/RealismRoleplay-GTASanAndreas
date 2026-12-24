/* rr-ui-theme.js — v34 "modern" UI theme for Realism Roleplay SA.
 *
 * One shared look (dark rounded cards, white type, colour-coded accents) for every
 * RR panel, plus three new widgets modelled on the reference HUD packs:
 *   - #rr-status  : circular player status rings (health, armour, food, drink, energy,
 *                   breath while underwater). Reads the engine's health/armour/breath
 *                   bars (aria-valuenow) and the RP needs, so nothing in game.js changes.
 *   - .rr34g      : "Modern Pro" round speedometer drawn inside the vehicle dash
 *                   (#rr-dash); speed arc, RPM ticks, yellow fuel arc, gear bubble.
 *   - #rr-radial  : radial quick menu (hold/tap X): Interact, Inventory, Phone,
 *                   RP menu, HUD on/off.
 * Settings persist in localStorage 'rr_ui_theme_v1'. Terminal: ui [on|off|status on|off|
 * gauge on|off|radial on|off|style ring|percent|bar|reset].
 */
(function () {
  'use strict';
  if (window.RRUiTheme) return;
  var KEY = 'rr_ui_theme_v1';
  var DEF = { on: true, status: true, gauge: true, radial: true, style: 'ring' };
  var C = load();
  function load() {
    var o = {}; try { o = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { o = {}; }
    var r = {}; for (var k in DEF) r[k] = (o[k] == null ? DEF[k] : o[k]);
    if (['ring', 'percent', 'bar'].indexOf(r.style) < 0) r.style = 'ring';
    return r;
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(C)); } catch (e) {} }

  var COL = { health: '#ef4b55', armour: '#22b8a0', food: '#f5a524', drink: '#4f8cf7', energy: '#c04ce0', breath: '#b9bec7', accent: '#f5b82e' };
  var ICON = {
    health: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
    armour: '<path d="M12 3l7 3v5c0 4.4-3 8-7 10-4-2-7-5.6-7-10V6z"/>',
    food: '<path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M16 3c-2 1-3 4-3 7h3v11"/>',
    drink: '<path d="M9 3h6M10 3v3l-2 3v11h8V9l-2-3V3M8 13h8"/>',
    energy: '<path d="M13 3L6 13h5l-1 8 7-10h-5z"/>',
    breath: '<path d="M12 4v8M12 12c-2 0-6 1-6 6 0 1.5 1 2 2 2 2 0 4-2 4-5M12 12c2 0 6 1 6 6 0 1.5-1 2-2 2-2 0-4-2-4-5"/>'
  };
  function svgIcon(k) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + ICON[k] + '</svg>'; }

  var CSS = [
    ':root{--rr-bg:rgba(22,23,26,.92);--rr-bg2:rgba(34,36,40,.95);--rr-line:rgba(255,255,255,.08);--rr-fg:#fff;--rr-mut:rgba(255,255,255,.6);--rr-acc:' + COL.accent + ';--rr-rad:14px;--rr-font:"Plus Jakarta Sans","Segoe UI",system-ui,sans-serif}',
    // shared panels
    'html.rr-ui34 #rr-rp{background:var(--rr-bg)!important;border:1px solid var(--rr-line)!important;border-radius:var(--rr-rad)!important;box-shadow:0 12px 40px rgba(0,0,0,.55)!important;font-family:var(--rr-font)!important;backdrop-filter:blur(8px)}',
    'html.rr-ui34 #rr-rp .hd{border-bottom:1px solid var(--rr-line)!important;font-weight:800!important;letter-spacing:.2px}',
    'html.rr-ui34 #rr-rp .it{border-radius:10px!important;margin:3px 0!important;background:rgba(255,255,255,.035)!important;transition:background .12s}',
    'html.rr-ui34 #rr-rp .it:hover,html.rr-ui34 #rr-rp .it.sel,html.rr-ui34 #rr-rp .it.on{background:rgba(255,255,255,.12)!important;box-shadow:inset 3px 0 0 var(--rr-acc)}',
    'html.rr-ui34 #rr-rpprompt{background:var(--rr-bg)!important;border:1px solid var(--rr-line)!important;border-left:0!important;border-radius:999px!important;padding:8px 16px!important;font-family:var(--rr-font)!important;font-weight:600;box-shadow:0 6px 20px rgba(0,0,0,.45)}',
    'html.rr-ui34 #rr-rpprompt kbd,html.rr-ui34 #rr-rpprompt b{background:var(--rr-acc);color:#111;border-radius:6px;padding:1px 6px;font-weight:800}',
    'html.rr-ui34 #rr-toasts>*{background:var(--rr-bg)!important;border:1px solid var(--rr-line)!important;border-radius:12px!important;font-family:var(--rr-font)!important;box-shadow:0 8px 24px rgba(0,0,0,.45)!important}',
    'html.rr-ui34 .rr-btn{border-radius:10px!important;font-family:var(--rr-font)!important;font-weight:700!important}',
    'html.rr-ui34 #rr-slots,html.rr-ui34 #rr-phone,html.rr-ui34 #rr-pause .rr-pp,html.rr-ui34 #rr-panel-shim,html.rr-ui34 #rr-jobhud,html.rr-ui34 #rr-term,html.rr-ui34 #rr-terminal{font-family:var(--rr-font)!important}',
    'html.rr-ui34 #rr-slots .sec{background:var(--rr-bg2)!important;border:1px solid var(--rr-line)!important;border-radius:var(--rr-rad)!important}',
    'html.rr-ui34 #rr-slots h3{letter-spacing:.6px;text-transform:uppercase;font-size:12px;color:var(--rr-mut)}',
    'html.rr-ui34 #rr-jobhud{background:var(--rr-bg)!important;border:1px solid var(--rr-line)!important;border-radius:var(--rr-rad)!important}',
    // RP info card (top right) — needs bars move to the status rings
    'html.rr-ui34 #rr-rphud{background:var(--rr-bg);border:1px solid var(--rr-line);border-radius:var(--rr-rad);padding:10px 14px;text-shadow:none;font-family:var(--rr-font);line-height:1.55;box-shadow:0 8px 24px rgba(0,0,0,.4)}',
    'html.rr-ui34 #rr-rphud b{font-weight:800;font-size:13px}',
    'html.rr-ui34.rr-ui34-status #rr-rphud .needs{display:none}',
    'html.rr-ui34 #rr-rphud .bar{height:6px;border-radius:99px}',
    // engine HUD: hide the thin bars when the rings take over (they still update and are read)
    'html.rr-ui34.rr-ui34-status .game-ui .bars{position:absolute!important;opacity:0!important;pointer-events:none!important;height:0!important;overflow:hidden!important}',
    'html.rr-ui34 .game-ui .health-bar,html.rr-ui34 .game-ui .armour-bar,html.rr-ui34 .game-ui .breath-bar{border-radius:99px!important;overflow:hidden}',
    'html.rr-ui34 .game-ui .health-bar i{background:' + COL.health + '!important}',
    'html.rr-ui34 .game-ui .armour-bar i{background:' + COL.armour + '!important}',
    'html.rr-ui34 .game-ui .breath-bar i{background:' + COL.breath + '!important}',
    'html.rr-ui34 .game-ui .cash{font-family:var(--rr-font)!important;font-weight:800!important;color:#7ee08f!important}',
    'html.rr-ui34 .game-ui .game-time{font-family:var(--rr-font)!important;font-weight:700!important}',
    // status rings
    '#rr-status{position:fixed;left:12px;top:50%;transform:translateY(-50%);z-index:905;display:none;flex-direction:column;gap:7px;pointer-events:none;font-family:var(--rr-font)}',
    'html.rr-ui34.rr-ui34-status #rr-status.live{display:flex}',
    '#rr-status .st{position:relative;width:34px;height:34px;border-radius:50%;background:rgba(18,19,22,.85);box-shadow:0 3px 10px rgba(0,0,0,.4)}',
    '#rr-status .st svg.rg{position:absolute;inset:0;width:34px;height:34px;transform:rotate(-90deg)}',
    '#rr-status .st svg.rg circle{fill:none;stroke-width:3.4;stroke-linecap:round;transition:stroke-dashoffset .35s}',
    '#rr-status .st .ic{position:absolute;inset:8px;color:var(--c)}',
    '#rr-status .st .ic svg{width:18px;height:18px}',
    '#rr-status .st .pc{display:none;position:absolute;inset:0;align-items:center;justify-content:center;font-size:10px;font-weight:800;color:#fff}',
    '#rr-status.percent .st .ic{inset:3px 8px 13px;transform:scale(.7)}#rr-status.percent .st .pc{display:flex;top:13px}',
    '#rr-status .st.low{animation:rr34p 1s infinite}@keyframes rr34p{50%{box-shadow:0 0 0 3px var(--c)}}',
    '#rr-status.bar{flex-direction:column;gap:5px;left:12px}',
    '#rr-status.bar .st{width:120px;height:12px;border-radius:99px;background:rgba(18,19,22,.85);display:flex;align-items:center}',
    '#rr-status.bar .st svg.rg,#rr-status.bar .st .pc{display:none!important}',
    '#rr-status.bar .st .ic{position:static;width:14px;height:14px;margin:0 6px 0 4px;inset:auto}#rr-status.bar .st .ic svg{width:12px;height:12px}',
    '#rr-status.bar .st .ln{flex:1;height:6px;border-radius:99px;margin-right:6px;background:rgba(255,255,255,.08);overflow:hidden}#rr-status.bar .st .ln i{display:block;height:100%;background:var(--c)}',
    '#rr-status:not(.bar) .st .ln{display:none}',
    '#rr-status .st.hid{display:none}',
    '@media (pointer:coarse){#rr-status{left:6px;top:50%;transform:translateY(-50%) scale(.85);transform-origin:left center}}',
    // round speedometer
    'html.rr-ui34.rr-ui34-gauge #rr-dash{width:236px!important;background:radial-gradient(circle at 50% 42%,rgba(30,32,36,.96),rgba(16,17,20,.95))!important;border:1px solid var(--rr-line)!important;border-radius:22px!important;padding:12px 12px 10px!important;font-family:var(--rr-font)!important;box-shadow:0 14px 40px rgba(0,0,0,.55)!important}',
    'html.rr-ui34.rr-ui34-gauge #rr-dash>.top,html.rr-ui34.rr-ui34-gauge #rr-dash>.bar,html.rr-ui34.rr-ui34-gauge #rr-dash>.lbl{display:none!important}',
    '.rr34g{display:none;position:relative;width:210px;height:170px;margin:0 auto}',
    'html.rr-ui34.rr-ui34-gauge .rr34g{display:block}',
    '.rr34g svg{position:absolute;inset:0;width:100%;height:100%}',
    '.rr34g .c{position:absolute;left:0;right:0;top:56px;text-align:center;color:#fff}',
    '.rr34g .c .gr{display:inline-block;min-width:20px;height:20px;line-height:20px;border-radius:50%;background:#fff;color:#111;font-weight:800;font-size:12px}',
    '.rr34g .c .sp{display:block;font-size:40px;font-weight:800;line-height:1.05;letter-spacing:-1px}',
    '.rr34g .c .un{display:block;font-size:10px;font-weight:700;opacity:.65;letter-spacing:1px}',
    '.rr34g .fi{position:absolute;right:6px;top:8px;width:16px;height:16px;color:var(--rr-acc)}',
    '.rr34g .fi.low{color:#ef4b55;animation:rr34b .8s infinite}@keyframes rr34b{50%{opacity:.25}}',
    'html.rr-ui34 #rr-dash .lamps{justify-content:center;gap:4px}',
    'html.rr-ui34 #rr-dash .lp{border-radius:8px!important;background:rgba(255,255,255,.06)!important}',
    'html.rr-ui34 #rr-dash .lp.on{background:var(--rr-acc)!important;color:#111!important}',
    'html.rr-ui34 #rr-dash .lp.low.on,html.rr-ui34 #rr-dash .lp.brk.on{background:#ef4b55!important;color:#fff!important}',
    'html.rr-ui34 #rr-dash .st{text-align:center}',
    // radial menu
    '#rr-radial{position:fixed;inset:0;z-index:9800;display:none;align-items:center;justify-content:center;background:radial-gradient(circle,rgba(0,0,0,.1),rgba(0,0,0,.45));font-family:var(--rr-font)}',
    '#rr-radial.on{display:flex}',
    '#rr-radial svg{width:340px;height:340px;max-width:92vw;max-height:92vw;filter:drop-shadow(0 10px 30px rgba(0,0,0,.6))}',
    '#rr-radial .sg path{fill:rgba(28,29,32,.9);stroke:rgba(255,255,255,.18);stroke-width:2;cursor:pointer;transition:fill .1s}',
    '#rr-radial .sg.hv path{fill:rgba(12,12,14,.97)}',
    '#rr-radial .sg.hv text{fill:var(--rr-acc)}',
    '#rr-radial text{fill:#fff;font-size:10px;font-weight:800;letter-spacing:.8px;text-anchor:middle;pointer-events:none;text-transform:uppercase}',
    '#rr-radial .ctr{fill:rgba(28,29,32,.95);stroke:rgba(255,255,255,.18);stroke-width:2;cursor:pointer}',
    '#rr-radial .ico{fill:none;stroke:#fff;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;pointer-events:none}'
  ].join('\n');

  function injectCss() {
    if (document.getElementById('rr-ui-theme-css')) return;
    var s = document.createElement('style'); s.id = 'rr-ui-theme-css'; s.textContent = CSS;
    (document.head || document.documentElement).appendChild(s);
  }
  function applyClasses() {
    var h = document.documentElement.classList;
    h.toggle('rr-ui34', !!C.on);
    h.toggle('rr-ui34-status', !!(C.on && C.status));
    h.toggle('rr-ui34-gauge', !!(C.on && C.gauge));
    if (statusEl) statusEl.className = (statusEl.classList.contains('live') ? 'live ' : '') + (C.style === 'ring' ? '' : C.style);
  }

  // ------------------------------------------------------------------ status rings
  var ORDER = ['health', 'armour', 'food', 'drink', 'energy', 'breath'];
  var CIRC = 2 * Math.PI * 17;
  var statusEl = null, cells = {};
  function buildStatus() {
    if (statusEl) return statusEl;
    statusEl = document.createElement('div'); statusEl.id = 'rr-status';
    ORDER.forEach(function (k) {
      var d = document.createElement('div'); d.className = 'st st-' + k; d.style.setProperty('--c', COL[k]);
      d.innerHTML = '<svg class="rg" viewBox="0 0 42 42"><circle cx="21" cy="21" r="17" stroke="rgba(255,255,255,.1)"/>' +
        '<circle class="v" cx="21" cy="21" r="17" stroke="' + COL[k] + '" stroke-dasharray="' + CIRC.toFixed(2) + '" stroke-dashoffset="0"/></svg>' +
        '<div class="ic">' + svgIcon(k) + '</div><div class="pc">100%</div><div class="ln"><i></i></div>';
      statusEl.appendChild(d);
      cells[k] = { el: d, v: d.querySelector('circle.v'), pc: d.querySelector('.pc'), ln: d.querySelector('.ln i'), last: null };
    });
    document.body.appendChild(statusEl);
    applyClasses();
    return statusEl;
  }
  function barVal(sel) {
    var b = document.querySelector('.game-ui ' + sel) || document.querySelector(sel);
    if (!b) return null;
    var v = parseFloat(b.getAttribute('aria-valuenow'));
    if (isNaN(v)) { var i = b.querySelector('i'); v = i ? parseFloat(i.style.width) : NaN; }
    return { v: isNaN(v) ? null : Math.max(0, Math.min(100, v)), hidden: b.hasAttribute('hidden') };
  }
  function needs() {
    var h = document.getElementById('rr-rphud'), o = {};
    if (h && h.style.display !== 'none') ['food', 'drink', 'energy'].forEach(function (k) { var v = parseFloat(h.getAttribute('data-' + k)); if (!isNaN(v)) o[k] = v; });
    return o;
  }
  function setCell(k, v, show) {
    var c = cells[k]; if (!c) return;
    c.el.classList.toggle('hid', !show || v == null);
    if (!show || v == null) return;
    var r = Math.round(v); if (r === c.last) return; c.last = r;
    c.v.setAttribute('stroke-dashoffset', (CIRC * (1 - r / 100)).toFixed(2));
    c.pc.textContent = r + '%'; c.ln.style.width = r + '%';
    c.el.classList.toggle('low', r <= 20 && k !== 'armour');
  }
  function paused() { var p = document.getElementById('rr-pause'); return !!(p && p.offsetParent !== null && getComputedStyle(p).display !== 'none'); }
  function tickStatus() {
    if (!C.on || !C.status) return;
    buildStatus();
    var hp = barVal('.health-bar');
    var live = !!hp && !paused();
    statusEl.classList.toggle('live', live);
    if (!live) return;
    var ar = barVal('.armour-bar'), br = barVal('.breath-bar'), n = needs();
    setCell('health', hp.v, true);
    setCell('armour', ar ? ar.v : 0, true);
    setCell('food', n.food, n.food != null);
    setCell('drink', n.drink, n.drink != null);
    setCell('energy', n.energy, n.energy != null);
    setCell('breath', br ? br.v : null, !!(br && !br.hidden && br.v < 100));
  }

  // ------------------------------------------------------------------ round speedometer
  var g = null;
  function arc(cx, cy, r, a0, a1) {
    var p0 = [cx + r * Math.cos(a0), cy + r * Math.sin(a0)], p1 = [cx + r * Math.cos(a1), cy + r * Math.sin(a1)];
    var large = (a1 - a0) > Math.PI ? 1 : 0;
    return 'M' + p0[0].toFixed(1) + ' ' + p0[1].toFixed(1) + ' A' + r + ' ' + r + ' 0 ' + large + ' 1 ' + p1[0].toFixed(1) + ' ' + p1[1].toFixed(1);
  }
  var A0 = Math.PI * 0.75, A1 = Math.PI * 2.05; // speed dial sweep (≈234°)
  var F0 = -Math.PI * 0.32, F1 = Math.PI * 0.32; // fuel arc on the right
  function buildGauge(dash) {
    var w = document.createElement('div'); w.className = 'rr34g';
    var ticks = '';
    for (var i = 0; i <= 10; i++) {
      var a = A0 + (A1 - A0) * i / 10, c = Math.cos(a), s = Math.sin(a);
      ticks += '<line x1="' + (105 + 62 * c).toFixed(1) + '" y1="' + (88 + 62 * s).toFixed(1) + '" x2="' + (105 + 70 * c).toFixed(1) + '" y2="' + (88 + 70 * s).toFixed(1) + '" stroke="rgba(255,255,255,.55)" stroke-width="2" stroke-linecap="round"/>';
      ticks += '<text x="' + (105 + 52 * c).toFixed(1) + '" y="' + (91 + 52 * s).toFixed(1) + '" fill="rgba(255,255,255,.7)" font-size="9" font-weight="700" text-anchor="middle">' + i + '</text>';
    }
    w.innerHTML = '<svg viewBox="0 0 210 170">' +
      '<path d="' + arc(105, 88, 80, A0, A1) + '" stroke="rgba(255,255,255,.1)" stroke-width="9" fill="none" stroke-linecap="round"/>' +
      '<path class="spa" d="' + arc(105, 88, 80, A0, A1) + '" stroke="#fff" stroke-width="9" fill="none" stroke-linecap="round" pathLength="100" stroke-dasharray="100" stroke-dashoffset="100"/>' +
      '<path class="rpa" d="' + arc(105, 88, 70, A0, A1) + '" stroke="rgba(255,255,255,.0)" stroke-width="0" fill="none"/>' +
      ticks +
      '<path class="rpn" d="' + arc(105, 88, 66, A0, A1) + '" stroke="' + COL.accent + '" stroke-width="3" fill="none" stroke-linecap="round" pathLength="100" stroke-dasharray="100" stroke-dashoffset="100" opacity=".85"/>' +
      '<path d="' + arc(105, 88, 92, F0, F1) + '" stroke="rgba(255,255,255,.1)" stroke-width="6" fill="none" stroke-linecap="round"/>' +
      '<path class="fua" d="' + arc(105, 88, 92, F0, F1) + '" stroke="' + COL.accent + '" stroke-width="6" fill="none" stroke-linecap="round" pathLength="100" stroke-dasharray="100" stroke-dashoffset="0" style="transform-origin:105px 88px;transform:scaleY(-1)"/>' +
      '</svg><div class="fi"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M3 21h12M14 9h2a2 2 0 0 1 2 2v5a1.5 1.5 0 0 0 3 0V8l-3-3M7 7h4"/></svg></div>' +
      '<div class="c"><span class="gr">N</span><span class="sp">0</span><span class="un">MPH</span></div>';
    dash.insertBefore(w, dash.firstChild);
    g = { w: w, dash: dash, spa: w.querySelector('.spa'), rpn: w.querySelector('.rpn'), fua: w.querySelector('.fua'), fi: w.querySelector('.fi'),
      gr: w.querySelector('.gr'), sp: w.querySelector('.sp'), un: w.querySelector('.un'), k: '' };
    return g;
  }
  function txt(dash, sel) { var e = dash.querySelector(sel); return e ? e.textContent : ''; }
  function pct(dash, sel) { var e = dash.querySelector(sel); return e ? (parseFloat(e.style.width) || 0) : 0; }
  function tickGauge() {
    if (!C.on || !C.gauge) return;
    var dash = document.getElementById('rr-dash');
    if (!dash || dash.style.display === 'none') return;
    if (!g || g.dash !== dash || !dash.contains(g.w)) buildGauge(dash);
    var spd = parseFloat(txt(dash, '.spd')) || 0, unit = txt(dash, '.unit') || 'MPH', gear = txt(dash, '.gear') || 'N';
    var rpm = pct(dash, '.rpm i'), fuel = pct(dash, '.fuel i');
    var max = /km/i.test(unit) ? 260 : 160;
    var k = [Math.round(spd), unit, gear, Math.round(rpm), Math.round(fuel)].join('|');
    if (k === g.k) return; g.k = k;
    g.sp.textContent = Math.round(spd); g.un.textContent = unit.toUpperCase(); g.gr.textContent = gear;
    g.spa.setAttribute('stroke-dashoffset', (100 - Math.min(100, spd / max * 100)).toFixed(1));
    g.rpn.setAttribute('stroke-dashoffset', (100 - Math.min(100, rpm)).toFixed(1));
    g.fua.setAttribute('stroke-dashoffset', (100 - Math.min(100, fuel)).toFixed(1));
    g.fi.classList.toggle('low', fuel < 15);
  }

  // ------------------------------------------------------------------ radial menu
  function call(path) {
    var o = window, parts = path.split('.'), fn = parts.pop();
    for (var i = 0; i < parts.length; i++) { o = o && o[parts[i]]; }
    if (o && typeof o[fn] === 'function') { try { o[fn](); return true; } catch (e) { console.warn('[RRUiTheme] radial', path, e); } }
    return false;
  }
  function toast(m) { try { if (window.RRRP && RRRP.toast) RRRP.toast(m); } catch (e) {} }
  var RITEMS = [
    { id: 'interact', label: 'Interact', ico: 'M12 3l9 16H3zM12 10v4M12 17v.5', run: function () { if (!call('RRRP.useNear')) toast('Nothing to interact with'); } },
    { id: 'inventory', label: 'Inventory', ico: 'M4 8h16v12H4zM9 8V5h6v3M4 13h16', run: function () { call('RRSlots.toggle') || call('RRInventory.toggle') || call('RRInventory.open'); } },
    { id: 'phone', label: 'Phone', ico: 'M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2', run: function () { call('RRPhone.toggle') || call('RRPhone.open'); } },
    { id: 'menu', label: 'RP Menu', ico: 'M4 6h16M4 12h16M4 18h16', run: function () { call('RRRP.menu'); } },
    { id: 'hud', label: 'HUD', ico: 'M3 12s3-6 9-6 9 6 9 6-3 6-9 6-9-6-9-6zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', run: function () { set('status', !C.status); toast('Status HUD ' + (C.status ? 'on' : 'off')); } }
  ];
  var radEl = null, hover = -1, radOpenAt = 0;
  function buildRadial() {
    if (radEl) return radEl;
    radEl = document.createElement('div'); radEl.id = 'rr-radial';
    var n = RITEMS.length, cx = 170, cy = 170, R1 = 58, R2 = 160, gap = 0.03, html = '<svg viewBox="0 0 340 340">';
    RITEMS.forEach(function (it, i) {
      var a0 = -Math.PI / 2 + (i / n) * 2 * Math.PI + gap, a1 = -Math.PI / 2 + ((i + 1) / n) * 2 * Math.PI - gap;
      var p = function (r, a) { return (cx + r * Math.cos(a)).toFixed(1) + ' ' + (cy + r * Math.sin(a)).toFixed(1); };
      var d = 'M' + p(R1, a0) + ' L' + p(R2, a0) + ' A' + R2 + ' ' + R2 + ' 0 0 1 ' + p(R2, a1) + ' L' + p(R1, a1) + ' A' + R1 + ' ' + R1 + ' 0 0 0 ' + p(R1, a0) + 'Z';
      var am = (a0 + a1) / 2, ix = cx + 108 * Math.cos(am), iy = cy + 108 * Math.sin(am);
      html += '<g class="sg" data-i="' + i + '"><path d="' + d + '"/>' +
        '<g transform="translate(' + (ix - 12).toFixed(1) + ' ' + (iy - 20).toFixed(1) + ')"><path class="ico" d="' + it.ico + '"/></g>' +
        '<text x="' + ix.toFixed(1) + '" y="' + (iy + 18).toFixed(1) + '">' + it.label + '</text></g>';
    });
    html += '<circle class="ctr" cx="170" cy="170" r="46"/><path class="ico" d="M182 170h-24M166 162l-8 8 8 8"/></svg>';
    radEl.innerHTML = html;
    radEl.addEventListener('mousemove', function (e) { pick(e.clientX, e.clientY); });
    radEl.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('.sg')) { pick(e.clientX, e.clientY); runHover(); } else closeRadial();
    });
    radEl.addEventListener('touchend', function (e) {
      var t = e.changedTouches && e.changedTouches[0]; if (!t) return; e.preventDefault();
      pick(t.clientX, t.clientY); if (hover >= 0) runHover(); else closeRadial();
    }, { passive: false });
    document.body.appendChild(radEl);
    return radEl;
  }
  function pick(x, y) {
    var svg = radEl.querySelector('svg').getBoundingClientRect();
    var dx = x - (svg.left + svg.width / 2), dy = y - (svg.top + svg.height / 2), r = Math.sqrt(dx * dx + dy * dy) / (svg.width / 340);
    var n = RITEMS.length, i = -1;
    if (r > 50) { var a = Math.atan2(dy, dx) + Math.PI / 2; if (a < 0) a += 2 * Math.PI; i = Math.floor(a / (2 * Math.PI) * n) % n; }
    if (i === hover) return; hover = i;
    radEl.querySelectorAll('.sg').forEach(function (s, j) { s.classList.toggle('hv', j === i); });
  }
  function runHover() { var it = RITEMS[hover]; closeRadial(); if (it) setTimeout(it.run, 0); }
  function openRadial() {
    if (!C.radial) return;
    buildRadial(); hover = -1; radEl.querySelectorAll('.sg').forEach(function (s) { s.classList.remove('hv'); });
    radEl.classList.add('on'); radOpenAt = Date.now();
    try { if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock(); } catch (e) {}
  }
  function closeRadial() { if (radEl) radEl.classList.remove('on'); }
  function radialOpen() { return !!(radEl && radEl.classList.contains('on')); }
  function typing(e) { var t = e.target; return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable); }
  function otherPanelOpen() {
    var ids = ['rr-rp', 'rr-phone', 'rr-pause'];
    for (var i = 0; i < ids.length; i++) { var e = document.getElementById(ids[i]); if (e && e.offsetParent !== null && getComputedStyle(e).display !== 'none') return true; }
    try { if (window.RRSlots && RRSlots.isOpen && RRSlots.isOpen()) return true; } catch (e) {}
    return false;
  }
  window.addEventListener('keydown', function (e) {
    if (!C.on || !C.radial) return;
    if (radialOpen()) {
      if (e.code === 'Escape') { e.preventDefault(); e.stopPropagation(); closeRadial(); }
      var d = parseInt(e.key, 10); if (d >= 1 && d <= RITEMS.length) { e.preventDefault(); hover = d - 1; runHover(); }
      return;
    }
    if (e.code !== 'KeyX' || e.repeat || typing(e) || e.ctrlKey || e.metaKey || e.altKey || otherPanelOpen()) return;
    e.preventDefault(); openRadial();
  }, true);
  window.addEventListener('keyup', function (e) {
    // hold X, point, release = pick. A quick tap leaves it open for clicking.
    if (e.code !== 'KeyX' || !radialOpen()) return;
    if (Date.now() - radOpenAt > 300 && hover >= 0) runHover();
  }, true);

  // ------------------------------------------------------------------ loop, API, terminal
  function tick() { try { tickStatus(); } catch (e) {} try { tickGauge(); } catch (e) {} }
  function set(k, v) {
    if (!(k in DEF)) return false;
    if (k === 'style') { if (['ring', 'percent', 'bar'].indexOf(v) < 0) return false; C.style = v; }
    else C[k] = !!v;
    save(); applyClasses();
    if (k === 'status' && !C.status && statusEl) statusEl.classList.remove('live');
    return true;
  }
  function reset() { C = load.call(null); for (var k in DEF) C[k] = DEF[k]; save(); applyClasses(); }
  function start() {
    injectCss(); applyClasses();
    if (!document.body) return setTimeout(start, 50);
    buildStatus();
    setInterval(tick, 150);
  }
  window.RRUiTheme = { version: '1.0', cfg: function () { return JSON.parse(JSON.stringify(C)); }, set: set, reset: reset,
    openRadial: openRadial, closeRadial: closeRadial, radialItems: RITEMS, colors: COL, defaults: DEF, tick: tick };

  var TERM = [['ui', 'uitheme'], 'ui [on|off|status on|off|gauge on|off|radial on|off|style ring|percent|bar|reset]', 'v34 modern UI theme, status rings, round speedometer, radial menu (X)', function (a) {
    a = a || []; var out = function (s) { try { window.RRTerminal.print(s); } catch (e) {} };
    var w = (a[0] || '').toLowerCase(), v = (a[1] || '').toLowerCase();
    if (w === 'on' || w === 'off') set('on', w === 'on');
    else if (w === 'reset') reset();
    else if (w === 'style') { if (!set('style', v)) return out('style must be ring, percent or bar'); }
    else if (w === 'status' || w === 'gauge' || w === 'radial') set(w, v !== 'off');
    out('UI theme ' + (C.on ? 'on' : 'off') + ' · status ' + (C.status ? C.style : 'off') + ' · gauge ' + (C.gauge ? 'on' : 'off') + ' · radial ' + (C.radial ? 'on (X)' : 'off'));
  }];
  if (window.RRTerminal && window.RRTerminal.cmd) window.RRTerminal.cmd.apply(null, TERM); else (window.__RR_TERM_QUEUE = window.__RR_TERM_QUEUE || []).push(TERM);

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
