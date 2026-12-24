/* RealismRoleplay REMIX v1.0 (v13) - your own "GFX Remix" for the web game.
 * Like RTX Remix for PC games: it captures the game's own models and textures by name and swaps them, live, for your
 * replacements, without touching the game files. Everything is driven by custom/remix/remix.json:
 *   "textures": { "<texture name or wildcard>": "remix/textures/file.png"  or  { "file": ..., material tweaks } }
 *   "models":   { "<model name or wildcard>": { "file": "remix/models/x.glb", "scale", "rot", "offset", "fit", "light" } }
 *   "hide":     [ "<model or texture name or wildcard>", ... ]
 *   "lights":   { "max": 8, "range": 80 }
 * Material tweaks (on a texture entry): color, emissive, emissiveIntensity, emissiveMap, normalMap, normalScale,
 *   opacity, pbr (true = swap to a PBR material), roughness, metalness, roughnessMap, metalnessMap.
 * Terminal (~):  remix             status
 *                remix pick        name the model + textures in the middle of your screen
 *                remix capture     list every model/texture near you and download remix-capture.json (a ready template)
 *                remix export <texture>   download the game's original texture as PNG so you can upscale/repaint it
 *                remix reload      re-read remix.json and re-apply (hot reload, no page refresh)
 *                remix on|off      turn all replacements on/off
 * Names are case-insensitive; "*" matches anything ("lamppost*", "*_lod", "*").
 */
