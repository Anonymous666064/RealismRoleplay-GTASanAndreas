/* Realism Roleplay v8.2: spawn globe on the title screen.
 * - The title screen's artwork (cover, portraits, map, mask, logo, street picture) is gone: plain black.
 *   The Play / Options buttons and every menu stay as they are.
 * - A 3D globe drawn with three-geojson (github.com/gkjohnson/three-geojson, MIT) shows the world's
 *   coastlines and borders, with two places to start: New York and California (San Andreas).
 * - New Game menu: "Select Spawn Location" sits right above New Game. It opens the globe full screen on
 *   black; pick a place, press Confirm, then New Game. The new game starts there.
 * - Loading a saved game is never moved: the choice only applies to a new game.
 */
const STORE = 'rrSpawnChoice', PEND = 'rrSpawnPending';
const PLACES = [
  { id: 'new-york', world: 'new-york', name: 'New York', sub: 'New York City, NY', lat: 40.7128, lon: -74.006 },
  { id: 'california', world: 'san-andreas', name: 'California', sub: 'San Andreas, CA', lat: 34.0522, lon: -118.2437 },
];
window.__RR_GLOBE_MENU = true;

const G = window.__RR_GLOBE = { state: 'starting', why: '', choice: null, open: openPicker, close: closePicker };
function choice() { let id = null; try { id = localStorage.getItem(STORE); } catch (e) {} return PLACES.find((p) => p.id === id) || PLACES[0]; }
function setChoice(p) { try { localStorage.setItem(STORE, p.id); } catch (e) {} G.choice = p; updateButton(); updateLabels(); aimAt(p); }
function setPending() { const p = choice(); try { localStorage.setItem(PEND, JSON.stringify({ world: p.world, place: p.id, t: Date.now() })); } catch (e) {} }
function clearPending() { try { localStorage.removeItem(PEND); } catch (e) {} }
G.choice = choice();

// ---------------------------------------------------------------- the black title screen
const css = document.createElement('style');
css.id = 'rr-globe-css';
css.textContent = `
#game-menu[data-title], #game-menu[data-mobile-title] { background: #000 !important;
  --cover: none !important; --portrait: none !important; --bgmap: none !important; --mainmask: none !important; --smalllogo: none !important; }
#game-menu[data-title]:before, #game-menu[data-title]:after, #game-menu[data-mobile-title]:before, #game-menu[data-mobile-title]:after { background: none !important; }
#game-menu[data-mobile-title] h1 { background: none !important; }
#rr-globe { position: absolute; z-index: 2; pointer-events: auto; touch-action: none; cursor: grab; }
#rr-globe.rr-drag { cursor: grabbing; }
#rr-globe canvas { width: 100% !important; height: 100% !important; display: block; outline: none; }
.rr-gpin { position: absolute; transform: translate(-50%, -125%); pointer-events: auto; cursor: pointer; white-space: nowrap;
  background: #000c; color: #fff; border: 1px solid #ffffff55; border-radius: 6px; padding: 4px 10px;
  font: 700 14px/1.2 system-ui, sans-serif; text-align: left; transition: opacity .2s; }
.rr-gpin small { display: block; font-weight: 500; font-size: 11px; color: #bbb; }
.rr-gpin.rr-on { border-color: #95d3a3; color: #95d3a3; box-shadow: 0 0 12px #95d3a355; }
#rr-picker { position: fixed; inset: 0; z-index: 2147483000; background: #000; display: none; }
#rr-picker.rr-show { display: block; }
#rr-picker .rr-ptitle { position: absolute; top: max(16px, env(safe-area-inset-top)); left: 0; right: 0; text-align: center; color: #fff;
  font: 800 clamp(20px, 3.2vw, 40px)/1.1 Impact, 'Arial Narrow', sans-serif; letter-spacing: .02em; pointer-events: none; z-index: 3; }
#rr-picker .rr-pbar { position: absolute; left: 0; right: 0; bottom: max(18px, env(safe-area-inset-bottom)); display: flex; gap: 12px;
  justify-content: center; flex-wrap: wrap; z-index: 3; }
#rr-picker .rr-pbar button { min-height: 48px; padding: 0 22px; border-radius: 8px; border: 1px solid #ffffff44; background: #111; color: #fff;
  font: 700 16px system-ui, sans-serif; cursor: pointer; }
#rr-picker .rr-pbar button.rr-on { border-color: #95d3a3; color: #95d3a3; }
#rr-picker .rr-pbar button.rr-ok { background: #95d3a3; color: #000; border-color: #95d3a3; }
#rr-spawn-select { --icon: none; --symbol: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Ccircle cx='12' cy='12' r='9' fill='none' stroke='black' stroke-width='2'/%3E%3Cpath d='M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18' fill='none' stroke='black' stroke-width='2'/%3E%3C/svg%3E"); }
`;
(document.head || document.documentElement).appendChild(css);

