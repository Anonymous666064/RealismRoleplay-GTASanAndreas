/* Realism Roleplay · Minecraft-style coordinates HUD (v15, readable panel v16)
 *  F3 cycles: compact line  ->  detailed (F3 debug style)  ->  off.   Terminal: coords [on|off|full|copy]
 *  Coordinates are GAME coordinates, the same ones the marker config uses: X = east, Y = north, Z = height.
 *  Facing letter = compass direction you face (N/NE/E/...). Time = in-game clock.
 */
(function () {
  'use strict';
  if (window.RRCoords) return;
  var KEY = 'rr_coords_mode_v1';
  var mode = 1; // 0 off, 1 compact, 2 detailed
  try { var s = localStorage.getItem(KEY); if (s != null) mode = (+s) % 3; } catch (e) { }
  function A() { return window.__WG_API; }
  function RP() { return window.RRRP; }
  var el = null, frames = 0, fps = 0, lastT = performance.now(), last = 0;

  function css() {
    if (document.getElementById('rr-coords-css')) return;
    var st = document.createElement('style'); st.id = 'rr-coords-css';
    // v16: solid readable panel, always above the game HUD, placed under the RR / Car / Phone buttons (it used to sit behind them).
    // v35: compact corner readout (top-left, under the quick buttons). No clock here any more: the game clock has its own corner.
    st.textContent = '#rr-coords{position:fixed;left:10px;top:40px;z-index:9650;pointer-events:none;' +
      'font:600 11px/1.3 Consolas,\"Courier New\",monospace;color:#e8ecef;text-shadow:0 1px 2px #000;background:rgba(8,10,14,.45);' +
      'border:1px solid rgba(255,255,255,.1);padding:2px 7px;border-radius:6px;white-space:pre;letter-spacing:.3px;max-width:calc(100vw - 20px);overflow:hidden}' +
      '#rr-coords .y{color:#ffd54a}#rr-coords .g{color:#b0bec5}#rr-coords .full{font-size:10.5px;line-height:1.4;margin-top:3px;padding-top:3px;border-top:1px solid rgba(255,255,255,.12);text-align:left}' +
      '@media (max-width:700px){#rr-coords{font-size:10px;padding:2px 6px}#rr-coords .full{font-size:9.5px}}';
    document.head.appendChild(st);
  }
  function ensure() {
    if (el) return el; css();
    el = document.createElement('div'); el.id = 'rr-coords'; document.body.appendChild(el); return el;
  }
  // heading is radians in three space, 0 = +three-z (= game south). Bearing: 0 = north, 90 = east.
  function bearing() { try { var h = A().heading(); return ((180 - h * 180 / Math.PI) % 360 + 360) % 360; } catch (e) { return 0; } }
  var CARD = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  function cardinal(b) { return CARD[Math.round(b / 45) % 8]; }
  function f1(v) { return (Math.round(v * 10) / 10).toFixed(1); }
  function esc(t) { return String(t).replace(/[&<>]/g, function (c) { return c === '&' ? '&amp;' : c === '<' ? '&lt;' : '&gt;'; }); }
  function clock() { try { var m = A().time() | 0; return ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + (m % 60)).slice(-2); } catch (e) { return '--:--'; } }
  function pos() { try { var p = A().position(); return p ? { x: p.x, y: -p.z, z: p.y, tz: p.z } : null; } catch (e) { return null; } }
  function nearest(m, ar) {
    var rp = RP(); if (!rp || !rp.points) return null;
    var best = null, bd = 1e9;
    rp.points().forEach(function (p) { if ((p.area | 0) !== ar || p.hidden) return; var d = Math.hypot(p.x - m.x, p.y - m.y); if (d < bd) { bd = d; best = p; } });
    return best ? { id: best.id, d: bd } : null;
  }
  function text() {
    var m = pos(); if (!m) return null;
    var b = bearing(), ar = 0; try { ar = A().area() | 0; } catch (e) { }
    var line = '<span class="y">XYZ:</span> ' + Math.round(m.x) + ' ' + Math.round(m.y) + ' ' + Math.round(m.z) + ' <span class="y">' + cardinal(b) + '</span>';
    if (mode < 2) return line;
    var g = null; try { g = A().groundAt(m.x, m.tz); } catch (e) { }
    var n = nearest(m, ar);
    var full = [
      'XYZ: ' + f1(m.x) + ' / ' + f1(m.y) + ' / ' + f1(m.z),
      'Facing: ' + cardinal(b) + ' (' + Math.round(b) + '°)',
      'Area: ' + ar + (ar ? ' (interior)' : ' (outside)'),
      'Ground Z: ' + (g == null || !isFinite(g) ? '?' : f1(g)) + (g != null && isFinite(g) ? '  (above: ' + f1(m.z - g) + ')' : ''),
      'Nearest marker: ' + (n ? n.id + ' · ' + Math.round(n.d) + ' m' : 'none'),
      'FPS: ' + fps
    ].map(esc).join('\n');
    return line + '<div class="full">' + full + '</div>';
  }
  // Keep the box clear of the top-centre quick buttons (#rr-mob) and push the RP GPS line (#rr-rpnav) under it.
  function vis(e) { if (!e) return null; var cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden') return null; var r = e.getBoundingClientRect(); return r.height ? r : null; }
  // v35: sit just under the quick buttons when they are in the top-left corner; never touch the GPS line any more.
  function place() {
    var top = 8, mob = vis(document.getElementById('rr-mob'));
    if (mob && mob.top < 80 && mob.left < 200) top = Math.round(mob.bottom + 4);
    el.style.top = top + 'px';
  }
  function tick(t) {
    frames++;
    if (t - lastT >= 1000) { fps = Math.round(frames * 1000 / (t - lastT)); frames = 0; lastT = t; }
    if (mode && t - last > 100) {
      last = t;
      var started = true; try { started = RP() ? RP().started() : !!pos(); } catch (e) { }
      var h = started ? text() : null;
      if (h) { ensure().innerHTML = h; el.style.display = ''; place(); } else if (el) el.style.display = 'none';
    } else if (!mode && el) { el.style.display = 'none'; }
    requestAnimationFrame(tick);
  }
  function setMode(v) {
    mode = ((v | 0) % 3 + 3) % 3; try { localStorage.setItem(KEY, String(mode)); } catch (e) { }
    if (!mode && el) el.style.display = 'none'; last = 0;
    try { window.RRUI && RRUI.toast('Coordinates: ' + ['off', 'on', 'detailed'][mode], 'ok', 1500); } catch (e) { }
  }
  window.addEventListener('keydown', function (e) {
    if (e.code !== 'F3' || e.repeat) return;
    var t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    e.preventDefault(); e.stopPropagation(); setMode(mode + 1);
  }, true);
  requestAnimationFrame(tick);

  function copyText() {
    var m = pos(); if (!m) return 'Start the game first';
    var ar = 0; try { ar = A().area() | 0; } catch (e) { }
    var t = f1(m.x) + ' ' + f1(m.y) + ' ' + f1(m.z) + ' ' + ar;
    try { navigator.clipboard.writeText(t); } catch (e) { }
    return t;
  }
  (function term(n) {
    var TT = window.RRTerminal; if (!TT || !TT.cmd) { if (n < 60) setTimeout(function () { term(n + 1); }, 1000); return; }
    TT.cmd('coords pos', 'coords [on|off|full|copy]', 'Coordinates HUD (F3) / print or copy your x y z area', function (a) {
      var c = (a[0] || '').toLowerCase();
      if (c === 'on') { setMode(1); return 'Coordinates on'; }
      if (c === 'off') { setMode(0); return 'Coordinates off'; }
      if (c === 'full') { setMode(2); return 'Detailed coordinates on'; }
      if (c === 'copy') return 'Copied: ' + copyText();
      return 'x y z area: ' + copyText();
    });
  })(0);

  window.RRCoords = { version: '1.2', mode: function () { return mode; }, set: setMode, bearing: bearing, cardinal: cardinal, copy: copyText };
})();
