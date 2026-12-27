/* Realism Roleplay: New York City drawn by slop-newyork (v8.1).
 *
 * The real New York of mrdoob/slop-newyork (MIT, (c) 2026 Mr.doob; data: NYC Open Data, MTA,
 * (c) OpenStreetMap contributors, ODbL; see THIRD-PARTY-NOTICES.txt) runs here on its own WebGPU
 * renderer: its streets, road paint, buildings, trees, street furniture, landmarks, boroughs, lighting
 * and sky. v8.1: the base map only. No traffic, no pedestrians, no AI of any kind; the old v7.8
 * "classic" city is never drawn (its invisible copy is kept only for collision and depth).
 *
 * How the two meet: every frame the city is rendered from the game camera's exact position into a
 * hidden canvas. The game then draws that picture onto its own invisible copy of New York (the
 * streets and buildings it uses for collision), so CJ, cars and San Andreas sort correctly.
 *
 * Memory (v8.1, the crash fix): the part of the city north of New York's edge is thrown away after
 * it is built, and the rest is streamed by distance around the camera like San Andreas' terrain:
 * pieces beyond the load radius stop being drawn (radius culling) and after a few seconds their
 * vertex data is released from graphics memory; it is uploaded again when you come back. On top of
 * that, three.js skips everything outside the camera's field of view (frustum / FOV culling).
 *
 * Needs a browser with WebGPU. Without it New York cannot be entered (teleports explain why).
 */
const N = await new Promise((ok) => { const w = () => (window.RRNYC ? ok(window.RRNYC) : setTimeout(w, 200)); w(); });
const CFG = (N.cfg && N.cfg.SLOP) || {};
const NYC_WATER = CFG.NYC_WATER === true; // v8.7: false = San Andreas' sea is the only water
const L = N.LAYER = { state: 'idle', on: false, why: '', pct: 0, fps: 0, frames: 0, ms: 0, quality: null, version: '9.2.0', drawn: 0, total: 0, freedMB: 0 };
const BASE = new URL('./slop/', import.meta.url).href;
const say = (m) => { L.why = m; N.say('[city] ' + m); };

// ---------------------------------------------------------------- your own billboard ads (v8.6)
// ads/ads.json next to this file: { "enabled": true, "keepBuiltIn": true, "ads": ["my-ad.mp4", { "file": "poster.png", "fit": "contain" }] }
const ADS_URL = new URL('./ads/ads.json', import.meta.url).href;
const ADS = L.ads = { state: 'not read', list: [], slots: 6, builtIn: true, why: '' };
async function loadAds() {
  window.RRNYC_ADS = []; window.RRNYC_AD_SLOTS = 6; window.RRNYC_ADS_BUILTIN = true;
  if (CFG.ADS === false) { ADS.state = 'off'; return; }
  let j;
  try {
    const r = await fetch(ADS_URL, { cache: 'no-cache' });
    if (!r.ok) { ADS.state = 'no ads.json (built-in ads)'; return; }
    const txt = await r.text();
    try { j = JSON.parse(txt); } catch (e) { ADS.state = 'ads.json has a mistake: ' + e.message; N.chat('[ads] ads.json has a typo (' + e.message + '). Showing the built-in ads.'); return; }
  } catch (e) { ADS.state = 'could not read ads.json'; return; }
  if (!j || j.enabled === false) { ADS.state = 'turned off in ads.json'; return; }
  const VID = /\.(mp4|webm|m4v|mov|ogv)(\?|#|$)/i, IMG = /\.(png|jpe?g|webp|gif|avif|bmp)(\?|#|$)/i;
  const list = [];
  for (const raw of (Array.isArray(j.ads) ? j.ads : [])) {
    const e = typeof raw === 'string' ? { file: raw } : (raw || {});
    if (e.enabled === false) continue;
    const ref = e.url || e.file;
    if (!ref || typeof ref !== 'string') continue;
    const src = /^(https?:|data:|blob:)/i.test(ref) ? ref : new URL(ref.replace(/^\.?\//, ''), ADS_URL).href;
    const kind = e.type === 'video' || e.type === 'image' ? e.type : VID.test(ref) ? 'video' : IMG.test(ref) ? 'image' : null;
    if (!kind) { ADS.why += (ADS.why ? '; ' : '') + ref + ': not an image or video file'; continue; }
    const fit = ['cover', 'contain', 'stretch'].includes(e.fit) ? e.fit : (j.fit || 'cover');
    list.push({ src, kind, fit, name: ref });
    if (list.length >= 16) break;
  }
  const builtIn = j.keepBuiltIn !== false;
  ADS.list = list; ADS.builtIn = builtIn;
  ADS.slots = builtIn ? Math.max(6, list.length) : Math.max(1, list.length);
  window.RRNYC_ADS = list; window.RRNYC_AD_SLOTS = ADS.slots; window.RRNYC_ADS_BUILTIN = builtIn;
  ADS.state = list.length ? list.length + ' of your ads on ' + ADS.slots + ' screen designs' : (builtIn ? 'built-in ads' : 'blank screens');
}
L.adStatus = function () {
  const st = window.RRNYC_AD_STATE || { loaded: 0, failed: [], playing: 0 };
  return 'Billboards: ' + ADS.state + (ADS.list.length ? ', ' + st.loaded + ' loaded, ' + (st.playing || 0) + ' videos playing' : '') +
    (st.failed.length ? '. Problems: ' + st.failed.slice(0, 4).join('; ') : '') + (ADS.why ? '. Skipped: ' + ADS.why : '') +
    '. Edit realism/worlds/new-york/ads/ads.json, then reload the page.';
};

// ---------------------------------------------------------------- settings
// near: ordinary pieces (low/mid-rise blocks, props); far: skyline (taller than 45 m); flat: streets,
// land and road paint. Distances in metres from the camera.
const PRESETS = {
  low:    { scale: 0.5,  shadows: false, near: 900,  far: 2200, flat: 2600 },
  medium: { scale: 0.7,  shadows: true,  near: 1400, far: 3200, flat: 3600 },
  high:   { scale: 1.0,  shadows: true,  near: 2200, far: 4500, flat: 5000 }
};
const RELEASE_AFTER_MS = 8000;   // out of range this long: its vertex data leaves graphics memory
function qualityName() {
  const st = N.store && N.store();
  let q = (st && st.slopQuality) || CFG.QUALITY || 'auto';
  if (q === 'auto') {
    const mem = navigator.deviceMemory || 8, cros = /CrOS/.test(navigator.userAgent), mob = /Android|iPhone|iPad/.test(navigator.userAgent);
    q = (mem <= 4 || cros || mob) ? 'low' : 'medium';
  }
  return PRESETS[q] ? q : 'low';
}
// the invisible v7.8 copy streams its skyline out to its own preset: the city must reach at least that far
function limits() {
  const Q = PRESETS[L.quality] || PRESETS.low; let far = Q.far, flat = Q.flat;
  try { const P = N.S && N.S.preset && N.S.preset(); if (P) { far = Math.max(far, P.far * 1.1); flat = Math.max(flat, P.far * 1.15); } } catch (e) {}
  // v9.3: never past the cull distance (fog end, 400 m max); ordinary pieces stop at the object render distance
  // v9.8: one circle for everything (tall towers and flat pieces too), and the camera sees no further than it, so a big
  // merged piece that reaches into the circle is cut at its edge instead of showing its far end through the fog
  const d = DST(), cull = Math.max(100, Math.min(400, +d.cull || 185)), obj = Math.max(50, Math.min(cull, +d.objects || cull));
  far = Math.min(far, cull); flat = Math.min(flat, cull);
  return { near: Math.min(Q.near, obj), far, flat, cull, view: Math.min(CFG.VIEW_DISTANCE || 16000, cull + 2) };
}
// v9.3: distance and density settings (dev menu sliders, /nyc dist)
// v9.5: streetlight colour by neighbourhood: crisp white LED in the well-kept parts of Manhattan, warm sodium yellow
// in the older and rougher parts (Harlem and up, the Lower East Side and Chinatown, the other boroughs), with a few
// odd ones out either way like the real city.
const LAMP_LED = 0xe4ecff, LAMP_SODIUM = 0xffb060;
function lampTone(s) {
  const h = Math.abs(Math.sin(s.x * 12.9898 + s.z * 78.233) * 43758.5453) % 1;
  let rich = false;
  try {
    const onGrid = !!(cityCfg.blockAt && (cityCfg.blockAt(s.x, s.z) || cityCfg.blockAt(s.x + 12, s.z) || cityCfg.blockAt(s.x - 12, s.z) || cityCfg.blockAt(s.x, s.z + 12) || cityCfg.blockAt(s.x, s.z - 12)));
    const z96 = cityCfg.streetZ(96), z14 = cityCfg.streetZ(14), x2 = cityCfg.avenueX(2);
    if (onGrid && s.z >= z96) rich = !(s.z > z14 && s.x > x2);
    else if (!onGrid && s.z > z14) rich = s.x < x2 - 150; // below the grid: the Financial District and the West Village are LED
  } catch (e) { rich = true; }
  return rich ? (h < 0.86 ? LAMP_LED : LAMP_SODIUM) : (h < 0.8 ? LAMP_SODIUM : LAMP_LED);
}
// v9.5: smoother crowds and traffic. The frame rate is watched; when it sags, fewer people and cars are kept around
// you (and fewer drivers are drawn) until it recovers. People and cars far away stop casting shadows.
const PERF = { fps: 60, scale: 1, low: 0, high: 0, drops: 0, rises: 0, driverR: 65, shadowOff: 0, lastLod: 0 };
(function () { let last = 0; const f = (t) => { requestAnimationFrame(f); if (last) { const dt = t - last; if (dt > 0 && dt < 500) PERF.fps = PERF.fps * 0.94 + (1000 / dt) * 0.06; } last = t; }; requestAnimationFrame(f); })();
setInterval(() => {
  if (DST().auto === false || !L.on || L.state !== 'ready' || (typeof document !== 'undefined' && document.hidden)) { if (DST().auto === false) PERF.scale = 1; PERF.low = PERF.high = 0; return; }
  if (PERF.fps < 28) { PERF.low++; PERF.high = 0; } else if (PERF.fps > 44) { PERF.high++; PERF.low = 0; } else { PERF.low = 0; PERF.high = 0; }
  if (PERF.low >= 2) { PERF.low = 0; if (PERF.scale > 0.35) { PERF.scale = Math.max(0.35, +(PERF.scale - 0.1).toFixed(2)); PERF.drops++; } }
  if (PERF.high >= 5) { PERF.high = 0; if (PERF.scale < 1) { PERF.scale = Math.min(1, +(PERF.scale + 0.05).toFixed(2)); PERF.rises++; } }
}, 1000);
const perfScale = () => (DST().auto === false ? 1 : PERF.scale);
function objOf(v) { // the drawn object (Three.js) of a game car or person, found once
  if (!v) return null; if (v._rrObj !== undefined) return v._rrObj;
  let o = null;
  const tries = [v.root, v.view && v.view.root, v.car && v.car.root, v.car && v.car.view && v.car.view.root, v.visual && v.visual.root, v.car && v.car.visual && v.car.visual.root, v.model && v.model.root, v.object, v.group];
  for (const t of tries) if (t && t.isObject3D) { o = t; break; }
  if (!o) for (const k of Object.keys(v)) { const t = v[k]; if (t && t.isObject3D && t.parent) { o = t; break; } }
  try { Object.defineProperty(v, '_rrObj', { value: o, writable: true, enumerable: false, configurable: true }); } catch (e) {}
  return o;
}
function lodShadow(v, on) { // shadows only for things close to you
  const o = objOf(v); if (!o || o._rrSh === on) return; o._rrSh = on;
  try { o.traverse((m) => { if (m.isMesh) { if (m._rrSh0 === undefined) m._rrSh0 = !!m.castShadow; m.castShadow = on ? m._rrSh0 : false; } }); } catch (e) {}
  if (!on) PERF.shadowOff++;
}
L.perf = PERF;
function DST() { return window.__RR_DIST || { cull: 185, objects: 400, peds: 1, cars: 1, fog: true }; }

// ---------------------------------------------------------------- WebGPU side
let THREE = null, TSL = null, R = null, scene = null, cam = null, pipe = null, grade = null, light = null;
let depthPipe = null, depthNF = null, depthBad = 0; // v8.5: the city's depth picture
let world = null; // { blocks, details, boroughs, updateSceneCulling, clip, scenePass }
let colSrc = null, cityCfg = null;
let canvas = null, building = null, lastPreset = '', presetT = 0, elapsed = 0, lastT = 0;

async function hasWebGPU() {
  if (!navigator.gpu) return 'this browser has no WebGPU';
  try { const a = await navigator.gpu.requestAdapter(); return a ? '' : 'no WebGPU graphics adapter'; } catch (e) { return 'WebGPU error: ' + e.message; }
}
const yieldNow = () => new Promise((r) => setTimeout(r, 0));
// let the game draw a few frames between the heavy steps so it never looks frozen
const breathe = () => new Promise((r) => { let n = 0; const f = () => (++n >= 2 ? setTimeout(r, 0) : requestAnimationFrame(f)); requestAnimationFrame(f); });

// v9.8: gas stations on the corner lots buildings.js cleared for them: canopy with lights, pump islands, a price sign
// and a deli/convenience store at the back. Each is registered with the fuel system so you can fill up there (J).
const GAS_BRANDS = [['MOBIL', 0x1f4fa8, 0xd8262e], ['SHELL', 0xf3c613, 0xd8262e], ['BP', 0x1a8a3a, 0xf2e600], ['SUNOCO', 0x1b3a8a, 0xf3c613], ['GETTY', 0x14283f, 0xd8262e], ['GULF', 0xf07a1a, 0x1b3a8a], ['CITGO', 0xffffff, 0xd8262e], ['EXXON', 0xffffff, 0xd8262e]];
function buildGas(sites) {
  const T = THREE, cols = [], extra = []; L.gas = [];
  const mats = new Map(), mat = (c, em) => { const k = c + ':' + (em || 0); if (!mats.has(k)) mats.set(k, new T.MeshStandardMaterial({ color: c, roughness: 0.7, metalness: 0.1, emissive: em ? c : 0x000000, emissiveIntensity: em || 0 })); return mats.get(k); };
  const signs = new Map(), signMat = (text, bg, fg, w, h) => {
    const k = text + bg; if (signs.has(k)) return signs.get(k);
    let m = null;
    try {
      const cv = document.createElement('canvas'); cv.width = w || 512; cv.height = h || 96; const x = cv.getContext('2d');
      x.fillStyle = '#' + bg.toString(16).padStart(6, '0'); x.fillRect(0, 0, cv.width, cv.height);
      x.fillStyle = fg; x.font = 'bold ' + Math.round(cv.height * 0.62) + 'px Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText(text, cv.width / 2, cv.height / 2 + 2, cv.width - 16);
      const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace;
      m = new T.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.35, roughness: 0.6 });
    } catch (e) { m = mat(bg, 0.35); }
    signs.set(k, m); return m;
  };
  sites.forEach((g, n) => {
    const br = GAS_BRANDS[n % GAS_BRANDS.length], grp = new T.Group(); grp.name = 'RR_GAS_' + n;
    const add = (x0, y0, z0, x1, y1, z1, c, em, solid) => {
      const m = new T.Mesh(new T.BoxGeometry(Math.max(0.05, x1 - x0), Math.max(0.05, y1 - y0), Math.max(0.05, z1 - z0)), c && c.isMaterial ? c : mat(c, em));
      m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); m.castShadow = y1 - y0 > 1; m.receiveShadow = true; grp.add(m);
      if (solid) cols.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, minY: 0, maxY: y1 });
    };
    // local frame: u from the street corner into the block along x, v along z
    const ux = g.sx, vz = g.sz, ox = g.sx > 0 ? g.x0 : g.x1, oz = g.sz > 0 ? g.z0 : g.z1;
    const P = (u, v) => [ox + ux * u, oz + vz * v];
    const boxUV = (u0, y0, v0, u1, y1, v1, c, em, solid) => { const a = P(u0, v0), b = P(u1, v1); add(Math.min(a[0], b[0]), y0, Math.min(a[1], b[1]), Math.max(a[0], b[0]), y1, Math.max(a[1], b[1]), c, em, solid); };
    boxUV(0, 0.2, 0, 36, 0.25, 30, 0x3a3b3d); // fresh asphalt
    // store (deli / convenience) in the inner corner
    boxUV(20, 0.25, 18, 36, 4.8, 30, 0xd9d2c3, 0, true);
    boxUV(20, 4.8, 18, 36, 5.4, 30, br[1]);                                  // roof band in the brand colour
    boxUV(21, 0.6, 17.9, 35, 3.0, 18.0, 0x2a3a48, 0.15);                     // shop window
    boxUV(26.5, 0.25, 17.85, 28.5, 2.6, 17.95, 0x1a1a1c);                     // door
    boxUV(21, 3.3, 17.8, 35, 4.4, 17.9, signMat('DELI GROCERY  24 HRS', 0xc81e1e, '#ffffff', 768, 64)); // sign board
    boxUV(33, 0.25, 30, 35, 1.4, 31, 0x2b5a2e, 0, true);                      // dumpster behind
    // canopy over two pump islands
    boxUV(3, 5.4, 3, 19, 6.1, 15, br[1]); boxUV(3.1, 5.3, 3.1, 18.9, 5.4, 14.9, 0xf4f1e6, 0.6);
    for (const [u, v] of [[5, 5], [17, 5], [5, 13], [17, 13]]) boxUV(u - 0.25, 0.25, v - 0.25, u + 0.25, 5.4, v + 0.25, 0xe8e8e8, 0, true);
    for (const v of [6.5, 11.5]) {
      boxUV(6, 0.25, v - 0.6, 16, 0.45, v + 0.6, 0xbfbfbf, 0, true);        // island curb
      for (const u of [8, 14]) { boxUV(u - 0.4, 0.45, v - 0.3, u + 0.4, 2.1, v + 0.3, 0xeeeeee, 0, true); boxUV(u - 0.42, 1.6, v - 0.32, u + 0.42, 2.1, v + 0.32, br[2], 0.2); }
      boxUV(10.6, 0.45, v - 0.25, 11.4, 1.3, v + 0.25, 0x3a6ea5);           // trash can / washer bucket
    }
    // price sign on the corner
    boxUV(1.2, 0.25, 1.2, 1.6, 6.5, 1.6, 0x707070, 0, true); boxUV(0.4, 6.5, 0.9, 2.4, 9.3, 1.9, br[1], 0.25); boxUV(0.45, 8.2, 0.85, 2.35, 9.2, 1.95, signMat(br[0], br[1], br[2] === 0xf2e600 ? '#f2e600' : '#' + br[2].toString(16).padStart(6, '0'), 256, 128)); boxUV(0.5, 6.7, 0.85, 2.3, 7.9, 1.95, signMat('REG 3.49', 0x111111, '#ffb000', 256, 128));
    boxUV(3, 5.5, 2.95, 19, 6.05, 3.0, signMat(br[0], br[1], '#' + br[2].toString(16).padStart(6, '0'), 512, 64)); // brand on the canopy
    scene.add(grp);
    const c = P(11, 9), e = N.s2e(c[0], c[1]), name = br[0].charAt(0) + br[0].slice(1).toLowerCase() + ' gas & deli';
    L.gas.push({ x: c[0], z: c[1], name });
    extra.push({ name: name + ' (New York)', x: e.x, y: -e.z, z: (N.X.ground || 0) + 0.5, nyc: true });
  });
  window.__RR_GAS_EXTRA = (window.__RR_GAS_EXTRA || []).filter((s) => !s.nyc).concat(extra);
  return { colliders: cols };
}

async function build() {
  if (building) return building;
  building = (async () => {
    L.state = 'checking'; L.pct = 0;
    const no = await hasWebGPU();
    if (no) { L.state = 'unsupported'; say(no + '. New York needs WebGPU'); N.chat('New York needs WebGPU, and ' + no + '. Use Chrome or Edge (or ChromeOS) with graphics acceleration on.'); return false; }
    L.state = 'loading'; const t0 = performance.now();
    const step = (m, pct) => { L.step = m; L.pct = pct; N.say('[city] ' + m + ' ' + Math.round(performance.now() - t0) + 'ms'); };
    N.chat('Loading New York...');
    await loadAds();
    THREE = await import(BASE + 'three/build/three.webgpu.js');
    TSL = await import(BASE + 'three/build/three.tsl.js');
    const [{ ClusteredLighting }, { LightingSystem }, { buildCityGrid }, { buildBoroughs }, { buildLandmarks }, { buildCityBlocks },
      { buildStreetDetails }, { buildRoadNetwork }, { buildRoadPaint }, { setupSceneCulling, updateSceneCulling }, { createPostProcessing }] = await Promise.all([
      import(BASE + 'three/examples/jsm/lighting/ClusteredLighting.js'), import(BASE + 'js/lighting.js'), import(BASE + 'js/city-grid.js'),
      import(BASE + 'js/boroughs.js'), import(BASE + 'js/landmarks.js'), import(BASE + 'js/buildings.js'), import(BASE + 'js/street-details.js'),
      import(BASE + 'js/road-network.js'), import(BASE + 'js/road-paint.js'), import(BASE + 'js/scene-culling.js'), import(BASE + 'js/post-processing.js')]);
    step('code + data', 8);
    const Q = PRESETS[L.quality = qualityName()];
    if (R) { try { R.dispose(); } catch (e) {} R = null; world = null; pieces = []; }
    L.errors = 0; lastPreset = '';
    if (!canvas) { canvas = document.createElement('canvas'); canvas.width = 640; canvas.height = 360; }
    R = new THREE.WebGPURenderer({ canvas, antialias: false, alpha: true, powerPreference: 'high-performance', reversedDepthBuffer: true });
    R.setPixelRatio(1); R.setSize(640, 360, false);
    R.shadowMap.enabled = !!Q.shadows;
    R.lighting = new ClusteredLighting(256, 32, 28, 48);
    await R.init();
    try { R.setClearColor(0x000000, 0); } catch (e) {}
    if (!R.backend.isWebGPUBackend) { try { R.dispose(); } catch (e) {} L.state = 'unsupported'; say('WebGPU did not start'); N.chat('New York needs WebGPU, and it did not start on this device.'); return false; }
    try { R.onDeviceLost = (info) => { L.state = 'failed'; L.wantBuild = false; building = null; say('graphics device lost: ' + (info && info.message)); setLayer(false); }; } catch (e) {}
    scene = new THREE.Scene();
    light = new LightingSystem(scene, R);
    // v8.1.1: the sky is San Andreas' own (its sky dome and day/night). New York's sky dome is only used
    // to light the city (its reflections); it is never drawn, so the city picture is see-through where
    // there is no city and the game's sky shows there.
    if (CFG.OWN_SKY !== true) {
      const hideSky = () => { if (light.sky && light.sky.parent === scene) scene.remove(light.sky); };
      const bake = light.bakeEnvironmentMap.bind(light);
      light.bakeEnvironmentMap = function () { bake(); hideSky(); };
      hideSky(); scene.background = null;
    }
    step('renderer + lighting', 12); await breathe();
    const cityGrid = buildCityGrid(scene); step('streets', 25); await breathe();
    const boroughs = buildBoroughs(scene, { sidewalks: cityGrid.sidewalks }); step('boroughs', 30); await breathe();
    const { colliders: lc } = buildLandmarks(scene); step('landmarks', 31); await breathe();
    const blocks = buildCityBlocks(scene, lc); step('buildings', 55); await breathe();
    let all = [...lc, ...blocks.colliders, ...boroughs.colliders, ...(cityGrid.colliders || [])];
    try { const gs = buildGas(blocks.gasSites || []); all.push(...gs.colliders); step('gas stations ' + L.gas.length, 56); } catch (e) { N.say('[city] gas stations: ' + e.message); }
    const details = buildStreetDetails(scene, all); step('street details', 75); await breathe();
    try { if (details.setLampTone) details.setLampTone(lampTone); } catch (e) { N.say('[city] streetlight tones: ' + e.message); }
    colSrc = { colliders: [...all], footprints: details.footprints || [], trees: details.treeField && details.treeField.sites ? [...details.treeField.sites] : [] };
    // the road paint follows slop's drivable road network (built here without any traffic)
    let network = buildRoadNetwork(cityGrid.sidewalks, [...cityGrid.footprints, ...details.footprints, ...all.filter((c) => !c.obb && (c.minY ?? 0) < 3.5)], details.signalIntersections);
    step('road network', 84); await breathe();
    buildRoadPaint(scene, network, cityGrid.roadPaint); L.traffic.net = network; network = null; all = null; step('road paint', 86); await breathe();
    // everything north of New York's anchor would sit inside Los Santos: clip it away
    let clip = null; const cz = CFG.CLIP_Z == null ? -7150 : CFG.CLIP_Z;
    if (CFG.CLIP_NORTH !== false && THREE.ClippingGroup) {
      clip = new THREE.ClippingGroup(); clip.name = 'RR_NYC_CLIP';
      clip.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, 0, 1), -cz)];
      for (const c of [...scene.children]) if (!c.isLight && c !== light.sky) clip.add(c);
      scene.add(clip);
    }
    const roots = ['ManhattanCityGrid', 'ManhattanCityBlocks', 'ManhattanStreetDetails', 'ManhattanLandmarks', 'Boroughs', 'RoadMarkings'].map((n) => scene.getObjectByName(n)).filter(Boolean);
    setupSceneCulling(scene, roots, Q.shadows ? light.sunLight.shadow : null); step('visibility', 90); await breathe();
    scene.updateMatrixWorld(true); scene.matrixWorldAutoUpdate = false;
    if (CFG.CLIP_NORTH !== false) { const n = trimNorth(cz); step('dropped ' + n + ' pieces north of New York', 92); await breathe(); }
    cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.3, 20000); cam.matrixAutoUpdate = false;
    const sp = TSL.pass(scene, cam);
    grade = createPostProcessing(R, sp.getTextureNode('output'), TSL.vec4(0, 0, 0, 0), TSL.float(1));
    // keep the city's coverage in the alpha channel: 0 where nothing of New York was drawn (the sky)
    // v8.1.2: coverage comes from the depth buffer (anything solid drawn there), not only from the colour's alpha:
    // see-through leaves lowered the alpha over buildings, which punched sky-coloured holes and outlines into trees
    const dN = sp.getTextureNode('depth').r, rev = !!(R.reversedDepthBuffer || (R.backend && R.backend.reversedDepthBuffer));
    const solid = rev ? TSL.step(TSL.float(1e-7), dN) : TSL.float(1).sub(TSL.step(TSL.float(0.9999999), dN));
    const finalNode = TSL.vec4(grade.outputNode.rgb, TSL.max(solid, TSL.step(TSL.float(0.5), sp.getTextureNode('output').a)));
    pipe = new THREE.RenderPipeline(R, finalNode);
    // v8.5: one picture, one depth. A second, cheap pass writes the city's depth (metres from the camera, 24 bits in
    // RGB) into the same canvas right after the colour, so the game can sort CJ, cars and San Andreas against every
    // step, kiosk and bench of the city instead of against its rough invisible copy. It reads the depth texture the
    // colour pass already made: the city is not drawn twice.
    try {
      if (CFG.DEPTH !== false) {
        const dT = sp.getTexture('depth'), nU = TSL.uniform(0.3), fU = TSL.uniform(20000);
        const d = TSL.texture(dT).r;
        const z = rev ? nU.mul(fU).div(d.mul(fU.sub(nU)).add(nU)) : nU.mul(fU).div(fU.sub(d.mul(fU.sub(nU))));
        const sky = rev ? TSL.float(1).sub(TSL.step(TSL.float(1e-7), d)) : TSL.step(TSL.float(0.9999999), d);
        const v = TSL.mix(TSL.min(TSL.floor(z.mul(1024)), TSL.float(16777214)), TSL.float(16777215), sky);
        const r = TSL.floor(v.div(65536)), g = TSL.floor(v.sub(r.mul(65536)).div(256)), b = v.sub(r.mul(65536)).sub(g.mul(256));
        depthPipe = new THREE.RenderPipeline(R, TSL.vec4(r.div(255), g.div(255), b.div(255), TSL.float(1)));
        depthPipe.outputColorTransform = false; depthNF = { nU, fU };
      }
    } catch (e) { depthPipe = null; N.say('[city] no depth picture (' + e.message + '): CJ sorts against the rough city'); }
    world = { blocks, details, boroughs, updateSceneCulling, clip, scenePass: sp };
    try { cityCfg = await import(BASE + 'js/city-config.js'); } catch (e) { N.say('[city] no curb data: ' + e.message); }
    await warmShaders(sp); step('shaders', 96); await breathe();
    setupStreaming(); step('streaming', 100);
    if (!NYC_WATER) { const hw = scene.getObjectByName('NYCHarborWater'); if (hw) { hw.visible = false; L.waterHidden = true; } }
    L.state = 'ready'; L.pct = 100; L.builtMs = Math.round(performance.now() - t0);
    N.chat('New York is ready (' + Math.round(L.builtMs / 1000) + ' s). You can go there now.');
    return true;
  })().catch((e) => { L.state = 'failed'; say('could not load: ' + (e && e.message || e)); building = null; L.failedAt = Date.now(); L.wantBuild = false; N.chat('New York could not load (' + L.why + '). Type /nyc load to try again.'); return false; });
  return building;
}