// ---------------------------------------------------------------- menu hooks
function updateButton() {
  const b = document.getElementById('rr-spawn-select'); if (!b) return;
  b.textContent = 'Spawn: ' + G.choice.name;
  b.title = 'Select Spawn Location (now ' + G.choice.name + ')';
}
function addButton() {
  const box = document.getElementById('campaign-actions'), nw = document.getElementById('campaign-new');
  if (!box || !nw || document.getElementById('rr-spawn-select')) return !!document.getElementById('rr-spawn-select');
  const b = document.createElement('button'); b.id = 'rr-spawn-select'; b.type = 'button';
  b.setAttribute('aria-label', 'Select Spawn Location');
  b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); openPicker(); });
  box.insertBefore(b, nw); updateButton(); return true;
}
// a new game takes the chosen place with it; loading or resuming a save never does
document.addEventListener('click', (e) => {
  const b = e.target && e.target.closest ? e.target.closest('button') : null; if (!b || b.closest('#rr-picker')) return;
  const id = b.id, t = (b.textContent || '').trim().toLowerCase();
  if (id === 'campaign-new' || t === 'start new game') setPending();
  if (id === 'campaign-load' || id === 'title-resume' || t === 'load game' || t === 'resume') clearPending();
}, true);

function titleUp() {
  const gm = document.getElementById('game-menu');
  return !!(gm && ('title' in gm.dataset || 'mobileTitle' in gm.dataset) && gm.getClientRects().length && getComputedStyle(gm).visibility !== 'hidden');
}

// ---------------------------------------------------------------- the globe
let THREE = null, R = null, scene = null, cam = null, pitchG = null, yawG = null, box = null, pins = [], markers = [];
let yaw = 0, pitch = 0.35, tYaw = null, tPitch = null, dragging = null, lastT = 0, idleT = 0, picker = null, pickerBox = null;
const ELL = { // a unit sphere shaped like 3d-tiles-renderer's Ellipsoid: (lat, lon, height) -> x, y, z with z up
  getCartographicToPosition(lat, lon, h, t) { const r = 1 + (h || 0) * 1e-7; t.x = r * Math.cos(lat) * Math.cos(lon); t.y = r * Math.cos(lat) * Math.sin(lon); t.z = r * Math.sin(lat); return t; },
};
function ecef(lat, lon, r) { const a = lat * Math.PI / 180, o = lon * Math.PI / 180; return new THREE.Vector3(r * Math.cos(a) * Math.cos(o), r * Math.cos(a) * Math.sin(o), r * Math.sin(a)); }
function aimAt(p) { // turn the globe so the place faces the camera
  const a = p.lat * Math.PI / 180, o = p.lon * Math.PI / 180;
  const x = Math.cos(a) * Math.cos(o), z = -Math.cos(a) * Math.sin(o); // after the group's -90 degree turn
  let y = -Math.atan2(x, z); while (y - yaw > Math.PI) y -= Math.PI * 2; while (y - yaw < -Math.PI) y += Math.PI * 2;
  tYaw = y; tPitch = Math.max(-1.2, Math.min(1.2, a * 0.85)); idleT = 0;
}

