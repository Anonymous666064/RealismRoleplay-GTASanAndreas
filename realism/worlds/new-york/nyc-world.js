/* Realism Roleplay: New York City region, start-up and main loop (v8.1).
 * Loads the city data when the player comes within LOAD_WITHIN metres (or starts in New York),
 * builds the ground, bridge and streamed chunks, keeps the HUD/radar/map up to date, and adds the
 * /nyc chat command. Turn the whole region off with /nyc off (saved on this device).
 */
(function () {
  'use strict';
  var N = window.RRNYC; if (!N || N.started) return; N.started = true;
  var CFG = N.cfg;
  // ---------------- settings saved on this device ----------------
  try { window.RRNYC_STORE = JSON.parse(localStorage.getItem('rrNYC') || '{}') || {}; } catch (e) { window.RRNYC_STORE = {}; }
  var ST = window.RRNYC_STORE; if (ST.enabled == null) ST.enabled = true;
  N.store = function () { return ST; };
  N.saveStore = function () { try { localStorage.setItem('rrNYC', JSON.stringify(ST)); } catch (e) {} };
  N.chat = function (m) { try { if (window.__RR_CHATLINE) return window.__RR_CHATLINE('info', 'NYC', m); } catch (e) {} N.say(m); };

  N.distToNyc = function (pos) {
    var s = N.e2s(pos.x, pos.z), cut = (N.geo && N.geo.frame.cutZ) || -7090;
    var bx0 = -2300, bx1 = 4000, bz1 = 9000, DA = CFG.DISTRICTS; // v8.4: the rebuilt sides count as New York
    if (DA && DA.ENABLED !== false) (DA.AREAS || []).forEach(function (a) { bx0 = Math.min(bx0, a.x0); bx1 = Math.max(bx1, a.x1); bz1 = Math.max(bz1, a.z1); });
    var dz = Math.max(0, cut - s.z, s.z - bz1), dx = Math.max(0, bx0 - s.x, s.x - bx1);
    return Math.hypot(dx, dz);
  };
  // San Andreas overlay hooks ask this so they never put a "safety ground" over New York or the bridge
  window.__RR_NYC_HERE = function () {
    if (!ST.enabled) return false; var p = N.pos(); if (!p) return false;
    if (N.US && N.US.enabled && N.US.here(p)) return true;               // v8.3: the blank United States land and its bridge
    if (!N.ready) return false;
    if (N.distToNyc(p) < 60) return true; if (N.B && N.B.pts) return N.B.near(p.x, p.z).d < 40; return false;
  };

  function started() { var g = document.querySelector('#game-menu .menu'); return !!(N.sim() && N.sim().player && N.world() && !(g && g.hasAttribute('data-title'))); }
  var setupDone = false, farSince = 0, lowSince = 0, lastLight = 0, lastHook = 0;
  function setup() {
    if (setupDone) return true;
    var miss = []; if (!N.T()) miss.push('three.js'); if (!N.scene()) miss.push('scene'); if (!N.rapier()) miss.push('physics library'); if (!N.world()) miss.push('physics world');
    if (miss.length) { N.setupWhy = 'waiting for the game: ' + miss.join(', '); return false; }
    N.setupWhy = '';
    N.makeMaterials(); N.makeRoot(); N.S.index(); N.S.buildGlobal();
    if (!N.S.globalDone) { N.say('ground collider failed; will retry'); return false; }
    if (!(N.US && N.US.enabled)) { try { N.B.build(); } catch (e) { N.say('bridge: ' + e.message); } } // v8.3: the US land builds it
    setupDone = true; N.ready = true; N.say('New York ready');
    return true;
  }
  function teardown() {
    try { N.S.unloadAll(); N.S.dropGlobal(); if (!(N.US && N.US.enabled)) N.B.remove(); } catch (e) {}
    if (N.root && N.root.parent) N.root.parent.remove(N.root);
    setupDone = false; N.ready = false; saWorld(false);
    var pill = document.getElementById('rr-nyc-pill'); if (pill) pill.style.display = 'none';
  }
  N.teardown = teardown;

  // the engine may swap its physics world (new game / load game): rebuild colliders then
  var lastWorld = null;
  function tick() {
    if (!ST.enabled) { if (setupDone) teardown(); if (saHidden) saWorld(false); return; }
    if (!started()) return;
    var pos = N.pos(); if (!pos) return;
    hold(pos); spawnCheck(pos);
    var inside = (N.ready && N.cityReady() && N.LAYER.on && N.distToNyc(pos) < (CFG.SA_UNLOAD_WITHIN || 25)) || (!!window.RRNYC_INTERIOR && N.distToNyc(pos) < 600);
    // v8.3: far out on the United States land, San Andreas (its map, traffic, people) is hidden too
    var away = !!(N.US && N.US.enabled && N.US.built && N.US.outsideSA(pos.x, pos.z) > ((CFG.US || {}).SA_HIDE_BEYOND || 2500));
    if (inside || away || saHidden) saWorld(inside || away);
    if (!N.loaded) { if (N._lfT && Date.now() - N._lfT < 15000) return; if (N.distToNyc(pos) < (CFG.LOAD_WITHIN || 4500)) N.load().catch(loadFail); return; }
    var w = N.world(); if (lastWorld && w !== lastWorld && setupDone) { N.say('physics world changed, rebuilding'); teardown(); } lastWorld = w;
    if (!setupDone && !setup()) return;
    if (N.root && N.root.parent !== N.scene()) { N.makeRoot(); }
    var d = N.distToNyc(pos), P = N.S.preset();
    if (d < P.far + 600) { farSince = 0; N.S.tick(N.e2s(pos.x, pos.z)); }
    else { if (!farSince) farSince = performance.now(); else if (performance.now() - farSince > 60000) N.S.unloadAll(); }
    if (N.B && !(N.US && N.US.enabled)) N.B.maybeSearch(pos);
    try { N.NAV.hud(pos); } catch (e) { N.say('hud: ' + e.message); }
    var t = performance.now(); if (t - lastLight > 2000) { lastLight = t; N.updateLight(); }
    if (t - lastHook > 1000) { lastHook = t; hookMaps(); }
    // fell into the river or harbour (there is no San Andreas water out here): back to the nearest street
    var r = N.NAV.region(pos);
    // v8.7: fell through the ground itself (below the river bed): straight back up to the nearest street
    if (r && r.area === 'nyc' && pos.y < (CFG.SEA_FLOOR == null ? -8 : CFG.SEA_FLOOR) - 3) { lowSince = 0; N.say('fell below the city, back to the street'); toShore(pos); return; }
    if (r && r.area === 'nyc' && pos.y < (CFG.WATER_LEVEL || 0) - 1.2) { if (!lowSince) lowSince = t; else if (t - lowSince > 4000) { lowSince = 0; toShore(pos); } } else lowSince = 0;
  }
  // ---------------- switching worlds: San Andreas unloads while you are in New York ----------------
  // The engine's San Andreas world (its static map, grass and objects) is hidden and its traffic and
  // pedestrians are stopped; the ocean (the engine's water) is separate and stays. CJ, your cars and
  // everything you carry are the same. Leaving New York (onto the bridge) brings San Andreas back.
  var saHidden = null;
  function saWorld(off) {
    var Rw = null; try { Rw = window.__RR_WORLD && window.__RR_WORLD(); } catch (e) {}
    window.__RR_SAOFF = !!off;
    if (off) {
      if (Rw && Rw.root) { if (saHidden && saHidden !== Rw.root) saHidden.visible = true; if (Rw.root.visible) Rw.root.visible = false; saHidden = Rw.root; }
      try { var A = window.__WG_API; if (A) { if (!A.population) A.population = { cars: 1, peds: 1 }; A.population.cars = 0; A.population.peds = 0; } } catch (e) {}
    } else if (saHidden) { saHidden.visible = true; saHidden = null; try { if (window.__RR_ULTIMATE && window.__RR_ULTIMATE.pop) window.__RR_ULTIMATE.pop.apply(); } catch (e) {} }
  }
  N.saWorld = saWorld;
  N.saHidden = function () { return !!saHidden; };

  // a saved game that starts in New York: keep the player where they are until the streets exist
  var held = null;
  N.holdAt = function (x, y, z) { held = { x: x, y: y, z: z }; };
  var bounced = 0;
  function hold(pos) {
    var inNyc = N.distToNyc(pos) < 40;
    if (inNyc && N.LAYER && !N.cityReady()) {
      var LS = N.LAYER.state;
      if (LS === 'unsupported' || (LS === 'failed' && !N.LAYER.wantBuild)) {   // cannot be drawn here: back to San Andreas
        if (Date.now() - bounced > 8000 && N.ready && N.B && N.B.pts) { bounced = Date.now(); held = null; N.chat(N.LAYER.status() + '. Taking you back to the San Andreas end of the bridge.'); N.gotoBridge(true); }
        return;
      }
      N.LAYER.request();
    }
    if (N.ready && (!inNyc || N.cityReady() || !N.LAYER)) { if (held) { held = null; N.chat('New York loaded.'); } return; }
    if (!inNyc && !held) return;
    if (!held) { held = { x: pos.x, y: pos.y, z: pos.z }; N.chat('Loading New York... you stay here until it is ready.'); return; }
    if (pos.y < held.y - 1.5) { try { var b = N.vbody(); if (b) { b.setTranslation({ x: held.x, y: held.y, z: held.z }, true); b.setLinvel({ x: 0, y: 0, z: 0 }, true); } else { var s0 = N.sim(); if (s0.placePlayerFeet) s0.placePlayerFeet(held.x, held.y, held.z); else window.__game.placePlayer(held.x, held.y, held.z); } } catch (e) {} }
  }
  function toShore(pos) {
    var g = N.geo.nav || N.geo.roadGraph, s = N.e2s(pos.x, pos.z), best = -1, bd = 1e18;
    for (var i = 0; i < g.nodes.length; i += 2) { var d = (g.nodes[i] - s.x) * (g.nodes[i] - s.x) + (g.nodes[i + 1] - s.z) * (g.nodes[i + 1] - s.z); if (d < bd && N.S.onLand(g.nodes[i], g.nodes[i + 1])) { bd = d; best = i; } }
    if (best < 0) return; var e = N.s2e(g.nodes[best], g.nodes[best + 1]), y = N.X.ground + 1.2;
    try { var b = N.vbody(); if (b) { b.setTranslation({ x: e.x, y: y + 0.6, z: e.z }, true); b.setLinvel({ x: 0, y: 0, z: 0 }, true); } else { var s2 = N.sim(); if (s2.placePlayerFeet) s2.placePlayerFeet(e.x, y, e.z); else window.__game.placePlayer(e.x, y, e.z); } N.chat('You were pulled out of the water onto the nearest street.'); } catch (x) { N.say('shore: ' + x.message); }
  }
  // draw New York on the radar and the San Andreas map, next to whatever already draws there (online dots)
  function hookMaps() {
    var r = window.__RR_RADARDRAW; if (!r || !r.__nyc) { var pr = r; var nr = function (ctx, toPx, size, map) { try { N.NAV.radar(ctx, toPx); } catch (e) {} if (pr) return pr.apply(this, arguments); }; nr.__nyc = 1; window.__RR_RADARDRAW = nr; }
    var m = window.__RR_MAPDRAW; if (!m || !m.__nyc) { var pm = m; var nm = function (ctx, wx, wy, s, map, sp) { try { N.NAV.saMap(ctx, wx, wy, s); } catch (e) {} if (pm) return pm.apply(this, arguments); }; nm.__nyc = 1; window.__RR_MAPDRAW = nm; }
  }

  function loadFail(e) {
    N._loading = null; N.loadErr = e && e.message || String(e); N.say('load failed: ' + N.loadErr);
    var t = Date.now(); if (!N._lfT || t - N._lfT > 60000) { N._lfT = t; N.chat('New York could not load: ' + N.loadErr + '. Type /nyc for details.'); }
  }
  N.loadFail = loadFail;

  // ---------------- teleport into New York, and the start spot ----------------
  function spots() { return (CFG.SPOTS || []).slice(); }
  N.spots = spots;
  N.spot = function (id) { var L = spots(); for (var i = 0; i < L.length; i++) if (L[i].id === id) return L[i]; return null; };
  // where a new session starts: this device's choice (dev menu) wins over nyc-config.js
  N.spawnPref = function () {
    var c = CFG.SPAWN || {}, w = ST.spawnWorld || c.WORLD || 'san-andreas', id = ST.spawnSpot || c.SPOT || (spots()[0] && spots()[0].id);
    return { world: w, spot: id, place: N.spot(id) };
  };
  N.setSpawn = function (world, spotId) { ST.spawnWorld = world; if (spotId) ST.spawnSpot = spotId; N.saveStore(); };
  // a street spot next to a source-frame point: on the avenue 14 m uptown of the corner, nudged off any building
  function landing(sx, sz) {
    var cand = [[0, -14], [0, 14], [-14, 0], [14, 0], [0, 0]];
    for (var i = 0; i < cand.length; i++) { var x = sx + cand[i][0], z = sz + cand[i][1]; if (!N.inBld || !N.inBld(x, z)) return { x: x, z: z }; }
    return { x: sx, z: sz };
  }
  function placeAt(e, y) {
    var b = N.vbody();
    if (b) { b.setTranslation({ x: e.x, y: y + 0.8, z: e.z }, true); b.setLinvel({ x: 0, y: 0, z: 0 }, true); try { b.setAngvel({ x: 0, y: 0, z: 0 }, true); } catch (x) {} return; }
    var s0 = N.sim(); if (s0 && s0.placePlayerFeet) s0.placePlayerFeet(e.x, y + 0.2, e.z); else window.__game.placePlayer(e.x, y + 1.0, e.z);
  }
  // spot: { name, x, z } in the source frame (a SPOTS entry or a map place). Returns a promise.
  N.goto = function (spot, quiet) {
    if (!spot) return Promise.resolve(false);
    if (online()) { N.chat('Teleporting is single player only. Drive over the bridge.'); return Promise.resolve(false); }
    if (!ST.enabled) { ST.enabled = true; N.saveStore(); }
    var why = N.notReady(); if (why) { N.chat(why); return Promise.resolve(false); }
    if (!quiet) N.chat('Going to ' + spot.name + '...');
    return N.load().then(function () {
      var L = landing(spot.x, spot.z), e = N.s2e(L.x, L.z), y = N.X.ground;
      try { placeAt(e, y); } catch (x) { N.chat('Could not move you: ' + x.message); return false; }
      N.holdAt(e.x, y + 1.0, e.z);
      N.lastGoto = { name: spot.name, at: Date.now() };
      return true;
    }, function (err) { loadFail(err); return false; });
  };
  N.gotoBridge = function (force) {
    if (online()) { N.chat('Teleporting is single player only. Drive over the bridge.'); return; }
    if (!N.ready || !N.B.pts) { N.chat(status()); return; }
    var e2 = N.B.pts[N.B.pts.length - 1]; try { placeAt(e2, e2.y + 0.4); } catch (x) { N.chat('Could not move you: ' + x.message); return; }
    N.chat(N.US && N.US.enabled ? 'You are at the San Andreas end of the bridge in Las Venturas. Cross it and head east across the country to reach New York.' : 'You are at the San Andreas end of the bridge. New York is straight ahead.');
  };
  // start spot: once per page load, the first time the player is in the world
  var spawnDone = false, spawnT0 = 0;
  function spawnCheck(pos) {
    if (spawnDone) return;
    // v8.2: while the title screen (spawn globe) is up, the game has not started yet: wait
    var gm = document.getElementById('game-menu');
    if (gm && ('title' in gm.dataset || 'mobileTitle' in gm.dataset) && gm.getClientRects().length) { spawnT0 = 0; return; }
    if (!spawnT0) { spawnT0 = performance.now(); return; }
    if (performance.now() - spawnT0 < 1500) return;      // let the game finish placing the player first
    spawnDone = true; N.chat('New York v8.3 is installed (United States map). /nyc for status, dev menu: Worlds & locations to go there.'); if (online()) return;
    var sp = N.spawnPref();
    if (window.__RR_GLOBE_MENU) {                         // the title-screen globe decides, and only for a new game
      var pend = null; try { pend = JSON.parse(localStorage.getItem('rrSpawnPending') || 'null'); localStorage.removeItem('rrSpawnPending'); } catch (e) {}
      if (!pend || Date.now() - (pend.t || 0) > 15 * 60 * 1000 || pend.world !== 'new-york') return;
      sp = { world: 'new-york', spot: (CFG.SPAWN || {}).SPOT, place: N.spot((CFG.SPAWN || {}).SPOT) || sp.place || N.spot(sp.spot) };
    }
    if (sp.world !== 'new-york' || !sp.place) return;
    if (N.distToNyc(pos) < 30) return;                     // a saved game already in New York stays where it is
    if (!N.LAYER || N.LAYER.state === 'unsupported') { N.chat('You start in San Andreas: ' + (N.LAYER ? N.LAYER.status() : 'the real New York is not installed') + '.'); return; }
    // wait in San Andreas until the city is ready, then go (no teleport into an unloaded city)
    N.LAYER.request(); N.chat('Loading New York before taking you to ' + sp.place.name + '...');
    var t0 = Date.now(), iv = setInterval(function () {
      var LS = N.LAYER.state;
      if (N.cityReady() && N.loaded) { clearInterval(iv); N.goto(sp.place, true).then(function (ok) { if (ok) N.chat('You start in ' + sp.place.name + '. Pick your start on the title screen globe: Select Spawn Location.'); }); return; }
      if (!N.loaded && !N._loading) N.load().catch(loadFail);
      if (LS === 'unsupported' || LS === 'failed' || Date.now() - t0 > 240000) { clearInterval(iv); N.chat('Staying in San Andreas: ' + N.LAYER.status() + '.'); }
    }, 1000);
  }
  // New York can be entered only once the real city has loaded (WebGPU). Returns why not, or ''.
  N.cityReady = function () { return !!(N.LAYER && N.LAYER.ready()); };
  N.notReady = function () {
    var LY = N.LAYER;
    if (!LY) return 'New York is not installed on this copy of the game (slop-layer.js missing). Re-run the installer.';
    if (LY.state === 'unsupported') return 'New York cannot be opened here: ' + LY.why + '. It needs WebGPU (Chrome or Edge with graphics acceleration on).';
    if (LY.ready() && N.loaded) return '';
    if (!N.loaded && !N._loading) N.load().catch(loadFail);
    LY.request();
    return 'New York is still loading (' + (LY.ready() ? 'streets' : LY.state === 'failed' ? 'retrying after: ' + LY.why : (LY.pct || 0) + '%') + '). You can teleport there as soon as it says it is ready.';
  };

  // ---------------- /nyc command ----------------
  function online() { try { return !!(window.__RR_ONLINE && window.__RR_ONLINE.live()); } catch (e) { return false; } }
  function status() {
    if (!ST.enabled) return 'New York is off. Type /nyc on to turn it back on.';
    if (N.loadErr) return 'New York data could not load: ' + N.loadErr;
    if (!N.loaded) { var p = N.pos(); return 'New York loads when you are within ' + ((CFG.LOAD_WITHIN || 4500) / 1000) + ' km of it' + (p ? ' (you are ' + (N.distToNyc(p) / 1000).toFixed(1) + ' km away)' : '') + '. Head south from Santa Maria Beach.'; }
    if (!N.ready && N.setupWhy) return 'New York data is loaded, ' + N.setupWhy + '.';
    var st = N.S.stats || {}, e = N.B.end ? N.e2gta(N.B.end) : null;
    return 'New York: ' + (N.ready ? 'loaded' : 'starting') + ', quality ' + (st.preset || '?') + ', ' + (st.detail || 0) + ' areas in full detail, ' + (st.tall || 0) + ' skyline areas, ' + (st.trees || 0) + ' with trees, ' + (st.cols || 0) + ' with building collision. Bridge ' + (N.B.built ? 'up' : 'NOT built') + (e ? ', San Andreas end at ' + e.x.toFixed(0) + ', ' + e.y.toFixed(0) + ' (' + N.B.end.src + ')' : '') + '.' + (N.NAV.where ? ' You are in: ' + N.NAV.where + '.' : '');
  }
  function layerText() { return N.LAYER ? ' ' + N.LAYER.status() + '.' : ''; }
  N.statusText = function () { return status() + layerText() + saText(); };
  function saText() { return window.__RR_SAOFF ? ' San Andreas is unloaded while you are here.' : ''; }
  function cmd(a) {
    var c = (a[0] || '').toLowerCase(), rest = a.slice(1).join(' ');
    if (!c || c === 'status') return N.chat(N.statusText());
    if (c === 'load') { if (!N.LAYER) return N.chat(N.notReady()); N.LAYER.request(); if (!N.loaded && !N._loading) N.load().catch(loadFail); return N.chat(N.LAYER.status() + '.'); }
    if (c === 'on' || c === 'off') { ST.enabled = c === 'on'; N.saveStore(); if (!ST.enabled) teardown(); return N.chat('New York turned ' + c + '.' + (c === 'off' ? ' San Andreas runs exactly as before.' : '')); }
    if (c === 'quality') { var q = (a[1] || '').toLowerCase(); if (['low', 'medium', 'high', 'auto'].indexOf(q) < 0) return N.chat('Use /nyc quality low, medium, high or auto. Now: ' + N.S.preset().name + '.'); ST.quality = q; N.saveStore(); N.S.unloadAll(); return N.chat('New York quality set to ' + q + '.'); }
    if (c === 'map') { if (!N.loaded) return N.chat(status()); return N.NAV.toggleMap(true); }
    if (c === 'places') { if (!N.loaded) return N.chat(status()); return N.chat('Places: ' + N.NAV.places().map(function (p) { return p.name; }).join(', ') + '.'); }
    if (c === 'route') {
      if (!N.loaded) return N.chat(status());
      if (!rest || rest === 'clear') { N.NAV.clearRoute(); return N.chat('Route cleared.'); }
      var p = N.NAV.find(rest); if (!p) return N.chat('No place called "' + rest + '". Type /nyc places.');
      return N.chat(N.NAV.routeTo({ x: p.x, z: p.z }, p.name));
    }
    if (c === 'bridge') {
      if (!N.ready) return N.chat(status());
      if (a[1] === 'here') {
        var pos = N.pos(); if (!pos) return; var gy = N.groundAt(pos.x, pos.y + 3, pos.z, 20);
        if (N.distToNyc(pos) < 200) return N.chat('Stand on a San Andreas road (not in New York) and try again.');
        ST.usBridgeEnd = { x: pos.x, y: gy != null ? gy : pos.y - (pos.car ? 0.7 : 0.9), z: pos.z, src: 'set by you' }; N.saveStore(); N.B.build();
        return N.chat('The bridge now lands where you stand. /nyc bridge reset goes back to the automatic landing.');
      }
      if (a[1] === 'reset') { delete ST.usBridgeEnd; N.saveStore(); N.B.searched = false; N.B.tries = 0; N.B.build(); return N.chat('Bridge landing reset; it is found again when you are near the San Andreas end.'); }
      return N.chat('Use /nyc bridge here (stand on the San Andreas road it should start from) or /nyc bridge reset.');
    }
    if (c === 'go') {
      if (rest) { var sp2 = N.spot(rest) || (function () { var q = rest.toLowerCase(); return spots().filter(function (x) { return x.name.toLowerCase().indexOf(q) >= 0 || x.id.indexOf(q) >= 0; })[0]; })();
        if (!sp2 && N.loaded) { var pl = N.NAV.find(rest); if (pl) sp2 = { name: pl.name, x: pl.x, z: pl.z }; }
        if (!sp2) return N.chat('No spot called "' + rest + '". Try /nyc go harlem, /nyc go times square, or open the dev menu: Worlds & locations.');
        N.goto(sp2); return; }
      N.gotoBridge(); return;
    }
    if (c === 'look' || c === 'city') {
      var lv = (a[1] || '').toLowerCase(), LY = N.LAYER;
      if (!LY) return N.chat(N.notReady());
      if (lv === 'quality') { var lq = (a[2] || '').toLowerCase(); if (!LY.setQuality(lq)) return N.chat('Use /nyc city quality low, medium, high or auto.'); return N.chat('New York quality: ' + lq + '.'); }
      if (lv === 'time') { var tv = (a[2] || '').toLowerCase(); if (['game', 'golden', 'midday', 'twilight', 'midnight'].indexOf(tv) < 0) return N.chat('Use /nyc city time game, golden, midday, twilight or midnight.'); LY.setTime(tv); return N.chat('New York lighting: ' + tv + '.'); }
      return N.chat(LY.status() + '. Use /nyc city quality low|medium|high|auto, /nyc city time game|golden|midday|twilight|midnight.');
    }
    if (c === 'depth') { if (!N.LAYER) return N.chat(N.notReady()); var v = (a[1] || '').toLowerCase(); N.LAYER.depthOff = v === 'off' ? true : v === 'on' ? false : !N.LAYER.depthOff; return N.chat('City depth ' + (N.LAYER.depthOff ? 'off: CJ sorts against the rough city again.' : 'on: CJ sorts against every step, kiosk and bench.')); }
    if (c === 'peds' || c === 'people') { if (!N.LAYER || !N.LAYER.pedsCmd) return N.chat('People need the New York city layer.'); return N.chat(N.LAYER.pedsCmd(a && a[1])); }
    if (c === 'interiors' || c === 'inside') { if (!N.INT) return N.chat('Interiors are off.'); if (a && a[1] === 'leave' && N.INT.active) { N.INT.leave(); return; } if (a && a[1] === 'light' && N.INT.setLight) return N.chat(N.INT.setLight(a[2])); if (a && a[1] === 'signs' && N.INT.signs) return N.chat(N.INT.signs(a[2])); return N.chat(N.INT.status() + ' Brightness: /nyc interiors light 0.3-1.2. Building signs: /nyc interiors signs on|off.'); }
    if (c === 'ads') { if (!N.LAYER || !N.LAYER.adStatus) return N.chat(N.notReady()); return N.chat(N.LAYER.adStatus()); }
    if (c === 'peek') { if (!N.LAYER || !N.LAYER.peek) return N.chat(N.notReady()); return N.chat(N.LAYER.peek()); }
    if (c === 'debug') { CFG.DEBUG = !CFG.DEBUG; return N.chat('NYC log: ' + N.log.slice(-8).join(' | ')); }
    N.chat('Use /nyc, /nyc on|off, /nyc map, /nyc places, /nyc route <place>|clear, /nyc quality low|medium|high|auto, /nyc load, /nyc city quality|time, /nyc bridge here|reset, /nyc go [harlem, times square, ...], /nyc peek, /nyc depth on|off, /nyc ads, /nyc debug.');
  }
  window.__RR_EXTCMDS = window.__RR_EXTCMDS || {};
  window.__RR_EXTCMDS.nyc = { args: '[on|off|map|places|route <place>|quality|load|city|bridge here|go [spot]]', help: 'New York City: status, map (N), GPS routes, settings', fn: cmd };

  setInterval(function () { try { tick(); } catch (e) { if (!N._err) { N._err = 1; N.say('tick: ' + e.message); } } }, 250);
})();
