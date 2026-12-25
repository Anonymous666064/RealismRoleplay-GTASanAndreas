/* Realism Roleplay: New York City drawn by slop-newyork (v8.0).
 *
 * The real New York of mrdoob/slop-newyork (MIT, (c) 2026 Mr.doob; data: NYC Open Data, MTA,
 * (c) OpenStreetMap contributors, ODbL; see THIRD-PARTY-NOTICES.txt) runs here on its own WebGPU
 * renderer, with its buildings, streets, road paint, trees, street furniture, landmarks, boroughs,
 * lighting and sky, and its own traffic (cars, taxis, buses) and pedestrians. CJ, the game's physics,
 * vehicles, HUD and every Realism Roleplay system stay exactly as they are.
 *
 * How the two meet: every frame the city is rendered from the game camera's exact position into a
 * hidden canvas. The game then draws that picture onto its own (invisible) copy of New York, the
 * v7.8 streets and buildings that the game already uses for collision. Because that copy is part of
 * the game's own 3D scene, CJ, cars and San Andreas sort in front of / behind the city correctly.
 *
 * Needs a browser with WebGPU (Chrome or Edge on Windows, Mac, ChromeOS; recent Safari). Without it,
 * or with /nyc look classic, the v7.8 city is drawn instead.
 */
const N = await new Promise((ok) => { const w = () => (window.RRNYC ? ok(window.RRNYC) : setTimeout(w, 200)); w(); });
const CFG = (N.cfg && N.cfg.SLOP) || {};
const L = N.LAYER = { state: 'idle', on: false, why: '', fps: 0, frames: 0, ms: 0, quality: null, version: '8.0' };
const BASE = new URL('./slop/', import.meta.url).href;
const say = (m) => { L.why = m; N.say('[city] ' + m); };

// ---------------------------------------------------------------- settings
const PRESETS = {
  low:    { scale: 0.5,  shadows: false, maxFps: 60 },
  medium: { scale: 0.7,  shadows: true,  maxFps: 60 },
  high:   { scale: 1.0,  shadows: true,  maxFps: 60 }
};
function qualityName() {
  const st = N.store && N.store();
  let q = (st && st.slopQuality) || CFG.QUALITY || 'auto';
  if (q === 'auto') {
    const mem = navigator.deviceMemory || 8, cros = /CrOS/.test(navigator.userAgent), mob = /Android|iPhone|iPad/.test(navigator.userAgent);
    q = (mem <= 4 || cros || mob) ? 'low' : 'medium';
  }
  return PRESETS[q] ? q : 'low';
}
function wanted() { const st = N.store && N.store(); return CFG.ENABLED !== false && !(st && st.look === 'classic'); }
L.wanted = wanted;

// ---------------------------------------------------------------- WebGPU side
let THREE = null, TSL = null, R = null, scene = null, cam = null, pipe = null, grade = null, light = null;
let world = null; // { traffic, highway, blocks, details, boroughs, dynamicRoots, culling }
let canvas = null, building = null, lastPreset = '', presetT = 0, elapsed = 0, lastT = 0;
const ent = { position: { x: 0, y: 0, z: 0 }, heading: 0, speed: 0, vx: 0, vz: 0 };
let prevS = null;

async function hasWebGPU() {
  if (!navigator.gpu) return 'this browser has no WebGPU';
  try { const a = await navigator.gpu.requestAdapter(); return a ? '' : 'no WebGPU graphics adapter'; } catch (e) { return 'WebGPU error: ' + e.message; }
}
const yieldNow = () => new Promise((r) => setTimeout(r, 0));

