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
const L = N.LAYER = { state: 'idle', on: false, why: '', pct: 0, fps: 0, frames: 0, ms: 0, quality: null, version: '8.1.1', drawn: 0, total: 0, freedMB: 0 };
const BASE = new URL('./slop/', import.meta.url).href;
const say = (m) => { L.why = m; N.say('[city] ' + m); };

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
  return { near: Q.near, far, flat, view: Math.min(CFG.VIEW_DISTANCE || 16000, Math.max(far, flat) + 600) };
}

// ---------------------------------------------------------------- WebGPU side
let THREE = null, TSL = null, R = null, scene = null, cam = null, pipe = null, grade = null, light = null;
let world = null; // { blocks, details, boroughs, updateSceneCulling, clip, scenePass }
let canvas = null, building = null, lastPreset = '', presetT = 0, elapsed = 0, lastT = 0;

async function hasWebGPU() {
  if (!navigator.gpu) return 'this browser has no WebGPU';
  try { const a = await navigator.gpu.requestAdapter(); return a ? '' : 'no WebGPU graphics adapter'; } catch (e) { return 'WebGPU error: ' + e.message; }
}
const yieldNow = () => new Promise((r) => setTimeout(r, 0));
// let the game draw a few frames between the heavy steps so it never looks frozen
const breathe = () => new Promise((r) => { let n = 0; const f = () => (++n >= 2 ? setTimeout(r, 0) : requestAnimationFrame(f)); requestAnimationFrame(f); });

