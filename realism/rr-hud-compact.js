/* Realism Roleplay: compact, minimal HUD (v35).
 * Keeps the middle of the screen clear:
 *  - quick buttons (RR / Car / Phone) shrink into the top-left corner, coordinates sit under them
 *  - game clock moves to its own small top-right chip, cash sits under it, RP card under that
 *  - the original weapon icon / ammo readout is hidden
 *  - notifications move to the middle-right edge
 *  - car dashboard moves to the bottom-right corner and shrinks
 *  - GPS line and other top banners get smaller
 * Toggle: terminal `compact [on|off|clock tl|tr|bl|br|weapon on|off|reset]`, or RRHudCompact.set(key, value).
 */
(function () {
  'use strict';
  if (window.RRHudCompact) return;
  var KEY = 'rr_hud35_v1';
  var DEF = { on: true, weapon: false, clock: 'tr', toasts: 'right', dash: 'br' };
  var CLOCKS = ['tl', 'tr', 'bl', 'br'], TOASTS = ['right', 'left'], DASH = ['br', 'center'];
  function load() {
    var c = {}; for (var k in DEF) c[k] = DEF[k];
    try { var s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s && typeof s === 'object') for (var k2 in DEF) if (k2 in s) c[k2] = s[k2]; } catch (e) { }
    c.on = c.on !== false; c.weapon = c.weapon === true;
    if (CLOCKS.indexOf(c.clock) < 0) c.clock = DEF.clock;
    if (TOASTS.indexOf(c.toasts) < 0) c.toasts = DEF.toasts;
    if (DASH.indexOf(c.dash) < 0) c.dash = DEF.dash;
    return c;
  }
  var C = load();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(C)); } catch (e) { } }

  var P = 'html.rr-ui35 ';
  var CLOCK_POS = {
    tl: 'left:10px;top:8px;right:auto;bottom:auto',
    tr: 'right:12px;top:8px;left:auto;bottom:auto',
    bl: 'left:12px;bottom:8px;right:auto;top:auto',
    br: 'right:12px;bottom:8px;left:auto;top:auto'
  };
  function css() {
    var a = [
      // quick buttons -> small pills in the top-left corner
      P + '#rr-mob{left:10px!important;top:calc(8px + env(safe-area-inset-top))!important;transform:none!important;gap:4px!important;font-size:11px!important}',
      P + '#rr-mob button{min-width:34px!important;height:26px!important;padding:0 9px!important;border-radius:13px!important;font-size:11px!important}',
      // GPS line: small, still top-centre but thin
      P + '#rr-rpnav{top:8px!important;font-size:11px!important;padding:3px 10px!important;border-radius:10px!important;max-width:46vw;opacity:.92}',
      // engine HUD: no weapon icon, no drop-shadow (so the clock can be fixed), smaller cash
      P + '.game-ui .status{filter:none!important;top:34px!important;right:12px!important;gap:6px!important}',
      P + '.game-ui .status .weapon,' + P + '.game-ui .status .weapon-slot,' + P + '.game-ui .weapon-ammo,' + P + '.game-ui .weapon-readout{display:none!important}',
      P + '.game-ui .status .cash{font-size:16px!important;letter-spacing:1px!important;-webkit-text-stroke:1px #000!important}',
      // clock -> its own small chip in a corner
      P + '.game-ui .status .game-time{position:fixed!important;' + CLOCK_POS[C.clock].replace(/;/g, '!important;') + '!important;z-index:9640;' +
        'font:700 12px/1.2 "Segoe UI",Roboto,Arial,sans-serif!important;letter-spacing:1px!important;color:#eef1f4!important;-webkit-text-stroke:0!important;' +
        'text-shadow:0 1px 2px #000!important;background:rgba(10,12,16,.5);padding:3px 8px;border-radius:8px;border:1px solid rgba(255,255,255,.1)}',
      // RP info card: smaller, tucked under the cash
      P + '#rr-rphud{top:64px!important;right:10px!important;padding:5px 9px!important;font-size:11px!important;line-height:1.35!important;min-width:0!important;max-width:190px!important;border-radius:8px!important}',
      P + '#rr-rphud *{font-size:inherit}',
      // engine radio station name + vehicle name: small, out of the middle
      P + '.game-ui .radio-name{left:auto!important;right:12px!important;top:auto!important;bottom:150px!important;transform:none!important;font-size:12px!important;-webkit-text-stroke:0!important;text-shadow:0 1px 2px #000!important}',
      P + '.game-ui .vehicle-name{font-size:13px!important;-webkit-text-stroke:1px #000!important}',
      P + '.game-ui .big-message{transform:scale(.75);transform-origin:center top}'
    ];
    if (C.toasts === 'right') a.push(
      P + '#rr-toasts{left:auto!important;right:12px!important;top:50%!important;bottom:auto!important;transform:translateY(-50%);align-items:flex-end;gap:5px!important}',
      P + '.rr-toast{animation:rr35t .25s ease-out!important}@keyframes rr35t{from{opacity:0;transform:translateX(24px)}}');
    else a.push(P + '#rr-toasts{left:56px!important;top:50%!important;transform:translateY(-50%)}');
    a.push(P + '.rr-toast{min-width:140px!important;max-width:250px!important;padding:6px 10px!important;font-size:12px!important;border-radius:7px!important;border-left-width:3px!important;background:rgba(12,14,18,.78)!important}');
    if (C.dash === 'br') a.push(P + '#rr-dash{left:auto!important;right:10px!important;bottom:8px!important;transform:scale(.68)!important;transform-origin:bottom right!important}');
    if (C.weapon) a.push(P + '.game-ui .status .weapon{display:block!important}');
    return a.join('\n');
  }
  function apply() {
    var d = window.document; if (!d || !d.documentElement) return;
    var h = d.documentElement.classList; if (h) { if (C.on) h.add('rr-ui35'); else h.remove('rr-ui35'); }
    if (!d.head || !d.createElement) return;
    var st = d.getElementById && d.getElementById('rr-hud35-css');
    if (!st) { st = d.createElement('style'); st.id = 'rr-hud35-css'; d.head.appendChild(st); }
    st.textContent = css();
  }
  function set(k, v) {
    if (k === 'on' || k === 'weapon') { C[k] = !!v; }
    else if (k === 'clock' && CLOCKS.indexOf(v) >= 0) C.clock = v;
    else if (k === 'toasts' && TOASTS.indexOf(v) >= 0) C.toasts = v;
    else if (k === 'dash' && DASH.indexOf(v) >= 0) C.dash = v;
    else return false;
    save(); if (started) apply(); return true;
  }
  function reset() { C = {}; for (var k in DEF) C[k] = DEF[k]; save(); if (started) apply(); }
  var started = false;
  function start() { started = true; apply(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();

  window.RRHudCompact = { version: '1.0', cfg: function () { return JSON.parse(JSON.stringify(C)); }, set: set, reset: reset, css: css };

  var TERM = [['compact', 'hudc'], 'compact [on|off|clock tl|tr|bl|br|toasts right|left|dash br|center|weapon on|off|reset]',
    'Compact minimal HUD (v35): corners only, clear middle of the screen', function (a) {
      var T = window.RRTerminal, x = String(a[0] || '').toLowerCase(), y = String(a[1] || '').toLowerCase(), out;
      if (x === 'on' || x === 'off') { set('on', x === 'on'); out = 'Compact HUD ' + x; }
      else if (x === 'reset') { reset(); out = 'Compact HUD reset'; }
      else if (x === 'weapon') { set('weapon', y === 'on'); out = 'Weapon icon ' + (C.weapon ? 'shown' : 'hidden'); }
      else if (x === 'clock' || x === 'toasts' || x === 'dash') out = set(x, y) ? x + ' ' + y : 'Bad value for ' + x;
      else out = 'Compact HUD: ' + (C.on ? 'on' : 'off') + ' · clock ' + C.clock + ' · toasts ' + C.toasts + ' · dash ' + C.dash + ' · weapon ' + (C.weapon ? 'on' : 'off');
      if (T && T.print) T.print(out); return out;
    }];
  if (window.RRTerminal && window.RRTerminal.cmd) window.RRTerminal.cmd.apply(null, TERM);
  else (window.__RR_TERM_QUEUE = window.__RR_TERM_QUEUE || []).push(TERM);
})();