async function build() {
  if (building) return building;
  building = (async () => {
    L.state = 'checking';
    const no = await hasWebGPU();
    if (no) { L.state = 'unsupported'; say(no + ', using the classic city'); return false; }
    L.state = 'loading'; const t0 = performance.now(); const step = (m) => { L.step = m; N.say('[city] ' + m + ' ' + Math.round(performance.now() - t0) + 'ms'); };
    N.chat('Building the real New York (first time takes a while)...');
    THREE = await import(BASE + 'three/build/three.webgpu.js');
    TSL = await import(BASE + 'three/build/three.tsl.js');
    const [{ ClusteredLighting }, { LightingSystem }, { buildCityGrid }, { buildBoroughs }, { buildLandmarks }, { buildCityBlocks },
      { buildStreetDetails }, { createTrafficSystem, createHighwayTraffic }, { buildRoadPaint }, { ThirdPersonControllerManager },
      { setupSceneCulling, updateSceneCulling }, { createPostProcessing }] = await Promise.all([
      import(BASE + 'three/examples/jsm/lighting/ClusteredLighting.js'), import(BASE + 'js/lighting.js'), import(BASE + 'js/city-grid.js'),
      import(BASE + 'js/boroughs.js'), import(BASE + 'js/landmarks.js'), import(BASE + 'js/buildings.js'), import(BASE + 'js/street-details.js'),
      import(BASE + 'js/traffic.js'), import(BASE + 'js/road-paint.js'), import(BASE + 'js/controllers.js'), import(BASE + 'js/scene-culling.js'),
      import(BASE + 'js/post-processing.js')]);
    step('code + data');
    const Q = PRESETS[L.quality = qualityName()];
    canvas = document.createElement('canvas'); canvas.width = 640; canvas.height = 360;
    R = new THREE.WebGPURenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', reversedDepthBuffer: true });
    R.setPixelRatio(1); R.setSize(640, 360, false);
    R.shadowMap.enabled = !!Q.shadows;
    R.lighting = new ClusteredLighting(256, 32, 28, 48);
    await R.init();
    if (!R.backend.isWebGPUBackend) { try { R.dispose(); } catch (e) {} L.state = 'unsupported'; say('WebGPU did not start, using the classic city'); return false; }
    try { R.onDeviceLost = (info) => { L.state = 'failed'; say('graphics device lost: ' + (info && info.message)); setLayer(false); }; } catch (e) {}
    scene = new THREE.Scene();
    light = new LightingSystem(scene, R); step('renderer + lighting'); await yieldNow();
    const cityGrid = buildCityGrid(scene); step('streets'); await yieldNow();
    const boroughs = buildBoroughs(scene, { sidewalks: cityGrid.sidewalks }); step('boroughs'); await yieldNow();
    const { colliders: lc } = buildLandmarks(scene); step('landmarks'); await yieldNow();
    const blocks = buildCityBlocks(scene, lc); step('buildings'); await yieldNow();
    const all = [...lc, ...blocks.colliders, ...boroughs.colliders, ...(cityGrid.colliders || [])];
    const details = buildStreetDetails(scene, all); step('street details'); await yieldNow();
    const traffic = createTrafficSystem(scene, cityGrid.sidewalks, [...cityGrid.footprints, ...details.footprints, ...all.filter((c) => !c.obb && (c.minY ?? 0) < 3.5)], details.signalIntersections);
    const highway = createHighwayTraffic(scene, cityGrid.highwayLanes); step('traffic + people'); await yieldNow();
    buildRoadPaint(scene, traffic.network, cityGrid.roadPaint); step('road paint'); await yieldNow();
    // slop's own player controls are not used (CJ is the player); only its ground and collision helpers are
    ThirdPersonControllerManager.prototype.bindKeyboard = function () { this._pressedCodes = new Set(); this._keyboardKeys = {}; this._touchKeys = {}; this._gamepadKeys = {}; };
    const cm = new ThirdPersonControllerManager(scene, all);
    Object.values(cm.entities).forEach((e) => { if (e.mesh) { e.mesh.visible = false; if (e.mesh.parent) e.mesh.parent.remove(e.mesh); } });
    if (cm.entities.cyclist && cm.entities.cyclist.helmet && cm.entities.cyclist.helmet.parent) cm.entities.cyclist.helmet.parent.remove(cm.entities.cyclist.helmet);
    traffic.setWorld({ ground: (x, z) => cm.getGroundHeight(x, z, 'person'), colliders: (x, z, r) => cm.nearColliders(x, z, r), contact: (c, x, y, z, r, o) => cm.sphereContact(c, x, y, z, r, o) });
    // everything north of New York's anchor would sit inside Los Santos: clip it away
    let clip = null;
    if (CFG.CLIP_NORTH !== false && THREE.ClippingGroup) {
      const cz = CFG.CLIP_Z == null ? -7150 : CFG.CLIP_Z;
      clip = new THREE.ClippingGroup(); clip.name = 'RR_NYC_CLIP';
      clip.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, 0, 1), -cz)];
      for (const c of [...scene.children]) if (!c.isLight && c !== light.sky) clip.add(c);
      scene.add(clip);
    }
    const roots = ['ManhattanCityGrid', 'ManhattanCityBlocks', 'ManhattanStreetDetails', 'ManhattanLandmarks', 'Boroughs', 'RoadMarkings'].map((n) => scene.getObjectByName(n)).filter(Boolean);
    setupSceneCulling(scene, roots, light.sunLight.shadow);
    const dynamicRoots = [traffic.group, highway.group, scene.getObjectByName('StoreClusteredLights'), scene.getObjectByName('StreetClusteredLights')].filter(Boolean);
    scene.updateMatrixWorld(true); scene.matrixWorldAutoUpdate = false;
    step('visibility');
    cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.3, 20000); cam.matrixAutoUpdate = false;
    const sp = TSL.pass(scene, cam);
    grade = createPostProcessing(R, sp.getTextureNode('output'), TSL.vec4(0, 0, 0, 0), TSL.float(1));
    pipe = new THREE.RenderPipeline(R, grade.outputNode);
    world = { traffic, highway, blocks, details, boroughs, dynamicRoots, updateSceneCulling, clip, scenePass: sp };
    try { R.setRenderTarget(sp.renderTarget); await R.compileAsync(scene, cam); } catch (e) { N.say('[city] compile: ' + e.message); } finally { try { R.setRenderTarget(null); } catch (e) {} }
    step('shaders');
    L.state = 'ready'; L.builtMs = Math.round(performance.now() - t0);
    N.chat('The real New York is ready (' + Math.round(L.builtMs / 1000) + ' s).');
    return true;
  })().catch((e) => { L.state = 'failed'; say('could not build: ' + (e && e.message || e)); building = null; L.failedAt = Date.now(); N.chat('The real New York could not load (' + L.why + '). Showing the classic city. Type /nyc look for details.'); return false; });
  return building;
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
  const Q = PRESETS[L.quality] || PRESETS.low;
  const sw = Math.max(64, Math.round(w * Q.scale)), sh = Math.max(64, Math.round(h * Q.scale));
  if (canvas.width !== sw || canvas.height !== sh) R.setSize(sw, sh, false);
  // camera: same lens, same pose, in the city's frame
  cam.fov = ec.fov; cam.aspect = ec.aspect || sw / sh; cam.zoom = ec.zoom || 1;
  cam.near = Math.max(0.1, ec.near || 0.3); cam.far = Math.max(ec.far || 0, CFG.VIEW_DISTANCE || 16000);
  if (ec.filmOffset) cam.filmOffset = ec.filmOffset;
  cam.updateProjectionMatrix();
  M.multiplyMatrices(Ginv, ec.matrixWorld); cam.matrix.copy(M); cam.matrix.decompose(cam.position, cam.quaternion, cam.scale); cam.updateMatrixWorld(true);
  // the player for slop's traffic and pedestrians: CJ (or CJ's car), in the city's frame
  const pos = N.pos();
  if (pos) {
    const s = N.e2s(pos.x, pos.z), mode = pos.car ? 'car' : 'person';
    ent.position.x = s.x; ent.position.z = s.z; ent.position.y = Math.max(0, pos.y - N.X.ground - (pos.car ? 0.5 : 1.0));
    if (prevS) {
      const vx = (s.x - prevS.x) / dt, vz = (s.z - prevS.z) / dt, sp = Math.hypot(vx, vz);
      if (sp < 80) { ent.speed = ent.speed * 0.6 + sp * 0.4; if (sp > 0.4) ent.heading = Math.atan2(vx, vz); }
    }
    prevS = s; ent.vx = 0; ent.vz = 0;
    world.traffic.update(dt, elapsed, cam.position, ent, mode, cam);
    world.highway.update(dt, cam, ent, mode);
  }
  if (world.details.signalClock) world.details.signalClock.value = elapsed;
  if (world.boroughs.update) world.boroughs.update(elapsed);
  world.blocks.update(cam.position.x, cam.position.z);
  if (world.blocks.updateLights) world.blocks.updateLights(cam);
  if (world.details.update) world.details.update(cam);
  if (now - presetT > 2) { presetT = now; syncTime(now, !lastPreset); }
  light.update(cam.position); grade.update();
  world.updateSceneCulling(cam.position);
  for (const r of world.dynamicRoots) r.updateMatrixWorld();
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
  vec3 c = texture2D(map, (gl_FragCoord.xy - vp.xy) / vp.zw).rgb;
  if (lin > 0.5) c = pow(c, vec3(2.2));
  gl_FragColor = vec4(c, 1.0);
}`;
const SKY_VS = `
uniform float farD;
#include <common>
#include <logdepthbuf_pars_vertex>
void main() {
  vec4 v = projectionMatrixInverse * vec4(position.xy, 0.0, 1.0); v.xyz /= v.w;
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
        if (sky) m.uniforms.farD.value = (camera.far || 3000) * 0.995;
      }
      m.uniformsNeedUpdate = true;
    };
    return m;
  };
  const mat = prep(new T.ShaderMaterial({ uniforms: { map: { value: tex }, vp: { value: new T.Vector4(0, 0, 1, 1) }, on: { value: 0 }, lin: { value: 0 } }, vertexShader: VS, fragmentShader: FS, fog: false, toneMapped: false, side: T.DoubleSide }));
  mat.name = 'RR_NYC_CITY'; mat.userData.rrCity = true;
  const skyMat = prep(new T.ShaderMaterial({ uniforms: { map: { value: tex }, vp: { value: new T.Vector4(0, 0, 1, 1) }, on: { value: 0 }, lin: { value: 0 }, farD: { value: 2000 } }, vertexShader: SKY_VS, fragmentShader: FS, fog: false, toneMapped: false, depthWrite: false, depthTest: true, depthFunc: T.LessEqualDepth }), true);
  const sky = new T.Mesh(new T.PlaneGeometry(2, 2), skyMat); sky.name = 'RR_NYC_SKY'; sky.frustumCulled = false; sky.renderOrder = 1e9; sky.matrixAutoUpdate = false;
  // drawn first every frame with the game camera: renders the city for this frame
  const tg = new T.BufferGeometry(); tg.setAttribute('position', new T.BufferAttribute(new Float32Array(9), 3));
  const trigger = new T.Mesh(tg, new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false }));
  trigger.name = 'RR_NYC_CITY_TRIGGER'; trigger.frustumCulled = false; trigger.renderOrder = -1e9; trigger.matrixAutoUpdate = false;
  trigger.onBeforeRender = function (renderer, sc, camera) {
    if (!L.on || doneFid === fid || camera !== main()) return;
    doneFid = fid;
    try {
      const sz = renderer.getDrawingBufferSize(new T.Vector2());
      renderCity(camera, sz.x, sz.y); tex.needsUpdate = true;
    } catch (e) {
      const t = Date.now(); if (t - lastErr > 10000) { lastErr = t; N.say('[city] frame: ' + (e && e.message)); }
      L.errors = (L.errors || 0) + 1; if (L.errors > 30) { L.state = 'failed'; say('too many drawing errors: ' + (e && e.message)); setLayer(false); }
    }
  };
  return { T, tex, mat, sky, trigger };
}

