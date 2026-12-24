/* RealismRoleplay controller settings v1.0 (v6)
 * Settings + status for the game's gamepad driver (window.__RR_PAD, src/input/GamepadInput.ts):
 * PS5 DualSense / PS4 / Xbox / generic pads, several connected at once (the one you touched last drives),
 * GTA V control layout by default (or classic San Andreas). Saved in localStorage rr.pad.v1.
 * Terminal: pad [status|layout gta5|sa|deadzone n|sens n|invert on|off|vibe on|off|rumble|reset]
 */
(function () {
  'use strict';
  if (window.RRPad) return;
  var KEY = 'rr.pad.v1';
  var DEF = { layout: 'gta5', deadzone: 0.15, sensitivity: 1, invertY: false, vibration: true, triggerThreshold: 0.12 };
  var toast = function (m, k, ms) { try { window.RRUI.toast(m, k || 'ok', ms || 2400); } catch (e) { } };
  var D = function () { return window.__RR_PAD; };

  function get() {
    var s = null; try { s = D() && D().settings(); } catch (e) { }
    if (!s) try { s = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { s = {}; }
    var o = {}; for (var k in DEF) o[k] = s[k] != null ? s[k] : DEF[k]; return o;
  }
  function set(part) {
    var s = get(); for (var k in part) if (k in DEF) s[k] = part[k];
    s.layout = s.layout === 'sa' ? 'sa' : 'gta5';
    s.deadzone = Math.max(0.02, Math.min(0.6, +s.deadzone || DEF.deadzone));
    s.sensitivity = Math.max(0.2, Math.min(3, +s.sensitivity || 1));
    s.triggerThreshold = Math.max(0.02, Math.min(0.6, +s.triggerThreshold || DEF.triggerThreshold));
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { }
    try { D() && D().reload(); } catch (e) { }
    return s;
  }
  function reset() { try { localStorage.removeItem(KEY); } catch (e) { } try { D() && D().reload(); } catch (e) { } return get(); }
  function famName(p) { return p.dualsense ? 'PS5 DualSense' : p.family === 'playstation' ? 'PlayStation' : p.family === 'xbox' ? 'Xbox' : 'Controller'; }
  function pads() {
    var l = []; try { l = (D() && D().pads()) || []; } catch (e) { }
    if (!l.length && navigator.getGamepads) {
      try { Array.prototype.forEach.call(navigator.getGamepads() || [], function (g) { if (g && g.connected) l.push({ index: g.index, id: g.id, family: /054c/i.test(g.id) ? 'playstation' : /xbox|045e/i.test(g.id) ? 'xbox' : 'generic', dualsense: /054c/i.test(g.id) && /0ce6|0df2/i.test(g.id), lastUsed: -Infinity }); }); } catch (e) { }
    }
    var best = -Infinity; l.forEach(function (p) { if (+p.lastUsed > best) best = +p.lastUsed; });
    return l.map(function (p) { return { index: p.index, id: p.id, name: famName(p), family: p.family, dualsense: !!p.dualsense, active: isFinite(best) && +p.lastUsed === best && l.length > 0 }; });
  }
  function rumble(ms, s) { try { if (D()) { D().rumble(ms || 300, s == null ? 0.8 : s); return true; } } catch (e) { } return false; }

  // Help text for the pause menu (GTA V layout, PlayStation names).
  var LAYOUT = {
    foot: [['L Stick', 'Move'], ['R Stick', 'Look / camera'], ['L2', 'Aim'], ['R2', 'Shoot'], ['✕', 'Sprint (tap)'], ['□', 'Jump'], ['△', 'Enter / exit vehicle'], ['○', 'Melee'],
      ['L1', 'Next weapon'], ['R1', 'Action'], ['L3', 'Crouch'], ['R3', 'Look behind'], ['D-pad ↑', 'Phone'], ['D-pad ↓ / ← / →', 'Recruit / No / Yes'], ['Touchpad / Share', 'Change view'], ['Options', 'Pause menu']],
    car: [['R2', 'Accelerate'], ['L2', 'Brake / reverse'], ['L Stick', 'Steer'], ['R Stick', 'Camera'], ['R1', 'Handbrake'], ['L1', 'Drive-by'], ['△', 'Exit vehicle'], ['□', 'Engine on / off'],
      ['○ / R3', 'Look behind'], ['L3', 'Horn'], ['D-pad ←/→', 'Radio station'], ['D-pad ↓', 'Headlights'], ['D-pad ↑', 'Phone'], ['Touchpad / Share', 'Change view']]
  };

  window.RRPad = { get: get, set: set, reset: reset, pads: pads, rumble: rumble, layout: LAYOUT, available: function () { return !!D(); } };

  var lastIds = '';
  window.addEventListener('gamepadconnected', function (e) {
    var g = e.gamepad; if (!g) return;
    var ds = /054c/i.test(g.id) && /0ce6|0df2/i.test(g.id);
    toast((ds ? 'PS5 DualSense' : /054c/i.test(g.id) ? 'PlayStation controller' : /xbox|045e/i.test(g.id) ? 'Xbox controller' : 'Controller') + ' connected (pad ' + (g.index + 1) + ', ' + (get().layout === 'sa' ? 'San Andreas' : 'GTA V') + ' layout)');
    setTimeout(function () { if (get().vibration) rumble(180, 0.5); }, 200);
  });
  window.addEventListener('gamepaddisconnected', function (e) { toast('Controller ' + ((e.gamepad && e.gamepad.index) + 1) + ' disconnected', 'err'); });

  function onoff(v) { return /^(on|1|true|yes)$/i.test(String(v)); }
  function term() {
    var T = window.RRTerminal; if (!T || !T.cmd) return false;
    T.cmd('pad', 'pad [status|layout gta5|sa|deadzone n|sens n|invert on|off|vibe on|off|rumble|reset]', 'Controller (DualSense / Xbox) settings', function (a) {
      a = a || []; var c = (a[0] || 'status').toLowerCase(), v = a[1];
      if (c === 'layout' && v) set({ layout: v.toLowerCase() === 'sa' ? 'sa' : 'gta5' });
      else if (c === 'deadzone' && isFinite(+v)) set({ deadzone: +v });
      else if ((c === 'sens' || c === 'sensitivity') && isFinite(+v)) set({ sensitivity: +v });
      else if (c === 'invert' && v != null) set({ invertY: onoff(v) });
      else if ((c === 'vibe' || c === 'vibration') && v != null) set({ vibration: onoff(v) });
      else if (c === 'trigger' && isFinite(+v)) set({ triggerThreshold: +v });
      else if (c === 'rumble') { T.print(rumble(400, 1) ? 'Rumble sent to the active controller.' : 'No controller driver yet.'); return; }
      else if (c === 'reset') reset();
      else if (c !== 'status') { T.print('Usage: pad [status|layout gta5|sa|deadzone n|sens n|invert on|off|vibe on|off|trigger n|rumble|reset]', 'err'); return; }
      var s = get(), l = pads();
      T.print('Layout ' + s.layout.toUpperCase() + ' | deadzone ' + s.deadzone.toFixed(2) + ' | sensitivity ' + s.sensitivity.toFixed(2) + ' | invert Y ' + (s.invertY ? 'on' : 'off') + ' | vibration ' + (s.vibration ? 'on' : 'off'));
      if (!l.length) T.print('No controllers connected (press a button on the pad to wake it).');
      l.forEach(function (p) { T.print('  Pad ' + (p.index + 1) + ': ' + p.name + (p.active ? ' (active)' : '') + '  ' + p.id, 'm'); });
    });
    return true;
  }
  if (!term()) { var tries = 0, iv = setInterval(function () { if (term() || ++tries > 40) clearInterval(iv); }, 250); }
})();
