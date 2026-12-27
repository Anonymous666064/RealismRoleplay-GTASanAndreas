/* Realism Roleplay: Ultimate Systems v5 (FiveM HUD, dashboard, fuel, RP, jobs, radio, peds, GLB)
 * - GTA V style pause menu (Esc): MAP, CHARACTERS, VEHICLES, STATS, SETTINGS, GAME
 * - Character switch wheel (hold Alt) + character picker
 * - Smartphone (P)
 * - Smooth engine: dynamic resolution, pixel-ratio cap, shadow throttling,
 *   view distance + fog, game held while menus are open
 * - RAGE terminal (Backquote)
 * Uses RRUI / RRPhone / RRPause / __RR_PERF from the RealismRoleplay-sa engine
 * when they are loaded, and falls back to window.__WG_API.
 * Vehicles come only from this file or the RR config (no player imports).
 *
 * v7.0 FAIR PLAY BUILD: chatbox (T or /) replaces the terminal, players can only
 * change their own graphics, no spawning, teleporting, money or god mode, dev tools
 * locked (DEV_BUILD below), one dark theme for every window.
 */
(function () {
  'use strict';
  if (window.__RR_ULTIMATE) return;
  var U = (window.__RR_ULTIMATE = { version: '7.9' });
  // v7.7: overlay timers rest while the tab is hidden (the game itself stops drawing then anyway)
  var setInterval = function (fn, ms) { var a = [].slice.call(arguments, 2); return window.setInterval(function () { if (document.hidden && (ms || 0) < 5000) return; fn.apply(null, a); }, ms); };
  // ---------- v7.6 memory helpers ----------
  var TEXKEYS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap', 'bumpMap', 'specularMap', 'lightMap', 'clearcoatMap', 'clearcoatNormalMap', 'clearcoatRoughnessMap', 'transmissionMap', 'thicknessMap', 'sheenColorMap', 'sheenRoughnessMap', 'specularIntensityMap', 'specularColorMap', 'iridescenceMap', 'iridescenceThicknessMap', 'anisotropyMap'];
  // frees GPU memory of an object tree; parts marked __rrShared (shared with a cached model) are left alone
  U.freeObject = function (o, skipShared) {
    if (!o) return; var st = [o], seenM = new Set();
    while (st.length) {
      var n = st.pop(); if (!n) continue;
      if (skipShared && n !== o && n.userData && n.userData.__rrShared) continue;
      try { if (n.geometry && n.geometry.dispose) n.geometry.dispose(); } catch (e) {}
      var ms = n.material ? (Array.isArray(n.material) ? n.material : [n.material]) : [];
      ms.forEach(function (m) { if (!m || seenM.has(m)) return; seenM.add(m); TEXKEYS.forEach(function (k) { try { if (m[k] && m[k].dispose) m[k].dispose(); } catch (e) {} }); try { m.dispose(); } catch (e) {} });
      if (n.children) for (var i = 0; i < n.children.length; i++) st.push(n.children[i]);
    }
  };
  function texMax() { var p = (typeof store !== 'undefined' && store && store.preset) || 'medium'; if (p === 'auto') p = 'medium'; return p === 'ultra' ? 1024 : p === 'high' || p === 'medium' ? 512 : 256; }
  function shrinkTex(t, max, seen, imgs) {
    if (!t || !t.isTexture || seen.has(t)) return; seen.add(t);
    var im = t.image; if (!im || typeof document === 'undefined') return;
    if (imgs.has(im)) { t.image = imgs.get(im); t.anisotropy = 1; t.needsUpdate = true; return; } // textures sharing one picture
    if (!im.width || !im.height) return;
    var w = im.width, h = im.height, k = Math.min(1, max / Math.max(w, h)); t.anisotropy = 1; if (k >= 1) return;
    var cw = Math.max(1, Math.round(w * k)), ch = Math.max(1, Math.round(h * k));
    try { var c = document.createElement('canvas'); c.width = cw; c.height = ch; c.getContext('2d').drawImage(im, 0, 0, cw, ch); imgs.set(im, c); try { if (im.close) im.close(); } catch (e) {} t.image = c; t.needsUpdate = true; } catch (e) {}
  }
  function dropTex(t) { try { if (t && t.dispose) t.dispose(); } catch (e) {} }
  // a custom car .glb: textures shrunk to 256-1024 px, glass/clearcoat materials swapped for standard ones
  // (glass "transmission" makes three.js draw the whole world a second time every frame)
  U.slimModel = function (root, T) {
    if (!root || !T) return; var max = texMax(), seen = new Set(), imgs = new Map(), lowEnd = max <= 256, swapped = new Map(), stats = { tex: 0, mats: 0 };
    root.traverse(function (o) {
      if (!o.isMesh) return; o.castShadow = false; o.receiveShadow = false;
      var arr = Array.isArray(o.material), ms = arr ? o.material.slice() : [o.material];
      for (var i = 0; i < ms.length; i++) {
        var m = ms[i]; if (!m) continue;
        if (swapped.has(m)) { ms[i] = swapped.get(m); continue; }
        var n = m;
        if (m.isMeshPhysicalMaterial && max < 1024) {
          n = new T.MeshStandardMaterial();
          ['name', 'map', 'normalMap', 'roughness', 'metalness', 'roughnessMap', 'metalnessMap', 'aoMap', 'aoMapIntensity', 'emissiveMap', 'emissiveIntensity', 'alphaMap', 'opacity', 'transparent', 'alphaTest', 'side', 'vertexColors', 'envMap', 'envMapIntensity', 'depthWrite', 'flatShading', 'visible'].forEach(function (k) { if (m[k] !== undefined) n[k] = m[k]; });
          if (m.color) n.color.copy(m.color); if (m.emissive) n.emissive.copy(m.emissive); if (m.normalScale) n.normalScale.copy(m.normalScale);
          if (m.transmission > 0) { n.transparent = true; n.opacity = Math.min(n.opacity, 0.4); n.depthWrite = false; n.roughness = Math.min(n.roughness, 0.15); }
          ['clearcoatMap', 'clearcoatNormalMap', 'clearcoatRoughnessMap', 'transmissionMap', 'thicknessMap', 'sheenColorMap', 'sheenRoughnessMap', 'specularIntensityMap', 'specularColorMap', 'iridescenceMap', 'iridescenceThicknessMap', 'anisotropyMap'].forEach(function (k) { if (m[k] && TEXKEYS.indexOf(k) >= 0) dropTex(m[k]); });
          n.userData = m.userData; try { m.dispose(); } catch (e) {} stats.mats++;
        }
        if (lowEnd) { ['normalMap', 'roughnessMap', 'metalnessMap', 'aoMap'].forEach(function (k) { if (n[k]) { dropTex(n[k]); n[k] = null; } }); n.needsUpdate = true; }
        TEXKEYS.forEach(function (k) { if (n[k] && n[k].isTexture && !seen.has(n[k])) { shrinkTex(n[k], max, seen, imgs); stats.tex++; } });
        swapped.set(m, n); ms[i] = n;
      }
      o.material = arr ? ms : ms[0];
    });
    root.userData.__rrSlim = stats;
    return stats;
  };
  // v7.0: developer tools (F2 spawner, F4 adjust, dev commands, admin menus) exist only when this is true.
  // Keep it false in every build you give to players.
  var DEV_BUILD = false;
  // v7.2: developer access. Only the SHA-256 of the key is in this file, never the key itself.
  // Unlocking lasts until the game is closed (never saved). This is an offline game, so this keeps
  // players out of the dev tools; it is not protection against someone editing the files.
  var DEV_UNLOCKED = false;
  var DEV_KEY_HASH = '0ff20302534764d0699c97dbfaa3915511395b21997b072f2ff7374808b6d213';
  function sha256hex(str) {
    var K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
    var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var b = unescape(encodeURIComponent(str)), bytes = [], i;
    for (i = 0; i < b.length; i++) bytes.push(b.charCodeAt(i));
    var bl = bytes.length * 8; bytes.push(0x80); while (bytes.length % 64 !== 56) bytes.push(0);
    for (i = 7; i >= 0; i--) bytes.push(i > 3 ? 0 : (bl >>> (i * 8)) & 255);
    function r(x, n) { return (x >>> n) | (x << (32 - n)); }
    for (var o = 0; o < bytes.length; o += 64) {
      var w = [], a = H[0], bb = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (i = 0; i < 64; i++) {
        if (i < 16) w[i] = (bytes[o + i * 4] << 24) | (bytes[o + i * 4 + 1] << 16) | (bytes[o + i * 4 + 2] << 8) | bytes[o + i * 4 + 3];
        else { var s0 = r(w[i - 15], 7) ^ r(w[i - 15], 18) ^ (w[i - 15] >>> 3), s1 = r(w[i - 2], 17) ^ r(w[i - 2], 19) ^ (w[i - 2] >>> 10); w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0; }
        var t1 = (h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0, t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & bb) ^ (a & c) ^ (bb & c))) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = bb; bb = a; a = (t1 + t2) | 0;
      }
      H[0] = (H[0] + a) | 0; H[1] = (H[1] + bb) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0; H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
    }
    return H.map(function (x) { return ('00000000' + (x >>> 0).toString(16)).slice(-8); }).join('');
  }
  // true when the text is exactly "/dev secret_key(<the key>)"
  function devKeyOk(text) {
    var m = /^\/dev\s+secret_key\(\s*([^)\s]+)\s*\)\s*$/i.exec(String(text || '').trim());
    return !!m && sha256hex(m[1]) === DEV_KEY_HASH;
  }

  // ---------- storage ----------
  var LS = 'rr_ultimate_v4';
  var store = (function () {
    try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { return {}; }
  })();
  function save() { try { localStorage.setItem(LS, JSON.stringify(store)); } catch (e) {} }
  function opt(k, d) { return store[k] === undefined ? d : store[k]; }

  // ---------- host bridges ----------
  function RR() { return window.RRUI || null; }
  function api() {
    var r = RR();
    if (r && typeof r.api === 'function') {
      try { var a = r.api(); if (a) return a; } catch (e) {}
    }
    return window.__WG_API || null;
  }
  // Calls the first function that exists on obj. Returns {ok, v} or null when none exists.
  function call(obj, names, args) {
    if (!obj) return null;
    for (var i = 0; i < names.length; i++) {
      var f = obj[names[i]];
      if (typeof f === 'function') {
        try { return { ok: true, v: f.apply(obj, args || []) }; }
        catch (e) { log('Error in ' + names[i] + ': ' + e.message); return { ok: false }; }
      }
    }
    return null;
  }
  function started() {
    var a = api();
    if (a && typeof a.isStarted === 'function') { try { return !!a.isStarted(); } catch (e) { return false; } }
    return !!gameCanvas();
  }
  // v5.9: when the RRUI / __WG_API layer is missing, the engine's own renderer (window.__RR.render) is used
  function eng() { try { var x = window.__RR; return x && x.render; } catch (e) { return null; } }
  function renderer() { var a = api(), r = a && a.renderer; if (r) return r; var e = eng(); return e && e.renderer; }
  function camera() { var a = api(), c = a && a.camera; if (c) return c; var e = eng(); return e && e.camera; }
  function scene() { var a = api(), c = a && a.scene; if (c) return c; var e = eng(); return e && e.scene; }
  function gameCanvas() {
    var r = renderer();
    if (r && r.domElement) return r.domElement;
    return document.querySelector('canvas');
  }
  function playerPos() {
    if (typeof V5 !== "undefined" && V5.ready()) { var q5 = V5.pos(); if (q5) return q5; }
    var a = api(); if (!a) return null;
    var p = call(a, ['getPlayerPosition', 'getPosition']);
    var v = p && p.ok ? p.v : (a.player && (a.player.position || (a.player.mesh && a.player.mesh.position)));
    if (!v) return null;
    if (Array.isArray(v)) return { x: +v[0], y: +v[1], z: +v[2] };
    return { x: +v.x || 0, y: +v.y || 0, z: +v.z || 0 };
  }

  // ---------- helpers ----------
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function rrFree(o) {
    if (!o) return; try { if (o.parent) o.parent.remove(o); } catch (e) {}
    try { o.traverse(function (m) { if (m.geometry && m.geometry.dispose) m.geometry.dispose(); var mt = m.material; (Array.isArray(mt) ? mt : mt ? [mt] : []).forEach(function (x) { if (x && x.dispose) x.dispose(); }); }); } catch (e) {}
  }
  function css(id, text) {
    if (document.getElementById(id)) return;
    var s = el('style'); s.id = id; s.textContent = text; document.head.appendChild(s);
  }
  function money(n) { return '$' + Math.round(n || 0).toLocaleString('en-US'); }
  function cash() {
    if (typeof V5 !== "undefined" && V5.ready() && V5.money() != null) return V5.money();
    var r = RR();
    if (r && typeof r.cash === 'function') { try { return r.cash(); } catch (e) {} }
    return opt('cash', 5000);
  }
  var DAYS = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
  function clock() {
    var a = api(), t = call(a, ['getGameTime', 'getTime']);
    var d = new Date();
    if (t && t.ok && typeof t.v === 'number' && t.v >= 0 && t.v < 24) {
      var h = Math.floor(t.v), m = Math.floor((t.v - h) * 60);
      return { day: DAYS[d.getDay()], time: pad(h) + ':' + pad(m) };
    }
    return { day: DAYS[d.getDay()], time: pad(d.getHours()) + ':' + pad(d.getMinutes()) };
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function typing(e) {
    var t = e.target;
    if (!t || t === document.body) return false;
    if (t.id === 'rrv-term-in') return false;
    return t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable;
  }
  // v5.8: tell the engine an overlay took the mouse, so it doesn't pause and show its own menu
  var unlockQuiet = 0;
  function releasePointer() { unlockQuiet = performance.now() + 1500; try { if (document.pointerLockElement) { if (typeof window.__RR_RELEASE_LOCK === 'function') window.__RR_RELEASE_LOCK(); else document.exitPointerLock(); } } catch (e) {} }
  function capturePointer() {
    var c = gameCanvas();
    if (!c || !c.requestPointerLock) return;
    try { var p = c.requestPointerLock(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
  }

  // ---------- notification feed (GTA V style, bottom-left) ----------
  var feed;
  function toast(msg, title) {
    if (!document.body) return;
    if (!feed) { feed = el('div'); feed.id = 'rrv-feed'; document.body.appendChild(feed); }
    var n = el('div', 'n');
    if (title) n.appendChild(el('b', null, title));
    n.appendChild(el('span', null, msg));
    feed.appendChild(n);
    while (feed.children.length > 4) feed.removeChild(feed.firstChild);
    setTimeout(function () { n.classList.add('out'); }, 4200);
    setTimeout(function () { if (n.parentNode) n.parentNode.removeChild(n); }, 4700);
  }
  U.toast = toast;

  // ---------- overlay stack ----------
  var top = null; // 'pause' | 'phone' | 'term' | 'wheel' | null
  var held = false;
  function hold(on) {
    if (on === held) return;
    held = on;
    var a = api();
    if (on) { if (!call(a, ['pause'])) call(a, ['setPaused'], [true]); }
    else { if (!call(a, ['resume'])) call(a, ['setPaused'], [false]); }
    Perf.menuDim(on);
  }

  // =====================================================================
  // DATA: characters, vehicles, locations
  // =====================================================================
  var DEFAULT_CHARS = [
    { id: 'cj', name: 'Carl "CJ" Johnson', short: 'CJ', skin: 0, color: '#2e9e3f', bio: 'Back on Grove Street. Family first.' },
    { id: 'sweet', name: 'Sean "Sweet" Johnson', short: 'SWEET', skin: 270, color: '#e08a16', bio: 'Leader of the Grove Street Families.' },
    { id: 'smoke', name: 'Melvin "Big Smoke" Harris', short: 'SMOKE', skin: 269, color: '#2f6fd6', bio: 'Always hungry, always scheming.' },
    { id: 'ryder', name: 'Lance "Ryder" Wilson', short: 'RYDER', skin: 271, color: '#8e44ad', bio: 'Grove Street, for better or worse.' }
  ];
  function characters() {
    var rp = window.RRPause;
    if (rp && Array.isArray(rp.characters) && rp.characters.length) {
      return rp.characters.map(function (c, i) {
        var d = DEFAULT_CHARS[i % DEFAULT_CHARS.length];
        var name = (c && (c.name || c.label || c.id)) || d.name;
        return {
          id: String((c && (c.id || c.key || c.name)) || d.id),
          name: name, short: String(name).split(' ')[0].toUpperCase(),
          skin: c && (c.skin != null ? c.skin : c.model != null ? c.model : d.skin),
          color: (c && c.color) || d.color, bio: (c && (c.bio || c.desc)) || '', rr: c
        };
      });
    }
    return DEFAULT_CHARS;
  }
  function activeChar() {
    var list = characters(), id = opt('char', list[0].id);
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return list[0];
  }
  function switchCharacter(idOrName) {
    if (typeof V5 !== "undefined" && V5.ready()) return V5.ped(idOrName);
    var list = characters(), q = String(idOrName || '').toLowerCase(), c = null;
    for (var i = 0; i < list.length; i++) {
      if (list[i].id.toLowerCase() === q || list[i].short.toLowerCase() === q || list[i].name.toLowerCase().indexOf(q) >= 0) { c = list[i]; break; }
    }
    if (!c) { toast('No character called "' + idOrName + '".'); return false; }
    store.char = c.id; save();
    var a = api(), done = false;
    var r1 = call(window.RRPause, ['setCharacter', 'switchCharacter', 'select'], [c.id]);
    if (r1 && r1.ok) done = true;
    if (!done && c.skin != null) {
      var r2 = call(a, ['setSkin', 'setPlayerSkin', 'setPlayerModel', 'setCharacter'], [c.skin]);
      if (r2 && r2.ok) done = true;
      else { var r3 = a && call(a.player, ['setSkin', 'setModel'], [c.skin]); if (r3 && r3.ok) done = true; }
    }
    try { window.dispatchEvent(new CustomEvent('rr:character', { detail: { id: c.id, skin: c.skin, name: c.name } })); } catch (e) {}
    if (done) toast('Now playing as ' + c.name + '.', 'CHARACTER');
    else toast(c.name + ' selected. This build has no skin hook yet, so the model stays the same.', 'CHARACTER');
    log('Character: ' + c.name + (done ? '' : ' (no skin hook in this build)'));
    return done;
  }
  window.switchCharacter = switchCharacter;

  // Fixed vehicle list (config only; players cannot add their own).
  var VEHICLES = [
    [411, 'infernus', 'Infernus', 'Super'], [541, 'bullet', 'Bullet', 'Super'], [451, 'turismo', 'Turismo', 'Super'],
    [415, 'cheetah', 'Cheetah', 'Sports'], [429, 'banshee', 'Banshee', 'Sports'], [402, 'buffalo', 'Buffalo', 'Muscle'],
    [560, 'sultan', 'Sultan', 'Sedan'], [562, 'elegy', 'Elegy', 'Sports'], [492, 'greenwoo', 'Greenwood', 'Sedan'],
    [567, 'savanna', 'Savanna', 'Lowrider'], [536, 'blade', 'Blade', 'Lowrider'], [400, 'landstal', 'Landstalker', 'SUV'],
    [522, 'nrg500', 'NRG-500', 'Bike'], [468, 'sanchez', 'Sanchez', 'Bike'], [487, 'maverick', 'Maverick', 'Helicopter'],
    [596, 'copcarla', 'Police LS', 'Emergency'], [416, 'ambulan', 'Ambulance', 'Emergency'], [407, 'firetruk', 'Fire Truck', 'Emergency']
  ];
  function vehicles() {
    var r = RR(), ids = null;
    if (r && typeof r.spawnableIds === 'function') { try { ids = r.spawnableIds(); } catch (e) {} }
    if (ids && ids.length) {
      var byId = {}; VEHICLES.forEach(function (v) { byId[v[0]] = v; });
      return ids.slice(0, 120).map(function (id) { return byId[id] || [id, String(id), 'Vehicle ' + id, 'RR']; });
    }
    return VEHICLES;
  }
  function spawnVehicle(q) {
    if (typeof V5 !== "undefined" && V5.ready()) return V5.spawn(q);
    var list = vehicles(), v = null, s = String(q == null ? '' : q).toLowerCase();
    for (var i = 0; i < list.length; i++) {
      if (String(list[i][0]) === s || list[i][1] === s || list[i][2].toLowerCase() === s) { v = list[i]; break; }
    }
    if (!v) { toast('That vehicle is not in the game config.'); log('Unknown vehicle: ' + q); return false; }
    var r = RR();
    if (r && typeof r.spawnBusy === 'function') { try { if (r.spawnBusy()) { toast('Spawner busy, try again.'); return false; } } catch (e) {} }
    var res = null;
    if (r && typeof r.spawn === 'function') res = call(r, ['spawn'], [v[0]]);
    if (!res) res = call(api(), ['spawnVehicle', 'spawn'], [v[1]]);
    if (res && res.ok) { toast(v[2] + ' delivered.', 'VEHICLE'); log('Spawned ' + v[2]); return true; }
    toast('Could not spawn ' + v[2] + ': no spawn hook found.');
    log('No spawn hook (RRUI.spawn / __WG_API.spawnVehicle).');
    return false;
  }
  // v7.0: no window.spawnVehicle: vehicles come from the dealership and jobs only.

  // v7.0: the only way to get a car out: one you bought at the dealership, 60 s cooldown.
  var lastDelivery = 0;
  function ownedCars() { return opt('ownedCars', []) || []; }
  function deliverOwned(x) {
    var d = U.dealer; if (!d || typeof d.deliver !== 'function') { toast('Vehicle delivery is not ready yet.', 'GARAGE'); return false; }
    var wait = Math.ceil((lastDelivery + 60000 - Date.now()) / 1000);
    if (wait > 0) { toast('Your mechanic is busy. Try again in ' + wait + 's.', 'GARAGE'); return false; }
    lastDelivery = Date.now(); d.deliver(x); return true;
  }
  // San Andreas world coordinates (x, y, z). Untested against this engine's axes.
  var PLACES = [
    ['Grove Street', 'Los Santos', 2495, -1687, 14], ['Los Santos Airport', 'Los Santos', 1682, -2286, 14],
    ['Vinewood', 'Los Santos', 1022, -1033, 32], ['Santa Maria Beach', 'Los Santos', 368, -1838, 8],
    ['Downtown San Fierro', 'San Fierro', -1981, 883, 45], ['Doherty Garage', 'San Fierro', -2026, 156, 29],
    ['The Strip', 'Las Venturas', 2027, 1008, 11], ['Mount Chiliad', 'Countryside', -2324, -1638, 484],
    ['Area 69', 'Desert', 214, 1822, 18]
  ];
  function teleport(x, y, z) {
    if (typeof V5 !== "undefined" && V5.ready()) return V5.tp(x, y, z);
    var a = api();
    var r = call(a, ['teleport', 'setPlayerPosition'], [x, y, z]);
    if (r && r.ok) { log('Teleported to ' + x + ' ' + y + ' ' + z); return true; }
    toast('Fast travel is not available in this build.'); return false;
  }

  // =====================================================================
  // ENGINE / PERFORMANCE
  // =====================================================================
  var PRESETS = {
    // v7.6: lighter presets (render size never above 1x the screen except ultra, shorter view distance, no texture re-uploads)
    potato: { scale: 0.5, maxDpr: 1, far: 450, shadow: 0, target: 30, tex: 256, eng: { effects: 'low', drawDistance: 15, density: 'low', carReflections: false, shadows: false } },
    low: { scale: 0.7, maxDpr: 1, far: 700, shadow: 0, target: 30, tex: 256, eng: { effects: 'low', drawDistance: 30, density: 'low', carReflections: false, shadows: false } },
    medium: { scale: 0.85, maxDpr: 1, far: 1100, shadow: 0, target: 45, tex: 512, eng: { effects: 'medium', drawDistance: 50, density: 'medium', carReflections: false, shadows: false } },
    high: { scale: 1, maxDpr: 1, far: 1700, shadow: 3, target: 60, aniso: 2, tex: 512, eng: { effects: 'high', drawDistance: 65, density: 'medium', carReflections: false, shadows: true } },
    ultra: { scale: 1, maxDpr: 1.5, far: 3000, shadow: 1, target: 60, aniso: 8, shadowSize: 2048, tex: 1024, eng: { effects: 'high', drawDistance: 70, density: 'full', carReflections: true, shadows: true } }
  };
  var PRESET_NAMES = ['auto', 'potato', 'low', 'medium', 'high', 'ultra'];
  function autoPreset() {
    var cores = navigator.hardwareConcurrency || 4, mem = navigator.deviceMemory || 4;
    var mobile = /Android|iPhone|iPad|CrOS/i.test(navigator.userAgent);
    if (cores <= 2 || mem <= 2) return 'potato';
    if (cores <= 4 || mem <= 4 || mobile) return 'low';
    if (cores <= 8) return 'medium';
    return 'high';
  }

  var Perf = (function () {
    var cfg = null, name = 'auto', scale = 1, applied = -1, dimmed = false;
    var frames = 0, acc = 0, last = 0, slowWins = 0, fastWins = 0, cooldown = 0;
    var fps = 0, ms = 0, shadowTick = 0, hud = null, hooked = false;

    function preset(n) {
      if (PRESET_NAMES.indexOf(n) < 0) return false;
      name = n; store.preset = n; save();
      cfg = PRESETS[n === 'auto' ? autoPreset() : n];
      scale = Math.min(cfg.scale, opt('maxScale', 1));
      var rp = window.__RR_PERF;
      if (rp) call(rp, ['setPreset', 'preset', 'apply'], [n === 'auto' ? autoPreset() : n]);
      // v6.1: a preset you pick stays put: the game's own automatic quality and the dynamic resolution are switched off
      window.__RR_QLOCK = n !== 'auto';
      // v7.6: the game's own effects, draw distance, traffic density, car reflections and shadows follow the preset (keyboard and mouse too)
      try { var gx6 = window.__RR_GFX, pc = PRESETS[n === 'auto' ? autoPreset() : n]; window.__RR_DESK_Q = true; if (gx6 && gx6.raw && pc && pc.eng) gx6.raw(pc.eng); } catch (e) {}
      if (window.__RR_GFX && window.__RR_GFX.raw) { applyAll(); return true; }
      try { var gx = window.__RR_GFX; if (gx && n !== 'auto') { var nm = gx.names ? gx.names() : []; var want = n === 'ultra' || n === 'high' ? 'high' : n === 'medium' ? 'medium' : 'low'; if (nm.indexOf(want) >= 0) gx.set(want); } } catch (e) {}
      applyAll();
      return true;
    }
    function dpr() { return Math.min(window.devicePixelRatio || 1, cfg.maxDpr); }
    function applyScale(force) {
      var r = renderer(); if (!r || !r.setPixelRatio) return;
      var want = dpr() * (dimmed ? Math.max(0.4, scale * 0.6) : scale);
      want = Math.round(want * 100) / 100;
      if (force || Math.abs(want - applied) > 0.02) { r.setPixelRatio(want); applied = want; }
    }
    function applyFar() {
      var c = camera(), far = opt('far', cfg.far);
      if (c && typeof c.updateProjectionMatrix === 'function') { c.far = far; c.updateProjectionMatrix(); }
      var s = scene();
      if (s && s.fog && typeof s.fog.far === 'number') {
        s.fog.far = Math.min(s.fog.far > 0 ? Math.max(s.fog.far, far * 0.95) : far * 0.95, far * 0.95);
        if (s.fog.near > s.fog.far * 0.8) s.fog.near = s.fog.far * 0.5;
      }
    }
    function applyShadow() {
      var r = renderer(); if (!r || !r.shadowMap) return;
      r.shadowMap.autoUpdate = cfg.shadow === 1;
      if (cfg.shadow !== 1) r.shadowMap.needsUpdate = true; // one refresh, then throttled
    }
    function applyAll() {
      if (!cfg || !renderer()) return;
      applyScale(true); applyFar(); applyShadow(); try { Gfx.apply(cfg, name); } catch (e) {}
      var r = renderer();
      if (r && !hooked && r.domElement) {
        hooked = true;
        r.domElement.addEventListener('webglcontextlost', function (e) {
          e.preventDefault(); toast('Graphics reset by the browser. Recovering...', 'ENGINE');
        }, false);
        r.domElement.addEventListener('webglcontextrestored', function () { applied = -1; applyAll(); }, false);
      }
    }
    function tick(now) {
      requestAnimationFrame(tick);
      if (!last) { last = now; return; }
      var dt = now - last; last = now;
      if (dt > 250 || document.hidden) return; // tab switch, ignore
      acc += dt; frames++;
      // Shadow throttling: refresh every N frames instead of every frame.
      if (cfg && cfg.shadow > 1) {
        var r = renderer();
        if (r && r.shadowMap && ++shadowTick >= cfg.shadow) { shadowTick = 0; r.shadowMap.needsUpdate = true; }
      }
      if (frames < 45) return;
      ms = acc / frames; fps = 1000 / ms; acc = 0; frames = 0;
      if (hud) hud.textContent = Math.round(fps) + ' FPS  ' + ms.toFixed(1) + ' ms  x' + scale.toFixed(2);
      if (!cfg || name !== 'auto' || !opt('dynres', true) || held || !started()) return;
      var budget = 1000 / opt('target', cfg.target);
      if (cooldown > 0) { cooldown--; return; }
      if (ms > budget * 1.15) { slowWins++; fastWins = 0; } else if (ms < budget * 0.8) { fastWins++; slowWins = 0; } else { slowWins = fastWins = 0; }
      var maxS = Math.min(1, opt('maxScale', 1));
      if (slowWins >= 3 && scale > 0.7) { scale = Math.max(0.7, scale * 0.94); slowWins = 0; cooldown = 4; applyScale(); }
      else if (fastWins >= 5 && scale < maxS) { scale = Math.min(maxS, scale * 1.05); fastWins = 0; cooldown = 2; applyScale(); }
    }
    function showFps(on) {
      store.fps = !!on; save();
      if (on && !hud) { hud = el('div'); hud.id = 'rrv-fps'; hud.textContent = '-- FPS'; document.body.appendChild(hud); }
      if (!on && hud) { hud.parentNode.removeChild(hud); hud = null; }
    }
    function start() {
      if (!store.v76gfx) { store.v76gfx = 1; var op = opt('preset', 'high'); if (op === 'high' || op === 'ultra' || op === 'auto') store.preset = 'medium'; save(); }
      if (!store.v61gfx) { store.v61gfx = 1; if (opt('preset', 'auto') === 'auto') store.preset = 'high'; save(); } // v6.1: auto made the picture blurry over time; start on a fixed preset
      preset(opt('preset', 'high'));
      if (opt('fps', false)) showFps(true);
      requestAnimationFrame(tick);
      // Re-apply once the renderer exists / after resizes (setSize keeps pixel ratio, but some games reset it).
      var tries = 0, iv = setInterval(function () { if (renderer()) { applyAll(); clearInterval(iv); } else if (++tries > 120) clearInterval(iv); }, 500);
      window.addEventListener('resize', function () { setTimeout(function () { applyScale(true); }, 50); });
    }
    return {
      start: start, preset: preset, showFps: showFps, applyAll: applyAll,
      menuDim: function (on) { /* v7.7: no resolution change while a menu or the chat is open */ },
      name: function () { return name; }, scale: function () { return scale; },
      setMaxScale: function (v) { store.maxScale = v; save(); scale = Math.min(scale, v); applyScale(); },
      setFar: function (v) { store.far = v; save(); applyFar(); },
      fps: function () { return fps; }, ms: function () { return ms; },
      info: function () { var r = renderer(); return r && r.info ? r.info : null; }
    };
  })();
  U.perf = Perf;
  // ---------- v6.1 graphics + texture manager ----------
  // Keeps the preset you picked: sharper textures (anisotropic + trilinear filtering, done a few at a time so it
  // never stutters), crisper sun shadows on high/ultra, and a status readout (gfx in the terminal).
  var Gfx = (function () {
    var G = { cfg: null, name: 'auto', fixed: 0, lights: 0, seen: 0 }, done = new WeakSet(), stack = [], restAt = 0, lightDone = new WeakSet();
    var KEYS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap', 'bumpMap', 'specularMap', 'lightMap', 'envMap'];
    function maxA() { var r = renderer(); try { return r && r.capabilities && r.capabilities.getMaxAnisotropy ? r.capabilities.getMaxAnisotropy() : 1; } catch (e) { return 1; } }
    function want() { var c = G.cfg; if (!c) return 1; var a = c.aniso || (G.name === 'medium' ? 4 : 1); return Math.max(1, Math.min(maxA(), +opt('rrAniso', a) || a)); }
    G.apply = function (cfg, name) { G.cfg = cfg; G.name = name; done = new WeakSet(); lightDone = new WeakSet(); stack = []; restAt = 0; };
    function fixTex(t, A, budget) {
      if (!t || !t.isTexture || done.has(t)) return 0; done.add(t);
      if (t.isRenderTargetTexture || t.isVideoTexture || t.isCanvasTexture || t.isDepthTexture || t.isCubeTexture) return 0;
      var mip = t.generateMipmaps || (t.mipmaps && t.mipmaps.length > 1); if (!mip) return 0;
      var ch = false;
      if (A > 1 && (t.anisotropy || 1) < A) { t.anisotropy = A; ch = true; }
      if (A > 1 && t.minFilter === 1007) { t.minFilter = 1008; ch = true; } // LinearMipmapNearest -> trilinear
      if (ch && budget > 0) { t.needsUpdate = true; G.fixed++; return 1; }
      if (ch) done.delete(t);
      return 0;
    }
    function fixMat(m, A, b) {
      var n = 0; if (!m) return 0;
      for (var i = 0; i < KEYS.length; i++) if (m[KEYS[i]]) n += fixTex(m[KEYS[i]], A, b - n);
      var u = m.uniforms; if (u) for (var k in u) { var v = u[k] && u[k].value; if (v && v.isTexture) n += fixTex(v, A, b - n); else if (Array.isArray(v)) for (var j = 0; j < v.length && j < 8; j++) if (v[j] && v[j].isTexture) n += fixTex(v[j], A, b - n); }
      return n;
    }
    function fixLight(o) {
      if (lightDone.has(o)) return; lightDone.add(o);
      var sz = G.cfg && G.cfg.shadowSize; if (!sz || !o.castShadow || !o.shadow || !o.shadow.mapSize) return;
      sz = Math.min(sz, +opt('rrShadowSize', sz) || sz); var r = renderer(), mx = r && r.capabilities ? r.capabilities.maxTextureSize : 4096; sz = Math.min(sz, mx || 4096);
      if (o.shadow.mapSize.x >= sz) return;
      o.shadow.mapSize.set(sz, sz); if (o.shadow.map) { try { o.shadow.map.dispose(); } catch (e) {} o.shadow.map = null; } G.lights++;
    }
    G.step = function () {
      var sc = scene(); if (!sc || !G.cfg || !started()) return;
      if (want() <= 1 && !G.cfg.shadowSize) return; // v7.6
      if (!stack.length) { if (performance.now() < restAt) return; stack = [sc]; }
      var A = want(), budget = 24, nodes = 0;
      while (stack.length && nodes < 1200 && budget > 0) {
        var o = stack.pop(); nodes++; G.seen++;
        if (o.isLight) fixLight(o);
        var m = o.material; if (m) { if (Array.isArray(m)) { for (var i = 0; i < m.length; i++) budget -= fixMat(m[i], A, budget); } else budget -= fixMat(m, A, budget); }
        var c = o.children; if (c) for (var j = 0; j < c.length; j++) stack.push(c[j]);
      }
      if (!stack.length) restAt = performance.now() + 3000;
    };
    G.status = function () {
      var r = renderer(), inf = r && r.info, pr = r && r.getPixelRatio ? r.getPixelRatio() : '?';
      return 'Graphics: ' + Perf.name() + (window.__RR_QLOCK ? ' (locked: no automatic lowering)' : ' (auto: may lower resolution when the frame rate drops, never under 70%)') +
        '\nPixel ratio ' + pr + ' | textures sharpened ' + G.fixed + ' (filtering x' + want() + ') | shadow maps upgraded ' + G.lights +
        (inf ? '\nDraw calls ' + inf.render.calls + ' | triangles ' + inf.render.triangles + ' | textures in memory ' + inf.memory.textures + ' | meshes ' + inf.memory.geometries : '') +
        '\ngfx aniso <1-16> | gfx shadows <1024|2048|4096> | settings: pause menu > Graphics (pick Ultra to lock it)';
    };
    G.cmd = function (p) {
      if (p[1] === 'aniso' && isFinite(+p[2])) { store.rrAniso = Math.max(1, Math.min(16, +p[2])); save(); G.apply(G.cfg, G.name); return 'Texture filtering x' + store.rrAniso + '.'; }
      if (p[1] === 'shadows' && isFinite(+p[2])) { store.rrShadowSize = Math.max(512, Math.min(4096, +p[2])); save(); G.apply(G.cfg, G.name); return 'Shadow map size ' + store.rrShadowSize + ' (high and ultra).'; }
      return G.status();
    };
    setInterval(function () { try { G.step(); } catch (e) { if (!G.err) { G.err = 1; log('gfx: ' + e.message); } } }, 120);
    return G;
  })();
  U.gfx = Gfx;
  // ---------- v7.7 distance culling ----------
  // Small objects far from the camera are left out of the picture (they cost a draw call each and are a few pixels).
  // Done with the camera layer, so the game's own show/hide decisions are untouched. /cull to see or change it.
  var Cull = (function () {
    var C = { hidden: 0, checked: 0, passMs: 0 }, stack = [], off = new Set(), t0 = 0, D = 120, cam = null, cx = 0, cy = 0, cz = 0;
    var DIST = { potato: 65, low: 85, medium: 115, high: 160, ultra: 230 };
    function on() { return opt('cull', true) !== false; }
    function dist() { var n = Perf.name(); if (n === 'auto') n = autoPreset(); return Math.max(40, +opt('cullDist', DIST[n] || 115) || 115); }
    function cameraNow() { var x = window.__RR, c = x && x.render && x.render.camera; return c || camera(); }
    function sceneNow() { var x = window.__RR, sc = x && x.render && x.render.scene; return sc || scene(); }
    function hide(o) { var L = o.layers; if (!L || off.has(o) || !(L.mask & 1)) return; L.mask = (L.mask & ~1) | (1 << 30); off.add(o); }
    function show(o) { if (!off.has(o)) return; var L = o.layers; L.mask = (L.mask | 1) & ~(1 << 30); off.delete(o); }
    C.showAll = function () { off.forEach(function (o) { try { o.layers.mask = (o.layers.mask | 1) & ~(1 << 30); } catch (e) {} }); off.clear(); C.hidden = 0; };
    function check(o) {
      if (!(o.isMesh || o.isLine || o.isPoints) || o.isInstancedMesh || o.isSprite) return;
      if (o.userData && o.userData.rrKeep) return;
      var mt = o.material; if (mt && (Array.isArray(mt) ? mt.some(function (m) { return m && (m.transparent || m.blending === 2); }) : (mt.transparent || mt.blending === 2))) return;  // markers, lights, glow: always drawn
      var g = o.geometry; if (!g) return;
      if (!g.boundingSphere) { var pa = g.attributes && g.attributes.position; if (!pa || pa.count > 30000) return; try { g.computeBoundingSphere(); } catch (e) { return; } }
      var bs = g.boundingSphere; if (!bs || !isFinite(bs.radius)) return;
      var e = o.matrixWorld.elements, sc = Math.max(Math.hypot(e[0], e[1], e[2]), Math.hypot(e[4], e[5], e[6]), Math.hypot(e[8], e[9], e[10]));
      var r = bs.radius * sc;
      if (r > 25) { show(o); return; }                                    // buildings, ground, big things: never
      var c = bs.center, wx = e[0] * c.x + e[4] * c.y + e[8] * c.z + e[12], wy = e[1] * c.x + e[5] * c.y + e[9] * c.z + e[13], wz = e[2] * c.x + e[6] * c.y + e[10] * c.z + e[14];
      var d = Math.hypot(wx - cx, wy - cy, wz - cz) - r, lim = D * Math.max(0.5, Math.min(1.6, r / 4));
      if (d > lim) hide(o); else if (d < lim * 0.9) show(o);
    }
    C.step = function () {
      if (!on()) { if (off.size) C.showAll(); return; }
      if (!started()) return;
      var sc = sceneNow(), cm = cameraNow(); if (!sc || !cm || !cm.matrixWorld) return;
      var t = performance.now();
      if (!stack.length) {
        if (t0 && t - t0 < 250) return;
        if (t0) { C.passMs = Math.round(t - t0); off.forEach(function (o) { if (!o.parent) off.delete(o); }); C.hidden = off.size; }
        t0 = t; stack = [sc]; D = dist(); cam = cm; var m = cm.matrixWorld.elements; cx = m[12]; cy = m[13]; cz = m[14];
      }
      var n = 0;
      while (stack.length && n < 4000) {
        var o = stack.pop(); n++;
        if (!o || o.visible === false) continue;
        try { check(o); } catch (e) {}
        var ch = o.children; if (ch) for (var j = 0; j < ch.length; j++) stack.push(ch[j]);
        if ((n & 511) === 0 && performance.now() - t > 2) break;            // never more than about 2 ms per step
      }
      C.checked = n;
    };
    C.cmd = function (p) {
      if (p[1] === 'off') { store.cull = false; save(); C.showAll(); return 'Distance culling off.'; }
      if (p[1] === 'on') { store.cull = true; save(); return 'Distance culling on.'; }
      if (isFinite(+p[1]) && +p[1] > 0) { store.cullDist = Math.max(40, Math.min(600, +p[1])); save(); return 'Small objects now drawn up to about ' + store.cullDist + ' m.'; }
      var r = renderer(), inf = r && r.info;
      return 'Distance culling ' + (on() ? 'on' : 'off') + ': small objects drawn up to about ' + dist() + ' m, ' + C.hidden + ' far objects skipped' +
        (inf ? '\nDraw calls ' + inf.render.calls + ' | triangles ' + inf.render.triangles : '') + '\n/cull on | off | <metres> (40-600)';
    };
    setInterval(function () { try { C.step(); } catch (e) { if (!C.err) { C.err = 1; log('cull: ' + e.message); } } }, 50);
    return C;
  })();
  U.cull = Cull;
  // v6.1: which side of the road traffic drives on. Default US (keep right). custom/game.json: "trafficSide": "us" or "game"
  var Traffic = (function () {
    var T = {};
    T.side = function () { return window.__RR_TRAFFIC_SIDE === 'game' ? 'game' : 'us'; };
    T.apply = function (cfg) { var v = cfg && String(cfg.trafficSide || '').toLowerCase(); window.__RR_TRAFFIC_SIDE = (v === 'game' || v === 'uk' || v === 'left') ? 'game' : 'us'; return T.side(); };
    T.status = function () { return 'Traffic drives on the ' + (T.side() === 'us' ? 'right (US)' : 'game\'s original side') + '. Set "trafficSide" in custom/game.json ("us" or "game"), then config reload.'; };
    window.__RR_TRAFFIC_SIDE = window.__RR_TRAFFIC_SIDE || 'us';
    return T;
  })();
  U.traffic = Traffic;
  // ---------- v5.5 population + draw distance controller ----------
  // Needs the game's __WG_API bridge (added by installer v5.5). Lowers traffic, pedestrians and
  // draw distance when the frame rate drops, and raises them again when there is headroom.
  var Pop = (function () {
    var FIX = { low: { cars: 0.35, peds: 0.4, draw: 0.6 }, medium: { cars: 0.6, peds: 0.65, draw: 0.8 }, high: { cars: 1, peds: 1, draw: 1 } };
    var cur = 0.8, draw = 0.9, mode = opt('traffic', 'auto');
    function bridge() { var a = window.__WG_API; if (!a) return null; if (!a.population) a.population = { cars: 1, peds: 1 }; return a; }
    function apply() {
      var a = bridge(); if (!a) return;
      if (window.__RR_SAOFF) { a.population.cars = 0; a.population.peds = 0; return; } // v8.1: in New York, San Andreas traffic and people are off
      var t = mode === 'auto' ? (Perf.name() !== 'auto' ? FIX.high : null) : FIX[mode];
      a.population.cars = t ? t.cars : cur;
      a.population.peds = t ? t.peds : Math.min(1, cur + 0.1);
      var d = t ? t.draw : draw;
      if (typeof a.setDrawScale === 'function' && Math.abs(d - (a._rrDraw || 0)) > 0.04) { try { a.setDrawScale(d); a._rrDraw = d; } catch (e) {} }
    }
    function step() {
      if (mode === 'auto' && started() && !held && !document.hidden && Perf.name() === 'auto') {
        var f = Perf.fps(), target = 30;
        if (f) {
          if (f < target * 0.85) { cur = Math.max(0.3, cur - 0.1); if (Perf.scale() <= 0.5) draw = Math.max(0.55, draw - 0.05); }
          else if (f > target * 1.3) { cur = Math.min(1, cur + 0.05); draw = Math.min(1, draw + 0.03); }
        }
      }
      apply();
    }
    function set(m) { if (m !== 'auto' && !FIX[m]) return false; mode = m; store.traffic = m; save(); apply(); return true; }
    function status() { var a = window.__WG_API; return 'traffic ' + mode + (a && a.population ? ', cars x' + a.population.cars.toFixed(2) + ', peds x' + a.population.peds.toFixed(2) : ', game bridge missing') + ', draw x' + (mode === 'auto' ? draw : FIX[mode].draw).toFixed(2); }
    setInterval(step, 2000);
    return { set: set, status: status, apply: apply };
  })();
  U.pop = Pop;
  window.applyGFX = function (type, val) {
    var r = renderer(), v = parseFloat(val);
    if (!r || isNaN(v)) return;
    if (type === 'exposure') { r.toneMappingExposure = v; store.exposure = v; save(); }
    if (type === 'distance') Perf.setFar(v);
    if (type === 'scale') Perf.setMaxScale(Math.max(0.4, Math.min(1, v)));
  };

  // =====================================================================
  // STYLES
  // =====================================================================
  function styles() {
    css('rrv-css', [
      '#rrv-pause,#rrv-phone,#rrv-wheel,#rrv-term,#rrv-feed,#rrv-fps{font-family:"Chalet","Helvetica Neue",Arial,sans-serif;-webkit-user-select:none;user-select:none;box-sizing:border-box}',
      '#rrv-pause *,#rrv-phone *,#rrv-wheel *{box-sizing:border-box}',
      // ---- pause ----
      '#rrv-pause{position:fixed;inset:0;z-index:99990;display:none;color:#fff;background:linear-gradient(180deg,rgba(10,16,28,.82),rgba(4,8,14,.9));padding:5.5vh 9vw 4vh;flex-direction:column}',
      '#rrv-pause.blur{-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px)}',
      '#rrv-pause.on{display:flex;animation:rrvIn .18s ease-out}',
      '@keyframes rrvIn{from{opacity:0}to{opacity:1}}',
      '#rrv-pause .hdr{display:flex;justify-content:space-between;align-items:flex-end;margin-bottom:1.6vh}',
      '#rrv-pause .ttl{font:italic 900 46px "Pricedown","Arial Black",Impact,sans-serif;letter-spacing:-1px;text-shadow:0 3px 10px rgba(0,0,0,.7);line-height:1}',
      '#rrv-pause .info{text-align:right;font-size:15px;line-height:1.35;text-shadow:0 1px 3px #000}',
      '#rrv-pause .info .who{font-size:20px;font-weight:700;text-transform:uppercase}',
      '#rrv-pause .info .cash{color:#72cc72;font-weight:700}',
      '#rrv-pause .tabs{display:flex;gap:3px;margin-bottom:6px}',
      '#rrv-pause .tab{flex:1;text-align:center;padding:11px 6px 9px;font-size:15px;font-weight:700;letter-spacing:.04em;background:rgba(0,0,0,.72);border-top:4px solid transparent;cursor:pointer;white-space:nowrap}',
      '#rrv-pause .tab:hover{background:rgba(40,40,40,.85)}',
      '#rrv-pause .tab.on{background:#fff;color:#000;border-top-color:var(--rrv-acc,#2e9e3f)}',
      '#rrv-pause .body{flex:1;display:flex;gap:6px;min-height:0}',
      '#rrv-pause .list{width:36%;min-width:260px;overflow-y:auto;background:rgba(0,0,0,.55);scrollbar-width:none}',
      '#rrv-pause .list::-webkit-scrollbar{display:none}',
      '#rrv-pause .row{display:flex;justify-content:space-between;align-items:center;height:38px;padding:0 14px;font-size:15px;background:rgba(0,0,0,.35);border-bottom:1px solid rgba(255,255,255,.04);cursor:pointer}',
      '#rrv-pause .row.on{background:#fff;color:#000}',
      '#rrv-pause .row .val{font-weight:700;opacity:.9}',
      '#rrv-pause .row.opt .val:before{content:"\\2039  ";opacity:.6}#rrv-pause .row.opt .val:after{content:"  \\203A";opacity:.6}',
      '#rrv-pause .row.dis{opacity:.45}',
      '#rrv-pause .pane{flex:1;background:rgba(0,0,0,.55);padding:22px 26px;overflow:hidden;display:flex;flex-direction:column}',
      '#rrv-pause .pane h2{margin:0 0 6px;font-size:26px;font-weight:800;text-transform:uppercase}',
      '#rrv-pause .pane p{margin:0 0 14px;font-size:15px;line-height:1.45;opacity:.85}',
      '#rrv-pause .pane canvas{flex:1;width:100%;min-height:0;background:#0b2a3d;border:1px solid rgba(255,255,255,.12)}',
      '#rrv-pause .portrait{width:150px;height:150px;border-radius:50%;display:flex;align-items:center;justify-content:center;font:italic 900 46px "Arial Black",Impact,sans-serif;border:4px solid #fff;margin-bottom:16px;box-shadow:0 6px 24px rgba(0,0,0,.6)}',
      '#rrv-pause .bar{height:10px;background:rgba(255,255,255,.15);margin:4px 0 12px}#rrv-pause .bar i{display:block;height:100%;background:var(--rrv-acc,#2e9e3f)}',
      '#rrv-pause .help{display:flex;justify-content:flex-end;gap:18px;margin-top:10px;font-size:14px;text-shadow:0 1px 2px #000}',
      '#rrv-pause .help kbd{display:inline-block;min-width:24px;padding:2px 6px;margin-right:6px;background:#fff;color:#000;border-radius:3px;font:700 12px Arial,sans-serif;text-align:center}',
      // ---- feed ----
      '#rrv-feed{position:fixed;left:24px;bottom:230px;width:300px;z-index:99995;display:flex;flex-direction:column;gap:6px;pointer-events:none}',
      '#rrv-feed .n{background:rgba(0,0,0,.82);color:#fff;padding:9px 12px;font-size:14px;line-height:1.35;border-left:4px solid var(--rrv-acc,#2e9e3f);transition:opacity .4s,transform .4s;animation:rrvIn .2s}',
      '#rrv-feed .n.out{opacity:0;transform:translateX(-20px)}#rrv-feed b{display:block;font-size:12px;letter-spacing:.08em;opacity:.75}',
      '#rrv-fps{position:fixed;top:8px;right:10px;z-index:99996;background:rgba(0,0,0,.6);color:#9f9;font:12px monospace;padding:3px 7px;pointer-events:none}',
      // ---- wheel ----
      '#rrv-wheel{position:fixed;inset:0;z-index:99992;display:none;align-items:center;justify-content:center;background:radial-gradient(circle,rgba(0,0,0,.25),rgba(0,0,0,.65));pointer-events:none}',
      '#rrv-wheel.on{display:flex}#rrv-wheel .ring{position:relative;width:340px;height:340px}',
      '#rrv-wheel .slot{position:absolute;width:120px;height:120px;border-radius:50%;display:flex;flex-direction:column;align-items:center;justify-content:center;background:rgba(0,0,0,.7);border:4px solid rgba(255,255,255,.35);color:#fff;font:italic 900 26px "Arial Black",Impact,sans-serif;transition:transform .12s,border-color .12s}',
      '#rrv-wheel .slot small{font:700 11px Arial,sans-serif;letter-spacing:.1em;margin-top:4px}',
      '#rrv-wheel .slot.sel{transform:scale(1.15);border-color:#fff}#rrv-wheel .slot.cur{box-shadow:0 0 0 4px var(--c) inset}',
      // ---- phone ----
      '#rrv-phone{position:fixed;right:5vw;bottom:0;z-index:99991;width:270px;height:520px;transform:translateY(110%);transition:transform .28s cubic-bezier(.2,.9,.3,1.1);pointer-events:none}',
      '#rrv-phone.up{transform:translateY(-4vh);pointer-events:auto}',
      '#rrv-phone .frame{width:100%;height:100%;border-radius:34px;padding:12px;background:linear-gradient(145deg,#3a3f47,#121418);box-shadow:0 18px 50px rgba(0,0,0,.7),inset 0 0 0 2px #555}',
      '#rrv-phone .scr{position:relative;width:100%;height:100%;border-radius:24px;overflow:hidden;display:flex;flex-direction:column;color:#fff;background:var(--wall,linear-gradient(160deg,#1d4e89,#0a1a33))}',
      '#rrv-phone.t-light .scr{--wall:linear-gradient(160deg,#e9eef5,#b9c7da);color:#111}',
      '#rrv-phone.t-green .scr{--wall:linear-gradient(160deg,#1f6b3a,#08200f)}',
      '#rrv-phone .sb{display:flex;justify-content:space-between;padding:8px 16px 4px;font-size:12px;font-weight:700}',
      '#rrv-phone .ah{padding:6px 16px 10px;font-size:19px;font-weight:800;border-bottom:1px solid rgba(255,255,255,.12)}',
      '#rrv-phone .ct{flex:1;overflow-y:auto;scrollbar-width:none}#rrv-phone .ct::-webkit-scrollbar{display:none}',
      '#rrv-phone .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:16px 6px;padding:18px 12px}',
      '#rrv-phone .app{display:flex;flex-direction:column;align-items:center;gap:5px;font-size:11px;cursor:pointer}',
      '#rrv-phone .ic{width:56px;height:56px;border-radius:15px;display:flex;align-items:center;justify-content:center;font:900 22px Arial,sans-serif;color:#fff;box-shadow:0 3px 8px rgba(0,0,0,.35);transition:transform .1s}',
      '#rrv-phone .app.sel .ic{transform:scale(1.12);box-shadow:0 0 0 3px #fff}',
      '#rrv-phone .li{padding:11px 16px;border-bottom:1px solid rgba(255,255,255,.08);cursor:pointer;font-size:14px}',
      '#rrv-phone .li small{display:block;opacity:.65;font-size:12px;margin-top:2px}',
      '#rrv-phone .li.sel{background:rgba(255,255,255,.9);color:#000}',
      '#rrv-phone .big{padding:26px 16px;text-align:center}#rrv-phone .big b{display:block;font-size:34px;margin:8px 0;color:#7fe07f}',
      '#rrv-phone .home{height:26px;display:flex;align-items:center;justify-content:center;cursor:pointer}#rrv-phone .home i{width:90px;height:5px;border-radius:3px;background:currentColor;opacity:.6}',
      // ---- terminal ----
      '#rrv-term{position:fixed;left:0;bottom:0;width:62%;height:260px;z-index:99993;display:none;flex-direction:column;background:rgba(0,0,0,.9);color:#0f0;font:13px monospace;border-top:2px solid #0f0;padding:10px}',
      '#rrv-term.on{display:flex}#rrv-term-out{flex:1;overflow-y:auto;white-space:pre-wrap;margin-bottom:6px}',
      '#rrv-term-in{background:transparent;border:0;color:#fff;outline:0;width:100%;font:13px monospace}',
      '@media (max-width:700px){#rrv-pause{padding:3vh 3vw}#rrv-pause .ttl{font-size:28px}#rrv-pause .body{flex-direction:column}#rrv-pause .list{width:100%;min-width:0;max-height:45%}#rrv-pause .tab{font-size:11px;padding:8px 2px}#rrv-feed{bottom:120px;width:240px}}'
    ].join('\n'));
  }

  // =====================================================================
  // PAUSE MENU (GTA V layout)
  // =====================================================================
  var Pause = (function () {
    var root, tabsEl, listEl, paneEl, whoEl, metaEl, cashEl, mapCanvas, statTimer = 0;
    var tab = 0, row = 0, rows = [];
    var TABS = [
      { id: 'map', name: 'MAP' }, { id: 'chars', name: 'CHARACTERS' }, { id: 'veh', name: 'MY VEHICLES' },
      { id: 'stats', name: 'STATS' }, { id: 'keys', name: 'CONTROLS' }, { id: 'settings', name: 'SETTINGS' }, { id: 'game', name: 'GAME' }
    ];

    function build() {
      root = el('div'); root.id = 'rrv-pause';
      var hdr = el('div', 'hdr');
      hdr.appendChild(el('div', 'ttl', 'Realism Roleplay'));
      var info = el('div', 'info');
      whoEl = el('div', 'who'); metaEl = el('div'); cashEl = el('div', 'cash');
      info.appendChild(whoEl); info.appendChild(metaEl); info.appendChild(cashEl);
      hdr.appendChild(info); root.appendChild(hdr);
      tabsEl = el('div', 'tabs');
      TABS.forEach(function (t, i) {
        var b = el('div', 'tab', t.name);
        b.addEventListener('click', function () { setTab(i); });
        tabsEl.appendChild(b);
      });
      root.appendChild(tabsEl);
      var body = el('div', 'body');
      listEl = el('div', 'list'); paneEl = el('div', 'pane');
      body.appendChild(listEl); body.appendChild(paneEl); root.appendChild(body);
      var help = el('div', 'help');
      [['ESC', 'Back'], ['ENTER', 'Select'], ['Q / E', 'Tab'], ['\u2190 \u2192', 'Change']].forEach(function (h) {
        var s = el('span'); s.appendChild(el('kbd', null, h[0])); s.appendChild(document.createTextNode(h[1])); help.appendChild(s);
      });
      root.appendChild(help);
      listEl.addEventListener('wheel', function (e) { e.stopPropagation(); }, { passive: true });
      document.body.appendChild(root);
    }

    function header() {
      var c = activeChar(), k = clock();
      root.style.setProperty('--rrv-acc', c.color);
      document.documentElement.style.setProperty('--rrv-acc', c.color);
      whoEl.textContent = c.name;
      metaEl.textContent = k.day + ' ' + k.time;
      cashEl.textContent = 'BANK ' + money(cash());
    }

    function rowsFor(id) {
      var out = [];
      if (id === 'keys') {
        (window.__RR_KEYS ? window.__RR_KEYS() : []).forEach(function (k) { out.push({ label: k.what.length > 38 ? k.what.slice(0, 36) + '\u2026' : k.what, value: k.key.toUpperCase(), title: k.group + ': ' + k.key, desc: k.what }); });
        return out;
      }
      if (id === 'map') {
        PLACES.forEach(function (p) {
          out.push({ label: p[0], value: p[1], title: p[0], desc: p[0] + ', ' + p[1] + '. Drive there yourself: fast travel is off to keep the game fair.', map: p });
        });
      } else if (id === 'chars') {
        var cur = activeChar();
        characters().forEach(function (c) {
          out.push({ label: c.name, value: c.id === cur.id ? 'ACTIVE' : '', char: c, act: function () { switchCharacter(c.id); render(); } });
        });
        (window.__RR_ALLPEDS ? window.__RR_ALLPEDS() : []).forEach(function (p) {
          out.push({ label: p.label, value: 'PLAY', title: p.label, desc: 'Play as this ped (game model ' + p.name + '). Your money, bank and progress stay with your current character.',
            act: function () { if (window.__RR_PLAYAS) Promise.resolve(window.__RR_PLAYAS(p.name)).then(function () { render(); }); } });
        });
        if (!window.__RR_ALLPEDS || !window.__RR_ALLPEDS().length) out.push({ label: 'More peds load once the world has started', value: '', title: 'Peds', desc: 'The full ped list appears here a few seconds after the game loads.' });
      } else if (id === 'veh') {
        ownedCars().forEach(function (x) {
          out.push({ label: x.name || String(x.id), value: 'OWNED', title: x.name || 'Vehicle', desc: 'Your vehicle. Press Enter to have your mechanic bring it (one every 60 seconds).',
            act: function () { if (deliverOwned(x)) close(); } });
        });
        if (!out.length) out.push({ label: 'No vehicles yet', title: 'My vehicles', desc: 'Buy one at the dealership (Coutt and Schutz in Market). Bought cars show up here.' });
      } else if (id === 'stats') {
        var info = Perf.info(), p = playerPos(), c2 = activeChar();
        var mins = Math.floor((opt('playMs', 0) + (Date.now() - sessionStart)) / 60000);
        out.push({ label: 'Character', value: c2.short });
        out.push({ label: 'Bank balance', value: money(cash()) });
        out.push({ label: 'Time played', value: Math.floor(mins / 60) + 'h ' + (mins % 60) + 'm' });
        out.push({ label: 'Frame rate', value: Perf.fps() ? Math.round(Perf.fps()) + ' FPS' : '--' });
        out.push({ label: 'Frame time', value: Perf.ms() ? Perf.ms().toFixed(1) + ' ms' : '--' });
        out.push({ label: 'Render scale', value: Math.round(Perf.scale() * 100) + '%' });
        out.push({ label: 'Graphics preset', value: Perf.name().toUpperCase() });
        if (info && info.render) {
          out.push({ label: 'Draw calls', value: String(info.render.calls) });
          out.push({ label: 'Triangles', value: Math.round(info.render.triangles / 1000) + 'k' });
        }
        if (info && info.memory) out.push({ label: 'Textures / meshes', value: info.memory.textures + ' / ' + info.memory.geometries });
        if (p) out.push({ label: 'Position', value: Math.round(p.x) + ', ' + Math.round(p.y) + ', ' + Math.round(p.z) });
        out.forEach(function (r) { r.title = 'Stats'; r.desc = 'Live numbers for this session.'; });
      } else if (id === 'settings') {
        out.push(option('Graphics preset', PRESET_NAMES, function () { return opt('preset', 'high'); }, function (v) { Perf.preset(v); },
          'AUTO picks a preset from your device. POTATO and LOW suit Chromebooks and phones.'));
        out.push(option('Target frame rate', [30, 45, 60], function () { return opt('target', 60); }, function (v) { store.target = v; save(); },
          'Dynamic resolution lowers the render scale when frames take longer than this.'));
        out.push(toggle('Dynamic resolution', 'dynres', true, null, 'Keeps the frame rate steady by adjusting sharpness on the fly.'));
        out.push(option('Max render scale', [0.5, 0.65, 0.8, 1], function () { return opt('maxScale', 1); }, function (v) { Perf.setMaxScale(v); },
          'Upper limit for sharpness. Lower it if your device runs hot.', function (v) { return Math.round(v * 100) + '%'; }));
        out.push(option('View distance', [400, 600, 900, 1500, 2500, 4000], function () { return opt('far', 1500); }, function (v) { Perf.setFar(v); },
          'How far the camera draws. Shorter is much faster in the city.', function (v) { return v + 'm'; }));
        out.push(option('Memory saver', [false, true], function () { return opt('rrMemSaver', false); }, function (v) { store.rrMemSaver = !!v; save(); },
          'Keeps a smaller part of the map loaded while you are on foot. Turn it on if the game uses too much memory.', function (v) { return v ? 'On' : 'Off'; }));
        out.push(option('Driving assists', ['realistic', 'sport', 'off'], function () { return opt('rrDrive', 'realistic'); }, function (v) { store.rrDrive = v; save(); },
          'Speed-sensitive steering, stability at speed, downforce and engine braking. Sport is sharper, Off is the plain game.', function (v) { return v.charAt(0).toUpperCase() + v.slice(1); }));
        out.push(option('Suspension feel', ['soft', 'normal', 'stiff'], function () { return opt('rrSuspFeel', 'normal'); }, function (v) { if (U.v74) U.v74.susp(v); },
          'How much the body leans, dives and bounces over bumps.', function (v) { return v.charAt(0).toUpperCase() + v.slice(1); }));
        out.push(option('Brightness', [0.6, 0.8, 1, 1.2, 1.4, 1.6], function () { return opt('exposure', 1); }, function (v) { window.applyGFX('exposure', v); },
          'Tone mapping exposure.', function (v) { return Math.round(v * 100) + '%'; }));
        out.push(toggle('Show FPS counter', 'fps', false, function (v) { Perf.showFps(v); }, 'Small counter in the top-right corner.'));
        out.push(toggle('Menu background blur', 'blur', false, function (v) { root.classList.toggle('blur', v); }, 'Looks closer to GTA V but costs frames on slow devices.'));
        out.push(toggle('Pause when mouse is released', 'unlockPause', true, null, 'Opens this menu when the browser releases the mouse (first Esc press).'));
        out.push(option('Phone theme', ['blue', 'green', 'light'], function () { return opt('theme', 'blue'); }, function (v) { store.theme = v; save(); Phone.theme(); }, 'Wallpaper colour of the phone.'));
      } else if (id === 'game') {
        out.push({ label: 'Resume', title: 'Resume', desc: 'Back to the game.', act: close });
        var r = RR();
        if (r && (typeof r.autosave === 'function' || typeof r.writeSave === 'function')) {
          out.push({ label: 'Save game', title: 'Save game', desc: 'Saves your progress with the RR save system.', act: function () {
            var res = call(r, ['autosave', 'writeSave']); toast(res && res.ok ? 'Game saved.' : 'Save failed.', 'SAVE');
          } });
        }
        out.push({ label: 'Phone', title: 'Phone', desc: 'Open your phone (P).', act: function () { close(); Phone.open(); } });
        out.push({ label: 'Chat', title: 'Chat', desc: 'Open the chat (T). Type /help for the commands.', act: function () { close(); Term.open('/'); } });
        out.push({ label: (window.__RR_ONLINE && window.__RR_ONLINE.live()) ? 'Online: leave server' : 'Online servers', title: 'Online', desc: (window.__RR_ONLINE && window.__RR_ONLINE.live()) ? 'Leave the server and go back to single player.' : 'Play with other people on a server.', act: function () { close(); if (!window.__RR_ONLINE) return toast('Online mode did not load.'); if (window.__RR_ONLINE.live()) window.__RR_ONLINE.leave('You left the server.'); else window.__RR_ONLINE.open(); } });
        out.push({ label: 'Reset settings', title: 'Reset settings', desc: 'Puts graphics and menu settings back to default.', act: function () {
          ['preset', 'target', 'dynres', 'maxScale', 'far', 'exposure', 'fps', 'blur', 'theme'].forEach(function (k) { delete store[k]; });
          save(); Perf.preset('auto'); Perf.showFps(false); toast('Settings reset.'); render();
        } });
        out.push({ label: 'Quit to title', title: 'Quit to title', desc: 'Reloads the game. Unsaved progress is lost.', act: function () { location.reload(); } });
      }
      return out;
    }
    function option(label, values, get, set, desc, fmt) {
      fmt = fmt || function (v) { return String(v).toUpperCase(); };
      var step = function (d) {
        var i = values.indexOf(get()); if (i < 0) i = 0;
        set(values[(i + d + values.length) % values.length]);
      };
      return { label: label, opt: true, value: fmt(get()), title: label, desc: desc,
        left: function () { step(-1); }, right: function () { step(1); }, act: function () { step(1); } };
    }
    function toggle(label, key, def, onSet, desc) {
      return option(label, [true, false], function () { return opt(key, def); },
        function (v) { store[key] = v; save(); if (onSet) onSet(v); }, desc, function (v) { return v ? 'ON' : 'OFF'; });
    }

    function setTab(i) { tab = (i + TABS.length) % TABS.length; row = 0; render(); listEl.scrollTop = 0; }

    function render() {
      header();
      for (var i = 0; i < tabsEl.children.length; i++) tabsEl.children[i].classList.toggle('on', i === tab);
      rows = rowsFor(TABS[tab].id);
      if (row >= rows.length) row = Math.max(0, rows.length - 1);
      listEl.textContent = '';
      rows.forEach(function (r, i) {
        var d = el('div', 'row' + (i === row ? ' on' : '') + (r.opt ? ' opt' : ''));
        d.appendChild(el('span', 'lbl', r.label));
        if (r.value) d.appendChild(el('span', 'val', r.value));
        d.addEventListener('mouseenter', function () { if (row !== i) { row = i; highlight(); } });
        d.addEventListener('click', function (e) {
          row = i;
          if (rows[i].opt) { var rc = d.getBoundingClientRect(); (e.clientX < rc.left + rc.width * 0.6 ? rows[i].left : rows[i].right)(); render(); }
          else activate();
        });
        listEl.appendChild(d);
      });
      pane();
    }
    function highlight() {
      for (var i = 0; i < listEl.children.length; i++) listEl.children[i].classList.toggle('on', i === row);
      var cur = listEl.children[row];
      if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: 'nearest' });
      pane();
    }
    function pane() {
      paneEl.textContent = '';
      var r = rows[row], id = TABS[tab].id;
      if (id === 'map') {
        paneEl.appendChild(el('h2', null, r ? r.title : 'San Andreas'));
        paneEl.appendChild(el('p', null, r ? r.desc : ''));
        mapCanvas = el('canvas'); paneEl.appendChild(mapCanvas);
        requestAnimationFrame(function () { drawMap(r && r.map); });
        return;
      }
      if (id === 'chars' && r && r.char) {
        var c = r.char, pt = el('div', 'portrait', c.short.slice(0, 2));
        pt.style.background = 'linear-gradient(160deg,' + c.color + ',#111)';
        paneEl.appendChild(pt);
        paneEl.appendChild(el('h2', null, c.name));
        paneEl.appendChild(el('p', null, c.bio || 'Playable character.'));
        paneEl.appendChild(el('p', null, c.id === activeChar().id ? 'You are playing as this character.' : 'Press Enter to switch. Hold Alt in game for the quick wheel.'));
        return;
      }
      if (!r) return;
      paneEl.appendChild(el('h2', null, r.title || r.label));
      if (r.desc) paneEl.appendChild(el('p', null, r.desc));
      if (id === 'stats') {
        var f = Math.min(1, (Perf.fps() || 0) / 60);
        paneEl.appendChild(el('p', null, 'Performance'));
        var b = el('div', 'bar'), i2 = el('i'); i2.style.width = Math.round(f * 100) + '%'; b.appendChild(i2); paneEl.appendChild(b);
      }
    }
    function drawMap(sel) {
      var cv = mapCanvas; if (!cv || !cv.isConnected) return;
      var w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return;
      var d = Math.min(window.devicePixelRatio || 1, 2);
      cv.width = w * d; cv.height = h * d;
      var g = cv.getContext('2d'); g.scale(d, d);
      var S = Math.min(w, h) / 6400, ox = w / 2, oy = h / 2;
      function X(x) { return ox + x * S; } function Y(y) { return oy - y * S; }
      g.fillStyle = '#0b2a3d'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#5c6b4f'; g.fillRect(X(-3000), Y(3000), 6000 * S, 6000 * S);
      g.fillStyle = '#4a5a40'; g.fillRect(X(-3000), Y(-300), 1800 * S, 3300 * S);
      g.fillStyle = '#c9b27a'; g.fillRect(X(-1200), Y(3000), 4200 * S, 2400 * S);
      g.strokeStyle = 'rgba(255,255,255,.06)'; g.lineWidth = 1;
      for (var k = -3000; k <= 3000; k += 500) {
        g.beginPath(); g.moveTo(X(k), Y(-3000)); g.lineTo(X(k), Y(3000)); g.stroke();
        g.beginPath(); g.moveTo(X(-3000), Y(k)); g.lineTo(X(3000), Y(k)); g.stroke();
      }
      g.font = 'bold 11px Arial'; g.textAlign = 'center';
      PLACES.forEach(function (p) {
        var on = sel && sel[0] === p[0];
        g.fillStyle = on ? '#fff' : '#f2c94c';
        g.beginPath(); g.arc(X(p[2]), Y(p[3]), on ? 7 : 4, 0, 6.283); g.fill();
        if (on) { g.fillStyle = '#fff'; g.fillText(p[0].toUpperCase(), X(p[2]), Y(p[3]) - 12); }
      });
      var pp = playerPos();
      if (pp && Math.abs(pp.x) < 3200 && Math.abs(pp.y) < 3200) {
        g.fillStyle = activeChar().color; g.strokeStyle = '#fff'; g.lineWidth = 2;
        g.beginPath(); g.arc(X(pp.x), Y(pp.y), 7, 0, 6.283); g.fill(); g.stroke();
      }
    }
    function activate() { var r = rows[row]; if (r && r.act) { r.act(); if (r.opt) render(); } }

    var sessionStart = Date.now();
    function open(tabId) {
      if (!root) build();
      if (top && top !== 'pause') closeTop();
      if (tabId) { for (var i = 0; i < TABS.length; i++) if (TABS[i].id === tabId) { tab = i; row = 0; } }
      root.classList.toggle('blur', !!opt('blur', false));
      root.classList.add('on'); top = 'pause';
      releasePointer(); hold(true); render();
      clearInterval(statTimer);
      statTimer = setInterval(function () { if (TABS[tab].id === 'stats') render(); else header(); }, 1000);
    }
    function close() {
      if (!root || top !== 'pause') return;
      root.classList.remove('on'); top = null;
      clearInterval(statTimer);
      store.playMs = opt('playMs', 0) + (Date.now() - sessionStart); sessionStart = Date.now(); save();
      hold(false); suppressUnlock = true; capturePointer();
      setTimeout(function () { suppressUnlock = false; }, 600);
    }
    function key(e) {
      var c = e.code;
      if (c === 'Escape' || c === 'Backspace') return close();
      if (c === 'KeyQ' || c === 'PageUp') return setTab(tab - 1);
      if (c === 'KeyE' || c === 'PageDown') return setTab(tab + 1);
      if (c === 'ArrowUp' || c === 'KeyW') { row = (row - 1 + rows.length) % rows.length; return highlight(); }
      if (c === 'ArrowDown' || c === 'KeyS') { row = (row + 1) % rows.length; return highlight(); }
      var r = rows[row];
      if ((c === 'ArrowLeft' || c === 'KeyA') && r && r.left) { r.left(); return render(); }
      if ((c === 'ArrowRight' || c === 'KeyD') && r && r.right) { r.right(); return render(); }
      if (c === 'Enter' || c === 'Space' || c === 'NumpadEnter') return activate();
    }
    return { open: open, close: close, key: key, isOpen: function () { return top === 'pause'; } };
  })();
  U.pause = Pause;

  // =====================================================================
  // CHARACTER WHEEL (hold Alt)
  // =====================================================================
  var Wheel = (function () {
    var root, slots = [], list = [], sel = -1, vx = 0, vy = 0, timer = 0;
    var POS = [[110, 0], [220, 110], [110, 220], [0, 110]]; // top, right, bottom, left
    function build() {
      root = el('div'); root.id = 'rrv-wheel';
      var ring = el('div', 'ring'); root.appendChild(ring);
      for (var i = 0; i < 4; i++) {
        var s = el('div', 'slot'); s.style.left = POS[i][0] + 'px'; s.style.top = POS[i][1] + 'px';
        ring.appendChild(s); slots.push(s);
      }
      document.body.appendChild(root);
    }
    function paint() {
      var cur = activeChar().id;
      for (var i = 0; i < 4; i++) {
        var c = list[i], s = slots[i];
        s.textContent = '';
        if (!c) { s.style.visibility = 'hidden'; continue; }
        s.style.visibility = 'visible';
        s.appendChild(document.createTextNode(c.short.slice(0, 5)));
        s.appendChild(el('small', null, c.id === cur ? 'CURRENT' : ''));
        s.style.setProperty('--c', c.color);
        s.style.background = 'radial-gradient(circle at 50% 35%,' + c.color + ',rgba(0,0,0,.85) 75%)';
        s.classList.toggle('sel', i === sel); s.classList.toggle('cur', c.id === cur);
      }
    }
    function open() {
      if (top) return;
      if (!root) build();
      list = characters().slice(0, 4); sel = -1; vx = vy = 0;
      top = 'wheel'; root.classList.add('on'); paint();
    }
    function pick(dx, dy) {
      if (Math.abs(dx) < 4 && Math.abs(dy) < 4) return;
      var i = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0);
      if (list[i] && i !== sel) { sel = i; paint(); }
    }
    function release() {
      if (top !== 'wheel') return;
      root.classList.remove('on'); top = null;
      if (sel >= 0 && list[sel] && list[sel].id !== activeChar().id) switchCharacter(list[sel].id);
    }
    window.addEventListener('mousemove', function (e) {
      if (top !== 'wheel') return;
      if (document.pointerLockElement) { vx += e.movementX; vy += e.movementY; pick(vx, vy); }
      else pick(e.clientX - innerWidth / 2, e.clientY - innerHeight / 2);
    });
    return {
      down: function () { clearTimeout(timer); timer = setTimeout(open, 140); },
      up: function () { clearTimeout(timer); release(); },
      key: function (e) {
        var m = { ArrowUp: 0, ArrowRight: 1, ArrowDown: 2, ArrowLeft: 3 };
        if (m[e.code] != null && list[m[e.code]]) { sel = m[e.code]; paint(); }
      },
      isOpen: function () { return top === 'wheel'; }
    };
  })();

  // =====================================================================
  // PHONE
  // =====================================================================
  var Phone = (function () {
    var root, sb, ah, ct, stack = [], sel = 0, items = [], clockTimer = 0;
    var APPS = [
      { id: 'contacts', name: 'Phone', c: '#34c759', g: '\ud83d\udcde' }, { id: 'messages', name: 'Messages', c: '#30d158', g: '\ud83d\udcac' },
      { id: 'jobs', name: 'Jobs', c: '#ff9f0a', g: '\ud83d\udcbc' }, { id: 'bank', name: 'Maze Bank', c: '#0a84ff', g: '\ud83c\udfe6' },
      { id: 'garage', name: 'Garage', c: '#5e5ce6', g: '\ud83d\ude97' }, { id: 'camera', name: 'Snapmatic', c: '#3a3a3c', g: '\ud83d\udcf7' },
      { id: 'map', name: 'Maps', c: '#64d2ff', g: '\ud83d\uddfa\ufe0f' }, { id: 'settings', name: 'Settings', c: '#8e8e93', g: '\u2699\ufe0f' },
      { id: 'term', name: 'Chat', c: '#0a84ff', g: '\ud83d\udcad' }, { id: 'mdt', name: 'MDT', c: '#1c3d7a', g: '\ud83d\ude93' }, { id: 'gang', name: 'Gang', c: '#ff453a', g: '\ud83c\udff4' }
    ];
    function build() {
      root = el('div'); root.id = 'rrv-phone';
      var fr = el('div', 'frame'), scr = el('div', 'scr');
      sb = el('div', 'sb'); ah = el('div', 'ah'); ct = el('div', 'ct');
      var home = el('div', 'home'); home.appendChild(el('i'));
      home.addEventListener('click', function () { stack = []; show(); });
      scr.appendChild(el('div', 'di')); ['a', 'b', 'c', 'd', 'e'].forEach(function (k) { fr.appendChild(el('i', 'sk ' + k)); });
      scr.appendChild(sb); scr.appendChild(ah); scr.appendChild(ct); scr.appendChild(home);
      fr.appendChild(scr); root.appendChild(fr); document.body.appendChild(root);
      ct.addEventListener('wheel', function (e) { e.stopPropagation(); }, { passive: true });
      theme();
    }
    function theme() { if (!root) return; root.className = root.className.replace(/\bt-\w+/g, '').trim(); var t = opt('theme', 'blue'); if (t !== 'blue') root.classList.add('t-' + t); if (top === 'phone') root.classList.add('up'); }
    function status() {
      var k = clock(); sb.textContent = '';
      sb.appendChild(el('span', null, k.time));
      var pct = Math.round(80 + 20 * Math.sin(Date.now() / 6e5)), ri = el('span', 'ri');
      ri.innerHTML = '<svg width="17" height="11" viewBox="0 0 17 11" fill="currentColor"><rect x="0" y="7" width="3" height="4" rx="1"/><rect x="4.6" y="5" width="3" height="6" rx="1"/><rect x="9.2" y="2.5" width="3" height="8.5" rx="1"/><rect x="13.8" y="0" width="3" height="11" rx="1"/></svg>' +
        '<b style="font-size:12px">5G</b><svg width="27" height="12" viewBox="0 0 27 12"><rect x=".5" y=".5" width="23" height="11" rx="3.5" fill="none" stroke="currentColor" opacity=".45"/><rect x="2" y="2" width="' + (20 * pct / 100).toFixed(1) + '" height="8" rx="2" fill="currentColor"/><rect x="24.6" y="4" width="1.6" height="4" rx=".8" fill="currentColor" opacity=".45"/></svg>';
      sb.appendChild(ri);
    }
    function cur() { return stack[stack.length - 1] || 'home'; }
    // v7.2: Maze Bank app: deposit and withdraw between cash and bank
    function bankView() {
      var R = U.rp, w = el('div', 'bank'), card = el('div', 'card');
      card.appendChild(el('small', null, 'Maze Bank \u00b7 ' + activeChar().name));
      function bl(t, v) { var d = el('div', 'bl'); d.appendChild(el('span', null, t)); d.appendChild(el('b', null, v)); card.appendChild(d); }
      bl('Bank balance', money(R ? R.bank() : 0)); bl('Cash on you', money(cash())); w.appendChild(card);
      var inp = el('input'); inp.type = 'number'; inp.min = '1'; inp.placeholder = 'Amount';
      inp.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Escape') close(); });
      w.appendChild(inp);
      var ch = el('div', 'ch');
      [100, 500, 1000, 5000].forEach(function (n) { var b = el('button', null, money(n)); b.addEventListener('click', function () { inp.value = n; }); ch.appendChild(b); });
      var al = el('button', null, 'All'); al.title = 'All your cash'; al.addEventListener('click', function () { inp.value = Math.floor(cash() || 0); }); ch.appendChild(al); w.appendChild(ch);
      var ac = el('div', 'ac'), dp = el('button', 'dp', 'Deposit'), wd = el('button', 'wd', 'Withdraw');
      dp.addEventListener('click', function () { if (!R) return toast('The bank is not loaded yet.', 'Maze Bank'); R.deposit(inp.value); show(); });
      wd.addEventListener('click', function () { if (!R) return toast('The bank is not loaded yet.', 'Maze Bank'); R.withdraw(inp.value); show(); });
      ac.appendChild(dp); ac.appendChild(wd); w.appendChild(ac);
      w.appendChild(el('p', null, 'Paychecks and interest go to the bank. Cash is what you carry.'));
      return w;
    }
    function show() {
      status(); ct.textContent = ''; items = []; sel = 0;
      root.classList.toggle('hv', cur() === 'home');
      var v = cur();
      if (v === 'home') {
        ah.textContent = activeChar().short;
        var grid = el('div', 'grid');
        APPS.forEach(function (a, i) {
          var d = el('div', 'app'), ic = el('div', 'ic', a.g);
          ic.style.background = 'linear-gradient(160deg,' + a.c + ',rgba(0,0,0,.35))';
          d.appendChild(ic); d.appendChild(el('span', null, a.name));
          d.addEventListener('click', function () { sel = i; go(); });
          grid.appendChild(d); items.push({ node: d, act: function () { openApp(a.id); } });
        });
        var wg = el('div', 'wg'), k2 = clock(); wg.appendChild(el('b', null, k2.time)); wg.appendChild(el('small', null, activeChar().name + ' \u00b7 San Andreas')); ct.appendChild(wg);
        ct.appendChild(grid);
        var dock = el('div', 'dock');
        ['contacts', 'messages', 'bank', 'term'].forEach(function (id) { var a = APPS.filter(function (x) { return x.id === id; })[0]; if (!a) return; var d = el('div', 'app'), ic = el('div', 'ic', a.g); ic.style.background = 'linear-gradient(160deg,' + a.c + ',rgba(0,0,0,.3))'; d.appendChild(ic); d.appendChild(el('span', null, a.name)); d.addEventListener('click', function () { openApp(id); }); dock.appendChild(d); });
        ct.appendChild(dock); mark(); return;
      }
      var app = null; APPS.forEach(function (a) { if (a.id === v) app = a; });
      ah.textContent = app ? app.name : v;
      var bk = el('span', 'bk', '\u2039 Back'); bk.addEventListener('click', function () { stack.pop(); show(); }); ah.insertBefore(bk, ah.firstChild);
      var L = appList(v);
      if (L.custom) { ct.appendChild(L.custom()); mark(); return; }
      if (L.big) { var b = el('div', 'big'); b.appendChild(el('div', null, L.big[0])); b.appendChild(el('b', null, L.big[1])); if (L.big[2]) b.appendChild(el('div', null, L.big[2])); ct.appendChild(b); }
      (L.rows || []).forEach(function (r, i) {
        var d = el('div', 'li', r.label);
        if (r.sub) d.appendChild(el('small', null, r.sub));
        d.addEventListener('click', function () { sel = i; go(); });
        d.addEventListener('mouseenter', function () { sel = i; mark(); });
        ct.appendChild(d); items.push({ node: d, act: r.act });
      });
      mark();
    }
    function appList(v) {
      var rp = window.RRPhone, rows = [];
      if (v === 'contacts') {
        rows = [
          { label: 'Mechanic', sub: 'Bring one of your vehicles', act: function () { openApp('garage'); } },
          { label: 'Dispatch', sub: 'Work and jobs', act: function () { openApp('jobs'); } },
          { label: 'Bank', sub: 'Account balance', act: function () { openApp('bank'); } }
        ];
        characters().forEach(function (c) { if (c.id !== activeChar().id) rows.push({ label: c.name, sub: 'Switch to ' + c.short, act: function () { switchCharacter(c.id); show(); } }); });
        return { rows: rows };
      }
      if (v === 'messages') {
        var msgs = opt('msgs', null) || [['Lamar', 'Welcome to Los Santos. Hit me up when you need wheels.']];
        return { rows: msgs.slice(-20).reverse().map(function (m) { return { label: m[0], sub: m[1] }; }) };
      }
      if (v === 'jobs' && U.work) return { rows: U.work.rows(close, show) };
      if (v === 'mdt' && U.cop) return { rows: U.cop.rows(close, show) };
      if (v === 'jobs') {
        var jobs = rp && rp.jobs;
        if (jobs && typeof jobs === 'object') {
          var arr = Array.isArray(jobs) ? jobs : Object.keys(jobs).map(function (k) { var j = jobs[k]; if (j && typeof j === 'object' && !j.id) j.id = k; return j; });
          rows = arr.filter(Boolean).slice(0, 40).map(function (j) {
            var id = j.id != null ? j.id : j.name;
            return { label: String(j.name || j.title || id), sub: j.pay ? 'Pays ' + money(j.pay) : (j.desc || ''), act: function () {
              var r = call(rp, ['startJob'], [id]); toast(r && r.ok ? 'Job started: ' + (j.name || id) : 'Could not start that job.', 'JOBS'); close();
            } };
          });
          if (rp.job && typeof rp.endJob === 'function') rows.unshift({ label: 'End current job', sub: 'Stop working', act: function () { call(rp, ['endJob']); toast('Job ended.', 'JOBS'); show(); } });
        }
        if (!rows.length) rows = [{ label: 'No jobs available', sub: 'The RR job system is not loaded in this build.' }];
        return { rows: rows };
      }
      if (v === 'bank') return { custom: bankView };
      if (v === 'garage') { var oc = ownedCars(); return { rows: oc.length ? oc.map(function (x) { return { label: x.name || String(x.id), sub: 'Owned · tap to have it delivered', act: function () { if (deliverOwned(x)) close(); } }; }) : [{ label: 'No vehicles yet', sub: 'Buy one at the dealership in Market' }] }; }
      if (v === 'settings') {
        return { rows: [
          { label: 'Theme: ' + opt('theme', 'blue'), sub: 'Change wallpaper', act: function () { var t = ['blue', 'green', 'light'], i = t.indexOf(opt('theme', 'blue')); store.theme = t[(i + 1) % 3]; save(); theme(); show(); } },
          { label: 'Graphics: ' + opt('preset', 'high'), sub: 'Change preset', act: function () { var i = PRESET_NAMES.indexOf(opt('preset', 'high')); Perf.preset(PRESET_NAMES[(i + 1) % PRESET_NAMES.length]); show(); } },
          { label: 'FPS counter: ' + (opt('fps', false) ? 'on' : 'off'), act: function () { Perf.showFps(!opt('fps', false)); show(); } }
        ] };
      }
      return { rows: [] };
    }
    function openApp(id) {
      if (id === 'map') { close(); return Pause.open('map'); }
      if (id === 'term') { close(); return Term.open(); }
      if (id === 'gang') { close(); return U.gangs ? U.gangs.open() : toast('Gangs are not loaded yet.'); }
      if (id === 'camera') return snap();
      stack.push(id); show();
    }
    function snap() {
      var c = gameCanvas(); if (!c) return toast('No game screen found.');
      root.style.visibility = 'hidden';
      requestAnimationFrame(function () {
        var url = '';
        try { var r = renderer(), s = scene(), cam = camera(); if (r && s && cam) r.render(s, cam); url = c.toDataURL('image/jpeg', 0.9); } catch (e) {}
        root.style.visibility = '';
        if (!url || url.length < 2000) return toast('Snapmatic could not capture this frame.', 'SNAPMATIC');
        var a = document.createElement('a'); a.href = url; a.download = 'snapmatic-' + Date.now() + '.jpg';
        document.body.appendChild(a); a.click(); a.remove();
        toast('Photo saved to your downloads.', 'SNAPMATIC');
      });
    }
    function mark() {
      items.forEach(function (it, i) { it.node.classList.toggle('sel', i === sel); });
      var n = items[sel] && items[sel].node; if (n && n.scrollIntoView) n.scrollIntoView({ block: 'nearest' });
    }
    function go() { var it = items[sel]; if (it && it.act) it.act(); }
    function open() {
      if (!root) build();
      if (top && top !== 'phone') return;
      stack = []; top = 'phone'; show(); root.classList.add('up');
      clearInterval(clockTimer); clockTimer = setInterval(status, 15000);
    }
    function close() { if (!root || top !== 'phone') return; root.classList.remove('up'); top = null; clearInterval(clockTimer); }
    function key(e) {
      var c = e.code, home = cur() === 'home', n = items.length;
      if (c === 'Escape' || c === 'KeyP') return close();
      if (c === 'Backspace') { if (stack.length) { stack.pop(); show(); } else close(); return; }
      if (c === 'Enter' || c === 'NumpadEnter') return go();
      if (!n) return;
      if (c === 'ArrowDown') sel = home ? Math.min(n - 1, sel + 4) : (sel + 1) % n;
      else if (c === 'ArrowUp') sel = home ? Math.max(0, sel - 4) : (sel - 1 + n) % n;
      else if (c === 'ArrowRight' && home) sel = Math.min(n - 1, sel + 1);
      else if (c === 'ArrowLeft' && home) sel = Math.max(0, sel - 1);
      else return;
      mark();
    }
    function message(from, text) {
      var m = opt('msgs', []) || []; m.push([from, text]); store.msgs = m.slice(-30); save();
      toast(text, from.toUpperCase());
    }
    return { open: open, close: close, key: key, theme: theme, message: message, toggle: function () { top === 'phone' ? close() : open(); }, isOpen: function () { return top === 'phone'; } };
  })();
  U.phone = Phone;
  window.togglePhone = Phone.toggle;

  // =====================================================================
  // TERMINAL
  // =====================================================================
  // =====================================================================
  // CHAT (v7.0, FiveM style): T or / opens it, /help lists commands.
  // Players can only run the fair commands below. No spawning, teleporting,
  // money, god mode or spawn points.
  // =====================================================================
  var Term = (function () {
    var root, box, inp, sug, hist = [], hi = 0, fadeT = 0;
    function who() { try { var c = activeChar(); return (c && c.name) || 'You'; } catch (e) { return 'You'; } }
    window.__RR_CHATLINE = function (k, t, x) { return line(k, t, x); };
    function line(kind, tag, text) {
      if (!box) build();
      var d = el('div', 'm ' + kind);
      if (tag) d.appendChild(el('b', null, tag));
      d.appendChild(el('span', null, text));
      d._t = Date.now(); box.appendChild(d);
      while (box.childNodes.length > 80) box.removeChild(box.firstChild);
      box.scrollTop = box.scrollHeight; wake();
    }
    function wake() { if (!root) return; root.classList.add('live'); clearTimeout(fadeT); fadeT = setTimeout(function () { if (top !== 'term') root.classList.remove('live'); }, 9000); }
    function print(s) { String(s == null ? '' : s).split('\n').forEach(function (t) { if (t.trim()) line('sys', null, t); }); }
    function system(s) { line('info', 'SYSTEM', s); }
    function err(s) { line('err', 'ERROR', s); }

    // ---- the only commands players can run ----
    function legacy(cmd) { var p = cmd.split(/\s+/), c = p[0].toLowerCase(), a = api(); try {
      var p = cmd.split(/\s+/), c = p[0].toLowerCase(), a = api();
      if (c === 'brightness') window.applyGFX('exposure', p[1]);
      else if (c === 'gfx' || c === 'graphics') print(Gfx.cmd(p));
      else if (c === 'perf') {
        if (!p[1] || p[1] === 'status') { var i = Perf.info(); print('preset ' + Perf.name() + ', ' + Math.round(Perf.fps()) + ' fps, ' + Perf.ms().toFixed(1) + ' ms, scale ' + Perf.scale().toFixed(2) + (i && i.render ? ', ' + i.render.calls + ' draw calls' : '')); }
        else print(Perf.preset(p[1]) ? 'Preset: ' + p[1] : 'Unknown preset.');
      }
      else if (c === 'fps') Perf.showFps(!opt('fps', false));
      else if (c === 'traffic' && p[1] === 'side') print(Traffic.status());
      else if (c === 'traffic') { if (!p[1] || p[1] === 'status') print(Pop.status()); else print(Pop.set(p[1]) ? 'Traffic: ' + p[1] + '. ' + Pop.status() : 'Use traffic auto, low, medium or high.'); }
      else if (c === 'scale') window.applyGFX('scale', p[1]);
      else if (c === 'far') window.applyGFX('distance', p[1]);
      else if (c === 'phone') { close(); Phone.open(); }
      else if (c === 'pause') { close(); Pause.open(); }
      else if (V5.cmd(c, p)) { }
      else print('Unknown command. Type /help.');
    } catch (e) { err(e.message); } }
    function num(v, lo, hi) { var n = parseFloat(v); return isFinite(n) ? Math.max(lo, Math.min(hi, n)) : null; }
    var CMDS = [
      ['help', '', 'Show every command', function () {
        line('info', 'COMMANDS', 'Press T or / to chat. Arrow keys repeat past messages, Tab completes.');
        CMDS.forEach(function (c) { line('help', '/' + c[0] + (c[1] ? ' ' + c[1] : ''), c[2]); });
        var X = window.__RR_EXTCMDS || {}; Object.keys(X).forEach(function (k) { line('help', '/' + k + (X[k].args ? ' ' + X[k].args : ''), X[k].help || ''); });
      }],
      ['me', '<action>', 'Roleplay an action (* Name does something)', function (a) { if (!a.length) return err('Usage: /me <action>'); line('me', null, '* ' + who() + ' ' + a.join(' ')); }],
      ['do', '<description>', 'Describe the scene', function (a) { if (!a.length) return err('Usage: /do <description>'); line('do', null, '* ' + a.join(' ') + ' (( ' + who() + ' ))'); }],
      ['g', '<message>', 'Global chat: everyone on every online server sees it', function (a) {
        if (!a.length) return err('Usage: /g <message>');
        var O = window.__RR_ONLINE; if (!O || !O.live()) return err('Join an online server to use global chat.');
        line('say', '[ALL] ' + who(), a.join(' ')); O.say(a.join(' '), true);
      }],
      ['players', '', 'Players on your online server', function () {
        var O = window.__RR_ONLINE; if (!O || !O.live()) return err('You are not on an online server.');
        var L = O.positions ? O.positions() : []; line('info', 'ONLINE', (O.server() ? O.server().name : 'Server') + ': ' + (L.length + 1) + ' online');
        L.forEach(function (q) { line('help', q.name, (q.driving ? 'driving' : 'on foot') + (q.dist != null ? ', ' + q.dist + ' m away' : '')); });
      }],
      ['net', '', 'Online connection details (why someone is or is not showing)', function () {
        var O = window.__RR_ONLINE; if (!O || !O.status) return err('Online mode is not loaded.');
        O.status().forEach(function (l, i) { line(i ? 'help' : 'info', i ? '' : 'NET', l); });
      }],
      ['cull', '<on|off|metres>', 'Skip small far-away objects (fewer draw calls)', function (a) { system(Cull.cmd(['cull'].concat(a))); }],
      ['ooc', '<message>', 'Out-of-character message', function (a) { if (!a.length) return err('Usage: /ooc <message>'); line('ooc', 'OOC', who() + ': ' + a.join(' ')); }],
      ['clear', '', 'Clear the chat', function () { box.textContent = ''; }],
      ['settings', '', 'Open the graphics settings', function () { close(); Pause.open(); }],
      ['quality', '<auto|potato|low|medium|high|ultra>', 'Graphics preset', function (a) { if (PRESET_NAMES.indexOf(a[0]) < 0) return err('Usage: /quality ' + PRESET_NAMES.join('|')); Perf.preset(a[0]); system('Graphics preset: ' + a[0].toUpperCase()); }],
      ['brightness', '<60-160>', 'Screen brightness in %', function (a) { var v = num(a[0], 60, 160); if (v == null) return err('Usage: /brightness 60-160 (100 is normal)'); window.applyGFX('exposure', v / 100); system('Brightness ' + Math.round(v) + '%'); }],
      ['resolution', '<50-100>', 'Render resolution in % (lower is faster)', function (a) { var v = num(a[0], 50, 100); if (v == null) return err('Usage: /resolution 50-100'); Perf.setMaxScale(v / 100); system('Max resolution ' + Math.round(v) + '%'); }],
      ['distance', '<400-4000>', 'View distance in meters', function (a) { var v = num(a[0], 400, 4000); if (v == null) return err('Usage: /distance 400-4000'); Perf.setFar(Math.round(v)); system('View distance ' + Math.round(v) + 'm'); }],
      ['textures', '<1-16>', 'Texture filtering', function (a) { var v = num(a[0], 1, 16); if (v == null) return err('Usage: /textures 1-16'); legacy('gfx aniso ' + Math.round(v)); }],
      ['shadows', '<512-4096>', 'Shadow detail (high and ultra presets)', function (a) { var v = num(a[0], 512, 4096); if (v == null) return err('Usage: /shadows 512-4096'); legacy('gfx shadows ' + Math.round(v)); }],
      ['lighting', '<off|natural|vivid|cinematic>', 'Color grading', function (a) { legacy('lighting ' + (a[0] || '')); }],
      ['density', '<auto|low|medium|high>', 'Traffic and pedestrian density (performance)', function (a) { if (['auto', 'low', 'medium', 'high'].indexOf(a[0]) < 0) return err('Usage: /density auto|low|medium|high'); legacy('traffic ' + a[0]); }],
      ['fps', '', 'Show or hide the FPS counter', function () { legacy('fps'); system('FPS counter ' + (opt('fps', false) ? 'on' : 'off')); }],
      ['hud', '<custom|stock>', 'HUD style', function (a) { if (a[0] !== 'custom' && a[0] !== 'stock') return err('Usage: /hud custom|stock'); legacy('hud ' + a[0]); }],
      ['units', '<mph|kmh>', 'Speedometer units', function (a) { if (a[0] !== 'mph' && a[0] !== 'kmh') return err('Usage: /units mph|kmh'); legacy('units ' + a[0]); }],
      ['camera', '<on|off>', 'First-person camera on foot', function (a) { if (a[0] !== 'on' && a[0] !== 'off') return err('Usage: /camera on|off'); legacy('fp ' + a[0]); }],
      ['radio', '[next|vol 0-1]', 'Car radio', function (a) { if (a[0] === 'vol') { var v = num(a[1], 0, 1); if (v == null) return err('Usage: /radio vol 0-1'); legacy('radio vol ' + v); } else legacy('radio' + (a[0] === 'next' ? ' next' : '')); }],
      ['keys', '', 'List every key (also in the pause menu: Controls)', function () { (window.__RR_KEYS ? window.__RR_KEYS() : []).forEach(function (k) { line('help', k.key, k.what); }); }],
      ['street', '[evidence]', 'Street heat, evidence on you, turf war status', function (a) { legacy('street ' + (a[0] === 'evidence' ? 'evidence' : '')); }],
      ['mem', '', 'Memory use (for bug reports)', function () { legacy('mem'); }],
      ['terrainpause', '<on|off>', 'Pause while terrain loads (off is the new default)', function (a) { if (a[0] !== 'on' && a[0] !== 'off') return err('Usage: /terrainpause on|off'); legacy('terrainpause ' + a[0]); }],
      ['phone', '', 'Open your phone (P)', function () { close(); Phone.open(); }],
      ['inventory', '', 'Open your inventory (tap Tab)', function () { legacy('inv open'); }],
      ['needs', '', 'Hunger, thirst and energy', function () { legacy('needs'); }],
      ['bank', '', 'Your bank balance', function () { legacy('bank'); }],
      ['gps', '', 'Nearest gas station and your job target', function () { legacy('gps'); }],
      ['job', '[status|quit]', 'Your job (join jobs in the phone Jobs app)', function (a) { legacy('work ' + (a[0] === 'quit' ? 'quit' : 'status')); }],
      ['gang', '[status|where|notify on|off]', 'Gang menu and territory', function (a) { var s = a[0]; if (!s) return legacy('gang'); if (s === 'status' || s === 'where') return legacy('gang ' + s); if (s === 'notify' && (a[1] === 'on' || a[1] === 'off')) return legacy('gang notify ' + a[1]); err('Usage: /gang [status|where|notify on|off]'); }]
    ];
    U._legacy = function (c) { return legacy(c); };
    var BY = {}; CMDS.forEach(function (c) { BY[c[0]] = c; });
    BY.all = BY.g; BY.global = BY.g; BY.online = BY.players;
    BY.commands = BY.help; BY['?'] = BY.help; BY.inv = BY.inventory; BY.graphics = BY.settings; BY.preset = BY.quality; BY.work = BY.job;

    function run(text) {
      text = String(text || '').trim(); if (!text) return;
      if (text.charAt(0) !== '/') { line('say', who(), text); try { if (window.__RR_ONLINE && window.__RR_ONLINE.live()) window.__RR_ONLINE.say(text); } catch (e) {} return; }
      if (/^\/dev(\s|$)/i.test(text)) {
        if (devKeyOk(text)) { DEV_UNLOCKED = true; setTimeout(function () { if (U.devPanel) U.devPanel.open(); }, 140); return; }
        return err('Unknown command /dev. Type /help.');
      }
      var p = text.slice(1).split(/\s+/), c = (p.shift() || '').toLowerCase(), def = BY[c];
      if (!def && window.__RR_EXTCMDS && window.__RR_EXTCMDS[c]) { try { window.__RR_EXTCMDS[c].fn(p); } catch (e) { err(e.message); } return; }
      if (!def) return err('Unknown command /' + c + '. Type /help.');
      try { def[3](p); } catch (e) { err(e.message); }
    }
    function suggest() {
      var v = inp.value; sug.innerHTML = '';
      if (v.charAt(0) !== '/' || v.indexOf(' ') >= 0 && !BY[v.slice(1).split(' ')[0].toLowerCase()]) { sug.style.display = 'none'; return; }
      var q = v.slice(1).split(' ')[0].toLowerCase(), hit = CMDS.filter(function (c) { return c[0].indexOf(q) === 0; }).slice(0, 6);
      if (!hit.length) { sug.style.display = 'none'; return; }
      hit.forEach(function (c) { var r = el('div', 's'); r.appendChild(el('b', null, '/' + c[0])); if (c[1]) r.appendChild(el('i', null, ' ' + c[1])); r.appendChild(el('small', null, c[2])); sug.appendChild(r); });
      sug.style.display = 'block';
    }
    function build() {
      root = el('div'); root.id = 'rrc-chat';
      box = el('div', 'msgs');
      var bar = el('div', 'bar'); sug = el('div', 'sug');
      inp = el('input'); inp.id = 'rrv-term-in'; inp.autocomplete = 'off'; inp.spellcheck = false; inp.maxLength = 160; inp.placeholder = 'Say something, /help · Tab: inventory';
      bar.appendChild(inp); root.appendChild(box); root.appendChild(bar); root.appendChild(sug);
      inp.addEventListener('keydown', function (e) {
        e.stopPropagation();
        if (e.key === 'Enter') { var v = inp.value.trim(); inp.value = ''; suggest(); if (v) { if (!/^\/dev(\s|$)/i.test(v)) { hist.push(v); if (hist.length > 50) hist.shift(); } hi = hist.length; run(v); } close(); }
        else if (e.key === 'Escape') { e.preventDefault(); inp.value = ''; close(); }
        else if (e.key === 'ArrowUp') { if (hi > 0) inp.value = hist[--hi]; e.preventDefault(); suggest(); }
        else if (e.key === 'ArrowDown') { inp.value = hi < hist.length - 1 ? hist[++hi] : (hi = hist.length, ''); e.preventDefault(); suggest(); }
        else if (e.key === 'Tab' || (e.code === 'KeyI' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); var f = e.key === 'Tab' && inp.value.trim() ? sug.querySelector('b') : null; if (f) { inp.value = f.textContent + ' '; suggest(); } else { var keep = inp.value; close(); keptText = keep; setTimeout(function () { try { if (U.inv && U.inv.open) U.inv.open(); } catch (er) {} }, 0); } }
      });
      inp.addEventListener('keyup', function (e) { e.stopPropagation(); });
      inp.addEventListener('input', suggest);
      document.body.appendChild(root);
    }
    var keptText = '';
    function open(prefill) {
      if (!root) build(); if (top && top !== 'term') return;
      top = 'term'; root.classList.add('on', 'live'); releasePointer();
      inp.value = typeof prefill === 'string' ? prefill : (keptText || ''); keptText = ''; suggest();
      setTimeout(function () { inp.focus(); }, 0);
    }
    function close() {
      if (!root || top !== 'term') return;
      root.classList.remove('on'); sug.style.display = 'none'; inp.blur(); top = null; wake();
      setTimeout(capturePointer, 50);
    }
    return (window.__RR_TERM = { open: open, close: close, print: print, system: system, line: function (k, t, x) { line(k, t, x); }, run: function (c) { run(c); }, toggle: function () { top === 'term' ? close() : open(); } });
  })();
  function log(s) { try { console.debug('[RR] ' + s); } catch (e) {} }
  window.toggleTerminal = Term.toggle;

  function closeTop() {
    if (top === 'pause') Pause.close(); else if (top === 'phone') Phone.close(); else if (top === 'term') Term.close();
  }

  // =====================================================================
  // INPUT ROUTER (capture phase, so older RR menus don't double-open)
  // =====================================================================
  var suppressUnlock = false;
  // v7.0: T is the Hydra hover key in aircraft, so in a vehicle the chat opens with / only
  function inVehicle() { try { var x = window.__RR; return !!(x && x.currentVehicle && x.currentVehicle()); } catch (e) { return false; } }
  function eat(e) { e.preventDefault(); e.stopImmediatePropagation(); }
  window.addEventListener('keydown', function (e) {
    if (typing(e)) return;
    if (top === 'term') return; // terminal input handles its own keys
    // v5.8: a shop, MDT, inventory or other window is open: it handles its own keys (Esc closes it, never the pause menu)
    if (U._ui || (top && top !== 'pause' && top !== 'phone' && top !== 'wheel')) return;
    if (e.code === 'Escape' && performance.now() < (U._escEat || 0)) { eat(e); return; }
    if (top === 'pause') { eat(e); Pause.key(e); return; }
    if (top === 'phone') {
      if (/^(Arrow|Enter|NumpadEnter|Backspace|Escape|KeyP)/.test(e.code)) { eat(e); Phone.key(e); }
      return;
    }
    if (top === 'wheel') { if (e.code.indexOf('Arrow') === 0) { eat(e); Wheel.key(e); } return; }
    if (!started()) return;
    if (e.code === 'Escape') { eat(e); Pause.open(); }
    else if (e.code === 'KeyP') { eat(e); Phone.open(); }
    else if ((e.code === 'KeyT' && !inVehicle()) || e.code === 'Slash' || e.code === 'Backquote') { eat(e); Term.open(e.code === 'Slash' ? '/' : ''); }
    else if ((e.code === 'AltLeft' || e.code === 'AltRight') && !e.repeat) { eat(e); if (window.__RR_GUNOUT && window.__RR_GUNOUT()) window.__RR_ALTAIM = true; else Wheel.down(); }
  }, true);
  window.addEventListener('keyup', function (e) {
    if (e.code === 'AltLeft' || e.code === 'AltRight') { e.preventDefault(); if (window.__RR_ALTAIM) window.__RR_ALTAIM = false; else Wheel.up(); }
  }, true);
  window.addEventListener('blur', function () { window.__RR_ALTAIM = false; Wheel.up(); });
  // First Esc while the mouse is locked is eaten by the browser; open the menu on unlock instead.
  document.addEventListener('pointerlockchange', function () {
    if (document.pointerLockElement || suppressUnlock || top || U._ui || performance.now() < unlockQuiet || !opt('unlockPause', true)) return;
    if (started() && !document.hidden) Pause.open();
  });

  // ===================================================================
  // V5: engine bridge (window.__RR + window.__game, exposed by the installer)
  // ===================================================================
  var V5 = (function () {
    function X() { return window.__RR || null; }
    function G() { return window.__game || null; }
    function sim() { var x = X(); return x && x.sim; }
    function player() { var s = sim(); return s && s.player; }
    function native(p) { return p ? { x: p.x, y: -p.z, z: p.y } : null; }
    function pos() { var p = player(); return p ? native(p.position) : null; }
    function veh() { var x = X(); try { return x && x.currentVehicle ? x.currentVehicle() : null; } catch (e) { return null; } }
    // v5.9: a removed (despawned) car answers null instead of its stale physics body
    function bodyOf(v) { if (!v || v.disposed || (v.car && v.car.disposed)) return null; var b = (v.car && v.car.body) || v.body || (v.car && v.car.car && v.car.car.body) || null; if (!b || b.removed) return null; return b; }
    function speedOf(v) { var b = bodyOf(v); if (!b || !b.linvel) return 0; try { var l = b.linvel(); return Math.hypot(l.x, l.y, l.z); } catch (e) { return 0; } }
    function getMoney() { var s = sim(); return s ? (s.money || 0) : null; }
    function addMoney(n) { var s = sim(); if (!s) return false; s.money = Math.max(0, Math.round((s.money || 0) + n)); return true; }
    function pay(n, why) { var m = getMoney(); if (m == null) return false; if (m < n) { toast('Not enough cash for ' + why + ' (' + money(n) + ').'); return false; } addMoney(-n); toast('-' + money(n) + '  ' + why); return true; }
    function ready() { return !!(X() && G()); }

    // ---- Vehicles (SA model ids, set in code: players cannot add their own) ----
    var VEH = [[411,'Infernus'],[541,'Bullet'],[560,'Sultan'],[562,'Elegy'],[402,'Buffalo'],[451,'Turismo'],[506,'Super GT'],[429,'Banshee'],[415,'Cheetah'],[477,'ZR-350'],[480,'Comet'],[494,'Hotring Racer'],[603,'Phoenix'],[426,'Premier'],[445,'Admiral'],[492,'Greenwood'],[567,'Savanna'],[536,'Blade'],[412,'Voodoo'],[576,'Tornado'],[534,'Remington'],[579,'Huntley'],[400,'Landstalker'],[489,'Rancher'],[495,'Sandking'],[444,'Monster'],[420,'Taxi'],[438,'Cabbie'],[431,'Bus'],[403,'Linerunner'],[515,'Roadtrain'],[414,'Mule'],[498,'Boxville'],[416,'Ambulance'],[407,'Firetruck'],[596,'Police LS'],[597,'Police SF'],[598,'Police LV'],[599,'Police Ranger'],[490,'FBI Rancher'],[427,'Enforcer'],[432,'Rhino'],[470,'Patriot'],[523,'HPV1000'],[522,'NRG-500'],[521,'FCR-900'],[461,'PCJ-600'],[463,'Freeway'],[468,'Sanchez'],[586,'Wayfarer'],[462,'Faggio'],[481,'BMX'],[510,'Mountain Bike'],[487,'Maverick'],[497,'Police Maverick'],[469,'Sparrow'],[425,'Hunter'],[520,'Hydra'],[519,'Shamal'],[593,'Dodo'],[513,'Stuntplane'],[446,'Squalo'],[452,'Speeder'],[430,'Predator'],[453,'Reefer'],[473,'Dinghy']];
    function findVeh(q) {
      var s = String(q == null ? '' : q).toLowerCase().trim(); if (!s) return null;
      if (/^\d+$/.test(s)) { var n = +s; for (var i = 0; i < VEH.length; i++) if (VEH[i][0] === n) return VEH[i]; return (n >= 400 && n <= 611) ? [n, 'Model ' + n] : null; }
      for (var j = 0; j < VEH.length; j++) if (VEH[j][1].toLowerCase() === s) return VEH[j];
      for (var k = 0; k < VEH.length; k++) if (VEH[k][1].toLowerCase().indexOf(s) >= 0) return VEH[k];
      return null;
    }
    function spawn(q) {
      var v = findVeh(q), g = G();
      if (!v) { toast('No vehicle called "' + q + '". Type cars in the terminal.'); return false; }
      if (!g || !g.spawnVehicle) { toast('Vehicle spawning is not connected yet (reinstall with the v5 installer).'); return false; }
      var ok = false; try { ok = g.spawnVehicle(v[0]); } catch (e) { log('spawn error: ' + e.message); }
      toast(ok ? 'Spawned ' + v[1] + ' (' + v[0] + ')' : 'Could not spawn ' + v[1] + '.'); return ok;
    }

    // ---- Peds (SA peds.ide ids; names read live from the engine's ped catalog) ----
    var PEDS = [[0,'cj'],[270,'sweet'],[269,'smoke'],[271,'ryder'],[265,'tenpenny'],[266,'pulaski'],[267,'hern'],[1,'truth'],[2,'maccer'],[280,'lapd1'],[281,'sfpd1'],[282,'lvpd1'],[284,'lapdm1'],[285,'swat'],[286,'fbi'],[287,'army'],[274,'laemt1'],[277,'lafd1'],[105,'fam1'],[106,'fam2'],[107,'fam3'],[102,'ballas1'],[103,'ballas2'],[108,'lsv1'],[114,'vla1'],[7,'male01']];
    function catalog() { var x = X(), p = x && x.pedestrians; return p && p.catalog || null; }
    function pedList() {
      var c = catalog(), out = [];
      if (c && c.modelNames && c.modelNames.length) { for (var i = 0; i < c.modelNames.length; i++) out.push(c.modelNames[i]); return out; }
      return PEDS.map(function (p) { return p[1]; });
    }
    function pedName(q) {
      var s = String(q == null ? '' : q).toLowerCase().trim(), c = catalog();
      if (/^\d+$/.test(s)) { var n = +s; if (c && c.pedModelName) { try { var nm = c.pedModelName(n); if (nm) return String(nm).toLowerCase(); } catch (e) {} } for (var i = 0; i < PEDS.length; i++) if (PEDS[i][0] === n) return PEDS[i][1]; return null; }
      var map = { carl: 'cj', 'carl johnson': 'cj', 'big smoke': 'smoke', 'officer tenpenny': 'tenpenny' };
      return map[s] || s;
    }
    function ped(q) {
      var x = X(), name = pedName(q);
      if (!name) { toast('No ped with id ' + q + '.'); return Promise.resolve(false); }
      if (!x || !x.swapPlayerPed) { toast('Ped swap is not connected yet (reinstall with the v5 installer).'); return Promise.resolve(false); }
      toast('Loading ped ' + name + '...');
      return Promise.resolve(x.swapPlayerPed(name)).then(function (r) {
        if (r === 'installed' || r === 'body') { store.ped = name; save(); toast('You are now ' + name + '.'); return true; }
        toast('The engine refused ped "' + name + '" (' + r + '). Try another one.'); log('ped swap result: ' + r); return false;
      }, function (e) { toast('Ped swap failed: ' + (e && e.message)); return false; });
    }
    // v6.0: heading as the coordinates HUD shows it (compass bearing: 0 north, 90 east) -> the game's heading
    function saHead(b) { return ((360 - (+b || 0)) % 360 + 360) % 360; }
    function face(b) { try { var X0 = window.__RR, sp = X0 && X0.sim && X0.sim.player; if (!sp || !isFinite(+b)) return; sp.heading = (saHead(b) * Math.PI / 180 + Math.PI) % (Math.PI * 2); if (X0.render) X0.render.yaw = sp.heading + Math.PI; } catch (e) {} }
    // v6.0: move into or out of an interior (area 0 = outside); needs the v6.0 installer, cb(true) once he stands there
    function enterArea(x, y, z, bearing, area, cb) {
      var A = window.__RR_AREA, tries = 0, t0 = Date.now(); cb = cb || function () {};
      if (!A || !A.enter) { cb(false); return; }
      (function go() {
        var ok = false; try { ok = A.enter(+x, +y, +z + 0.1, isFinite(+bearing) ? saHead(bearing) : NaN, +area || 0); } catch (e) { log('area: ' + e.message); }
        if (!ok) { if (++tries > 40) return cb(false); return setTimeout(go, 500); }
        (function wait() { var me = pos(); if (me && Math.hypot(me.x - x, me.y - y) < 4 && Math.abs(me.z - z) < 4) { if (isFinite(+bearing)) face(bearing); return cb(true); } if (Date.now() - t0 > 30000) return cb(false); setTimeout(wait, 400); })();
      })();
    }
    function tp(x, y, z) { var g = G(); if (!g || !g.placePlayer) { toast('Teleport is not connected yet.'); return false; } try { var NY = window.RRNYC; if (NY && NY.distToNyc && NY.notReady && NY.distToNyc({ x: +x, y: +z, z: -(+y) }) < 40) { var w = NY.notReady(); if (w) { toast(w); return false; } } } catch (e) {} try { return g.placePlayer(+x, +z, -(+y)); } catch (e) { log('tp error: ' + e.message); return false; } }
    function giveMillion() { if (addMoney(1000000)) toast('+$1,000,000', 'Bank of San Andreas'); else toast('Money is not connected yet (reinstall with the v5 installer).'); }

    // ---- FiveM style HUD: circular health + armour, cash, location ----
    function ring(cls, color, icon) {
      return '<div class="rr5-ring ' + cls + '"><svg viewBox="0 0 44 44"><circle cx="22" cy="22" r="18" class="bg"/><circle cx="22" cy="22" r="18" class="fg" style="stroke:' + color + '" stroke-dasharray="113.1" stroke-dashoffset="0"/></svg><span>' + icon + '</span></div>';
    }
    var hud, dash, rings = {};
    function buildHud() {
      hud = el('div'); hud.id = 'rr5-hud';
      hud.innerHTML = ring('hp', '#3fbf5f', '&#10010;') + ring('ar', '#3a8ee6', '&#9960;') + ring('hu', '#e0a030', '&#127828;') + ring('th', '#35b8d6', '&#128167;') + ring('fu', '#d64545', '&#9981;');
      document.body.appendChild(hud);
      ['hp', 'ar', 'hu', 'th', 'fu'].forEach(function (k) { rings[k] = hud.querySelector('.rr5-ring.' + k); });
      var top = el('div'); top.id = 'rr5-cash'; document.body.appendChild(top);
      dash = el('div'); dash.id = 'rr5-dash';
      dash.innerHTML = '<div class="spd"><b>0</b><i>MPH</i></div><div class="row"><span class="gear">N</span><div class="rpm"><div></div></div></div><div class="row small"><span class="fuel">FUEL</span><div class="bar fuelbar"><div></div></div></div><div class="row small"><span>ENG</span><div class="bar engbar"><div></div></div></div><div class="row icons"><span class="ic eng">ENGINE</span><span class="ic low">LOW FUEL</span><span class="ic dmg">DAMAGE</span></div><div class="name"></div>';
      document.body.appendChild(dash);
      window.__RR_CUSTOM_HUD = true;
    }
    function setRing(k, frac, show) {
      var r = rings[k]; if (!r) return;
      r.style.display = show ? '' : 'none';
      r.querySelector('.fg').setAttribute('stroke-dashoffset', String(113.1 * (1 - Math.max(0, Math.min(1, frac)))));
    }
    var units = opt('units', 'mph');
    function tickHud() {
      if (!hud) return;
      var p = player(), on = !!p && started();
      hud.style.display = on && top == null ? 'flex' : 'none';
      var cashEl = document.getElementById('rr5-cash');
      if (cashEl) { var m = getMoney(); cashEl.style.display = on && top == null ? '' : 'none'; cashEl.innerHTML = '<div class="c">' + money(m) + '</div><div class="b">BANK ' + money(RP.bank()) + '</div>' + (Job.target ? '<div class="j">' + Job.label() + '</div>' : ''); }
      if (!on) { dash.style.display = 'none'; V72.dash(null); return; }
      setRing('hp', (p.health || 0) / 100, true);
      setRing('ar', (p.armour || 0) / 100, (p.armour || 0) > 0);
      setRing('hu', RP.need('hunger') / 100, true);
      setRing('th', RP.need('thirst') / 100, true);
      var v = veh();
      if (!v || top != null) { dash.style.display = 'none'; V72.dash(null); setRing('fu', 0, false); return; }
      dash.style.display = '';
      var sp = speedOf(v), mph = sp * 2.237, show = units === 'kmh' ? sp * 3.6 : mph;
      var gear = mph < 1 ? 'N' : Math.min(6, 1 + Math.floor(mph / 22));
      var band = mph < 1 ? 0.12 : ((mph % 22) / 22) * 0.75 + 0.2;
      var f = Fuel.rec(v), hp = Math.max(0, Math.min(1, (v.health == null ? 1000 : v.health) / 1000));
      dash.querySelector('.spd b').textContent = Math.round(show);
      dash.querySelector('.spd i').textContent = units === 'kmh' ? 'KM/H' : 'MPH';
      dash.querySelector('.gear').textContent = gear;
      dash.querySelector('.rpm div').style.width = Math.round(band * 100) + '%';
      dash.querySelector('.fuelbar div').style.width = Math.round(100 * f.l / f.cap) + '%';
      dash.querySelector('.engbar div').style.width = Math.round(hp * 100) + '%';
      dash.querySelector('.ic.eng').classList.toggle('on', v.engineRunning !== false);
      dash.querySelector('.ic.low').classList.toggle('on', f.l / f.cap < 0.12);
      dash.querySelector('.ic.dmg').classList.toggle('on', hp < 0.4);
      var mv = findVeh(v.modelId); dash.querySelector('.name').textContent = (mv ? mv[1] : '') + (Fuel.filling ? '  Refuelling...' : '');
      setRing('fu', f.l / f.cap, true);
      try { V72.dash({ spd: show, unit: units === 'kmh' ? 'KM/H' : 'MPH', gear: gear, rpm: band, fuel: f.l / f.cap, eng: hp, engOn: v.engineRunning !== false, filling: Fuel.filling, name: mv ? mv[1] : '' }); } catch (e72) {}
    }

    // ---- Fuel (ported from RR rr-dashboard.js RRFuel) ----
    var Fuel = (function () {
      var ST = [['Idlewood Xoomer',1941.6,-1771.3,13.6],['Mulholland Intersection',1004.0,-939.3,42.2],['Flint County',-90.5,-1169.4,2.4],['Dillimore',655.6,-565.0,16.3],['Montgomery',1381.8,459.1,20.3],['Come-A-Lot',2202.0,2475.0,10.8],['Las Venturas Strip South',2114.9,920.0,10.8],['Linden Side',2639.6,1106.0,10.8],['El Quebrados',-1328.5,2677.2,50.1],['Tierra Robada',-1471.5,1863.8,32.6],['Juniper Hollow',-2410.8,976.2,45.4],['Easter Basin',-1675.8,412.3,7.2],['Doherty',-2029.8,156.9,28.8],['Whetstone',-1606.6,-2714.2,48.5],['Angel Pine',-2243.9,-2560.6,32.0],['Redsands East',1596.0,2199.0,10.8],['Bone County',611.5,1694.4,7.0],['Fort Carson',70.4,1218.6,18.8]].map(function (s) { return { name: s[0], x: s[1], y: s[2], z: s[3] }; });
      var AT_PUMP = 16, PRICE = 3.5, map = new WeakMap(), BIG = [403,408,414,431,433,437,443,455,456,498,514,515,524,544,578,407,416,427,432];
      var F = { stations: ST, filling: null };
      function capOf(v) { var m = v && v.modelId; if (BIG.indexOf(m) >= 0) return 160; if ([487,497,469,425,520,519,593,513,417,447,548,563,553,577,592,511,512,476,460].indexOf(m) >= 0) return 300; if (m >= 400 && [481,509,510].indexOf(m) >= 0) return 1e9; return 60; }
      F.rec = function (v) { var r = map.get(v); if (!r) { var c = capOf(v); r = { cap: c, l: c * (0.55 + Math.random() * 0.45), warned: false }; map.set(v, r); } return r; };
      F.nearest = function () { var p = pos(); if (!p) return null; var best = null, bd = 1e9; ST.concat(window.__RR_GAS_EXTRA || []).forEach(function (s) { var d = Math.hypot(s.x - p.x, s.y - p.y); if (d < bd) { bd = d; best = s; } }); return best ? { s: best, d: bd } : null; };
      F.tick = function (dt) {
        var v = veh(); if (!v) { F.filling = null; return; }
        var r = F.rec(v); if (r.cap > 1e8) return;
        if (F.filling) {
          if (F.filling.v !== v || speedOf(v) > 0.8) { F.stop('Refuelling stopped.'); return; }
          var add = Math.min(r.cap - r.l, 12 * dt * (r.cap / 60));
          if (add <= 0.01) { F.stop('Tank full.'); return; }
          var cost = add * PRICE; if (getMoney() < cost) { F.stop('Out of cash.'); return; }
          addMoney(-cost); F.filling.paid += cost; r.l += add; return;
        }
        if (v.engineRunning === false) return;
        var sp = speedOf(v), load = Math.min(1, sp / 45);
        r.l = Math.max(0, r.l - (0.06 + 1.1 * Math.pow(load, 1.2)) * (r.cap / 60) * (dt / 60) * 6 * (r.use || 1));
        if (r.l / r.cap < 0.12 && !r.warned) { r.warned = true; var n = F.nearest(); toast('Low fuel. Nearest station: ' + (n ? n.s.name + ' (' + Math.round(n.d) + 'm)' : 'unknown') + '. Press J there.'); }
        if (r.l / r.cap >= 0.12) r.warned = false;
        if (r.l <= 0) { try { v.engineRunning = false; } catch (e) {} if (!r.empty) { r.empty = true; toast('Out of fuel. Buy a jerry can at a station, then press J.'); } } else r.empty = false;
      };
      F.stop = function (msg) { if (!F.filling) return; var paid = F.filling.paid; F.filling = null; toast(msg + ' Paid ' + money(paid) + '.', 'Fuel'); };
      F.onJ = function () {
        var v = veh(), n = F.nearest();
        if (F.filling) return F.stop('Refuelling stopped.');
        if (v) {
          var r = F.rec(v);
          if (n && n.d <= AT_PUMP) {
            if (speedOf(v) > 0.8) return toast('Stop the vehicle first.');
            if (r.l >= r.cap - 0.5) return toast('Tank is already full.');
            F.filling = { v: v, station: n.s, paid: 0 }; return toast('Refuelling at ' + n.s.name + '... ($' + PRICE + '/L, J to stop)', 'Fuel');
          }
          var jerry = opt('jerry', 0);
          if (jerry > 0 && r.l / r.cap < 0.5) { store.jerry = jerry - 1; save(); r.l = Math.min(r.cap, r.l + 20); r.empty = false; return toast('Used a jerry can (+20 L).'); }
          return toast(n ? 'Nearest station: ' + n.s.name + ', ' + Math.round(n.d) + 'm away.' : 'No station found.');
        }
        if (n && n.d <= AT_PUMP * 2) { if (pay(150, 'Jerry can')) { store.jerry = opt('jerry', 0) + 1; save(); toast('Jerry can bought (' + store.jerry + ' carried).'); } return; }
        toast(n ? 'Walk to ' + n.s.name + ' (' + Math.round(n.d) + 'm) to buy a jerry can.' : 'No station found.');
      };
      return F;
    })();

    // ---- Roleplay (ported from RR rr-roleplay.js / rr-jobs.js) ----
    var RP = (function () {
      var R = {};
      function rp() { if (!store.rp) store.rp = { name: 'Riley', bank: 2500, level: 1, xp: 0, needs: { hunger: 100, thirst: 100, energy: 100 }, lic: {}, inv: { food: 1, drink: 1 }, job: null, lastPay: Date.now() }; return store.rp; }
      R.data = rp; R.bank = function () { return rp().bank; };
      R.need = function (k) { return rp().needs[k]; };
      R.tick = function (dt) {
        var d = rp(), p = player(); if (!p || top != null) return;
        var run = (p.speed || 0) > 4 ? 1.6 : 1;
        d.needs.hunger = Math.max(0, d.needs.hunger - dt * 0.028 * run);
        d.needs.thirst = Math.max(0, d.needs.thirst - dt * 0.04 * run);
        d.needs.energy = Math.max(0, d.needs.energy - dt * 0.012);
        if ((d.needs.hunger <= 0 || d.needs.thirst <= 0) && p.health > 20) p.health = Math.max(20, p.health - dt * 0.4);
        if (Date.now() - d.lastPay > 20 * 60000) payday();
      };
      function payday() {
        var d = rp(), base = d.job ? Job.pay(d.job) : 150, interest = Math.round(d.bank * 0.002);
        d.bank += base + interest; d.lastPay = Date.now(); save();
        toast('Payday: ' + money(base) + ' wage + ' + money(interest) + ' interest deposited.', 'Bank of San Andreas');
      }
      R.xp = function (n) { var d = rp(); d.xp += n; while (d.xp >= d.level * 100) { d.xp -= d.level * 100; d.level++; toast('Roleplay level ' + d.level + '!'); } save(); };
      R.deposit = function (n) { n = Math.floor(+n); if (!(n > 0)) return toast('Amount?'); if (getMoney() < n) return toast('Not enough cash.'); addMoney(-n); rp().bank += n; save(); toast('Deposited ' + money(n) + '.', 'Bank'); };
      R.withdraw = function (n) { n = Math.floor(+n); if (!(n > 0)) return toast('Amount?'); if (rp().bank < n) return toast('Not enough in the bank.'); rp().bank -= n; addMoney(n); save(); toast('Withdrew ' + money(n) + '.', 'Bank'); };
      R.buy = function (item) {
        var shop = { food: 12, drink: 6, burger: 18, pizza: 15, soda: 5 }, n = Fuel.nearest();
        if (!shop[item]) return toast('Shop sells: food $12, drink $6, burger $18, pizza $15, soda $5.');
        if (!n || n.d > 40) return toast('Buy food at any gas station 24/7 store. Nearest: ' + (n ? n.s.name + ' ' + Math.round(n.d) + 'm' : '?'));
        if (pay(shop[item], item)) { var k = /drink|soda/.test(item) ? 'drink' : 'food'; rp().inv[k] = (rp().inv[k] || 0) + 1; save(); }
      };
      R.eat = function (k) {
        k = k === 'drink' ? 'drink' : 'food'; var d = rp();
        if (!(d.inv[k] > 0)) return toast('No ' + k + ' left. Buy some at a gas station (buy ' + k + ').');
        d.inv[k]--; if (k === 'food') d.needs.hunger = Math.min(100, d.needs.hunger + 45); else d.needs.thirst = Math.min(100, d.needs.thirst + 50);
        var p = player(); if (p) p.health = Math.min(100, (p.health || 0) + 10); save(); toast(k === 'food' ? 'You ate.' : 'You drank.');
      };
      R.sleep = function () { rp().needs.energy = 100; save(); toast('You feel rested.'); };
      R.licence = function (t) {
        var price = { driver: 500, truck: 1500, boat: 1000, pilot: 5000, weapon: 2500 }; if (!price[t]) return toast('Licences: driver $500, truck $1500, boat $1000, pilot $5000, weapon $2500.');
        if (rp().lic[t]) return toast('You already hold a ' + t + ' licence.');
        if (pay(price[t], t + ' licence')) { rp().lic[t] = true; R.xp(20); save(); }
      };
      R.card = function () {
        var d = rp(); return 'ID CARD  ' + d.name + '\nLevel ' + d.level + ' (' + d.xp + '/' + d.level * 100 + ' xp)  Job: ' + (d.job || 'unemployed') +
          '\nCash ' + money(getMoney()) + '  Bank ' + money(d.bank) + '\nHunger ' + Math.round(d.needs.hunger) + '  Thirst ' + Math.round(d.needs.thirst) + '  Energy ' + Math.round(d.needs.energy) +
          '\nLicences: ' + (Object.keys(d.lic).join(', ') || 'none') + '\nCarrying: food ' + (d.inv.food || 0) + ', drink ' + (d.inv.drink || 0) + ', jerry cans ' + opt('jerry', 0);
      };
      return R;
    })();

    var Job = (function () {
      var J = { target: null };
      var JOBS = { taxi: { name: 'Taxi driver', car: 420, pay: 250, per: 600, lic: 'driver' }, trucker: { name: 'Trucker', car: 403, pay: 400, per: 1500, lic: 'truck' }, courier: { name: 'Courier', car: 498, pay: 200, per: 500, lic: 'driver' }, paramedic: { name: 'Paramedic', car: 416, pay: 350, per: 800, lic: 'driver' }, police: { name: 'Police officer', car: 596, pay: 450, per: 900, lic: 'driver' }, mechanic: { name: 'Mechanic', car: 525, pay: 300, per: 700, lic: 'driver' }, pilot: { name: 'Pilot', car: 593, pay: 600, per: 2500, lic: 'pilot' } };
      J.list = JOBS; J.pay = function (id) { return JOBS[id] ? JOBS[id].pay : 150; };
      J.join = function (id) { var j = JOBS[id]; if (!j) return toast('Jobs: ' + Object.keys(JOBS).join(', ')); if (j.lic && !RP.data().lic[j.lic]) return toast('You need a ' + j.lic + ' licence (rp licence ' + j.lic + ').'); RP.data().job = id; save(); toast('You are now a ' + j.name + '. Type job start to get work.', 'Jobs'); };
      J.quit = function () { RP.data().job = null; J.target = null; save(); toast('You quit your job.'); };
      J.car = function () { var id = RP.data().job; if (!id) return toast('Join a job first.'); spawn(JOBS[id].car); };
      J.start = function () {
        var id = RP.data().job, p = pos(); if (!id) return toast('Join a job first (job list).'); if (!p) return;
        var pts = Fuel.stations.concat(PLACES.map(function (q) { return { name: q[0], x: q[2], y: q[3], z: q[4] }; })).filter(function (s) { var d = Math.hypot(s.x - p.x, s.y - p.y); return d > 300 && d < 2500; });
        if (!pts.length) pts = Fuel.stations; var t = pts[Math.floor(Math.random() * pts.length)];
        J.target = { name: t.name, x: t.x, y: t.y, start: Date.now() }; toast(JOBS[id].name + ': head to ' + t.name + '. Distance shows top right.', 'Jobs');
      };
      J.label = function () { var p = pos(); if (!J.target || !p) return ''; return 'JOB: ' + J.target.name + ' ' + Math.round(Math.hypot(J.target.x - p.x, J.target.y - p.y)) + 'm'; };
      J.tick = function () {
        if (!J.target) return; var p = pos(); if (!p) return;
        if (Math.hypot(J.target.x - p.x, J.target.y - p.y) < 12) {
          var j = JOBS[RP.data().job] || { per: 300 }, mins = (Date.now() - J.target.start) / 60000, bonus = mins < 3 ? 1.3 : 1;
          var pay = Math.round(j.per * bonus); addMoney(pay); RP.xp(15); toast('Job done at ' + J.target.name + ': +' + money(pay) + (bonus > 1 ? ' (fast bonus)' : ''), 'Jobs'); J.target = null;
        }
      };
      return J;
    })();

    // ---- Radio (RR rr-radio.js stations; streamed online from the RR server) ----
    var Radio = (function () {
      var STATIONS=[["non-stop-pop-100-7-fm","Non-Stop-Pop FM",[["1-thing",229],["6-underground",232],["adult-education",249],["alright",223],["anthem",247],["applause",211],["bad-girls",232],["cooler-than-me",217],["days-go-by",224],["dont-wanna-fall-in-love",238],["everything-she-wants",207],["feel-good-inc",225],["gimme-more",209],["glamorous",239],["i-want-it-that-way",218],["kids",263],["lady-hear-me-tonight",228],["lets-go-all-the-way",221],["living-in-a-box",187],["me-and-u",196],["meet-me-halfway",256],["midnight-city",245],["moves-like-jagger",204],["music-sounds-better-with-you",264],["new-sensation",225],["on-our-own",286],["only-girl-in-the-world",237],["promises-promises",228],["pure-shores",274],["scandalous",241],["send-me-an-angel",234],["smalltown-boy",278],["something-got-me-started",300],["tape-loop",231],["tell-it-to-my-heart",224],["tennis-court",202],["the-rhythm-of-the-night",216],["the-time-is-now",218],["wait",192],["west-end-girls",236],["with-every-heartbeat",253],["work",196]]],["radio-los-santos-106-1-fm","Radio Los Santos",[["100s-life-of-a-mack",208],["a-ap-ferg-work",179],["ab-soul-ft-kendrick-lamar-illuminate",303],["ace-hood-feat-future-and-rick-ross-bugatti",274],["action-bronson-feat-danny-brown-bad-news",155],["chuck-inglish-feat-mac-miller-and-ab-soul-came-thru-easily",277],["clyde-carson-ft-the-team-slow-down",219],["danny-brown-feat-a-ap-rocky-and-zelooperz-kush-coma",284],["freddie-gibbs-sellin-dope",253],["freddie-gibbs-still-livin",123],["g-side-relaxin",182],["gangrene-bassheads",165],["gucci-mane-ft-ciara-too-hood",216],["jay-rock-ft-kendrick-lamar-hood-gone-love-it",246],["kendrick-lamar-a-d-h-d",216],["marion-band-ft-nipsey-hussle-hold-up",230],["problem-and-iamsu-feat-bad-lucc-and-sage-the-gemini-do-it",206],["problem-ft-glasses-malone-say-that-then",173],["schoolboy-q-feat-kendrick-lamar-collard-greens",303],["skeme-millions",248],["the-game-ft-2chainz-and-rick-ross-ali-bomaye",322],["travi-scott-feat-t-i-and-2-chainz-upper-echelon",241],["yg-im-a-real-1",168],["young-scooter-feat-trinidad-james-i-cant-wait",190],["young-scooter-work-feat-gucci-mane",173]]],["los-santos-rock-radio-102-3-fm","Los Santos Rock Radio",[["alannah-myles-black-velvet",301],["belinda-carlisle-circle-in-the-sand",231],["billy-squier-lonely-is-the-night",287],["bob-seger-and-the-silver-bullet-band-hollywood-nights",308],["bob-seger-and-the-silver-bullet-band-night-moves",336],["boston-peace-of-mind",315],["broken-english-comin-on-strong",217],["chicago-if-you-leave-me-now",245],["creedence-clearwater-revival-fortunate-son",147],["def-leppard-photograph",252],["don-johnson-heartbeat",245],["elton-john-saturday-nights-alright-for-fighting",301],["foreigner-dirty-white-boy",231],["gerry-rafferty-baker-street",259],["harry-chapin-cats-in-the-cradle",238],["humble-pie-30-days-in-the-hole",238],["julian-lennon-too-late-for-goodbyes",224],["kansas-carry-on-wayward-son",329],["kenny-loggins-danger-zone",224],["kenny-loggins-im-free-heaven-helps-the-man",231],["mountain-mississippi-queen",161],["pat-benatar-shadows-of-the-night",231],["phil-collins-i-dont-care-anymore",315],["robert-plant-big-log",315],["simple-minds-all-the-things-she-said",259],["starship-we-built-this-city",287],["steve-miller-band-rockn-me",189],["steve-winwood-higher-love",266],["stevie-nicks-i-cant-wait",287],["survivor-burning-heart",238],["the-alan-parsons-project-i-wouldnt-want-to-be-like-you",203],["the-cult-rain",238],["the-doobie-brothers-what-a-fool-believes",224],["the-greg-kihn-band-the-breakup-song",203],["the-small-faces-ogdens-nut-gone-flake",154],["yes-roundabout",525],["zz-top-gimme-all-your-lovin",252]]],["west-coast-classics-95-6-fm","West Coast Classics",[["2pac-ambitionz-az-a-ridah",287],["bone-thugs-n-harmony-1st-of-tha-month",329],["comptons-most-wanted-late-night-hype",301],["cpo-feat-mc-ren-ballad-of-a-menace",280],["dj-quik-dollaz-sense",357],["dr-dre-feat-snoop-dogg-kurupt-and-nate-dogg-the-next-episode",203],["dr-dre-feat-snoop-dogg-still-d-r-e",294],["e-40-feat-the-click-captain-save-a-hoe",301],["eazy-e-feat-ice-cube-no-more-s",252],["geto-boys-mind-playing-tricks-on-me",322],["ice-cube-you-know-how-we-do-it",238],["jayo-felony-sherm-stick",196],["kausion-feat-ice-cube-what-you-wanna-do",252],["king-tee-played-like-a-piano",301],["kurupt-c-walk",315],["luniz-feat-michael-marshall-i-got-5-on-it",259],["mack-10-and-tha-dogg-pound-nothin-but-the-cavi-hit",245],["mc-eiht-streiht-up-menace",280],["n-w-a-appetite-for-destruction",210],["n-w-a-gangsta-gangsta",350],["snoop-dogg-gin-and-juice",224],["south-central-cartel-servin-em-heat",266],["spice-1-feat-mc-eiht-the-murda-show",266],["tha-dogg-pound-what-would-u-do",315],["the-conscious-daughters-we-roll-deep",266],["the-lady-of-rage-feat-snoop-dogg-afro-puffs",294],["too-hort-so-you-want-to-be-a-gangster",252],["warren-g-this-d-j",217],["westside-connection-bow-down",217]]],["rebel-radio-101-9-fm","Rebel Radio",[["c-w-mccall-convoy",252],["charlie-feathers-cant-hardly-stand-it",175],["charlie-feathers-get-with-it",126],["hank-thompson-i-dont-hurt-anymore",175],["hasil-adkins-get-outta-my-car",238],["homer-and-jethro-she-made-toothpicks-of-the-timber-of-my-heart",140],["jerry-reed-you-took-all-the-ramblin-out-of-me",140],["johnny-cash-the-general-lee",182],["johnny-paycheck-it-wont-be-long-and-ill-be-hating-you",154],["marvin-jackson-dippin-snuff",154],["ozark-mountain-daredevils-if-you-wanna-get-to-heaven",203],["ray-price-crazy-arms",161],["tammy-wynette-d-i-v-o-r-c-e",182],["the-highwaymen-highwayman",189],["waylon-jennings-are-you-sure-hank-done-it-this-way",175],["waylon-jennings-i-aint-living-long-like-this",294],["willie-nelson-whiskey-river",252]]],["channel-x-99-1-fm","Channel X",[["adolescents-amoeba",196],["agent-orange-bored-of-you",112],["black-flag-my-war",231],["circle-jerks-rock-house",154],["d-o-a-the-enemy",175],["d-r-i-i-dont-need-society",98],["descendents-pervert",112],["fear-the-mouth-dont-stop-the-trouble-with-women-is",140],["mdc-john-wayne-was-a-nazi",126],["off-whats-next",133],["redd-kross-linda-blair",126],["suicidal-tendencies-subliminal",189],["t-s-o-l-abolish-government-silent-majority",126],["the-germs-lexicon-devil",133],["the-weirdos-life-of-crime",140],["the-zeros-dont-push-me-around",154],["x-los-angeles",147],["youth-brigade-blown-away",168]]],["radio-mirror-park-88-9-fm","Radio Mirror Park",[["age-of-consent-colours",266],["age-of-consent-heartbreak",224],["battle-tapes-feel-the-same",280],["black-strobe-boogie-in-zero-gravity",210],["cut-copy-strangers-in-the-wind",287],["dan-croll-from-nowhere-baardsen-remix",273],["dj-mehdi-lucky-boy-outlines-remix",273],["dom-living-in-america",196],["favored-nations-the-set-up",210],["feathers-dark-matter",238],["health-high-pressure-dave",196],["holy-ghost-hold-on",364],["hot-chip-flutes",476],["jai-paul-jasmine-demo-version",259],["kauf-when-youre-out",315],["little-dragon-crystalfilm",266],["living-days-little-white-lie",175],["miami-horror-sometimes",259],["mitzi-truly-alive",315],["neon-indian-change-of-coast",203],["neon-indian-polish-girl",266],["niki-and-the-dove-the-drummer",238],["nite-jewel-nowhere-to-go",245],["one-girl-one-boy",217],["panama-always",245],["poolside-do-you-believe",259],["sbtrkt-feat-roses-gabor-pharaohs",224],["scenic-mesmerised",224],["the-c90s-shine-a-light-flight-facilities-remix",350],["the-chain-gang-of-1974-sleepwalking",224],["the-ruby-suns-in-real-life",252],["tony-castles-heart-in-the-pipes-kauf-remix",294],["toro-y-moi-new-beat",252],["toro-y-moi-so-many-details",294],["twin-shadow-forget",231],["twin-shadow-old-love-new-love",231],["twin-shadow-shooting-holes",210],["y-a-c-h-t-psychic-city-classixx-remix",259],["yeasayer-dont-come-close",217],["yeasayer-o-n-e",322]]],["space-103-2","Space 103.2",[["bernard-wright-haboglabotribin",273],["billy-ocean-nights-feel-like-gettin-down",287],["bootsys-rubber-band-id-rather-be-with-you",308],["cameo-back-and-forth",238],["central-line-walking-into-sunshine",476],["d-train-youre-the-one-for-me",441],["dazz-band-joystick",315],["eddie-murphy-party-all-the-time",266],["evelyn-champagne-king-im-in-love-12-version",364],["imagination-flashback",273],["kano-cant-hold-back-your-loving",469],["kleeer-tonight",322],["one-way-cutie-pie",343],["parliament-flash-light",280],["parliament-mothership-connection-star-child",378],["rick-james-give-it-to-me-baby",252],["roger-do-it-roger",511],["sho-nuff-funkasize-you",175],["stevie-wonder-skeletons",308],["taana-gardner-heartbeat-club-version",609],["the-fatback-band-gotta-get-my-hands-on-some-money",490],["zapp-heartbreaker-pts-1-2",259]]],["vinewood-boulevard-radio","Vinewood Boulevard Radio",[["bass-drum-of-death-crawling-after-you",238],["bleached-next-stop",161],["ceremony-hysteria",161],["coliseum-used-blood",238],["fidlar-cocaine",203],["hot-snakes-this-mystic-decade",196],["jeff-the-brotherhood-sixpack",161],["metz-wet-blanket",245],["mind-spiders-fall-in-line",224],["moon-duo-sleepwalker",308],["nobunny-gone-for-good",210],["sam-flax-fire-doesnt-burn-itself",336],["shark-california-grrls",189],["the-black-angels-black-grease",280],["the-men-turn-it-around",245],["the-orwells-who-needs-you",210],["the-soft-pack-answer-to-yourself",210],["thee-oh-sees-the-dream",427],["ty-segall-band-diddy-wah-diddy",154],["wavves-nine-is-god",308]]],["the-lowdown-91-1","The Lowdown 91.1",[["aaron-neville-hercules",259],["b-t-express-do-it-til-youre-satisfied",197],["brass-construction-changin",504],["el-chicano-viva-tirado",287],["george-mccrae-i-get-lifted",166],["jackson-sisters-i-believe-in-miracles",189],["johnny-guitar-watson-superman-lover",350],["marlena-shaw-california-soul",189],["ohio-players-climax",259],["pleasure-bouncy-lady",238],["smokey-robinson-cruisin",364],["the-chakachas-stories",260],["the-delfonics-funny-feeling",301],["the-delfonics-ready-or-not-here-i-come",126],["the-five-stairsteps-o-o-h-child",203],["the-soul-searchers-ashleys-roachclip",343],["the-trammps-rubberband",322],["the-undisputed-truth-smiling-faces-sometimes",196],["war-cisco-kid",280],["war-feat-eric-burdon-magic-mountain",259]]],["east-los-fm-106-2-fm","East Los FM",[["criminal-sound-el-hijo-de-la-cumbia-remix",259],["don-cheto-el-tatuado",203],["fandango-autos-moda-y-rock-and-roll",196],["hechizeros-band-el-sonidito",210],["instituto-mexicano-del-sonido-es-toy",210],["jessy-bulbo-maldito",189],["la-liga-ft-alika-nueva-alianza-tengo-el-don",189],["la-sonora-dinamita-se-me-perdio-la-cadenita",161],["la-vida-boheme-radio-capital",280],["los-angeles-negros-el-rey-y-yo",133],["los-buitres-de-culiacan-sinaloa-el-cocaino",161],["los-tigres-del-norte-la-granja",238],["maldita-vecindad-y-los-hijos-del-5to-patio-pachuco",203],["milkman-fresco",231],["shes-a-tease-fiebre-de-jack",210]]],["blue-ark","Blue Ark",[["busy-signal-feat-damian-jr-gong-marley-kingston-town-remix",224],["chronixx-odd-ras",182],["danny-hensworth-mr-money-man",238],["demarco-loyal-royals-remix",147],["dennis-brown-money-in-my-pocket",238],["gregory-isaacs-night-nurse",252],["half-pint-crazy-girl",238],["i-octane-topic-of-the-day",224],["joe-gibbs-and-the-professionals-chapter-three",224],["junior-delgado-sons-of-slaves",406],["konshens-gun-shot-a-fire",203],["lee-scratch-perry-and-the-full-experience-disco-devil",490],["lee-scratch-perry-and-the-upsetters-i-am-a-madman",350],["lee-scratch-perry-money-come-and-money-go",294],["lee-scratch-perry-roast-fish-and-cornbread",434],["protoje-kingston-be-wise",259],["the-upsetters-grumblin-dub",210],["tommy-lee-sparta-psycho",161],["vybz-kartel-addi-truth",182],["vybz-kartel-feat-popcaan-we-never-fear-dem",175],["yellowman-nobody-move-nobody-get-hurt",224]]],["worldwide-fm","WorldWide FM",[["anushka-world-in-a-room",336],["candido-thousand-finger-man",567],["cashmere-cat-mirror-maru",252],["chvrches-recover-cid-rim-remix",357],["clap-clap-viajero",245],["dam-funk-killdat",427],["django-django-waveforms",280],["donald-byrd-you-and-the-music",336],["earl-sweatshirt-feat-vince-staples-and-casey-veggies-hive",287],["flume-what-you-need",259],["four-tet-kool-fm",322],["guts-brand-new-revolution",301],["hackman-forgotten-notes",280],["inc-the-place",231],["jamie-lidell-runaway",238],["jimmy-edgar-let-yrself-be",385],["jon-wayne-black-magic",189],["kyodai-breaking",420],["lion-babe-treat-me-like-fire",259],["maga-bo-feat-rosangela-macedo-and-marcelo-yuka-no-balanco-da-canoa",273],["mala-ghost",259],["mount-kimbie-made-to-stray",301],["owiny-sigoma-band-harpoon-land",147],["portishead-numb",245],["randy-crawford-street-life",266],["richard-spaven-1759",273],["roman-gianarthur-i-69",252],["sinkane-feat-salvatore-principato-shark-week",140],["smokey-robinson-why-you-wanna-see-my-bad-side",238],["swindle-forest-funk",287],["the-gaslamp-killer-nissim",280],["the-hics-cold-air",245],["tom-browne-throw-down",245],["toro-y-moi-harm-in-change",252],["trickski-beginning",420],["tucillo-and-kiko-navarro-feat-amor-lovery-slow-cuban-vibe-mix",434],["william-onyeabor-body-and-soul",630],["yuna-live-your-life-melo-x-motherland-god-mix",280]]],["flylo-fm","FlyLo FM",[["alain-goraguer-meditation-des-enfants",98],["alain-goraguer-ten-et-tiwa-dorment",112],["aphex-twin-windowlicker",357],["captain-murphy-evil-grin",133],["clams-casino-crystals",210],["curtis-mayfield-eddie-you-should-know-better",140],["dabrye-encoded-flow",182],["dimlite-into-vogon-skulls",210],["dj-rashad-its-wack",308],["doom-masquatch",119],["doris-you-never-come-closer",266],["flying-lotus-be-spin",210],["flying-lotus-catapult-man",203],["flying-lotus-computer-face-rmx",210],["flying-lotus-crosswerved",147],["flying-lotus-early-mountain",112],["flying-lotus-feat-erykah-badu-see-thru-to-u",154],["flying-lotus-feat-krayzie-bone-medication-medication",140],["flying-lotus-feat-niki-randa-getting-there",119],["flying-lotus-feat-niki-randa-the-kill",217],["flying-lotus-osaka-trade",168],["flying-lotus-stonecutters",266],["flying-lotus-the-diddler",308],["hudson-mohawke-100hm",203],["kaskade-4-am-araabmuzik-remix",273],["kingdom-stalker-ha",238],["knower-fuck-the-makeup-skip-the-shower",127],["lapalux-make-money",112],["machinedrum-she-died-there",252],["mono-poly-and-thundercat-b-adams",105],["outkast-elevators-me-and-you",280],["shadow-child-23",350],["the-gaslamp-killer-shred-you-to-bits",161],["thundercat-oh-sheit-its-x",238],["tyler-the-creator-garbage",217],["xxyyxx-work-title-what-we-want",224]]],["soulwax-fm","Soulwax FM",[["daniel-avery-naive-response",336],["daniel-maloso-body-music",385],["fatal-error-fatal-error",364],["fkclub-the-strange-art",364],["goose-synrise",231],["green-velvet-and-harvard-bass-lazer-beams",392],["jackson-and-his-computerband-arp-1",322],["joe-goddard-feat-valentina-gabriel",280],["matias-aguayo-el-sucu-tucu",245],["mim-suleiman-mingi",336],["palmbomen-stock",189],["pulp-after-you",441],["supersempfft-lets-beam-him-up",224],["the-hacker-shockwave",413],["tiga-plush",287],["tom-rowlands-nothing-but-pleasure",518],["transistorcake-mr-croissant-taker",280],["zombie-nation-tryouts",252]]],["the-lab-94-5-fm","The Lab",[["ab-soul-feat-aloe-blacc-trouble",231],["curren-y-and-freddie-gibbs-fetti",287],["e-40-feat-dam-funk-and-ariel-pink-california",245],["gangrene-feat-samuel-t-herring-and-earl-sweatshirt-play-it-cool",245],["king-avriel-feat-a-ap-ferg-20s-50s-100s",273],["little-dragon-wanderer",287],["mc-eiht-and-freddie-gibbs-feat-kokane-welcome-to-los-santos",238],["mndr-feat-killer-mike-lock-and-load",273],["phantogram-k-y-s-a",273],["popcaan-feat-freddie-gibbs-born-bad",217],["tunde-adebimpe-feat-sal-p-and-sinkane-speedline-miracle-masterpiece",259],["vybz-kartel-fast-life",217],["wavves-leave",203]]],["los-santos-underground-radio","Los Santos Underground Radio",[["adam-port-planet-9",455],["alex-metric-and-ten-ven-the-q",378],["am-trad-billionaire-the-plan",455],["ara-koufax-natural-states",392],["art-of-noise-beat-box",301],["aux-88-sharivari",336],["bryan-ferry-dont-stop-the-dance-todd-terje-remix",644],["caravaca-yes-i-do",329],["carl-finlow-convergence",350],["cevin-fisher-the-freaks-come-out",609],["chris-lum-youre-mine",497],["d-lynnwood-bitcoins",266],["denis-horvat-madness-of-many",434],["derrick-carter-where-u-at",399],["dubfire-the-end-to-my-beginning",532],["floorplan-spin",371],["future-four-connection",399],["joe-jackson-steppin-out",224],["johannes-brecht-incoherence",406],["leonard-cohen-you-want-it-darker",581],["marcus-l-telstar",420],["mashrou-leila-roman",364],["matthew-dear-monster",322],["metro-area-miura",420],["nancy-martin-cant-believe",399],["oni-ayhun-oar03-b",693],["p-funk-all-stars-hydraulic-pump-pt-3",539],["rite-de-passage-quinquerime",168],["romanthony-bring-u-up",427],["ron-hardy-sensation-2",588],["ron-hardy-sensation",588],["sharif-laffrey-and-dance",875],["solar-5-seconds",434],["solomun-customer-is-king",490],["solomun-ich-muss-los",455],["steve-poindexter-computer-madness",259],["swayzak-in-the-car-crash",371],["tale-of-us-1911",420],["tale-of-us-another-world",413],["tale-of-us-anywhere",350],["tale-of-us-disgracelands",336],["tale-of-us-endless-journey",385],["tale-of-us-fishermans-horizon",434],["tale-of-us-heart-of-darkness",371],["tale-of-us-in-hyrule",448],["tale-of-us-morgans-fate",462],["tale-of-us-myst",504],["tale-of-us-overture",273],["tale-of-us-seeds",469],["tale-of-us-solitude",420],["tale-of-us-symphony-of-the-night",427],["tale-of-us-the-portal",294],["tale-of-us-trevors-dream",399],["tale-of-us-valkyr",420],["tale-of-us-vinewood-blues",462],["ten-city-devotion",441],["the-black-madonna-a-jealous-heart-never-rests",504],["the-black-madonna-ft-jamie-principle-we-still-believe",420],["the-black-madonna-he-is-the-voice-i-hear",651],["the-black-madonna-we-can-never-be-apart",462],["the-egyptian-lover-electro-pharaoh",448],["tiga-bugatti",329],["truncate-wrktrx3",322],["tuff-city-kids-ft-joe-goddard-reach-out",350],["warp-factor-9-the-atmospherian",280]]],["blonded-radio-97-8-fm","Blonded Los Santos 97.8 FM",[["aphex-twin-iz-us",182],["burial-hiders",287],["chief-keef-feat-king-louie-winnin",252],["curtis-mayfield-so-in-love",322],["drexciya-andreaen-sand-dunes",385],["frank-ocean-chanel",217],["frank-ocean-crack-rock",231],["frank-ocean-ivy",259],["frank-ocean-nights",315],["frank-ocean-pretty-sweet",168],["frank-ocean-provider",252],["future-codeine-crazy",357],["gunna-feat-playboi-carti-ysl",161],["jay-z-dead-presidents-ii",273],["jme-feat-giggs-man-dont-care",217],["joy-again-on-a-farm",112],["les-ya-toupas-du-zaire-je-ne-bois-pas-beaucoup",553],["lil-sko-miss-white-cocaine",217],["lil-uzi-vert-for-real",182],["marvin-gaye-when-did-you-stop-loving-me",385],["mc-mack-ez-come-ez-go",245],["migos-first-48",217],["panda-bear-mr-noah",224],["sandy-alex-g-master",119],["schoolboy-q-feat-lance-skiiiwalker-kno-ya-wrong",336],["suspect-fbg",196],["swv-rain",259],["todd-rundgren-international-feel",175]]],["k-u-l-t-99-1-fm","KULT FM 99.1",[["ariel-pink-four-shadows",231],["automatic-too-much-money",140],["certain-ratio-faceless",147],["charanjit-singh-madhuvanti",315],["colourbox-baby-i-love-you-so",413],["connie-francis-many-tears-ago",119],["crack-cloud-drab-measure",287],["daf-liebe-auf-den-ersten-blick",245],["danzig-deep",245],["gloria-jones-tainted-love",168],["grauzone-eisbar",301],["icky-blossoms-cycle",196],["iggy-pop-nightclubbing",266],["joy-division-shes-lost-control",245],["lea-porcelain-pool-song",245],["ll-cool-j-going-back-to-cali",238],["mac-demarco-on-the-level",238],["mc-shan-feat-tj-swan-left-me-lonely",266],["misfits-tv-casualty",154],["new-order-age-of-consent",329],["nick-lowe-so-it-goes",161],["promiseland-take-down-the-house",196],["ramones-time-bomb",133],["t-la-rock-its-yours",273],["the-cramps-human-fly",140],["the-slits-typical-girls",245],["the-stooges-down-on-the-street",231],["the-strokes-hard-to-explain",231],["the-strokes-the-adults-are-talking",322],["the-the-this-is-the-day",308],["the-voidz-alien-crime-lord",280],["the-voidz-where-no-eagles-fly",294],["viagra-boys-girls-and-boys",287]]],["still-slipping-los-santos","Still Slipping Los Santos",[["backroad-gee-feat-ambush-and-pa-salieu-party-popper",224],["blanco-shippuden",189],["celine-gillain-wealthy-humans",294],["cruel-santino-sparky",154],["dj-byano-digdim-patrol",126],["dj-n-fox-5-violinos",266],["dj-scud-no-love",217],["frank-ocean-cayendo-sango-remix",182],["frankel-and-harper-trimmers-instinct-remix",329],["horsepower-productions-givin-up-on-love",441],["instinct-operation",357],["josi-devil-the-devils-dance",238],["joy-orbison-and-overmono-bromley",420],["joy-orbison-coyp",343],["kemikal-a-wah",245],["ko-and-joy-orbison-movements",189],["ko-whip",182],["kwengface-mad-about-bars",273],["l-u-c-y-almost-blue",182],["m1llionz-no-rap-cap",196],["mez-babylon-cant-roll",182],["mr-mankwa-feediback",182],["mr-mitch-not-modular",399],["overmono-pieces-of-8",336],["pa-salieu-no-warnin",203],["pearly-polar",196],["poison-anna-submission",182],["rap-mad-friday",266],["spooky-joyride",259],["thomas-bush-presence-martin",189],["time-cow-and-rtkal-elephant-man",427],["waifer-shower-hour",196]]],["motomami","MOTOMAMI Los Santos",[["alberto-stylee-tumbando-fronte",175],["arca-feat-rosalia-klk",238],["arca-machote",175],["armando-100-of-disin-you",406],["aventura-mi-corazoncito",252],["bad-gyal-a-la-mia",175],["camaron-de-la-isla-volando-voy",217],["caroline-polachek-bunny-is-a-rider",196],["chucky73-dominicana",154],["daddy-yankee-salgo-pa-la-calle",273],["dj-slugo-418-bounce-mix",189],["dj-spinn-bounce-n-break-yo-back",161],["justice-stress",301],["kaydy-cain-algo-como-tu-feat-los-del-control",196],["la-goony-chonga-duro-2005",161],["las-guanabanas-vamos-pa-la-disco",175],["likkle-vybz-and-likkle-addi-skinny-jeans",203],["monchy-and-alexandra-dos-locos",252],["mr-fingers-mystery-of-love",434],["nejo-and-dalmata-vacilar-contigo",196],["playboi-carti-rockstar-made",203],["popcaan-body-so-good",231],["q-take-me-where-your-heart-is",203],["rauw-alejandro-nubes",189],["rosalia-a-pale",147],["rosalia-and-j-balvin-con-altura-feat-el-guincho",168],["rosalia-di-mi-nombre-cap-8-extasis",189],["rosalia-feat-the-weeknd-la-fama",196],["soulja-boy-snap-and-roll",231],["tokischa-and-rosalia-linda",147],["tokischa-haraca-kiko-el-cherry-scom-tukuntaso",203],["willie-colon-and-hector-lavoe-calle-luna-calle-sol",231],["young-cister-xulita-feat-kaydy-cain",189]]],["ifruit-radio","iFruit Radio",[["alkaline-with-the-thing",231],["baauer-and-channel-tres-ft-danny-brown-ready-to-go",182],["burna-boy-ft-zlatan-killin-dem",231],["city-girls-act-up",168],["d-block-europe-kitchen-kings",203],["d-double-e-and-watch-the-ride-original-format-ft-dj-die-dismantle-and-dj-randall",224],["dababy-bop",168],["dababy-ft-kevin-gates-pop-star",189],["danny-brown-dance-in-the-water",168],["denzel-curry-and-ybn-cordae-alienz",154],["essie-gang-ft-sq-diesel-pattern-chanel",154],["freddie-gibbs-and-madlib-crime-pays",189],["headie-one-ft-skepta-back-to-basics-floating-points-remix",203],["j-hus-must-be",217],["jme-ft-giggs-knock-your-block-off",224],["koffee-ft-gunna-w",273],["kranium-ft-aj-tracey-money-in-the-bank",168],["megan-thee-stallion-ft-dababy-cash-shit",203],["naira-marley-opotoyi",224],["pop-smoke-100k-on-the-coupe",119],["schoolboy-q-numb-numb-juice",126],["shoreline-mafia-wings",154],["skepta-and-aj-tracey-kiss-and-tell",203],["skepta-and-nafe-smalls-greaze-mode",175],["slowthai-i-need",126],["the-egyptian-lover-everything-she-wants",280],["travis-scott-highest-in-the-room",182],["young-thug-ft-gunna-and-travis-scott-hot",322]]],["blaine-county-radio-96-5-fm","Blaine County Radio",[["blaine-county-radio-96-5-fm",5079]]],["west-coast-talk-radio-95-6-fm","West Coast Talk Radio",[["west-coast-talk-radio-95-6-fm",5815]]]];
      var BASE = 'https://pub-98fdd0dd88674bbf89e0c27c2a1937ca.r2.dev/gta-5/';
      var R = { stations: STATIONS }, fails = 0, audio = null, idx = opt('radioStation', 0), vol = opt('radioVol', 0.6), playing = -2, wasIn = false;
      function url(st, tr) { return BASE + encodeURIComponent(st[0]) + '/' + encodeURIComponent(tr[0]) + '.mp3'; }
      function a() { if (!audio) { audio = new Audio(); audio.removeAttribute('crossorigin'); audio.preload = 'auto'; audio.addEventListener('ended', function () { fails = 0; play(idx, true); }); audio.addEventListener('playing', function () { fails = 0; }); audio.addEventListener('error', function () { if (!audio.src || playing < 0) return; log('radio: could not load ' + audio.src); fails++; if (fails <= 3) { play(idx, true); } else { toast('This station could not load. Spck can block outside music; it works when the game is hosted normally (e.g. GitHub Pages or Vercel).', 'Radio'); stop(); fails = 0; } }); } return audio; }
      function stop() { if (audio) audio.pause(); playing = -2; }
      function play(i, next) {
        if (i >= STATIONS.length || i < 0) { stop(); playing = -1; return; }
        var st = STATIONS[i], tr = st[2][Math.floor(Math.random() * st[2].length)], au = a();
        au.src = url(st, tr); au.volume = vol;
        au.onloadedmetadata = function () { if (!next && tr[1] > 60) try { au.currentTime = Math.random() * (tr[1] - 30); } catch (e) {} };
        var pr = au.play(); if (pr && pr.catch) pr.catch(function () {}); playing = i;
      }
      R.name = function () { return idx >= STATIONS.length ? 'Radio Off' : STATIONS[idx][1]; };
      R.set = function (i) { var n = STATIONS.length + 1; idx = ((i % n) + n) % n; store.radioStation = idx; save(); if (veh()) { play(idx); toast(R.name(), 'Radio'); } };
      R.next = function (d) { R.set(idx + (d || 1)); };
      R.volume = function (v) { vol = Math.max(0, Math.min(1, +v)); store.radioVol = vol; save(); if (audio) audio.volume = vol; };
      var paused = false;
      R.tick = function () {
        // v5.8: menus only pause the radio; the same song resumes where it was when they close
        var inV = !!veh(), menu = top != null || !!U._ui;
        if (!inV) { if (wasIn) stop(); wasIn = false; paused = false; return; }
        if (!wasIn) { wasIn = true; paused = false; play(idx); if (idx < STATIONS.length) toast(R.name(), 'Radio'); }
        if (menu && !paused) { paused = true; if (audio && playing >= 0) audio.pause(); }
        else if (!menu && paused) { paused = false; if (audio && playing >= 0 && audio.src && audio.paused) { var pr = audio.play(); if (pr && pr.catch) pr.catch(function () {}); } }
      };
      return R;
    })();

    // ---- Custom .glb vehicles: config file (custom/vehicles/vehicles.json) + dev editor ----
    // GLB_EDITOR: the in-game editor is a developer tool. Set to false before you publish so players
    // can't add vehicles; the shipped list then comes only from custom/vehicles/vehicles.json.
    var GLB_EDITOR = false; // v5.2: players cannot add vehicles
    // editor only runs on the dev server (npm run dev), never in the published build
    function glbEditorOn() { return GLB_EDITOR && !!G(); }
    var GLB_FIELDS = [
      ['name', 'Name', 'text', 'My Car'],
      ['file', 'File (relative path inside assets/vehicles/)', 'text', 'mycar.glb'],
      ['category', 'Category', ['car', 'bike', 'heli', 'plane', 'boat', 'trailer', 'train'], 'car'],
      ['baseModel', 'Base vehicle id for physics (400-611)', 'number', 411],
      ['scale', 'Scale (0 = auto fit to base car)', 'number', 0],
      ['yaw', 'Rotate model (degrees)', 'number', 0],
      ['offsetX', 'Offset X (m)', 'number', 0],
      ['offsetY', 'Offset Y / height (m)', 'number', 0],
      ['offsetZ', 'Offset Z (m)', 'number', 0],
      ['pitch', 'Rotate X / pitch (degrees)', 'number', 0],
      ['roll', 'Rotate Z / roll (degrees)', 'number', 0],
      ['spawnHeight', 'Spawn height (m above ground)', 'number', 0],
      ['maxSpeed', 'Top speed (mph, 0 = stock)', 'number', 0],
      ['accel', 'Acceleration multiplier (1 = stock)', 'number', 1],
      ['mass', 'Mass (kg, 0 = stock)', 'number', 0],
      ['weight', 'Weight / gravity multiplier (1 = stock)', 'number', 1],
      ['fuelCap', 'Fuel tank (litres, 0 = stock)', 'number', 0],
      ['fuelUse', 'Fuel use multiplier (1 = stock)', 'number', 1],
      ['price', 'Price ($)', 'number', 0],
      ['hideOriginal', 'Hide the base car body', ['yes', 'no'], 'yes'],
      ['enabled', 'Enabled', ['yes', 'no'], 'yes']
    ];
    var Glb = (function () {
      var G5 = { list: [], fileList: [] }, cache = {}, dressed = new WeakMap(), blobs = {}, shells = new WeakMap();
      function norm(d) {
        var o = {}; GLB_FIELDS.forEach(function (f) { var v = d[f[0]]; if (v === undefined || v === null || v === '') v = f[3]; if (f[2] === 'number') v = +v || 0; o[f[0]] = v; });
        if (Array.isArray(d.offset)) { o.offsetX = +d.offset[0] || 0; o.offsetY = +d.offset[1] || 0; o.offsetZ = +d.offset[2] || 0; }
        if (d.hideOriginal === false) o.hideOriginal = 'no'; if (d.hideOriginal === true) o.hideOriginal = 'yes';
        if (d.enabled === false) o.enabled = 'no'; if (d.enabled === true) o.enabled = 'yes';
           if (d.rotY && !d.yaw) o.yaw = d.rotY * 180 / Math.PI;
   o.id = String(d.id || d.name || ''); if (!d.name && d.id) o.name = String(d.id);
   o.parts = Array.isArray(d.parts) ? d.parts : []; o.spawnable = d.spawnable !== false;
   if (d.fuelCapacity && !d.fuelCap) o.fuelCap = +d.fuelCapacity || 0;
   if (d.fuelConsumption && !d.fuelUse) o.fuelUse = Math.max(0.2, Math.min(5, (+d.fuelConsumption || 0.012) / 0.012));
   if (d.acceleration && !d.accel) o.accel = Math.max(0.3, Math.min(3, (+d.acceleration || 8) / 8));
   if (Array.isArray(d.rotation)) { o.pitch = +d.rotation[0] || 0; o.yaw = +d.rotation[1] || 0; o.roll = +d.rotation[2] || 0; }
   else if (d.rotation && typeof d.rotation === 'object') { o.pitch = +d.rotation.x || 0; o.yaw = +d.rotation.y || 0; o.roll = +d.rotation.z || 0; }
   if (d.offset && !Array.isArray(d.offset) && typeof d.offset === 'object') { o.offsetX = +d.offset.x || 0; o.offsetY = +d.offset.y || 0; o.offsetZ = +d.offset.z || 0; }
   try { var t = (opt('mechTune', {}) || {})[o.id || o.name]; if (t) for (var k in t) { if (k === 'offset' || k === 'rotation') continue; o[k] = t[k]; } } catch (e) {}
   try { var aj = (opt('vehAdjust', {}) || {})[o.id || o.name]; if (aj) for (var k2 in aj) o[k2] = aj[k2]; } catch (e) {}
   return o;
      }
      function merge() {
        var by = {}, out = [];
        G5.fileList.forEach(function (d) { var n = norm(d); n._src = 'file'; by[n.name.toLowerCase()] = n; out.push(n); });
        if (glbEditorOn()) (opt('glbCars', []) || []).forEach(function (d) { var n = norm(d); n._src = 'editor'; var k = n.name.toLowerCase(); if (by[k]) out.splice(out.indexOf(by[k]), 1, n); else out.push(n); by[k] = n; });
        (G5.cfg && G5.cfg.defs || []).forEach(function (n) { var k = String(n.name).toLowerCase(); if (by[k] && by[k]._src !== 'cfg') out.splice(out.indexOf(by[k]), 1); out.push(n); by[k] = n; });
        G5.list = out.filter(function (d) { return d.enabled !== 'no' && d.spawnable !== false; }); G5.all = out;
      }
      // ---- v5.8 hard-coded vehicle config: custom/vehicles.json (read-only in game, no importer, no editor) ----
      var CFG_CATS = ['car', 'bike', 'heli', 'plane', 'boat', 'trailer', 'train'];
      var CFG_CLASS = { compact: 436, sedan: 405, coupe: 527, sports: 402, super: 411, muscle: 475, suv: 579, pickup: 554, van: 482, truck: 499, bike: 521, police: 596, taxi: 420 };
      var CFG_CATBASE = { bike: 521, heli: 487, plane: 593, boat: 452, trailer: 435, train: 538 };
      var CFG_FIELDS = 'enabled (show in spawner/dealer), name, short (search/terminal name), file (path relative to custom/, e.g. models/vehicles/custom_01.glb, or a full https URL), category (car|bike|heli|plane|boat|trailer|train), class (compact, sedan, coupe, sports, super, muscle, suv, pickup, van, truck, bike, police, taxi), baseModel (GTA SA id, 0 = use class), price, buyable (false = spawner only), size (length in m, 0 = match base), scale (extra multiplier, 0 = none), forward (auto|+z|-z|+x|-x), yaw (deg), rot [x,y,z] deg, offset [x,y,z] m (y = up), groundY, hideBase, color (#rrggbb), spinWheels, wheels {lf,rf,lb,rb} (node names, empty = auto), wheelAxis, spinDir (1/-1), wheelRadius (0 = measure), steer, steerAxis, steerDir (1/-1), maxSteer (deg)';
      G5.cfg = { slots: [], defs: [], err: null, loaded: false };
      function cfgDef(sl) {
        var cat = CFG_CATS.indexOf(String(sl.category || 'car').toLowerCase()) >= 0 ? String(sl.category).toLowerCase() : 'car';
        var cls = String(sl.class || '').toLowerCase(), rot = Array.isArray(sl.rot) ? sl.rot : [0, 0, 0], off = Array.isArray(sl.offset) ? sl.offset : [0, 0, 0];
        var base = +sl.baseModel || CFG_CLASS[cls] || CFG_CATBASE[cat] || 411;
        if (cat === 'bike' && !(+sl.baseModel) && cls !== 'bike' && cls !== 'police') base = 521;
        if (cat === 'bike' && cls === 'police' && !(+sl.baseModel)) base = 523;
        var d = norm({ id: sl.id, name: sl.name || sl.short || sl.id, file: sl.file, category: cat, baseModel: base });
        d._cfg = true; d._src = 'cfg'; d.short = String(sl.short || '').toLowerCase(); d.cls = cls; d.price = +sl.price || 0; d.buyable = sl.buyable !== false;
        d.size = +sl.size || 0; d.xscale = +sl.scale || 0; d.scale = 0; d.forward = String(sl.forward || 'auto');
        d._uYaw = (+sl.yaw || 0) + (+rot[1] || 0); d.pitch = +rot[0] || 0; d.roll = +rot[2] || 0; d.yaw = d._uYaw;
        d.offsetX = +off[0] || 0; d.offsetY = (+off[1] || 0) + (+sl.groundY || 0); d.offsetZ = +off[2] || 0;
        d.hideOriginal = sl.hideBase === false ? 'no' : 'yes'; d.color = /^#[0-9a-f]{6}$/i.test(sl.color || '') ? sl.color : '';
        d.spinWheels = sl.spinWheels !== false; d.wheels = sl.wheels || {}; d.wheelAxis = /^[xyz]$/.test(sl.wheelAxis) ? sl.wheelAxis : 'x'; d.spinDir = +sl.spinDir < 0 ? -1 : 1;
        d.wheelRadius = +sl.wheelRadius || 0; d.steer = sl.steer !== false; d.steerAxis = /^[xyz]$/.test(sl.steerAxis) ? sl.steerAxis : 'y'; d.steerDir = +sl.steerDir < 0 ? -1 : 1; d.maxSteer = +sl.maxSteer || 30;
        d.enabled = sl.enabled === true ? 'yes' : 'no'; d.spawnable = sl.enabled === true && String(sl.id || '').charAt(0) !== '_';
        try { var aj = (opt('vehAdjust', {}) || {})[d.id]; if (aj) { for (var k in aj) d[k] = aj[k]; d._adj = true; } } catch (e) {}
        return d;
      }
      G5.loadCfg = function () {
        return fetch('./custom/vehicles.json', { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('custom/vehicles.json not found (' + r.status + ')'); return r.json(); }).then(function (j) {
          var sl = Array.isArray(j) ? j : (j && j.slots) || []; G5.cfg.slots = sl; G5.cfg.err = null; G5.cfg.loaded = true;
          G5.cfg.defs = sl.filter(function (s) { return s && s.id; }).map(cfgDef); merge(); return G5.cfg.defs;
        }, function (e) { G5.cfg.err = e && e.message || String(e); G5.cfg.loaded = true; G5.cfg.defs = []; merge(); return []; });
      };
      G5.cfgSlot = function (q) { q = String(q || '').toLowerCase(); var L = G5.cfg.defs; for (var i = 0; i < L.length; i++) if (L[i].id.toLowerCase() === q || (L[i].short && L[i].short === q)) return L[i]; return null; };
      // which way the nose points in the .glb -> turn it to face the game's forward (-z)
      var FWD = { '-z': 0, '+z': 180, '+x': 90, '-x': -90 };
      G5.cfgFit = function (model, def, baseSize, msize) {
        var f = def.forward, fy = FWD[f];
        if (fy == null) fy = msize.x > msize.z * 1.2 ? 90 : 0;
        if (!def._adj) def.yaw = def._uYaw + fy;
        var side = (fy === 90 || fy === -90), mlen = side ? msize.x : msize.z, blen = Math.max(baseSize.x, baseSize.z);
        var s = def.size > 0 && mlen > 0 ? def.size / mlen : (blen > 0 && mlen > 0 ? blen / mlen : model.userData.__rrAuto || 1);
        if (def.xscale > 0) s *= def.xscale;
        model.userData.__rrAuto = s;
      };
      G5.tint = function (model, hex) {
        var x = X(); if (!x || !x.THREE || !hex) return; var n = 0, all = [];
        model.traverse(function (o) { if (!o.isMesh || !o.material) return; (Array.isArray(o.material) ? o.material : [o.material]).forEach(function (m, i) { all.push([o, m, i]); }); });
        var hit = all.filter(function (a) { return /paint|body|carpaint|exterior|shell/i.test((a[1].name || '') + ' ' + (a[0].name || '')); });
        hit.forEach(function (a) { var m = a[1].clone(); if (m.color) m.color.set(hex); if (Array.isArray(a[0].material)) a[0].material[a[2]] = m; else a[0].material = m; n++; });
        if (!n) log('vcfg color: no paint/body material found in ' + model.name);
      };
      // wheels: each one spins around its own hub; front wheels steer with A/D
      var rigs = [], steerIn = { l: false, r: false }, steerNow = 0, lastT = 0;
      window.addEventListener('keydown', function (e) { if (e.code === 'KeyA' || e.code === 'ArrowLeft') steerIn.l = true; if (e.code === 'KeyD' || e.code === 'ArrowRight') steerIn.r = true; });
      window.addEventListener('keyup', function (e) { if (e.code === 'KeyA' || e.code === 'ArrowLeft') steerIn.l = false; if (e.code === 'KeyD' || e.code === 'ArrowRight') steerIn.r = false; });
      var SYN = { lf: ['frontleft', 'leftfront', 'lf', 'fl'], rf: ['frontright', 'rightfront', 'rf', 'fr'], lb: ['rearleft', 'backleft', 'leftrear', 'leftback', 'lb', 'lr', 'rl', 'bl'], rb: ['rearright', 'backright', 'rightrear', 'rightback', 'rb', 'rr', 'br'] };
      function findWheel(model, key, given) {
        if (given) return model.getObjectByName(given) || null;
        var best = null;
        model.traverse(function (o) {
          if (best) return; var n = String(o.name || '').toLowerCase().replace(/[^a-z]/g, ''); if (!/wheel|tire|tyre|rim|whl/.test(n)) return;
          var rest = n.replace(/wheels?|tires?|tyres?|rims?|whl/g, '');
          if (SYN[key].some(function (s) { return rest === s || rest.indexOf(s) === 0 || rest.slice(-s.length) === s; })) best = o;
        });
        return best;
      }
      G5.rigWheels = function (v, model, def) {
        var x = X(); if (!x || !x.THREE) return 0; var T = x.THREE, n = 0;
        rigs = rigs.filter(function (r) { return r.model !== model && r.v !== v; });
        model.updateMatrixWorld(true);
        var rig = { v: v, model: model, def: def, w: [], ang: 0 };
        ['lf', 'rf', 'lb', 'rb'].forEach(function (k) {
          var w = findWheel(model, k, def.wheels && def.wheels[k]); if (!w || !w.parent) return;
          var box = new T.Box3().setFromObject(w), c = new T.Vector3(), sz = new T.Vector3(); box.getCenter(c); box.getSize(sz);
          var par = w.parent, S = new T.Group(), P = new T.Group(); S.name = 'rrsteer_' + k; P.name = 'rrspin_' + k;
          S.position.copy(par.worldToLocal(c.clone())); par.add(S); S.add(P); S.updateMatrixWorld(true); P.attach(w);
          rig.w.push({ k: k, S: S, P: P, front: k === 'lf' || k === 'rf', r: def.wheelRadius > 0 ? def.wheelRadius : Math.max(0.15, Math.max(sz.y, sz.z, sz.x) / 2) }); n++;
        });
        if (n) rigs.push(rig); else log('vcfg: no wheel nodes found for ' + def.id + ' (set wheels.lf/rf/lb/rb to node names)');
        return n;
      };
      G5.wheelTick = function () {
        if (!rigs.length) return; var x = X(); if (!x || !x.THREE) return;
        var t = performance.now(), dt = lastT ? Math.min(0.1, (t - lastT) / 1000) : 0; lastT = t;
        var mine = null; try { mine = veh(); } catch (e) {}
        var want = (steerIn.l ? 1 : 0) - (steerIn.r ? 1 : 0); steerNow += (want - steerNow) * Math.min(1, dt * 8);
        var fw = new x.THREE.Vector3(), q = new x.THREE.Quaternion();
        rigs = rigs.filter(function (r) { var p = r.model; while (p && p.parent) p = p.parent; return p && p.isScene; });
        rigs.forEach(function (r) {
          var d = r.def, sp = 0; try { var b = bodyOf(r.v); if (b && b.linvel) { var l = b.linvel(); r.model.parent.getWorldQuaternion(q); fw.set(0, 0, -1).applyQuaternion(q); sp = l.x * fw.x + l.y * fw.y + l.z * fw.z; } } catch (e) {}
          r.w.forEach(function (w) {
            if (d.spinWheels) w.P.rotation[d.wheelAxis] -= sp / w.r * dt * d.spinDir;
            if (d.steer && w.front) w.S.rotation[d.steerAxis] = (mine === r.v ? steerNow : 0) * d.maxSteer * Math.PI / 180 * d.steerDir;
          });
        });
      };
      G5.dealerStock = function () { return G5.list.filter(function (d) { return d._cfg && d.buyable && d.price > 0; }).map(function (d) { return ['glb:' + d.id, String(d.name).toUpperCase(), (d.cls ? d.cls.toUpperCase() + ' / ' : '') + d.category.toUpperCase(), d.price, [60, 62, 60, 60]]; }); };
      G5.vcfg = function (p) {
        var s = p[1], C = G5.cfg;
        if (!s || s === 'help') return 'vcfg list | vcfg info <slot> | vcfg spawn <slot> | vcfg reload | vcfg fields. Edit custom/vehicles.json (hard-coded, players cannot add vehicles in game).';
        if (s === 'fields') return CFG_FIELDS;
        if (s === 'reload') { G5.loadCfg().then(function (d) { print(C.err ? 'vcfg: ' + C.err : 'vcfg: loaded ' + d.length + ' slots, ' + d.filter(function (x) { return x.spawnable; }).length + ' enabled.'); }); return 'Reloading custom/vehicles.json...'; }
        if (C.err) return 'vcfg: ' + C.err;
        if (s === 'list') { var cat = p[2]; var L = C.defs.filter(function (d) { return !cat || d.category === cat; }); return L.length ? L.map(function (d) { return (d.spawnable ? '[on]  ' : '[off] ') + d.id + (d.short ? ' (' + d.short + ')' : '') + ' ' + d.name + ' · ' + d.category + '/' + (d.cls || '-') + ' · base ' + d.baseModel + (d.buyable && d.price ? ' · $' + d.price : ' · spawner only'); }).join('\n') : 'No slots' + (cat ? ' in ' + cat : '') + '.'; }
        var d = G5.cfgSlot(p[2]); if (!d) return 'No slot "' + (p[2] || '') + '". Type vcfg list.';
        if (s === 'info') { var raw = C.slots.filter(function (x) { return x.id === d.id; })[0]; return JSON.stringify(raw, null, 1); }
        if (s === 'spawn') { if (!d.spawnable) return d.id + ' is disabled (enabled:false or an _example slot).'; G5.spawn(d); return 'Spawning ' + d.name + '...'; }
        return 'Unknown: vcfg ' + s;
      };

      G5.load = function () {
        G5.loadCfg();
        return fetch('./assets/vehicles/manifest.json', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : []; }).then(function (j) { G5.fileList = Array.isArray(j) ? j : (j.vehicles || []); merge(); return G5.list; }, function () { G5.fileList = []; merge(); return G5.list; });
      };
      G5.saveDef = function (d, oldName) {
        var arr = (opt('glbCars', []) || []).filter(function (x) { var k = String(x.name).toLowerCase(); return k !== String(d.name).toLowerCase() && k !== String(oldName || '').toLowerCase(); });
        var c = {}; GLB_FIELDS.forEach(function (f) { c[f[0]] = d[f[0]]; }); arr.push(c); store.glbCars = arr; save(); merge();
      };
      G5.removeDef = function (name) { store.glbCars = (opt('glbCars', []) || []).filter(function (x) { return String(x.name).toLowerCase() !== String(name).toLowerCase(); }); save(); merge(); };
      G5.exportJson = function () {
        var arr = (G5.all || []).map(function (d) { var c = {}; GLB_FIELDS.forEach(function (f) { c[f[0]] = d[f[0]]; }); c.hideOriginal = d.hideOriginal !== 'no'; c.enabled = d.enabled !== 'no'; return c; });
        var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(arr, null, 2)], { type: 'application/json' })); a.download = 'vehicles.json'; document.body.appendChild(a); a.click(); a.remove();
        toast('Downloaded vehicles.json. Merge it into public/play/assets/vehicles/manifest.json.');
      };
      G5.useLocalFile = function () { toast('Vehicle import is disabled'); return null; };
      function find(q) { var s = String(q || '').toLowerCase(), L = G5.list; for (var j = 0; j < L.length; j++) if (String(L[j].id).toLowerCase() === s || (L[j].short && L[j].short === s)) return L[j]; for (var i = 0; i < L.length; i++) if (L[i].name.toLowerCase() === s) return L[i]; for (var k = 0; k < L.length; k++) if (L[k].name.toLowerCase().indexOf(s) >= 0) return L[k]; return null; }
      G5.find = find;
      function urlOf(def) { var f = String(def.file || '');
        if (def._cfg) { if (/^https:\/\/[^\s]+\.glb(\?[^\s]*)?$/i.test(f)) return f; f = f.replace(/^custom\//, ''); if (!/^[A-Za-z0-9_\-][A-Za-z0-9_\-\/.]*\.glb$/.test(f) || f.indexOf('..') >= 0) { log('vcfg: rejected file', f); return null; } return './custom/' + f; } if (!/^[A-Za-z0-9_\-]+\/[A-Za-z0-9_\-.]+\.glb$/.test(f) || f.indexOf('..') >= 0) { log('rejected vehicle file', f); return null; } return './assets/vehicles/' + f; }
      // v7.6: which car roots use each loaded .glb; a model no car has used for 90 s is freed from memory
      var G5u = { roots: {}, at: {}, idle: {} };
      function liveRoot(r) { var o = r, n = 0; while (o && n++ < 40) { if (o.isScene) return !!r.children.some(function (c) { return c.userData && c.userData.__rrGlb; }); o = o.parent; } return false; }
      G5.sweep = function (force) {
        var t = Date.now(), freed = 0;
        Object.keys(cache).forEach(function (u) {
          var rs = (G5u.roots[u] || []).filter(liveRoot); G5u.roots[u] = rs;
          if (rs.length || t - (G5u.at[u] || 0) < 30000) { G5u.idle[u] = 0; return; }
          if (!G5u.idle[u]) G5u.idle[u] = t;
          if (!force && t - G5u.idle[u] < 90000) return;
          var p = cache[u]; delete cache[u]; delete G5u.roots[u]; delete G5u.idle[u]; freed++;
          p.then(function (sc) { U.freeObject(sc); }, function () {});
        });
        return freed;
      };
      setInterval(function () { try { G5.sweep(false); } catch (e) {} }, 20000);
      function gltf(def) {
        var x = X(); if (!x || !x.GLTFLoader || !x.THREE) return Promise.reject(new Error('three.js loader not connected'));
        var u = urlOf(def);
        if (!u) return Promise.reject(new Error('vehicle file not registered'));
        if (!cache[u]) { cache[u] = new Promise(function (res, rej) { new x.GLTFLoader().load(u, function (g) { try { U.slimModel(g.scene, x.THREE); } catch (e) { log('slim', e); } res(g.scene); }, undefined, rej); }); cache[u].catch(function () { delete cache[u]; }); G5u.at[u] = Date.now(); }
        return cache[u];
      }
      G5.attach = function (v, def) {
        var x = X(), root = v && v.car && v.car.root || v && v.root; if (!root) return Promise.reject(new Error('vehicle has no 3D root'));
        return gltf(def).then(function (scene) {
          var T = x.THREE, model = scene.clone(true);
          var box = new T.Box3(), size = new T.Vector3(), msize = new T.Vector3();
          var old = []; root.children.forEach(function (c) { if (!c.userData.__rrGlb && !c.userData.__rrPart) old.push(c); });
          old.forEach(function (c) { box.expandByObject(c); }); box.getSize(size);
          var mb = new T.Box3().setFromObject(model); mb.getSize(msize);
          var s = def.scale > 0 ? def.scale : (msize.length() > 0 && size.length() > 0 ? size.length() / msize.length() : 1);
          model.userData.__rrAuto = msize.length() > 0 && size.length() > 0 ? size.length() / msize.length() : 1;
          if (def._cfg) G5.cfgFit(model, def, size, msize);
          shells.set(v, model); G5.place(model, def);
          model.userData.__rrGlb = true;
          root.children.filter(function (c) { return c.userData.__rrGlb; }).forEach(function (c) { root.remove(c); });
          old.forEach(function (c) { c.visible = def.hideOriginal === 'no'; });
          root.add(model); dressed.set(v, def); try { var uu6 = urlOf(def); (G5u.roots[uu6] = G5u.roots[uu6] || []).push(root); } catch (e6) {} if (def._cfg) { try { if (def.color) G5.tint(model, def.color); if (def.spinWheels || def.steer) { root.updateMatrixWorld(true); G5.rigWheels(v, model, def); } } catch (e) { log('vcfg dress', e && e.message); } } try { G5.attachParts(v, def, root); } catch (e) { log('parts', e); } G5.applyPhysics(v, def); try { var fr = Fuel.rec(v); if (fr) { if (def.fuelCap > 0) { fr.l = fr.cap > 0 && fr.cap < 1e8 ? fr.l / fr.cap * def.fuelCap : def.fuelCap; fr.cap = def.fuelCap; } fr.use = def.fuelUse > 0 ? def.fuelUse : 1; } } catch (e) {} return true;
        });
      };
      G5.place = function (model, def) {
        var D = Math.PI / 180;
        model.scale.setScalar(def.scale > 0 ? def.scale : (model.userData.__rrAuto || 1));
        model.rotation.set((def.pitch || 0) * D, (def.yaw || 0) * D, (def.roll || 0) * D, 'YXZ');
        model.position.set(def.offsetX || 0, def.offsetY || 0, def.offsetZ || 0);
      };
      G5.lift = function (v, h) {
        h = +h || 0; if (!h) return false;
        try { var b = bodyOf(v); if (!b || !b.translation) return false; var t = b.translation();
          b.setTranslation({ x: t.x, y: t.y + h, z: t.z }, true);
          if (b.setLinvel) b.setLinvel({ x: 0, y: 0, z: 0 }, true); if (b.setAngvel) b.setAngvel({ x: 0, y: 0, z: 0 }, true);
          return true; } catch (e) { log('lift', e); return false; }
      };
      G5.ADJ = ['offsetX', 'offsetY', 'offsetZ', 'pitch', 'yaw', 'roll', 'scale', 'spawnHeight'];
      G5.adjust = function (v, patch, keep) {
        var def = dressed.get(v); if (!def) return null;
        for (var k in patch) if (G5.ADJ.indexOf(k) >= 0) def[k] = Math.round((+patch[k] || 0) * 1000) / 1000;
        if (def.yaw > 180 || def.yaw <= -180) def.yaw = ((def.yaw % 360) + 540) % 360 - 180;
        var m = shells.get(v); if (m) G5.place(m, def);
        if (keep !== false) { var all = opt('vehAdjust', {}) || {}, id = def.id || def.name, r = {}; G5.ADJ.forEach(function (f) { r[f] = def[f] || 0; }); all[id] = r; store.vehAdjust = all; save(); }
        return def;
      };
      G5.forget = function (id) { var all = opt('vehAdjust', {}) || {}; delete all[id]; store.vehAdjust = all; save(); };
      G5.dressedDef = function (v) { return dressed.get(v) || null; };
      G5.manifestJson = function (def) {
        var o = { id: def.id || def.name, offset: [def.offsetX || 0, def.offsetY || 0, def.offsetZ || 0], rotation: [def.pitch || 0, def.yaw || 0, def.roll || 0], scale: def.scale || 0, spawnHeight: def.spawnHeight || 0 };
        return JSON.stringify(o).replace(/^\{|\}$/g, '');
      };
      G5.partUrl = function (f) { return urlOf({ file: f }); };
      G5.attachParts = function (v, def, root) {
        var x = X(); if (!root || !x || !x.THREE) return;
        root.children.slice().forEach(function (c) { if (c.userData.__rrPart) root.remove(c); });
        var tune = (opt('mechParts', {}) || {})[def.id || def.name] || {};
        (def.parts || []).forEach(function (p, i) {
          if (!p || !p.file) return; var u = urlOf({ file: p.file }); if (!u) return;
          var t = tune[i] || {}, off = t.offset || p.offset || {}, rot = t.rotation || p.rotation || {}, sc = t.scale != null ? t.scale : (p.scale != null ? p.scale : 1);
          gltf({ file: p.file }).then(function (scene) {
            var m = scene.clone(true); m.userData.__rrPart = true; m.name = 'rrpart_' + i;
            if (Array.isArray(sc)) m.scale.set(+sc[0] || 1, +sc[1] || 1, +sc[2] || 1); else m.scale.setScalar(+sc || 1);
            m.position.set(+off.x || 0, +off.y || 0, +off.z || 0);
            var D = Math.PI / 180; m.rotation.set((+rot.x || 0) * D, (+rot.y || 0) * D, (+rot.z || 0) * D);
            root.add(m);
          }, function (e) { log('part failed', p.file, e && e.message); });
        });
      };
      G5.defOf = function (v) { return v ? dressed.get(v) || null : null; };
      // mass + weight go straight onto the rapier body; top speed + acceleration are applied every frame below
      G5.applyPhysics = function (v, def) {
        var b = bodyOf(v); if (!b) return;
        try {
          if (def.mass > 0 && b.mass && b.numColliders) {
            var m = b.mass(); if (m > 0) { var r = def.mass / m; for (var i = 0; i < b.numColliders(); i++) { var c = b.collider(i); if (c && c.setDensity) c.setDensity(c.density() * r); } }
          }
        } catch (e) { log('glb physics', e); }
      };
      var last = { v: null, sp: 0 };
      function frame() {
        requestAnimationFrame(frame);
        try { G5.wheelTick(); } catch (e) {}
        var v = null; try { v = veh(); } catch (e) {}
        var d = v && dressed.get(v), b = d && bodyOf(v);
        if (!b || !b.linvel || !b.setLinvel) { last.v = null; return; }
        try {
          var l = b.linvel(), hs = Math.hypot(l.x, l.z), k = 1;
          var cap = d.maxSpeed > 0 ? d.maxSpeed / 2.237 : 0;
          if (last.v === v && d.accel > 0 && d.accel !== 1 && hs > last.sp && hs > 0.5) { var want = last.sp + (hs - last.sp) * d.accel; k = want / hs; }
          if (cap && hs * k > cap) k = cap / hs;
          k = Math.max(0.5, Math.min(1.5, k));
          if (Math.abs(k - 1) > 0.001) { b.setLinvel({ x: l.x * k, y: l.y, z: l.z * k }, true); hs *= k; }
          last.v = v; last.sp = hs;
        } catch (e) { last.v = null; }
      }
      G5.startPhysics = function () { requestAnimationFrame(frame); };
      G5.spawn = function (q) {
        var def = typeof q === 'object' ? q : find(q); if (!def) return toast(G5.list.length ? 'No registered vehicle "' + q + '". Type glb list.' : 'No registered vehicles. Add them to assets/vehicles/manifest.json.');
        var cur = veh();
        if (cur) return G5.attach(cur, def).then(function () { toast('Applied ' + def.name + ' to your vehicle.'); }, function (e) { toast('Could not load ' + def.file + '. Put it at vehicles/' + def.file + ' next to the installer and reinstall. (' + (e && e.message || e) + ')'); });
        var before = []; try { var f0 = X().fleet; ['cars', 'bikes', 'boats', 'planes'].forEach(function (k) { (f0 && f0[k] || []).forEach(function (c) { before.push(c); }); }); } catch (e) {}
        if (!spawn(def.baseModel || 411)) return;
        setTimeout(function () {
          var f = X().fleet, car = null; try { ['cars', 'bikes', 'boats', 'planes'].forEach(function (k) { (f && f[k] || []).forEach(function (c) { if (before.indexOf(c) < 0) car = c; }); }); if (!car && f && f.nearest) car = f.nearest(); } catch (e) {}
          if (!car) return toast('Spawned the base vehicle but could not find it to dress it.');
          G5.attach(car, def).then(function () { G5.lift(car, def.spawnHeight); toast(def.name + ' ready. Get in and drive.'); }, function (e) { toast('Could not load ' + def.file + (def._cfg ? ' from custom/. Check custom/vehicles.json and the file in public/custom/' : '. Put it at vehicles/' + def.file + ' next to the installer and reinstall.') + ' (' + (e && e.message || e) + ')'); });
        }, 900);
      };
      return G5;
    })();

    // ---- RR Menu (F2): vehicle spawner, peds, custom cars + editor, roleplay ----
    var VEH_ALL = (function () {
      var N = 'Landstalker,Bravura,Buffalo,Linerunner,Perenniel,Sentinel,Dumper,Firetruck,Trashmaster,Stretch,Manana,Infernus,Voodoo,Pony,Mule,Cheetah,Ambulance,Leviathan,Moonbeam,Esperanto,Taxi,Washington,Bobcat,Mr Whoopee,BF Injection,Hunter,Premier,Enforcer,Securicar,Banshee,Predator,Bus,Rhino,Barracks,Hotknife,Trailer,Previon,Coach,Cabbie,Stallion,Rumpo,RC Bandit,Romero,Packer,Monster,Admiral,Squalo,Seasparrow,Pizzaboy,Tram,Trailer 2,Turismo,Speeder,Reefer,Tropic,Flatbed,Yankee,Caddy,Solair,RC Van,Skimmer,PCJ-600,Faggio,Freeway,RC Baron,RC Raider,Glendale,Oceanic,Sanchez,Sparrow,Patriot,Quad,Coastguard,Dinghy,Hermes,Sabre,Rustler,ZR-350,Walton,Regina,Comet,BMX,Burrito,Camper,Marquis,Baggage,Dozer,Maverick,News Chopper,Rancher,FBI Rancher,Virgo,Greenwood,Jetmax,Hotring,Sandking,Blista Compact,Police Maverick,Boxville,Benson,Mesa,RC Goblin,Hotring A,Hotring B,Bloodring Banger,Rancher Lure,Super GT,Elegant,Journey,Bike,Mountain Bike,Beagle,Cropduster,Stuntplane,Tanker,Roadtrain,Nebula,Majestic,Buccaneer,Shamal,Hydra,FCR-900,NRG-500,HPV1000,Cement Truck,Tow Truck,Fortune,Cadrona,FBI Truck,Willard,Forklift,Tractor,Combine,Feltzer,Remington,Slamvan,Blade,Freight,Streak,Vortex,Vincent,Bullet,Clover,Sadler,Firetruck LA,Hustler,Intruder,Primo,Cargobob,Tampa,Sunrise,Merit,Utility,Nevada,Yosemite,Windsor,Monster A,Monster B,Uranus,Jester,Sultan,Stratum,Elegy,Raindance,RC Tiger,Flash,Tahoma,Savanna,Bandito,Freight Flat,Streak Carriage,Kart,Mower,Duneride,Sweeper,Broadway,Tornado,AT-400,DFT-30,Huntley,Stafford,BF-400,Newsvan,Tug,Trailer 3,Emperor,Wayfarer,Euros,Hotdog,Club,Freight Box,Trailer 3b,Andromada,Dodo,RC Cam,Launch,Police LS,Police SF,Police LV,Police Ranger,Picador,SWAT,Alpha,Phoenix,Glendale Shit,Sadler Shit,Baggage A,Baggage B,Stairs,Boxburg,Farm Trailer,Utility Trailer'.split(',');
      var skip = [435,441,449,450,464,465,501,537,538,564,569,570,584,590,591,594,606,607,608,610,611];
      var cat = { bike: [448,461,462,463,468,471,481,509,510,521,522,523,581,586], heli: [417,425,447,469,487,488,497,548,563], plane: [460,476,511,512,513,519,520,553,577,592,593], boat: [430,446,452,453,454,472,473,484,493,539,595] };
      var out = [];
      N.forEach(function (n, i) { var id = 400 + i; if (skip.indexOf(id) >= 0) return; var c = 'car'; Object.keys(cat).forEach(function (k) { if (cat[k].indexOf(id) >= 0) c = k; }); out.push([id, n, c]); });
      return out;
    })();
    var Menu = (function () {
      var root, body, filter, tab = 'veh', isOpen = false, vcat = 'all', editing = null;
      function build() {
        root = el('div'); root.id = 'rr5-menu';
        root.innerHTML = '<div class="hd"><b>REALISM ROLEPLAY</b><button class="x">X</button></div><div class="tabs"><button data-t="veh">Spawner</button><button data-t="ped">Characters</button><button data-t="rp">Roleplay</button></div><input class="f" placeholder="Search..."><div class="bd"></div>';
        document.body.appendChild(root);
        body = root.querySelector('.bd'); filter = root.querySelector('.f');
        root.querySelector('.x').onclick = close;
        root.querySelectorAll('.tabs button').forEach(function (b) { b.onclick = function () { tab = b.getAttribute('data-t'); editing = null; render(); }; });
        filter.oninput = render;
        filter.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Escape') close(); });
        root.addEventListener('keydown', function (e) { if (e.target !== filter) { e.stopPropagation(); if (e.key === 'Escape') close(); } });
      }
      function item(label, sub, fn) { var b = el('button', 'it'); b.innerHTML = '<span>' + label + '</span><i>' + (sub || '') + '</i>'; b.onclick = fn; body.appendChild(b); return b; }
      function head(t) { var h = el('div', 'sh'); h.textContent = t; body.appendChild(h); }
      function catBar() {
        var bar = el('div', 'cats');
        [['all', 'All'], ['car', 'Cars'], ['bike', 'Bikes'], ['heli', 'Helis'], ['plane', 'Planes'], ['boat', 'Boats'], ['trailer', 'Trailers'], ['train', 'Trains'], ['custom', 'Registered']].forEach(function (c) {
          var b = el('button', vcat === c[0] ? 'on' : ''); b.textContent = c[1]; b.onclick = function () { vcat = c[0]; render(); }; bar.appendChild(b);
        });
        body.appendChild(bar);
      }
      function editor() {
        var d = editing, form = el('div', 'ed'), oldName = d._new ? '' : d.name, file;
        head(d._new ? 'New custom vehicle' : 'Edit: ' + d.name);
        GLB_FIELDS.forEach(function (f) {
          var lab = el('label'); lab.textContent = f[1]; var inp;
          if (Array.isArray(f[2])) { inp = document.createElement('select'); f[2].forEach(function (o) { var op = document.createElement('option'); op.value = o; op.textContent = o; inp.appendChild(op); }); }
          else { inp = document.createElement('input'); inp.type = f[2] === 'number' ? 'number' : 'text'; if (f[2] === 'number') inp.step = 'any'; }
          inp.value = d[f[0]] != null ? d[f[0]] : f[3]; inp.setAttribute('data-k', f[0]);
          lab.appendChild(inp); form.appendChild(lab);
          if (f[0] === 'file') { file = document.createElement('input'); file.type = 'file'; file.accept = '.glb,.gltf'; var l2 = el('label'); l2.textContent = 'Or pick a .glb on this computer (test only, not saved after reload)'; l2.appendChild(file); form.appendChild(l2); }
        });
        body.appendChild(form);
        function read() {
          var o = {}; form.querySelectorAll('[data-k]').forEach(function (i) { var k = i.getAttribute('data-k'), f = GLB_FIELDS.filter(function (x) { return x[0] === k; })[0]; o[k] = f[2] === 'number' ? (+i.value || 0) : i.value; });
          if (file && file.files && file.files[0]) o.file = Glb.useLocalFile(file.files[0]);
          if (!String(o.name).trim()) { toast('Give the vehicle a name.'); return null; }
          return o;
        }
        item('Save', 'stored in this browser', function () { var o = read(); if (!o) return; Glb.saveDef(o, oldName); toast('Saved ' + o.name + '.'); editing = null; render(); });
        item('Save and spawn', 'base id ' + (d.baseModel || 411), function () { var o = read(); if (!o) return; Glb.saveDef(o, oldName); editing = null; close(); Glb.spawn(o.name); });
        item('Apply to the car I\'m in', 'live tuning', function () { var o = read(); if (!o) return; Glb.saveDef(o, oldName); if (!veh()) return toast('Get in a vehicle first.'); Glb.spawn(o.name); });
        if (!d._new) item('Delete', 'removes your edits for this one', function () { Glb.removeDef(oldName); editing = null; render(); });
        item('Back', '', function () { editing = null; render(); });
      }
      function render() {
        body.innerHTML = ''; var q = filter.value.toLowerCase();
        filter.style.display = editing ? 'none' : '';
        root.querySelectorAll('.tabs button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-t') === tab); });
        if (editing) return editor();
        if (tab === 'veh') {
          catBar();
          Glb.list.filter(function (d) { return (vcat === 'all' || vcat === 'custom' || d.category === vcat) && (!q || d.name.toLowerCase().indexOf(q) >= 0 || (d.short && d.short.indexOf(q) >= 0)); }).forEach(function (d) { item(d.name, (d._cfg ? d.category + (d.cls ? ' · ' + d.cls : '') : 'custom ' + d.category), function () { close(); Glb.spawn(d); }); });
          if (vcat !== 'custom') VEH_ALL.filter(function (v) { return (vcat === 'all' || v[2] === vcat) && (!q || v[1].toLowerCase().indexOf(q) >= 0 || String(v[0]) === q); }).forEach(function (v) { item(v[1], v[2] + ' ' + v[0], function () { close(); spawn(v[0]); }); });
        }
        else if (tab === 'ped') { var ids = {}; PEDS.forEach(function (p) { ids[p[1]] = p[0]; }); pedList().filter(function (n) { return !q || String(n).toLowerCase().indexOf(q) >= 0; }).slice(0, 400).forEach(function (n) { item(n, ids[n] != null ? 'id ' + ids[n] : '', function () { close(); ped(n); }); }); }
        else if (tab === 'glb' && false) {
          var ed = glbEditorOn();
          if (ed) { item('+ New custom vehicle', 'file, scale, speed, mass, fuel...', function () { var d = { _new: true }; GLB_FIELDS.forEach(function (f) { d[f[0]] = f[3]; }); editing = d; render(); }); item('Export vehicles.json', 'to ship your edits in the config file', function () { Glb.exportJson(); }); item('Reload vehicles.json', '', function () { Glb.load().then(render); }); }
          if (!Glb.list.length) item('No registered vehicles', 'add entries to assets/vehicles/manifest.json', function () {});
          Glb.list.filter(function (d) { return !q || d.name.toLowerCase().indexOf(q) >= 0; }).forEach(function (d) {
            item(d.name, d.file, function () { close(); Glb.spawn(d.name); });
            if (ed) item('&nbsp;&nbsp;Edit ' + d.name, d._src === 'editor' ? 'edited' : 'from file', function () { var c = {}; GLB_FIELDS.forEach(function (f) { c[f[0]] = d[f[0]]; }); editing = c; render(); });
          });
        }
        else {
          item('Give $1,000,000', 'cash', function () { giveMillion(); });
          item('ID card', 'level, bank, needs', function () { close(); Term.open(); Term.print(RP.card()); });
          item('Eat food', 'inventory', function () { RP.eat('food'); }); item('Drink', 'inventory', function () { RP.eat('drink'); });
          item('Deposit $1,000', 'bank', function () { RP.deposit(1000); }); item('Withdraw $1,000', 'bank', function () { RP.withdraw(1000); });
          Object.keys(Job.list).forEach(function (id) { item('Join: ' + Job.list[id].name, 'needs ' + Job.list[id].lic + ' licence', function () { Job.join(id); }); });
          item('Start job run', 'go to the marker', function () { close(); Job.start(); }); item('Spawn job vehicle', '', function () { close(); Job.car(); });
          ['driver', 'truck', 'boat', 'pilot', 'weapon'].forEach(function (l) { item('Buy ' + l + ' licence', '', function () { RP.licence(l); }); });
          item('Next radio station', Radio.name(), function () { Radio.next(1); render(); });
        }
      }
      function open(t) { if (!Dev.on()) return; if (!root) build(); if (t) { tab = t; editing = null; } if (top && top !== 'rrmenu') closeTop(); root.classList.add('on'); isOpen = true; top = 'rrmenu'; releasePointer(); filter.value = ''; render(); setTimeout(function () { if (!editing) filter.focus(); }, 30); }
      function close() { if (!root || !isOpen) return; root.classList.remove('on'); isOpen = false; if (top === 'rrmenu') top = null; filter.blur(); }
      return { open: open, close: close, toggle: function () { isOpen ? close() : open(); }, get isOpen() { return isOpen; } };
    })();

    var Dev = { on: function () { return (DEV_BUILD && !!opt('dev', false)) || DEV_UNLOCKED; }, set: function (b) { if (!DEV_BUILD) return; store.dev = !!b; save(); try { Perf.refresh(); } catch (e) {} } };
    var Perf = (function () {
      var P = { fps: 60, preset: opt('perfPreset', 'off') }, box = null, frames = 0, last = 0, slow = 0, fast = 0, ratio = 0;
      function rend() { var r = X() && X().render; return r && (r.renderer || r.gl || (r.setPixelRatio ? r : null)); }
      function setRatio(v) { var r = rend(); if (!r || !r.setPixelRatio) return; ratio = Math.max(0.5, Math.min(window.devicePixelRatio || 1, v)); try { r.setPixelRatio(ratio); } catch (e) {} }
      var PRESETS = { low: 0.6, medium: 0.85, high: 1 };
      P.setPreset = function (n) { if (!PRESETS[n] && n !== 'auto' && n !== 'off') return print('perf low|medium|high|auto|off'); P.preset = n; store.perfPreset = n; save(); if (PRESETS[n]) setRatio(PRESETS[n]); print('Graphics: ' + n); };
      function count(a) { try { return a ? (a.length != null ? a.length : (a.size != null ? a.size : Object.keys(a).length)) : '?'; } catch (e) { return '?'; } }
      P.refresh = function () { if (box) box.style.display = Dev.on() && P.show ? 'block' : 'none'; };
      P.toggleOverlay = function () { if (!Dev.on()) return print('Diagnostics are dev-only. Developer builds only.'); P.show = !P.show; P.refresh(); };
      function draw() { if (!box || box.style.display === 'none') return; var x = X() || {}, f = x.fleet || {}, r = rend(), info = r && r.info;
        box.textContent = 'FPS ' + P.fps.toFixed(0) + ' | ' + (1000 / Math.max(1, P.fps)).toFixed(1) + ' ms\nPreset ' + P.preset + ' | ratio ' + (ratio || '-') +
          '\nCars ' + count(f.cars) + ' | Peds ' + count(x.pedestrians) + (info ? '\nCalls ' + info.render.calls + ' | Tris ' + info.render.triangles + '\nGeo ' + info.memory.geometries + ' | Tex ' + info.memory.textures : ''); }
      function tick(t) { frames++; if (t - last >= 1000) { P.fps = frames * 1000 / (t - last); frames = 0; last = t;
          if (P.preset === 'auto' && !window.__RR_QLOCK) { if (P.fps < 22) { slow++; fast = 0; } else if (P.fps > 45) { fast++; slow = 0; } else { slow = fast = 0; }
            if (slow >= 3) { setRatio((ratio || window.devicePixelRatio || 1) - 0.15); slow = 0; } if (fast >= 5) { setRatio((ratio || 0.5) + 0.1); fast = 0; } }
          draw(); }
        requestAnimationFrame(tick); }
      P.start = function () { if (P.started) return; P.started = true; box = document.createElement('pre');
        box.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99999;margin:0;padding:6px 8px;background:rgba(0,0,0,.7);color:#7f7;font:11px monospace;pointer-events:none;display:none';
        document.body.appendChild(box); if (PRESETS[P.preset]) setTimeout(function () { setRatio(PRESETS[P.preset]); }, 3000); requestAnimationFrame(tick); };
      return P;
    })();
    var Adjust = (function () {
      var A = {}, panel = null, timer = null;
      function row(lbl, key, step, def, v) {
        var w = document.createElement('div'); w.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:4px;margin:3px 0';
        var l = document.createElement('span'); l.textContent = lbl; l.style.flex = '1'; w.appendChild(l);
        var i = document.createElement('input'); i.type = 'number'; i.step = step; i.value = def[key] || 0; i.style.cssText = 'width:70px;background:#111;color:#fff;border:1px solid #444;border-radius:3px;padding:2px';
        function set(n) { var p = {}; p[key] = n; Glb.adjust(v, p); i.value = def[key] || 0; }
        function b(t, d) { var x = document.createElement('button'); x.textContent = t; x.style.cssText = 'width:26px;background:#222;color:#fff;border:1px solid #444;border-radius:3px;cursor:pointer'; x.onclick = function () { set((+def[key] || 0) + d); }; return x; }
        i.onchange = function () { var n = parseFloat(i.value); if (isFinite(n)) set(n); };
        i.onkeydown = function (e) { e.stopPropagation(); };
        w.appendChild(b('-', -step)); w.appendChild(i); w.appendChild(b('+', step)); return w;
      }
      function btn(t, f) { var x = document.createElement('button'); x.textContent = t; x.style.cssText = 'margin:3px;padding:5px 8px;background:#1d6fd6;color:#fff;border:0;border-radius:4px;cursor:pointer'; x.onclick = f; return x; }
      A.close = function () { if (panel) { panel.remove(); panel = null; } clearInterval(timer); };
      A.toggle = function () { if (panel) A.close(); else A.open(); };
      A.open = function () {
        if (!Dev.on()) return toast('Vehicle adjust is owner/dev only. Developer builds only.');
        var v = veh(); if (!v) return toast('Get in the custom vehicle first, then open Adjust (F4 or type adjust).');
        var def = Glb.dressedDef(v); if (!def) return toast('This is a stock vehicle. Only vehicles from assets/vehicles/manifest.json can be adjusted.');
        A.close();
        panel = document.createElement('div');
        panel.style.cssText = 'position:fixed;right:20px;top:80px;width:300px;z-index:99995;background:rgba(10,10,14,.93);color:#fff;font:13px sans-serif;padding:10px 12px;border-radius:8px;box-shadow:0 8px 30px rgba(0,0,0,.6)';
        var h = document.createElement('div'); h.style.cssText = 'font:600 15px sans-serif;margin-bottom:6px'; h.textContent = 'Adjust: ' + def.name; panel.appendChild(h);
        var sec = function (t) { var d = document.createElement('div'); d.textContent = t; d.style.cssText = 'margin-top:8px;opacity:.7;font-size:11px;text-transform:uppercase'; panel.appendChild(d); };
        sec('Model offset (metres)');
        panel.appendChild(row('Left / right (X)', 'offsetX', 0.05, def, v));
        panel.appendChild(row('Up / down (Y)', 'offsetY', 0.05, def, v));
        panel.appendChild(row('Front / back (Z)', 'offsetZ', 0.05, def, v));
        sec('Model rotation (degrees)');
        panel.appendChild(row('Turn / yaw (Y)', 'yaw', 5, def, v));
        panel.appendChild(row('Tilt nose / pitch (X)', 'pitch', 1, def, v));
        panel.appendChild(row('Lean / roll (Z)', 'roll', 1, def, v));
        var q = document.createElement('div');
        [['Yaw 0', 0], ['+90', 90], ['-90', -90], ['180', 180]].forEach(function (a) { q.appendChild(btn(a[0], function () { Glb.adjust(v, { yaw: a[0] === 'Yaw 0' ? 0 : (+def.yaw || 0) + a[1] }); A.open(); })); });
        panel.appendChild(q);
        sec('Size and spawn');
        panel.appendChild(row('Scale (0 = auto)', 'scale', 0.05, def, v));
        panel.appendChild(row('Spawn height (m)', 'spawnHeight', 0.1, def, v));
        panel.appendChild(btn('Test spawn height now', function () { if (!Glb.lift(v, def.spawnHeight || 0.5)) toast('Could not lift this vehicle.'); }));
        sec('Save to config');
        panel.appendChild(btn('Copy manifest values', function () {
          var j = Glb.manifestJson(def); try { navigator.clipboard.writeText(j); toast('Copied. Paste these into the "' + (def.id || def.name) + '" entry in assets/vehicles/manifest.json.'); } catch (e) { toast(j); }
          log('manifest values for ' + (def.id || def.name) + ': ' + j);
        }));
        panel.appendChild(btn('Reset', function () { Glb.forget(def.id || def.name); Glb.adjust(v, { offsetX: 0, offsetY: 0, offsetZ: 0, pitch: 0, yaw: 0, roll: 0, scale: 0, spawnHeight: 0 }, false); Glb.forget(def.id || def.name); toast('Reset to zero. Reload the page to go back to the manifest values.'); A.open(); }));
        panel.appendChild(btn('Close (F4)', A.close));
        var n = document.createElement('div'); n.style.cssText = 'margin-top:6px;opacity:.6;font-size:11px'; n.textContent = 'Changes show live and are kept in this browser only. Paste the copied values into manifest.json so every player gets them.'; panel.appendChild(n);
        document.body.appendChild(panel);
        timer = setInterval(function () { if (veh() !== v) A.close(); }, 1000);
      };
      return A;
    })();
    var Mech = (function () {
      var M = {}, panel = null;
      function key(d) { return d && (d.id || d.name); }
      function rootOf(v) { return v && v.car && v.car.root || v && v.root; }
      function num(lbl, val, step, cb) { var w = document.createElement('label'); w.style.cssText = 'display:flex;justify-content:space-between;gap:6px;margin:3px 0';
        w.textContent = lbl; var i = document.createElement('input'); i.type = 'number'; i.step = step; i.value = val; i.style.width = '80px';
        i.onchange = function () { var n = parseFloat(i.value); if (isFinite(n)) cb(n); }; w.appendChild(i); return w; }
      function btn(t, f) { var b = document.createElement('button'); b.textContent = t; b.style.cssText = 'margin:3px;padding:4px 8px'; b.onclick = f; return b; }
      M.close = function () { if (panel) { panel.remove(); panel = null; } };
      M.open = function () {
        if (!Dev.on()) return toast('Mechanics is owner/dev only. Developer builds only.');
        var v = veh(); if (!v) return toast('Get in a vehicle first.');
        var def = Glb.defOf(v), k = key(def); M.close();
        panel = document.createElement('div'); panel.style.cssText = 'position:fixed;right:12px;top:12px;z-index:99999;width:280px;max-height:85vh;overflow:auto;background:rgba(15,15,20,.95);color:#eee;font:13px sans-serif;padding:10px;border-radius:8px';
        var h = document.createElement('b'); h.textContent = 'Mechanics: ' + (def ? def.name : 'stock vehicle'); panel.appendChild(h);
        panel.appendChild(btn('Repair', function () { try { var c = v.car || v; if (c.repair) c.repair(); else if (c.damage != null) c.damage = 0; if (c.health != null) c.health = c.maxHealth || 1000; toast('Repaired.'); } catch (e) { log('mech', e); } }));
        panel.appendChild(btn('Fill fuel', function () { var r = Fuel.rec(v); if (r) { r.l = r.cap; r.empty = false; toast('Tank full.'); } }));
        panel.appendChild(btn('Close', M.close));
        if (def && k) {
          var tune = opt('mechTune', {}), t = tune[k] || (tune[k] = {});
          function setT(f, n) { t[f] = n; store.mechTune = tune; save(); def[f] = n; try { G5ap(v, def); } catch (e) { log('mech', e); } }
          panel.appendChild(num('Mass (kg)', t.mass || def.mass || 1400, 50, function (n) { setT('mass', n); }));
          panel.appendChild(num('Max speed', t.maxSpeed || def.maxSpeed || 160, 5, function (n) { setT('maxSpeed', n); }));
          panel.appendChild(num('Accel x', t.accel || def.accel || 1, 0.1, function (n) { setT('accel', n); }));
          panel.appendChild(num('Fuel tank (L)', t.fuelCap || def.fuelCap || 60, 5, function (n) { setT('fuelCap', n); }));
          (def.parts || []).forEach(function (p, i) {
            var all = opt('mechParts', {}), mp = (all[k] = all[k] || {}), q = mp[i] = mp[i] || {};
            var o = q.offset || p.offset || {}, r = q.rotation || p.rotation || {}, sc = q.scale != null ? q.scale : (typeof p.scale === 'number' ? p.scale : 1);
            q.offset = { x: o.x || 0, y: o.y || 0, z: o.z || 0 }; q.rotation = { x: r.x || 0, y: r.y || 0, z: r.z || 0 }; q.scale = sc;
            var s = document.createElement('div'); s.style.cssText = 'margin-top:8px;border-top:1px solid #444;padding-top:4px'; s.textContent = 'Part ' + (i + 1) + ': ' + p.file; panel.appendChild(s);
            function upd() { store.mechParts = all; save(); try { Glb.attachParts(v, def, rootOf(v)); } catch (e) { log('mech', e); } }
            panel.appendChild(num('Scale', sc, 0.05, function (n) { q.scale = n; upd(); }));
            ['x', 'y', 'z'].forEach(function (a) { panel.appendChild(num('Offset ' + a, q.offset[a], 0.05, function (n) { q.offset[a] = n; upd(); })); });
            ['x', 'y', 'z'].forEach(function (a) { panel.appendChild(num('Rotate ' + a + ' (deg)', q.rotation[a], 5, function (n) { q.rotation[a] = n; upd(); })); });
          });
          panel.appendChild(btn('Reset tuning', function () { var a = opt('mechTune', {}), b = opt('mechParts', {}); delete a[k]; delete b[k]; store.mechTune = a; store.mechParts = b; save(); toast('Tuning reset. Respawn the vehicle to apply.'); M.close(); }));
        } else { var n = document.createElement('div'); n.style.marginTop = '6px'; n.textContent = 'Stock vehicle: repair and fuel only. Register it in assets/vehicles/manifest.json to tune it.'; panel.appendChild(n); }
        document.body.appendChild(panel);
      };
      function G5ap(v, def) { if (Glb.applyPhysics) Glb.applyPhysics(v, def); }
      return M;
    })();


    // =====================================================================
    // v5.6: driving physics (drift, weight transfer, spring suspension), color grade,
    // jobs with shifts (police, sheriff, construction, Burger Shot, Well Stacked Pizza, Binco),
    // GTA V style mechanic shop and LIBERTY dealership
    // =====================================================================
    var V6 = (function () {
      var W6 = {}, K = {}, uiOpen = null;
      function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
      function near(site, r) { var p = pos(); return !!(p && site && Math.hypot(p.x - site[0], p.y - site[1]) < r); }
      function dist2(site) { var p = pos(); return p ? Math.hypot(p.x - site[0], p.y - site[1]) : 1e9; }
      // one capture listener registered at load, so open shop UIs get keys before the game and other menus
      window.addEventListener('keydown', function (e) {
        K[e.code] = true;
        if (!uiOpen) return;
        if (e.code === 'Escape') { e.preventDefault(); U._escEat = performance.now() + 400; uiOpen.close(); }
        else if (uiOpen.key) uiOpen.key(e);
        e.stopImmediatePropagation();
      }, true);
      window.addEventListener('keyup', function (e) { K[e.code] = false; if (uiOpen || (e.code === 'Escape' && performance.now() < (U._escEat || 0))) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
      window.addEventListener('blur', function () { K = {}; });
      function openUI(o) { if (uiOpen) uiOpen.close(); uiOpen = o; top = o.name; U._ui = o.name; releasePointer(); hold(true); }
      function closeUI(o, evName) { if (uiOpen !== o) return; uiOpen = null; U._ui = null; unlockQuiet = performance.now() + 1200; if (top === o.name) top = null; hold(false); if (evName) { try { window.dispatchEvent(new Event(evName)); } catch (e) {} } }

      // ---------------- vehicle mods (per vehicle, saved per model when the engine names it) ----------------
      var modsByObj = typeof WeakMap === 'function' ? new WeakMap() : null;
      function modelKey(v) {
        if (!v) return null;
        var c = [v.modelName, v.model && v.model.name, v.model, v.car && v.car.modelName, v.car && v.car.model && v.car.model.name, v.assets && v.assets.name, v.def && v.def.name, v.modelId, v.car && v.car.modelId];
        for (var i = 0; i < c.length; i++) if (typeof c[i] === 'string' || typeof c[i] === 'number') return String(c[i]).toLowerCase();
        return null;
      }
      function tuneOf(v) {
        if (!v) return {};
        var m = modsByObj && modsByObj.get(v); if (m) return m;
        var k = modelKey(v), all = opt('shopMods', {}); m = (k && all[k]) ? JSON.parse(JSON.stringify(all[k])) : {};
        if (modsByObj) modsByObj.set(v, m); return m;
      }
      function saveTune(v, m) { if (modsByObj) modsByObj.set(v, m); var k = modelKey(v); if (k) { var all = opt('shopMods', {}); all[k] = m; store.shopMods = all; save(); } }
      function rootOf(v) { return v && v.car && v.car.root || v && v.root || null; }
      function mats(v) { var out = [], r = rootOf(v); if (!r || !r.traverse) return out; r.traverse(function (o) { if (!o.material) return; (Array.isArray(o.material) ? o.material : [o.material]).forEach(function (m) { if (m && out.indexOf(m) < 0) out.push(m); }); }); return out; }
      function paint(v, hex) {
        var t = [v, v && v.car]; for (var i = 0; i < t.length; i++) { var o = t[i]; if (!o) continue;
          var fns = ['setColours', 'setColors', 'setColor', 'setPrimaryColor', 'setPaint']; for (var j = 0; j < fns.length; j++) if (typeof o[fns[j]] === 'function') { try { o[fns[j]](hex); return true; } catch (e) {} } }
        var hit = 0; mats(v).forEach(function (m) { var n = String(m.name || '') + ' ' + JSON.stringify(m.userData || {}); if (m.color && /paint|primary|body|carcol|colour/i.test(n)) { m.color.set(hex); m.needsUpdate = true; hit++; } });
        return hit > 0;
      }
      function tint(v, level) {
        var a = [1, 0.75, 0.5, 0.25][level] || 1, hit = 0;
        mats(v).forEach(function (m) { var n = String(m.name || ''); if (/glass|window|windscreen|wndw/i.test(n) || (m.transparent && m.opacity < 1 && m.opacity > 0.05)) {
          if (m.userData.__rrBaseOp == null) m.userData.__rrBaseOp = m.opacity; m.transparent = true; m.opacity = Math.max(0.05, m.userData.__rrBaseOp * a + (1 - a) * 0.95); if (m.color) { if (!m.userData.__rrBaseCol) m.userData.__rrBaseCol = m.color.getHex(); m.color.setHex(level ? 0x0b0d10 : m.userData.__rrBaseCol); } m.needsUpdate = true; hit++; } });
        return hit > 0;
      }
      function repair(v) {
        var fns = ['repair', 'fix', 'restore']; for (var i = 0; i < fns.length; i++) { if (v && typeof v[fns[i]] === 'function') { try { v[fns[i]](); return true; } catch (e) {} } if (v && v.car && typeof v.car[fns[i]] === 'function') { try { v.car[fns[i]](); return true; } catch (e) {} } }
        if (v && typeof v.health === 'number') { v.health = 1000; return true; } if (v && v.car && typeof v.car.health === 'number') { v.car.health = 1000; return true; }
        return false;
      }
      // v6.1: real game paint (primary + secondary colour slots), real body parts and underglow
      function MODS() { return window.__RR_MODS || null; }
      var looked = typeof WeakMap === 'function' ? new WeakMap() : null;
      function nativePaint(v, m) {
        var M = MODS(); if (!M || !M.recolour || (m.paintIdx == null && m.paint2Idx == null)) return false;
        var cur = null; try { cur = M.colours(); } catch (e) {}
        var p0 = m.paintIdx != null ? m.paintIdx : (cur && cur[0] != null ? cur[0] : 0), s0 = m.paint2Idx != null ? m.paint2Idx : (cur && cur[1] != null ? cur[1] : p0);
        return !!M.recolour(+p0, +s0);
      }
      function fitMods(v, m) {
        var M = MODS(); if (!M || !M.fit || !m.parts) return;
        Object.keys(m.parts).forEach(function (k) { var id = +m.parts[k]; if (!(id >= 1000)) return; var tries = 0;
          (function go() { var r = null; try { r = M.fit(id); } catch (e) { r = false; } if (r === 'loading' && ++tries < 25) setTimeout(go, 200); })(); });
      }
      function applyLooks(v) {
        var m = tuneOf(v); if (!v) return;
        if (!nativePaint(v, m) && m.paint) paint(v, m.paint);
        if (m.windows) tint(v, m.windows);
        if (looked && v === veh() && looked.get(v) !== JSON.stringify(m.parts || {})) { looked.set(v, JSON.stringify(m.parts || {})); fitMods(v, m); }
        Glow.want(v, m.glow || null);
        if (window.__RR_LAMPS) window.__RR_LAMPS.want(v, m.hlc || null, m.tlc || null);
      }
      // underglow: a soft coloured light pool under the car (drawn unlit, so it shows day and night)
      var Glow = (function () {
        var G = {}, list = [], tex = null;
        function T() { return window.__RR && window.__RR.THREE; }
        function texture() { if (tex) return tex; var c = document.createElement('canvas'); c.width = c.height = 128; var x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 4, 64, 64, 64);
          g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.45, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); tex = new (T().CanvasTexture)(c); return tex; }
        G.want = function (v, hex) {
          var e = list.filter(function (o) { return o.v === v; })[0];
          if (!hex) { if (e) { rrFree(e.m); list.splice(list.indexOf(e), 1); } return; }
          var X = T(), sc = scene(); if (!X || !sc) return;
          if (!e) { var mat = new X.MeshBasicMaterial({ map: texture(), color: hex, transparent: true, opacity: 0.9, depthWrite: false, blending: X.AdditiveBlending, side: X.DoubleSide });
            var mesh = new X.Mesh(new X.PlaneGeometry(3.4, 5.6), mat); mesh.rotation.x = -Math.PI / 2; mesh.renderOrder = 2; e = { v: v, m: mesh }; list.push(e); sc.add(mesh); }
          e.m.material.color.set(hex);
        };
        G.tick = function () {
          var X = T(); if (!X || !list.length) return; var tmp = G.tmp || (G.tmp = { p: new X.Vector3(), q: new X.Quaternion(), e: new X.Euler() });
          for (var i = list.length - 1; i >= 0; i--) { var e = list[i], r = rootOf(e.v);
            if (!r || !r.parent) { rrFree(e.m); list.splice(i, 1); continue; }
            r.updateWorldMatrix(true, false); r.getWorldPosition(tmp.p); r.getWorldQuaternion(tmp.q); tmp.e.setFromQuaternion(tmp.q, 'YXZ');
            e.m.position.set(tmp.p.x, tmp.p.y - 0.42, tmp.p.z); e.m.rotation.set(-Math.PI / 2, 0, tmp.e.y, 'YXZ');
            e.m.material.opacity = 0.75 + 0.15 * Math.sin(performance.now() / 600); }
        };
        (function f() { requestAnimationFrame(f); try { G.tick(); } catch (e) {} })();
        return G;
      })();

      // ---------------- Drive: drift, weight transfer, spring suspension ----------------
      var Drive = (function () {
        var D = {}, st = null, lastT = 0;
        function qrot(q, v) { var x = v.x, y = v.y, z = v.z, qx = q.x, qy = q.y, qz = q.z, qw = q.w;
          var ix = qw * x + qy * z - qz * y, iy = qw * y + qz * x - qx * z, iz = qw * z + qx * y - qy * x, iw = -qx * x - qy * y - qz * z;
          return { x: ix * qw + iw * -qx + iy * -qz - iz * -qy, y: iy * qw + iw * -qy + iz * -qx - ix * -qz, z: iz * qw + iw * -qz + ix * -qy - iy * -qx }; }
        function inv(q) { return { x: -q.x, y: -q.y, z: -q.z, w: q.w }; }
        function comp(v, i) { return i === 0 ? v.x : i === 1 ? v.y : v.z; }
        function setc(v, i, n) { if (i === 0) v.x = n; else if (i === 1) v.y = n; else v.z = n; }
        function unit(i, s) { var o = { x: 0, y: 0, z: 0 }; setc(o, i, s); return o; }
        function axis(v) { var a = [Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)], i = a[0] >= a[1] && a[0] >= a[2] ? 0 : (a[1] >= a[2] ? 1 : 2); return { i: i, s: comp(v, i) >= 0 ? 1 : -1 }; }
        function cross(a, b) { return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x }; }
        function isCar(v) {
          var n = (v && v.constructor && v.constructor.name) || '';
          if (/bike|boat|plane|heli|train|aircraft/i.test(n) || v.isBike || v.bike || v.boat || v.plane || v.heli) return false;
          var f = window.__RR && window.__RR.fleet; try { ['bikes', 'boats', 'planes', 'helis', 'aircraft', 'trains'].forEach(function (k) { if (f && Array.isArray(f[k]) && f[k].indexOf(v) >= 0) throw 0; }); } catch (e) { return false; }
          return !!bodyOf(v);
        }
        function mk(v) { applyLooks(v); return { v: v, up: null, fwd: null, cal: [], roll: 0, rv: 0, pitch: 0, pv: 0, heave: 0, hv: 0, lastF: null, lastS: null, lastHs: null, lastVy: null, aLong: 0, parts: [] }; }
        function restore() { if (!st) return; st.parts.forEach(function (p) { try { p.o.quaternion.copy(p.bq); p.o.position.copy(p.bp); } catch (e) {} }); st.parts = []; }
        function visual(dt, q, stiff, lower) {
          var r = rootOf(st.v); if (!r || !r.children || !r.getWorldQuaternion || !st.fwd) return;
          if (!st.parts.length) r.children.forEach(function (c) { if (!c.quaternion || !c.position || /wheel|whl|tyre|tire|light|corona|shadow/i.test(c.name || '')) return; st.parts.push({ o: c, bq: c.quaternion.clone(), bp: c.position.clone(), sq: null, sp: null }); });
          if (!st.parts.length) return;
          var rq = r.getWorldQuaternion(st.parts[0].o.quaternion.clone()), rqi = inv(rq);
          var fw = qrot(rqi, qrot(q, unit(st.fwd.i, st.fwd.s))), up = qrot(rqi, qrot(q, unit(st.up.i, st.up.s))), left = cross(up, fw);
          st.parts.forEach(function (p) {
            var o = p.o;
            if (p.sq && !o.quaternion.equals(p.sq)) p.bq.copy(o.quaternion);
            if (p.sp && !o.position.equals(p.sp)) p.bp.copy(o.position);
            var dr = o.quaternion.clone().setFromAxisAngle(o.position.clone().set(fw.x, fw.y, fw.z).normalize(), st.roll);
            var dp = o.quaternion.clone().setFromAxisAngle(o.position.clone().set(left.x, left.y, left.z).normalize(), st.pitch);
            var d = dr.multiply(dp);
            o.quaternion.copy(p.bq).premultiply(d);
            var h = st.heave - lower;
            o.position.copy(p.bp).applyQuaternion(d).add(o.position.clone().set(up.x * h, up.y * h, up.z * h));
            p.sq = o.quaternion.clone(); p.sp = o.position.clone();
          });
        }
        function frame(t) {
          requestAnimationFrame(frame);
          var dt = Math.min(0.05, Math.max(0.001, ((t - lastT) / 1000) || 0.016)); lastT = t;
          try {
            var v = veh();
            if (top != null || !v || !isCar(v)) { if (st && (!v || st.v !== v)) { restore(); st = null; } return; }
            if (!st || st.v !== v) { restore(); st = mk(v); }
            var b = bodyOf(v); if (!b || !b.linvel || !b.rotation || !b.setLinvel) return;
            var q = b.rotation(), l = b.linvel(), w = b.angvel ? b.angvel() : { x: 0, y: 0, z: 0 }, qi = inv(q), lv = qrot(qi, l);
            if (!st.up) st.up = axis(qrot(qi, { x: 0, y: 1, z: 0 }));
            var hs = Math.hypot(l.x, l.z), thr = K.KeyW || K.ArrowUp, brk = K.KeyS || K.ArrowDown, steer = ((K.KeyA || K.ArrowLeft) ? 1 : 0) - ((K.KeyD || K.ArrowRight) ? 1 : 0), hb = K.Space;
            if (!st.fwd && thr && !brk && hs > 6 && Math.abs(w.y) < 0.1) {
              var c = { x: lv.x, y: lv.y, z: lv.z }; setc(c, st.up.i, 0); var ax = axis(c); st.cal.push(ax.i * 2 + (ax.s > 0 ? 1 : 0));
              if (st.cal.length >= 15) { var same = st.cal.filter(function (x) { return x === st.cal[st.cal.length - 1]; }).length; if (same >= 12) { var k = st.cal[st.cal.length - 1]; st.fwd = { i: k >> 1, s: (k & 1) ? 1 : -1 }; } else st.cal = []; }
            }
            var m = tuneOf(v), stiff = [1, 0.85, 0.72, 0.6, 0.5][m.suspension || 0] || 1, lower = (m.suspension || 0) >= 1 ? 0.03 + 0.012 * m.suspension : 0;
            if (st.fwd) {
              var ri = 3 - st.up.i - st.fwd.i, f = comp(lv, st.fwd.i) * st.fwd.s, s = comp(lv, ri), changed = false, dyaw = 0;
              var mult = 1 + 0.07 * (m.engine || 0) + (m.turbo ? 0.1 : 0) + 0.03 * (m.transmission || 0);
              if (mult > 1 && thr && f > 1 && st.lastF != null && f > st.lastF) { f += (f - st.lastF) * (mult - 1); changed = true; }
              if (m.brakes && brk && f > 2) { f = Math.max(0, f - 2.4 * m.brakes * dt); changed = true; }
              if (opt('rrDrift', true) !== false && Math.abs(f) > 7) {
                var sliding = Math.abs(s) > 2.2;
                if (hb || (sliding && thr)) {
                  if (st.lastS != null && Math.abs(st.lastS) > Math.abs(s) && (st.lastS * s >= 0)) s = s + (st.lastS - s) * (hb ? 0.7 : 0.55);
                  var cap = 0.9 * Math.abs(f); if (Math.abs(s) > cap) s = cap * (s < 0 ? -1 : 1);
                  if (steer) dyaw += steer * (hb ? 2.2 : 0.8) * dt * Math.min(1, Math.abs(f) / 15);
                  f *= (1 - (sliding ? 0.12 : 0.05) * dt); changed = true;
                }
                if (brk && steer && f > 9 && !hb) dyaw += steer * 0.5 * dt; // weight on the nose: sharper turn-in, lighter rear
              }
              if (changed) { setc(lv, st.fwd.i, f * st.fwd.s); setc(lv, ri, s); var nl = qrot(q, lv); b.setLinvel({ x: nl.x, y: l.y, z: nl.z }, true); }
              if (dyaw && b.setAngvel) b.setAngvel({ x: w.x, y: w.y + dyaw, z: w.z }, true);
              st.lastF = f; st.lastS = s;
            }
            if (opt('rrSusp', true) !== false) {
              var hsS = st.fwd ? st.lastF : hs, aL = st.lastHs == null ? 0 : (hsS - st.lastHs) / dt; st.lastHs = hsS;
              st.aLong += (Math.max(-15, Math.min(15, aL)) - st.aLong) * Math.min(1, dt * 8);
              var aV = st.lastVy == null ? 0 : (l.y - st.lastVy) / dt; st.lastVy = l.y;
              var SF = window.__RR_SUSPF || 1.6; var tRoll = Math.max(-0.16, Math.min(0.16, hs * w.y * 0.0095 * SF * stiff));
              var tPitch = Math.max(-0.1, Math.min(0.1, -st.aLong * 0.006 * SF * stiff));
              var tHeave = Math.max(-0.11, Math.min(0.08, -aV * 0.0035 * SF * stiff));
              var k = 95 / stiff, cdamp = 2 * Math.sqrt(k) * (window.__RR_SUSPZ || 0.36);
              st.rv += (k * (tRoll - st.roll) - cdamp * st.rv) * dt; st.roll += st.rv * dt;
              st.pv += (k * (tPitch - st.pitch) - cdamp * st.pv) * dt; st.pitch += st.pv * dt;
              st.hv += (k * 1.3 * (tHeave - st.heave) - cdamp * st.hv) * dt; st.heave += st.hv * dt;
              visual(dt, q, stiff, lower);
            } else if (st.parts.length) restore();
          } catch (e) { if (!D.err) { D.err = 1; log('v5.6 drive: ' + e.message); } }
        }
        D.start = function () { requestAnimationFrame(frame); };
        D.reset = function () { restore(); st = null; };
        return D;
      })();

      // ---------------- Color grade (whole world) ----------------
      var Grade = (function () {
        var G = {}, P = { off: '', natural: 'contrast(1.06) saturate(1.1) brightness(1.02)', vivid: 'contrast(1.12) saturate(1.28) brightness(1.03)', cinematic: 'contrast(1.14) saturate(0.92) sepia(0.12) brightness(0.97)' };
        G.list = Object.keys(P);
        G.set = function (n) { if (!(n in P)) return false; store.rrGrade = n; save(); G.apply(); return true; };
        G.apply = function () { var c = gameCanvas(); if (c) c.style.filter = P[opt('rrGrade', 'natural')] || ''; };
        G.start = function () { var n = 0, iv = setInterval(function () { if (gameCanvas()) { G.apply(); clearInterval(iv); } else if (++n > 120) clearInterval(iv); }, 1000); };
        return G;
      })();

      // ---------------- Work: jobs with shifts ----------------
      var Work = (function () {
        var J = { duty: null, task: null, earned: 0, oldPed: null, oldMax: null };
        var MENU = { burgershot: ['Double Barreled', 'Heart Stopper', 'Bleeder', 'Fries', 'Onion Rings', 'Sprunk', 'eCola', 'Shake'], pizza: ['Pepperoni', 'Cheese', 'Veggie', 'Garlic Bread', 'Salad', 'Sprunk', 'eCola', 'Wings'],
          clothes: ['T-shirt', 'Hoodie', 'Jeans', 'Shorts', 'Cap', 'Sneakers', 'Size S', 'Size M', 'Size L', 'Red', 'Black', 'Green'] };
        var WORK = {
          police: { name: 'Police Officer (LSPD)', ped: 'lapd1', car: 596, site: [1554, -1675, 16], kind: 'patrol', pay: 320, law: true, where: 'Pershing Square station' },
          sheriff: { name: 'Sheriff Deputy (Red County)', ped: 'csher', car: 599, site: [627, -571, 17], kind: 'patrol', pay: 340, law: true, where: 'Dillimore station' },
          construction: { name: 'Construction Worker', ped: 'bmycon', car: null, site: [2770, -2420, 13], kind: 'carry', pay: 140, where: 'Ocean Docks yard' },
          burgershot: { name: 'Burger Shot Crew', ped: 'wfyburg', car: null, site: [810, -1616, 13], kind: 'order', pay: 75, where: 'Burger Shot, Marina' },
          pizza: { name: 'Well Stacked Pizza Crew', ped: 'wmypizz', car: null, site: [2105, -1806, 13], kind: 'order', pay: 75, where: 'Well Stacked Pizza, Idlewood' },
          clothes: { name: 'Binco Store Clerk', ped: null, car: null, site: [2244, -1663, 15], kind: 'order', pay: 65, where: 'Binco, Ganton' },
          // v6.0: placeholder, set up in the next update (no tasks, no pay yet)
          drugdealer: { name: 'Drug Dealer', ped: null, car: null, site: null, kind: 'dealer', pay: 0, illegal: true, where: 'buy from suppliers, sell to buyers (icons on your map)' }
        };
        J.list = WORK;
        function law() { return window.__RR_LAW || null; }
        J.isLaw = function () { return !!(J.duty && WORK[J.duty].law); };
        J.clockIn = function (id) {
          var j = WORK[id]; if (!j) return toast('Jobs: ' + Object.keys(WORK).join(', '), 'Jobs');
          if (J.duty) J.clockOut(true);
          if (j.law) { var L = law(); if (!L) toast('Police immunity needs the v5.6 installer (it links the wanted system). You can still work the job.', 'Jobs'); }
          J.duty = id; J.earned = 0; store.rrDuty = id; save();
          if (j.site && !near(j.site, 80)) tp(j.site[0], j.site[1], j.site[2] + 1);
          if (j.ped) { J.oldPed = opt('rrOldPed', null) || opt('ped', 'cj'); store.rrOldPed = J.oldPed; save(); setTimeout(function () { ped(j.ped); }, 600); }
          if (j.law) { var L2 = law(); try { if (L2) { L2.clear(); J.oldMax = L2.native && L2.native.maximumWantedLevel; if (L2.native && L2.native.setMaximumWantedLevel) L2.native.setMaximumWantedLevel(0); } } catch (e) {} }
          if (j.car) setTimeout(function () { spawn(String(j.car)); }, 1500);
          toast('On duty: ' + j.name + '. ' + (j.kind === 'dealer' ? 'Suppliers (purple) and buyers (green $) are on your map. Buy product from a supplier, then sell it to buyers (E).' : j.kind === 'none' ? 'This job has nothing to do yet: it gets set up in the next update.' : j.kind === 'order' ? 'Stand near the counter and press E for the next order.' : 'Follow the marker at the top of the screen.'), 'Jobs');
          J.next();
        };
        J.clockOut = function (quiet) {
          if (!J.duty) return; var j = WORK[J.duty];
          try { var L = law(); if (j.law && L && L.native && L.native.setMaximumWantedLevel) L.native.setMaximumWantedLevel(J.oldMax != null ? J.oldMax : 6); } catch (e) {}
          if (j.ped && J.oldPed) ped(J.oldPed); J.oldPed = null; store.rrOldPed = null;
          if (!quiet) toast('Shift over. You earned ' + money(J.earned) + '.', 'Jobs');
          J.duty = null; J.task = null; store.rrDuty = null; save(); hud(); closeOrder();
        };
        function rnd(a, b) { return a + Math.random() * (b - a); }
        function around(site, r1, r2) { var a = Math.random() * Math.PI * 2, r = rnd(r1, r2); return [site[0] + Math.cos(a) * r, site[1] + Math.sin(a) * r]; }
        J.next = function () {
          var j = J.duty && WORK[J.duty]; if (!j) return;
          if (j.kind === 'none') { J.task = null; hud(); return; }
          if (j.kind === 'dealer') { try { Arms.task(); } catch (e) { J.task = null; } hud(); return; }
          if (j.kind === 'patrol') J.task = { pt: around(j.site, 250, 900), text: 'Patrol to the marker', pay: j.pay };
          else if (j.kind === 'carry') { var pick = !J.task || J.task.drop; J.task = pick ? { pt: around(j.site, 5, 25), text: 'Pick up materials', drop: false, pay: 0 } : { pt: around(j.site, 40, 110), text: 'Drop the materials', drop: true, pay: j.pay }; }
          else J.task = { pt: j.site.slice(0, 2), text: 'Go to the counter, press E for an order', order: true, pay: j.pay };
          hud();
        };
        var box = null, orderBox = null;
        function hud() {
          if (!box) { box = el('div'); box.id = 'rr6-task'; document.body.appendChild(box); }
          if (!J.duty || !J.task) { box.style.display = 'none'; return; }
          box.style.display = 'flex';
          var d = dist2(J.task.pt), cam = (window.__WG_API && window.__WG_API.camera) || (window.__RR && window.__RR.render && window.__RR.render.camera), ang = 0, p = pos();
          try { if (cam && p && cam.getWorldDirection) { var dir = cam.getWorldDirection(cam.position.clone()); var tx = J.task.pt[0] - p.x, tz = -J.task.pt[1] - (-p.y); ang = Math.atan2(tx, -tz) - Math.atan2(dir.x, -dir.z); } } catch (e) {}
          box.innerHTML = '<span class="ar" style="transform:rotate(' + (ang * 180 / Math.PI).toFixed(0) + 'deg)">&#9650;</span><span><b>' + esc(WORK[J.duty].name) + '</b><br>' + esc(J.task.text) + ' &middot; ' + Math.round(d) + ' m &middot; shift ' + money(J.earned) + '</span>';
        }
        J.earnedAdd = function (n) { J.earned += n; hud(); };
        function paid(n) { if (n > 0) { addMoney(n); J.earned += n; toast('+' + money(n), WORK[J.duty].name); } }
        function closeOrder() { if (orderBox) { orderBox.remove(); orderBox = null; } if (uiOpen && uiOpen.name === 'order') closeUI(uiOpen); }
        function startOrder() {
          var j = WORK[J.duty], menu = MENU[J.duty === 'clothes' ? 'clothes' : J.duty] || MENU.burgershot, need = [], n = 2 + Math.floor(Math.random() * 3);
          while (need.length < n) { var it = menu[Math.floor(Math.random() * menu.length)]; if (need.indexOf(it) < 0) need.push(it); }
          var got = [], t0 = Date.now(), limit = 6000 + n * 3000;
          orderBox = el('div'); orderBox.id = 'rr6-order'; document.body.appendChild(orderBox);
          var o = { name: 'order', close: function () { closeOrder(); } }; openUI(o);
          function draw() {
            var left = Math.max(0, limit - (Date.now() - t0));
            orderBox.innerHTML = '<h3>' + esc(J.duty === 'clothes' ? 'Customer wants' : 'New order') + ' <small>' + (left / 1000).toFixed(1) + 's</small></h3><p>' + need.map(function (x) { return '<span class="' + (got.indexOf(x) >= 0 ? 'ok' : '') + '">' + esc(x) + '</span>'; }).join('') + '</p><div class="g">' + menu.map(function (x, i) { return '<button data-i="' + i + '">' + esc(x) + '</button>'; }).join('') + '</div><em>Click the items in the order. ESC to skip.</em>';
            orderBox.querySelectorAll('button').forEach(function (bt) { bt.onclick = function () { var x = menu[+bt.dataset.i]; if (need.indexOf(x) < 0) { toast('Wrong item: ' + x, j.name); t0 -= 2000; } else if (got.indexOf(x) < 0) got.push(x); if (got.length === need.length) { var bonus = Math.round(j.pay * (left / limit) * 0.6); closeOrder(); paid(j.pay + bonus); J.next(); } else draw(); }; });
          }
          draw();
          var iv = setInterval(function () { if (!orderBox) return clearInterval(iv); if (Date.now() - t0 > limit) { clearInterval(iv); closeOrder(); toast('The customer left. Press E for the next order.', j.name); } else { var s = orderBox.querySelector('small'); if (s) s.textContent = (Math.max(0, limit - (Date.now() - t0)) / 1000).toFixed(1) + 's'; } }, 200);
        }
        J.key = function (e) {
          if (!J.duty || !J.task || !J.task.order || e.code !== 'KeyE' || e.repeat || veh()) return false;
          if (dist2(J.task.pt) > 35) { toast('Get closer to the counter.', WORK[J.duty].name); return true; }
          startOrder(); return true;
        };
        J.tick = function () {
          if (!J.duty) return;
          if (J.isLaw()) { var L = law(); try { if (L && L.level > 0) L.clear(); } catch (e) {} }
          if (J.task && !J.task.order && !J.task.dealer && dist2(J.task.pt) < (J.task.drop === false ? 6 : 25)) { if (J.task.drop === false) toast('Materials picked up. Take them to the drop marker.', 'Construction'); paid(J.task.pay); J.next(); }
          hud();
        };
        J.rows = function (close, show) {
          var rows = [];
          if (J.duty) { rows.push({ label: 'Clock out', sub: 'On duty: ' + WORK[J.duty].name + ' · earned ' + money(J.earned), act: function () { J.clockOut(); show(); } }); }
          Object.keys(WORK).forEach(function (id) { var j = WORK[id]; rows.push({ label: j.name + (J.duty === id ? ' (on duty)' : ''), sub: (j.law ? 'Law enforcement · no wanted level · ' : '') + j.where + ' · ' + money(j.pay) + (j.kind === 'order' ? '+ per order' : ' per task'), act: function () { J.clockIn(id); close(); } }); });
          try { Object.keys(Job.list).forEach(function (id) { var j = Job.list[id]; if (id === 'police') return; rows.push({ label: j.name + ' (classic)', sub: 'Pays ' + money(j.pay) + (j.lic ? ' · needs ' + j.lic + ' licence' : ''), act: function () { Job.join(id); close(); } }); }); } catch (e) {}
          return rows;
        };
        return J;
      })();

      // ---------------- Mechanic shop (GTA V style) ----------------
      var SHOPS = [['Loco Low Co.', 2644, -2044, 13], ['TransFender Temple', 1041, -1024, 32], ["Pay 'n' Spray Idlewood", 2071, -1831, 13], ["Pay 'n' Spray Santa Maria", 488, -1734, 11], ["Pay 'n' Spray Temple", 1024, -1029, 32]];
      var DEALERS = [['Coutt and Schutz', 2131, -1150, 24]];
      var CATS = [
        ['Repair', '&#128295;', [['Full repair', 500], ['Repair, respray, lose the heat', 1000]], 'repair'],
        ['Engine', '&#9881;', [['Stock Engine', 0], ['EMS Upgrade 1', 3500], ['EMS Upgrade 2', 6000], ['EMS Upgrade 3', 9000], ['EMS Upgrade 4', 14000]], 'engine'],
        ['Brakes', '&#9673;', [['Stock Brakes', 0], ['Street Brakes', 2500], ['Sport Brakes', 5000], ['Race Brakes', 8000]], 'brakes'],
        ['Suspension', '&#8597;', [['Stock Suspension', 0], ['Lowered', 2000], ['Street Suspension', 3500], ['Sport Suspension', 5000], ['Competition', 7500]], 'suspension'],
        ['Transmission', '&#8644;', [['Stock', 0], ['Street', 2500], ['Sport', 4500], ['Race', 7000]], 'transmission'],
        ['Turbo', '&#9672;', [['None', 0], ['Turbo Tuning', 12000]], 'turbo'],
        ['Primary Paint', '&#127912;', [['Black', 1000, '#000000', 0], ['White', 1000, '#f5f5f5', 1], ['Sky Blue', 1000, '#2a77a1', 2], ['Wine Red', 1000, '#840410', 3], ['Taxi Yellow', 2500, '#d78e10', 6], ['Police Blue', 2500, '#4c75b7', 7], ['Silver', 2500, '#bdbec6', 8], ['Gunmetal', 2500, '#5e7072', 9], ['Slate', 2500, '#656a79', 11], ['Pearl White', 2500, '#d6dad6', 14], ['Forest Green', 2500, '#335f3f', 16], ['Candy Red', 2500, '#730e1a', 17], ['Burgundy', 2500, '#7b0a2a', 18], ['Navy', 2500, '#3b4e78', 20], ['Graphite', 2500, '#38393a', 25], ['Charcoal', 2500, '#242d33', 36], ['Jet Black', 4000, '#131318', 40], ['Racing Green', 4000, '#2a4235', 44], ['Lime', 4000, '#2f5a2f', 51], ['Steel Blue', 4000, '#577aa3', 52], ['Midnight Blue', 4000, '#22265c', 53], ['Gold', 4000, '#9c8d71', 57], ['Deep Purple', 4000, '#5b3961', 75], ['Electric Blue', 4000, '#1d6ea8', 79], ['Toxic Green', 4000, '#285e2e', 86], ['Cyan', 4000, '#2fa7c8', 93], ['Hot Pink', 4000, '#e2348b', 126], ['Sunset Orange', 4000, '#d2611f', 127]], 'paint'],
        ['Secondary Paint', '&#127912;', [['Black', 1000, '#000000', 0], ['White', 1000, '#f5f5f5', 1], ['Sky Blue', 1000, '#2a77a1', 2], ['Wine Red', 1000, '#840410', 3], ['Taxi Yellow', 2500, '#d78e10', 6], ['Police Blue', 2500, '#4c75b7', 7], ['Silver', 2500, '#bdbec6', 8], ['Gunmetal', 2500, '#5e7072', 9], ['Slate', 2500, '#656a79', 11], ['Pearl White', 2500, '#d6dad6', 14], ['Forest Green', 2500, '#335f3f', 16], ['Candy Red', 2500, '#730e1a', 17], ['Burgundy', 2500, '#7b0a2a', 18], ['Navy', 2500, '#3b4e78', 20], ['Graphite', 2500, '#38393a', 25], ['Charcoal', 2500, '#242d33', 36], ['Jet Black', 4000, '#131318', 40], ['Racing Green', 4000, '#2a4235', 44], ['Lime', 4000, '#2f5a2f', 51], ['Steel Blue', 4000, '#577aa3', 52], ['Midnight Blue', 4000, '#22265c', 53], ['Gold', 4000, '#9c8d71', 57], ['Deep Purple', 4000, '#5b3961', 75], ['Electric Blue', 4000, '#1d6ea8', 79], ['Toxic Green', 4000, '#285e2e', 86], ['Cyan', 4000, '#2fa7c8', 93], ['Hot Pink', 4000, '#e2348b', 126], ['Sunset Orange', 4000, '#d2611f', 127]], 'paint2'],
        ['Underglow', '&#10022;', [['None', 0, null], ['Red', 6000, '#ff2030'], ['Blue', 6000, '#1e6bff'], ['Ice Blue', 6000, '#7fe7ff'], ['Green', 6000, '#2bff5a'], ['Purple', 6000, '#a23bff'], ['Pink', 6000, '#ff3bb0'], ['Orange', 6000, '#ff8a1e'], ['White', 6000, '#ffffff']], 'glow'],
        ['Windows', '&#9635;', [['None', 0], ['Light Tint', 1500], ['Dark Tint', 2500], ['Limo Tint', 4000]], 'windows'],
        ['Spoilers', '&#9649;', null, 'part:spl'], ['Hood', '&#9648;', null, 'part:bnt'], ['Roof', '&#9650;', null, 'part:rf'], ['Front Bumper', '&#9648;', null, 'part:fbmp'], ['Rear Bumper', '&#9649;', null, 'part:rbmp'], ['Side Skirts', '&#9644;', null, 'part:wg'], ['Exhaust', '&#9673;', null, 'part:exh'], ['Wheels', '&#9678;', null, 'part:wheel'], ['Lamps', '&#9788;', null, 'part:lgt'], ['Nitro', '&#9889;', null, 'part:nto'], ['Hydraulics', '&#8597;', null, 'part:hydr'], ['Stereo', '&#9835;', null, 'part:stereo'], ['Headlight Colour', '&#9788;', [['Stock', 0, null], ['Xenon White', 1500, '#e8f1ff'], ['Ice Blue', 2000, '#8fd8ff'], ['Blue', 2000, '#2f6bff'], ['Yellow', 2000, '#ffd23a'], ['Green', 2500, '#3dff6a'], ['Purple', 2500, '#a14bff'], ['Pink', 2500, '#ff4fb8'], ['Red', 2500, '#ff2a2a']], 'hlc'], ['Tail Light Colour', '&#9673;', [['Stock', 0, null], ['Bright Red', 1200, '#ff1a1a'], ['Smoked', 2000, '#5a1010'], ['Orange', 2000, '#ff7a1a'], ['White', 2500, '#ffffff'], ['Blue', 2500, '#2f6bff'], ['Green', 2500, '#3dff6a'], ['Purple', 2500, '#a14bff']], 'tlc']
      ];
      var Shop = (function () {
        var S = {}, root = null, cur = 'Engine', sel = {}, v = null, o = null;
        function curLevel(c) { var m = tuneOf(v), k = c[3]; if (k === 'paint' || k === 'paint2') { var pi = m[k + 'Idx'], i = c[2].map(function (x) { return pi != null ? x[3] : x[2]; }).indexOf(pi != null ? pi : m[k]); return i; } if (k === 'glow' || k === 'hlc' || k === 'tlc') { var gi = c[2].map(function (x) { return x[2]; }).indexOf(m[k] || null); return gi < 0 ? 0 : gi; } if (k.indexOf('part:') === 0) return partLevel(c); if (k === 'turbo') return m.turbo ? 1 : 0; if (k === 'repair') return -1; return m[k] || 0; }
        function notify(t) { var n = root && root.querySelector('.notification'); if (!n) return toast(t); n.textContent = t; n.classList.add('show'); clearTimeout(n._t); n._t = setTimeout(function () { n.classList.remove('show'); }, 2200); }
        function cat(name) { for (var i = 0; i < CATS.length; i++) if (CATS[i][0] === name) return CATS[i]; return null; }
        var PRICE = { spl: 2500, bnt: 2000, rf: 1500, fbmp: 3000, rbmp: 3000, wg: 2000, exh: 1800, wheel: 4500, lgt: 900, nto: 9000, hydr: 7500, stereo: 1200 };
        function pretty(n) { return String(n || '').replace(/_/g, ' ').replace(/\b\w/g, function (c) { return c.toUpperCase(); }); }
        function loadParts() {
          var M = MODS(), all = []; try { all = M && M.catalog ? M.catalog() : []; } catch (e) { all = []; }
          CATS.forEach(function (c) { var k = c[3] || ''; if (k.indexOf('part:') !== 0) return; var pre = k.slice(5);
            var items = all.filter(function (x) { var n = String(x.name || '').toLowerCase(); return pre === 'hydr' ? /hydra/.test(n) : pre === 'stereo' ? /stereo/.test(n) : pre === 'wheel' ? /^wheel/.test(n) : n.indexOf(pre + '_') === 0 || n === pre; });
            c[2] = items.length ? [['Stock', 0, null, -1]].concat(items.map(function (x, i) { return [pretty(x.name), (PRICE[pre] || 1500) + i * 150, null, x.id]; })) : null; });
        }
        function partLevel(c) { var m = tuneOf(v), id = m.parts && m.parts[c[3]]; if (id == null) return 0; for (var i = 0; i < c[2].length; i++) if (c[2][i][3] === id) return i; return 0; }
        function render() {
          var g = root.querySelector('#rr6-catgrid'); g.innerHTML = '';
          CATS.forEach(function (c) { var b = el('button', 'category' + (c[0] === cur ? ' active' : '') + (c[2] ? '' : ' soon')); b.innerHTML = '<span class="category-icon">' + c[1] + '</span><span class="category-name">' + c[0] + '</span>' + (c[2] ? '' : '<span class="soon-t">SOON</span>'); b.onclick = function () { cur = c[0]; render(); }; g.appendChild(b); });
          var c = cat(cur); root.querySelector('#rr6-btitle').textContent = cur.toUpperCase() + ' MODIFICATIONS';
          var cards = root.querySelector('#rr6-cards'); cards.innerHTML = '';
          if (!c[2]) { cards.innerHTML = '<div class="mod-card soonc"><div class="card-image">' + c[1] + '</div><div class="card-name">' + (MODS() ? 'This vehicle has no ' + esc(c[0].toLowerCase()) + ' parts' : 'Body parts need the v6.1 installer') + '</div><div class="card-price">Not available</div></div>'; }
          else c[2].forEach(function (it, i) { var installed = curLevel(c) === i, s = sel[cur] === i, d = el('div', 'mod-card' + (s ? ' selected' : ''));
            d.innerHTML = (installed ? '<span class="card-tag inst">INSTALLED</span>' : s ? '<span class="card-tag">SELECTED</span>' : '') + '<div class="card-image">' + (it[2] ? '<i class="sw" style="background:' + it[2] + '"></i>' : c[1]) + '</div><div class="card-name">' + esc(it[0]) + '</div><div class="card-price">' + money(it[1]) + '</div>';
            d.onclick = function () { if (installed && c[3] !== 'repair') { delete sel[cur]; notify('Already installed'); } else if (sel[cur] === i) delete sel[cur]; else sel[cur] = i; if ((c[3] === 'paint' || c[3] === 'paint2') && sel[cur] != null) { var pm = JSON.parse(JSON.stringify(tuneOf(v))); pm[c[3] + 'Idx'] = it[3]; if (!nativePaint(v, pm) && c[3] === 'paint') paint(v, it[2]); } else if (c[3] === 'paint' || c[3] === 'paint2') applyLooks(v); if (c[3] === 'glow') Glow.want(v, sel[cur] != null ? it[2] : (tuneOf(v).glow || null)); if ((c[3] === 'hlc' || c[3] === 'tlc') && window.__RR_LAMPS) window.__RR_LAMPS.preview(v, c[3], sel[cur] != null ? it[2] : (tuneOf(v)[c[3]] || null)); if (c[3] === 'windows') tint(v, sel[cur] != null ? sel[cur] : (tuneOf(v).windows || 0)); render(); };
            cards.appendChild(d); });
          var oi = root.querySelector('#rr6-order'), tot = 0, keys = Object.keys(sel); oi.innerHTML = '';
          keys.forEach(function (k) { var it = cat(k)[2][sel[k]]; tot += it[1]; var r = el('div', 'order-item'); r.innerHTML = '<span>' + esc(k) + ': ' + esc(it[0]) + '</span><span>' + money(it[1]) + '</span>'; oi.appendChild(r); });
          if (!keys.length) oi.innerHTML = '<div class="empty-cart"><div>&#128722;</div>Your cart is empty</div>';
          root.querySelector('#rr6-total').textContent = money(tot); root.querySelector('#rr6-cash').textContent = money(getMoney());
        }
        S.purchase = function () {
          var keys = Object.keys(sel); if (!keys.length) return notify('Select modifications first');
          var tot = keys.reduce(function (a, k) { return a + cat(k)[2][sel[k]][1]; }, 0);
          if ((getMoney() || 0) < tot) return notify('Not enough cash: ' + money(tot));
          addMoney(-tot); var m = tuneOf(v);
          keys.forEach(function (k) { var c = cat(k), i = sel[k]; if (c[3] === 'repair') { var nat0 = null; try { nat0 = window.__RR_RESPRAY && window.__RR_RESPRAY(); } catch (e) {} if (!nat0) repair(v) || notify('Repair is not connected in this build'); if (i === 1) { try { var L = window.__RR_LAW; if (L && L.clear) L.clear(); } catch (e) {} } } else if (c[3] === 'paint' || c[3] === 'paint2') { m[c[3]] = c[2][i][2]; m[c[3] + 'Idx'] = c[2][i][3]; } else if (c[3] === 'glow') m.glow = c[2][i][2] || null; else if (c[3] === 'hlc' || c[3] === 'tlc') m[c[3]] = c[2][i][2] || null; else if (String(c[3]).indexOf('part:') === 0) { m.parts = m.parts || {}; var old = m.parts[c[3]], nid = c[2][i][3]; if (nid >= 1000) m.parts[c[3]] = nid; else { delete m.parts[c[3]]; try { if (old && MODS()) MODS().remove(old); } catch (e) {} } } else if (c[3] === 'turbo') m.turbo = i === 1; else m[c[3]] = i; });
          saveTune(v, m); if (looked) looked.delete(v); applyLooks(v); sel = {}; render(); notify('Purchase complete: -' + money(tot));
        };
        S.close = function () { if (!root) return; sel = {}; try { applyLooks(v); } catch (e) {} root.remove(); root = null; closeUI(o, 'mechanicShopClosed'); };
        S.open = function (force, auto) {
          if (root) return;
          v = veh(); if (!v) return toast('Drive a car into a mod shop or Pay \'n\' Spray first.', 'Mechanic');
          if (!force && !auto && !SHOPS.some(function (s) { return near([s[1], s[2]], 35); })) return toast('You need to be at a mod shop or Pay \'n\' Spray (Loco Low Co., TransFender Temple, Idlewood, Santa Maria).', 'Mechanic');
          root = el('div'); root.id = 'rr6-mech';
          root.innerHTML = '<div class="game-ui"><aside class="panel categories"><div class="panel-heading"><div class="heading-icon">&#10010;</div><div class="heading-text">Categories</div></div><div class="panel-description">Browse available modifications</div><div class="category-label">ALL CATEGORIES</div><div class="category-grid" id="rr6-catgrid"></div></aside>' +
            '<aside class="panel order-panel"><div class="order-heading"><span>&#9635; &nbsp; ORDER SUMMARY</span><span class="order-heading-icon">&#9636;</span></div><div class="order-section">CASH <b id="rr6-cash"></b></div><div class="order-section">CART</div><div id="rr6-order"></div><div class="order-bottom"><div class="total"><span>TOTAL</span><strong id="rr6-total">$0</strong></div></div></aside>' +
            '<div class="bottom-area"><div class="bottom-heading">&#9672; &nbsp; <span id="rr6-btitle"></span></div><div class="cards" id="rr6-cards"></div></div>' +
            '<div class="controls"><div class="control">&#9664;</div><div class="control">&#9679;</div><div class="control">&#10005;</div></div><div class="right-controls"><button class="purchase">Purchase Order</button><button class="exit">ESC</button></div><div class="notification"></div></div>';
          document.body.appendChild(root);
          root.querySelector('.purchase').onclick = S.purchase; root.querySelector('.exit').onclick = S.close;
          o = { name: 'mechshop', close: S.close }; openUI(o); cur = 'Engine'; sel = {}; loadParts(); render();
        };
        return S;
      })();

      // ---------------- LIBERTY dealership ----------------
      // Vehicles come only from this list (code/config), players cannot add their own.
      var STOCK = [[560, 'KARIN SULTAN', 'SPORTS SEDAN / AWD', 48900, [62, 74, 70, 78]], [480, 'PFISTER COMET', 'SPORTS / RWD', 85000, [78, 80, 72, 76]], [429, 'BANSHEE', 'SPORTS / RWD', 110000, [84, 86, 70, 72]],
        [411, 'PEGASSI INFERNUS', 'SUPERCAR / RWD', 195000, [94, 90, 76, 80]], [541, 'BULLET', 'SUPERCAR / RWD', 165000, [92, 88, 78, 82]], [451, 'GROTTI TURISMO', 'SUPERCAR / RWD', 175000, [90, 86, 78, 80]],
        [415, 'GROTTI CHEETAH', 'SPORTS / RWD', 125000, [86, 84, 74, 78]], [506, 'SUPER GT', 'SPORTS / RWD', 105000, [82, 78, 72, 74]], [559, 'DINKA JESTER', 'SPORTS / FWD', 97000, [74, 76, 70, 76]],
        [562, 'ANNIS ELEGY', 'SPORTS / RWD', 89000, [76, 76, 70, 80]], [477, 'ZR-350', 'SPORTS / RWD', 72000, [80, 76, 70, 74]], [402, 'BRAVADO BUFFALO', 'MUSCLE / RWD', 65000, [80, 78, 66, 68]],
        [603, 'PHOENIX', 'MUSCLE / RWD', 70000, [78, 76, 64, 64]], [567, 'SAVANNA', 'LOWRIDER / RWD', 38000, [60, 62, 58, 60]], [579, 'HUNTLEY', 'SUV / 4WD', 58000, [64, 62, 64, 58]],
        [522, 'NRG-500', 'MOTORCYCLE', 60000, [90, 94, 70, 84]], [461, 'PCJ-600', 'MOTORCYCLE', 22000, [76, 80, 64, 76]], [468, 'SANCHEZ', 'DIRT BIKE', 12000, [60, 70, 60, 74]]];
      var COLORS = ['#e7e7e7', '#17191c', '#b72d2d', '#2765bd', '#4d9d6a', '#a18cba', '#c9a23a'];
      var Dealer = (function () {
        var Dl = {}, root = null, i = 0, col = COLORS[0], o = null, tab = 'buy';
        function notify(t) { var n = root && root.querySelector('.notification'); if (!n) return toast(t); n.textContent = t; n.classList.add('show'); clearTimeout(n._t); n._t = setTimeout(function () { n.classList.remove('show'); }, 2500); }
        function owned() { return opt('ownedCars', []) || []; }
        function bar(lbl, val) { return '<div class="field"><div class="field-label"><span>' + lbl + '</span><span>' + val + '%</span></div><div class="bar"><i style="width:' + val + '%"></i></div></div>'; }
        function render() {
          var STK = STOCK.concat(Glb.dealerStock ? Glb.dealerStock() : []);
          var list = tab === 'buy' ? STK : owned().map(function (x) { for (var k = 0; k < STK.length; k++) if (STK[k][0] === x.id) return STK[k].concat([x]); return null; }).filter(Boolean);
          if (i >= list.length) i = 0; var v = list[i];
          root.querySelector('#rr6-bal').textContent = money(getMoney());
          root.querySelector('.tabs').innerHTML = '<button class="' + (tab === 'buy' ? 'on' : '') + '" data-t="buy">SHOWROOM</button><button class="' + (tab === 'own' ? 'on' : '') + '" data-t="own">MY VEHICLES (' + owned().length + ')</button>';
          root.querySelectorAll('.tabs button').forEach(function (b) { b.onclick = function () { tab = b.dataset.t; i = 0; render(); }; });
          var cfg = root.querySelector('.config');
          if (!v) { cfg.innerHTML = '<div class="config-heading"><strong>MY VEHICLES</strong><span>&#10022;</span></div><div class="config-sub">You don\'t own a vehicle yet. Buy one in the showroom.</div>'; root.querySelector('#rr6-vname').textContent = ''; root.querySelector('#rr6-vtype').textContent = ''; root.querySelector('.inventory').innerHTML = ''; return; }
          if (tab === 'own') col = v[5].color || col;
          cfg.innerHTML = '<div class="config-heading"><strong>CAR CONFIGURATION</strong><span>&#10022;</span></div><div class="config-sub">' + (tab === 'buy' ? 'CUSTOMIZE YOUR VEHICLE' : 'OWNED VEHICLE') + '</div>' +
            bar('TOP SPEED', v[4][0]) + bar('ACCELERATION', v[4][1]) + bar('BRAKING', v[4][2]) + bar('HANDLING', v[4][3]) +
            '<div class="field-label"><span>EXTERIOR COLOR</span></div><div class="colors">' + COLORS.map(function (c) { return '<div class="swatch' + (c === col ? ' active' : '') + '" data-c="' + c + '" style="background:' + c + '"></div>'; }).join('') + '</div>' +
            '<div class="vehicle-price"><div class="price-label">' + (tab === 'buy' ? 'TOTAL VEHICLE PRICE' : 'DELIVERY') + '</div><div class="price">' + (tab === 'buy' ? money(v[3]) : 'FREE') + '</div><button class="buy">' + (tab === 'buy' ? 'Purchase &rarr;' : 'Deliver to me &rarr;') + '</button></div>';
          cfg.querySelectorAll('.swatch').forEach(function (s) { s.onclick = function () { col = s.dataset.c; if (tab === 'own') { var a = owned(); a.forEach(function (x) { if (x === v[5] || (x.id === v[5].id && x.t === v[5].t)) x.color = col; }); store.ownedCars = a; save(); } render(); }; });
          cfg.querySelector('.buy').onclick = function () { tab === 'buy' ? Dl.buy(v) : Dl.deliver(v[5]); };
          root.querySelectorAll('#rr6-carsvg path[data-paint]').forEach(function (p) { p.setAttribute('fill', col); });
          root.querySelector('#rr6-vname').textContent = v[1]; root.querySelector('#rr6-vtype').textContent = v[2];
          var inv = root.querySelector('.inventory'); inv.innerHTML = '';
          list.forEach(function (x, k) { var c = el('div', 'vehicle-card' + (k === i ? ' active' : '')); c.innerHTML = '<div class="mini-car">' + (/MOTOR|BIKE/.test(x[2]) ? '&#127949;' : '&#128664;') + '</div><h3>' + esc(x[1]) + '</h3><p>' + (tab === 'buy' ? money(x[3]) : 'OWNED') + '</p>'; c.onclick = function () { i = k; render(); }; inv.appendChild(c); });
        }
        Dl.buy = function (v) {
          if ((getMoney() || 0) < v[3]) return notify('INSUFFICIENT FUNDS');
          addMoney(-v[3]); var a = owned(); a.push({ id: v[0], name: v[1], color: col, t: Date.now() }); store.ownedCars = a; save();
          root.querySelector('#rr6-bal').textContent = money(getMoney()); notify('VEHICLE PURCHASED: ' + v[1] + '. Deliver it from My Vehicles.');
        };
        Dl.deliver = function (x) {
          var c = x.color; Dl.close();
          if (String(x.id).indexOf('glb:') === 0) { var gd = Glb.cfgSlot(String(x.id).slice(4)); if (!gd || !gd.spawnable) return toast('That vehicle is no longer in custom/vehicles.json.', 'LIBERTY'); Glb.spawn(gd); return; }
          if (spawn(String(x.id))) setTimeout(function () { var v = veh(); if (v) { var m = tuneOf(v); m.paint = c; saveTune(v, m); paint(v, c); } else toast('Your ' + x.name + ' is parked next to you. Its paint is applied when you get in.', 'LIBERTY'); store.rrPendingPaint = { id: x.id, color: c }; save(); }, 800);
        };
        Dl.close = function () { if (!root) return; root.remove(); root = null; closeUI(o, 'dealershipClosed'); };
        Dl.open = function (force) {
          if (veh()) return toast('Park and walk into the dealership.', 'LIBERTY');
          if (!force && !DEALERS.some(function (d) { return near([d[1], d[2]], 30); })) return toast('Visit the dealership: Coutt and Schutz in Market (it\'s on your map).', 'LIBERTY');
          root = el('div'); root.id = 'rr6-deal';
          root.innerHTML = '<div class="dealership"><header class="header"><div class="logo"><div class="logo-mark"></div>LIBERTY <span class="flag">&#127482;&#127462;</span></div><div class="tabs"></div><div class="header-right"><div class="balance"><small>AVAILABLE BALANCE</small><span id="rr6-bal"></span></div><button class="close">ESC &#10005;</button></div></header>' +
            '<main class="showcase"><div class="environment"></div><aside class="config"></aside><div class="car-stage"><div class="vehicle-shadow"></div><div class="car-image">' +
            '<svg viewBox="0 0 700 350" id="rr6-carsvg"><ellipse cx="190" cy="265" rx="53" ry="54" fill="#08090a"/><ellipse cx="190" cy="265" rx="34" ry="35" fill="#92969b"/><ellipse cx="190" cy="265" rx="14" ry="15" fill="#292d32"/><ellipse cx="515" cy="260" rx="53" ry="54" fill="#08090a"/><ellipse cx="515" cy="260" rx="34" ry="35" fill="#92969b"/><ellipse cx="515" cy="260" rx="14" ry="15" fill="#292d32"/>' +
            '<path data-paint="1" d="M75 230 L105 174 Q130 146 205 135 L285 73 Q310 55 355 58 L480 83 Q515 94 547 137 L603 165 Q636 181 647 216 L642 254 L576 268 Q560 192 515 192 Q467 192 455 266 L246 274 Q235 196 190 196 Q141 196 137 271 L79 259 Z" fill="#e7e7e7" stroke="#25282b" stroke-width="4"/>' +
            '<path d="M214 137 L293 80 Q314 69 349 72 L359 139 Z" fill="#2a3640" stroke="#17191c" stroke-width="5"/><path d="M370 72 L476 94 Q502 105 530 143 L370 139 Z" fill="#2a3640" stroke="#17191c" stroke-width="5"/><path d="M370 149 L603 164 L627 204 L375 190 Z" fill="rgba(255,255,255,.13)"/><path d="M367 146 L369 250" stroke="#222" stroke-width="3"/><path d="M471 148 L460 251" stroke="#222" stroke-width="3"/><path d="M600 200 L643 209 L646 237 L605 241 Z" fill="#14171b" stroke="#666" stroke-width="2"/><path d="M552 165 L612 181 L623 202 L565 190 Z" fill="#d9e7ed" stroke="#444" stroke-width="3"/><path d="M605 243 L645 237 L642 255 L587 263 Z" fill="#24282d"/><path d="M115 178 Q300 119 550 150" stroke="rgba(255,255,255,.35)" stroke-width="4" fill="none"/></svg>' +
            '</div></div><div class="vehicle-info"><div class="stock">AVAILABLE NOW / NEW ARRIVAL</div><h1 id="rr6-vname"></h1><p id="rr6-vtype"></p></div><div class="inventory"></div></main><div class="notification"></div></div>';
          document.body.appendChild(root); root.querySelector('.close').onclick = Dl.close;
          o = { name: 'dealer', close: Dl.close, key: function (e) { if (e.code === 'ArrowRight') { i++; render(); } if (e.code === 'ArrowLeft') { i = Math.max(0, i - 1); render(); } } };
          openUI(o); tab = 'buy'; i = 0; render();
        };
        return Dl;
      })();

      // =====================================================================
      // v5.7: law enforcement. Traffic stops, person interaction menu, NPC dialogue,
      // custody (detain, cuff, escort, rear seat, transport, book or release) and CAD/MDT.
      // Everything is local to this browser (saved in the game's store), no server.
      // =====================================================================
      // =====================================================================
      // v5.8 INVENTORY: items, weapons, pickup and drop, vehicle storage, taser
      // Items come from this list plus assets/items/manifest.json (developer file).
      // =====================================================================
      var Inv = (function () {
        var I = {}, defs = {}, drops = [], meshes = new WeakMap(), vinv = new WeakMap(), vKeys = new WeakMap(), invBox = null, invO = null, other = null, glbCache = {};
        function W() { return window.__RR_WEAPONS || null; }
        function P2() { return window.__RR2 || {}; }
        function T3() { var x = X(); return x && x.THREE; }
        function chance(p) { return Math.random() < p; }
        function pk(a) { return a[Math.floor(Math.random() * a.length)]; }
        // built-in items. gta = San Andreas weapon id the item gives you (fires with the game's own weapon code)
        var BASE = [
          ['pistol', '9mm Pistol', 'weapon', { gta: 22, ammo: 34, w: 1.0, icon: '🔫' }], ['silenced', 'Silenced Pistol', 'weapon', { gta: 23, ammo: 34, w: 1.1 }],
          ['deagle', 'Desert Eagle', 'weapon', { gta: 24, ammo: 21, w: 1.6 }], ['shotgun', 'Pump Shotgun', 'weapon', { gta: 25, ammo: 15, w: 3.4 }],
          ['sawnoff', 'Sawn-off Shotgun', 'weapon', { gta: 26, ammo: 12, w: 2.4, illegal: true }], ['combatsg', 'Combat Shotgun', 'weapon', { gta: 27, ammo: 21, w: 3.8 }],
          ['uzi', 'Micro SMG', 'weapon', { gta: 28, ammo: 100, w: 1.8, illegal: true }], ['mp5', 'SMG', 'weapon', { gta: 29, ammo: 90, w: 2.6 }],
          ['ak47', 'AK-47', 'weapon', { gta: 30, ammo: 90, w: 4.3, illegal: true }], ['m4', 'M4 Carbine', 'weapon', { gta: 31, ammo: 90, w: 3.4 }],
          ['tec9', 'Tec-9', 'weapon', { gta: 32, ammo: 100, w: 1.4, illegal: true }], ['rifle', 'Hunting Rifle', 'weapon', { gta: 33, ammo: 20, w: 4 }],
          ['sniper', 'Sniper Rifle', 'weapon', { gta: 34, ammo: 10, w: 6.5 }], ['knife', 'Knife', 'weapon', { gta: 4, ammo: 1, w: 0.3, icon: '🔪' }],
          ['bat', 'Baseball Bat', 'weapon', { gta: 5, ammo: 1, w: 1 }], ['nightstick', 'Nightstick', 'weapon', { gta: 3, ammo: 1, w: 0.6 }],
          ['katana', 'Katana', 'weapon', { gta: 8, ammo: 1, w: 1.2 }], ['shovel', 'Shovel', 'weapon', { gta: 6, ammo: 1, w: 2 }],
          ['grenade', 'Grenade', 'weapon', { gta: 16, ammo: 1, w: 0.4, illegal: true }], ['molotov', 'Molotov', 'weapon', { gta: 18, ammo: 1, w: 0.7, illegal: true }],
          ['extinguisher', 'Fire Extinguisher', 'weapon', { gta: 42, ammo: 500, w: 4 }], ['spraycan', 'Spray Can', 'weapon', { gta: 41, ammo: 500, w: 0.4 }],
          ['taser', 'Taser X26', 'taser', { w: 0.4, icon: '⚡' }], ['taser_cart', 'Taser cartridge', 'ammo', { w: 0.05, stack: 20 }],
          ['cuffs', 'Handcuffs', 'tool', { w: 0.3 }], ['flashlight', 'Flashlight', 'tool', { w: 0.4 }], ['lockpick', 'Lock picks', 'tool', { w: 0.1, illegal: true }],
          ['crowbar', 'Crowbar', 'tool', { w: 1.5 }], ['repair_kit', 'Repair kit', 'repair', { w: 2.5 }], ['jerry', 'Jerry can', 'fuel', { w: 3 }],
          ['food', 'Burger', 'food', { w: 0.3, icon: '🍔' }], ['drink', 'Soda', 'drink', { w: 0.4, icon: '🥤' }], ['water', 'Water bottle', 'drink', { w: 0.5 }],
          ['bandage', 'Bandage', 'heal', { w: 0.1, heal: 20 }], ['medkit', 'First aid kit', 'heal', { w: 1, heal: 60 }],
          ['weed', 'Bag of weed', 'drug', { w: 0.1, illegal: true }], ['pills', 'Baggie of pills', 'drug', { w: 0.05, illegal: true }],
          ['cocaine', 'Baggie of white powder', 'drug', { w: 0.05, illegal: true }], ['open_beer', 'Open beer can', 'misc', { w: 0.4, illegal: true }],
          ['cash_bundle', 'Cash bundle', 'cash', { w: 0.2, value: 1500 }], ['wallet', 'Wallet', 'misc', { w: 0.1 }], ['sunglasses', 'Sunglasses', 'misc', { w: 0.1 }],
          ['receipt', 'Old receipts', 'misc', { w: 0.01 }], ['toolbox', 'Toolbox', 'misc', { w: 4 }], ['phone', 'Burner phone', 'misc', { w: 0.2 }],
          ['evidence', 'Evidence bag', 'misc', { w: 0.2 }]
        ];
        function addDef(id, name, type, o) { var d = { id: id, name: name, type: type, w: 0.5, stack: 99 }; for (var k in o) d[k] = o[k]; defs[id] = d; return d; }
        BASE.forEach(function (b) { addDef(b[0], b[1], b[2], b[3]); });
        I.defs = defs;
        I.def = function (id) { return defs[id] || (/^w\d+$/.test(id) ? addDef(id, 'Weapon ' + id.slice(1), 'weapon', { gta: +id.slice(1), ammo: 1 }) : null); };
        function byGta(g) { var vv = opt('rrVar', {}) || {}; if (vv[g] && defs[vv[g]]) return vv[g]; for (var k in defs) if (defs[k].gta === g && !defs[k].variant) return k; return 'w' + g; }
        // developer items: assets/items/manifest.json {"items":[{"id","name","type","gta","file","scale","rot","offset","w","illegal","icon"}]}
        I.load = function () {
          return fetch('./assets/items/manifest.json', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : {}; }).then(function (j) {
            (Array.isArray(j) ? j : (j.items || [])).forEach(function (d) { if (d && d.id && !/^_/.test(d.id)) { var o = {}; for (var k in d) o[k] = d[k]; addDef(String(d.id), String(d.name || d.id), String(d.type || 'misc'), o); } });
            I.loaded = true; respawnDrops();
          }, function () { I.loaded = true; respawnDrops(); });
        };

        // ---------------- containers: [{id, n, ammo}] ----------------
        function cAdd(list, id, n, ammo) { var d = I.def(id); if (!d) return; n = n || 1; if (d.type === 'weapon') { list.push({ id: id, n: 1, ammo: ammo != null ? ammo : d.ammo || 1 }); return; } for (var i = 0; i < list.length; i++) if (list[i].id === id) { list[i].n += n; return; } list.push({ id: id, n: n }); }
        function cTake(list, idx, n) { var e = list[idx]; if (!e) return null; n = Math.min(n || 1, e.n); var out = { id: e.id, n: n, ammo: e.ammo }; e.n -= n; if (e.n <= 0) list.splice(idx, 1); return out; }
        function bag() { if (!store.rrInv || !Array.isArray(store.rrInv)) store.rrInv = []; return store.rrInv; }
        // the player's inventory: weapons are the game's own weapon slots; food and drink are the RP needs counters
        I.player = function () {
          var L = [], w = W(), rp = RP.data ? RP.data() : null;
          if (w && w.inv) { w.inv.owned.forEach(function (g) { if (!g || g === 46) return; var a = w.inv.ammo.get(g) || { clip: 0, reserve: 0 }; L.push({ id: byGta(g), n: 1, ammo: a.clip + a.reserve, gtaHeld: g }); }); }
          if (rp && rp.inv) { if (rp.inv.food > 0) L.push({ id: 'food', n: rp.inv.food, rp: 1 }); if (rp.inv.drink > 0) L.push({ id: 'drink', n: rp.inv.drink, rp: 1 }); }
          var j = opt('jerry', 0); if (j > 0) L.push({ id: 'jerry', n: j, jerry: 1 });
          bag().forEach(function (e, i) { L.push({ id: e.id, n: e.n, ammo: e.ammo, bagIdx: i }); });
          return L;
        };
        I.weight = function () { return I.player().reduce(function (t, e) { var d = I.def(e.id); return t + (d ? d.w : 0.5) * (d && d.type === 'weapon' ? 1 : e.n); }, 0); };
        I.maxWeight = 30;
        I.give = function (id, n, ammo, quiet) {
          var d = I.def(id); if (!d) return false; n = n || 1;
          if (I.weight() + d.w * (d.type === 'weapon' ? 1 : n) > I.maxWeight) { if (!quiet) toast('Too heavy to carry. Drop something first.', 'Inventory'); return false; }
          if (d.type === 'weapon') { var w = W(); if (!w) { if (!quiet) toast('Weapons need the v5.8 installer (engine weapon bridge).', 'Inventory'); return false; } w.give(d.gta, ammo != null ? ammo : (d.ammo || 1)); var vv = opt('rrVar', {}) || {}; if (d.variant) vv[d.gta] = id; else delete vv[d.gta]; store.rrVar = vv; try { if (typeof Arms !== 'undefined') Arms.refresh(); } catch (e) {} }
          else if (id === 'food' || id === 'drink') { var r = RP.data(); r.inv[id] = (r.inv[id] || 0) + n; }
          else if (id === 'jerry') store.jerry = opt('jerry', 0) + n;
          else if (d.type === 'cash') { addMoney((d.value || 100) * n); if (!quiet) toast('+' + money((d.value || 100) * n), 'Inventory'); save(); return true; }
          else cAdd(bag(), id, n, ammo);
          save(); return true;
        };
        I.has = function (id) { return I.player().some(function (e) { return e.id === id && e.n > 0; }); };
        I.count = function (id) { return I.player().reduce(function (t, e) { return t + (e.id === id ? e.n : 0); }, 0); };
        // removes from the player; returns {id,n,ammo} or null
        I.take = function (e, n) {
          if (!e) return null; n = Math.min(n || 1, e.n);
          if (e.gtaHeld) { var w = W(); if (!w) return null; var a = w.inv.ammo.get(e.gtaHeld) || { clip: 0, reserve: 0 }, am = a.clip + a.reserve; w.clear(e.gtaHeld); save(); return { id: e.id, n: 1, ammo: am }; }
          if (e.rp) { var r = RP.data(); r.inv[e.id] = Math.max(0, (r.inv[e.id] || 0) - n); save(); return { id: e.id, n: n }; }
          if (e.jerry) { store.jerry = Math.max(0, opt('jerry', 0) - n); save(); return { id: 'jerry', n: n }; }
          var b = bag(), idx = e.bagIdx; if (idx == null || !b[idx] || b[idx].id !== e.id) idx = b.findIndex(function (x) { return x.id === e.id; });
          var out = cTake(b, idx, n); save(); return out;
        };
        I.takeId = function (id, n) { var e = I.player().find(function (x) { return x.id === id; }); return e ? I.take(e, n) : null; };
        I.use = function (e) {
          var d = I.def(e.id); if (!d) return;
          try { if (window.__RR_ARMS_USE && window.__RR_ARMS_USE(e, d)) return; } catch (eu) {}
          if (d.type === 'weapon') { var w = W(); if (w && e.gtaHeld) { w.select(e.gtaHeld); toast(d.name + ' equipped.', 'Inventory'); } return; }
          if (d.type === 'taser' || e.id === 'taser') { I.taser.toggle(); return; }
          if (e.id === 'taser_cart' && I.taser.patched()) { var wt = W(); if (!wt || !wt.inv.owned.has(23)) return toast('You need a taser to load cartridges.', 'Taser'); var tk = I.take(e, e.n); if (tk) { wt.give(23, tk.n); toast('Loaded ' + tk.n + ' cartridge' + (tk.n > 1 ? 's' : '') + ' into the taser.', 'Taser'); } return; }
          if (e.id === 'food' || e.id === 'drink') { RP.eat(e.id); return; }
          if (d.type === 'drink' || d.type === 'food') { I.take(e, 1); var r = RP.data(); if (d.type === 'drink') r.needs.thirst = Math.min(100, r.needs.thirst + 40); else r.needs.hunger = Math.min(100, r.needs.hunger + 40); save(); toast('You have the ' + d.name.toLowerCase() + '.', 'Inventory'); return; }
          if (d.type === 'heal') { var p = player(); if (p && 'health' in p) { I.take(e, 1); p.health = Math.min(100, (p.health || 0) + (d.heal || 20)); toast('Health +' + (d.heal || 20), 'Inventory'); } else { var s = sim(); if (s && s.player) { I.take(e, 1); s.player.health = Math.min(100, (s.player.health || 0) + (d.heal || 20)); toast('Health +' + (d.heal || 20), 'Inventory'); } } return; }
          if (d.type === 'fuel') { if (typeof Fuel !== 'undefined' && Fuel.onJ) Fuel.onJ(); return; }
          if (d.type === 'repair') { var v = nearCar(4) || veh(); if (!v) return toast('Stand next to a vehicle.', 'Inventory'); if (typeof window.__RR_RESPRAY === 'function' && false) {} try { var c = v.car || v; if ('health' in c) c.health = Math.max(c.health, 1000); if (v.health != null) v.health = Math.max(v.health, 1000); } catch (er) {} I.take(e, 1); toast('Vehicle patched up.', 'Inventory'); return; }
          toast(d.name + ': nothing to use it on.', 'Inventory');
        };

        // ---------------- world drops (three.js) ----------------
        function three(n) { return { x: n.x, y: n.z, z: -n.y }; }
        function itemUrl(f) { f = String(f || ''); if (/^https:\/\//.test(f)) return f; if (f.indexOf('..') >= 0 || !/^[A-Za-z0-9_\-\/.]+\.glb$/.test(f)) return null; return './assets/items/' + f; }
        function loadGlb(u) {
          var x = X(); if (!x || !x.GLTFLoader) return Promise.reject(new Error('no loader'));
          if (!glbCache[u]) { glbCache[u] = new Promise(function (res, rej) { new x.GLTFLoader().load(u, function (g) { res(g.scene); }, undefined, rej); }); glbCache[u].catch(function () { delete glbCache[u]; }); }
          return glbCache[u];
        }
        var COLORS = { weapon: 0x2b2d31, taser: 0xf2c200, ammo: 0xc9a23a, food: 0xc0392b, drink: 0x2980b9, heal: 0xecf0f1, drug: 0xf5f5f5, cash: 0x3c9d4e, tool: 0x7f8c8d, fuel: 0xb03a2e, repair: 0xd35400, misc: 0x8e6e53 };
        I.meshFor = function (d) {
          var T = T3(); if (!T) return null;
          // v5.9: every dropped item or weapon shows as a cardboard box with a coloured label (a custom .glb replaces it)
          var g = new T.Group(), m = new T.Group(), wide = d.type === 'weapon' ? 0.7 : 0.42;
          // v6.1: unlit materials, so the box shows in any light (the game's world lighting does not light added meshes)
          var BM = function (c) { return new T.MeshBasicMaterial({ color: c }); };
          var box = new T.Mesh(new T.BoxGeometry(wide, 0.32, 0.42), [BM(0x8f6f42), BM(0x7d6038), BM(0xb3905c), BM(0x4f3d24), BM(0x9c7a4a), BM(0x86683f)]);
          box.position.y = 0.16; m.add(box);
          var tape = new T.Mesh(new T.BoxGeometry(wide + 0.004, 0.012, 0.08), BM(0xd8c9a3)); tape.position.y = 0.326; m.add(tape);
          var lab = new T.Mesh(new T.BoxGeometry(0.16, 0.1, 0.006), BM(COLORS[d.type] || 0x888888)); lab.position.set(0, 0.17, 0.213); m.add(lab);
          var halo = new T.Mesh(new T.RingGeometry(0.42, 0.5, 28), new T.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.55, side: T.DoubleSide, depthWrite: false })); halo.rotation.x = -Math.PI / 2; halo.position.y = 0.02; g.add(halo);
          g.add(m);
          var u = d.file && itemUrl(d.file);
          if (u) loadGlb(u).then(function (sc) {
            var c = sc.clone(true), D = Math.PI / 180, r = d.rot || [0, 0, 0], o = d.offset || [0, 0, 0];
            c.scale.setScalar(+d.scale || 1); c.rotation.set((r[0] || 0) * D, (r[1] || 0) * D, (r[2] || 0) * D); c.position.set(o[0] || 0, o[1] || 0, o[2] || 0);
            g.remove(m); U.freeObject(m, true); c.userData.__rrShared = true; g.add(c);
          }, function (e) { log('item model ' + d.id + ': ' + (e && e.message)); });
          return g;
        };
        function showDrop(dr) { var sc = scene(), d = I.def(dr.id); if (!sc || !d || dr.mesh) return; var m = I.meshFor(d); if (!m) return; var t = three(dr.p); m.position.set(t.x, t.y, t.z); m.rotation.y = dr.yaw || 0; sc.add(m); dr.mesh = m; }
        function hideDrop(dr) { if (dr.mesh && dr.mesh.parent) dr.mesh.parent.remove(dr.mesh); if (dr.mesh) U.freeObject(dr.mesh, true); dr.mesh = null; }
        function persist() { store.rrDrops = drops.slice(-60).map(function (d) { return { id: d.id, n: d.n, ammo: d.ammo, p: d.p, yaw: d.yaw }; }); save(); }
        function respawnDrops() { if (drops.length) return; (opt('rrDrops', []) || []).forEach(function (d) { if (d && d.p && I.def(d.id)) drops.push({ id: d.id, n: d.n, ammo: d.ammo, p: d.p, yaw: d.yaw }); }); }
        I.drop = function (it, at) {
          var me = at || pos(); if (!me || !it) return false;
          var yaw = Math.random() * 6.28, f = facing();
          var p = { x: me.x + f.x * 0.9 + (Math.random() - 0.5) * 0.3, y: me.y + f.y * 0.9 + (Math.random() - 0.5) * 0.3, z: me.z - 0.98 };
          var gz = groundZ(p.x, p.y, me.z); if (gz != null) p.z = gz;
          var dr = { id: it.id, n: it.n || 1, ammo: it.ammo, p: p, yaw: yaw }; drops.push(dr); showDrop(dr); persist(); return true;
        };
        I.dropsNear = function (r) { var me = pos(); if (!me) return []; return drops.filter(function (d) { return Math.hypot(d.p.x - me.x, d.p.y - me.y) < (r || 2.2) && Math.abs(d.p.z - (me.z - 1)) < 2.5; }); };
        I.pickup = function (dr) {
          if (!dr) return false; var d = I.def(dr.id); if (!d) return false;
          if (!I.give(dr.id, dr.n, dr.ammo)) return false;
          hideDrop(dr); drops.splice(drops.indexOf(dr), 1); persist(); toast('Picked up ' + d.name + (dr.n > 1 ? ' x' + dr.n : '') + '.', 'Inventory'); return true;
        };
        // v6.1: the floor under a point (physics ray, fixed world only); null when it cannot tell
        function groundZ(x, y, zTop) {
          try { var w = sim() && sim().world; if (!w || !w.castRay) return null; var h = w.castRay({ origin: { x: x, y: zTop + 0.5, z: -y }, dir: { x: 0, y: -1, z: 0 } }, 4, true, 6);
            if (!h) return null; var t = h.timeOfImpact != null ? h.timeOfImpact : h.toi; return isFinite(t) ? zTop + 0.5 - t : null; } catch (e) { return null; }
        }
        I.groundZ = groundZ;
        // v6.1: Delete drops the weapon in your hands as a box (E picks it up again)
        window.addEventListener('keydown', function (e) {
          if (e.code !== 'Delete' || e.repeat || typing(e) || top != null || veh()) return;
          var w = W(); if (!w || !w.inv || !w.inv.selected || w.inv.selected === 46) return;
          var held = I.player().find(function (x) { return x.gtaHeld === w.inv.selected; }); if (!held) return;
          var t = I.take(held, 1); if (t && I.drop(t)) { toast('Dropped ' + ((I.def(t.id) || {}).name || 'weapon') + '. E picks it up.', 'Inventory'); e.preventDefault(); }
        }, true);
        function facing() { try { var cam = camera(), T = T3(); if (cam && T) { var v = new T.Vector3(); cam.getWorldDirection(v); var l = Math.hypot(v.x, v.z) || 1; return { x: v.x / l, y: -v.z / l }; } } catch (e) {} return { x: 0, y: 1 }; }
        I.tickDrops = function () {
          var me = pos(); if (!me) return;
          drops.forEach(function (d) { var dd = Math.hypot(d.p.x - me.x, d.p.y - me.y); if (dd < 120) showDrop(d); else if (dd > 160) hideDrop(d); if (d.mesh) d.mesh.rotation.y += 0.02; });
        };
        // prompt for the shared E key (checked first)
        I.prompt = function () { if (veh()) return null; var n = I.dropsNear(1.6); if (!n.length) return null; var d = I.def(n[0].id); return { t: 'E: pick up ' + (d ? d.name : n[0].id) + (n[0].n > 1 ? ' x' + n[0].n : '') + (n.length > 1 ? ' (+' + (n.length - 1) + ' more, I: inventory)' : ''), k: 'KeyE', go: function () { I.pickup(n[0]); } }; };

        // ---------------- vehicles: storage and identity ----------------
        function allCars() {
          var out = [], seen = new Set();
          try { var f = X() && X().fleet; ['cars', 'bikes', 'boats'].forEach(function (k) { (f && f[k] || []).forEach(function (c) { if (c && !seen.has(c)) { seen.add(c); out.push(c); } }); }); } catch (e) {}
          try { var T = P2().traffic; (T && T.drivers || []).forEach(function (d) { var c = d && d.car; if (c && !seen.has(c)) { seen.add(c); out.push(c); } }); } catch (e) {}
          return out;
        }
        function carPosN(c) { try { var b = bodyOf(c); return b && native(b.translation()); } catch (e) { return null; } }
        function nearCar(r) { var me = pos(), best = null, bd = r || 3.6; if (!me) return null; allCars().forEach(function (c) { if (c.disposed || c.wrecked) return; var p = carPosN(c); if (!p || Math.abs(p.z - me.z) > 3) return; var dd = Math.hypot(p.x - me.x, p.y - me.y); if (dd < bd) { bd = dd; best = c; } }); return best; }
        I.nearCar = nearCar; I.carPos = carPosN; I.allCars = allCars;
        function carKey(c) { return vKeys.get(c) || null; }
        I.tagOwned = function (c, key) { if (c && key) { vKeys.set(c, key); } };
        I.vehStore = function (c) {
          var r = vinv.get(c); if (r) return r;
          var k = carKey(c), saved = k ? (opt('rrVehInv', {}) || {})[k] : null;
          r = { items: saved ? saved.slice() : [], gen: !!saved || !!k, key: k }; vinv.set(c, r); return r;
        };
        I.saveVeh = function (c) { var r = vinv.get(c); if (!r || !r.key) return; var all = opt('rrVehInv', {}) || {}; all[r.key] = r.items; store.rrVehInv = all; save(); };
        // random things an NPC keeps in a car (only made the first time someone looks)
        I.fill = function (c, illegal) {
          var r = I.vehStore(c); if (r.gen) return r; r.gen = true;
          var n = Math.floor(Math.random() * 3); for (var i = 0; i < n; i++) cAdd(r.items, pk(['receipt', 'sunglasses', 'drink', 'water', 'flashlight', 'toolbox', 'wallet', 'phone', 'food']), 1);
          (illegal || []).forEach(function (id) { cAdd(r.items, id, 1); });
          if (!illegal && chance(0.12)) cAdd(r.items, pk(['weed', 'pills', 'open_beer', 'pistol', 'lockpick', 'cash_bundle', 'knife']), 1);
          return r;
        };
        I.illegalIn = function (list) { return list.filter(function (e) { var d = I.def(e.id); return d && d.illegal; }); };
        var CONTRA_MAP = { 'an open beer can': ['open_beer'], 'a bag of pills under the seat': ['pills'], 'an unregistered pistol in the glovebox': ['pistol'], 'a crowbar and gloves': ['crowbar'], 'a cash bundle with baggies': ['cash_bundle', 'cocaine'],
          'a small bag of a green leafy substance': ['weed'], 'a folding knife': ['knife'], 'an unregistered pistol': ['pistol'], 'several baggies of pills': ['pills'], 'a set of lock picks': ['lockpick'] };
        I.contraItems = function (txt) { return CONTRA_MAP[txt] || (txt ? ['evidence'] : []); };
        I.tickOwned = function () { var pend = opt('rrPendingOwnKey', null), v = veh(); if (pend && v && !carKey(v)) { vKeys.set(v, pend); store.rrPendingOwnKey = null; save(); } if (v) I.lastCar = v; };

        // ---------------- inventory window ----------------
        I.open = function (with_) {
          if (veh() && !with_) { var v0 = veh(), vn = ''; try { vn = (v0.name || (v0.car && v0.car.name) || (v0.model && v0.model.name) || '') + ''; } catch (eN) {} with_ = { kind: 'veh', car: v0, title: 'Glovebox' + (vn && vn.length < 30 ? ' \u00b7 ' + vn : '') }; }
          other = with_ || { kind: 'ground' };
          if (!invBox) { invBox = el('div'); invBox.id = 'rr8-inv'; document.body.appendChild(invBox); invO = { name: 'inventory', close: I.close, key: function (e) { if (e.code === 'KeyI' || e.code === 'Tab') I.close(); } }; openUI(invO); }
          selSide = null; selIdx = -1; render();
        };
        I.close = function () { if (!invBox) return; var o = invO; invO = null; invBox.remove(); invBox = null; if (other && other.kind === 'veh') I.saveVeh(other.car); other = null; if (o) closeUI(o); };
        I.isOpen = function () { return !!invBox; };
        function otherList() { if (!other) return []; if (other.kind === 'veh') return I.vehStore(other.car).items; return I.dropsNear(2.6).map(function (d) { return { id: d.id, n: d.n, ammo: d.ammo, drop: d }; }); }
        function row(e, i, side) {
          var d = I.def(e.id) || { name: e.id, type: 'misc' };
          var btns = side === 'me' ? ['use', 'Use'] : null, extra = '';
          var b = '<span class="bt">' + (side === 'me' ? '<button data-a="use" data-i="' + i + '">' + (d.type === 'weapon' ? 'Equip' : d.type === 'taser' ? (I.taser.on ? 'Holster' : 'Draw') : 'Use') + '</button><button data-a="drop" data-i="' + i + '">Drop</button>' + (other && other.kind === 'veh' ? '<button data-a="put" data-i="' + i + '">Store &rarr;</button>' : '')
            : '<button data-a="takeo" data-i="' + i + '">&larr; Take</button>') + '</span>';
          if (d.illegal) extra = ' <i>illegal</i>';
          return '<div class="it"><span class="ic">' + (d.icon || '▪') + '</span><span class="nm">' + esc(d.name) + (e.n > 1 ? ' <b>x' + e.n + '</b>' : '') + (d.type === 'weapon' && e.ammo != null && e.ammo > 1 ? ' <small>' + e.ammo + ' rds</small>' : '') + extra + '</span>' + b + '</div>';
        }
        // v7.2 inventory window: two slot grids (you / ground or vehicle), drag and drop, amount, use / give / drop
        var selSide = null, selIdx = -1, amt = '', drag = null, lastTap = null;
        function canTrunk(c) { return !!c && !c.disposed && !c.wrecked && (c === I.lastCar || !!carKey(c)); }
        function slotHtml(e, i, side) {
          if (!e) return '<div class="sl em" data-z="' + side + '">' + (side === 'me' && i < 5 ? '<u>' + (i + 1) + '</u>' : '') + '</div>';
          var d = I.def(e.id) || { name: e.id, type: 'misc' };
          return '<div class="sl' + (selSide === side && selIdx === i ? ' on' : '') + (d.illegal ? ' il' : '') + '" data-s="' + side + '" data-i="' + i + '" data-z="' + side + '" title="' + esc(d.name) + '">' +
            (side === 'me' && i < 5 ? '<u>' + (i + 1) + '</u>' : '') + '<em>' + (e.n > 1 ? e.n + 'x' : '') + '</em><span class="ic">' + (d.icon || '\u25aa') + '</span><span class="nm">' + esc(d.name) + '</span>' +
            (d.type === 'weapon' && e.ammo != null && e.ammo > 1 ? '<small>' + e.ammo + ' rds</small>' : '') + '</div>';
        }
        function gridHtml(list, side) { var n = Math.max(25, Math.ceil((list.length + 1) / 5) * 5), o = ''; for (var i = 0; i < n; i++) o += slotHtml(list[i], i, side); return '<div class="gr" data-z="' + side + '">' + o + '</div>'; }
        function listW(list) { return list.reduce(function (t, e) { var d = I.def(e.id); return t + (d ? d.w || 0.5 : 0.5) * (d && d.type === 'weapon' ? 1 : (e.n || 1)); }, 0); }
        function amountOf(e) { var a = Math.floor(+amt) || 0; return a <= 0 ? e.n : Math.min(a, e.n); }
        function takeOther(e, n) {
          if (e.drop) return I.pickup(e.drop);
          var L = I.vehStore(other.car).items, idx = L.indexOf(e); if (idx < 0) idx = L.indexOf(L.find(function (x) { return x.id === e.id && x.ammo === e.ammo; }));
          var t = cTake(L, idx, n); if (t && !I.give(t.id, t.n, t.ammo)) cAdd(L, t.id, t.n, t.ammo); I.saveVeh(other.car); return !!t;
        }
        function act(a, side, i) {
          var me = I.player(), ot = otherList(), e = side === 'me' ? me[i] : ot[i]; if (!e) return toast('Pick an item first.', 'Inventory');
          if (a === 'give') return toast('Giving items to another player is coming soon (online mode).', 'Inventory');
          if (a === 'use') { if (side !== 'me') return toast('Take it into your inventory first.', 'Inventory'); I.use(e); }
          else if (a === 'drop') {
            if (side === 'me') { var t = I.take(e, amountOf(e)); if (t) I.drop(t); }
            else if (other && other.kind === 'veh') { var L = I.vehStore(other.car).items, t1 = cTake(L, L.indexOf(e), amountOf(e)); if (t1) { I.drop(t1); I.saveVeh(other.car); } }
            else return;
          }
          else if (a === 'move') {
            if (side === 'me') {
              var t2 = I.take(e, amountOf(e)); if (!t2) return;
              if (other && other.kind === 'veh') { cAdd(I.vehStore(other.car).items, t2.id, t2.n, t2.ammo); I.saveVeh(other.car); } else I.drop(t2);
            } else takeOther(e, amountOf(e));
          }
          selSide = null; selIdx = -1; render();
        }
        function zoneAt(x, y) { var t = document.elementFromPoint(x, y); while (t && t !== document.body) { if (t.dataset && t.dataset.z) return t.dataset.z; t = t.parentNode; } return null; }
        function endDrag(ev) {
          window.removeEventListener('pointermove', moveDrag, true); window.removeEventListener('pointerup', endDrag, true);
          var d = drag; drag = null; if (!d) return;
          if (d.ghost) d.ghost.remove();
          if (!d.moved) { var now = Date.now(); if (lastTap && lastTap.side === d.side && lastTap.i === d.i && now - lastTap.t < 380) { lastTap = null; return act(d.side === 'me' ? 'use' : 'move', d.side, d.i); } lastTap = { side: d.side, i: d.i, t: now }; selSide = d.side; selIdx = d.i; return render(); }
          var z = zoneAt(ev.clientX, ev.clientY); if (!z) return render();
          if (z === 'use' || z === 'drop' || z === 'give') return act(z, d.side, d.i);
          if ((z === 'me' || z === 'o') && z !== d.side) return act('move', d.side, d.i);
          render();
        }
        function moveDrag(ev) {
          if (!drag) return;
          if (!drag.moved && Math.hypot(ev.clientX - drag.x, ev.clientY - drag.y) > 6) { drag.moved = true; drag.ghost = drag.node.cloneNode(true); drag.ghost.className += ' ghost'; document.body.appendChild(drag.ghost); }
          if (drag.ghost) { drag.ghost.style.left = (ev.clientX - 42) + 'px'; drag.ghost.style.top = (ev.clientY - 42) + 'px'; }
        }
        function render() {
          if (!invBox) return;
          var me = I.player(), ot = otherList(), wt = I.weight(), veh0 = other && other.kind === 'veh';
          var near = !veh0 && I.nearCar ? I.nearCar(4.2) : null, trunk = near && canTrunk(near);
          var title = veh0 ? (other.title || 'Vehicle storage') : 'Ground';
          var e = selIdx >= 0 ? (selSide === 'me' ? me[selIdx] : ot[selIdx]) : null, d = e ? I.def(e.id) || { name: e.id, type: 'misc' } : null;
          var cap = veh0 ? 60 : 0, ow = listW(ot);
          invBox.innerHTML =
            '<div class="side me"><div class="tt"><b>' + esc((activeChar() || {}).name || 'Player') + '</b><span>' + wt.toFixed(1) + ' / ' + I.maxWeight + ' kg</span></div><div class="wb"><i style="width:' + Math.min(100, 100 * wt / I.maxWeight).toFixed(0) + '%"></i></div>' + gridHtml(me, 'me') + '</div>' +
            '<div class="mid"><button class="x" title="Close">\u2715</button><input class="amt" type="number" min="0" placeholder="0" value="' + esc(amt) + '" title="Amount (0 = whole stack)"><small>Amount (0 = all)</small>' +
            '<button class="ab use" data-z="use" data-b="use">USE</button><button class="ab give" data-z="give" data-b="give" title="Coming soon">GIVE<small>coming soon</small></button><button class="ab drop" data-z="drop" data-b="drop">DROP</button>' +
            (selIdx >= 0 ? '<button class="ab mv" data-b="move">' + (selSide === 'me' ? (veh0 ? 'STORE \u2192' : 'PUT DOWN \u2192') : '\u2190 TAKE') + '</button>' : '') +
            (d ? '<div class="info"><b>' + esc(d.name) + '</b><span>' + esc(d.type) + (e.n > 1 ? ' · ' + e.n + 'x' : '') + (d.w ? ' · ' + d.w + ' kg' : '') + '</span>' + (d.illegal ? '<i>Illegal</i>' : '') + '</div>' : '<div class="info em">Click an item to select it, or drag it.</div>') + '</div>' +
            '<div class="side o"><div class="tt"><b>' + esc(title) + '</b><span>' + (veh0 ? ow.toFixed(1) + ' / ' + cap + ' kg' : 'Dropped items land at your feet') + '</span></div><div class="wb"><i style="width:' + (veh0 ? Math.min(100, 100 * ow / cap).toFixed(0) : 0) + '%"></i></div>' +
            (trunk ? '<button class="tk" data-tk="1">Open the trunk of the car next to you</button>' : '') + (veh0 && other.switched ? '<button class="tk" data-gr="1">\u2190 Back to the ground</button>' : '') +
            gridHtml(ot, 'o') + '</div><div class="ft">Drag items between sides, or onto USE, GIVE or DROP · double-click uses · I or Esc closes</div>';
          invBox.querySelector('.x').onclick = I.close;
          var ai = invBox.querySelector('.amt'); ai.oninput = function () { amt = ai.value; }; ai.addEventListener('keydown', function (k) { k.stopPropagation(); });
          invBox.querySelectorAll('[data-b]').forEach(function (bt) { bt.onclick = function () { if (selIdx < 0) return toast('Pick an item first.', 'Inventory'); act(bt.dataset.b, selSide, selIdx); }; });
          var tk = invBox.querySelector('[data-tk]'); if (tk) tk.onclick = function () { other = { kind: 'veh', car: near, title: 'Trunk', switched: true }; selIdx = -1; render(); };
          var gb = invBox.querySelector('[data-gr]'); if (gb) gb.onclick = function () { I.saveVeh(other.car); other = { kind: 'ground' }; selIdx = -1; render(); };
          invBox.querySelectorAll('.sl[data-i]').forEach(function (s) {
            s.onpointerdown = function (ev) { if (ev.button !== 0) return; ev.preventDefault(); drag = { side: s.dataset.s, i: +s.dataset.i, x: ev.clientX, y: ev.clientY, node: s, moved: false }; window.addEventListener('pointermove', moveDrag, true); window.addEventListener('pointerup', endDrag, true); };
          });
        }
        I.render = render;
        I.css = ['#rr8-inv{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:10060;width:min(760px,94vw);max-height:80vh;overflow:auto;background:rgba(12,14,17,.95);border:1px solid rgba(131,219,98,.55);border-radius:12px;color:#fff;font:500 13px Inter,system-ui,sans-serif;padding:14px}',
          '#rr8-inv .hd{font-weight:800;font-size:16px;display:flex;align-items:center;gap:10px;margin-bottom:10px}#rr8-inv .hd small{color:#83db62;font-weight:600;font-size:12px;flex:1}#rr8-inv .x{background:none;border:0;color:#fff;font-size:16px;cursor:pointer}',
          '#rr8-inv .cols{display:grid;grid-template-columns:1fr 1fr;gap:12px}#rr8-inv h4{margin:0 0 6px;color:#9aa;font-size:11px;text-transform:uppercase;letter-spacing:.06em}',
          '#rr8-inv .it{display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:7px;background:rgba(255,255,255,.04);margin-bottom:4px}#rr8-inv .ic{width:18px;text-align:center}#rr8-inv .nm{flex:1}#rr8-inv .nm small{color:#9aa}#rr8-inv .nm i{color:#e57373;font-style:normal;font-size:11px}',
          '#rr8-inv .bt button{margin-left:4px;padding:4px 8px;border-radius:5px;border:1px solid rgba(255,255,255,.12);background:#23272b;color:#fff;cursor:pointer;font-size:12px}#rr8-inv .bt button:hover{background:#2f5a23}',
          '#rr8-inv .em{color:#778;font-size:12px}#rr8-inv .ft{margin-top:10px;color:#667;font-size:11px}',
          '#rr8-cross{position:fixed;left:50%;top:50%;width:22px;height:22px;margin:-11px 0 0 -11px;border:2px solid #f2c200;border-radius:50%;z-index:9500;pointer-events:none;display:none;box-shadow:0 0 6px #f2c200}#rr8-cross.rl{border-color:#777;box-shadow:none}'].join('\n');

        // ---------------- taser ----------------
        I.taser = (function () {
          var Tz = { on: false, ready: 0, prev: 0 }, cross = null, ac = null, line = null;
          function crossEl() { if (!cross) { cross = el('div'); cross.id = 'rr8-cross'; document.body.appendChild(cross); } return cross; }
          Tz.toggle = function () {
            if (Tz.patched()) {
              var w0 = W(); if (!w0 || !w0.inv) return toast('The taser needs the v5.9 installer.', 'Taser');
              if (veh()) return toast('Get out of the vehicle to draw the taser.', 'Taser');
              if (!w0.inv.owned.has(23)) return toast('You don\'t have a taser. Police and sheriff get one when they clock in.', 'Taser');
              if (w0.inv.selected === 23) { try { w0.select(Tz.prev && Tz.prev !== 23 && w0.inv.owned.has(Tz.prev) ? Tz.prev : 0); } catch (e) {} }
              else { Tz.prev = w0.inv.selected; try { w0.select(23); } catch (e) {} var a0 = w0.inv.ammo.get(23) || { clip: 0, reserve: 0 }; toast('Taser out (' + ((a0.clip || 0) + (a0.reserve || 0)) + ' shots). Aim and fire like any gun. Y puts it away.', 'Taser'); }
              if (invBox) render(); return;
            }
            if (!Tz.on) {
              if (veh()) return toast('Get out of the vehicle to draw the taser.', 'Taser');
              if (!I.has('taser')) return toast('You don\'t have a taser. Police and sheriff get one when they clock in.', 'Taser');
              Tz.on = true; var w = W(); if (w && w.inv) { Tz.prev = w.inv.selected; try { w.select(0); } catch (e) {} }
              crossEl().style.display = 'block'; toast('Taser drawn. Left click to fire (' + I.count('taser_cart') + ' cartridges). Y to holster.', 'Taser');
            } else { Tz.on = false; crossEl().style.display = 'none'; var w2 = W(); if (w2 && Tz.prev) { try { w2.select(Tz.prev); } catch (e) {} } }
            if (invBox) render();
          };
          function buzz() {
            try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); var t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(95, t); o.frequency.linearRampToValueAtTime(140, t + 0.9);
              g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.18, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1); o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + 1.15);
              var n = ac.createBufferSource(), b = ac.createBuffer(1, ac.sampleRate * 0.12, ac.sampleRate), d = b.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * 0.5; n.buffer = b; var g2 = ac.createGain(); g2.gain.value = 0.25; n.connect(g2); g2.connect(ac.destination); n.start(t); } catch (e) {}
          }
          function wire(from, to) {
            var T = T3(), sc = scene(); if (!T || !sc) return;
            try { if (line && line.parent) line.parent.remove(line); var g = new T.BufferGeometry().setFromPoints([new T.Vector3(from.x, from.y, from.z), new T.Vector3(to.x, to.y, to.z)]); line = new T.Line(g, new T.LineBasicMaterial({ color: 0xe8f4ff })); sc.add(line); var L = line; setTimeout(function () { rrFree(L); }, 1400); } catch (e) {}
          }
          Tz.fire = function () {
            var now = performance.now(); if (now < Tz.ready) return;
            if (I.count('taser_cart') <= 0) { toast('No taser cartridges left.', 'Taser'); Tz.ready = now + 600; return; }
            I.takeId('taser_cart', 1); Tz.ready = now + 2200; crossEl().classList.add('rl'); setTimeout(function () { if (cross) cross.classList.remove('rl'); }, 2200);
            buzz();
            var cam = camera(), T = T3(), P = P2().peds, p = player(); if (!cam || !T || !P || !p) return;
            var o = new T.Vector3(), dir = new T.Vector3(); cam.getWorldPosition(o); cam.getWorldDirection(dir);
            var me = p.position, best = null, bt = 1e9, hit = null;
            (P.people || []).forEach(function (q) {
              if (!q || q.hidden || q.deathState || !(q.health > 0)) return;
              var t; try { t = q.body.translation(); } catch (e) { return; }
              var c = new T.Vector3(t.x, t.y + 0.2, t.z), rel = c.clone().sub(o), along = rel.dot(dir); if (along < 0.5) return;
              var perp = rel.clone().sub(dir.clone().multiplyScalar(along)).length(), fromMe = Math.hypot(t.x - me.x, t.z - me.z);
              if (fromMe > 10.5 || perp > 0.85) return; if (along < bt) { bt = along; best = q; hit = c; }
            });
            var start = { x: me.x, y: me.y + 0.3, z: me.z };
            if (!best) { var end = o.clone().add(dir.clone().multiplyScalar(9)); wire(start, end); return; }
            wire(start, hit); Tz.stun(best);
          };
          Tz.stun = function (q) {
            var P = P2().peds; if (!P || !q) return;
            try { P.giveOrder(q, { kind: 'fallAndGetUp', clip: pk(['ko_skid_back', 'ko_skid_front', 'ko_spin_l', 'ko_spin_r']), lieMs: 7000 }); } catch (e) { log('taser fall', e); }
            q.__rrTased = performance.now();
            try { if (typeof I.onTased === 'function') I.onTased(q); } catch (e) { log('taser hook', e); }
          };
          // v5.9: with the engine taser (weapon 23 = Taser), the game fires it and this decides what a hit does
          Tz.patched = function () { return !!window.__RR_TASER_PATCH; };
          window.__RR_TASER_HIT = function (handle, hit, peds) {
            var P = peds || P2().peds, q = null; if (!P || !Array.isArray(P.people)) return false;
            for (var i = 0; i < P.people.length; i++) { var c = P.people[i]; if (c && c.collider && c.collider.handle === handle) { q = c; break; } }
            if (!q || q.deathState || !(q.health > 0)) return false;
            if (performance.now() - (q.__rrTased || 0) > 600) { buzz(); Tz.stun(q); }
            return true;
          };
          window.addEventListener('mousedown', function (e) {
            if (!Tz.on || e.button !== 0 || uiOpen || top != null || veh()) return;
            e.preventDefault(); e.stopImmediatePropagation(); Tz.fire();
          }, true);
          Tz.tick = function () {
            if (Tz.patched()) {
              if (Tz.on) { Tz.on = false; crossEl().style.display = 'none'; }
              var dt = defs.taser; if (dt && dt.type !== 'weapon') { dt.type = 'weapon'; dt.gta = 23; dt.ammo = 6; delete defs.silenced; }
              var b = bag(), ti = b.findIndex(function (x) { return x.id === 'taser'; }), w = W();
              if (ti >= 0 && w) { b.splice(ti, 1); try { w.give(23, 6); } catch (e) {} save(); }
              return;
            }
            if (Tz.on && (veh() || !I.has('taser'))) Tz.toggle();
          };
          return Tz;
        })();

        // keys: I inventory, Y taser
        window.addEventListener('keydown', function (e) {
          if (uiOpen || top != null || typing(e) || e.repeat) return;
          if (e.code === 'KeyI') { e.preventDefault(); e.stopImmediatePropagation(); I.open(); } // v9.6: I opens it too (Tab tap still works); in a vehicle the glovebox shows on the right
          else if (e.code === 'KeyY' && (I.taser.on || I.has('taser')) && !veh()) { e.preventDefault(); e.stopImmediatePropagation(); I.taser.toggle(); }
        }, true);
        I.tick = function () { I.tickDrops(); I.tickOwned(); I.taser.tick(); };
        I.cmd = function (p) {
          var s = p[1];
          if (!s || s === 'list') { print(I.player().map(function (e) { var d = I.def(e.id); return (d ? d.name : e.id) + (e.n > 1 ? ' x' + e.n : ''); }).join(', ') || 'Empty.'); return; }
          if (s === 'items') { print(Object.keys(defs).join(', ')); return; }
          if (s === 'open') { Term.close(); I.open(); return; }
          if (s === 'give' && p[2]) { if (!Dev.on()) return print('inv give is a developer command: developer builds only.'); print(I.give(p[2], +p[3] || 1) ? 'Given ' + p[2] : 'Unknown item ' + p[2] + ' (inv items)'); return; }
          if (s === 'reload') { I.load(); print('Reloading assets/items/manifest.json'); return; }
          print('inv | inv open (or I) | inv items | inv give <id> [n] (dev) | inv reload');
        };
        setTimeout(function () { try { I.load(); } catch (e) { log('items manifest: ' + e.message); } }, 3000);
        return I;
      })();

      var Cop = (function () {
        var C = {}, menuO = null, cadO = null, dlgO = null, subj = null, stops = [], lastCop = null, lastCopW = null, kitDuty = null, menuBox = null, cadBox = null, dlgBox = null, tagBox = null, pr = null, here = null;
        // v5.9: everyone you have locked in a back seat, even after you deal with someone else
        var held = [];
        function keep(s) { if (s && s.state === 'invehicle' && held.indexOf(s) < 0) held.push(s); }
        function setSubj(s) { if (subj && subj !== s) keep(subj); var i = held.indexOf(s); if (i >= 0) held.splice(i, 1); subj = s; }
        function custodyAll() { held = held.filter(function (h) { return h.state === 'invehicle'; }); var L = held.slice(); if (subj && subj.state === 'invehicle' && L.indexOf(subj) < 0) L.push(subj); return L; }
        C.held = function () { return custodyAll(); };
        var COPCARS = [596, 597, 598, 599, 523, 427, 490, 528, 601, 497];
        var STATIONS = [['LSPD Pershing Square', 1554, -1675, 16], ['SFPD Downtown', -1605, 714, 7], ['LVPD Roca Escalante', 2287, 2431, 11], ['Red County Sheriff, Dillimore', 627, -571, 17], ['Bone County Sheriff, Fort Carson', -217, 979, 19], ['Angel Pine Sheriff', -2161, -2385, 31]];
        var CODE = [
          ['C1', 'Speeding', 'infraction', 250, 0], ['C2', 'Reckless driving', 'misdemeanor', 500, 1], ['C3', 'Running a red light', 'infraction', 200, 0],
          ['C4', 'Driving without a licence', 'misdemeanor', 400, 0], ['C5', 'Driving on a suspended licence', 'misdemeanor', 750, 1], ['C6', 'Expired registration', 'infraction', 150, 0],
          ['C7', 'No insurance', 'infraction', 300, 0], ['C8', 'Driving under the influence', 'misdemeanor', 1000, 2], ['C9', 'Public intoxication', 'infraction', 250, 0],
          ['C10', 'Disorderly conduct', 'misdemeanor', 300, 1], ['C11', 'Possession of a controlled substance', 'felony', 1500, 3], ['C12', 'Possession of an illegal weapon', 'felony', 2500, 5],
          ['C13', 'Grand theft auto', 'felony', 3000, 6], ['C14', 'Resisting or obstructing an officer', 'misdemeanor', 1000, 2], ['C15', 'Outstanding warrant', 'felony', 0, 3],
          ['C16', 'Failure to identify', 'misdemeanor', 300, 1], ['C17', 'Assault', 'felony', 2000, 4], ['C18', 'Trespassing', 'misdemeanor', 400, 1]
        ];
        var FIRST = ['Marcus', 'Tyrone', 'Luis', 'Kevin', 'Andre', 'Jamal', 'Carlos', 'Derek', 'Brian', 'Victor', 'Sean', 'Rico', 'Dwayne', 'Eddie', 'Hector', 'Tommy', 'Keisha', 'Maria', 'Tanya', 'Rosa', 'Ashley', 'Denise', 'Lena', 'Monique', 'Carla', 'Jessica'];
        var LAST = ['Johnson', 'Williams', 'Garcia', 'Brown', 'Davis', 'Martinez', 'Lopez', 'Wilson', 'Moore', 'Jackson', 'Harris', 'Robinson', 'Walker', 'Young', 'King', 'Reyes', 'Rivera', 'Turner', 'Hill', 'Green', 'Carter', 'Mitchell'];
        var STREETS = ['Grove Street', 'Ganton Blvd', 'Idlewood Ave', 'Jefferson St', 'Glen Park Dr', 'Market St', 'Vinewood Blvd', 'Rodeo Dr', 'Temple Dr', 'Commerce Ave', 'East Beach Rd', 'Willowfield Ln'];
        var CONTRA = { person: ['a small bag of a green leafy substance', 'a folding knife', 'an unregistered pistol', 'several baggies of pills', 'a set of lock picks'], car: ['an open beer can', 'a bag of pills under the seat', 'an unregistered pistol in the glovebox', 'a crowbar and gloves', 'a cash bundle with baggies'] };
        var ILLEGAL = { 'an unregistered pistol': 'C12', 'an unregistered pistol in the glovebox': 'C12', 'a small bag of a green leafy substance': 'C11', 'several baggies of pills': 'C11', 'a bag of pills under the seat': 'C11', 'a cash bundle with baggies': 'C11' };
        function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
        function chance(p) { return Math.random() < p; }
        function now() { return Date.now(); }
        function stamp(t) { var d = new Date(t || now()); return d.toLocaleDateString() + ' ' + d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
        function db() { var d = opt('rrCad', null); if (!d || typeof d !== 'object') d = {}; ['people', 'vehicles'].forEach(function (k) { if (!d[k] || typeof d[k] !== 'object') d[k] = {}; }); ['calls', 'reports', 'citations', 'arrests', 'log'].forEach(function (k) { if (!Array.isArray(d[k])) d[k] = []; }); if (!d.unit) d.unit = { callsign: '1-ADAM-12', status: 'Available', name: '', rank: 'Officer', badge: String(1000 + Math.floor(Math.random() * 8999)) }; d.seq = d.seq || 1; return d; }
        var D = null;
        function cad() { if (!D) D = db(); return D; }
        function commit() { var d = cad(); ['calls', 'reports', 'citations', 'arrests', 'log'].forEach(function (k) { if (d[k].length > 300) d[k] = d[k].slice(-300); }); var pk = Object.keys(d.people); if (pk.length > 400) pk.slice(0, pk.length - 400).forEach(function (k) { delete d.people[k]; }); store.rrCad = d; save(); }
        function nid(p) { var d = cad(); return p + (d.seq++); }
        function audit(t) { cad().log.push({ t: now(), by: cad().unit.callsign, what: t }); commit(); }
        function R2() { return window.__RR2 || {}; }
        function nat(t) { return t ? { x: t.x, y: -t.z, z: t.y } : null; }
        function carPos(c) { try { var b = bodyOf(c); return b && nat(b.translation()); } catch (e) { return null; } }
        function pedPos(p) { try { return nat(p.body.translation()); } catch (e) { return null; } }
        function d2(a, b) { return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 1e9; }
        function onDuty() { return Work.isLaw(); }
        function isCop(v) { var m = v && (v.modelId != null ? v.modelId : v.car && v.car.modelId); return COPCARS.indexOf(+m) >= 0; }
        function rawCar(v) { return v && v.car && v.car.body ? v.car : v; }
        function plate() { var L = 'ABCDEFGHJKLMNPRSTUVWXYZ', s = ''; for (var i = 0; i < 3; i++) s += pick(L); return s + ' ' + (100 + Math.floor(Math.random() * 900)); }
        function carName(c) { var m = c && (c.modelId != null ? c.modelId : ''); var n = c && (c.modelName || c.assets && c.assets.name); return n ? String(n) : 'Vehicle model ' + m; }

        // ---------------- people and vehicles (generated once, kept in the CAD) ----------------
        function person(kind) {
          var y = 1958 + Math.floor(Math.random() * 46), d = cad(), id = nid('P');
          var r = { id: id, name: pick(FIRST) + ' ' + pick(LAST), dob: (1 + Math.floor(Math.random() * 12)) + '/' + (1 + Math.floor(Math.random() * 28)) + '/' + y, age: 2026 - y,
            address: (100 + Math.floor(Math.random() * 3800)) + ' ' + pick(STREETS), lic: chance(0.8) ? 'Valid' : (chance(0.5) ? 'Suspended' : 'None'),
            warrant: chance(0.1) ? pick(['Failure to appear', 'Unpaid fines', 'Probation violation', 'Burglary']) : null, flags: [], notes: [], history: [], created: now(), kind: kind };
          d.people[id] = r; commit(); return r;
        }
        function vehicleRec(c, owner, stolen) {
          var d = cad(), p = plate(), v = { plate: p, model: carName(c), color: '', owner: stolen ? pick(FIRST) + ' ' + pick(LAST) : owner.name, ownerId: stolen ? null : owner.id, reg: chance(0.88) ? 'Valid' : 'Expired', ins: chance(0.9) ? 'Insured' : 'None', stolen: !!stolen, notes: [] };
          d.vehicles[p] = v; commit(); return v;
        }

        // ---------------- subject (the person you are dealing with) ----------------
        var STATES = { processed: 1, jailed: 1, fled: 1, ambient: 1, contacted: 1, following: 1, waiting: 1, detained: 1, restrained: 1, invehicle: 1, booked: 1, released: 1, cited: 1, gone: 1 };
        var OK = { contacted: ['following', 'waiting', 'detained', 'restrained', 'released', 'cited'], waiting: ['following', 'detained', 'restrained', 'released', 'cited', 'contacted'], following: ['waiting', 'detained', 'restrained', 'released', 'contacted'],
          detained: ['restrained', 'released', 'following', 'cited', 'contacted'], restrained: ['detained', 'following', 'invehicle', 'booked', 'contacted', 'processed'], invehicle: ['restrained', 'booked'], processed: ['jailed', 'restrained'], cited: ['released'], fled: ['detained', 'restrained', 'contacted', 'released'] };
        function setState(s, to) { if (!STATES[to]) return false; var from = s.state, allow = OK[from] || []; if (from !== to && allow.indexOf(to) < 0 && !(to === 'released' && from !== 'booked')) { toast('Not possible right now (' + from + ' to ' + to + ').', 'Police'); return false; } s.state = to; if (to === 'restrained' && !s.arrestAt) { var ap = pos(); s.arrestAt = { t: now(), p: ap, where: placeName(ap) }; } s.log.push(stamp() + ' ' + to); audit(s.rec.name + ': ' + to); tag(); return true; }
        function makeSubject(kind, ped, stop) {
          var rec = person(kind), h = hidden(kind), s = { kind: kind, ped: ped, stop: stop || null, rec: rec, h: h, state: 'contacted', log: [], id: false, follow: false, cuffed: false, searched: { p: false, c: false }, inCar: null, found: [], call: null };
          if (ped) { s.pedWasMission = !!ped.mission; ped.mission = true; hold(s, 600); }
          s.call = newCall(kind === 'driver' ? 'Traffic stop' : 'Pedestrian contact', kind === 'driver' ? 'Vehicle stop' : 'Subject contact', 'On Scene');
          return s;
        }
        function hold(s, sec) { try { var P = R2().peds; if (P && s.ped) P.giveOrder(s.ped, { kind: 'standStill', seconds: sec || 600 }); } catch (e) { log('cop hold', e); } }
        function walkTo(s, p, run) { try { var P = R2().peds; if (P && s.ped && p) P.giveOrder(s.ped, { kind: 'goToPoint', x: p.x, y: p.y, z: p.z || 0, moveState: run ? 6 : 4, radius: 1.3, moveStateRadius: 0, seconds: 20 }); } catch (e) { log('cop walk', e); } }
        function alive(s) { var p = s && s.ped; if (!p) return false; try { var P = R2().peds; if (P && P.people && P.people.indexOf(p) < 0) return false; } catch (e) {} return !(p.health <= 0 || p.deathState); }
        function letGo(s, walkAway) {
          s.follow = false; s.cuffed = false;
          var p = s.ped; if (!p) return;
          try { if (walkAway) { var a = pedPos(p), me = pos(); if (a && me) { var dx = a.x - me.x, dy = a.y - me.y, l = Math.hypot(dx, dy) || 1; walkTo(s, { x: a.x + dx / l * 25, y: a.y + dy / l * 25, z: a.z }); } } } catch (e) {}
          var ped = p; setTimeout(function () { try { ped.mission = s.pedWasMission; } catch (e) {} }, 20000);
        }
        function removePed(s) { try { var P = R2().peds; if (P && s.ped) P.removeScripted(s.ped); } catch (e) { log('cop remove', e); } s.ped = null; }
        async function spawnBack(s, near) {
          var P = R2().peds; if (!P || !near) return null;
          try {
            var m = s.model; if (typeof m === 'number' && P.scriptPedModel) m = await P.scriptPedModel(m);
            var ped = await P.spawnScripted(m || 'MALE01', { x: near.x, y: near.z + 0.5, z: -near.y }, 0, true);
            if (ped) { s.ped = ped; s.pedWasMission = false; hold(s, 600); } return ped;
          } catch (e) { log('cop spawn', e); return null; }
        }

        // ---------------- traffic stops ----------------
        function drivers() { var T = R2().traffic; return T && Array.isArray(T.drivers) ? T.drivers : []; }
        function stopTarget() {
          var me = pos(), mv = veh(), mine = rawCar(mv), best = null, bd = 32, vel = null;
          try { var b = bodyOf(mv); if (b && b.linvel) { var l = b.linvel(); if (Math.hypot(l.x, l.z) > 2) vel = { x: l.x, y: -l.z }; } } catch (e) {}
          drivers().forEach(function (d) {
            var c = d.car; if (!c || d.gone || d.dead || c === mine || c.disposed || c.wrecked || d.__rrStop) return;
            var p = carPos(c), dist = d2(p, me); if (dist > bd) return;
            if (vel && ((p.x - me.x) * vel.x + (p.y - me.y) * vel.y) < 0) return;
            best = d; bd = dist;
          });
          return best;
        }
        C.pullOver = function () {
          if (!onDuty()) return toast('Clock in as police or sheriff first (phone, Jobs).', 'Police');
          var v = veh(); if (!v) return toast('Get in your patrol car to make a traffic stop.', 'Police');
          if (stops.some(function (s) { return s.active; })) return toast('Finish your current stop first (release or arrest the driver).', 'Police');
          var d = stopTarget(); if (!d) return toast('No traffic car close enough in front of you.', 'Police');
          var T = R2().traffic, model = 'MALE01'; try { var o = T.driverOf(d.car); if (o && o.model != null) model = o.model; } catch (e) {}
          var st = { d: d, car: d.car, cruise: d.cruiseSpeed, active: true, out: false, t: now() };
          d.__rrStop = true; stops.push(st);
          var s = makeSubject('driver', null, st); s.model = model; st.s = s;
          st.veh = vehicleRec(d.car, s.rec, s.h.stolen); s.stop = st; s.call.summary = 'Vehicle ' + st.veh.plate + ' (' + st.veh.model + ')'; s.call.vehicle = st.veh.plate; commit();
          setSubj(s); tag(); if (chance(flightRisk(s) * 0.6)) st.fleeAt = now() + 2500 + Math.random() * 7000;
          toast('Traffic stop: ' + st.veh.model + ', plate ' + st.veh.plate + '. The driver is pulling over. Walk up and press E.', 'Police');
        };
        function tickStops() {
          stops.forEach(function (st) {
            if (!st.active || st.out) return;
            if (st.fled) {
              if (now() > st.giveUp) { st.fled = false; try { st.d.__rrStop = true; st.d.fleeScene = false; } catch (e) {} if (st.s && st.s.state === 'fled') { st.s.state = 'contacted'; st.s.call.status = 'On Scene'; tag(); } say('The fleeing driver gives up and stops. Approach with care.'); }
              return;
            }
            if (st.fleeAt && now() > st.fleeAt && st.s && !st.s.engaged) { st.fleeAt = 0; bolt(st.s, 'stop'); return; }
            try { st.d.cruiseSpeed = 0; } catch (e) {}
          });
          stops = stops.filter(function (st) { return st.active || now() - st.t < 2000; });
        }
        function endStop(st, driveAway) {
          if (!st) return; st.active = false;
          try { if (!st.out) { st.d.cruiseSpeed = st.cruise || 10; st.d.__rrStop = false; } } catch (e) {}
          if (driveAway === false && !st.out) { try { R2().traffic.removeScriptDriver(st.car); } catch (e) {} }
        }
        async function stepOut(s) {
          var st = s.stop; if (!st || st.out) return true;
          var T = R2().traffic; if (!T || !R2().peds) { toast('Stepping out needs the v5.7 installer (engine bridge).', 'Police'); return false; }
          var p = carPos(st.car), me = pos(); if (!p) return false;
          var dx = me.x - p.x, dy = me.y - p.y, l = Math.hypot(dx, dy) || 1, at = { x: p.x + dx / l * 2.2, y: p.y + dy / l * 2.2, z: p.z };
          try { T.removeScriptDriver(st.car); st.car.parkingBrake = true; } catch (e) { log('cop out', e); }
          st.out = true;
          var ped = await spawnBack(s, at);
          if (!ped) { toast('The driver could not be placed outside the car here.', 'Police'); return false; }
          s.log.push(stamp() + ' stepped out'); toast(s.rec.name + ' steps out of the vehicle.', 'Police'); return true;
        }

        // ---------------- dialogue (data, not code) ----------------
        // ---------------- v5.8 personalities: everyone gets a type, a mood and a nerve level ----------------
        var PTYPES = {
          worker: { w: 5, jobs: ['I work construction.', 'I work at the docks.', 'I work in a warehouse in Ocean Docks.', 'I work at a body shop.', 'I work at the rail yard.'], moods: ['calm', 'calm', 'annoyed', 'chatty'] },
          office: { w: 4, jobs: ['I work at an insurance office downtown.', 'I\'m a teller at a bank in Rodeo.', 'I work at a call center.', 'I\'m an accountant.'], moods: ['calm', 'calm', 'nervous', 'annoyed'] },
          student: { w: 3, jobs: ['I\'m a student.', 'I work part-time at Burger Shot.', 'I work at the campus library.'], moods: ['chatty', 'nervous', 'calm'] },
          retiree: { w: 3, jobs: ['I\'m retired.', 'I used to drive trucks. Retired now.'], moods: ['calm', 'chatty', 'annoyed'] },
          tourist: { w: 2, jobs: ['I\'m on vacation.', 'I\'m just visiting from Liberty City.'], moods: ['chatty', 'nervous', 'calm'] },
          gang: { w: 2, jobs: ['A little bit of everything.', 'I don\'t really work.', 'I handle business.'], moods: ['hostile', 'annoyed', 'calm'] },
          stoner: { w: 2, jobs: ['I work at the skate shop.', 'Nothing right now, man.', 'Odd jobs, man.'], moods: ['chatty', 'calm'] },
          rich: { w: 2, jobs: ['I\'m in real estate.', 'I own a couple of restaurants.', 'Investments.'], moods: ['annoyed', 'calm'] },
          nurse: { w: 2, jobs: ['I\'m a nurse at County General, night shift.', 'I\'m a nurse at a clinic in Jefferson.'], moods: ['calm', 'annoyed'] },
          trucker: { w: 2, jobs: ['I drive trucks, long haul.', 'I do deliveries for a beverage company.'], moods: ['calm', 'chatty', 'annoyed'] },
          drifter: { w: 1, jobs: ['Nothing. I\'m between places.', 'Whatever pays.'], moods: ['nervous', 'annoyed', 'chatty'] },
          musician: { w: 1, jobs: ['I play bass in a band.', 'I DJ at a club downtown.'], moods: ['chatty', 'calm'] }
        };
        var AREAS = ['Ganton', 'Idlewood', 'East Los Santos', 'Jefferson', 'Vinewood', 'Santa Maria Beach', 'Willowfield', 'Downtown', 'El Corona', 'Market', 'Verona Beach', 'Glen Park'];
        function ptype(kind) {
          var tot = 0, k; for (k in PTYPES) tot += PTYPES[k].w; var r = Math.random() * tot;
          for (k in PTYPES) { r -= PTYPES[k].w; if (r <= 0) return k; } return 'worker';
        }
        function hidden(kind) {
          var t = ptype(kind), T = PTYPES[t];
          var h = { type: t, job: pick(T.jobs), area: pick(AREAS), drunk: chance(kind === 'driver' ? 0.08 : (t === 'stoner' ? 0.25 : 0.12)), high: t === 'stoner' ? chance(0.6) : chance(0.05),
            contraP: chance(t === 'gang' ? 0.35 : t === 'stoner' ? 0.3 : 0.12) ? pick(CONTRA.person) : null, contraC: kind === 'driver' && chance(t === 'gang' ? 0.35 : 0.14) ? pick(CONTRA.car) : null,
            stolen: kind === 'driver' && chance(t === 'gang' || t === 'drifter' ? 0.12 : 0.04), mood: pick(T.moods), consent: t === 'rich' || t === 'gang' ? 0.3 : 0.6, talked: {} };
          if (h.contraP || h.contraC) { h.consent = 0.25; if (h.mood === 'calm') h.mood = 'nervous'; }
          h.nerve = Math.min(1, (h.mood === 'nervous' ? 0.55 : 0.15) + (h.contraP || h.contraC ? 0.3 : 0) + (h.stolen ? 0.35 : 0) + Math.random() * 0.2);
          return h;
        }
        // chance they run: what they stand to lose times how nervous they are
        function flightRisk(s) { var h = s.h, st = (s.rec && s.rec.warrant ? 0.5 : 0) + (h.stolen ? 0.6 : 0) + (h.contraP || h.contraC ? 0.3 : 0); if (h.type === 'gang') st += 0.15; return Math.min(0.8, 0.02 + st * (0.35 + h.nerve * 0.55)); }
        var CUES = ['*glances at the road*', '*hands shaking a little*', '*won\'t make eye contact*', '*talks fast*', '*keeps touching their pocket*', '*looks around*'];
        // a = answers by key. Keys tried in order: drunk/high/contra/stolen/warrant, the person's type, their mood, then calm.
        var DLG8 = {
          officer: [
            { id: 'name', q: 'What\'s your name?', fn: function (s) { if (s.rec.warrant && s.h.nerve > 0.5 && !s.h.fake && chance(0.6)) { s.h.fake = pick(FIRST) + ' ' + pick(LAST); } return s.h.fake ? 'It\'s ' + s.h.fake + '.' : (s.h.mood === 'hostile' ? 'Why do you need my name?' : 'It\'s ' + s.rec.name + '.'); } },
            { id: 'dob', q: 'What\'s your date of birth?', fn: function (s) { if (s.h.fake) return pick(['Uh... March... third. Eighty-nine.', 'Why, you want to send me a card?']); return s.h.mood === 'hostile' ? 'Look it up.' : s.rec.dob + '.'; } },
            { id: 'live', q: 'Where do you live?', a: { calm: ['Over in {area}. {street}.', '{area}, been there a few years.'], nervous: ['{area}... yeah, {area}.'], annoyed: ['{area}. Why?'], hostile: ['Around.'], chatty: ['{area}! Right off {street}, the blue house.'], tourist: ['Hotel in Rodeo, just for the week.'], drifter: ['Wherever I can. Shelter in {area} sometimes.'] } },
            { id: 'work', q: 'What do you do for work?', a: { calm: ['{job}'], nervous: ['Uh... {job}'], annoyed: ['{job} Is that a crime now?'], hostile: ['That\'s my business.'], chatty: ['{job} Long hours, but it pays.'] } },
            { id: 'why', q: 'Do you know why I stopped you?', only: 'driver', a: { calm: ['No, officer. Was I speeding?', 'I think I rolled that stop sign, sorry.'], nervous: ['N-no, I don\'t... did I do something?', 'Is there a problem, officer?'], annoyed: ['You tell me. I was doing nothing wrong.'], hostile: ['Because you guys got nothing better to do.'], chatty: ['Oh man, was it the light? It was yellow, I swear.'], tourist: ['Sorry, I don\'t know the roads here.'], retiree: ['Was I going too slow again? My grandson says I do that.'] } },
            { id: 'speed', q: 'How fast were you going?', only: 'driver', a: { calm: ['Around the limit, I think.', 'Maybe a little over. Forty?'], nervous: ['I wasn\'t watching, sorry.'], annoyed: ['Same as everybody else.'], hostile: ['Fast enough for you to notice, I guess.'], chatty: ['Honestly? Probably too fast. Running late.'], rich: ['This car doesn\'t really do slow.'] } },
            { id: 'phone', q: 'Were you on your phone while driving?', only: 'driver', a: { calm: ['No, it\'s in my bag.'], nervous: ['No! I mean, I was checking directions.'], annoyed: ['No.'], chatty: ['Just the GPS, I swear.'], student: ['Only for a second, it was my mom.'] } },
            { id: 'where', q: 'Where are you headed?', a: { calm: ['Home, just off work.', 'Going to see my sister across town.'], nervous: ['Uh... just around. Nowhere really.', 'A friend\'s place. Why?'], annoyed: ['Does it matter?'], hostile: ['Away from you, hopefully.'], chatty: ['Burger Shot, then the beach. Long day.'], nurse: ['Work, my shift starts in twenty minutes.'], trucker: ['Picking up a load in Blueberry.'], musician: ['Got a gig in Downtown tonight.'] } },
            { id: 'from', q: 'Where are you coming from?', a: { calm: ['Work.', 'The store.'], nervous: ['A friend\'s house.', 'Nowhere special.'], annoyed: ['Why does everyone ask that?'], hostile: ['Your mom\'s place.'], chatty: ['The gym, leg day, can you tell?'], gang: ['Grove Street. Visiting family.'], stoner: ['The beach, watching the sunset, man.'] } },
            { id: 'drink', q: 'Have you had anything to drink tonight?', a: { drunk: ['Just... just a couple. I\'m fine, really.', 'Two beers. Maybe three.'], calm: ['No, sir. Nothing.'], nervous: ['No! No. Nothing.'], annoyed: ['No. Are we done?'], hostile: ['None of your business.'], chatty: ['Just a soda, honest.'] } },
            { id: 'drugs', q: 'When did you last use any drugs?', a: { high: ['Drugs? No... what? No.', 'Like... earlier. A little. Is that bad?'], calm: ['I don\'t do drugs.'], nervous: ['Never. I don\'t.'], annoyed: ['I don\'t do that stuff.'], hostile: ['Ask your informant.'], chatty: ['Me? Coffee is my drug, ha.'] } },
            { id: 'illegal', q: 'Is there anything illegal on you or in the vehicle?', a: { contra: ['No... nothing.', 'Why would there be?', 'Not that I know of.'], calm: ['No, officer. You can look if you want.'], nervous: ['No. Nothing at all.'], annoyed: ['No, and you don\'t need to look.'], hostile: ['Get a warrant.'], chatty: ['Just old fries in the back, ha.'] } },
            { id: 'weapons', q: 'Any weapons on you I should know about?', a: { contra: ['No. Nothing like that.', '...no.'], calm: ['No, nothing.'], nervous: ['No! No weapons.'], annoyed: ['No.'], hostile: ['Wouldn\'t you like to know.'], chatty: ['Just my car keys, they\'re pretty sharp.'], gang: ['I\'m clean.'] } },
            { id: 'whose', q: 'Whose vehicle is this?', only: 'driver', a: { stolen: ['It\'s... my cousin\'s. He lent it to me.', 'A friend\'s. I don\'t remember his last name.'], calm: ['It\'s mine. Registration\'s in the glovebox.'], nervous: ['Mine. It\'s mine.'], annoyed: ['Mine. Obviously.'], hostile: ['Mine. Run it.'], chatty: ['Mine, paid it off last month.'], student: ['My dad\'s.'], tourist: ['It\'s a rental.'] } },
            { id: 'insurance', q: 'Do you have insurance on the car?', only: 'driver', a: { calm: ['Yes, the card should be in the glovebox.'], nervous: ['I think so? It should be.'], annoyed: ['Yes.'], chatty: ['Yep, cost me an arm and a leg too.'], drifter: ['...it might have lapsed.'] } },
            { id: 'arrested', q: 'Have you ever been arrested?', a: { warrant: ['Not... recently.', 'Once, a long time ago. It was a mistake.'], calm: ['No, never.'], nervous: ['No. Why, does it say I was?'], annoyed: ['No.'], hostile: ['A couple times. Didn\'t stick.'], chatty: ['Only for being too handsome, ha.'], gang: ['You already know the answer.'] } },
            { id: 'probation', q: 'Are you on probation or parole?', a: { warrant: ['No. I mean, it ended.', 'I don\'t think so.'], calm: ['No.'], nervous: ['No, sir.'], annoyed: ['No.'], hostile: ['Are you?'], gang: ['Not anymore.'] } },
            { id: 'nervous', q: 'You seem nervous. Everything okay?', a: { contra: ['I just get nervous around cops, that\'s all.', 'I\'m fine. I just want to get home.'], calm: ['I\'m fine, just tired.'], nervous: ['Cops make me nervous. Sorry.'], annoyed: ['I\'m not nervous, I\'m irritated.'], hostile: ['I\'m not nervous of you.'], chatty: ['Is it that obvious? First time getting pulled over!'], student: ['My parents are going to kill me.'] } },
            { id: 'cash', q: 'Carrying a lot of cash?', a: { calm: ['Maybe forty bucks.'], nervous: ['Not much. Why?'], annoyed: ['That\'s not your business.'], rich: ['Define "a lot".'], gang: ['I got what I got.'], chatty: ['I wish!'] } },
            { id: 'medical', q: 'Any medical conditions I should know about?', a: { calm: ['No, I\'m healthy.'], nervous: ['Asthma, but I have my inhaler.'], annoyed: ['No.'], chatty: ['Bad knee from high school football.'], retiree: ['Blood pressure, I take pills for it.'] } },
            { id: 'saw', q: 'Did you see anything happen around here?', a: { calm: ['No, sorry. It\'s been quiet.', 'There was some shouting down the block earlier.'], nervous: ['I didn\'t see anything.'], annoyed: ['I mind my own business.'], hostile: ['I don\'t talk to cops.'], chatty: ['Someone was speeding down the hill like crazy about ten minutes ago, black car.'], retiree: ['Kids racing again on {street}. Every night.'] } },
            { id: 'help', q: 'Do you need any help?', a: { calm: ['No, I\'m okay. Thanks.'], nervous: ['No, no, I\'m good.'], annoyed: ['I need you to let me go.'], hostile: ['Yeah, leave me alone.'], chatty: ['Do you know a good mechanic? Ha, no, I\'m fine.'], tourist: ['Actually, how do I get to the beach from here?'] } }
          ],
          civilian: [
            { id: 'hi', q: 'How\'s it going?', a: { calm: ['Not bad. You?', 'Can\'t complain.'], nervous: ['Uh, fine.'], annoyed: ['I\'m busy.'], hostile: ['Do I know you?'], chatty: ['Great day! Sun\'s out, nobody\'s shooting.'], stoner: ['Duuude. Amazing. The clouds today, man.'] } },
            { id: 'live', q: 'Do you live around here?', a: { calm: ['Yeah, over in {area}.'], nervous: ['Kind of.'], annoyed: ['Why?'], hostile: ['Who\'s asking?'], chatty: ['Born and raised in {area}!'], tourist: ['No, I\'m just visiting. It\'s beautiful here.'] } },
            { id: 'job', q: 'What do you do?', a: { calm: ['{job}'], nervous: ['Oh... {job}'], annoyed: ['{job} Happy?'], hostile: ['None of your business.'], chatty: ['{job} Pays the bills, mostly!'] } },
            { id: 'dir', q: 'Where\'s the nearest place to eat?', a: { calm: ['There\'s a Burger Shot a few blocks over.', 'Cluckin\' Bell, down the road.'], nervous: ['I don\'t know, sorry.'], annoyed: ['Look it up.'], chatty: ['Well Stacked Pizza in Idlewood, best slice in town.'], stoner: ['Cluckin\' Bell. Get the big bucket. Trust me.'], rich: ['There\'s a lovely place in Rodeo. A bit pricey.'] } },
            { id: 'news', q: 'Anything going on around here?', a: { calm: ['Same as always.'], nervous: ['I don\'t want trouble.'], annoyed: ['Nothing that\'s your business.'], chatty: ['Heard the cops have been pulling a lot of people over lately.'], retiree: ['They\'re finally fixing the road on {street}. Took them ten years.'] } },
            { id: 'safe', q: 'Is this neighborhood safe?', a: { calm: ['Mostly. Don\'t walk around late.'], nervous: ['Not really, to be honest.'], annoyed: ['Safe enough.'], hostile: ['Depends who you are.'], chatty: ['Daytime, sure. Night time, stay in your car.'], gang: ['For us it is.'] } },
            { id: 'gangs', q: 'Know anything about the gangs around here?', a: { calm: ['I stay away from all that.'], nervous: ['I don\'t know anything about that.'], annoyed: ['I don\'t talk about that.'], hostile: ['You a cop or something?'], gang: ['You should go. Now.'], chatty: ['Green on Grove, purple in Idlewood, yellow up north. Don\'t wear the wrong colors.'] } },
            { id: 'work', q: 'Know anywhere that\'s hiring?', a: { calm: ['Burger Shot is always hiring.', 'The docks need workers.'], nervous: ['No idea.'], annoyed: ['Not for you.'], chatty: ['Binco in Ganton needs a clerk. My cousin works there.'], worker: ['The construction site in Downtown needs people. Bring boots.'] } },
            { id: 'car', q: 'Where can I get my car fixed?', a: { calm: ['Pay \'n\' Spray does quick jobs.', 'Transfender, if you want it looking nice.'], annoyed: ['A garage.'], chatty: ['Loco Low Co. for lowriders, Transfender for everything else.'], worker: ['My buddy\'s shop in Willowfield. Ask for Ray.'] } },
            { id: 'fun', q: 'What do people do for fun here?', a: { calm: ['Beach, bars, the usual.'], nervous: ['I just stay home mostly.'], annoyed: ['Mind their own business.'], chatty: ['Santa Maria Beach on the weekend, the pier at night!'], stoner: ['Chill, man. Just chill.'], musician: ['Come see a show! Every Friday at the club downtown.'], rich: ['Golf, mostly. The country club.'] } },
            { id: 'music', q: 'What are you listening to these days?', a: { calm: ['Whatever\'s on the radio.'], annoyed: ['Silence, ideally.'], chatty: ['Radio Los Santos all day!'], musician: ['My own mixtape, want a copy?'], retiree: ['Classic rock. K-DST. Real music.'], student: ['Mostly stuff you\'ve never heard of.'] } },
            { id: 'cops', q: 'What do you think of the police?', a: { calm: ['They do a hard job.'], nervous: ['I, uh, have no opinion.'], annoyed: ['They pull me over too much.'], hostile: ['Not much.'], gang: ['Nothing good.'], chatty: ['My uncle was a cop! Good guy.'], retiree: ['We need more of them on {street}.'] } },
            { id: 'beach', q: 'How do I get to the beach?', a: { calm: ['Head south and west, you can\'t miss it.'], annoyed: ['Follow the seagulls.'], chatty: ['Santa Maria! Go south past Verona, park by the pier.'], tourist: ['I was going to ask you the same thing!'] } },
            { id: 'clothes', q: 'Know a good place to get clothes?', a: { calm: ['Binco is cheap. Victim if you have money.'], annoyed: ['A store.'], chatty: ['Didier Sachs in Rodeo if you\'re feeling rich!'], rich: ['Didier Sachs. Anything else is a waste.'], gang: ['ProLaps. Get the right colors.'] } },
            { id: 'change', q: 'Can you spare some change?', a: { calm: ['Sorry, I don\'t carry cash.'], nervous: ['No, sorry.'], annoyed: ['No.'], hostile: ['Get a job.'], chatty: ['Here, take a couple bucks. Good luck.'], drifter: ['I was about to ask you.'], rich: ['I only have hundreds, sorry.'] } },
            { id: 'weird', q: 'Seen anything weird lately?', a: { calm: ['Not really.'], nervous: ['No! Why? What did you hear?'], annoyed: ['You, right now.'], chatty: ['A guy jumped a bike off the pier yesterday. Didn\'t land it.'], stoner: ['Lights over the desert, man. They\'re out there.'], retiree: ['Kids these days. That\'s the weird thing.'] } },
            { id: 'joke', q: 'Tell me something funny.', a: { calm: ['I\'m not really a funny person.'], annoyed: ['No.'], chatty: ['Why don\'t cops play cards in the jungle? Too many cheetahs.'], stoner: ['Ha. Ha ha. I forgot it. That\'s the joke.'], student: ['My student loans.'] } },
            { id: 'bye', q: 'Take care.', a: { calm: ['You too.'], nervous: ['Yeah, bye.'], annoyed: ['Finally.'], hostile: ['Whatever.'], chatty: ['You too! Stay safe out there!'] } }
          ]
        };
        function fill(s, t) { var h = s.h || {}, r = s.rec || {}; return String(t).replace(/\{(\w+)\}/g, function (m, k) { return k === 'area' ? (h.area || 'Ganton') : k === 'job' ? (h.job || 'around') : k === 'street' ? (r.address ? String(r.address).replace(/^\d+\s+/, '') : 'Grove Street') : k === 'first' ? String(r.name || '').split(' ')[0] : k === 'name' ? (r.name || '') : k === 'age' ? (r.age || '') : m; }); }
        function answer(s, item) {
          var h = s.h, used = h.talked[item.id] || 0; h.talked[item.id] = used + 1;
          if (used >= 2) return pick(['I already told you.', 'Like I said.', 'Same answer as before.', 'Are you going to keep asking me that?']);
          var line;
          if (item.fn) line = item.fn(s);
          else {
            var a = item.a, keys = [];
            if (h.drunk && (item.id === 'drink')) keys.push('drunk');
            if (h.high && item.id === 'drugs') keys.push('high');
            if ((h.contraP || h.contraC) && /illegal|weapons|nervous/.test(item.id)) keys.push('contra');
            if (h.stolen && item.id === 'whose') keys.push('stolen');
            if (s.rec && s.rec.warrant && /arrested|probation/.test(item.id)) keys.push('warrant');
            if (h.type) keys.push(h.type); keys.push(h.mood); if (h.mood === 'hostile') keys.push('annoyed'); keys.push('calm');
            var arr = null; for (var i = 0; i < keys.length && !arr; i++) if (a[keys[i]] && a[keys[i]].length) arr = a[keys[i]];
            line = arr ? arr[used % arr.length] : '...';
          }
          line = fill(s, line);
          if (h.drunk && chance(0.4)) line = line.replace(/s/g, 'sh').replace(/\.$/, '...');
          if (h.nerve > 0.6 && s.kind !== 'civ' && chance(0.45)) line = pick(CUES) + ' ' + line;
          return line;
        }
        var DLG = DLG8;
        function dialogue(s, title, list, done) {
          closeDlg(); dlgBox = el('div'); dlgBox.id = 'rr7-dlg'; document.body.appendChild(dlgBox);
          var line = s.h.drunk && s.kind !== 'civ' ? 'They look at you. You smell alcohol.' : (s.h.nerve > 0.6 && s.kind !== 'civ' ? 'They are sweating and keep looking around.' : s.h.mood === 'nervous' ? 'They seem nervous.' : s.h.mood === 'hostile' ? 'They glare at you.' : 'They wait for you to speak.');
          function draw() {
            var opts = list.filter(function (x) { return !x.only || x.only === s.kind; });
            dlgBox.innerHTML = '<div class="nm">' + esc(s.id || s.kind === 'civ' ? s.rec.name : 'Unknown ' + (s.kind === 'driver' ? 'driver' : 'person')) + '<small>' + esc(title) + '</small></div><div class="ln">' + esc(line) + '</div><div class="ch">' +
              opts.map(function (x, i) { return '<button data-i="' + i + '">' + esc(x.q) + '</button>'; }).join('') + '<button data-i="x" class="end">End conversation</button></div>';
            dlgBox.querySelectorAll('button').forEach(function (b) { b.onclick = function () { if (b.dataset.i === 'x') { closeDlg(); if (done) done(); return; } var it = opts[+b.dataset.i]; line = answer(s, it); if (s.kind !== 'civ' && /illegal|weapons|arrested|whose/.test(it.id) && (s.h.talked[it.id] || 0) < 2) maybeBolt(s, 0.35, 'questioning'); s.log.push(stamp() + ' Q: ' + it.q + ' A: ' + line); draw(); }; });
          }
          draw();
          dlgO = { name: 'dialogue', close: function () { closeDlg(); } }; openUI(dlgO);
        }
        function closeDlg() { if (!dlgBox) return; var o = dlgO; dlgO = null; dlgBox.remove(); dlgBox = null; if (o) closeUI(o); }

        // ---------------- interaction menu ----------------
        function inVeh(s) { return s.kind === 'driver' && s.stop && !s.stop.out; }
        function nearStation() { var me = pos(); for (var i = 0; i < STATIONS.length; i++) if (me && Math.hypot(me.x - STATIONS[i][1], me.y - STATIONS[i][2]) < 60) return STATIONS[i]; return null; }
        function copCarNear(r) {
          var c = lastCop, me = pos(), p = c && carPos(c); if (p && d2(p, me) < (r || 8)) return c;
          var best = null, bd = r || 8; Inv.allCars().forEach(function (x) { if (!isCop(x) && !isCop(rawCar(x))) return; var q = carPos(x); if (q && d2(q, me) < bd) { bd = d2(q, me); best = x; } });
          if (best) { lastCop = rawCar(best); lastCopW = best; return lastCop; } return null;
        }
        // v5.9: a readable place for reports (nearest station area plus map coordinates)
        function placeName(p) { if (!p) return ''; var b = null, bd = 1e9; STATIONS.forEach(function (s) { var dd = Math.hypot(p.x - s[1], p.y - s[2]); if (dd < bd) { bd = dd; b = s; } }); var area = b ? b[0].replace(/^(LSPD|SFPD|LVPD) /, '').replace(/ Sheriff.*$/, '').replace(/^.*, /, '') : ''; return (bd < 400 ? 'near ' + area : bd < 1500 ? Math.round(bd / 100) / 10 + ' km from ' + area : 'San Andreas') + ' (' + Math.round(p.x) + ', ' + Math.round(p.y) + ')'; }
        function actions(s) {
          var A = [], st = s.state, inv = inVeh(s), cuffed = st === 'restrained' || st === 'invehicle' || st === 'processed';
          function add(g, l, fn, why) { A.push({ g: g, l: l, fn: fn, why: why }); }
          if (st === 'invehicle') {
            add('Custody', 'Take out of the car', function () { takeOut(s); });
            add('Custody', 'Book into jail (take them out first)', function () { takeOut(s); }, nearStation() ? null : 'Drive to a police or sheriff station first');
            add('Custody', 'Release from custody', function () { if (confirm('Release ' + s.rec.name + ' and close this contact?')) freeFromCar(s); });
            add('', 'Exit menu', closeMenu); return A;
          }
          add('Contact', inv ? 'Request licence and registration' : 'Request ID', function () { reqId(s); });
          add('Contact', 'Ask a question', function () { closeMenu(); dialogue(s, s.kind === 'driver' ? 'Traffic stop' : 'Contact', DLG.officer, function () { menu(s); }); });
          if (s.kind === 'driver') add('Observation', 'Run the plate (MDT)', function () { closeMenu(); C.openCad('vehicles', s.stop.veh.plate); });
          add('Observation', 'Observe', function () { observe(s); });
          if (inv) {
            add('Interaction', 'Ask the driver to step out', async function () { closeMenu(); if (await stepOut(s)) { menu(s); maybeBolt(s, 0.7, 'ordered out'); } });
            add('Custody', 'Search the vehicle', function () { search(s, 'c'); }, s.searched.c ? 'Already searched' : null);
            add('Citation', 'Write a citation', function () { citation(s); });
            add('Interaction', 'Release: drive away', function () { release(s, true); });
            add('', 'Exit menu', closeMenu); return A;
          }
          if (!cuffed) add('Interaction', s.follow ? 'Stay here' : 'Follow me', function () { if (s.follow) { s.follow = false; setState(s, 'waiting'); hold(s, 600); } else { s.follow = true; setState(s, 'following'); } menu(s); });
          add('Interaction', 'Face me please', function () { hold(s, 600); toast(s.rec.name + ' turns to face you.', 'Police'); });
          add('Custody', 'Search the person', function () { search(s, 'p'); }, s.searched.p ? 'Already searched' : null);
          if (s.kind === 'driver') add('Custody', 'Search the vehicle', function () { search(s, 'c'); }, s.searched.c ? 'Already searched' : null);
          if (st !== 'detained' && !cuffed) add('Custody', 'Detain (temporary)', function () { if (setState(s, 'detained')) { s.follow = false; hold(s, 900); toast(s.rec.name + ' is detained. Tell them why.', 'Police'); } menu(s); });
          if (!cuffed) add('Custody', 'Cuff', function () { if (setState(s, 'restrained')) { s.cuffed = true; s.follow = false; hold(s, 900); try { s.ped.arrested = true; } catch (e) {} toast(s.rec.name + ' is in handcuffs.', 'Police'); } menu(s); });
          if (cuffed) {
            if (st !== 'processed') add('Custody', 'Uncuff', function () { s.cuffed = false; try { s.ped.arrested = false; } catch (e) {} setState(s, 'detained'); menu(s); });
            add('Custody', s.follow ? 'Let go of wrists' : 'Grab wrists and escort', function () { s.follow = !s.follow; toast(s.follow ? 'Escorting ' + s.rec.name + '. Walk to your patrol car.' : 'You let go.', 'Police'); menu(s); });
            if (st !== 'processed') add('Custody', 'Place in the patrol car', function () { place(s); }, copCarNear(9) ? null : (lastCop ? 'Bring them next to your patrol car' : 'You need a patrol car (drive one first)'));
            if (st !== 'processed') add('Custody', 'Book at the station desk', function () { booking(s); }, Jail.deskNear(4) ? null : (nearStation() ? 'Escort them to the booking desk (blue ring)' : 'Take them to a police or sheriff station'));
            else add('Custody', 'Booked: walk them into an open cell', function () { closeMenu(); say('Escort ' + s.rec.name + ' to a cell. Open the door (E at the door), then E to walk them in.'); });
          }
          add('Citation', 'Write a citation', function () { citation(s); }, cuffed ? 'Uncuff first, or book them' : null);
          if (!cuffed) {
            if (s.kind === 'driver') add('Interaction', 'Release: drive away', function () { release(s, true); });
            add('Interaction', 'Release: walk away', function () { release(s, false); });
          }
          add('', 'Exit menu', closeMenu);
          return A;
        }
        function menu(s) {
          if (!s || s.state === 'booked' || s.state === 'released') return closeMenu();
          s.engaged = true;
          if (!menuBox) { menuBox = el('div'); menuBox.id = 'rr7-menu'; document.body.appendChild(menuBox); menuO = { name: 'copmenu', close: closeMenu }; openUI(menuO); } var o = menuO;
          var A = actions(s), g = '';
          menuBox.innerHTML = '<div class="hd">' + esc(s.id ? s.rec.name : (s.kind === 'driver' ? 'Driver' : 'Person')) + '<small>' + esc(s.state + (s.kind === 'driver' && s.stop ? ' · ' + s.stop.veh.plate : '')) + '</small></div>' +
            A.map(function (a, i) { var h = a.g && a.g !== g ? '<div class="gp">' + esc(a.g) + '</div>' : ''; g = a.g; return h + '<button data-i="' + i + '"' + (a.why ? ' disabled title="' + esc(a.why) + '"' : '') + '>' + esc(a.l) + (a.why ? '<small>' + esc(a.why) + '</small>' : '') + '</button>'; }).join('');
          menuBox.querySelectorAll('button').forEach(function (b) { b.onclick = function () { var a = A[+b.dataset.i]; if (a && !a.why) a.fn(); }; });
          o.key = function (e) { if (/^Digit[1-9]$/.test(e.code)) { var bs = menuBox.querySelectorAll('button:not([disabled])'), b = bs[+e.code.slice(5) - 1]; if (b) b.click(); } };
        }
        function closeMenu() { if (!menuBox) return; var o = menuO; menuO = null; menuBox.remove(); menuBox = null; if (o) closeUI(o); }
        function say(t) { toast(t, 'Police'); }
        function reqId(s) {
          if (s.id) { say(s.rec.name + ', DOB ' + s.rec.dob + '. Licence: ' + s.rec.lic + '.'); return menu(s); }
          var refuse = s.h.mood === 'annoyed' && chance(0.3);
          if (refuse) { say('"I don\'t have to show you anything."'); s.refusedId = true; s.log.push(stamp() + ' refused ID'); return menu(s); }
          s.id = true; var r = s.rec, msg = r.name + ', DOB ' + r.dob + ', ' + r.address + '. Licence: ' + r.lic + '.'; if (s.h.fake) msg += ' This is not the name they told you (' + s.h.fake + ').'; if (r.warrant) maybeBolt(s, 0.8, 'ID check');
          if (s.kind === 'driver' && r.lic === 'None') msg = '"I don\'t have it on me." Name given: ' + r.name + ', DOB ' + r.dob + '.';
          say(msg); s.log.push(stamp() + ' ID ' + r.name); r.history.push(stamp() + ' contact by ' + cad().unit.callsign); s.call.people = (s.call.people || []).concat([r.id]); commit();
          if (r.warrant) setTimeout(function () { toast('MDT alert: ' + r.name + ' has an active warrant (' + r.warrant + ').', 'CAD'); }, 1200);
          if (s.kind === 'driver' && s.stop && (s.stop.veh.stolen)) setTimeout(function () { toast('MDT alert: plate ' + s.stop.veh.plate + ' is reported stolen.', 'CAD'); }, 2200);
          menu(s);
        }
        function observe(s) {
          var o = [];
          if (s.h.drunk) o.push('smell of alcohol, slurred speech');
          if (s.h.nerve > 0.6) o.push(pick(['sweating, breathing fast', 'hands shaking, keeps looking around', 'nervous, avoids eye contact', 'keeps glancing at an escape route'])); else if (s.h.mood === 'nervous') o.push('a little nervous');
          if (s.h.high) o.push('red, glassy eyes and a smell of cannabis');
          if (s.h.mood === 'hostile') o.push('hostile body language, fists clenched');
          if (s.kind === 'driver' && s.h.contraC && chance(0.5)) o.push('something under the passenger seat they keep glancing at');
          if (s.h.contraP && chance(0.35)) o.push('a bulge in a jacket pocket');
          if (!o.length) o.push('nothing unusual');
          s.pc = s.pc || (o.length && o[0] !== 'nothing unusual');
          say('You notice: ' + o.join('; ') + '.'); s.log.push(stamp() + ' observed: ' + o.join('; ')); menu(s);
        }
        function search(s, where) {
          var cuffed = s.state === 'restrained', auth = cuffed ? 'search incident to arrest' : (s.rec.warrant ? 'active warrant' : null);
          if (!auth && s.pc && (where === 'c' ? s.h.contraC : true)) auth = 'probable cause';
          if (!auth) {
            if (s.consentAsked && s.consentAsked[where] === false) return say('They already refused. You need probable cause or an arrest to search.');
            var yes = Math.random() < s.h.consent; s.consentAsked = s.consentAsked || {}; s.consentAsked[where] = yes;
            say(yes ? '"Go ahead, I\'ve got nothing to hide."' : '"No, I don\'t consent to any searches."'); if (!yes) return menu(s); auth = 'consent';
          }
          var found = where === 'p' ? s.h.contraP : s.h.contraC; s.searched[where] = true;
          var msg = 'Search of the ' + (where === 'p' ? 'person' : 'vehicle') + ' (' + auth + '): ' + (found ? 'found ' + found + '.' : 'nothing illegal found.');
          if (found) { s.found.push(found); s.pc = true; if (where === 'c' && s.stop && s.stop.car) { var vr = Inv.fill(s.stop.car, Inv.contraItems(found)); } }
          say(msg); s.log.push(stamp() + ' ' + msg); audit(s.rec.name + ': ' + msg); menu(s);
        }
        // v5.8: the suspect really sits in the back seat (engine seat bridge); taking them out puts them beside the car
        function seatRider(s, model) {
          var S = window.__RR_SEAT; if (model) s.riderModel = model;
          if (!S || !s.inCarW || s.rider) return !!s.rider;
          try { s.rider = S.add(s.inCarW, s.riderModel || s.model || 'MALE01') || null; } catch (e) { log('seat ' + (e && e.message)); s.rider = null; }
          return !!s.rider;
        }
        function unseat(s) { try { if (s.rider && window.__RR_SEAT) window.__RR_SEAT.remove(s.rider); } catch (e) {} s.rider = null; }
        async function takeOut(s) {
          var w = s.inCarW, p = (w && carPos(w)) || (s.inCar && carPos(s.inCar)), me = pos(); if (!me) return;
          if (p && d2(p, me) > 12) return say('Walk back to the patrol car they are in.');
          var at;
          if (p) { var dx = me.x - p.x, dy = me.y - p.y, l = Math.hypot(dx, dy) || 1, k = Math.max(2.3, Math.min(l, 3)); at = { x: p.x + dx / l * k, y: p.y + dy / l * k, z: Math.max(p.z, me.z - 0.5) }; }
          else at = { x: me.x + 1, y: me.y, z: me.z };
          unseat(s); closeMenu();
          var ped = await spawnBack(s, at); if (!ped) ped = await spawnBack(s, { x: me.x + 0.9, y: me.y + 0.9, z: me.z });
          if (!ped) { seatRider(s); s.outFails = (s.outFails || 0) + 1; say('Could not get them out here. Move to open ground and try again' + (s.outFails > 1 ? ', or choose Release from custody.' : '.')); return menu(s); }
          s.state = 'restrained'; s.cuffed = true; try { ped.arrested = true; } catch (e) {} s.log.push(stamp() + ' taken out of the patrol car'); tag(); s.call.status = 'On Scene'; commit(); menu(s);
        }
        function freeFromCar(s) {
          var w = s.inCarW || s.inCar, p = w && carPos(w), me = pos(); unseat(s); closeMenu(); s.state = 'released'; s.follow = false; s.cuffed = false; s.call.status = 'Resolved'; commit();
          var i = held.indexOf(s); if (i >= 0) held.splice(i, 1);
          var at = p ? { x: p.x + 2.4, y: p.y + 1, z: p.z } : (me ? { x: me.x + 1.5, y: me.y + 1, z: me.z } : null);
          if (at) spawnBack(s, at).then(function (ped) { if (ped) { try { ped.arrested = false; } catch (e) {} letGo(s, true); } });
          say(s.rec.name + ' was released and walks away.'); if (subj === s) subj = null; tag();
        }
        // v5.8: running from you
        function bolt(s, why) {
          if (!s || s.state === 'fled' || s.state === 'invehicle' || s.state === 'booked' || s.state === 'released' || s.cuffed) return;
          var me = pos();
          if (s.kind === 'driver' && s.stop && !s.stop.out) {
            var st = s.stop; st.fled = true; st.giveUp = now() + 30000 + Math.random() * 45000;
            try { st.d.__rrStop = false; st.d.cruiseSpeed = Math.max(26, (st.cruise || 10) * 2.4); st.d.fleeScene = true; st.d.avoidCars = true; } catch (e) {}
            closeMenu(); closeDlg(); s.state = 'fled'; s.call.status = 'Pursuit'; s.log.push(stamp() + ' fled in the vehicle'); audit(s.rec.name + ': fled the traffic stop'); commit(); tag();
            return say('The ' + (s.stop.veh ? s.stop.veh.model : 'car') + ' (' + (s.stop.veh ? s.stop.veh.plate : '') + ') is taking off! Pursue it.');
          }
          if (!s.ped || !alive(s) || !me) return;
          try { R2().peds.giveOrder(s.ped, { kind: 'smartFlee', from: { x: me.x, y: me.y }, safe: 90, seconds: 45 }); } catch (e) { log('flee ' + (e && e.message)); }
          closeMenu(); closeDlg(); s.follow = false; s.state = 'fled'; s.call.status = 'Foot pursuit'; s.log.push(stamp() + ' ran' + (why ? ' (' + why + ')' : '')); audit(s.rec.name + ': fled on foot'); commit(); tag();
          say((s.id ? s.rec.name : 'They') + ' ' + pick(['takes off running!', 'bolts!', 'shoves past you and runs!']) + ' Catch them (E) or use your taser (Y).');
        }
        function maybeBolt(s, factor, why) { if (chance(flightRisk(s) * (factor || 1))) setTimeout(function () { bolt(s, why); }, 1200 + Math.random() * 3500); }
        function tackle(s) {
          try { R2().peds.giveOrder(s.ped, { kind: 'fallAndGetUp', clip: 'ko_skid_front', lieMs: 5000 }); } catch (e) {}
          s.state = 'detained'; s.call.status = 'On Scene'; s.log.push(stamp() + ' tackled'); commit(); tag();
          say('You take ' + (s.id ? s.rec.name : 'them') + ' to the ground. Cuff them now.'); setTimeout(function () { hold(s, 900); }, 5200);
        }
        C.tased = function (p) {
          if (subj && subj.ped === p) { var s = subj; if (s.state !== 'restrained' && s.state !== 'invehicle') { s.state = 'detained'; s.follow = false; s.call.status = 'On Scene'; s.log.push(stamp() + ' tased'); audit(s.rec.name + ': taser deployed'); commit(); tag(); setTimeout(function () { hold(s, 900); }, 7200); say((s.id ? s.rec.name : 'The subject') + ' is down. Press E to cuff.'); } return; }
          if (!onDuty() || (subj && subj.state !== 'booked' && subj.state !== 'released' && subj.state !== 'gone')) return;
          var s2 = makeSubject('person', p); s2.model = pedModel(p); s2.state = 'detained'; s2.log.push(stamp() + ' tased'); setSubj(s2); tag(); setTimeout(function () { hold(s2, 900); }, 7200);
          say('Subject down. Walk up and press E to deal with them.');
        };
        function pedModel(p) { try { var P = R2().peds; return P && P.modelNameForRef ? P.modelNameForRef(p.modelRef != null ? p.modelRef : p.model) : (p.modelName || 'MALE01'); } catch (e) { return 'MALE01'; } }
        C.reset = function () { var s = subj; closeMenu(); closeDlg(); closeCad(); held.forEach(function (h) { unseat(h); h.state = 'released'; if (h.call) h.call.status = 'Resolved'; }); held = []; if (s) { unseat(s); if (s.stop) endStop(s.stop, true); if (s.ped) { try { s.ped.arrested = false; } catch (e) {} letGo(s, false); } s.state = 'released'; if (s.call) s.call.status = 'Resolved'; commit(); } subj = null; stops.forEach(function (st) { endStop(st, true); }); stops = []; tag(); return 'Police contact reset.'; };
        async function place(s) {
          if (!alive(s)) return say('They are not here anymore.');
          var c = copCarNear(9), pp = pedPos(s.ped); if (!c) return say('Bring them next to your patrol car.');
          if (d2(pp, pos()) > 5) return say('They need to be right next to you.');
          s.inCar = c; s.inCarW = lastCopW || c; s.follow = false;
          var mdl = s.model; try { var P0 = R2().peds; if (P0 && P0.scriptPedModel) mdl = (await P0.scriptPedModel(mdl)) || mdl; } catch (e) {}
          removePed(s); setState(s, 'invehicle'); seatRider(s, mdl);
          say(s.rec.name + ' is in the back seat. Drive to a station and book them, or take them out to release.');
          s.call.status = 'Transporting'; commit(); closeMenu();
        }
        function release(s, drive) {
          if (s.state === 'invehicle') return freeFromCar(s);
          closeMenu(); var st = s.stop;
          if (s.kind === 'driver' && st && !st.out) { endStop(st, true); say(s.rec.name + ' drives away.'); }
          else { if (st) endStop(st, false); letGo(s, true); say(s.rec.name + ' is free to go.' + (drive && st ? ' Their car stays parked where it is.' : '')); }
          s.state = 'released'; s.log.push(stamp() + ' released'); s.call.status = 'Resolved'; s.call.closed = now(); audit(s.rec.name + ': released'); commit();
          if (subj === s) subj = null; tag();
        }

        // ---------------- citations and booking (forms) ----------------
        function chargeForm(s, kind, done) {
          closeMenu(); var box = el('div'); box.id = 'rr7-form'; document.body.appendChild(box);
          var list = CODE.filter(function (c) { return kind === 'book' || c[2] !== 'felony'; }), sel = {};
          s.found.forEach(function (f) { if (ILLEGAL[f]) sel[ILLEGAL[f]] = true; }); if (s.rec.warrant && kind === 'book') sel.C15 = true; if (s.h.drunk && s.kind === 'driver' && kind === 'book') sel.C8 = true;
          function tot() { var f = 0, j = 0; list.forEach(function (c) { if (sel[c[0]]) { f += c[3]; j += c[4]; } }); return { f: f, j: j }; }
          function draw() {
            var t = tot();
            box.innerHTML = '<div class="hd">' + (kind === 'book' ? 'Booking: ' : 'Citation: ') + esc(s.rec.name) + '<button class="x">Cancel</button></div>' +
              '<div class="sub">' + esc(s.rec.dob + ' · ' + s.rec.address) + (s.found.length ? '<br>Evidence: ' + esc(s.found.join(', ')) : '') + '</div><div class="ls">' +
              list.map(function (c) { return '<label class="' + c[2] + '"><input type="checkbox" data-c="' + c[0] + '"' + (sel[c[0]] ? ' checked' : '') + '> <b>' + esc(c[1]) + '</b><span>' + esc(c[2]) + ' · ' + money(c[3]) + (c[4] ? ' · ' + c[4] + ' day' + (c[4] > 1 ? 's' : '') : '') + '</span></label>'; }).join('') +
              '</div><textarea placeholder="Narrative: what happened, what you saw, what they said">' + esc(box._n || '') + '</textarea><div class="ft"><span>Fine ' + money(t.f) + (kind === 'book' ? ' · Jail ' + t.j + ' day' + (t.j === 1 ? '' : 's') : '') + '</span><button class="go">' + (kind === 'book' ? 'Submit booking' : 'Issue citation') + '</button></div>';
            box.querySelectorAll('input').forEach(function (i) { i.onchange = function () { sel[i.dataset.c] = i.checked; box._n = box.querySelector('textarea').value; draw(); }; });
            box.querySelector('textarea').oninput = function (e) { box._n = e.target.value; };
            box.querySelector('.x').onclick = function () { fin(); if (s.state !== 'invehicle' || true) menu(s); };
            box.querySelector('.go').onclick = function () {
              var ch = list.filter(function (c) { return sel[c[0]]; }); if (!ch.length) return toast('Pick at least one charge.', 'CAD');
              if (!confirm((kind === 'book' ? 'Book ' : 'Cite ') + s.rec.name + ' for ' + ch.map(function (c) { return c[1]; }).join(', ') + '?')) return;
              var t2 = tot(); fin(); done(ch, t2, box._n || '');
            };
          }
          var o = { name: 'copform', close: function () { fin(); } }; openUI(o);
          function fin() { if (box.parentNode) box.remove(); closeUI(o); }
          draw();
        }
        function citation(s) {
          chargeForm(s, 'cite', function (ch, t, n) {
            var d = cad(), c = { id: nid('CIT-'), t: now(), person: s.rec.id, name: s.rec.name, plate: s.stop && s.stop.veh.plate, charges: ch.map(function (x) { return x[1]; }), fine: t.f, narrative: n, officer: d.unit.callsign, call: s.call.id };
            d.citations.push(c); s.rec.history.push(stamp() + ' cited: ' + c.charges.join(', ')); s.call.status = 'In Progress'; s.call.links = (s.call.links || []).concat([c.id]); commit(); audit('Citation ' + c.id + ' to ' + s.rec.name);
            var pay = 40 + 10 * ch.length; addMoney(pay); Work.earned = (Work.earned || 0) + pay;
            say('Citation ' + c.id + ' issued: ' + money(t.f) + '. +' + money(pay) + ' for the stop.');
            s.state = 'cited'; menu(s);
          });
        }
        function booking(s) {
          if (Jail.deskNear(4)) { closeMenu(); return Jail.process(s); }
          return say(nearStation() ? 'Escort ' + s.rec.name + ' to the booking desk (the blue ring at the station) and press E there.' : 'Take them to a police or sheriff station first.');
        }
        function bookingQuick(s) {
          var stn = nearStation(); if (!stn) return say('Take them to a station first.');
          chargeForm(s, 'book', function (ch, t, n) {
            var d = cad(), a = { id: nid('BK-'), t: now(), person: s.rec.id, name: s.rec.name, dob: s.rec.dob, charges: ch.map(function (x) { return x[1]; }), fine: t.f, days: t.j, station: stn[0], evidence: s.found.slice(), narrative: n, officer: d.unit.callsign, call: s.call.id };
            d.arrests.push(a); s.rec.history.push(stamp() + ' booked: ' + a.charges.join(', ')); if (s.rec.warrant && a.charges.indexOf('Outstanding warrant') >= 0) s.rec.warrant = null;
            d.reports.push({ id: nid('RPT-'), t: now(), type: 'Arrest / custody record', title: 'Arrest of ' + s.rec.name, body: (n || '(no narrative)') + '\nCharges: ' + a.charges.join(', ') + '\nEvidence: ' + (a.evidence.join(', ') || 'none') + '\nBooked at ' + stn[0], author: d.unit.callsign, status: 'Submitted', call: s.call.id, v: 1 });
            s.call.status = 'Closed'; s.call.closed = now(); s.call.links = (s.call.links || []).concat([a.id]); commit(); audit('Booking ' + a.id + ': ' + s.rec.name);
            if (s.ped) removePed(s); unseat(s); if (s.stop) endStop(s.stop, false);
            s.state = 'booked'; s.follow = false; var pay = 150 + 40 * ch.length; addMoney(pay); Work.earned = (Work.earned || 0) + pay;
            say(s.rec.name + ' booked at ' + stn[0] + ': ' + t.j + ' day' + (t.j === 1 ? '' : 's') + ', fine ' + money(t.f) + '. +' + money(pay) + '.');
            if (subj === s) subj = null; tag();
          });
        }

        // ---------------- civilian talk (anyone, off duty too) ----------------
        function civTalk(p) {
          var s = p.__rrCiv; if (!s) { s = { kind: 'civ', ped: p, rec: { name: pick(FIRST) + ' ' + pick(LAST) }, h: hidden('civ'), state: 'contacted', log: [], id: true }; p.__rrCiv = s; }
          s.ped = p; hold(s, 30);
          dialogue(s, 'Local', DLG.civilian, function () { try { var P = R2().peds; if (P) P.giveOrder(p, { kind: 'standStill', seconds: 0.1 }); } catch (e) {} });
        }

        // ---------------- target finding and prompt ----------------
        function nearPed(r) {
          var P = R2().peds, me = pos(), best = null, bd = r || 3; if (!P || !Array.isArray(P.people) || !me) return null;
          P.people.forEach(function (p) { if (!p || p.hidden || p.officer || p.deathState || !(p.health > 0) || (p.mission && !(subj && subj.ped === p))) return; var q = pedPos(p); var dd = d2(q, me); if (q && Math.abs(q.z - me.z) < 2.5 && dd < bd) { best = p; bd = dd; } });
          return best;
        }
        function stopNear() { var me = pos(); for (var i = 0; i < stops.length; i++) { var st = stops[i]; if (st.active && !st.out && d2(carPos(st.car), me) < 5.5) return st; } return null; }
        function where() {
          if (top != null) return null;
          var v = veh();
          if (v) { if (onDuty() && isCop(v)) { lastCop = rawCar(v); lastCopW = v; if (!stops.some(function (s) { return s.active; })) return { t: 'G: pull over the car in front', k: 'KeyG', go: C.pullOver }; } return null; }
          var jp = Jail.prompt(); if (jp) return jp;
          var cs = custodyAll(), mp = pos();
          for (var ci = 0; ci < cs.length; ci++) { var hc = cs[ci], cw0 = carPos(hc.inCarW) || carPos(hc.inCar); if (cw0 && d2(cw0, mp) < 7) { var hcar = hc.inCarW || hc.inCar; return { t: 'E: back seat: ' + hc.rec.name + ' (take out, book, vehicle)', k: 'KeyE', go: function () { vehMenu(hcar); } }; } }
          var ip = Inv.prompt(); if (ip) return ip;
          var mk = Marks.prompt(); if (mk) return mk;
          if (subj && subj.state === 'fled' && subj.ped && alive(subj) && d2(pedPos(subj.ped), pos()) < 2.4) return { t: 'E: tackle ' + (subj.id ? subj.rec.name : 'the runner'), k: 'KeyE', go: function () { tackle(subj); } };
          if (subj && subj.state !== 'booked' && subj.state !== 'released' && subj.state !== 'fled') {
            if (subj.state === 'invehicle') { var cw = subj.inCarW && carPos(subj.inCarW); if (cw ? d2(cw, pos()) < 7 : copCarNear(7)) return { t: 'E: suspect in your back seat (' + subj.rec.name + ')', k: 'KeyE', go: function () { menu(subj); } }; return null; }
            if (subj.ped && alive(subj) && d2(pedPos(subj.ped), pos()) < 4) return { t: 'E: interact with ' + (subj.id ? subj.rec.name : 'the person'), k: 'KeyE', go: function () { menu(subj); } };
            var st0 = stopNear(); if (st0 && st0.s === subj) return { t: 'E: talk to the driver', k: 'KeyE', go: function () { menu(subj); } };
          }
          var custody = (subj && (subj.state === 'invehicle' || subj.state === 'restrained' || subj.state === 'processed' || subj.follow)) || custodyAll().length > 0;
          if (onDuty() && !custody) { var p = nearPed(2.6); if (p) return { t: 'E: stop and talk (police)', k: 'KeyE', go: function () { if (subj && subj.state !== 'booked' && subj.state !== 'released' && subj.ped !== p) { if (!confirm('You are still dealing with ' + subj.rec.name + '. Let them go and contact this person?')) return; release(subj, false); } var s = makeSubject('person', p); s.model = (function () { try { return R2().peds.modelNameForRef(p.modelRef); } catch (e) { return null; } })(); setSubj(s); tag(); menu(s); } }; }
          var vc = Inv.nearCar(3.4); if (vc && !nearPed(1.4)) return { t: 'E: vehicle (search, storage)', k: 'KeyE', go: function () { vehMenu(vc); } };
          if (opt('rrNpcTalk', true) !== false) { var q = nearPed(2.2); if (q) return { t: 'E: talk', k: 'KeyE', go: function () { civTalk(q); } }; }
          return null;
        }
        // ---------------- v5.8 vehicle interaction ----------------
        var vmBox = null, vmO = null;
        function closeVm() { if (!vmBox) return; var o = vmO; vmO = null; vmBox.remove(); vmBox = null; if (o) closeUI(o); }
        function stopOf(c) { for (var i = 0; i < stops.length; i++) if (stops[i].car === c || (stops[i].car && c && (stops[i].car === c.car || stops[i].car.car === c))) return stops[i]; return null; }
        function mine(c) { return c === Inv.lastCar || (Inv.lastCar && (Inv.lastCar.car === c || Inv.lastCar === c.car)); }
        function vehMenu(c) {
          var st = stopOf(c), cop = onDuty(), A = [];
          function add(l, fn, why) { A.push({ l: l, fn: fn, why: why }); }
          var cpos = carPos(c); custodyAll().forEach(function (h) { var hp = carPos(h.inCarW) || carPos(h.inCar); if (cpos && hp && d2(cpos, hp) < 1.5) { add('Take ' + h.rec.name + ' out of the back seat', function () { closeVm(); setSubj(h); tag(); takeOut(h); }); add('Back seat: ' + h.rec.name + ' (book, release, more)', function () { closeVm(); setSubj(h); tag(); menu(h); }); } });
          if (cop) add('Search the vehicle', function () { closeVm(); vSearch(c, st); }, st && st.s && st.s.searched.c ? 'Already searched' : null);
          add(cop || mine(c) ? 'Open the trunk / storage' : 'Open the trunk / storage', function () { closeVm(); Inv.open({ kind: 'veh', car: c, title: (st ? 'Vehicle ' + st.veh.plate : mine(c) ? 'Your vehicle' : 'Vehicle storage') }); }, cop || mine(c) ? null : 'Locked. Only your own vehicle, or police on duty');
          if (cop) add('Run the plate (MDT)', function () { closeVm(); var pl = st ? st.veh.plate : (c.__rrPlate || (c.__rrPlate = vehicleRec(c, person('owner'), chance(0.04)).plate)); C.openCad('vehicles', pl); });
          add('Close', closeVm);
          if (!vmBox) { vmBox = el('div'); vmBox.id = 'rr7-menu'; document.body.appendChild(vmBox); vmO = { name: 'vehmenu', close: closeVm }; openUI(vmO); }
          vmBox.innerHTML = '<div class="hd">' + esc(carName(rawCar(c))) + '<small>' + esc(st ? 'traffic stop · ' + st.veh.plate : (mine(c) ? 'your vehicle' : 'parked vehicle')) + '</small></div>' + A.map(function (a, i) { return '<button data-i="' + i + '"' + (a.why ? ' disabled' : '') + '>' + esc(a.l) + (a.why ? '<small>' + esc(a.why) + '</small>' : '') + '</button>'; }).join('');
          vmBox.querySelectorAll('button').forEach(function (b) { b.onclick = function () { var a = A[+b.dataset.i]; if (a && !a.why) a.fn(); }; });
          vmO.key = function (e) { if (/^Digit[1-9]$/.test(e.code)) { var bs = vmBox.querySelectorAll('button:not([disabled])'), b = bs[+e.code.slice(5) - 1]; if (b) b.click(); } };
        }
        function vSearch(c, st) {
          if (st && st.s && st.s.state !== 'released' && st.s.state !== 'booked') { search(st.s, 'c'); return; }
          // unattended vehicle: plain view and an inventory search
          var r = Inv.fill(c), bad = Inv.illegalIn(r.items);
          var msg = 'Vehicle search: ' + (r.items.length ? r.items.map(function (e) { var d = Inv.def(e.id); return (d ? d.name : e.id) + (e.n > 1 ? ' x' + e.n : ''); }).join(', ') : 'empty') + '.';
          if (bad.length) msg += ' Illegal: ' + bad.map(function (e) { return Inv.def(e.id).name; }).join(', ') + '. Seize it from the storage screen.';
          say(msg); audit(msg);
          Inv.open({ kind: 'veh', car: c, title: 'Searched vehicle' });
        }
        function tag() {
          if (!tagBox) { tagBox = el('div'); tagBox.id = 'rr7-tag'; document.body.appendChild(tagBox); }
          var s = subj; if (!s || s.state === 'booked' || s.state === 'released' || s.state === 'jailed') { tagBox.style.display = 'none'; return; }
          tagBox.style.display = 'block'; tagBox.innerHTML = '<b>' + esc(s.id ? s.rec.name : (s.kind === 'driver' ? 'Driver' : 'Person')) + '</b> · ' + esc(s.state) + (s.follow ? ' · escorting' : '') + (s.state === 'invehicle' ? ' · back seat' : '') + (held.length ? ' · +' + held.length + ' in back seat' : '');
        }
        var lastFollow = 0;
        function tickFollow() {
          var s = subj; if (!s || !s.follow || !s.ped) return;
          if (!alive(s)) { s.follow = false; say('You lost contact with ' + s.rec.name + '.'); s.state = 'gone'; s.call.status = 'Resolved'; commit(); subj = null; tag(); return; }
          var me = pos(), p = pedPos(s.ped), dd = d2(me, p);
          if (dd > 30) { try { R2().peds.warpToCoord(s.ped, { x: me.x + 1, y: me.z, z: -(me.y + 1) }); } catch (e) {} return; }
          if (now() - lastFollow < 600 || dd < 1.6) return; lastFollow = now();
          walkTo(s, me, dd > 6);
        }
        // ---------------- v5.9: booking desk, jail cells, player jail, MDT charges and arrest reports ----------------
        var Jail = (function () {
          var J = {}, built = {}, pedOf = {}, spawning = {}, doorAnim = {}, jt = null, lastPush = 0, bookBox = null, bookO = null;
          function THREE() { var x = window.__RR; return x && x.THREE; }
          function jcfg() { return (GameCfg.data && GameCfg.data.jail) || {}; }
          // v6.0: where a busted player is locked up: the LSPD station interior cell by default (heading = compass bearing)
          function pcell() {
            var c = jcfg().playerCell; if (c === false || (c && c.enabled === false)) return null;
            var d = { x: 263.61, y: 82.37, z: 1000.06, heading: 97, area: 6, radius: 2.4 }; c = c && typeof c === 'object' ? c : {};
            ['x', 'y', 'z', 'heading', 'area', 'radius'].forEach(function (k) { if (isFinite(+c[k]) && c[k] !== null && c[k] !== '') d[k] = +c[k]; });
            d.release = c.release && isFinite(+c.release.x) ? { x: +c.release.x, y: +c.release.y, z: +c.release.z, heading: c.release.heading } : null; return d;
          }
          J.pcell = pcell;
          function npcMs() { var m = +jcfg().npcMinutes; return (isFinite(m) && m > 0 ? m : 50) * 60000; }
          function playerMs() { var a = jcfg().playerSeconds, lo = 60, hi = 120; if (Array.isArray(a) && a.length === 2) { lo = +a[0] || 60; hi = +a[1] || lo; } return (lo + Math.random() * Math.max(0, hi - lo)) * 1000; }
          function db() { var j = opt('rrJail', null); if (!j || typeof j !== 'object') j = {}; if (!j.doors) j.doors = {}; if (!Array.isArray(j.occ)) j.occ = []; return j; }
          var JD = null; function jd() { if (!JD) JD = db(); return JD; }
          function jsave() { store.rrJail = jd(); save(); }
          function arr3(a, fb) { return Array.isArray(a) && a.length >= 3 ? { x: +a[0], y: +a[1], z: +a[2], yaw: +(a[3] || 0) } : fb; }
          // layout for one station: in-game edits (jail here ...) win over custom/game.json, which wins over the default
          function layout(st) {
            var x = st[1], y = st[2], z = st[3] - 1, IC = jcfg().interiorCells, def = { desk: { x: x, y: y, z: z }, exit: { x: x, y: y - 9, z: z }, cells: (Array.isArray(IC) && IC.length ? IC.map(function (c) { return arr3(c, null); }).filter(Boolean) : null) || [77.6, 82.37, 86.9].map(function (cy) { return { x: 263.61, y: cy, z: 1000.06, yaw: 270, area: 6 }; }) };
            var f = (jcfg().stations || {})[st[0]] || {}, o = (opt('rrJailCfg', {}) || {})[st[0]] || {};
            var L = { desk: arr3(f.desk, def.desk), exit: arr3(f.exit, def.exit), cells: Array.isArray(f.cells) && f.cells.length ? f.cells.map(function (c) { return arr3(c, null); }).filter(Boolean) : def.cells };
            if (o.desk) L.desk = o.desk; if (o.exit) L.exit = o.exit; if (Array.isArray(o.cells) && o.cells.length) L.cells = o.cells.filter(Boolean);
            return L;
          }
          J.layout = layout;
          function nearestSt(max) { var me = pos(), b = null, bd = max || 1e9; if (!me) return null; STATIONS.forEach(function (s) { var dd = Math.hypot(me.x - s[1], me.y - s[2]); if (dd < bd) { bd = dd; b = s; } }); return b; }
          function stByName(n) { for (var i = 0; i < STATIONS.length; i++) if (STATIONS[i][0] === n) return STATIONS[i]; return null; }
          function key(st, i) { return st[0] + '#' + i; }
          function front(c, k) { var r = c.yaw * Math.PI / 180; return { x: c.x + Math.sin(r) * k, y: c.y - Math.cos(r) * k, z: c.z }; }
          function hd(a, b) { return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 1e9; }
          function isOpen(st, i) { return !!jd().doors[key(st, i)]; }
          function occAt(st, i) { return jd().occ.filter(function (o) { return o.st === st[0] && o.cell === i; })[0] || null; }
          function playerIn(st, i) { var p = jd().player; return !!(p && p.st === st[0] && p.cell === i); }
          function inside(c, p) { if (!p) return false; var r = -c.yaw * Math.PI / 180, dx = p.x - c.x, dy = p.y - c.y, lx = dx * Math.cos(r) - dy * Math.sin(r), ly = dx * Math.sin(r) + dy * Math.cos(r); return Math.abs(lx) < 1.35 && Math.abs(ly) < 1.35 && Math.abs(p.z - (c.z + 1)) < 2.5; }
          function three(p, up) { return { x: p.x, y: p.z + (up || 0), z: -p.y }; }
          function setDoor(st, i, open) { jd().doors[key(st, i)] = !!open; jsave(); }

          // ---------------- world meshes (bars, sliding door, desk ring) ----------------
          function buildSt(st) {
            var T = THREE(), sc = scene(); if (!T || !sc) return null;
            var L = layout(st), root = new T.Group(), mat = new T.MeshStandardMaterial({ color: 0x3a3f45, metalness: 0.75, roughness: 0.35 }), bar = new T.BoxGeometry(0.05, 2.6, 0.05), rail = new T.BoxGeometry(3.0, 0.07, 0.07), doors = [];
            L.cells.forEach(function (c, i) {
              if (c.z > 500 && jcfg().cellBars !== true) { doors[i] = null; return; }
              var g = new T.Group(), t = three(c); g.position.set(t.x, t.y, t.z); g.rotation.y = c.yaw * Math.PI / 180;
              function side(px, pz, rotY) { var s = new T.Group(); for (var k = 0; k <= 10; k++) { var m = new T.Mesh(bar, mat); m.position.set(-1.5 + k * 0.3, 1.3, 0); s.add(m); } [0.06, 1.3, 2.6].forEach(function (h) { var r = new T.Mesh(rail, mat); r.position.set(0, h, 0); s.add(r); }); s.position.set(px, 0, pz); s.rotation.y = rotY; return s; }
              g.add(side(0, -1.5, 0)); g.add(side(-1.5, 0, Math.PI / 2)); g.add(side(1.5, 0, Math.PI / 2));
              var roof = new T.Mesh(new T.BoxGeometry(3.0, 0.04, 3.0), mat); roof.position.set(0, 2.62, 0); g.add(roof);
              var door = side(0, 1.5, 0); g.add(door); doors[i] = door;
              var open = isOpen(st, i); door.position.x = open ? -2.9 : 0;
              root.add(g);
            });
            var ring = new T.Mesh(new T.TorusGeometry(0.85, 0.06, 8, 32), new T.MeshBasicMaterial({ color: 0x2f8cff, transparent: true, opacity: 0.85 })), dt = three(L.desk, 0.08);
            ring.rotation.x = Math.PI / 2; ring.position.set(dt.x, dt.y, dt.z); root.add(ring);
            sc.add(root); return { root: root, doors: doors, ring: ring, L: L };
          }
          function tickMeshes() {
            var me = pos(); if (!me) return;
            STATIONS.forEach(function (st) {
              var dd = Math.hypot(me.x - st[1], me.y - st[2]), b = built[st[0]];
              if (dd < 260 && !b) { b = buildSt(st); if (b) built[st[0]] = b; }
              else if (dd > 330 && b) { rrFree(b.root); delete built[st[0]]; }
              if (b) b.doors.forEach(function (d, i) { if (!d) return; var want = isOpen(st, i) ? -2.9 : 0; d.position.x += (want - d.position.x) * 0.35; });
              if (b && b.ring) b.ring.rotation.z += 0.03;
            });
          }
          J.rebuild = function () { Object.keys(built).forEach(function (k) { var b = built[k]; rrFree(b.root); delete built[k]; }); };

          // ---------------- prompts ----------------
          J.deskNear = function (r) { var st = nearestSt(400); if (!st) return null; var L = layout(st), me = pos(); return hd(L.desk, me) < (r || 3) && Math.abs(me.z - (L.desk.z + 1)) < 3 ? st : null; };
          J.prompt = function () {
            var me = pos(); if (!me) return null;
            if (jd().player) return null;
            var st = nearestSt(400); if (!st) return null; var L = layout(st);
            if (onDuty() && subj && (subj.state === 'restrained' || subj.state === 'detained') && subj.ped && hd(L.desk, me) < 3 && hd(pedPos(subj.ped), me) < 6)
              return { t: 'E: book ' + subj.rec.name + ' at the booking desk', k: 'KeyE', go: function () { J.process(subj); } };
            if (onDuty() && subj && subj.state === 'processed' && subj.ped && hd(L.desk, me) < 4 && hd(pedPos(subj.ped), me) < 8) {
              var fi = -1; for (var q = 0; q < L.cells.length; q++) if (!occAt(st, q) && !playerIn(st, q)) { fi = q; break; }
              if (fi >= 0 && L.cells[fi].z > 500) return { t: 'E: take ' + subj.rec.name + ' inside to cell ' + (fi + 1), k: 'KeyE', go: (function (n) { return function () { J.toCell(subj, st, n); }; })(fi) };
            }
            for (var i = 0; i < L.cells.length; i++) {
              var c = L.cells[i], dp = front(c, 1.5), d = hd(dp, me); if (d > 2.6 || Math.abs(me.z - (c.z + 1)) > 3) continue;
              var oc = occAt(st, i), open = isOpen(st, i);
              if (onDuty() && subj && subj.state === 'processed' && open && !oc && !playerIn(st, i) && subj.ped && hd(pedPos(subj.ped), me) < 6)
                return { t: 'E: walk ' + subj.rec.name + ' into cell ' + (i + 1), k: 'KeyE', go: (function (n) { return function () { J.toCell(subj, st, n); }; })(i) };
              if (onDuty()) return { t: 'E: ' + (open ? 'close' : 'open') + ' cell ' + (i + 1) + ' door' + (oc ? ' (' + oc.name + ', ' + left(oc.until) + ' left)' : ''), k: 'KeyE', go: (function (n, o) { return function () { setDoor(st, n, !o); toast('Cell ' + (n + 1) + (o ? ' closed and locked.' : ' open.'), 'Jail'); }; })(i, open) };
              return { t: 'Cell ' + (i + 1) + ': ' + (open ? 'open' : 'locked') + ' (officers only)', k: 'None', go: function () {} };
            }
            if (hd(L.desk, me) < 2.5 && onDuty()) return { t: 'Booking desk: bring a cuffed suspect here, then E', k: 'None', go: function () {} };
            return null;
          };
          function left(t) { var ms = Math.max(0, t - now()), m = Math.floor(ms / 60000), s2 = Math.floor(ms / 1000) % 60; return m + ':' + (s2 < 10 ? '0' : '') + s2; }

          // ---------------- booking at the desk ----------------
          function propOf(s) {
            if (s.bk.items) return s.bk.items;
            var L = [];
            if (s.h && s.h.noId) {} else L.push({ id: 'wallet', name: 'Wallet with ID', to: 'prop' });
            if (chance(0.8)) L.push({ id: 'phone', name: 'Cell phone', to: 'prop' });
            if (chance(0.6)) L.push({ id: 'keys', name: 'Keys', to: 'prop' });
            L.push({ id: '_cash', name: 'Cash ' + money(5 + Math.floor(Math.random() * 180)), to: 'prop' });
            (s.found || []).forEach(function (f) { (Inv.contraItems(f) || []).forEach(function (id) { var d = Inv.def(id); L.push({ id: id, name: d ? d.name : f, to: 'evid' }); }); });
            s.bk.items = L; return L;
          }
          function preCharges(s) {
            var sel = {}, d = cad(); (s.found || []).forEach(function (f) { if (ILLEGAL[f]) sel[ILLEGAL[f]] = true; });
            if (s.rec.warrant) sel.C15 = true; if (s.h && s.h.drunk && s.kind === 'driver') sel.C8 = true;
            if ((s.log || []).some(function (l) { return / ran| fled/.test(l); })) sel.C14 = true;
            ((d.charges || {})[s.rec.id] || []).forEach(function (c) { sel[c] = true; });
            return sel;
          }
          J.process = function (s) {
            if (!s || !s.rec) return;
            if (!s.ped || !alive(s)) return say('They need to be standing here with you.');
            if (!s.bk) s.bk = { fp: null, photo: false, prop: false, ch: preCharges(s), rep: { loc: (s.arrestAt && s.arrestAt.where) || placeName(pos()), what: '', obs: '', why: '' } };
            hold(s, 900); s.follow = false;
            if (bookBox) closeBook();
            bookBox = el('div'); bookBox.id = 'rr9-book'; document.body.appendChild(bookBox);
            bookO = { name: 'booking', close: closeBook }; openUI(bookO); draw(s);
          };
          function closeBook() { if (!bookBox) return; var o = bookO; bookO = null; bookBox.remove(); bookBox = null; if (o) closeUI(o); }
          function draw(s) {
            var b = s.bk, r = s.rec, it = propOf(s), st = nearestSt(400);
            var codes = CODE.map(function (c) { return '<label class="' + c[2] + '"><input type="checkbox" data-c="' + c[0] + '"' + (b.ch[c[0]] ? ' checked' : '') + '> ' + esc(c[1]) + ' <small>' + esc(c[2]) + '</small></label>'; }).join('');
            var crimes = CODE.filter(function (c) { return b.ch[c[0]]; }).map(function (c) { return c[1]; });
            var ok = b.fp && b.photo && b.prop && crimes.length && b.rep.loc.trim().length > 2 && b.rep.what.trim().length > 4 && b.rep.obs.trim().length > 4 && b.rep.why.trim().length > 4;
            bookBox.innerHTML = '<div class="hd">Booking: ' + esc(r.name) + '<small>' + esc(st ? st[0] : '') + '</small><button class="x">Save and close</button></div><div class="steps">' +
              '<section class="' + (b.fp ? 'done' : '') + '"><h4>1. Fingerprints</h4>' + (b.fp ? '<p>' + esc(b.fp) + '</p>' : '<button data-a="fp">Take fingerprints</button><div class="bar"><i></i></div>') + '</section>' +
              '<section class="' + (b.photo ? 'done' : '') + '"><h4>2. Booking photo and ID</h4><p class="idc"><b>' + esc(r.name) + '</b><br>DOB ' + esc(r.dob) + ' · ' + esc(r.address) + '<br>Licence ' + esc(r.lic) + (r.warrant ? '<br><span class="w">Warrant: ' + esc(r.warrant) + '</span>' : '') + '</p>' + (b.photo ? '<p>Photo taken, ID checked.</p>' : '<button data-a="photo">Take photo and verify ID</button>') + '</section>' +
              '<section class="' + (b.prop ? 'done' : '') + '"><h4>3. Property and evidence</h4>' + it.map(function (x, i) { return '<div class="pr">' + esc(x.name) + (b.prop ? ' <small>' + (x.to === 'evid' ? 'evidence' : 'property') + '</small>' : ' <select data-p="' + i + '"><option value="prop"' + (x.to === 'prop' ? ' selected' : '') + '>Property (returned)</option><option value="evid"' + (x.to === 'evid' ? ' selected' : '') + '>Seize as evidence</option></select>') + '</div>'; }).join('') + (b.prop ? '' : '<button data-a="prop">Property logged</button>') + '</section>' +
              '<section class="' + (crimes.length ? 'done' : '') + '"><h4>4. Charges</h4><div class="ch">' + codes + '</div></section>' +
              '<section class="rep"><h4>5. Arrest report (required)</h4><label>Where the arrest was made<input data-r="loc" value="' + esc(b.rep.loc) + '"></label><label>What happened<textarea data-r="what">' + esc(b.rep.what) + '</textarea></label><label>What you observed<textarea data-r="obs">' + esc(b.rep.obs) + '</textarea></label><label>Reason for the arrest<textarea data-r="why">' + esc(b.rep.why) + '</textarea></label><p class="mu">Crimes: ' + esc(crimes.join(', ') || 'tick at least one charge above') + '</p></section>' +
              '</div><div class="ft"><span>' + (ok ? 'Ready to submit.' : 'Finish every step and fill in the report.') + '</span><button class="go"' + (ok ? '' : ' disabled') + '>Complete booking</button></div>';
            var $ = function (q) { return bookBox.querySelector(q); };
            $('.x').onclick = closeBook;
            bookBox.querySelectorAll('input[data-c]').forEach(function (i) { i.onchange = function () { b.ch[i.dataset.c] = i.checked; draw(s); }; });
            bookBox.querySelectorAll('[data-r]').forEach(function (i) { i.oninput = function () { b.rep[i.dataset.r] = i.value; var g = $('.go'), ok2 = b.fp && b.photo && b.prop && CODE.some(function (c) { return b.ch[c[0]]; }) && b.rep.loc.trim().length > 2 && b.rep.what.trim().length > 4 && b.rep.obs.trim().length > 4 && b.rep.why.trim().length > 4; g.disabled = !ok2; $('.ft span').textContent = ok2 ? 'Ready to submit.' : 'Finish every step and fill in the report.'; }; i.onkeydown = function (e) { e.stopPropagation(); }; });
            bookBox.querySelectorAll('select[data-p]').forEach(function (x) { x.onchange = function () { it[+x.dataset.p].to = x.value; }; });
            if ($('[data-a="fp"]')) $('[data-a="fp"]').onclick = function () {
              var bar = $('.bar i'), t0 = performance.now(); this.disabled = true;
              (function step() { var k = Math.min(1, (performance.now() - t0) / 2400); if (bar) bar.style.width = (k * 100) + '%'; if (k < 1) return requestAnimationFrame(step);
                var prior = (r.history || []).length; s.id = true;
                b.fp = prior ? 'Match on file: ' + r.name + ' (' + r.id + '), ' + prior + ' prior record' + (prior > 1 ? 's' : '') + '.' : 'Prints taken. No prior record. Identity confirmed: ' + r.name + ' (' + r.id + ').';
                if (r.warrant) b.fp += ' Active warrant: ' + r.warrant + '.';
                if ((r.flags || []).indexOf('Printed') < 0) (r.flags = r.flags || []).push('Printed'); commit(); if (bookBox) draw(s); })();
            };
            if ($('[data-a="photo"]')) $('[data-a="photo"]').onclick = function () { b.photo = true; draw(s); };
            if ($('[data-a="prop"]')) $('[data-a="prop"]').onclick = function () { b.prop = true; draw(s); };
            $('.go').onclick = function () { if (!$('.go').disabled) finish(s); };
          }
          J._finish = function (s) { return finish(s); };
          function finish(s) {
            var b = s.bk, d = cad(), st = nearestSt(400), ch = CODE.filter(function (c) { return b.ch[c[0]]; }), f = 0, j = 0;
            ch.forEach(function (c) { f += c[3]; j += c[4]; });
            var ev = b.items.filter(function (x) { return x.to === 'evid'; }).map(function (x) { return x.name; }), pr = b.items.filter(function (x) { return x.to !== 'evid'; }).map(function (x) { return x.name; });
            var rid = nid('RPT-'), a = { id: nid('BK-'), t: now(), person: s.rec.id, name: s.rec.name, dob: s.rec.dob, charges: ch.map(function (c) { return c[1]; }), codes: ch.map(function (c) { return c[0]; }), fine: f, days: j, station: st ? st[0] : '', evidence: ev, property: pr, fingerprints: b.fp, narrative: b.rep.what, officer: d.unit.callsign, call: s.call && s.call.id, report: rid, location: b.rep.loc };
            d.arrests.push(a);
            d.reports.push(reportRec(rid, a.id, s.rec.name, b.rep, a.charges, d.unit.callsign, ev));
            if (d.charges) delete d.charges[s.rec.id];
            s.rec.history.push(stamp() + ' booked: ' + a.charges.join(', ')); if (s.rec.warrant && a.codes.indexOf('C15') >= 0) s.rec.warrant = null;
            if (s.call) { s.call.status = 'In Progress'; s.call.links = (s.call.links || []).concat([a.id, rid]); }
            if (s.stop) try { endStop(s.stop, false); } catch (e) {}
            commit(); audit('Booking ' + a.id + ': ' + s.rec.name + ' (report ' + rid + ')');
            var pay = 150 + 40 * ch.length; addMoney(pay); Work.earned = (Work.earned || 0) + pay;
            s.state = 'processed'; s.log.push(stamp() + ' processed at ' + (st ? st[0] : 'the station')); s.follow = true; b.done = true; s.arrestId = a.id;
            closeBook(); tag();
            say(s.rec.name + ' is booked (' + a.id + ', +' + money(pay) + '). Escort them to a cell: open the door, then E to walk them in.');
          }
          function reportRec(rid, aid, name, rep, crimes, by, ev) {
            return { id: rid, t: now(), type: 'Arrest report', title: 'Arrest of ' + name, arrest: aid, author: by, status: 'Submitted', v: 2,
              fields: { location: rep.loc, happened: rep.what, observed: rep.obs, reason: rep.why, crimes: crimes.slice() },
              body: 'Location of arrest: ' + rep.loc + '\nWhat happened: ' + rep.what + '\nWhat I observed: ' + rep.obs + '\nReason for arrest: ' + rep.why + '\nCrimes committed: ' + crimes.join(', ') + (ev && ev.length ? '\nEvidence seized: ' + ev.join(', ') : '') };
          }

          // ---------------- cells ----------------
          J.toCell = function (s, st, i) {
            var c = layout(st).cells[i]; if (!c || !s || !s.ped) return;
            var far = hd(c, pedPos(s.ped)) > 40 || c.z > 500; if (!far) walkTo(s, { x: c.x, y: c.y, z: c.z + 1 }, false); s.follow = false;
            var ped = s.ped, rec = { id: 'J' + now() + Math.floor(Math.random() * 99), st: st[0], cell: i, name: s.rec.name, pid: s.rec.id, model: s.riderModel || s.model || 'MALE01', until: now() + npcMs(), arrest: s.arrestId || null, placed: now() };
            jd().occ.push(rec); jsave(); pedOf[rec.id] = ped;
            setTimeout(function () { try { R2().peds.warpToCoord(ped, three({ x: c.x, y: c.y, z: c.z }, 1)); } catch (e) {} try { R2().peds.giveOrder(ped, { kind: 'standStill', seconds: 99999 }); } catch (e) {} }, far ? 1200 : 2600);
            s.state = 'jailed'; s.log.push(stamp() + ' placed in cell ' + (i + 1) + ' at ' + st[0]); if (s.call) { s.call.status = 'Closed'; s.call.closed = now(); }
            audit(s.rec.name + ': cell ' + (i + 1) + ', ' + st[0] + ' (' + Math.round(npcMs() / 60000) + ' min)'); commit();
            if (subj === s) subj = null; tag();
            say(s.rec.name + ' is in cell ' + (i + 1) + ' for ' + Math.round(npcMs() / 60000) + ' minutes. Close the door (E).');
          };
          function spawnOcc(o, c) {
            if (spawning[o.id]) return; var P = R2().peds; if (!P || !P.spawnScripted) return; spawning[o.id] = true;
            Promise.resolve(P.scriptPedModel ? P.scriptPedModel(o.model) : o.model).catch(function () { return o.model; }).then(function (m) { return P.spawnScripted(m || 'MALE01', three({ x: c.x, y: c.y, z: c.z }, 1.3), 0, true); })
              .then(function (ped) { spawning[o.id] = false; if (!ped) return; if (jd().occ.indexOf(o) < 0) { try { P.removeScripted(ped); } catch (e) {} return; } pedOf[o.id] = ped; o.placed = now(); try { ped.arrested = true; ped.mission = true; } catch (e) {} try { P.giveOrder(ped, { kind: 'standStill', seconds: 99999 }); } catch (e) {} }, function (e) { spawning[o.id] = false; log('jail spawn ' + (e && e.message)); });
          }
          function releaseOcc(o) {
            var st = stByName(o.st), P = R2().peds, ped = pedOf[o.id], me = pos(); delete pedOf[o.id];
            jd().occ.splice(jd().occ.indexOf(o), 1); jsave();
            if (ped && P) try { P.removeScripted(ped); } catch (e) {}
            audit(o.name + ': released from ' + o.st + ' after serving their time'); commit();
            if (!st || !me) return; var L = layout(st);
            if (hd(L.exit, me) < 220 && P && P.spawnScripted) {
              Promise.resolve(P.scriptPedModel ? P.scriptPedModel(o.model) : o.model).catch(function () { return o.model; }).then(function (m) { return P.spawnScripted(m || 'MALE01', three(L.exit, 1.3), 0, true); }).then(function (p2) {
                if (!p2) return; try { p2.arrested = false; } catch (e) {} var a = Math.random() * 6.28;
                try { P.giveOrder(p2, { kind: 'goToPoint', x: L.exit.x + Math.cos(a) * 40, y: L.exit.y + Math.sin(a) * 40, z: L.exit.z + 1, moveState: 4, radius: 2, moveStateRadius: 0, seconds: 40 }); } catch (e) {}
                setTimeout(function () { try { p2.mission = false; } catch (e) {} }, 30000);
              }, function () {});
              if (hd(L.exit, me) < 120) toast(o.name + ' served their time and walks out of ' + o.st + '.', 'Jail');
            }
          }
          function tickOcc() {
            var me = pos(), P = R2().peds; if (!me) return;
            jd().occ.slice().forEach(function (o) {
              if (now() >= o.until) return releaseOcc(o);
              var st = stByName(o.st); if (!st) return; var c = layout(st).cells[o.cell]; if (!c) return;
              var dd = hd(c, me) + (Math.abs(me.z - c.z) > 40 ? 1000 : 0), ped = pedOf[o.id];
              if (ped && P && P.people && P.people.indexOf(ped) < 0) { delete pedOf[o.id]; ped = null; }
              if (!ped && dd < 120) spawnOcc(o, c);
              else if (ped && dd > 200) { try { P.removeScripted(ped); } catch (e) {} delete pedOf[o.id]; }
              else if (ped) { var pp = pedPos(ped); if (pp && !inside(c, pp) && !spawning[o.id] && now() - (o.placed || 0) > 4000) { try { P.warpToCoord(ped, three({ x: c.x, y: c.y, z: c.z }, 1)); P.giveOrder(ped, { kind: 'standStill', seconds: 99999 }); } catch (e) {} } }
            });
          }

          // ---------------- player busted by the game's police ----------------
          J.beforePunish = function (arrested, fee) {
            if (!arrested) return;
            var w = window.__RR_WEAPONS, ws = [];
            try { if (w && w.inv) w.inv.owned.forEach(function (g) { if (g && g !== 46) { var a = w.inv.ammo.get(g) || { clip: 0, reserve: 0 }; ws.push([g, (a.clip || 0) + (a.reserve || 0)]); } }); } catch (e) {}
            var bag = (opt('rrInv', []) || []).slice(); store.rrInv = [];
            store.rrJailPending = { weapons: ws, bag: bag, fee: fee || 0, t: now() }; save();
          };
          J.afterResurrect = function () { var pd = opt('rrJailPending', null); if (!pd) return; store.rrJailPending = null; save(); setTimeout(function () { var me = pos(); if (me) pd.out = { x: me.x, y: me.y, z: me.z }; J.jailPlayer(pd); }, 1500); };
          J.jailPlayer = function (pd) {
            var st = nearestSt(); if (!st) return; var L = layout(st), ci = 0;
            for (var i = 0; i < L.cells.length; i++) if (!occAt(st, i)) { ci = i; break; }
            var box = el('div'); box.id = 'rr9-busted'; document.body.appendChild(box); var o = { name: 'busted', close: function () {} }; openUI(o);
            var lines = ['Fingerprints taken', 'Booking photo taken', 'ID checked against records', 'Property stored: ' + pd.weapons.length + ' weapon' + (pd.weapons.length === 1 ? '' : 's') + ', ' + pd.bag.length + ' item' + (pd.bag.length === 1 ? '' : 's'), 'Escorted to cell ' + (ci + 1)], k = 0;
            function paint() { box.innerHTML = '<div class="t">BOOKED</div><div class="s">' + esc(st[0]) + '</div>' + lines.slice(0, k).map(function (l) { return '<p>&#10003; ' + esc(l) + '</p>'; }).join(''); }
            paint();
            var iv = setInterval(function () {
              k++; paint(); if (k < lines.length) return; clearInterval(iv);
              setTimeout(function () {
                box.remove(); closeUI(o);
                var secs = pd.secs ? pd.secs * 1000 : playerMs(); jd().player = { st: st[0], cell: ci, until: now() + secs, weapons: pd.weapons, bag: pd.bag, fee: pd.fee }; setDoor(st, ci, false); jsave();
                var c = L.cells[ci], pc = pcell(); jd().player.out = pd.out || null;
                function outsideCell() { var pj0 = jd().player; if (pj0) { pj0.inside = false; jsave(); } tp(c.x, c.y, c.z + 1); }
                if (pc) { jd().player.inside = true; jd().player.cellTxt = 'the station cells'; jsave(); J.reentering = true; J.reAt = now(); enterArea(pc.x, pc.y, pc.z, pc.heading, pc.area, function (ok) { J.reentering = false; if (!ok) { log('jail: could not load the station interior, using the outside cell'); outsideCell(); } }); }
                else outsideCell();
                toast('You are in cell ' + (ci + 1) + ' for ' + Math.round(secs / 1000) + ' seconds. Your property is returned when you are released.', 'Jail');
              }, 900);
            }, 1300);
          };
          function releasePlayer() {
            var pj = jd().player; if (!pj) return; var st = stByName(pj.st) || nearestSt(); jd().player = null; jsave();
            if (pj.inside) {
              var pc = pcell(), rl = (pc && pc.release) || pj.out || (st ? layout(st).exit : null);
              if (rl) enterArea(rl.x, rl.y, rl.z, rl.heading, 0, function (ok) { if (!ok) tp(rl.x, rl.y, rl.z + 1); });
              st = null;
            }
            if (st) { var L = layout(st); setDoor(st, pj.cell, true); tp(L.exit.x, L.exit.y, L.exit.z + 1); setTimeout(function () { setDoor(st, pj.cell, false); }, 6000); }
            var w = window.__RR_WEAPONS, n = 0; (pj.weapons || []).forEach(function (x) { try { if (w) { w.give(x[0], x[1]); n++; } } catch (e) {} });
            var bag = opt('rrInv', []) || []; (pj.bag || []).forEach(function (e) { bag.push(e); }); store.rrInv = bag;
            if (jcfg().returnFine && pj.fee) addMoney(pj.fee); save();
            toast('Released. Your property was returned (' + n + ' weapon' + (n === 1 ? '' : 's') + ', ' + (pj.bag || []).length + ' item' + ((pj.bag || []).length === 1 ? '' : 's') + ').', 'Jail');
          }
          window.__RR_ADMINJAIL = function (sec) { try { if (jd().player) { jd().player.until = now() + sec * 1000; jsave(); return; } var me = pos(); J.jailPlayer({ weapons: [], bag: [], fee: 0, secs: Math.max(10, sec), out: me ? { x: me.x, y: me.y, z: me.z } : null }); } catch (e) { log('admin jail', e); } };
          window.__RR_ADMINFREE = function () { try { if (jd().player) jd().player.until = 0; } catch (e) {} };
          J.free = function () { if (jd().player) { jd().player.until = 0; return 'Releasing you now.'; } return 'You are not in jail.'; };
          function tickPlayer() {
            var pj = jd().player;
            if (!jt) { jt = el('div'); jt.id = 'rr9-jt'; document.body.appendChild(jt); }
            if (!pj) { jt.style.display = 'none'; return; }
            jt.style.display = 'block'; jt.innerHTML = 'IN CUSTODY<b>' + left(pj.until) + '</b>';
            if (now() >= pj.until) return releasePlayer();
            if (pj.inside) { holdInCell(pj, true); return; }
            var st = stByName(pj.st); if (!st) return; var c = layout(st).cells[pj.cell], me = pos(); if (!c || !me) return;
            if (isOpen(st, pj.cell)) setDoor(st, pj.cell, false);
            if (!inside(c, me) && now() - lastPush > 1500) { lastPush = now(); if (!veh()) { tp(c.x, c.y, c.z + 1); toast('The cell door is locked.', 'Jail'); } }
          }
          // v6.1: the station cell holds you: a locked barred door all round, pulled back the moment you step past the bars,
          // and loaded again if the game ever moves you out of the station (restart, respawn, page reload)
          var cage = null, lastWarn = 0;
          function buildCage(pc) {
            var T = window.__RR && window.__RR.THREE, sc = scene(); if (!T || !sc) return null;
            var g = new T.Group(), r = pc.radius + 0.2, n = Math.max(16, Math.round(r * 12)), mat = new T.MeshStandardMaterial({ color: 0x3a3d42, metalness: 0.85, roughness: 0.35 }), geo = new T.CylinderGeometry(0.022, 0.022, 2.7, 8);
            for (var i = 0; i < n; i++) { var a = i / n * Math.PI * 2, b = new T.Mesh(geo, mat); b.position.set(Math.cos(a) * r, 1.35, Math.sin(a) * r); g.add(b); }
            [0.06, 1.1, 2.66].forEach(function (y) { var t = new T.Mesh(new T.TorusGeometry(r, 0.03, 6, n * 2), mat); t.rotation.x = Math.PI / 2; t.position.y = y; g.add(t); });
            g.position.set(pc.x, pc.z - 1, -pc.y); sc.add(g); return g;
          }
          function holdInCell(pj, slow) {
            var pc = pcell(), me0 = pos(); if (!pc || !me0) return;
            var dz = Math.abs(me0.z - pc.z), d = Math.hypot(me0.x - pc.x, me0.y - pc.y);
            if (dz > 12 || d > 30) {
              if (cage && cage.parent) { cage.parent.remove(cage); cage = null; }
              if (slow && !J.reentering && now() - (J.reAt || 0) > 2500) { J.reentering = true; J.reAt = now(); log('jail: back to the cell'); enterArea(pc.x, pc.y, pc.z, pc.heading, pc.area, function (ok) { J.reentering = false; if (!ok) tp(pc.x, pc.y, pc.z + 0.1); }); }
              return;
            }
            if (slow && !cage && (jcfg().playerCell || {}).bars === true) cage = buildCage(pc);
            var lim = Math.max(0.5, pc.radius - 0.15);
            if (d > lim) {
              var k = Math.max(0, lim - 0.08) / (d || 1), sp0 = sim(), fy = sp0 && sp0.player ? sp0.player.position.y : pc.z; try { sp0.placePlayerFeet(pc.x + (me0.x - pc.x) * k, fy, -(pc.y + (me0.y - pc.y) * k)); } catch (eJ) { tp(pc.x + (me0.x - pc.x) * k, pc.y + (me0.y - pc.y) * k, me0.z); }
              if (now() - lastWarn > 4000) { lastWarn = now(); toast('The cell door is locked.', 'Jail'); }
            }
          }
          (function frame() { requestAnimationFrame(frame); try { var pj = jd().player; if (pj && pj.inside) holdInCell(pj, false); else if (cage) { rrFree(cage); cage = null; } } catch (e) {} })();
          J.tick = function () { tickMeshes(); tickOcc(); tickPlayer(); };
          J.inJail = function () { return !!jd().player; };

          // ---------------- MDT: charges page and arrest reports ----------------
          function custodyPeople() { var L = []; function add(s) { if (s && s.rec && L.indexOf(s) < 0 && /restrained|invehicle|processed|detained/.test(s.state)) L.push(s); } add(subj); custodyAll().forEach(add); return L; }
          J.cadPage = function (pg, d, box) {
            if (pg === 'charges') {
              var cp = custodyPeople(), ids = cp.map(function (s) { return s.rec.id; }), known = Object.keys(d.people).map(function (k) { return d.people[k]; }).filter(function (p) { return p.history.length && ids.indexOf(p.id) < 0; }).slice(-20).reverse();
              var cur = box._pid || ids[0] || (known[0] && known[0].id) || '', sel = {}; ((d.charges || {})[cur] || []).forEach(function (c) { sel[c] = true; });
              return '<h2>Charges</h2><p class="mu">Tick the crimes, then save. Saved charges are filled into the booking and the arrest report.</p><div class="row"><select id="rr9-pid">' +
                cp.map(function (s) { return '<option value="' + esc(s.rec.id) + '"' + (s.rec.id === cur ? ' selected' : '') + '>' + esc(s.rec.name + ' (in custody)') + '</option>'; }).join('') +
                known.map(function (p) { return '<option value="' + esc(p.id) + '"' + (p.id === cur ? ' selected' : '') + '>' + esc(p.name + ' (' + p.id + ')') + '</option>'; }).join('') + '</select></div>' +
                (cur ? '<div class="chk">' + CODE.map(function (c) { return '<label><input type="checkbox" data-cc="' + c[0] + '"' + (sel[c[0]] ? ' checked' : '') + '> ' + esc(c[0] + ' ' + c[1]) + ' ' + pill(c[2]) + ' <span class="mu">' + money(c[3]) + '</span></label>'; }).join('') + '</div><div class="row"><button id="rr9-csave">Save charges</button><button id="rr9-c2r">Save and write arrest report</button></div>' : '<p class="mu">Nobody to charge yet. Identify or arrest someone first.</p>');
            }
            if (pg === 'reports' && box._arr) {
              var a = box._arr, ck = {}; (a.crimes || []).forEach(function (c) { ck[c] = true; });
              return '<h2>Arrest report</h2><div class="row"><input id="rr9-an" placeholder="Arrestee name" value="' + esc(a.name || '') + '"></div>' +
                '<label>Where the arrest was made<input id="rr9-al" value="' + esc(a.loc || '') + '"></label><label>What happened<textarea id="rr9-aw">' + esc(a.what || '') + '</textarea></label><label>What you observed<textarea id="rr9-ao">' + esc(a.obs || '') + '</textarea></label><label>Reason for the arrest<textarea id="rr9-ar">' + esc(a.why || '') + '</textarea></label>' +
                '<h3>Crimes committed</h3><div class="chk">' + CODE.map(function (c) { return '<label><input type="checkbox" data-ac="' + esc(c[1]) + '"' + (ck[c[1]] ? ' checked' : '') + '> ' + esc(c[1]) + '</label>'; }).join('') + '</div><div class="row"><button id="rr9-asave">Submit arrest report</button><button class="bk">Cancel</button></div><p class="mu">Every field is required.</p>';
            }
            return null;
          };
          J.dueHtml = function (d) {
            var due = d.arrests.filter(function (a) { return !a.report; }).slice(-10);
            return due.length ? '<div class="rec due"><b>Arrest reports due</b>' + due.map(function (a) { return '<p>' + esc(a.id + ' · ' + a.name + ' · ' + stamp(a.t)) + ' <button class="rr9-due" data-a="' + esc(a.id) + '">Write report</button></p>'; }).join('') + '</div>' : '';
          };
          J.cadBind = function (box, d, $, redraw) {
            if ($('#rr9-pid')) $('#rr9-pid').onchange = function () { box._pid = this.value; redraw(); };
            function saveCh() { var pid = $('#rr9-pid').value, L = []; box.querySelectorAll('[data-cc]').forEach(function (i) { if (i.checked) L.push(i.dataset.cc); }); d.charges = d.charges || {}; d.charges[pid] = L; commit(); audit('Charges saved for ' + ((d.people[pid] || {}).name || pid) + ': ' + (L.join(', ') || 'none')); return { pid: pid, L: L }; }
            if ($('#rr9-csave')) $('#rr9-csave').onclick = function () { saveCh(); toast('Charges saved.', 'CAD'); redraw(); };
            if ($('#rr9-c2r')) $('#rr9-c2r').onclick = function () {
              var r = saveCh(), p = d.people[r.pid] || {}, s = custodyPeople().filter(function (x) { return x.rec.id === r.pid; })[0];
              box._page = 'reports'; box._arr = { name: p.name || '', pid: r.pid, loc: (s && s.arrestAt && s.arrestAt.where) || placeName(pos()), crimes: CODE.filter(function (c) { return r.L.indexOf(c[0]) >= 0; }).map(function (c) { return c[1]; }) }; redraw();
            };
            if ($('#rr9-anew')) $('#rr9-anew').onclick = function () { box._arr = { name: subj && subj.rec ? subj.rec.name : '', loc: (subj && subj.arrestAt && subj.arrestAt.where) || placeName(pos()), crimes: [] }; redraw(); };
            box.querySelectorAll('.rr9-due').forEach(function (b) { b.onclick = function () { var a = d.arrests.filter(function (x) { return x.id === b.dataset.a; })[0]; if (!a) return; box._arr = { name: a.name, aid: a.id, pid: a.person, loc: a.location || a.station || '', what: a.narrative || '', crimes: a.charges.slice() }; redraw(); }; });
            ['#rr9-an', '#rr9-al', '#rr9-aw', '#rr9-ao', '#rr9-ar'].forEach(function (q) { var i = $(q); if (i) { i.onkeydown = function (e) { e.stopPropagation(); }; i.oninput = function () { var a = box._arr; if (!a) return; a[{ '#rr9-an': 'name', '#rr9-al': 'loc', '#rr9-aw': 'what', '#rr9-ao': 'obs', '#rr9-ar': 'why' }[q]] = i.value; }; } });
            box.querySelectorAll('[data-ac]').forEach(function (i) { i.onchange = function () { var a = box._arr; if (!a) return; a.crimes = []; box.querySelectorAll('[data-ac]').forEach(function (j) { if (j.checked) a.crimes.push(j.dataset.ac); }); }; });
            if ($('#rr9-asave')) $('#rr9-asave').onclick = function () {
              var a = box._arr; if (!a) return;
              if (!(a.name || '').trim() || !(a.loc || '').trim() || (a.what || '').trim().length < 5 || (a.obs || '').trim().length < 5 || (a.why || '').trim().length < 5 || !(a.crimes || []).length) return toast('Fill in every field and tick at least one crime.', 'CAD');
              var rid = nid('RPT-'); d.reports.push(reportRec(rid, a.aid || null, a.name.trim(), { loc: a.loc, what: a.what, obs: a.obs, why: a.why }, a.crimes, d.unit.callsign, []));
              if (a.aid) d.arrests.forEach(function (x) { if (x.id === a.aid) x.report = rid; });
              commit(); audit('Arrest report ' + rid + ' submitted for ' + a.name); box._arr = null; toast('Arrest report ' + rid + ' submitted.', 'CAD'); redraw();
            };
          };

          // ---------------- terminal: jail ... ----------------
          J.cmd = function (p) {
            var a = p[1], st = nearestSt(), me = pos();
            if (a === 'free') return J.free();
            if (a === 'here' && st && me) {
              var all = opt('rrJailCfg', {}) || {}, o = all[st[0]] || {}, L = layout(st), floor = { x: +me.x.toFixed(2), y: +me.y.toFixed(2), z: +(me.z - 1).toFixed(2) };
              if (p[2] === 'desk') o.desk = floor; else if (p[2] === 'exit') o.exit = floor;
              else if (p[2] === 'cell') { var n = Math.max(1, parseInt(p[3], 10) || 1), cells = (o.cells || L.cells).slice(), f = { x: 0, y: 1 }; try { var cam = camera(), T = THREE(); if (cam && T) { var v = new T.Vector3(); cam.getWorldDirection(v); var l = Math.hypot(v.x, v.z) || 1; f = { x: v.x / l, y: -v.z / l }; } } catch (e) {}
                floor.yaw = Math.round(Math.atan2(f.x, -f.y) * 180 / Math.PI); cells[n - 1] = floor; o.cells = cells.filter(Boolean); }
              else return 'jail here desk | jail here exit | jail here cell <n> (stand where it goes; a cell door faces where you look)';
              all[st[0]] = o; store.rrJailCfg = all; save(); J.rebuild(); return 'Saved for ' + st[0] + '. Copy it into custom/game.json with: jail export';
            }
            if (a === 'reset' && st) { var all2 = opt('rrJailCfg', {}) || {}; delete all2[st[0]]; store.rrJailCfg = all2; save(); J.rebuild(); return 'Back to the config layout for ' + st[0] + '.'; }
            if (a === 'export') { var out = {}; STATIONS.forEach(function (s2) { var L2 = layout(s2); out[s2[0]] = { desk: [L2.desk.x, L2.desk.y, L2.desk.z], exit: [L2.exit.x, L2.exit.y, L2.exit.z], cells: L2.cells.map(function (c) { return [c.x, c.y, c.z, c.yaw || 0]; }) }; }); return JSON.stringify({ stations: out }, null, 1); }
            var occ = jd().occ.map(function (o) { return o.name + ' in ' + o.st + ' cell ' + (o.cell + 1) + ', ' + left(o.until) + ' left'; });
            return (jd().player ? 'You are in jail: ' + left(jd().player.until) + ' left.\n' : '') + (occ.length ? occ.join('\n') : 'Nobody in the cells.') + '\nNPC time ' + Math.round(npcMs() / 60000) + ' min. jail here desk|exit|cell <n> | jail reset | jail export | jail free';
          };
          window.__RR_JAIL = { beforePunish: J.beforePunish, afterResurrect: J.afterResurrect };
          return J;
        })();
        C.jail = Jail;
        C.cadHook = function (box, d, $) { try { Jail.cadBind(box, d, $, drawCad); } catch (e) { log('cad v5.9', e); } };
        C.tick = function () {
          tickStops(); tickFollow();
          here = (uiOpen ? null : where());
          if (!pr) { pr = el('div'); pr.id = 'rr7-prompt'; document.body.appendChild(pr); }
          pr.style.display = here ? 'block' : 'none'; if (here) pr.textContent = here.t;
          custodyAll().forEach(function (h) {
            if (!h.rider && h.inCarW) { if (carPos(h.inCarW)) seatRider(h); else h.inCarW = null; }
            if (h.rider && window.__RR_SEAT && !window.__RR_SEAT.has(h.rider)) { h.rider = null; if (!carPos(h.inCarW)) h.inCarW = null; }
          });
          try { Jail.tick(); } catch (e) { if (!C.jerr) { C.jerr = 1; log('jail tick: ' + e.message); } }
          if (subj && subj.state === 'fled' && subj.ped && alive(subj) && d2(pedPos(subj.ped), pos()) > 160) { say('You lost ' + (subj.id ? subj.rec.name : 'the suspect') + '.'); subj.call.status = 'Unable to locate'; commit(); letGo(subj, false); subj.state = 'gone'; subj = null; tag(); }
          if (onDuty() && kitDuty !== Work.duty) { kitDuty = Work.duty; var got = []; if (!Inv.has('taser')) { Inv.give('taser', 1, null, true); got.push('taser'); } if (Inv.count('taser_cart') < 4) { Inv.give('taser_cart', 6 - Inv.count('taser_cart'), null, true); got.push('cartridges'); } if (!Inv.has('cuffs')) { Inv.give('cuffs', 1, null, true); got.push('handcuffs'); } if (got.length) toast('Duty kit issued: ' + got.join(', ') + '. Y draws the taser, I opens your inventory.', 'Police'); }
          if (!onDuty()) kitDuty = null;
          if (subj && subj.ped && !alive(subj) && subj.state !== 'invehicle' && subj.state !== 'booked') { say((subj.id ? subj.rec.name : 'The person') + ' is gone.'); subj.call.status = 'Resolved'; commit(); subj = null; tag(); }
        };
        C.key = function (e) { if (!here || e.code !== here.k) return false; here.go(); return true; };
        C.busy = function () { return !!here; };

        // ---------------- CAD / MDT ----------------
        var NAV = [['dash', 'Dashboard'], ['calls', 'Calls'], ['people', 'People search'], ['vehicles', 'Vehicle search'], ['reports', 'Reports'], ['charges', 'Charges'], ['citations', 'Citations'], ['arrests', 'Arrests and booking'], ['code', 'Penal code'], ['employee', 'Employee data'], ['help', 'Help']];
        var UNIT = ['Available', 'En Route', 'On Scene', 'Busy', 'Transporting', 'Out of Service'];
        var CALLST = ['New', 'Assigned', 'Acknowledged', 'En Route', 'On Scene', 'In Progress', 'Transporting', 'Resolved', 'Closed', 'Cancelled'];
        function newCall(cat, summary, status) { var d = cad(), c = { id: nid('CN-'), t: now(), cat: cat, summary: summary, status: status || 'New', unit: d.unit.callsign, loc: (function () { var p = pos(); return p ? Math.round(p.x) + ', ' + Math.round(p.y) : ''; })(), notes: [], people: [] }; d.calls.push(c); commit(); return c; }
        C.openCad = function (page, q) {
          if (!onDuty() && !Dev.on()) return toast('The MDT is for police and sheriff on duty (phone, Jobs).', 'CAD');
          if (cadBox) closeCad();
          cadBox = el('div'); cadBox.id = 'rr7-cad'; document.body.appendChild(cadBox);
          cadO = { name: 'cad', close: closeCad }; openUI(cadO); cadBox._page = page || 'dash'; cadBox._q = q || '';
          drawCad();
        };
        function closeCad() { if (!cadBox) return; var o = cadO; cadO = null; cadBox.remove(); cadBox = null; if (o) closeUI(o); }
        function pill(t) { var c = /Closed|Resolved|Valid|Insured|Available|Submitted/.test(t) ? 'g' : /Cancel|Suspended|None|Expired|STOLEN|WARRANT|felony|Out of/.test(t) ? 'r' : /Route|Scene|Progress|Transport|Busy|misdemeanor|Draft/.test(t) ? 'a' : 'b'; return '<span class="pl ' + c + '">' + esc(t) + '</span>'; }
        function drawCad() {
          var d = cad(), pg = cadBox._page, u = d.unit, h = '';
          var open = d.calls.filter(function (c) { return !/Closed|Resolved|Cancelled/.test(c.status); });
          var jh = Jail.cadPage(pg, d, cadBox);
          if (jh != null) { h = jh; } else if (pg === 'dash') {
            h = '<h2>Dashboard</h2><div class="cards"><div class="cd"><small>Unit</small><b>' + esc(u.callsign) + '</b>' + pill(u.status) + '</div><div class="cd"><small>Open calls</small><b>' + open.length + '</b></div><div class="cd"><small>Citations</small><b>' + d.citations.length + '</b></div><div class="cd"><small>Arrests</small><b>' + d.arrests.length + '</b></div></div>' +
              '<h3>Set status</h3><div class="row">' + UNIT.map(function (x) { return '<button class="st' + (u.status === x ? ' on' : '') + '" data-st="' + esc(x) + '">' + esc(x) + '</button>'; }).join('') + '</div>' +
              '<h3>Current subject</h3>' + (subj ? '<p>' + esc(subj.id ? subj.rec.name : 'Unidentified') + ' · ' + pill(subj.state) + (subj.stop ? ' · plate ' + esc(subj.stop.veh.plate) : '') + '</p>' : '<p class="mu">None. On foot, walk up to someone and press E. In a patrol car, press G behind a car to pull it over.</p>') +
              '<h3>Recent activity</h3>' + (d.log.slice(-8).reverse().map(function (l) { return '<p class="mu">' + esc(stamp(l.t) + ' · ' + l.what) + '</p>'; }).join('') || '<p class="mu">Nothing yet.</p>');
          } else if (pg === 'calls') {
            var sel = cadBox._call && d.calls.filter(function (c) { return c.id === cadBox._call; })[0];
            if (sel) {
              h = '<h2>' + esc(sel.id + ' · ' + sel.cat) + '</h2><p>' + esc(sel.summary) + '</p><p class="mu">Created ' + esc(stamp(sel.t)) + ' · Location ' + esc(sel.loc) + ' · Unit ' + esc(sel.unit) + '</p><p>Status ' + pill(sel.status) + '</p><div class="row">' + CALLST.map(function (x) { return '<button class="cs" data-cs="' + esc(x) + '">' + esc(x) + '</button>'; }).join('') + '</div>' +
                '<h3>Notes</h3>' + sel.notes.map(function (n) { return '<p class="mu">' + esc(stamp(n.t) + ' ' + n.by + ': ' + n.text) + '</p>'; }).join('') + '<div class="row"><input id="rr7-note" placeholder="Add a note"><button id="rr7-addnote">Add</button></div>' +
                (sel.links && sel.links.length ? '<p class="mu">Linked: ' + esc(sel.links.join(', ')) + '</p>' : '') + '<button class="bk">Back to calls</button>';
            } else {
              h = '<h2>Calls</h2><div class="row"><button id="rr7-newcall">New self-initiated call</button></div><table><tr><th>Call</th><th>Type</th><th>Summary</th><th>Status</th><th>Time</th></tr>' + d.calls.slice().reverse().slice(0, 60).map(function (c) { return '<tr class="ck" data-call="' + esc(c.id) + '"><td>' + esc(c.id) + '</td><td>' + esc(c.cat) + '</td><td>' + esc(c.summary) + '</td><td>' + pill(c.status) + '</td><td>' + esc(stamp(c.t)) + '</td></tr>'; }).join('') + '</table>' + (d.calls.length ? '' : '<p class="mu">No calls yet. Traffic stops and contacts create calls here.</p>');
            }
          } else if (pg === 'people') {
            var q1 = (cadBox._q || '').toLowerCase(), res = Object.keys(d.people).map(function (k) { return d.people[k]; }).filter(function (p) { return p.history.length && (!q1 || p.name.toLowerCase().indexOf(q1) >= 0 || p.id.toLowerCase() === q1); }).slice(-40).reverse();
            h = '<h2>People search</h2><div class="row"><input id="rr7-q" placeholder="Name or ID" value="' + esc(cadBox._q) + '"><button id="rr7-go">Search</button></div>' + (res.length ? res.map(function (p) {
              return '<div class="rec"><b>' + esc(p.name) + '</b> <span class="mu">' + esc(p.id + ' · DOB ' + p.dob + ' · ' + p.address) + '</span><br>Licence ' + pill(p.lic) + (p.warrant ? ' ' + pill('WARRANT: ' + p.warrant) : '') +
                '<div class="mu">' + p.history.slice(-5).map(esc).join('<br>') + '</div></div>'; }).join('') : '<p class="mu">No identified people' + (q1 ? ' match "' + esc(q1) + '"' : ' yet. Request ID from someone first') + '.</p>');
          } else if (pg === 'vehicles') {
            var q2 = (cadBox._q || '').toUpperCase().trim(), vr = Object.keys(d.vehicles).map(function (k) { return d.vehicles[k]; }).filter(function (v) { return !q2 || v.plate.indexOf(q2) >= 0 || v.owner.toUpperCase().indexOf(q2) >= 0; }).slice(-40).reverse();
            h = '<h2>Vehicle search</h2><div class="row"><input id="rr7-q" placeholder="Plate or owner" value="' + esc(cadBox._q) + '"><button id="rr7-go">Search</button></div>' + (vr.length ? vr.map(function (v) {
              return '<div class="rec"><b>' + esc(v.plate) + '</b> <span class="mu">' + esc(v.model) + '</span><br>Registered owner: ' + esc(v.owner) + ' · Registration ' + pill(v.reg) + ' · ' + pill(v.ins) + (v.stolen ? ' ' + pill('STOLEN') : '') + '</div>'; }).join('') : '<p class="mu">No vehicles found.</p>');
          } else if (pg === 'reports') {
            if (cadBox._new) {
              h = '<h2>New report</h2><div class="row"><select id="rr7-rt">' + ['Incident report', 'Traffic stop', 'Witness statement', 'Property / evidence log', 'Arrest / custody record'].map(function (x) { return '<option>' + x + '</option>'; }).join('') + '</select></div><input id="rr7-rtitle" placeholder="Title"><textarea id="rr7-rbody" placeholder="Narrative">' + esc(opt('rrReportDraft', '') || '') + '</textarea><div class="row"><button id="rr7-rsave">Submit report</button><button class="bk">Cancel</button></div><p class="mu">Your draft saves as you type.</p>';
            } else {
              h = '<h2>Reports</h2><div class="row"><button id="rr7-rnew">New report</button><button id="rr9-anew">New arrest report</button></div>' + Jail.dueHtml(d) + (d.reports.slice().reverse().slice(0, 40).map(function (r) { return '<div class="rec"><b>' + esc(r.id + ' · ' + r.title) + '</b> ' + pill(r.status) + '<br><span class="mu">' + esc(r.type + ' · ' + r.author + ' · ' + stamp(r.t)) + '</span><pre>' + esc(r.body) + '</pre></div>'; }).join('') || '<p class="mu">No reports yet. Bookings create an arrest report automatically.</p>');
            }
          } else if (pg === 'citations') {
            h = '<h2>Citations</h2>' + (d.citations.slice().reverse().slice(0, 50).map(function (c) { return '<div class="rec"><b>' + esc(c.id) + '</b> ' + esc(c.name) + (c.plate ? ' · ' + esc(c.plate) : '') + ' · ' + money(c.fine) + '<br><span class="mu">' + esc(c.charges.join(', ') + ' · ' + stamp(c.t)) + '</span></div>'; }).join('') || '<p class="mu">No citations yet.</p>');
          } else if (pg === 'arrests') {
            h = '<h2>Arrests and booking</h2>' + (subj && (subj.state === 'restrained' || subj.state === 'invehicle') ? '<div class="rec">In your custody: <b>' + esc(subj.rec.name) + '</b> ' + pill(subj.state) + ' <button id="rr7-book">Book now</button>' + (nearStation() ? '' : ' <span class="mu">(drive to a station first)</span>') + '</div>' : '') +
              (d.arrests.slice().reverse().slice(0, 50).map(function (a) { return '<div class="rec"><b>' + esc(a.id) + '</b> ' + esc(a.name) + ' · ' + a.days + ' day' + (a.days === 1 ? '' : 's') + ' · ' + money(a.fine) + '<br><span class="mu">' + esc(a.charges.join(', ') + ' · ' + a.station + ' · ' + stamp(a.t)) + '</span></div>'; }).join('') || '<p class="mu">No bookings yet.</p>') +
              '<h3>Stations</h3>' + STATIONS.map(function (s) { return '<p class="mu">' + esc(s[0]) + '</p>'; }).join('');
          } else if (pg === 'code') {
            h = '<h2>Penal code</h2><table><tr><th>Code</th><th>Charge</th><th>Class</th><th>Fine</th><th>Jail</th></tr>' + CODE.map(function (c) { return '<tr><td>' + c[0] + '</td><td>' + esc(c[1]) + '</td><td>' + pill(c[2]) + '</td><td>' + money(c[3]) + '</td><td>' + (c[4] ? c[4] + 'd' : '-') + '</td></tr>'; }).join('') + '</table><p class="mu">Fictional game charges.</p>';
          } else if (pg === 'employee') {
            h = '<h2>Employee data</h2><div class="rec"><label>Officer name <input id="rr7-en" value="' + esc(u.name || '') + '" placeholder="Your character name"></label><label>Call sign <input id="rr7-ec" value="' + esc(u.callsign) + '"></label><label>Rank <input id="rr7-er" value="' + esc(u.rank) + '"></label><p class="mu">Badge ' + esc(u.badge) + ' · Agency ' + esc(Work.duty ? Work.list[Work.duty].name : 'off duty') + '</p><button id="rr7-esave">Save</button></div>';
          } else {
            h = '<h2>Help</h2><p>On foot near someone: <b>E</b> opens the person menu. In a patrol car behind traffic: <b>G</b> pulls the car over, then walk to the driver and press <b>E</b>. <b>F6</b> or the phone MDT app opens this terminal. <b>Esc</b> closes the top panel. In the person menu, number keys pick an action.</p><p>Custody: Cuff, then Grab wrists and escort to your patrol car, Place in the patrol car, drive to a station, Book into jail. Searches need consent, probable cause, a warrant, or an arrest.</p><p class="mu">All records are saved in this browser only.</p>';
          }
          cadBox.innerHTML = '<div class="win"><div class="top"><span class="lg">&#9733;</span> Realism Roleplay CAD / MDT<span class="sp"></span>' + pill(u.status) + '<button class="cx">Close</button></div><div class="bd"><nav><div class="me"><b>' + esc(u.name || 'Officer') + '</b><small>' + esc(u.rank + ' · ' + u.callsign) + '</small></div>' +
            NAV.map(function (n) { return '<button data-pg="' + n[0] + '"' + (n[0] === pg ? ' class="on"' : '') + '>' + esc(n[1]) + '</button>'; }).join('') + '</nav><main>' + h + '</main></div></div>';
          var $ = function (q) { return cadBox.querySelector(q); };
          cadBox.querySelector('.cx').onclick = closeCad;
          cadBox.querySelectorAll('nav button').forEach(function (b) { b.onclick = function () { cadBox._page = b.dataset.pg; cadBox._q = ''; cadBox._call = null; cadBox._new = false; cadBox._arr = null; drawCad(); }; });
          cadBox.querySelectorAll('.st').forEach(function (b) { b.onclick = function () { u.status = b.dataset.st; commit(); audit('Unit status ' + u.status); drawCad(); }; });
          cadBox.querySelectorAll('.ck').forEach(function (b) { b.onclick = function () { cadBox._call = b.dataset.call; drawCad(); }; });
          cadBox.querySelectorAll('.cs').forEach(function (b) { b.onclick = function () { var c = d.calls.filter(function (x) { return x.id === cadBox._call; })[0]; if (c) { if (/Closed|Cancelled/.test(b.dataset.cs) && !confirm('Set ' + c.id + ' to ' + b.dataset.cs + '?')) return; c.status = b.dataset.cs; c.notes.push({ t: now(), by: u.callsign, text: 'Status ' + c.status }); commit(); audit(c.id + ' status ' + c.status); } drawCad(); }; });
          cadBox.querySelectorAll('.bk').forEach(function (b) { b.onclick = function () { cadBox._call = null; cadBox._new = false; cadBox._arr = null; drawCad(); }; });
          if ($('#rr7-addnote')) $('#rr7-addnote').onclick = function () { var t = $('#rr7-note').value.trim(), c = d.calls.filter(function (x) { return x.id === cadBox._call; })[0]; if (t && c) { c.notes.push({ t: now(), by: u.callsign, text: t }); commit(); } drawCad(); };
          if ($('#rr7-newcall')) $('#rr7-newcall').onclick = function () { var t = prompt('What is the call about?'); if (t) { newCall('Self-initiated', t, 'On Scene'); drawCad(); } };
          if ($('#rr7-go')) { var go = function () { cadBox._q = $('#rr7-q').value; drawCad(); }; $('#rr7-go').onclick = go; $('#rr7-q').onkeydown = function (e) { if (e.key === 'Enter') go(); }; }
          if ($('#rr7-rnew')) $('#rr7-rnew').onclick = function () { cadBox._new = true; drawCad(); };
          if ($('#rr7-rbody')) $('#rr7-rbody').oninput = function (e) { store.rrReportDraft = e.target.value; save(); };
          if ($('#rr7-rsave')) $('#rr7-rsave').onclick = function () { var t = $('#rr7-rtitle').value.trim(), b = $('#rr7-rbody').value.trim(); if (!t || !b) return toast('Add a title and a narrative.', 'CAD'); if (!confirm('Submit this report? Submitted reports can\'t be edited.')) return; d.reports.push({ id: nid('RPT-'), t: now(), type: $('#rr7-rt').value, title: t, body: b, author: u.callsign, status: 'Submitted', v: 1 }); store.rrReportDraft = ''; commit(); audit('Report submitted: ' + t); cadBox._new = false; drawCad(); };
          if ($('#rr7-book')) $('#rr7-book').onclick = function () { closeCad(); booking(subj); };
          C.cadHook && C.cadHook(cadBox, d, $);
          if ($('#rr7-esave')) $('#rr7-esave').onclick = function () { u.name = $('#rr7-en').value.trim(); u.callsign = $('#rr7-ec').value.trim() || u.callsign; u.rank = $('#rr7-er').value.trim() || u.rank; commit(); audit('Employee data changed'); drawCad(); };
        }
        C.css = [
          '#rr7-prompt{position:fixed;left:50%;bottom:24%;transform:translateX(-50%);z-index:9001;display:none;background:#111923ee;color:#F2F5F8;font:600 13px Inter,system-ui,sans-serif;padding:8px 14px;border-radius:8px;border:1px solid #2B3A49;pointer-events:none}',
          '#rr7-tag{position:fixed;left:12px;bottom:170px;z-index:9001;display:none;background:#111923ee;color:#A7B4C2;font:500 12px Inter,system-ui,sans-serif;padding:7px 11px;border-radius:8px;border-left:3px solid #2D8CFF}#rr7-tag b{color:#F2F5F8}',
          '#rr7-menu{position:fixed;right:6%;top:50%;transform:translateY(-50%);z-index:10045;width:280px;max-height:86vh;overflow:auto;background:#111923f2;border:1px solid #2B3A49;border-radius:10px;padding:8px;font:500 13px Inter,system-ui,sans-serif;color:#F2F5F8}',
          '#rr7-menu .hd{font-weight:800;font-size:14px;padding:6px 8px 8px;border-bottom:1px solid #2B3A49;margin-bottom:4px}#rr7-menu .hd small{display:block;color:#A7B4C2;font-weight:500;font-size:11px;margin-top:2px}',
          '#rr7-menu .gp{color:#38C7D9;font-size:10px;font-weight:700;letter-spacing:1px;text-transform:uppercase;margin:8px 8px 3px}',
          '#rr7-menu button{display:block;width:100%;text-align:left;background:#172331;border:1px solid transparent;color:#F2F5F8;border-radius:7px;padding:8px 10px;margin:3px 0;cursor:pointer;font:inherit}#rr7-menu button:hover,#rr7-menu button:focus{border-color:#2D8CFF;outline:none}#rr7-menu button[disabled]{opacity:.45;cursor:default}#rr7-menu button small{display:block;color:#E6A23C;font-size:10px}',
          '#rr7-dlg{position:fixed;left:50%;bottom:9%;transform:translateX(-50%);z-index:10045;width:min(640px,94vw);font:500 14px Inter,system-ui,sans-serif;color:#F2F5F8}#rr7-dlg .nm{font-size:22px;font-weight:800;margin-bottom:6px;text-shadow:0 2px 6px #000}#rr7-dlg .nm small{font-size:11px;color:#38C7D9;margin-left:8px;font-weight:600}',
          '#rr7-dlg .ln{background:#111923f0;border:1px solid #2B3A49;border-radius:8px;padding:12px 14px;margin-bottom:8px;line-height:1.4}#rr7-dlg .ch{max-height:42vh;overflow-y:auto;display:grid;grid-template-columns:1fr 1fr;gap:6px}#rr7-dlg button{background:#172331f0;border:1px solid #2B3A49;color:#F2F5F8;border-radius:7px;padding:9px;cursor:pointer;font:inherit;font-size:12px}#rr7-dlg button:hover{border-color:#2D8CFF}#rr7-dlg button.end{grid-column:1/-1;color:#A7B4C2}',
          '#rr7-form{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:10050;width:min(620px,95vw);max-height:90vh;overflow:auto;background:#111923;border:1px solid #2B3A49;border-radius:12px;padding:14px;color:#F2F5F8;font:500 13px Inter,system-ui,sans-serif}',
          '#rr7-form .hd{display:flex;justify-content:space-between;align-items:center;font-size:16px;font-weight:800}#rr7-form .sub{color:#A7B4C2;font-size:12px;margin:6px 0 10px}#rr7-form .ls{display:grid;grid-template-columns:1fr 1fr;gap:5px}',
          '#rr7-form label{display:block;background:#172331;border-radius:7px;padding:7px 9px;cursor:pointer;border-left:3px solid #2D8CFF}#rr7-form label.misdemeanor{border-left-color:#E6A23C}#rr7-form label.felony{border-left-color:#E05252}#rr7-form label span{display:block;color:#A7B4C2;font-size:11px}',
          '#rr7-form textarea,#rr7-cad textarea,#rr7-cad input,#rr7-cad select{width:100%;box-sizing:border-box;background:#090D13;border:1px solid #2B3A49;color:#F2F5F8;border-radius:7px;padding:8px;font:inherit;margin:8px 0}#rr7-form textarea,#rr7-cad textarea{min-height:90px}',
          '#rr7-form .ft{display:flex;justify-content:space-between;align-items:center}#rr7-form button,#rr7-cad button{background:#2D8CFF;color:#fff;border:0;border-radius:7px;padding:8px 13px;font:600 12px Inter,system-ui,sans-serif;cursor:pointer}#rr7-form .x{background:#172331}',
          '#rr7-cad{position:fixed;inset:0;z-index:10046;background:#090D13b3;display:grid;place-items:center;font:500 13px Inter,system-ui,sans-serif;color:#F2F5F8}#rr7-cad .win{width:min(1000px,96vw);height:min(640px,92vh);background:#111923;border:1px solid #2B3A49;border-radius:12px;display:flex;flex-direction:column;overflow:hidden}',
          '#rr7-cad .top{display:flex;align-items:center;gap:10px;padding:10px 14px;border-bottom:1px solid #2B3A49;font-weight:800}#rr7-cad .lg{color:#E6A23C}#rr7-cad .sp{flex:1}#rr7-cad .cx{background:#172331}',
          '#rr7-cad .bd{flex:1;display:flex;min-height:0}#rr7-cad nav{width:190px;background:#0d141d;padding:10px;overflow:auto;border-right:1px solid #2B3A49}#rr7-cad nav .me{padding:6px 6px 12px}#rr7-cad nav .me small{display:block;color:#A7B4C2}',
          '#rr7-cad nav button{display:block;width:100%;text-align:left;background:transparent;color:#A7B4C2;margin:2px 0}#rr7-cad nav button.on,#rr7-cad nav button:hover{background:#172331;color:#F2F5F8}',
          '#rr7-cad main{flex:1;overflow:auto;padding:14px 18px}#rr7-cad h2{font-size:18px;margin:0 0 10px}#rr7-cad h3{font-size:12px;color:#38C7D9;text-transform:uppercase;letter-spacing:1px;margin:14px 0 6px}#rr7-cad .mu{color:#A7B4C2}',
          '#rr7-cad .cards{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}#rr7-cad .cd{background:#172331;border-radius:9px;padding:10px}#rr7-cad .cd small{display:block;color:#A7B4C2}#rr7-cad .cd b{display:block;font-size:20px;margin:3px 0}',
          '#rr7-cad .row{display:flex;gap:6px;flex-wrap:wrap;align-items:center}#rr7-cad .row input{flex:1;min-width:160px}#rr7-cad .row .st,#rr7-cad .row .cs{background:#172331;color:#F2F5F8}#rr7-cad .row .st.on{background:#2D8CFF}',
          '#rr7-cad table{width:100%;border-collapse:collapse}#rr7-cad td,#rr7-cad th{text-align:left;padding:6px;border-bottom:1px solid #2B3A49;font-size:12px}#rr7-cad th{color:#A7B4C2}#rr7-cad .ck{cursor:pointer}#rr7-cad .ck:hover{background:#172331}',
          '#rr7-cad .rec{background:#172331;border-radius:9px;padding:10px;margin:6px 0}#rr7-cad .rec label{display:block;margin:4px 0}#rr7-cad pre{white-space:pre-wrap;font:inherit;color:#A7B4C2;margin:6px 0 0}',
          '#rr7-cad .pl{display:inline-block;border-radius:20px;padding:1px 8px;font-size:11px;font-weight:700}.pl.g{background:#55B98733;color:#55B987}.pl.r{background:#E0525233;color:#E05252}.pl.a{background:#E6A23C33;color:#E6A23C}.pl.b{background:#2D8CFF33;color:#2D8CFF}',
          '@media(max-width:700px){#rr7-cad nav{width:120px}#rr7-cad .cards{grid-template-columns:1fr 1fr}#rr7-form .ls,#rr7-dlg .ch{grid-template-columns:1fr}#rr7-menu{right:8px;width:230px}}',
          '@media(prefers-reduced-motion:reduce){#rr7-menu,#rr7-dlg,#rr7-cad{transition:none}}'
        ].join('\n');
        C.rows = function (close, show) {
          return [{ label: 'Open the CAD / MDT', sub: onDuty() ? 'Calls, people, vehicles, reports, citations, bookings' : 'Clock in as police or sheriff first', act: function () { close(); C.openCad(); } }];
        };
        C._dbg = function () { return { s: subj, actions: actions, stops: stops, where: where }; };
        C.bolt = bolt;
        C.status = function () { return subj ? (subj.id ? subj.rec.name : 'unidentified') + ': ' + subj.state : 'no subject'; };
        return C;
      })();


      // v5.7: the mechanic UI opens when you drive into a mod shop or Pay 'n' Spray (no button)
      var shopLatch = false, shopLastIn = 0, shopSlowSince = 0, garSeen = {};
      window.__RR_SHOP_TAKEOVER = opt('rrStockGarages', false) !== true;
      window.__RR_IS_MOD_GARAGE = function (g) { var n = String(g && g.name || ''); var list = opt('rrModGarages', null); if (Array.isArray(list) && list.length) return list.indexOf(n) >= 0; return /mod|mds|^lck|tfend|wheel|loco|tune/i.test(n); };
      window.__RR_GARAGE_SEEN = function (g) { var n = g && g.name; if (n && !garSeen[n]) { garSeen[n] = { type: g.type }; } };
      window.__RR_GARAGE_ENTER = function (g, kind) { shopLastIn = Date.now(); if (shopLatch || uiOpen || top != null) return; shopLatch = true; setTimeout(function () { try { Shop.open(false, true); } catch (e) { log('v5.7 shop', e); } }, 250); };
      function autoShop() {
        var v = veh(), t = Date.now();
        if (!v) { shopLatch = false; shopSlowSince = 0; return; }
        var inSite = SHOPS.some(function (s) { return near([s[1], s[2]], 14); });
        if (!inSite && t - shopLastIn > 2500) { if (!SHOPS.some(function (s) { return near([s[1], s[2]], 24); })) shopLatch = false; shopSlowSince = 0; return; }
        if (shopLatch || uiOpen || top != null || !inSite) return;
        if (speedOf(v) < 1.2) { if (!shopSlowSince) shopSlowSince = t; else if (t - shopSlowSince > 700) { shopLatch = true; Shop.open(false, true); } } else shopSlowSince = 0;
      }
      // ---------------- prompts, keys, css ----------------
      var prompt = null;
      function where() {
        if (veh()) { /* v5.7: the mechanic UI opens by itself when you drive in (autoShop) */ }
        else { var a62 = null; try { a62 = Arms.where(); } catch (e62) {} if (a62) return a62; var g63 = null; try { g63 = Gangs.where(); } catch (e63) {} if (g63) return g63;
          for (var d = 0; d < DEALERS.length; d++) if (near([DEALERS[d][1], DEALERS[d][2]], 30)) return { t: 'Press E: LIBERTY dealership (' + DEALERS[d][0] + ')', go: function () { Dealer.open(); } };
          if (Work.duty && Work.task && Work.task.order && dist2(Work.task.pt) < 35) return { t: 'Press E: take the next order', go: null }; }
        return null;
      }
      var here = null;
      function tickPrompt() {
        here = top == null ? where() : null;
        if (!prompt) { prompt = el('div'); prompt.id = 'rr6-prompt'; document.body.appendChild(prompt); }
        prompt.style.display = here ? 'block' : 'none'; if (here) prompt.textContent = here.t;
        var pp = opt('rrPendingPaint', null), v = veh(); if (pp && v) { var m = tuneOf(v); if (!m.paint) { m.paint = pp.color; saveTune(v, m); paint(v, pp.color); } store.rrPendingPaint = null; save(); }
      }
      window.addEventListener('keydown', function (e) {
        if (uiOpen || top != null || typing(e) || e.repeat) return;
        if (e.code === 'F6') { e.preventDefault(); e.stopImmediatePropagation(); Cop.openCad(); return; }
        if (e.code === 'KeyE' && Work.key(e)) { e.preventDefault(); e.stopImmediatePropagation(); return; }
        if (Cop.key(e)) { e.preventDefault(); e.stopImmediatePropagation(); return; }
        if (e.code === 'KeyE' && here && here.go) { e.preventDefault(); e.stopImmediatePropagation(); here.go(); }
      }, true);
      function styles() {
        css('rr6-css', [
          '#rr6-task{position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:9000;display:none;gap:10px;align-items:center;background:rgba(12,14,17,.85);color:#fff;font:600 12px Inter,system-ui,sans-serif;padding:8px 14px;border-radius:8px;border:1px solid rgba(131,219,98,.5);pointer-events:none}',
          '#rr6-task .ar{color:#83db62;font-size:18px;display:inline-block}#rr6-task b{color:#83db62}',
          '#rr6-prompt{position:fixed;left:50%;bottom:18%;transform:translateX(-50%);z-index:9000;display:none;background:rgba(12,14,17,.85);color:#fff;font:600 13px Inter,system-ui,sans-serif;padding:8px 14px;border-radius:6px;pointer-events:none}',
          '#rr6-order{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:10050;width:min(520px,92vw);background:rgba(12,14,17,.95);border:1px solid #83db62;border-radius:11px;padding:16px;color:#fff;font:500 13px Inter,system-ui,sans-serif}',
          '#rr6-order h3{display:flex;justify-content:space-between;margin-bottom:8px}#rr6-order small{color:#83db62}#rr6-order p span{display:inline-block;margin:2px 4px 2px 0;padding:4px 8px;border-radius:5px;background:#262a2e}#rr6-order p span.ok{background:#2f5a23;text-decoration:line-through}',
          '#rr6-order .g{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin:12px 0 8px}#rr6-order .g button{padding:10px 4px;border-radius:6px;border:1px solid rgba(255,255,255,.1);background:rgba(255,255,255,.05);color:#fff;cursor:pointer}#rr6-order .g button:hover{background:rgba(131,219,98,.2)}#rr6-order em{color:#858b91;font-size:11px}',
          // mechanic shop (template styles, scoped)
          '#rr6-mech{position:fixed;inset:0;z-index:10040;font-family:Inter,system-ui,sans-serif;color:#fff;pointer-events:none}#rr6-mech *{box-sizing:border-box}',
          '#rr6-mech .panel{pointer-events:auto;position:absolute;background:rgba(12,14,17,.91);border:1px solid rgba(255,255,255,.08);border-radius:11px;backdrop-filter:blur(15px);box-shadow:0 10px 35px rgba(0,0,0,.3)}',
          '#rr6-mech .categories{top:3.5%;left:1.5%;width:230px;max-height:76%;padding:13px;overflow-y:auto}#rr6-mech .panel-heading{display:flex;align-items:center;gap:9px}',
          '#rr6-mech .heading-icon{width:25px;height:25px;border-radius:6px;background:#83db62;color:#10150f;display:grid;place-items:center;font-weight:900}#rr6-mech .heading-text{font-size:13px;font-weight:800}',
          '#rr6-mech .panel-description{color:#858b91;font-size:10px;margin:7px 0 14px 34px}#rr6-mech .category-label{font-size:10px;font-weight:700;color:#a1a7ad;margin-bottom:10px}',
          '#rr6-mech .category-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:8px}#rr6-mech .category{position:relative;height:68px;border-radius:7px;border:1px solid rgba(255,255,255,.07);background:rgba(255,255,255,.035);color:#ddd;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:6px;cursor:pointer;transition:.2s;font-family:inherit}',
          '#rr6-mech .category:hover{background:rgba(255,255,255,.1)}#rr6-mech .category.active{background:rgba(120,213,91,.12);border:1px solid #83db62}#rr6-mech .category.soon{opacity:.45}#rr6-mech .soon-t{position:absolute;top:4px;right:5px;font-size:7px;color:#858b91;font-weight:800}',
          '#rr6-mech .category-icon{font-size:19px;color:#d7dce0}#rr6-mech .category.active .category-icon{color:#8de76b}#rr6-mech .category-name{font-size:10px;font-weight:600}',
          '#rr6-mech .order-panel{top:3.5%;right:1.5%;width:230px;min-height:235px;padding:14px}#rr6-mech .order-heading{display:flex;justify-content:space-between;align-items:center;font-size:12px;font-weight:800}#rr6-mech .order-heading-icon{color:#8cdd67;font-size:16px}',
          '#rr6-mech .order-section{font-size:10px;font-weight:700;color:#b7bdc2;margin-top:18px;display:flex;justify-content:space-between}#rr6-mech .order-section b{color:#83db62}',
          '#rr6-mech .order-item{display:flex;justify-content:space-between;gap:8px;font-size:10px;margin-top:10px;color:#ddd}#rr6-mech .order-item span:last-child{color:#86dc69}',
          '#rr6-mech .empty-cart{text-align:center;padding:27px 0;color:#626970;font-size:10px}#rr6-mech .empty-cart div{font-size:23px;margin-bottom:9px}',
          '#rr6-mech .order-bottom{border-top:1px solid rgba(255,255,255,.08);padding-top:12px;margin-top:10px}#rr6-mech .total{display:flex;justify-content:space-between;font-size:11px;font-weight:700}#rr6-mech .total strong{color:#89dc69}',
          '#rr6-mech .bottom-area{position:absolute;bottom:12px;left:50%;transform:translateX(-50%);width:min(760px,66vw);pointer-events:auto}#rr6-mech .bottom-heading{display:inline-flex;align-items:center;padding:6px 12px;background:rgba(12,14,17,.9);border-radius:6px 6px 0 0;font-size:10px;font-weight:700;color:#cbd0d4}',
          '#rr6-mech .cards{display:flex;gap:7px;overflow-x:auto;padding:0 0 5px;scrollbar-width:none}#rr6-mech .mod-card{flex:1 0 110px;min-width:110px;height:106px;position:relative;background:rgba(12,14,17,.95);border:1px solid rgba(255,255,255,.1);border-radius:9px;padding:10px;cursor:pointer;transition:.2s}',
          '#rr6-mech .mod-card:hover{background:rgba(36,42,44,.98);transform:translateY(-3px)}#rr6-mech .mod-card.selected{border:1px solid #83db62;background:rgba(32,52,30,.96)}#rr6-mech .mod-card.soonc{cursor:default;flex:0 0 260px}',
          '#rr6-mech .card-tag{font-size:7px;color:#8ee76e;font-weight:800;position:absolute;top:7px;right:7px}#rr6-mech .card-tag.inst{color:#10150f;background:#83db62;padding:1px 4px;border-radius:3px;left:7px;right:auto}',
          '#rr6-mech .card-image{height:42px;display:grid;place-items:center;font-size:25px;color:#aab0b5}#rr6-mech .sw{display:block;width:26px;height:26px;border-radius:50%;border:2px solid rgba(255,255,255,.5)}',
          '#rr6-mech .card-name{font-size:10px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:5px}#rr6-mech .card-price{color:#83db62;font-size:10px;font-weight:700;margin-top:5px}',
          '#rr6-mech .controls{position:absolute;bottom:12px;left:1.5%;display:flex;gap:8px}#rr6-mech .control{width:27px;height:27px;background:rgba(10,12,15,.85);border:1px solid rgba(255,255,255,.2);border-radius:50%;display:grid;place-items:center;font-size:10px}',
          '#rr6-mech .right-controls{position:absolute;bottom:12px;right:1.5%;display:flex;gap:8px;align-items:center;pointer-events:auto}#rr6-mech .purchase{border:none;border-radius:5px;background:#83db62;color:#10150f;padding:11px 16px;font-size:10px;font-weight:800;cursor:pointer}#rr6-mech .purchase:hover{background:#a0f47e}',
          '#rr6-mech .exit{background:rgba(12,14,17,.9);border:1px solid rgba(255,255,255,.12);border-radius:5px;color:#fff;padding:11px;font-size:10px;cursor:pointer}',
          '#rr6-mech .notification,#rr6-deal .notification{position:absolute;top:20px;left:50%;transform:translateX(-50%);background:rgba(12,14,17,.95);border:1px solid #83db62;border-radius:7px;padding:12px 20px;font-size:12px;opacity:0;transition:.2s;pointer-events:none;z-index:10}#rr6-mech .notification.show,#rr6-deal .notification.show{opacity:1}',
          // dealership (template styles, scoped)
          '#rr6-deal{position:fixed;inset:0;z-index:10040;background:#19191e;color:#fff;font-family:Inter,system-ui,sans-serif}#rr6-deal *{box-sizing:border-box}#rr6-deal button{font-family:inherit;cursor:pointer}',
          '#rr6-deal .dealership{position:relative;width:100%;height:100%;padding:20px 4.5% 0;display:flex;flex-direction:column;overflow:hidden}#rr6-deal .dealership::after{content:"";position:absolute;bottom:0;left:0;width:100%;height:20%;background:#ffc83d;z-index:0}',
          '#rr6-deal .header{height:65px;flex-shrink:0;display:flex;justify-content:center;align-items:center;position:relative;z-index:2}#rr6-deal .logo{display:flex;align-items:center;gap:9px;font-size:18px;font-weight:900;letter-spacing:1px;position:absolute;left:0}',
          '#rr6-deal .logo-mark{width:27px;height:27px;background:#ffc83d;clip-path:polygon(0 0,42% 0,100% 75%,55% 100%)}#rr6-deal .tabs button{background:transparent;border:0;color:#85858e;font-weight:800;font-size:11px;letter-spacing:1px;padding:8px 14px;border-bottom:2px solid transparent}#rr6-deal .tabs button.on{color:#fff;border-color:#ffc83d}',
          '#rr6-deal .header-right{position:absolute;right:0;display:flex;align-items:center;gap:17px}#rr6-deal .balance{font-size:12px;font-weight:700}#rr6-deal .balance small{display:block;font-size:8px;color:#888;margin-bottom:4px}',
          '#rr6-deal .close{background:#292a30;border:1px solid #444;color:#fff;padding:9px 13px;border-radius:5px;font-size:10px}',
          '#rr6-deal .showcase{position:relative;flex:1;min-height:0;margin:8px 0 10px;border-radius:12px;overflow:hidden;background:linear-gradient(90deg,rgba(0,0,0,.8),transparent 45%),linear-gradient(0deg,#171b20,#3c4143 45%,#1b2426);z-index:1}',
          '#rr6-deal .environment{position:absolute;inset:0;background:linear-gradient(90deg,transparent 65%,rgba(0,0,0,.45)),radial-gradient(ellipse at 48% 35%,#a7a29a 0%,#4a4b4b 35%,#222a2b 75%)}',
          '#rr6-deal .environment::before{content:"";position:absolute;inset:0;background:repeating-linear-gradient(90deg,transparent 0 70px,rgba(10,12,15,.25) 71px 76px);opacity:.5}#rr6-deal .environment::after{content:"";position:absolute;bottom:0;left:0;width:100%;height:45%;background:linear-gradient(0deg,#16191c,transparent)}',
          '#rr6-deal .car-stage{position:absolute;left:230px;right:0;top:0;bottom:95px;display:flex;justify-content:center;align-items:center}#rr6-deal .car-image{width:min(72%,650px);aspect-ratio:16/9;display:flex;align-items:center;justify-content:center;position:relative}',
          '#rr6-deal .car-image svg{width:100%;filter:drop-shadow(0 22px 17px rgba(0,0,0,.6))}#rr6-deal .car-image svg path[data-paint]{transition:fill .3s}#rr6-deal .vehicle-shadow{position:absolute;bottom:18%;left:15%;width:70%;height:35px;background:#000;filter:blur(22px);border-radius:50%}',
          '#rr6-deal .config{position:absolute;top:20px;left:18px;bottom:105px;width:205px;background:rgba(13,15,18,.91);border:1px solid rgba(255,255,255,.1);border-radius:9px;padding:13px;z-index:3;overflow-y:auto}',
          '#rr6-deal .config-heading{display:flex;justify-content:space-between;align-items:center}#rr6-deal .config-heading strong{font-size:12px}#rr6-deal .config-heading span{color:#ffc83d;font-size:10px}#rr6-deal .config-sub{color:#777c84;font-size:9px;margin:5px 0 15px}',
          '#rr6-deal .field{margin-bottom:12px}#rr6-deal .field-label{display:flex;justify-content:space-between;font-size:9px;color:#c3c5ca;margin-bottom:7px}#rr6-deal .field-label span:last-child{color:#ffc83d}',
          '#rr6-deal .bar{height:3px;background:#33363c;border-radius:2px}#rr6-deal .bar i{display:block;height:100%;background:#ffc83d;border-radius:2px}',
          '#rr6-deal .colors{display:flex;gap:7px;flex-wrap:wrap;margin:12px 0}#rr6-deal .swatch{width:16px;height:16px;border-radius:50%;border:1px solid rgba(255,255,255,.5);cursor:pointer}#rr6-deal .swatch.active{outline:2px solid #ffc83d;outline-offset:3px}',
          '#rr6-deal .vehicle-price{border-top:1px solid #33363c;padding-top:12px;margin-top:12px}#rr6-deal .price-label{color:#8d9299;font-size:9px}#rr6-deal .price{font-size:19px;font-weight:800;margin:6px 0 10px}',
          '#rr6-deal .buy{width:100%;padding:10px;border:none;background:#ffc83d;color:#191919;font-size:10px;font-weight:900;border-radius:3px}#rr6-deal .buy:hover{background:#ffe083}',
          '#rr6-deal .vehicle-info{position:absolute;top:23px;right:20px;text-align:right;z-index:2}#rr6-deal .vehicle-info .stock{color:#ffc83d;font-size:9px;letter-spacing:2px;font-weight:800}#rr6-deal .vehicle-info h1{font-size:26px;font-weight:900;margin:7px 0}#rr6-deal .vehicle-info p{font-size:10px;color:#c3c6c8}',
          '#rr6-deal .inventory{position:absolute;bottom:0;left:0;right:0;height:92px;background:rgba(12,14,17,.96);display:flex;gap:7px;padding:7px;overflow-x:auto;scrollbar-width:none;z-index:4}',
          '#rr6-deal .vehicle-card{flex:1;min-width:110px;max-width:150px;border:1px solid transparent;background:#202228;border-radius:5px;padding:7px;cursor:pointer;transition:.2s}#rr6-deal .vehicle-card:hover{background:#303139}#rr6-deal .vehicle-card.active{border-color:#ffc83d;background:#30302a}',
          '#rr6-deal .mini-car{height:39px;display:flex;justify-content:center;align-items:center;font-size:28px}#rr6-deal .vehicle-card h3{font-size:9px;font-weight:700;margin-top:3px}#rr6-deal .vehicle-card p{color:#ffc83d;font-size:10px;font-weight:800;margin-top:4px}',
          '#rr6-deal .notification{top:85px;border-color:#ffc83d;background:#202228}',
          '@media(max-width:700px){#rr6-mech .categories{width:150px;left:8px}#rr6-mech .order-panel{width:155px;right:8px}#rr6-mech .bottom-area{width:95vw;bottom:48px}#rr6-deal .config{width:150px;left:8px}#rr6-deal .car-stage{left:130px}#rr6-deal .tabs{display:none}}'
        ].join('\n'));
      }

      W6.cmd = function (c, p) {
        if (c === 'coords') { print(p[1] === 'copy' ? (function () { var me = pos(); if (!me) return 'No position yet.'; var t = me.x.toFixed(2) + ', ' + me.y.toFixed(2) + ', ' + me.z.toFixed(2); try { navigator.clipboard.writeText(t); } catch (e) {} return 'Copied: ' + t; })() : Extra.toggleCoords(p[1] === 'on' ? true : p[1] === 'off' ? false : null)); return true; }
        if (c === 'keys' || c === 'controls') { print((window.__RR_KEYS ? window.__RR_KEYS() : []).map(function (k) { return k.key + ': ' + k.what; }).join('\n')); return true; }
        if (c === 'street' && U.v73) { print(U.v73.streetCmd(p)); return true; }
        if (c === 'mem' && U.v73) { print(U.v73.mem()); return true; }
        if (c === 'drive' && U.v74) { print(U.v74.drive(p[1])); return true; }
        if (c === 'susp' && p[1] && U.v74 && p[1] !== 'on' && p[1] !== 'off') { print(U.v74.susp(p[1])); return true; }
        if (c === 'memsaver' && U.v74) { print(U.v74.memSaver(p[1] !== 'off')); return true; }
        if (c === 'terrainpause') { store.rrNoTerrainPause = p[1] === 'on' ? false : true; save(); return print(p[1] === 'on' ? 'The game pauses again while terrain loads (old behaviour). Reload to apply.' : 'Terrain loads without pausing.'), true; }
        if (c === 'jail') { print(Cop.jail.cmd(p)); return true; }
        if (c === 'gang' || c === 'gangs' || c === 'territory') { var g63 = Gangs.cmd(c === 'territory' ? ['gang', 'where'] : p); if (g63) print(g63); return true; }
        if (c === 'fp' || c === 'firstperson') { print(FPV.cmd(p)); return true; }
        if (c === 'combat' || c === 'gore' || c === 'aim') { print(V96.cmd(c === 'combat' ? p : ['combat', c === 'gore' ? 'gore' : 'shoulder'].concat(p.slice(1)))); return true; }
        if (c === 'lights' || c === 'headlights') { print(VL.cmd(p)); return true; }
        if (c === 'sun') { print(Sun.status()); return true; }
        if (c === 'gunstore' || c === 'ammunation') { if (!Dev.on()) { print('Walk up to an Ammu-Nation door and press E .'); return true; } Term.close(); Arms.openStore(p[1] === 'street' ? 'street' : 'legal'); return true; }
        if (c === 'weapons' || c === 'weapon' || c === 'npcs' || c === 'npc') { print(Arms.cmd(p)); return true; }
        if (c === 'light' || c === 'flashlight') { Arms.toggleLight(); return true; }
        if (c === 'playermodel' || c === 'model') { print(PModel.status()); return true; }
        if (c === 'marker' || c === 'markers') { print(Marks.cmd(p)); return true; }
        if (c === 'spawnpoint' || c === 'spawn') { print(Extra.spawnCmd(p)); return true; }
        if (c === 'hud' && (p[1] === 'stock' || p[1] === 'custom')) { print(Extra.setStock(p[1] === 'stock')); return true; }
        if (c === 'config' && p[1] === 'reload') { GameCfg.load().then(function () { return GameCfg.loadExtra(); }).then(function () { print([GameCfg.err || 'custom/game.json reloaded.', GameCfg.mErr, GameCfg.sErr, GameCfg.pErr].filter(Boolean).join('\n') + '\nAlso re-read: markers.json, spawn.json, player.json'); }); return true; }
        if (c === 'work' || c === 'jobs') {
          var s = p[1];
          if (s === 'join' || s === 'clockin') Work.clockIn(p[2]);
          else if (s === 'quit' || s === 'clockout') Work.clockOut();
          else if (s === 'status') print(Work.duty ? 'On duty: ' + Work.list[Work.duty].name + ', earned ' + money(Work.earned) : 'Off duty.');
          else print('Jobs: ' + Object.keys(Work.list).map(function (k) { return k + ' (' + Work.list[k].name + ')'; }).join(', ') + '\nwork join <id> | work quit | work status (or open the Jobs app on the phone)');
          return true;
        }
        if (c === 'drift') { store.rrDrift = p[1] !== 'off'; save(); print('Drift physics ' + (store.rrDrift ? 'on' : 'off')); return true; }
        if (c === 'suspension' || c === 'susp') { store.rrSusp = p[1] !== 'off'; save(); if (!store.rrSusp) Drive.reset(); print('Suspension sim ' + (store.rrSusp ? 'on' : 'off')); return true; }
        if (c === 'lighting' || c === 'grade') { if (!Grade.set(p[1])) print('lighting ' + Grade.list.join('|') + ' (now ' + opt('rrGrade', 'natural') + ')'); else print('Lighting: ' + p[1]); return true; }
        if (c === 'shop' || c === 'mechshop' || c === 'lscustoms') { Term.close(); Shop.open(Dev.on()); return true; }
        if (c === 'dealer' || c === 'dealership') { Term.close(); Dealer.open(Dev.on()); return true; }
        if (c === 'cad' || c === 'mdt') { Term.close(); Cop.openCad(p[1]); return true; }
        if (c === 'pullover' || c === 'stop') { Term.close(); Cop.pullOver(); return true; }
        if (c === 'cop') { if (p[1] === 'reset') { print(Cop.reset()); return true; } print('Police: ' + Cop.status() + (window.__RR2 ? '' : ' (engine bridge missing: run the v5.8 installer)') + (window.__RR_SEAT ? '' : ' (back-seat bridge missing: run the v5.8 installer)') + '\ncop reset clears a stuck contact'); return true; }
        if (c === 'inv' || c === 'inventory') { Inv.cmd(p); return true; }
        if (c === 'taser') { Inv.taser.toggle(); return true; }
        if (c === 'garages') {
          if (p[1] === 'stock' || p[1] === 'custom') { store.rrStockGarages = p[1] === 'stock'; save(); window.__RR_SHOP_TAKEOVER = p[1] !== 'stock'; print('Garages: ' + (p[1] === 'stock' ? 'original Pay n Spray and mod shops' : 'new mechanic UI')); }
          else if (p[1] === 'mod' && p[2]) { var ml = opt('rrModGarages', []) || []; if (ml.indexOf(p[2]) < 0) ml.push(p[2]); store.rrModGarages = ml; save(); print('Mod garages: ' + ml.join(', ')); }
          else print('Garages seen: ' + (Object.keys(garSeen).map(function (k) { return k + ' (type ' + garSeen[k].type + ')'; }).join(', ') || 'none yet, drive into one') + '\ngarages custom|stock | garages mod <name>');
          return true;
        }
        if (c === 'npctalk') { store.rrNpcTalk = p[1] !== 'off'; save(); print('Talking to people ' + (store.rrNpcTalk ? 'on' : 'off')); return true; }
        return false;
      };
      // ---------------- v5.9: custom/game.json (spawn point, markers, jail layout) ----------------
      var GameCfg = { data: {}, err: null, loaded: false };
      function jget(f) { return fetch('./custom/' + f, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('custom/' + f + ' not found (' + r.status + ')'); return r.json(); }); }
      GameCfg.loadExtra = function () {
        return Promise.all([
          jget('markers.json').then(function (j) { GameCfg.markers = j && typeof j === 'object' ? j : {}; GameCfg.mErr = null; }, function (e) { GameCfg.markers = {}; GameCfg.mErr = /not found/.test(e.message) ? null : 'custom/markers.json: ' + e.message; }),
          jget('spawn.json').then(function (j) { GameCfg.spawn = j && typeof j === 'object' ? j : null; GameCfg.sErr = null; }, function (e) { GameCfg.spawn = null; GameCfg.sErr = /not found/.test(e.message) ? null : 'custom/spawn.json: ' + e.message; }),
          jget('player.json').then(function (j) { GameCfg.player = j && typeof j === 'object' ? j : null; GameCfg.pErr = null; }, function (e) { GameCfg.player = null; GameCfg.pErr = /not found/.test(e.message) ? null : 'custom/player.json: ' + e.message; }),
          jget('weapons.json').then(function (j) { GameCfg.weapons = j && typeof j === 'object' ? j : null; Arms.err = null; }, function (e) { GameCfg.weapons = null; Arms.err = /not found/.test(e.message) ? null : 'custom/weapons.json: ' + e.message; }),
          jget('npcs.json').then(function (j) { GameCfg.npcs = j && typeof j === 'object' && Array.isArray(j.npcs) ? j : null; Arms.nErr = j && !Array.isArray(j.npcs) ? 'custom/npcs.json: no "npcs" list' : null; }, function (e) { GameCfg.npcs = null; Arms.nErr = /not found/.test(e.message) ? null : 'custom/npcs.json: ' + e.message; }),
          jget('gangs.json').then(function (j) { GameCfg.gangs = j && typeof j === 'object' ? j : null; Gangs.err = null; }, function (e) { GameCfg.gangs = null; Gangs.err = /not found/.test(e.message) ? null : 'custom/gangs.json: ' + e.message; })
        ]).then(function () { try { Gangs.loaded(GameCfg.gangs); } catch (e) {} try { Arms.loaded(GameCfg.weapons, GameCfg.npcs); } catch (e) {} GameCfg.extraLoaded = true; try { Marks.rebuild(); } catch (e) {} try { PModel.reload(); } catch (e) {} try { Sun.cfg(); } catch (e) {} try { Traffic.apply(GameCfg.data); } catch (e) {} });
      };
      GameCfg.load = function () {
        GameCfg.loadExtra();
        return fetch('./custom/game.json', { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('custom/game.json not found (' + r.status + ')'); return r.json(); })
          .then(function (j) { GameCfg.data = j && typeof j === 'object' ? j : {}; GameCfg.err = null; GameCfg.loaded = true; try { Marks.rebuild(); Cop.jail.rebuild(); } catch (e) {} return GameCfg.data; },
            function (e) { GameCfg.err = e.message; GameCfg.loaded = true; GameCfg.data = {}; return {}; });
      };

      // ---------------- v6.1: map markers, HARD-CONFIGURED in custom/markers.json (like custom/vehicles.json) ----------------
      // Each marker slot sets where it is, how it looks and the window it opens (title, text, image, buttons).
      // Players cannot add, move or edit markers in game; "marker here" only prints a line to paste into the file.
      var Marks = (function () {
        var M = {}, meshes = {}, box = null, boxO = null, openM = null, t0 = performance.now();
        function T3() { var x = window.__RR; return x && x.THREE; }
        function num(v, d) { v = +v; return isFinite(v) ? v : d; }
        function norm(m, i, src) {
          var u = m.ui && typeof m.ui === 'object' ? m.ui : {};
          return { key: src + i + ':' + (m.id || m.name || i), id: String(m.id || ''), name: String(m.name || m.id || 'Marker ' + (i + 1)).slice(0, 60), x: +m.x, y: +m.y, z: +m.z, r: num(m.radius != null ? m.radius : m.r, 2.5), color: m.color,
            style: String(m.style || 'cylinder'), show: num(m.showDistance, 250), prompt: String(m.prompt || 'E: open {name}'), height: num(m.height, 1.3), onFoot: m.vehicleAllowed !== true, ui: u, cfg: src };
        }
        function cfgList() {
          var out = [], f = GameCfg.markers && Array.isArray(GameCfg.markers.markers) ? GameCfg.markers.markers : [];
          f.forEach(function (m, i) { if (m && m.enabled !== false && isFinite(+m.x) && isFinite(+m.y) && isFinite(+m.z) && !(+m.x === 0 && +m.y === 0)) out.push(norm(m, i, 'f')); });
          var g = GameCfg.data && Array.isArray(GameCfg.data.markers) ? GameCfg.data.markers : [];
          g.forEach(function (m, i) { if (m && m.enabled !== false && isFinite(+m.x) && isFinite(+m.y) && isFinite(+m.z)) out.push(norm(m, i, 'g')); });
          return out;
        }
        M.all = cfgList;
        function colorOf(m) { var c = String(m.color || '').replace('#', ''); return /^[0-9a-fA-F]{6}$/.test(c) ? parseInt(c, 16) : 0xffd23f; }
        function build(m) {
          var T = T3(), sc = scene(); if (!T || !sc || m.style === 'none') return null;
          var g = new T.Group(), col = colorOf(m), rad = Math.max(0.3, Math.min(m.r * 0.3, 3)), h = m.height;
          if (m.style === 'cylinder') { var cyl = new T.Mesh(new T.CylinderGeometry(rad, rad, h, 24, 1, true), new T.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.28, side: T.DoubleSide, depthWrite: false })); cyl.position.y = h / 2; g.add(cyl); }
          if (m.style !== 'arrow') { var ring = new T.Mesh(new T.TorusGeometry(rad, 0.04, 8, 32), new T.MeshBasicMaterial({ color: col })); ring.rotation.x = Math.PI / 2; ring.position.y = 0.04; g.add(ring); }
          var arrow = new T.Mesh(new T.ConeGeometry(0.18, 0.32, 12), new T.MeshBasicMaterial({ color: col })); arrow.rotation.x = Math.PI; arrow.position.y = h + 0.6; g.add(arrow); g.userData.arrow = arrow;
          g.position.set(m.x, m.z, -m.y); sc.add(g); return g;
        }
        M.rebuild = function () { Object.keys(meshes).forEach(function (k) { var g = meshes[k]; if (g && g.parent) g.parent.remove(g); delete meshes[k]; }); };
        M.tick = function () {
          var me = pos(); if (!me) return; var L = M.all(), keys = {}, tt = (performance.now() - t0) / 1000;
          L.forEach(function (m) { keys[m.key] = 1; var d = Math.hypot(me.x - m.x, me.y - m.y); if (d < m.show && !meshes[m.key]) { var g = build(m); if (g) meshes[m.key] = g; } else if (d > m.show + 50 && meshes[m.key]) { var g2 = meshes[m.key]; rrFree(g2); delete meshes[m.key]; }
            var g3 = meshes[m.key]; if (g3 && g3.userData.arrow) { g3.userData.arrow.position.y = m.height + 0.6 + Math.sin(tt * 2.4) * 0.12; g3.userData.arrow.rotation.y = tt; } });
          Object.keys(meshes).forEach(function (k) { if (!keys[k]) { var g = meshes[k]; rrFree(g); delete meshes[k]; } });
          if (openM) { var dd = Math.hypot(me.x - openM.x, me.y - openM.y); if (dd > openM.r + 2) M.close(); }
        };
        function nearest() { var me = pos(), b = null, bd = 1e9; if (!me) return null; var inCar = !!veh(); M.all().forEach(function (m) { if (inCar && m.onFoot) return; var d = Math.hypot(me.x - m.x, me.y - m.y); if (d < m.r && Math.abs(me.z - 1 - m.z) < 3 && d < bd) { bd = d; b = m; } }); return b; }
        M.prompt = function () { var m = nearest(); return m ? { t: m.prompt.replace('{name}', m.name), k: 'KeyE', go: function () { M.open(m); } } : null; };
        function safeUrl(u) { u = String(u || ''); if (/^https:\/\//.test(u)) return u; if (/^[A-Za-z0-9_\-\/.]+\.(png|jpe?g|webp|gif|svg)$/i.test(u) && u.indexOf('..') < 0) return './custom/' + u.replace(/^\/+/, ''); return ''; }
        function color(c, d) { return /^#[0-9a-fA-F]{3,8}$/.test(String(c || '')) ? c : d; }
        function act(a, m) {
          var t = String(a.action || 'close'), v = a.value;
          if (t === 'close') return M.close();
          if (t === 'toast') return toast(String(v || ''), m.name);
          if (t === 'teleport' && v && isFinite(+v.x)) { M.close(); if (isFinite(+v.area) && +v.area > 0) enterArea(+v.x, +v.y, +v.z, v.heading, +v.area); else { tp(+v.x, +v.y, +v.z + 0.15); if (v.heading != null) setTimeout(function () { face(+v.heading); }, 120); } return; }
          if (t === 'command') { M.close(); return Term.run(String(v || '')); }
          if (t === 'money' && isFinite(+v)) { var n = Math.round(+v); if (n < 0 && (getMoney() || 0) < -n) return toast('Not enough cash (' + money(-n) + ').', m.name); addMoney(n); return toast((n >= 0 ? '+' : '-') + money(Math.abs(n)), m.name); }
          if (t === 'give' && v) { var id = typeof v === 'string' ? v : v.id; if (Inv.give(id, (v && v.n) || 1)) toast('Got ' + ((Inv.def(id) || {}).name || id) + '.', m.name); return; }
          if (t === 'heal') { var p0 = player(); if (p0) p0.health = Math.max(p0.health || 0, isFinite(+v) ? +v : 100); return toast('Health restored.', m.name); }
          if (t === 'armour') { var p1 = player(); if (p1) p1.armour = Math.max(p1.armour || 0, isFinite(+v) ? +v : 100); return toast('Armour on.', m.name); }
          if (t === 'page' && isFinite(+v)) { paint(m, +v); return; }
        }
        function paint(m, page) {
          var u = m.ui, pages = Array.isArray(u.pages) && u.pages.length ? u.pages : [{ sections: u.sections || [] }], pg = pages[Math.max(0, Math.min(pages.length - 1, page || 0))] || {};
          var acc = color(u.accent, '#ffd23f'), bg = color(u.background, 'rgba(12,14,17,.95)');
          box.style.setProperty('--acc', acc); box.style.background = bg; box.style.width = 'min(' + Math.max(280, Math.min(1100, num(u.width, 560))) + 'px,94vw)';
          var html = '<div class="hd"><b>' + esc(u.title || m.name) + '</b><small>' + esc(u.subtitle != null ? u.subtitle : '') + '</small><button class="x">' + esc(u.closeLabel || 'Close') + '</button></div><div class="bd">';
          if (pg.title) html += '<h3>' + esc(pg.title) + '</h3>';
          var btns = [];
          (Array.isArray(pg.sections) ? pg.sections : []).forEach(function (sct, i) {
            if (!sct) return; var ty = sct.type || 'text';
            if (ty === 'text') html += '<p>' + esc(sct.text || '').replace(/\n/g, '<br>') + '</p>';
            else if (ty === 'heading') html += '<h4>' + esc(sct.text || '') + '</h4>';
            else if (ty === 'image') { var su = safeUrl(sct.src); if (su) html += '<img alt="" src="' + su.replace(/"/g, '&quot;') + '" style="max-height:' + num(sct.height, 180) + 'px">'; }
            else if (ty === 'divider') html += '<hr>';
            else if (ty === 'list') html += '<ul>' + (Array.isArray(sct.items) ? sct.items : []).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>';
            else if (ty === 'stat') html += '<div class="st"><span>' + esc(sct.label || '') + '</span><b>' + esc(sct.value != null ? sct.value : '') + '</b></div>';
            else if (ty === 'button') { btns.push(sct); html += '<button class="ab" data-b="' + (btns.length - 1) + '" style="' + (sct.color ? 'background:' + color(sct.color, acc) : '') + '">' + esc(sct.label || 'OK') + (sct.price ? ' <i>' + money(+sct.price) + '</i>' : '') + '</button>'; }
          });
          html += '</div><div class="ft">' + esc(u.footer || 'E or Esc closes') + (pages.length > 1 ? ' | page ' + ((page || 0) + 1) + ' of ' + pages.length : '') + '</div>';
          box.innerHTML = html; box.querySelector('.x').onclick = M.close;
          box.querySelectorAll('.ab').forEach(function (b) { b.onclick = function () { var a = btns[+b.dataset.b]; if (!a) return; if (a.price && +a.price > 0) { if ((getMoney() || 0) < +a.price) return toast('Not enough cash (' + money(+a.price) + ').', m.name); addMoney(-a.price); } act(a, m); }; });
        }
        M.open = function (m) {
          if (performance.now() - (M.shut || 0) < 350) return; M.close(); openM = m; box = el('div'); box.id = 'rr9-mk'; document.body.appendChild(box);
          paint(m, 0); boxO = { name: 'marker', close: M.close, key: function (e) { if (e.code === 'KeyE') M.close(); } }; openUI(boxO);
        };
        M.close = function () { if (!box) return; var o = boxO; boxO = null; box.remove(); box = null; openM = null; M.shut = performance.now(); if (o) closeUI(o); };
        M.isOpen = function () { return !!box; };
        M.cmd = function (p) {
          var a = p[1], me = pos();
          if (a === 'here' || a === 'add') { if (!me) return 'No player position yet.'; return 'Paste this into a slot in custom/markers.json (markers can only be added in that file):\n"x": ' + me.x.toFixed(2) + ', "y": ' + me.y.toFixed(2) + ', "z": ' + (me.z - 1).toFixed(2); }
          if (a === 'tp' && Dev.on()) { var n = (+p[2] || 1) - 1, all = M.all(); if (!all[n]) return 'No marker ' + (n + 1) + '.'; tp(all[n].x, all[n].y, all[n].z + 1); return 'Teleported to ' + all[n].name + '.'; }
          var all2 = M.all(); return (all2.length ? all2.map(function (m, i) { return (i + 1) + '. ' + m.name + ' (' + m.x.toFixed(1) + ', ' + m.y.toFixed(1) + ', ' + m.z.toFixed(1) + ')' + (m.cfg === 'g' ? ' [game.json]' : ''); }).join('\n') : 'No markers enabled in custom/markers.json yet.') +
            '\nMarkers are set only in custom/markers.json. marker here prints your position to paste | config reload re-reads the file' + (GameCfg.mErr ? '\n' + GameCfg.mErr : '');
        };
        return M;
      })();

      // ---------------- v5.9: coordinates readout, spawn point, the game's own HUD hidden ----------------
      var Extra = (function () {
        var E = {}, xyz = null, topBox = null, spawned = false, readyAt = 0, fistHtml = '', lastSrc = '';
        E.css = ['#rr9-xyz{position:fixed;left:10px;top:10px;z-index:9991;pointer-events:none;background:rgba(0,0,0,.55);color:#e6ffe0;font:600 12px ui-monospace,Consolas,monospace;padding:5px 9px;border-radius:6px;letter-spacing:.02em;display:none}',
          '#rr9-xyz b{color:#83db62;font-weight:700}',
          'body.rr9-nostock .game-ui .status{display:none!important}',
          '#rr9-top{position:fixed;right:22px;top:14px;z-index:9990;pointer-events:none;display:none;align-items:center;gap:12px}',
          '#rr9-top .clk{font-family:"Pricedown",Impact,sans-serif;font-size:30px;color:#fff;text-shadow:2px 2px 0 #000}',
          '#rr9-top .wp{width:50px;position:relative}#rr9-top .wp .ic{width:46px;height:46px;margin:0 auto;border:2px solid rgba(255,255,255,.75);border-radius:10px;background:rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;overflow:hidden}',
          '#rr9-top .wp img,#rr9-top .wp svg{max-width:40px;max-height:40px;width:40px;height:40px}#rr9-top .wp .am{position:absolute;right:4px;bottom:2px;color:#fff;font:700 11px sans-serif;text-shadow:1px 1px 0 #000}#rr9-top .wp .nm{display:none}',
          '#rr9-mk{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:10060;width:min(560px,92vw);min-height:260px;display:flex;flex-direction:column;background:rgba(12,14,17,.95);border:1px solid rgba(255,210,63,.6);border-radius:12px;color:#fff;font:500 13px Inter,system-ui,sans-serif}',
          '#rr9-mk .hd{display:flex;align-items:center;gap:10px;padding:12px 14px;border-bottom:1px solid rgba(255,255,255,.08)}#rr9-mk .hd b{font-size:16px}#rr9-mk .hd small{flex:1;color:#9aa}#rr9-mk .x{background:#23272b;color:#fff;border:1px solid rgba(255,255,255,.15);border-radius:6px;padding:5px 10px;cursor:pointer}',
          '#rr9-mk .bd{flex:1;padding:10px 16px;overflow:auto;max-height:64vh}#rr9-mk .ft{padding:8px 14px;color:#667;font-size:11px}#rr9-mk{border-color:var(--acc,#ffd23f)!important}',
          '#rr9-mk h3{margin:4px 0 8px;font-size:18px;color:var(--acc,#ffd23f)}#rr9-mk h4{margin:10px 0 6px;font-size:13px;letter-spacing:.06em;text-transform:uppercase;color:var(--acc,#ffd23f)}#rr9-mk p{margin:6px 0;line-height:1.45;color:#dfe3e8}#rr9-mk img{display:block;max-width:100%;border-radius:8px;margin:8px 0;object-fit:cover}#rr9-mk hr{border:0;border-top:1px solid rgba(255,255,255,.1);margin:10px 0}#rr9-mk ul{margin:6px 0;padding-left:18px;color:#dfe3e8}#rr9-mk .st{display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid rgba(255,255,255,.06)}#rr9-mk .ab{display:block;width:100%;margin:8px 0 0;padding:10px 12px;border:0;border-radius:8px;background:var(--acc,#ffd23f);color:#111;font:700 14px sans-serif;cursor:pointer;text-align:left}#rr9-mk .ab i{float:right;font-style:normal;opacity:.75}#rr9-mk .ab:hover{filter:brightness(1.1)}',
          '#rr9-jt{position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:9995;display:none;pointer-events:none;background:rgba(120,10,10,.85);color:#fff;font:800 13px sans-serif;letter-spacing:.12em;padding:6px 14px;border-radius:8px}#rr9-jt b{margin-left:10px;font-size:16px;letter-spacing:0}',
          '#rr9-busted{position:fixed;inset:0;z-index:10080;background:rgba(0,0,0,.82);color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;font:600 16px sans-serif}#rr9-busted .t{font:64px "Pricedown",Impact,sans-serif;color:#4a90e2;text-shadow:3px 3px 0 #000}#rr9-busted .s{color:#aab;margin-bottom:14px}#rr9-busted p{margin:4px}',
          '#rr9-book{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:10060;width:min(880px,96vw);max-height:90vh;overflow:auto;background:rgba(12,14,17,.97);border:1px solid rgba(74,144,226,.7);border-radius:12px;color:#fff;font:500 13px Inter,system-ui,sans-serif;padding:14px}',
          '#rr9-book .hd{display:flex;align-items:center;gap:10px;font-weight:800;font-size:17px;margin-bottom:10px}#rr9-book .hd small{flex:1;color:#8ab4f8;font-size:12px}#rr9-book .x{background:#23272b;color:#fff;border:1px solid rgba(255,255,255,.15);border-radius:6px;padding:5px 10px;cursor:pointer}',
          '#rr9-book .steps{display:grid;grid-template-columns:1fr 1fr;gap:10px}#rr9-book section{background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);border-radius:9px;padding:10px}#rr9-book section.done{border-color:rgba(131,219,98,.55)}#rr9-book section.rep{grid-column:1/3}',
          '#rr9-book h4{margin:0 0 8px;font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:#9ab}#rr9-book section.done h4{color:#83db62}#rr9-book button{background:#1d6fd6;color:#fff;border:0;border-radius:6px;padding:7px 12px;cursor:pointer;font-weight:700}#rr9-book button:disabled{background:#333;color:#888;cursor:default}',
          '#rr9-book .bar{height:6px;background:rgba(255,255,255,.1);border-radius:3px;margin-top:8px;overflow:hidden}#rr9-book .bar i{display:block;height:100%;width:0;background:#4a90e2}#rr9-book .idc{background:#f1ede1;color:#222;border-radius:6px;padding:8px}#rr9-book .w{color:#b71c1c;font-weight:700}',
          '#rr9-book .pr{display:flex;justify-content:space-between;gap:8px;margin:4px 0}#rr9-book select,#rr9-book input,#rr9-book textarea{background:#15181c;color:#fff;border:1px solid #333;border-radius:5px;padding:5px;font:inherit}#rr9-book .ch{display:grid;grid-template-columns:1fr 1fr;gap:3px;max-height:220px;overflow:auto}#rr9-book .ch label{font-size:12px}#rr9-book .ch small{color:#889}',
          '#rr9-book .rep label{display:block;margin:6px 0;color:#bcd}#rr9-book .rep input,#rr9-book .rep textarea{display:block;width:100%;box-sizing:border-box;margin-top:3px}#rr9-book .rep textarea{min-height:54px}#rr9-book .mu{color:#9aa}#rr9-book .ft{display:flex;justify-content:space-between;align-items:center;margin-top:12px;color:#9ab}',
          '#rr7-cad .chk{display:grid;grid-template-columns:1fr 1fr;gap:4px;margin:8px 0}#rr7-cad .chk label{display:block;font-size:12px}#rr7-cad main label{display:block;margin:6px 0}#rr7-cad main label input,#rr7-cad main label textarea{display:block;width:100%;box-sizing:border-box;margin-top:3px}#rr7-cad .rec.due{border-color:#c77700}'].join('\n');
        function on() { return opt('rrCoords', true) !== false; }
        E.toggleCoords = function (v) { store.rrCoords = v == null ? !on() : !!v; save(); return 'Coordinates ' + (store.rrCoords ? 'on' : 'off') + ' (F9 toggles).'; };
        function heading() { try { var cam = camera(), T = window.__RR && window.__RR.THREE; if (cam && T) { var v = new T.Vector3(); cam.getWorldDirection(v); var b = (Math.atan2(v.x, -v.z) * 180 / Math.PI + 360) % 360; return b; } } catch (e) {} return null; }
        function compass(b) { return ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(b / 45) % 8]; }
        function stockHud() { return !!opt('rrStockHud', false); }
        E.setStock = function (v) { store.rrStockHud = !!v; save(); return v ? 'The game\'s own HUD is back.' : 'The game\'s own HUD is hidden (the Ultimate HUD shows the clock and weapon).'; };
        function mirror(show) {
          if (!topBox) { topBox = el('div'); topBox.id = 'rr9-top'; topBox.innerHTML = '<div class="clk"></div><div class="wp"><div class="ic"></div><div class="am"></div><div class="nm"></div></div>'; document.body.appendChild(topBox); }
          var g = document.querySelector('.game-ui'), off = stockHud();
          document.body.classList.toggle('rr9-nostock', !off && !!window.__RR_CUSTOM_HUD);
          if (!show || off || !g) { topBox.style.display = 'none'; return; }
          topBox.style.display = 'flex';
          var t = g.querySelector('.game-time'); topBox.querySelector('.clk').textContent = t ? t.textContent : '';
          var slot = g.querySelector('.weapon-slot'), img = slot && slot.querySelector('img'), am = slot && slot.querySelector('.weapon-ammo'), ic = topBox.querySelector('.ic');
          if (img && !img.hidden && img.src) { if (lastSrc !== img.src) { lastSrc = img.src; ic.innerHTML = '<img alt="" src="' + img.src.replace(/"/g, '&quot;') + '">'; } topBox.querySelector('.nm').textContent = img.alt || ''; }
          else { if (lastSrc !== 'fist') { lastSrc = 'fist'; var f = slot && slot.querySelector('svg'); fistHtml = f ? f.outerHTML : ''; ic.innerHTML = fistHtml; } topBox.querySelector('.nm').textContent = ''; }
          topBox.querySelector('.am').textContent = am && !am.hidden ? am.textContent : '';
        }
        // v6.1: the spawn point is HARD-CONFIGURED in custom/spawn.json (custom/game.json "spawn" is the fallback)
        function spawnCfg() {
          var f = GameCfg.spawn; if (f && f.enabled !== false && isFinite(+f.x) && isFinite(+f.y) && isFinite(+f.z)) return { x: +f.x, y: +f.y, z: +f.z, h: f.heading, area: +f.area || 0, src: 'custom/spawn.json' };
          if (f && f.enabled === false) return null;
          var c = GameCfg.data && GameCfg.data.spawn; if (c && c.enabled !== false && isFinite(+c.x) && isFinite(+c.y) && isFinite(+c.z)) return { x: +c.x, y: +c.y, z: +c.z, h: c.heading, area: +c.area || 0, src: 'custom/game.json' };
          if (c && c.gameDefault === true) return null;
          return { x: 1477.61, y: -1622.17, z: 13.07, h: 180, area: 0, src: 'the built-in default' };
        }
        E.spawnCfg = spawnCfg;
        function applySpawn() {
          if (spawned || !ready() || !player() || !GameCfg.loaded || !GameCfg.extraLoaded) return; if (!readyAt) { readyAt = performance.now(); return; } if (performance.now() - readyAt < 4000) return;
          spawned = true; if (Cop.jail.inJail()) { log('spawn skipped: in jail'); return; }
          var sp = spawnCfg(); if (!sp) return;
          if (sp.area > 0) { enterArea(sp.x, sp.y, sp.z, sp.h, sp.area); log('spawned at ' + sp.src); return; }
          if (tp(sp.x, sp.y, sp.z + 0.15)) { log('spawned at ' + sp.src); if (sp.h != null) setTimeout(function () { face(sp.h); }, 120); }
        }
        E.respawnHere = function () { var sp = spawnCfg(), f = GameCfg.spawn || {}; if (!sp || Cop.jail.inJail()) return false; if (f.afterDeath !== true) return false; tp(sp.x, sp.y, sp.z + 0.15); if (sp.h != null) setTimeout(function () { face(sp.h); }, 120); return true; };
        E.spawnCmd = function (p) {
          var a = p[1], me = pos();
          if (a === 'here' || a === 'set') { if (!me) return 'No player position yet.'; var hb = heading(); return 'The spawn point is set only in custom/spawn.json. Paste:\n"x": ' + me.x.toFixed(2) + ', "y": ' + me.y.toFixed(2) + ', "z": ' + me.z.toFixed(2) + ', "heading": ' + (hb == null ? 0 : Math.round(hb)); }
          if (a === 'go' && Dev.on()) { var s2 = spawnCfg(); if (!s2) return 'No spawn point set.'; tp(s2.x, s2.y, s2.z + 0.15); return 'Teleported to the spawn point.'; }
          var s3 = spawnCfg();
          return 'Spawn point: ' + (s3 ? s3.x + ', ' + s3.y + ', ' + s3.z + (s3.h != null ? ' facing ' + s3.h + '°' : '') + ' (' + s3.src + ')' : 'the game\'s own') + (GameCfg.sErr ? '\n' + GameCfg.sErr : '') + '\nEdit custom/spawn.json, then config reload. spawnpoint here prints your position to paste.';
        };
        var wasDead = false;
        function deathWatch() { var pl = player(); if (!pl) return; var dead = !(pl.health > 0); if (wasDead && !dead) setTimeout(function () { try { if (E.respawnHere()) log('respawned at the spawn point'); } catch (e) {} }, 1800); wasDead = dead; }
        E.tick = function () { try { deathWatch(); } catch (e) {}
          var show = ready() && started() && top == null && !!player();
          if (!xyz) { xyz = el('div'); xyz.id = 'rr9-xyz'; document.body.appendChild(xyz); }
          var me = show && on() ? pos() : null;
          if (me) { var h = heading(); xyz.style.display = 'block'; xyz.innerHTML = '<b>X</b> ' + me.x.toFixed(2) + '  <b>Y</b> ' + me.y.toFixed(2) + '  <b>Z</b> ' + me.z.toFixed(2) + (h != null ? '  <b>H</b> ' + Math.round(h) + '° ' + compass(h) : ''); }
          else xyz.style.display = 'none';
          try { mirror(show); } catch (e) {}
          try { applySpawn(); } catch (e) { log('spawn', e); }
        };
        window.addEventListener('keydown', function (e) { if (e.code === 'F9' && !e.repeat && !typing(e)) { e.preventDefault(); toast(E.toggleCoords(), 'HUD'); } }, true);
        return E;
      })();

      // ---------------- v6.0: first person view and aiming for keyboard + touchpad ----------------
      var FPV = (function () {
        var F = { on: false, modes: [], n: 0, pre: [], post: [] }, wrapped = false, ch = null, aimTag = null, T0 = null, hid = [];
        var AIM = window.__RR_AIM = window.__RR_AIM || { held: false };
        F.css = ['#rr10-ch{position:fixed;left:50%;top:50%;width:22px;height:22px;margin:-11px 0 0 -11px;z-index:9989;pointer-events:none;display:none}',
          '#rr10-ch:before,#rr10-ch:after{content:"";position:absolute;background:#fff;box-shadow:0 0 2px #000}#rr10-ch:before{left:10px;top:0;width:2px;height:22px}#rr10-ch:after{top:10px;left:0;height:2px;width:22px}',
          '#rr10-ch.dot{width:4px;height:4px;margin:-2px 0 0 -2px;border-radius:50%;background:rgba(255,255,255,.8);box-shadow:0 0 2px #000}#rr10-ch.dot:before,#rr10-ch.dot:after{display:none}',
          'body.rr-fpaim [class*="crosshair" i]:not(#rr10-ch),body.rr-fpaim [id*="crosshair" i]:not(#rr10-ch){visibility:hidden!important}',
          '#rr10-aim{position:fixed;left:50%;bottom:118px;transform:translateX(-50%);z-index:9990;pointer-events:none;display:none;background:rgba(0,0,0,.55);color:#ffd23f;font:800 11px sans-serif;letter-spacing:.14em;padding:4px 10px;border-radius:6px}'].join('\n');
        function R() { var x = window.__RR; return x && x.render; }
        function pitch() { var p = +opt('rrFPPitch', 10); return (isFinite(p) ? p : 10) * Math.PI / 180; }
        function carOk() { return opt('rrFPCar', true) !== false; }
        F.set = function (v) { F.on = !!v; store.rrFP = F.on; save(); return 'First person ' + (F.on ? 'on' : 'off') + '. V cycles the camera views (first person comes after the farthest one).'; };
        // the engine calls this on V (v6.0 installer): close, medium, far, then first person, then back
        F.cycle = function (render) {
          if (F.on) { F.set(false); toast('Third person', 'Camera'); return true; }
          var b = render.distanceMode; render.cycleCameraDistance(); var a = render.distanceMode, wrap;
          if (typeof a === 'number' && typeof b === 'number') wrap = a < b;
          else if (a === undefined) { F.n++; wrap = F.n % 4 === 0; }
          else { if (F.modes.indexOf(b) < 0) F.modes.push(b); var ia = F.modes.indexOf(a); if (ia < 0) { F.modes.push(a); wrap = false; } else wrap = ia < F.modes.indexOf(b); }
          if (wrap) { F.set(true); toast('First person (V again for third person)', 'Camera'); }
          return true;
        };
        window.__RR_FP = { cycle: F.cycle };
        function active(rr) {
          if (!F.on || !rr || rr.firstPerson || rr.fixedCamera || rr.scoped || !started() || top === 'pause') return false;
          var X0 = window.__RR, sp = X0 && X0.sim && X0.sim.player; if (!sp || !(sp.health > 0)) return false;
          if (veh() && !carOk()) return false; return true;
        }
        function enter(rr, cam) {
          var THREE = window.__RR.THREE; if (!THREE) return null;
          if (!T0) T0 = { h: new THREE.Vector3(), d: new THREE.Vector3(), t: new THREE.Vector3(), n: new THREE.Vector3() };
          var s = { p: cam.position.clone(), q: cam.quaternion.clone(), n: cam.near }, sp = window.__RR.sim.player, head = null;
          try { var nc = rr.nativeCharacter, h = nc && nc.headPosition && nc.headPosition(); if (h && isFinite(h.x) && isFinite(h.y)) head = T0.h.set(h.x, h.y, h.z); } catch (e) {}
          if (!head) head = T0.h.set(sp.position.x, sp.position.y + (sp.crouched ? 1.05 : 1.62), sp.position.z);
          // v6.2: one ray for the view and the shots: the engine fires along exactly this line (installer patch)
          var dir = cam.getWorldDirection(T0.d), inV = !!veh();
          cam.position.copy(head).addScaledVector(dir, inV ? 0.14 : 0.16); cam.position.y += 0.05;
          T0.t.copy(head).addScaledVector(dir, 10); T0.t.y += 10 * Math.tan(pitch()); cam.lookAt(T0.t);
          if (!inV) { var fd = T0.n.copy(T0.t).sub(cam.position).normalize(); window.__RR_FPAIM = { x: fd.x, y: fd.y, z: fd.z, ox: cam.position.x, oy: cam.position.y, oz: cam.position.z }; } else window.__RR_FPAIM = null;
          cam.near = veh() ? 0.16 : 0.1; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
          // v6.1: your own face (mouth, eyes, eyelashes, hair) never shows in first person; in a vehicle the whole driver body is hidden
          try { var nr = rr.nativeCharacter && rr.nativeCharacter.root, inCar = !!veh(); if (nr && nr.traverse) nr.traverse(function (o) {
            if (!o.isMesh || !o.visible || o.userData.__rrPModel) return; var nm = (o.name || '') + ' ' + ((o.material && o.material.name) || '');
            if (inCar || /head|face|eye|lash|brow|teeth|tooth|mouth|tongue|hair|hat|cap|glasses|beard|mask/i.test(nm)) { o.visible = false; hid.push(o); } }); } catch (e) {}
          return s;
        }
        function install() {
          var rr = R(); if (wrapped || !rr || !rr.renderer || !window.__RR.THREE) return;
          var rd = rr.renderer, orig = rd.render; if (orig && orig.__rrFp) { wrapped = true; return; }
          var fn = function (scn, cam) {
            var r2 = R(), s = null;
            if (r2 && cam === r2.camera && !active(r2) && !window.__RR_SHOULDER) window.__RR_FPAIM = null;
            if (r2 && cam === r2.camera && active(r2)) { try { s = enter(r2, cam); } catch (e) { s = null; if (!F.err) { F.err = 1; log('first person: ' + e.message); } } }
            var pr = r2 && cam === r2.camera; if (pr) for (var k = 0; k < F.pre.length; k++) { try { F.pre[k](r2, !!s); } catch (e) {} }
            try { return orig.apply(this, arguments); }
            finally { if (pr) for (var k2 = 0; k2 < F.post.length; k2++) { try { F.post[k2](r2); } catch (e) {} } while (hid.length) hid.pop().visible = true; if (s) { cam.position.copy(s.p); cam.quaternion.copy(s.q); cam.near = s.n; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true); cam.matrixWorldInverse.copy(cam.matrixWorld).invert(); } }
          };
          fn.__rrFp = true; rd.render = fn; wrapped = true;
        }
        F.tick = function () {
          if (!ch) { ch = el('div'); ch.id = 'rr10-ch'; document.body.appendChild(ch); aimTag = el('div'); aimTag.id = 'rr10-aim'; aimTag.textContent = 'AIM LOCK (R)'; document.body.appendChild(aimTag); F.on = !!opt('rrFP', false); }
          try { install(); } catch (e) {}
          var rr = R(), on = !!(rr && active(rr) && top == null), aiming = !!(rr && (rr.targetHeld || rr.aiming));
          // v6.2: first person auto aim: holding a gun in first person raises it and locks on to the nearest target by itself;
          // third person stays manual (right click or R)
          var W0 = window.__RR_WEAPONS, sel0 = W0 && W0.inv ? +W0.inv.selected : 0, gun = sel0 >= 22 && sel0 <= 34;
          var autoFp = on && !veh() && gun && opt('rrFPAutoAim', true) !== false;
          AIM.assist = autoFp;
          if (AIM.manual && (veh() || !started())) AIM.manual = false;
          AIM.held = !!(AIM.manual || autoFp || (window.__RR_ALTAIM && !veh()));
          if (!on && !window.__RR_SHOULDER) window.__RR_FPAIM = null;
          ch.style.display = on ? 'block' : 'none'; ch.className = on && aiming && !veh() ? '' : 'dot';
          document.body.classList.toggle('rr-fpaim', on && aiming);
          aimTag.style.display = AIM.held && top == null ? 'block' : 'none'; aimTag.textContent = autoFp && !AIM.manual ? 'AUTO AIM' : 'AIM';
        };
        // laptop aiming: R locks the aim on (same as holding the right mouse button); fire with a click or Ctrl
        window.addEventListener('keydown', function (e) {
          if (window.__RR_V73KEYS || e.code !== 'KeyR' || e.repeat || typing(e) || top != null || uiOpen) return;
          if (veh()) return; AIM.manual = !AIM.manual; AIM.held = AIM.manual; e.preventDefault();
          toast(AIM.manual ? 'Aim locked. Click or press Ctrl to fire, R to lower the weapon.' : 'Aim released.', 'Aim');
        }, true);
        F.active = function () { var rr = R(); return !!(rr && active(rr)); };
        F.cmd = function (p) {
          var a = p[1];
          if (a === 'on' || a === 'off') return F.set(a === 'on');
          if (a === 'pitch' && isFinite(+p[2])) { store.rrFPPitch = Math.max(-20, Math.min(30, +p[2])); save(); return 'First person view tilt: ' + store.rrFPPitch + ' degrees up.'; }
          if (a === 'car') { store.rrFPCar = p[2] !== 'off'; save(); return 'First person in vehicles ' + (store.rrFPCar ? 'on' : 'off') + '.'; }
          if (a === 'autoaim') { store.rrFPAutoAim = p[2] !== 'off'; save(); return 'First person auto aim ' + (store.rrFPAutoAim ? 'on' : 'off') + '.'; }
          return 'First person is ' + (F.on ? 'on' : 'off') + (window.__RR_AREA ? '' : ' (V switching needs the v6.0 installer)') + '\nfp on|off | fp pitch <degrees> | fp car on|off | fp autoaim on|off\nV cycles close, medium, far, first person. R locks the aim (or hold right click); click or Ctrl fires.';
        };
        return F;
      })();

      // ---------------- v9.6: shoulder camera, aim dot, Alt aim, run while aiming, muzzle flash, blood and gore, glass ----------------
      var V96 = (function () {
        var Z = { k: 0, last: 0, shots: -1, lastFlash: 0, hp: null, dmg: 0, shift: false, hits: {}, err: {} };
        function X() { return window.__RR; }
        function R() { var x = X(); return x && x.render; }
        function T() { var x = X(); return x && x.THREE; }
        function SC() { var r = R(); return r && r.scene; }
        function sp() { var x = X(); return x && x.sim && x.sim.player; }
        function world() { var x = X(); return x && x.sim && x.sim.world; }
        function E(n, e) { if (!Z.err[n]) { Z.err[n] = 1; log('v9.6 ' + n + ': ' + (e && e.message)); } }
        function gunInfo() {
          var W0 = window.__RR_WEAPONS, inv = W0 && W0.inv; if (!inv) return null;
          var sel = +inv.selected || 0, k = inv.weapon && inv.weapon.kind;
          var gun = k === 'bullet' || k === 'shotgun' || (k == null && sel >= 22 && sel <= 34);
          return gun ? { sel: sel, kind: k } : null;
        }
        function gunOut() { var p = sp(); return !!(gunInfo() && !veh() && started() && top == null && p && p.health > 0); }
        window.__RR_GUNOUT = gunOut;
        Z.css = [
          '#rr96-dot{position:fixed;left:50%;top:50%;width:5px;height:5px;margin:-2.5px 0 0 -2.5px;border-radius:50%;background:#fff;box-shadow:0 0 0 1px rgba(0,0,0,.7),0 0 3px rgba(0,0,0,.6);z-index:9989;pointer-events:none;display:none;transition:transform .08s}',
          '#rr96-dot.fire{transform:scale(1.6)}#rr96-dot.hit{background:#ff4a4a}',
          'body.rr96-aim [class*="crosshair" i]:not(#rr96-dot):not(#rr10-ch),body.rr96-aim [id*="crosshair" i]:not(#rr96-dot):not(#rr10-ch){visibility:hidden!important}',
          '#rr96-hurt{position:fixed;inset:0;pointer-events:none;z-index:9985;opacity:0;background:radial-gradient(ellipse 70% 65% at 50% 50%,rgba(120,0,0,0) 40%,rgba(120,0,0,.45) 75%,rgba(70,0,0,.85) 100%)}',
          '#rr96-drops{position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:9986;opacity:0}'
        ].join('\n');

        // ---------- Alt aim + Shift run while aiming ----------
        window.__RR_AIMRUN = opt('rrAimRun', true) !== false;
        window.addEventListener('keydown', function (e) { if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') Z.shift = true; }, true);
        window.addEventListener('keyup', function (e) { if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') Z.shift = false; }, true);
        window.addEventListener('blur', function () { Z.shift = false; window.__RR_ALTAIM = false; });

        // ---------- textures (drawn once) ----------
        var TX = {};
        function canvasTex(w, h, draw) { var T0 = T(), c = document.createElement('canvas'); c.width = w; c.height = h; var g = c.getContext('2d'); draw(g, w, h); var t = new T0.CanvasTexture(c); if (T0.SRGBColorSpace) t.colorSpace = T0.SRGBColorSpace; return t; }
        function rnd(a, b) { return a + Math.random() * (b - a); }
        function bloodSplat(g, w, h, pool) {
          var cx = w / 2, cy = h / 2;
          function blob(x, y, r, a) { var gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(' + (95 + (a * 30 | 0)) + ',4,6,' + (0.95) + ')'); gr.addColorStop(0.7, 'rgba(70,2,4,0.92)'); gr.addColorStop(1, 'rgba(50,0,2,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
          if (pool) {
            for (var i = 0; i < 14; i++) { var a = Math.random() * 6.28, d = rnd(0, w * 0.16); blob(cx + Math.cos(a) * d, cy + Math.sin(a) * d, rnd(w * 0.16, w * 0.3), Math.random()); }
            var gl = g.createRadialGradient(cx - w * 0.08, cy - h * 0.08, 0, cx, cy, w * 0.3); gl.addColorStop(0, 'rgba(160,30,30,.35)'); gl.addColorStop(1, 'rgba(160,30,30,0)'); g.fillStyle = gl; g.fillRect(0, 0, w, h);
            return;
          }
          blob(cx, cy, rnd(w * 0.12, w * 0.18), 1);
          for (var j = 0; j < 9; j++) { var a2 = Math.random() * 6.28, d2 = rnd(w * 0.05, w * 0.2); blob(cx + Math.cos(a2) * d2, cy + Math.sin(a2) * d2, rnd(w * 0.04, w * 0.1), Math.random()); }
          // streaks and droplets thrown outwards
          for (var k = 0; k < 7; k++) { var a3 = Math.random() * 6.28, L = rnd(w * 0.18, w * 0.46); g.strokeStyle = 'rgba(80,2,4,.85)'; g.lineCap = 'round'; g.lineWidth = rnd(2, 6); g.beginPath(); g.moveTo(cx + Math.cos(a3) * w * 0.08, cy + Math.sin(a3) * w * 0.08); g.lineTo(cx + Math.cos(a3) * L, cy + Math.sin(a3) * L); g.stroke(); blob(cx + Math.cos(a3) * L, cy + Math.sin(a3) * L, rnd(3, 8), 0.5); }
          for (var m = 0; m < 40; m++) { var a4 = Math.random() * 6.28, d4 = rnd(w * 0.12, w * 0.48); blob(cx + Math.cos(a4) * d4, cy + Math.sin(a4) * d4, rnd(1, 4), Math.random()); }
        }
        function textures() {
          if (TX.ok) return true; var T0 = T(); if (!T0) return false;
          TX.blood = []; for (var i = 0; i < 4; i++) TX.blood.push(canvasTex(256, 256, function (g, w, h) { bloodSplat(g, w, h, false); }));
          TX.pool = canvasTex(256, 256, function (g, w, h) { bloodSplat(g, w, h, true); });
          TX.crack = canvasTex(256, 256, function (g, w, h) {
            var cx = w / 2, cy = h / 2; g.strokeStyle = 'rgba(235,245,255,.85)'; g.lineWidth = 1.4;
            var gr = g.createRadialGradient(cx, cy, 0, cx, cy, 14); gr.addColorStop(0, 'rgba(255,255,255,.95)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, 14, 0, 7); g.fill();
            var n = 11 + (Math.random() * 6 | 0), ends = [];
            for (var i = 0; i < n; i++) { var a = i / n * 6.28 + rnd(-0.2, 0.2), x = cx, y = cy, L = rnd(60, 125), st = 6; g.beginPath(); g.moveTo(x, y); for (var s = 1; s <= st; s++) { var t = L * s / st, aa = a + rnd(-0.12, 0.12); x = cx + Math.cos(aa) * t; y = cy + Math.sin(aa) * t; g.lineTo(x, y); } g.stroke(); ends.push([a, L]); }
            for (var r = 1; r <= 3; r++) { g.beginPath(); for (var j = 0; j <= n; j++) { var e = ends[j % n], rr = Math.min(e[1], 28 * r + rnd(-6, 6)), xx = cx + Math.cos(e[0]) * rr, yy = cy + Math.sin(e[0]) * rr; j ? g.lineTo(xx, yy) : g.moveTo(xx, yy); } g.globalAlpha = 0.6; g.stroke(); g.globalAlpha = 1; }
          });
          TX.flash = canvasTex(128, 128, function (g, w, h) {
            var cx = w / 2, cy = h / 2; g.globalCompositeOperation = 'lighter';
            for (var i = 0; i < 6; i++) { var a = i / 6 * 6.28 + rnd(-0.25, 0.25), L = rnd(w * 0.3, w * 0.48); g.save(); g.translate(cx, cy); g.rotate(a); var gr = g.createLinearGradient(0, 0, L, 0); gr.addColorStop(0, 'rgba(255,240,200,1)'); gr.addColorStop(0.4, 'rgba(255,170,60,.8)'); gr.addColorStop(1, 'rgba(255,90,10,0)'); g.fillStyle = gr; g.beginPath(); g.moveTo(0, -w * 0.05); g.lineTo(L, 0); g.lineTo(0, w * 0.05); g.fill(); g.restore(); }
            var c = g.createRadialGradient(cx, cy, 0, cx, cy, w * 0.22); c.addColorStop(0, 'rgba(255,255,240,1)'); c.addColorStop(0.35, 'rgba(255,210,120,.95)'); c.addColorStop(1, 'rgba(255,120,20,0)'); g.fillStyle = c; g.beginPath(); g.arc(cx, cy, w * 0.22, 0, 7); g.fill();
          });
          TX.plume = canvasTex(128, 64, function (g, w, h) {
            var gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, 'rgba(255,250,220,1)'); gr.addColorStop(0.3, 'rgba(255,190,80,.9)'); gr.addColorStop(1, 'rgba(255,80,0,0)'); g.fillStyle = gr; g.globalCompositeOperation = 'lighter';
            g.beginPath(); g.moveTo(0, h * 0.35); g.quadraticCurveTo(w * 0.5, h * 0.05, w, h * 0.5); g.quadraticCurveTo(w * 0.5, h * 0.95, 0, h * 0.65); g.fill();
          });
          TX.smoke = canvasTex(64, 64, function (g, w, h) { var gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); gr.addColorStop(0, 'rgba(200,200,200,.55)'); gr.addColorStop(1, 'rgba(200,200,200,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
          TX.ok = true; return true;
        }

        // ---------- shoulder camera + aim dot (third person, gun out) ----------
        var V = null, saved = null, setAim = false, dot = null, shake = 0, lastPre = 0;
        function vecs() { var T0 = T(); if (!V && T0) V = { d: new T0.Vector3(), r: new T0.Vector3(), h: new T0.Vector3(), w: new T0.Vector3(), o: new T0.Vector3(), up: new T0.Vector3(0, 1, 0), t: new T0.Vector3() }; return V; }
        function head(rr) {
          var p = sp(); if (!p) return null;
          try { var nc = rr.nativeCharacter, h = nc && nc.headPosition && nc.headPosition(); if (h && isFinite(h.x) && isFinite(h.y)) return V.h.set(h.x, h.y, h.z); } catch (e) {}
          return V.h.set(p.position.x, p.position.y + (p.crouched ? 1.05 : 1.58), p.position.z);
        }
        function clearAim() { if (setAim) { window.__RR_FPAIM = null; setAim = false; } window.__RR_SHOULDER = false; }
        function pre(rr, fp) {
          var now = performance.now(), dt = lastPre ? Math.min(0.1, (now - lastPre) / 1000) : 0.016; lastPre = now; saved = null;
          var cam = rr.camera; if (!cam || !vecs()) return;
          var g = !fp && opt('rrShoulder', true) !== false && gunOut() && !rr.firstPerson && !rr.scoped && !rr.fixedCamera;
          var aiming = !!(rr.targetHeld || rr.aiming);
          var tk = g ? (aiming ? 1 : 0.8) : 0; Z.k += (tk - Z.k) * Math.min(1, dt * 9);
          if (Z.k < 0.02) { Z.k = tk ? Z.k : 0; clearAim(); if (shake > 0.001) { saved = { p: cam.position.clone() }; cam.position.x += (Math.random() - 0.5) * shake; cam.position.y += (Math.random() - 0.5) * shake; cam.updateMatrixWorld(true); shake *= Math.pow(0.02, dt); } return; }
          var H = head(rr); if (!H) return;
          var D = cam.getWorldDirection(V.d), Rt = V.r.crossVectors(D, V.up); if (Rt.lengthSq() < 1e-6) Rt.set(1, 0, 0); Rt.normalize();
          var back = aiming ? 1.2 : 1.85, side = aiming ? 0.52 : 0.6, upv = aiming ? 0.08 : 0.16;
          var W = V.w.copy(H).addScaledVector(D, -back).addScaledVector(Rt, side); W.y += upv;
          // keep the camera out of walls
          try {
            var w = world(); if (w && w.castRay) {
              var o = V.o.copy(H).addScaledVector(Rt, 0.15), dir = V.t.copy(W).sub(o), len = dir.length(); dir.multiplyScalar(1 / Math.max(1e-4, len));
              var hit = w.castRay({ origin: { x: o.x, y: o.y, z: o.z }, dir: { x: dir.x, y: dir.y, z: dir.z } }, len, true, 6);
              var toi = hit ? (hit.timeOfImpact != null ? hit.timeOfImpact : hit.toi) : null; if (toi != null && toi < len) W.copy(o).addScaledVector(dir, Math.max(0.15, toi - 0.22));
            }
          } catch (e) {}
          saved = { p: cam.position.clone() };
          cam.position.lerp(W, Math.min(1, Z.k));
          if (shake > 0.001) { cam.position.x += (Math.random() - 0.5) * shake; cam.position.y += (Math.random() - 0.5) * shake; shake *= Math.pow(0.02, dt); }
          cam.updateMatrixWorld(true);
          if (g && Z.k > 0.5) { // shots go exactly where the dot is
            var along = Math.max(0.4, V.t.copy(H).sub(cam.position).dot(D)), O = V.o.copy(cam.position).addScaledVector(D, along);
            window.__RR_FPAIM = { x: D.x, y: D.y, z: D.z, ox: O.x, oy: O.y, oz: O.z }; setAim = true; window.__RR_SHOULDER = true;
          } else clearAim();
        }
        function post(rr) { if (!saved) return; var cam = rr.camera; cam.position.copy(saved.p); cam.updateMatrixWorld(true); saved = null; }

        // ---------- muzzle flash ----------
        var MF = null;
        function mfBuild() {
          var T0 = T(), sc = SC(); if (MF || !T0 || !sc || !textures()) return MF;
          var add = T0.AdditiveBlending;
          function spr(tex, op) { var m = new T0.SpriteMaterial({ map: tex, blending: add, transparent: true, depthWrite: false, opacity: op == null ? 1 : op, toneMapped: false }); var s = new T0.Sprite(m); s.visible = false; s.frustumCulled = false; s.renderOrder = 999; sc.add(s); return s; }
          MF = { star: spr(TX.flash), plume: spr(TX.plume), smoke: [], light: null, t: -1 };
          MF.plume.material.rotation = 0;
          for (var i = 0; i < 10; i++) { var m = new T0.SpriteMaterial({ map: TX.smoke, transparent: true, depthWrite: false, opacity: 0 }); var s = new T0.Sprite(m); s.visible = false; s.frustumCulled = false; sc.add(s); MF.smoke.push({ s: s, t: 9, v: new T0.Vector3() }); }
          try { MF.light = new T0.PointLight(0xffa040, 0, 9, 2); MF.light.castShadow = false; sc.add(MF.light); } catch (e) { MF.light = null; }
          return MF;
        }
        window.__RR_MUZZLE = function (self, t) {
          if (opt('rrMuzzle', true) === false) return;
          var inv = self && self.weapons && self.weapons.inventory, sh = inv && inv.shots, now = performance.now();
          if (sh != null) { if (sh === Z.shots) return; Z.shots = sh; } else if (now - Z.lastFlash < 85) { Z.lastFlash = now; return; }
          Z.lastFlash = now;
          if (!mfBuild()) return; var p = null; try { p = self.muzzle && self.muzzle(); } catch (e) {}
          if (!p) return; var rr = R(), cam = rr && rr.camera; if (!cam) return;
          var d = cam.getWorldDirection(vecs().t.clone()); if (window.__RR_FPAIM) d.set(window.__RR_FPAIM.x, window.__RR_FPAIM.y, window.__RR_FPAIM.z);
          var big = inv && inv.weapon && inv.weapon.kind === 'shotgun' ? 1.5 : 1;
          MF.pos = p.clone(); MF.dir = d; MF.t = 0; MF.big = big;
          MF.star.position.copy(p).addScaledVector(d, 0.04); MF.star.material.rotation = Math.random() * 6.28; var s = rnd(0.28, 0.42) * big; MF.star.scale.set(s, s, 1); MF.star.visible = true; MF.star.material.opacity = 1;
          MF.plume.position.copy(p).addScaledVector(d, 0.16 * big); var ps = rnd(0.32, 0.46) * big; MF.plume.scale.set(ps, ps * 0.45, 1); MF.plume.visible = true; MF.plume.material.opacity = 0.9;
          // the plume faces along the barrel on screen
          try { var a = p.clone().project(cam), b = p.clone().addScaledVector(d, 1).project(cam); MF.plume.material.rotation = Math.atan2(b.y - a.y, (b.x - a.x) * (innerWidth / innerHeight)); } catch (e) {}
          if (MF.light) { MF.light.position.copy(p).addScaledVector(d, 0.2); MF.light.intensity = 60 * big; }
          var n = 0; for (var i = 0; i < MF.smoke.length && n < 2; i++) { var q = MF.smoke[i]; if (q.t < 1.4) continue; q.t = 0; q.s.position.copy(p).addScaledVector(d, 0.1 + n * 0.08); q.v.copy(d).multiplyScalar(rnd(0.3, 0.7)); q.v.y += rnd(0.25, 0.45); q.s.visible = true; n++; }
          if (dot) { dot.classList.add('fire'); clearTimeout(Z.dt); Z.dt = setTimeout(function () { dot && dot.classList.remove('fire'); }, 70); }
          shake = Math.max(shake, 0.012 * big);
        };
        function mfFrame(dt) {
          if (!MF) return;
          if (MF.t >= 0) { MF.t += dt; var k = MF.t / 0.05; if (k >= 1) { MF.star.visible = MF.plume.visible = false; if (MF.light) MF.light.intensity = 0; MF.t = -1; } else { MF.star.material.opacity = 1 - k * 0.6; MF.plume.material.opacity = 0.9 * (1 - k); if (MF.light) MF.light.intensity = 60 * MF.big * (1 - k); } }
          for (var i = 0; i < MF.smoke.length; i++) { var q = MF.smoke[i]; if (q.t > 1.4) continue; q.t += dt; if (q.t > 1.4) { q.s.visible = false; continue; } q.s.position.addScaledVector(q.v, dt); q.v.multiplyScalar(Math.pow(0.4, dt)); var s = 0.12 + q.t * 0.55; q.s.scale.set(s, s, 1); q.s.material.opacity = 0.28 * (1 - q.t / 1.4); }
        }

        // ---------- decals (blood, pools, cracks) ----------
        var DEC = [];
        function decal(tex, pos, nrm, size, kind, opts) {
          var T0 = T(), sc = SC(); if (!T0 || !sc) return null;
          var max = +opt('rrGoreDecals', 90) || 90;
          while (DEC.length >= max) { var o = DEC.shift(); try { sc.remove(o.m); o.m.material.dispose(); } catch (e) {} }
          var mat = kind === 'crack' ? new T0.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.9, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })
            : new T0.MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, roughness: 0.25, metalness: 0, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, color: 0xffffff });
          if (!Z.geo) Z.geo = new T0.PlaneGeometry(1, 1);
          var m = new T0.Mesh(Z.geo, mat); m.position.set(pos.x + nrm.x * 0.012, pos.y + nrm.y * 0.012, pos.z + nrm.z * 0.012);
          var tg = new T0.Vector3(m.position.x + nrm.x, m.position.y + nrm.y, m.position.z + nrm.z); m.lookAt(tg); m.rotateZ(Math.random() * 6.28);
          m.scale.set(size, size * rnd(0.8, 1.2), 1); m.renderOrder = 2; m.frustumCulled = true; m.castShadow = m.receiveShadow = false; sc.add(m);
          var d = { m: m, born: performance.now(), kind: kind, size: size, grow: opts && opts.grow, key: opts && opts.key };
          DEC.push(d); return d;
        }
        function decFrame() {
          var now = performance.now(), life = (+opt('rrGoreSeconds', 180) || 180) * 1000, sc = SC();
          for (var i = DEC.length - 1; i >= 0; i--) {
            var d = DEC[i], age = now - d.born;
            if (d.grow) { var k = Math.min(1, age / d.grow.ms); var s = d.grow.from + (d.size - d.grow.from) * (1 - Math.pow(1 - k, 2)); d.m.scale.set(s, s, 1); }
            if (age > life) { var f = 1 - (age - life) / 4000; if (f <= 0) { try { sc && sc.remove(d.m); d.m.material.dispose(); } catch (e) {} DEC.splice(i, 1); continue; } d.m.material.opacity = f; }
          }
        }
        function ray(o, dir, len, normal) {
          var w = world(); if (!w) return null;
          try {
            var r = { origin: { x: o.x, y: o.y, z: o.z }, dir: { x: dir.x, y: dir.y, z: dir.z } };
            if (normal && w.castRayAndGetNormal) { var h = w.castRayAndGetNormal(r, len, true, 6); if (!h) return null; var t = h.timeOfImpact != null ? h.timeOfImpact : h.toi; return { t: t, n: h.normal ? { x: h.normal.x, y: h.normal.y, z: h.normal.z } : { x: -dir.x, y: -dir.y, z: -dir.z } }; }
            var h2 = w.castRay(r, len, true, 6); if (!h2) return null; return { t: h2.timeOfImpact != null ? h2.timeOfImpact : h2.toi, n: { x: 0, y: 1, z: 0 } };
          } catch (e) { return null; }
        }
        function shotDir(p) { var rr = R(), cam = rr && rr.camera; if (!cam) return { x: 0, y: 0, z: -1 }; var x = p.x - cam.position.x, y = p.y - cam.position.y, z = p.z - cam.position.z, l = Math.hypot(x, y, z) || 1; return { x: x / l, y: y / l, z: z / l }; }

        // ---------- blood and gore ----------
        window.__RR_HIT = function (e, t, fxs) {
          if (!e || !e.ped || opt('rrGore', true) === false || !textures()) return;
          var p = e.point, n = e.normal || { x: 0, y: 1, z: 0 }; if (!p) return;
          var dir = shotDir(p), headShot = !!e.ped.head, dead = !!e.ped.dead, lvl = +opt('rrGoreLevel', 2) || 2; // 1 normal, 2 graphic, 3 extreme
          var light = e.ped.light != null ? e.ped.light : 1;
          try { // a thicker spray from the wound and an exit spray behind it
            fxs.blood([p.x, -p.z, p.y], [n.x, -n.z, n.y], (headShot ? 30 : 14) * lvl, light);
            var ex = { x: p.x + dir.x * 0.25, y: p.y + dir.y * 0.25, z: p.z + dir.z * 0.25 };
            fxs.blood([ex.x, -ex.z, ex.y], [dir.x, -dir.z, dir.y], (headShot ? 36 : 12) * lvl, light);
          } catch (er) { E('blood spray', er); }
          // splatter on the wall or car behind
          var h = ray({ x: p.x + dir.x * 0.35, y: p.y + dir.y * 0.35, z: p.z + dir.z * 0.35 }, dir, headShot ? 4.5 : 3.2, true);
          if (h && h.t != null) decal(TX.blood[(Math.random() * 4) | 0], { x: p.x + dir.x * (0.35 + h.t), y: p.y + dir.y * (0.35 + h.t), z: p.z + dir.z * (0.35 + h.t) }, h.n, rnd(0.45, 0.8) * (headShot ? 1.5 : 1) * (lvl > 2 ? 1.3 : 1), 'blood');
          // drips on the ground under the wound
          var g = ray({ x: p.x + dir.x * 0.3, y: p.y + 0.1, z: p.z + dir.z * 0.3 }, { x: 0, y: -1, z: 0 }, 3, false);
          if (g && g.t != null) {
            var gp = { x: p.x + dir.x * 0.3, y: p.y + 0.1 - g.t, z: p.z + dir.z * 0.3 };
            decal(TX.blood[(Math.random() * 4) | 0], gp, { x: 0, y: 1, z: 0 }, rnd(0.35, 0.65) * (headShot ? 1.3 : 1), 'blood');
            if (dead) { // a pool spreads under the body
              var key = Math.round(gp.x) + ',' + Math.round(gp.z), has = DEC.some(function (d) { return d.key === key && d.kind === 'pool'; });
              if (!has) decal(TX.pool, { x: p.x - dir.x * 0.2, y: gp.y + 0.004, z: p.z - dir.z * 0.2 }, { x: 0, y: 1, z: 0 }, rnd(1.4, 2.1) * (lvl > 2 ? 1.25 : 1), 'pool', { key: key, grow: { from: 0.25, ms: 26000 } });
            }
          }
        };

        // ---------- glass: cracks, shards, shattering (shop windows and car windows) ----------
        var SH = [];
        function shardMat() { var T0 = T(); if (!Z.smat) Z.smat = new T0.MeshStandardMaterial({ color: 0xcfe6f0, transparent: true, opacity: 0.55, roughness: 0.05, metalness: 0.35, side: T0.DoubleSide, depthWrite: false }); return Z.smat; }
        function shards(p, n, dir, count, floorY) {
          var T0 = T(), sc = SC(); if (!T0 || !sc) return;
          if (!Z.sgeo) { Z.sgeo = new T0.BufferGeometry(); Z.sgeo.setAttribute('position', new T0.Float32BufferAttribute([-0.5, -0.4, 0, 0.55, -0.3, 0, 0.05, 0.6, 0], 3)); Z.sgeo.computeVertexNormals(); }
          for (var i = 0; i < count; i++) {
            if (SH.length >= 240) { var o = SH.shift(); sc.remove(o.m); }
            var m = new T0.Mesh(Z.sgeo, shardMat()); var s = rnd(0.02, 0.09); m.scale.set(s, s * rnd(0.6, 1.4), 1);
            m.position.set(p.x + rnd(-0.08, 0.08), p.y + rnd(-0.08, 0.08), p.z + rnd(-0.08, 0.08)); m.rotation.set(rnd(0, 6.28), rnd(0, 6.28), rnd(0, 6.28)); m.frustumCulled = false; sc.add(m);
            var sp0 = rnd(0.6, 3.2), v = new T0.Vector3(dir.x * sp0 + n.x * rnd(-0.6, 1.2) + rnd(-0.7, 0.7), dir.y * sp0 + rnd(0, 1.6), dir.z * sp0 + n.z * rnd(-0.6, 1.2) + rnd(-0.7, 0.7));
            SH.push({ m: m, v: v, w: new T0.Vector3(rnd(-12, 12), rnd(-12, 12), rnd(-12, 12)), t: 0, fy: floorY, rest: false });
          }
        }
        function shFrame(dt) {
          var sc = SC();
          for (var i = SH.length - 1; i >= 0; i--) {
            var s = SH[i]; s.t += dt;
            if (s.t > 9) { sc && sc.remove(s.m); SH.splice(i, 1); continue; }
            if (!s.rest) {
              s.v.y -= 9.8 * dt; s.m.position.addScaledVector(s.v, dt); s.m.rotation.x += s.w.x * dt; s.m.rotation.y += s.w.y * dt; s.m.rotation.z += s.w.z * dt;
              if (s.fy != null && s.m.position.y < s.fy + 0.01) { s.m.position.y = s.fy + 0.01; if (Math.abs(s.v.y) < 0.8) { s.rest = true; s.m.rotation.x = -Math.PI / 2 + rnd(-0.1, 0.1); } else { s.v.y *= -0.25; s.v.x *= 0.5; s.v.z *= 0.5; s.w.multiplyScalar(0.4); } }
            }
          }
        }
        function carPos(c) { try { var b = (c.car && c.car.body) || c.body; var t = b && b.translation && b.translation(); return t || null; } catch (e) { return null; } }
        window.__RR_HIT2 = function (e, t, glass, fxName) {
          if (!e || e.ped || opt('rrGlass', true) === false || !textures()) return;
          var p = e.point, n = e.normal || { x: 0, y: 1, z: 0 }; if (!p) return;
          var isGlass = !!glass, key;
          if (!isGlass && e.vehicle) { // a car: the windows are the upper part of the body
            var cp = carPos(e.vehicle); if (cp && p.y > cp.y + 0.38) isGlass = true;
            key = 'v' + (e.vehicle.id != null ? e.vehicle.id : (e.collider || 0)) + ':' + Math.round(p.x * 1.5) + ',' + Math.round(p.y * 2) + ',' + Math.round(p.z * 1.5);
          }
          if (!isGlass) return;
          key = key || ('g' + Math.round(p.x / 1.2) + ',' + Math.round(p.y / 1.2) + ',' + Math.round(p.z / 1.2));
          var dir = shotDir(p), g = ray({ x: p.x, y: p.y + 0.05, z: p.z }, { x: 0, y: -1, z: 0 }, 6, false), fy = g && g.t != null ? p.y + 0.05 - g.t : p.y - 1.2;
          var hk = Z.hits[key] = (Z.hits[key] || 0) + 1;
          if (hk >= (e.vehicle ? 3 : 4)) { // it gives way: a burst of glass, the cracks fall out with it
            Z.hits[key] = 0; shards(p, n, dir, e.vehicle ? 40 : 70, fy);
            for (var i = DEC.length - 1; i >= 0; i--) if (DEC[i].key === key) { try { SC().remove(DEC[i].m); DEC[i].m.material.dispose(); } catch (er) {} DEC.splice(i, 1); }
            return;
          }
          decal(TX.crack, p, n, rnd(0.22, 0.42) * (hk > 1 ? 1.4 : 1), 'crack', { key: key });
          shards(p, n, dir, 8 + (Math.random() * 8 | 0), fy);
        };

        // ---------- pain: hurt flash, blood on screen, heartbeat at low health ----------
        var hurt = null, drops = null, dctx = null;
        function painFrame(dt) {
          var p = sp(); if (!p || !hurt) return;
          var h = p.health; if (Z.hp != null && h < Z.hp - 0.5 && opt('rrPainFx', true) !== false) { var dmg = Z.hp - h; Z.dmg = Math.min(1, Z.dmg + dmg / 35); shake = Math.max(shake, Math.min(0.08, dmg / 400)); if (dmg > 6) splatScreen(Math.min(1, dmg / 40)); }
          Z.hp = h;
          Z.dmg = Math.max(0, Z.dmg - dt * 0.6);
          var low = h > 0 && h < 30 ? (0.25 + 0.2 * Math.sin(performance.now() / 160)) * (1 - h / 30) : 0;
          hurt.style.opacity = Math.min(1, Z.dmg + low).toFixed(3);
          var dop = +drops.style.opacity || 0; if (dop > 0) drops.style.opacity = Math.max(0, dop - dt * 0.18).toFixed(3);
        }
        function splatScreen(k) {
          if (!dctx) return; var w = drops.width = innerWidth, hh = drops.height = innerHeight;
          dctx.clearRect(0, 0, w, hh);
          for (var i = 0; i < 4 + k * 10; i++) {
            var edge = Math.random() < 0.5, x = edge ? (Math.random() < 0.5 ? rnd(0, w * 0.18) : rnd(w * 0.82, w)) : rnd(0, w), y = edge ? rnd(0, hh) : (Math.random() < 0.5 ? rnd(0, hh * 0.18) : rnd(hh * 0.82, hh)), r = rnd(12, 50) * (0.6 + k);
            var gr = dctx.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(120,0,0,.85)'); gr.addColorStop(0.8, 'rgba(90,0,0,.6)'); gr.addColorStop(1, 'rgba(60,0,0,0)'); dctx.fillStyle = gr; dctx.beginPath(); dctx.arc(x, y, r, 0, 7); dctx.fill();
            dctx.fillStyle = 'rgba(90,0,0,.55)'; dctx.fillRect(x - 1.5, y, 3, rnd(20, 90) * k);
          }
          drops.style.opacity = Math.min(0.9, 0.45 + k * 0.5).toFixed(2);
        }

        // ---------- frame loop ----------
        var lastF = 0;
        function frame(t) {
          requestAnimationFrame(frame); var dt = lastF ? Math.min(0.1, (t - lastF) / 1000) : 0; lastF = t; if (!dt) return;
          try { mfFrame(dt); } catch (e) { E('muzzle', e); }
          try { decFrame(); } catch (e) { E('decals', e); }
          try { shFrame(dt); } catch (e) { E('glass', e); }
          try { painFrame(dt); } catch (e) { E('pain', e); }
        }
        Z.tick = function () {
          if (!dot) { dot = el('div'); dot.id = 'rr96-dot'; document.body.appendChild(dot); hurt = el('div'); hurt.id = 'rr96-hurt'; document.body.appendChild(hurt); drops = document.createElement('canvas'); drops.id = 'rr96-drops'; document.body.appendChild(drops); dctx = drops.getContext('2d'); }
          var rr = R(), g = gunOut(), fpOn = !!(FPV.active && FPV.active()), show = g && !fpOn && opt('rrShoulder', true) !== false && rr && !rr.firstPerson && !rr.scoped;
          dot.style.display = show ? 'block' : 'none';
          document.body.classList.toggle('rr96-aim', !!show);
          if (window.__RR_ALTAIM && !g) window.__RR_ALTAIM = false;
          var aiming = !!(rr && (rr.targetHeld || rr.aiming));
          window.__RR_AIMRUNK = window.__RR_AIMRUN && aiming ? (Z.shift ? 1.9 : 1.12) : 1;
        };
        Z.start = function () {
          css('rr96-css', Z.css);
          if (FPV && FPV.pre && FPV.post) { FPV.pre.push(function (r2, fp) { try { pre(r2, fp); } catch (e) { E('shoulder', e); } }); FPV.post.push(function (r2) { try { post(r2); } catch (e) {} }); }
          requestAnimationFrame(frame);
          setInterval(function () { try { Z.tick(); } catch (e) { E('tick', e); } }, 100);
        };
        Z.cmd = function (p) {
          var a = p[1], b = p[2], on = b !== 'off';
          if (a === 'shoulder') { store.rrShoulder = on; save(); return 'Shoulder camera with a gun out ' + (on ? 'on' : 'off') + '.'; }
          if (a === 'run') { store.rrAimRun = on; window.__RR_AIMRUN = on; save(); return 'Moving and running while aiming ' + (on ? 'on' : 'off') + '.'; }
          if (a === 'muzzle') { store.rrMuzzle = on; save(); return 'Realistic muzzle flash ' + (on ? 'on' : 'off') + '.'; }
          if (a === 'gore') { if (b === '1' || b === '2' || b === '3') { store.rrGoreLevel = +b; store.rrGore = true; } else store.rrGore = on; save(); return 'Blood and gore ' + (store.rrGore === false ? 'off' : 'level ' + (store.rrGoreLevel || 2) + ' (1 normal, 2 graphic, 3 extreme)') + '.'; }
          if (a === 'glass') { store.rrGlass = on; save(); return 'Glass cracks and shards ' + (on ? 'on' : 'off') + '.'; }
          if (a === 'pain') { store.rrPainFx = on; save(); return 'Pain effects (red flash, blood on screen, heartbeat) ' + (on ? 'on' : 'off') + '.'; }
          if (a === 'clean') { var sc = SC(); DEC.splice(0).forEach(function (d) { try { sc.remove(d.m); d.m.material.dispose(); } catch (e) {} }); SH.splice(0).forEach(function (s) { try { sc.remove(s.m); } catch (e) {} }); return 'Blood, cracks and glass cleaned up.'; }
          return 'Combat: shoulder camera ' + (opt('rrShoulder', true) !== false ? 'on' : 'off') + ', run while aiming ' + (window.__RR_AIMRUN ? 'on' : 'off') + ', muzzle flash ' + (opt('rrMuzzle', true) !== false ? 'on' : 'off') + ', gore ' + (opt('rrGore', true) === false ? 'off' : 'level ' + opt('rrGoreLevel', 2)) + ', glass ' + (opt('rrGlass', true) !== false ? 'on' : 'off') + ', ' + DEC.length + ' blood/crack marks, ' + SH.length + ' shards.' +
            '\n/combat shoulder|run|muzzle|glass|pain on|off | /combat gore 1|2|3|off | /combat clean. Hold Alt (or right click) with a gun out to aim, Shift while aiming to run.';
        };
        return Z;
      })();
      // ---------------- v9.7 vehicle lights: headlights that land on the road and walls, glow, tail and brake lights ----------------
      // San Andreas' own surfaces don't take three.js lights, so each headlight casts a few rays and lays soft light
      // where they land (ground, walls, other cars), stretched at grazing angles, fading with distance, plus a faint
      // bounce around each spot, lens glow on the lamps and red tail and brake lights. In New York (and on the highway
      // and bridge) the city also gets real spot lights from the same lamps (see slop-layer.js).
      var VL = (function () {
        var Z = { on: true, max: 4, pools: true, flares: true, n: 0, rays: 0, err: {}, list: [] };
        function X() { return window.__RR; }
        function T() { var x = X(); return x && x.THREE; }
        function SC() { var x = X(); return x && x.render && x.render.scene; }
        function CAM() { var x = X(); return x && x.render && x.render.camera; }
        function E(n, e) { if (!Z.err[n]) { Z.err[n] = 1; log('v9.7 lights ' + n + ': ' + (e && e.message)); } }
        function bodyOf(v) { if (!v || v.disposed || (v.car && v.car.disposed)) return null; var b = (v.car && v.car.body) || v.body || null; if (!b || b.removed || !b.translation) return null; return b; }
        function curVeh() { var x = X(); try { return x && x.currentVehicle ? x.currentVehicle() : null; } catch (e) { return null; } }
        function hour() { try { var s = X().sim; if (s && Number.isFinite(s.timeMinutes)) return (s.timeMinutes % 1440) / 60; } catch (e) {} return null; }
        function night() { var h = hour(); if (h == null) return 0.7; if (h >= 20.5 || h < 5.5) return 1; if (h >= 18.5) return (h - 18.5) / 2; if (h < 7.5) return (7.5 - h) / 2; return 0; }
        function inNyc() { try { var N = window.RRNYC, p = N && N.pos && N.pos(); return !!(N && N.LAYER && N.LAYER.on && p && N.distToNyc(p) < 300); } catch (e) { return false; } }
        function cars() {
          var out = [], seen = new Set(), x = X();
          try { var f = x && x.fleet; ['cars', 'bikes'].forEach(function (k) { (f && f[k] || []).forEach(function (c) { if (c && !seen.has(c)) { seen.add(c); out.push(c); } }); }); } catch (e) {}
          try { var tr = window.__RR2 && window.__RR2.traffic; (tr && tr.drivers || []).forEach(function (d) { var c = d && d.car; if (c && !seen.has(c)) { seen.add(c); out.push(c); } }); } catch (e) {}
          var pv = curVeh(); if (pv && !seen.has(pv)) out.push(pv);
          return out;
        }
        function texGlow(T3, warm) {
          var cv = document.createElement('canvas'); cv.width = cv.height = 64; var g = cv.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
          gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,.55)'); gr.addColorStop(0.6, 'rgba(255,255,255,.14)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
          g.fillStyle = gr; g.fillRect(0, 0, 64, 64); var t = new T3.CanvasTexture(cv); return t;
        }
        var P = null; // pools
        function pools() {
          if (P && P.sc === SC()) return P; var T3 = T(), sc = SC(); if (!T3 || !sc) return null;
          if (P) try { P.grp.parent && P.grp.parent.remove(P.grp); } catch (e) {}
          var tex = texGlow(T3), grp = new T3.Group(); grp.name = 'RR_VehicleLights'; sc.add(grp);
          var plane = new T3.PlaneGeometry(1, 1);
          function mat(blendAdd) { return new T3.MeshBasicMaterial({ map: tex, color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, blending: T3.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, fog: true, toneMapped: false }); }
          var spots = [], flares = [];
          for (var i = 0; i < 64; i++) { var m = new T3.Mesh(plane, mat()); m.visible = false; m.renderOrder = 5.2; m.frustumCulled = false; grp.add(m); spots.push(m); }
          for (var j = 0; j < 40; j++) { var s = new T3.Sprite(new T3.SpriteMaterial({ map: tex, color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, blending: T3.AdditiveBlending, toneMapped: false })); s.visible = false; s.renderOrder = 6; grp.add(s); flares.push(s); }
          P = { sc: sc, grp: grp, spots: spots, flares: flares, T3: T3, v: new T3.Vector3(), q: new T3.Quaternion(), m: new T3.Matrix4(), a: new T3.Vector3(), b: new T3.Vector3(), c: new T3.Vector3() };
          return P;
        }
        function dims(v, b) {
          if (v._rrDims) return v._rrDims; var d = { len: 2.25, wid: 0.78, h: 0.05 };
          try { var c = b.collider && b.collider(0); var he = c && c.halfExtents && c.halfExtents(); if (he && he.x > 0.3) { d.len = Math.max(he.x, he.z) - 0.05; d.wid = Math.min(he.x, he.z) * 0.78; } } catch (e) {}
          try { var mid = v.modelId || v.model; if (mid === 522 || mid === 461 || mid === 463 || mid === 468 || mid === 521 || mid === 581 || mid === 586 || mid === 523 || mid === 471) { d.bike = true; d.wid = 0; d.len = 1.0; } } catch (e) {}
          v._rrDims = d; return d;
        }
        function led(v) { var m = v.modelId || v.model; return m === 596 || m === 597 || m === 598 || m === 599 || m === 411 || m === 541 || m === 451 || m === 560 || m === 415; }
        Z.frame = function () {
          var pl = pools(); if (!pl) return; var used = 0, fl = 0, T3 = pl.T3, nk = night(), cam = CAM();
          Z.list = [];
          if (!Z.on) { hideFrom(0, 0); return; }
          var N = window.RRNYC, R = N && N.rapier && N.rapier(), w = N && N.world && N.world();
          var cp = cam ? cam.position : null, pv = curVeh(), all = cars(), cand = [];
          for (var i = 0; i < all.length; i++) {
            var v = all[i], b = bodyOf(v); if (!b) continue; var on = !!(v.lightsOn || v.overrideLights === 2) || (v === pv && nk > 0.25);
            var brake = false; try { brake = !!v.brakeLightsActive; } catch (e) {}
            if (!on && !brake) continue; var t = b.translation(); var d = cp ? Math.hypot(t.x - cp.x, t.z - cp.z) : 0; if (d > 160) continue;
            cand.push({ v: v, b: b, t: t, d: v === pv ? -1 : d, on: on, brake: brake });
          }
          cand.sort(function (a, c) { return a.d - c.d; });
          var nyc = inNyc(), doPools = Z.pools && nk > 0.12 && !nyc && R && w && w.castRayAndGetNormal;
          for (var k = 0; k < cand.length && k < 10; k++) {
            var c = cand[k], b2 = c.b, rq = b2.rotation(), q = pl.q.set(rq.x, rq.y, rq.z, rq.w), dm = dims(c.v, b2);
            var f = pl.a.set(0, 0, -1).applyQuaternion(q).clone(), r = pl.b.set(1, 0, 0).applyQuaternion(q).clone(), u = pl.c.set(0, 1, 0).applyQuaternion(q).clone();
            var col = led(c.v) ? 0xdfe9ff : 0xffe6bf, I = c.on ? 0.35 + 0.65 * nk : 0;
            var lamps = dm.bike ? [0] : [-1, 1];
            if (c.on && k < Z.max) Z.list.push({ x: c.t.x + f.x * dm.len, y: c.t.y + dm.h + 0.1, z: c.t.z + f.z * dm.len, dx: f.x, dy: f.y - 0.06, dz: f.z, color: col, I: I, player: c.v === pv, brake: c.brake, rx: c.t.x - f.x * dm.len, rz: c.t.z - f.z * dm.len });
            for (var li = 0; li < lamps.length; li++) {
              var s = lamps[li], lx = c.t.x + f.x * dm.len + r.x * dm.wid * s, ly = c.t.y + f.y * dm.len + r.y * dm.wid * s + dm.h, lz = c.t.z + f.z * dm.len + r.z * dm.wid * s;
              // lens glow on the lamp: brightest looking into it
              if (c.on && Z.flares && fl < pl.flares.length && cp) { var to = pl.v.set(cp.x - lx, cp.y - ly, cp.z - lz), dd = to.length() || 1, face = Math.max(0, (to.x * f.x + to.y * f.y + to.z * f.z) / dd); var fs = pl.flares[fl++]; fs.position.set(lx + f.x * 0.05, ly, lz + f.z * 0.05); fs.material.color.setHex(col); fs.material.opacity = Math.min(1, (0.25 + 0.75 * nk) * (0.25 + face * face * 1.1)); var sz = 0.35 + face * (0.5 + nk * 1.4) + Math.min(2, dd / 60); fs.scale.set(sz, sz, 1); fs.visible = true; }
              // tail / brake lights
              if (fl < pl.flares.length && (c.brake || (c.on && nk > 0.2))) { var ts = pl.flares[fl++]; ts.position.set(c.t.x - f.x * (dm.len + 0.05) + r.x * dm.wid * s, c.t.y + dm.h + 0.12, c.t.z - f.z * (dm.len + 0.05) + r.z * dm.wid * s); ts.material.color.setHex(0xff2010); ts.material.opacity = c.brake ? 0.95 : 0.45 * nk; var tsz = c.brake ? 0.75 + nk * 0.6 : 0.4; ts.scale.set(tsz, tsz, 1); ts.visible = true; }
              if (!doPools || !c.on || k >= Z.max) continue;
              // where the beam lands: a few rays over the beam, each laying light on what it hits
              var DIRS = [[0, -0.07], [-0.2, -0.05], [0.2, -0.05], [-0.1, -0.16], [0.1, -0.16], [0, -0.025]];
              for (var di = 0; di < DIRS.length && used + 2 <= pl.spots.length; di++) {
                var h = DIRS[di][0] + s * 0.04, vv = DIRS[di][1];
                var dx = f.x + r.x * h + u.x * vv, dy = f.y + r.y * h + u.y * vv, dz = f.z + r.z * h + u.z * vv, dl = Math.hypot(dx, dy, dz); dx /= dl; dy /= dl; dz /= dl;
                var hit = null; Z.rays++;
                try { hit = w.castRayAndGetNormal(new R.Ray({ x: lx + dx * 0.4, y: ly + dy * 0.4, z: lz + dz * 0.4 }, { x: dx, y: dy, z: dz }), 45, true, undefined, undefined, undefined, b2); } catch (e) { E('ray', e); doPools = false; break; }
                if (!hit) continue;
                var toi = hit.timeOfImpact != null ? hit.timeOfImpact : hit.toi, n = hit.normal, dist = toi + 0.4; if (!n) continue;
                var ndot = Math.abs(n.x * dx + n.y * dy + n.z * dz); if (ndot < 0.03) continue;
                var px = lx + dx * dist, py = ly + dy * dist, pz = lz + dz * dist;
                var fall = 1 / (1 + Math.pow(dist / (di === 5 ? 16 : 10), 2)), op = Math.min(0.85, I * Math.pow(ndot, 0.6) * fall * (di === 0 || di === 5 ? 1 : 0.75));
                if (op < 0.02) continue;
                var stretch = Math.min(3.2, 1 / Math.max(0.3, ndot)), size = 0.9 + dist * 0.3;
                // orient: the quad lies on the surface, stretched along the beam
                var nn = pl.v.set(n.x, n.y, n.z).normalize(), along = new T3.Vector3(dx, dy, dz); along.addScaledVector(nn, -along.dot(nn)); if (along.lengthSq() < 1e-4) along.set(r.x, r.y, r.z); along.normalize();
                var side = new T3.Vector3().crossVectors(nn, along).normalize();
                pl.m.makeBasis(side, along, nn);
                for (var pass = 0; pass < 2; pass++) {
                  var m = pl.spots[used++]; m.quaternion.setFromRotationMatrix(pl.m); m.position.set(px + n.x * (0.03 + pass * 0.01), py + n.y * (0.03 + pass * 0.01), pz + n.z * (0.03 + pass * 0.01));
                  if (pass === 0) { m.scale.set(size, size * stretch, 1); m.material.opacity = op; m.material.color.setHex(col); }
                  else { m.scale.set(size * 2.6, size * 2.6 * Math.min(2, stretch), 1); m.material.opacity = op * 0.16; m.material.color.setHex(col); } // the light bouncing around the spot
                  m.visible = true;
                }
              }
            }
          }
          Z.n = cand.length; hideFrom(used, fl);
          window.__RR_VLIGHTS = Z.list;
        };
        function hideFrom(u, f) { if (!P) return; for (var i = u; i < P.spots.length; i++) if (P.spots[i].visible) P.spots[i].visible = false; for (var j = f; j < P.flares.length; j++) if (P.flares[j].visible) P.flares[j].visible = false; }
        Z.start = function () {
          Z.on = store.rrVLights !== false; Z.pools = store.rrVLPools !== false; Z.max = store.rrVLMax || 4;
          var last = 0; (function loop(t) { requestAnimationFrame(loop); if (t - last < 30) return; last = t; try { Z.frame(); } catch (e) { E('frame', e); } })(0);
        };
        Z.cmd = function (p) {
          var a = (p[1] || '').toLowerCase(), b = (p[2] || '').toLowerCase(), on = b !== 'off';
          if (a === 'on' || a === 'off') { Z.on = a === 'on'; store.rrVLights = Z.on; save(); if (!Z.on) hideFrom(0, 0); return 'Realistic vehicle lights ' + a + '.'; }
          if (a === 'pools') { Z.pools = on; store.rrVLPools = on; save(); return 'Headlight light on roads and walls ' + (on ? 'on' : 'off') + '.'; }
          if (a === 'cars' && /^[1-8]$/.test(b)) { Z.max = +b; store.rrVLMax = Z.max; save(); return 'Up to ' + b + ' cars light up the street.'; }
          if (a === 'shadows') { store.rrVLShadows = on; save(); return 'Your headlights cast shadows in New York: ' + (on ? 'on' : 'off') + '.'; }
          return 'Vehicle lights ' + (Z.on ? 'on' : 'off') + ': ' + Z.n + ' cars with lights near you, ' + Z.list.length + ' lighting the street, night ' + Math.round(night() * 100) + '%, light on surfaces ' + (Z.pools ? 'on' : 'off') + (inNyc() ? ' (New York: real spot lights)' : '') + '.\n/lights on|off | /lights pools on|off | /lights cars 1-8 | /lights shadows on|off';
        };
        return Z;
      })();

      // ---------------- v6.1: sun rays, glare and vignette (Realism Roleplay sun / moon design) ----------------
      // custom/game.json "sun": { "rays": true, "vignette": true, "strength": 1, "moon": true }
      var Sun = (function () {
        var S = { c: { rays: true, vignette: true, strength: 1, moon: true } }, cv = null, vg = null, ctx = null, a = 0, lastT = 0, blk = false, blkT = 0, V = null;
        S.cfg = function () { var j = (GameCfg.data && GameCfg.data.sun) || {}; S.c = { rays: j.rays !== false, vignette: j.vignette !== false, strength: isFinite(+j.strength) ? Math.max(0, Math.min(2, +j.strength)) : 1, moon: j.moon !== false, enabled: j.enabled !== false }; return S.c; };
        function mk() {
          cv = document.createElement('canvas'); cv.id = 'rr11-sun'; cv.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:3;mix-blend-mode:screen';
          vg = document.createElement('div'); vg.id = 'rr11-vig'; vg.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:3;opacity:0;background:radial-gradient(ellipse 62% 58% at 50% 50%,rgba(0,0,0,0) 45%,rgba(18,8,0,.55) 80%,rgba(8,2,0,.92) 100%)';
          document.body.appendChild(cv); document.body.appendChild(vg); ctx = cv.getContext('2d');
        }
        function frame(t) {
          requestAnimationFrame(frame); var dt = Math.min(0.1, (t - lastT) / 1000 || 0); lastT = t;
          var x = window.__RR, rr = x && x.render, cam = rr && rr.camera, API = window.__RR_SUN, T = x && x.THREE, c = S.c, target = 0, sx = 0, sy = 0, moon = false;
          if (c.enabled !== false && cam && API && T && started() && top == null && !document.hidden) {
            if (!V) V = { d: new T.Vector3(), p: new T.Vector3(), f: new T.Vector3() };
            var d = API.dir();
            if (d && d.area === 0) {
              V.d.set(d.x, d.y, d.z); if (d.y < -0.05) { if (!c.moon) V.d.set(0, -1, 0); else { V.d.multiplyScalar(-1); moon = true; } }
              cam.getWorldDirection(V.f); var dot = V.f.dot(V.d);
              if (V.d.y > -0.02 && dot > 0.3) {
                if (t - blkT > 150) { blkT = t; blk = !!API.blocked({ x: cam.position.x, y: cam.position.y, z: cam.position.z }, { x: V.d.x, y: V.d.y, z: V.d.z }, 500); }
                V.p.copy(cam.position).addScaledVector(V.d, 1000).project(cam);
                if (!blk && V.p.z < 1 && Math.abs(V.p.x) < 1.6 && Math.abs(V.p.y) < 1.6) {
                  var k = Math.max(0, Math.min(1, (dot - 0.55) / 0.43)); k = k * k * (3 - 2 * k);
                  target = k * Math.min(1, (V.d.y + 0.02) / 0.12) * (moon ? 0.3 : 1) * c.strength;
                  sx = (V.p.x + 1) / 2; sy = (1 - V.p.y) / 2;
                }
              }
            }
          }
          a += (target - a) * Math.min(1, dt * 3.5);
          if (!cv) mk();
          var vo = c.vignette && !moon ? Math.min(1, a * 1.1).toFixed(2) : '0'; if (vo !== S.vo) { S.vo = vo; vg.style.opacity = vo; }
          if (a < 0.01) { if (S.on !== false) { S.on = false; cv.style.display = 'none'; } return; }
          if (t - (S.drawn || 0) < 33) return; S.drawn = t;
          if (S.on !== true) { S.on = true; cv.style.display = 'block'; }
          var W = Math.round(innerWidth / 3), H = Math.round(innerHeight / 3); if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
          ctx.clearRect(0, 0, W, H);
          var X = sx * W, Y = sy * H, R0 = Math.max(W, H), warm = moon ? '200,215,255' : '255,226,180';
          ctx.globalCompositeOperation = 'lighter';
          var g = ctx.createRadialGradient(X, Y, 0, X, Y, R0 * 0.55); g.addColorStop(0, 'rgba(' + warm + ',' + (0.85 * a) + ')'); g.addColorStop(0.18, 'rgba(' + warm + ',' + (0.35 * a) + ')'); g.addColorStop(1, 'rgba(' + warm + ',0)');
          ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
          var pn7 = U.perf && U.perf.name ? U.perf.name() : 'auto'; if (pn7 === 'auto') pn7 = autoPreset();
          if (c.rays && (pn7 === 'high' || pn7 === 'ultra')) {
            var n = 24, rot = t / 60000;
            for (var i = 0; i < n; i++) {
              var r1 = Math.sin(i * 12.9898) * 43758.5453, rnd = r1 - Math.floor(r1), ang = (i / n) * Math.PI * 2 + rot + rnd * 0.15, len = R0 * (0.45 + rnd * 0.9), w = 0.012 + rnd * 0.03;
              var lg = ctx.createLinearGradient(X, Y, X + Math.cos(ang) * len, Y + Math.sin(ang) * len); lg.addColorStop(0, 'rgba(' + warm + ',' + (0.22 * a * (0.5 + rnd)) + ')'); lg.addColorStop(1, 'rgba(' + warm + ',0)');
              ctx.fillStyle = lg; ctx.beginPath(); ctx.moveTo(X, Y); ctx.lineTo(X + Math.cos(ang - w) * len, Y + Math.sin(ang - w) * len); ctx.lineTo(X + Math.cos(ang + w) * len, Y + Math.sin(ang + w) * len); ctx.closePath(); ctx.fill();
            }
            // warm haze from the sun's brightness ("gamma rays")
            ctx.fillStyle = 'rgba(' + (moon ? '60,70,90' : '90,55,30') + ',' + (0.22 * a) + ')'; ctx.fillRect(0, 0, W, H);
          }
          ctx.globalCompositeOperation = 'source-over';
        }
        S.start = function () { S.cfg(); requestAnimationFrame(frame); };
        S.status = function () { var c = S.cfg(); return 'Sun effects ' + (c.enabled === false ? 'off' : 'on') + ': rays ' + (c.rays ? 'on' : 'off') + ', vignette ' + (c.vignette ? 'on' : 'off') + ', moon ' + (c.moon ? 'on' : 'off') + ', strength ' + c.strength + (window.__RR_SUN ? '' : '\n(the sun bridge needs the v6.1 installer)') + '\nSet in custom/game.json "sun", then config reload.'; };
        return S;
      })();

      // ---------------- v6.1: custom rigged .glb player model, HARD-CONFIGURED in custom/player.json ----------------
      var PModel = (function () {
        var P = { obj: null, inner: null, mixer: null, clips: [], cur: null, curName: null, url: null, err: null, hidden: [], lp: null, spd: 0, lt: 0 };
        function C() { return GameCfg.player || {}; }
        function cl(v, a, b, d) { v = +v; return isFinite(v) ? Math.max(a, Math.min(b, v)) : d; }
        function remove() { if (P.obj && P.obj.parent) P.obj.parent.remove(P.obj); P.obj = P.inner = P.mixer = P.cur = null; P.curName = null; P.clips = []; }
        P.reload = function () {
          var c = C();
          window.__RR_MOVE = { walk: cl(c.walkSpeed, 0.3, 3, 1), run: cl(c.runSpeed, 0.3, 3, 1) };
          window.__RR_JUMP = Math.sqrt(cl(c.jumpHeight, 0.2, 4, 1));
          var want = c.enabled === true && c.file ? './' + String(c.file).replace(/^\.?\/+/, '') : null;
          if (want !== P.url) { remove(); P.url = want; P.err = null; if (want) load(want, 0); }
          else if (!want) remove();
        };
        function load(u, n) {
          var x = window.__RR; if (!x || !x.GLTFLoader || !x.THREE || !scene()) { if (n < 60) setTimeout(function () { if (P.url === u && !P.obj) load(u, n + 1); }, 1000); return; }
          new x.GLTFLoader().load(u, function (g) {
            if (P.url !== u) return; var T = x.THREE, root = new T.Group(); root.name = 'rr-player-model'; root.userData.__rrPModel = true;
            var m = g.scene || (g.scenes && g.scenes[0]); root.add(m);
            var skinned = 0; m.traverse(function (o) { o.userData.__rrPModel = true; if (o.isMesh) { o.frustumCulled = false; o.castShadow = true; if (o.isSkinnedMesh) skinned++; } });
            P.obj = root; P.inner = m; P.mixer = new T.AnimationMixer(m); P.clips = g.animations || []; P.cur = null; P.curName = null; scene().add(root); root.visible = false;
            if (!skinned) P.err = 'custom/player.json: the model has no skinned (rigged) mesh, so it cannot animate';
            if (!P.clips.length) P.err = 'custom/player.json: the model has no animations inside the .glb';
            log('player model loaded: ' + u + ' (' + P.clips.length + ' animations: ' + P.clips.map(function (k) { return k.name; }).join(', ') + ')');
            toast('Custom player model loaded.', 'Player');
          }, undefined, function (e) { P.err = 'custom/player.json: could not load ' + u + ' (' + ((e && e.message) || 'file missing or not a .glb') + ')'; log(P.err); });
        }
        var FALL = { sprint: ['run', 'walk'], run: ['walk'], crouch: ['idle'], crouchwalk: ['walk'], fall: ['jump', 'idle'], jump: ['fall', 'idle'], swim: ['walk', 'idle'], drive: ['idle'], aim: ['idle'], dead: ['idle'], walk: ['idle'] };
        function find(state) {
          var names = C().animations || {}, tries = [state].concat(FALL[state] || []);
          for (var i = 0; i < tries.length; i++) { var want = names[tries[i]] || tries[i], lw = String(want).toLowerCase(), hit = null;
            P.clips.forEach(function (k) { if (!hit && k.name === want) hit = k; });
            if (!hit) P.clips.forEach(function (k) { if (!hit && String(k.name).toLowerCase().indexOf(lw) >= 0) hit = k; });
            if (hit) return hit; }
          return P.clips[0] || null;
        }
        function play(state) {
          if (!P.mixer || state === P.curName) return; var k = find(state); if (!k) return;
          var T = window.__RR.THREE, act = P.mixer.clipAction(k), bl = cl(C().animationBlend, 0, 2, 0.2);
          if (act === P.cur) { P.curName = state; return; }
          act.reset(); act.enabled = true; act.setEffectiveWeight(1); act.setEffectiveTimeScale(1);
          if (state === 'jump' || state === 'dead') { act.setLoop(T.LoopOnce, 1); act.clampWhenFinished = true; } else act.setLoop(T.LoopRepeat, Infinity);
          act.play(); if (P.cur) P.cur.crossFadeTo(act, bl, false); P.cur = act; P.curName = state;
        }
        function stateOf(sp, rr) {
          if (veh()) return 'drive'; if (!(sp.health > 0)) return 'dead'; if (sp.swimming) return 'swim';
          if (!sp.grounded) return (sp.verticalSpeed || 0) > 1 ? 'jump' : 'fall';
          var v = P.spd; if (sp.crouched) return v > 0.3 ? 'crouchwalk' : 'crouch';
          if ((rr.targetHeld || rr.aiming) && v < 0.4) return 'aim';
          return v < 0.25 ? 'idle' : v < 2.7 ? 'walk' : v < 5.8 ? 'run' : 'sprint';
        }
        // runs just before each frame is drawn: place the model on the player and hide the game's own player meshes
        P.pre = function (rr, firstPerson) {
          if (!P.obj) return; var c = C(), sp = window.__RR.sim && window.__RR.sim.player, nc = rr.nativeCharacter, nr = nc && nc.root; if (!sp || !nr) { P.obj.visible = false; return; }
          var T = window.__RR.THREE, now = performance.now(), dt = Math.min(0.1, (now - P.lt) / 1000 || 0); P.lt = now;
          var pp = sp.position; if (P.lp && dt > 0) { var s0 = Math.hypot(pp.x - P.lp.x, pp.z - P.lp.z) / dt; P.spd += (Math.min(20, s0) - P.spd) * Math.min(1, dt * 8); } P.lp = { x: pp.x, z: pp.z };
          var inCar = !!veh(), show = !(inCar && c.showInVehicle !== true) && !(firstPerson && c.showInFirstPerson !== true) && nr.visible !== false;
          P.obj.visible = show;
          if (show) {
            nr.updateWorldMatrix(true, false); var q = P.q || (P.q = new T.Quaternion()), yq = P.yq || (P.yq = new T.Quaternion()), ax = P.ax || (P.ax = new T.Vector3(0, 1, 0));
            nr.getWorldPosition(P.obj.position); nr.getWorldQuaternion(q); yq.setFromAxisAngle(ax, cl(c.rotation, -360, 360, 0) * Math.PI / 180); P.obj.quaternion.copy(q).multiply(yq);
            var o = c.offset || {}, sc = cl(c.scale, 0.01, 100, 1); P.obj.scale.setScalar(sc); P.inner.position.set(cl(o.x, -10, 10, 0) / sc, cl(o.z, -10, 10, -1) / sc, cl(o.y, -10, 10, 0) / sc);
            play(stateOf(sp, rr)); P.mixer.update(dt);
          }
          if (c.hideGamePlayer !== false && (show || firstPerson)) nr.traverse(function (m) { if (m.isMesh && m.visible && !m.userData.__rrPModel) { m.visible = false; P.hidden.push(m); } });
        };
        P.post = function () { while (P.hidden.length) P.hidden.pop().visible = true; };
        P.status = function () { var c = C(); return 'Custom player model: ' + (c.enabled === true ? (P.obj ? 'loaded (' + c.file + ', ' + P.clips.length + ' animations' + (P.curName ? ', playing ' + P.curName : '') + ')' : P.err ? 'not loaded' : 'loading ' + c.file) : 'off') + (P.err ? '\n' + P.err : '') + (GameCfg.pErr ? '\n' + GameCfg.pErr : '') + '\nWalk speed x' + window.__RR_MOVE.walk + ', run speed x' + window.__RR_MOVE.run + ', jump x' + cl(c.jumpHeight, 0.2, 4, 1) + '\nSet in custom/player.json, then config reload.'; };
        FPV.pre.push(P.pre); FPV.post.push(P.post);
        window.__RR_MOVE = { walk: 1, run: 1 }; window.__RR_JUMP = 1;
        return P;
      })();

      // =====================================================================
      // v6.2 ARMS: weapon settings (custom/weapons.json) with custom gun sounds, extra guns
      // (Glocks, revolver, Draco, AR-15), switches, binary triggers, lasers and lights,
      // a flashlight, the new gun store, illegal gun dealers, the drug dealer job
      // (custom/npcs.json) and job workplace icons on the map.
      // =====================================================================
      var Arms = (function () {
        var A = { cfg: null, err: null, npc: null, nErr: null, light: false }, EFF = {}, peds = {}, spawning = {}, cool = {};
        var NPC_DEF = {"settings":{"interactionRadius":3.0,"activationRadius":65.0,"despawnRadius":110.0,"buyerCooldownMinutes":8,"buyerIcon":52,"supplierIcon":62},"products":[{"item":"weed","name":"Bag of weed","buy":20,"sellMin":38,"sellMax":55},{"item":"pills","name":"Baggie of pills","buy":35,"sellMin":60,"sellMax":90},{"item":"cocaine","name":"Baggie of white powder","buy":70,"sellMin":120,"sellMax":175}],"npcs":[{"id":"LS_GANTON_NEIGHBORHOOD_01","type":"buyer","x":2501,"y":-1664,"z":13.4,"heading":0,"area":"Grove Street cul-de-sac (exact anchor from your file)"},{"id":"LS_GANTON_COURIER_01","type":"buyer","x":2232,"y":-1728,"z":13.5,"heading":0,"area":"Ganton gym strip"},{"id":"LS_GANTON_STORY_01","type":"gundealer","x":2248,"y":-1695,"z":13.6,"heading":0,"area":"alley behind the Ganton shops"},{"id":"LS_IDLEWOOD_MECHANIC_01","type":"off","x":2062,"y":-1830,"z":13.5,"heading":0,"area":"Idlewood Pay n Spray (exact anchor from your file)"},{"id":"LS_IDLEWOOD_RESTAURANT_01","type":"buyer","x":2110,"y":-1790,"z":13.5,"heading":0,"area":"Idlewood food strip"},{"id":"LS_IDLEWOOD_ALLEY_STORY_01","type":"gundealer","x":2018,"y":-1705,"z":13.5,"heading":0,"area":"Idlewood alley"},{"id":"LS_WILLOWFIELD_TOW_01","type":"off","x":2420,"y":-1980,"z":13.5,"heading":0,"area":"Willowfield"},{"id":"LS_WILLOWFIELD_PARTS_01","type":"supplier","x":2445,"y":-2015,"z":13.5,"heading":0,"area":"Willowfield warehouses"},{"id":"LS_ELCORONA_DELIVERY_01","type":"buyer","x":1820,"y":-2000,"z":13.5,"heading":0,"area":"El Corona"},{"id":"LS_MARKET_REPORTER_01","type":"off","x":1030,"y":-1335,"z":13.5,"heading":0,"area":"Market"},{"id":"LS_DOWNTOWN_TAXI_01","type":"off","x":1530,"y":-1320,"z":14.0,"heading":0,"area":"Downtown"},{"id":"LS_PERSHING_EVENT_01","type":"buyer","x":1480,"y":-1700,"z":14.0,"heading":0,"area":"Pershing Square"},{"id":"RC_MONTGOMERY_GENERAL_01","type":"buyer","x":1310,"y":270,"z":19.5,"heading":0,"area":"Montgomery"},{"id":"RC_DILLIMORE_SERVICE_01","type":"off","x":715,"y":-460,"z":16.3,"heading":0,"area":"Dillimore"},{"id":"RC_BLUEBERRY_FARM_01","type":"supplier","x":255,"y":-55,"z":1.6,"heading":0,"area":"Blueberry"},{"id":"RC_PALOMINO_EVENT_01","type":"buyer","x":2300,"y":40,"z":26.5,"heading":0,"area":"Palomino Creek"},{"id":"RC_MONTGOMERY_STORY_01","type":"gundealer","x":1380,"y":200,"z":19.5,"heading":0,"area":"Montgomery outskirts"},{"id":"FC_FARM_DISPATCH_01","type":"supplier","x":-1060,"y":-1195,"z":129.2,"heading":0,"area":"Flint County farm"},{"id":"FC_FLINT_INTERSECTION_01","type":"buyer","x":-80,"y":-1165,"z":2.3,"heading":0,"area":"Flint Intersection gas station"},{"id":"FC_FALLOW_BRIDGE_01","type":"off","x":595,"y":-375,"z":16.0,"heading":0,"area":"Fallow Bridge area"},{"id":"FC_FARM_STORY_01","type":"gundealer","x":-380,"y":-1440,"z":25.7,"heading":0,"area":"Flint County farmhouse"},{"id":"WH_MOUNT_CHILIAD_GUIDE_01","type":"off","x":-2085,"y":-2350,"z":30.6,"heading":0,"area":"Chiliad trail, Angel Pine side"},{"id":"WH_ANGEL_PINE_SERVICE_01","type":"supplier","x":-2100,"y":-2440,"z":30.6,"heading":0,"area":"Angel Pine"},{"id":"WH_ANGEL_PINE_MEDIC_01","type":"off","x":-2200,"y":-2300,"z":30.6,"heading":0,"area":"Angel Pine clinic"},{"id":"WH_MOUNT_CHILIAD_PHOTO_01","type":"off","x":-2320,"y":-1625,"z":483.7,"heading":0,"area":"Mount Chiliad summit"},{"id":"SF_DOHERTY_MECHANIC_01","type":"off","x":-2057.35,"y":150.8,"z":28.8,"heading":0,"area":"Doherty garage (exact anchor from your file)"},{"id":"SF_DOHERTY_COURIER_01","type":"buyer","x":-2030,"y":175,"z":28.8,"heading":0,"area":"Doherty"},{"id":"SF_DOHERTY_STORY_01","type":"gundealer","x":-2035,"y":130,"z":28.8,"heading":0,"area":"Doherty lane"},{"id":"SF_GARCIA_TAXI_01","type":"off","x":-2250,"y":10,"z":35.3,"heading":0,"area":"Garcia"},{"id":"SF_HASHBURY_EVENT_01","type":"buyer","x":-2470,"y":-130,"z":25.6,"heading":0,"area":"Hashbury"},{"id":"SF_JUNIPER_COURIER_01","type":"buyer","x":-2490,"y":520,"z":30.0,"heading":0,"area":"Juniper Hill"},{"id":"SF_QUEENS_PHOTO_01","type":"off","x":-2430,"y":250,"z":35.0,"heading":0,"area":"Queens"},{"id":"SF_BAYSIDE_FERRY_01","type":"buyer","x":-2470,"y":2300,"z":4.9,"heading":0,"area":"Bayside"},{"id":"SF_BAYSIDE_MARINA_01","type":"supplier","x":-2280,"y":2290,"z":4.9,"heading":0,"area":"Bayside Marina"},{"id":"SF_PANOPTICON_RURAL_01","type":"off","x":-560,"y":-170,"z":78.0,"heading":0,"area":"The Panopticon"},{"id":"TR_EL_QUEBRADOS_COURIER_01","type":"buyer","x":-1480,"y":2610,"z":55.8,"heading":0,"area":"El Quebrados"},{"id":"TR_ARCO_DEL_OESTE_SERVICE_01","type":"off","x":-810,"y":1540,"z":26.9,"heading":0,"area":"Las Barrancas / Arco del Oeste"},{"id":"TR_SHADY_CREEKS_STORY_01","type":"gundealer","x":-1430,"y":2650,"z":55.8,"heading":0,"area":"Tierra Robada (move it to Shady Creeks if you prefer)"},{"id":"TR_DESERT_LOOKOUT_01","type":"off","x":-1300,"y":2000,"z":60.0,"heading":0,"area":"Tierra Robada desert"},{"id":"BC_FORT_CARSON_SERVICE_01","type":"off","x":-90,"y":1110,"z":19.7,"heading":0,"area":"Fort Carson"},{"id":"BC_FORT_CARSON_DELIVERY_01","type":"buyer","x":-175,"y":1035,"z":19.7,"heading":0,"area":"Fort Carson shops"},{"id":"BC_LAS_BRUJAS_STORY_01","type":"gundealer","x":-370,"y":2240,"z":42.5,"heading":0,"area":"Las Brujas"},{"id":"BC_VERDANT_MEADOWS_TECH_01","type":"supplier","x":410,"y":2530,"z":16.5,"heading":0,"area":"Verdant Meadows"},{"id":"BC_DESERT_RESCUE_01","type":"off","x":620,"y":1690,"z":7.0,"heading":0,"area":"Bone County gas station"},{"id":"LV_STRIP_HOSPITALITY_01","type":"buyer","x":2040,"y":1340,"z":10.8,"heading":0,"area":"The Strip"},{"id":"LV_ROCKSHORE_TAXI_01","type":"off","x":2540,"y":1050,"z":10.8,"heading":0,"area":"Rockshore"},{"id":"LV_REDSANDS_MECHANIC_01","type":"off","x":1970,"y":2160,"z":10.8,"heading":0,"area":"Redsands"},{"id":"LV_WHITEWOOD_EVENT_01","type":"buyer","x":1030,"y":2000,"z":10.8,"heading":0,"area":"Whitewood Estates"},{"id":"LV_PILGRIM_COURIER_01","type":"buyer","x":2590,"y":1480,"z":10.8,"heading":0,"area":"Pilgrim"},{"id":"LV_PRICKLE_PINE_SERVICE_01","type":"supplier","x":1600,"y":2780,"z":10.8,"heading":0,"area":"Prickle Pine"},{"id":"LV_MONTGOMERY_DESERT_01","type":"buyer","x":1385,"y":460,"z":20.0,"heading":0,"area":"Montgomery intersection gas station"},{"id":"LV_LAS_PAYASADAS_STORY_01","type":"gundealer","x":-230,"y":2700,"z":62.7,"heading":0,"area":"Las Payasadas"}],"gunStores":[["Ammu-Nation Willowfield",2400.5,-1981.5,13.5],["Ammu-Nation Market",1368.4,-1279.8,13.5],["Ammu-Nation Angel Pine",-2093.6,-2464.3,30.6],["Ammu-Nation Palomino Creek",2333.5,61.6,26.7],["Ammu-Nation Ocean Flats",-2626.4,208.9,4.8],["Ammu-Nation Fort Carson",-315.6,829.9,14.2],["Ammu-Nation El Quebrados",-1508.9,2610.0,55.8],["Ammu-Nation Come-A-Lot",2159.5,943.2,10.8],["Ammu-Nation Old Venturas Strip",2538.6,2083.9,10.8],["Ammu-Nation Blueberry",243.2,-178.3,1.6]],"workplaces":{"police":{"sprite":30,"places":[["LSPD Pershing Square",1554,-1675,16],["SFPD Downtown",-1605,712,13],["LVPD Roca Escalante",2287,2431,10.8]]},"sheriff":{"sprite":30,"places":[["Sheriff Dillimore",627,-571,17],["Sheriff Fort Carson",-217,979,19.5],["Sheriff El Quebrados",-1390,2637,55.9],["Sheriff Angel Pine",-2161,-2385,30.6]]},"construction":{"sprite":11,"places":[["Ocean Docks yard",2770,-2420,13],["Doherty building site",-2068,230,31]]},"burgershot":{"sprite":10,"places":[["Burger Shot Marina",810,-1616,13],["Burger Shot Temple",1199,-918,43],["Burger Shot Garcia",-2336,-166,35],["Burger Shot Juniper Hollow",-2356,1008,50]]},"pizza":{"sprite":29,"places":[["Well Stacked Pizza Idlewood",2105,-1806,13],["Well Stacked Pizza Montgomery",1367,248,19.5],["Well Stacked Pizza Palomino Creek",2331,75,26.5],["Well Stacked Pizza Esplanade North",-1808,945,24.9]]},"clothes":{"sprite":45,"places":[["Binco Ganton",2244,-1663,15],["Binco Juniper Hill",-2374,910,45],["Binco Las Venturas",2102,2257,10.8]]}}};
        var VAR_DEF = {"glock17":{"base":22,"name":"Glock 17","rpm":0,"reloadSeconds":1.4,"magazine":17,"mode":"semi","switchRpm":1100,"fireSound":"","reloadSound":"","volume":1.0},"glock19":{"base":22,"name":"Glock 19","rpm":0,"reloadSeconds":1.4,"magazine":15,"mode":"semi","switchRpm":1100,"fireSound":"","reloadSound":"","volume":1.0},"glock43":{"base":22,"name":"Glock 43 (semi-auto)","rpm":0,"reloadSeconds":1.3,"magazine":6,"mode":"semi","switchRpm":1000,"fireSound":"","reloadSound":"","volume":1.0},"glock_tan":{"base":22,"name":"Peanut Butter Glock (tan)","rpm":0,"reloadSeconds":1.4,"magazine":17,"mode":"semi","switchRpm":1100,"fireSound":"","reloadSound":"","volume":1.0},"revolver":{"base":24,"name":".357 Revolver","rpm":110,"reloadSeconds":2.6,"magazine":6,"mode":"semi","fireSound":"","reloadSound":"","volume":1.0},"draco":{"base":30,"name":"Draco","rpm":0,"reloadSeconds":2.2,"magazine":30,"mode":"semi","switchRpm":700,"fireSound":"","reloadSound":"","volume":1.0},"draco_sw":{"base":30,"name":"Draco (switch)","rpm":700,"reloadSeconds":2.2,"magazine":30,"mode":"auto","fireSound":"","reloadSound":"","volume":1.0},"ar15":{"base":31,"name":"AR-15","rpm":0,"reloadSeconds":2.0,"magazine":30,"mode":"semi","fireSound":"","reloadSound":"","volume":1.0}};
        function WP() { return window.__RR_WEAPONS || null; }
        function R2() { return window.__RR2 || {}; }
        function now() { return Date.now(); }
        function tr(p, up) { return { x: p.x, y: p.z + (up || 0), z: -p.y }; }
        function C() { return A.cfg || { weapons: {}, variants: VAR_DEF, switchRpm: 1100 }; }
        function N() { return A.npc || NPC_DEF; }
        function S() { var s = N().settings || {}; return { ir: +s.interactionRadius || 3, ar: +s.activationRadius || 65, dr: +s.despawnRadius || 110, cool: (+s.buyerCooldownMinutes || 8) * 60000, bi: s.buyerIcon != null ? +s.buyerIcon : 52, si: s.supplierIcon != null ? +s.supplierIcon : 62 }; }
        function vars() { var c = C(), v = {}, k; for (k in VAR_DEF) v[k] = VAR_DEF[k]; for (k in (c.variants || {})) v[k] = c.variants[k]; return v; }
        function curVar(g) { var m = opt('rrVar', {}) || {}; return m[g] && vars()[m[g]] ? m[g] : null; }
        function keyOf(g) { return curVar(g) || ('w' + g); }
        function modsOf(key) { var m = opt('rrWMods', {}) || {}; return m[key] || {}; }
        function setMod(key, k, v) { var m = opt('rrWMods', {}) || {}; m[key] = m[key] || {}; if (v) m[key][k] = 1; else delete m[key][k]; store.rrWMods = m; save(); A.refresh(); }
        function num(x) { x = +x; return isFinite(x) && x > 0 ? x : 0; }
        // ---------------- effective settings per GTA weapon number ----------------
        var orig = {};
        A.refresh = function () {
          var c = C(), V = vars(), out = {};
          for (var g = 1; g <= 46; g++) {
            var b = (c.weapons || {})[g] || {}, vid = curVar(g), v = vid ? V[vid] || {} : {}, m = modsOf(vid || 'w' + g), o = {};
            [b, v].forEach(function (src) { for (var k in src) if (src[k] !== '' && src[k] != null && k !== 'name' && k !== 'base') { if (typeof src[k] === 'number' && src[k] === 0) continue; o[k] = src[k]; } });
            if (m['switch']) { o.mode = 'auto'; o.rpm = num(v.switchRpm) || num(c.switchRpm) || 1100; }
            else if (m.binary && o.mode !== 'auto') o.mode = 'binary';
            var e = { mode: o.mode || 'game', interval: num(o.rpm) ? 60 / num(o.rpm) : 0, reload: num(o.reloadSeconds), magazine: num(o.magazine), fire: o.fireSound || '', rel: o.reloadSound || '', vol: o.volume != null ? Math.max(0, Math.min(1, +o.volume)) : 1,
              laser: !!m.laser, light: !!m.light, name: v.name || b.name || '' };
            if (e.mode !== 'game' || e.interval || e.reload || e.magazine || e.fire || e.rel || e.laser || e.light) out[g] = e;
          }
          EFF = out;
          var D = window.__RR_WDEFS; if (D && D.forEach) D.forEach(function (w) { var b = (c.weapons || {})[w.id] || {}; if (!orig[w.id]) orig[w.id] = { range: w.range, spread: w.spread };
            w.range = num(b.range) || orig[w.id].range; w.spread = b.spread != null && isFinite(+b.spread) && +b.spread >= 0 ? +b.spread : orig[w.id].spread; });
        };
        window.__RR_WCFG = function (id) { return EFF[id] || null; };
        // ---------------- trigger modes: semi-auto and binary ----------------
        var TR = { shot: false, last: 0, extra: false };
        window.__RR_TRIG = {
          ok: function (id, firing) {
            var e = EFF[id], m = e && e.mode; if (!m || m === 'game' || m === 'auto') return true;
            if (!firing) return true;
            var t = now(); if (t - TR.last > 160 || TR.id !== id) TR.shot = false; TR.last = t; TR.id = id;
            var w = WP(), inv = w && w.inv; if (inv && (inv.cooldown > 0 || inv.reloading)) return !TR.shot;
            if (TR.shot) return false; TR.shot = true; return true;
          },
          extra: function (id) { var e = EFF[id]; if (!TR.extra || !e || e.mode !== 'binary') return false; var w = WP(), inv = w && w.inv; if (inv && (inv.cooldown > 0 || inv.reloading)) return false; TR.extra = false; return true; }
        };
        setInterval(function () { if (TR.shot && now() - TR.last > 120) { TR.shot = false; var w = WP(), id = w && w.inv && w.inv.selected, e = EFF[id]; if (e && e.mode === 'binary') { TR.extra = true; setTimeout(function () { TR.extra = false; }, 400); } } }, 40);
        // ---------------- custom gun sounds ----------------
        var snd = {};
        function audio(f) { if (!f) return null; var u = /^(https?:)?\/\//.test(f) || f.charAt(0) === '/' || f.indexOf('./') === 0 ? f : './custom/audio/weapons/' + f; if (!snd[u]) { snd[u] = new Audio(u); snd[u].preload = 'auto'; } return snd[u]; }
        function play(f, vol) { var a = audio(f); if (!a) return false; try { var c = a.cloneNode(); c.volume = vol; var p = c.play(); if (p && p.catch) p.catch(function () {}); } catch (e) { return false; } return true; }
        window.__RR_WSOUND = function (ev, id, p, source) {
          if (source && source !== 'player') return false; var w = WP(); if (!w || !w.inv || w.inv.selected !== id) return false;
          var e = EFF[id]; if (!e) return false;
          try { var me = window.__RR.sim.player.position; if (p && Math.hypot(p.x - me.x, p.y - me.y, p.z - me.z) > 4) return false; } catch (x) {}
          if (ev === 'fire' && e.fire) return play(e.fire, e.vol);
          if (ev === 'reloadA' && e.rel) return play(e.rel, e.vol);
          if (ev === 'reloadB' && e.rel) return true;
          return false;
        };
        // ---------------- items: extra guns, mods, attachments ----------------
        A.items = function () {
          var I = Inv, V = vars();
          Object.keys(V).forEach(function (k) { var v = V[k]; I.defs[k] = { id: k, name: v.name || k, type: 'weapon', gta: +v.base || 22, ammo: (+v.magazine || 15) * 3, w: (+v.base === 30 || +v.base === 31) ? 3.2 : 1.0, stack: 1, variant: true, illegal: k === 'draco_sw', icon: '🔫' }; });
          var X = [['glock_switch', 'Glock switch (auto sear)', 'mod', { w: 0.05, illegal: true, icon: '⚙', fits: [22, 30], only: '^(glock|draco)', mod: 'switch' }], ['binary_trigger', 'Binary trigger', 'mod', { w: 0.1, icon: '⚙', fits: [22, 24, 28, 29, 30, 31, 32], mod: 'binary' }],
            ['att_laser', 'Laser sight', 'attach', { w: 0.1, icon: '🔴', fits: [22, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34], mod: 'laser' }], ['att_light', 'Weapon light', 'attach', { w: 0.1, icon: '🔦', fits: [22, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34], mod: 'light' }]];
          X.forEach(function (x) { var d = { id: x[0], name: x[1], type: x[2], w: 0.5, stack: 20 }; for (var k in x[3]) d[k] = x[3][k]; I.defs[x[0]] = d; });
          if (I.defs.nightstick) I.defs.nightstick.name = 'Baton (nightstick)';
          if (I.defs.flashlight) { I.defs.flashlight.icon = '🔦'; I.defs.flashlight.light = true; }
        };
        function held() { var w = WP(); return w && w.inv ? w.inv.selected : 0; }
        function install(d, quiet) {
          var g = held(); if (!g || d.fits.indexOf(g) < 0 || (d.only && !new RegExp(d.only, 'i').test(String(keyOf(g))))) { if (!quiet) toast('Hold a gun it fits (' + d.name + ': ' + (d.mod === 'switch' ? 'any Glock or a Draco. It does not fit a Tec-9 or a MAC-11' : 'pistols, SMGs and rifles') + ') and use it again.', 'Weapons'); return false; }
          var key = keyOf(g); if (modsOf(key)[d.mod]) { if (!quiet) toast('That gun already has a ' + d.name.toLowerCase() + '.', 'Weapons'); return false; }
          setMod(key, d.mod, true); toast(d.name + ' fitted to your ' + (EFF[g] && EFF[g].name || Inv.def(key) && Inv.def(key).name || 'gun') + (d.mod === 'light' ? '. L turns it on and off.' : '.'), 'Weapons'); return true;
        }
        window.__RR_ARMS_USE = function (e, d) {
          if (d.light || e.id === 'flashlight') { A.toggleLight(); return true; }
          if (d.type === 'mod' || d.type === 'attach') { if (install(d)) Inv.take(e, 1); return true; }
          return false;
        };
        // ---------------- flashlight, weapon light, laser ----------------
        var L3 = null, ov = null;
        function dark() { try { var d = window.__RR_SUN && window.__RR_SUN.dir(); return d ? d.y < 0.08 || d.area > 0 : true; } catch (e) { return true; } }
        A.toggleLight = function () {
          var g = held(), e = EFF[g], has = (e && e.light) || Inv.has('flashlight');
          if (!has) return toast('You need a flashlight (gun store) or a weapon light on your gun.', 'Light');
          A.light = !A.light; toast(A.light ? 'Light on.' : 'Light off.', (e && e.light && g) ? 'Weapon light' : 'Flashlight');
        };
        function frame() {
          requestAnimationFrame(frame);
          try { frame2(); } catch (e) { if (!A.ferr) { A.ferr = 1; log('light/laser: ' + e.message); } }
        }
        function frame2() {
          var x = window.__RR, T = x && x.THREE, rr = x && x.render, sc = rr && rr.scene, cam = rr && rr.camera;
          if (!T || !sc || !cam) return;
          if (!L3) {
            L3 = { spot: new T.SpotLight(0xfff4e0, 6, 70, 0.42, 0.45, 1.2), dot: new T.Mesh(new T.SphereGeometry(0.045, 8, 6), new T.MeshBasicMaterial({ color: 0xff1010, depthTest: true })),
              line: new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(), new T.Vector3(0, 0, 1)]), new T.LineBasicMaterial({ color: 0xff2020, transparent: true, opacity: 0.55 })), o: new T.Vector3(), d: new T.Vector3(), h: new T.Vector3() };
            L3.spot.visible = false; L3.dot.visible = false; L3.line.visible = false; L3.line.frustumCulled = false; sc.add(L3.spot); sc.add(L3.spot.target); sc.add(L3.dot); sc.add(L3.line);
            ov = el('div'); ov.id = 'rr62-light'; document.body.appendChild(ov);
          }
          if (L3.spot.parent !== sc) { sc.add(L3.spot); sc.add(L3.spot.target); sc.add(L3.dot); sc.add(L3.line); }
          var g = held(), e = EFF[g], onFoot = !veh() && started() && top == null, gunLight = !!(e && e.light), lightOn = A.light && onFoot && (gunLight || A.hasFL);
          var laserOn = onFoot && e && e.laser && g >= 22 && g <= 34;
          if (!lightOn && !laserOn) { L3.spot.visible = L3.dot.visible = L3.line.visible = false; ov.style.opacity = 0; return; }
          var f = window.__RR_FPAIM;
          if (f) { L3.o.set(f.ox, f.oy, f.oz); L3.d.set(f.x, f.y, f.z); }
          else { cam.getWorldPosition(L3.o); cam.getWorldDirection(L3.d); try { var p = x.sim.player.position; L3.o.set(p.x, p.y + 1.35, p.z).addScaledVector(L3.d, 0.5); } catch (er) {} }
          L3.spot.visible = !!lightOn; ov.style.opacity = lightOn && dark() ? (gunLight ? 0.9 : 1) : 0;
          if (lightOn) { L3.spot.position.copy(L3.o); L3.spot.target.position.copy(L3.o).addScaledVector(L3.d, 12); L3.spot.target.updateMatrixWorld(); }
          L3.dot.visible = L3.line.visible = !!laserOn;
          if (laserOn) {
            var dist = 120;
            try { var w = x.sim.world, h = w.castRay({ origin: { x: L3.o.x + L3.d.x * 0.6, y: L3.o.y + L3.d.y * 0.6, z: L3.o.z + L3.d.z * 0.6 }, dir: { x: L3.d.x, y: L3.d.y, z: L3.d.z } }, 120, true); if (h) { var t = h.timeOfImpact != null ? h.timeOfImpact : h.toi; if (isFinite(t)) dist = t + 0.6; } } catch (er2) {}
            L3.h.copy(L3.o).addScaledVector(L3.d, dist); L3.dot.position.copy(L3.h);
            var gp = L3.line.geometry.attributes.position; gp.setXYZ(0, L3.o.x + L3.d.x * 0.6, L3.o.y + L3.d.y * 0.6 - (f ? 0.08 : 0), L3.o.z + L3.d.z * 0.6); gp.setXYZ(1, L3.h.x, L3.h.y, L3.h.z); gp.needsUpdate = true;
          }
        }
        window.addEventListener('keydown', function (ev) { if (ev.code !== 'KeyL' || ev.repeat || typing(ev) || top != null || uiOpen) return; ev.preventDefault(); A.toggleLight(); }, true);
        // ---------------- store data ----------------
        var GUNS = [
          ['glock17', 'Handguns', 1100], ['glock19', 'Handguns', 1000], ['glock43', 'Handguns', 850], ['glock_tan', 'Handguns', 1300], ['pistol', 'Handguns', 700], ['revolver', 'Handguns', 1400], ['deagle', 'Handguns', 1600],
          ['ar15', 'Rifles', 2400], ['ak47', 'Rifles', 2800], ['draco', 'Rifles', 2600], ['rifle', 'Rifles', 1800], ['shotgun', 'Shotguns', 1200], ['mp5', 'SMGs', 2000],
          ['taser', 'Less lethal', 600], ['taser_cart', 'Less lethal', 25], ['nightstick', 'Less lethal', 200], ['cuffs', 'Gear', 150], ['flashlight', 'Gear', 60], ['att_laser', 'Attachments', 450], ['att_light', 'Attachments', 350], ['glock_switch', 'Attachments', 3500], ['draco_sw', 'Rifles', 6500]];
        var STREET = [['glock_switch', 'Mods', 3500], ['binary_trigger', 'Mods', 1800], ['draco_sw', 'Street guns', 6500], ['uzi', 'Street guns', 2200], ['tec9', 'Street guns', 1800], ['sawnoff', 'Street guns', 1500], ['glock19', 'Street guns', 1400], ['att_laser', 'Mods', 600]];
        var AMMO = { 22: 2, 23: 25, 24: 4, 25: 5, 26: 5, 27: 5, 28: 2, 29: 2, 30: 3, 31: 3, 32: 2, 33: 6, 34: 10 };
        function info(id) {
          var d = Inv.def(id) || { name: id, type: 'misc' }, g = d.gta, c = C(), V = vars(), v = V[id] || {}, b = g ? ((c.weapons || {})[g] || {}) : {};
          var D = window.__RR_WDEFS, wd = null; if (D && g) for (var i = 0; i < D.length; i++) if (D[i].id === g) wd = D[i];
          var rpm = num(v.rpm) || num(b.rpm) || (wd && wd.interval ? Math.round(60 / wd.interval) : 0), mag = num(v.magazine) || num(b.magazine) || (wd ? wd.magazine : 0), rel = num(v.reloadSeconds) || num(b.reloadSeconds) || (wd ? wd.reload : 0);
          var mode = v.mode || b.mode || 'game'; return { d: d, g: g, rpm: rpm, mag: mag, rel: rel, range: wd ? wd.range : 0, mode: mode === 'game' ? (wd && wd.automatic ? 'auto' : 'hold to fire') : mode };
        }
        function ico(cat) { return { Handguns: '<svg viewBox="0 0 64 40"><path d="M6 10h46l4 6H30l-4 4v14h-10l3-14-13-1z" fill="currentColor"/></svg>', Rifles: '<svg viewBox="0 0 64 40"><path d="M2 14h40l6-4h14v6H48l-4 4H30l-3 10h-8l2-10H8l-6 4z" fill="currentColor"/></svg>', SMGs: '<svg viewBox="0 0 64 40"><path d="M6 12h44v8H36l-2 14h-8l1-14H18l-2 6H6z" fill="currentColor"/></svg>', Shotguns: '<svg viewBox="0 0 64 40"><path d="M2 15h48v5H30l-2 3H16l-4 6H4l4-9H2z" fill="currentColor"/></svg>', 'Street guns': '<svg viewBox="0 0 64 40"><path d="M6 12h44v8H36l-2 14h-8l1-14H18l-2 6H6z" fill="currentColor"/></svg>' }[cat] || '<svg viewBox="0 0 64 40"><circle cx="32" cy="20" r="12" fill="none" stroke="currentColor" stroke-width="4"/><path d="M32 4v8M32 28v8M16 20h8M40 20h8" stroke="currentColor" stroke-width="4"/></svg>'; }
        // ---------------- the new store UI (gun store, street dealer, supplier) ----------------
        var root = null, ui = null, mode = 'legal', cat = null, pick = null;
        function list() { return mode === 'street' ? STREET : GUNS; }
        function notify(t) { var n = root && root.querySelector('.rr62-note'); if (!n) return toast(t); n.textContent = t; n.classList.add('on'); clearTimeout(n._t); n._t = setTimeout(function () { n.classList.remove('on'); }, 2400); }
        function owned() { var w = WP(); var o = []; if (w && w.inv) w.inv.owned.forEach(function (g) { if (AMMO[g] != null) o.push(g); }); return o; }
        function render() {
          if (!root) return;
          var L = list(), cats = []; L.forEach(function (x) { if (cats.indexOf(x[1]) < 0) cats.push(x[1]); }); cats.push('Ammo');
          if (!cat || cats.indexOf(cat) < 0) cat = cats[0];
          root.querySelector('.rr62-bal').textContent = money(getMoney());
          var rail = root.querySelector('.rr62-rail'); rail.innerHTML = '';
          cats.forEach(function (c) { var b = el('button', c === cat ? 'on' : ''); b.innerHTML = '<i>' + ico(c) + '</i><span>' + esc(c) + '</span>'; b.onclick = function () { cat = c; pick = null; render(); }; rail.appendChild(b); });
          var grid = root.querySelector('.rr62-grid'), side = root.querySelector('.rr62-side'); grid.innerHTML = ''; side.innerHTML = '';
          if (cat === 'Ammo') {
            var o = owned(); if (!o.length) grid.innerHTML = '<div class="rr62-empty">You have no guns that take ammo yet.</div>';
            o.forEach(function (g) { var w = WP(), a = w.inv.ammo.get(g) || { clip: 0, reserve: 0 }, k = keyOf(g), d = Inv.def(k) || Inv.def('w' + g), magz = (w.inv.magazine ? w.inv.magazine(g) : 0) || 12, pr = Math.round(AMMO[g] * (mode === 'street' ? 1.4 : 1) * magz);
              var c = el('div', 'rr62-card ammo'); c.innerHTML = '<div class="ic">' + ico('x') + '</div><h4>' + esc(d ? d.name : 'Weapon ' + g) + '</h4><p>' + (a.clip + a.reserve) + ' rounds now</p><div class="row"><button data-n="1">+1 mag ' + money(pr) + '</button><button data-n="5">+5 mags ' + money(pr * 5) + '</button></div>';
              c.querySelectorAll('button').forEach(function (b) { b.onclick = function () { var n = +b.dataset.n, cost = pr * n; if ((getMoney() || 0) < cost) return notify('Not enough cash: ' + money(cost)); var w2 = WP(); if (!w2) return notify('Weapons need the v5.8+ installer.'); addMoney(-cost); w2.give(g, magz * n); try { w2.select(g); } catch (e) {} notify('+' + (magz * n) + ' rounds'); render(); }; });
              grid.appendChild(c); });
            side.innerHTML = '<div class="rr62-hint"><b>AMMO</b><p>Ammo for the guns you carry, sold by the magazine.' + (mode === 'street' ? ' Street prices.' : '') + '</p></div>'; return;
          }
          L.filter(function (x) { return x[1] === cat; }).forEach(function (x) { var I2 = info(x[0]); var c = el('div', 'rr62-card' + (pick === x[0] ? ' on' : '')); c.innerHTML = '<div class="ic">' + ico(x[1]) + '</div><h4>' + esc(I2.d.name) + '</h4><p>' + money(x[2]) + '</p>' + (I2.d.illegal ? '<s>ILLEGAL</s>' : ''); c.onclick = function () { pick = x[0]; render(); }; grid.appendChild(c); });
          var it = L.filter(function (x) { return x[0] === pick && x[1] === cat; })[0] || L.filter(function (x) { return x[1] === cat; })[0]; if (!it) return; pick = it[0];
          var I3 = info(it[0]), d = I3.d, bars = '';
          function bar(n, v, mx, t) { return '<div class="st"><span>' + n + '</span><b>' + t + '</b><i><u style="width:' + Math.max(4, Math.min(100, v / mx * 100)) + '%"></u></i></div>'; }
          if (d.type === 'weapon' && I3.g >= 22) bars = bar('Fire rate', I3.rpm, 1200, I3.rpm ? I3.rpm + ' rpm' : '-') + bar('Magazine', I3.mag, 60, I3.mag || '-') + bar('Reload', 4 - Math.min(4, I3.rel || 2), 4, (I3.rel || 0).toFixed(1) + ' s') + bar('Range', I3.range, 300, Math.round(I3.range) + ' m') + '<div class="mode">Trigger: <b>' + esc(I3.mode) + '</b></div>';
          var desc = { glock_switch: 'Makes any Glock or a Draco fully automatic. Hold the gun and use the switch to fit it. Does not fit a Tec-9 or a MAC-11. Illegal.', binary_trigger: 'Fires once on the pull and once on the release. Fits pistols, SMGs and rifles.', att_laser: 'Red laser dot where your gun points. Fits the gun in your hands.', att_light: 'Light on your gun for the dark. L turns it on and off.', flashlight: 'Handheld light. Press L (or use it from your inventory) to switch it on at night.', cuffs: 'Restrain a suspect.', taser_cart: 'Cartridges for the taser.', nightstick: 'Police baton.' }[it[0]] || (d.type === 'weapon' ? 'Uses the ' + ((Inv.def(byG(I3.g)) || {}).name || 'base') + ' model in game. One gun per weapon slot, like the original.' : '');
          side.innerHTML = '<div class="rr62-big">' + ico(it[1]) + '</div><h2>' + esc(d.name) + '</h2><div class="cat">' + esc(it[1]).toUpperCase() + (d.illegal ? ' · ILLEGAL' : '') + '</div><p class="desc">' + esc(desc) + '</p>' + bars +
            '<div class="buyrow"><div><small>PRICE</small><b>' + money(it[2]) + '</b></div><button class="rr62-buy">BUY</button></div>';
          side.querySelector('.rr62-buy').onclick = function () { buy(it); };
        }
        function byG(g) { for (var k in Inv.defs) if (Inv.defs[k].gta === g && !Inv.defs[k].variant) return k; return 'w' + g; }
        function buy(it) {
          var d = Inv.def(it[0]); if (!d) return notify('Not available');
          if ((getMoney() || 0) < it[2]) return notify('Not enough cash: ' + money(it[2]));
          if ((d.type === 'mod' || d.type === 'attach') && held() && d.fits.indexOf(held()) >= 0 && !modsOf(keyOf(held()))[d.mod]) { addMoney(-it[2]); install(d, true); notify(d.name + ' fitted to the gun in your hands'); return render(); }
          if (!Inv.give(it[0], 1, d.type === 'weapon' ? d.ammo : null, true)) return notify('You can\'t carry that (too heavy, or weapons are not connected).');
          addMoney(-it[2]); notify('Bought: ' + d.name + (d.type === 'mod' || d.type === 'attach' ? '. Use it from your inventory with the gun in your hands.' : ''));
          if (d.type === 'weapon') { try { WP().select(d.gta); } catch (e) {} A.refresh(); }
          render();
        }
        A.close = function () { if (!root) return; root.remove(); root = null; closeUI(ui, 'gunStoreClosed'); };
        A.openStore = function (m, title) {
          if (root) A.close(); if (veh()) return toast('Get out of the vehicle first.', 'Store');
          mode = m || 'legal'; cat = null; pick = null;
          root = el('div'); root.id = 'rr62-store'; root.className = mode;
          root.innerHTML = '<div class="rr62-wrap"><header><div class="brand"><b>' + (mode === 'street' ? 'NO NAMES' : 'AMMU-NATION') + '</b><span>' + esc(title || (mode === 'street' ? 'Street dealer · cash only' : 'Firearms · Ammo · Gear')) + '</span></div><div class="bal"><small>CASH</small><span class="rr62-bal"></span></div><button class="x">ESC</button></header>' +
            '<nav class="rr62-rail"></nav><main class="rr62-grid"></main><aside class="rr62-side"></aside><div class="rr62-note"></div></div>';
          document.body.appendChild(root); root.querySelector('.x').onclick = A.close;
          ui = { name: 'gunstore', close: A.close }; openUI(ui); render();
        };
        // ---------------- drug dealer: suppliers and buyers ----------------
        function prods() { return N().products || NPC_DEF.products; }
        function supplierUI(n) {
          if (root) A.close(); root = el('div'); root.id = 'rr62-store'; root.className = 'supply';
          var P = prods(), q = 5;
          root.innerHTML = '<div class="rr62-wrap small"><header><div class="brand"><b>SUPPLIER</b><span>Cash only · ' + esc(n.area || '') + '</span></div><div class="bal"><small>CASH</small><span class="rr62-bal"></span></div><button class="x">ESC</button></header><main class="rr62-grid wide"></main><div class="rr62-note"></div></div>';
          document.body.appendChild(root); root.querySelector('.x').onclick = A.close; ui = { name: 'gunstore', close: A.close }; openUI(ui);
          function draw() {
            root.querySelector('.rr62-bal').textContent = money(getMoney()); var g = root.querySelector('.rr62-grid'); g.innerHTML = '';
            P.forEach(function (p) { var c = el('div', 'rr62-card prod'); c.innerHTML = '<h4>' + esc(p.name || (Inv.def(p.item) || {}).name || p.item) + '</h4><p>' + money(p.buy) + ' each · you carry ' + Inv.count(p.item) + (window.__RR_STREET ? ' · stock ' + window.__RR_STREET.left(n, p) : '') + '</p><div class="row"><button data-n="1">Buy 1</button><button data-n="5">Buy 5</button><button data-n="10">Buy 10</button></div>';
              c.querySelectorAll('button').forEach(function (b) { b.onclick = function () { var k = Math.min(+b.dataset.n, window.__RR_STREET ? window.__RR_STREET.left(n, p) : 1e9); if (k <= 0) return notify('This supplier is out of ' + (p.name || p.item) + '. New stock every 10 minutes.'); var cost = p.buy * k; if ((getMoney() || 0) < cost) return notify('Not enough cash: ' + money(cost)); if (!Inv.give(p.item, k, null, true)) return notify('You can\'t carry that much.'); addMoney(-cost); if (window.__RR_STREET) window.__RR_STREET.took(n, p, k); notify('Bought ' + k + ' ' + (p.name || p.item)); draw(); A.task(); }; });
              g.appendChild(c); });
          }
          draw();
        }
        function sell(n) {
          var t = now(); if (cool[n.id] && t < cool[n.id]) return toast('"Come back later, I\'m good for now."', 'Buyer');
          var have = prods().filter(function (p) { return Inv.count(p.item) > 0; }); if (!have.length) return toast('"You got nothing for me? Hit up a supplier."', 'Buyer');
          var p = have[Math.floor(Math.random() * have.length)], k = Math.min(Inv.count(p.item), 1 + Math.floor(Math.random() * 4)), each = Math.round(p.sellMin + Math.random() * (p.sellMax - p.sellMin)), tot = each * k;
          var left = k; Inv.player().filter(function (x) { return x.id === p.item && x.bagIdx != null; }).reverse().forEach(function (e) { if (left <= 0) return; var t2 = Inv.take(e, left); if (t2) left -= t2.n; }); k -= left; if (k <= 0) return; tot = each * k;
          try { var sb7 = window.__RR_STREET && window.__RR_STREET.sale(n, p, k, tot); if (sb7 > 0) tot = sb7; } catch (e7) {} addMoney(tot); cool[n.id] = t + S().cool; if (Work.duty === 'drugdealer') Work.earnedAdd(tot);
          toast('Sold ' + k + ' x ' + (p.name || p.item) + ' for ' + money(tot) + '.', 'Buyer'); A.task();
          if (Math.random() < 0.08) { try { var Lw = window.__RR_LAW; if (Lw && Lw.setLevelNoDrop) Lw.setLevelNoDrop(Math.max(Lw.level || 0, 1)); } catch (er) {} toast('Somebody saw the deal and called it in.', 'Buyer'); }
        }
        // ---------------- NPC peds (only near you) ----------------
        function active(n) { if (n.type === 'gundealer') return true; if (n.type === 'buyer' || n.type === 'supplier') return Work.duty === 'drugdealer'; return false; }
        function model(n) { if (n.model) return n.model; var m = n.type === 'gundealer' ? ['bmycr', 'hmycr', 'wmycr'] : n.type === 'supplier' ? ['bmydrug', 'hmydrug'] : ['bmyst', 'wmyst', 'hfyst', 'bfyst', 'wmydrug']; return m[Math.abs(hash(n.id)) % m.length]; }
        function hash(s) { var h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return h; }
        function tickPeds() {
          var me = pos(), P = R2().peds, st = S(); if (!me) return;
          (N().npcs || []).forEach(function (n) {
            var d = Math.hypot(me.x - n.x, me.y - n.y), ped = peds[n.id];
            if (ped && (!active(n) || d > st.dr)) { try { P.removeScripted(ped); } catch (e) {} delete peds[n.id]; return; }
            if (!ped && active(n) && d < st.ar && P && P.spawnScripted && !spawning[n.id]) {
              spawning[n.id] = true;
              Promise.resolve(P.scriptPedModel ? P.scriptPedModel(model(n)) : model(n)).catch(function () { return 'MALE01'; }).then(function (m) { return P.spawnScripted(m || 'MALE01', tr(n, 1.0), (+n.heading || 0) * Math.PI / 180, true); })
                .then(function (p) { spawning[n.id] = false; if (!p) return; if (!active(n)) { try { P.removeScripted(p); } catch (e) {} return; } peds[n.id] = p; try { p.mission = true; } catch (e) {} try { P.giveOrder(p, { kind: 'standStill', seconds: 99999 }); } catch (e) {} },
                  function () { spawning[n.id] = false; });
            }
          });
        }
        function nearest(types, filt) { var me = pos(), best = null, bd = 1e9; if (!me) return null; (N().npcs || []).forEach(function (n) { if (types.indexOf(n.type) < 0 || (filt && !filt(n))) return; var d = Math.hypot(me.x - n.x, me.y - n.y); if (d < bd) { bd = d; best = n; } }); return best ? { n: best, d: bd } : null; }
        A.task = function () {
          if (Work.duty !== 'drugdealer') return null;
          var has = prods().some(function (p) { return Inv.count(p.item) > 0; }), t = now();
          var b = has ? nearest(['buyer'], function (n) { return !(cool[n.id] > t); }) : nearest(['supplier']);
          Work.task = b ? { pt: [b.n.x, b.n.y], text: has ? 'Sell to a buyer (green $ on the map), press E' : 'Buy product from a supplier, press E', dealer: true, pay: 0 } : { pt: [0, 0], text: 'No buyers or suppliers in custom/npcs.json', dealer: true, pay: 0 };
          return Work.task;
        };
        // ---------------- map icons ----------------
        var BL = [];
        function blips() {
          var out = [], st = S(), wp = N().workplaces || NPC_DEF.workplaces || {}, j = Work.duty && wp[Work.duty];
          if (j && j.places) j.places.forEach(function (p) { out.push({ x: +p[1], z: -(+p[2]), sprite: j.sprite != null ? +j.sprite : 35, colour: '#4aa3ff', size: 2 }); });
          if (Work.duty === 'drugdealer') (N().npcs || []).forEach(function (n) { if (n.type === 'buyer') out.push({ x: +n.x, z: -(+n.y), sprite: st.bi, colour: '#2bd14b', size: 2 }); else if (n.type === 'supplier') out.push({ x: +n.x, z: -(+n.y), sprite: st.si, colour: '#c040ff', size: 2 }); });
          try { out = out.concat(Gangs.blips()); } catch (e63) {}
          BL = out;
        }
        window.__RR_BLIPS = function () { return BL; };
        // ---------------- prompts ----------------
        A.where = function () {
          var me = pos(); if (!me || veh()) return null; var st = S();
          var gs = N().gunStores || NPC_DEF.gunStores || [];
          for (var i = 0; i < gs.length; i++) if (Math.hypot(me.x - gs[i][1], me.y - gs[i][2]) < 7 && Math.abs(me.z - gs[i][3]) < 6) { var nm = gs[i][0]; return { t: 'Press E: ' + nm + ' (gun store)', go: function () { A.openStore('legal', nm); } }; }
          var hit = null; (N().npcs || []).forEach(function (n) { if (!active(n) || hit) return; if (Math.hypot(me.x - n.x, me.y - n.y) < st.ir && Math.abs(me.z - n.z) < 5) hit = n; });
          if (!hit) return null;
          if (hit.type === 'gundealer') return { t: 'Press E: talk to the dealer', go: function () { A.openStore('street', 'Street dealer · ' + (hit.area || '')); } };
          if (hit.type === 'supplier') return { t: 'Press E: buy product (supplier)', go: function () { supplierUI(hit); } };
          return { t: 'Press E: sell to the buyer', go: function () { sell(hit); } };
        };
        // ---------------- config ----------------
        A.loaded = function (w, n) { A.cfg = w; A.npc = n; A.items(); A.refresh(); blips(); };
        A.tick = function () { try { A.hasFL = Inv.has('flashlight'); } catch (e0) {} try { tickPeds(); } catch (e) {} blips(); A.refresh(); if (Work.duty === 'drugdealer' && (!Work.task || Work.task.dealer)) { if (!A._tt || now() - A._tt > 3000) { A._tt = now(); A.task(); } } };
        A.status = function () {
          var n = N(), c = n.npcs || [], cnt = function (t) { return c.filter(function (x) { return x.type === t; }).length; };
          return 'Weapons: ' + (A.cfg ? 'custom/weapons.json loaded (' + Object.keys(A.cfg.weapons || {}).length + ' weapons, ' + Object.keys(vars()).length + ' extra guns)' : 'built-in defaults') + (A.err ? '\n' + A.err : '') +
            '\nNPCs: ' + (A.npc ? 'custom/npcs.json' : 'built-in list') + ' · ' + cnt('buyer') + ' buyers, ' + cnt('supplier') + ' suppliers, ' + cnt('gundealer') + ' gun dealers, ' + (n.gunStores || []).length + ' gun stores' + (A.nErr ? '\n' + A.nErr : '') +
            '\nIn your hands: ' + (function () { var g = held(), e = EFF[g]; return g ? (e ? (e.name || 'weapon ' + g) + ' · trigger ' + e.mode + (e.interval ? ' · ' + Math.round(60 / e.interval) + ' rpm' : '') + (e.magazine ? ' · mag ' + e.magazine : '') + (e.reload ? ' · reload ' + e.reload + ' s' : '') + (e.laser ? ' · laser' : '') + (e.light ? ' · light' : '') : 'weapon ' + g + ' (game settings)') : 'nothing'; })();
        };
        A.cmd = function (p) {
          var a = (p[1] || '').toLowerCase();
          if (a === 'near') { var b = nearest(['buyer', 'supplier', 'gundealer']); return b ? b.n.id + ' (' + b.n.type + ') ' + Math.round(b.d) + ' m · ' + b.n.x + ', ' + b.n.y + ', ' + b.n.z : 'No NPCs.'; }
          if (a === 'removemods') { var g = held(); if (!g) return 'Hold the gun first.'; var m = opt('rrWMods', {}) || {}; delete m[keyOf(g)]; store.rrWMods = m; save(); A.refresh(); return 'Mods removed from the gun in your hands.'; }
          return A.status();
        };
        A.start = function () { A.items(); A.refresh(); requestAnimationFrame(frame); };
        A.css = ['#rr62-light{position:fixed;inset:0;pointer-events:none;z-index:2;opacity:0;transition:opacity .25s;background:radial-gradient(ellipse 34% 40% at 50% 52%,rgba(255,244,214,.42) 0%,rgba(255,240,200,.16) 45%,rgba(0,0,0,0) 72%);mix-blend-mode:screen}',
          '#rr62-store{position:fixed;inset:0;z-index:10050;background:rgba(6,7,8,.72);backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;font-family:Inter,system-ui,sans-serif;color:#eceae4}#rr62-store *{box-sizing:border-box}',
          '#rr62-store{--ac:#f28c28;--ac2:rgba(242,140,40,.14)}#rr62-store.street{--ac:#ff3b3b;--ac2:rgba(255,59,59,.14)}#rr62-store.supply{--ac:#b44dff;--ac2:rgba(180,77,255,.14)}',
          '.rr62-wrap{position:relative;width:min(1180px,96vw);height:min(700px,92vh);display:grid;grid-template-columns:150px 1fr 330px;grid-template-rows:64px 1fr;background:linear-gradient(160deg,#16181b,#0c0d0f);border:1px solid rgba(255,255,255,.07);border-top:3px solid var(--ac);clip-path:polygon(0 0,calc(100% - 22px) 0,100% 22px,100% 100%,22px 100%,0 calc(100% - 22px))}',
          '.rr62-wrap.small{width:min(760px,94vw);height:auto;min-height:340px;grid-template-columns:1fr}',
          '.rr62-wrap header{grid-column:1/-1;display:flex;align-items:center;gap:18px;padding:0 20px;border-bottom:1px solid rgba(255,255,255,.06);background:repeating-linear-gradient(135deg,rgba(255,255,255,.02) 0 8px,transparent 8px 16px)}',
          '.rr62-wrap .brand{flex:1;display:flex;flex-direction:column}.rr62-wrap .brand b{font:900 22px/1 "Bebas Neue",Impact,sans-serif;letter-spacing:.12em;color:var(--ac)}.rr62-wrap .brand span{font:600 10px sans-serif;letter-spacing:.24em;text-transform:uppercase;opacity:.55;margin-top:4px}',
          '.rr62-wrap .bal{text-align:right}.rr62-wrap .bal small{display:block;font:700 9px sans-serif;letter-spacing:.2em;opacity:.5}.rr62-wrap .bal span{font:800 20px monospace;color:#7fe07f}',
          '.rr62-wrap .x{background:transparent;border:1px solid rgba(255,255,255,.2);color:#fff;font:700 11px monospace;padding:8px 12px;cursor:pointer}.rr62-wrap .x:hover{border-color:var(--ac);color:var(--ac)}',
          '.rr62-rail{display:flex;flex-direction:column;gap:2px;padding:12px 0;border-right:1px solid rgba(255,255,255,.06);overflow:auto}.rr62-rail button{display:flex;align-items:center;gap:10px;padding:12px 14px;background:transparent;border:0;border-left:3px solid transparent;color:#9a9893;font:700 11px sans-serif;letter-spacing:.08em;text-transform:uppercase;cursor:pointer;text-align:left}',
          '.rr62-rail button i{width:26px;color:inherit}.rr62-rail button svg{width:26px;height:16px}.rr62-rail button:hover{color:#fff}.rr62-rail button.on{color:#fff;border-left-color:var(--ac);background:var(--ac2)}',
          '.rr62-grid{padding:16px;display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:10px;align-content:start;overflow:auto}.rr62-grid.wide{grid-template-columns:repeat(auto-fill,minmax(220px,1fr))}',
          '.rr62-card{position:relative;padding:14px;background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,.07);cursor:pointer;transition:all .12s}.rr62-card:hover{border-color:rgba(255,255,255,.25)}.rr62-card.on{border-color:var(--ac);background:var(--ac2)}',
          '.rr62-card .ic{height:52px;color:#d7d4cc;display:flex;align-items:center;justify-content:center}.rr62-card .ic svg{height:40px;width:72px}.rr62-card h4{font:700 13px sans-serif;margin:8px 0 3px}.rr62-card p{font:700 12px monospace;color:var(--ac);margin:0}',
          '.rr62-card s{position:absolute;top:8px;right:8px;text-decoration:none;font:800 8px sans-serif;letter-spacing:.14em;color:#ff5a5a;border:1px solid #ff5a5a;padding:2px 4px}.rr62-card .row{display:flex;gap:6px;margin-top:10px;flex-wrap:wrap}',
          '.rr62-card .row button{flex:1;padding:8px 6px;background:var(--ac2);border:1px solid var(--ac);color:#fff;font:700 11px sans-serif;cursor:pointer}.rr62-card .row button:hover{background:var(--ac)}.rr62-card.ammo,.rr62-card.prod{cursor:default}',
          '.rr62-side{padding:20px;border-left:1px solid rgba(255,255,255,.06);display:flex;flex-direction:column;overflow:auto;background:rgba(0,0,0,.18)}.rr62-big{color:#e8e5dd;height:90px;display:flex;align-items:center;justify-content:center}.rr62-big svg{width:170px;height:90px}',
          '.rr62-side h2{font:900 24px/1.1 "Bebas Neue",Impact,sans-serif;letter-spacing:.05em;margin:10px 0 2px}.rr62-side .cat{font:700 10px sans-serif;letter-spacing:.2em;color:var(--ac)}.rr62-side .desc{font:13px/1.45 sans-serif;opacity:.72;margin:10px 0 14px}',
          '.rr62-side .st{display:grid;grid-template-columns:80px 1fr;gap:2px 10px;margin:6px 0;font:600 11px sans-serif;align-items:center}.rr62-side .st b{text-align:right;font:700 11px monospace;color:#fff}.rr62-side .st i{grid-column:1/-1;height:5px;background:rgba(255,255,255,.08)}.rr62-side .st u{display:block;height:100%;background:var(--ac)}',
          '.rr62-side .mode{margin-top:8px;font:600 11px sans-serif;opacity:.8}.rr62-side .buyrow{margin-top:auto;display:flex;align-items:center;justify-content:space-between;gap:12px;padding-top:16px;border-top:1px solid rgba(255,255,255,.08)}',
          '.rr62-side .buyrow small{display:block;font:700 9px sans-serif;letter-spacing:.2em;opacity:.5}.rr62-side .buyrow b{font:800 24px monospace}.rr62-buy{padding:14px 30px;background:var(--ac);border:0;color:#111;font:900 14px sans-serif;letter-spacing:.14em;cursor:pointer;clip-path:polygon(10px 0,100% 0,calc(100% - 10px) 100%,0 100%)}.rr62-buy:hover{filter:brightness(1.15)}',
          '.rr62-hint b{color:var(--ac);letter-spacing:.2em}.rr62-hint p{opacity:.7;font:13px/1.5 sans-serif}.rr62-empty{grid-column:1/-1;opacity:.6;padding:30px;text-align:center}',
          '.rr62-note{position:absolute;left:50%;bottom:18px;transform:translate(-50%,20px);opacity:0;transition:all .2s;background:#000;border:1px solid var(--ac);padding:10px 18px;font:700 12px sans-serif;pointer-events:none}.rr62-note.on{opacity:1;transform:translate(-50%,0)}',
          '@media (max-width:760px){.rr62-wrap{grid-template-columns:1fr;grid-template-rows:64px auto 1fr auto}.rr62-rail{flex-direction:row;border:0}.rr62-side{border:0}}'].join('\n');
        return A;
      })();

      // ---------------- v6.3: gangs, factions and territories (offline; online-ready data layer) ----------------
      var Gangs = (function () {
        var G = { cfg: null, err: null }, DEF = {"_readme":"Realism Roleplay gangs and territories (v6.3). Territories use the real San Andreas zone rectangles from zones/info.zon (x/y in game units). Edit owners, colors, ranks and prices here, then type: config reload. Faction HQ points marked hqVerified:false are the centre of their zone: stand at the real spot and type: gang hq here <factionId> to get exact coordinates.","settings":{"enabled":true,"creationEnabled":true,"creationFee":25000,"minNameLength":3,"maxNameLength":28,"abbrMin":2,"abbrMax":4,"maxMembers":24,"recruitCost":1500,"duesPerMemberHour":25,"territoryNotifications":true,"mapOpacity":0.35,"showUnclaimed":false,"claimFee":5000,"claimSeconds":120,"claimCooldownMinutes":30,"maxTerritoriesBase":1,"territoriesPerReputation":250,"incomeCapHours":8,"reputationDailyCap":120,"relationCooldownMinutes":10,"allianceMinReputation":150,"allianceFee":2500,"hqFee":10000,"hqRadius":4,"prospect":{"minutesInTerritory":30},"storageSlots":40},"ranks":[{"id":"boss","name":"Boss / Founder","permissions":["settings","ranks","promote","kick","recruit","finances","withdraw","deposit","territory","claim","collect","rivalry","alliance","hq","storage_put","storage_take","vehicles","events"]},{"id":"cofounder","name":"Co-Founder","permissions":["settings","promote","kick","recruit","finances","withdraw","deposit","territory","claim","collect","rivalry","alliance","hq","storage_put","storage_take","vehicles","events"]},{"id":"underboss","name":"Underboss","permissions":["promote","kick","recruit","finances","withdraw","deposit","territory","claim","collect","storage_put","storage_take","vehicles","events"]},{"id":"shotcaller","name":"Shot Caller","permissions":["recruit","finances","deposit","territory","claim","collect","storage_put","storage_take","vehicles","events"]},{"id":"og","name":"OG / Senior Member","permissions":["finances","deposit","territory","storage_put","storage_take","vehicles"]},{"id":"enforcer","name":"Enforcer","permissions":["deposit","territory","storage_put","storage_take","vehicles"]},{"id":"member","name":"Member","permissions":["deposit","storage_put","vehicles"]},{"id":"prospect","name":"Prospect","permissions":["deposit"]}],"factions":[{"id":"gsf","name":"Grove Street Families","abbr":"GSF","color":"#46c800","emblem":"G","region":"Los Santos","status":"active","hq":[2495.2,-1686.9,13.5],"hqVerified":true,"primaryTerritory":"gan","secondaryTerritory":"ebe","npcPopulation":"high","reputation":500,"rivals":["ballas","vagos"],"allies":["tdf"],"patrolFrequency":"medium","activitySchedule":"all day","appearance":["fam1","fam2","fam3"],"joinable":true},{"id":"ballas","name":"Ballas","abbr":"BLS","color":"#c800c8","emblem":"B","region":"Los Santos","status":"active","hq":[1969.0,-1526.0,null],"hqVerified":false,"primaryTerritory":"iwd","secondaryTerritory":"gln","npcPopulation":"high","reputation":500,"rivals":["gsf","tdf"],"allies":["vagos"],"patrolFrequency":"high","activitySchedule":"all day","appearance":["ballas1","ballas2","ballas3"],"joinable":true},{"id":"vagos","name":"Los Santos Vagos","abbr":"LSV","color":"#ffc800","emblem":"L","region":"Los Santos","status":"active","hq":[2665.0,-1264.0,null],"hqVerified":false,"primaryTerritory":"lfl","secondaryTerritory":"chc","npcPopulation":"high","reputation":500,"rivals":["gsf","aztecas"],"allies":["ballas"],"patrolFrequency":"medium","activitySchedule":"all day","appearance":["lsv1","lsv2","lsv3"],"joinable":true},{"id":"aztecas","name":"Varrios Los Aztecas","abbr":"VLA","color":"#00c8ff","emblem":"V","region":"Los Santos","status":"active","hq":[1892.0,-2016.0,null],"hqVerified":false,"primaryTerritory":"elco","secondaryTerritory":"lmex","npcPopulation":"medium","reputation":500,"rivals":["vagos"],"allies":[],"patrolFrequency":"medium","activitySchedule":"all day","appearance":["vla1","vla2","vla3"],"joinable":true},{"id":"tdf","name":"Temple Drive Families","abbr":"TDF","color":"#2e8b57","emblem":"T","region":"Los Santos","status":"active","hq":[1024.5,-1034.0,null],"hqVerified":false,"primaryTerritory":"sun","secondaryTerritory":"mkt","npcPopulation":"medium","reputation":500,"rivals":["ballas"],"allies":["gsf"],"patrolFrequency":"low","activitySchedule":"evenings","appearance":["fam1","fam2"],"joinable":true},{"id":"idlewood_locals","name":"Idlewood Locals","abbr":"IWL","color":"#9a7b4f","emblem":"I","region":"Los Santos","status":"neutral","hq":null,"hqVerified":false,"primaryTerritory":null,"secondaryTerritory":null,"npcPopulation":"low","reputation":200,"rivals":[],"allies":[],"patrolFrequency":"low","activitySchedule":"evenings","appearance":["bmyst","wmyst"],"joinable":false},{"id":"jefferson_hustlers","name":"Jefferson Hustlers","abbr":"JFH","color":"#d4442a","emblem":"J","region":"Los Santos","status":"active","hq":[2169.0,-1291.5,null],"hqVerified":false,"primaryTerritory":"jef","secondaryTerritory":null,"npcPopulation":"medium","reputation":500,"rivals":["ballas"],"allies":[],"patrolFrequency":"medium","activitySchedule":"nights","appearance":["bmydrug","bmyst"],"joinable":true},{"id":"east_ls_crew","name":"East Los Santos Crew","abbr":"ELC","color":"#e07b20","emblem":"E","region":"Los Santos","status":"active","hq":[2522.0,-1294.5,null],"hqVerified":false,"primaryTerritory":"els","secondaryTerritory":null,"npcPopulation":"medium","reputation":500,"rivals":["vagos"],"allies":[],"patrolFrequency":"medium","activitySchedule":"all day","appearance":["hmyst","bmyst"],"joinable":true},{"id":"pds_crew","name":"Playa Del Seville Crew","abbr":"PDS","color":"#3aa0a0","emblem":"P","region":"Los Santos","status":"active","hq":[2831.5,-1990.0,null],"hqVerified":false,"primaryTerritory":"pls","secondaryTerritory":"ldoc","npcPopulation":"medium","reputation":500,"rivals":[],"allies":[],"patrolFrequency":"low","activitySchedule":"evenings","appearance":["bmyst","wmyst"],"joinable":true},{"id":"willowfield_org","name":"Willowfield Organization","abbr":"WFO","color":"#8a8f99","emblem":"W","region":"Los Santos","status":"active","hq":[2433.0,-1956.0,null],"hqVerified":false,"primaryTerritory":"lind","secondaryTerritory":null,"npcPopulation":"medium","reputation":500,"rivals":["aztecas"],"allies":[],"patrolFrequency":"low","activitySchedule":"nights","appearance":["bmycr","hmycr"],"joinable":true},{"id":"sf_rifa","name":"San Fierro Rifa","abbr":"SFR","color":"#1f3fd6","emblem":"S","region":"San Fierro","status":"active","hq":[-2502.0,-84.0,null],"hqVerified":false,"primaryTerritory":"hash","secondaryTerritory":"juniho","npcPopulation":"medium","reputation":500,"rivals":["danang"],"allies":[],"patrolFrequency":"medium","activitySchedule":"all day","appearance":["sfr1","sfr2","sfr3"],"joinable":true},{"id":"danang","name":"Da Nang Boys","abbr":"DNB","color":"#ffdcbe","emblem":"D","region":"San Fierro","status":"active","hq":[-1519.0,414.0,null],"hqVerified":false,"primaryTerritory":"easb","secondaryTerritory":null,"npcPopulation":"medium","reputation":500,"rivals":["sf_rifa","chinatown"],"allies":[],"patrolFrequency":"medium","activitySchedule":"nights","appearance":["dnb1","dnb2","dnb3"],"joinable":true},{"id":"doherty_crew","name":"Doherty Street Crew","abbr":"DSC","color":"#b0b030","emblem":"D","region":"San Fierro","status":"active","hq":[-1984.0,21.0,null],"hqVerified":false,"primaryTerritory":"doh","secondaryTerritory":null,"npcPopulation":"low","reputation":500,"rivals":[],"allies":[],"patrolFrequency":"low","activitySchedule":"evenings","appearance":["bmyst","hmyst"],"joinable":true},{"id":"easter_basin_org","name":"Easter Basin Organization","abbr":"EBO","color":"#6f6f9f","emblem":"E","region":"San Fierro","status":"neutral","hq":[-1044.5,-673.0,null],"hqVerified":false,"primaryTerritory":"ebay","secondaryTerritory":null,"npcPopulation":"low","reputation":200,"rivals":[],"allies":[],"patrolFrequency":"low","activitySchedule":"nights","appearance":["wmycr","hmycr"],"joinable":false},{"id":"garcia_crew","name":"Garcia Neighborhood Crew","abbr":"GNC","color":"#9fd06f","emblem":"G","region":"San Fierro","status":"active","hq":[-2292.0,21.0,null],"hqVerified":false,"primaryTerritory":"garc","secondaryTerritory":null,"npcPopulation":"low","reputation":500,"rivals":[],"allies":[],"patrolFrequency":"low","activitySchedule":"evenings","appearance":["hmyst","wmyst"],"joinable":true},{"id":"chinatown","name":"Chinatown Syndicate","abbr":"CTS","color":"#f08cf0","emblem":"C","region":"San Fierro","status":"active","hq":[-2176.5,661.0,null],"hqVerified":false,"primaryTerritory":"china","secondaryTerritory":"fina","npcPopulation":"medium","reputation":500,"rivals":["danang"],"allies":[],"patrolFrequency":"medium","activitySchedule":"all day","appearance":["triada","triadb","triboss"],"joinable":true},{"id":"lv_syndicate","name":"Las Venturas Syndicate","abbr":"LVS","color":"#c8c8c8","emblem":"L","region":"Las Venturas","status":"active","hq":[2057.0,1283.0,null],"hqVerified":false,"primaryTerritory":"strip","secondaryTerritory":"ovs","npcPopulation":"medium","reputation":500,"rivals":[],"allies":[],"patrolFrequency":"medium","activitySchedule":"all day","appearance":["vmaff1","vmaff2","vmaff3"],"joinable":true},{"id":"redsands_crew","name":"The Redsands Crew","abbr":"RSC","color":"#c0392b","emblem":"R","region":"Las Venturas","status":"active","hq":[1962.0,2107.5,null],"hqVerified":false,"primaryTerritory":"rede","secondaryTerritory":"redw","npcPopulation":"low","reputation":500,"rivals":["rockshore_org"],"allies":[],"patrolFrequency":"low","activitySchedule":"nights","appearance":["bmyst","wmyst"],"joinable":true},{"id":"rockshore_org","name":"Rockshore Organization","abbr":"RSO","color":"#2980b9","emblem":"R","region":"Las Venturas","status":"active","hq":[2719.5,810.0,null],"hqVerified":false,"primaryTerritory":"rse","secondaryTerritory":"rsw","npcPopulation":"low","reputation":500,"rivals":["redsands_crew"],"allies":[],"patrolFrequency":"low","activitySchedule":"nights","appearance":["wmycr","bmycr"],"joinable":true},{"id":"whitewood_crew","name":"Whitewood Estates Crew","abbr":"WEC","color":"#7f8c4d","emblem":"W","region":"Las Venturas","status":"active","hq":[990.5,2116.5,null],"hqVerified":false,"primaryTerritory":"wwe","secondaryTerritory":null,"npcPopulation":"low","reputation":500,"rivals":[],"allies":[],"patrolFrequency":"low","activitySchedule":"evenings","appearance":["hmyst","bmyst"],"joinable":true},{"id":"calton_org","name":"Calton Heights Organization","abbr":"CHO","color":"#5d6d7e","emblem":"C","region":"San Fierro","status":"neutral","hq":[-2128.0,1051.5,null],"hqVerified":false,"primaryTerritory":"calt","secondaryTerritory":null,"npcPopulation":"low","reputation":200,"rivals":[],"allies":[],"patrolFrequency":"low","activitySchedule":"nights","appearance":["wmycr"],"joinable":false},{"id":"red_county_crew","name":"Red County Crew","abbr":"RCC","color":"#a04000","emblem":"R","region":"Red County","status":"active","hq":[2368.5,39.5,null],"hqVerified":false,"primaryTerritory":"palo","secondaryTerritory":"dilli","npcPopulation":"low","reputation":500,"rivals":[],"allies":[],"patrolFrequency":"low","activitySchedule":"evenings","appearance":["cwmyhb1","cwmyhb2"],"joinable":true},{"id":"flint_outlaws","name":"Flint County Outlaws","abbr":"FCO","color":"#6e5a3a","emblem":"F","region":"Flint County","status":"active","hq":[-991.5,-1729.0,null],"hqVerified":false,"primaryTerritory":"leafy","secondaryTerritory":null,"npcPopulation":"low","reputation":500,"rivals":[],"allies":[],"patrolFrequency":"low","activitySchedule":"nights","appearance":["cwmohb1","cwmohb2"],"joinable":true},{"id":"whetstone_crew","name":"Whetstone Hill Crew","abbr":"WHC","color":"#4b6b3a","emblem":"W","region":"Whetstone","status":"active","hq":[-2144.5,-2398.0,null],"hqVerified":false,"primaryTerritory":"angpi","secondaryTerritory":null,"npcPopulation":"low","reputation":500,"rivals":[],"allies":[],"patrolFrequency":"low","activitySchedule":"evenings","appearance":["cwmyhb1","cwmohb1"],"joinable":true},{"id":"robada_org","name":"Tierra Robada Organization","abbr":"TRO","color":"#b5893a","emblem":"T","region":"Tierra Robada","status":"active","hq":[-1508.5,2638.5,null],"hqVerified":false,"primaryTerritory":"elque","secondaryTerritory":"barra","npcPopulation":"low","reputation":500,"rivals":["bone_outlaws"],"allies":[],"patrolFrequency":"low","activitySchedule":"nights","appearance":["dnmylc","dwmylc1"],"joinable":true},{"id":"bone_outlaws","name":"Bone County Outlaws","abbr":"BCO","color":"#7a2e2e","emblem":"B","region":"Bone County","status":"active","hq":[-126.0,1023.0,null],"hqVerified":false,"primaryTerritory":"carso","secondaryTerritory":"mead","npcPopulation":"low","reputation":500,"rivals":["robada_org"],"allies":[],"patrolFrequency":"low","activitySchedule":"nights","appearance":["dwmylc1","dwmylc2","bikera"],"joinable":true}],"territories":[{"id":"gan","name":"Ganton","zone":"GAN","owner":"gsf","status":"npc","role":"primary","incomePerHour":200,"rects":[[2223,-1853,2633,-1722],[2223,-1722,2633,-1629]]},{"id":"ebe","name":"East Beach","zone":"EBE","owner":"gsf","status":"npc","role":"secondary","incomePerHour":200,"rects":[[2633,-1853,2959,-1668],[2633,-1668,2748,-1393],[2748,-1668,2959,-1499],[2748,-1499,2959,-1120]]},{"id":"iwd","name":"Idlewood","zone":"IWD","owner":"ballas","status":"npc","role":"primary","incomePerHour":200,"rects":[[1813,-1853,1972,-1742],[1813,-1742,1952,-1602],[1952,-1742,2125,-1602],[1813,-1602,2125,-1450],[2125,-1742,2223,-1494],[1972,-1853,2223,-1742]]},{"id":"gln","name":"Glen Park","zone":"GLN","owner":"ballas","status":"npc","role":"secondary","incomePerHour":200,"rects":[[1813,-1450,1997,-1351],[1813,-1101,1994,-973],[1813,-1351,2057,-1101]]},{"id":"lfl","name":"Los Flores","zone":"LFL","owner":"vagos","status":"npc","role":"primary","incomePerHour":200,"rects":[[2582,-1454,2633,-1393],[2582,-1393,2748,-1135]]},{"id":"chc","name":"Las Colinas","zone":"CHC","owner":"vagos","status":"npc","role":"secondary","incomePerHour":200,"rects":[[1994,-1101,2057,-921],[2057,-1126,2127,-921],[2185,-1155,2281,-934],[2127,-1126,2185,-934],[2748,-1120,2959,-945],[2633,-1135,2748,-945],[2281,-1135,2633,-945]]},{"id":"elco","name":"El Corona","zone":"ELCO","owner":"aztecas","status":"npc","role":"primary","incomePerHour":200,"rects":[[1813,-2179,1971,-1853],[1693,-2179,1813,-1842]]},{"id":"lmex","name":"Little Mexico","zone":"LMEX","owner":"aztecas","status":"npc","role":"secondary","incomePerHour":200,"rects":[[1702,-1842,1813,-1722],[1759,-1722,1813,-1578]]},{"id":"sun","name":"Temple","zone":"SUN","owner":"tdf","status":"npc","role":"primary","incomePerHour":200,"rects":[[1252,-1131,1378,-1026],[1252,-1026,1391,-927],[1252,-927,1357,-910],[953,-1131,1096,-937],[1096,-1131,1252,-1026],[1096,-1026,1252,-910]]},{"id":"mkt","name":"Market","zone":"MKT","owner":"tdf","status":"npc","role":"secondary","incomePerHour":200,"rects":[[787,-1416,1073,-1310],[953,-1310,1073,-1131],[1073,-1416,1371,-1131],[927,-1578,1371,-1416]]},{"id":"jef","name":"Jefferson","zone":"JEF","owner":"jefferson_hustlers","status":"npc","role":"primary","incomePerHour":200,"rects":[[1997,-1450,2057,-1351],[2125,-1494,2266,-1450],[2057,-1372,2281,-1211],[2057,-1211,2185,-1126],[2185,-1211,2281,-1155],[2057,-1450,2266,-1372]]},{"id":"els","name":"East Los Santos","zone":"ELS","owner":"east_ls_crew","status":"npc","role":"primary","incomePerHour":200,"rects":[[2421,-1629,2633,-1454],[2223,-1629,2421,-1494],[2266,-1494,2382,-1372],[2382,-1494,2421,-1454],[2281,-1372,2382,-1135],[2382,-1454,2462,-1135],[2462,-1454,2582,-1135]]},{"id":"pls","name":"Playa del Seville","zone":"PLS","owner":"pds_crew","status":"npc","role":"primary","incomePerHour":200,"rects":[[2704,-2127,2959,-1853]]},{"id":"ldoc","name":"Ocean Docks","zone":"LDOC","owner":"pds_crew","status":"npc","role":"secondary","incomePerHour":200,"rects":[[2374,-2697,2809,-2330],[2202,-2418,2324,-2095],[2324,-2302,2704,-2145],[2089,-2394,2202,-2236],[2202,-2731,2324,-2418],[2704,-2302,2959,-2127],[2324,-2145,2704,-2059]]},{"id":"lind","name":"Willowfield","zone":"LIND","owner":"willowfield_org","status":"npc","role":"primary","incomePerHour":200,"rects":[[1971,-2179,2089,-1853],[2089,-2236,2202,-1990],[2089,-1990,2324,-1853],[2202,-2095,2324,-1990],[2542,-1941,2704,-1853],[2324,-2059,2542,-1853],[2542,-2059,2704,-1941]]},{"id":"hash","name":"Hashbury","zone":"HASH","owner":"sf_rifa","status":"npc","role":"primary","incomePerHour":200,"rects":[[-2593,-223,-2411,55]]},{"id":"juniho","name":"Juniper Hollow","zone":"JUNIHO","owner":"sf_rifa","status":"npc","role":"secondary","incomePerHour":200,"rects":[[-2533,968,-2274,1359]]},{"id":"easb","name":"Easter Basin","zone":"EASB","owner":"danang","status":"npc","role":"primary","incomePerHour":200,"rects":[[-1795,250,-1243,578],[-1795,-50,-1500,250]]},{"id":"doh","name":"Doherty","zone":"DOH","owner":"doherty_crew","status":"npc","role":"primary","incomePerHour":200,"rects":[[-2270,-324,-1795,-223],[-2173,-223,-1795,265]]},{"id":"ebay","name":"Easter Bay Chemicals","zone":"EBAY","owner":"easter_basin_org","status":"npc","role":"primary","incomePerHour":200,"rects":[[-1133,-768,-956,-578],[-1133,-787,-956,-768]]},{"id":"garc","name":"Garcia","zone":"GARC","owner":"garcia_crew","status":"npc","role":"primary","incomePerHour":200,"rects":[[-2411,-223,-2173,265],[-2395,-223,-2354,-205]]},{"id":"china","name":"Chinatown","zone":"CHINA","owner":"chinatown","status":"npc","role":"primary","incomePerHour":200,"rects":[[-2274,578,-2079,744]]},{"id":"fina","name":"Financial","zone":"FINA","owner":"chinatown","status":"npc","role":"secondary","incomePerHour":200,"rects":[[-1872,744,-1701,1176]]},{"id":"strip","name":"The Strip","zone":"STRIP","owner":"lv_syndicate","status":"npc","role":"primary","incomePerHour":200,"rects":[[2027,863,2087,1703],[2107,1863,2162,2203],[2027,1783,2162,1863],[2027,1703,2137,1783]]},{"id":"ovs","name":"Old Venturas Strip","zone":"OVS","owner":"lv_syndicate","status":"npc","role":"secondary","incomePerHour":200,"rects":[[2162,2012,2685,2203]]},{"id":"rede","name":"Redsands East","zone":"REDE","owner":"redsands_crew","status":"npc","role":"primary","incomePerHour":200,"rects":[[1817,2012,2107,2203],[1817,2203,2012,2343],[1848,2343,2012,2478]]},{"id":"redw","name":"Redsands West","zone":"REDW","owner":"redsands_crew","status":"npc","role":"secondary","incomePerHour":200,"rects":[[1237,1883,1777,2143],[1297,2143,1777,2243],[1377,2243,1705,2433],[1705,2243,1777,2343]]},{"id":"rse","name":"Rockshore East","zone":"RSE","owner":"rockshore_org","status":"npc","role":"primary","incomePerHour":200,"rects":[[2537,677,2902,943]]},{"id":"rsw","name":"Rockshore West","zone":"RSW","owner":"rockshore_org","status":"npc","role":"secondary","incomePerHour":200,"rects":[[1997,596,2377,823],[2377,596,2537,789]]},{"id":"wwe","name":"Whitewood Estates","zone":"WWE","owner":"whitewood_crew","status":"npc","role":"primary","incomePerHour":200,"rects":[[883,1726,1098,2507],[1098,1726,1197,2243]]},{"id":"calt","name":"Calton Heights","zone":"CALT","owner":"calton_org","status":"npc","role":"primary","incomePerHour":200,"rects":[[-2274,744,-1982,1359]]},{"id":"palo","name":"Palomino Creek","zone":"PALO","owner":"red_county_crew","status":"npc","role":"primary","incomePerHour":200,"rects":[[2160,-149,2577,228]]},{"id":"dilli","name":"Dillimore","zone":"DILLI","owner":"red_county_crew","status":"npc","role":"secondary","incomePerHour":200,"rects":[[581,-675,861,-405]]},{"id":"leafy","name":"Leafy Hollow","zone":"LEAFY","owner":"flint_outlaws","status":"npc","role":"primary","incomePerHour":200,"rects":[[-1167,-1856,-816,-1602]]},{"id":"angpi","name":"Angel Pine","zone":"ANGPI","owner":"whetstone_crew","status":"npc","role":"primary","incomePerHour":200,"rects":[[-2325,-2584,-1964,-2212]]},{"id":"elque","name":"El Quebrados","zone":"ELQUE","owner":"robada_org","status":"npc","role":"primary","incomePerHour":200,"rects":[[-1645,2499,-1372,2778]]},{"id":"barra","name":"Las Barrancas","zone":"BARRA","owner":"robada_org","status":"npc","role":"secondary","incomePerHour":200,"rects":[[-926,1399,-719,1635]]},{"id":"carso","name":"Fort Carson","zone":"CARSO","owner":"bone_outlaws","status":"npc","role":"primary","incomePerHour":200,"rects":[[-376,826,124,1220]]},{"id":"mead","name":"Verdant Meadows","zone":"MEAD","owner":"bone_outlaws","status":"npc","role":"secondary","incomePerHour":200,"rects":[[37,2337,436,2678]]},{"id":"vero","name":"Verona Beach","zone":"VERO","owner":null,"status":"unclaimed","role":"open","incomePerHour":150,"rects":[[648,-2173,930,-1804],[930,-2007,1073,-1804],[851,-1804,1046,-1578],[1162,-1722,1324,-1578],[1046,-1722,1162,-1578]]},{"id":"smb","name":"Santa Maria Beach","zone":"SMB","owner":null,"status":"unclaimed","role":"open","incomePerHour":150,"rects":[[343,-2173,648,-1685],[73,-2173,343,-1685]]},{"id":"mar","name":"Marina","zone":"MAR","owner":null,"status":"unclaimed","role":"open","incomePerHour":150,"rects":[[648,-1804,851,-1578],[648,-1578,808,-1416],[808,-1578,927,-1416]]},{"id":"com","name":"Commerce","zone":"COM","owner":null,"status":"unclaimed","role":"open","incomePerHour":150,"rects":[[1324,-1842,1702,-1722],[1324,-1722,1441,-1578],[1371,-1578,1464,-1385],[1464,-1578,1668,-1431],[1584,-1722,1759,-1578],[1668,-1578,1813,-1431]]},{"id":"per1","name":"Pershing Square","zone":"PER1","owner":null,"status":"unclaimed","role":"open","incomePerHour":150,"rects":[[1441,-1722,1584,-1578]]},{"id":"ldt","name":"Downtown Los Santos","zone":"LDT","owner":null,"status":"unclaimed","role":"open","incomePerHour":150,"rects":[[1464,-1431,1725,-1291],[1725,-1431,1813,-1251],[1464,-1291,1725,-1151],[1371,-1385,1464,-1171],[1725,-1251,1813,-1151],[1371,-1171,1464,-1131],[1378,-1131,1464,-1026],[1391,-1026,1464,-927],[1508,-1385,1583,-1325]]},{"id":"rih","name":"Richman","zone":"RIH","owner":null,"status":"unclaimed","role":"open","incomePerHour":150,"rects":[[648,-1118,787,-955],[648,-955,769,-861],[225,-1370,335,-1292],[225,-1292,466,-1235],[73,-1405,225,-1235],[73,-1235,321,-1008],[321,-1235,648,-1044],[321,-1044,648,-861],[321,-861,688,-768],[321,-768,701,-675]]},{"id":"rod","name":"Rodeo","zone":"ROD","owner":null,"status":"unclaimed","role":"open","incomePerHour":150,"rects":[[73,-1685,225,-1544],[73,-1544,225,-1405],[225,-1685,313,-1502],[225,-1502,335,-1370],[335,-1502,423,-1406],[313,-1685,423,-1502],[423,-1685,558,-1570],[558,-1685,648,-1385],[466,-1570,558,-1385],[423,-1570,466,-1406],[466,-1385,648,-1235],[335,-1406,466,-1292]]},{"id":"vin","name":"Vinewood","zone":"VIN","owner":null,"status":"unclaimed","role":"open","incomePerHour":150,"rects":[[787,-1310,953,-1131],[787,-1131,953,-955],[648,-1227,787,-1118],[648,-1416,787,-1227]]},{"id":"mul","name":"Mulholland","zone":"MUL","owner":null,"status":"unclaimed","role":"open","incomePerHour":150,"rects":[[1414,-768,1668,-452],[1281,-452,1641,-291],[1269,-768,1414,-452],[1357,-927,1464,-768],[1318,-910,1357,-768],[1169,-910,1318,-768],[769,-955,953,-861],[688,-861,912,-768],[738,-768,1142,-675],[1096,-910,1169,-768],[953,-937,1096,-861],[912,-861,1096,-768],[861,-675,1157,-601]]},{"id":"sfdwt","name":"Downtown","zone":"SFDWT","owner":null,"status":"unclaimed","role":"open","incomePerHour":150,"rects":[[-1982,744,-1872,1274],[-1872,1176,-1620,1274],[-1700,744,-1580,1177],[-1580,744,-1500,1026],[-2079,578,-1500,744],[-1993,265,-1795,578]]},{"id":"civi","name":"Santa Flora","zone":"CIVI","owner":null,"status":"unclaimed","role":"open","incomePerHour":150,"rects":[[-2741,458,-2533,793]]},{"id":"oceaf","name":"Ocean Flats","zone":"OCEAF","owner":null,"status":"unclaimed","role":"open","incomePerHour":150,"rects":[[-2994,277,-2868,458],[-2994,-223,-2593,277],[-2994,-430,-2832,-223]]},{"id":"bayv","name":"Palisades","zone":"BAYV","owner":null,"status":"unclaimed","role":"open","incomePerHour":150,"rects":[[-2994,458,-2741,1340]]},{"id":"para","name":"Paradiso","zone":"PARA","owner":null,"status":"unclaimed","role":"open","incomePerHour":150,"rects":[[-2741,793,-2533,1268]]},{"id":"thea","name":"King's","zone":"THEA","owner":null,"status":"unclaimed","role":"open","incomePerHour":150,"rects":[[-2329,458,-1993,578],[-2411,265,-1993,374],[-2254,374,-1993,458]]},{"id":"westp","name":"Queens","zone":"WESTP","owner":null,"status":"unclaimed","role":"open","incomePerHour":150,"rects":[[-2533,458,-2329,578],[-2593,55,-2411,458],[-2411,374,-2254,458]]},{"id":"junihi","name":"Juniper Hill","zone":"JUNIHI","owner":null,"status":"unclaimed","role":"open","incomePerHour":150,"rects":[[-2533,578,-2274,968]]},{"id":"lds","name":"Linden Side","zone":"LDS","owner":null,"status":"unclaimed","role":"open","incomePerHour":150,"rects":[[2750,943,2923,1199]]},{"id":"octan","name":"Octane Springs","zone":"OCTAN","owner":null,"status":"unclaimed","role":"open","incomePerHour":150,"rects":[[339,1229,664,1655]]},{"id":"prp","name":"Prickle Pine","zone":"PRP","owner":null,"status":"unclaimed","role":"open","incomePerHour":150,"rects":[[1535,2583,1848,2863],[1117,2507,1535,2723],[1848,2553,1939,2863],[1939,2624,2121,2862]]},{"id":"creek","name":"Shady Creeks","zone":"CREEK","owner":null,"status":"unclaimed","role":"open","incomePerHour":150,"rects":[[-1821,-2644,-1227,-1772],[-2030,-2175,-1821,-1772]]},{"id":"roce","name":"Roca Escalante","zone":"ROCE","owner":null,"status":"unclaimed","role":"open","incomePerHour":150,"rects":[[2237,2203,2536,2543],[2536,2203,2625,2443]]},{"id":"ring","name":"The Clown's Pocket","zone":"RING","owner":null,"status":"unclaimed","role":"open","incomePerHour":150,"rects":[[2162,1783,2437,1883]]},{"id":"visa","name":"The Visage","zone":"VISA","owner":null,"status":"unclaimed","role":"open","incomePerHour":150,"rects":[[1817,1863,2107,2012],[1817,1703,2027,1863]]},{"id":"mont","name":"Montgomery","zone":"MONT","owner":null,"status":"unclaimed","role":"open","incomePerHour":150,"rects":[[1120,120,1451,493],[1451,347,1582,421]]},{"id":"blueb","name":"Blueberry","zone":"BLUEB","owner":null,"status":"unclaimed","role":"open","incomePerHour":150,"rects":[[105,-220,350,152],[20,-404,350,-220]]},{"id":"fern","name":"Fern Ridge","zone":"FERN","owner":null,"status":"unclaimed","role":"open","incomePerHour":150,"rects":[[508,-139,1307,120]]}]};
        var PERMS = [['settings', 'Edit gang settings'], ['ranks', 'Edit ranks'], ['promote', 'Promote / demote'], ['kick', 'Remove members'], ['recruit', 'Recruit members'], ['finances', 'View finances'], ['withdraw', 'Withdraw money'], ['deposit', 'Deposit money'], ['territory', 'Territory info'], ['claim', 'Claim territory'], ['collect', 'Collect income'], ['rivalry', 'Declare rivalries'], ['alliance', 'Make alliances'], ['hq', 'Manage HQ'], ['storage_put', 'Put in storage'], ['storage_take', 'Take from storage'], ['vehicles', 'Gang vehicles'], ['events', 'Organize events']];
        var EMB = ['★', '✚', '♠', '♣', '♦', '♥', '☠', '⚡', '☯', '♛', '⚔', '✦'];
        var FIRST = ['Darnell', 'Marcus', 'Tre', 'Andre', 'Luis', 'Carlos', 'Jamal', 'Ricky', 'Hector', 'Dante', 'Mike', 'Kev', 'Tony', 'Rico', 'Jay', 'Malik', 'Omar', 'Vic', 'Sal', 'Benny', 'Nate', 'Chris', 'Eddie', 'Joey'];
        var LAST = ['Johnson', 'Hill', 'Ramos', 'Carter', 'Lopez', 'Brooks', 'Reyes', 'Price', 'Diaz', 'Woods', 'Grant', 'Ortiz', 'Hayes', 'Silva', 'Banks', 'Cruz'];
        // ---- data layer: everything goes through DB, so an online backend can replace the local one later ----
        var DB = {
          mode: 'local',
          load: function () { var s = opt('rrGang', null); if (!s || s.v !== 1) s = { v: 1, seq: 1, member: null, orgs: {}, terr: {}, notify: true }; return s; },
          save: function () { store.rrGang = st; save(); },
          id: function (p) { st.seq = (st.seq || 1) + 1; return p + st.seq.toString(36) + Date.now().toString(36).slice(-4); }
        };
        var st = DB.load();
        function C() { return G.cfg || DEF; }
        function S() { var s = C().settings || {}, d = DEF.settings, o = {}, k; for (k in d) o[k] = d[k]; for (k in s) o[k] = s[k]; return o; }
        function fac(id) { var L = C().factions || []; for (var i = 0; i < L.length; i++) if (L[i].id === id) return L[i]; return null; }
        function terrs() { return C().territories || []; }
        function tdef(id) { var L = terrs(); for (var i = 0; i < L.length; i++) if (L[i].id === id) return L[i]; return null; }
        function now() { return Date.now(); }
        function day() { return new Date().toISOString().slice(0, 10); }
        // ---- organizations: the player's own gang, or a faction the player joined ----
        function org(id) {
          if (!id) return null; if (st.orgs[id]) return st.orgs[id];
          var f = fac(id); if (!f) return null;
          st.orgs[id] = { id: id, kind: 'faction', bal: 0, pending: 0, storage: [], vehicles: [], rel: {}, relT: {}, log: [], tx: [], members: [], rep: +f.reputation || 0, repDay: null, created: now() };
          return st.orgs[id];
        }
        function info(o) { if (!o) return null; if (o.kind === 'gang') return o; var f = fac(o.id) || {}; return { id: o.id, name: f.name || o.id, abbr: f.abbr || '', color: f.color || '#888', emblem: f.emblem || '★', desc: f.region ? f.region + ' faction' : '', hq: f.hq ? { x: f.hq[0], y: f.hq[1], z: f.hq[2] } : null, cloth: [f.color || '#888', '#111'] }; }
        function mine() { return st.member ? org(st.member.org) : null; }
        function ranks(o) { var R = (o && o.ranks) || C().ranks || DEF.ranks; return R; }
        function rankOf(o, rid) { var R = ranks(o); for (var i = 0; i < R.length; i++) if (R[i].id === rid) return { r: R[i], i: i }; return { r: R[R.length - 1], i: R.length - 1 }; }
        function can(p) { var o = mine(); if (!o) return false; if (Dev.on() && st.adminAll) return true; var r = rankOf(o, st.member.rank).r; return (r.permissions || []).indexOf(p) >= 0; }
        function color(owner) { if (!owner) return null; var o = st.orgs[owner]; if (o && o.kind === 'gang') return o.color; var f = fac(owner); return f ? f.color : '#888'; }
        function oname(owner) { if (!owner) return 'Unclaimed'; var o = st.orgs[owner]; if (o && o.kind === 'gang') return o.name; var f = fac(owner); return f ? f.name : owner; }
        function tstate(t) { var x = st.terr[t.id]; return { owner: x && 'owner' in x ? x.owner : t.owner || null, prev: x ? x.prev : null, status: x && x.status ? x.status : (t.owner ? 'npc' : (t.status || 'unclaimed')), influence: x && x.influence != null ? x.influence : (t.owner ? 70 : 0), since: x ? x.since : null }; }
        function setOwner(t, owner, status, why) { var o = tstate(t); st.terr[t.id] = { owner: owner || null, prev: o.owner, status: status || (owner ? (st.orgs[owner] && st.orgs[owner].kind === 'gang' ? 'player' : 'npc') : 'unclaimed'), influence: owner ? 50 : 0, since: now() }; rebuild(); DB.save(); if (why) addLog(mine(), why); }
        function addLog(o, msg) { if (!o) return; o.log = o.log || []; o.log.unshift({ t: now(), m: msg }); if (o.log.length > 120) o.log.length = 120; }
        function addTx(o, type, amt, note) { o.tx = o.tx || []; o.tx.unshift({ id: DB.id('tx'), t: now(), type: type, amount: Math.round(amt), note: note || '', bal: Math.round(o.bal) }); if (o.tx.length > 200) o.tx.length = 200; }
        function addRep(o, n, why) {
          if (!o || !n) return 0; var s = S();
          if (n > 0) { if (!o.repDay || o.repDay.d !== day()) o.repDay = { d: day(), n: 0 }; n = Math.max(0, Math.min(n, s.reputationDailyCap - o.repDay.n)); o.repDay.n += n; }
          o.rep = Math.max(0, (o.rep || 0) + n); if (n) addLog(o, (n > 0 ? '+' : '') + n + ' reputation: ' + why); return n;
        }
        function owned(id) { return terrs().filter(function (t) { return tstate(t).owner === id; }); }
        function maxTerr(o) { var s = S(); return s.maxTerritoriesBase + Math.floor((o.rep || 0) / Math.max(1, s.territoriesPerReputation)); }
        function hqOf(o) { var i = info(o); return i && i.hq; }
        // ---- territories: real San Andreas zone rectangles (zones/info.zon) ----
        function inRect(r, x, y) { return x >= r[0] && x <= r[2] && y >= r[1] && y <= r[3]; }
        function area(r) { return (r[2] - r[0]) * (r[3] - r[1]); }
        G.at = function (x, y) { var best = null, ba = 1e12; terrs().forEach(function (t) { (t.rects || []).forEach(function (r) { if (inRect(r, x, y) && area(r) < ba) { best = t; ba = area(r); } }); }); return best; };
        var OVL = [];
        function hexA(h, a) { h = String(h || '#888').replace('#', ''); if (h.length === 3) h = h.replace(/./g, '$&$&'); var n = parseInt(h, 16) || 0; return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')'; }
        function rebuild() {
          var s = S(), out = []; if (!s.enabled) { OVL = out; return; }
          terrs().forEach(function (t) { var o = tstate(t), c = o.status === 'contested' ? '#ff2020' : color(o.owner); if (!c && !s.showUnclaimed) return; var col = hexA(c || '#ffffff', c ? s.mapOpacity : 0.12);
            (t.rects || []).forEach(function (r) { out.push({ x1: r[0], z1: -r[3], x2: r[2], z2: -r[1], colour: col }); }); });
          OVL = out;
        }
        window.__RR_ZONES_OVL = function () { return OVL; };
        // ---- map blip for your headquarters ----
        G.blips = function () { var o = mine(), h = hqOf(o); if (!h) return []; return [{ x: +h.x, z: -(+h.y), colour: info(o).color || '#f28c28', size: 3 }]; };
        // ---- territory banner and claim progress ----
        var ban = null, lastT = undefined, claim = null, bar = null;
        function banner(t) {
          if (!ban) { ban = el('div'); ban.id = 'rr63-ban'; document.body.appendChild(ban); }
          var o = tstate(t), c = color(o.owner) || '#cfcfcf';
          ban.innerHTML = '<small>TERRITORY ENTERED</small><b style="color:' + esc(c) + '">' + esc(t.name) + '</b><span>Current ownership: ' + esc(oname(o.owner)) + (o.status === 'contested' ? ' · CONTESTED' : '') + '</span>';
          ban.classList.add('on'); clearTimeout(ban._t); ban._t = setTimeout(function () { ban.classList.remove('on'); }, 4200);
        }
        function claimBar(p, txt) { if (!bar) { bar = el('div'); bar.id = 'rr63-claim'; document.body.appendChild(bar); } if (p == null) { bar.style.display = 'none'; return; } bar.style.display = 'block'; bar.innerHTML = '<span>' + esc(txt) + '</span><i><u style="width:' + Math.round(p * 100) + '%"></u></i>'; }
        // ---- tick: called every 250 ms ----
        var lastTick = 0, here = null;
        G.tick = function () {
          var s = S(); if (!s.enabled) return; var t0 = now(), dt = lastTick ? Math.min(1.5, (t0 - lastTick) / 1000) : 0; lastTick = t0;
          var me = pos(); if (!me) return; var t = G.at(me.x, me.y); here = t;
          var id = t ? t.id : null;
          if (lastT !== undefined && id !== lastT && t && st.notify !== false && s.territoryNotifications) { var ow = tstate(t).owner; if (ow || s.showUnclaimed) banner(t); }
          lastT = id;
          if (claim) {
            if (id !== claim.id) { toast('You left ' + claim.name + '. The claim failed.', 'Territory'); addLog(mine(), 'Claim on ' + claim.name + ' failed (left the area)'); claim = null; claimBar(null); DB.save(); }
            else { claim.done += dt; claimBar(claim.done / claim.need, 'Holding ' + claim.name + '  ' + Math.ceil(claim.need - claim.done) + ' s'); if (claim.done >= claim.need) finishClaim(); }
          }
          if (!dt) return; var o = mine(); if (!o) return;
          // income from owned territories, scaled by reputation, capped
          var ow2 = owned(o.id), rate = 0; ow2.forEach(function (x) { rate += +x.incomePerHour || 0; });
          if (rate) { var mult = Math.max(0.6, Math.min(1.5, 0.8 + (o.rep || 0) / 1000)); o.pending = Math.min(rate * mult * s.incomeCapHours, (o.pending || 0) + rate * mult * dt / 3600); }
          // NPC members pay dues into the gang balance
          if (o.kind === 'gang' && o.members.length > 1) { o.duesAcc = (o.duesAcc || 0) + (o.members.length - 1) * s.duesPerMemberHour * dt / 3600; o.duesT = (o.duesT || 0) + dt; if (o.duesT >= 600 && o.duesAcc >= 1) { var d = Math.floor(o.duesAcc); o.duesAcc -= d; o.duesT = 0; o.bal += d; addTx(o, 'dues', d, 'Member dues'); } }
          // prospects in a faction move up after time spent on its turf
          if (o.kind === 'faction' && st.member.rank === 'prospect' && t && tstate(t).owner === o.id) { st.member.pmin = (st.member.pmin || 0) + dt / 60; if (st.member.pmin >= (s.prospect || {}).minutesInTerritory) { st.member.rank = 'member'; addLog(o, 'You were promoted to ' + rankOf(o, 'member').r.name); toast('You are now a full member of ' + info(o).name + '.', 'Gang'); } }
          G._sv = (G._sv || 0) + dt; if (G._sv > 15) { G._sv = 0; DB.save(); }
          if (root && tab === 'finances') { var pe = root.querySelector('.rr63-pend'); if (pe) pe.textContent = money(o.pending || 0); }
        };
        function finishClaim() {
          var t = tdef(claim.id), o = mine(); claim = null; claimBar(null); if (!t || !o) return;
          setOwner(t, o.id, 'player'); addLog(o, 'Took control of ' + t.name); addRep(o, 25, 'claimed ' + t.name); o.lastClaim = now(); DB.save();
          toast(t.name + ' is now ' + info(o).name + ' territory.', 'Territory'); banner(t); render();
        }
        G.startClaim = function () {
          var o = mine(), s = S(); if (!o || !can('claim')) return note('Your rank can\'t claim territory.');
          if (!here) return note('You are not inside a territory.'); var ts = tstate(here);
          if (ts.owner) return note(here.name + ' is held by ' + oname(ts.owner) + '. Taking it needs a territory dispute.');
          if (ts.status === 'restricted' || ts.status === 'neutral') return note(here.name + ' is ' + ts.status + ' and can\'t be claimed.');
          if (owned(o.id).length >= maxTerr(o)) return note('Your reputation allows ' + maxTerr(o) + ' territor' + (maxTerr(o) === 1 ? 'y' : 'ies') + '. Earn ' + S().territoriesPerReputation + ' reputation per extra one.');
          var cd = (o.lastClaim || 0) + s.claimCooldownMinutes * 60000 - now(); if (cd > 0) return note('Next claim in ' + Math.ceil(cd / 60000) + ' min.');
          if (o.bal < s.claimFee) return note('The gang balance needs ' + money(s.claimFee) + ' for the claim.');
          o.bal -= s.claimFee; addTx(o, 'claim', -s.claimFee, 'Claim on ' + here.name);
          claim = { id: here.id, name: here.name, need: s.claimSeconds, done: 0 }; addLog(o, 'Started a claim on ' + here.name); DB.save(); close(); toast('Stay inside ' + here.name + ' for ' + s.claimSeconds + ' seconds.', 'Territory');
        };
        // ---- E prompt at your HQ ----
        G.where = function () {
          var o = mine(), h = hqOf(o), me = pos(); if (!h || !me) return null;
          if (Math.hypot(me.x - h.x, me.y - h.y) < S().hqRadius && (h.z == null || Math.abs(me.z - h.z) < 5)) return { t: 'Press E: ' + info(o).name + ' headquarters', go: function () { G.open('overview'); } };
          return null;
        };
        function atHQ() { var h = hqOf(mine()), me = pos(); if (Dev.on()) return true; if (!h || !me) return false; return Math.hypot(me.x - h.x, me.y - h.y) < 12 && (h.z == null || Math.abs(me.z - h.z) < 8); }
        // ---- UI ----
        var root = null, ui = null, tab = 'overview', form = {};
        function note(t) { var n = root && root.querySelector('.rr62-note'); if (!n) return toast(t, 'Gang'); n.textContent = t; n.classList.add('on'); clearTimeout(n._t); n._t = setTimeout(function () { n.classList.remove('on'); }, 2800); }
        function close() { if (!root) return; root.remove(); root = null; closeUI(ui, 'gangClosed'); }
        G.close = close;
        G.open = function (t) {
          if (root) close(); if (!S().enabled) return toast('Gangs are turned off in custom/gangs.json.', 'Gang');
          tab = t || (mine() ? 'overview' : 'start');
          root = el('div'); root.id = 'rr62-store'; root.className = 'rr63';
          root.innerHTML = '<div class="rr62-wrap rr63-wrap"><header><div class="emb"></div><div class="brand"><b></b><span></span></div><div class="bal"><small>CASH</small><span class="rr62-bal"></span></div><button class="x">ESC</button></header><nav class="rr62-rail"></nav><main class="rr63-main"></main><div class="rr62-note"></div></div>';
          document.body.appendChild(root); root.querySelector('.x').onclick = close; ui = { name: 'gang', close: close }; openUI(ui); render();
        };
        function tabsFor() {
          var o = mine(), T = [];
          if (!o) T = [['start', 'Start'], ['create', 'Create gang'], ['join', 'Join faction'], ['map', 'Territories']];
          else T = [['overview', 'Overview'], ['members', 'Members'], ['ranks', 'Ranks'], ['territory', 'Territory'], ['finances', 'Finances'], ['storage', 'Storage'], ['vehicles', 'Vehicles'], ['alliances', 'Alliances'], ['rivalries', 'Rivalries'], ['activity', 'Activity'], ['settings', 'Settings']];
          if (Dev.on()) T.push(['admin', 'Admin']); return T;
        }
        function h(s) { return esc(String(s == null ? '' : s)); }
        function ago(t) { var m = Math.round((now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' d ago'; }
        function render() {
          if (!root) return; var o = mine(), i = info(o), T = tabsFor(); if (!T.some(function (x) { return x[0] === tab; })) tab = T[0][0];
          root.querySelector('.rr62-bal').textContent = money(getMoney());
          root.querySelector('.emb').innerHTML = i ? '<i style="background:' + h(i.color) + '">' + h(i.emblem) + '</i>' : '<i>?</i>';
          root.querySelector('.brand b').textContent = i ? i.name + (i.abbr ? ' [' + i.abbr + ']' : '') : 'GANGS';
          root.querySelector('.brand span').textContent = i ? rankOf(o, st.member.rank).r.name + (o.kind === 'faction' ? ' · faction' : '') : 'Crews · Territory · Factions';
          var rail = root.querySelector('.rr62-rail'); rail.innerHTML = '';
          T.forEach(function (x) { var b = el('button', x[0] === tab ? 'on' : ''); b.innerHTML = '<span>' + h(x[1]) + '</span>'; b.onclick = function () { tab = x[0]; render(); }; rail.appendChild(b); });
          var m = root.querySelector('.rr63-main'); m.innerHTML = ''; try { (V[tab] || V.overview)(m, o, i); } catch (e) { m.innerHTML = '<p class="rr63-p">Error: ' + h(e.message) + '</p>'; log('gang ui: ' + e.message); }
        }
        function btn(txt, fn, cls, dis) { var b = el('button', 'rr63-b' + (cls ? ' ' + cls : '')); b.textContent = txt; if (dis) { b.disabled = true; b.title = dis; } else b.onclick = function () { try { fn(); } catch (e) { note(e.message); } }; return b; }
        function sec(m, title, html) { var d = el('section', 'rr63-sec'); d.innerHTML = (title ? '<h3>' + h(title) + '</h3>' : '') + (html || ''); m.appendChild(d); return d; }
        function needs(p) { return can(p) ? null : 'Your rank does not have this permission'; }
        var V = {};
        V.start = function (m) {
          var s = S(), t = here;
          sec(m, 'You are not in a gang', '<p class="rr63-p">Start your own crew, or join one of the established factions by going to their turf.</p><p class="rr63-p">You are in: <b>' + h(t ? t.name : 'no territory') + '</b>' + (t ? ' · ' + h(oname(tstate(t).owner)) : '') + '</p>');
          var r = el('div', 'rr63-row'); r.appendChild(btn('Create a gang (' + money(s.creationFee) + ')', function () { tab = 'create'; render(); }, 'pri', s.creationEnabled ? null : 'Gang creation is turned off')); r.appendChild(btn('Join a faction', function () { tab = 'join'; render(); })); m.appendChild(r);
        };
        V.create = function (m) {
          var s = S(); if (!s.creationEnabled) return sec(m, 'Gang creation is turned off', '<p class="rr63-p">An admin turned it off in custom/gangs.json.</p>');
          var opts = terrs().map(function (t) { return '<option value="' + h(t.id) + '"' + (form.pref === t.id ? ' selected' : '') + '>' + h(t.name) + '</option>'; }).join('');
          var d = sec(m, 'Create a gang', '<div class="rr63-form">' +
            '<label>Gang name<input data-k="name" maxlength="' + s.maxNameLength + '"></label><label>Abbreviation<input data-k="abbr" maxlength="' + s.abbrMax + '"></label>' +
            '<label class="w">Description<textarea data-k="desc" maxlength="240"></textarea></label>' +
            '<label>Gang color<input type="color" data-k="color"></label><label>Clothing colors<span class="two"><input type="color" data-k="c1"><input type="color" data-k="c2"></span></label>' +
            '<label class="w">Emblem<span class="embs">' + EMB.map(function (e) { return '<button data-e="' + e + '"' + (form.emblem === e ? ' class="on"' : '') + '>' + e + '</button>'; }).join('') + '</span></label>' +
            '<label>Preferred neighborhood<select data-k="pref">' + opts + '</select></label><label>Membership<select data-k="pub"><option value="1">Public</option><option value="0">Invitation only</option></select></label>' +
            '<label class="w">Membership requirements<input data-k="req" maxlength="120" placeholder="e.g. Must rep the colors"></label>' +
            '<label class="w">Introduction message<textarea data-k="intro" maxlength="240"></textarea></label>' +
            '<label class="w"><input type="checkbox" data-k="hqHere"> Make my current spot the headquarters (' + money(s.hqFee) + ' extra)</label></div>');
          var dflt = { color: '#f28c28', c1: '#f28c28', c2: '#111111', emblem: '★', pub: '1' }; for (var k in dflt) if (form[k] == null) form[k] = dflt[k];
          d.querySelectorAll('[data-k]').forEach(function (inp) { var k = inp.dataset.k; if (inp.type === 'checkbox') inp.checked = !!form[k]; else if (form[k] != null) inp.value = form[k]; inp.oninput = inp.onchange = function () { form[k] = inp.type === 'checkbox' ? inp.checked : inp.value; }; inp.addEventListener('keydown', function (e) { e.stopPropagation(); }); });
          d.querySelectorAll('[data-e]').forEach(function (b) { b.onclick = function () { form.emblem = b.dataset.e; d.querySelectorAll('[data-e]').forEach(function (x) { x.classList.toggle('on', x === b); }); }; });
          var cost = function () { return s.creationFee + (form.hqHere ? s.hqFee : 0); };
          var r = el('div', 'rr63-row'); r.appendChild(btn('Pay and create', function () { createGang(cost()); }, 'pri')); m.appendChild(r);
        };
        function uniq(name, abbr, skip) {
          var n = name.toLowerCase(), a = abbr.toLowerCase(), bad = null;
          (C().factions || []).forEach(function (f) { if (String(f.name).toLowerCase() === n) bad = 'That name belongs to ' + f.name + '.'; else if (String(f.abbr).toLowerCase() === a) bad = 'The abbreviation ' + abbr + ' is taken by ' + f.name + '.'; });
          Object.keys(st.orgs).forEach(function (k) { var o = st.orgs[k]; if (o.kind !== 'gang' || o.id === skip) return; if (String(o.name).toLowerCase() === n) bad = 'A gang with that name already exists.'; else if (String(o.abbr).toLowerCase() === a) bad = 'That abbreviation is taken.'; });
          return bad;
        }
        function createGang(cost) {
          var s = S(), name = String(form.name || '').trim().replace(/\s+/g, ' '), abbr = String(form.abbr || '').trim().toUpperCase();
          if (mine()) return note('Leave your current gang first.');
          if (name.length < s.minNameLength || name.length > s.maxNameLength) return note('The name needs ' + s.minNameLength + ' to ' + s.maxNameLength + ' characters.');
          if (!/^[A-Z0-9]+$/.test(abbr) || abbr.length < s.abbrMin || abbr.length > s.abbrMax) return note('The abbreviation needs ' + s.abbrMin + ' to ' + s.abbrMax + ' letters or numbers.');
          var u = uniq(name, abbr); if (u) return note(u);
          if ((getMoney() || 0) < cost) return note('You need ' + money(cost) + ' cash.');
          var me = pos(); if (form.hqHere && !me) return note('No position yet.');
          addMoney(-cost);
          var id = DB.id('pg'), o = { id: id, kind: 'gang', name: name, abbr: abbr, desc: String(form.desc || '').slice(0, 240), color: form.color || '#f28c28', cloth: [form.c1 || '#f28c28', form.c2 || '#111111'], emblem: form.emblem || '★', pref: form.pref || null,
            pub: form.pub !== '0', req: String(form.req || '').slice(0, 120), intro: String(form.intro || '').slice(0, 240), hq: form.hqHere ? { x: +me.x.toFixed(2), y: +me.y.toFixed(2), z: +me.z.toFixed(2) } : null,
            bal: 0, pending: 0, rep: 0, storage: [], vehicles: [], rel: {}, relT: {}, log: [], tx: [], created: now(),
            members: [{ id: 'me', name: (RP.data && RP.data().name) || 'You', rank: 'boss', joined: now(), contrib: 0 }], ranks: null };
          st.orgs[id] = o; st.member = { org: id, rank: 'boss', since: now() }; addLog(o, 'Gang founded' + (o.hq ? ' with a headquarters' : '')); addTx(o, 'founded', 0, 'Registration fee ' + money(cost) + ' paid in cash');
          form = {}; DB.save(); rebuild(); tab = 'overview'; render(); toast(name + ' [' + abbr + '] is founded.', 'Gang');
        }
        V.join = function (m) {
          var t = here, ow = t ? tstate(t).owner : null, list = (C().factions || []).filter(function (f) { return f.status !== 'inactive'; });
          sec(m, 'Join a faction', '<p class="rr63-p">Go to a faction\'s turf, then ask to join here. You start as a ' + h(rankOf(null, 'prospect').r.name) + ' and move up after ' + (S().prospect || {}).minutesInTerritory + ' minutes on their turf.</p>');
          var g = el('div', 'rr63-list'); list.forEach(function (f) {
            var r = el('div', 'rr63-li'), tt = owned(f.id).map(function (x) { return x.name; }).join(', ') || 'no turf';
            r.innerHTML = '<i class="sw" style="background:' + h(f.color) + '"></i><div><b>' + h(f.name) + '</b><small>' + h(f.region) + ' · ' + h(tt) + ' · ' + h(f.status) + '</small></div>';
            var why = !f.joinable ? 'This faction is not recruiting' : ow !== f.id ? 'Go to their turf first' : null;
            r.appendChild(btn('Ask to join', function () { st.member = { org: f.id, rank: 'prospect', since: now(), pmin: 0 }; var o = org(f.id); addLog(o, 'You joined as a prospect'); DB.save(); tab = 'overview'; render(); toast('You joined ' + f.name + ' as a prospect.', 'Gang'); }, '', why));
            g.appendChild(r); }); m.appendChild(g);
        };
        V.map = function (m) { V.territory(m, null, null, true); };
        V.overview = function (m, o, i) {
          var ts = owned(o.id), lead = o.kind === 'gang' ? (o.members.filter(function (x) { return x.rank === 'boss'; })[0] || {}).name : 'Faction leadership (NPC)';
          var riv = Object.keys(o.rel || {}).filter(function (k) { return o.rel[k] === 'rival'; }).map(oname), al = Object.keys(o.rel || {}).filter(function (k) { return o.rel[k] === 'ally'; }).map(oname);
          if (o.kind === 'faction') { var f = fac(o.id) || {}; (f.rivals || []).forEach(function (r) { if (riv.indexOf(oname(r)) < 0) riv.push(oname(r)); }); }
          var hq = hqOf(o);
          sec(m, '', '<div class="rr63-stats"><div><small>LEADER</small><b>' + h(lead) + '</b></div><div><small>MEMBERS</small><b>' + (o.kind === 'gang' ? o.members.length : (fac(o.id) || {}).npcPopulation + ' (NPC)') + '</b></div><div><small>REPUTATION</small><b>' + Math.round(o.rep || 0) + '</b></div><div><small>BALANCE</small><b>' + money(o.bal) + '</b></div></div>' +
            (i.desc ? '<p class="rr63-p">' + h(i.desc) + '</p>' : '') + (o.intro ? '<p class="rr63-p"><i>"' + h(o.intro) + '"</i></p>' : '') +
            '<p class="rr63-p"><b>Territory:</b> ' + h(ts.map(function (x) { return x.name; }).join(', ') || 'none') + '<br><b>Headquarters:</b> ' + (hq ? Math.round(hq.x) + ', ' + Math.round(hq.y) + (o.kind === 'faction' && !(fac(o.id) || {}).hqVerified ? ' (approximate)' : '') : 'not set') +
            '<br><b>Rivals:</b> ' + h(riv.join(', ') || 'none') + '<br><b>Allies:</b> ' + h(al.join(', ') || 'none') + '<br><b>Active territory disputes:</b> none</p>');
          var a = sec(m, 'Recent activity'); var L = (o.log || []).slice(0, 6); a.innerHTML += L.length ? L.map(function (x) { return '<div class="rr63-log"><span>' + ago(x.t) + '</span>' + h(x.m) + '</div>'; }).join('') : '<p class="rr63-p">Nothing yet.</p>';
        };
        V.members = function (m, o) {
          if (o.kind === 'faction') { sec(m, 'Members', '<p class="rr63-p">' + h(info(o).name) + ' has about ' + h((fac(o.id) || {}).npcPopulation) + ' street members (NPC). Your rank: <b>' + h(rankOf(o, st.member.rank).r.name) + '</b>' + (st.member.rank === 'prospect' ? ' · ' + Math.floor(st.member.pmin || 0) + ' of ' + (S().prospect || {}).minutesInTerritory + ' minutes on their turf' : '') + '</p>'); return; }
          var s = S(), myI = rankOf(o, st.member.rank).i, R = ranks(o);
          var top = el('div', 'rr63-row'); top.appendChild(btn('Recruit a member (' + money(s.recruitCost) + ' from gang balance)', function () {
            if (o.members.length >= s.maxMembers) return note('The gang is full (' + s.maxMembers + ').'); if (o.bal < s.recruitCost) return note('The gang balance needs ' + money(s.recruitCost) + '.');
            var nm = FIRST[Math.floor(Math.random() * FIRST.length)] + ' ' + LAST[Math.floor(Math.random() * LAST.length)]; o.bal -= s.recruitCost; addTx(o, 'recruit', -s.recruitCost, 'Recruited ' + nm);
            o.members.push({ id: DB.id('m'), name: nm, rank: 'prospect', joined: now(), contrib: 0, npc: true }); addLog(o, nm + ' joined as ' + rankOf(o, 'prospect').r.name); DB.save(); render(); }, 'pri', needs('recruit')));
          m.appendChild(top);
          var g = el('div', 'rr63-list'); o.members.forEach(function (x) {
            var ri = rankOf(o, x.rank), r = el('div', 'rr63-li'); r.innerHTML = '<div><b>' + h(x.name) + (x.id === 'me' ? ' (you)' : '') + '</b><small>' + h(ri.r.name) + ' · joined ' + ago(x.joined) + '</small></div>';
            if (x.id !== 'me') {
              var sel = el('select', 'rr63-sel'); R.forEach(function (rr, k) { if (k <= myI) return; var op = el('option'); op.value = rr.id; op.textContent = rr.name; if (rr.id === x.rank) op.selected = true; sel.appendChild(op); });
              if (!can('promote') || ri.i <= myI) sel.disabled = true; sel.onchange = function () { var old = rankOf(o, x.rank).r.name; x.rank = sel.value; addLog(o, x.name + ': ' + old + ' to ' + rankOf(o, x.rank).r.name); DB.save(); render(); };
              r.appendChild(sel); r.appendChild(btn('Remove', function () { o.members = o.members.filter(function (y) { return y !== x; }); addLog(o, x.name + ' was removed'); DB.save(); render(); }, 'red', can('kick') && ri.i > myI ? null : 'Your rank can\'t remove this member'));
            }
            g.appendChild(r); }); m.appendChild(g);
        };
        V.ranks = function (m, o) {
          var ed = o.kind === 'gang' && can('ranks'), R = ranks(o);
          sec(m, 'Ranks and permissions', '<p class="rr63-p">' + (ed ? 'Tick what each rank may do. The top rank always keeps every permission.' : 'Only ' + h(R[0].name) + ' can change these.') + '</p>');
          var wrap = el('div', 'rr63-ranks'); R.forEach(function (rk, k) {
            var d = el('div', 'rr63-rank'); d.innerHTML = '<input class="nm" value="' + h(rk.name) + '"' + (ed ? '' : ' disabled') + '>';
            var nm = d.querySelector('.nm'); nm.addEventListener('keydown', function (e) { e.stopPropagation(); }); nm.onchange = function () { var c = clone(o); c[k].name = nm.value.slice(0, 30) || rk.name; o.ranks = c; addLog(o, 'Rank renamed: ' + c[k].name); DB.save(); render(); };
            PERMS.forEach(function (p) { var lb = el('label'); var on = (rk.permissions || []).indexOf(p[0]) >= 0; lb.innerHTML = '<input type="checkbox"' + (on ? ' checked' : '') + (!ed || k === 0 ? ' disabled' : '') + '>' + h(p[1]); lb.querySelector('input').onchange = function (e) { var c = clone(o), L = c[k].permissions; if (e.target.checked) { if (L.indexOf(p[0]) < 0) L.push(p[0]); } else c[k].permissions = L.filter(function (z) { return z !== p[0]; }); o.ranks = c; DB.save(); }; d.appendChild(lb); });
            wrap.appendChild(d); }); m.appendChild(wrap);
        };
        function clone(o) { return JSON.parse(JSON.stringify(ranks(o))); }
        V.territory = function (m, o, i, browse) {
          var s = S(), t = here;
          if (t) { var ts = tstate(t), d = sec(m, 'You are in ' + t.name, '<p class="rr63-p">Owner: <b>' + h(oname(ts.owner)) + '</b> · status ' + h(ts.status) + (ts.since ? ' · since ' + ago(ts.since) : '') + ' · income ' + money(t.incomePerHour) + '/h when held</p>');
            if (o && !browse) { var r = el('div', 'rr63-row'); r.appendChild(btn(claim ? 'Claim in progress' : 'Claim this territory (' + money(s.claimFee) + ', hold ' + s.claimSeconds + ' s)', G.startClaim, 'pri', claim ? 'A claim is running' : needs('claim')));
              if (ts.owner === o.id) r.appendChild(btn('Give up this territory', function () { setOwner(t, null, 'unclaimed', 'Gave up ' + t.name); addRep(o, -10, 'gave up ' + t.name); DB.save(); render(); }, 'red', needs('claim')));
              d.appendChild(r); } }
          else sec(m, 'You are not inside a territory', '');
          if (o) sec(m, 'Your territory (' + owned(o.id).length + ' of ' + maxTerr(o) + ')', '<p class="rr63-p">' + h(owned(o.id).map(function (x) { return x.name; }).join(', ') || 'None yet. Claim an unclaimed neighborhood from inside it.') + '</p>');
          var g = el('div', 'rr63-list'); terrs().slice().sort(function (a, b) { return a.name < b.name ? -1 : 1; }).forEach(function (x) { var q = tstate(x), r = el('div', 'rr63-li'); r.innerHTML = '<i class="sw" style="background:' + h(color(q.owner) || 'transparent') + '"></i><div><b>' + h(x.name) + '</b><small>' + h(oname(q.owner)) + ' · ' + h(q.status) + '</small></div>'; g.appendChild(r); });
          var w = sec(m, 'All territories'); w.appendChild(g);
          var r2 = el('div', 'rr63-row'); r2.appendChild(btn('Territory alerts: ' + (st.notify !== false ? 'on' : 'off'), function () { st.notify = st.notify === false; DB.save(); render(); })); m.appendChild(r2);
        };
        V.finances = function (m, o) {
          if (!can('finances') && !can('deposit')) return sec(m, 'Finances', '<p class="rr63-p">Your rank can\'t see the finances.</p>');
          var s = S(), atH = atHQ() || (here && tstate(here).owner === o.id);
          sec(m, '', '<div class="rr63-stats"><div><small>BALANCE</small><b>' + (can('finances') ? money(o.bal) : '-') + '</b></div><div><small>TERRITORY INCOME WAITING</small><b class="rr63-pend">' + money(o.pending || 0) + '</b></div><div><small>INCOME CAP</small><b>' + s.incomeCapHours + ' h</b></div></div>');
          var r = el('div', 'rr63-row'); r.appendChild(btn('Collect income', function () { var p = Math.floor(o.pending || 0); if (p < 1) return note('No income waiting.'); o.pending -= p; o.bal += p; addTx(o, 'income', p, 'Territory income'); addLog(o, 'Collected ' + money(p) + ' territory income'); addRep(o, 2, 'income collected'); DB.save(); render(); }, 'pri', needs('collect') || (atH ? null : 'Collect at your headquarters or on your own turf')));
          var amt = el('input', 'rr63-amt'); amt.type = 'number'; amt.min = 1; amt.placeholder = 'Amount'; amt.addEventListener('keydown', function (e) { e.stopPropagation(); }); r.appendChild(amt);
          r.appendChild(btn('Deposit cash', function () { var a = Math.floor(+amt.value); if (!(a > 0)) return note('Enter an amount.'); if ((getMoney() || 0) < a) return note('Not enough cash.'); addMoney(-a); o.bal += a; addTx(o, 'deposit', a, 'Deposit by you'); var me = (o.members || []).filter(function (x) { return x.id === 'me'; })[0]; if (me) me.contrib = (me.contrib || 0) + a; addLog(o, 'You deposited ' + money(a)); DB.save(); render(); }, '', needs('deposit')));
          r.appendChild(btn('Withdraw', function () { var a = Math.floor(+amt.value); if (!(a > 0)) return note('Enter an amount.'); if (o.bal < a) return note('The gang only has ' + money(o.bal) + '.'); o.bal -= a; addMoney(a); addTx(o, 'withdraw', -a, 'Withdrawal by you'); addLog(o, 'You withdrew ' + money(a)); DB.save(); render(); }, '', needs('withdraw')));
          m.appendChild(r);
          if (can('finances')) { var t = sec(m, 'Transactions'); t.innerHTML += (o.tx || []).slice(0, 40).map(function (x) { return '<div class="rr63-log"><span>' + ago(x.t) + '</span>' + h(x.note || x.type) + '<b class="' + (x.amount < 0 ? 'neg' : '') + '">' + (x.amount < 0 ? '-' : '+') + money(Math.abs(x.amount)) + '</b></div>'; }).join('') || '<p class="rr63-p">None yet.</p>'; }
        };
        V.storage = function (m, o) {
          var s = S(); if (!atHQ()) return sec(m, 'Storage', '<p class="rr63-p">Gang storage is kept at the headquarters. ' + (hqOf(o) ? 'Go there to use it.' : 'Set a headquarters in Settings first.') + '</p>');
          var cols = el('div', 'rr63-cols'), a = el('div'), b = el('div'); a.innerHTML = '<h3>Your inventory</h3>'; b.innerHTML = '<h3>Gang storage (' + o.storage.length + ' of ' + s.storageSlots + ')</h3>';
          Inv.player().forEach(function (e) { var d = Inv.def(e.id); if (!d) return; var r = el('div', 'rr63-li'); r.innerHTML = '<div><b>' + h(d.name) + '</b><small>x' + e.n + (d.illegal ? ' · illegal' : '') + '</small></div>';
            r.appendChild(btn('Store', function () { if (o.storage.length >= s.storageSlots && !o.storage.some(function (x) { return x.id === e.id && Inv.def(e.id).type !== 'weapon'; })) return note('Storage is full.'); var k = Inv.take(e, e.n); if (!k) return note('Could not take that item.'); var ex = d.type !== 'weapon' && o.storage.filter(function (x) { return x.id === k.id; })[0]; if (ex) ex.n += k.n; else o.storage.push({ id: k.id, n: k.n, ammo: k.ammo }); addLog(o, 'You stored ' + k.n + ' x ' + d.name); DB.save(); render(); }, '', needs('storage_put'))); a.appendChild(r); });
          o.storage.forEach(function (x, idx) { var d = Inv.def(x.id) || { name: x.id }; var r = el('div', 'rr63-li'); r.innerHTML = '<div><b>' + h(d.name) + '</b><small>x' + x.n + '</small></div>';
            r.appendChild(btn('Take', function () { if (!Inv.give(x.id, x.n, x.ammo, true)) return note('You can\'t carry that.'); o.storage.splice(idx, 1); addLog(o, 'You took ' + x.n + ' x ' + d.name); DB.save(); render(); }, '', needs('storage_take'))); b.appendChild(r); });
          cols.appendChild(a); cols.appendChild(b); m.appendChild(cols);
        };
        V.vehicles = function (m, o) {
          var cars = opt('ownedCars', []) || [], gv = cars.filter(function (c) { return c.gang === o.id; }), mineC = cars.filter(function (c) { return !c.gang; });
          var a = sec(m, 'Gang garage (' + gv.length + ')'); gv.forEach(function (c) { var r = el('div', 'rr63-li'); r.innerHTML = '<i class="sw" style="background:' + h(c.color || '#777') + '"></i><div><b>' + h(c.name) + '</b><small>gang vehicle</small></div>';
            r.appendChild(btn('Deliver to me', function () { close(); Dealer.deliver(c); }, 'pri', needs('vehicles'))); r.appendChild(btn('Take back', function () { delete c.gang; store.ownedCars = cars; save(); addLog(o, c.name + ' left the gang garage'); DB.save(); render(); }, '', o.kind === 'gang' && can('vehicles') ? null : 'Your rank can\'t do this')); a.appendChild(r); });
          if (!gv.length) a.innerHTML += '<p class="rr63-p">No gang vehicles yet. Add cars you own from the dealership.</p>';
          var b = sec(m, 'Your cars'); mineC.forEach(function (c) { var r = el('div', 'rr63-li'); r.innerHTML = '<i class="sw" style="background:' + h(c.color || '#777') + '"></i><div><b>' + h(c.name) + '</b><small>yours</small></div>'; r.appendChild(btn('Add to gang garage', function () { c.gang = o.id; store.ownedCars = cars; save(); addLog(o, 'You added a ' + c.name + ' to the gang garage'); DB.save(); render(); }, '', needs('vehicles'))); b.appendChild(r); });
          if (!mineC.length) b.innerHTML += '<p class="rr63-p">You don\'t own any cars. Buy one at a dealership.</p>';
        };
        function rel(m, o, kind) {
          var s = S(), list = (C().factions || []).filter(function (f) { return f.id !== o.id && f.status !== 'inactive'; }), p = kind === 'ally' ? 'alliance' : 'rivalry';
          sec(m, kind === 'ally' ? 'Alliances' : 'Rivalries', '<p class="rr63-p">' + (kind === 'ally' ? 'An alliance needs ' + s.allianceMinReputation + ' reputation, costs ' + money(s.allianceFee) + ' and is refused by factions that are rivals of yours or of their allies.' : 'A rivalry marks a faction as your enemy.') + ' Changes have a ' + s.relationCooldownMinutes + ' minute cooldown.</p>');
          var g = el('div', 'rr63-list'); list.forEach(function (f) {
            var cur = (o.rel || {})[f.id], r = el('div', 'rr63-li'); r.innerHTML = '<i class="sw" style="background:' + h(f.color) + '"></i><div><b>' + h(f.name) + '</b><small>' + (cur === 'ally' ? 'ALLY' : cur === 'rival' ? 'RIVAL' : 'neutral') + ' · rep ' + h(f.reputation) + '</small></div>';
            var cd = ((o.relT || {})[f.id] || 0) + s.relationCooldownMinutes * 60000 - now(), why = o.kind !== 'gang' ? 'Faction members can\'t change relations' : needs(p) || (cd > 0 ? 'Cooldown: ' + Math.ceil(cd / 60000) + ' min' : null);
            if (cur === kind) r.appendChild(btn(kind === 'ally' ? 'End alliance' : 'End rivalry', function () { delete o.rel[f.id]; o.relT[f.id] = now(); addLog(o, (kind === 'ally' ? 'Alliance with ' : 'Rivalry with ') + f.name + ' ended'); DB.save(); render(); }, '', why));
            else r.appendChild(btn(kind === 'ally' ? 'Propose alliance' : 'Declare rivalry', function () {
              if (kind === 'ally') { if ((o.rep || 0) < s.allianceMinReputation) return note(f.name + ' wants ' + s.allianceMinReputation + ' reputation first.'); var myR = Object.keys(o.rel).filter(function (k) { return o.rel[k] === 'rival'; });
                if ((f.rivals || []).some(function (x) { return o.rel[x] === 'ally'; }) || myR.some(function (x) { return (f.allies || []).indexOf(x) >= 0; })) return note(f.name + ' refused: it conflicts with their allies.'); if (o.bal < s.allianceFee) return note('The gang balance needs ' + money(s.allianceFee) + '.'); o.bal -= s.allianceFee; addTx(o, 'alliance', -s.allianceFee, 'Alliance with ' + f.name); }
              o.rel[f.id] = kind; o.relT[f.id] = now(); addLog(o, kind === 'ally' ? 'Alliance made with ' + f.name : 'Rivalry declared on ' + f.name); DB.save(); render(); }, kind === 'rival' ? 'red' : 'pri', why));
            g.appendChild(r); }); m.appendChild(g);
        }
        V.alliances = function (m, o) { rel(m, o, 'ally'); };
        V.rivalries = function (m, o) { rel(m, o, 'rival'); };
        V.activity = function (m, o) { var a = sec(m, 'Activity history'); a.innerHTML += (o.log || []).map(function (x) { return '<div class="rr63-log"><span>' + new Date(x.t).toLocaleString() + '</span>' + h(x.m) + '</div>'; }).join('') || '<p class="rr63-p">Nothing yet.</p>'; };
        V.settings = function (m, o) {
          var s = S();
          if (o.kind === 'faction') { sec(m, 'Membership', '<p class="rr63-p">You are a ' + h(rankOf(o, st.member.rank).r.name) + ' of ' + h(info(o).name) + '.</p>'); var r0 = el('div', 'rr63-row'); r0.appendChild(btn('Leave the faction', function () { addLog(o, 'You left'); st.member = null; DB.save(); tab = 'start'; render(); toast('You left the faction.', 'Gang'); }, 'red')); m.appendChild(r0); return; }
          var ed = can('settings'), d = sec(m, 'Gang settings', '<div class="rr63-form">' +
            '<label class="w">Description<textarea data-k="desc" maxlength="240"></textarea></label><label>Gang color<input type="color" data-k="color"></label><label>Clothing colors<span class="two"><input type="color" data-k="c1"><input type="color" data-k="c2"></span></label>' +
            '<label>Membership<select data-k="pub"><option value="1">Public</option><option value="0">Invitation only</option></select></label><label>Requirements<input data-k="req" maxlength="120"></label><label class="w">Introduction message<textarea data-k="intro" maxlength="240"></textarea></label></div>');
          var vals = { desc: o.desc, color: o.color, c1: o.cloth[0], c2: o.cloth[1], pub: o.pub ? '1' : '0', req: o.req, intro: o.intro };
          d.querySelectorAll('[data-k]').forEach(function (inp) { inp.value = vals[inp.dataset.k] || ''; inp.disabled = !ed; inp.addEventListener('keydown', function (e) { e.stopPropagation(); }); });
          var r = el('div', 'rr63-row'); r.appendChild(btn('Save settings', function () { var q = function (k) { return d.querySelector('[data-k="' + k + '"]').value; }; o.desc = q('desc').slice(0, 240); o.color = q('color'); o.cloth = [q('c1'), q('c2')]; o.pub = q('pub') === '1'; o.req = q('req').slice(0, 120); o.intro = q('intro').slice(0, 240); addLog(o, 'Settings changed'); rebuild(); DB.save(); render(); note('Saved.'); }, 'pri', ed ? null : needs('settings')));
          r.appendChild(btn(o.hq ? 'Move HQ here (' + money(s.hqFee) + ')' : 'Set HQ here (' + money(s.hqFee) + ')', function () { var me = pos(); if (!me) return note('No position yet.'); if (veh()) return note('Get out of the vehicle first.'); if (o.bal < s.hqFee) return note('The gang balance needs ' + money(s.hqFee) + '.'); o.bal -= s.hqFee; addTx(o, 'hq', -s.hqFee, 'Headquarters'); o.hq = { x: +me.x.toFixed(2), y: +me.y.toFixed(2), z: +me.z.toFixed(2) }; addLog(o, 'Headquarters set' + (here ? ' in ' + here.name : '')); DB.save(); render(); }, '', needs('hq')));
          m.appendChild(r);
          var r2 = el('div', 'rr63-row');
          if (st.member.rank === 'boss') r2.appendChild(btn(G._dis ? 'Click again to disband for good' : 'Disband the gang', function () { if (!G._dis) { G._dis = true; render(); setTimeout(function () { G._dis = false; }, 5000); return; } G._dis = false; owned(o.id).forEach(function (t) { setOwner(t, null, 'unclaimed'); }); delete st.orgs[o.id]; st.member = null; DB.save(); rebuild(); tab = 'start'; render(); toast('The gang was disbanded.', 'Gang'); }, 'red'));
          else r2.appendChild(btn('Leave the gang', function () { addLog(o, 'You left'); o.members = o.members.filter(function (x) { return x.id !== 'me'; }); st.member = null; DB.save(); tab = 'start'; render(); }, 'red'));
          m.appendChild(r2);
        };
        V.admin = function (m) {
          if (!Dev.on()) return; var o = mine();
          sec(m, 'Admin (dev mode)', '<p class="rr63-p">Changes here are saved in this browser. To make them the default for everyone, edit custom/gangs.json and type config reload.</p>');
          var r = el('div', 'rr63-row');
          r.appendChild(btn('All permissions: ' + (st.adminAll ? 'on' : 'off'), function () { st.adminAll = !st.adminAll; DB.save(); render(); }));
          if (o) { r.appendChild(btn('+100 reputation', function () { o.rep = (o.rep || 0) + 100; addLog(o, 'Admin: +100 reputation'); DB.save(); render(); })); r.appendChild(btn('+$10,000 gang balance', function () { o.bal += 10000; addTx(o, 'admin', 10000, 'Admin grant'); DB.save(); render(); })); r.appendChild(btn('Fill income', function () { o.pending = 2000; DB.save(); render(); })); }
          r.appendChild(btn(G._rst ? 'Click again to erase all gang data' : 'Reset gang data', function () { if (!G._rst) { G._rst = true; render(); setTimeout(function () { G._rst = false; }, 5000); return; } G._rst = false; st = { v: 1, seq: 1, member: null, orgs: {}, terr: {}, notify: true }; claim = null; claimBar(null); DB.save(); rebuild(); tab = 'start'; render(); }, 'red'));
          m.appendChild(r);
          var owners = [['', 'Unclaimed']].concat((C().factions || []).map(function (f) { return [f.id, f.name]; })); Object.keys(st.orgs).forEach(function (k) { if (st.orgs[k].kind === 'gang') owners.push([k, st.orgs[k].name + ' (player gang)']); });
          var g = el('div', 'rr63-list'); terrs().forEach(function (t) { var q = tstate(t), row = el('div', 'rr63-li'); row.innerHTML = '<div><b>' + h(t.name) + '</b><small>' + h(t.zone) + '</small></div>';
            var s1 = el('select', 'rr63-sel'); owners.forEach(function (x) { var op = el('option'); op.value = x[0]; op.textContent = x[1]; if ((q.owner || '') === x[0]) op.selected = true; s1.appendChild(op); });
            var s2 = el('select', 'rr63-sel'); ['unclaimed', 'npc', 'player', 'contested', 'neutral', 'restricted'].forEach(function (x) { var op = el('option'); op.value = op.textContent = x; if (q.status === x) op.selected = true; s2.appendChild(op); });
            s1.onchange = function () { setOwner(t, s1.value || null, null); render(); }; s2.onchange = function () { var c = st.terr[t.id] || { owner: q.owner, prev: q.prev, influence: q.influence, since: now() }; c.status = s2.value; st.terr[t.id] = c; rebuild(); DB.save(); };
            row.appendChild(s1); row.appendChild(s2); g.appendChild(row); });
          sec(m, 'Territory owners').appendChild(g);
        };
        // ---- config, commands ----
        G.loaded = function (j) { G.cfg = j && Array.isArray(j.territories) ? j : null; if (j && !Array.isArray(j.territories)) G.err = 'custom/gangs.json: no "territories" list'; rebuild(); if (root) render(); };
        G.cmd = function (p) {
          var a = (p[1] || '').toLowerCase(), me = pos();
          if (a === 'where') { var t = me && G.at(me.x, me.y); return t ? t.name + ' (' + t.id + ') · ' + oname(tstate(t).owner) + ' · ' + tstate(t).status : 'Not inside a territory.'; }
          if (a === 'notify') { st.notify = p[2] !== 'off'; DB.save(); return 'Territory alerts ' + (st.notify ? 'on' : 'off'); }
          if (a === 'hq' && p[2] === 'here') { if (!me) return 'No position yet.'; var j = '"hq": [' + me.x.toFixed(2) + ', ' + me.y.toFixed(2) + ', ' + me.z.toFixed(2) + '], "hqVerified": true'; try { navigator.clipboard.writeText(j); } catch (e) {} return (p[3] ? 'For faction ' + p[3] + ' in custom/gangs.json:\n' : '') + j + '\n(copied)'; }
          if (a === 'status') { var o = mine(); return 'Gangs: ' + (G.cfg ? 'custom/gangs.json loaded' : 'built-in defaults') + ' · ' + (C().factions || []).length + ' factions · ' + terrs().length + ' territories' + (G.err ? '\n' + G.err : '') + '\nSaved locally in this browser (offline mode).\n' + (o ? 'You: ' + rankOf(o, st.member.rank).r.name + ' of ' + info(o).name + ' · balance ' + money(o.bal) + ' · rep ' + Math.round(o.rep || 0) : 'You are not in a gang.'); }
          Term.close(); G.open(a === 'admin' ? 'admin' : null); return null;
        };
        G.create = function (f) { form = f || {}; createGang(S().creationFee + (form.hqHere ? S().hqFee : 0)); return mine(); }; G.claiming = function () { return claim; };
        G.state = function () { return st; }; G.db = DB; G.can = can; G.mine = mine; G.tstate = tstate; G.owned = owned; G.rebuild = rebuild; G.render = render; G.tab = function (t) { tab = t; render(); }; G.form = function (f) { form = f; };
        G.start = function () { rebuild(); };
        G.css = ['#rr62-store.rr63{--ac:#f28c28;--ac2:rgba(242,140,40,.14)}.rr63-wrap{grid-template-columns:170px 1fr!important;width:min(1100px,96vw)!important}',
          '.rr63-wrap header .emb i{display:flex;width:42px;height:42px;align-items:center;justify-content:center;font:900 22px sans-serif;color:#111;background:#444;border:2px solid rgba(255,255,255,.3);font-style:normal}',
          '.rr63-main{padding:16px 20px;overflow:auto}.rr63-sec{margin-bottom:16px}.rr63-sec h3,.rr63-cols h3{font:800 12px sans-serif;letter-spacing:.2em;color:var(--ac);margin:0 0 8px;text-transform:uppercase}.rr63-p{font:13px/1.55 sans-serif;opacity:.85;margin:4px 0}',
          '.rr63-row{display:flex;gap:8px;flex-wrap:wrap;margin:10px 0}.rr63-b{padding:9px 14px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.18);color:#fff;font:700 12px sans-serif;cursor:pointer}.rr63-b:hover{border-color:var(--ac)}',
          '.rr63-b.pri{background:var(--ac);color:#111;border-color:var(--ac)}.rr63-b.red{border-color:#c0392b;color:#ff8a7a}.rr63-b:disabled{opacity:.35;cursor:not-allowed}',
          '.rr63-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;margin-bottom:10px}.rr63-stats div{padding:12px;background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,.07)}.rr63-stats small{display:block;font:700 9px sans-serif;letter-spacing:.2em;opacity:.55}.rr63-stats b{font:800 18px monospace}',
          '.rr63-list{display:flex;flex-direction:column;gap:4px}.rr63-li{display:flex;align-items:center;gap:10px;padding:8px 10px;background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,.06)}.rr63-li>div{flex:1}.rr63-li b{font:700 13px sans-serif}.rr63-li small{display:block;font:11px sans-serif;opacity:.6}',
          '.rr63-li .sw{width:14px;height:14px;border:1px solid rgba(255,255,255,.3)}.rr63-sel,.rr63-amt{background:#111;color:#fff;border:1px solid rgba(255,255,255,.2);padding:7px;font:12px sans-serif}.rr63-amt{width:120px}',
          '.rr63-log{display:flex;gap:10px;font:12px sans-serif;padding:5px 0;border-bottom:1px solid rgba(255,255,255,.05)}.rr63-log span{opacity:.5;min-width:90px}.rr63-log b{margin-left:auto;font-family:monospace;color:#7fe07f}.rr63-log b.neg{color:#ff8a7a}',
          '.rr63-form{display:grid;grid-template-columns:1fr 1fr;gap:10px}.rr63-form label{display:flex;flex-direction:column;gap:4px;font:700 10px sans-serif;letter-spacing:.12em;text-transform:uppercase;opacity:.9}.rr63-form label.w{grid-column:1/-1}',
          '.rr63-form input,.rr63-form textarea,.rr63-form select{background:#0d0e10;color:#fff;border:1px solid rgba(255,255,255,.18);padding:8px;font:13px sans-serif;text-transform:none;letter-spacing:0}.rr63-form textarea{min-height:54px;resize:vertical}.rr63-form input[type=color]{height:36px;padding:2px}.rr63-form .two{display:flex;gap:6px}',
          '.rr63-form input[type=checkbox]{width:auto;display:inline}.rr63-form .embs{display:flex;flex-wrap:wrap;gap:4px}.rr63-form .embs button{width:36px;height:36px;background:#0d0e10;border:1px solid rgba(255,255,255,.2);color:#fff;font:18px sans-serif;cursor:pointer}.rr63-form .embs button.on{border-color:var(--ac);background:var(--ac2)}',
          '.rr63-ranks{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:8px}.rr63-rank{padding:10px;background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,.07)}.rr63-rank .nm{width:100%;background:#0d0e10;color:var(--ac);border:1px solid rgba(255,255,255,.15);padding:6px;font:800 13px sans-serif;margin-bottom:6px}.rr63-rank label{display:flex;gap:6px;align-items:center;font:12px sans-serif;opacity:.85;padding:2px 0}',
          '.rr63-cols{display:grid;grid-template-columns:1fr 1fr;gap:14px}.rr63-cols>div{display:flex;flex-direction:column;gap:4px}',
          '#rr63-ban{position:fixed;left:50%;top:14%;transform:translate(-50%,-10px);opacity:0;transition:all .35s;z-index:9995;pointer-events:none;text-align:center;font-family:Inter,system-ui,sans-serif;text-shadow:2px 2px 0 #000;color:#fff}#rr63-ban.on{opacity:1;transform:translate(-50%,0)}',
          '#rr63-ban small{display:block;font:800 11px sans-serif;letter-spacing:.32em;color:#f28c28}#rr63-ban b{display:block;font:900 34px/1.1 "Pricedown","Bebas Neue",Impact,sans-serif;letter-spacing:.04em}#rr63-ban span{font:600 13px sans-serif;opacity:.9}',
          '#rr63-claim{position:fixed;left:50%;bottom:120px;transform:translateX(-50%);width:320px;display:none;z-index:9995;pointer-events:none;background:rgba(0,0,0,.7);border:1px solid #f28c28;padding:8px 12px;color:#fff;font:700 12px sans-serif}#rr63-claim i{display:block;height:6px;margin-top:6px;background:rgba(255,255,255,.15)}#rr63-claim u{display:block;height:100%;background:#f28c28}',
          '@media (max-width:760px){.rr63-wrap{grid-template-columns:1fr!important}.rr63-form,.rr63-cols{grid-template-columns:1fr}}'].join('\n');
        return G;
      })();

      W6.help = '\nv6.3: gang (gang menu, also the Gang app on the phone) | gang where | gang status | gang notify on|off | gang hq here <factionId> | gang admin (dev) | territories from custom/gangs.json\nv6.2: L flashlight / weapon light | gunstore [street] (dev) | weapons (custom/weapons.json status) | weapons removemods | npcs near (custom/npcs.json) | Drug Dealer job: Menu > Jobs\nV: camera views incl. first person (fp on|off|pitch <deg>|car on|off|autoaim on|off) | first person aims by itself with a gun out; left click fires | Delete: drop the weapon you hold\ncoords on|off|copy (F9) | marker list|here (markers: custom/markers.json) | spawnpoint | here (spawn: custom/spawn.json) | playermodel (custom/player.json) | sun | gfx | traffic side | hud stock|custom | config reload | jail (book at the station desk, cells)\ncad (F6) | pullover (G in a patrol car) | E near a person: police menu or talk | cop | garages custom|stock | npctalk on|off\nwork | work join <police|sheriff|construction|burgershot|pizza|clothes|drugdealer> | work quit | work status\ndrift on|off | suspension on|off | lighting off|natural|vivid|cinematic\nshop (mechanic, opens when you drive into a mod shop or Pay n Spray) | dealer (LIBERTY dealership, E)';
      W6.start = function () {
        styles(); css('rr7-css', Cop.css); css('rr8-css', Inv.css); css('rr9-css', Extra.css); css('rr10-css', FPV.css); css('rr62-css', Arms.css); try { Arms.start(); } catch (e62) { log('arms start: ' + e62.message); } css('rr63-css', Gangs.css); try { Gangs.start(); } catch (e63) { log('gangs start: ' + e63.message); } GameCfg.load(); Drive.start(); Grade.start(); Sun.start(); try { V96.start(); try { VL.start(); } catch (e97) { log('lights start: ' + e97.message); } } catch (e96) { log('v9.6 start: ' + e96.message); }
        setInterval(function () { try { if (ready()) Gangs.tick(); } catch (e63) { if (!W6.gerr) { W6.gerr = 1; log('gangs tick: ' + e63.message); } } try { if (ready()) Arms.tick(); } catch (e62) { if (!W6.aerr) { W6.aerr = 1; log('arms tick: ' + e62.message); } } try { FPV.tick(); } catch (e5) { if (!W6.ferr) { W6.ferr = 1; log('fp tick: ' + e5.message); } } try { Extra.tick(); } catch (e4) { if (!W6.xerr) { W6.xerr = 1; log('hud tick: ' + e4.message); } } try { if (ready() && top == null) Work.tick(); tickPrompt(); if (ready()) { autoShop(); Cop.tick(); try { Marks.tick(); } catch (e3) { if (!W6.merr) { W6.merr = 1; log('markers tick: ' + e3.message); } } try { Inv.tick(); } catch (e2) { if (!W6.ierr) { W6.ierr = 1; log('inventory tick: ' + e2.message); } } } } catch (e) { if (!W6.err) { W6.err = 1; log('v5.6 tick: ' + e.message); } } }, 250);
        var d = opt('rrDuty', null); if (d && Work.list[d]) setTimeout(function () { if (ready()) Work.clockIn(d); }, 9000);
        U.work = Work; U.shop = Shop; U.dealer = Dealer; U.cop = Cop; U.inv = Inv; U.marks = Marks; U.extra = Extra; U.fp = FPV; U.sun = Sun; U.pmodel = PModel; U.arms = Arms; U.gangs = Gangs; U.gameCfg = GameCfg; U.jail = Cop.jail; U.drive = Drive; U.grade = Grade;
      };
      W6.work = Work; W6.shop = Shop; W6.dealer = Dealer; W6.cop = Cop;
      return W6;
    })();

    function cmd(c, p) {
      if (V6.cmd(c, p)) return true;
      if (c === 'adjust' || (c === 'vehicle' && p[1] === 'adjust')) { Adjust.open(); return true; }
      if (c === 'cars') { print(VEH.map(function (v) { return v[0] + ' ' + v[1]; }).join(', ')); return true; }
      if (c === 'veh' || c === 'car' || (c === 'spawn' && p[1] !== 'veh')) { spawn(p.slice(1).join(' ')); return true; }
      if (c === 'spawn' && p[1] === 'veh') { spawn(p.slice(2).join(' ')); return true; }
      if (c === 'ped' || c === 'char') { ped(p.slice(1).join(' ')); return true; }
      if (c === 'peds' || c === 'chars') { var f = (p[1] || '').toLowerCase(); print(pedList().filter(function (n) { return !f || String(n).indexOf(f) >= 0; }).join(', ')); return true; }
      if (c === 'money') { if (p[1]) { addMoney(+p[1] || 0); } print('Cash ' + money(getMoney()) + '  Bank ' + money(RP.bank())); return true; }
      if (c === 'givemoney') { giveMillion(); return true; }
      if (c === 'tp') { tp(p[1], p[2], p[3]); return true; }
      if (c === 'pos') { var q = pos(); print(q ? q.x.toFixed(1) + ' ' + q.y.toFixed(1) + ' ' + q.z.toFixed(1) : 'no player'); return true; }
      if (c === 'refuel' || c === 'fuel') { Fuel.onJ(); return true; }
      if (c === 'units') { units = p[1] === 'kmh' ? 'kmh' : 'mph'; store.units = units; save(); print('Speed in ' + units); return true; }
      if (c === 'gps') { var n = Fuel.nearest(); print(n ? 'Nearest gas station: ' + n.s.name + ', ' + Math.round(n.d) + 'm' : 'no position'); if (Job.target) print(Job.label()); return true; }
      if (c === 'rp') { if (p[1] === 'licence' || p[1] === 'license') RP.licence(p[2]); else if (p[1] === 'name' && p[2]) { RP.data().name = p.slice(2).join(' '); save(); print('Name set.'); } else print(RP.card()); return true; }
      if (c === 'bank') { if (p[1] === 'deposit') RP.deposit(p[2]); else if (p[1] === 'withdraw') RP.withdraw(p[2]); else print('Bank ' + money(RP.bank()) + '  (bank deposit N | bank withdraw N)'); return true; }
      if (c === 'needs') { var d = RP.data().needs; print('Hunger ' + Math.round(d.hunger) + '  Thirst ' + Math.round(d.thirst) + '  Energy ' + Math.round(d.energy)); return true; }
      if (c === 'eat') { RP.eat('food'); return true; } if (c === 'drink') { RP.eat('drink'); return true; }
      if (c === 'buy') { RP.buy(p[1]); return true; } if (c === 'sleep') { RP.sleep(); return true; }
      if (c === 'job') { var s = p[1]; if (s === 'join') Job.join(p[2]); else if (s === 'quit') Job.quit(); else if (s === 'start') Job.start(); else if (s === 'car') Job.car(); else if (s === 'stop') { Job.target = null; } else print('Jobs: ' + Object.keys(Job.list).join(', ') + '\njob join <id> | start | stop | car | quit'); return true; }
      if (c === 'radio') { if (p[1] === 'vol') Radio.volume(p[2]); else if (p[1] != null && /^\d+$/.test(p[1])) Radio.set(+p[1]); else if (p[1] === 'next') Radio.next(1); print('Radio: ' + Radio.name() + '\n' + Radio.stations.map(function (s, i) { return i + ' ' + s[1]; }).join(', ')); return true; }
      if (c === 'vcfg') { print(Glb.vcfg(p)); return true; }
      if ((c === 'glb' || c === 'vehicle') && p[1] === 'list' && p[2]) { var cl = Glb.list.filter(function (d) { return d.category === p[2]; }); print(cl.length ? cl.map(function (d) { return d.name + ' [' + (d.short || d.id) + ']'; }).join(', ') : 'No ' + p[2] + ' vehicles registered.'); return true; }
      if (c === 'glb' || c === 'vehicle') { if (!p[1] || p[1] === 'list') print(Glb.list.length ? Glb.list.map(function (d) { return d.name + ' [' + (d.id || d.file) + ']'; }).join(', ') : 'No registered vehicles in assets/vehicles/manifest.json'); else Glb.spawn(p.slice(1).join(' ')); return true; }
      if (c === 'spawner') { Menu.open('veh'); return true; }
      if (c === 'mech' || c === 'mechanics') { Mech.open(); return true; }
      if (c === 'perf') { if (p[0] === 'low' || p[0] === 'medium' || p[0] === 'high') Perf.setPreset(p[0]); else Perf.toggleOverlay(); return true; }
      if (c === 'dev') { Dev.set(p[0] !== 'off'); print('Dev mode ' + (Dev.on() ? 'on' : 'off')); return true; }
      if (c === 'menu') { Term.close(); Menu.open(); return true; }
      if (c === 'status') { print('__RR: ' + !!X() + '  __game: ' + !!G() + '  ped catalog: ' + !!catalog() + '  three: ' + !!(X() && X().GLTFLoader)); return true; }
      return false;
    }
    function print(s) { Term.print(s); }
    var HELP5 = '\nadjust (F4, dev only): move/rotate/scale the custom car you are in, set spawn height\nveh <name|id> | cars | ped <name|id> | peds [filter] | money [n] | givemoney | tp x y z | pos | menu (F2)\nrefuel (J) | units mph|kmh | gps | rp [licence <t>|name <n>] | bank [deposit|withdraw N] | needs | eat | drink | buy <item> | sleep\njob [join <id>|start|stop|car|quit] | radio [N|next|vol 0-1] (N key) | glb [list|<name>] | vehicle <id> | mech (dev) | perf (dev) | spawner (0 key) | status';

    function keys(e) {
      if (typing(e) || top === 'term') return;
      if (e.code === 'F2') { if (!Dev.on()) return; e.preventDefault(); e.stopPropagation(); Menu.toggle(); return; }
      if (top) return;
      if (e.code === 'F4' && !e.repeat && Dev.on()) { e.preventDefault(); Adjust.toggle(); return; }
      if (e.code === 'Digit0' && !e.repeat && Dev.on()) { e.preventDefault(); Menu.open('veh'); return; }
      if (e.code === 'KeyJ' && !e.repeat) { Fuel.onJ(); }
      else if (e.code === 'KeyN' && !e.repeat && veh()) { Radio.next(e.shiftKey ? -1 : 1); }
    }
    function start() {
      css('rr5-css', [
        '#rr5-hud{position:fixed;left:18px;bottom:205px;display:none;gap:6px;z-index:9990;pointer-events:none}',
        '.rr5-ring{position:relative;width:38px;height:38px}.rr5-ring svg{width:38px;height:38px;transform:rotate(-90deg)}',
        '.rr5-ring circle{fill:rgba(0,0,0,.55);stroke-width:4}.rr5-ring .bg{stroke:rgba(255,255,255,.15)}.rr5-ring .fg{fill:none;transition:stroke-dashoffset .3s}',
        '.rr5-ring span{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#fff;font:13px sans-serif}',
        '#rr5-cash{position:fixed;right:22px;top:70px;text-align:right;z-index:9990;pointer-events:none;font-family:"Pricedown",Impact,sans-serif;text-shadow:2px 2px 0 #000}',
        '#rr5-cash .c{color:#7fd17f;font-size:30px}#rr5-cash .b{color:#cfe8cf;font-size:16px}#rr5-cash .j{color:#ffd24a;font:600 14px sans-serif;margin-top:4px}',
        '#rr5-dash{position:fixed;right:24px;bottom:24px;width:210px;display:none;z-index:9990;pointer-events:none;color:#fff;font:600 12px sans-serif;background:linear-gradient(135deg,rgba(0,0,0,.7),rgba(0,0,0,.35));border-radius:12px;padding:10px 14px;border-left:3px solid #3fbf5f}',
        '#rr5-dash .spd b{font-size:46px;font-family:Impact,sans-serif}#rr5-dash .spd i{margin-left:6px;opacity:.7;font-style:normal}',
        '#rr5-dash .row{display:flex;align-items:center;gap:8px;margin-top:4px}#rr5-dash .gear{font-size:22px;width:22px}',
        '#rr5-dash .rpm,#rr5-dash .bar{flex:1;height:7px;background:rgba(255,255,255,.15);border-radius:4px;overflow:hidden}',
        '#rr5-dash .rpm div{height:100%;background:linear-gradient(90deg,#3fbf5f,#e0c030,#e04040)}#rr5-dash .fuelbar div{height:100%;background:#e0a030}#rr5-dash .engbar div{height:100%;background:#3a8ee6}',
        '#rr5-dash .small span{width:34px;opacity:.75}#rr5-dash .icons{gap:6px}#rr5-dash .ic{font-size:9px;padding:2px 5px;border-radius:3px;background:rgba(255,255,255,.08);opacity:.35}',
        '#rr5-dash .ic.on{opacity:1}#rr5-dash .ic.eng.on{background:#2e7d32}#rr5-dash .ic.low.on{background:#c77700}#rr5-dash .ic.dmg.on{background:#b71c1c}#rr5-dash .name{opacity:.7;margin-top:4px}',
        '#rr5-menu{position:fixed;left:40px;top:60px;width:380px;max-height:78vh;display:none;flex-direction:column;z-index:99994;background:rgba(10,10,14,.92);color:#fff;font:14px sans-serif;border-radius:8px;overflow:hidden;box-shadow:0 10px 40px rgba(0,0,0,.6)}',
        '#rr5-menu.on{display:flex}#rr5-menu .hd{display:flex;justify-content:space-between;align-items:center;padding:14px 16px;background:#1d6fd6;font-size:18px}',
        '#rr5-menu .x,.rrv-term-x{background:rgba(0,0,0,.35);color:#fff;border:0;border-radius:4px;width:30px;height:30px;font:700 16px sans-serif;cursor:pointer}',
        '#rr5-menu .tabs{display:flex}#rr5-menu .tabs button{flex:1;padding:9px 4px;background:#16161c;color:#bbb;border:0;cursor:pointer}#rr5-menu .tabs button.on{background:#2a2a34;color:#fff;border-bottom:2px solid #1d6fd6}',
        '#rr5-menu .cats{display:flex;flex-wrap:wrap;gap:4px;margin:4px 0 6px}#rr5-menu .cats button{flex:1;padding:6px 4px;background:#1f1f27;color:#ccc;border:0;border-radius:4px;cursor:pointer;font-size:12px}#rr5-menu .cats button.on{background:#1d6fd6;color:#fff}#rr5-menu .sh{padding:8px 4px;font-weight:700}#rr5-menu .ed label{display:block;font-size:12px;color:#aaa;margin:6px 2px}#rr5-menu .ed input,#rr5-menu .ed select{display:block;width:100%;box-sizing:border-box;margin-top:3px;padding:6px;background:#1f1f27;border:1px solid #333;color:#fff;border-radius:4px}',
        '#rr5-menu .f{margin:8px;padding:8px;background:#1f1f27;border:1px solid #333;color:#fff;border-radius:4px}#rr5-menu .bd{overflow:auto;padding:0 8px 8px}',
        '#rr5-menu .it{display:flex;justify-content:space-between;width:100%;padding:9px 10px;margin:2px 0;background:#1a1a22;color:#fff;border:0;border-radius:4px;cursor:pointer;text-align:left}#rr5-menu .it:hover{background:#1d6fd6}#rr5-menu .it i{opacity:.6;font-style:normal;font-size:12px}',
        '.rrv-term-x{position:absolute;top:8px;right:10px;color:#0f0;border:1px solid #0f0}'
      ].join('\n'));
      buildHud();
      U.glb = Glb; Glb.load(); Glb.startPhysics(); try { V6.start(); } catch (e) { log('v5.6 start', e); } try { V72.start(); css('rr72-css', "/* ---------- v7.2 developer panel ---------- */\n#rr72-dev{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:100050;width:min(900px,95vw);height:min(600px,88vh);display:flex;flex-direction:column;background:rgba(13,15,19,.97);border:1px solid rgba(255,255,255,.08);border-radius:14px;color:#e8ecf2;font:500 13px Inter,system-ui,sans-serif;box-shadow:0 30px 80px rgba(0,0,0,.7);overflow:hidden}\n#rr72-dev .hd{display:flex;align-items:center;gap:12px;padding:12px 16px;background:linear-gradient(90deg,rgba(235,87,87,.22),rgba(47,128,237,.12));border-bottom:1px solid rgba(255,255,255,.07)}\n#rr72-dev .hd b{letter-spacing:.12em;font-size:14px;color:#ff6b6b}#rr72-dev .hd span{flex:1;color:#8b93a1;font-size:12px}\n#rr72-dev .x{background:none;border:0;color:#fff;font-size:17px;cursor:pointer}\n#rr72-dev .bd{flex:1;display:flex;min-height:0}\n#rr72-dev nav{width:180px;padding:10px;display:flex;flex-direction:column;gap:4px;border-right:1px solid rgba(255,255,255,.06);background:rgba(0,0,0,.25)}\n#rr72-dev .tb{display:flex;align-items:center;gap:10px;padding:9px 10px;border:0;border-radius:8px;background:none;color:#aab2bf;font:600 13px Inter,system-ui,sans-serif;text-align:left;cursor:pointer}\n#rr72-dev .tb i{width:20px;text-align:center;font-style:normal;color:#2f80ed}#rr72-dev .tb:hover{background:rgba(255,255,255,.05);color:#fff}\n#rr72-dev .tb.on{background:#2f80ed;color:#fff}#rr72-dev .tb.on i{color:#fff}#rr72-dev .tb.lock{margin-top:auto;color:#ff8080}#rr72-dev .tb.lock i{color:#ff8080}\n#rr72-dev .pn{flex:1;overflow-y:auto;padding:12px 18px 18px}\n#rr72-dev h5{margin:14px 0 8px;font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:#7d8696}\n#rr72-dev .g{display:flex;flex-wrap:wrap;gap:8px;align-items:center}\n#rr72-dev .b{padding:8px 14px;border-radius:8px;border:1px solid rgba(255,255,255,.1);background:#1c2027;color:#fff;font:600 12px Inter,system-ui,sans-serif;cursor:pointer}\n#rr72-dev .b:hover{background:#2a3140}#rr72-dev .b.acc{background:#2f80ed;border-color:#2f80ed}\n#rr72-dev .b.tile{width:calc(33.3% - 8px);margin:4px;padding:16px 8px;font-size:13px}\n#rr72-dev .in{width:110px;padding:8px 10px;border-radius:8px;border:1px solid rgba(255,255,255,.12);background:#0b0d10;color:#fff;font:500 13px Inter,system-ui,sans-serif}#rr72-dev .in.wide{width:100%}\n#rr72-dev .r{display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:8px;background:rgba(255,255,255,.03);margin-bottom:4px}\n#rr72-dev .r .t{flex:1}#rr72-dev .r small{display:block;color:#7d8696;font-size:11px;margin-top:2px}\n#rr72-dev .em{color:#7d8696;font-size:12px;margin:6px 0}\n\n/* ---------- v7.2 weapon wheel ---------- */\n#rr72-ww{position:fixed;left:50%;top:50%;width:0;height:0;z-index:9600;pointer-events:none;opacity:0;transition:opacity .15s}\n#rr72-ww.on{opacity:1}\n#rr72-ww .ring{position:absolute;left:-160px;top:-160px;width:320px;height:320px;border-radius:50%;background:radial-gradient(circle,rgba(10,12,16,.25) 34%,rgba(10,12,16,.78) 35%,rgba(10,12,16,.78) 64%,rgba(10,12,16,0) 65%)}\n#rr72-ww .s{position:absolute;left:-36px;top:-36px;width:72px;height:72px;border-radius:50%;display:flex;flex-direction:column;align-items:center;justify-content:center;background:rgba(30,34,42,.85);border:2px solid rgba(255,255,255,.1);color:#cfd6e2;font:600 9px Inter,system-ui,sans-serif;text-align:center}\n#rr72-ww .s i{font-style:normal;font-size:22px}#rr72-ww .s span{max-width:64px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}\n#rr72-ww .s.cu{border-color:rgba(242,153,74,.6)}#rr72-ww .s.on{background:#2f80ed;border-color:#fff;color:#fff;box-shadow:0 0 18px rgba(47,128,237,.8)}\n#rr72-ww .c{position:absolute;left:-70px;top:-34px;width:140px;text-align:center;color:#fff;font:700 14px Inter,system-ui,sans-serif}\n#rr72-ww .c small{display:block;color:#9aa4b2;font-size:11px;font-weight:500;margin-top:3px}#rr72-ww .c em{display:block;font-style:normal;color:#6f7a8a;font-size:10px;margin-top:6px}\n\n/* ---------- v7.2 dashboard + speedometer ---------- */\n#rr5-dash{display:none!important}\n#rr72-dash{position:fixed;right:22px;bottom:18px;width:230px;z-index:8000;color:#fff;font:600 12px Inter,system-ui,sans-serif;pointer-events:none;filter:drop-shadow(0 6px 18px rgba(0,0,0,.6))}\n#rr72-dash .g{width:230px;height:230px;display:block}\n#rr72-dash circle{fill:none;transform:rotate(140deg);transform-origin:100px 100px}\n#rr72-dash .tr{stroke:rgba(255,255,255,.1);stroke-width:9}#rr72-dash .sp{stroke-width:9;stroke-linecap:round;transition:stroke-dasharray .12s linear}\n#rr72-dash .tr2{stroke:rgba(255,255,255,.06);stroke-width:3}#rr72-dash .rp{stroke:#56ccf2;stroke-width:3;stroke-linecap:round;transition:stroke-dasharray .12s linear}#rr72-dash .rp.red{stroke:#ff5a5a}\n#rr72-dash .tk{stroke:rgba(255,255,255,.45);stroke-width:1.4}#rr72-dash .tl{fill:rgba(255,255,255,.55);font:600 7px Inter,system-ui,sans-serif;text-anchor:middle}\n#rr72-dash .mid{position:absolute;left:0;top:0;width:230px;height:230px;display:flex;flex-direction:column;align-items:center;justify-content:center}\n#rr72-dash .v{font:800 50px/1 Inter,system-ui,sans-serif;letter-spacing:-.02em;text-shadow:0 0 14px rgba(47,128,237,.6)}\n#rr72-dash .u{font-style:normal;color:#8fa0b5;font-size:11px;letter-spacing:.14em;margin-top:2px}\n#rr72-dash .gr{margin-top:8px;min-width:30px;padding:3px 8px;border-radius:7px;background:rgba(47,128,237,.25);border:1px solid rgba(47,128,237,.7);text-align:center;font-size:14px}\n#rr72-dash .lo{margin:-34px 10px 0;padding:10px 12px;border-radius:12px;background:rgba(10,12,16,.72);border:1px solid rgba(255,255,255,.07)}\n#rr72-dash .br{display:flex;align-items:center;gap:8px;margin-bottom:6px}#rr72-dash .br i{font-style:normal;width:16px;text-align:center}\n#rr72-dash .bar{flex:1;height:6px;border-radius:4px;background:rgba(255,255,255,.1);overflow:hidden}#rr72-dash .bar div{height:100%;background:#2f80ed;transition:width .3s}\n#rr72-dash .bar.warn div{background:#ff5a5a}#rr72-dash .br em{font-style:normal;width:34px;text-align:right;color:#aab4c2;font-size:11px}\n#rr72-dash .ics{display:flex;gap:5px;margin-top:4px}#rr72-dash .ic{flex:1;text-align:center;padding:3px 0;border-radius:5px;font-size:9px;letter-spacing:.06em;background:rgba(255,255,255,.05);color:rgba(255,255,255,.25)}\n#rr72-dash .ic.eng.on{color:#6fcf97;background:rgba(111,207,151,.15)}#rr72-dash .ic.low.on,#rr72-dash .ic.dmg.on{color:#ff6b6b;background:rgba(255,90,90,.18)}#rr72-dash .ic.rf.on{color:#f2c94c;background:rgba(242,201,76,.15)}\n#rr72-dash .nm{margin-top:6px;text-align:center;color:#8fa0b5;font-size:11px;min-height:13px}\n\n/* ---------- v7.2 inventory ---------- */\nhtml body #rr8-inv{width:min(1120px,97vw);max-height:none;height:auto;overflow:visible;padding:0!important;border-radius:0!important;background:none!important;border:0!important;box-shadow:none!important;display:grid;grid-template-columns:1fr 170px 1fr;gap:18px;align-items:start}\n#rr8-inv .side{background:rgba(12,14,18,.82);border:1px solid rgba(255,255,255,.07);border-radius:12px;padding:12px}\n#rr8-inv .tt{display:flex;justify-content:space-between;align-items:baseline;margin-bottom:6px}#rr8-inv .tt b{font-size:14px}#rr8-inv .tt span{color:#8b93a1;font-size:11px}\n#rr8-inv .wb{height:4px;border-radius:3px;background:rgba(255,255,255,.08);margin-bottom:10px;overflow:hidden}#rr8-inv .wb i{display:block;height:100%;background:#2f80ed}\n#rr8-inv .gr{display:grid;grid-template-columns:repeat(5,1fr);gap:6px;max-height:min(56vh,470px);overflow-y:auto;scrollbar-width:thin}\n#rr8-inv .sl,.sl.ghost{position:relative;aspect-ratio:1;min-height:76px;border-radius:8px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.06);display:flex;flex-direction:column;align-items:center;justify-content:center;cursor:grab;user-select:none;touch-action:none;color:#fff;font:600 10px Inter,system-ui,sans-serif}\n#rr8-inv .sl.em{cursor:default}#rr8-inv .sl:not(.em):hover{background:rgba(255,255,255,.09)}\n#rr8-inv .sl.on{border-color:#2f80ed;box-shadow:inset 0 0 0 1px #2f80ed;background:rgba(47,128,237,.16)}#rr8-inv .sl.il .nm{color:#ff8a8a}\n#rr8-inv .sl u,.sl.ghost u{position:absolute;left:5px;top:3px;text-decoration:none;color:#7d8696;font-size:10px}\n#rr8-inv .sl em,.sl.ghost em{position:absolute;right:5px;top:3px;font-style:normal;color:#cfd6e2;font-size:10px}\n#rr8-inv .sl .ic,.sl.ghost .ic{font-size:26px;line-height:1.1;width:auto}\n#rr8-inv .sl .nm,.sl.ghost .nm{max-width:92%;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;margin-top:4px;flex:none}\n#rr8-inv .sl small,.sl.ghost small{color:#8b93a1;font-size:9px}\n.sl.ghost{position:fixed;z-index:100100;width:84px;height:84px;pointer-events:none;opacity:.9;background:rgba(47,128,237,.35);border-color:#2f80ed}\n#rr8-inv .mid{display:flex;flex-direction:column;gap:8px;align-items:stretch;padding-top:40px;position:relative}\n#rr8-inv .mid .x{position:absolute;top:0;right:0;background:rgba(12,14,18,.82);border:1px solid rgba(255,255,255,.1);border-radius:8px;color:#fff;width:32px;height:32px;cursor:pointer}\n#rr8-inv .amt{padding:9px;border-radius:8px;border:1px solid rgba(255,255,255,.12);background:rgba(12,14,18,.9);color:#fff;text-align:center;font:700 14px Inter,system-ui,sans-serif}\n#rr8-inv .mid>small{color:#7d8696;font-size:10px;text-align:center;margin-top:-4px}\n#rr8-inv .ab{padding:11px 6px;border-radius:8px;border:1px solid rgba(255,255,255,.08);background:rgba(12,14,18,.88);color:#fff;font:800 12px Inter,system-ui,sans-serif;letter-spacing:.1em;cursor:pointer}\n#rr8-inv .ab:hover{background:#2f80ed}#rr8-inv .ab.drop:hover{background:#c0392b}#rr8-inv .ab.give{opacity:.55}#rr8-inv .ab.give small{display:block;font-size:9px;letter-spacing:0;font-weight:500;color:#9aa4b2}\n#rr8-inv .ab.mv{background:rgba(47,128,237,.25);border-color:rgba(47,128,237,.6)}\n#rr8-inv .info{padding:10px;border-radius:8px;background:rgba(12,14,18,.82);font-size:12px}#rr8-inv .info b{display:block}#rr8-inv .info span{color:#8b93a1;font-size:11px}#rr8-inv .info i{display:block;color:#ff8a8a;font-style:normal;font-size:11px;margin-top:3px}#rr8-inv .info.em{color:#7d8696}\n#rr8-inv .tk{width:100%;margin-bottom:8px;padding:8px;border-radius:8px;border:1px dashed rgba(47,128,237,.6);background:rgba(47,128,237,.1);color:#cfe0ff;font:600 12px Inter,system-ui,sans-serif;cursor:pointer}\n#rr8-inv .ft{grid-column:1/-1;text-align:center;color:#8b93a1;font-size:11px;text-shadow:0 1px 3px #000}\n\n/* ---------- v7.2 phone: iPhone 18 Pro Max style ---------- */\nhtml body #rrv-phone{width:calc(min(680px,88vh) / 2.16);height:min(680px,88vh);right:4vw;font-family:-apple-system,\"SF Pro Text\",\"Inter\",system-ui,sans-serif!important}\nhtml body #rrv-phone .frame{position:relative;border-radius:58px;padding:10px;background:linear-gradient(140deg,#9aa0a8 0%,#4a4f57 18%,#2a2d32 50%,#5b6068 82%,#a5abb3 100%)!important;box-shadow:0 30px 70px rgba(0,0,0,.75),inset 0 0 0 1.5px rgba(255,255,255,.45),inset 0 0 0 6px #121316!important}\nhtml body #rrv-phone .frame .sk{position:absolute;width:4px;border-radius:2px;background:linear-gradient(90deg,#3c4047,#8b9098)}\nhtml body #rrv-phone .frame .sk.a{left:-3px;top:17%;height:5%}html body #rrv-phone .frame .sk.b{left:-3px;top:25%;height:9%}html body #rrv-phone .frame .sk.c{left:-3px;top:36%;height:9%}html body #rrv-phone .frame .sk.d{right:-3px;top:28%;height:14%}html body #rrv-phone .frame .sk.e{right:-3px;top:55%;height:8%}\nhtml body #rrv-phone .scr{border-radius:48px;background:radial-gradient(120% 70% at 15% 5%,#5b2a86 0%,rgba(91,42,134,0) 60%),radial-gradient(110% 70% at 95% 95%,#e0606e 0%,rgba(224,96,110,0) 55%),linear-gradient(165deg,#0f1b3d,#1e3a5f 55%,#1b1f3a)}\nhtml body #rrv-phone:not(.hv) .scr{background:#000}\nhtml body #rrv-phone .di{position:absolute;top:11px;left:50%;transform:translateX(-50%);width:36%;height:31px;border-radius:20px;background:#000;z-index:6;box-shadow:0 0 0 1px rgba(255,255,255,.03)}\nhtml body #rrv-phone .di:after{content:\"\";position:absolute;right:12px;top:10px;width:11px;height:11px;border-radius:50%;background:radial-gradient(circle at 40% 40%,#2a3550,#05070c 70%)}\nhtml body #rrv-phone .sb{height:52px;padding:16px 28px 0;align-items:flex-start;font:600 15px -apple-system,\"SF Pro Text\",Inter,system-ui,sans-serif}\nhtml body #rrv-phone .sb .ri{display:flex;gap:6px;align-items:center}html body #rrv-phone .sb svg{display:block}\nhtml body #rrv-phone .ah{border-bottom:0;padding:2px 18px 10px;font:800 30px/1.1 -apple-system,\"SF Pro Display\",Inter,system-ui,sans-serif}\nhtml body #rrv-phone .ah .bk{display:block;font:500 16px -apple-system,Inter,system-ui,sans-serif;color:#0a84ff;cursor:pointer;margin-bottom:4px}\nhtml body #rrv-phone.hv .ah{display:none}\nhtml body #rrv-phone.hv .ct{display:flex;flex-direction:column}\nhtml body #rrv-phone .wg{margin:6px 18px 4px;padding:14px 16px;border-radius:24px;background:rgba(255,255,255,.16);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px)}\nhtml body #rrv-phone .wg b{display:block;font:300 44px/1 -apple-system,\"SF Pro Display\",Inter,system-ui,sans-serif}html body #rrv-phone .wg small{opacity:.8;font-size:12px}\nhtml body #rrv-phone .grid{grid-template-columns:repeat(4,1fr);gap:16px 2px;padding:14px 12px 8px}\nhtml body #rrv-phone .app{font-size:11px;text-shadow:0 1px 2px rgba(0,0,0,.5)}\nhtml body #rrv-phone .ic{width:56px;height:56px;border-radius:15px!important;font:400 28px/1 \"Apple Color Emoji\",\"Noto Color Emoji\",\"Segoe UI Emoji\",sans-serif;box-shadow:0 2px 6px rgba(0,0,0,.35)}\nhtml body #rrv-phone .app.sel .ic{box-shadow:0 0 0 3px rgba(255,255,255,.9)!important;transform:scale(1.06)}\nhtml body #rrv-phone .dock{margin:auto 12px 4px;padding:12px 8px;border-radius:32px;background:rgba(255,255,255,.18);backdrop-filter:blur(22px);-webkit-backdrop-filter:blur(22px);display:flex;justify-content:space-around}\nhtml body #rrv-phone .dock .app span{display:none}\nhtml body #rrv-phone .li{margin:0 14px;padding:12px 14px;background:#1c1c1e;border-bottom:.5px solid #38383a!important;font-size:15px}\nhtml body #rrv-phone .li:first-of-type{border-radius:12px 12px 0 0}html body #rrv-phone .li:last-of-type{border-radius:0 0 12px 12px;border-bottom:0!important}\nhtml body #rrv-phone .li.sel{background:#2c2c2e!important;color:#fff!important}\nhtml body #rrv-phone .li small{color:#8e8e93;opacity:1}\nhtml body #rrv-phone .big b{color:#30d158}\nhtml body #rrv-phone .home{height:30px}html body #rrv-phone .home i{width:42%;height:5px;border-radius:3px;background:#fff;opacity:.85}\n/* bank app */\nhtml body #rrv-phone .bank{padding:4px 14px 14px}\nhtml body #rrv-phone .bank .card{padding:18px;border-radius:20px;background:linear-gradient(135deg,#0a84ff,#5e5ce6 60%,#bf5af2);box-shadow:0 8px 24px rgba(10,132,255,.35);margin-bottom:12px}\nhtml body #rrv-phone .bank .card small{opacity:.85;font-size:12px}html body #rrv-phone .bank .card .bl{display:flex;justify-content:space-between;align-items:baseline;margin-top:10px}html body #rrv-phone .bank .card .bl b{font-size:24px}html body #rrv-phone .bank .card .bl span{opacity:.85;font-size:12px}\nhtml body #rrv-phone .bank input{width:100%;padding:12px;border-radius:12px;border:0;background:#1c1c1e;color:#fff;font:600 20px -apple-system,Inter,system-ui,sans-serif;text-align:center;outline:none}\nhtml body #rrv-phone .bank .ch{display:flex;gap:6px;margin:8px 0}html body #rrv-phone .bank .ch button{flex:1;padding:7px 0;border-radius:10px;border:0;background:#2c2c2e;color:#fff;font:600 12px -apple-system,Inter,system-ui,sans-serif;cursor:pointer}\nhtml body #rrv-phone .bank .ac{display:flex;gap:8px}html body #rrv-phone .bank .ac button{flex:1;padding:13px 0;border-radius:14px;border:0;font:700 15px -apple-system,Inter,system-ui,sans-serif;cursor:pointer;color:#fff}\nhtml body #rrv-phone .bank .ac .dp{background:#30d158}html body #rrv-phone .bank .ac .wd{background:#0a84ff}\nhtml body #rrv-phone .bank p{color:#8e8e93;font-size:12px;text-align:center;margin:10px 0 0}\n"); } catch (e) { log('v7.2 start', e); } try { V73.start(); } catch (e) { log('v7.3 start', e); } try { V74.start(); } catch (e) { log('v7.4 start', e); } try { Perf.start(); } catch (e) { log('perf', e); }
      window.addEventListener('keydown', keys, true);
      var last = performance.now(), acc = 0;
      setInterval(function () {
        var now = performance.now(), dt = Math.min(1, (now - last) / 1000); last = now;
        if (!ready()) return;
        var paused = top != null; try { var a = G(); if (a && a.state) { /* engine pause is handled by the engine itself */ } } catch (e) {}
        try { if (!paused) { Fuel.tick(dt); RP.tick(dt); Job.tick(); } Radio.tick(); tickHud(); } catch (e) { if ((acc++ % 50) === 0) log('v5 tick error: ' + e.message); }
      }, 100);
      setTimeout(function () { var sp = opt('ped', null); if (sp && sp !== 'cj' && ready()) ped(sp); }, 8000);
      window.RRV5 = DEV_BUILD ? { adjust: Adjust, mech: Mech, perf: Perf, dev: Dev, spawn: spawn, ped: ped, tp: tp, giveMillion: giveMillion, fuel: Fuel, rp: RP, job: Job, radio: Radio, glb: Glb, menu: Menu } : { fuel: Fuel, job: Job, radio: Radio };
    }
    // =====================================================================
    // v7.2: developer panel (/dev key), weapon wheel (Q / E), new dashboard + speedometer
    // =====================================================================
    var V72 = (function () {
      var Z = {};
      function h(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
      function L(cmd) { try { if (U._legacy) U._legacy(cmd); else toast('That window is not loaded.', 'DEV'); } catch (e) { toast('Could not open it: ' + e.message, 'DEV'); } }
      function W() { return window.__RR_WEAPONS || null; }

      // ---------------- developer panel ----------------
      var dp = null, tab = 'money', vq = '', acts = [];
      var TABS = [['money', 'Money', '$'], ['weapons', 'Weapons', '\u25ce'], ['tp', 'Teleport', '\u27a4'], ['worlds', 'Worlds & locations', '\u25c9'], ['fly', 'Fly & player', '\u2708'],
        ['veh', 'Vehicles', '\u25a3'], ['glb', 'Custom GLB', '\u2605'], ['world', 'Day / night', '\u263c'], ['dist', 'Distance & density', '\u25d0'], ['ui', 'Open any UI', '\u2630']];
      function A(fn) { acts.push(fn); return acts.length - 1; }
      function b(label, fn, cls) { return '<button class="b ' + (cls || '') + '" data-a="' + A(fn) + '">' + label + '</button>'; }
      function row(title, sub, btns) { return '<div class="r"><div class="t"><b>' + h(title) + '</b>' + (sub ? '<small>' + h(sub) + '</small>' : '') + '</div><div class="bs">' + btns + '</div></div>'; }
      function sec(t) { return '<h5>' + h(t) + '</h5>'; }
      function num(id, ph, val) { return '<input class="in" id="' + id + '" type="number" placeholder="' + ph + '"' + (val != null ? ' value="' + val + '"' : '') + '>'; }
      function val(id) { var x = dp && dp.querySelector('#' + id); return x ? x.value : ''; }
      function bankAdd(n) { try { var d = RP.data(); d.bank = Math.max(0, Math.round((d.bank || 0) + n)); save(); toast('Bank +' + money(n), 'DEV'); } catch (e) { toast('Bank is not ready.', 'DEV'); } }
      function cashAdd(n) { if (addMoney(n)) toast('Cash +' + money(n), 'DEV'); else toast('Money is not connected yet.', 'DEV'); }
      function weaponDefs() { var I = U.inv, out = []; if (!I || !I.defs) return out; Object.keys(I.defs).forEach(function (k) { var d = I.defs[k]; if (d && d.type === 'weapon' && !/^w\d+$/.test(k)) out.push(d); }); return out.sort(function (a, c) { return (a.variant ? 1 : 0) - (c.variant ? 1 : 0) || a.name.localeCompare(c.name); }); }
      function giveW(d) { var I = U.inv; if (!I) return toast('Inventory is not loaded.', 'DEV'); if (I.give(d.id, 1, d.ammo || 30, true)) toast(d.name + ' added to your inventory.', 'DEV'); }
      function jet(on) {
        var s = sim(); if (!s || !s.startJetPack) return toast('Fly mode is not available in this build.', 'DEV');
        if (on && veh()) return toast('Get out of the vehicle first.', 'DEV');
        try { if (s.abortJetPack) s.abortJetPack(); if (on) s.startJetPack(); toast(on ? 'Jetpack on. Space / Shift to go up and down.' : 'Jetpack removed.', 'DEV'); } catch (e) { toast('Fly failed: ' + e.message, 'DEV'); }
      }
      function setHour(hh) { var s = sim(); if (!s) return; s.timeMinutes = ((Math.round(hh * 60) % 1440) + 1440) % 1440; toast('Time set to ' + clockStr(s.timeMinutes), 'DEV'); if (dp && tab === 'world') render(); }
      function clockStr(m) { var H = Math.floor(m / 60) % 24, M = Math.floor(m % 60); return (H % 12 || 12) + ':' + (M < 10 ? '0' : '') + M + (H < 12 ? ' AM' : ' PM'); }
      function openThen(fn) { return function () { Z.devClose(); setTimeout(function () { try { fn(); } catch (e) { toast('Could not open it: ' + e.message, 'DEV'); } }, 80); }; }
      function body() {
        acts = []; var o = '';
        if (tab === 'money') {
          o += sec('Cash (you have ' + money(getMoney()) + ')');
          o += '<div class="g">' + [1000, 10000, 100000, 1000000].map(function (n) { return b('+' + money(n), function () { cashAdd(n); render(); }); }).join('') + '</div>';
          o += sec('Bank (' + money(RP.bank()) + ')');
          o += '<div class="g">' + [1000, 10000, 100000, 1000000].map(function (n) { return b('+' + money(n), function () { bankAdd(n); render(); }); }).join('') + '</div>';
          o += sec('Exact amount') + '<div class="g">' + num('dvm', 'Amount') + b('Add cash', function () { var n = Math.floor(+val('dvm')); if (n) { cashAdd(n); render(); } }) + b('Add to bank', function () { var n = Math.floor(+val('dvm')); if (n) { bankAdd(n); render(); } }) + '</div>';
        }
        else if (tab === 'weapons') {
          var ws = weaponDefs();
          o += sec('Weapons go into your inventory (Q / E to switch)') + '<div class="g">' + b('Give every weapon', function () { ws.forEach(function (d) { U.inv.give(d.id, 1, d.ammo || 30, true); }); toast('All ' + ws.length + ' weapons added.', 'DEV'); }, 'acc') + '</div>';
          ws.forEach(function (d) { o += row(d.name, (d.variant ? 'Custom add-on · ' : 'San Andreas · ') + 'id ' + d.id + (d.illegal ? ' · illegal' : ''), b('Give', function () { giveW(d); })); });
          if (!ws.length) o += '<p class="em">No weapon list loaded yet.</p>';
        }
        else if (tab === 'tp') {
          var me = pos();
          o += sec('Where you are') + '<p class="em">' + (me ? 'x ' + me.x.toFixed(1) + '  y ' + me.y.toFixed(1) + '  z ' + me.z.toFixed(1) : 'Not in the world yet') + '</p>';
          o += '<div class="g">' + b('Up 50 m', function () { var p = pos(); if (p) tp(p.x, p.y, p.z + 50); }) + b('Forward 50 m', function () { var p = pos(); if (!p) return; var a = 0; try { a = sim().player.heading || 0; } catch (e) {} tp(p.x - Math.sin(a) * 50, p.y + Math.cos(a) * 50, p.z + 2); }) + '</div>';
          o += sec('Coordinates') + '<div class="g">' + num('dvx', 'x') + num('dvy', 'y') + num('dvz', 'z') + b('Go', function () { var x = +val('dvx'), y = +val('dvy'), z = val('dvz') === '' ? 30 : +val('dvz'); if (isFinite(x) && isFinite(y)) { Z.devClose(); tp(x, y, z); } }, 'acc') + '</div>';
          o += sec('Places');
          PLACES.forEach(function (p) { o += row(p[0], p[1], b('Go', function () { Z.devClose(); tp(p[2], p[3], p[4]); })); });
        }
        else if (tab === 'worlds') {
          var NY = window.RRNYC, spf = NY && NY.spawnPref ? NY.spawnPref() : null, ck = function (on) { return on ? '\u2713 ' : ''; };
          o += sec('Start a new session in') + '<div class="g">' +
            b(ck(spf && spf.world === 'san-andreas') + 'GTA San Andreas', function () { if (!NY || !NY.setSpawn) return toast('New York is not loaded on this site.', 'DEV'); NY.setSpawn('san-andreas'); toast('New sessions start in San Andreas.', 'DEV'); render(); }) +
            b(ck(spf && spf.world === 'new-york') + 'New York' + (spf && spf.place ? ' (' + h(spf.place.name) + ')' : ''), function () { if (!NY || !NY.setSpawn) return toast('New York is not loaded on this site.', 'DEV'); NY.setSpawn('new-york'); toast('New sessions start in New York.', 'DEV'); render(); }, 'acc') + '</div>';
          o += '<p class="em">Used the next time the game starts on this device. A saved game that is already in New York stays where it is.</p>';
          o += sec('GTA San Andreas');
          PLACES.forEach(function (p) { o += row(p[0], p[1], b('Go', function () { Z.devClose(); tp(p[2], p[3], p[4]); })); });
          if (NY && NY.gotoBridge) o += row('Bridge to New York', 'San Andreas end of the bridge', b('Go', function () { Z.devClose(); NY.gotoBridge(); }));
          o += sec('New York City');
          if (!NY || !NY.goto) { o += '<p class="em">New York is not on this site: its files (realism/worlds/new-york) did not load. Deploy v8.1 again and hard refresh (Ctrl+Shift+R).</p>'; }
          else {
            o += '<p class="em">' + h(NY.statusText ? NY.statusText() : '') + '</p>';
            if (NY.LAYER) {
              var LY = NY.LAYER, rd = LY.ready();
              o += row('New York city', h(LY.status()), rd ? '' : b(LY.state === 'unsupported' ? 'Needs WebGPU' : 'Load now', function () { if (LY.state === 'unsupported') return toast(NY.notReady(), 'DEV'); LY.request(); toast('Loading New York. Teleports unlock when it is ready.', 'DEV'); render(); }, 'acc'));
              if (!rd) o += '<p class="em">Teleports into New York unlock once the city has loaded (WebGPU). Reopen this tab to see progress.</p>';
            }
            NY.spots().forEach(function (sp) { o += row(sp.name, sp.area, b('Go', function () { var w = NY.notReady && NY.notReady(); if (w) return toast(w, 'DEV'); Z.devClose(); NY.goto(sp); }, 'acc') + b(spf && spf.world === 'new-york' && spf.spot === sp.id ? '\u2713 Start' : 'Start here', function () { NY.setSpawn('new-york', sp.id); toast('New sessions start at ' + sp.name + '.', 'DEV'); render(); })); });
            if (NY.loaded && NY.NAV && NY.NAV.places) {
              o += sec('New York landmarks');
              NY.NAV.places().forEach(function (pl) { o += row(pl.name, 'New York', b('Go', function () { var w = NY.notReady && NY.notReady(); if (w) return toast(w, 'DEV'); Z.devClose(); NY.goto({ name: pl.name, x: pl.x, z: pl.z }); })); });
            } else o += '<p class="em">Landmarks show here once New York has loaded (after your first trip there).</p>';
          }
        }
        else if (tab === 'fly') {
          o += sec('Fly') + '<div class="g">' + b('Jetpack on (fly)', function () { jet(true); }, 'acc') + b('Jetpack off', function () { jet(false); }) + '</div>';
          o += '<p class="em">Uses the game\'s own jetpack: Space goes up, Shift goes down, WASD steers.</p>';
          o += sec('Player') + '<div class="g">' + b('Full health', function () { var p = player(); if (p) { p.health = 100; toast('Health full.', 'DEV'); } }) + b('Full armour', function () { var p = player(); if (p) { p.armour = 100; toast('Armour full.', 'DEV'); } }) +
            b('Fill hunger + thirst', function () { try { var r = RP.data(); r.needs.hunger = 100; r.needs.thirst = 100; save(); toast('Needs filled.', 'DEV'); } catch (e) {} }) + b('Fix my vehicle', function () { var v = veh(); if (!v) return toast('Get in a vehicle first.', 'DEV'); try { if (v.health != null) v.health = 1000; if (v.car && v.car.health != null) v.car.health = 1000; toast('Vehicle fixed.', 'DEV'); } catch (e) {} }) + '</div>';
        }
        else if (tab === 'dist') {
          var DS = window.__RR_DIST;
          if (!DS) o += '<p class="em">Distance settings are not loaded on this site (New York files missing). Deploy again and hard refresh (Ctrl+Shift+R).</p>';
          else {
            var sl = function (key, label, min, max, step, unit, sub) {
              var v = DS[key], fmt = unit === 'm' ? v + ' m' : 'x' + (+v).toFixed(2);
              return '<div class="r"><div class="t"><b>' + h(label) + ' <span id="dsv-' + key + '">' + fmt + '</span></b><small>' + h(sub) + '</small></div><div class="bs" style="flex:1;min-width:180px"><input type="range" style="width:100%" min="' + min + '" max="' + max + '" step="' + step + '" value="' + v + '" oninput="window.__RR_DIST.set(\'' + key + '\',this.value);var e=document.getElementById(\'dsv-' + key + '\');if(e)e.textContent=' + (unit === 'm' ? 'window.__RR_DIST.' + key + '+\' m\'' : '\'x\'+(+window.__RR_DIST.' + key + ').toFixed(2)') + ';"></div></div>';
            };
            o += sec('View');
            o += '<div class="g">' + b((DS.cullAuto !== false ? '\u2713 ' : '') + 'Auto cull circle (city / open areas)', function () { DS.set('cull', 'auto'); render(); }, DS.cullAuto !== false ? 'acc' : '') + b((DS.cullAuto === false ? '\u2713 ' : '') + 'Fixed cull circle', function () { DS.set('cull', DS.cullMan || DS.cull); render(); }, DS.cullAuto === false ? 'acc' : '') + '</div>';
            if (DS.cullAuto !== false) {
              o += sl('cullCity', 'Cull circle in the city', 100, 400, 5, 'm', 'Dense streets. Everything past it is unloaded; the fog ends at it. Default 185 m.');
              o += sl('cullOpen', 'Cull circle in big / open areas', 100, 400, 5, 'm', 'Parks, waterfront, the neighbourhoods on the sides, San Andreas, the highway. Default 200 m.');
            } else o += sl('cull', 'Cull distance (fog end)', 100, 400, 5, 'm', 'Nothing is drawn or kept loaded past this. The fog ends at it.');
            o += sl('objects', 'Object render distance', 50, 400, 10, 'm', 'Buildings, props and trees nearer than this. Lower = more FPS.');
            o += '<div class="g">' + b((DS.fog ? '\u2713 ' : '') + 'Distance fog on', function () { DS.set('fog', true); render(); }, DS.fog ? 'acc' : '') + b((!DS.fog ? '\u2713 ' : '') + 'Fog off (hard cut)', function () { DS.set('fog', false); render(); }, !DS.fog ? 'acc' : '') + '</div>';
            o += sec('Density');
            o += sl('peds', 'NPC density (people)', 0, 2, 0.05, 'x', 'New York pedestrians. 0 = none, 1 = normal, 2 = double.');
            o += sl('cars', 'Vehicle NPC density (traffic)', 0, 2, 0.05, 'x', 'Driving and parked cars. 0 = none, 1 = normal, 2 = double.');
            o += '<div class="g">' + b((DS.drivers ? '\u2713 ' : '') + 'Drivers in moving cars', function () { DS.set('drivers', !DS.drivers); render(); }, DS.drivers ? 'acc' : '') + '</div>';
            o += '<div class="g">' + b((DS.auto !== false ? '\u2713 ' : '') + 'Auto performance (fewer people and cars when the frame rate drops)', function () { DS.set('auto', DS.auto === false); render(); }, DS.auto !== false ? 'acc' : '') + '</div>';
            o += '<p class="em">Saved on this device. Same as /dist in chat.</p>';
          }
        }
        else if (tab === 'veh') {
          o += sec('San Andreas vehicles') + '<div class="g"><input class="in wide" id="dvq" placeholder="Search (name or id)" value="' + h(vq) + '"></div>';
          var q = vq.toLowerCase(), list = VEH_ALL.filter(function (v) { return !q || v[1].toLowerCase().indexOf(q) >= 0 || String(v[0]) === q || v[2] === q; }).slice(0, 80);
          list.forEach(function (v) { o += row(v[1], v[2] + ' · ' + v[0], b('Spawn', function () { Z.devClose(); spawn(v[0]); })); });
          if (!list.length) o += '<p class="em">No match.</p>';
        }
        else if (tab === 'glb') {
          var gl = (Glb.list || []).filter(function (d) { return d.spawnable !== false; });
          o += sec('Custom .glb vehicles (hard-coded in custom/vehicles.json)');
          gl.forEach(function (d) { o += row(d.name, (d.category || 'custom') + (d.file ? ' · ' + d.file : ''), b('Spawn & drive', function () { Z.devClose(); Glb.spawn(d); }, 'acc')); });
          if (!gl.length) o += '<p class="em">No custom vehicles yet. Put the .glb in the custom/ folder of the game repo and add it to custom/vehicles.json, then reinstall. It shows up here.</p>';
          o += '<p class="em">If you are already in a car, Spawn puts the custom body on that car instead.</p>';
        }
        else if (tab === 'world') {
          var s = sim(), m = s ? s.timeMinutes || 0 : 0;
          o += sec('Game time: ' + clockStr(m)) + '<div class="g">' + b('Morning (7 AM)', function () { setHour(7); }) + b('Noon', function () { setHour(12); }) + b('Sunset (7 PM)', function () { setHour(19); }) + b('Midnight', function () { setHour(0); }) + '</div>';
          o += sec('Pick an hour') + '<div class="g"><input class="in wide" id="dvh" type="range" min="0" max="23.5" step="0.5" value="' + (m / 60).toFixed(1) + '"></div>';
        }
        else if (tab === 'ui') {
          o += sec('Works from anywhere');
          [['Inventory', function () { U.inv && U.inv.open(); }], ['Phone', function () { Phone.open(); }], ['Map', function () { Pause.open('map'); }], ['Pause menu', function () { Pause.open(); }],
            ['Dealership', function () { L('dealer'); }], ['Mod shop (in a car)', function () { L('shop'); }], ['Gun store', function () { L('gunstore'); }], ['Street gun dealer', function () { L('gunstore street'); }],
            ['Police CAD / MDT', function () { L('cad'); }], ['Gang menu', function () { L('gang'); }], ['Gang admin', function () { L('gang admin'); }], ['Mechanic', function () { Mech.open(); }],
            ['Dev spawner (F2)', function () { Menu.open(); }], ['Vehicle adjust (F4)', function () { Adjust.open(); }]
          ].forEach(function (x) { o += b(x[0], openThen(x[1]), 'tile'); });
        }
        return o;
      }
      function render() {
        if (!dp) return;
        var nav = TABS.map(function (t) { return '<button class="tb' + (t[0] === tab ? ' on' : '') + '" data-t="' + t[0] + '"><i>' + t[2] + '</i>' + t[1] + '</button>'; }).join('');
        dp.innerHTML = '<div class="hd"><b>DEVELOPER</b><span>Only you can see this. Locks again when the game closes.</span><button class="x" title="Close">\u2715</button></div><div class="bd"><nav>' + nav +
          '<button class="tb lock" data-lock="1"><i>\u26bf</i>Lock dev tools</button></nav><div class="pn">' + body() + '</div></div>';
        dp.querySelector('.x').onclick = Z.devClose;
        dp.querySelectorAll('[data-t]').forEach(function (x) { x.onclick = function () { tab = x.dataset.t; render(); }; });
        dp.querySelector('[data-lock]').onclick = function () { DEV_UNLOCKED = false; Z.devClose(); toast('Dev tools locked.', 'DEV'); };
        dp.querySelectorAll('[data-a]').forEach(function (x) { x.onclick = function () { var f = acts[+x.dataset.a]; if (f) f(); }; });
        var sq = dp.querySelector('#dvq'); if (sq) { sq.oninput = function () { vq = sq.value; var pos0 = sq.selectionStart; render(); var n = dp.querySelector('#dvq'); n.focus(); try { n.setSelectionRange(pos0, pos0); } catch (e) {} }; }
        var hr = dp.querySelector('#dvh'); if (hr) hr.onchange = function () { setHour(+hr.value); };
      }
      Z.devOpen = function () {
        if (!DEV_UNLOCKED) return;
        if (dp) return render();
        if (top && top !== 'dev') { try { if (top === 'phone') Phone.close(); } catch (e) {} }
        dp = el('div'); dp.id = 'rr72-dev'; document.body.appendChild(dp); top = 'dev'; releasePointer();
        ['keydown', 'keyup', 'keypress'].forEach(function (t) { dp.addEventListener(t, function (e) { if (e.key === 'Escape' && t === 'keydown') { Z.devClose(); } e.stopPropagation(); }); });
        dp.addEventListener('wheel', function (e) { e.stopPropagation(); }, { passive: true });
        render();
      };
      Z.devTab = function (t) { tab = t; render(); return dp ? dp.innerHTML : ''; };
      Z.devClose = function () { if (!dp) return; dp.remove(); dp = null; if (top === 'dev') top = null; setTimeout(capturePointer, 60); };
      window.addEventListener('keydown', function (e) { if (dp && e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); Z.devClose(); } }, true);

      // ---------------- weapon wheel: Q previous, E next ----------------
      var ww = null, wwT = 0, wIdx = 0;
      function weaponList() {
        var I = U.inv, out = [{ label: 'Fists', icon: '\u270a', fists: true, gta: 0 }], seen = {}; if (!I) return out;
        I.player().forEach(function (e) {
          var d = I.def(e.id); if (!d || d.type !== 'weapon') return;
          var k = e.id + ':' + (e.gtaHeld || d.gta); if (seen[k]) return; seen[k] = 1;
          out.push({ label: d.name, icon: d.icon || '\u2022', e: e, gta: e.gtaHeld || d.gta, custom: !!d.variant, ammo: e.ammo });
        });
        return out;
      }
      function curIndex(list) {
        var w = W(), sel = w && w.inv ? w.inv.selected || 0 : 0;
        if (list[wIdx] && list[wIdx].gta === sel) return wIdx;
        for (var i = 0; i < list.length; i++) if (list[i].gta === sel) return i;
        return 0;
      }
      function equip(it) {
        var w = W();
        if (it.fists) { try { if (w) w.select(0); } catch (e) {} return; }
        try { U.inv.use(it.e); } catch (e) {}
        try { if (w && w.inv && w.inv.selected !== it.gta && w.inv.owned && w.inv.owned.has && w.inv.owned.has(it.gta) && !it.custom) w.select(it.gta); } catch (e) {}
      }
      function showWheel(list, i) {
        if (!ww) { ww = el('div'); ww.id = 'rr72-ww'; document.body.appendChild(ww); }
        var n = list.length, R = 118, out = '';
        list.forEach(function (it, k) {
          var a = (k / n) * Math.PI * 2 - Math.PI / 2, x = Math.cos(a) * R, y = Math.sin(a) * R;
          out += '<div class="s' + (k === i ? ' on' : '') + (it.custom ? ' cu' : '') + '" style="transform:translate(' + x.toFixed(0) + 'px,' + y.toFixed(0) + 'px)"><i>' + h(it.icon) + '</i><span>' + h(it.label) + '</span></div>';
        });
        var c = list[i] || list[0];
        ww.innerHTML = '<div class="ring"></div>' + out + '<div class="c"><b>' + h(c.label) + '</b><small>' + (c.fists ? 'Unarmed' : (c.custom ? 'Custom add-on' : '') + (c.ammo > 1 ? (c.custom ? ' · ' : '') + c.ammo + ' rds' : '')) + '</small><em>Q \u2190  \u2192 E</em></div>';
        ww.classList.add('on'); clearTimeout(wwT); wwT = setTimeout(function () { ww.classList.remove('on'); }, 1500);
      }
      Z.cycle = function (dir) {
        var list = weaponList(); if (list.length < 2) { toast('You have no weapons. Buy one at a gun store.', 'Weapons'); return false; }
        var i = (curIndex(list) + dir + list.length) % list.length; wIdx = i; equip(list[i]); if (window.__RR_WICON) window.__RR_WICON(list[i]); else showWheel(list, i); return true;
      };
      Z.weaponList = weaponList;

      // ---------------- dashboard + speedometer ----------------
      var db = null, refs = {}, lastUnit = '', C1 = 2 * Math.PI * 80, C2 = 2 * Math.PI * 92, SW = 0.72; // 260 degree sweep
      function buildDash(unit) {
        db = el('div'); db.id = 'rr72-dash';
        var max = unit === 'KM/H' ? 260 : 160, step = unit === 'KM/H' ? 20 : 20, ticks = '', a0 = 140;
        for (var v = 0; v <= max; v += step) {
          var a = (a0 + (v / max) * 260) * Math.PI / 180, x1 = 100 + Math.cos(a) * 70, y1 = 100 + Math.sin(a) * 70, x2 = 100 + Math.cos(a) * 62, y2 = 100 + Math.sin(a) * 62, tx = 100 + Math.cos(a) * 52, ty = 100 + Math.sin(a) * 52;
          ticks += '<line x1="' + x1.toFixed(1) + '" y1="' + y1.toFixed(1) + '" x2="' + x2.toFixed(1) + '" y2="' + y2.toFixed(1) + '" class="tk"/><text x="' + tx.toFixed(1) + '" y="' + (ty + 3).toFixed(1) + '" class="tl">' + v + '</text>';
        }
        db.innerHTML = '<svg viewBox="0 0 200 200" class="g"><defs><linearGradient id="rr72g" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#2f80ed"/><stop offset=".7" stop-color="#56ccf2"/><stop offset="1" stop-color="#ff5a5a"/></linearGradient></defs>' +
          '<circle cx="100" cy="100" r="80" class="tr" stroke-dasharray="' + (C1 * SW).toFixed(1) + ' ' + C1.toFixed(1) + '"/>' +
          '<circle cx="100" cy="100" r="80" class="sp" stroke="url(#rr72g)" stroke-dasharray="0 ' + C1.toFixed(1) + '"/>' +
          '<circle cx="100" cy="100" r="92" class="tr2" stroke-dasharray="' + (C2 * SW).toFixed(1) + ' ' + C2.toFixed(1) + '"/>' +
          '<circle cx="100" cy="100" r="92" class="rp" stroke-dasharray="0 ' + C2.toFixed(1) + '"/>' + ticks + '</svg>' +
          '<div class="mid"><b class="v">0</b><i class="u">' + unit + '</i><span class="gr">N</span></div>' +
          '<div class="lo"><div class="br"><i>\u26fd</i><div class="bar f"><div></div></div><em class="fp">100%</em></div><div class="br"><i>\ud83d\udd27</i><div class="bar e"><div></div></div><em class="ep">100%</em></div>' +
          '<div class="ics"><span class="ic eng" title="Engine">ENG</span><span class="ic low" title="Low fuel">FUEL</span><span class="ic dmg" title="Damage">DMG</span><span class="ic rf" title="Refuelling">PUMP</span></div><div class="nm"></div></div>';
        document.body.appendChild(db);
        ['v', 'u', 'gr', 'fp', 'ep', 'nm'].forEach(function (k) { refs[k] = db.querySelector('.' + k); });
        refs.sp = db.querySelector('.sp'); refs.rp = db.querySelector('.rp'); refs.f = db.querySelector('.bar.f div'); refs.e = db.querySelector('.bar.e div');
        refs.eng = db.querySelector('.ic.eng'); refs.low = db.querySelector('.ic.low'); refs.dmg = db.querySelector('.ic.dmg'); refs.rf = db.querySelector('.ic.rf');
        refs.max = max; lastUnit = unit;
      }
      Z.dash = function (d) {
        if (!d) { if (db) db.style.display = 'none'; return; }
        if (!db || lastUnit !== d.unit) { if (db) db.remove(); buildDash(d.unit); }
        db.style.display = '';
        var fr = Math.max(0, Math.min(1, d.spd / refs.max));
        refs.sp.setAttribute('stroke-dasharray', (C1 * SW * fr).toFixed(1) + ' ' + C1.toFixed(1));
        refs.rp.setAttribute('stroke-dasharray', (C2 * SW * Math.max(0, Math.min(1, d.rpm))).toFixed(1) + ' ' + C2.toFixed(1));
        refs.rp.classList.toggle('red', d.rpm > 0.85);
        refs.v.textContent = Math.round(d.spd); refs.gr.textContent = d.gear;
        refs.f.style.width = Math.round(d.fuel * 100) + '%'; refs.fp.textContent = Math.round(d.fuel * 100) + '%';
        refs.e.style.width = Math.round(d.eng * 100) + '%'; refs.ep.textContent = Math.round(d.eng * 100) + '%';
        refs.f.parentNode.classList.toggle('warn', d.fuel < 0.15); refs.e.parentNode.classList.toggle('warn', d.eng < 0.4);
        refs.eng.classList.toggle('on', d.engOn); refs.low.classList.toggle('on', d.fuel < 0.12); refs.dmg.classList.toggle('on', d.eng < 0.4); refs.rf.classList.toggle('on', !!d.filling);
        refs.nm.textContent = d.name || '';
      };

      Z.start = function () {
        U.rp = RP;
        U.devPanel = { open: Z.devOpen, close: Z.devClose, tab: Z.devTab };
        U.weapons = { cycle: Z.cycle, list: weaponList, equip: equip };
        window.addEventListener('keydown', function (e) {
          if (window.__RR_V73KEYS || (e.code !== 'KeyQ' && e.code !== 'KeyE') || e.repeat || e.ctrlKey || e.altKey || e.metaKey || typing(e) || top != null) return;
          if (!ready() || !started() || veh()) return;
          if (Z.cycle(e.code === 'KeyE' ? 1 : -1)) { e.preventDefault(); e.stopImmediatePropagation(); }
        }, true);
      };
      return Z;
    })();
    // ======================================================================
    // v7.3: simpler controls (Tab tap = inventory, Tab hold = weapon wheel, mouse wheel = weapons,
    // Q = holster), small weapon icon instead of the wheel, Controls page in the pause menu,
    // non-blocking terrain (safety ground), smoother mouse look, memory clean-up, jail fix,
    // street economy (turf raids, reputation, supplier stock, evidence)
    // ======================================================================
    var V73 = (function () {
      var Z = {};
      function h(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
      function W() { return window.__RR_WEAPONS || null; }
      function busy() { return top != null || !!U._ui; }
      function now() { return Date.now(); }
      window.__RR_V73KEYS = true;

      // ---------------- the one keybind list (pause menu Controls tab, /keys) ----------------
      var KEYS = [
        ['On foot', [
          ['W A S D', 'Move'], ['Mouse', 'Look around'], ['Shift', 'Sprint'], ['Space', 'Jump'], ['C', 'Crouch'],
          ['Left click', 'Shoot / punch'], ['Right click or Alt (hold)', 'Aim: the camera moves over your shoulder with a dot. Shift while aiming runs'],
          ['Mouse wheel', 'Next / previous weapon (small icon, bottom right)'], ['Q', 'Put weapon away / take it back out'],
          ['Tab (tap) or I', 'Inventory (in a vehicle: your items left, glovebox right). Tab in the chat opens it too'], ['Tab (hold)', 'Weapon wheel: move the mouse or scroll to pick, let go to equip'],
          ['E', 'Interact: people, shops, doors, jobs'], ['F', 'Get in / out of a vehicle'], ['R', 'Action (answer phone, mission action)'],
          ['V', 'Camera view (close, medium, far, first person)'], ['L', 'Flashlight / weapon light'], ['Y / N', 'Yes / No in conversations']
        ]],
        ['In a vehicle', [
          ['W / S', 'Accelerate / brake and reverse'], ['A / D', 'Steer'], ['Space', 'Handbrake'], ['F', 'Get out'],
          ['Left click', 'Drive-by / vehicle weapon / nitro'], ['H', 'Horn'], ['Q / E', 'Look left / right'], ['Middle mouse', 'Look behind'],
          ['V', 'Camera view'], ['N', 'Next radio station'], ['G', 'Pull a car over (police, on duty)']
        ]],
        ['Menus and apps', [
          ['Esc', 'Pause menu (Controls tab shows this list) / close the open window'], ['T or /', 'Chat (type /help)'], ['P', 'Phone'],
          ['Hold Alt', 'Aim with a gun out (character wheel when unarmed)'], ['F6', 'Police terminal (on duty)'], ['F9', 'Coordinates on / off']
        ]]
      ];
      Z.keys = KEYS;
      window.__RR_KEYS = function () { var out = []; KEYS.forEach(function (g) { g[1].forEach(function (k) { out.push({ group: g[0], key: k[0], what: k[1] }); }); }); return out; };

      // ---------------- small weapon icon (replaces the wheel on quick switches) ----------------
      var wi = null, wiT = 0, lastSel = null, lastGun = 0;
      function icon(it) {
        if (!it) return;
        if (!wi) { wi = el('div'); wi.id = 'rr73-wi'; document.body.appendChild(wi); }
        wi.innerHTML = '<i>' + h(it.icon || '\u2022') + '</i><span><b>' + h(it.label || 'Fists') + '</b>' + (it.fists ? '' : (it.ammo > 1 ? '<small>' + it.ammo + ' rds</small>' : '')) + '</span>';
        wi.classList.add('on'); clearTimeout(wiT); wiT = setTimeout(function () { if (wi) wi.classList.remove('on'); }, 1300);
      }
      window.__RR_WICON = icon;
      function list() { try { return U.weapons && U.weapons.list ? U.weapons.list() : [{ label: 'Fists', icon: '\u270a', fists: true, gta: 0 }]; } catch (e) { return [{ label: 'Fists', icon: '\u270a', fists: true, gta: 0 }]; } }
      function selNow() { var w = W(); return w && w.inv ? +w.inv.selected || 0 : 0; }
      function itemFor(sel) { var L = list(); for (var i = 0; i < L.length; i++) if (L[i].gta === sel) return L[i]; return sel ? { label: 'Weapon', icon: '\u2022', gta: sel } : L[0]; }
      function watchSel() { var s = selNow(); if (lastSel !== null && s !== lastSel && top == null) icon(itemFor(s)); if (s) lastGun = s; lastSel = s; }
      function cycle(d) { if (U.weapons && U.weapons.cycle) return U.weapons.cycle(d); return false; }
      function holster() {
        var w = W(); if (!w) return;
        var s = selNow();
        if (s) { lastGun = s; try { w.select(0); } catch (e) {} icon(itemFor(0)); }
        else if (lastGun) { var it = itemFor(lastGun); try { if (U.weapons.equip && it.e) U.weapons.equip(it); else w.select(lastGun); } catch (e) {} icon(it); }
        else toast('No weapon to take out.', 'Weapons');
      }

      // ---------------- Tab: tap = inventory, hold = weapon wheel ----------------
      var tabDown = 0, tabTimer = 0, wheelOn = false, wl = [], wsel = 0, mx = 0, my = 0, ww = null;
      function drawWheel() {
        if (!ww) { ww = el('div'); ww.id = 'rr73-ww'; document.body.appendChild(ww); }
        var n = wl.length, R = 130, out = '';
        wl.forEach(function (it, k) {
          var a = (k / n) * Math.PI * 2 - Math.PI / 2, x = Math.cos(a) * R, y = Math.sin(a) * R;
          out += '<div class="s' + (k === wsel ? ' on' : '') + '" style="transform:translate(' + x.toFixed(0) + 'px,' + y.toFixed(0) + 'px)"><i>' + h(it.icon) + '</i><span>' + h(it.label) + '</span></div>';
        });
        var c = wl[wsel] || wl[0];
        ww.innerHTML = '<div class="ring"></div>' + out + '<div class="c"><b>' + h(c.label) + '</b><small>' + (c.fists ? 'Unarmed' : (c.ammo > 1 ? c.ammo + ' rds' : '')) + '</small><em>Move the mouse or scroll, let go of Tab</em></div>';
        ww.classList.add('on');
      }
      function openWheel() {
        wl = list(); if (wl.length < 2) { toast('You have no weapons. Buy one at a gun store.', 'Weapons'); return; }
        var s = selNow(); wsel = 0; for (var i = 0; i < wl.length; i++) if (wl[i].gta === s) wsel = i;
        mx = my = 0; wheelOn = true; top = 'wheel73'; drawWheel();
      }
      function closeWheel(equipIt) {
        if (!wheelOn) return; wheelOn = false; if (top === 'wheel73') top = null;
        if (ww) ww.classList.remove('on');
        var it = wl[wsel]; if (!equipIt || !it) return;
        try { if (it.fists) { var w = W(); if (w) w.select(0); } else if (U.weapons.equip) U.weapons.equip(it); } catch (e) {}
        icon(it);
      }
      Z.wheel = { open: openWheel, close: closeWheel, on: function () { return wheelOn; } };
      window.addEventListener('keydown', function (e) {
        if (e.code !== 'Tab') return;
        if (typing(e)) return;
        if (busy() && !wheelOn) return; // an open window handles Tab itself (inventory closes on Tab)
        if (!ready() || !started()) return;
        e.preventDefault(); e.stopImmediatePropagation();
        if (e.repeat || tabDown) return;
        tabDown = performance.now();
        clearTimeout(tabTimer);
        tabTimer = setTimeout(function () { if (tabDown && !veh()) openWheel(); }, 230);
      }, true);
      window.addEventListener('keyup', function (e) {
        if (e.code !== 'Tab' || !tabDown) return;
        e.preventDefault(); e.stopImmediatePropagation();
        var held = performance.now() - tabDown; tabDown = 0; clearTimeout(tabTimer);
        if (wheelOn) { closeWheel(true); return; }
        if (held < 230 && !busy()) { try { if (U.inv && U.inv.open) U.inv.open(); } catch (er) {} }
      }, true);
      window.addEventListener('blur', function () { tabDown = 0; clearTimeout(tabTimer); closeWheel(false); });
      // while the wheel is open the mouse picks a slot and the camera stays still
      window.addEventListener('mousemove', function (e) {
        if (!wheelOn) return;
        e.stopImmediatePropagation(); e.stopPropagation();
        mx += e.movementX || 0; my += e.movementY || 0; var d = Math.hypot(mx, my);
        if (d > 40) {
          if (d > 160) { mx *= 160 / d; my *= 160 / d; }
          var a = Math.atan2(my, mx) + Math.PI / 2; if (a < 0) a += Math.PI * 2;
          var k = Math.round(a / (Math.PI * 2) * wl.length) % wl.length; if (k !== wsel) { wsel = k; drawWheel(); }
        }
      }, true);
      window.addEventListener('mousedown', function (e) { if (wheelOn) { e.stopImmediatePropagation(); e.stopPropagation(); e.preventDefault(); } }, true);

      // ---------------- mouse wheel switches weapons, Q holsters; E is only for interacting ----------------
      window.addEventListener('wheel', function (e) {
        if (!ready() || !started() || !e.deltaY) return;
        if (wheelOn) { e.preventDefault(); e.stopImmediatePropagation(); e.stopPropagation(); wsel = (wsel + (e.deltaY > 0 ? 1 : -1) + wl.length) % wl.length; drawWheel(); return; }
        if (busy() || veh()) return;
        var cv = e.target; if (!cv || cv.tagName !== 'CANVAS') return;
        e.preventDefault(); e.stopImmediatePropagation(); e.stopPropagation();
        var t = performance.now(); if (t - (Z.wt || 0) < 120) return; Z.wt = t;
        cycle(e.deltaY > 0 ? 1 : -1);
      }, { capture: true, passive: false });
      window.addEventListener('keydown', function (e) {
        if (e.code !== 'KeyQ' || e.repeat || e.ctrlKey || e.altKey || e.metaKey || typing(e) || busy()) return;
        if (!ready() || !started() || veh()) return;
        e.preventDefault(); e.stopImmediatePropagation(); holster();
      }, true);
      // Ctrl does nothing in game any more (no punching or shooting on Ctrl)
      function noCtrl(e) { if ((e.code === 'ControlLeft' || e.code === 'ControlRight') && !typing(e) && !busy()) { e.stopImmediatePropagation(); } }
      window.addEventListener('keydown', noCtrl, true); window.addEventListener('keyup', noCtrl, true);

      // ---------------- smoother mouse look ----------------
      // Chrome on ChromeOS / Linux sometimes reports one huge mouse jump while the pointer is locked, which throws
      // the camera back. Ask for raw (unaccelerated) movement and drop impossible jumps.
      try {
        var rpl = Element.prototype.requestPointerLock;
        if (rpl && !rpl.__rr73) {
          var wrapped = function () {
            var self = this, a = arguments;
            try {
              var p = rpl.call(self, { unadjustedMovement: true });
              if (p && p.catch) return p.catch(function () { return rpl.apply(self, a); });
              return p;
            } catch (e) { return rpl.apply(self, a); }
          };
          wrapped.__rr73 = true; Element.prototype.requestPointerLock = wrapped;
        }
      } catch (e) {}
      var lastMove = 0;
      window.addEventListener('mousemove', function (e) {
        if (!document.pointerLockElement) return;
        var dx = Math.abs(e.movementX || 0), dy = Math.abs(e.movementY || 0), t = e.timeStamp || performance.now(), gap = t - lastMove; lastMove = t;
        // a real flick is spread over many events; a single jump of hundreds of pixels right after another event is the bug
        if ((dx > 280 || dy > 220) && gap < 40) { e.stopImmediatePropagation(); e.stopPropagation(); }
      }, true);

      // ---------------- terrain: never pause, stand on a safety ground until the real one arrives ----------------
      var safe = null, safeY = null, waitSince = 0, lastGroundY = null, lastGroundT = 0;
      function R() { var g = G(); return (g && g.RAPIER) || null; }
      function world() { var s = sim(); return s && s.world; }
      function body() { var v = veh(); try { if (v && v.car && v.car.body && v.car.body.translation) return v.car.body; if (v && v.body && v.body.translation) return v.body; } catch (e) {} return null; }
      function centre() { var b = body(); if (b) { var t = b.translation(); return { x: t.x, y: t.y, z: t.z, car: true }; } var p = player(); return p ? { x: p.position.x, y: p.position.y, z: p.position.z, car: false } : null; }
      function addSafe(c) {
        var Rp = R(), w = world(); if (!Rp || !w || !c) return false;
        var top0 = lastGroundY != null && now() - lastGroundT < 4000 ? lastGroundY : (c.car ? c.y - 0.75 : c.y);
        try {
          var rb = w.createRigidBody(Rp.RigidBodyDesc.fixed().setTranslation(c.x, top0 - 0.5, c.z));
          var col = w.createCollider(Rp.ColliderDesc.cuboid(220, 0.5, 220).setFriction(1.0), rb);
          safe = { rb: rb, col: col, x: c.x, z: c.z }; safeY = top0; return true;
        } catch (e) { log('v7.3 safety ground: ' + e.message); return false; }
      }
      function dropSafe() { if (!safe) return; try { world().removeRigidBody(safe.rb); } catch (e) {} safe = null; safeY = null; }
      function moveSafe(c) { if (!safe || !c) return; if (Math.hypot(c.x - safe.x, c.z - safe.z) > 120) { try { safe.rb.setTranslation({ x: c.x, y: safeY - 0.5, z: c.z }, true); safe.x = c.x; safe.z = c.z; } catch (e) {} } }
      Z.terrainTick = function () {
        if (window.__RR_NYC_HERE && window.__RR_NYC_HERE()) { dropSafe(); return; }
        armNoPause(); var c = centre(); if (!c) return;
        var waiting = !!window.__RR_TERRAIN_WAIT;
        if (!waiting) {
          var p = player(); if (p && p.grounded && !veh()) { lastGroundY = p.position.y; lastGroundT = now(); }
          else if (c.car) { lastGroundY = c.y - 0.75; lastGroundT = now(); }
          if (safe && now() - waitSince > 1500) dropSafe();
          return;
        }
        if (!safe) { waitSince = now(); if (!addSafe(c)) { window.__RR_NOPAUSE = false; return; } }
        waitSince = now(); moveSafe(c);
      };
      // the engine calls this the moment it would have paused for terrain (installer engine patch)
      window.__RR_ONTERRAIN = function (on) { try { if (window.__RR_NYC_HERE && window.__RR_NYC_HERE()) return; if (on && !safe) { waitSince = now(); if (!addSafe(centre())) window.__RR_NOPAUSE = false; } } catch (e) { window.__RR_NOPAUSE = false; } };
      function armNoPause() { if (window.__RR_NOPAUSE === false && Z.noPauseOff) return; window.__RR_NOPAUSE = !!(R() && world() && opt('rrNoTerrainPause', true) !== false); }
      // a world chunk that fails to download is asked for again quietly instead of failing the terrain window
      try {
        var of = window.fetch;
        if (of && !of.__rr73) {
          var nf = function (input, init) {
            var u = typeof input === 'string' ? input : (input && input.url) || '';
            if (u.indexOf('/play/world/') < 0) return of.apply(this, arguments);
            var self = this, args = arguments, sig = init && init.signal, n = 0;
            return new Promise(function (res, rej) {
              (function go() {
                of.apply(self, args).then(function (r) {
                  if ((r.status >= 500 || r.status === 408 || r.status === 429) && n < 6 && !(sig && sig.aborted)) { n++; setTimeout(go, 250 * n); return; }
                  res(r);
                }, function (err) {
                  if (sig && sig.aborted) return rej(err);
                  if (n < 6) { n++; setTimeout(go, 250 * n); return; }
                  rej(err);
                });
              })();
            });
          };
          nf.__rr73 = true; window.fetch = nf;
        }
      } catch (e) {}

      // ---------------- memory: free GPU objects the overlay removes, trim caches every minute ----------------
      function trim() {
        try { var T = X() && X().THREE; if (T && T.Cache) T.Cache.clear(); } catch (e) {}
        try { var rr = X() && X().render, rd = rr && rr.renderer; if (rd && rd.renderLists && rd.renderLists.dispose && top == null) rd.renderLists.dispose(); } catch (e) {}
      }
      Z.mem = function () {
        var m = performance.memory, rr = X() && X().render, rd = rr && rr.renderer, inf = rd && rd.info && rd.info.memory;
        return (m ? 'JS heap ' + Math.round(m.usedJSHeapSize / 1048576) + ' MB of ' + Math.round(m.jsHeapSizeLimit / 1048576) + ' MB' : 'JS heap: not reported by this browser') +
          (inf ? '\nGPU: ' + inf.geometries + ' geometries, ' + inf.textures + ' textures' : '');
      };

      // ---------------- street economy (v6.4 + v6.5 offline) ----------------
      var SD = function () { var s = opt('rrStreet', null); if (!s || s.v !== 1) s = { v: 1, stock: {}, ev: [], heat: 0, repDay: null, raid: null, nextRaid: 0 }; return s; };
      var sst = SD();
      function ssave() { store.rrStreet = sst; save(); }
      var STOCK_MAX = 40, RESTOCK_MIN = 10, RESTOCK_N = 8;
      function skey(n, p) { return (n && n.id || 'sup') + ':' + (p.item || p.name); }
      function restock(k) { var s = sst.stock[k]; if (!s) s = sst.stock[k] = { n: STOCK_MAX, t: now() }; var steps = Math.floor((now() - s.t) / (RESTOCK_MIN * 60000)); if (steps > 0) { s.n = Math.min(STOCK_MAX, s.n + steps * RESTOCK_N); s.t += steps * RESTOCK_MIN * 60000; } return s; }
      function gang() { try { return U.gangs && U.gangs.mine ? U.gangs.mine() : null; } catch (e) { return null; } }
      function turfHere() { var me = pos(); if (!me || !U.gangs || !U.gangs.at) return null; var t = U.gangs.at(me.x, me.y); return t ? { t: t, s: U.gangs.tstate(t) } : null; }
      var Street = {
        left: function (n, p) { return restock(skey(n, p)).n; },
        took: function (n, p, k) { var s = restock(skey(n, p)); s.n = Math.max(0, s.n - k); ssave(); },
        sale: function (n, p, k, tot) {
          var o = gang(), here = turfHere(), mult = 1, why = '';
          if (here && o && here.s.owner === o.id) { mult = 1.15; why = 'your turf'; }
          else if (here && here.s.owner) { mult = 0.85; why = 'rival turf'; sst.heat = Math.min(100, sst.heat + 4); }
          if (o) {
            var d = new Date().toISOString().slice(0, 10); if (!sst.repDay || sst.repDay.d !== d) sst.repDay = { d: d, n: 0 };
            var add = Math.min(k, 30 - sst.repDay.n); if (add > 0) { o.rep = (o.rep || 0) + add; sst.repDay.n += add; try { U.gangs.db.save(); } catch (e) {} }
          }
          sst.heat = Math.min(100, sst.heat + k);
          if (Math.random() < 0.05 + sst.heat / 400) { sst.ev.unshift({ t: now(), what: k + ' x ' + (p.name || p.item) + ' sold', where: here ? here.t.name : 'San Andreas' }); if (sst.ev.length > 30) sst.ev.length = 30; toast('Someone filmed that deal. The police have new evidence on you.', 'Street'); }
          ssave(); var out = Math.round(tot * mult);
          if (why) setTimeout(function () { toast((mult > 1 ? '+15% on ' : '-15% on ') + why + '.', 'Street'); }, 600);
          return out;
        },
        evidence: function () { return sst.ev.slice(); },
        heat: function () { return sst.heat; }
      };
      window.__RR_STREET = Street;
      Z.street = Street;
      // turf raids: a rival tries to take one of your territories; be there for 60 s to hold it
      function streetTick() {
        sst.heat = Math.max(0, sst.heat - 0.05); // cools down about 3 points a minute (tick is 1 s)
        var o = gang(); if (!o || !U.gangs || !U.gangs.owned) return;
        var mine = U.gangs.owned(o.id); if (!mine.length) { sst.raid = null; return; }
        var t = now();
        if (!sst.raid) {
          if (!sst.nextRaid) sst.nextRaid = t + (15 + Math.random() * 15) * 60000;
          if (t < sst.nextRaid) return;
          var tr = mine[Math.floor(Math.random() * mine.length)];
          sst.raid = { id: tr.id, name: tr.name, until: t + 5 * 60000, held: 0 }; sst.nextRaid = 0;
          var st0 = U.gangs.state(); st0.terr[tr.id] = Object.assign({}, st0.terr[tr.id] || {}, { owner: o.id, status: 'contested' }); try { U.gangs.rebuild(); U.gangs.db.save(); } catch (e) {}
          toast('A rival crew is moving on ' + tr.name + '. Get there within 5 minutes and hold it for 60 seconds.', 'Turf war'); ssave(); return;
        }
        var r = sst.raid, here = turfHere(), st = U.gangs.state();
        if (here && here.t.id === r.id) { r.held += 1; if (r.held % 15 === 0 && r.held < 60) toast('Holding ' + r.name + ': ' + (60 - r.held) + ' s left.', 'Turf war'); }
        if (r.held >= 60) {
          st.terr[r.id] = Object.assign({}, st.terr[r.id] || {}, { owner: o.id, status: 'player' }); o.rep = (o.rep || 0) + 15; sst.raid = null;
          try { U.gangs.rebuild(); U.gangs.db.save(); } catch (e) {} toast('You held ' + r.name + '. +15 reputation.', 'Turf war'); ssave(); return;
        }
        if (t > r.until) {
          st.terr[r.id] = Object.assign({}, st.terr[r.id] || {}, { prev: o.id, owner: null, status: 'unclaimed' }); o.rep = Math.max(0, (o.rep || 0) - 20); sst.raid = null;
          try { U.gangs.rebuild(); U.gangs.db.save(); } catch (e) {} toast('You lost ' + r.name + '. -20 reputation. Claim it back from the gang menu.', 'Turf war'); ssave();
        }
      }
      Z.streetCmd = function (p) {
        var a = p[1];
        if (a === 'evidence') { var E = sst.ev; return E.length ? E.map(function (x) { return new Date(x.t).toLocaleString() + ' · ' + x.where + ' · ' + x.what; }).join('\n') : 'No evidence on you.'; }
        var o = gang();
        return 'Street heat ' + Math.round(sst.heat) + '/100 · evidence on file: ' + sst.ev.length + (o ? ' · gang reputation ' + (o.rep || 0) : ' · not in a gang') +
          (sst.raid ? '\nTurf war at ' + sst.raid.name + ': ' + Math.max(0, Math.ceil((sst.raid.until - now()) / 60000)) + ' min left, held ' + sst.raid.held + '/60 s' : '') +
          '\nstreet evidence | sales on your turf pay 15% more, on rival turf 15% less | suppliers restock ' + RESTOCK_N + ' every ' + RESTOCK_MIN + ' min';
      };

      Z.start = function () {
        U.v73 = Z;
        css('rr73-css', [
          '#rr73-wi{position:fixed;right:28px;bottom:210px;z-index:9600;display:flex;align-items:center;gap:10px;padding:8px 14px 8px 10px;border-radius:12px;background:rgba(12,16,24,.72);border:1px solid rgba(86,204,242,.35);color:#fff;font:600 13px Inter,system-ui,sans-serif;opacity:0;transform:translateY(6px);transition:opacity .15s,transform .15s;pointer-events:none}',
          '#rr73-wi.on{opacity:1;transform:none}#rr73-wi i{font-style:normal;font-size:24px}#rr73-wi small{display:block;color:#9aa4b2;font-size:11px;font-weight:500}',
          '#rr73-ww{position:fixed;left:50%;top:50%;width:0;height:0;z-index:9600;pointer-events:none;opacity:0;transition:opacity .12s}#rr73-ww.on{opacity:1}',
          '#rr73-ww .ring{position:absolute;left:-180px;top:-180px;width:360px;height:360px;border-radius:50%;background:radial-gradient(circle,rgba(10,12,16,.3) 32%,rgba(10,12,16,.82) 33%,rgba(10,12,16,.82) 66%,rgba(10,12,16,0) 67%)}',
          '#rr73-ww .s{position:absolute;left:-38px;top:-38px;width:76px;height:76px;border-radius:50%;display:flex;flex-direction:column;align-items:center;justify-content:center;background:rgba(30,34,42,.9);border:2px solid rgba(255,255,255,.12);color:#cfd6e2;font:600 9px Inter,system-ui,sans-serif;text-align:center}',
          '#rr73-ww .s i{font-style:normal;font-size:24px}#rr73-ww .s span{max-width:66px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}',
          '#rr73-ww .s.on{background:#2f80ed;border-color:#fff;color:#fff;box-shadow:0 0 18px rgba(47,128,237,.8)}',
          '#rr73-ww .c{position:absolute;left:-80px;top:-34px;width:160px;text-align:center;color:#fff;font:700 15px Inter,system-ui,sans-serif}#rr73-ww .c small{display:block;color:#9aa4b2;font-size:11px;font-weight:500;margin-top:3px}#rr73-ww .c em{display:block;font-style:normal;color:#6f7a8a;font-size:10px;margin-top:6px}',
          '#rrv-pause .keys{display:grid;grid-template-columns:auto 1fr;gap:6px 14px;font-size:14px;margin-top:10px}#rrv-pause .keys kbd{justify-self:start}'
        ].join('\n'));
        setInterval(function () { try { if (ready()) watchSel(); } catch (e) {} try { if (ready() && started()) Z.terrainTick(); } catch (e) { if (!Z.terr) { Z.terr = 1; log('v7.3 terrain: ' + e.message); } } }, 100);
        setInterval(function () { try { if (ready() && started()) streetTick(); } catch (e) { if (!Z.serr) { Z.serr = 1; log('v7.3 street: ' + e.message); } } }, 1000);
        setInterval(trim, 30000); setInterval(function () { try { if (U.glb && U.glb.sweep) U.glb.sweep(false); } catch (e) {} }, 30000);
      };
      return Z;
    })();
    // ======================================================================
    // v7.4: no more spawning under the ground (hospital respawn, falling through the map),
    // terrain loads further ahead when driving fast, every ped playable, headlight and
    // tail light colours, advanced driving assists (stability, downforce, engine braking)
    // ======================================================================
    var V74 = (function () {
      var Z = {};
      function now() { return Date.now(); }
      function Rp() { var g = G(); return (g && g.RAPIER) || null; }
      function world() { var s = sim(); return s && s.world; }
      function ray(x, y, z, dir, len) {
        var R = Rp(), w = world(); if (!R || !w) return null;
        try { var h = w.castRay(new R.Ray({ x: x, y: y, z: z }, { x: 0, y: dir, z: 0 }), len, false, R.QueryFilterFlags.ONLY_FIXED); return h ? y + dir * h.timeOfImpact : null; } catch (e) { return null; }
      }
      function inInterior() { var s = sim(); try { var a = window.__RR_AREA; if (a && a.current != null) return +a.current() !== 0; } catch (e) {} return !!(s && s.area); }
      function carBody() { var v = veh(); return v ? bodyOf(v) : null; }

      // ---------------- 1. under-ground rescue (hospital respawn, cars dropping through the world) ----------------
      var wasDead = false, aliveAt = 0, lastFix = 0, held = 0;
      function under(x, y, z) {
        // under the map = nothing solid below us, but solid ground right above us
        var below = ray(x, y + 0.3, z, -1, 400); if (below != null) return null;
        var above = ray(x, y, z, 1, 60); if (above == null) return null;
        var top = ray(x, above + 40, z, -1, 45); // the walkable top of that surface
        return top != null && top >= y - 0.5 ? top : above;
      }
      function rescue() {
        var s = sim(), p = player(); if (!s || !p || !p.position) return;
        if (now() - lastFix < 1500) return;
        var dead = !(p.health > 0) || (s.deathRemaining || 0) > 0;
        if (wasDead && !dead) aliveAt = now(); wasDead = dead; if (dead) return;
        var b = carBody();
        if (b && b.translation) {
          var t = b.translation(), g = under(t.x, t.y, t.z);
          if (g != null) { lastFix = now(); try { b.setTranslation({ x: t.x, y: g + 1.6, z: t.z }, true); var l = b.linvel(); b.setLinvel({ x: l.x * 0.3, y: 0, z: l.z * 0.3 }, true); } catch (e) {} log('v7.4: car lifted back onto the ground'); }
          return;
        }
        var q = p.position, fresh = now() - aliveAt < 10000, gnd = under(q.x, q.y, q.z);
        if (gnd == null && fresh) {
          // just respawned: standing on nothing with a floor right above (the hospital car park, steps...)
          var below2 = ray(q.x, q.y + 0.2, q.z, -1, 3), above2 = below2 == null ? ray(q.x, q.y, q.z, 1, 40) : null;
          if (above2 != null) { var top2 = ray(q.x, above2 + 30, q.z, -1, 35); gnd = top2 != null ? top2 : above2; }
        }
        if (gnd == null) return;
        lastFix = now();
        try { if (s.placePlayerFeet) s.placePlayerFeet(q.x, gnd + 0.15, q.z); else G().placePlayer(q.x, gnd + 0.15, q.z); } catch (e) { try { G().placePlayer(q.x, gnd + 0.15, q.z); } catch (e2) {} }
        log('v7.4: player lifted from under the ground' + (fresh ? ' after respawn' : ''));
      }

      // ---------------- 2. terrain: bigger area and longer look-ahead while driving fast ----------------
      var speedAvg = 0;
      function terrain() {
        var v = veh(), sp = v ? speedOf(v) : 0; speedAvg += (sp - speedAvg) * 0.25;
        var fast = speedAvg > 38 ? 2 : speedAvg > 20 ? 1 : 0, saver = opt('rrMemSaver', false) === true;
        window.__RR_TRAD = fast === 2 ? 320 : fast === 1 ? 250 : (saver ? 150 : 180);
        window.__RR_TLOD = fast ? 1000 : (saver ? 700 : 900);
        window.__RR_TLEAD = fast ? 8 : 5;
        // a hole in front of the car: hold it on a safety floor until the ground arrives
        var b = carBody(), F = window.__RR_FOLLOW;
        if (b && b.translation && F && F.covers && sp > 8) {
          var t = b.translation();
          if (ray(t.x, t.y + 1, t.z, -1, 400) == null) { var cov = true; try { cov = F.covers({ x: t.x, y: t.y, z: t.z }); } catch (e) {} if (!cov && window.__RR_ONTERRAIN) { try { window.__RR_ONTERRAIN(true); } catch (e) {} } }
        }
      }

      // ---------------- 3. every ped in the game, playable ----------------
      var PRETTY = { cj: 'Carl "CJ" Johnson', sweet: 'Sweet', smoke: 'Big Smoke', ryder: 'Ryder', tenpen: 'Officer Tenpenny', pulaski: 'Officer Pulaski', hern: 'Officer Hernandez', cesar: 'Cesar Vialpando', kendl: 'Kendl Johnson', wuzimu: 'Woozie', truth: 'The Truth', maccer: 'Maccer', torino: 'Mike Toreno', jethro: 'Jethro', dwayne: 'Dwayne', zero: 'Zero', paul: 'Kent Paul', rose: 'Rosenberg', emmet: 'Emmet', ogloc: 'OG Loc', madogg: 'Madd Dogg', bbthin: 'B Dup', bbthin2: 'B Dup', bmypol1: 'Big Bear', janitor: 'Janitor', catalina: 'Catalina', claude: 'Claude' };
      var pedCache = null;
      Z.allPeds = function () {
        if (pedCache && pedCache.length) return pedCache;
        var c = catalog(), out = [], seen = {}; if (!c || !c.pedModelName) return [];
        for (var id = 0; id <= 400; id++) {
          var nm = null; try { nm = c.pedModelName(id); } catch (e) {} if (!nm) continue; nm = String(nm).toLowerCase();
          if (seen[nm]) continue; if (c.hasModel) { var ok = true; try { ok = !!c.hasModel(nm); } catch (e) { ok = true; } if (!ok) continue; }
          seen[nm] = 1; out.push({ id: id, name: nm, label: (PRETTY[nm] || nm.toUpperCase()) + '  #' + id });
        }
        pedCache = out; return out;
      };
      window.__RR_ALLPEDS = Z.allPeds;
      window.__RR_PLAYAS = function (q) { return ped(q); };
      window.__RR_MYPED = function () { return opt('ped', 'cj') || 'cj'; };

      // ---------------- 4. headlight and tail light colours ----------------
      var Lamps = (function () {
        var L = {}, map = (typeof WeakMap !== 'undefined') ? new WeakMap() : null, tex = null;
        function T() { return window.__RR && window.__RR.THREE; }
        function glow() { if (tex) return tex; var cv = document.createElement('canvas'); cv.width = cv.height = 64; var x = cv.getContext('2d'), g = x.createRadialGradient(32, 32, 2, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,.6)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); tex = new (T().CanvasTexture)(cv); return tex; }
        function root(v) { return v && v.car && v.car.root || v && v.root || null; }
        function find(r, re) { var hit = null; try { r.traverse(function (o) { if (!hit && re.test(o.name || '')) hit = o; }); } catch (e) {} return hit; }
        function spots(r, front) {
          // the model's own lamp dummies when it has them (SA cars do), else the corners of the body
          var d = find(r, front ? /^headlights?$/i : /^taillights?$/i);
          if (d && d.parent) { var p = d.position; return { parent: d.parent, pts: [[Math.abs(p.x), p.y, p.z], [-Math.abs(p.x), p.y, p.z]] }; }
          var X = T(), box = new X.Box3(), inv = new X.Matrix4(); r.updateWorldMatrix(true, true); inv.copy(r.matrixWorld).invert();
          r.traverse(function (o) { if (!o.isMesh || !o.geometry) return; if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); var bb = o.geometry.boundingBox.clone().applyMatrix4(new X.Matrix4().multiplyMatrices(inv, o.matrixWorld)); box.union(bb); });
          if (box.isEmpty()) return null;
          var s = box.getSize(new X.Vector3()), fy = s.y >= s.x && s.y >= s.z, ax = fy ? 'y' : (s.x >= s.z ? 'x' : 'z');
          var lat = ax === 'x' ? 'y' : 'x', up = ax === 'z' ? 'y' : (fy ? 'z' : 'y');
          function pt(sideSign) { var v = new X.Vector3(); v[ax] = front ? box.max[ax] - 0.05 : box.min[ax] + 0.05; v[lat] = (box.min[lat] + box.max[lat]) / 2 + sideSign * s[lat] * 0.36; v[up] = box.min[up] + s[up] * 0.42; return [v.x, v.y, v.z]; }
          return { parent: r, pts: [pt(1), pt(-1)] };
        }
        function clear(e) { (e.objs || []).forEach(function (o) { try { if (o.parent) o.parent.remove(o); if (o.material) o.material.dispose(); } catch (x) {} }); e.objs = []; }
        function build(v, e) {
          var X = T(), r = root(v); if (!X || !r) return false; clear(e);
          [[e.h, true, 0.75], [e.t, false, 0.55]].forEach(function (k) {
            if (!k[0]) return; var sp = spots(r, k[1]); if (!sp) return;
            sp.pts.forEach(function (p) { var m = new X.Sprite(new X.SpriteMaterial({ map: glow(), color: k[0], transparent: true, depthWrite: false, blending: X.AdditiveBlending })); m.position.set(p[0], p[1], p[2]); m.scale.set(k[2], k[2], k[2]); m.renderOrder = 3; sp.parent.add(m); e.objs.push(m); });
          });
          e.root = r; return true;
        }
        L.want = function (v, h, t) {
          if (!v || !map || !T()) return; var e = map.get(v);
          if (!h && !t) { if (e) { clear(e); map.delete(v); } return; }
          if (!e) { e = { objs: [] }; map.set(v, e); }
          if (e.h === h && e.t === t && e.root === root(v) && e.objs.length) return;
          e.h = h; e.t = t; try { build(v, e); } catch (x) { log('v7.4 lamps: ' + x.message); }
        };
        L.preview = function (v, k, hex) { var e = map && map.get(v) || {}; L.want(v, k === 'hlc' ? hex : e.h || null, k === 'tlc' ? hex : e.t || null); };
        return L;
      })();
      window.__RR_LAMPS = Lamps;

      // ---------------- 5. advanced driving: speed-sensitive steering, stability, downforce, engine braking ----------------
      var KD = {}, lastT = 0, lastV = null;
      window.addEventListener('keydown', function (e) { KD[e.code] = true; }, true);
      window.addEventListener('keyup', function (e) { KD[e.code] = false; }, true);
      window.addEventListener('blur', function () { KD = {}; });
      function isCarV(v) { var n = (v && v.constructor && v.constructor.name) || ''; return !(/bike|boat|plane|heli|train|aircraft/i.test(n) || v.isBike || v.bike || v.boat || v.plane || v.heli); }
      function driveFrame(t) {
        requestAnimationFrame(driveFrame);
        var dt = Math.min(0.05, Math.max(0.001, ((t - lastT) / 1000) || 0.016)); lastT = t;
        var mode = opt('rrDrive', 'realistic'); if (mode === 'off') return;
        try {
          var v = veh(); if (!v || !isCarV(v) || top != null) { lastV = null; return; }
          var b = bodyOf(v); if (!b || !b.linvel || !b.setLinvel) return;
          var l = b.linvel(), w = b.angvel ? b.angvel() : null, hs = Math.hypot(l.x, l.z);
          var thr = KD.KeyW || KD.ArrowUp, brk = KD.KeyS || KD.ArrowDown, hb = KD.Space, steer = KD.KeyA || KD.KeyD || KD.ArrowLeft || KD.ArrowRight;
          var tr = b.translation ? b.translation() : null, onGround = tr ? ray(tr.x, tr.y + 0.5, tr.z, -1, 2.6) != null : true;
          var sport = mode === 'sport', nl = { x: l.x, y: l.y, z: l.z }, ch = false;
          if (onGround && hs > 4) {
            // engine braking and rolling resistance when you lift off
            if (!thr && !brk && !hb) { var dec = (0.9 + hs * 0.012) * dt, k = Math.max(0, hs - dec) / hs; nl.x *= k; nl.z *= k; ch = true; }
            // downforce: the car sits down on the road at speed instead of floating over crests
            if (hs > 22 && l.y > -6) { nl.y -= (sport ? 4.5 : 3) * Math.min(2, (hs / 45) * (hs / 45)) * dt; ch = true; }
          }
          // stability: at speed a tap of the steering no longer spins the car (handbrake and drifts are left alone)
          if (w && b.setAngvel && onGround && !hb && hs > 16) {
            var maxYaw = (sport ? 2.6 : 2.1) * 16 / hs + (steer ? 0.35 : 0.1);
            if (Math.abs(w.y) > maxYaw) { var ny = w.y + (Math.sign(w.y) * maxYaw - w.y) * Math.min(1, dt * (steer ? 3 : 6)); b.setAngvel({ x: w.x, y: ny, z: w.z }, true); }
            // roll-over resistance: a hard corner leans the car, it no longer flips it on flat ground
            var rollMax = 1.4; if (Math.abs(w.x) > rollMax || Math.abs(w.z) > rollMax) b.setAngvel({ x: w.x * 0.85, y: b.angvel().y, z: w.z * 0.85 }, true);
          }
          if (ch) b.setLinvel(nl, true);
          lastV = l;
        } catch (e) { if (!Z.derr) { Z.derr = 1; log('v7.4 drive: ' + e.message); } }
      }
      Z.drive = function (m) {
        m = String(m || '').toLowerCase();
        if (['off', 'realistic', 'sport'].indexOf(m) < 0) return 'Driving assists: ' + opt('rrDrive', 'realistic') + '. Use /drive realistic, /drive sport or /drive off. Suspension feel: /susp soft, /susp normal or /susp stiff.';
        store.rrDrive = m; save(); return 'Driving assists set to ' + m + '.';
      };
      Z.susp = function (m) {
        var P = { soft: [2.0, 0.28], normal: [1.6, 0.36], stiff: [1.1, 0.5] }; m = String(m || '').toLowerCase();
        if (!P[m]) return 'Suspension feel: ' + opt('rrSuspFeel', 'normal') + '. Use /susp soft, /susp normal or /susp stiff.';
        store.rrSuspFeel = m; save(); window.__RR_SUSPF = P[m][0]; window.__RR_SUSPZ = P[m][1]; return 'Suspension feel set to ' + m + '.';
      };
      Z.memSaver = function (on) { store.rrMemSaver = !!on; save(); return 'Memory saver ' + (on ? 'on: a smaller area of the map is kept loaded when you are on foot.' : 'off.'); };

      Z._rescue = rescue; Z._terrain = terrain;
      Z.start = function () {
        Z.susp(opt('rrSuspFeel', 'normal'));
        setInterval(function () { try { if (ready() && started()) { rescue(); terrain(); } } catch (e) { if (!Z.err) { Z.err = 1; log('v7.4: ' + e.message); } } }, 150);
        requestAnimationFrame(driveFrame);
        setTimeout(function () { try { Z.allPeds(); } catch (e) {} }, 15000);
      };
      return Z;
    })();
    U.v74 = V74;
    return { start: start, spawn: spawn, ped: ped, tp: tp, pos: pos, money: getMoney, ready: ready, giveMillion: giveMillion, cmd: cmd, help: HELP5 + V6.help, menu: Menu };
  })();

  // =====================================================================
  // BOOT
  // =====================================================================
  // v7.0 theme: one dark look for every window, kept last in <head> so it wins
  function themeV7() {
    var s = document.getElementById('rr70-theme');
    if (s) { document.head.appendChild(s); return; }
    css('rr70-theme', [
      ':root{--rr-bg:#0f1115;--rr-panel:#15181e;--rr-card:#1c2027;--rr-card2:#232831;--rr-line:rgba(255,255,255,.07);--rr-text:#e9ecf1;--rr-mute:#8c93a0;--rr-acc:#2f80ed;--rr-acc2:rgba(47,128,237,.16);--rr-ok:#3ecf6e;--rr-bad:#e5484d;--rr-font:"Inter","Roboto","Segoe UI",system-ui,Arial,sans-serif}',
      '#rrc-chat{position:fixed;left:16px;top:46px;width:min(360px,30vw);z-index:99993;font:500 12px/1.35 var(--rr-font);color:var(--rr-text);pointer-events:none}',
      '#rrc-chat .msgs{max-height:22vh;overflow-y:auto;display:flex;flex-direction:column;gap:3px;padding-right:4px;scrollbar-width:none;opacity:0;transition:opacity .5s}',
      '#rrc-chat .msgs::-webkit-scrollbar{display:none}',
      '#rrc-chat.live .msgs,#rrc-chat.on .msgs{opacity:1}',
      '#rrc-chat.on .msgs{pointer-events:auto}',
      '#rrc-chat .m{align-self:flex-start;max-width:100%;padding:3px 8px;border-radius:7px;background:rgba(15,17,21,.72);text-shadow:0 1px 2px rgba(0,0,0,.6);word-wrap:break-word;white-space:pre-wrap}',
      '#rrc-chat .m b{display:inline-block;margin-right:8px;padding:1px 7px;border-radius:6px;font:700 11px/1.6 var(--rr-font);letter-spacing:.04em;background:var(--rr-acc2);color:#7fb2ff}',
      '#rrc-chat .m.say b{background:rgba(255,255,255,.1);color:#fff}',
      '#rrc-chat .m.info b{background:var(--rr-acc);color:#fff}',
      '#rrc-chat .m.err b{background:rgba(229,72,77,.2);color:#ff8a8d}',
      '#rrc-chat .m.ooc b{background:rgba(255,255,255,.08);color:#aab}',
      '#rrc-chat .m.me{color:#d6a5ff}#rrc-chat .m.do{color:#ffd27a}',
      '#rrc-chat .m.sys{color:#c9ced8}',
      '#rrc-chat .m.help{background:rgba(15,17,21,.6)}#rrc-chat .m.help b{background:transparent;color:#7fb2ff;padding:0;font-size:13px;letter-spacing:0}',
      '#rrc-chat .bar{display:none;margin-top:5px;background:rgba(15,17,21,.9);border:1px solid var(--rr-line);border-left:3px solid var(--rr-acc);border-radius:10px;padding:2px 4px;pointer-events:auto;box-shadow:0 8px 24px rgba(0,0,0,.45)}',
      '#rrc-chat.on .bar{display:block}',
      '#rrc-chat input{width:100%;box-sizing:border-box;background:transparent;border:0;outline:0;color:#fff;font:500 12px var(--rr-font);padding:6px 7px}',
      '#rrc-chat input::placeholder{color:var(--rr-mute)}',
      '#rrc-chat .sug{display:none;margin-top:6px;background:rgba(15,17,21,.94);border:1px solid var(--rr-line);border-radius:10px;padding:4px;pointer-events:auto}',
      '#rrc-chat .sug .s{padding:6px 9px;border-radius:7px}#rrc-chat .sug .s:first-child{background:var(--rr-acc2)}',
      '#rrc-chat .sug b{color:#fff}#rrc-chat .sug i{color:var(--rr-mute);font-style:normal}#rrc-chat .sug small{display:block;color:var(--rr-mute);font-size:12px}',
      '#rrv-term{display:none!important}',
      '#rrv-pause,#rrv-phone,#rrv-feed,#rrv-fps,#rr5-menu,#rr5-dash,#rr6-deal,#rr6-mech,#rr6-order,#rr6-prompt,#rr6-task,#rr62-store,#rr7-cad,#rr7-dlg,#rr7-form,#rr7-menu,#rr7-prompt,#rr8-inv,#rr9-book{font-family:var(--rr-font)!important}',
      '#rrv-pause{background:linear-gradient(180deg,rgba(9,11,15,.9),rgba(9,11,15,.96))!important}',
      '#rrv-pause .ttl{font:800 38px var(--rr-font)!important;letter-spacing:-.5px!important;text-shadow:none!important}',
      '#rrv-pause .info .cash{color:var(--rr-ok)!important}',
      '#rrv-pause .tabs{gap:6px!important;background:var(--rr-panel);padding:6px;border-radius:12px;border:1px solid var(--rr-line)}',
      '#rrv-pause .tab{background:transparent!important;border-top:0!important;border-radius:8px;font-size:13px!important;color:var(--rr-mute)}',
      '#rrv-pause .tab:hover{background:var(--rr-card)!important;color:#fff}',
      '#rrv-pause .tab.on{background:var(--rr-acc)!important;color:#fff!important}',
      '#rrv-pause .body{gap:10px!important}',
      '#rrv-pause .list,#rrv-pause .pane{background:var(--rr-panel)!important;border:1px solid var(--rr-line);border-radius:14px;padding:6px}',
      '#rrv-pause .pane{padding:22px 26px!important}',
      '#rrv-pause .row{background:transparent!important;border-bottom:0!important;border-radius:8px;margin:2px 0;font-size:14px!important}',
      '#rrv-pause .row:hover{background:var(--rr-card)!important}',
      '#rrv-pause .row.on{background:var(--rr-acc)!important;color:#fff!important}',
      '#rrv-pause .pane h2{font-size:22px!important;text-transform:none!important}',
      '#rrv-pause .pane p{color:#b8bec9}',
      '#rrv-pause .bar{border-radius:5px;overflow:hidden}#rrv-pause .bar i{background:var(--rr-acc)!important}',
      '#rrv-pause .help kbd{background:var(--rr-card2)!important;color:#fff!important;border:1px solid var(--rr-line)}',
      '#rrv-feed .n{background:rgba(21,24,30,.94)!important;border-left:3px solid var(--rr-acc)!important;border-radius:10px;box-shadow:0 6px 18px rgba(0,0,0,.35)}',
      '#rrv-feed b{color:#7fb2ff}',
      '#rrv-fps{border-radius:6px;background:rgba(15,17,21,.75)!important}',
      '#rrv-phone .frame{background:linear-gradient(145deg,#2a2e35,#0d0f12)!important}',
      '#rrv-phone .scr{--wall:linear-gradient(165deg,#18202d,#0d1015)}',
      '#rrv-phone .ic{border-radius:16px!important}',
      '#rrv-phone .li{border-bottom:1px solid var(--rr-line)!important}',
      '#rrv-phone .li.sel{background:var(--rr-acc)!important;color:#fff!important}',
      '#rrv-phone .app.sel .ic{box-shadow:0 0 0 3px var(--rr-acc)!important}',
      '#rr5-dash{background:rgba(15,17,21,.82)!important;border:1px solid var(--rr-line);border-left:3px solid var(--rr-acc)!important;border-radius:14px!important}',
      '#rr8-inv{background:var(--rr-bg)!important;border:1px solid var(--rr-line)!important;border-radius:16px!important;box-shadow:0 20px 60px rgba(0,0,0,.6)!important;padding:18px!important}',
      '#rr8-inv .hd small{color:var(--rr-acc)!important}',
      '#rr8-inv .it{background:var(--rr-card)!important;border:1px solid var(--rr-line);border-radius:10px!important;padding:9px 10px!important}',
      '#rr8-inv .it:hover{border-color:rgba(47,128,237,.5)}',
      '#rr8-inv .bt button{background:var(--rr-card2)!important;border:1px solid var(--rr-line)!important;border-radius:7px!important}',
      '#rr8-inv .bt button:hover{background:var(--rr-acc)!important}',
      '#rr62-store{backdrop-filter:none!important;-webkit-backdrop-filter:none!important;background:rgba(6,7,9,.78)!important}',
      '#rr7-menu,#rr7-cad,#rr7-dlg,#rr7-form,#rr6-mech,#rr6-order{background:var(--rr-bg)!important;border:1px solid var(--rr-line)!important;border-radius:16px!important}',
      '#rr7-menu button{background:var(--rr-card)!important;border-radius:9px!important}',
      '#rr7-menu button:hover{background:var(--rr-acc)!important}',
      '#rr7-menu .gp{color:#7fb2ff!important}',
      '#rr6-prompt,#rr7-prompt{background:rgba(15,17,21,.92)!important;border:1px solid var(--rr-line)!important;border-radius:10px!important}',
      '.rr63-b{border-radius:9px!important}',
      '.rr63-li,.rr63-rank,.rr63-stats div{background:var(--rr-card)!important;border-radius:10px!important}',
      '@media (max-width:700px){#rrc-chat{width:92vw;left:4vw;top:10px}#rrc-chat .msgs{max-height:26vh}}'
    ].join('\n'));
  }
  function boot() {
    styles();
    try { V5.start(); } catch (e) { console.warn("[RR v5] start failed", e); }
    Perf.start();
    var e = opt('exposure', null);
    if (e != null) { var iv = setInterval(function () { if (renderer()) { window.applyGFX('exposure', e); clearInterval(iv); } }, 1000); setTimeout(function () { clearInterval(iv); }, 60000); }
    U.message = Phone.message;
    setTimeout(themeV7, 0); setTimeout(themeV7, 6000); setTimeout(themeV7, 20000);
    Term.system('Welcome to Realism Roleplay. Press T to chat, type /help for commands.');
    console.log('[RR Ultimate] v' + U.version + ' ready (RRUI: ' + !!RR() + ', __WG_API: ' + !!window.__WG_API + ', __RR_PERF: ' + !!window.__RR_PERF + ')');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
