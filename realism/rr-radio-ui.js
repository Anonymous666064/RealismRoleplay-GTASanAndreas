/* Realism Roleplay: GTA 6-style radio UI (v35).
 *  - Now-playing card on the right edge (station badge, station, track, live equaliser) that slides in
 *    when you tune or get in a car, then fades out after a few seconds. Replaces the big centred banner.
 *  - Station wheel: hold ; (Semicolon) in a car to open it. Move the mouse / arrow keys to pick,
 *    release to tune. Click a station or press Enter to tune, Esc to close. "Radio Off" is a slot too.
 *    On touch screens tap the now-playing card (or the small radio button) to open the wheel.
 *  - N / Shift+N still step stations; the card follows.
 * Terminal: radioui [on|off|show|open|key <Code>]
 */
(function () {
  'use strict';
  if (window.RRRadioUI) return;
  var KEY = 'rr_radioui_v1';
  var DEF = { on: true, key: 'Semicolon' };
  function load() {
    var c = { on: DEF.on, key: DEF.key };
    try { var s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s && typeof s === 'object') { if ('on' in s) c.on = s.on !== false; if (typeof s.key === 'string' && /^[A-Za-z0-9]+$/.test(s.key)) c.key = s.key; } } catch (e) { }
    return c;
  }
  var C = load();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(C)); } catch (e) { } }
  function R() { return window.RRRadio || null; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  var HUES = [0, 28, 48, 90, 140, 175, 200, 220, 255, 280, 305, 330];
  function hue(i) { return HUES[(i * 5) % HUES.length]; }
  function initials(name) {
    var w = String(name || '').replace(/[^A-Za-z0-9 ]/g, ' ').split(/\s+/).filter(function (x) { return x && !/^(the|fm|radio|los|santos)$/i.test(x); });
    if (!w.length) w = String(name || '?').split(/\s+/);
    return (w.length > 1 ? w[0][0] + w[1][0] : w[0].slice(0, 2)).toUpperCase();
  }
  // list of slots: every station + Radio Off
  function slots() {
    var r = R(), a = [];
    if (r && r.stations) r.stations.forEach(function (s, i) { a.push({ i: i, name: s[1], tracks: (s[2] || []).length, ini: initials(s[1]), h: hue(i) }); });
    a.push({ i: -1, name: 'Radio Off', tracks: 0, ini: '⏻', h: -1 });
    return a;
  }

  var CSS = [
    'html.rr-radioui #rr-radio{display:none!important}',
    'html.rr-radioui .game-ui .radio-name{display:none!important}',
    '#rr-rui-card{position:fixed;right:12px;bottom:190px;z-index:9450;display:flex;align-items:center;gap:9px;min-width:190px;max-width:260px;padding:7px 11px 7px 7px;border-radius:12px;',
    'background:linear-gradient(135deg,rgba(14,14,20,.82),rgba(30,18,40,.72));border:1px solid rgba(255,255,255,.12);box-shadow:0 8px 24px rgba(0,0,0,.45);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);',
    'color:#f3f0f7;font:600 12px/1.25 "Segoe UI",Roboto,Arial,sans-serif;opacity:0;transform:translateX(30px);transition:opacity .35s,transform .35s;pointer-events:none}',
    '#rr-rui-card.show{opacity:1;transform:none;pointer-events:auto;cursor:pointer}',
    '.rr-rui-b{flex:none;width:34px;height:34px;border-radius:9px;display:flex;align-items:center;justify-content:center;font:800 13px/1 "Segoe UI",Arial,sans-serif;color:#fff;letter-spacing:.5px;',
    'background:linear-gradient(135deg,hsl(var(--h),85%,58%),hsl(calc(var(--h) + 40),80%,38%));box-shadow:inset 0 0 0 1px rgba(255,255,255,.25)}',
    '.rr-rui-b.off{background:#33353b;color:#aaa}',
    '#rr-rui-card .t{flex:1;min-width:0}#rr-rui-card .s{font-weight:800;font-size:12px;letter-spacing:.3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '#rr-rui-card .k{font-weight:500;font-size:11px;opacity:.75;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.rr-rui-eq{display:flex;align-items:flex-end;gap:2px;height:14px;flex:none}.rr-rui-eq i{width:3px;background:#ff5fa2;border-radius:2px;height:30%;animation:rruieq .9s ease-in-out infinite}',
    '.rr-rui-eq i:nth-child(2){animation-delay:.2s;background:#ffb84d}.rr-rui-eq i:nth-child(3){animation-delay:.4s;background:#59d7ff}.rr-rui-eq i:nth-child(4){animation-delay:.1s;background:#b07cff}',
    '.rr-rui-eq.idle i{animation:none;height:20%;opacity:.5}@keyframes rruieq{50%{height:100%}}',
    '#rr-rui-btn{position:fixed;right:12px;bottom:150px;z-index:9450;width:34px;height:34px;border-radius:50%;border:1px solid rgba(255,255,255,.15);background:rgba(14,14,20,.7);color:#fff;font-size:16px;display:none}',
    '@media (pointer:coarse){html.rr-radioui.rr-rui-car #rr-rui-btn{display:block}}',
    '#rr-rui-wheel{position:fixed;inset:0;z-index:9800;display:none;align-items:center;justify-content:center;background:radial-gradient(circle,rgba(10,6,16,.15) 0,rgba(6,4,10,.55) 70%);backdrop-filter:blur(3px);-webkit-backdrop-filter:blur(3px)}',
    '#rr-rui-wheel.open{display:flex;animation:rruiin .18s ease-out}@keyframes rruiin{from{opacity:0;transform:scale(.94)}}',
    '#rr-rui-ring{position:relative;width:min(78vmin,560px);height:min(78vmin,560px)}',
    '#rr-rui-ring .sl{position:absolute;left:50%;top:50%;width:13%;height:13%;margin:-6.5% 0 0 -6.5%;border-radius:50%;display:flex;align-items:center;justify-content:center;cursor:pointer;transition:transform .12s,box-shadow .12s,opacity .12s;opacity:.72}',
    '#rr-rui-ring .sl .rr-rui-b{width:100%;height:100%;border-radius:50%;font-size:clamp(10px,2.2vmin,15px)}',
    '#rr-rui-ring .sl.cur{opacity:1}#rr-rui-ring .sl.cur .rr-rui-b{box-shadow:inset 0 0 0 2px rgba(255,255,255,.65)}',
    '#rr-rui-ring .sl.sel{opacity:1;z-index:2}#rr-rui-ring .sl .rr-rui-b{transition:transform .12s}#rr-rui-ring .sl.sel .rr-rui-b{transform:scale(1.28)}#rr-rui-ring .sl.sel .rr-rui-b{box-shadow:0 0 0 3px #fff,0 0 22px hsla(var(--h),90%,60%,.8)}',
    '#rr-rui-mid{position:absolute;left:50%;top:50%;width:46%;transform:translate(-50%,-50%);text-align:center;color:#fff;font-family:"Segoe UI",Roboto,Arial,sans-serif;pointer-events:none;text-shadow:0 2px 6px #000}',
    '#rr-rui-mid .n{font:800 clamp(15px,3.4vmin,26px)/1.15 "Segoe UI",Arial,sans-serif;letter-spacing:.5px}',
    '#rr-rui-mid .tr{margin-top:6px;font:500 clamp(11px,1.9vmin,14px)/1.3 "Segoe UI",Arial,sans-serif;opacity:.85}',
    '#rr-rui-mid .hint{margin-top:12px;font:600 10px/1.3 "Segoe UI",Arial,sans-serif;letter-spacing:1.2px;opacity:.55;text-transform:uppercase}',
    '#rr-rui-mid .vol{margin:10px auto 0;width:60%;height:4px;border-radius:4px;background:rgba(255,255,255,.18);overflow:hidden}#rr-rui-mid .vol i{display:block;height:100%;background:linear-gradient(90deg,#ff5fa2,#ffb84d)}'
  ].join('\n');

  var card, wheel, ring, mid, btn, cardT = 0, isOpen = false, sel = 0, startIdx = 0, held = false, vx = 0, vy = 0, lastKey = '', lastCar = false, started = false;
  function d() { return window.document; }
  function mkCard() {
    if (card) return card;
    card = d().createElement('div'); card.id = 'rr-rui-card';
    card.addEventListener('click', function () { open(); });
    d().body.appendChild(card);
    btn = d().createElement('button'); btn.id = 'rr-rui-btn'; btn.textContent = '📻'; btn.title = 'Radio';
    btn.addEventListener('click', function (e) { e.preventDefault(); isOpen ? close(true) : open(); });
    d().body.appendChild(btn);
    return card;
  }
  function cur() { var r = R(); if (!r) return { idx: -1, station: 'Radio Off', track: '', playing: false }; var n = r.now ? r.now() : {}; return { idx: typeof r.index === 'number' ? r.index : 0, station: n.station || '', track: n.track || '', playing: !!n.playing }; }
  function badge(s) { return s.i < 0 ? '<div class="rr-rui-b off">⏻</div>' : '<div class="rr-rui-b" style="--h:' + s.h + '">' + esc(s.ini) + '</div>'; }
  function show(ms) {
    if (!C.on || !started) return;
    var c = cur(), s = { i: c.idx, ini: initials(c.station), h: hue(Math.max(0, c.idx)) };
    mkCard().innerHTML = badge(s) + '<div class="t"><div class="s">' + esc(c.idx < 0 ? 'Radio Off' : c.station) + '</div><div class="k">' + esc(c.idx < 0 ? 'Hold ; to pick a station' : (c.track || 'Tuning…')) + '</div></div>' +
      (c.idx < 0 ? '' : '<div class="rr-rui-eq' + (c.playing ? '' : ' idle') + '"><i></i><i></i><i></i><i></i></div>');
    card.classList.add('show');
    clearTimeout(cardT); cardT = setTimeout(function () { if (card) card.classList.remove('show'); }, ms || 4000);
  }
  function mkWheel() {
    if (wheel) return;
    wheel = d().createElement('div'); wheel.id = 'rr-rui-wheel';
    ring = d().createElement('div'); ring.id = 'rr-rui-ring';
    mid = d().createElement('div'); mid.id = 'rr-rui-mid';
    wheel.appendChild(ring); ring.appendChild(mid);
    wheel.addEventListener('click', function (e) { if (e.target === wheel) close(false); });
    wheel.addEventListener('mousemove', function (e) {
      if (!isOpen) return;
      if (d().pointerLockElement) { vx += e.movementX || 0; vy += e.movementY || 0; var m = Math.hypot(vx, vy); if (m > 120) { vx = vx / m * 120; vy = vy / m * 120; } if (m > 25) pickAngle(Math.atan2(vy, vx)); return; }
      var r = ring.getBoundingClientRect(), dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      if (Math.hypot(dx, dy) > r.width * 0.16) pickAngle(Math.atan2(dy, dx));
    });
    d().body.appendChild(wheel);
  }
  function build() {
    var a = slots(), n = a.length, h = '';
    a.forEach(function (s, k) {
      var ang = -Math.PI / 2 + k * 2 * Math.PI / n, x = Math.cos(ang) * 43, y = Math.sin(ang) * 43;
      h += '<div class="sl" data-k="' + k + '" style="--h:' + s.h + ';transform:translate(' + (x / 13 * 100).toFixed(1) + '%,' + (y / 13 * 100).toFixed(1) + '%)">' + badge(s) + '</div>';
    });
    ring.innerHTML = h; ring.appendChild(mid);
    var els = ring.querySelectorAll('.sl');
    for (var j = 0; j < els.length; j++) (function (e) {
      e.addEventListener('mouseenter', function () { select(+e.getAttribute('data-k')); });
      e.addEventListener('click', function (ev) { ev.stopPropagation(); select(+e.getAttribute('data-k')); close(true); });
    })(els[j]);
  }
  function pickAngle(t) { var n = slots().length; var k = Math.round(((t + Math.PI / 2) / (2 * Math.PI)) * n); select(((k % n) + n) % n); }
  function select(k) {
    var a = slots(); if (!a.length) return; sel = ((k % a.length) + a.length) % a.length;
    var els = ring ? ring.querySelectorAll('.sl') : [], ci = cur().idx;
    for (var j = 0; j < els.length; j++) {
      var kk = +els[j].getAttribute('data-k');
      els[j].classList.toggle('sel', kk === sel); els[j].classList.toggle('cur', a[kk].i === ci);
    }
    var s = a[sel], c = cur(), r = R(), vol = r && r.volume ? r.volume() : 0.5;
    if (mid) mid.innerHTML = '<div class="n">' + esc(s.name) + '</div><div class="tr">' + esc(s.i < 0 ? 'Turn the radio off' : (s.i === c.idx ? (c.track || 'Now playing') : s.tracks + ' tracks')) + '</div>' +
      '<div class="vol"><i style="width:' + Math.round(vol * 100) + '%"></i></div><div class="hint">Release to tune · ←/→ pick · ↑/↓ volume · Esc cancel</div>';
  }
  function slotOf(idx) { var a = slots(); for (var k = 0; k < a.length; k++) if (a[k].i === idx) return k; return 0; }
  function open() {
    if (!C.on || !started || !R()) return false;
    mkWheel(); build(); isOpen = true; vx = vy = 0;
    startIdx = cur().idx; select(slotOf(startIdx));
    wheel.classList.add('open'); return true;
  }
  function close(apply) {
    if (!isOpen) return; isOpen = false; held = false;
    if (wheel) wheel.classList.remove('open');
    var s = slots()[sel], r = R();
    if (apply && r && s && s.i !== startIdx) { if (s.i < 0) { if (r.off) r.off(); } else r.set(s.i); }
    show(3500);
  }
  function typing(e) { var t = e.target; return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable); }
  function onDown(e) {
    if (!C.on || typing(e)) return;
    if (e.code === C.key) {
      e.preventDefault(); e.stopPropagation();
      if (e.repeat) return;
      if (isOpen) { close(true); return; }
      if (open()) held = true; return;
    }
    if (!isOpen) return;
    var r = R();
    if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') { select(sel + (e.code === 'ArrowRight' ? 1 : -1)); e.preventDefault(); e.stopPropagation(); }
    else if (e.code === 'ArrowUp' || e.code === 'ArrowDown') { if (r && r.volume) r.volume(r.volume() + (e.code === 'ArrowUp' ? .05 : -.05)); select(sel); e.preventDefault(); e.stopPropagation(); }
    else if (e.code === 'Enter') { close(true); e.preventDefault(); e.stopPropagation(); }
    else if (e.code === 'Escape') { close(false); e.preventDefault(); e.stopPropagation(); }
  }
  function onUp(e) { if (e.code === C.key && isOpen && held) { e.preventDefault(); close(true); } }
  // follow station / car changes from anywhere (N key, terminal, phone app)
  function poll() {
    var r = R(); if (!r || !C.on) return;
    var car = !!r.inCar, c = cur(), k = c.idx + '|' + c.station + '|' + c.track;
    var h = d().documentElement.classList; if (h) h.toggle('rr-rui-car', car);
    if (car && (k !== lastKey || !lastCar)) show();
    if (!car && isOpen) close(false);
    lastKey = k; lastCar = car;
  }
  function apply() { var h = d().documentElement.classList; if (h) { if (C.on) h.add('rr-radioui'); else h.remove('rr-radioui'); } if (!C.on) { if (card) card.classList.remove('show'); close(false); } }
  function start() {
    started = true;
    var st = d().createElement('style'); st.id = 'rr-radioui-css'; st.textContent = CSS; d().head.appendChild(st);
    apply();
    window.addEventListener('keydown', onDown, true); window.addEventListener('keyup', onUp, true);
    setInterval(function () { try { poll(); } catch (e) { } }, 300);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();

  window.RRRadioUI = {
    version: '1.0', cfg: function () { return { on: C.on, key: C.key }; },
    set: function (k, v) { if (k === 'on') C.on = !!v; else if (k === 'key' && typeof v === 'string' && /^[A-Za-z0-9]+$/.test(v)) C.key = v; else return false; save(); if (started) apply(); return true; },
    show: show, open: open, close: close, get isOpen() { return isOpen; }, initials: initials, slots: slots
  };

  var TERM = [['radioui', 'rui'], 'radioui [on|off|show|open|key <Code>]', 'GTA 6-style radio wheel and now-playing card (hold ; in a car)', function (a) {
    var T = window.RRTerminal, x = String(a[0] || '').toLowerCase(), out;
    if (x === 'on' || x === 'off') { window.RRRadioUI.set('on', x === 'on'); out = 'Radio UI ' + x; }
    else if (x === 'show') { show(); out = 'Showing now playing'; }
    else if (x === 'open') { out = open() ? 'Radio wheel open' : 'Radio wheel unavailable'; }
    else if (x === 'key') { out = window.RRRadioUI.set('key', String(a[1] || '')) ? 'Radio wheel key: ' + C.key : 'Use a key code like Semicolon, Quote, KeyJ'; }
    else out = 'Radio UI ' + (C.on ? 'on' : 'off') + ' · hold ' + C.key + ' in a car to open the station wheel';
    if (T && T.print) T.print(out); return out;
  }];
  if (window.RRTerminal && window.RRTerminal.cmd) window.RRTerminal.cmd.apply(null, TERM);
  else (window.__RR_TERM_QUEUE = window.__RR_TERM_QUEUE || []).push(TERM);
})();