async function build() {
  THREE = await import('../../realism/worlds/new-york/slop/three/build/three.webgpu.js');
  const { GeoJSONLoader } = await import('./three-geojson/GeoJSONLoader.js');
  box = document.createElement('div'); box.id = 'rr-globe';
  R = new THREE.WebGPURenderer({ antialias: true, alpha: true, forceWebGL: true });
  await R.init();
  R.setClearColor(0x000000, 0); R.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  box.appendChild(R.domElement);
  scene = new THREE.Scene();
  cam = new THREE.PerspectiveCamera(32, 1, 0.1, 100); cam.position.set(0, 0, 4.1);
  pitchG = new THREE.Group(); yawG = new THREE.Group(); pitchG.add(yawG); scene.add(pitchG);
  const geo = new THREE.Group(); geo.rotation.x = -Math.PI / 2; yawG.add(geo);
  // the planet: a dark ocean ball, a faint grid, a soft rim
  geo.add(new THREE.Mesh(new THREE.SphereGeometry(0.996, 96, 48), new THREE.MeshBasicMaterial({ color: 0x07131a })));
  const grid = [];
  for (let lat = -60; lat <= 60; lat += 30) { const ring = []; for (let lon = -180; lon <= 180; lon += 5) ring.push([lon, lat]); grid.push(ring); }
  for (let lon = -180; lon < 180; lon += 30) { const ring = []; for (let lat = -85; lat <= 85; lat += 5) ring.push([lon, lat]); grid.push(ring); }
  const gl = GeoJSONLoader.getLineObject([{ type: 'MultiLineString', data: grid }], { ellipsoid: ELL, resolution: 2.5 });
  gl.material = new THREE.LineBasicMaterial({ color: 0x14303a, transparent: true, opacity: 0.6 }); geo.add(gl);
  const rim = new THREE.Mesh(new THREE.SphereGeometry(1.03, 64, 32), new THREE.MeshBasicMaterial({ color: 0x2a6f86, transparent: true, opacity: 0.08, side: THREE.BackSide, depthWrite: false }));
  scene.add(rim);
  // the world's coastlines and borders, the United States brighter
  const res = await new GeoJSONLoader().loadAsync(new URL('./world.geojson', import.meta.url));
  const us = res.polygons.filter((g) => g.feature && /United States/.test(g.feature.properties.name || ''));
  const rest = res.polygons.filter((g) => us.indexOf(g) < 0);
  const lw = GeoJSONLoader.getLineObject(rest, { ellipsoid: ELL, resolution: 1.5 });
  lw.material = new THREE.LineBasicMaterial({ color: 0x4f8fa3 }); geo.add(lw);
  const lu = GeoJSONLoader.getLineObject(us, { ellipsoid: ELL, resolution: 1.0 });
  lu.material = new THREE.LineBasicMaterial({ color: 0x95d3a3 }); geo.add(lu);
  // the two places to start
  for (const p of PLACES) {
    const pos = ecef(p.lat, p.lon, 1.004);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.022, 16, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    dot.position.copy(pos); geo.add(dot);
    const halo = new THREE.Mesh(new THREE.RingGeometry(0.03, 0.045, 32), new THREE.MeshBasicMaterial({ color: 0x95d3a3, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
    halo.position.copy(pos); halo.lookAt(pos.clone().multiplyScalar(2)); geo.add(halo);
    markers.push({ p, dot, halo, pos });
    const pin = document.createElement('button'); pin.type = 'button'; pin.className = 'rr-gpin';
    pin.innerHTML = '<span></span><small></small>'; pin.firstChild.textContent = p.name; pin.lastChild.textContent = p.sub;
    pin.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); setChoice(p); });
    box.appendChild(pin); pins.push({ p, el: pin, m: markers[markers.length - 1] });
  }
  // drag to spin
  box.addEventListener('pointerdown', (e) => { if (e.target.closest('.rr-gpin')) return; dragging = { x: e.clientX, y: e.clientY, id: e.pointerId }; box.classList.add('rr-drag'); try { box.setPointerCapture(e.pointerId); } catch (x) {} tYaw = tPitch = null; });
  box.addEventListener('pointermove', (e) => { if (!dragging) return; yaw += (e.clientX - dragging.x) * 0.006; pitch = Math.max(-1.2, Math.min(1.2, pitch + (e.clientY - dragging.y) * 0.006)); dragging.x = e.clientX; dragging.y = e.clientY; idleT = 0; });
  const up = () => { dragging = null; box.classList.remove('rr-drag'); };
  box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up);
  aimAt(G.choice); yaw = tYaw; pitch = tPitch; updateLabels();
  G.state = 'ready';
  requestAnimationFrame(loop);
}

function updateLabels() { for (const q of pins) q.el.classList.toggle('rr-on', q.p.id === G.choice.id); if (picker) for (const b of picker.querySelectorAll('[data-place]')) b.classList.toggle('rr-on', b.dataset.place === G.choice.id); }

// where the globe sits: full screen in the picker; on the title screen, in the big picture's spot
function place() {
  if (!box) return false;
  if (picker && picker.classList.contains('rr-show')) {
    if (box.parentNode !== pickerBox) pickerBox.appendChild(box);
    Object.assign(box.style, { left: '0px', top: '0px', width: '100%', height: '100%', display: 'block', position: 'absolute' });
    return true;
  }
  const gm = document.getElementById('game-menu');
  if (!titleUp()) { box.style.display = 'none'; return false; }
  if (box.parentNode !== gm) gm.appendChild(box);
  const gr = gm.getBoundingClientRect(); let r = null;
  if (gm.dataset.mobileTitle === 'home') { const h = gm.querySelector('h1'); if (h) r = h.getBoundingClientRect(); }
  else if ('title' in gm.dataset && gm.dataset.mobileTitle !== 'options') {
    const acts = gm.querySelector('.menu-actions'), ov = gm.querySelector('.menu-overview');
    const left = Math.max(gr.left + gr.width * 0.42, ((ov || acts) ? (ov || acts).getBoundingClientRect().right : 0) + 24);
    r = { left, top: gr.top + gr.height * 0.06, width: gr.right - left - gr.width * 0.03, height: gr.height * 0.88 };
  }
  if (!r || r.width < 80 || r.height < 80) { box.style.display = 'none'; return false; }
  Object.assign(box.style, { display: 'block', position: 'absolute', left: (r.left - gr.left) + 'px', top: (r.top - gr.top) + 'px', width: r.width + 'px', height: r.height + 'px' });
  return true;
}

