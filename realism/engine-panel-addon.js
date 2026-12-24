// =====================================================================
// REALISM ROLEPLAY ENGINE  ·  engine layer + settings panel
// Brings the systems of WebGameEngine (github.com/Anonymous666064/WebGameEngine)
// into the game and gives the whole engine one settings panel:
//   Settings > "Realism Roleplay Engine"  ·  hotkey: F1  ·  console: RREngine.open()
//
// Ported from WebGameEngine (src/main.js):
//   - quality presets + auto-quality controller (fps < 40 for 1.5 s -> lower,
//     fps > 57 for 4 s -> raise; render scale first, then the quality level)
//   - render scale on top of the device pixel ratio
//   - view-distance streaming idea -> distance culling of far scene objects
//   - shadow map sizes per quality (512 / 1024 / 2048 / 4096)
//   - wind vector pushing physics bodies
// New:
//   - distance + detail culling (time sliced, restores everything when off)
//   - physics layer on Rapier: gravity, solver iterations, CCD substeps,
//     speed based downforce, roll stability assist, wind on vehicles
//   - one panel for quality, render distance, culling, NPCs, lighting,
//     physics, driving, time and weather, with presets, export and import
// It sits on top of the compiled renderer and Rapier world; it does not
// replace the GTA map/model loader.
// =====================================================================
(() => {
  'use strict';
  if (window.RREngine) return;
  const KEY = 'rr.engine.v1';
  const VERSION = '1.1.0';
  const W = () => window.__WG;

  // ------------------------------------------------------------- settings
  const D = {
    // quality
    preset: 'auto',          // auto | low | medium | high | ultra (handled by WebGTAPerf)
    autoQuality: true,       // WebGameEngine controller
    targetFps: 60,
    renderScale: 1,          // 0.5 .. 1
    maxPixelRatio: 2,
    fpsMeter: false,
    // render distance
    drawDistance: 0,         // 0 = use preset
    farClip: 0,              // metres, 0 = game default
    fogScale: 1,             // multiplies scene fog distance
    // culling
    culling: false,          // off by default since 1.1.0 (hiding meshes caused flicker)
    cullDistance: 450,       // metres
    detailCulling: false,
    detailRadius: 2.5,       // objects smaller than this (m) ...
    detailDistance: 140,     // ... are hidden past this distance (m)
    forceFrustum: false,
    // NPCs
    npcs: true,
    density: 0,              // 0 = use preset, else 0.05 .. 1.5
    pedVariety: 16,
    // lighting / effects
    shadows: 'preset',       // preset | on | off
    shadowSize: 0,           // 0 = game default, else 512..4096
    reflections: 'preset',   // preset | on | off
    effects: 'preset',       // preset | low | medium | high | veryHigh
    exposure: 1,
    // physics
    physics: true,
    gravity: 1,              // x game gravity
    solverIterations: 0,     // 0 = game default
    ccdSubsteps: 0,          // 0 = game default
    downforce: 0,            // 0 .. 2 (vehicle feel now lives in RRVehicle)
    stability: 0,            // 0 .. 1
    wind: 0,                 // 0 .. 1
    windDir: 45,             // degrees
    // world
    timeSpeed: -1,           // -1 = leave realism-addon setting
    freezeTime: false,
    weather: 'auto',
    // frame pacing
    fpsCap: 0,               // 0 = uncapped (bundle used to force 30 fps), else 30 / 60
  };
  // keys reset once when upgrading from 1.0.x (old defaults caused flicker / double forces)
  const RESET_110 = ['culling', 'detailCulling', 'forceFrustum', 'downforce', 'stability', 'wind', 'autoQuality'];
  let S = { ...D };
  try { Object.assign(S, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch {}
  if (S._v !== '1.1') { for (const k of RESET_110) S[k] = D[k]; S._v = '1.1'; }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
  save();
  // The game bundle used to cap drawing at 30 fps (frameLimiter). The build patches that out and
  // reads globalThis.__RR_FPS_CAP instead; also clear the stored flag so stock code paths agree.
  function applyFpsCap() {
    window.__RR_FPS_CAP = S.fpsCap > 0 ? S.fpsCap : undefined;
    try { const k = 'grove-display-v1', o = JSON.parse(localStorage.getItem(k) || '{}'); if (o.frameLimiter !== false) { o.frameLimiter = false; localStorage.setItem(k, JSON.stringify(o)); } } catch {}
  }
  applyFpsCap();
  // one place that touches the canvas resolution, and only when it really changes
  let prNow = 0;
  function setPR(r, v) {
    if (window.__RR_PERF) return false; // v6: rr-perf / the game's perf budget owns the resolution
    v = +v.toFixed(2); if (Math.abs(v - prNow) < 0.04) return false;
    prNow = v; try { r.setPixelRatio(v); } catch {} return true;
  }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const warnOnce = (k, e) => { if (warnOnce[k]) return; warnOnce[k] = 1; try { console.warn('[RREngine]', k, e); } catch {} };

  // ------------------------------------------------------------- quality
  const LEVELS = ['low', 'medium', 'high', 'ultra'];
  const SHADOW_SIZE = { low: 512, medium: 1024, high: 2048, ultra: 4096 };
  const P = () => window.WebGTAPerf;
  const levelNow = () => { const p = P(); return (p && p.level) || 'high'; };

  let presetApplied = null; // last preset this layer pushed; auto quality may move the level in between
  function applyPerf() {
    const p = P();
    if (!p) applyQualityDirect();
    else try {
      if (p.settings) {
        p.settings.targetFps = S.targetFps; p.settings.maxPixelRatio = S.maxPixelRatio;
        p.settings.adaptive = false; // this panel is the only resolution controller
        try { localStorage.setItem('wg-perf-v1', JSON.stringify(p.settings)); } catch {}
      }
      if (presetApplied !== S.preset) { presetApplied = S.preset; if (!p.settings || p.settings.level !== S.preset) p.set(S.preset); }
      if (p.setMeter) p.setMeter(!!S.fpsMeter);
      p.override('drawDistance', S.drawDistance > 0 ? S.drawDistance : null);
      p.override('density', !S.npcs ? 0 : S.density > 0 ? S.density : null);
      p.override('shadows', S.shadows === 'preset' ? null : S.shadows === 'on');
      p.override('reflections', S.reflections === 'preset' ? null : S.reflections === 'on');
      p.override('effects', S.effects === 'preset' ? null : S.effects);
      AQ.scale = Math.min(AQ.scale, S.renderScale);
      if (p.setScale) p.setScale(AQ.scale);
    } catch (e) { warnOnce('perf', e); }
    const RR = window.RR;
    if (RR) {
      try { RR.config.targetFps = S.targetFps; if (RR.config.governor) RR.governor.enable(false); } catch (e) { warnOnce('governor', e); }
    }
  }
  // fallback when perf-addon is missing
  function applyQualityDirect() {
    const q = window.__WG_Q || (window.__WG_Q = {});
    if (S.drawDistance > 0) q.drawDistance = S.drawDistance;
    q.density = !S.npcs ? 0 : S.density > 0 ? S.density : (q.density ?? 1);
    if (S.shadows !== 'preset') q.shadows = S.shadows === 'on';
    if (S.reflections !== 'preset') q.reflections = S.reflections === 'on';
    if (S.effects !== 'preset') q.effects = S.effects;
    try { window.__WG_applyQuality?.(); } catch {}
    const r = W()?.renderer;
    if (r) setPR(r, Math.min(window.devicePixelRatio || 1, S.maxPixelRatio) * Math.min(AQ.scale, S.renderScale));
  }

  // WebGameEngine auto-quality controller (main.js), every 0.5 s:
  //   fps < 40 -> slow++ ; fps > 57 -> fast++ ; else reset
  //   slow >= 3: renderScale -= 0.15 (down to 0.6) else quality - 1
  //   fast >= 8: renderScale += 0.1 (up to 1)      else quality + 1
  // Thresholds scale with the target FPS (40/60 and 57/60 of it).
  const AQ = { frames: 0, acc: 0, fps: 0, slowT: 0, fastT: 0, scale: 1, history: [] };
  function autoQualityTick(dtMs) {
    AQ.frames++; AQ.acc += dtMs;
    if (AQ.acc < 500) return;
    AQ.fps = AQ.frames * 1000 / AQ.acc; AQ.frames = 0; AQ.acc = 0;
    if (!S.autoQuality || window.__RR_PERF) return;
    const w = W(); if (!w || !w.renderer || w.menuOpen || document.hidden || ui) return;
    const tgt = S.fpsCap > 0 ? Math.min(S.fpsCap, S.targetFps) : S.targetFps;
    const lo = tgt * (40 / 60), hi = tgt * (57 / 60);
    if (AQ.fps < lo) { AQ.slowT++; AQ.fastT = 0; } else if (AQ.fps > hi) { AQ.fastT++; AQ.slowT = 0; } else { AQ.slowT = 0; AQ.fastT = 0; }
    // 1.1.0: resolution only (switching presets rebuilt shadows/materials = visible flashes),
    // needs 3 s of low fps to step down and 10 s of headroom to step up, 4 s apart at least.
    const t = performance.now(); if (t - (AQ.lastChange || -1e9) < 4000) return;
    if (AQ.slowT >= 6) {
      AQ.slowT = 0;
      if (AQ.scale > 0.6) { setAutoScale(Math.max(0.6, AQ.scale - 0.1)); AQ.lastChange = t; }
    } else if (AQ.fastT >= 20) {
      AQ.fastT = 0;
      if (AQ.scale < S.renderScale) { setAutoScale(Math.min(S.renderScale, AQ.scale + 0.1)); AQ.lastChange = t; }
    }
  }
  function setAutoScale(s) {
    AQ.scale = clamp(+s.toFixed(2), Math.min(0.6, S.renderScale), S.renderScale);
    const p = P();
    if (p && p.setScale) p.setScale(AQ.scale);
    else { const r = W()?.renderer; if (r) setPR(r, Math.min(window.devicePixelRatio || 1, S.maxPixelRatio) * AQ.scale); }
    log('scale ' + AQ.scale);
  }
  function log(m) { AQ.history.push({ t: Math.round(performance.now() / 1000), fps: Math.round(AQ.fps), m }); if (AQ.history.length > 20) AQ.history.shift(); }

  // ------------------------------------------------------------- render distance / lighting
  let camBase = null, fogBase = null, expoBase = null;
  function applyView() {
    const w = W(); if (!w) return;
    const cam = w.camera, scene = w.scene, r = w.renderer;
    if (cam && 'far' in cam) {
      if (camBase == null) camBase = cam.far;
      const want = S.farClip > 0 ? S.farClip : camBase;
      if (Math.abs(cam.far - want) > 0.5) { cam.far = want; try { cam.updateProjectionMatrix(); } catch {} }
    }
    const f = scene && scene.fog;
    if (f) {
      if (!fogBase || fogBase.fog !== f) fogBase = { fog: f, near: f.near, far: f.far, density: f.density };
      if ('far' in f && fogBase.far != null) { const want = fogBase.far * S.fogScale; if (Math.abs(f.far - want) > 0.5) f.far = want; if (fogBase.near != null) f.near = fogBase.near * S.fogScale; }
      else if ('density' in f && fogBase.density != null) f.density = fogBase.density / Math.max(0.1, S.fogScale);
      fogBase.far = fogBase.far; // keep
    }
    if (r && 'toneMappingExposure' in r) {
      if (expoBase == null) expoBase = r.toneMappingExposure || 1;
      const want = expoBase * S.exposure; if (Math.abs(r.toneMappingExposure - want) > 0.001) r.toneMappingExposure = want;
    }
  }
  // fog is rewritten by weather each frame in some builds: remember the game's own value
  // when it changes underneath us, so the multiplier keeps working.
  function trackFog() {
    const f = W()?.scene?.fog; if (!f || !fogBase || fogBase.fog !== f || !('far' in f)) return;
    const mine = fogBase.far * S.fogScale; if (Math.abs(f.far - mine) > 1) fogBase.far = f.far, fogBase.near = f.near;
  }
  let shadowFor = null;
  function applyShadowSize() {
    const scene = W()?.scene; if (!scene) return;
    const size = S.shadowSize > 0 ? S.shadowSize : (S.shadowSize === 0 ? null : SHADOW_SIZE[levelNow()]);
    if (!size || shadowFor === size + ':' + scene.uuid) return;
    let n = 0;
    try {
      scene.traverse(o => {
        if (!o.isLight || !o.castShadow || !o.shadow || !o.shadow.mapSize) return;
        if (o.shadow.mapSize.x === size) return;
        o.shadow.mapSize.set(size, size);
        if (o.shadow.map) { try { o.shadow.map.dispose(); } catch {} o.shadow.map = null; }
        n++;
      });
      shadowFor = size + ':' + scene.uuid;
    } catch (e) { warnOnce('shadow', e); }
    return n;
  }

  // ------------------------------------------------------------- culling
  // Distance culling: meshes whose bounding sphere is entirely farther than
  // cullDistance are hidden. Detail culling: small meshes past detailDistance.
  // Only objects this layer hid are shown again; nothing else is touched.
  const C = { list: [], i: 0, hidden: new Set(), lastCollect: 0, visible: 0, checked: 0, perFrame: 600 };
  const tmp = { x: 0, y: 0, z: 0 };
  function sphereOf(o) {
    const g = o.geometry; if (!g) return null;
    if (!g.boundingSphere) { try { g.computeBoundingSphere(); } catch { return null; } }
    const bs = g.boundingSphere; if (!bs) return null;
    const e = o.matrixWorld && o.matrixWorld.elements; if (!e) return null;
    const c = bs.center;
    tmp.x = e[0] * c.x + e[4] * c.y + e[8] * c.z + e[12];
    tmp.y = e[1] * c.x + e[5] * c.y + e[9] * c.z + e[13];
    tmp.z = e[2] * c.x + e[6] * c.y + e[10] * c.z + e[14];
    const sx = Math.hypot(e[0], e[1], e[2]), sy = Math.hypot(e[4], e[5], e[6]), sz = Math.hypot(e[8], e[9], e[10]);
    return bs.radius * Math.max(sx, sy, sz);
  }
  function collect(scene) {
    const list = [];
    scene.traverse(o => {
      if (!(o.isMesh || o.isInstancedMesh || o.isPoints || o.isLine)) return;
      if (o.isSkinnedMesh || o.isInstancedMesh) return;        // peds and instanced grass/trees stay with the game
      if (o.frustumCulled === false && !C.hidden.has(o)) return; // sky domes, HUD helpers
      if (o.userData && o.userData.rrNoCull) return;
      list.push(o);
    });
    C.list = list; C.i = 0; C.lastCollect = performance.now();
  }
  function cullFrame() {
    const w = W(); const scene = w?.scene, cam = w?.camera; if (!scene || !cam) return;
    if (!S.culling && !S.detailCulling) { if (C.hidden.size) restoreCulling(); return; }
    if (!C.list.length || performance.now() - C.lastCollect > 3000) collect(scene);
    const ce = cam.matrixWorld && cam.matrixWorld.elements, cp = cam.position || { x: 0, y: 0, z: 0 };
    const cx = ce ? ce[12] : cp.x, cy = ce ? ce[13] : cp.y, cz = ce ? ce[14] : cp.z;
    const far2 = S.culling ? S.cullDistance : Infinity;
    const det = S.detailCulling ? S.detailDistance : Infinity;
    const n = Math.min(C.list.length, C.perFrame);
    for (let k = 0; k < n; k++) {
      if (C.i >= C.list.length) C.i = 0;
      const o = C.list[C.i++];
      if (!o.parent) { C.hidden.delete(o); continue; }
      if (S.forceFrustum && o.frustumCulled === false && !o.isLine) o.frustumCulled = true;
      const r = sphereOf(o); if (r == null) continue;
      if (r > 250) { if (C.hidden.has(o)) { o.visible = true; C.hidden.delete(o); } continue; } // terrain / big chunks
      const d = Math.hypot(tmp.x - cx, tmp.y - cy, tmp.z - cz) - r;
      const hide = d > far2 || (r < S.detailRadius && d > det);
      if (hide) { if (o.visible) { o.visible = false; C.hidden.add(o); } }
      else if (C.hidden.has(o)) { o.visible = true; C.hidden.delete(o); }
    }
    C.checked = C.list.length;
  }
  function restoreCulling() { for (const o of C.hidden) { try { o.visible = true; } catch {} } C.hidden.clear(); }

  // ------------------------------------------------------------- physics
  const rapierWorld = () => W()?.sim?.world || null;
  let phyBase = null;
  function applyPhysicsParams() {
    const world = rapierWorld(); if (!world) return false;
    try {
      const ip = world.integrationParameters;
      if (!phyBase || phyBase.world !== world) {
        const g = world.gravity || { x: 0, y: -9.81, z: 0 };
        phyBase = { world, g: { x: g.x, y: g.y, z: g.z }, iters: ip?.numSolverIterations, ccd: ip?.maxCcdSubsteps };
      }
      const m = S.physics ? S.gravity : 1, g = phyBase.g;
      world.gravity = { x: g.x * m, y: g.y * m, z: g.z * m };
      if (ip) {
        if (phyBase.iters != null) ip.numSolverIterations = S.physics && S.solverIterations > 0 ? S.solverIterations : phyBase.iters;
        if (phyBase.ccd != null) ip.maxCcdSubsteps = S.physics && S.ccdSubsteps > 0 ? S.ccdSubsteps : phyBase.ccd;
      }
      return true;
    } catch (e) { warnOnce('physics params', e); return false; }
  }
  const carBody = c => c?.car?.body || c?.body || null;
  function playerVehicle() { const w = W(); return w?.fleet?.occupied || w?.worldCar?.occupied || w?.fleet?.occupiedBike || null; }
  // fixed step (WebGameEngine STEP = 1/60) accumulator for the force layer
  const STEP = 1 / 60; let accT = 0;
  function physicsFrame(dt) {
    if (!S.physics) return;
    accT = Math.min(accT + dt, STEP * 5);
    const body = carBody(playerVehicle()); if (!body || typeof body.linvel !== 'function') { accT = 0; return; }
    while (accT >= STEP) { accT -= STEP; stepVehicle(body, STEP); }
  }
  function upVec() {
    const g = phyBase?.g || rapierWorld()?.gravity || { x: 0, y: -9.81, z: 0 };
    const l = Math.hypot(g.x, g.y, g.z) || 1; return { x: -g.x / l, y: -g.y / l, z: -g.z / l };
  }
  function stepVehicle(body, h) {
    try {
      const v = body.linvel(); const up = upVec();
      const mass = typeof body.mass === 'function' ? body.mass() : 1200;
      const vu = v.x * up.x + v.y * up.y + v.z * up.z;
      const hx = v.x - up.x * vu, hy = v.y - up.y * vu, hz = v.z - up.z * vu;
      const speed = Math.hypot(hx, hy, hz);
      // downforce ~ speed^2 (about 0.35 g at 40 m/s with downforce 1)
      if (S.downforce > 0 && speed > 5) {
        const f = S.downforce * 0.0021 * speed * speed * mass * h;
        body.applyImpulse({ x: -up.x * f, y: -up.y * f, z: -up.z * f }, true);
      }
      // roll / flip stability: damp spin around the horizontal axes
      if (S.stability > 0 && typeof body.angvel === 'function' && typeof body.setAngvel === 'function') {
        const a = body.angvel(); const au = a.x * up.x + a.y * up.y + a.z * up.z;
        const k = 1 - clamp(S.stability * 2.2 * h, 0, 0.2);
        body.setAngvel({ x: up.x * au + (a.x - up.x * au) * k, y: up.y * au + (a.y - up.y * au) * k, z: up.z * au + (a.z - up.z * au) * k }, true);
      }
      // wind (WebGameEngine wind.vec pushing bodies), stronger with less speed relative to it
      if (S.wind > 0) {
        const t = performance.now() / 1000, gust = 0.6 + 0.4 * Math.sin(t * 0.7) * Math.sin(t * 0.23 + 1);
        const rad = S.windDir * Math.PI / 180; let wx = Math.cos(rad), wz = Math.sin(rad);
        // project the wind on the ground plane
        const wu = wx * up.x + wz * up.z; wx -= up.x * wu; wz -= up.z * wu;
        const f = S.wind * gust * 0.9 * mass * h; // up to ~0.09 g at full wind
        body.applyImpulse({ x: wx * f, y: 0, z: wz * f }, true);
      }
    } catch (e) { warnOnce('vehicle physics', e); }
  }

  // ------------------------------------------------------------- driving (driving-addon)
  const DRIVE_KEYS = [['accel', 'Acceleration', 0.3, 1.5], ['bikeAccel', 'Bike acceleration', 0.3, 1.5], ['topSpeed', 'Top speed', 0.5, 1.3], ['brake', 'Brakes', 0.3, 1.5], ['grip', 'Grip', 0.5, 1.3], ['slide', 'Slide when grip breaks', 0.5, 2], ['drag', 'Air drag', 0.5, 2], ['steerHigh', 'Steering at high speed', 0.2, 1]];
  const drv = () => window.WebGTADriving;
  const DRIVE_DEF = { enabled: true, accel: 0.78, topSpeed: 0.95, brake: 0.8, grip: 0.9, slide: 1.15, drag: 1.12, steerHigh: 0.5, bikeAccel: 0.85 };
  // driving-addon exports its live settings object; change it in place and save it under its own key
  function driveSet(k, v) { const d = drv(); if (!d || !d.settings) return false; if (d.set) d.set(k, v); else { d.settings[k] = v; try { localStorage.setItem('webgta.driving.v1', JSON.stringify(d.settings)); } catch {} } return true; }
  function driveReset() { for (const k in DRIVE_DEF) driveSet(k, DRIVE_DEF[k]); }

  // ------------------------------------------------------------- world
  function applyWorld() {
    const T = window.RealismTime; if (!T) return;
    try {
      if (S.freezeTime) T.pause(); else if (T.isPaused && T.isPaused() && applyWorld.froze) T.resume();
      applyWorld.froze = S.freezeTime;
      if (S.timeSpeed >= 0) T.setSpeed(S.timeSpeed);
      if (S.weather === 'auto') { if (applyWorld.w && applyWorld.w !== 'auto') T.setAutoWeather(true); }
      else if (T.getWeather() !== S.weather || applyWorld.w !== S.weather) T.setWeather(S.weather);
      applyWorld.w = S.weather;
    } catch (e) { warnOnce('world', e); }
  }
  function applyNpcs() {
    const L = window.RRLife;
    try { if (L && L.set && S.pedVariety && L.status && L.status().pedSlots !== S.pedVariety) L.set('pedSlots', S.pedVariety); } catch (e) { warnOnce('npcs', e); }
  }

  // ------------------------------------------------------------- apply all
  function applyAll() { applyFpsCap(); applyPerf(); applyView(); shadowFor = null; applyShadowSize(); applyPhysicsParams(); applyWorld(); applyNpcs(); if (!S.culling && !S.detailCulling) restoreCulling(); }

  // ------------------------------------------------------------- loop
  let lastT = 0;
  function frame() {
    const t = performance.now(); const dtMs = lastT ? Math.min(250, t - lastT) : 16.7; lastT = t;
    try { autoQualityTick(dtMs); } catch (e) { warnOnce('aq', e); }
    if (!W()) return;
    try { cullFrame(); } catch (e) { warnOnce('cull', e); }
    try { physicsFrame(dtMs / 1000); } catch (e) { warnOnce('phys', e); }
  }
  function slow() { try { applyView(); trackFog(); applyShadowSize(); if (S.physics) applyPhysicsParams(); } catch (e) { warnOnce('slow', e); } if (ui) refreshStats(); }
  function start() {
    const RR = window.RR;
    if (RR && RR.onFrame) { RR.onFrame(frame, { priority: 'high', name: 'rr-engine-panel' }); RR.every(1000, slow, { priority: 'low', name: 'rr-engine-panel:slow' }); }
    else { const loop = () => { requestAnimationFrame(loop); frame(); }; requestAnimationFrame(loop); setInterval(slow, 1000); }
    let tries = 0;
    const wait = setInterval(() => { if ((W() && W().renderer) || ++tries > 600) { clearInterval(wait); applyAll(); } }, 300);
    window.addEventListener('webgta:ready', () => setTimeout(applyAll, 600));
  }

  // ------------------------------------------------------------- panel
  let ui = null, statsEl = null;
  const CSS = `
#rre{position:fixed;inset:0;z-index:100000;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.55);font:13px/1.35 system-ui,Segoe UI,Arial,sans-serif;color:#eee}
#rre .box{width:min(860px,96vw);max-height:92vh;display:flex;flex-direction:column;background:#111a;backdrop-filter:blur(8px);background-color:rgba(14,16,20,.96);border:1px solid #2c3440;border-radius:10px;box-shadow:0 10px 40px #000a}
#rre header{display:flex;align-items:center;gap:10px;padding:12px 16px;border-bottom:1px solid #2c3440}
#rre header h2{margin:0;font-size:17px;letter-spacing:.5px;flex:1}#rre header h2 small{opacity:.55;font-weight:400;font-size:11px;margin-left:6px}
#rre nav{display:flex;flex-wrap:wrap;gap:4px;padding:8px 12px;border-bottom:1px solid #2c3440}
#rre nav button,#rre .b{background:#1d242e;color:#ddd;border:1px solid #34404f;border-radius:6px;padding:6px 10px;cursor:pointer;font:inherit}
#rre nav button.on{background:#e8a33d;color:#111;border-color:#e8a33d;font-weight:600}
#rre .b.on{background:#2f7d4a;border-color:#3d9b5e;color:#fff}#rre .b:hover,#rre nav button:hover{filter:brightness(1.2)}
#rre main{overflow:auto;padding:10px 16px 14px}
#rre .row{display:grid;grid-template-columns:230px 1fr 78px;align-items:center;gap:10px;padding:5px 0;border-bottom:1px solid #1e252e}
#rre .row input[type=range]{width:100%;accent-color:#e8a33d}#rre .row .v{text-align:right;font-variant-numeric:tabular-nums;opacity:.85}
#rre .row select{background:#1d242e;color:#eee;border:1px solid #34404f;border-radius:5px;padding:4px}
#rre .seg{display:flex;flex-wrap:wrap;gap:4px}#rre h3{margin:12px 0 4px;font-size:12px;letter-spacing:1px;text-transform:uppercase;color:#e8a33d}
#rre .note{font-size:11.5px;opacity:.65;margin:6px 0}#rre .stats{font:12px/1.5 ui-monospace,Consolas,monospace;background:#0b0e12;border:1px solid #232b35;border-radius:6px;padding:8px 10px;white-space:pre-wrap}
#rre footer{display:flex;flex-wrap:wrap;gap:6px;padding:10px 16px;border-top:1px solid #2c3440}#rre textarea{width:100%;height:110px;background:#0b0e12;color:#ddd;border:1px solid #34404f;border-radius:6px;font:12px ui-monospace,monospace}
@media (max-width:620px){#rre .row{grid-template-columns:1fr 70px}#rre .row>span:first-child{grid-column:1/3}}`;
  let tab = 'quality';
  const TABS = [['quality', 'Quality'], ['distance', 'Render distance'], ['culling', 'Culling'], ['npcs', 'NPCs & traffic'], ['lighting', 'Lighting & effects'], ['physics', 'Physics'], ['driving', 'Driving'], ['world', 'Time & weather'], ['stats', 'Stats']];

  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    if (attrs) for (const k in attrs) { const v = attrs[k]; if (k === 'style' && typeof v === 'object') Object.assign(e.style, v); else if (k.startsWith('on')) e[k] = v; else if (k === 'class') e.className = v; else e.setAttribute(k, v); }
    for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
    return e;
  }
  function set(k, v, after) { S[k] = v; save(); try { (after || applyAll)(); } catch (e) { warnOnce('set ' + k, e); } }
  function slider(label, k, min, max, step, fmt, after) {
    const v = h('span', { class: 'v' }); const show = () => v.textContent = fmt ? fmt(S[k]) : S[k];
    const i = h('input', { type: 'range', min, max, step, value: S[k] });
    i.oninput = () => { S[k] = +i.value; show(); }; i.onchange = () => set(k, +i.value, after);
    show(); return h('div', { class: 'row' }, h('span', null, label), i, v);
  }
  function toggle(label, k, after, onTxt = 'ON', offTxt = 'OFF') {
    const b = h('button', { class: 'b' + (S[k] ? ' on' : '') }, S[k] ? onTxt : offTxt);
    b.onclick = () => { set(k, !S[k], after); b.className = 'b' + (S[k] ? ' on' : ''); b.textContent = S[k] ? onTxt : offTxt; };
    return h('div', { class: 'row' }, h('span', null, label), h('div', null, b), h('span'));
  }
  function choice(label, k, opts, after) {
    const box = h('div', { class: 'seg' });
    const draw = () => { box.innerHTML = ''; for (const [val, txt] of opts) { const b = h('button', { class: 'b' + (S[k] === val ? ' on' : '') }, txt); b.onclick = () => { set(k, val, after); draw(); }; box.append(b); } };
    draw(); return h('div', { class: 'row' }, h('span', null, label), box, h('span'));
  }
  const pct = v => Math.round(v * 100) + '%', x2 = v => (+v).toFixed(2) + '×', m = v => v > 0 ? v + ' m' : 'Game';

  function pageQuality() {
    const p = P(); const dev = p && p.device;
    return [
      h('h3', null, 'Preset'),
      choice('Quality preset', 'preset', [['auto', 'Auto'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra']], () => { AQ.scale = S.renderScale; presetApplied = null; applyAll(); }),
      toggle('Auto resolution', 'autoQuality'),
      choice('FPS cap', 'fpsCap', [[0, 'Off'], [30, '30'], [60, '60']], () => applyFpsCap()),
      slider('Target FPS', 'targetFps', 30, 144, 1, v => v + ' fps'),
      slider('Render scale', 'renderScale', 0.5, 1, 0.05, pct, () => { AQ.scale = S.renderScale; applyAll(); }),
      slider('Max pixel ratio', 'maxPixelRatio', 0.5, 3, 0.25, v => (+v).toFixed(2)),
      toggle('FPS meter', 'fpsMeter'),
      h('p', { class: 'note' }, 'Auto resolution lowers the render scale (never the preset) when the frame rate stays under ', '2/3 of the target for 3 s, and raises it after 10 s of headroom. FPS cap Off = draw every display frame (the game used to cap at 30).' + (dev ? ' Detected device: ' + dev.tier.toUpperCase() + ' (' + (dev.gpu || 'GPU unknown') + ').' : '')),
    ];
  }
  function pageDistance() {
    return [
      h('h3', null, 'Render distance'),
      slider('Draw distance (0 = preset)', 'drawDistance', 0, 150, 5, v => v > 0 ? v : 'Preset'),
      slider('Camera far clip', 'farClip', 0, 5000, 50, m),
      slider('Fog distance', 'fogScale', 0.3, 3, 0.05, x2),
      h('p', { class: 'note' }, 'Draw distance is the game\'s own streaming range. Far clip cuts anything past that many metres from the camera. Lower values are faster.'),
    ];
  }
  function pageCulling() {
    return [
      h('h3', null, 'Culling'),
      toggle('Distance culling', 'culling'),
      slider('Cull distance', 'cullDistance', 60, 2000, 10, m),
      toggle('Detail culling (small props)', 'detailCulling'),
      slider('Small prop size', 'detailRadius', 0.5, 8, 0.25, v => (+v).toFixed(2) + ' m'),
      slider('Hide small props past', 'detailDistance', 30, 600, 5, m),
      toggle('Force frustum culling', 'forceFrustum'),
      h('p', { class: 'note' }, 'Hidden objects come back as soon as you get close, and everything is restored when culling is turned off. Peds, instanced grass and the terrain are never culled here.'),
    ];
  }
  function pageNpcs() {
    return [
      h('h3', null, 'NPCs & traffic'),
      toggle('NPCs and traffic', 'npcs'),
      slider('Ped & traffic density (0 = preset)', 'density', 0, 1.5, 0.05, v => v > 0 ? pct(v) : 'Preset'),
      slider('Ped model variety', 'pedVariety', 4, 32, 1, v => v + ' models'),
      h('p', { class: 'note' }, 'District and time-of-day changes from the life system still apply on top of this density.'),
    ];
  }
  function pageLighting() {
    return [
      h('h3', null, 'Lighting & effects'),
      choice('Shadows', 'shadows', [['preset', 'Preset'], ['on', 'On'], ['off', 'Off']]),
      choice('Shadow quality', 'shadowSize', [[0, 'Game'], [512, '512'], [1024, '1024'], [2048, '2048'], [4096, '4096']], () => { shadowFor = null; applyAll(); }),
      choice('Car reflections', 'reflections', [['preset', 'Preset'], ['on', 'On'], ['off', 'Off']]),
      choice('Effects', 'effects', [['preset', 'Preset'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['veryHigh', 'Very high']]),
      slider('Exposure', 'exposure', 0.4, 2, 0.05, x2),
    ];
  }
  function pagePhysics() {
    const ok = !!rapierWorld();
    return [
      h('h3', null, 'Realism Roleplay physics'),
      toggle('Engine physics layer', 'physics', () => { applyPhysicsParams(); }),
      slider('Gravity', 'gravity', 0.25, 2, 0.05, x2, applyPhysicsParams),
      slider('Solver iterations (0 = game)', 'solverIterations', 0, 16, 1, v => v || 'Game', applyPhysicsParams),
      slider('CCD substeps (0 = game)', 'ccdSubsteps', 0, 8, 1, v => v || 'Game', applyPhysicsParams),
      slider('Downforce', 'downforce', 0, 2, 0.05, x2, () => {}),
      slider('Roll stability assist', 'stability', 0, 1, 0.05, pct, () => {}),
      slider('Wind strength', 'wind', 0, 1, 0.05, pct, () => {}),
      slider('Wind direction', 'windDir', 0, 359, 1, v => v + '°', () => {}),
      h('p', { class: 'note' }, (ok ? 'Physics world found. ' : 'Physics world not found yet (load into the game first). ') + 'Downforce, stability and wind run at a fixed 60 Hz step on the car you drive. More solver iterations and CCD substeps mean steadier collisions at a CPU cost.'),
    ];
  }
  function pageDriving() {
    const d = drv(); const st = d && d.settings;
    if (!st) return [h('p', { class: 'note' }, 'Driving add-on not loaded.')];
    const rows = [h('h3', null, 'Driving handling'), (() => {
      const b = h('button', { class: 'b' + (st.enabled ? ' on' : '') }, st.enabled ? 'ON' : 'OFF (stock)');
      b.onclick = () => { driveSet('enabled', !st.enabled); render(); };
      return h('div', { class: 'row' }, h('span', null, 'Realistic handling'), h('div', null, b), h('span'));
    })()];
    for (const [k, label, min, max] of DRIVE_KEYS) {
      const v = h('span', { class: 'v' }, (+st[k]).toFixed(2) + '×');
      const i = h('input', { type: 'range', min, max, step: 0.01, value: st[k] });
      i.oninput = () => { v.textContent = (+i.value).toFixed(2) + '×'; };
      i.onchange = () => { driveSet(k, +i.value); };
      rows.push(h('div', { class: 'row' }, h('span', null, label), i, v));
    }
    rows.push(h('div', { class: 'row' }, h('span', null, 'Driving defaults'), h('div', null, h('button', { class: 'b', onclick: () => { driveReset(); render(); } }, 'Reset driving')), h('span')));
    rows.push(h('p', { class: 'note' }, 'Applies to the vehicle you are in. Get out and back in if a car feels unchanged.'));
    return rows;
  }
  function pageWorld() {
    const T = window.RealismTime;
    const rows = [h('h3', null, 'Time & weather')];
    rows.push(slider('Time speed (-1 = leave as is)', 'timeSpeed', -1, 20, 0.5, v => v < 0 ? 'Keep' : 'x' + v));
    rows.push(toggle('Freeze time', 'freezeTime'));
    if (T) {
      const hv = h('span', { class: 'v' }, T.clockText ? T.clockText() : '');
      const i = h('input', { type: 'range', min: 0, max: 23.9, step: 0.1, value: T.getHour ? T.getHour() : 12 });
      i.oninput = () => { if (T.setHour(+i.value) === false) hv.textContent = 'Server'; else hv.textContent = T.clockText(); };
      rows.push(h('div', { class: 'row' }, h('span', null, 'Time of day'), i, hv));
    }
    rows.push(choice('Weather', 'weather', [['auto', 'Auto'], ['clear', 'Clear'], ['fair', 'Fair'], ['overcast', 'Overcast'], ['rain', 'Rain'], ['storm', 'Storm'], ['fog', 'Fog']]));
    if (!T) rows.push(h('p', { class: 'note' }, 'Realism time add-on not loaded.'));
    return rows;
  }
  function statsText() {
    const RR = window.RR, w = W(), r = w?.renderer, inf = r && r.info && r.info.render;
    const p = P();
    const lines = [
      'Engine        Realism Roleplay Engine ' + VERSION + (RR ? ' · core ' + (RR.engine || '') + ' ' + (RR.info ? RR.info().version : '') : ''),
      'FPS           ' + Math.round(RR?.stats?.fps || AQ.fps) + (RR?.stats ? '   avg ' + RR.stats.avgMs.toFixed(1) + ' ms   1% low ' + RR.stats.low1Ms.toFixed(1) + ' ms' : ''),
      'Quality       ' + levelNow().toUpperCase() + '   render scale ' + pct(AQ.scale) + '   auto ' + (S.autoQuality ? 'on' : 'off'),
      'Draw calls    ' + (inf ? inf.calls + '   triangles ' + (inf.triangles || 0).toLocaleString() : 'n/a'),
      'Culling       ' + C.hidden.size + ' hidden of ' + C.checked + ' objects',
      'Physics       ' + (rapierWorld() ? 'Rapier world found' + (rapierWorld().integrationParameters ? ', solver ' + rapierWorld().integrationParameters.numSolverIterations : '') : 'not found yet'),
      'Density       ' + (window.__WG_Q && window.__WG_Q.density != null ? pct(window.__WG_Q.density) : 'n/a') + '   draw distance ' + (window.__WG_Q?.drawDistance ?? 'n/a'),
      'Device        ' + (p && p.device ? p.device.tier + ' · ' + p.device.gpu : 'unknown'),
    ];
    if (AQ.history.length) lines.push('Auto quality  ' + AQ.history.slice(-4).map(x => x.m + ' @' + x.fps).join(' · '));
    return lines.join('\n');
  }
  function refreshStats() { if (statsEl) statsEl.textContent = statsText(); }
  function pageStats() { statsEl = h('div', { class: 'stats' }, statsText()); return [h('h3', null, 'Live stats'), statsEl]; }

  let mainEl, navEl;
  function render() {
    if (!ui) return;
    navEl.innerHTML = '';
    for (const [id, txt] of TABS) navEl.append(h('button', { class: tab === id ? 'on' : '', onclick: () => { tab = id; render(); } }, txt));
    mainEl.innerHTML = ''; statsEl = null;
    const pages = { quality: pageQuality, distance: pageDistance, culling: pageCulling, npcs: pageNpcs, lighting: pageLighting, physics: pagePhysics, driving: pageDriving, world: pageWorld, stats: pageStats };
    try { mainEl.append(...pages[tab]()); } catch (e) { mainEl.append(h('p', { class: 'note' }, 'This page failed to draw: ' + e.message)); }
  }
  function open(which) {
    if (ui) { if (which) { tab = which; render(); } return; }
    if (which) tab = which;
    if (!document.getElementById('rre-css')) document.head.append(h('style', { id: 'rre-css' }, CSS));
    mainEl = h('main'); navEl = h('nav');
    const io = h('div', { style: { display: 'none', padding: '0 16px 10px' } });
    const ta = h('textarea'); io.append(ta, h('div', { style: { marginTop: '6px', display: 'flex', gap: '6px' } },
      h('button', { class: 'b', onclick: () => { try { importJSON(ta.value); render(); io.style.display = 'none'; } catch (e) { ta.value = 'Could not read that: ' + e.message; } } }, 'Load these settings'),
      h('button', { class: 'b', onclick: () => { io.style.display = 'none'; } }, 'Cancel')));
    ui = h('div', { id: 'rre' }, h('div', { class: 'box' },
      h('header', null, h('h2', null, 'Realism Roleplay Engine', h('small', null, 'v' + VERSION + ' · F1')), h('button', { class: 'b', onclick: close }, '✕ Close')),
      navEl, mainEl, io,
      h('footer', null,
        h('button', { class: 'b', onclick: () => { const p = P(); S.preset = 'auto'; S.renderScale = 1; AQ.scale = 1; if (p && p.device) S.maxPixelRatio = p.device.mobile ? 1.5 : 2; save(); applyAll(); render(); } }, 'Auto-detect device'),
        h('button', { class: 'b', onclick: () => { applyAll(); refreshStats(); } }, 'Apply now'),
        h('button', { class: 'b', onclick: () => { ta.value = exportJSON(); io.style.display = 'block'; ta.select(); } }, 'Export'),
        h('button', { class: 'b', onclick: () => { ta.value = ''; io.style.display = 'block'; ta.focus(); } }, 'Import'),
        h('button', { class: 'b', onclick: () => { reset(); render(); } }, 'Reset engine to defaults'))));
    ui.addEventListener('mousedown', e => { if (e.target === ui) close(); });
    for (const ev of ['mousedown', 'mouseup', 'click', 'wheel', 'pointerdown', 'keyup', 'contextmenu']) ui.addEventListener(ev, e => e.stopPropagation());
    ui.addEventListener('keydown', e => { if (e.key === 'Escape' || e.key === 'F1') { e.preventDefault(); close(); } e.stopPropagation(); });
    document.body.append(ui);
    try { window.__WG_uiOpen ? window.__WG_uiOpen('rr-engine') : null; } catch {}
    try { document.exitPointerLock?.(); } catch {}
    render();
  }
  function close() {
    if (!ui) return; ui.remove(); ui = null; statsEl = null;
    try { window.__WG_uiClose && window.__WG_uiClose('rr-engine'); } catch {}
  }
  function exportJSON() { return JSON.stringify({ engine: 'Realism Roleplay Engine', version: VERSION, settings: S, driving: drv()?.settings || null }, null, 1); }
  function importJSON(txt) {
    const o = JSON.parse(txt); const s = o.settings || o;
    for (const k in D) if (k in s && typeof s[k] === typeof D[k]) S[k] = s[k];
    if (o.driving && drv()) for (const [k] of DRIVE_KEYS.concat([['enabled']])) if (k in o.driving && typeof o.driving[k] === typeof DRIVE_DEF[k]) driveSet(k, o.driving[k]);
    save(); applyAll();
  }
  function reset() { S = { ...D }; save(); AQ.scale = 1; presetApplied = null; restoreCulling(); applyAll(); }

  window.addEventListener('keydown', e => {
    if (e.key !== 'F1' || e.repeat) return;
    const t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    e.preventDefault(); ui ? close() : open();
  }, true);

  window.RREngine = {
    version: VERSION, defaults: D, get settings() { return S; },
    open, close, toggle: () => (ui ? close() : open()), isOpen: () => !!ui,
    set(k, v) { if (!(k in D)) return false; set(k, v); return true; }, get: k => S[k],
    apply: applyAll, reset, exportJSON, importJSON,
    stats: () => ({ fps: Math.round(window.RR?.stats?.fps || AQ.fps), autoScale: AQ.scale, culled: C.hidden.size, objects: C.checked, physics: !!rapierWorld(), level: levelNow() }),
    // internals for tests
    _aq: AQ, _autoQualityTick: autoQualityTick, _cull: C, _cullFrame: cullFrame, _stepVehicle: stepVehicle, _applyPhysicsParams: applyPhysicsParams,
  };
  start();
})();