async function build() {
  if (building) return building;
  building = (async () => {
    L.state = 'checking'; L.pct = 0;
    const no = await hasWebGPU();
    if (no) { L.state = 'unsupported'; say(no + '. New York needs WebGPU'); N.chat('New York needs WebGPU, and ' + no + '. Use Chrome or Edge (or ChromeOS) with graphics acceleration on.'); return false; }
    L.state = 'loading'; const t0 = performance.now();
    const step = (m, pct) => { L.step = m; L.pct = pct; N.say('[city] ' + m + ' ' + Math.round(performance.now() - t0) + 'ms'); };
    N.chat('Loading New York...');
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
    const details = buildStreetDetails(scene, all); step('street details', 75); await breathe();
    // the road paint follows slop's drivable road network (built here without any traffic)
    let network = buildRoadNetwork(cityGrid.sidewalks, [...cityGrid.footprints, ...details.footprints, ...all.filter((c) => !c.obb && (c.minY ?? 0) < 3.5)], details.signalIntersections);
    step('road network', 84); await breathe();
    buildRoadPaint(scene, network, cityGrid.roadPaint); network = null; all = null; step('road paint', 86); await breathe();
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
    const finalNode = TSL.vec4(grade.outputNode.rgb, sp.getTextureNode('output').a);
    pipe = new THREE.RenderPipeline(R, finalNode);
    world = { blocks, details, boroughs, updateSceneCulling, clip, scenePass: sp };
    await warmShaders(sp); step('shaders', 96); await breathe();
    setupStreaming(); step('streaming', 100);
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
function gameHour() { try { const c = N.sim().clock; if (c && Number.isFinite(c.hours)) return c.hours + (c.minutes || 0) / 60; } catch (e) {} return null; }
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
  const sw = Math.max(64, Math.round(w * Q.scale)), sh = Math.max(64, Math.round(h * Q.scale));
  if (canvas.width !== sw || canvas.height !== sh) R.setSize(sw, sh, false);
  // camera: same lens (field of view), same pose, in the city's frame; it sees no further than the load radius
  cam.fov = ec.fov; cam.aspect = ec.aspect || sw / sh; cam.zoom = ec.zoom || 1;
  cam.near = Math.max(0.1, ec.near || 0.3); cam.far = Math.max(ec.far || 0, lim.view);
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
const FS = `
uniform sampler2D map; uniform vec4 vp; uniform float on; uniform float lin;
#include <logdepthbuf_pars_fragment>
void main() {
#include <logdepthbuf_fragment>
  if (on < 0.5) discard;
  vec4 t = texture2D(map, (gl_FragCoord.xy - vp.xy) / vp.zw);
  if (t.a < 0.5) discard; // no New York here: San Andreas' sky shows through
  vec3 c = t.rgb;
  if (lin > 0.5) c = pow(c, vec3(2.2));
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
#include <logdepthbuf_vertex>
}`;

function makeGL() {
  const T = N.T(); if (!T) return null;
  const tex = new T.CanvasTexture(canvas); tex.generateMipmaps = false; tex.minFilter = T.LinearFilter; tex.magFilter = T.LinearFilter;
  if ('colorSpace' in tex) tex.colorSpace = T.NoColorSpace || '';
  const vp = new T.Vector4(), main = () => N.camera();
  const prep = (m, sky) => {
    m.onBeforeRender = function (renderer, sc, camera) {
      const ok = L.on && camera === main() && (!sky || L.skyOn);
      m.uniforms.on.value = ok ? 1 : 0;
      if (ok) {
        renderer.getCurrentViewport(vp); m.uniforms.vp.value.copy(vp);
        const rt = renderer.getRenderTarget(); m.uniforms.lin.value = rt && rt.texture && rt.texture.type !== T.UnsignedByteType ? 1 : 0;
        if (sky) { m.uniforms.farD.value = (camera.far || 3000) * 0.995; m.uniforms.invProj.value.copy(camera.projectionMatrixInverse); }
      }
      m.uniformsNeedUpdate = true;
    };
    return m;
  };
  const mat = prep(new T.ShaderMaterial({ uniforms: { map: { value: tex }, vp: { value: new T.Vector4(0, 0, 1, 1) }, on: { value: 0 }, lin: { value: 0 } }, vertexShader: VS, fragmentShader: FS, fog: false, toneMapped: false, side: T.DoubleSide }));
  mat.name = 'RR_NYC_CITY'; mat.userData.rrCity = true;
  const skyMat = prep(new T.ShaderMaterial({ uniforms: { map: { value: tex }, vp: { value: new T.Vector4(0, 0, 1, 1) }, on: { value: 0 }, lin: { value: 0 }, farD: { value: 2000 }, invProj: { value: new T.Matrix4() } }, vertexShader: SKY_VS, fragmentShader: FS, fog: false, toneMapped: false, depthWrite: false, depthTest: true, depthFunc: T.LessEqualDepth }), true);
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
      renderCity(camera, sz.x, sz.y); tex.needsUpdate = true; L.drawnFrames = (L.drawnFrames || 0) + 1;
    } catch (e) {
      const t = Date.now(); if (t - lastErr > 10000) { lastErr = t; N.say('[city] frame: ' + (e && e.message)); try { console.warn('[NYC] city frame failed:', e); } catch (x) {} }
      L.errors = (L.errors || 0) + 1; if (L.errors > 30) { L.state = 'failed'; L.wantBuild = false; say('too many drawing errors: ' + (e && e.message)); setLayer(false); }
    }
  };
  trigger.onBeforeRender = function (renderer, sc, camera) { if (camera === main()) frameNow(renderer, camera, 'trigger'); };
  for (const m of [mat, skyMat]) {
    const ob = m.onBeforeRender;
    m.onBeforeRender = function (renderer, sc, camera) { if (camera === main()) frameNow(renderer, camera, m === mat ? 'city mesh' : 'sky'); return ob.apply(this, arguments); };
  }
  (function fallback() {
    requestAnimationFrame(fallback);
    if (!L.on || doneFid >= fid - 1) return;
    const c = main(); if (!c) return;
    c.updateMatrixWorld(); frameNow(null, c, 'timer');
  })();
  return { T, tex, mat, sky, trigger };
}

// every mesh of the game's invisible copy of New York shows the city picture (there is no classic look any more)
function useCityMats() {
  const m = N.mats; if (!m || !N.root || !GL) return;
  if (!m._classic) m._classic = { facade: m.facade, plain: m.plain, water: m.water };
  const C = m._classic, from = new Set([C.facade, C.plain, C.water]);
  N.root.traverse((o) => { if (o.isMesh && o.material && from.has(o.material)) o.material = GL.mat; });
  m.facade = GL.mat; m.plain = GL.mat; m.water = GL.mat;
}
function setLayer(on) {
  if (on && !GL) GL = makeGL();
  if (N.root) N.root.visible = !!(on && GL);
  if (on === L.on || !GL) return;
  L.on = on; L._root = N.root;
  if (on) useCityMats();
  const sc = N.scene();
  if (on && sc) { sc.add(GL.trigger); sc.add(GL.sky); }
  if (!on) { if (GL.trigger.parent) GL.trigger.parent.remove(GL.trigger); if (GL.sky.parent) GL.sky.parent.remove(GL.sky); }
  N.say('[city] ' + (on ? 'New York shown' : 'New York hidden'));
}
L.set = setLayer;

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
  const near = d < (CFG.SHOW_WITHIN || 3500);
  L.skyOn = d < (CFG.SKY_WITHIN || 400);
  if (near !== L.on) setLayer(near);
  N.root.visible = L.on;
  const sc = N.scene();
  if (L.on && sc && GL) { if (GL.trigger.parent !== sc) sc.add(GL.trigger); if (GL.sky.parent !== sc) sc.add(GL.sky); if (L._root !== N.root) { L._root = N.root; useCityMats(); } else if (N.mats && N.mats.facade !== GL.mat) useCityMats(); }
}
setInterval(() => { try { tick(); } catch (e) { if (!L._te) { L._te = 1; N.say('[city] tick: ' + e.message); } } }, 500);

L.status = function () {
  const s = { idle: 'not loaded yet', checking: 'checking WebGPU', loading: 'loading ' + (L.pct || 0) + '% (' + (L.step || '...') + ')', ready: L.on ? 'shown' : 'loaded', unsupported: 'unavailable: ' + L.why, failed: 'failed: ' + L.why }[L.state] || L.state;
  return 'New York: ' + s + (L.state === 'ready' ? ', quality ' + L.quality + (L.ms ? ', ' + L.ms.toFixed(1) + ' ms a frame' : '') + ', ' + L.drawn + ' of ' + L.total + ' pieces in range, ' + (L.drawnFrames || 0) + ' frames drawn' + (L.via ? ' (via ' + L.via + ')' : '') + ', picture ' + (L.picture || 'not checked yet') + (L.errors ? ', ' + L.errors + ' drawing errors' : '') + ', ' + L.freedMB + ' of ' + L.cityMB + ' MB released' : '');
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
N.say('[city] slop layer loaded');
