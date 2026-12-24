/* RealismRoleplay memory guard v1.0 (v13)
 * The game streams the whole map (models, textures, collision) and the add-ons add billboards, vegetation and video.
 * This file keeps memory in check:
 *  - watches the JS heap (Chrome/Edge: performance.memory) and the GPU objects Three.js holds (renderer.info)
 *  - when memory climbs past the budget it steps down: drops far billboard/vegetation cells, clears Three.js'
 *    file cache, unloads idle videos, then lowers stream radius / detail radius / vegetation / render scale 15% a step
 *  - frees GPU memory of textures/geometries that left the scene (only objects this mod created)
 *  - "perf mem" in the terminal prints a memory report; "mem guard on|off", "mem budget <MB>", "mem trim"
 * Settings persist in localStorage (rr.mem.v13).
 */
(function () {
  'use strict';
  if (window.RRMem) return;
  var W = function () { return window.__WG; };
  var A = function () { return window.__WG_API || {}; };
  var THREE = function () { return window.__RR_THREE || window.__WG_THREE; };
  var toast = function (m, k, ms) { try { window.RRUI.toast(m, k || 'ok', ms || 3000); } catch (e) { } };

  var CFG = { guard: true, budgetMB: 0 /* 0 = auto: 70% of the browser heap limit */, checkSeconds: 5, minStream: 300, minScale: 0.6 };
  try { var sv = JSON.parse(localStorage.getItem('rr.mem.v13') || 'null'); if (sv) for (var k in sv) if (k in CFG) CFG[k] = sv[k]; } catch (e) { }
  function save() { try { localStorage.setItem('rr.mem.v13', JSON.stringify(CFG)); } catch (e) { } }

  function renderer() { var w = W(); if (!w) return null; var r = w.renderer || (w.render && w.render.renderer); return r && r.info ? r : (r && r.renderer && r.renderer.info ? r.renderer : null); }
  function heap() {
    var m = performance && performance.memory; if (!m) return null;
    return { used: m.usedJSHeapSize / 1048576, total: m.totalJSHeapSize / 1048576, limit: m.jsHeapSizeLimit / 1048576 };
  }
  function budget() { var h = heap(); if (CFG.budgetMB > 0) return CFG.budgetMB; return h ? h.limit * 0.7 : 0; }
  function gpu() {
    var r = renderer(); if (!r) return null; var i = r.info;
    return { geometries: i.memory.geometries, textures: i.memory.textures, programs: i.programs ? i.programs.length : 0, calls: i.render.calls, triangles: i.render.triangles };
  }
  function report() {
    var h = heap(), g = gpu(), out = [];
    out.push(h ? 'JS heap ' + h.used.toFixed(0) + ' MB used / ' + h.total.toFixed(0) + ' MB reserved / ' + h.limit.toFixed(0) + ' MB limit (budget ' + budget().toFixed(0) + ' MB)' : 'JS heap: this browser does not report it (Chrome/Edge do)');
    if (g) out.push('GPU objects: ' + g.geometries + ' geometries, ' + g.textures + ' textures, ' + g.programs + ' shaders | last frame ' + g.calls + ' draw calls, ' + (g.triangles / 1000).toFixed(0) + 'k triangles');
    try { var c = window.RRWorld && window.RRWorld.cells; if (c) { var n = 0; c.forEach(function (x) { if (x.obj) n++; }); out.push('Billboard/vegetation cells built: ' + n); } } catch (e) { }
    out.push('Guard ' + (CFG.guard ? 'ON' : 'off') + ' | steps taken this session: ' + steps + (lastAction ? ' | last: ' + lastAction : ''));
    return out;
  }

  // ---------------------------------------------------------------- freeing memory
  function clearThreeCache() { try { var T = THREE(); if (T && T.Cache) { T.Cache.clear(); } } catch (e) { } }
  function trimMods() {
    var n = 0;
    try { if (window.RRWorld && window.RRWorld.trim) n += window.RRWorld.trim(1); } catch (e) { }
    try { if (window.RRRemix && window.RRRemix.trim) window.RRRemix.trim(); } catch (e) { }
    try { if (window.RRVehicles && window.RRVehicles.trim) window.RRVehicles.trim(); } catch (e) { }
    document.querySelectorAll('video').forEach(function (v) { if (v.paused && v.getAttribute('src') && !v.closest('.rr-keep')) { try { v.removeAttribute('src'); v.load(); } catch (e) { } } });
    clearThreeCache();
    return n;
  }
  function stepDown() {
    var P = window.__RR_PERF; if (!P) return false; var b = P.get(); if (!b) return false;
    var o = { preset: 'custom' }, changed = false;
    if (b.streamRadius > CFG.minStream) { o.streamRadius = Math.max(CFG.minStream, Math.round(b.streamRadius * 0.85)); changed = true; }
    if (b.detailRadius != null && b.detailRadius > 220) { o.detailRadius = Math.max(220, Math.round(b.detailRadius * 0.85)); changed = true; }
    if (b.farDist > 600) { o.farDist = Math.round(b.farDist * 0.85); changed = true; }
    if (b.vegetation > 0.3) { o.vegetation = +(b.vegetation * 0.8).toFixed(2); changed = true; }
    if (b.renderScale > CFG.minScale) { o.renderScale = +Math.max(CFG.minScale, b.renderScale - 0.1).toFixed(2); changed = true; }
    if (changed) P.set(o);
    return changed;
  }

  var steps = 0, lastAction = '', lastStep = 0, warned = false;
  function check() {
    if (!CFG.guard) return;
    var a = A(); if (!a.isStarted || !a.isStarted()) return;
    var h = heap(), g = gpu(), over = false, why = '';
    if (h && budget() > 0 && h.used > budget()) { over = true; why = 'JS heap ' + h.used.toFixed(0) + ' MB'; }
    if (g && g.textures > 2600) { over = true; why = (why ? why + ', ' : '') + g.textures + ' GPU textures'; }
    if (!over) return;
    var now = performance.now(); if (now - lastStep < 20000) return; // give the game time to release memory between steps
    lastStep = now;
    var cells = trimMods();
    var lowered = stepDown();
    steps++; lastAction = why + ' -> freed ' + cells + ' mod cells' + (lowered ? ', lowered streaming/detail 15%' : '');
    if (!warned || lowered) { warned = true; toast('Memory high (' + why + '): freed cached mod content' + (lowered ? ' and lowered draw distance a step' : ''), 'warn', 4200); }
    console.info('[RR mem]', lastAction);
  }
  setInterval(check, Math.max(2, CFG.checkSeconds) * 1000);

  // v13: when the tab is hidden for a while, drop cached mod content (comes back when you return)
  var hiddenAt = 0;
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) hiddenAt = Date.now();
    else if (hiddenAt && Date.now() - hiddenAt > 60000) { trimMods(); hiddenAt = 0; }
  });

  window.RRMem = { config: CFG, report: report, heap: heap, gpu: gpu, trim: trimMods, stepDown: stepDown, check: check, save: save };

  function term() {
    var T = window.RRTerminal; if (!T || !T.cmd) return false;
    T.cmd('mem', 'mem [status|trim|guard on|off|budget <MB|auto>]', 'v13 memory report and memory guard', function (a) {
      a = a || []; var c = (a[0] || 'status').toLowerCase();
      if (c === 'trim') { var n = trimMods(); T.print('Freed ' + n + ' billboard/vegetation cells, cleared file cache and idle videos.'); }
      else if (c === 'guard') { CFG.guard = (a[1] || 'on').toLowerCase() !== 'off'; save(); T.print('Memory guard ' + (CFG.guard ? 'ON' : 'off')); }
      else if (c === 'budget') { CFG.budgetMB = (a[1] || 'auto') === 'auto' ? 0 : Math.max(256, +a[1] || 0); save(); T.print('Budget ' + (CFG.budgetMB ? CFG.budgetMB + ' MB' : 'auto (70% of heap limit)')); }
      report().forEach(function (l) { T.print(l); });
    });
    // "perf mem" is handled inside rr-perf.js
    return true;
  }
  if (!term()) { var tries = 0, iv = setInterval(function () { if (term() || ++tries > 40) clearInterval(iv); }, 300); }
})();