// ---------------------------------------------------------------- bounds of every piece
const isDrawable = (o) => (o.isMesh || o.isLine || o.isPoints) && !!o.geometry && !!o.geometry.attributes && !!o.geometry.attributes.position;
function measure(o) {
  const g = o.geometry, box = new THREE.Box3(), sph = new THREE.Sphere();
  try {
    if (o.isInstancedMesh || o.isBatchedMesh) {
      if (o.isInstancedMesh && !o.count) return null;
      o.computeBoundingBox(); o.computeBoundingSphere();
      if (!o.boundingBox || !o.boundingSphere) return null;
      box.copy(o.boundingBox).applyMatrix4(o.matrixWorld); sph.copy(o.boundingSphere).applyMatrix4(o.matrixWorld);
    } else {
      if (!g.boundingBox) g.computeBoundingBox(); if (!g.boundingSphere) g.computeBoundingSphere();
      box.copy(g.boundingBox).applyMatrix4(o.matrixWorld); sph.copy(g.boundingSphere).applyMatrix4(o.matrixWorld);
    }
  } catch (e) { return null; }
  if (!Number.isFinite(sph.radius) || sph.radius <= 0 || !Number.isFinite(box.max.z)) return null;
  return { box, sph };
}
function underTrees(o) { for (let p = o; p; p = p.parent) if (p.name === 'Trees') return true; return false; }

// pieces entirely north of the clip plane are never seen: remove them (they were never on the GPU)
function trimNorth(cz) {
  const kill = [];
  scene.traverse((o) => { if (!isDrawable(o) || underTrees(o)) return; const m = measure(o); if (m && m.box.max.z < cz - 1) kill.push(o); });
  const killed = new Set(kill), keep = new Set(); scene.traverse((o) => { if (isDrawable(o) && !killed.has(o)) keep.add(o.geometry); });
  for (const o of kill) { if (o.parent) o.parent.remove(o); }
  // free geometry no remaining piece uses (CPU memory; nothing was uploaded yet)
  const gone = new Set(kill.map((o) => o.geometry).filter((g) => !keep.has(g)));
  for (const g of gone) { try { g.dispose(); } catch (e) {} }
  L.trimmed = kill.length; return kill.length;
}

// compile one shader per material instead of drawing the whole island once (which used to upload all
// of New York's geometry to graphics memory in one go)
async function warmShaders(sp) {
  const reps = new Map();
  scene.traverse((o) => {
    if (!isDrawable(o) || !o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const key = mats.map((m) => m.uuid).join(',') + '|' + (o.isInstancedMesh ? 1 : o.isBatchedMesh ? 2 : 0) + '|' + Object.keys(o.geometry.attributes).sort().join(',') + '|' + o.layers.mask + '|' + (o.geometry.index ? 1 : 0);
    if (!reps.has(key)) reps.set(key, o);
  });
  const saved = [];
  scene.traverse((o) => { saved.push([o, o.visible, o.frustumCulled]); if (!o.isLight && o !== light.sky && !(light.sky && isChildOf(o, light.sky))) o.visible = false; });
  for (const o of reps.values()) { o.frustumCulled = false; for (let p = o; p; p = p.parent) p.visible = true; }
  cam.position.set(0, 40, 0); cam.updateMatrixWorld(true);
  try { R.setRenderTarget(sp.renderTarget); await R.compileAsync(scene, cam); }
  catch (e) { N.say('[city] compile: ' + e.message); }
  finally { try { R.setRenderTarget(null); } catch (e) {} for (const [o, v, f] of saved) { o.visible = v; o.frustumCulled = f; } }
  L.shaders = reps.size;
}
function isChildOf(o, p) { for (let q = o.parent; q; q = q.parent) if (q === p) return true; return false; }

// ---------------------------------------------------------------- streaming by distance
// Out-of-range pieces are moved to a layer no camera draws (so slop's own visibility and level of detail
// are never fought with), then their buffers are released from graphics memory after RELEASE_AFTER_MS.
const OFF_LAYER = 30;
let pieces = [], users = null, released = new Set(), relT = 0;
function setupStreaming() {
  pieces = []; users = new Map(); released = new Set();
  const attrsOf = (o) => {
    const g = o.geometry, a = [];
    for (const k in g.attributes) { const x = g.attributes[k]; if (x && x.isBufferAttribute && !x.isInterleavedBufferAttribute) a.push(x); }
    if (g.index && g.index.isBufferAttribute) a.push(g.index);
    if (o.instanceMatrix && o.instanceMatrix.isBufferAttribute) a.push(o.instanceMatrix);
    if (o.instanceColor && o.instanceColor.isBufferAttribute) a.push(o.instanceColor);
    return a;
  };
  const use = (a, p) => { let u = users.get(a); if (!u) users.set(a, (u = { list: [], pinned: false, bytes: (a.array && a.array.byteLength) || 0 })); if (p) u.list.push(p); else u.pinned = true; };
  scene.traverse((o) => {
    if (!isDrawable(o)) return;
    const attrs = attrsOf(o);
    // always drawn: pieces that follow the camera (frustumCulled off), the trees (slop streams them
    // itself), anything island-sized, and anything without usable bounds
    let m = null;
    if (o.frustumCulled !== false && !underTrees(o) && !isChildOf(o, light.sky || {})) m = measure(o);
    if (!m || m.sph.radius > 2500) { attrs.forEach((a) => use(a, null)); return; }
    const top = m.box.max.y, h = m.box.max.y - m.box.min.y;
    const p = { o, x: m.sph.center.x, y: m.sph.center.y, z: m.sph.center.z, r: m.sph.radius, kind: top > 45 ? 'far' : (h < 4 && top < 12) ? 'flat' : 'near', mask: o.layers.mask, out: false, outAt: 0, attrs };
    pieces.push(p); attrs.forEach((a) => use(a, p));
  });
  L.total = pieces.length;
  let bytes = 0; for (const u of users.values()) bytes += u.bytes; L.cityMB = Math.round(bytes / 1e6);
}
function stream(pos) {
  const lim = limits(), now = performance.now(); let drawn = 0;
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i], d = Math.hypot(p.x - pos.x, p.y - pos.y, p.z - pos.z) - p.r, l = lim[p.kind];
    const out = p.out ? d > l : d > l * 1.1;
    if (out !== p.out) {
      p.out = out;
      if (out) { p.outAt = now; p.o.layers.set(OFF_LAYER); }
      else { p.o.layers.mask = p.mask; for (const a of p.attrs) released.delete(a); }
    }
    if (!out) drawn++;
  }
  L.drawn = drawn;
  if (now - relT < 1000) return; relT = now;
  // release what nobody in range uses
  for (const p of pieces) {
    if (!p.out || now - p.outAt < RELEASE_AFTER_MS) continue;
    for (const a of p.attrs) {
      if (released.has(a)) continue; const u = users.get(a); if (!u || u.pinned) continue;
      let all = true; for (const q of u.list) if (!q.out || now - q.outAt < RELEASE_AFTER_MS) { all = false; break; }
      if (!all) continue;
      try { a.dispatchEvent({ type: 'dispose' }); } catch (e) {}
      released.add(a);
    }
  }
  let fb = 0; for (const a of released) fb += (users.get(a) || {}).bytes || 0; L.freedMB = Math.round(fb / 1e6);
}

// game clock -> slop time of day
function presetFor(h) {
  if (h >= 21 || h < 5) return 'midnight';
  if (h < 6) return 'twilight';
  if (h < 9) return 'golden';
  if (h < 17) return 'midday';
  if (h < 19.5) return 'golden';
  return 'twilight';
}
function gameHour() { // the game keeps its clock in sim.timeMinutes (the HUD clock reads the same)
  try { const sm = N.sim(); if (sm && Number.isFinite(sm.timeMinutes)) return (sm.timeMinutes % 1440) / 60; } catch (e) {}
  try { const r = N.RR && N.RR(), c = r && r.runtime && r.runtime.game && r.runtime.game.clock; if (c && Number.isFinite(c.hours)) return c.hours + (c.minutes || 0) / 60; } catch (e) {}
  try { const c = N.sim().clock; if (c && Number.isFinite(c.hours)) return c.hours + (c.minutes || 0) / 60; } catch (e) {}
  return null;
}
function syncTime(now, instant) {
  const st = N.store && N.store(); const fixed = (st && st.slopTime) || CFG.TIME || 'game';
  let id = fixed;
  if (fixed === 'game') { const h = gameHour(); id = h == null ? 'golden' : presetFor(h); }
  if (id === lastPreset) return;
  lastPreset = id;
  if (instant) { light.applyPreset(id); grade.applyPreset(light.activePresetId); }
  else { light.transitionTo(id, 3); grade.transitionTo(light.activePresetId, 3); }
}

// the slop frame sits on the game exactly like the v7.8 city: rotated by -theta about y, pivot on the anchor
let G = null, Ginv = null, M = null;
function frameMatrices(T) {
  const X = N.X; G = new T.Matrix4(); Ginv = new T.Matrix4(); M = new T.Matrix4();
  const p0 = { x: X.px * X.c - X.pz * X.s, z: X.px * X.s + X.pz * X.c };
  const r = new T.Matrix4().makeRotationY(-X.theta), t = new T.Matrix4().makeTranslation(X.ax - p0.x, X.ground, X.az - p0.z);
  G.multiplyMatrices(t, r); Ginv.copy(G).invert();
}

// one city frame, drawn from the game camera (ec), size w x h device pixels
function renderCity(ec, w, h) {
  const t0 = performance.now();
  const now = t0 / 1000, dt = lastT ? Math.min(0.05, Math.max(0.001, now - lastT)) : 1 / 60; lastT = now; elapsed += dt;
  if (!G) frameMatrices(THREE);
  const Q = PRESETS[L.quality] || PRESETS.low, lim = limits();
  // sizes snap to 64 px steps so the game's changing resolution (x0.85 etc.) doesn't resize the picture every frame
  const sw = Math.max(64, Math.round(w * Q.scale / 64) * 64), sh = Math.max(64, Math.round(h * Q.scale / 64) * 64);
  if (canvas.width !== sw || canvas.height !== sh) R.setSize(sw, sh, false);
  // camera: same lens (field of view), same pose, in the city's frame; it sees no further than the load radius
  cam.fov = ec.fov; cam.aspect = ec.aspect || sw / sh; cam.zoom = ec.zoom || 1;
  cam.near = Math.max(0.1, ec.near || 0.3); cam.far = Math.max(cam.near + 10, lim.view);
  if (ec.filmOffset) cam.filmOffset = ec.filmOffset;
  cam.updateProjectionMatrix();
  M.multiplyMatrices(Ginv, ec.matrixWorld); cam.matrix.copy(M); cam.matrix.decompose(cam.position, cam.quaternion, cam.scale); cam.updateMatrixWorld(true);
  if (world.details.signalClock) world.details.signalClock.value = elapsed;
  if (world.boroughs.update) world.boroughs.update(elapsed);
  world.blocks.update(cam.position.x, cam.position.z);
  if (world.blocks.updateLights) world.blocks.updateLights(cam);
  if (world.details.update) world.details.update(cam);
  if (now - presetT > 2) { presetT = now; syncTime(now, !lastPreset); }
  light.update(cam.position); grade.update();
  try { light.sunLight.updateMatrixWorld(true); if (light.hemiLight) light.hemiLight.updateMatrixWorld(true); } catch (e) {}
  world.updateSceneCulling(cam.position);
  stream(cam.position);
  try { pipe.render(); }
  catch (e) {
    if (world.clip && world.clip.enabled !== false) { world.clip.enabled = false; N.say('[city] render with clipping failed, retrying without: ' + e.message); pipe.render(); }
    else throw e;
  }
  L.frames++; const ms = performance.now() - t0; L.ms = L.ms ? L.ms * 0.95 + ms * 0.05 : ms;
}

// v8.5: the depth picture, drawn into the canvas over the colour one (call after the colour was copied out)
function renderDepth() {
  if (!depthPipe || depthBad > 3) return false;
  try { depthNF.nU.value = cam.near; depthNF.fU.value = cam.far; depthPipe.render(); return true; }
  catch (e) { depthBad++; if (depthBad > 3) N.say('[city] depth picture off: ' + (e && e.message)); return false; }
}
// ---------------------------------------------------------------- WebGL side (the game)
let GL = null; // { tex, mat, sky, trigger, T }
let fid = 0, doneFid = -1, lastErr = 0;
(function count() { fid++; requestAnimationFrame(count); })();

const VS = `
#include <common>
#include <logdepthbuf_pars_vertex>
void main() {
#include <begin_vertex>
#include <project_vertex>
#include <logdepthbuf_vertex>
}`;
// v8.5: the city's own depth (metres, 24 bits in RGB, 1/1024 m steps) turned into this renderer's depth value
const DEPTH_GLSL = `
uniform highp sampler2D dmap; uniform float dOn; uniform vec2 dSize; uniform mat4 pm;
float rrCityZ() { // metres from the camera along its axis, or -1 where the city drew nothing
  vec2 u = clamp((gl_FragCoord.xy - vp.xy) / vp.zw, 0.0, 0.99999);
  vec3 e = floor(texelFetch(dmap, ivec2(u * dSize), 0).rgb * 255.0 + 0.5);
  float v = e.r * 65536.0 + e.g * 256.0 + e.b;
  return v > 16777214.5 ? -1.0 : v / 1024.0;
}
float rrDepth(float z) {
  z = z * 1.0015 + 0.03; // a hair behind the city's surface, so feet on the ground or a step don't sink into it
#if defined( USE_LOGARITHMIC_DEPTH_BUFFER )
  return log2(1.0 + z) * logDepthBufFC * 0.5;
#else
  vec4 c = pm * vec4(0.0, 0.0, -z, 1.0); float n = clamp(c.z / c.w, -1.0, 1.0);
  #ifdef USE_REVERSED_DEPTH_BUFFER
  return clamp(n, 0.0, 1.0);
  #else
  return n * 0.5 + 0.5;
  #endif
#endif
}
// v9.3: San Andreas' own distance fog (same colour, start and end) laid over the city picture
uniform vec3 fogC; uniform vec3 fogR;
vec3 rrFog(vec3 c, float z, float lin) {
  if (fogR.z < 0.5 || z <= 0.0) return c;
  vec3 f = lin > 0.5 ? fogC : pow(max(fogC, vec3(0.0)), vec3(1.0 / 2.2));
  return mix(c, f, smoothstep(fogR.x, fogR.y, z));
}`;
const FS = `
uniform sampler2D map; uniform vec4 vp; uniform float on; uniform float lin;
#include <logdepthbuf_pars_fragment>
${DEPTH_GLSL}
void main() {
#include <logdepthbuf_fragment>
  if (on < 0.5) discard;
  vec4 t = texture2D(map, (gl_FragCoord.xy - vp.xy) / vp.zw);
  if (t.a < 0.5) discard; // no New York here: San Andreas' sky shows through
  vec3 c = t.rgb;
  if (lin > 0.5) c = pow(c, vec3(2.2));
  if (dOn > 0.5) c = rrFog(c, rrCityZ(), lin);
  gl_FragColor = vec4(c, 1.0);
}`;
// the game's rough invisible copy of New York: the picture's colour, and the picture's own depth where it has one
const FS_CITY = `
uniform sampler2D map; uniform vec4 vp; uniform float on; uniform float lin;
#include <logdepthbuf_pars_fragment>
${DEPTH_GLSL}
void main() {
#include <logdepthbuf_fragment>
#if !defined( USE_LOGARITHMIC_DEPTH_BUFFER )
  gl_FragDepth = gl_FragCoord.z;
#endif
  if (on < 0.5) discard;
  vec4 t = texture2D(map, (gl_FragCoord.xy - vp.xy) / vp.zw);
  if (t.a < 0.5) discard;
  float fz = -1.0;
  if (dOn > 0.5) { float z = rrCityZ(); fz = z; if (z > 0.0) gl_FragDepth = rrDepth(z); }
  vec3 c = t.rgb;
  if (lin > 0.5) c = pow(c, vec3(2.2));
  c = rrFog(c, fz, lin);
  gl_FragColor = vec4(c, 1.0);
}`;
// a full-screen layer drawn before everything solid of the game: the city's colour at the city's depth, so every
// step, rail, kiosk, bench and tree hides CJ and cars exactly where it is in front of them
const FRONT_VS = `
#include <common>
#include <logdepthbuf_pars_vertex>
void main() { gl_Position = vec4(position.xy, 0.0, 1.0);
#include <logdepthbuf_vertex>
}`;
const FS_FRONT = `
uniform sampler2D map; uniform vec4 vp; uniform float on; uniform float lin;
#include <logdepthbuf_pars_fragment>
${DEPTH_GLSL}
void main() {
  if (on < 0.5 || dOn < 0.5) discard;
  vec4 t = texture2D(map, (gl_FragCoord.xy - vp.xy) / vp.zw);
  if (t.a < 0.5) discard;
  float z = rrCityZ(); if (z <= 0.0) discard;
  gl_FragDepth = rrDepth(z);
  vec3 c = t.rgb;
  if (lin > 0.5) c = pow(c, vec3(2.2));
  c = rrFog(c, z, lin);
  gl_FragColor = vec4(c, 1.0);
}`;
const FS_FB = `
uniform sampler2D map; uniform vec4 vp; uniform float on; uniform float lin; uniform vec3 fb;
#include <logdepthbuf_pars_fragment>
${DEPTH_GLSL}
void main() {
#include <logdepthbuf_fragment>
  vec3 c = fb; float fz = -1.0;
  if (on > 0.5) { vec4 t = texture2D(map, (gl_FragCoord.xy - vp.xy) / vp.zw); if (t.a >= 0.5) { c = t.rgb; if (dOn > 0.5) fz = rrCityZ(); } }
  if (lin > 0.5) c = pow(c, vec3(2.2));
  c = rrFog(c, fz, lin);
  gl_FragColor = vec4(c, 1.0);
}`;
const SKY_VS = `
uniform float farD; uniform mat4 invProj;
#include <common>
#include <logdepthbuf_pars_vertex>
void main() {
  vec4 v = invProj * vec4(position.xy, 0.0, 1.0); v.xyz /= v.w;
  vec3 p = v.xyz / max(1e-6, -v.z) * farD;
  gl_Position = projectionMatrix * vec4(p, 1.0);
  gl_Position.z = gl_Position.w * 0.99999; // the back of the depth range: anything the game drew is in front
#include <logdepthbuf_vertex>
}`;

