/* RealismRoleplay performance budget v1.1 (v31: sharp render-scale floors, `perf sharp on|off`)
 * Original: v1.0 (v6)
 * Front end for the game's built-in streaming budget (window.__RR_PERF, src/render/perfBudget.ts):
 * caps how far the world streams in, how far buildings / far LOD / small city props (lamps, poles, traffic
 * lights, signs) are drawn, how much vegetation spawns, and the render scale. Presets: potato, low, medium,
 * high, ultra, plus Auto (picks from the device and drops resolution only while falling behind).
 * While recording, resolution is held steady and film grain / aberration are switched off for a clean video.
 * v11: auto-lowers the detail radius when a dense area exceeds the game's 512 detailed-model window limit.
 * Terminal: perf [potato|low|medium|high|ultra|auto|status] | perf <stream|buildings|far|props|veg|scale> <value>
 */
(function () {
  'use strict';
  if (window.RRPerf) return;
  var P = function () { return window.__RR_PERF; };
  var toast = function (m, k, ms) { try { window.RRUI.toast(m, k || 'ok', ms || 2400); } catch (e) { } };
  var GFX_FOR = { potato: 'lowend', low: 'lowend', medium: 'clean', high: 'rtx', ultra: 'ultra' };
  var linkGfx = true;
  try { linkGfx = localStorage.getItem('rr.perf.linkgfx') !== '0'; } catch (e) { }
  var FIELDS = { stream: 'streamRadius', buildings: 'buildingDist', far: 'farDist', props: 'propDist', veg: 'vegetation', scale: 'renderScale', minscale: 'minRenderScale', fps: 'targetFps', detail: 'detailRadius', npc: 'npcDist', npcs: 'npcDist', vehicles: 'vehicleDist', cars: 'vehicleDist', lights: 'lightDist' };


  // v11: dense areas (Downtown LS / SF) can hold more than 512 distinct detailed models inside the detail radius of
  // the high/ultra presets; the game then refuses the terrain window ("Scene exceeds its detailed/distant model
  // limits") and keeps retrying. Step the detail radius down 15% (not below 260 m) each time that happens, so the
  // retry fits. Restored to the preset value when the user picks a preset again.
  (function detailGuard() {
    var last = 0, told = false, ow = console.warn;
    console.warn = function () {
      try {
        var m = String(arguments[0] || '');
        if (m.indexOf('detailed/distant model limits') >= 0 && Date.now() - last > 2500) {
          var p = P(), b = p && p.get();
          if (b && b.detailRadius > 260) {
            last = Date.now();
            var nd = Math.max(260, Math.round(Math.min(b.detailRadius, b.streamRadius) * 0.85));
            p.set({ detailRadius: nd });
            if (!told) { told = true; toast('Dense area: detail radius lowered to ' + nd + ' m so the city can load', 'warn', 3500); }
          }
        }
      } catch (e) { }
      return ow.apply(console, arguments);
    };
  })();

  // v31: sharper image. The game's own presets let the dynamic downscaler drop to 50-75% resolution, which is the
  // main cause of the blurry / pixelated picture. With "sharp" on (default) render scale never drops below these
  // floors, and the base scale follows the screen's pixel ratio (capped at 1.5, saves GPU on 3x phones).
  var SHARP = { potato: [0.85, 0.75], low: [1, 0.85], medium: [1, 0.95], high: [1, 1], ultra: [1.25, 1] };
  var sharp = true;
  try { sharp = localStorage.getItem('rr.perf.sharp') !== '0'; } catch (e) { }
  function sharpen(name, o) {
    var f = SHARP[name]; if (!sharp || !f) return o;
    var dpr = Math.min(1.5, Math.max(1, +window.devicePixelRatio || 1));
    var base = Math.min(2, f[0] * (name === 'potato' || name === 'low' ? 1 : dpr));
    if (!(o.renderScale >= base)) o.renderScale = base;
    if (!(o.minRenderScale >= f[1])) o.minRenderScale = f[1];
    if (o.minRenderScale > o.renderScale) o.minRenderScale = o.renderScale;
    return o;
  }
  function setSharp(v) { sharp = !!v; try { localStorage.setItem('rr.perf.sharp', v ? '1' : '0'); } catch (e) { } var b = get(); if (b && b.preset && SHARP[b.preset]) { if (b.auto) auto(true); else preset(b.preset); } }

  function get() { var p = P(); return p ? p.get() : null; }
  function set(part) { var p = P(); if (!p) return false; var o = {}; for (var k in part) o[k] = part[k]; if (!('preset' in o)) o.preset = 'custom'; p.set(o); return true; }
  function gfx(name) { var g = window.RRGfx; if (!g || !linkGfx) return; try { if (g.presets && !g.presets[name]) return; g.preset ? g.preset(name) : g.set('preset', name); } catch (e) { } }
  function preset(name) {
    var p = P(); if (!p || !p.presets[name]) return false;
    var o = { preset: name, auto: false }; var src = p.presets[name]; for (var k in src) o[k] = src[k];
    sharpen(name, o); p.set(o); gfx(GFX_FOR[name]); toast('Performance: ' + name.toUpperCase()); return true;
  }
  function auto(on) {
    var p = P(); if (!p) return false;
    if (on === false) { p.set({ auto: false }); toast('Auto performance off'); return true; }
    var d = p.detect(), o = { preset: d, auto: true }, src = p.presets[d]; for (var k in src) o[k] = src[k];
    sharpen(d, o); p.set(o); gfx(GFX_FOR[d]); toast('Auto performance on (' + d + ' for this device)'); return true;
  }
  function setRecording(on) {
    try { P() && P().setRecording(!!on); } catch (e) { }
    try { window.RRGfx && window.RRGfx.recording && window.RRGfx.recording(!!on); } catch (e) { }
  }
  function status() {
    var b = get(); if (!b) return 'Performance budget not available (game not started yet?)';
    return 'preset ' + b.preset + (b.auto ? ' (auto)' : '') + ' | stream ' + Math.round(b.streamRadius) + 'm | buildings ' + Math.round(b.buildingDist) +
      'm | far ' + Math.round(b.farDist) + 'm | props ' + Math.round(b.propDist) + 'm | vegetation ' + b.vegetation.toFixed(2) +
      (b.detailRadius != null ? ' | detail ' + Math.round(b.detailRadius) + 'm | npcs ' + Math.round(b.npcDist) + 'm | vehicles ' + Math.round(b.vehicleDist) + 'm | lights ' + Math.round(b.lightDist) + 'm' : '') + ' | render scale ' + b.renderScale.toFixed(2) + ' (now ' + (b.dynamicScale != null ? (+b.dynamicScale).toFixed(2) : '1.00') + ')' + (b.recording ? ' | RECORDING' : '');
  }
  function setLinkGfx(v) { linkGfx = !!v; try { localStorage.setItem('rr.perf.linkgfx', v ? '1' : '0'); } catch (e) { } }

  window.RRPerf = { get: get, set: set, preset: preset, auto: auto, setRecording: setRecording, status: status, fields: FIELDS,
    sharp: function (v) { if (v !== undefined) setSharp(v); return sharp; }, floors: SHARP,
    linkGfx: function (v) { if (v !== undefined) setLinkGfx(v); return linkGfx; }, available: function () { return !!P(); } };

  function term() {
    var T = window.RRTerminal; if (!T || !T.cmd) return false;
    T.cmd('perf', 'perf [potato|low|medium|high|ultra|auto|off|status|mem] | perf <stream|detail|buildings|far|props|npcs|vehicles|lights|veg|scale> <n>', 'World streaming / draw distance / prop / vegetation budget', function (a) {
      a = a || []; var c = (a[0] || 'status').toLowerCase();
      if (c === 'mem') { if (window.RRMem) window.RRMem.report().forEach(function (l) { T.print(l); }); else T.print('Memory guard not loaded.', 'err'); return; }
      if (!P()) return T.print('Performance budget not available yet.', 'err');
      if (c === 'status') return T.print(status());
      if (c === 'sharp') { if (a[1]) setSharp(a[1] !== 'off' && a[1] !== '0'); return T.print('Sharp image: ' + (sharp ? 'on' : 'off')); }
      if (c === 'auto') { auto(true); return T.print(status()); }
      if (c === 'off') { auto(false); return T.print(status()); }
      if (P().presets[c]) { preset(c); return T.print(status()); }
      if (FIELDS[c] && a[1] != null && isFinite(+a[1])) { var o = {}; o[FIELDS[c]] = +a[1]; set(o); return T.print(status()); }
      T.print('Usage: perf [potato|low|medium|high|ultra|auto|off|status] or perf <stream|detail|buildings|far|props|npcs|vehicles|lights|veg|scale> <value>', 'err');
    });
    T.cmd('cull', 'cull [on|off|status]', 'v7 entity culling (NPCs, vehicles, props, lights outside their draw range)', function (a) {
      var C = window.__RR_ENTITY_CULL; if (!C) return T.print('Entity culling not available yet.', 'err');
      var c = ((a || [])[0] || 'status').toLowerCase();
      if (c === 'on' || c === 'off') C.set(c === 'on');
      T.print(JSON.stringify(C.snapshot()));
    });
    T.cmd('quality', 'quality <preset>', 'Alias of perf', function (a) { T.exec('perf ' + (a || []).join(' ')); });
    return true;
  }
  // v31: apply the sharp floors once to whatever preset the game restored at start-up.
  (function bootSharp() {
    var n = 0, iv = setInterval(function () {
      var p = P(); if (!p && ++n < 120) return; clearInterval(iv); if (!p || !sharp) return;
      try { var b = p.get(); if (!b || !SHARP[b.preset]) return; var o = sharpen(b.preset, { renderScale: b.renderScale, minRenderScale: b.minRenderScale });
        if (o.renderScale !== b.renderScale || o.minRenderScale !== b.minRenderScale) p.set(o); } catch (e) { }
    }, 500);
  })();
  if (!term()) { var tries = 0, iv = setInterval(function () { if (term() || ++tries > 40) clearInterval(iv); }, 250); }
})();
