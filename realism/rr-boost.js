/* RealismRoleplay 60 FPS boost v1.0 (v14)
 * One place that makes the game aim for a smooth 60 fps without asking:
 *  - removes every 30 fps cap (frame limiter, stored FPS cap)
 *  - first run on v14: picks the device's performance preset one tier lower, turns Auto on with a 60 fps target
 *    and a lower resolution floor, so the game drops resolution before it drops frames
 *  - turns the heavy full-screen post effects (MSAA + bloom pass) off on the first run; `boost looks` brings a light set back
 *  - caps remix point lights at 3, shadow maps at 1024 on low tiers, pixel ratio at 1.25
 *  - a second watchdog: if the average stays under 50 fps for 4 s it steps the budget down one more notch
 *  - small FPS counter (F7 or terminal `fps`)
 * Terminal: boost [status|on|off|again|looks] · fps
 * Best effort: a weak GPU can still fall short of 60 fps, but the game now trades detail for frames automatically.
 */
(function () {
  'use strict';
  if (window.RRBoost) return;
  var LS = 'rr.boost.v14', S = { enabled: true, applied: false, fpsMeter: false, steps: 0 };
  try { Object.assign(S, JSON.parse(localStorage.getItem(LS) || '{}')); } catch (e) { }
  function save() { try { localStorage.setItem(LS, JSON.stringify(S)); } catch (e) { } }
  var ORDER = ['potato', 'low', 'medium', 'high', 'ultra'];
  var P = function () { return window.__RR_PERF; };
  var A = function () { return window.__WG_API || {}; };
  function toast(m, k, ms) { try { window.RRUI.toast(m, k || 'ok', ms || 2600); } catch (e) { } }

  // ---------------------------------------------------------------- caps off (every load)
  function uncap() {
    if (!S.enabled) return;
    if (!(window.__RR_FPS_CAP >= 60)) window.__RR_FPS_CAP = undefined;
    try { var a = A(); a.setFrameLimiter && a.setFrameLimiter(false); } catch (e) { }
    try { var k = 'grove-display-v1', o = JSON.parse(localStorage.getItem(k) || '{}'); if (o.frameLimiter !== false) { o.frameLimiter = false; localStorage.setItem(k, JSON.stringify(o)); } } catch (e) { }
    try { var E = window.RREngine; if (E && E.get('fpsCap') > 0 && E.get('fpsCap') < 60) E.set('fpsCap', 0); } catch (e) { }
    try { var R = window.RR; R && R.governor && R.governor.set({ targetFps: 60, minScale: 0.5 }); } catch (e) { }
    try { var rm = window.RRRemix && window.RRRemix.rules; if (rm && rm.lights && rm.lights.max > 3) rm.lights.max = 3; } catch (e) { }
  }

  // ---------------------------------------------------------------- first-run budget
  function tierFor() { var p = P(); var d = 'low'; try { d = p.detect(); } catch (e) { } var i = ORDER.indexOf(d); return ORDER[Math.max(0, Math.min(2, i - 1))]; }
  function applyBudget(name) {
    var p = P(); if (!p || !p.presets || !p.presets[name]) return false;
    var src = p.presets[name], o = { preset: name, auto: true, targetFps: 60 };
    for (var k in src) o[k] = src[k];
    o.renderScale = Math.min(src.renderScale, 1.25);
    o.minRenderScale = Math.min(src.minRenderScale, 0.5);
    p.set(o); return true;
  }
  function lightGfx(name) { try { var g = window.RRGfx; if (g && g.preset) g.preset(name); } catch (e) { } }
  function engineLow(name) {
    try {
      var E = window.RREngine; if (!E) return;
      if (name === 'potato' || name === 'low') E.set('shadowSize', 1024);
      if (E.get('maxPixelRatio') > 1.25) E.set('maxPixelRatio', 1.25);
      E.set('targetFps', 60);
    } catch (e) { }
  }
  function firstRun(force) {
    if (!S.enabled || (S.applied && !force)) return false;
    if (!P()) return false;
    var t = tierFor();
    if (!applyBudget(t)) return false;
    lightGfx('off'); engineLow(t);
    S.applied = true; S.tier = t; S.steps = 0; save();
    toast('60 FPS boost on: ' + t.toUpperCase() + ' budget, auto resolution, heavy effects off (terminal: boost, F7 = FPS counter)', 'ok', 5200);
    return true;
  }

  // ---------------------------------------------------------------- watchdog (steps down harder than the stock auto)
  var lowFor = 0, okFor = 0;
  function watchdog() {
    if (!S.enabled) return;
    var st = window.RR && window.RR.stats, fps = st && st.fps; if (!fps) return;
    try { var a = A(); if (a.isStarted && !a.isStarted()) return; if (a.isPaused && a.isPaused()) return; } catch (e) { }
    if (document.hidden || (window.RRUI && window.RRUI.top && window.RRUI.top())) { lowFor = 0; return; }
    if (fps < 50) { lowFor++; okFor = 0; } else { okFor++; lowFor = 0; }
    if (lowFor >= 4) {
      lowFor = 0; var p = P(); if (!p) return; var b = p.get();
      if (b.renderScale > 0.62) { p.set({ renderScale: Math.max(0.6, +(b.renderScale - 0.1).toFixed(2)), minRenderScale: 0.5 }); S.steps++; }
      else if (b.vegetation > 0.25 || b.npcDist > 40) { p.set({ vegetation: Math.max(0.2, b.vegetation - 0.15), npcDist: Math.max(40, b.npcDist - 15), vehicleDist: Math.max(110, b.vehicleDist - 30), propDist: Math.max(45, b.propDist - 25) }); S.steps++; }
      else if (b.buildingDist > 140) { p.set({ buildingDist: Math.max(130, b.buildingDist - 40), detailRadius: Math.max(260, b.detailRadius - 40), farDist: Math.max(550, b.farDist - 200) }); S.steps++; }
      else { lightGfx('off'); }
      save();
    }
    uncap();
  }
  setInterval(function () { try { watchdog(); } catch (e) { } }, 1000);

  // ---------------------------------------------------------------- FPS meter
  var meter = null, meterT = 0;
  function meterOn(v) {
    S.fpsMeter = !!v; save();
    if (!S.fpsMeter) { if (meter) meter.remove(); meter = null; clearInterval(meterT); return; }
    if (!meter) { meter = document.createElement('div'); meter.id = 'rr-fps'; meter.style.cssText = 'position:fixed;right:10px;top:8px;z-index:9500;font:600 12px monospace;color:#7CFC9A;background:rgba(0,0,0,.55);padding:3px 7px;border-radius:3px;pointer-events:none'; document.body.appendChild(meter); }
    clearInterval(meterT);
    meterT = setInterval(function () { var st = window.RR && window.RR.stats; if (!meter || !st) return; var f = Math.round(st.fps || 0); meter.style.color = f >= 55 ? '#7CFC9A' : f >= 40 ? '#ffd23f' : '#ff6b6b'; var b = P() && P().get(); meter.textContent = f + ' FPS' + (b ? ' · ' + b.preset + ' ' + Math.round((b.renderScale * (b.dynamicScale || 1)) * 100) + '%' : ''); }, 500);
  }
  window.addEventListener('keydown', function (e) {
    if (e.code !== 'F7' || e.repeat) return; var t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    e.preventDefault(); meterOn(!S.fpsMeter);
  });

  function status() {
    var b = P() && P().get(), st = window.RR && window.RR.stats;
    return 'boost ' + (S.enabled ? 'ON' : 'off') + ' · fps ' + Math.round(st && st.fps || 0) + (b ? ' · budget ' + b.preset + (b.auto ? ' (auto)' : '') + ' · scale ' + b.renderScale + ' x' + (b.dynamicScale || 1).toFixed(2) + ' · veg ' + b.vegetation + ' · npc ' + b.npcDist + 'm' : '') + ' · extra steps ' + S.steps + ' · fx level ' + (window.RRGfx ? window.RRGfx.get('preset') : '-');
  }
  function bindTerminal() {
    var T = window.RRTerminal; if (!T || !T.cmd) return false;
    T.cmd('boost', 'boost [status|on|off|again|looks]', '60 FPS boost: status, on/off, re-apply, or bring back light visual effects', function (a) {
      var c = (a[0] || 'status').toLowerCase();
      if (c === 'on') { S.enabled = true; save(); uncap(); firstRun(true); return T.print(status(), 'ok'); }
      if (c === 'off') { S.enabled = false; save(); return T.print('Boost off (current budget kept; use perf <preset> to change)', 'm'); }
      if (c === 'looks') { lightGfx('lowend'); return T.print('Light visual effects on (sharpen + vignette, no MSAA/bloom). boost again = off', 'ok'); }
      if (c === 'again') { S.enabled = true; save(); firstRun(true); return T.print(status(), 'ok'); }
      T.print(status());
    });
    T.cmd('fps', 'fps [on|off]', 'Toggle the FPS counter (also F7)', function (a) { meterOn(a[0] ? a[0] === 'on' : !S.fpsMeter); T.print('FPS counter ' + (S.fpsMeter ? 'on' : 'off'), 'ok'); });
    return true;
  }

  // ---------------------------------------------------------------- start
  uncap();
  var tries = 0;
  (function wait() {
    tries++;
    var ok = firstRun(false) || S.applied;
    var term = bindTerminal.done || (bindTerminal.done = bindTerminal());
    if ((!ok || !term) && tries < 240) setTimeout(wait, 500);
  })();
  if (S.fpsMeter) setTimeout(function () { meterOn(true); }, 1500);
  window.RRBoost = { version: '1.0', status: status, apply: function () { return firstRun(true); }, fps: meterOn, get settings() { return Object.assign({}, S); } };
})();