function makeGL() {
  const T = N.T(); if (!T) return null;
  let texW = canvas.width, texH = canvas.height;
  let tex = new T.CanvasTexture(canvas); tex.generateMipmaps = false; tex.minFilter = T.LinearFilter; tex.magFilter = T.LinearFilter;
  if ('colorSpace' in tex) tex.colorSpace = T.NoColorSpace || '';
  // v8.5: the depth picture (same canvas, uploaded right after the colour; read texel by texel, never blended)
  const mkD = () => { const d = new T.CanvasTexture(canvas); d.generateMipmaps = false; d.minFilter = T.NearestFilter; d.magFilter = T.NearestFilter; if ('colorSpace' in d) d.colorSpace = T.NoColorSpace || ''; return d; };
  let dtex = mkD(); const dState = { on: 0 };
  const vp = new T.Vector4(), main = () => N.camera();
  const dUni = () => ({ dmap: { value: dtex }, dOn: { value: 0 }, dSize: { value: new T.Vector2(texW, texH) }, pm: { value: new T.Matrix4() }, fogC: { value: new T.Vector3(0.7, 0.75, 0.8) }, fogR: { value: new T.Vector3(150, 400, 0) } });
  const prep = (m, sky) => {
    m.onBeforeRender = function (renderer, sc, camera) {
      const ok = L.on && camera === main() && (!sky || L.skyOn);
      m.uniforms.on.value = ok ? 1 : 0;
      if (ok) {
        renderer.getCurrentViewport(vp); m.uniforms.vp.value.copy(vp);
        const rt = renderer.getRenderTarget(); m.uniforms.lin.value = rt && rt.texture && rt.texture.type !== T.UnsignedByteType ? 1 : 0;
        if (sky) { m.uniforms.farD.value = (camera.far || 3000) * 0.995; m.uniforms.invProj.value.copy(camera.projectionMatrixInverse); }
        if (m.uniforms.fogR) { const fg = sc && sc.fog; if (fg && fg.isFog && fg.color) { m.uniforms.fogC.value.set(fg.color.r, fg.color.g, fg.color.b); m.uniforms.fogR.value.set(fg.near, Math.max(fg.near + 1, fg.far), 1); } else m.uniforms.fogR.value.z = 0; }
        if (m.uniforms.dOn) { m.uniforms.dOn.value = dState.on; m.uniforms.dmap.value = dtex; m.uniforms.dSize.value.set(texW, texH); m.uniforms.pm.value.copy(camera.projectionMatrix); }
      } else if (m.uniforms.dOn) m.uniforms.dOn.value = 0;
      m.uniformsNeedUpdate = true;
    };
    return m;
  };
  const mat = prep(new T.ShaderMaterial({ uniforms: { map: { value: tex }, vp: { value: new T.Vector4(0, 0, 1, 1) }, on: { value: 0 }, lin: { value: 0 }, ...dUni() }, vertexShader: VS, fragmentShader: CFG.DEPTH === false ? FS : FS_CITY, fog: false, toneMapped: false, side: T.DoubleSide }));
  // v8.5: the city layer in front (see FS_FRONT): first of everything solid the game draws, after its sky
  const frontMat = prep(new T.ShaderMaterial({ uniforms: { map: { value: tex }, vp: { value: new T.Vector4(0, 0, 1, 1) }, on: { value: 0 }, lin: { value: 0 }, ...dUni() }, vertexShader: FRONT_VS, fragmentShader: FS_FRONT, fog: false, toneMapped: false, depthTest: true, depthWrite: true }));
  frontMat.name = 'RR_NYC_FRONT';
  const front = new T.Mesh(new T.PlaneGeometry(2, 2), frontMat); front.name = 'RR_NYC_FRONT'; front.frustumCulled = false; front.renderOrder = -5e7; front.matrixAutoUpdate = false;
  mat.name = 'RR_NYC_CITY'; mat.userData.rrCity = true;
  // v8.3: the blank United States land around New York shows the city picture too, and its own colour where
  // the city draws nothing (instead of a hole)
  const extra = [];
  L.pictureMat = (rgb) => {
    const m = prep(new T.ShaderMaterial({ uniforms: { map: { value: tex }, vp: { value: new T.Vector4(0, 0, 1, 1) }, on: { value: 0 }, lin: { value: 0 }, fb: { value: new T.Vector3(rgb[0], rgb[1], rgb[2]) }, ...dUni() }, vertexShader: VS, fragmentShader: FS_FB, fog: false, toneMapped: false, side: T.DoubleSide }));
    m.name = 'RR_US_PICTURE'; extra.push(m); return m;
  };
  const skyMat = prep(new T.ShaderMaterial({ uniforms: { map: { value: tex }, vp: { value: new T.Vector4(0, 0, 1, 1) }, on: { value: 0 }, lin: { value: 0 }, farD: { value: 2000 }, invProj: { value: new T.Matrix4() }, ...dUni() }, vertexShader: SKY_VS, fragmentShader: FS, fog: false, toneMapped: false, transparent: true, blending: T.NoBlending, depthWrite: false, depthTest: true, depthFunc: T.LessEqualDepth }), true); // drawn after everything, also after a see-through sky
  const sky = new T.Mesh(new T.PlaneGeometry(2, 2), skyMat); sky.name = 'RR_NYC_SKY'; sky.frustumCulled = false; sky.renderOrder = 1e9; sky.matrixAutoUpdate = false;
  // drawn first every frame with the game camera: renders the city for this frame
  const tg = new T.BufferGeometry(); tg.setAttribute('position', new T.BufferAttribute(new Float32Array(9), 3));
  const trigger = new T.Mesh(tg, new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false }));
  trigger.name = 'RR_NYC_CITY_TRIGGER'; trigger.frustumCulled = false; trigger.renderOrder = -1e9; trigger.matrixAutoUpdate = false;
  // the city frame is drawn by whichever comes first each frame: the trigger mesh, a city mesh, the sky,
  // or (if the game never draws any of them with its camera) a timer right after the game's frame
  const frameNow = (renderer, camera, via) => {
    if (!L.on || doneFid === fid) return;
    doneFid = fid; L.via = via;
    try {
      const sz = renderer ? renderer.getDrawingBufferSize(new T.Vector2()) : new T.Vector2((globalThis.innerWidth || 1280) * (globalThis.devicePixelRatio || 1), (globalThis.innerHeight || 720) * (globalThis.devicePixelRatio || 1));
      renderCity(camera, sz.x, sz.y);
      // v8.2.1: WebGL can't copy a bigger or smaller picture into the old texture ("Offset overflows texture
      // dimensions"), which froze the city on its last good frame. A new size gets a new texture.
      if (canvas.width !== texW || canvas.height !== texH) {
        const old = tex; tex = new T.CanvasTexture(canvas); tex.generateMipmaps = false; tex.minFilter = T.LinearFilter; tex.magFilter = T.LinearFilter;
        if ('colorSpace' in tex) tex.colorSpace = T.NoColorSpace || '';
        mat.uniforms.map.value = tex; skyMat.uniforms.map.value = tex; frontMat.uniforms.map.value = tex; { const od = dtex; dtex = mkD(); try { od.dispose(); } catch (x) {} } extra.forEach((m) => { m.uniforms.map.value = tex; }); texW = canvas.width; texH = canvas.height; L.resizes = (L.resizes || 0) + 1;
        try { old.dispose(); } catch (x) {}
      }
      tex.needsUpdate = true; L.drawnFrames = (L.drawnFrames || 0) + 1;
      // v8.5: copy the colour out now, then draw the depth picture into the canvas and copy that too
      dState.on = 0;
      if (depthPipe && renderer && renderer.initTexture && CFG.DEPTH !== false && !L.depthOff) {
        renderer.initTexture(tex);
        if (renderDepth()) { dtex.needsUpdate = true; renderer.initTexture(dtex); dState.on = 1; L.depthFrames = (L.depthFrames || 0) + 1; }
      }
    } catch (e) {
      const t = Date.now(); if (t - lastErr > 10000) { lastErr = t; N.say('[city] frame: ' + (e && e.message)); try { console.warn('[NYC] city frame failed:', e); } catch (x) {} }
      L.errors = (L.errors || 0) + 1; if (L.errors > 30) { L.state = 'failed'; L.wantBuild = false; say('too many drawing errors: ' + (e && e.message)); setLayer(false); }
    }
  };
  trigger.onBeforeRender = function (renderer, sc, camera) { if (camera === main()) frameNow(renderer, camera, 'trigger'); };
  for (const m of [mat, skyMat, frontMat]) {
    const ob = m.onBeforeRender;
    m.onBeforeRender = function (renderer, sc, camera) { if (camera === main()) frameNow(renderer, camera, m === mat ? 'city mesh' : m === frontMat ? 'front' : 'sky'); return ob.apply(this, arguments); };
  }
  (function fallback() {
    requestAnimationFrame(fallback);
    if (!L.on || doneFid >= fid - 1) return;
    const c = main(); if (!c) return;
    c.updateMatrixWorld(); frameNow(null, c, 'timer');
  })();
  return { T, get tex() { return tex; }, mat, sky, trigger, front, dState };
}

// every mesh of the game's invisible copy of New York shows the city picture (there is no classic look any more)
function useCityMats() {
  const m = N.mats; if (!m || !N.root || !GL) return;
  if (!m._classic) m._classic = { facade: m.facade, plain: m.plain, water: m.water };
  // v8.7: one water only, San Andreas' own sea. New York's harbour plane is hidden, so the game's stand-in
  // water would only paint an empty picture over the sea: it stays out of sight too.
  const C = m._classic, from = new Set(NYC_WATER ? [C.facade, C.plain, C.water] : [C.facade, C.plain]);
  N.root.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    if (!NYC_WATER && (o.material === C.water || o.name === 'nyc-water')) { o.visible = false; return; }
    if (from.has(o.material)) o.material = GL.mat;
  });
  m.facade = GL.mat; m.plain = GL.mat; m.water = NYC_WATER ? GL.mat : C.water;
}
function setLayer(on) {
  if (on && !GL) GL = makeGL();
  if (N.root) N.root.visible = !!(on && GL);
  if (on === L.on || !GL) return;
  L.on = on; L._root = N.root; window.RRNYC_ADS_ACTIVE = !!on;
  if (on) useCityMats();
  const sc = N.scene();
  if (on && sc) { sc.add(GL.trigger); sc.add(GL.sky); if (CFG.DEPTH !== false) sc.add(GL.front); }
  if (!on) { if (GL.trigger.parent) GL.trigger.parent.remove(GL.trigger); if (GL.sky.parent) GL.sky.parent.remove(GL.sky); if (GL.front.parent) GL.front.parent.remove(GL.front); }
  N.say('[city] ' + (on ? 'New York shown' : 'New York hidden'));
}
L.set = setLayer;