// switch the game's copy of New York between the real city picture and the classic v7.8 look
function swapMats(on) {
  const m = N.mats; if (!m || !N.root || !GL) return;
  if (!m._classic) m._classic = { facade: m.facade, plain: m.plain, water: m.water };
  const C = m._classic, to = on ? { facade: GL.mat, plain: GL.mat, water: GL.mat } : C;
  const map = new Map([[C.facade, to.facade], [C.plain, to.plain], [C.water, to.water], [GL.mat, null]]);
  N.root.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    if (on && map.has(o.material) && map.get(o.material)) { if (!o.userData.rrClassicMat) o.userData.rrClassicMat = o.material; o.material = GL.mat; }
    else if (!on && o.material === GL.mat) { o.material = o.userData.rrClassicMat || C.plain; }
  });
  m.facade = to.facade; m.plain = to.plain; m.water = to.water;
}
function setLayer(on) {
  if (on === L.on) return;
  if (on && !GL) GL = makeGL();
  if (!GL) return;
  L.on = on; L._root = N.root; swapMats(on);
  const sc = N.scene();
  if (on && sc) { sc.add(GL.trigger); sc.add(GL.sky); }
  if (!on) { if (GL.trigger.parent) GL.trigger.parent.remove(GL.trigger); if (GL.sky.parent) GL.sky.parent.remove(GL.sky); }
  N.say('[city] ' + (on ? 'real New York on' : 'classic New York'));
}
L.set = setLayer;
// chunks streamed in after the switch use N.mats, which already point at the city material

