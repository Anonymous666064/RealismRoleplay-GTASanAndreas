// RealismRoleplay v13 · World dressing (Three.js / WebGL).
// - Billboards (images / videos / text ads from custom/billboards.json) all over the map: dense in the cities
//   (the Strip, Las Venturas, Los Santos, San Fierro), sparse roadside boards along highways / country roads.
// - v13: no primitive (geometric) palms / trees / shrubs / neon any more. Roadside greenery uses ONLY your own
//   low-poly .glb bush / hedge models (custom/grove-vegetation.json); with none, nothing is placed.
// - v13 memory diet: smaller text-ad canvases, shared image textures, at most 2 videos decoding at once (unused
//   videos are unloaded), shorter draw distance, cells fully disposed when far.
// - Downtown Bayside (primitive towers / island) and neon signs were removed in v13 (geometric models).
// - Street lamps along the Strip stay (instanced; night glow, coronas, a few real point lights near the camera).
//   Terminal: `world` (status / toggles).
// Everything is generated around the player in 200 m cells and removed again when far away.
(function () {
  'use strict';
  if (window.RRWorld) return;

  var W = function () { return window.__WG; };
  var A = function () { return window.__WG_API || {}; };
  var T = function () { return window.__RR_THREE || window.__WG_THREE || (window.RRCustomCore && window.RRCustomCore.THREE); };
  var R = function () { return window.RRUI; };
  var toast = function (m, k, ms) { try { R() && R().toast ? R().toast(m, k || 'info', ms || 2600) : console.log('[RR]', m); } catch (e) { } };
  var night = function () { try { return window.RRLights ? window.RRLights.night() : 0; } catch (e) { return 0; } };
  var BASE = window.__RR_CUSTOM_BASE || ((document.currentScript && document.currentScript.src) ? document.currentScript.src.replace(/rr-world\.js(\?.*)?$/, '') + '../custom/' : './custom/');
  var url = function (u) { return /^(https?:|blob:|data:|\/)/.test(u) ? u : BASE + u; };

  var CFG = { enabled: true, rotateSeconds: 20, density: 1, maxVisible: 30, drawDistance: 340, maxVideos: 2, ruralBillboards: true, lights: true, media: [], extraSpots: [] };
  var OPT = { billboards: true, vegetation: true, lamps: true };
  try { var saved = JSON.parse(localStorage.getItem('rr-world-opts-v13') || 'null'); if (saved) for (var k in saved) if (k in OPT) OPT[k] = !!saved[k]; } catch (e) { }
  function saveOpts() { try { localStorage.setItem('rr-world-opts-v13', JSON.stringify(OPT)); } catch (e) { } }

  // ---------------------------------------------------------------- zones (SA map coords: x east, y north)
  var LV_POLY = [[3000, 535], [1759, 576], [989, 693], [-128, 490], [-845, 707], [-1477, 1677], [-2154, 2497], [-2971, 2180], [-3000, 3000], [3000, 3000]];
  function inPoly(x, y, poly) { var c = false; for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) { var xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1]; if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) c = !c; } return c; }
  var DT = null; // downtown site {x,y (SA), rx, rz, h}
  function zoneAt(x, y) {
    if (DT && Math.abs(x - DT.x) < DT.rx && Math.abs(y - DT.y) < DT.rz) return 'downtown';
    if (x > 1960 && x < 2240 && y > 860 && y < 2120) return 'strip';
    if (x > 880 && x < 2950 && y > 600 && y < 2900 && inPoly(x, y, LV_POLY)) return 'lv';
    if (x > 60 && x < 2950 && y > -2950 && y < -900) return 'ls';
    if (x > -2950 && x < -1320 && y > -1080 && y < 1480) return 'sf';
    if (x > -3000 && x < 3000 && y > -3000 && y < 3000) return 'rural';
    return null;
  }
  var ZONE = {
    strip: { bill: 4, shrubs: 10, lamps: true },
    lv: { bill: 3, shrubs: 6, lamps: false },
    ls: { bill: 3.5, shrubs: 4, lamps: false },
    sf: { bill: 3, shrubs: 4, lamps: false },
    rural: { bill: 0.35, shrubs: 0, lamps: false, rural: true }
  };

  // ---------------------------------------------------------------- deterministic random
  function rng(seed) { var s = (seed >>> 0) || 1; return function () { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return (s >>> 0) / 4294967296; }; }
  function hash2(a, b) { var h = (a * 73856093) ^ (b * 19349663) ^ 0x5bd1e995; return h >>> 0; }

  // ---------------------------------------------------------------- shared resources
  var S = null; // shared geometry / materials, built lazily once THREE exists
  function shared() {
    if (S) return S;
    var THREE = T();
    var std = function (o) { return new THREE.MeshStandardMaterial(o); };
    S = {
      post: new THREE.CylinderGeometry(0.22, 0.28, 1, 8),
      box: new THREE.BoxGeometry(1, 1, 1),
      plane: new THREE.PlaneGeometry(1, 1),
      sphere: new THREE.SphereGeometry(1, 10, 8),
      cone: new THREE.ConeGeometry(1, 1, 7),
      steel: std({ color: '#5d6168', metalness: 0.6, roughness: 0.45 }),
      dark: std({ color: '#26282c', metalness: 0.3, roughness: 0.7 }),
      lampOn: new THREE.MeshBasicMaterial({ color: '#fff1c4' }),
      backPanel: std({ color: '#1b1d22', metalness: 0.2, roughness: 0.8, side: THREE.DoubleSide })
    };
    // v13: primitive palm / shrub / tree geometry removed (user .glb vegetation only)
    // street lamp parts (unit geometries, posed by instance matrices)
    S.lampPole = new THREE.CylinderGeometry(0.12, 0.18, 9, 8); S.lampPole.translate(0, 4.5, 0);
    S.lampArm = new THREE.BoxGeometry(0.12, 0.12, 2.6); S.lampArm.translate(0, 8.9, 1.2);
    S.lampHead = new THREE.BoxGeometry(0.55, 0.22, 1.0); S.lampHead.translate(0, 8.8, 2.4);
    return S;
  }

  // ---------------------------------------------------------------- media (billboard faces)
  var mediaMats = []; // one material per CFG.media entry
  var videos = [];
  var imgCache = {}; // v13: one GPU texture per image file, however many media entries use it
  function textCard(m, w, h) {
    var THREE = T(), cv = document.createElement('canvas'); cv.width = w || 512; cv.height = h || 256;
    var g = cv.getContext('2d'), W2 = cv.width, H2 = cv.height;
    var bg = m.bg || '#111', fg = m.fg || '#fff';
    var grd = g.createLinearGradient(0, 0, 0, H2); grd.addColorStop(0, bg); grd.addColorStop(1, '#000'); g.fillStyle = grd; g.fillRect(0, 0, W2, H2);
    g.strokeStyle = fg; g.globalAlpha = 0.35; g.lineWidth = 5; g.strokeRect(9, 9, W2 - 18, H2 - 18); g.globalAlpha = 1;
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.shadowColor = fg; g.shadowBlur = 12;
    var title = String(m.title || 'YOUR AD HERE'), fs = Math.min(85, Math.floor(W2 * 1.6 / Math.max(6, title.length)));
    g.font = '900 ' + fs + 'px Impact, "Arial Black", sans-serif'; g.fillText(title, W2 / 2, H2 * 0.42);
    if (m.subtitle) { g.shadowBlur = 8; g.font = '600 ' + Math.floor(fs * 0.36) + 'px Arial, sans-serif'; g.fillText(String(m.subtitle), W2 / 2, H2 * 0.74); }
    var t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 2; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return t;
  }
  function mediaTexture(m) {
    var THREE = T();
    if (!m || m.type === 'text' || (!m.src && m.title)) return textCard(m || {});
    if (m.type === 'video' || /\.(mp4|webm|ogv|mov)(\?|$)/i.test(m.src || '')) {
      var v = document.createElement('video'); v.crossOrigin = 'anonymous'; v.muted = true; v.loop = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.preload = 'none'; v.dataset.src = url(m.src);
      var vt = new THREE.VideoTexture(v); vt.colorSpace = THREE.SRGBColorSpace; vt.generateMipmaps = false; videos.push({ v: v, used: 0, idle: 0 });
      v.addEventListener('error', function () { console.warn('[RR world] video failed', m.src); });
      vt.userData = { video: v }; return vt;
    }
    var key = url(m.src); if (imgCache[key]) { imgCache[key].userData.refs++; return imgCache[key]; }
    var tex = new THREE.TextureLoader().setCrossOrigin('anonymous').load(url(m.src), function (t) { t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; }, undefined, function () { console.warn('[RR world] image failed', m.src); });
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 2; tex.userData = { refs: 1, cacheKey: key }; imgCache[key] = tex; return tex;
  }
  function buildMedia() {
    var THREE = T(); mediaMats.forEach(function (m) { if (m.map) m.map.dispose(); m.dispose(); }); mediaMats = []; imgCache = {};
    videos.forEach(function (o) { try { o.v.pause(); o.v.removeAttribute('src'); o.v.load(); } catch (e) { } }); videos = [];
    var list = (CFG.media && CFG.media.length) ? CFG.media : [{ type: 'text', title: 'ADVERTISE HERE', subtitle: 'custom/billboards.json' }];
    list.forEach(function (m) { mediaMats.push(new THREE.MeshBasicMaterial({ map: mediaTexture(m), toneMapped: false })); });
  }
  function loadConfig() {
    return (typeof fetch === 'function' ? fetch(BASE + 'billboards.json?v=' + Date.now()) : Promise.reject(new Error('no fetch'))).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (j) { for (var k in j) if (k.charAt(0) !== '_') CFG[k] = j[k]; })
      .catch(function (e) { console.warn('[RR world] billboards.json not loaded, using defaults', e); })
      .then(function () { buildMedia(); });
  }

  // ---------------------------------------------------------------- light registry (native axes)
  var lightItems = []; // {p:[bx,by,bz] browser, color:[r,g,b] 0-255, size, kind:'lamp'|'bill'|'neon', id}
  var nextLightId = 0;
  function addLight(list, x, y, z, color, size, kind) { var it = { p: [x, y, z], color: color, size: size || 1.2, kind: kind, id: 0x5d0000 + ((nextLightId++) & 0x3fff) }; list.push(it); return it; }
  function lightProvider(c, n) {
    if (!CFG.lights || n < 0.05) return null;
    var cor = [], pts = [], pools = [];
    var push = function (it) {
      var dx = it.p[0] - c.x, dy = it.p[1] - c.y, dz = it.p[2] - c.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d > 260) return;
      var k = Math.min(1, n * 1.2);
      cor.push({ _d: d, id: it.id, color: [Math.round(it.color[0] * k), Math.round(it.color[1] * k), Math.round(it.color[2] * k)], intensity: Math.round(200 * k), position: [it.p[0], -it.p[2], it.p[1]], size: it.size, range: 200, flareType: 0, reflection: true, checkObstacles: false, pullTowardsCamera: 1.5 });
      if (d < 90 && it.kind !== 'neon') pts.push({ _d: d, position: [it.p[0], -it.p[2], it.p[1] - 0.6], radius: it.kind === 'bill' ? 14 : 12, color: [it.color[0] / 255 * k, it.color[1] / 255 * k, it.color[2] / 255 * k] });
      if (d < 60 && it.kind === 'lamp') pools.push({ _d: d, id: it.id + 0x4000, position: [it.p[0], -it.p[2], it.p[1]], size: 5, color: [Math.round(200 * k), Math.round(180 * k), Math.round(120 * k)], intensity: Math.round(90 * k), maxHeight: 12 });
    };
    cells.forEach(function (cell) { if (cell.obj && cell.obj.visible) cell.lights.forEach(push); });
    if (downtown && downtown.group.visible) downtown.lights.forEach(push);
    return { coronas: cor, lights: pts, pools: pools };
  }

  // ---------------------------------------------------------------- builders
  // v9: four billboard types, each with a list of collision boxes (local space: [x,y,z,hx,hy,hz]).
  //   twoLeg  - classic roadside board on two posts
  //   oneLeg  - tall monopole ("unipole") board with a central column
  //   wall    - mounted flat on a building's side wall (no posts)
  //   roof    - on a building roof with short legs and back struts
  function billboard(x, y, z, heading, w, h, height, mediaIndex, lights, type) {
    var THREE = T(), s = shared(), g = new THREE.Group();
    type = type || 'twoLeg';
    g.position.set(x, y, z); g.rotation.y = heading;
    var col = [], postH = type === 'wall' ? height : type === 'roof' ? Math.max(1.5, Math.min(height, 3.5)) : height;
    if (type === 'twoLeg' || type === 'roof') {
      [-w * 0.3, w * 0.3].forEach(function (px) { var p = new THREE.Mesh(s.post, s.steel); p.scale.set(1.6, postH, 1.6); p.position.set(px, postH / 2, -0.3); g.add(p); col.push([px, postH / 2, -0.3, 0.45, postH / 2, 0.45]); });
    }
    if (type === 'oneLeg') {
      var c = new THREE.Mesh(s.post, s.steel); c.scale.set(4.2, postH, 4.2); c.position.set(0, postH / 2, -0.35); g.add(c);
      col.push([0, postH / 2, -0.35, 1.1, postH / 2, 1.1]);
      var cap = new THREE.Mesh(s.box, s.dark); cap.scale.set(w * 0.55, 0.5, 1.2); cap.position.set(0, postH - 0.1, -0.35); g.add(cap);
    }
    if (type === 'roof') {
      [-w * 0.3, w * 0.3].forEach(function (px) { var st = new THREE.Mesh(s.box, s.steel); st.scale.set(0.18, 0.18, Math.hypot(postH + h * 0.6, 3)); st.position.set(px, (postH + h * 0.6) / 2, -1.9); st.rotation.x = Math.atan2(3, postH + h * 0.6); g.add(st); });
      col.push([0, 0.4, -1.8, w * 0.32, 0.4, 1.6]);
    }
    if (type === 'wall') {
      [-w * 0.35, 0, w * 0.35].forEach(function (px) { var br = new THREE.Mesh(s.box, s.steel); br.scale.set(0.25, h * 0.8, 0.6); br.position.set(px, postH + h / 2, -0.75); g.add(br); });
    }
    var fz = type === 'wall' ? -0.35 : -0.35;
    var frame = new THREE.Mesh(s.box, s.dark); frame.scale.set(w + 0.6, h + 0.6, 0.45); frame.position.set(0, postH + h / 2, fz); g.add(frame);
    col.push([0, postH + h / 2, fz, w / 2 + 0.3, h / 2 + 0.3, 0.3]);
    if (type !== 'wall') { var walk = new THREE.Mesh(s.box, s.steel); walk.scale.set(w + 0.6, 0.12, 1.1); walk.position.set(0, postH - 0.15, 0.25); g.add(walk); col.push([0, postH - 0.15, 0.25, w / 2 + 0.3, 0.1, 0.55]); }
    var screen = new THREE.Mesh(s.plane, mediaMats[mediaIndex % mediaMats.length] || s.lampOn); screen.scale.set(w, h, 1); screen.position.set(0, postH + h / 2, -0.11); g.add(screen);
    var back = new THREE.Mesh(s.plane, s.backPanel); back.scale.set(w, h, 1); back.rotation.y = Math.PI; back.position.set(0, postH + h / 2, -0.59); g.add(back);
    var nl = Math.max(2, Math.round(w / 5));
    for (var i = 0; i < nl; i++) {
      var lx = -w / 2 + (i + 0.5) * w / nl;
      var arm = new THREE.Mesh(s.box, s.steel); arm.scale.set(0.08, 0.08, 1.0); arm.position.set(lx, postH + h + 0.45, 0.35); g.add(arm);
      var head = new THREE.Mesh(s.box, s.lampOn); head.scale.set(0.5, 0.16, 0.3); head.position.set(lx, postH + h + 0.4, 0.85); g.add(head);
      if (lights) { var wp = new THREE.Vector3(lx, postH + h + 0.4, 0.85).applyAxisAngle(new THREE.Vector3(0, 1, 0), heading); addLight(lights, x + wp.x, y + wp.y, z + wp.z, [255, 240, 205], 0.9, 'bill'); }
    }
    g.userData.screen = screen; g.userData.media = mediaIndex; g.userData.rrBillboard = true;
    g.userData.type = type; g.userData.colliders = col; g.userData.bodies = null; g.userData.w = w;
    return g;
  }
  // collision bodies (Rapier fixed boxes via the game API); added when the player is near, freed when far / disposed
  function addColliders(g) {
    var a = A(); if (!a.rrAddBox || g.userData.bodies || !g.userData.colliders) return;
    var th = g.rotation.y, cs = Math.cos(th), sn = Math.sin(th), p = g.position, out = [];
    g.userData.colliders.forEach(function (b) {
      try { var h = a.rrAddBox(p.x + b[0] * cs + b[2] * sn, p.y + b[1], p.z - b[0] * sn + b[2] * cs, b[3], b[4], b[5], th); if (h != null) out.push(h); } catch (e) { }
    });
    g.userData.bodies = out;
  }
  function removeColliders(g) {
    var a = A(), b = g && g.userData && g.userData.bodies; if (!b) return;
    b.forEach(function (h) { try { a.rrRemoveBody && a.rrRemoveBody(h); } catch (e) { } });
    g.userData.bodies = null;
  }
  function eachBillboard(fn) {
    cells.forEach(function (cell) { if (cell.obj) cell.obj.children.forEach(function (o) { if (o.userData.rrBillboard) fn(o); }); });
    if (extraGroup) extraGroup.children.forEach(function (o) { if (o.userData.rrBillboard) fn(o); });
    if (downtown) downtown.group.children.forEach(function (o) { if (o.userData && o.userData.rrBillboard) fn(o); });
  }
  // ground probe across a footprint: returns the ground height if the spot is open, flat ground (not a roof,
  // not under a bridge / tree / building, not water), else null.
  function footprintGround(x, z, heading, w, depth, ref, tol) {
    var a = A(); if (!a.groundY) return null;
    var cs = Math.cos(heading), sn = Math.sin(heading), lo = 1e9, hi = -1e9;
    var pts = [[0, 0], [-w / 2, 0], [w / 2, 0], [-w * 0.3, -depth], [w * 0.3, -depth], [-w * 0.3, depth], [w * 0.3, depth]];
    for (var i = 0; i < pts.length; i++) {
      var lx = pts[i][0], lz = pts[i][1], px = x + lx * cs + lz * sn, pz = z - lx * sn + lz * cs;
      var gHigh = a.groundY(px, pz, ref + 60); if (gHigh == null) return null;
      var gLow = a.groundY(px, pz, ref + 3); if (gLow == null || Math.abs(gHigh - gLow) > 0.6) return null; // something overhead
      lo = Math.min(lo, gHigh); hi = Math.max(hi, gHigh);
    }
    if (hi - lo > 1.1 || Math.abs(lo - ref) > tol) return null;
    var wl = a.waterLevel ? a.waterLevel(x, z) : null; if (wl != null && wl > lo - 0.3) return null;
    return lo;
  }
  // commercial / industrial only (never residential streets or gang hoods)
  var COMMERCIAL_POP = { 0: 1, 2: 1, 9: 1, 11: 1, 12: 1, 13: 1, 14: 1, 16: 1, 18: 1 };
  var COMMERCIAL_NAMES = /downtown|commerce|market|strip|airport|airstrip|industr|financial|docks|easter basin|vinewood|rodeo|temple|conference|verona mall|chinatown|calton|doherty|garcia|come-a-lot|starfish|pink swan|royal casino|caligula|four dragons|visage|camel|harry gold|redsands|blackfield|whitewood|prickle|greenglass|rockshore|julius|sobell|randolph|old venturas|roca escalante|las venturas|juniper|esplanade|ocean flats|marina|pershing|little mexico|unity|linden|emerald isle|yellow bell/i;
  var RESIDENTIAL_NAMES = /ganton|grove|idlewood|jefferson|glen park|east beach|los flores|el corona|playa del seville|richman|mulholland|palisades|paradiso|hashbury|kings|queens|willowfield|east los santos|las colinas|santa maria|verdant|beverly|fern ridge|blueberry|montgomery|dillimore|palomino|fort carson|bayside|angel pine|el quebrados|las barrancas|tierra robada|bone county|flint|whetstone|red county/i;
  var commCache = new Map();
  function commercialAt(x, z) {
    var key = Math.round(x / 40) + ',' + Math.round(z / 40);
    if (commCache.has(key)) return commCache.get(key);
    var ok = false;
    try {
      var info = A().rrZoneAt ? A().rrZoneAt(x, -z) : null;
      if (!info) ok = zoneAt(x, -z) === 'strip';
      else {
        var nm = [info.text, info.name, info.label].join(' ');
        var gang = (info.gangStrength || []).reduce(function (s2, v) { return s2 + (+v || 0); }, 0);
        if (gang > 0 || RESIDENTIAL_NAMES.test(nm)) ok = false;
        else ok = !!COMMERCIAL_POP[info.popType] || COMMERCIAL_NAMES.test(nm);
      }
    } catch (e) { ok = false; }
    commCache.set(key, ok); return ok;
  }
  // distance from a point to the road network (node pairs = segments)
  function roadSegments(nodes) {
    var segs = [];
    for (var i = 0; i < nodes.length; i++) for (var j = i + 1; j < nodes.length; j++) {
      var dx = nodes[j].x - nodes[i].x, dz = nodes[j].z - nodes[i].z, d2 = dx * dx + dz * dz;
      if (d2 > 1 && d2 < 2500) segs.push([nodes[i].x, nodes[i].z, dx, dz, d2]);
    }
    return segs;
  }
  function roadDist(segs, nodes, x, z) {
    var best = 1e9;
    for (var i = 0; i < segs.length; i++) { var s2 = segs[i], t = ((x - s2[0]) * s2[2] + (z - s2[1]) * s2[3]) / s2[4]; t = t < 0 ? 0 : t > 1 ? 1 : t; var ex = s2[0] + s2[2] * t - x, ez = s2[1] + s2[3] * t - z, d = ex * ex + ez * ez; if (d < best) best = d; }
    for (var k = 0; k < nodes.length; k++) { var dx = nodes[k].x - x, dz = nodes[k].z - z, d2 = dx * dx + dz * dz; if (d2 < best) best = d2; }
    return Math.sqrt(best);
  }
  function roadClear(segs, nodes, x, z, heading, w, minD) {
    var cs = Math.cos(heading), sn = Math.sin(heading);
    return roadDist(segs, nodes, x, z) >= minD && roadDist(segs, nodes, x - w / 2 * cs, z + w / 2 * sn) >= minD - 2 && roadDist(segs, nodes, x + w / 2 * cs, z - w / 2 * sn) >= minD - 2;
  }
  // walk away from the road until the ground steps up into a building: wall position + roof height
  function findBuilding(n, px, pz, sd, segs, nodes) {
    var a = A(); if (!a.groundY) return null;
    var prev = null;
    for (var off = 9; off <= 46; off += 1.5) {
      var x = n.x + px * off * sd, z = n.z + pz * off * sd, g = a.groundY(x, z, n.y + 90);
      if (g == null) return null;
      var high = g - n.y > 7;
      if (!high) { if (Math.abs(g - n.y) > 2.5) return null; prev = off; continue; }
      if (prev == null) return null;
      var lo = prev, hi2 = off; // refine the wall line
      for (var it = 0; it < 4; it++) { var mid = (lo + hi2) / 2, gm = a.groundY(n.x + px * mid * sd, n.z + pz * mid * sd, n.y + 90); if (gm != null && gm - n.y > 7) hi2 = mid; else lo = mid; }
      var g2 = a.groundY(n.x + px * (hi2 + 2) * sd, n.z + pz * (hi2 + 2) * sd, n.y + 90);
      if (g2 == null || Math.abs(g2 - g) > 2) return null;
      if (roadDist(segs, nodes, n.x + px * lo * sd, n.z + pz * lo * sd) < 7) return null;
      return { off: hi2, roofY: Math.min(g, g2) };
    }
    return null;
  }

  // instanced vegetation / lamps for a cell
  function instanced(geo, mat, mats) { var THREE = T(); if (!mats.length) return null; var im = new THREE.InstancedMesh(geo, mat, mats.length); for (var i = 0; i < mats.length; i++) im.setMatrixAt(i, mats[i]); im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); im.frustumCulled = true; return im; }
  function lampMatrices(x, y, z, yaw, out) { var THREE = T(); out.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), new THREE.Vector3(1, 1, 1))); }

  // ---------------------------------------------------------------- cell system
  var CELL = 200, cells = new Map(), queue = [], built = 0;
  function cellKey(i, j) { return i + ',' + j; }
  function roadDir(nodes, n) {
    var best = null, bd = 1e9;
    for (var i = 0; i < nodes.length; i++) { var o = nodes[i]; if (o === n) continue; var dx = o.x - n.x, dz = o.z - n.z, d = dx * dx + dz * dz; if (d > 4 && d < 1600 && d < bd) { bd = d; best = o; } }
    if (!best) return null; var l = Math.sqrt(bd); return { x: (best.x - n.x) / l, z: (best.z - n.z) / l };
  }
  function clearOf(nodes, x, z, minD) { var m2 = minD * minD; for (var i = 0; i < nodes.length; i++) { var dx = nodes[i].x - x, dz = nodes[i].z - z; if (dx * dx + dz * dz < m2) return false; } return true; }
  function groundOk(x, z, ref, tol) { var a = A(); if (!a.groundY) return null; var g = a.groundY(x, z, ref + 35); if (g == null || Math.abs(g - ref) > tol) return null; var wl = a.waterLevel ? a.waterLevel(x, z) : null; if (wl != null && wl > g - 0.3) return null; return g; }
  function spaced(list, x, z, d) { for (var i = 0; i < list.length; i++) { var dx = list[i][0] - x, dz = list[i][1] - z; if (dx * dx + dz * dz < d * d) return false; } return true; }

  function buildCell(i, j) {
    var THREE = T(), s = shared(), a = A();
    var cx = (i + 0.5) * CELL, cy = (j + 0.5) * CELL; // SA coords of the centre
    var zone = zoneAt(cx, cy), Z = ZONE[zone];
    var cell = { i: i, j: j, obj: null, lights: [], zone: zone };
    if (!Z || !a.roadNodesNear) return cell;
    var nodes = a.roadNodesNear(cx, -cy, CELL * 0.75, 80) || [];
    nodes = nodes.filter(function (n) { return n.x >= i * CELL && n.x < (i + 1) * CELL && -n.z >= j * CELL && -n.z < (j + 1) * CELL; });
    if (!nodes.length) { cell.empty = true; return cell; }
    var r = rng(hash2(i, j)), g = new THREE.Group(); g.name = 'rr-world-cell:' + i + ',' + j;
    var used = [], dens = Math.max(0, CFG.density == null ? 1 : +CFG.density);
    var lamps = [], vegCount = 0, vegMax = Z.rural ? 0 : 6 + Math.round(Z.shrubs);
    var order = nodes.slice().sort(function () { return r() - 0.5; });
    var nBill = OPT.billboards && CFG.enabled ? Math.round(Z.bill * dens * (0.6 + r() * 0.8)) : 0;
    // v13: neon signs / tubes are primitive models -> removed from street dressing
    // rural: fractional chance per cell (roughly one board every 3 cells along roads)
    if (Z.rural) nBill = (OPT.billboards && CFG.enabled && CFG.ruralBillboards !== false && r() < Z.bill * dens) ? 1 : 0;
    // v13: small towns out in the country (Fort Carson, Palomino Creek, Angel Pine, Bayside...) get city-style boards too
    var town = false;
    if (Z.rural && OPT.billboards && CFG.enabled) { for (var tq = 0; tq < Math.min(4, nodes.length) && !town; tq++) { try { town = !!commercialAt(nodes[tq].x, nodes[tq].z); } catch (e) { } } if (town) nBill = Math.max(nBill, Math.round(1.2 * dens * (0.6 + r() * 0.8))); }
    var vegApi = window.RRGrove && window.RRGrove.vegObject; // user .glb bush / hedge only (never primitives)
    var segs = nBill > 0 ? roadSegments(nodes) : [];
    // v9: billboards only on commercial ground, away from the road, never floating; typed + solid
    var placeBillboard = function (n, px, pz, side) {
      if (Z.rural && !town) return placeRural(n, px, pz, side);
      if (!commercialAt(n.x, n.z)) return false;
      var roll = r(), type = roll < 0.22 ? 'wall' : roll < 0.4 ? 'roof' : roll < 0.68 ? 'oneLeg' : 'twoLeg';
      var w = 12 + Math.round(r() * 6), h = w / 2, media = Math.floor(r() * 1e6), bb = null;
      for (var t = 0; t < 2 && !bb; t++) {
        var sd = t ? -side : side, face = Math.atan2(-px * sd, -pz * sd);
        if (type === 'wall' || type === 'roof') {
          var fb = findBuilding(n, px, pz, sd, segs, nodes); if (!fb) continue;
          if (type === 'wall') {
            var off = fb.off - 1.1, x = n.x + px * off * sd, z = n.z + pz * off * sd;
            var base = A().groundY(x, z, n.y + 4); if (base == null || Math.abs(base - n.y) > 2.5) continue;
            var lift = Math.min(fb.roofY - base - h - 1.2, 3.5 + r() * 4); if (lift < 2.6) continue;
            if (!spaced(used, x, z, 40)) continue;
            bb = billboard(x, base, z, face, w, h, lift, media, CFG.lights ? cell.lights : null, 'wall'); used.push([x, z]);
          } else {
            var off2 = fb.off + 3.5, x2 = n.x + px * off2 * sd, z2 = n.z + pz * off2 * sd;
            var deep = A().groundY(n.x + px * (fb.off + 8) * sd, n.z + pz * (fb.off + 8) * sd, fb.roofY + 40);
            var here = A().groundY(x2, z2, fb.roofY + 40);
            if (deep == null || here == null || Math.abs(deep - fb.roofY) > 1 || Math.abs(here - fb.roofY) > 1) continue;
            if (fb.roofY - n.y > 45 || !spaced(used, x2, z2, 40)) continue;
            bb = billboard(x2, here, z2, face, w, h, 2 + r() * 1.5, media, CFG.lights ? cell.lights : null, 'roof'); used.push([x2, z2]);
          }
        } else {
          var off3 = 17 + r() * 7, x3 = n.x + px * off3 * sd, z3 = n.z + pz * off3 * sd;
          if (!spaced(used, x3, z3, 40) || !roadClear(segs, nodes, x3, z3, face, w, 12)) continue;
          var gy = footprintGround(x3, z3, face, w, type === 'oneLeg' ? 1.5 : 2.5, n.y, 3); if (gy == null) continue;
          var hh = type === 'oneLeg' ? 9 + r() * 5 : 6 + r() * 4;
          bb = billboard(x3, gy, z3, face, w, h, hh, media, CFG.lights ? cell.lights : null, type); used.push([x3, z3]);
        }
      }
      if (!bb) return false;
      g.add(bb); addColliders(bb); return true;
    };
    // v13 countryside / highway board: classic roadside two-leg or monopole, set well back from the road,
    // only on open flat ground (footprint probe), no lights, never on residential gang streets.
    var placeRural = function (n, px, pz, side) {
      if (segs.length < 1) return false;
      try { var info = a.rrZoneAt ? a.rrZoneAt(n.x, -n.z) : null; if (info && RESIDENTIAL_NAMES.test([info.text, info.name, info.label].join(' ')) && (info.gangStrength || []).some(function (v) { return +v > 0; })) return false; } catch (e) { }
      var type = r() < 0.5 ? 'oneLeg' : 'twoLeg', w = 12 + Math.round(r() * 4), h = w / 2;
      for (var t = 0; t < 2; t++) {
        var sd = t ? -side : side, face = Math.atan2(-px * sd, -pz * sd), off = 20 + r() * 8;
        var x = n.x + px * off * sd, z = n.z + pz * off * sd;
        if (!roadClear(segs, nodes, x, z, face, w, 13)) continue;
        var gy = footprintGround(x, z, face, w, 2.5, n.y, 2.5); if (gy == null) continue;
        var bb = billboard(x, gy, z, face, w, h, type === 'oneLeg' ? 10 + r() * 4 : 6 + r() * 3, Math.floor(r() * 1e6), null, type);
        used.push([x, z]); g.add(bb); addColliders(bb); return true;
      }
      return false;
    };
    order.forEach(function (n, k) {
      var d = roadDir(nodes, n); if (!d) return;
      var px = -d.z, pz = d.x, side = r() < 0.5 ? 1 : -1;
      var tryPlace = function (off, tol, clear, spacing) {
        for (var t = 0; t < 2; t++) {
          var sd = t ? -side : side, x = n.x + px * off * sd, z = n.z + pz * off * sd;
          if (!clearOf(nodes, x, z, clear) || !spaced(used, x, z, spacing)) continue;
          var gy = groundOk(x, z, n.y, tol); if (gy == null) continue;
          used.push([x, z]); return { x: x, y: gy, z: z, face: Math.atan2(-px * sd, -pz * sd) };
        }
        return null;
      };
      if (nBill > 0 && placeBillboard(n, px, pz, side)) { nBill--; return; }
      if (OPT.vegetation && vegApi && vegCount < vegMax && k % 2 === 0) { var sp = tryPlace(9 + r() * 5, 0.8, 6.5, 6); if (sp) { var vo = vegApi(sp.x, sp.y, sp.z, r() * 6.283, 'bush'); if (vo) { g.add(vo); vegCount++; } } }
    });
    if (Z.lamps && OPT.lamps) {
      var lampSpots = [];
      nodes.forEach(function (n) {
        var d = roadDir(nodes, n); if (!d) return; var px = -d.z, pz = d.x;
        [1, -1].forEach(function (sd) {
          var x = n.x + px * 8.5 * sd, z = n.z + pz * 8.5 * sd;
          if (!spaced(lampSpots, x, z, 26) || !clearOf(nodes, x, z, 6.5)) return;
          var gy = groundOk(x, z, n.y, 1.5); if (gy == null) return;
          lampSpots.push([x, z]); var yaw = Math.atan2(-px * sd, -pz * sd);
          lampMatrices(x, gy, z, yaw, lamps);
          addLight(cell.lights, x + Math.sin(yaw) * 2.4, gy + 8.7, z + Math.cos(yaw) * 2.4, [255, 214, 150], 1.4, 'lamp');
        });
      });
    }
    [instanced(s.lampPole, s.steel, lamps), instanced(s.lampArm, s.steel, lamps), instanced(s.lampHead, s.lampOn, lamps)].forEach(function (im) { if (im) g.add(im); });
    cell.obj = g; addToScene(g);
    return cell;
  }
  function disposeCell(cell) {
    if (!cell.obj) return; removeFromScene(cell.obj);
    cell.obj.children.forEach(function (o) { if (o.userData && o.userData.rrBillboard) removeColliders(o); });
    cell.obj.traverse(function (o) { if (o.isInstancedMesh) o.dispose(); else if (o.userData && o.userData.rrOwnGeo && o.geometry) o.geometry.dispose(); });
    cell.obj.clear(); // drop every reference so GC can reclaim the cell (shared geometry / materials stay)
    cell.obj = null; cell.lights = [];
  }
  function addToScene(o) { try { var sc = W().render.scene; sc.add(o); o.updateMatrixWorld(true); } catch (e) { console.warn('[RR world] scene add', e); } }
  function removeFromScene(o) { if (o.parent) o.parent.remove(o); }

  // extraSpots (hand-placed billboards)
  var extraGroup = null;
  function buildExtras() {
    var THREE = T(); if (extraGroup) { extraGroup.children.forEach(removeColliders); removeFromScene(extraGroup); extraGroup = null; }
    extraGroup = new THREE.Group(); extraGroup.name = 'rr-world-extra-billboards'; extraGroup.userData.lights = [];
    (CFG.extraSpots || []).forEach(function (sp, k) {
      if (sp == null || typeof sp.x !== 'number' || typeof sp.y !== 'number') return;
      var gy = typeof sp.z === 'number' ? sp.z : (A().groundY ? A().groundY(sp.x, -sp.y, 400) : null);
      if (gy == null) { extraGroup.userData.pending = true; return; }
      var size = sp.size || [14, 7];
      var eb = billboard(sp.x, gy, -sp.y, (sp.heading || 0) * Math.PI / 180, size[0], size[1], sp.height || 10, sp.media != null ? sp.media : k, CFG.lights ? extraGroup.userData.lights : null, sp.type || 'twoLeg');
      extraGroup.add(eb); if (sp.solid !== false) addColliders(eb);
    });
    addToScene(extraGroup);
  }

  // v13: Downtown Bayside (primitive towers / island / bridge) removed - geometric models are gone.
  var downtown = null, DT_H = 9;
  function setupDowntown() { /* removed in v13 */ }

  // ---------------------------------------------------------------- per-frame / periodic update
  var lastScan = 0, lastRotate = 0, rotSlot = 0, entered = false, extrasTried = 0;
  function playerSA() { try { var p = A().position && A().position(); if (p) return { x: p.x, y: -p.z, h: p.y }; } catch (e) { } return null; }
  function tick(now) {
    try {
      var a = A(); if (!a.isStarted || !a.isStarted() || !T()) return;
      shared();
      if (!mediaMats.length) return; // waiting for config
      var t = performance.now();
      var n = night();
      // lamp heads / neon brightness by night
      var day = 1 - n;
      S.lampOn.color.setRGB(0.55 + 0.45 * n, 0.52 + 0.42 * n, 0.45 + 0.32 * n);
      for (var q = 0; q < mediaMats.length; q++) { var c = 0.82 + 0.18 * n; mediaMats[q].color.setRGB(c, c, c); }
      if (downtown) downtown.winMats.forEach(function (wm) { wm.emissiveIntensity = n * 1.1; });
      void day;
      // rotate ads
      if (t - lastRotate > (CFG.rotateSeconds || 20) * 1000) { lastRotate = t; rotSlot++; rotateAds(); }
      // cell scan
      if (t - lastScan > 700) { lastScan = t; scan(); }
      // videos: play only when a billboard using them is visible nearby
      // v13: at most CFG.maxVideos decode at once; idle ones are unloaded (frees the decoder + frame memory)
      var playing = 0, maxV = CFG.maxVideos == null ? 2 : CFG.maxVideos;
      videos.slice().sort(function (a1, b1) { return b1.used - a1.used; }).forEach(function (o) {
        var want = o.used > 0 && playing < maxV;
        if (want) { playing++; o.idle = 0; if (!o.v.getAttribute('src')) { o.v.src = o.v.dataset.src; o.v.preload = 'auto'; } if (o.v.paused) { var pr = o.v.play(); if (pr && pr.catch) pr.catch(function () { }); } }
        else { if (!o.v.paused) o.v.pause(); if (o.v.getAttribute('src') && ++o.idle > 600) { try { o.v.removeAttribute('src'); o.v.load(); } catch (e) { } } }
      });
    } catch (e) { console.warn('[RR world] tick', e); }
  }
  function rotateAds() {
    var count = mediaMats.length; if (!count) return;
    videos.forEach(function (o) { o.used = 0; });
    var p = playerSA();
    var each = function (bb) {
      var screen = bb.userData.screen; var mi = (bb.userData.media + rotSlot) % count; screen.material = mediaMats[mi];
      var map = mediaMats[mi].map; if (map && map.userData && map.userData.video && p) { var wp = bb.position; if (Math.hypot(wp.x - p.x, -wp.z - p.y) < (CFG.drawDistance || 420)) videos.forEach(function (o) { if (o.v === map.userData.video) o.used++; }); }
    };
    cells.forEach(function (cell) { if (cell.obj) cell.obj.children.forEach(function (o) { if (o.userData.rrBillboard) each(o); }); });
    if (extraGroup) extraGroup.children.forEach(function (o) { if (o.userData.rrBillboard) each(o); });
    if (downtown) downtown.group.traverse(function (o) { if (o.userData && o.userData.rrBillboard) each(o); });
  }
  function scan() {
    var p = playerSA(); if (!p) return;
    var ci = Math.floor(p.x / CELL), cj = Math.floor(p.y / CELL), rad = Math.max(1, Math.ceil((CFG.drawDistance || 420) / CELL));
    // build the nearest missing cell (one per scan to keep frames smooth)
    var bestKey = null, bestD = 1e9;
    for (var di = -rad; di <= rad; di++) for (var dj = -rad; dj <= rad; dj++) {
      var key = cellKey(ci + di, cj + dj), d = di * di + dj * dj; if (d > rad * rad + 1) continue;
      var cell = cells.get(key);
      if (!cell) { var cxm = (ci + di + 0.5) * CELL, cym = (cj + dj + 0.5) * CELL; if (!zoneAt(cxm, cym) || zoneAt(cxm, cym) === 'downtown' || (zoneAt(cxm, cym) === 'rural' && !OPT.billboards && !OPT.vegetation)) { cells.set(key, { i: ci + di, j: cj + dj, obj: null, lights: [], zone: null }); continue; } if (d < bestD) { bestD = d; bestKey = [ci + di, cj + dj]; } }
      else if (cell.empty && cell.retry !== undefined && performance.now() > cell.retry && d < bestD) { bestD = d; bestKey = [ci + di, cj + dj]; }
    }
    if (bestKey) { var c = buildCell(bestKey[0], bestKey[1]); if (c.empty) c.retry = performance.now() + 15000; cells.set(cellKey(bestKey[0], bestKey[1]), c); built++; }
    // drop far cells
    cells.forEach(function (cell, key) { var dd = Math.max(Math.abs(cell.i - ci), Math.abs(cell.j - cj)); if (dd > rad + 2) { disposeCell(cell); cells.delete(key); } });
    // extra spots need ground collision streamed in
    if (extraGroup && extraGroup.userData.pending && performance.now() - extrasTried > 10000) { extrasTried = performance.now(); buildExtras(); }
  }
  function rebuildAll() { cells.forEach(disposeCell); cells.clear(); buildExtras(); }

  // ---------------------------------------------------------------- terminal
  function gotoDowntown(air) {
    if (!downtown) { toast('Downtown Bayside was removed in v13 (it was built from geometric models).', 'warn'); return false; }
    var s = downtown.site; var p = air ? { x: s.x - 200, y: s.y + 430 } : { x: s.x, y: s.y - 120 };
    try { if (R() && R().teleport) R().teleport(p.x, p.y, DT_H + 1.5); else A().teleport(p.x, p.y, DT_H + 1.5); } catch (e) { A().teleport && A().teleport(p.x, p.y, DT_H + 1.5); }
    return true;
  }
  var termTries = 0;
  (function regTerm() {
    var t = window.RRTerminal; if (!t || !t.cmd) { if (termTries++ < 120) setTimeout(regTerm, 500); return; }
    t.cmd('goto downtown', 'goto downtown|airstrip|bridge', 'Travel to Downtown Bayside, the new city district', function (args) {
      var w = String(args[0] || 'downtown').toLowerCase();
      if (w === 'downtown' || w === 'bayside' || w === 'airstrip' || w === 'air' || w === 'bridge') { t.print('Downtown Bayside was removed in v13 (it was built from geometric models).', 'm'); return; }
      var loc = R() && R().findLoc ? R().findLoc(w) : null; if (loc) { R().teleport(loc.x, loc.y, loc.z); t.print('Teleported to ' + loc.name, 'ok'); } else t.print('Unknown place. Try: goto downtown | airstrip | bridge', 'e');
    });
    t.cmd('world', 'world [status|reload|billboards|vegetation|lamps on|off]', 'World dressing: billboards, your .glb greenery, street lamps', function (args) {
      var a0 = String(args[0] || 'status').toLowerCase();
      if (a0 === 'reload') { loadConfig().then(function () { buildExtras(); rebuildAll(); t.print('billboards.json reloaded.', 'ok'); }); return; }
      if (a0 === 'neon') { t.print('Neon signs were removed in v13 (geometric models). Billboards, lamps and your .glb greenery stay.', 'm'); return; }
      if (a0 in OPT) { var on = !/^(off|0|false|no)$/i.test(args[1] || 'on'); OPT[a0] = on; saveOpts(); rebuildAll(); t.print(a0 + ' ' + (on ? 'on' : 'off'), 'ok'); return; }
      var lit = 0; cells.forEach(function (c) { lit += c.lights.length; });
      t.print('cells ' + cells.size + ' · media ' + mediaMats.length + ' · lights ' + lit + ' · veg ' + (window.RRGrove && window.RRGrove.vegReady ? window.RRGrove.vegReady() : 'n/a'), 'm');
      t.print('options ' + JSON.stringify(OPT), 'm');
      t.print('rural boards ' + (CFG.ruralBillboards !== false ? 'on' : 'off') + ' · videos decoding ' + videos.filter(function (o) { return !o.v.paused; }).length + '/' + (CFG.maxVideos == null ? 2 : CFG.maxVideos) + ' · image textures ' + Object.keys(imgCache).length, 'm');
    });
  })();

  // ---------------------------------------------------------------- boot
  var startAt = performance.now();
  function boot() {
    if (!T()) { window.addEventListener('rr-three-ready', boot, { once: true }); return; }
    loadConfig().then(function () { var ready = function () { if (A().isStarted && A().isStarted()) buildExtras(); else setTimeout(ready, 1500); }; ready(); });
    if (window.RRLights) window.RRLights.add(lightProvider);
    if (window.RRCustom && window.RRCustom.onFrame) window.RRCustom.onFrame(tick);
    else { var prev = window.__WG_tick; window.__WG_tick = function (x, y) { if (prev) prev(x, y); tick(x); }; }
  }
  if (window.__WG) boot(); else window.addEventListener('webgta:ready', boot, { once: true });

  window.RRWorld = {
    version: '13', config: CFG, options: OPT, zoneAt: zoneAt, cells: cells,
    downtown: function () { return downtown; }, gotoDowntown: gotoDowntown, reload: function () { return loadConfig().then(rebuildAll); },
    rebuild: rebuildAll, billboard: billboard,
    // v13 memory: drop every built cell except the ones right around the player (used by rr-mem's guard)
    trim: function (keep) {
      var p = playerSA(); var n = 0; keep = keep == null ? 1 : keep;
      cells.forEach(function (cell, key) { var far = !p || Math.max(Math.abs(cell.i - Math.floor(p.x / CELL)), Math.abs(cell.j - Math.floor(p.y / CELL))) > keep; if (far) { if (cell.obj) n++; disposeCell(cell); cells.delete(key); } });
      return n;
    }
  };
})();