// ---------------------------------------------------------------- collision (v8.1.1)
// The game collides with the real city's own collision data, built around the player in 64 m cells:
// buildings (boxes, turned boxes and real outlines), landmarks, elevated-subway columns and ramps,
// subway entrances, raised curbs / sidewalks / road dividers (0.22 m slabs, so you walk up onto them),
// Central Park's raised ground, poles, street lights, traffic signals, hydrants, barricades and tree trunks.
// It replaces the old v7.8 building colliders. The flat street level underneath stays as it was.
const COL = { cells: new Map(), index: null, world: null, built: 0, shapes: 0, on: false };
const CELL = 64;
function colIndex() {
  if (COL.index || !colSrc) return COL.index;
  const idx = new Map(), add = (k, item) => { let l = idx.get(k); if (!l) idx.set(k, (l = [])); l.push(item); };
  const key = (x, z) => Math.floor(x / CELL) + ',' + Math.floor(z / CELL);
  const cz = CFG.CLIP_Z == null ? -7150 : CFG.CLIP_Z;
  for (const c of colSrc.colliders) { if (!c || !(c.maxY > 0.3)) continue; const x = (c.minX + c.maxX) / 2, z = (c.minZ + c.maxZ) / 2; if (z < cz) continue; if (c.maxX - c.minX > 600 || c.maxZ - c.minZ > 600) continue; add(key(x, z), { t: 'c', c }); }
  for (const f of colSrc.footprints) { if (!f) continue; const w = f.maxX - f.minX, d = f.maxZ - f.minZ; if (w > 6 || d > 6) continue; const x = (f.minX + f.maxX) / 2, z = (f.minZ + f.maxZ) / 2; if (z < cz) continue; add(key(x, z), { t: 'f', f }); }
  for (const t of colSrc.trees) { if (!t || !Number.isFinite(t.x) || t.z < cz) continue; add(key(t.x, t.z), { t: 't', p: t }); }
  if (cityCfg && cityCfg.BLOCKS) for (const b of cityCfg.BLOCKS) {
    if (!b.poly || b.poly.length < 3 || (b.park > 0.6 && !b.median)) continue; if (b.maxZ < cz) continue;
    add(key(b.cx, b.cz), { t: 'b', b });
  }
  const cp = cityCfg && cityCfg.CENTRAL_PARK_BOUNDS; if (cp) COL.park = cp;
  COL.index = idx; return idx;
}
const toE = (x, y, z) => { const v = new THREE.Vector3(x, y, z).applyMatrix4(G); return v; };
function quatY(phi) { return { x: 0, y: Math.sin(phi / 2), z: 0, w: Math.cos(phi / 2) }; }
function prism(ring, y0, y1, out) { // walls (and the top) of a vertical prism, slop frame -> engine frame
  const n = ring.length, vb = out.v.length / 3;
  for (const p of ring) { const a = toE(p.x, y0, p.z), b = toE(p.x, y1, p.z); out.v.push(a.x, a.y, a.z, b.x, b.y, b.z); }
  for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = vb + i * 2, b = vb + j * 2; out.i.push(a, b, a + 1, b, b + 1, a + 1); }
  try {
    const tris = THREE.ShapeUtils.triangulateShape(ring.map((p) => new THREE.Vector2(p.x, p.z)), []);
    for (const t of tris) out.i.push(vb + t[0] * 2 + 1, vb + t[2] * 2 + 1, vb + t[1] * 2 + 1);
  } catch (e) {}
}
function buildCell(k, items) {
  const RP = N.rapier(), w = N.world(); if (!RP || !w) return null;
  const rb = w.createRigidBody(RP.RigidBodyDesc.fixed()), cols = [];
  const box = (cx, cz, hx, hz, y0, y1, theta) => {
    const c = toE(cx, (y0 + y1) / 2, cz);
    const d = RP.ColliderDesc.cuboid(Math.max(0.05, hx), Math.max(0.05, (y1 - y0) / 2), Math.max(0.05, hz)).setTranslation(c.x, c.y, c.z).setRotation(quatY((theta || 0) - N.X.theta)).setFriction(0.9);
    cols.push(w.createCollider(d, rb));
  };
  const mesh = { v: [], i: [] };
  for (const it of items) {
    try {
      if (it.t === 'c') {
        const c = it.c, y0 = c.minY || 0, y1 = c.maxY;
        if (c.polygon && c.polygon.outer && c.polygon.outer.length >= 3) prism(c.polygon.outer, y0, y1, mesh);
        else if (c.obb) box(c.obb.cx, c.obb.cz, c.obb.hx, c.obb.hz, y0, y1, Math.atan2(c.obb.sn, c.obb.cs));
        else box((c.minX + c.maxX) / 2, (c.minZ + c.maxZ) / 2, (c.maxX - c.minX) / 2, (c.maxZ - c.minZ) / 2, y0, y1, 0);
      } else if (it.t === 'f') {
        const f = it.f, wd = f.maxX - f.minX, dp = f.maxZ - f.minZ, pole = wd < 1 && dp < 1;
        box((f.minX + f.maxX) / 2, (f.minZ + f.maxZ) / 2, wd / 2, dp / 2, 0, pole ? 4.5 : 1.4, 0);
      } else if (it.t === 't') {
        const p = it.p, r = 0.22 * (p.scale || 1), c = toE(p.x, (p.y || 0) + 2, p.z);
        cols.push(w.createCollider(RP.ColliderDesc.cylinder(2, r).setTranslation(c.x, c.y, c.z), rb));
      } else if (it.t === 'tri') {
        const a = it.a, vb = mesh.v.length / 3, ge = G.elements;
        for (let j = 0; j < a.length; j += 3) { const x = a[j], y = a[j + 1], z = a[j + 2]; mesh.v.push(ge[0] * x + ge[4] * y + ge[8] * z + ge[12], ge[1] * x + ge[5] * y + ge[9] * z + ge[13], ge[2] * x + ge[6] * y + ge[10] * z + ge[14]); }
        for (let j = 0; j < a.length / 3; j++) mesh.i.push(vb + j);
      } else if (it.t === 'p') {
        const c = toE(it.x, it.y, it.z), qp = new THREE.Quaternion(it.q[0], it.q[1], it.q[2], it.q[3]), qe = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -N.X.theta).multiply(qp);
        const d = RP.ColliderDesc.cuboid(Math.max(0.03, it.hx), Math.max(0.03, it.hy), Math.max(0.03, it.hz)).setTranslation(c.x, c.y, c.z).setRotation({ x: qe.x, y: qe.y, z: qe.z, w: qe.w }).setFriction(0.9);
        cols.push(w.createCollider(d, rb));
      } else if (it.t === 'b') {
        prism(it.b.poly, -0.3, (cityCfg.ISLAND_BOUNDS && cityCfg.ISLAND_BOUNDS.sidewalkHeight) || 0.22, mesh);
      }
    } catch (e) {}
  }
  if (mesh.i.length) {
    try { cols.push(w.createCollider(RP.ColliderDesc.trimesh(new Float32Array(mesh.v), new Uint32Array(mesh.i)).setFriction(0.9), rb)); } catch (e) { N.say('[city] collision ' + k + ': ' + e.message); }
  }
  for (const c of cols) N.own.add(c);
  COL.shapes += cols.length; return { rb, cols, w };
}
// v8.5: every solid little thing the city draws near the ground (steps, rails, kiosks, newsstands, benches,
// planters, booths, statues, bollards, bus shelters...) gets a box of its own, from the real mesh: its own box
// shape, turned like the mesh. Built once in slices after New York is ready, then streamed with the cells above.
const PROPS = { idx: null, state: 'idle', n: 0, ms: 0 };
const TRI_ROOTS = /^(ManhattanCityGrid|ManhattanLandmarks|ManhattanCityBlocks|ManhattanStreetDetails|Boroughs)$/; // their merged meshes give triangles
const PROP_SKIP = /tree|leaf|leaves|foliage|canopy|water|harbor|river|road|paint|marking|stripe|lane|crosswalk|light ?pool|glow|halo|beam|sky|cloud|shadow|decal|window ?light/i;
function buildPropIndex() {
  if (PROPS.state !== 'idle' || !scene || CFG.PROP_COLLISION === false) return;
  PROPS.state = 'building'; const t0 = performance.now();
  const idx = new Map(), key = (x, z) => Math.floor(x / CELL) + ',' + Math.floor(z / CELL), cz = CFG.CLIP_Z == null ? -7150 : CFG.CLIP_Z;
  const jobs = [];
  scene.traverse((o) => {
    if (!o.isMesh || !o.geometry || underTrees(o)) return;
    const mt = Array.isArray(o.material) ? o.material[0] : o.material; if (!mt) return;
    if (mt.transparent && mt.depthWrite === false) return;
    const nm = (o.name || '') + ' ' + (mt.name || '') + ' ' + (o.parent && o.parent.name || '');
    if (PROP_SKIP.test(nm)) return;
    const g = o.geometry; try { if (!g.boundingBox) { if (!g.attributes || !g.attributes.position || !g.attributes.position.array) return; g.computeBoundingBox(); } } catch (e) { return; }
    if (!g.boundingBox || !Number.isFinite(g.boundingBox.max.x)) return;
    if (!o.isInstancedMesh) { let r = o; while (r && !TRI_ROOTS.test(r.name || '')) r = r.parent; if (!r) return; } // merged pieces: only these groups
    jobs.push(o);
  });
  const mw = new THREE.Matrix4(), mi = new THREE.Matrix4(), pos = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), lc = new THREE.Vector3(), ls = new THREE.Vector3();
  const add = (o, m) => {
    const bb = o.geometry.boundingBox; bb.getCenter(lc); bb.getSize(ls);
    m.decompose(pos, q, sc);
    const hx = Math.abs(ls.x * sc.x) / 2, hy = Math.abs(ls.y * sc.y) / 2, hz = Math.abs(ls.z * sc.z) / 2;
    const c = lc.clone().applyMatrix4(m);
    // world-aligned extent of the turned box
    const e = new THREE.Matrix4().makeRotationFromQuaternion(q).elements;
    const ex = Math.abs(e[0]) * hx + Math.abs(e[4]) * hy + Math.abs(e[8]) * hz, ey = Math.abs(e[1]) * hx + Math.abs(e[5]) * hy + Math.abs(e[9]) * hz, ez = Math.abs(e[2]) * hx + Math.abs(e[6]) * hy + Math.abs(e[10]) * hz;
    if (c.y - ey > 2.0 || ey * 2 < 0.12) return;                       // overhead (awnings, signs) or flat
    if (ex > 20 || ez > 20) return;                                     // big pieces: buildings and ground have their own
    if (Math.min(hx, hz, hy) < 0.02) return;                            // paper-thin (posters, glass sheets)
    const isBox = !!(o.geometry.type === 'BoxGeometry' || o.geometry.parameters && o.geometry.parameters.depth != null && o.geometry.parameters.height != null);
    if (ey * 2 < 0.35 && !isBox && Math.max(ex, ez) > 3) return;      // paved slabs and plazas (walkable, done by the cells)
    if (c.z < cz) return;
    const k = key(c.x, c.z); let l = idx.get(k); if (!l) idx.set(k, (l = []));
    if (l.length < 1500) { l.push({ t: 'p', x: c.x, y: c.y, z: c.z, hx, hy, hz, q: [q.x, q.y, q.z, q.w] }); PROPS.n++; }
  };
  // merged meshes (slop merges every static prop of a group into a few big meshes): the triangles near the ground
  // (bottom under 6 m, top over 0.12 m: steps, curbs, planters, benches, walls, booths), binned by 64 m cell
  const triBins = new Map();
  // v8.7: the ground itself (borough land, Palisades, piers, plazas) is solid too, so nobody falls through land the
  // game's own ground doesn't cover. Small ground pieces go in the cells; big land sheets in one ground collider.
  const GROUND_ROOT = /^(Boroughs|ManhattanCityGrid)$/, WATER_Y = ((cityCfg && cityCfg.ISLAND_BOUNDS && cityCfg.ISLAND_BOUNDS.waterLevel) ?? -2.2) + 0.05;
  const bigGround = { a: new Float32Array(9 * 1024), n: 0 };
  const rootOf = (o) => { let r = o; while (r && !TRI_ROOTS.test(r.name || '')) r = r.parent; return r ? r.name : ''; };
  const tris = (o) => {
    const isGround = GROUND_ROOT.test(rootOf(o)) && !/water|harbor|river/i.test(o.name || '');
    const g = o.geometry, P = g.attributes.position; if (!P || !P.array) return;
    const I = g.index ? g.index.array : null, n = I ? (I.length / 3) | 0 : (P.count / 3) | 0, e = o.matrixWorld.elements;
    const W = (i, out, j) => { const x = P.getX(i), y = P.getY(i), z = P.getZ(i); out[j] = e[0] * x + e[4] * y + e[8] * z + e[12]; out[j + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; out[j + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; };
    const t9 = new Float64Array(9);
    for (let t = 0; t < n; t++) {
      W(I ? I[3 * t] : 3 * t, t9, 0); W(I ? I[3 * t + 1] : 3 * t + 1, t9, 3); W(I ? I[3 * t + 2] : 3 * t + 2, t9, 6);
      const lo = Math.min(t9[1], t9[4], t9[7]), hi = Math.max(t9[1], t9[4], t9[7]);
      if (lo >= 6.0) continue;
      if (hi <= 0.12 && !(isGround && lo > WATER_Y)) continue;          // flat: only real ground, never the water
      const mx = (t9[0] + t9[3] + t9[6]) / 3, mz = (t9[2] + t9[5] + t9[8]) / 3; if (mz < cz) continue;
      if (Math.max(t9[0], t9[3], t9[6]) - Math.min(t9[0], t9[3], t9[6]) > 60 || Math.max(t9[2], t9[5], t9[8]) - Math.min(t9[2], t9[5], t9[8]) > 60) {
        if (!isGround || lo <= WATER_Y - 0.05 || hi > 80) continue;        // huge sheets: only land, into the one ground collider
        if (bigGround.n + 9 > bigGround.a.length) { const na = new Float32Array(bigGround.a.length * 2); na.set(bigGround.a); bigGround.a = na; }
        bigGround.a.set(t9, bigGround.n); bigGround.n += 9; PROPS.groundTris = (PROPS.groundTris || 0) + 1; continue;
      }
      const k = key(mx, mz); let b = triBins.get(k); if (!b) triBins.set(k, (b = { a: new Float32Array(9 * 64), n: 0 }));
      if (b.n >= 9 * 16000) continue;
      if (b.n + 9 > b.a.length) { const na = new Float32Array(b.a.length * 2); na.set(b.a); b.a = na; }
      b.a.set(t9, b.n); b.n += 9; PROPS.tris = (PROPS.tris || 0) + 1;
    }
  };
  let ji = 0, ii = 0;
  (function slice() {
    const t1 = performance.now();
    try {
      while (ji < jobs.length && performance.now() - t1 < 8) {
        const o = jobs[ji];
        if (o.isInstancedMesh) {
          const n = o.count || 0;
          for (; ii < n && performance.now() - t1 < 8; ii++) { o.getMatrixAt(ii, mi); mw.multiplyMatrices(o.matrixWorld, mi); add(o, mw); }
          if (ii < n) break; ii = 0; ji++;
        } else { tris(o); ji++; }
      }
    } catch (e) { ji++; ii = 0; }
    if (ji < jobs.length) { setTimeout(slice, 30); return; }
    for (const [k, b] of triBins) { let l = idx.get(k); if (!l) idx.set(k, (l = [])); l.push({ t: 'tri', a: b.a.slice(0, b.n) }); }
    triBins.clear();
    PROPS.ground = bigGround.a.slice(0, bigGround.n);
    PROPS.idx = idx; PROPS.state = 'ready'; PROPS.ms = Math.round(performance.now() - t0);
    COL.stale = new Set(COL.cells.keys()); // swapped for cells with the props, a few per tick, nearest first
    N.say('[city] solid props: ' + PROPS.n + ' boxes, ' + (PROPS.tris || 0) + ' triangles (' + PROPS.ms + ' ms)');
  })();
}
function dropCell(h) { if (!h) return; for (const c of h.cols) N.own.delete(c); try { h.w.removeRigidBody(h.rb); } catch (e) {} COL.shapes -= h.cols.length; }
function parkCell() { // Central Park's ground is 1.24 m up
  const cp = COL.park, RP = N.rapier(), w = N.world(); if (!cp || !RP || !w || COL.parkCol) return;
  try {
    const rb = w.createRigidBody(RP.RigidBodyDesc.fixed()), hx = (cp.maxX - cp.minX) / 2, hz = (cp.maxZ - cp.minZ) / 2, c = toE((cp.minX + cp.maxX) / 2, 0.62 - 0.3, (cp.minZ + cp.maxZ) / 2);
    const col = w.createCollider(RP.ColliderDesc.cuboid(hx, 0.92, hz).setTranslation(c.x, c.y, c.z).setRotation(quatY(-N.X.theta)), rb);
    N.own.add(col); COL.parkCol = { rb, cols: [col], w };
  } catch (e) {}
}
function colTick() {
  if (CFG.COLLISION === false || L.state !== 'ready' || !colSrc) return;
  const w = N.world(); if (!w || !N.rapier()) return;
  if (COL.world !== w) { COL.cells.clear(); COL.stale = null; COL.parkCol = null; COL.groundCol = null; COL.world = w; COL.shapes = 0; } // a new game made a new physics world
  const pos = N.pos(); if (!pos) return;
  if (!G) frameMatrices(THREE);
  const near = N.distToNyc(pos) < 300; COL.on = near; N.slopCollision = near;
  const idx = colIndex(); if (!idx) return;
  if (!near) { for (const [k, h] of COL.cells) dropCell(h); COL.cells.clear(); if (COL.parkCol) { dropCell(COL.parkCol); COL.parkCol = null; } if (COL.groundCol) { dropCell(COL.groundCol); COL.groundCol = null; } return; }
  parkCell(); groundCell();
  const sp = toS(pos), R0 = CFG.COLLISION_RADIUS || 150, t0 = performance.now();
  const ix0 = Math.floor((sp.x - R0) / CELL), ix1 = Math.floor((sp.x + R0) / CELL), iz0 = Math.floor((sp.z - R0) / CELL), iz1 = Math.floor((sp.z + R0) / CELL);
  const want = [];
  for (let ix = ix0; ix <= ix1; ix++) for (let iz = iz0; iz <= iz1; iz++) { const k = ix + ',' + iz; if (!COL.cells.has(k)) want.push([Math.hypot((ix + 0.5) * CELL - sp.x, (iz + 0.5) * CELL - sp.z), k]); }
  want.sort((a, b) => a[0] - b[0]);
  // v8.7: a cell close to the player that isn't solid yet (fast car) gets more time this tick, so nobody outruns it
  const budget = want.length && want[0][0] < CELL * 1.2 ? 24 : 6;
  if (PROPS.state === 'idle') buildPropIndex();
  if (COL.stale && COL.stale.size) {
    const st = [...COL.stale].map((k) => { const [a, b] = k.split(',').map(Number); return [Math.hypot((a + 0.5) * CELL - sp.x, (b + 0.5) * CELL - sp.z), k]; }).sort((a, b) => a[0] - b[0]);
    for (const [, k] of st) { if (performance.now() - t0 > budget) break; COL.stale.delete(k); if (!COL.cells.has(k)) continue; const pr = PROPS.idx && PROPS.idx.get(k); const h = buildCell(k, pr ? (idx.get(k) || []).concat(pr) : (idx.get(k) || [])); dropCell(COL.cells.get(k)); COL.cells.set(k, h); }
  }
  for (const [, k] of want) { if (performance.now() - t0 > budget) break; const pr = PROPS.idx && PROPS.idx.get(k); COL.cells.set(k, buildCell(k, pr ? (idx.get(k) || []).concat(pr) : (idx.get(k) || []))); COL.built++; }
  for (const [k, h] of COL.cells) { const [a, b] = k.split(',').map(Number); if (Math.hypot((a + 0.5) * CELL - sp.x, (b + 0.5) * CELL - sp.z) > R0 * 1.4) { dropCell(h); COL.cells.delete(k); } }
}
function groundCell() {
  if (COL.groundCol || !PROPS.ground || !PROPS.ground.length) return;
  const RP = N.rapier(), w = N.world(); if (!RP || !w) return;
  const a = PROPS.ground, v = new Float32Array(a.length), ge = G.elements, ix = new Uint32Array(a.length / 3);
  for (let j = 0; j < a.length; j += 3) { const x = a[j], y = a[j + 1], z = a[j + 2]; v[j] = ge[0] * x + ge[4] * y + ge[8] * z + ge[12]; v[j + 1] = ge[1] * x + ge[5] * y + ge[9] * z + ge[13]; v[j + 2] = ge[2] * x + ge[6] * y + ge[10] * z + ge[14]; }
  for (let j = 0; j < ix.length; j++) ix[j] = j;
  try { const rb = w.createRigidBody(RP.RigidBodyDesc.fixed()); const c = w.createCollider(RP.ColliderDesc.trimesh(v, ix).setFriction(0.9), rb); N.own.add(c); COL.groundCol = { rb, cols: [c], w }; COL.shapes++; }
  catch (e) { COL.groundCol = { rb: null, cols: [], w }; N.say('[city] ground collider: ' + e.message); }
}
function toS(pos) { const v = new THREE.Vector3(pos.x, pos.y, pos.z).applyMatrix4(Ginv); return v; }
setInterval(() => { try { colTick(); } catch (e) { if (!COL._e) { COL._e = 1; N.say('[city] collision: ' + e.message); } } }, 200);
// v8.8: buildings near an engine point (for doors into interiors): outline in engine x/z, height, base
// copy of shopAt() in slop/js/building-details.js: which shop name a storefront at x, z shows
function shopAtS(x, z) {
  const ix = Math.round(x * 4), iz = Math.round(z * 4); let h = Math.imul(ix, 0x9e3779b1) ^ Math.imul(iz, 0x85ebca77);
  const next = () => { h = Math.imul(h ^ (h >>> 16), 0x7feb352d); h = Math.imul(h ^ (h >>> 15), 0x846ca68b); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
  return { namePick: (Math.floor(next() * 4096) + 0.5) / 4096, seed: Math.floor(next() * 1000) };
}
L.buildingsNearE = function (ex, ez, r) {
  const idx = colIndex(); if (!idx || !G || !Ginv) return [];
  const sp = toS({ x: ex, y: 0, z: ez }), out = [], seen = new Set();
  for (let ix = Math.floor((sp.x - r) / CELL) - 1; ix <= Math.floor((sp.x + r) / CELL) + 1; ix++) for (let iz = Math.floor((sp.z - r) / CELL) - 1; iz <= Math.floor((sp.z + r) / CELL) + 1; iz++) {
    const l = idx.get(ix + ',' + iz); if (!l) continue;
    for (const it of l) {
      if (it.t !== 'c') continue; const c = it.c; if (seen.has(c)) continue; seen.add(c);
      if (c.maxX < sp.x - r || c.minX > sp.x + r || c.maxZ < sp.z - r || c.minZ > sp.z + r) continue;
      let ring = null;
      if (c.polygon && c.polygon.outer && c.polygon.outer.length >= 3) ring = c.polygon.outer.map((p) => ({ x: p.x !== undefined ? p.x : p[0], z: p.z !== undefined ? p.z : p[1] }));
      else if (c.obb) { const o = c.obb, cs = o.cs !== undefined ? o.cs : Math.cos(o.theta || 0), sn = o.sn !== undefined ? o.sn : Math.sin(o.theta || 0), ux = cs, uz = -sn, vx = sn, vz = cs; ring = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map((q) => ({ x: o.cx + ux * o.hx * q[0] + vx * o.hz * q[1], z: o.cz + uz * o.hx * q[0] + vz * o.hz * q[1] })); }
      else ring = [{ x: c.minX, z: c.minZ }, { x: c.maxX, z: c.minZ }, { x: c.maxX, z: c.maxZ }, { x: c.minX, z: c.maxZ }];
      const y0 = c.minY || 0, base = toE(ring[0].x, y0, ring[0].z).y;
      // v8.9: the shops painted on this building's walls (same split and names as building-footprints.js), per ring edge
      let shops = null;
      if (c.storefronts && c.maxY >= 6) shops = ring.map((a, i) => { const q = ring[(i + 1) % ring.length], len = Math.hypot(q.x - a.x, q.z - a.z), n = Math.max(Math.round(len / 7.5), 1), list = [];
        if (len < 4) return list;
        for (let j = 0; j < n; j++) { const t = (j + 0.5) / n, x = a.x + (q.x - a.x) * t, z = a.z + (q.z - a.z) * t, sa = shopAtS(x, z), e = toE(x, y0, z); list.push({ x: e.x, z: e.z, row: Math.floor(sa.namePick * 16), seed: sa.seed, half: len / n / 2 }); }
        return list; });
      out.push({ id: 's' + Math.round((c.minX + c.maxX) * 2) + '_' + Math.round((c.minZ + c.maxZ) * 2), ring: ring.map((p) => { const e = toE(p.x, y0, p.z); return [e.x, e.z]; }), h: c.maxY - y0, base, src: 'slop', sf: !!c.storefronts, shops });
    }
  }
  return out;
};
// v9.8: how built-up it is around an engine point (buildings taller than 8 m within r): the cull circle widens where few
L.densityE = function (ex, ez, r) {
  const idx = colIndex(); if (!idx || !G || !Ginv) return null;
  const sp = toS({ x: ex, y: 0, z: ez }); let n = 0;
  for (let ix = Math.floor((sp.x - r) / CELL); ix <= Math.floor((sp.x + r) / CELL); ix++) for (let iz = Math.floor((sp.z - r) / CELL); iz <= Math.floor((sp.z + r) / CELL); iz++) {
    const l = idx.get(ix + ',' + iz); if (!l) continue;
    for (const it of l) { if (it.t !== 'c') continue; const c = it.c; if (!(c.maxY > 8)) continue; if (Math.hypot((c.minX + c.maxX) / 2 - sp.x, (c.minZ + c.maxZ) / 2 - sp.z) < r) n++; }
  }
  return n;
};
L.collision = COL; L.props = PROPS; L._scene = () => scene; L.Ginv = () => Ginv; L.three = () => THREE;

// ---------------------------------------------------------------- San Andreas sky and sea (v8.1.2)
// San Andreas' sky dome and clouds wrote depth in front of the city picture, so wherever the game had no
// stand-in mesh (above rooftops, between trees) its sky covered New York's trees, poles and lights.
// In New York the sky pieces are drawn first and no longer write depth, so the city shows in front of them.
// San Andreas' own sea is hidden in New York: the city brings its own harbour at the right height.
const SKY_RX = /sky|cloud|sun|moon|star|rainbow|horizon|dome|corona/i, SEA_RX = /water|ocean|sea\b|sea[ _-]/i;
const TAME = { sky: new Map(), sea: new Map(), on: false };
function isOurs(o) { for (let p = o; p; p = p.parent) { if (p === N.root || (p.name && /^(RR_|nyc-)/.test(p.name))) return true; } return false; }
function tameTick() {
  const sc = N.scene && N.scene(), cam = N.camera && N.camera();
  const want = !!(sc && L.on && L.state === 'ready' && CFG.TAME_SKY !== false);
  if (want) {
    const far = (cam && cam.far) || 3000;
    sc.traverse((o) => {
      if (!o.isMesh || !o.material || TAME.sky.has(o) || TAME.sea.has(o) || isOurs(o)) return;
      const nm = (o.name || '') + ' ' + ((o.material && o.material.name) || '');
      if (SEA_RX.test(nm) && !/rain/i.test(nm)) { if (window.__RR_SAOFF && NYC_WATER) { TAME.sea.set(o, o.visible); o.visible = false; } return; }
      let big = false;
      try { const g = o.geometry; if (g) { if (!g.boundingSphere) g.computeBoundingSphere(); const sc2 = o.getWorldScale ? o.getWorldScale(new THREE.Vector3()) : { x: 1 }; big = g.boundingSphere && g.boundingSphere.radius * Math.max(sc2.x, sc2.y || 1, sc2.z || 1) > far * 0.4; } } catch (e) {}
      const backSide = o.material.side === 1;
      if (SKY_RX.test(nm) || (big && (backSide || o.frustumCulled === false) && !SEA_RX.test(nm))) {
        TAME.sky.set(o, { dw: o.material.depthWrite, ro: o.renderOrder });
        o.material.depthWrite = false; o.renderOrder = Math.min(o.renderOrder, -1e8);
      }
    });
    if (!window.__RR_SAOFF) for (const [o, v] of TAME.sea) { o.visible = v; TAME.sea.delete(o); }
  } else {
    for (const [o, v] of TAME.sky) { try { o.material.depthWrite = v.dw; o.renderOrder = v.ro; } catch (e) {} }
    for (const [o, v] of TAME.sea) o.visible = v;
    TAME.sky.clear(); TAME.sea.clear();
  }
  TAME.on = want;
}
setInterval(() => { try { tameTick(); } catch (e) { if (!TAME._e) { TAME._e = 1; N.say('[city] sky: ' + e.message); } } }, 1000);
L.tame = TAME;

// ---------------------------------------------------------------- driver
L.ready = () => L.state === 'ready';
L.wantBuild = false;
// start loading now (a teleport, the dev menu, /nyc load, or a start spot in New York asked for it)
L.request = function () {
  if (L.state === 'unsupported') return false;
  if (L.state === 'failed') { building = null; }
  if (L.state === 'idle' || L.state === 'failed') { L.wantBuild = true; build(); }
  return true;
};
function tick() {
  const st = N.store && N.store();
  if (!N.ready || !N.root || (st && st.enabled === false)) { if (L.on) setLayer(false); if (N.root) N.root.visible = false; return; }
  const pos = N.pos(); if (!pos) return;
  const d = N.distToNyc(pos);
  if (L.state === 'idle' && (L.wantBuild || d < (CFG.BUILD_WITHIN || N.cfg.LOAD_WITHIN || 4500))) { build(); }
  if (L.state !== 'ready') { if (L.on) setLayer(false); N.root.visible = false; return; }
  const near = d < (CFG.SHOW_WITHIN || 3500) && !window.RRNYC_INTERIOR;
  L.skyOn = d < (CFG.SKY_WITHIN || 400);
  if (near !== L.on) setLayer(near);
  N.root.visible = L.on;
  const sc = N.scene();
  if (L.on && sc && GL) { if (GL.trigger.parent !== sc) sc.add(GL.trigger); if (GL.sky.parent !== sc) sc.add(GL.sky); if (L._root !== N.root) { L._root = N.root; useCityMats(); } else if (N.mats && N.mats.facade !== GL.mat) useCityMats(); }
}
setInterval(() => { try { tick(); } catch (e) { if (!L._te) { L._te = 1; N.say('[city] tick: ' + e.message); } } }, 500);

L.status = function () {
  const s = { idle: 'not loaded yet', checking: 'checking WebGPU', loading: 'loading ' + (L.pct || 0) + '% (' + (L.step || '...') + ')', ready: L.on ? 'shown' : 'loaded', unsupported: 'unavailable: ' + L.why, failed: 'failed: ' + L.why }[L.state] || L.state;
  return 'New York: ' + s + (L.state === 'ready' ? ', quality ' + L.quality + (L.ms ? ', ' + L.ms.toFixed(1) + ' ms a frame' : '') + ', ' + L.drawn + ' of ' + L.total + ' pieces in range, ' + (L.drawnFrames || 0) + ' frames drawn' + (L.via ? ' (via ' + L.via + ')' : '') + ', picture ' + (L.picture || 'not checked yet') + (L.errors ? ', ' + L.errors + ' drawing errors' : '') + (L.resizes > 1 ? ', picture resized ' + L.resizes + 'x' : '') + ', light ' + (lastPreset || '?') + (gameHour() == null ? ' (no game clock)' : ' (game ' + gameHour().toFixed(1) + 'h)') + ', sky pieces moved back ' + TAME.sky.size + ', SA sea hidden ' + TAME.sea.size + ', collision ' + (COL.on ? COL.cells.size + ' areas / ' + COL.shapes + ' shapes' : 'off') + ', solid props ' + (PROPS.state === 'ready' ? PROPS.n + ' + ' + (PROPS.tris || 0) + ' tris, ground ' + (PROPS.groundTris || 0) + (COL.groundCol ? ' (on)' : '') : PROPS.state) + ', depth ' + (CFG.DEPTH === false || L.depthOff ? 'off' : depthPipe ? (depthBad > 3 ? 'failed' : (L.depthFrames || 0) + ' frames') : 'unavailable') + ', ' + L.freedMB + ' of ' + L.cityMB + ' MB released' : '');
};
// once every 3 s: is the city picture actually there, or blank?
let probe = null;
setInterval(() => {
  if (!L.on || !canvas || !L.drawnFrames) return;
  try {
    if (!probe) { probe = document.createElement('canvas'); probe.width = 8; probe.height = 8; }
    const g = probe.getContext('2d', { willReadFrequently: true }); g.clearRect(0, 0, 8, 8); g.drawImage(canvas, 0, 0, 8, 8);
    const d = g.getImageData(0, 0, 8, 8).data; let sum = 0; for (let i = 0; i < d.length; i += 4) sum += d[i] + d[i + 1] + d[i + 2];
    L.picture = sum > 64 * 6 ? 'ok' : 'blank';
  } catch (e) { L.picture = 'unreadable (' + e.message + ')'; }
}, 3000);
// /nyc peek: show the city's own picture in a corner (to tell a blank picture from a missing one)
L.peek = function () {
  if (!canvas) return 'New York has no picture yet.';
  if (canvas.parentNode) { canvas.parentNode.removeChild(canvas); return 'Peek off.'; }
  Object.assign(canvas.style, { position: 'fixed', right: '10px', bottom: '10px', width: '320px', height: '180px', zIndex: 99999, border: '2px solid #4cf', pointerEvents: 'none', background: '#f0f' });
  document.body.appendChild(canvas); return 'Peek on: the box in the bottom right is New York\'s own picture. Type /nyc peek again to hide it.';
};
L.retryNow = function () { return L.request(); };
L.setQuality = function (q) { if (q !== 'auto' && !PRESETS[q]) return false; const st = N.store(); st.slopQuality = q; N.saveStore(); L.quality = qualityName(); if (R) R.shadowMap.enabled = !!PRESETS[L.quality].shadows; return true; };
L.setTime = function (t) { const st = N.store(); st.slopTime = t; N.saveStore(); lastPreset = ''; presetT = 0; };
L.debug = { get renderer() { return R; }, get scene() { return scene; }, get camera() { return cam; }, get world() { return world; }, get pieces() { return pieces; }, get released() { return released; } };
// ---- v9.1 pedestrians: real San Andreas peds walking Manhattan's sidewalks, crossing only on the red ----
const PEDC = Object.assign({ ENABLED: true, COUNT: 12, TIMES_SQUARE: 2, RADIUS: 90, MIN_SPAWN: 28, INSET: 2.2, CROSS_CHANCE: 0.4, WALK_SPEED: 1.25 }, CFG.PEDS || {});
const PEDS = L.peds = { on: PEDC.ENABLED !== false && N.store().pedsOff !== true, count: N.store().pedCount || PEDC.COUNT, list: [], bad: new Set(), spawning: 0, made: 0, crossed: 0, waits: 0, failed: 0, inTS: false, why: '' };
const PED_MODELS = [['bmyst', 8], ['wmyst', 8], ['hmyst', 6], ['bfyst', 7], ['wfyst', 7], ['hfyst', 5], ['bmori', 3], ['wmori', 3], ['hmori', 2], ['bfori', 3], ['wfori', 3], ['hfori', 2], ['omyst', 3], ['ofyst', 3], ['omori', 2], ['ofori', 2], ['bmost', 3], ['wmost', 3], ['hmost', 2], ['bfost', 2], ['wfost', 2], ['bmybu', 4], ['wmybu', 5], ['wfybu', 4], ['bmycr', 3], ['hmycr', 2], ['wmyjg', 2], ['bmyjg', 2], ['bmyri', 2], ['wmyri', 2], ['wfyri', 2], ['fam1', 1], ['fam2', 1], ['ryder', 1], ['sweet', 0.5]];
function pedModel() {
  let tot = 0; for (const [m, w] of PED_MODELS) if (!PEDS.bad.has(m)) tot += w;
  let r = Math.random() * tot; for (const [m, w] of PED_MODELS) { if (PEDS.bad.has(m)) continue; r -= w; if (r <= 0) return m; }
  return 'MALE01';
}
const pedApi = () => { const r = window.__RR2; return r && r.peds && r.peds.spawnScripted ? r.peds : null; };
let TS_BOX = null;
function tsBox() {
  if (TS_BOX || !cityCfg || !cityCfg.avenueX) return TS_BOX;
  try { const a = cityCfg.avenueX(7), z1 = cityCfg.streetZ(41), z2 = cityCfg.streetZ(48); TS_BOX = { minX: a - 160, maxX: a + 160, minZ: Math.min(z1, z2), maxZ: Math.max(z1, z2) }; } catch (e) { TS_BOX = null; }
  return TS_BOX;
}
const inTS = (x, z) => { const b = tsBox(); return !!b && x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ; };
const SIDEWALK_Y = () => (cityCfg && cityCfg.ISLAND_BOUNDS && cityCfg.ISLAND_BOUNDS.sidewalkHeight) || 0.22;
const pedE = (x, z, up) => toE(x, SIDEWALK_Y() + (up || 0), z);
const toSA = (e) => ({ x: e.x, y: -e.z, z: -1000 }); // script frame, no height (the ped keeps to the ground)
function pedPos(p) { const a = p.ped && p.ped.actor && p.ped.actor.player; const q = a && a.position; return q ? toS(q) : null; }
function pedGo(p, x, z, run) {
  const P = pedApi(); if (!P) return; p.tx = x; p.tz = z; p.since = elapsed; p.lastMove = performance.now();
  const e = pedE(x, z, 0);
  try { P.giveOrder(p.ped, Object.assign({ kind: 'goToPoint', moveState: run ? 6 : 4, radius: 0.7, moveStateRadius: 0, seconds: 90 }, toSA(e))); } catch (e2) {}
}
function pedStand(p, secs) { const P = pedApi(); if (!P) return; try { P.giveOrder(p.ped, { kind: 'standStill', seconds: secs || 60 }); } catch (e) {} }
function pedDrop(p) { const P = pedApi(); try { if (P && p.ped) P.removeScripted(p.ped); } catch (e) {} p.dead = true; }
function pedSpawn(sx, sz) {
  const P = pedApi(); if (!P || !cityCfg) return false;
  for (let tries = 0; tries < 10; tries++) {
    const ang = Math.random() * Math.PI * 2, d = PEDC.MIN_SPAWN + Math.random() * (PEDC.RADIUS - PEDC.MIN_SPAWN - 8);
    const x = sx + Math.cos(ang) * d, z = sz + Math.sin(ang) * d, b = cityCfg.blockAt(x, z) || nearBlock(x, z); if (!b) continue;
    const lp = pgLoop(b, PEDC.INSET); if (!lp) continue;
    let bi = 0, bd = Infinity; for (let i = 0; i < lp.length; i++) { const dd = Math.hypot(lp[i].x - x, lp[i].z - z); if (dd < bd) { bd = dd; bi = i; } }
    const sp = lp[bi], e = pedE(sp.x, sp.z, 1.3);
    if (P.canSpawn && tries < 7) { try { if (!P.canSpawn({ x: e.x, y: e.y, z: e.z }, 1)) continue; } catch (e3) {} } // keep spawns out of view when we can
    const model = pedModel(), dir = Math.random() < 0.5 ? 1 : -1, rec = { b, loop: lp, i: bi, dir, st: 'spawn', model, born: elapsed };
    PEDS.spawning++;
    Promise.resolve().then(() => P.spawnScripted(model, { x: e.x, y: e.y, z: e.z }, Math.random() * 6.28, true)).then((ped) => {
      PEDS.spawning--; rec.counted = true; if (!ped) throw new Error('no ped');
      rec.ped = ped; ped.flee = 0; PEDS.made++;
      if (!PEDS.on) { pedDrop(rec); return; }
      PEDS.list.push(rec); pedNext(rec, true);
    }).catch(() => { if (!rec.counted) PEDS.spawning = Math.max(0, PEDS.spawning - 1); if (!rec.ped) { PEDS.bad.add(model); PEDS.failed++; } });
    return true;
  }
  return false;
}
function nearBlock(x, z) { for (const [dx, dz] of [[6, 0], [-6, 0], [0, 6], [0, -6], [10, 10], [-10, -10]]) { const b = cityCfg.blockAt(x + dx, z + dz); if (b) return b; } return null; }
// walk to the next corner of the block, or (at a corner) cross to the next block when the light lets us
function pedNext(p, first) {
  const lp = p.loop, n = lp.length;
  if (!first && p.st === 'walk') {
    const prev = lp[(p.i - p.dir + n) % n], cur = lp[p.i]; let dx = cur.x - prev.x, dz = cur.z - prev.z; const l = Math.hypot(dx, dz);
    if (l > 3 && Math.random() < PEDC.CROSS_CHANCE) {
      dx /= l; dz /= l; const c = pgCross(cityCfg, p.b, cur.x, cur.z, dx, dz);
      if (c) { p.cross = c; p.st = 'curb'; p.cdx = dx; p.cdz = dz; pedGo(p, cur.x + dx * (PEDC.INSET - 0.7), cur.z + dz * (PEDC.INSET - 0.7)); return; }
    }
  }
  if (!first) p.i = (p.i + p.dir + n) % n;
  p.st = 'walk'; pedGo(p, lp[p.i].x, lp[p.i].z);
}
// ---- v9.4 people: walk around signs, poles, hydrants, trees and cars within 5 m ahead ----
const PAV = { LOOK: 5, PED_R: 0.45, detours: 0 };
function pedObstacles(x, z) { // oriented boxes near x, z (slop frame): { x, z, ux, uz, hl, hw }
  const out = [], idx = colIndex(), cx0 = Math.floor((x - 7) / CELL), cx1 = Math.floor((x + 7) / CELL), cz0 = Math.floor((z - 7) / CELL), cz1 = Math.floor((z + 7) / CELL);
  if (idx) for (let ix = cx0; ix <= cx1; ix++) for (let iz = cz0; iz <= cz1; iz++) {
    const l = idx.get(ix + ',' + iz); if (!l) continue;
    for (const it of l) {
      let bx, bz, hx, hz;
      if (it.t === 'c' || it.t === 'f') { const r = it.c || it.f; if (it.t === 'c' && (r.minY != null && r.minY > 1.6)) continue; bx = (r.minX + r.maxX) / 2; bz = (r.minZ + r.maxZ) / 2; hx = (r.maxX - r.minX) / 2; hz = (r.maxZ - r.minZ) / 2; if (hx > 2.5 || hz > 2.5) continue; }
      else if (it.t === 't') { bx = it.p.x; bz = it.p.z; hx = hz = 0.35; }
      else continue;
      if (Math.abs(bx - x) > 7 || Math.abs(bz - z) > 7) continue;
      out.push({ x: bx, z: bz, ux: 1, uz: 0, hl: Math.max(0.15, hx), hw: Math.max(0.15, hz) });
    }
  }
  const T = L.traffic; if (T) for (const c of T.list.concat(T.parked)) { if (c.dead || Math.abs(c.x - x) > 9 || Math.abs(c.z - z) > 9) continue; const l = Math.hypot(c.fdx, c.fdz) || 1; out.push({ x: c.x, z: c.z, ux: c.fdx / l, uz: c.fdz / l, hl: 2.5, hw: 1.1, car: true }); }
  return out;
}
function pedOnFoot(x, z) { const n = L.traffic && L.traffic.net; try { return !n || !n.onSidewalk || n.onSidewalk(x, z); } catch (e) { return true; } }
function pedBlock(p, q) { // the nearest thing within 5 m on the way to the ped's target, and the two waypoints around it
  let dx = p.tx - q.x, dz = p.tz - q.z; const L0 = Math.hypot(dx, dz); if (L0 < 1.2) return null; dx /= L0; dz /= L0;
  const px = dz, pz = -dx; let best = null;
  for (const o of pedObstacles(q.x, q.z)) {
    const rx = o.x - q.x, rz = o.z - q.z, al = rx * dx + rz * dz, lt = rx * px + rz * pz;
    const vx = -o.uz, vz = o.ux; // box side axis
    const ea = o.hl * Math.abs(o.ux * dx + o.uz * dz) + o.hw * Math.abs(vx * dx + vz * dz), el = o.hl * Math.abs(o.ux * px + o.uz * pz) + o.hw * Math.abs(vx * px + vz * pz);
    const amin = al - ea, amax = al + ea, lmin = lt - el, lmax = lt + el;
    if (amax < 0.15 || amin > Math.min(PAV.LOOK, L0)) continue;
    if (lmax < -PAV.PED_R || lmin > PAV.PED_R) continue;
    if (amin < -0.3 && amax > 0.3 && lmin < 0 && lmax > 0) continue; // we're inside it (bad data): ignore
    if (!best || amin < best.amin) best = { amin, amax, lmin, lmax, car: o.car };
  }
  if (!best) return null;
  const sides = [best.lmax + 0.75, best.lmin - 0.75].sort((a, b) => Math.abs(a) - Math.abs(b));
  const walk = p.st !== 'cross';
  for (const s of sides) {
    const a1 = Math.max(0, best.amin - 0.5), a2 = Math.min(L0, best.amax + 0.7);
    const w1 = { x: q.x + dx * a1 + px * s, z: q.z + dz * a1 + pz * s }, w2 = { x: q.x + dx * a2 + px * s, z: q.z + dz * a2 + pz * s };
    if (walk && (!pedOnFoot(w1.x, w1.z) || !pedOnFoot(w2.x, w2.z))) continue;
    return [w1, w2];
  }
  return walk ? null : [{ x: q.x + px * sides[0], z: q.z + pz * sides[0] }];
}
// ---- v9.4 panic: gunfire, explosions and people getting hurt. Close people run, further ones film it on their phone ----
const PANIC = { events: 0, fled: 0, filmed: 0, hooked: false, last: null };
const saXY = (e) => ({ x: e.x, y: -e.z });
function panicHook() {
  if (PANIC.hooked) return; const K = window.__RR && window.__RR.sound; if (!K || typeof K.combat !== 'function') return;
  const orig = K.combat; PANIC.hooked = true;
  K.combat = function (e, t, n, r) {
    try { if ((e === 'fire' || e === 'explosion') && !(e === 'fire' && (t === 0 || t === 1 || t >= 41 && t <= 46))) panicFromSound(e, n, r); } catch (x) {}
    return orig.apply(this, arguments);
  };
}
function panicFromSound(e, n, r) {
  const pos = N.pos(); if (!pos || !G) return;
  let ep = null;
  if (r === 'player' || r === 'stealth') ep = pos;
  else if (n && Number.isFinite(n.x)) {
    const a = { x: n.x, y: n.z, z: -n.y }, b = { x: n.x, y: n.y, z: n.z }; // the shot as San Andreas or engine coordinates: the nearer one
    ep = Math.hypot(a.x - pos.x, a.z - pos.z) < Math.hypot(b.x - pos.x, b.z - pos.z) ? a : b;
  }
  if (!ep) return;
  panicEvent(e === 'explosion' ? 'explosion' : 'shot', toS(ep), r === 'player' ? toS(pos) : null);
  if (r === 'player') { CRIME.shotAt = performance.now(); try { crime(e === 'explosion' ? 'explosion' : 'shot'); } catch (x) {} }
}
function panicEvent(kind, s, shooter) { // s: where it happened (slop frame); shooter: who to run from, if known
  const now = performance.now();
  if (PANIC.last && PANIC.last.kind === kind && now - PANIC.last.t < 250 && Math.hypot(PANIC.last.x - s.x, PANIC.last.z - s.z) < 3) return;
  PANIC.last = { kind, t: now, x: s.x, z: s.z }; PANIC.events++;
  const R = kind === 'explosion' ? [40, 100] : kind === 'hit' ? [15, 50] : [25, 75];
  const from = shooter || s;
  for (const p of PEDS.list) {
    if (p.dead || !p.ped || p.ped.health <= 0) continue;
    const q = pedPos(p); if (!q) continue;
    const d = Math.hypot(q.x - s.x, q.z - s.z);
    if (p.panic && p.panic.kind === 'flee') continue;
    if (p.panic && p.panic.kind === 'film') { if (d < 20 || Math.hypot(q.x - from.x, q.z - from.z) < 8) pedFlee(p, from); continue; }
    if (d <= R[0]) pedFlee(p, from);
    else if (d <= R[1]) { const r = Math.random(); if (r < (kind === 'hit' ? 0.6 : 0.45)) pedFilm(p, from); else if (r < 0.8) pedFlee(p, from); }
  }
}
L.panicEvent = (kind, s, shooter) => panicEvent(kind, s, shooter);
function pedFlee(p, from) {
  const P = pedApi(); if (!P) return; p.av = null;
  const secs = 10 + Math.random() * 10;
  try { P.giveOrder(p.ped, { kind: 'smartFlee', from: saXY(toE(from.x, 0, from.z)), safe: 35 + Math.random() * 25, seconds: secs }); } catch (e) { return; }
  p.panic = { kind: 'flee', until: performance.now() + secs * 1000 + 1500, from }; PANIC.fled++;
}
function pedFace(p, at) {
  const P = pedApi(), a = p.ped && p.ped.actor && p.ped.actor.player && p.ped.actor.player.position; if (!P || !a) return;
  const t = toE(at.x, 0, at.z), ex = t.x - a.x, ey = -(t.z - a.z);
  try { P.giveOrder(p.ped, { kind: 'achieveHeading', degrees: (Math.atan2(-ex, ey) * 180 / Math.PI % 360 + 360) % 360 }); } catch (e) {}
}
function pedFilm(p, at) {
  const P = pedApi(); if (!P) return; p.av = null;
  const secs = 10 + Math.random() * 12, me = p.ped;
  p.panic = { kind: 'film', until: performance.now() + secs * 1000, at, faced: performance.now() }; PANIC.filmed++;
  pedFace(p, at);
  setTimeout(() => { if (p.panic && p.panic.kind === 'film' && p.ped === me) try { P.giveOrder(me, { kind: 'mobilePhone' }); } catch (e) {} }, 700);
  setTimeout(() => { if (p.panic && p.panic.kind === 'film' && p.ped === me) try { P.giveOrder(me, { kind: 'playAnim', file: 'CAMERA', name: 'picstnd_take', loop: true, keepLastFrame: true, seconds: secs }); } catch (e) {} }, 1400);
}
function pedCalm(p, q) { // back to walking the nearest block's sidewalk after running or filming
  p.panic = null; p.av = null;
  const b = cityCfg.blockAt(q.x, q.z) || nearBlock(q.x, q.z); const lp = b && pgLoop(b, PEDC.INSET);
  if (!lp) { pedDrop(p); return; }
  let bi = 0, bd = Infinity; for (let i = 0; i < lp.length; i++) { const dd = Math.hypot(lp[i].x - q.x, lp[i].z - q.z); if (dd < bd) { bd = dd; bi = i; } }
  p.b = b; p.loop = lp; p.i = bi; p.cross = null; p.st = 'walk'; p.stuck = 0; pedGo(p, lp[bi].x, lp[bi].z);
}
function pedPanicTick(p, q, now) { // true: this ped is busy panicking
  const ped = p.ped;
  if (p.hp == null) p.hp = ped.health;
  if (ped.health < p.hp - 0.5) { const hurt = p.hp - ped.health; p.hp = ped.health; if (hurt > 1) panicEvent('hit', q, (() => { const ps = N.pos(); return ps ? toS(ps) : null; })()); try { if (hurt > 1 && crimeByPlayer(q)) crime(ped.health <= 0 ? 'kill' : 'hurt'); } catch (x) {} }
  else p.hp = ped.health;
  if (!p.panic) return false;
  if (p.panic.kind === 'flee') { if (now > p.panic.until && !(ped.flee > 0)) pedCalm(p, q); return true; }
  if (p.panic.kind === 'film') {
    const ps = N.pos(); const me = ps ? toS(ps) : null;
    if (me && Math.hypot(me.x - q.x, me.z - q.z) < 5) { pedFlee(p, me); return true; }
    if (now > p.panic.until) { pedCalm(p, q); return true; }
    return true;
  }
  return false;
}
function pedTick() {
  const P = pedApi(); panicHook();
  if (!PEDS.on || !P || L.state !== 'ready' || !cityCfg || !G) { if (PEDS.list.length) { PEDS.list.forEach(pedDrop); PEDS.list = []; } PEDS.why = !P ? 'no ped engine' : !PEDS.on ? 'off' : 'city not ready'; return; }
  const pos = N.pos(); if (!pos) return;
  const near = L.on && N.distToNyc(pos) < 200; if (!near) { if (PEDS.list.length) { PEDS.list.forEach(pedDrop); PEDS.list = []; } PEDS.why = 'not in New York'; return; }
  const me = toS(pos); PEDS.why = ''; PEDS.inTS = inTS(me.x, me.z);
  const now = performance.now();
  for (const p of PEDS.list) {
    if (p.dead) continue;
    const ped = p.ped; if (!ped || ped.health <= 0 || ped.removed) { if (!p.deadAt) p.deadAt = now; if (now - p.deadAt > 15000) pedDrop(p); continue; }
    const q = pedPos(p); if (!q) continue;
    const pd = Math.hypot(q.x - me.x, q.z - me.z);
    if (pd > PEDC.RADIUS * (0.7 + 0.3 * perfScale()) + 35) { PEDS.gone = (PEDS.gone || 0) + 1; pedDrop(p); continue; }
    lodShadow(ped, pd < 32);
    if (pedPanicTick(p, q, now)) continue;
    if (ped.flee > 0 || ped.wanted) continue; // scared off by the player: the game's own ped brain has it
    // v9.4: something within 5 m ahead (a sign, a pole, a hydrant, a car): walk around it, then carry on
    if (p.av) {
      const w = p.av.pts[0];
      if (Math.hypot(q.x - w.x, q.z - w.z) < 0.8 || now > p.av.until) { p.av.pts.shift(); if (p.av.pts.length && now <= p.av.until) { const n = p.av.pts[0], g = p.av.goal; pedGo(p, n.x, n.z); p.tx = n.x; p.tz = n.z; p.av.goal = g; } else { const g = p.av.goal; p.av = null; pedGo(p, g.x, g.z); } }
      continue;
    }
    if (p.st !== 'wait' && now - (p.avAt || 0) > 500) {
      p.avAt = now; const w = pedBlock(p, q);
      if (w) { const goal = { x: p.tx, z: p.tz }; p.av = { pts: w, goal, until: now + 9000 }; PAV.detours++; pedGo(p, w[0].x, w[0].z); continue; }
    }
    const d = Math.hypot(q.x - p.tx, q.z - p.tz);
    if (p.st === 'wait') {
      const secs = p.cross.width / PEDC.WALK_SPEED + 2;
      if (pgMayCross(cityCfg, elapsed, p.cross.isAvenue, secs)) { p.st = 'cross'; PEDS.crossed++; pedGo(p, p.cross.loop[p.cross.i].x, p.cross.loop[p.cross.i].z); }
      continue;
    }
    if (d < 1.1) {
      if (p.st === 'curb') {
        const secs = p.cross.width / PEDC.WALK_SPEED + 2;
        if (pgMayCross(cityCfg, elapsed, p.cross.isAvenue, secs)) { p.st = 'cross'; PEDS.crossed++; pedGo(p, p.cross.loop[p.cross.i].x, p.cross.loop[p.cross.i].z); }
        else { p.st = 'wait'; PEDS.waits++; pedStand(p, 70); }
        continue;
      }
      if (p.st === 'cross') { p.b = p.cross.b; p.loop = p.cross.loop; p.i = p.cross.i; p.dir = Math.random() < 0.5 ? 1 : -1; p.cross = null; p.st = 'walk'; p.stuck = 0; p.i = (p.i + p.dir + p.loop.length) % p.loop.length; pedGo(p, p.loop[p.i].x, p.loop[p.i].z); continue; }
      pedNext(p, false); continue;
    }
    // stuck (a hydrant, a car, another ped): move on after a while, give up after a long while
    if (!p.lq || Math.hypot(q.x - p.lq.x, q.z - p.lq.z) > 0.8) { p.lastMove = now; p.lq = { x: q.x, z: q.z }; }
    if (now - p.lastMove > 6000) { p.lastMove = now; p.stuck = (p.stuck || 0) + 1; if (p.stuck > 3 && p.st !== 'cross') { PEDS.stuckDrops = (PEDS.stuckDrops || 0) + 1; pedDrop(p); continue; } if (p.st === 'cross') pedGo(p, p.tx, p.tz); else { p.st = 'walk'; pedNext(p, false); } }
  }
  PEDS.list = PEDS.list.filter((p) => !p.dead);
  if (window.RRNYC_INTERIOR) return; // no new people while the player is indoors
  const want = Math.round(PEDS.count * (PEDS.inTS ? PEDC.TIMES_SQUARE : 1) * Math.max(0, Math.min(2, DST().peds == null ? 1 : +DST().peds)) * perfScale());
  if (PEDS.list.length > want + 1) { let far = null, fd = -1; for (const p of PEDS.list) { const q = pedPos(p); if (!q) continue; const dd = Math.hypot(q.x - me.x, q.z - me.z); if (dd > fd) { fd = dd; far = p; } } if (far) pedDrop(far); }
  if (PEDS.list.length + PEDS.spawning < want && PEDS.spawning < 2) pedSpawn(me.x, me.z);
}
setInterval(() => { try { pedTick(); } catch (e) { if (!PEDS._e) { PEDS._e = 1; N.say('[city] people: ' + e.message); } } }, 300);
L.pedsCmd = function (arg) {
  const st = N.store(); arg = String(arg || '').trim().toLowerCase();
  if (arg === 'off') { PEDS.on = false; st.pedsOff = true; N.saveStore(); PEDS.list.forEach(pedDrop); PEDS.list = []; return 'New York people off.'; }
  if (arg === 'on') { PEDS.on = true; st.pedsOff = false; N.saveStore(); return 'New York people on (' + PEDS.count + ' around you, ' + PEDS.count * PEDC.TIMES_SQUARE + ' in Times Square).'; }
  const n = parseInt(arg, 10);
  if (n >= 0 && n <= 40) { PEDS.count = n; st.pedCount = n; N.saveStore(); return 'New York people: ' + n + ' around you, ' + n * PEDC.TIMES_SQUARE + ' in Times Square.'; }
  const m = ((elapsed % 60) + 60) % 60;
  return 'People ' + (PEDS.on ? 'on' : 'off') + (PEDS.why ? ' (' + PEDS.why + ')' : '') + ': ' + PEDS.list.length + ' walking (want ' + Math.round(PEDS.count * (PEDS.inTS ? PEDC.TIMES_SQUARE : 1)) + (PEDS.inTS ? ', Times Square x' + PEDC.TIMES_SQUARE : '') + '), '
    + PEDS.list.filter((p) => p.st === 'wait').length + ' waiting at a light, ' + PEDS.list.filter((p) => p.panic && p.panic.kind === 'flee').length + ' running away, ' + PEDS.list.filter((p) => p.panic && p.panic.kind === 'film').length + ' filming, ' + PAV.detours + ' walked around something, ' + PEDS.crossed + ' crossings, ' + PEDS.made + ' spawned' + (PEDS.bad.size ? ', models skipped: ' + [...PEDS.bad].join(' ') : '')
    + '. Lights: avenues ' + (cityCfg && cityCfg.signalPhase ? cityCfg.signalPhase(elapsed, true) : '?') + ', streets ' + (cityCfg && cityCfg.signalPhase ? cityCfg.signalPhase(elapsed, false) : '?') + ' (' + Math.round(m) + ' s into the cycle). /nyc peds on|off|<0-40>';
};
// ---- v9.1 pedestrian geometry (slop frame: x east, z south) ----
const PEDGEO = { loops: new Map() };
function pgInPoly(poly, x, z) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a.z > z) !== (b.z > z) && x < (b.x - a.x) * (z - a.z) / (b.z - a.z) + a.x) c = !c; } return c; }
// the walking line of a block's sidewalk: its curb outline pulled in by `d` metres
function pgLoop(b, d) {
  if (PEDGEO.loops.has(b.id)) return PEDGEO.loops.get(b.id);
  let out = null;
  try {
    const poly = b.poly, n = poly.length;
    if (n >= 3 && !(b.park > 0.6) && !b.median && b.area > 250) {
      const nrm = [];
      for (let i = 0; i < n; i++) {
        const p = poly[i], q = poly[(i + 1) % n]; let dx = q.x - p.x, dz = q.z - p.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
        let nx = -dz, nz = dx; const mx = (p.x + q.x) / 2, mz = (p.z + q.z) / 2;
        if (!pgInPoly(poly, mx + nx * 0.3, mz + nz * 0.3)) { nx = -nx; nz = -nz; }
        nrm.push([nx, nz, l]);
      }
      const pts = [];
      for (let i = 0; i < n; i++) {
        const a = nrm[(i - 1 + n) % n], c = nrm[i]; let mx = a[0] + c[0], mz = a[1] + c[1]; const dot = a[0] * c[0] + a[1] * c[1];

        const off = Math.min(d * 2.2, d / Math.max(0.45, Math.sqrt((1 + dot) / 2)));
        const x = poly[i].x + mx * off, z = poly[i].z + mz * off;
        if (!pgInPoly(poly, x, z)) continue;
        const last = pts[pts.length - 1]; if (last && Math.hypot(last.x - x, last.z - z) < 1.5) continue;
        pts.push({ x, z });
      }
      while (pts.length > 3 && Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].z - pts[pts.length - 1].z) < 1.5) pts.pop();
      if (pts.length >= 3) out = pts;
    }
  } catch (e) { out = null; }
  PEDGEO.loops.set(b.id, out); return out;
}
// from a corner, walking on in direction (dx, dz): the block across the road, where the far curb is, and the road width
function pgCross(cfg, b, x, z, dx, dz) {
  for (let s = 2; s <= 42; s += 1) {
    const px = x + dx * s, pz = z + dz * s, o = cfg.blockAt(px, pz);
    if (!o) continue;
    if (o === b) { if (s > 4) return null; continue; }
    if (s < 5) return null; // an alley or a split block, not a street
    const lp = pgLoop(o, PEDC.INSET); if (!lp) return null;
    const tx = px + dx * PEDC.INSET, tz = pz + dz * PEDC.INSET;
    let bi = 0, bd = Infinity; for (let i = 0; i < lp.length; i++) { const dd = Math.hypot(lp[i].x - tx, lp[i].z - tz); if (dd < bd) { bd = dd; bi = i; } }
    if (bd > 9) return null;
    return { b: o, loop: lp, i: bi, far: { x: tx, z: tz }, width: s, isAvenue: Math.abs(dx) > Math.abs(dz) };
  }
  return null;
}
// may a pedestrian start crossing now? Only while that road's own traffic has red, with time left to reach the far side
function pgMayCross(cfg, t, isAvenue, secs) {
  const T = cfg.SIGNAL_TIMING || { cycle: 60, avenueAmber: 26, avenueRed: 30, streetAmber: 56 };
  const m = ((t % T.cycle) + T.cycle) % T.cycle;
  // crossing an avenue: avenue traffic is red from avenueRed to the cycle end (cross traffic runs, but parallel to us)
  // crossing a street: street traffic is red from 0 to avenueRed (avenue traffic runs parallel to us), stop starting before avenue amber
  const a = isAvenue ? T.avenueRed + 0.5 : 0.5, e0 = isAvenue ? T.streetAmber : T.avenueAmber;
  const e = Math.max(a + 3, e0 - secs);
  return m >= a && m <= e;
}
// ---- v9.2 traffic: real San Andreas cars (taxis, buses, police, sedans, sports cars, vans) driving slop's lane network ----
// Cars are moved by us along the lanes (kinematic), stop for red lights and for whatever is ahead (cars, the player),
// and become normal game cars the moment the player gets in or wrecks one. Some cars also sit parked along the curbs.
const TRC = Object.assign({ ENABLED: true, COUNT: 14, PARKED: 10, RADIUS: 150, MIN_SPAWN: 55, PARK_RADIUS: 85 }, CFG.TRAFFIC || {});
const TRS = N.store();
const TR = L.traffic = { on: TRC.ENABLED !== false && TRS.trafficOff !== true, count: TRS.trafCount != null ? TRS.trafCount : TRC.COUNT, parkedOn: TRS.parkedOff !== true,
  list: [], parked: [], spawning: 0, made: 0, failed: 0, released: 0, bad: new Set(), why: '', stops: 0, net: null, idx: null };