// ---------------------------------------------------------------- driver
function tick() {
  if (!N.ready || !N.root) { if (L.on) setLayer(false); return; }
  const st = N.store && N.store(); if (st && st.enabled === false) { if (L.on) setLayer(false); return; }
  const pos = N.pos(); if (!pos) return;
  const d = N.distToNyc(pos);
  if (!wanted()) { if (L.on) setLayer(false); return; }
  if (L.state === 'idle' || (L.state === 'failed' && L.retry)) { L.retry = false; if (d < (CFG.BUILD_WITHIN || N.cfg.LOAD_WITHIN || 4500)) build(); return; }
  if (L.state !== 'ready') return;
  const near = d < (CFG.SHOW_WITHIN || 3500);
  L.skyOn = d < (CFG.SKY_WITHIN || 400);
  if (near !== L.on) setLayer(near);
  const sc = N.scene();
  if (L.on && sc && GL) { if (GL.trigger.parent !== sc) sc.add(GL.trigger); if (GL.sky.parent !== sc) sc.add(GL.sky); if (L._root !== N.root) { L._root = N.root; swapMats(true); } }
  // the classic city's own cars, people and helicopters are replaced by slop's while the real city is shown
  L.lifeOff = L.on;
}
setInterval(() => { try { tick(); } catch (e) { if (!L._te) { L._te = 1; N.say('[city] tick: ' + e.message); } } }, 500);

L.status = function () {
  const s = { idle: 'not started yet', checking: 'checking WebGPU', loading: 'building (' + (L.step || '...') + ')', ready: L.on ? 'on' : 'ready (shown within 3.5 km of New York)', unsupported: 'off: ' + L.why, failed: 'failed: ' + L.why }[L.state] || L.state;
  return 'Real New York (slop-newyork): ' + s + (L.state === 'ready' ? ', quality ' + L.quality + ', ' + (L.ms ? L.ms.toFixed(1) + ' ms a frame' : '') : '') + (wanted() ? '' : ' [you chose the classic look]');
};
L.retryNow = function () { if (L.state === 'failed') { L.retry = true; building = null; } };
L.setQuality = function (q) { if (q !== 'auto' && !PRESETS[q]) return false; const st = N.store(); st.slopQuality = q; N.saveStore(); L.quality = qualityName(); if (R) R.shadowMap.enabled = !!PRESETS[L.quality].shadows; return true; };
L.setTime = function (t) { const st = N.store(); st.slopTime = t; N.saveStore(); lastPreset = ''; presetT = 0; };
L.debug = { get renderer() { return R; }, get scene() { return scene; }, get camera() { return cam; }, get world() { return world; }, ent };
N.say('[city] slop layer loaded');
