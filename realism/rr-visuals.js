/* rr-visuals.js  v31  —  sun shadows, texture sharpening and light balance
 *
 * What it does (all at run time, game.js untouched):
 *  - Turns on the renderer's shadow map and makes the sun cast real shadows (map size per quality).
 *  - Marks opaque world meshes, peds and cars as shadow casters / receivers (throttled, capped walk).
 *  - The world's baked-lit "native surface" shader ignores three.js lights, so a guarded patch adds the
 *    sun shadow term to it (only when the shader has the standard shadow chunks; otherwise skipped).
 *  - Sharpens textures: linear magnification, trilinear mipmaps, high anisotropy. This removes most of
 *    the pixelated / shimmering look on roads and walls. It cannot add detail a texture doesn't have:
 *    for brand new road textures import your own pack with the `roads import` terminal command.
 *  - Optional sun/ambient balance so shadows read without crushing the scene.
 *
 * Settings: localStorage 'rr.visuals.v1'. API: window.RRVisuals. Terminal: `visuals ...`.
 * Not verified on a real GPU from this build; every step is wrapped so a failure turns that part off.
 */
(function () {
  'use strict';
  if (window.RRVisuals) return;

  var KEY = 'rr.visuals.v1';
  var PRESETS = {
    off:      { shadows: false, shadowMap: 1024, nativeShadows: false, shadowStrength: 0.0,  textures: false, aniso: 1,  balance: false },
    low:      { shadows: false, shadowMap: 1024, nativeShadows: false, shadowStrength: 0.45, textures: true,  aniso: 4,  balance: false },
    balanced: { shadows: true,  shadowMap: 1024, nativeShadows: true,  shadowStrength: 0.5,  textures: true,  aniso: 8,  balance: true },
    high:     { shadows: true,  shadowMap: 2048, nativeShadows: true,  shadowStrength: 0.55, textures: true,  aniso: 16, balance: true },
    ultra:    { shadows: true,  shadowMap: 4096, nativeShadows: true,  shadowStrength: 0.6,  textures: true,  aniso: 16, balance: true }
  };
  var DEF = Object.assign({ preset: 'balanced', autoLowEnd: true, version: '1.0' }, PRESETS.balanced);
  var S = load();
  var st = { applied: false, shadowsOn: false, casters: 0, nativePatched: 0, nativeSkipped: 0, textures: 0, errors: [], lowEnd: false };

  function load() {
    try { var o = JSON.parse(localStorage.getItem(KEY) || 'null'); if (o && typeof o === 'object') return Object.assign({}, DEF, o); } catch (e) { }
    return Object.assign({}, DEF);
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { } }
  function err(where, e) { if (st.errors.length < 10) st.errors.push(where + ': ' + (e && e.message || e)); }
  function R() { try { var a = window.__WG_API; return a && a.render && a.render(); } catch (e) { return null; } }

  // potato / low engine presets keep shadows off unless the player forces them
  function lowEnd() {
    try { var p = window.__RR_PERF, b = p && p.get && p.get(); return !!(b && (b.preset === 'potato' || b.preset === 'low')); } catch (e) { return false; }
  }
  function wantShadows() { st.lowEnd = S.autoLowEnd && lowEnd(); return !!S.shadows && !st.lowEnd; }

  // ------------------------------------------------------------ shadows
  var lastMap = 0;
  function applyShadows(r) {
    var ren = r.renderer, L = r.lighting, sun = L && L.sun, on = wantShadows();
    if (!ren || !ren.shadowMap) return;
    try {
      if (ren.shadowMap.enabled !== on) { ren.shadowMap.enabled = on; ren.shadowMap.needsUpdate = true; dirtyAll = true; }
      if (on) { ren.shadowMap.type = 2; ren.shadowMap.autoUpdate = true; }
      if (sun && sun.shadow) {
        sun.castShadow = on;
        var sz = Math.max(512, Math.min(4096, S.shadowMap | 0));
        try { var mx = ren.capabilities && ren.capabilities.maxTextureSize; if (mx) sz = Math.min(sz, mx); } catch (e) { }
        if (sun.shadow.mapSize && (sun.shadow.mapSize.x !== sz || lastMap !== sz)) {
          sun.shadow.mapSize.set(sz, sz);
          if (sun.shadow.map) { try { sun.shadow.map.dispose(); } catch (e) { } sun.shadow.map = null; }
          lastMap = sz;
        }
        sun.shadow.bias = -8e-5; sun.shadow.normalBias = 0.025;
        if ('radius' in sun.shadow) sun.shadow.radius = 2;
      }
      st.shadowsOn = on;
    } catch (e) { err('shadows', e); }
  }

  function isSkippable(o, m) {
    if (!m) return true;
    if (m.transparent || m.depthWrite === false) return true;
    var n = (o.name || '') + ' ' + (m.name || '');
    return /sky|cloud|water|sea|ocean|sun|moon|star|glass|corona|light|shadow/i.test(n);
  }

  // add the sun shadow term to the baked-lit native surface shader
  function patchNative(m) {
    if (!m || m._rrShadowPatched || !m.userData || !m.userData.nativeSurface) return;
    m._rrShadowPatched = true;
    var prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey;
    m.onBeforeCompile = function (sh, ren) {
      if (prev) prev.call(this, sh, ren);
      if (!S.nativeShadows) return;
      try {
        var fs = sh.fragmentShader, vs = sh.vertexShader;
        if (fs.indexOf('shadowmap_pars_fragment') < 0 || vs.indexOf('shadowmap_vertex') < 0) { st.nativeSkipped++; return; }
        if (fs.indexOf('shadowmask_pars_fragment') < 0) fs = fs.replace('#include <shadowmap_pars_fragment>', '#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>');
        var term = '\n#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0\n  outgoingLight *= mix( 1.0, getShadowMask(), rrShadowStrength );\n#endif\n';
        var anchor = fs.indexOf('#include <opaque_fragment>') >= 0 ? '#include <opaque_fragment>' : (fs.indexOf('#include <output_fragment>') >= 0 ? '#include <output_fragment>' : null);
        if (!anchor) { st.nativeSkipped++; return; }
        fs = fs.replace(anchor, term + anchor);
        fs = 'uniform float rrShadowStrength;\n' + fs;
        sh.uniforms.rrShadowStrength = shadowUniform;
        sh.fragmentShader = fs; st.nativePatched++;
      } catch (e) { err('native', e); }
    };
    m.customProgramCacheKey = function () { return (prevKey ? prevKey.call(this) : '') + (S.nativeShadows ? '-rrsh1' : ''); };
    m.needsUpdate = true;
  }
  var shadowUniform = { value: 0.5 };

  var dirtyAll = false;
  function walkMeshes(r) {
    var sc = r.scene; if (!sc) return;
    var on = st.shadowsOn, n = 0, cast = 0;
    shadowUniform.value = Math.max(0, Math.min(1, +S.shadowStrength || 0));
    sc.traverse(function (o) {
      if (n > 6000 || !o.isMesh || o.isSprite || o.isPoints || o.isLine) return; n++;
      var ms = Array.isArray(o.material) ? o.material : [o.material], skip = false;
      for (var i = 0; i < ms.length; i++) if (isSkippable(o, ms[i])) { skip = true; break; }
      if (skip) return;
      if (o._rrShadow !== on || dirtyAll) {
        if (o._rrOrigCast === undefined) { o._rrOrigCast = o.castShadow; o._rrOrigRecv = o.receiveShadow; }
        o.castShadow = on ? true : o._rrOrigCast; o.receiveShadow = on ? true : o._rrOrigRecv; o._rrShadow = on;
        for (var j = 0; j < ms.length; j++) { if (on && S.nativeShadows) patchNative(ms[j]); ms[j].needsUpdate = true; }
      }
      if (o.castShadow) cast++;
    });
    st.casters = cast; dirtyAll = false;
  }

  // ------------------------------------------------------------ textures
  var seenTex = typeof WeakSet !== 'undefined' ? new WeakSet() : null, texGen = 0;
  function sharpen(t, ren) {
    if (!t || t.isDataTexture || t.isRenderTargetTexture || t.isVideoTexture || t.isCubeTexture) return false;
    var changed = false, mip = t.mipmaps && t.mipmaps.length > 1;
    var img = t.image, isImg = img && img.width && img.height && !t.isCompressedTexture && !(img.data);
    var mag = 1006, min = mip ? 1008 : (isImg ? 1008 : 1006);
    if (isImg && !mip && !t.generateMipmaps) { t.generateMipmaps = true; changed = true; }
    if (t.magFilter !== mag) { t.magFilter = mag; changed = true; }
    if (t.minFilter !== min) { t.minFilter = min; changed = true; }
    var max = 16; try { max = ren.capabilities.getMaxAnisotropy(); } catch (e) { }
    var an = Math.max(1, Math.min(max, S.aniso | 0));
    if (t.anisotropy !== an) { t.anisotropy = an; changed = true; }
    if (changed) t.needsUpdate = true;
    return changed;
  }
  function walkTextures(r) {
    if (!S.textures || !seenTex || !r.scene) return;
    if (texGen !== (S.aniso | 0)) { seenTex = new WeakSet(); texGen = S.aniso | 0; }
    var n = 0;
    r.scene.traverse(function (o) {
      if (n > 600) return; var ms = o.material; if (!ms) return;
      (Array.isArray(ms) ? ms : [ms]).forEach(function (m) {
        ['map', 'normalMap', 'roughnessMap', 'emissiveMap', 'aoMap', 'lightMap'].forEach(function (k) {
          var t = m && m[k]; if (!t || seenTex.has(t)) return; seenTex.add(t);
          try { if (sharpen(t, r.renderer)) { n++; st.textures++; } } catch (e) { err('texture', e); }
        });
      });
    });
  }

  // ------------------------------------------------------------ light balance
  var base = null;
  function balance(r) {
    var L = r.lighting; if (!L || !L.sun || !L.ambient) return;
    if (!base) base = { sun: L.sun.intensity, amb: L.ambient.intensity };
    // the game re-sets intensities for time of day; scale relative to what it set this frame
    if (S.balance && st.shadowsOn) {
      if (L.sun._rrSet !== L.sun.intensity) { L.sun.intensity *= 1.12; L.sun._rrSet = L.sun.intensity; }
      if (L.ambient._rrSet !== L.ambient.intensity) { L.ambient.intensity *= 0.92; L.ambient._rrSet = L.ambient.intensity; }
    }
  }

  // ------------------------------------------------------------ loop
  var tick = 0;
  function step() {
    var r = R(); if (!r || !r.renderer || !r.scene) return;
    try { applyShadows(r); } catch (e) { err('apply', e); }
    try { if (dirtyAll || tick % 2 === 0) walkMeshes(r); } catch (e) { err('meshes', e); }
    try { walkTextures(r); } catch (e) { err('textures', e); }
    try { balance(r); } catch (e) { err('balance', e); }
    st.applied = true; tick++;
  }
  var timer = setInterval(step, 1500);

  // ------------------------------------------------------------ API
  function set(k, v) {
    if (typeof k === 'object') { Object.keys(k).forEach(function (x) { S[x] = k[x]; }); }
    else S[k] = v;
    if (k !== 'preset' && typeof k !== 'object') S.preset = 'custom';
    dirtyAll = true; save(); step();
  }
  function preset(name) {
    if (!PRESETS[name]) return false;
    Object.assign(S, PRESETS[name], { preset: name }); dirtyAll = true;
    if (name === 'off' && seenTex) seenTex = new WeakSet();
    save(); step(); return true;
  }
  function status() {
    return { preset: S.preset, shadows: st.shadowsOn, heldOffByLowEndPreset: st.lowEnd, shadowMap: S.shadowMap, casters: st.casters,
      worldShaderPatched: st.nativePatched, worldShaderSkipped: st.nativeSkipped, texturesSharpened: st.textures, errors: st.errors.slice() };
  }
  window.RRVisuals = {
    get: function (k) { return k ? S[k] : Object.assign({}, S); }, set: set, preset: preset, presets: Object.keys(PRESETS), status: status, refresh: function () { dirtyAll = true; step(); },
    toggles: [['shadows', 'Sun shadows'], ['nativeShadows', 'Shadows on streets & buildings'], ['textures', 'Sharp textures (fix pixelation)'], ['balance', 'Sun / ambient balance'], ['autoLowEnd', 'Keep shadows off on Potato/Low']],
    sliders: [['shadowStrength', 'Shadow darkness', 0, 1, 0.05], ['aniso', 'Texture filtering (x)', 1, 16, 1]],
    maps: [[1024, '1024'], [2048, '2048'], [4096, '4096']],
    _sharpen: sharpen, _patchNative: patchNative, _step: step, _stop: function () { clearInterval(timer); }
  };

  // ------------------------------------------------------------ terminal
  function term() {
    var T = window.RRTerminal; if (!T || !T.cmd) return false;
    T.cmd('visuals vis', 'visuals [off|low|balanced|high|ultra|status|shadows on|off|textures on|off|map 1024|2048|4096|dark 0-1]', 'Shadows, sharp textures and lighting balance', function (a) {
      a = a || []; var c = (a[0] || 'status').toLowerCase();
      if (PRESETS[c]) { preset(c); return T.print('Visuals preset: ' + c); }
      if (c === 'shadows' || c === 'textures' || c === 'balance') { set(c, a[1] !== 'off'); return T.print(c + ' ' + (S[c] ? 'on' : 'off')); }
      if (c === 'map' && +a[1]) { set('shadowMap', +a[1]); return T.print('Shadow map ' + S.shadowMap); }
      if (c === 'dark' && a[1] != null) { set('shadowStrength', Math.max(0, Math.min(1, +a[1]))); return T.print('Shadow darkness ' + S.shadowStrength); }
      T.print(JSON.stringify(status()));
    });
    return true;
  }
  if (!term()) { var tries = 0, iv = setInterval(function () { if (term() || ++tries > 40) clearInterval(iv); }, 250); }
})();