(function () {
  'use strict';
  if (window.RRRemix) return;
  var W = function () { return window.__WG; };
  var A = function () { return window.__WG_API || {}; };
  var T = function () { return window.__RR_THREE || window.__WG_THREE || (window.RRCustomCore && window.RRCustomCore.THREE); };
  var BASE = function () { return window.__RR_CUSTOM_BASE || (function () { var s = document.querySelector('script[src*="realism/boot.js"]'); return s ? s.src.replace(/realism\/boot\.js.*$/, 'custom/') : 'custom/'; })(); };
  var HIDDEN_LAYER = 30, LS = 'rr.remix.v13';

  var CFG = { enabled: true };
  try { var sv = JSON.parse(localStorage.getItem(LS) || 'null'); if (sv) CFG.enabled = sv.enabled !== false; } catch (e) { }
  function save() { try { localStorage.setItem(LS, JSON.stringify(CFG)); } catch (e) { } }

  var conf = { textures: [], models: [], hide: [], lights: { max: 8, range: 80 } }, confLoaded = false, loadErr = '';
  var gen = 0;                       // bumps on every reload: anything tagged with an older gen gets reverted
  var touchedMats = new Set(), touchedNodes = new Set(), hiddenMeshes = new Set();
  var texCache = new Map();          // url -> Promise<Texture>
  var anchors = [], pool = [];       // light anchors (Object3D) + fixed pool of PointLights
  var stats = { textures: 0, models: 0, hidden: 0, errors: 0 };

  function url(u) { return /^(https?:|blob:|data:|\/)/.test(u) ? u : BASE() + u; }
  function rx(p) { return new RegExp('^' + String(p).toLowerCase().replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$'); }
  function rules(obj) { var out = []; if (!obj) return out; Object.keys(obj).forEach(function (k) { if (k.charAt(0) === '_') return; out.push({ re: rx(k), key: k, v: typeof obj[k] === 'string' ? { file: obj[k] } : obj[k] }); }); return out; }
  function find(list, name) { if (!name) return null; name = String(name).toLowerCase(); for (var i = 0; i < list.length; i++) if (list[i].re.test(name)) return list[i]; return null; }

  function loadConf() {
    return fetch(url('remix/remix.json') + '?v=' + Date.now()).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (j) {
        var tex = Object.assign({}, j.materials || {}, j.textures || {});
        conf = { textures: rules(tex), models: rules(j.models), hide: (j.hide || []).map(rx), lights: Object.assign({ max: 8, range: 80 }, j.lights || {}) };
        if (j.enabled === false) conf.textures = conf.models = conf.hide = [];
        confLoaded = true; loadErr = ''; return conf;
      }).catch(function (e) { confLoaded = true; loadErr = String(e && e.message || e); conf = { textures: [], models: [], hide: [], lights: { max: 8, range: 80 } }; return conf; });
  }
  function active() { return CFG.enabled && (conf.textures.length || conf.models.length || conf.hide.length); }

  // ----------------------------------------------------------------- naming: what the game calls a mesh
  function texName(m) { var mt = m.material; if (Array.isArray(mt)) mt = mt[0]; return mt && mt.map && mt.map.name ? String(mt.map.name).toLowerCase() : ''; }
  function nodeName(n) {
    if (!n) return '';
    if (n.userData && n.userData.nativeModelRoot && !n.name) { var c = n.children[0]; return c && c.name ? String(c.name).toLowerCase() : ''; }
    return n.name ? String(n.name).toLowerCase() : '';
  }
  // ancestors from the mesh up to the model root (or a named top-level object)
  function chain(m, sc) {
    var out = [], n = m; while (n && n !== sc) { out.push(n); if (n.userData && n.userData.nativeModelRoot && n.parent && !(n.parent.userData && n.parent.userData.nativeFrame != null)) { if (n.parent.name && n.parent !== sc) out.push(n.parent); break; } n = n.parent; }
    return out;
  }
  function modelName(m, sc) { var ch = chain(m, sc); for (var i = ch.length - 1; i >= 0; i--) { var nm = nodeName(ch[i]); if (nm && !/^rr-/.test(nm)) return nm; } return ''; }

  // ----------------------------------------------------------------- textures + materials
  function loadTex(file, srgbLike) {
    var THREE = T(), u = url(file); if (texCache.has(u)) return texCache.get(u);
    var p = new Promise(function (res, rej) { new THREE.TextureLoader().load(u, function (t) { t.flipY = false; t.colorSpace = srgbLike ? THREE.NoColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; t.needsUpdate = true; t.name = 'remix:' + file; res(t); }, undefined, function (e) { rej(new Error('cannot load ' + u)); }); });
    p.catch(function () { texCache.delete(u); stats.errors++; }); texCache.set(u, p); return p;
  }
  function col(v) { var THREE = T(); return Array.isArray(v) ? new THREE.Color(v[0], v[1], v[2]) : new THREE.Color(v); }
  function applyMat(mesh, rule) {
    var THREE = T(), list = Array.isArray(mesh.material) ? mesh.material : [mesh.material], r = rule.v, g = gen;
    list.forEach(function (mt, idx) {
      if (!mt || (mt.userData.rrRemixGen === g)) return;
      if (!mt.userData.rrRemixOrig) mt.userData.rrRemixOrig = { map: mt.map, color: mt.color && mt.color.clone(), emissive: mt.emissive && mt.emissive.clone(), emissiveIntensity: mt.emissiveIntensity, emissiveMap: mt.emissiveMap, normalMap: mt.normalMap, opacity: mt.opacity, transparent: mt.transparent };
      mt.userData.rrRemixGen = g; touchedMats.add(mt);
      var orig = mt.userData.rrRemixOrig.map;
      if (r.color != null && mt.color) mt.color.copy(col(r.color));
      if (r.emissive != null && mt.emissive) mt.emissive.copy(col(r.emissive));
      if (r.emissiveIntensity != null && 'emissiveIntensity' in mt) mt.emissiveIntensity = r.emissiveIntensity;
      if (r.opacity != null) { mt.opacity = r.opacity; mt.transparent = r.opacity < 1 || mt.transparent; }
      var maps = [];
      if (r.file) maps.push(loadTex(r.file).then(function (t) { if (mt.userData.rrRemixGen !== g) return; if (orig) { t.wrapS = orig.wrapS; t.wrapT = orig.wrapT; t.magFilter = orig.magFilter; } mt.map = t; mt.needsUpdate = true; }));
      if (r.emissiveMap && 'emissiveMap' in mt) maps.push(loadTex(r.emissiveMap).then(function (t) { if (mt.userData.rrRemixGen !== g) return; mt.emissiveMap = t; if (mt.emissive && r.emissive == null) mt.emissive.set(1, 1, 1); mt.needsUpdate = true; }));
      if (r.normalMap && 'normalMap' in mt) maps.push(loadTex(r.normalMap).then(function (t) { if (mt.userData.rrRemixGen !== g) return; mt.normalMap = t; if (r.normalScale != null) mt.normalScale.set(r.normalScale, r.normalScale); mt.needsUpdate = true; }));
      Promise.all(maps).then(function () {
        if (!r.pbr || mt.userData.rrRemixGen !== g) return;
        // PBR swap: a MeshStandardMaterial with the same map/alpha settings. It ignores the game's own night/prelight
        // shading, so use it for things that should look physically lit (cars, metal, glass, signs).
        var s = new THREE.MeshStandardMaterial({ map: mt.map, color: mt.color ? mt.color.clone() : 0xffffff, transparent: mt.transparent, opacity: mt.opacity, alphaTest: mt.alphaTest, side: mt.side, vertexColors: false, roughness: r.roughness != null ? r.roughness : 0.6, metalness: r.metalness != null ? r.metalness : 0, normalMap: mt.normalMap || null, emissive: mt.emissive ? mt.emissive.clone() : 0x000000, emissiveMap: mt.emissiveMap || null, emissiveIntensity: mt.emissiveIntensity != null ? mt.emissiveIntensity : 1 });
        s.userData.rrRemixPbr = { from: mt, gen: g }; touchedMats.add(s);
        var extra = [];
        if (r.roughnessMap) extra.push(loadTex(r.roughnessMap).then(function (t) { s.roughnessMap = t; s.needsUpdate = true; }));
        if (r.metalnessMap) extra.push(loadTex(r.metalnessMap).then(function (t) { s.metalnessMap = t; s.needsUpdate = true; }));
        if (Array.isArray(mesh.material)) { var arr = mesh.material.slice(); arr[idx] = s; mesh.material = arr; } else mesh.material = s;
        mesh.userData.rrRemixPbrFrom = mesh.userData.rrRemixPbrFrom || list.slice();
        touchedNodes.add(mesh);
        Promise.all(extra).catch(function () { });
      }).catch(function (e) { console.warn('[RR remix]', e.message || e); });
    });
    stats.textures++;
  }
  function revertMat(mt) {
    var o = mt.userData.rrRemixOrig; if (!o) return;
    mt.map = o.map; if (o.color && mt.color) mt.color.copy(o.color); if (o.emissive && mt.emissive) mt.emissive.copy(o.emissive);
    if ('emissiveIntensity' in mt) mt.emissiveIntensity = o.emissiveIntensity; if ('emissiveMap' in mt) mt.emissiveMap = o.emissiveMap; if ('normalMap' in mt) mt.normalMap = o.normalMap;
    mt.opacity = o.opacity; mt.transparent = o.transparent; delete mt.userData.rrRemixOrig; delete mt.userData.rrRemixGen; mt.needsUpdate = true;
  }

  // ----------------------------------------------------------------- hiding + model replacement
  function hideMesh(m) { if (m.userData.rrRemixMask != null) return; m.userData.rrRemixMask = m.layers.mask; m.layers.set(HIDDEN_LAYER); hiddenMeshes.add(m); stats.hidden++; }
  function unhideMesh(m) { if (m.userData.rrRemixMask == null) return; m.layers.mask = m.userData.rrRemixMask; delete m.userData.rrRemixMask; }
  function zUp(node) { // is this node's local Z the world "up"? (GTA model space)
    var THREE = T(), q = new THREE.Quaternion(); node.getWorldQuaternion(q);
    var y = new THREE.Vector3(0, 1, 0).applyQuaternion(q), z = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    return Math.abs(z.y) > Math.abs(y.y);
  }
  function applyModel(node, rule) {
    var THREE = T(), core = window.RRCustomCore, r = rule.v, g = gen; if (node.userData.rrRemixModel === g) return;
    node.userData.rrRemixModel = g; touchedNodes.add(node); stats.models++;
    node.updateMatrixWorld(true);
    var box0 = new THREE.Box3(); node.traverse(function (m) { if (m.isMesh && !m.userData.rrRemix) { m.geometry.boundingBox || m.geometry.computeBoundingBox(); var b = m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld); box0.union(b); } });
    if (r.hideOriginal !== false) node.traverse(function (m) { if (m.isMesh && !m.userData.rrRemix) hideMesh(m); });
    if (r.light) addAnchor(node, r.light, box0);
    if (!r.file) return;
    if (!core) { stats.errors++; return; }
    core.loadGLB(url(r.file)).then(function (gl) {
      if (node.userData.rrRemixModel !== g || !node.parent) return;
      var obj = gl.scene, wrap = new THREE.Group(); wrap.name = 'rr-remix:' + rule.key; wrap.userData.rrRemix = g; wrap.add(obj);
      obj.traverse(function (m) { m.userData.rrRemix = g; if (m.isMesh) { m.castShadow = false; m.receiveShadow = false; } });
      var d = Math.PI / 180, rot = r.rot || [0, 0, 0], off = r.offset || [0, 0, 0];
      if (zUp(node)) wrap.rotation.x = Math.PI / 2;               // glTF is Y-up, GTA model space is Z-up
      obj.rotation.set(rot[0] * d, rot[1] * d, rot[2] * d);
      if (r.scale) obj.scale.setScalar(r.scale);
      node.add(wrap); wrap.updateMatrixWorld(true);
      if (r.fit !== false && !box0.isEmpty()) {
        // size to the original model's footprint and stand it where the original stood
        var b1 = new THREE.Box3().setFromObject(obj), s0 = box0.getSize(new THREE.Vector3()), s1 = b1.getSize(new THREE.Vector3());
        if (!r.scale) { var k = Math.max(s0.x, s0.y, s0.z) / (Math.max(s1.x, s1.y, s1.z) || 1); if (isFinite(k) && k > 0) obj.scale.multiplyScalar(k); wrap.updateMatrixWorld(true); b1.setFromObject(obj); }
        var want = new THREE.Vector3((box0.min.x + box0.max.x) / 2, box0.min.y, (box0.min.z + box0.max.z) / 2), have = new THREE.Vector3((b1.min.x + b1.max.x) / 2, b1.min.y, (b1.min.z + b1.max.z) / 2);
        var w0 = obj.getWorldPosition(new THREE.Vector3()), w1 = w0.clone().add(want.sub(have));
        var l0 = obj.parent.worldToLocal(w0.clone()), l1 = obj.parent.worldToLocal(w1.clone()); obj.position.add(l1.sub(l0));
      }
      // offsets are in world metres (x east, y up, z south) so they mean the same thing on every model
      if (off[0] || off[1] || off[2]) { var p0 = obj.getWorldPosition(new THREE.Vector3()), q0 = obj.parent.worldToLocal(p0.clone()), q1 = obj.parent.worldToLocal(p0.clone().add(new THREE.Vector3(off[0], off[1], off[2]))); obj.position.add(q1.sub(q0)); }
    }).catch(function (e) { stats.errors++; console.warn('[RR remix] model', r.file, e && e.message || e); });
  }
  function revertNode(n) {
    if (n.userData.rrRemixPbrFrom) { var f = n.userData.rrRemixPbrFrom; n.material = Array.isArray(n.material) ? f : f[0]; delete n.userData.rrRemixPbrFrom; }
    if (n.userData.rrRemixModel != null) { delete n.userData.rrRemixModel; n.children.slice().forEach(function (c) { if (c.userData.rrRemix != null) c.removeFromParent(); }); }
  }

  // ----------------------------------------------------------------- lights (fixed pool: no shader recompiles)
  function addAnchor(node, L, box) {
    var THREE = T(), a = new THREE.Object3D(); a.userData.rrRemix = gen; a.userData.light = L;
    node.add(a); node.updateMatrixWorld(true);
    var top = box.isEmpty() ? node.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3((box.min.x + box.max.x) / 2, box.max.y, (box.min.z + box.max.z) / 2);
    var o = L.offset || [0, -0.3, 0]; top.add(new THREE.Vector3(o[0], o[1], o[2]));
    a.position.copy(node.worldToLocal(top)); anchors.push(a);
  }
  function lightsTick() {
    var THREE = T(), w = W(), sc = w && w.render && w.render.scene, cam = w && w.render && w.render.camera; if (!THREE || !sc || !cam) return;
    anchors = anchors.filter(function (a) { var n = a; while (n.parent) n = n.parent; return n === sc && a.userData.rrRemix === gen; });
    if (!anchors.length && !pool.length) return;
    var max = Math.max(0, Math.min(16, conf.lights.max | 0));
    while (pool.length < max && anchors.length) { var pl = new THREE.PointLight(0xffffff, 0, 20, 2); pl.name = 'rr-remix-light'; sc.add(pl); pool.push(pl); }
    var cp = cam.getWorldPosition(new THREE.Vector3()), R = conf.lights.range || 80, v = new THREE.Vector3();
    var near = anchors.map(function (a) { a.getWorldPosition(v); return { a: a, p: v.clone(), d: v.distanceToSquared(cp) }; }).filter(function (x) { return x.d < R * R; }).sort(function (x, y) { return x.d - y.d; });
    var night = (function () { try { var t = A().timeMinutes ? A().timeMinutes() : (A().getState && A().getState().time); return t == null || t < 6 * 60 + 30 || t > 20 * 60; } catch (e) { return true; } })();
    pool.forEach(function (pl, i) {
      var x = near[i]; if (!x || !CFG.enabled) { pl.intensity = 0; return; }
      var L = x.a.userData.light; if (L.nightOnly !== false && !night) { pl.intensity = 0; return; }
      pl.position.copy(x.p); pl.color.copy(col(L.color || '#ffd9a0')); pl.intensity = L.intensity != null ? L.intensity : 6; pl.distance = L.distance || 18;
    });
  }
  setInterval(lightsTick, 500);

  // ----------------------------------------------------------------- scanner
  var seen = new WeakMap();
  function scan() {
    if (!active()) return;
    var w = W(), sc = w && w.render && w.render.scene; if (!sc || !T()) return;
    var a = A(); if (a.isStarted && !a.isStarted()) return;
    var budget = 2500;
    sc.traverse(function (m) {
      if (!m.isMesh || budget <= 0 || m.userData.rrRemix != null || seen.get(m) === gen) return;
      seen.set(m, gen); budget--;
      var tn = texName(m), ch = null;
      if (conf.hide.length) {
        ch = ch || chain(m, sc);
        var names = ch.map(nodeName).concat([tn]);
        if (names.some(function (n) { return n && conf.hide.some(function (re) { return re.test(n); }); })) { hideMesh(m); return; }
      }
      if (conf.models.length) {
        ch = ch || chain(m, sc);
        for (var i = 0; i < ch.length; i++) { var nm = nodeName(ch[i]), r = nm && find(conf.models, nm); if (r) { applyModel(ch[i], r); return; } }
      }
      if (conf.textures.length && tn) { var tr = find(conf.textures, tn); if (tr) applyMat(m, tr); }
    });
  }
  setInterval(scan, 1500);

  function revertAll() {
    touchedMats.forEach(function (mt) { if (!mt.userData.rrRemixPbr) revertMat(mt); else mt.dispose(); });
    touchedNodes.forEach(revertNode); hiddenMeshes.forEach(unhideMesh);
    anchors.forEach(function (a) { a.removeFromParent(); }); anchors = [];
    pool.forEach(function (p) { p.intensity = 0; });
    touchedMats.clear(); touchedNodes.clear(); hiddenMeshes.clear(); seen = new WeakMap();
    stats = { textures: 0, models: 0, hidden: 0, errors: 0 };
  }
  function reload() { gen++; revertAll(); texCache.forEach(function (p) { p.then(function (t) { t.dispose(); }).catch(function () { }); }); texCache.clear(); return loadConf().then(function () { scan(); return conf; }); }

  // ----------------------------------------------------------------- capture / pick / export
  function download(name, blob) { var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000); }
  function capture(radius) {
    var THREE = T(), w = W(), sc = w && w.render && w.render.scene, cam = w && w.render && w.render.camera; if (!sc || !cam) return null;
    var cp = cam.getWorldPosition(new THREE.Vector3()), v = new THREE.Vector3(), models = {}, textures = {}, R2 = radius * radius;
    sc.traverse(function (m) {
      if (!m.isMesh || m.userData.rrRemix != null || !m.visible) return;
      m.getWorldPosition(v); if (v.distanceToSquared(cp) > R2) return;
      var mn = modelName(m, sc), tn = texName(m);
      if (mn) models[mn] = (models[mn] || 0) + 1;
      if (tn) { var mt = Array.isArray(m.material) ? m.material[0] : m.material, img = mt.map && mt.map.image; textures[tn] = textures[tn] || { uses: 0, size: img && img.width ? img.width + 'x' + img.height : '?' }; textures[tn].uses++; }
    });
    return { models: models, textures: textures };
  }
  function pick() {
    var THREE = T(), w = W(), sc = w && w.render && w.render.scene, cam = w && w.render && w.render.camera; if (!sc || !cam) return null;
    var rc = new THREE.Raycaster(); rc.setFromCamera(new THREE.Vector2(0, 0), cam); rc.far = 300;
    var hits = rc.intersectObject(sc, true).filter(function (h) { return h.object.isMesh && h.object.visible && h.object.layers.mask & 1 && !/^(rr-|native-grass)/.test(h.object.name || '') && h.object.userData.rrRemix == null; });
    if (!hits.length) return null;
    var m = hits[0].object; return { model: modelName(m, sc), texture: texName(m), names: chain(m, sc).map(nodeName).filter(Boolean), distance: hits[0].distance.toFixed(1) };
  }
  function findTexture(name) {
    var w = W(), sc = w && w.render && w.render.scene, out = null; name = String(name).toLowerCase(); if (!sc) return null;
    sc.traverse(function (m) { if (out || !m.isMesh) return; var mt = Array.isArray(m.material) ? m.material[0] : m.material; var t = mt && (mt.userData.rrRemixOrig ? mt.userData.rrRemixOrig.map : mt.map); if (t && String(t.name).toLowerCase() === name) out = t; });
    return out;
  }
  function exportTexture(name) {
    var THREE = T(), w = W(), r = w && (w.renderer || (w.render && w.render.renderer)), tex = findTexture(name);
    if (r && r.renderer && !r.render) r = r.renderer;
    if (!tex) return Promise.reject(new Error('No texture called "' + name + '" is loaded near you. Use "remix capture" or "remix pick" to see names.'));
    if (!r || !r.setRenderTarget) return Promise.reject(new Error('Renderer not ready.'));
    var wd = (tex.image && tex.image.width) || 256, ht = (tex.image && tex.image.height) || 256;
    var rt = new THREE.WebGLRenderTarget(wd, ht), scn = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    var mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true }); mat.toneMapped = false;
    var q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); scn.add(q);
    var prev = r.getRenderTarget(), px = new Uint8Array(wd * ht * 4);
    try { r.setRenderTarget(rt); r.setClearColor(0x000000, 0); r.clear(); r.render(scn, cam); r.readRenderTargetPixels(rt, 0, 0, wd, ht, px); } finally { r.setRenderTarget(prev); rt.dispose(); mat.dispose(); q.geometry.dispose(); }
    var cv = document.createElement('canvas'); cv.width = wd; cv.height = ht; var cx = cv.getContext('2d'), id = cx.createImageData(wd, ht);
    id.data.set(px); cx.putImageData(id, 0, 0);   // row 0 of the texture data = top of the PNG (matches flipY:false on re-import)
    return new Promise(function (res) { cv.toBlob(function (b) { download(name + '.png', b); res(wd + 'x' + ht); }, 'image/png'); });
  }

  function trim() { // called by the memory guard: drop loaded replacement textures nobody is using
    var used = new Set(), w = W(), sc = w && w.render && w.render.scene, freed = 0; if (!sc) return 0;
    sc.traverse(function (m) { if (!m.isMesh) return; (Array.isArray(m.material) ? m.material : [m.material]).forEach(function (mt) { if (!mt) return; ['map', 'emissiveMap', 'normalMap', 'roughnessMap', 'metalnessMap'].forEach(function (k) { if (mt[k]) used.add(mt[k]); }); }); });
    texCache.forEach(function (p, u) { p.then(function (t) { if (!used.has(t)) { t.dispose(); texCache.delete(u); freed++; } }).catch(function () { }); });
    return freed;
  }
  function status() {
    if (!confLoaded) return 'Remix: loading remix.json...';
    return 'Remix ' + (CFG.enabled ? 'ON' : 'off') + (loadErr ? ' | remix.json not loaded (' + loadErr + ')' : '') + ' | rules: ' + conf.textures.length + ' textures, ' + conf.models.length + ' models, ' + conf.hide.length + ' hide' +
      ' | applied: ' + stats.textures + ' materials, ' + stats.models + ' models, ' + stats.hidden + ' hidden' + (stats.errors ? ' | ' + stats.errors + ' files failed (see console)' : '') + ' | lights ' + anchors.length;
  }

  window.RRRemix = { version: '1.0', status: status, reload: reload, capture: capture, pick: pick, exportTexture: exportTexture, trim: trim, config: CFG, get rules() { return conf; } };
  loadConf().then(function () { scan(); });

  function term() {
    var TT = window.RRTerminal; if (!TT || !TT.cmd) return false;
    TT.cmd('remix', 'remix [pick|capture [radius]|export <texture>|reload|on|off]', 'v13 GFX Remix: replace game models/textures with your own (custom/remix/remix.json)', function (args) {
      var c = ((args || [])[0] || 'status').toLowerCase();
      if (c === 'on' || c === 'off') { CFG.enabled = c === 'on'; save(); if (!CFG.enabled) { gen++; revertAll(); } TT.print(status()); }
      else if (c === 'reload') { TT.print('Reloading remix.json...'); reload().then(function () { setTimeout(function () { TT.print(status()); }, 1600); }); }
      else if (c === 'pick') { var p = pick(); if (!p) TT.print('Nothing under the screen centre (aim at an object, max 300 m).', 'err'); else { TT.print('Model: ' + (p.model || '?') + '   texture: ' + (p.texture || 'none') + '   (' + p.distance + ' m)'); if (p.names.length > 1) TT.print('Also matches: ' + p.names.join(', '), 'm'); } }
      else if (c === 'capture') {
        var rad = parseFloat(args[1]) || 120, cap = capture(rad); if (!cap) { TT.print('Start the game first.', 'err'); return; }
        var mk = Object.keys(cap.models).sort(), tk = Object.keys(cap.textures).sort();
        TT.print('Captured ' + mk.length + ' models and ' + tk.length + ' textures within ' + rad + ' m. Downloading remix-capture.json (a ready template).');
        TT.print('Models: ' + mk.slice(0, 40).join(', ') + (mk.length > 40 ? ' ...' : ''), 'm');
        TT.print('Textures: ' + tk.slice(0, 40).join(', ') + (tk.length > 40 ? ' ...' : ''), 'm');
        var tpl = { _help: 'Rename to remix.json (or copy the entries you want into it). Delete lines you do not replace.', textures: {}, models: {}, hide: [], _capturedTextureSizes: {} };
        tk.forEach(function (k) { tpl.textures[k] = 'remix/textures/' + k + '.png'; tpl._capturedTextureSizes[k] = cap.textures[k].size; });
        mk.forEach(function (k) { tpl.models[k] = { file: 'remix/models/' + k + '.glb' }; });
        download('remix-capture.json', new Blob([JSON.stringify(tpl, null, 2)], { type: 'application/json' }));
      }
      else if (c === 'export') { var n = args[1]; if (!n) { TT.print('Usage: remix export <texture name>  (find names with "remix pick")', 'err'); return; } exportTexture(n).then(function (sz) { TT.print('Saved ' + n + '.png (' + sz + '). Edit/upscale it, put it in custom/remix/textures/ and add it to remix.json.'); }).catch(function (e) { TT.print(e.message, 'err'); }); }
      else TT.print(status());
    });
    return true;
  }
  if (!term()) { var tries = 0, iv = setInterval(function () { if (term() || ++tries > 40) clearInterval(iv); }, 300); }
})();