const _v = { a: null, b: null };
function loop(t) {
  requestAnimationFrame(loop);
  if (!place()) { lastT = t; return; }
  const dt = lastT ? Math.min(0.05, (t - lastT) / 1000) : 0.016; lastT = t; idleT += dt;
  if (tYaw != null) { yaw += (tYaw - yaw) * Math.min(1, dt * 4); pitch += (tPitch - pitch) * Math.min(1, dt * 4); if (Math.abs(tYaw - yaw) < 1e-3 && Math.abs(tPitch - pitch) < 1e-3) tYaw = tPitch = null; }
  else if (!dragging && idleT > 4 && !(picker && picker.classList.contains('rr-show'))) yaw += dt * 0.12; // a slow turn on the title screen
  yawG.rotation.y = yaw; pitchG.rotation.x = pitch;
  const w = box.clientWidth, h = box.clientHeight;
  const sz = R.getSize(new THREE.Vector2());
  if (sz.x !== w || sz.y !== h) { R.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
  const k = 1 + 0.25 * Math.sin(t / 300);
  for (const m of markers) { m.halo.scale.setScalar(m.p.id === G.choice.id ? k * 1.3 : k); m.halo.material.color.set(m.p.id === G.choice.id ? 0xffcb56 : 0x95d3a3); m.dot.material.color.set(m.p.id === G.choice.id ? 0xffcb56 : 0xffffff); }
  scene.updateMatrixWorld(true); cam.updateMatrixWorld(true);
  if (!_v.a) { _v.a = new THREE.Vector3(); _v.b = new THREE.Vector3(); }
  for (const q of pins) { // labels follow their place; hidden on the far side of the globe
    q.m.dot.getWorldPosition(_v.a); _v.b.copy(_v.a).normalize();
    const facing = _v.b.dot(cam.position.clone().sub(_v.a).normalize());
    _v.a.project(cam);
    q.el.style.left = ((_v.a.x + 1) / 2 * w) + 'px'; q.el.style.top = ((1 - _v.a.y) / 2 * h) + 'px';
    q.el.style.opacity = facing > 0.15 ? '1' : '0'; q.el.style.pointerEvents = facing > 0.15 ? 'auto' : 'none';
  }
  try { R.render(scene, cam); } catch (e) { if (!G.err) { G.err = 1; console.warn('[RR globe] draw failed:', e); } }
}

// ---------------------------------------------------------------- the spawn picker (full screen, black)
function makePicker() {
  picker = document.createElement('div'); picker.id = 'rr-picker'; picker.setAttribute('role', 'dialog'); picker.setAttribute('aria-label', 'Select Spawn Location');
  picker.innerHTML = '<div class="rr-ptitle">Select Spawn Location</div><div class="rr-pglobe" style="position:absolute;inset:0"></div><div class="rr-pbar"></div>';
  pickerBox = picker.querySelector('.rr-pglobe');
  const bar = picker.querySelector('.rr-pbar');
  for (const p of PLACES) { const b = document.createElement('button'); b.type = 'button'; b.dataset.place = p.id; b.textContent = p.name; b.onclick = () => setChoice(p); bar.appendChild(b); }
  const ok = document.createElement('button'); ok.type = 'button'; ok.className = 'rr-ok'; ok.textContent = 'Confirm'; ok.onclick = closePicker; bar.appendChild(ok);
  picker.addEventListener('keydown', (e) => { if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); closePicker(); } });
  document.body.appendChild(picker); updateLabels();
}
function openPicker() {
  if (!picker) makePicker();
  picker.classList.add('rr-show'); aimAt(G.choice); updateLabels();
  const f = picker.querySelector('.rr-ok'); if (f) f.focus({ preventScroll: true });
  if (G.state !== 'ready') pickerBox.textContent = G.state === 'failed' ? 'The globe could not be drawn here (' + G.why + '). Pick a place below.' : '';
}
function closePicker() {
  if (!picker) return; picker.classList.remove('rr-show'); updateButton();
  const n = document.getElementById('campaign-new'); if (n) n.focus({ preventScroll: true });
}

// ---------------------------------------------------------------- start
(function wait() { if (!addButton()) setTimeout(wait, 300); })();
build().catch((e) => { G.state = 'failed'; G.why = (e && e.message) || String(e); console.warn('[RR globe] not available:', e); });