// [model id, weight, kind]: kind m = moving only, p = parked only, b = both
const TR_MODELS = [[420, 22, 'm'], [438, 3, 'm'], [431, 4, 'bus'], [596, 4, 'm'], [597, 2, 'm'], [416, 1, 'm'], [407, 0.4, 'm'],
  [426, 3, 'b'], [405, 3, 'b'], [445, 3, 'b'], [507, 3, 'b'], [580, 2, 'b'], [421, 3, 'b'], [551, 3, 'b'], [546, 3, 'b'], [547, 3, 'b'], [550, 3, 'b'], [467, 2, 'b'], [466, 2, 'b'],
  [429, 1.5, 'b'], [411, 1, 'b'], [415, 1, 'b'], [480, 1.5, 'b'], [402, 1.5, 'b'], [560, 1.5, 'b'], [562, 1.5, 'b'],
  [400, 2, 'b'], [579, 2, 'b'], [489, 2, 'b'], [482, 2, 'b'], [413, 2, 'b'], [498, 1.5, 'm'], [414, 1.5, 'm'], [418, 1.5, 'b']];
function trModel(parked, bigRoad) {
  const ok = (k) => parked ? (k === 'b' || k === 'p') : (k === 'm' || k === 'b' || (k === 'bus' && bigRoad));
  let tot = 0; for (const [m, w, k] of TR_MODELS) if (ok(k) && !TR.bad.has(m)) tot += w;
  let r = Math.random() * tot; for (const [m, w, k] of TR_MODELS) { if (!ok(k) || TR.bad.has(m)) continue; r -= w; if (r <= 0) return m; }
  return 420;
}
const trFleet = () => { const a = window.__RR && window.__RR.fleet, b = window.__RR2 && window.__RR2.fleet, f = a || b; return f && f.spawnScriptCar ? f : null; };
function trIndex() {
  const net = TR.net; if (!net) return null; if (TR.idx) return TR.idx;
  const m = new Map();
  for (const e of net.edges) { if (!(e.len > 14) || !e.lanes || !e.lanes.length) continue; const x = e.sx + e.dx * e.len / 2, z = e.sz + e.dz * e.len / 2, k = Math.floor(x / 64) + ',' + Math.floor(z / 64); let l = m.get(k); if (!l) m.set(k, (l = [])); l.push(e); }
  TR.idx = m; return m;
}
function trEdgesNear(x, z, r) { const m = trIndex(), out = []; if (!m) return out; for (let ix = Math.floor((x - r) / 64); ix <= Math.floor((x + r) / 64); ix++) for (let iz = Math.floor((z - r) / 64); iz <= Math.floor((z + r) / 64); iz++) { const l = m.get(ix + ',' + iz); if (l) out.push(...l); } return out; }
// v9.4: lane keeping. Each car keeps to the middle of its own lane, between the road lines and the curb: where the curb
// really is is read from the sidewalks, so a car on a two-way street stays well right of the double yellow line
function trKerb(e, s) { // distance from the road's centre line to the right-hand curb at s, or null
  const n = TR.net; if (!n || !n.onSidewalk) return null;
  const bx = e.sx + e.dx * s, bz = e.sz + e.dz * s, o0 = e.lanes[e.lanes.length - 1];
  if (n.onSidewalk(bx + e.rx * o0, bz + e.rz * o0)) return null;
  for (let o = o0 + 0.25; o <= o0 + 9; o += 0.25) if (n.onSidewalk(bx + e.rx * o, bz + e.rz * o)) return o;
  return null;
}
L._trKerb = (e, s) => trKerb(e, s);
function trRev(e) { if (e._rev !== undefined) return e._rev; e._rev = (TR.net.edges || []).find((g) => g.from === e.to && g.to === e.from) || null; return e._rev; }
function trPrep(e) {
  e._lo = null; const ks = [0.3, 0.5, 0.7].map((f) => trKerb(e, e.len * f)).filter((k) => k != null).sort((a, b) => a - b);
  if (!ks.length) return; const k = ks[(ks.length - 1) >> 1]; e._kerb = k;
  const n = e.lanes.length, lo = e.lanes.slice(), two = !!trRev(e) && e.lanes[0] > 0.5 && e.lanes[0] < 2.6;
  if (two) { // the lanes on our side: from the centre line to the curb, less a parking lane when there's room for one
    const use = k >= 6.2 ? k - 2.4 : k;
    for (let i = 0; i < n; i++) lo[i] = Math.max(1.6 + i * 3.2, Math.min(k - 1.3, use * (i + 0.5) / n));
  } else if (lo[n - 1] > k - 1.3) { const d = k - 1.3 - lo[n - 1]; for (let i = 0; i < n; i++) lo[i] += d; } // never ride the curb
  else if (n >= 2 && lo[0] < 0 && k - lo[n - 1] < 3.4) { const d = Math.min(0.6, 3.4 - (k - lo[n - 1])); for (let i = 0; i < n; i++) lo[i] -= d; } // narrow one-way street: leave room to park on the right
  if (lo.some((v, i) => Math.abs(v - e.lanes[i]) > 0.15)) e._lo = lo;
  TR.laneFix = (TR.laneFix || 0) + (e._lo ? 1 : 0);
}
function trLat(e, i, s) {
  const base = e.lanes[i]; if (e._lo === undefined) trPrep(e); if (!e._lo) return base;
  const w = Math.min(1, Math.max(0, Math.min(s, e.len - s) / 8)), sm = w * w * (3 - 2 * w); // meets the turn curves smoothly
  return base + (e._lo[i] - base) * sm;
}
function trLanePos(e, i, s, o) { const l = trLat(e, i, s); o.x = e.sx + e.dx * s + e.rx * l; o.z = e.sz + e.dz * s + e.rz * l; o.dx = e.dx; o.dz = e.dz; return o; }
const trTmp = { x: 0, z: 0, dx: 0, dz: 1 };
function trPlace(c, x, z, dx, dz) {
  const body = c.veh && c.veh.car && c.veh.car.body; if (!body) return;
  const g = toE(x, 0, z), f = toE(x + dx, 0, z + dz); let fx = f.x - g.x, fz = f.z - g.z; const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
  let a = Math.atan2(-fx, -fz); if (c.yaw != null) { let d = a - c.yaw; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; a = c.yaw + d * Math.min(1, 0.35); }
  c.yaw = a; c.ex = g.x; c.ez = g.z;
  // v9.3: sit on the real road like a car the player drives: ground under the car + the car's own ride height
  if (c.gx0 == null || Math.hypot(g.x - c.gx0, g.z - c.gz0) > 3) { c.gx0 = g.x; c.gz0 = g.z; const gy = trGroundY(g.x, g.z, c.gy != null ? c.gy : g.y); c.gy = c.gy == null || Math.abs(gy - c.gy) > 3 ? gy : c.gy + (gy - c.gy) * 0.5; }
  const p = { x: g.x, y: (c.gy != null ? c.gy : g.y) + (c.rh != null ? c.rh : c.off), z: g.z }, q = { x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) };
  try { if (body.setNextKinematicTranslation) { body.setNextKinematicTranslation(p); body.setNextKinematicRotation(q); } else { body.setTranslation(p, true); body.setRotation(q, true); } } catch (e) {}
}
function trGroundY(x, z, guess) { // engine frame: the solid ground (road) under x, z
  try {
    const R = N.rapier(), w = N.world(); if (!R || !w || !w.castRay) return guess;
    const top = guess + 6, hit = w.castRay(new R.Ray({ x, y: top, z }, { x: 0, y: -1, z: 0 }), 14, true, R.QueryFilterFlags ? R.QueryFilterFlags.ONLY_FIXED : undefined);
    const toi = hit && (hit.timeOfImpact != null ? hit.timeOfImpact : hit.toi);
    return Number.isFinite(toi) ? top - toi : guess;
  } catch (e) { return guess; }
}
function trRide(veh) { // how high the car's body sits above the ground (the game puts cars on the ground this way)
  try { const b = (veh.assets || (veh.car && veh.car.assets)).collision.bounds.min[2]; if (Number.isFinite(b) && b < 0 && b > -3) return -b + 0.03; } catch (e) {}
  return null;
}
function trKinematic(c) {
  const R = N.rapier(), body = c.veh && c.veh.car && c.veh.car.body; if (!body) return;
  c.rh = trRide(c.veh);
  try { const t = body.translation && body.translation(); if (t && Number.isFinite(t.y)) { const g = toE(c.x, 0, c.z).y, o = t.y - g; c.off = o > 0.35 && o < 1.6 ? o : 0.75; } } catch (e) { c.off = 0.75; }
  try { if (R && R.RigidBodyType) body.setBodyType(R.RigidBodyType.KinematicPositionBased, true); } catch (e) {}
  try { body.setLinvel && body.setLinvel({ x: 0, y: 0, z: 0 }, true); body.setAngvel && body.setAngvel({ x: 0, y: 0, z: 0 }, true); } catch (e) {}
}
function trRelease(c, why) { // hand the car back to the game (player got in, it was wrecked, ...)
  if (why === 'player' && !c.cop) { try { crime('jack'); } catch (e) {} }
  const R = N.rapier(), body = c.veh && c.veh.car && c.veh.car.body; c.dead = true; c.released = true; TR.released++;
  if (c.rider) { const r = c.rider, v = c.veh; TR.handed = (TR.handed || []).concat([{ r, v, t: performance.now() }]); c.rider = null; }
  if (why === 'gone' || !body) return;
  try { if (R && R.RigidBodyType) body.setBodyType(R.RigidBodyType.Dynamic, true); } catch (e) {}
  try { if (c.v && body.setLinvel) { const f = toE(c.x + c.fdx, 0, c.z + c.fdz), g = toE(c.x, 0, c.z); body.setLinvel({ x: (f.x - g.x) * c.v, y: 0, z: (f.z - g.z) * c.v }, true); } } catch (e) {}
}
function trDrop(c) { const F = trFleet(); c.dead = true; trNoDriver(c); try { if (F && c.veh && F.removeVehicle) F.removeVehicle(c.veh); } catch (e) {} }
// v9.3: a person at the wheel of every moving car (parked cars stay empty)
const TR_DRIVERS = ['BMYST', 'WMYST', 'HMYST', 'BMORI', 'WMORI', 'HMORI', 'BMOST', 'WMOST', 'OMYST', 'BFYST', 'WFYST'];
function trDriver(c) {
  if (c.parked || c.rider || c.riderAsk || DST().drivers === false || !c.veh) return;
  const S = window.__RR_SEAT; if (!S || !S.add) { TR.noHost = true; return; }
  TR.noHost = false; c.riderAsk = true;
  const model = c.model >= 596 && c.model <= 599 ? 'LAPD1' : TR_DRIVERS[(Math.random() * TR_DRIVERS.length) | 0];
  let r; try { window.__RR_SEATOPT = { seat: 'driver', drag: true }; r = S.add(c.veh, model); } catch (e) {} finally { window.__RR_SEATOPT = undefined; }
  if (r && r.seat === 'driver') { c.rider = r; TR.drivers = (TR.drivers || 0) + 1; }
  else { if (r) try { S.remove(r); } catch (e) {} TR.noHost = !r ? TR.noHost : true; }
}
function trNoDriver(c) { const r = c.rider; c.rider = null; if (!r) return; if (c.riderAsk !== undefined && !c.released) TR.drivers = Math.max(0, (TR.drivers || 1) - 1); try { r.gone = true; if (window.__RR_SEAT && window.__RR_SEAT.remove) window.__RR_SEAT.remove(r); } catch (e) {} }
function trSpawn(me, parked) {
  const F = trFleet(); if (!F || !TR.net) return false;
  const rMin = parked ? 25 : TRC.MIN_SPAWN, rMax = parked ? TRC.PARK_RADIUS : TRC.RADIUS - 15;
  const cand = trEdgesNear(me.x, me.z, rMax); if (!cand.length) return false;
  for (let tries = 0; tries < (parked ? 40 : 12); tries++) {
    const e = cand[(Math.random() * cand.length) | 0];
    let i, s = 6 + Math.random() * Math.max(1, e.len - 16), off = 0;
    if (parked) { // v9.4: tight against the curb, read from the sidewalk right there
      const W = TR.pkWhy || (TR.pkWhy = {}), why = (r) => { W[r] = (W[r] || 0) + 1; };
      if (e.len < 20) { why('short'); continue; } i = e.lanes.length - 1; const last = e.lanes[i], k = trKerb(e, s); if (k == null) { why('nokerb'); continue; }
      if (e._lo === undefined) trPrep(e); const lane = e._lo ? e._lo[i] : last;
      const spot = k - 1.08; if (spot - lane < 2.2) { why('narrow'); continue; } off = spot - trLat(e, i, s);
      if (TR.net.onSidewalk && (TR.net.onSidewalk(e.sx + e.dx * (s - 2.4) + e.rx * (k - 0.3), e.sz + e.dz * (s - 2.4) + e.rz * (k - 0.3)) || TR.net.onSidewalk(e.sx + e.dx * (s + 2.4) + e.rx * (k - 0.3), e.sz + e.dz * (s + 2.4) + e.rz * (k - 0.3)))) { why('bend'); continue; } // curb not straight here
    }
    else i = (Math.random() * e.lanes.length) | 0;
    trLanePos(e, i, s, trTmp); const x = trTmp.x + e.rx * off, z = trTmp.z + e.rz * off, d = Math.hypot(x - me.x, z - me.z);
    if (d < rMin || d > rMax) continue;
    if (TR.list.some((o) => !o.dead && Math.hypot(o.x - x, o.z - z) < 12) || TR.parked.some((o) => !o.dead && Math.hypot(o.x - x, o.z - z) < 12)) continue;
    const big = e.axis === 'ave' || e.lanes.length >= 3, model = trModel(parked, big), g = toE(x, 0, z), f = toE(x + e.dx, 0, z + e.dz);
    const c = { e, i, s, x, z, fdx: e.dx, fdz: e.dz, mode: 'edge', v: 0, model, parked, off: 0.9, cruise: model === 431 ? 9 : e.axis === 'ave' ? 12 : e.axis === 'st' ? 8.5 : 10.5 };
    c.cruise *= 0.85 + Math.random() * 0.3;
    TR.spawning++;
    Promise.resolve().then(() => F.spawnScriptCar(model, { x: g.x, y: g.y + 1.2, z: g.z }, Math.atan2(-(f.x - g.x), -(f.z - g.z)))).then((veh) => {
      TR.spawning--; c.counted = true; if (!veh) throw new Error('no car');
      c.veh = veh; TR.made++;
      try { veh.missionCar = true; if (!parked && veh.setScriptDriverPresent) veh.setScriptDriverPresent(true); } catch (e2) {}
      if (!TR.on) { trDrop(c); return; }
      trKinematic(c); trPlace(c, x, z, c.fdx, c.fdz);
      (parked ? TR.parked : TR.list).push(c);
      if (!parked) trDriver(c);
    }).catch(() => { if (!c.counted) TR.spawning = Math.max(0, TR.spawning - 1); if (!c.veh) { TR.bad.add(model); TR.failed++; } });
    return true;
  }
  return false;
}
function trPhaseOk(c) { // may this car drive into the intersection ahead?
  const e = c.e; if (!e.to || !e.to.signal || !cityCfg || !cityCfg.signalPhase) return true;
  const ph = cityCfg.signalPhase(elapsed, e.axisIndex === 0);
  if (ph === 'green') return true;
  if (ph === 'amber') { const left = e.len - c.s; return left < c.v * c.v / 9 + 1; } // too close to stop: go on through
  return false;
}
function trNextMove(c) {
  const e = c.e, i = c.i; const ms = (e.moves || []).filter((m) => m.out && m.out[i] >= 0 && m.to && m.to.lanes && m.to.lanes.length);
  if (!ms.length) return null;
  if (c.cop && c.tgt) { // police: take the turn that heads toward where you are (or were last seen); a little randomness avoids loops
    let best = null, bd = Infinity; for (const m of ms) { const t = m.to, ex = t.sx + t.dx * t.len, ez = t.sz + t.dz * t.len, mx = t.sx + t.dx * t.len * 0.5, mz = t.sz + t.dz * t.len * 0.5; const dd = Math.min(Math.hypot(ex - c.tgt.x, ez - c.tgt.z), Math.hypot(mx - c.tgt.x, mz - c.tgt.z)) + Math.random() * 6; if (dd < bd) { bd = dd; best = m; } }
    if (best) return best;
  }
  const st = ms.filter((m) => m.turn === 'S'); const m = st.length && Math.random() < 0.7 ? st[0] : ms[(Math.random() * ms.length) | 0];
  return m;
}
let trLast = 0;
function trFrame(t) {
  requestAnimationFrame(trFrame);
  const dt = trLast ? Math.min(0.1, (t - trLast) / 1000) : 0; trLast = t; if (!dt || !TR.list.length) return;
  const F = trFleet(); if (!F || !TR.net) return;
  const pos = N.pos(); const me = pos && G ? toS(pos) : null;
  for (const c of TR.list) {
    if (c.dead) continue;
    const veh = c.veh; if (!veh || veh.disposed) { c.dead = true; continue; }
    if (veh.occupied || F.occupied === veh || veh.wrecked || veh.driverOut) { trRelease(c, 'player'); continue; }
    // what is ahead: the light, other cars, the player
    let gap = Infinity;
    if (c.mode === 'edge' && !trPhaseOk(c)) { gap = Math.min(gap, c.e.len - c.s - 0.8); c.red = true; } else c.red = false;
    for (let k = 0, A = TR.list; k < 3; k++, A = k === 1 ? TR.parked : COPS.cars) for (let j = 0; j < A.length; j++) { const o = A[j]; if (o === c || o.dead) continue; const dx = o.x - c.x, dz = o.z - c.z; if (dx > 32 || dx < -32 || dz > 32 || dz < -32) continue; const al = dx * c.fdx + dz * c.fdz; if (al <= 0 || al > 32) continue; const lat = Math.abs(dx * c.fdz - dz * c.fdx); if (lat < 2.0) gap = Math.min(gap, al - 7); }
    if (me) { const dx = me.x - c.x, dz = me.z - c.z, al = dx * c.fdx + dz * c.fdz; if (al > 0 && al < 30 && Math.abs(dx * c.fdz - dz * c.fdx) < 2.4) gap = Math.min(gap, al - 6); }
    const want = Math.min(c.cruise, Math.sqrt(2 * 5.5 * Math.max(0, gap)));
    c.v = c.v < want ? Math.min(want, c.v + 2.6 * dt) : Math.max(want, c.v - 7 * dt); if (gap < 0.3) c.v = 0;
    let ds = c.v * dt;
    if (c.mode === 'edge') {
      c.s += ds;
      if (c.s >= c.e.len) {
        const m = trNextMove(c); if (!m) { trDrop(c); continue; }
        c.next = { f: m.to, j: m.out[c.i] }; c.curve = TR.net.connector(c.e, c.i, m.to, m.out[c.i]); c.cs = c.s - c.e.len; c.mode = 'curve';
      }
    } else c.cs += ds;
    if (c.mode === 'curve' && c.cs >= c.curve.len) { c.e = c.next.f; c.i = c.next.j; c.s = c.cs - c.curve.len; c.mode = 'edge'; c.curve = null; }
    if (c.mode === 'edge') trLanePos(c.e, c.i, Math.min(c.s, c.e.len), trTmp); else TR.net.curvePoint(c.curve, c.cs, trTmp);
    c.x = trTmp.x; c.z = trTmp.z; c.fdx = trTmp.dx; c.fdz = trTmp.dz;
    trPlace(c, c.x, c.z, c.fdx, c.fdz);
  }
}
requestAnimationFrame(trFrame);
function trTick() {
  const F = trFleet();
  if (TR.handed && TR.handed.length) TR.handed = TR.handed.filter((h) => { if (!h.v || h.v.disposed || h.r.gone) return false; if (h.v.occupied && performance.now() - h.t > 6000) { if (h.r.seat === 'driver' && !h.r.exitingSeat) trNoDriver({ rider: h.r }); return false; } return performance.now() - h.t < 60000; });
  const clear = () => { if (TR.list.length || TR.parked.length) { TR.list.forEach(trDrop); TR.parked.forEach(trDrop); TR.list = []; TR.parked = []; } };
  if (!TR.on || !F || L.state !== 'ready' || !TR.net || !G) { clear(); TR.why = !F ? 'no car engine' : !TR.on ? 'off' : 'city not ready'; return; }
  const pos = N.pos(); if (!pos) return;
  if (!(L.on && N.distToNyc(pos) < 250)) { clear(); TR.why = 'not in New York'; return; }
  TR.why = ''; const me = toS(pos);
  for (const c of TR.parked) { if (c.dead) continue; const v = c.veh; if (!v || v.disposed) { c.dead = true; continue; } if (v.occupied || F.occupied === v || v.wrecked) { trRelease(c, 'player'); continue; } const pd = Math.hypot(c.x - me.x, c.z - me.z); if (pd > TRC.PARK_RADIUS + 45) trDrop(c); else { lodShadow(v, pd < 45); const nw = performance.now(); if (!c.pt || nw - c.pt > 4000) { c.pt = nw; c.gx0 = null; trPlace(c, c.x, c.z, c.fdx, c.fdz); } } }
  for (const c of TR.list) { if (!c.dead && Math.hypot(c.x - me.x, c.z - me.z) > TRC.RADIUS + 40) trDrop(c); }
  TR.list = TR.list.filter((c) => !c.dead); TR.parked = TR.parked.filter((c) => !c.dead);
  // v9.5: drivers only in the cars near you (a driver is a whole person to draw and animate)
  { const ps = perfScale(), dR = PERF.driverR = Math.round((TRC.DRIVER_R || 65) * (0.6 + 0.4 * ps)), cap = Math.max(3, Math.round((TRC.DRIVER_MAX || 10) * ps));
    let nd = 0; const byD = [];
    for (const c of TR.list) { if (c.dead) continue; c.pd = Math.hypot(c.x - me.x, c.z - me.z); lodShadow(c.veh, c.pd < 55);
      if (c.rider && !c.cop && c.pd > dR + 15) { trNoDriver(c); c.riderAsk = false; TR.lodOff = (TR.lodOff || 0) + 1; }
      if (c.rider) nd++; else if (!c.riderAsk && c.pd <= dR) byD.push(c); }
    byD.sort((a, b) => a.pd - b.pd);
    for (const c of byD) { if (nd >= cap) break; trDriver(c); if (c.rider) nd++; } }
  if (window.RRNYC_INTERIOR || TR.spawning > 1) return;
  const ts = typeof inTS === 'function' && inTS(me.x, me.z) ? 1.5 : 1, dens = Math.max(0, Math.min(2, DST().cars == null ? 1 : +DST().cars));
  const ps = perfScale(), wantM = Math.round(TR.count * ts * dens * ps), wantP = Math.round(TRC.PARKED * dens * ps);
  const dropFar = (arr) => { let f = null, fd = -1; for (const c of arr) { const dd = Math.hypot(c.x - me.x, c.z - me.z); if (dd > fd) { fd = dd; f = c; } } if (f) trDrop(f); };
  if (TR.list.length > wantM + 1) dropFar(TR.list); if (TR.parked.length > wantP + 1) dropFar(TR.parked);
  if (TR.list.length < wantM) trSpawn(me, false);
  else if (TR.parkedOn && TR.parked.length < wantP) trSpawn(me, true);
}
setInterval(() => { try { trTick(); } catch (e) { if (!TR._e) { TR._e = 1; N.say('[city] traffic: ' + e.message); } } }, 400);
// v9.8: the low-rise neighbourhoods on the sides (nyc-districts.js) no longer draw fake box cars: their kerb, driveway and
// lot slots get real game cars, parked and empty, in the slots near you (you can steal them like any parked car)
const DPK = L.districtParked = { list: [], made: 0, max: (CFG.DISTRICTS && CFG.DISTRICTS.PARKED) || 14, radius: 95 };
function dpkTick() {
  const F = trFleet(), D = N.D;
  const clear = () => { if (DPK.list.length) { DPK.list.forEach((c) => { if (!c.released) trDrop(c); if (c.slot) c.slot._c = null; }); DPK.list = []; } };
  if (!F || !D || !D.parkSlots || !D.ready || !G || !TR.on || !TR.parkedOn || window.RRNYC_INTERIOR) { clear(); return; }
  const pos = N.pos(); if (!pos) return; const me = N.e2s(pos.x, pos.z);
  for (const c of DPK.list) {
    if (c.dead) continue; const v = c.veh; if (!v || v.disposed) { c.dead = true; continue; }
    if (v.occupied || F.occupied === v || v.wrecked) { trRelease(c, 'player'); if (c.slot) c.slot._gone = true; continue; }
    const pd = Math.hypot(c.x - me.x, c.z - me.z); if (pd > DPK.radius + 30) { trDrop(c); if (c.slot) c.slot._c = null; continue; }
    lodShadow(v, pd < 45); const nw = performance.now(); if (!c.pt || nw - c.pt > 4000) { c.pt = nw; c.gx0 = null; trPlace(c, c.x, c.z, c.fdx, c.fdz); }
  }
  DPK.list = DPK.list.filter((c) => !c.dead);
  const slots = D.parkSlots(me.x, me.z, DPK.radius); if (!slots.length || DPK.spawning) return;
  const dens = Math.max(0, Math.min(2, DST().cars == null ? 1 : +DST().cars)), want = Math.round(DPK.max * dens * perfScale());
  if (DPK.list.length > want) { let f = null, fd = -1; for (const c of DPK.list) { const d = Math.hypot(c.x - me.x, c.z - me.z); if (d > fd) { fd = d; f = c; } } if (f) { trDrop(f); f.dead = true; if (f.slot) f.slot._c = null; DPK.list = DPK.list.filter((c) => !c.dead); } return; }
  if (DPK.list.length >= want) return;
  let best = null, bd = 1e9;
  for (const q of slots) { if (q._c || q._gone) continue; const d = Math.hypot(q.x - me.x, q.z - me.z); if (d < 10 || d >= bd) continue;
    if (DPK.list.some((o) => Math.hypot(o.x - q.x, o.z - q.z) < 4.5)) continue; best = q; bd = d; }
  if (!best) return;
  const q = best, model = trModel(true, false), g = toE(q.x, 0, q.z), f = toE(q.x + q.dx, 0, q.z + q.dz);
  const c = { x: q.x, z: q.z, fdx: q.dx, fdz: q.dz, v: 0, model, parked: true, off: 0.9, slot: q, district: true };
  q._c = c; DPK.spawning = true;
  Promise.resolve().then(() => F.spawnScriptCar(model, { x: g.x, y: g.y + 1.2, z: g.z }, Math.atan2(-(f.x - g.x), -(f.z - g.z)))).then((veh) => {
    DPK.spawning = false; if (!veh) throw new Error('no car');
    c.veh = veh; DPK.made++; try { veh.missionCar = true; } catch (e2) {}
    if (q._c !== c) { trDrop(c); return; }
    trKinematic(c); trPlace(c, q.x, q.z, q.dx, q.dz); DPK.list.push(c);
  }).catch(() => { DPK.spawning = false; q._c = null; TR.bad.add(model); });
}
setInterval(() => { try { dpkTick(); } catch (e) { if (!DPK._e) { DPK._e = 1; N.say('[city] district parked cars: ' + e.message); } } }, 450);
L.trafficCmd = function (arg) {
  const st = N.store(); arg = String(arg || '').trim().toLowerCase();
  if (arg === 'off') { TR.on = false; st.trafficOff = true; N.saveStore(); return 'New York traffic off.'; }
  if (arg === 'on') { TR.on = true; st.trafficOff = false; N.saveStore(); return 'New York traffic on (' + TR.count + ' cars, ' + TRC.PARKED + ' parked).'; }
  if (arg === 'parked off' || arg === 'noparked') { TR.parkedOn = false; st.parkedOff = true; N.saveStore(); TR.parked.forEach(trDrop); TR.parked = []; return 'No parked cars.'; }
  if (arg === 'parked on' || arg === 'parked') { TR.parkedOn = true; st.parkedOff = false; N.saveStore(); return 'Parked cars on.'; }
  const n = parseInt(arg, 10);
  if (n >= 0 && n <= 40) { TR.count = n; st.trafCount = n; N.saveStore(); return 'New York traffic: ' + n + ' cars around you.'; }
  const kinds = {}; TR.list.forEach((c) => { const k = c.model === 420 || c.model === 438 ? 'taxis' : c.model === 431 ? 'buses' : c.model >= 596 && c.model <= 599 ? 'police' : 'cars'; kinds[k] = (kinds[k] || 0) + 1; });
  return 'Traffic ' + (TR.on ? 'on' : 'off') + (TR.why ? ' (' + TR.why + ')' : '') + ': ' + TR.list.length + ' driving (' + Object.entries(kinds).map(([k, v]) => v + ' ' + k).join(', ') + '), '
    + TR.list.filter((c) => c.red).length + ' stopped at a red, ' + TR.parked.length + ' parked, ' + (TR.drivers || 0) + ' drivers' + (TR.noHost ? ' (driver seats not available in this game build)' : '') + ', ' + TR.made + ' spawned, ' + TR.released + ' taken over' + (TR.bad.size ? ', models skipped: ' + [...TR.bad].join(' ') : '') + '. /nyc traffic on|off|<0-40>|parked on|off';
};
// ---- v9.5 New York police: the game's own wanted level, with police who can reach you in New York ----
// San Andreas sends its police along San Andreas' road nodes, and New York has none, so the stars came up and nobody
// came. Here New York sends them itself, from the same wanted level (no second wanted system):
//   1+ star: officers on foot come in from the sidewalks; police cars drive the street network to you, sirens on.
//   On foot: the car stops near you and both officers get out and chase you. In a car: the car follows you through
//   the streets and, close in, the game's own car brain blocks you (1 to 3 stars) or rams you (4+).
//   3+ stars: a police helicopter follows you with a searchlight. 5 to 6 stars: they come with shotguns, SMGs and
//   rifles and shoot to kill; it takes longer to get away. Lose them: break their line of sight (buildings, alleys,
//   under cover so the helicopter can't see you) or go into a building (a shop, a hardware store...). Stay out of
//   sight long enough and you lose a star at a time.
const COPC = Object.assign({ ENABLED: true, CARS: [0, 1, 2, 2, 3, 4, 4], FOOT: [0, 2, 3, 4, 5, 6, 7], HELI_AT: 3, FORCE_AT: 5,
  LOSE: [0, 12, 16, 22, 30, 45, 60], SEE: 45, SEE_CAR: 60, SEE_HELI: 95, CAR_MODELS: [596, 597, 598] }, CFG.POLICE || {});
const COPS = L.cops = { on: COPC.ENABLED !== false && N.store().copsOff !== true, cars: [], foot: [], heli: null, heliBusy: false, heliFx: null,
  seen: false, seenAt: 0, seenBy: '', last: null, lv: 0, starsLost: 0, spawned: 0, cars0: 0, deployed: 0, why: '', zeroAt: 0, spawning: 0, nativeHeli: false, ui: null };
const law = () => window.__RR_LAW || null;
const copPeds = () => { const r = window.__RR2; try { return r && r.peds && r.peds.createPed && r.peds.catalog ? r.peds : null; } catch (e) { return null; } };
const copAI = () => { const r = window.__RR2; try { const a = r && r.carai; return a && typeof a.carMission === 'function' ? a : null; } catch (e) { return null; } };
const playerCar = () => { const F = trFleet(); try { return F && F.occupied && F.occupied.car ? F.occupied : null; } catch (e) { return null; } };
function copRay(a, b, filterFixed) { // engine frame: true when nothing solid is between a and b
  try {
    const R = N.rapier(), w = N.world(); if (!R || !w || !w.castRay) return true;
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.hypot(dx, dy, dz); if (d < 1) return true;
    const hit = w.castRay(new R.Ray({ x: a.x, y: a.y, z: a.z }, { x: dx / d, y: dy / d, z: dz / d }), d - 1.2, true, filterFixed !== false && R.QueryFilterFlags ? R.QueryFilterFlags.ONLY_FIXED : undefined);
    return !hit;
  } catch (e) { return true; }
}
function underCover(P) { try { const R = N.rapier(), w = N.world(); if (!R || !w) return false; return !!w.castRay(new R.Ray({ x: P.x, y: P.y + 2.2, z: P.z }, { x: 0, y: 1, z: 0 }), 45, true, R.QueryFilterFlags ? R.QueryFilterFlags.ONLY_FIXED : undefined); } catch (e) { return false; } }
function copPedPos(p) { const a = p.ped && p.ped.actor && p.ped.actor.player; return a && a.position ? a.position : null; }
function copCarPos(c) { try { const t = c.veh && c.veh.car && c.veh.car.body && c.veh.car.body.translation(); return t ? { x: t.x, y: t.y, z: t.z } : null; } catch (e) { return null; } }
function copArm(ped, lv) { // 4 stars: shotguns; 5 to 6: SMGs and rifles
  const F = copPeds(); if (!F || !ped || ped._rrArm === lv) return; ped._rrArm = lv;
  const w = lv >= 6 ? 31 : lv >= COPC.FORCE_AT ? (Math.random() < 0.5 ? 29 : 31) : lv >= 4 ? 25 : 0;
  if (!w) return; try { F.giveWeapon(ped, w, 600); } catch (e) {}
}
function copSpawnFoot(P, lv, at) { // P: player (engine); at: spot to stand (engine), else a sidewalk 35-60 m away, out of sight if possible
  const F = copPeds(); if (!F) { COPS.why = 'no police officers in this game build'; return null; }
  let e = at;
  if (!e && G) {
    const me = toS(P); let best = null;
    for (let k = 0; k < 14; k++) {
      const a = Math.random() * Math.PI * 2, d = 35 + Math.random() * 25, x = me.x + Math.cos(a) * d, z = me.z + Math.sin(a) * d;
      if (TR.net && TR.net.onSidewalk) { try { if (!TR.net.onSidewalk(x, z)) continue; } catch (er) {} }
      const q = pedE(x, z, 0.1); const hidden = !copRay({ x: q.x, y: q.y + 1.6, z: q.z }, { x: P.x, y: P.y + 1, z: P.z });
      if (!best || hidden) best = q; if (hidden) break;
    }
    e = best;
  }
  if (!e) return null;
  const c = F.catalog, sp = c.officerSpeeds || { walk: 1.522, run: 4.304, sprint: 5.903 };
  let ped = null;
  try { ped = F.createPed({ position: { x: e.x, y: e.y, z: e.z }, heading: Math.random() * 6.28, source: c.officer, officer: true, weapon: c.weapon, speed: sp.walk, speeds: sp, stats: c.officerStats || { attack: 1, defend: 1 }, modelRef: 'lapd1' }); }
  catch (er) { COPS.why = 'officer: ' + er.message; return null; }
  if (!ped) return null;
  try { ped.collisionWait = { seconds: 0, reground: true }; } catch (er) {}
  try { if (F.armForCheats) F.armForCheats(ped); } catch (er) {}
  copArm(ped, lv);
  const p = { ped, t: performance.now() }; COPS.foot.push(p); COPS.spawned++; return p;
}
function copDropPed(p) { const F = copPeds() || (window.__RR2 && window.__RR2.peds); p.dead = true; try { if (F && p.ped && F.removeScripted) F.removeScripted(p.ped); } catch (e) {} }
function copSpawnCar(me, lv) { // me: player (slop frame). On a street 80-140 m away, driving at you
  const F = trFleet(); if (!F || !TR.net || COPS.spawning) return;
  const cand = trEdgesNear(me.x, me.z, 140); if (!cand.length) return;
  for (let tries = 0; tries < 16; tries++) {
    const e = cand[(Math.random() * cand.length) | 0], s = 4 + Math.random() * Math.max(1, e.len - 8), i = (Math.random() * e.lanes.length) | 0;
    trLanePos(e, i, s, trTmp); const x = trTmp.x, z = trTmp.z, d = Math.hypot(x - me.x, z - me.z);
    if (d < 75 || d > 140) continue;
    if (TR.list.some((o) => !o.dead && Math.hypot(o.x - x, o.z - z) < 10) || COPS.cars.some((o) => !o.dead && Math.hypot(o.x - x, o.z - z) < 12)) continue;
    const model = COPC.CAR_MODELS[(Math.random() * COPC.CAR_MODELS.length) | 0], g = toE(x, 0, z), f = toE(x + e.dx, 0, z + e.dz);
    const c = { e, i, s, x, z, fdx: e.dx, fdz: e.dz, mode: 'edge', drive: 'road', v: 8, model, cop: true, off: 0.9, cruise: 20, born: performance.now() };
    COPS.spawning++;
    Promise.resolve().then(() => F.spawnScriptCar(model, { x: g.x, y: g.y + 1.2, z: g.z }, Math.atan2(-(f.x - g.x), -(f.z - g.z)))).then((veh) => {
      COPS.spawning = Math.max(0, COPS.spawning - 1); if (!veh) return;
      c.veh = veh;
      try { veh.missionCar = true; if (veh.setScriptDriverPresent) veh.setScriptDriverPresent(true); } catch (e2) {}
      try { veh.siren = true; if (veh.car) { veh.car.siren = true; veh.car.lawEnforcer = true; } veh.lawEnforcer = true; } catch (e2) {}
      if (!COPS.on || !(law() && law().level > 0)) { trDrop(c); return; }
      trKinematic(c); trPlace(c, x, z, c.fdx, c.fdz); COPS.cars.push(c); COPS.cars0++;
      const S = window.__RR_SEAT; if (S && S.add) { let r; try { window.__RR_SEATOPT = { seat: 'driver', drag: true }; r = S.add(veh, 'LAPD1'); } catch (e2) {} finally { window.__RR_SEATOPT = undefined; } if (r && r.seat === 'driver') { c.rider = r; } else if (r) try { S.remove(r); } catch (e2) {} }
    }).catch(() => { COPS.spawning = Math.max(0, COPS.spawning - 1); });
    return;
  }
}
function copPhysics(c, mission) { // close in: the game's own physics and car brain take the wheel
  const R = N.rapier(), body = c.veh && c.veh.car && c.veh.car.body; if (!body) return false;
  const ai = copAI(); if (!ai) return false;
  try { if (R && R.RigidBodyType) body.setBodyType(R.RigidBodyType.Dynamic, true); } catch (e) {}
  try { const f = toE(c.x + c.fdx, 0, c.z + c.fdz), g = toE(c.x, 0, c.z); body.setLinvel({ x: (f.x - g.x) * c.v, y: 0, z: (f.z - g.z) * c.v }, true); } catch (e) {}
  try { ai.carMission(c.veh, { mission, cruise: 40, style: 2 }); } catch (e) { return false; }
  c.drive = 'phys'; c.mission = mission; return true;
}
function copDeploy(c, P, lv) { // stop, and the officers get out
  if (c.deployed) return; c.deployed = true; COPS.deployed++;
  const R = N.rapier(), body = c.veh && c.veh.car && c.veh.car.body;
  if (c.drive !== 'phys') { try { if (R && R.RigidBodyType) body.setBodyType(R.RigidBodyType.Dynamic, true); body.setLinvel({ x: 0, y: 0, z: 0 }, true); } catch (e) {} }
  else { const ai = copAI(); try { if (ai) ai.carMission(c.veh, { mission: 10, cruise: 0, style: 0 }); } catch (e) {} }
  c.drive = 'stopped'; c.v = 0;
  const q = copCarPos(c) || toE(c.x, 0, c.z), ry = c.yaw || 0, sx = Math.cos(ry), sz = -Math.sin(ry); // the car's left and right
  if (c.rider) { const r = c.rider; c.rider = null; try { r.gone = true; window.__RR_SEAT && window.__RR_SEAT.remove(r); } catch (e) {} }
  const room = (COPC.FOOT[lv] || 3) + 4 - COPS.foot.filter((p) => !p.dead).length; // keep the crowd of officers sensible
  for (const side of [-1, 1]) if (side < 0 ? room > 0 : room > 1) setTimeout(() => { const p = copSpawnFoot(P, lv, { x: q.x + sx * 2.0 * side, y: q.y - 0.2, z: q.z + sz * 2.0 * side }); if (p) p.fromCar = c; }, side < 0 ? 250 : 650);
}
function copHeliSpawn(P) {
  const F = trFleet(); if (!F || !F.spawnPlane || COPS.heliBusy) return;
  COPS.heliBusy = true;
  const a = Math.random() * Math.PI * 2;
  Promise.resolve().then(() => F.spawnPlane(497, P.x + Math.cos(a) * 120, P.z + Math.sin(a) * 120, 0)).then((h) => {
    COPS.heliBusy = false; if (!h) return;
    if (!COPS.on || !(law() && law().level >= COPC.HELI_AT)) { try { F.removeVehicle(h); } catch (e) {} return; }
    try { h.policeHeli = true; h.missionCar = true; } catch (e) {}
    const R = N.rapier(); try { if (R && R.RigidBodyType) h.body.setBodyType(R.RigidBodyType.KinematicPositionBased, true); } catch (e) {}
    const t = h.body.translation(); COPS.heli = { h, x: t.x, y: t.y + 20, z: t.z, yaw: 0, orbit: Math.random() * 6.28, born: performance.now(), leaving: 0 };
  }).catch((e) => { COPS.heliBusy = false; COPS.heliErr = String(e && e.message || e); });
}
function copHeliDrop() { const H = COPS.heli; COPS.heli = null; if (!H) return; const F = trFleet(); try { F.removeVehicle(H.h); } catch (e) {} copHeliFx(null); }
function copHeliFx(H, focus, night) { // the searchlight: a soft white cone from the helicopter down to the spot it lights
  const T = N.T(), sc = N.scene(); if (!T || !sc) return;
  let fx = COPS.heliFx;
  if (!H) { if (fx) { fx.cone.visible = fx.pool.visible = false; } return; }
  if (!fx) {
    const vs = 'varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }';
    const cone = new T.Mesh(new T.CylinderGeometry(0.35, 1, 1, 24, 1, true).translate(0, -0.5, 0), new T.ShaderMaterial({ uniforms: { k: { value: 0.3 } }, vertexShader: vs,
      fragmentShader: 'uniform float k; varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(abs(dot(vN, vV)), 1.7); float a = (pow(vUv.y, 1.3) * 0.8 + 0.12) * f * k; gl_FragColor = vec4(vec3(0.92, 0.96, 1.0) * a, a); }',
      transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending }));
    const pool = new T.Mesh(new T.CircleGeometry(1, 32).rotateX(-Math.PI / 2), new T.ShaderMaterial({ uniforms: { k: { value: 0.5 } }, vertexShader: vs,
      fragmentShader: 'uniform float k; varying vec2 vUv; void main(){ float r = clamp(length(vUv - 0.5) * 2.0, 0.0, 1.0); float a = pow(1.0 - r, 1.6) * k; gl_FragColor = vec4(vec3(0.95, 0.97, 1.0) * a, a); }',
      transparent: true, depthWrite: false, blending: T.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    cone.frustumCulled = pool.frustumCulled = false; cone.renderOrder = pool.renderOrder = 6; cone.name = 'RR_HeliSearchlight'; pool.name = 'RR_HeliSpot';
    sc.add(cone); sc.add(pool); fx = COPS.heliFx = { cone, pool, T };
  }
  if (fx.cone.parent !== sc) { sc.add(fx.cone); sc.add(fx.pool); }
  const T2 = fx.T, top = new T2.Vector3(H.x, H.y - 1.2, H.z), bot = new T2.Vector3(focus.x, focus.y + 0.06, focus.z), dir = bot.clone().sub(top), len = dir.length(); dir.normalize();
  fx.cone.position.copy(top); fx.cone.quaternion.setFromUnitVectors(new T2.Vector3(0, -1, 0), dir); fx.cone.scale.set(4.2, len, 4.2);
  fx.pool.position.copy(bot); fx.pool.scale.set(5.5, 1, 5.5);
  fx.cone.material.uniforms.k.value = 0.08 + 0.3 * night; fx.pool.material.uniforms.k.value = 0.12 + 0.55 * night;
  fx.cone.visible = fx.pool.visible = true;
}
function copNight() { const h = gameHour(); if (h == null) return 0.6; if (h >= 20 || h < 5.5) return 1; if (h >= 18.5) return (h - 18.5) / 1.5; if (h < 7) return (7 - h) / 1.5; return 0; }
function copUI(text) { // a small line at the top of the screen while you're hiding
  if (typeof document === 'undefined') return;
  let el = COPS.ui;
  if (!el && text) { el = COPS.ui = document.createElement('div'); el.style.cssText = 'position:fixed;left:50%;top:9%;transform:translateX(-50%);z-index:9999;pointer-events:none;font:600 15px/1.2 Arial,sans-serif;color:#fff;text-shadow:0 1px 3px #000,0 0 6px #000;letter-spacing:.5px;padding:4px 10px;background:rgba(0,0,0,.25);border-radius:4px'; document.body.appendChild(el); }
  if (!el) return; if (!text) { el.style.display = 'none'; return; } el.style.display = 'block'; if (el.textContent !== text) el.textContent = text;
}
let copLast = 0;
function copFrame(t) { // every frame: police cars on the streets, the helicopter, telling the game they can see you
  requestAnimationFrame(copFrame);
  const dt = copLast ? Math.min(0.1, (t - copLast) / 1000) : 0; copLast = t; if (!dt) return;
  const Lw = law(); if (COPS.seen && Lw && Lw.level > 0 && Lw.see) { try { const P = N.pos(); if (P) Lw.see({ x: P.x, y: P.y, z: P.z }); } catch (e) {} }
  const pos = N.pos(); if (!pos || !G || !TR.net) return; const me = toS(pos);
  const tgt = COPS.seen || !COPS.last ? me : COPS.last;
  for (const c of COPS.cars) {
    if (c.dead || c.drive !== 'road') continue;
    const veh = c.veh; if (!veh || veh.disposed || veh.wrecked) { c.dead = true; continue; }
    if (veh.occupied) { trRelease(c, 'player'); continue; }
    let gap = Infinity;
    for (let k = 0, A = TR.list; k < 2; k++, A = COPS.cars) for (let j = 0; j < A.length; j++) { const o = A[j]; if (o === c || o.dead) continue; const dx = o.x - c.x, dz = o.z - c.z; if (dx > 30 || dx < -30 || dz > 30 || dz < -30) continue; const al = dx * c.fdx + dz * c.fdz; if (al <= 0 || al > 30) continue; if (Math.abs(dx * c.fdz - dz * c.fdx) < 2.0) gap = Math.min(gap, al - 6.5); }
    const dMe = Math.hypot(tgt.x - c.x, tgt.z - c.z);
    if (c.stopFor) gap = Math.min(gap, Math.max(0, dMe - 9)); // pulling up near you on foot
    if (c.halt) gap = 0;
    const want = Math.min(c.cruise, Math.sqrt(2 * 7 * Math.max(0, gap)));
    c.v = c.v < want ? Math.min(want, c.v + 4.5 * dt) : Math.max(want, c.v - 9 * dt); if (gap < 0.3) c.v = 0;
    const ds = c.v * dt;
    if (c.mode === 'edge') {
      c.s += ds;
      if (c.s >= c.e.len) {
        const e = c.e, i = c.i, ms = (e.moves || []).filter((m) => m.out && m.out[i] >= 0 && m.to && m.to.lanes && m.to.lanes.length);
        if (!ms.length) { c.dead = true; trDrop(c); continue; }
        let best = ms[0], bd = Infinity; // the turn that brings it closest to you
        for (const m of ms) { const f = m.to, ex = f.sx + f.dx * f.len, ez = f.sz + f.dz * f.len, d = Math.min(Math.hypot(ex - tgt.x, ez - tgt.z), Math.hypot(f.sx + f.dx * f.len * 0.5 - tgt.x, f.sz + f.dz * f.len * 0.5 - tgt.z)) + Math.random() * 4; if (d < bd) { bd = d; best = m; } }
        c.next = { f: best.to, j: best.out[c.i] }; c.curve = TR.net.connector(c.e, c.i, best.to, best.out[c.i]); c.cs = c.s - c.e.len; c.mode = 'curve';
      }
    } else c.cs += ds;
    if (c.mode === 'curve' && c.cs >= c.curve.len) { c.e = c.next.f; c.i = c.next.j; c.s = c.cs - c.curve.len; c.mode = 'edge'; c.curve = null; }
    if (c.mode === 'edge') trLanePos(c.e, c.i, Math.min(c.s, c.e.len), trTmp); else TR.net.curvePoint(c.curve, c.cs, trTmp);
    c.x = trTmp.x; c.z = trTmp.z; c.fdx = trTmp.dx; c.fdz = trTmp.dz;
    trPlace(c, c.x, c.z, c.fdx, c.fdz);
  }
  for (const c of COPS.cars) if (c.own && !c.dead && !c.deployed) copSteer(c, pos, dt);
  for (const c of COPS.cars) { if (c.dead || c.drive === 'road' || !c.veh || c.veh.disposed) continue; const q = copCarPos(c); if (q) { const s2 = toS(q); c.x = s2.x; c.z = s2.z; } }
  // the helicopter: circles where it last saw you, 35 m up, and lights you up
  const H = COPS.heli;
  if (H && H.h) {
    if (H.h.disposed || H.h.health <= 0 || H.h.wrecked) { COPS.heli = null; copHeliFx(null); }
    else {
      const focusS = tgt, fe = toE(focusS.x, 0, focusS.z), gy = (COPS.seen ? pos.y : fe.y);
      H.orbit += dt * 0.22; const rad = H.leaving ? 400 : 26, alt = H.leaving ? 90 : 36;
      const tx = (COPS.seen ? pos.x : fe.x) + Math.cos(H.orbit) * rad, tz = (COPS.seen ? pos.z : fe.z) + Math.sin(H.orbit) * rad, ty = gy + alt;
      const dx = tx - H.x, dy = ty - H.y, dz = tz - H.z, d = Math.hypot(dx, dy, dz), step = Math.min(d, (H.leaving ? 30 : 24) * dt);
      if (d > 0.01) { H.x += dx / d * step; H.y += dy / d * step; H.z += dz / d * step; }
      const lx = (COPS.seen ? pos.x : fe.x) - H.x, lz = (COPS.seen ? pos.z : fe.z) - H.z, want = Math.atan2(-lx, -lz);
      let dy2 = want - H.yaw; while (dy2 > Math.PI) dy2 -= 2 * Math.PI; while (dy2 < -Math.PI) dy2 += 2 * Math.PI; H.yaw += dy2 * Math.min(1, dt * 1.5);
      const pitch = Math.min(0.18, step / dt / 24 * 0.15), q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-pitch, H.yaw, 0, 'YXZ'));
      try { H.h.body.setNextKinematicTranslation({ x: H.x, y: H.y, z: H.z }); H.h.body.setNextKinematicRotation({ x: q.x, y: q.y, z: q.z, w: q.w }); } catch (e) {}
      try { H.h.rotorSpeed = 0.22; } catch (e) {}
      if (H.leaving && performance.now() - H.leaving > 12000) copHeliDrop();
      else if (!H.leaving && !window.RRNYC_INTERIOR) { const sweep = COPS.seen ? 0 : Math.sin(t / 900) * 9; copHeliFx(H, { x: (COPS.seen ? pos.x : fe.x) + sweep, y: gy, z: (COPS.seen ? pos.z : fe.z) + Math.cos(t / 1300) * (COPS.seen ? 0 : 7) }, copNight()); }
      else copHeliFx(null);
    }
  }
}
requestAnimationFrame(copFrame);
function copTick() {
  const Lw = law(), F = trFleet();
  const pos = N.pos(); const inNY = !!(pos && L.state === 'ready' && G && TR.net && (window.RRNYC_INTERIOR || (L.on && N.distToNyc(pos) < 250)));
  const lv = Lw && inNY && COPS.on ? Lw.level | 0 : 0; const now = performance.now();
  // while an officer, a car or the helicopter can see you, the game counts police as close (so the stars don't fade)
  if (Lw && !Lw._rrPres) { const orig = Lw.presence; Lw.presence = function (r) { let n = 0; try { n = orig.call(this, r); } catch (e) {} if (!n && COPS.lv && COPS.seen) n = 1; return n; }; Lw._rrPres = true; }
  COPS.lv = lv;
  if (!lv) {
    COPS.seen = false; COPS.lvWas = 0; copUI(null);
    if (!COPS.zeroAt) COPS.zeroAt = now;
    const me = pos && G ? toS(pos) : null, far = (x, z) => !me || Math.hypot(x - me.x, z - me.z) > 45;
    for (const c of COPS.cars) if (!c.dead && (!inNY || far(c.x, c.z) || now - COPS.zeroAt > 30000)) { c.dead = true; if (!c.veh || !c.veh.occupied) trDrop(c); }
    for (const p of COPS.foot) { const q = copPedPos(p); if (!p.dead && (!inNY || !q || far(toS(q).x, toS(q).z) || now - COPS.zeroAt > 30000)) copDropPed(p); }
    if (COPS.heli && !COPS.heli.leaving) COPS.heli.leaving = now; if (COPS.heli && !inNY) copHeliDrop();
    COPS.cars = COPS.cars.filter((c) => !c.dead); COPS.foot = COPS.foot.filter((p) => !p.dead);
    COPS.why = !COPS.on ? 'off' : !inNY ? 'not in New York' : ''; COPS.last = null; return;
  }
  COPS.zeroAt = 0; COPS.why = '';
  const inside = !!window.RRNYC_INTERIOR, me = inside && COPS.last ? { x: COPS.last.x, z: COPS.last.z } : toS(pos), P = inside && COPS.last ? toE(COPS.last.x, 0, COPS.last.z) : { x: pos.x, y: pos.y, z: pos.z }, eye = { x: P.x, y: P.y + 1.0, z: P.z }, car = playerCar();
  // who can see you
  let seen = false, by = '';
  if (!inside) {
    for (const p of COPS.foot) { if (p.dead || seen) continue; const q = copPedPos(p); if (!q || !p.ped || p.ped.health <= 0) continue; const d = Math.hypot(q.x - P.x, q.z - P.z); if (d < COPC.SEE && copRay({ x: q.x, y: q.y + 1.6, z: q.z }, eye)) { seen = true; by = 'an officer'; } }
    for (const c of COPS.cars) { if (c.dead || seen || c.deployed) continue; const q = copCarPos(c); if (!q) continue; const d = Math.hypot(q.x - P.x, q.z - P.z); if (d < COPC.SEE_CAR && copRay({ x: q.x, y: q.y + 1.4, z: q.z }, eye)) { seen = true; by = 'a police car'; } }
    const H = COPS.heli; if (!seen && H && !H.leaving && Math.hypot(H.x - P.x, H.z - P.z) < COPC.SEE_HELI && !underCover(P)) { seen = true; by = 'the helicopter'; }
    if (!seen && now - (COPS.raisedAt || 0) < 2500) { seen = true; by = 'a witness'; } // the crime itself was seen
  }
  if (lv > (COPS.lvWas || 0)) { COPS.raisedAt = now; COPS.seenAt = now; } COPS.lvWas = lv;
  COPS.seen = seen; COPS.seenBy = by;
  if (seen) { COPS.seenAt = now; COPS.last = { x: me.x, z: me.z }; }
  if (!inside) COPS.street = { x: me.x, z: me.z };
  else if (!COPS.last) COPS.last = { x: me.x, z: me.z };
  const lose = (COPC.LOSE[lv] || 60) * 1000 * (inside ? (COPC.INSIDE_X || 0.6) : 1), hid = now - COPS.seenAt;
  if (!seen && hid > lose) { COPS.starsLost++; COPS.seenAt = now; try { Lw.setLevel(lv - 1); } catch (e) {} if (lv - 1 <= 0) { copUI(null); try { N.chat('You lost the police.'); } catch (e) {} } return; }
  copUI(seen ? null : (inside ? 'Hiding inside: ' : 'Out of sight: ') + Math.max(0, Math.ceil((lose - hid) / 1000)) + ' s to lose a star');
  // the response: officers on foot, police cars, the helicopter
  COPS.foot = COPS.foot.filter((p) => { if (p.dead) return false; const q = copPedPos(p); if (!q || !p.ped || p.ped.health <= 0) { if (!p.deadAt) p.deadAt = now; if (now - p.deadAt > 20000) copDropPed(p); return now - p.deadAt <= 20000; } const d = Math.hypot(q.x - P.x, q.z - P.z); if (d > 140 && !inside) { copDropPed(p); return false; } copArm(p.ped, lv); return true; });
  COPS.cars = COPS.cars.filter((c) => { if (c.dead) return false; if (!c.veh || c.veh.disposed) return false; if (c.veh.occupied) { if (c.drive === 'road') trRelease(c, 'player'); return false; } const d = Math.hypot(c.x - me.x, c.z - me.z); if (d > 180 || (c.drive === 'phys' && d > 120) || (c.deployed && d > 110)) { trDrop(c); return false; } return true; });
  const aliveFoot = COPS.foot.filter((p) => !p.deadAt).length, driving = COPS.cars.filter((c) => !c.deployed).length;
  if (!inside && aliveFoot < (COPC.FOOT[lv] || 0) && now - (COPS.footAt || 0) > 2500) { COPS.footAt = now; copSpawnFoot(P, lv); }
  if (!inside) copRecruit(me, lv);
  if (driving < (COPC.CARS[lv] || 0) && now - (COPS.carAt || 0) > 3500 && F) { COPS.carAt = now; copSpawnCar(me, lv); }
  // inside a building: the officers search the street around the door
  if (inside && now - (COPS.searchAt || 0) > 4000 && COPS.last) { COPS.searchAt = now; const Pd = window.__RR2 && window.__RR2.peds; for (const p of COPS.foot) { if (p.dead || p.deadAt) continue; const a = Math.random() * 6.28, r = 4 + Math.random() * 10, g = pedE(COPS.last.x + Math.cos(a) * r, COPS.last.z + Math.sin(a) * r); try { Pd.giveOrder(p.ped, { kind: 'goToPoint', moveState: 6, radius: 1, moveStateRadius: 0, seconds: 8, x: g.x, y: -g.z, z: -1000 }); } catch (e) {} } }
  // police cars: pull up near you on foot; follow you (then block or ram) in a car
  for (const c of COPS.cars) {
    if (c.dead || c.deployed) continue;
    const d = Math.hypot(c.x - me.x, c.z - me.z);
    if (!car) {
      if (c.drive === 'road') { c.tgt = me; c.stopFor = d < 45; if (c.stopFor && d < 32 && (c.v < 0.6 || d > (c.dPrev == null ? 1e9 : c.dPrev) + 0.2)) c.halt = true; c.dPrev = d; if (c.halt && c.v < 0.6) copDeploy(c, P, lv); }
      else if (c.drive === 'phys') { const v = c.veh.car.body.linvel ? c.veh.car.body.linvel() : null, sp = v ? Math.hypot(v.x, v.z) : 0; if (d < 22 || sp < 1) copDeploy(c, P, lv); }
    } else {
      c.stopFor = false; c.halt = false; c.cruise = lv >= 4 ? 30 : 25;
      if (c.drive === 'road' && d < (COPC.CHASE_PHYS || 70)) { if (!copPhysics(c, lv >= 4 ? 3 : 5)) copPhysOwn(c); }
      else if (c.drive === 'phys' && !c.own && c.mission !== (lv >= 4 ? 3 : 5)) { try { copAI().carMission(c.veh, { mission: lv >= 4 ? 3 : 5, cruise: 40, style: 2 }); c.mission = lv >= 4 ? 3 : 5; } catch (e) {} }
    }
  }
  // the helicopter (3+ stars), unless San Andreas already sent its own
  let nat = false; try { if (F && F.planes) for (const pl of F.planes) { if (pl && !pl.disposed && pl.modelId === 497 && pl.policeHeli && (!COPS.heli || pl !== COPS.heli.h) && Math.hypot(pl.body.translation().x - P.x, pl.body.translation().z - P.z) < 300) nat = true; } } catch (e) {}
  COPS.nativeHeli = nat;
  if (lv >= COPC.HELI_AT && !nat) { if (COPS.heli && COPS.heli.leaving) COPS.heli.leaving = 0; if (!COPS.heli && now - (COPS.heliAt || 0) > 6000) { COPS.heliAt = now; copHeliSpawn(P); } }
  else if (COPS.heli && !COPS.heli.leaving) COPS.heli.leaving = now;
}
// ---- v9.7 New York crimes: what you do in New York raises the game's own wanted level ----
// San Andreas only notices crimes near its own police and peds, so in New York the stars never came up and the
// police (including the police cars in traffic) just drove around. Now: shooting, hurting or killing people,
// attacking officers and stealing cars in New York raise the stars, and police cars in traffic join the chase.
const CRIME = L.crime = { on: true, n: 0, last: '', lastAt: 0, shotAt: 0, aimT: 0, log: [] };
function crimeInNY() { const pos = N.pos(); return !!(pos && L.state === 'ready' && G && (window.RRNYC_INTERIOR || (L.on && N.distToNyc(pos) < 250))); }
function crimeByPlayer(q) { // q: slop frame. You did it: you were close and had just fired, or you were driving right there
  const pos = N.pos(); if (!pos) return false; const me = toS(pos), d = Math.hypot(me.x - q.x, me.z - q.z), now = performance.now();
  if (d < 60 && now - CRIME.shotAt < 2500) return true;
  if (d < 9 && playerCar()) return true;
  if (d < 2.6) return true; // fists and melee
  return false;
}
function crimeWitness(me) { // who saw it: 'cop', 'ped' or ''
  for (const p of COPS.foot) { if (p.dead || p.deadAt) continue; const q = copPedPos(p); if (q) { const s2 = toS(q); if (Math.hypot(s2.x - me.x, s2.z - me.z) < 70) return 'cop'; } }
  for (const c of COPS.cars) if (!c.dead && Math.hypot(c.x - me.x, c.z - me.z) < 80) return 'cop';
  for (const c of TR.list) if (!c.dead && c.model >= 596 && c.model <= 599 && Math.hypot(c.x - me.x, c.z - me.z) < 80) return 'cop';
  for (const p of PEDS.list) { const q = p.ped && p.ped.actor && p.ped.actor.player && p.ped.actor.player.position; if (q) { const s2 = toS(q); if (Math.hypot(s2.x - me.x, s2.z - me.z) < 45) return 'ped'; } }
  return '';
}
function crime(kind) {
  if (!CRIME.on || !COPS.on || !crimeInNY()) return;
  const Lw = law(); if (!Lw || typeof Lw.setLevel !== 'function') return;
  const pos = N.pos(), me = toS(pos), now = performance.now(), w = crimeWitness(me), lv = Lw.level | 0;
  let to = lv;
  if (kind === 'shot') { if (!w) return; to = Math.max(lv, w === 'cop' ? 2 : 1); }
  else if (kind === 'explosion') to = Math.max(lv, 2);
  else if (kind === 'hurt') to = Math.max(lv, 2);
  else if (kind === 'kill') to = Math.min(4, Math.max(lv + (lv >= 2 ? 1 : 0), 3));
  else if (kind === 'copHurt') to = Math.max(lv, 3);
  else if (kind === 'copKill') to = Math.min(6, Math.max(lv + 1, 4));
  else if (kind === 'jack') { if (w !== 'cop') return; to = Math.max(lv, 1); }
  else if (kind === 'aim') { to = Math.max(lv, 1); }
  else if (kind === 'copCar') { to = Math.max(lv, 1); }
  if (to <= lv) { if (lv > 0) { COPS.seenAt = now; COPS.raisedAt = now; } return; }
  try { Lw.setLevel(Math.min(6, to)); } catch (e) { return; }
  CRIME.n++; CRIME.last = kind; CRIME.lastAt = Date.now(); CRIME.log.push(kind + ' ' + lv + '>' + to); if (CRIME.log.length > 12) CRIME.log.shift();
  COPS.raisedAt = now; COPS.seenAt = now; COPS.last = { x: me.x, z: me.z };
}
L.crimeNow = crime;
function crimeTick() { // officers hurt or killed, a gun pointed at an officer, ramming a police car
  if (!crimeInNY()) { CRIME.aimT = 0; return; }
  const pos = N.pos(); if (!pos) return; const me = toS(pos), now = performance.now();
  for (const p of COPS.foot) {
    const ped = p.ped; if (!ped || p.dead) continue;
    if (p.hp == null) { p.hp = ped.health; continue; }
    if (ped.health < p.hp - 1) { const q = copPedPos(p); const s2 = q ? toS(q) : me; if (Math.hypot(s2.x - me.x, s2.z - me.z) < 70 && (now - CRIME.shotAt < 2500 || playerCar() || Math.hypot(s2.x - me.x, s2.z - me.z) < 3)) crime(ped.health <= 0 ? 'copKill' : 'copHurt'); }
    p.hp = ped.health;
  }
  // pointing a gun at an officer (aiming, close, in front of you) for over a second
  const A = window.__RR_AIM, aiming = !!(A && A.held) || !!window.__RR_ALTAIM;
  let at = false;
  if (aiming && !playerCar()) {
    const cam = window.__RR && window.__RR.render && window.__RR.render.camera; let fx = 0, fz = 0;
    try { if (cam) { const v = new THREE.Vector3(); cam.getWorldDirection(v); fx = v.x; fz = v.z; const l = Math.hypot(fx, fz) || 1; fx /= l; fz /= l; } } catch (e) {}
    for (const p of COPS.foot) { if (p.dead || p.deadAt) continue; const q = copPedPos(p); if (!q) continue; const dx = q.x - pos.x, dz = q.z - pos.z, d = Math.hypot(dx, dz); if (d < 25 && d > 0.5 && (dx * fx + dz * fz) / d > 0.9) at = true; }
  }
  CRIME.aimT = at ? CRIME.aimT + 0.3 : 0; if (CRIME.aimT > 1.2) { CRIME.aimT = 0; crime('aim'); }
  // your car hitting a police car hard
  const pc = playerCar(); if (pc) { try { const b = pc.car.body, v = b.linvel(), sp = Math.hypot(v.x, v.z); const t = b.translation(); for (const c of COPS.cars) { if (c.dead) continue; const q = copCarPos(c); if (q && Math.hypot(q.x - t.x, q.z - t.z) < 4.2 && (sp > 9 || (CRIME.spPrev || 0) - sp > 6)) { crime('copCar'); break; } } CRIME.spPrev = sp; } catch (e) {} }
}
setInterval(() => { try { crimeTick(); } catch (e) { if (!CRIME._e) { CRIME._e = 1; N.say('[city] crimes: ' + e.message); } } }, 300);
// police cars already driving in traffic join the chase once you have stars
function copRecruit(me, lv) {
  const want = (COPC.CARS[lv] || 0) + 2, now = performance.now(); let n = COPS.cars.filter((c) => !c.dead && !c.deployed).length;
  for (const c of TR.list) {
    if (n >= want) break;
    if (c.dead || c.cop || !c.veh || c.veh.disposed || !(c.model >= 596 && c.model <= 599)) continue;
    if (Math.hypot(c.x - me.x, c.z - me.z) > (COPC.RECRUIT_R || 260)) continue;
    c.cop = true; c.drive = 'road'; c.cruise = lv >= 4 ? 26 : 20; c.born = now; c.recruited = true; c.halt = false; c.stopFor = false;
    try { c.veh.siren = true; c.veh.missionCar = true; if (c.veh.car) { c.veh.car.siren = true; c.veh.car.lawEnforcer = true; } c.veh.lawEnforcer = true; } catch (e) {}
    TR.list.splice(TR.list.indexOf(c), 1); COPS.cars.push(c); COPS.recruited = (COPS.recruited || 0) + 1; n++;
  }
}
// when the game's car brain is missing: drive the police car at you with its own physics
function copPhysOwn(c) {
  const R = N.rapier(), body = c.veh && c.veh.car && c.veh.car.body; if (!body) return false;
  try { if (R && R.RigidBodyType) body.setBodyType(R.RigidBodyType.Dynamic, true); } catch (e) {}
  c.drive = 'phys'; c.own = true; c.yawOwn = c.yaw != null ? c.yaw : 0; return true;
}
function copSteer(c, pos, dt) {
  const body = c.veh && c.veh.car && c.veh.car.body; if (!body || !pos) return;
  try {
    const t = body.translation(), v = body.linvel(), dx = pos.x - t.x, dz = pos.z - t.z, d = Math.hypot(dx, dz) || 1;
    const want = Math.atan2(-dx, -dz); let dy = want - c.yawOwn; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
    const sp0 = Math.hypot(v.x, v.z); c.yawOwn += Math.max(-1, Math.min(1, dy)) * Math.min(1, dt * (0.8 + sp0 * 0.06));
    const sp = Math.min(sp0 + 9 * dt, d < 12 ? 14 : 26), fx = -Math.sin(c.yawOwn), fz = -Math.cos(c.yawOwn);
    body.setLinvel({ x: fx * sp, y: v.y, z: fz * sp }, true);
    body.setRotation({ x: 0, y: Math.sin(c.yawOwn / 2), z: 0, w: Math.cos(c.yawOwn / 2) }, true); body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  } catch (e) {}
}
setInterval(() => { try { copTick(); } catch (e) { if (!COPS._e) { COPS._e = 1; N.say('[city] police: ' + e.message); } } }, 300);
L.copsCmd = function (arg) {
  const st = N.store(); arg = String(arg || '').trim().toLowerCase(); const Lw = law();
  if (arg === 'off') { COPS.on = false; st.copsOff = true; N.saveStore(); return 'New York police off (the stars still show, nobody comes).'; }
  if (arg === 'on') { COPS.on = true; st.copsOff = false; N.saveStore(); return 'New York police on.'; }
  const m = /^(?:stars|level|test)\s*([0-6])$/.exec(arg) || /^([0-6])$/.exec(arg);
  if (m && Lw) { try { Lw.setLevel(+m[1]); } catch (e) {} return 'Wanted level set to ' + m[1] + ' (test).'; }
  return 'Police ' + (COPS.on ? 'on' : 'off') + (COPS.why ? ' (' + COPS.why + ')' : '') + ': ' + (Lw ? Lw.level : '?') + ' stars, ' + COPS.foot.filter((p) => !p.dead && !p.deadAt).length + ' officers on foot, '
    + COPS.cars.filter((c) => !c.deployed).length + ' cars chasing, ' + COPS.cars.filter((c) => c.deployed).length + ' stopped, helicopter ' + (COPS.heli ? (COPS.heli.leaving ? 'leaving' : 'overhead') : COPS.nativeHeli ? "(San Andreas' own)" : 'none')
    + (COPS.lv ? ', ' + (COPS.seen ? 'they can see you (' + COPS.seenBy + ')' : 'out of sight') : '') + ', ' + COPS.starsLost + ' stars lost so far' + (copAI() ? '' : ' (game car brain not linked: police cars steer at you themselves)') + ', ' + (COPS.recruited || 0) + ' traffic police joined, crimes seen in New York: ' + CRIME.n + (CRIME.last ? ' (last: ' + CRIME.last + ')' : '') + (COPS.heliErr ? ', helicopter error: ' + COPS.heliErr : '') + '. /nyc cops on|off|stars 0-6';
};
L.perfText = function () {
  return 'Frame rate ~' + Math.round(PERF.fps) + ' fps, crowd and traffic x' + perfScale().toFixed(2) + (DST().auto === false ? ' (auto performance off)' : ' (auto)') + ', drivers within ' + PERF.driverR + ' m, '
    + PEDS.list.length + ' people, ' + TR.list.length + ' cars driving, ' + TR.parked.length + ' parked, ' + (TR.drivers || 0) + ' drivers, city frame ' + (L.ms ? L.ms.toFixed(1) : '?') + ' ms. Lowered ' + PERF.drops + ' times, raised ' + PERF.rises + ' times. /dist auto on|off';
};
// ---- v9.7 New York: real car lights. The lamps the game reports (window.__RR_VLIGHTS, from ultimate-systems.js)
// become spot lights in the city picture, so headlights light and reflect off the streets, walls and glass;
// brake lights light the road red behind the car. A fixed number of lights (no shader rebuilds): 3 spots, 1 red.
const VLN = L.vlights = { spots: [], reds: [], made: false, n: 0, err: '' };
function vlMake() {
  if (VLN.made || !scene || !THREE || !THREE.SpotLight) return VLN.made;
  try {
    const n = Math.max(1, Math.min(4, (CFG.CAR_LIGHTS || 3)));
    for (let i = 0; i < n; i++) {
      const sl = new THREE.SpotLight(0xffe6bf, 0, 60, 0.46, 0.55, 2); sl.name = 'RR_CarLight' + i; sl.visible = true;
      if (i === 0 && N.store().vlShadows !== false) { sl.castShadow = true; sl.shadow.mapSize.set(512, 512); sl.shadow.camera.near = 0.5; sl.shadow.camera.far = 60; sl.shadow.bias = -0.0008; }
      scene.add(sl); scene.add(sl.target); VLN.spots.push(sl);
    }
    const rd = new THREE.PointLight(0xff2010, 0, 9, 2); rd.name = 'RR_BrakeLight'; scene.add(rd); VLN.reds.push(rd);
    VLN.made = true;
  } catch (e) { VLN.err = e.message; VLN.made = true; }
  return VLN.made;
}
const vlA = { v: null, d: null };
function vlFrame() {
  requestAnimationFrame(vlFrame);
  if (!L.on || !scene || !Ginv) { for (const s of VLN.spots) s.intensity = 0; for (const r of VLN.reds) r.intensity = 0; return; }
  if (!vlMake() || !VLN.spots.length) return;
  if (!vlA.v) { vlA.v = new THREE.Vector3(); vlA.d = new THREE.Vector3(); }
  const list = window.__RR_VLIGHTS || [], nk = copNight(); let k = 0, red = 0;
  for (const l of list) {
    if (k < VLN.spots.length && l.I > 0) {
      const sl = VLN.spots[k++], p = vlA.v.set(l.x, l.y, l.z).applyMatrix4(Ginv), d = vlA.d.set(l.dx, l.dy, l.dz).transformDirection(Ginv);
      sl.position.copy(p); sl.target.position.set(p.x + d.x * 20, p.y + d.y * 20, p.z + d.z * 20); sl.target.updateMatrixWorld();
      sl.color.setHex(l.color); sl.intensity = (CFG.CAR_LIGHT_CD || 160) * l.I * (0.25 + 0.75 * nk);
    }
    if (l.brake && red < VLN.reds.length) { const r = VLN.reds[red++], p = vlA.v.set(l.rx, l.y - 0.1, l.rz).applyMatrix4(Ginv); r.position.copy(p); r.intensity = 6 * (0.4 + 0.6 * nk); }
  }
  for (; k < VLN.spots.length; k++) VLN.spots[k].intensity = 0;
  for (; red < VLN.reds.length; red++) VLN.reds[red].intensity = 0;
  VLN.n = list.length;
}
requestAnimationFrame(vlFrame);
N.say('[city] slop layer loaded');
