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
    if (!N._cullT || t - N._cullT > 2000) { N._cullT = t; try { if (window.__RR_CULLTREE) { window.__RR_CULLTREE(N.root); var us = N.scene() && N.scene().getObjectByName('RR_US'); if (us) window.__RR_CULLTREE(us); } } catch (e) {} } // v9.8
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
    spawnDone = true; N._spawnChecked = true; N.chat('New York v8.3 is installed (United States map). /nyc for status, dev menu: Worlds & locations to go there.'); if (online()) return;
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
    N.LAYER.request(); N.chat('Loading New York before taking you to ' + sp.place.name + '...'); N._startTrip = true;
    var t0 = Date.now(), iv = setInterval(function () {
      var LS = N.LAYER.state;
      if (N.cityReady() && N.loaded) { clearInterval(iv); N.goto(sp.place, true).then(function (ok) { N._startTrip = false; if (N.LOADSCREEN) N.LOADSCREEN.rehold(); if (ok) N.chat('You start in ' + sp.place.name + '. Pick your start on the title screen globe: Select Spawn Location.'); }); return; }
      if (!N.loaded && !N._loading) N.load().catch(loadFail);
      if (LS === 'unsupported' || LS === 'failed' || Date.now() - t0 > 240000) { clearInterval(iv); N._startTrip = false; N.chat('Staying in San Andreas: ' + N.LAYER.status() + '.'); }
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
    if (c === 'loading') return N.chat(N.LOADSCREEN ? N.LOADSCREEN.cmd((a[1] || '').toLowerCase()) : 'No loading screen in this build.');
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
    if (c === 'traffic' || c === 'cars') { if (!N.LAYER || !N.LAYER.trafficCmd) return N.chat('Traffic needs the New York city layer.'); return N.chat(N.LAYER.trafficCmd(a.slice(1).join(' '))); }
    if (c === 'cops' || c === 'police' || c === 'wanted') { if (!N.LAYER || !N.LAYER.copsCmd) return N.chat('New York police need the New York city layer.'); return N.chat(N.LAYER.copsCmd(a.slice(1).join(' '))); }
    if (c === 'perf') { if (!N.LAYER || !N.LAYER.perfText) return N.chat(N.notReady()); return N.chat(N.LAYER.perfText()); }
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

/* ===== v9.3 cull distance fog, view / object render distance, NPC and traffic density ===== */
(function () {
  'use strict';
  if (window.__RR_DIST) return;
  // v9.8: the cull circle follows you. Auto (default): 185 m in the dense city, 200 m in the bigger, open areas (parks,
  // waterfront, the low-rise neighbourhoods on the sides, San Andreas, the highway). Nothing is drawn or kept loaded
  // past it, and the fog ends just inside it so nothing ever pops in at the edge. /dist cull <m> fixes it by hand.
  var KEY = 'rr.dist', D = { cull: 185, objects: 400, peds: 1, cars: 1, fog: true, drivers: true, auto: true, cullAuto: true, cullCity: 185, cullOpen: 200, cullMan: 185 };
  try { var s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s) { for (var k in D) if (s[k] !== undefined && k !== 'cull') D[k] = s[k]; if (s.v98 !== 1) { D.cullAuto = true; D.objects = 400; } } } catch (e) {}
  function clamp() {
    D.cullCity = Math.max(100, Math.min(400, Math.round(+D.cullCity || 185))); D.cullOpen = Math.max(100, Math.min(400, Math.round(+D.cullOpen || 200)));
    D.cullMan = Math.max(100, Math.min(400, Math.round(+D.cullMan || 185))); D.cullAuto = D.cullAuto !== false;
    D.cull = Math.max(100, Math.min(400, Math.round(+D.cull || D.cullCity)));
    D.objects = Math.max(50, Math.min(400, Math.round(+D.objects || 400)));
    D.peds = Math.max(0, Math.min(2, +D.peds)); if (!isFinite(D.peds)) D.peds = 1;
    D.cars = Math.max(0, Math.min(2, +D.cars)); if (!isFinite(D.cars)) D.cars = 1;
    D.fog = D.fog !== false; D.drivers = D.drivers !== false; D.auto = D.auto !== false;
  }
  clamp();
  function save() { try { var o = {}; for (var k in D) if (typeof D[k] !== 'function' && k !== 'cull' && k[0] !== '_') o[k] = D[k]; o.v98 = 1; localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) {} }
  // the game's fog: ends at the cull distance (and the camera sees no further), GTA IV style thick from ~30 %
  window.__RR_FOGFN = function (start, end) {
    // v9.8: the fog is solid a few metres inside the cull circle, so whatever is culled at the edge is already hidden
    var c = Math.max(60, D.cull - 6), ok = start >= 0 && end > Math.max(0.08, start);
    var e2 = ok ? Math.min(end, c) : c, s2;
    if (D.fog) s2 = Math.min(ok ? start : e2 * 0.35, e2 * 0.35); else s2 = e2 * 0.97;
    return { start: Math.max(0, s2), end: Math.max(s2 + 1, e2) };
  };
  // object (LOD) draw distance: only ever lowered below the player's own Display setting
  function applyDraw() {
    try {
      var api = window.__WG_API, g = window.__RR_GFX && window.__RR_GFX.get && window.__RR_GFX.get(); if (!api || !api.setDrawScale) return;
      var mine = g && isFinite(g.drawDistance) ? g.drawDistance : 70, want = 70 * Math.min(D.objects, D.cull) / 400; D._drawAt = D.cull;
      if (want < mine) api.setDrawScale(want / 70); else if (D._lowered) api.setDrawScale(mine / 70);
      D._lowered = want < mine;
    } catch (e) {}
  }
  var api = window.__RR_DIST = D;
  D.set = function (k, v) {
    if (k === 'cull') { if (v === 'auto' || v === true || v === 'on') { D.cullAuto = true; } else { if (!isFinite(+v)) return false; D.cullAuto = false; D.cullMan = +v; D.cull = +v; } clamp(); save(); applyDraw(); return true; }
    if (!(k in D) || typeof D[k] === 'function') return false; D[k] = typeof D[k] === 'boolean' ? (v === true || v === 'on' || v === 'true' || v === 1) : +v; clamp(); save(); applyDraw(); return true;
  };
  // the bigger, open areas get the wider circle
  function bigArea(p) {
    var N = window.RRNYC; if (!N || !p) return true;
    try {
      if (!N.distToNyc || N.distToNyc(p) > 60) return true;              // San Andreas, the highway, the land between
      var sp = N.e2s(p.x, p.z);
      if (N.D && N.D.where && N.D.where(sp)) return true;                 // the low-rise neighbourhoods on the sides
      var L = N.LAYER; if (L && L.densityE) { var n = L.densityE(p.x, p.z, 110); if (n != null) return n < 8; } // parks, piers, the waterfront
    } catch (e) {}
    return false;
  }
  D.big = false;
  D.target = function () { return D.cullAuto ? (D.big ? D.cullOpen : D.cullCity) : D.cullMan; };
  setInterval(function () {
    try {
      var N = window.RRNYC, p = N && N.pos && N.pos(); if (!D._bt || performance.now() - D._bt > 1000) { D._bt = performance.now(); D.big = bigArea(p); }
      var t = D.target(); if (t !== D.cull) { D.cull = D.cull < t ? Math.min(t, D.cull + 4) : Math.max(t, D.cull - 4); }
      if (D._drawAt == null || Math.abs(D._drawAt - D.cull) >= 10) applyDraw();
    } catch (e) {}
  }, 250);
  D.cull = D.target();
  // v9.8: things past the cull circle are not drawn. Our own buildings and props get a per-pixel cut (their meshes are
  // big merged chunks, so a chunk that reaches into the circle would otherwise show its far end through the fog);
  // flat ground and water keep drawing so the fogged horizon stays whole.
  var CU = { value: 185 };
  window.__RR_CULLU = CU;
  window.__RR_CULLMAT = function (m) {
    if (!m || m.__rrCull || m.isShaderMaterial || m.isRawShaderMaterial || m.isLineBasicMaterial || m.isPointsMaterial || m.isSpriteMaterial) return m;
    m.__rrCull = true; var prev = m.onBeforeCompile;
    m.onBeforeCompile = function (sh, r) {
      try { if (prev) prev.call(this, sh, r); } catch (e) {}
      if (sh.vertexShader.indexOf('#include <project_vertex>') < 0 || sh.fragmentShader.indexOf('void main() {') < 0) return;
      sh.uniforms.rrCullD = CU;
      sh.vertexShader = 'varying float rrCullZ;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n\trrCullZ = length(mvPosition.xyz);');
      sh.fragmentShader = 'uniform float rrCullD;\nvarying float rrCullZ;\n' + sh.fragmentShader.replace('void main() {', 'void main() {\n\tif (rrCullZ > rrCullD) discard;');
    };
    var pk = m.customProgramCacheKey; m.customProgramCacheKey = function () { return (pk ? pk.call(this) : '') + '|rrcull'; };
    m.needsUpdate = true; return m;
  };
  // walk a group and cut the meshes that stand up (buildings, props, poles), never the flat ground
  window.__RR_CULLTREE = function (root) {
    if (!root || !root.traverse) return 0; var n = 0;
    root.traverse(function (o) {
      if (!o.isMesh || o.__rrCullSeen || !o.geometry) return; o.__rrCullSeen = true;
      if (o.userData && o.userData.rrNoCull) return;
      if (/land|water|ocean|sea|floor|ground|terrain|river|harbou?r|HIGHWAY$/i.test(o.name || '')) return;
      try { var g = o.geometry; if (!g.boundingBox) g.computeBoundingBox(); var bb = g.boundingBox; if (bb && bb.max.y - bb.min.y < 1.2 && !o.isInstancedMesh) return; } catch (e) { return; }
      (Array.isArray(o.material) ? o.material : [o.material]).forEach(function (m) { if (m && !m.__rrCull) { window.__RR_CULLMAT(m); n++; } });
    });
    return n;
  };
  // San Andreas' own map: pieces past the circle move to a layer the camera doesn't draw
  var SAC = { list: [], at: 0, off: 0, on: true };
  D.saCull = SAC;
  function saCullTick() {
    var Rw = null; try { Rw = window.__RR_WORLD && window.__RR_WORLD(); } catch (e) {}
    var root = Rw && Rw.root, N = window.RRNYC, p = N && N.pos && N.pos(); if (!root || !p) return;
    var now = performance.now();
    if (!SAC.on || !root.visible) { if (SAC.off) { SAC.list.forEach(function (it) { if (it.out) { it.o.layers.mask = it.mask; it.out = false; } }); SAC.off = 0; } return; }
    if (now - SAC.at > 5000) { // (re)collect the pieces with bounds once in a while: the game streams its map
      SAC.at = now; var seen = new Set(SAC.list.map(function (it) { return it.o; })), keep = [];
      SAC.list.forEach(function (it) { if (it.o.parent) keep.push(it); else if (it.out) it.o.layers.mask = it.mask; });
      root.traverse(function (o) {
        if (seen.has(o) || !(o.isMesh || o.isInstancedMesh || o.isBatchedMesh) || !o.geometry || o.frustumCulled === false) return;
        try {
          var g = o.geometry; if (o.isInstancedMesh) { if (!o.boundingSphere) o.computeBoundingSphere(); } else if (!g.boundingSphere) g.computeBoundingSphere();
          var bs = (o.isInstancedMesh ? o.boundingSphere : g.boundingSphere); if (!bs || !isFinite(bs.radius)) return;
          var bb = g.boundingBox || (g.computeBoundingBox(), g.boundingBox); if (bb && bb.max.y - bb.min.y < 1.5 && bs.radius > 60) return; // flat ground tiles stay
          o.updateWorldMatrix(true, false); var c = bs.center.clone().applyMatrix4(o.matrixWorld), sc = o.matrixWorld.getMaxScaleOnAxis ? o.matrixWorld.getMaxScaleOnAxis() : 1, r = bs.radius * sc;
          if (r > 700) return; keep.push({ o: o, x: c.x, y: c.y, z: c.z, r: r, mask: o.layers.mask, out: false });
        } catch (e) {}
      });
      SAC.list = keep;
    }
    var lim = D.cull + 4, off = 0;
    for (var i = 0; i < SAC.list.length; i++) {
      var it = SAC.list[i], d = Math.hypot(it.x - p.x, it.y - p.y, it.z - p.z) - it.r, out = it.out ? d > lim - 6 : d > lim;
      if (out !== it.out) { it.out = out; if (out) { it.mask = it.o.layers.mask; it.o.layers.set(30); } else it.o.layers.mask = it.mask; }
      if (out) off++;
    }
    SAC.off = off;
  }
  setInterval(function () { try { CU.value = D.cull; saCullTick(); } catch (e) { if (!SAC._e) { SAC._e = 1; try { window.RRNYC.say('sa cull: ' + e.message); } catch (e2) {} } } }, 400);
  D.text = function () { return 'Cull/fog circle ' + D.cull + ' m (' + (D.cullAuto ? 'auto: ' + D.cullCity + ' m in the city, ' + D.cullOpen + ' m in open areas' + (D.big ? ', open area now' : '') : 'fixed') + '), object distance ' + D.objects + ' m, people x' + D.peds.toFixed(2) + ', traffic x' + D.cars.toFixed(2) + ', fog ' + (D.fog ? 'on' : 'off') + ', auto performance ' + (D.auto ? 'on' : 'off') + ', drivers ' + (D.drivers ? 'on' : 'off'); };
  var t = 0, iv = setInterval(function () { if (window.__WG_API && window.__RR_GFX) { applyDraw(); if (++t > 3) clearInterval(iv); } }, 3000);
  // /dist command
  function cmd(a) {
    a = (a || []).map(String); var chat = function (m) { try { if (window.__RR_CHATLINE) return window.__RR_CHATLINE('info', 'Distance', m); } catch (e) {} };
    var k = (a[0] || '').toLowerCase(), v = a[1];
    var map = { cull: 'cull', fog: 'fog', view: 'cull', objects: 'objects', object: 'objects', peds: 'peds', people: 'peds', npcs: 'peds', cars: 'cars', traffic: 'cars', vehicles: 'cars', drivers: 'drivers', auto: 'auto', perf: 'auto' };
    if (k === 'city' && v != null) { D.set('cullCity', v); return chat(D.text()); }
    if (k === 'open' && v != null) { D.set('cullOpen', v); return chat(D.text()); }
    if (map[k] && v != null) { D.set(map[k], (map[k] === 'fog' || map[k] === 'drivers' || map[k] === 'auto') ? (v === 'on') : v); return chat(D.text()); }
    chat(D.text() + '. Change: /dist cull auto|100-400, /dist city 100-400 and /dist open 100-400 (auto circle sizes), /dist objects 50-400, /dist peds 0-2, /dist cars 0-2, /dist fog on|off, /dist drivers on|off, /dist auto on|off (or the dev menu, "Distance & density").');
  }
  window.__RR_EXTCMDS = window.__RR_EXTCMDS || {};
  window.__RR_EXTCMDS.dist = { args: '[cull|objects|peds|cars <n>|fog on|off]', help: 'Cull distance fog, object render distance, NPC and traffic density', fn: cmd };
})();

/* ===== v9.2 custom player models: /skin (load your own rigged .glb) ===== */
(function () {
  'use strict';
  if (window.__RR_SKIN) return;
  var S = window.__RR_SKIN = { active: null, mode: 'auto', height: 1.8, info: '' };
  function chat(m) { try { if (window.__RR_CHATLINE) return window.__RR_CHATLINE('info', 'Skin', m); } catch (e) {} try { console.log('[skin] ' + m); } catch (e) {} }
  function RR() { return window.__RR || {}; }
  function THREE() { return RR().THREE || window.THREE; }
  function native() { var r = RR().render; return r && r.nativeCharacter; }
  function scene() { var r = RR().render; return (r && r.scene) || (window.__WG_API && window.__WG_API.scene); }

  /* ---- IndexedDB storage ---- */
  function db() { return new Promise(function (ok, no) { var q = indexedDB.open('rr-skins', 1); q.onupgradeneeded = function () { q.result.createObjectStore('skins', { keyPath: 'name' }); }; q.onsuccess = function () { ok(q.result); }; q.onerror = function () { no(q.error); }; }); }
  function tx(mode, fn) { return db().then(function (d) { return new Promise(function (ok, no) { var t = d.transaction('skins', mode), st = t.objectStore('skins'), r = fn(st); t.oncomplete = function () { ok(r && r.result); }; t.onerror = function () { no(t.error); }; }); }); }
  S.list = function () { return tx('readonly', function (s) { return s.getAll(); }).then(function (a) { return (a || []).map(function (x) { return x.name; }); }); };
  S.save = function (name, buf) { return tx('readwrite', function (s) { return s.put({ name: name, data: buf, at: Date.now() }); }); };
  S.get = function (name) { return tx('readonly', function (s) { return s.get(name); }); };
  S.del = function (name) { return tx('readwrite', function (s) { return s.delete(name); }); };

  /* ---- bone name matching (works for Mixamo, Blender/Rigify-ish, SA frames) ---- */
  function norm(n) { n = String(n || '').toLowerCase(); n = n.split(/[:|]/).pop(); return n.replace(/mixamorig|bip01|bip001|def-|def_|armature/g, '').replace(/[^a-z0-9]/g, ''); }
  function sides(bases, s) { var L = s === 'l' ? ['left', 'l'] : ['right', 'r'], out = []; bases.forEach(function (b) { L.forEach(function (p) { out.push(p + b, b + p); }); }); return out; }
  var KEYS = {
    hips: ['hips', 'pelvis', 'hip'], spine: ['spine', 'spine0', 'spine01', 'abdomen'], chest: ['spine2', 'chest', 'spine02', 'upperchest', 'spine1', 'spine03'],
    neck: ['neck', 'neck01', 'neck1'], head: ['head']
  };
  [['l', 'l'], ['r', 'r']].forEach(function (x) {
    var s = x[0];
    KEYS[s + 'clav'] = sides(['shoulder', 'clavicle', 'collar'], s); KEYS[s + 'up'] = sides(['arm', 'upperarm', 'uparm'], s);
    KEYS[s + 'fore'] = sides(['forearm', 'lowerarm', 'elbow'], s); KEYS[s + 'hand'] = sides(['hand', 'wrist'], s);
    KEYS[s + 'thigh'] = sides(['upleg', 'thigh', 'upperleg'], s); KEYS[s + 'calf'] = sides(['leg', 'calf', 'lowerleg', 'shin', 'knee'], s);
    KEYS[s + 'foot'] = sides(['foot', 'ankle'], s); KEYS[s + 'toe'] = sides(['toebase', 'toe', 'toe0', 'ball', 'toes'], s);
  });
  var SA_IDS = { 1: 'hips', 2: 'spine', 3: 'chest', 4: 'neck', 5: 'head', 21: 'rclav', 22: 'rup', 23: 'rfore', 24: 'rhand', 31: 'lclav', 32: 'lup', 33: 'lfore', 34: 'lhand', 41: 'lthigh', 42: 'lcalf', 43: 'lfoot', 44: 'ltoe', 51: 'rthigh', 52: 'rcalf', 53: 'rfoot', 54: 'rtoe' };
  function mapBones(root, useIds) {
    var byName = {}, m = {};
    root.traverse(function (o) { var n = norm(o.name); if (n && !byName[n] && !o.isMesh) byName[n] = o; if (useIds) { var id = o.userData && o.userData.boneId != null ? o.userData.boneId : o.boneId; if (id != null && SA_IDS[id] && !m[SA_IDS[id]]) m[SA_IDS[id]] = o; } });
    Object.keys(KEYS).forEach(function (k) { if (m[k]) return; var c = KEYS[k]; for (var i = 0; i < c.length; i++) if (byName[c[i]]) { m[k] = byName[c[i]]; break; } });
    return m;
  }
  S.mapBones = mapBones; S.norm = norm;

  var CHAINS = [['spine', 'chest'], ['neck', 'head'], ['lclav', 'lup'], ['lup', 'lfore'], ['lfore', 'lhand'], ['rclav', 'rup'], ['rup', 'rfore'], ['rfore', 'rhand'], ['lthigh', 'lcalf'], ['lcalf', 'lfoot'], ['lfoot', 'ltoe'], ['rthigh', 'rcalf'], ['rcalf', 'rfoot'], ['rfoot', 'rtoe']];

  /* ---- build a custom character from GLB data ---- */
  function build(buf, name) {
    var T = THREE(), Loader = RR().GLTFLoader;
    if (!T || !Loader) return Promise.reject(new Error('game not ready yet'));
    return new Promise(function (ok, no) {
      try { new Loader().parse(buf, '', function (g) { ok(g); }, function (e) { no(e instanceof Error ? e : new Error('not a valid .glb/.gltf file')); }); } catch (e) { no(e); }
    }).then(function (g) {
      var model = g.scene || (g.scenes && g.scenes[0]); if (!model) throw new Error('file has no scene');
      var holder = new T.Group(); holder.name = 'rr-custom-skin'; holder.add(model);
      var lit = false, sc = scene(); if (sc) sc.traverse(function (o) { if (o.isLight) lit = true; });
      var skinned = 0;
      model.traverse(function (o) {
        if (!o.isMesh) return; o.frustumCulled = false; o.castShadow = true; if (o.isSkinnedMesh) skinned++;
        if (!lit) { var mats = Array.isArray(o.material) ? o.material : [o.material]; var nm = mats.map(function (mt) { if (!mt) return mt; var b = new T.MeshBasicMaterial({ map: mt.map || null, color: mt.color ? mt.color.clone().multiplyScalar(0.9) : 0xdddddd, transparent: !!mt.transparent, alphaTest: mt.alphaTest || 0, side: mt.side }); return b; }); o.material = Array.isArray(o.material) ? nm : nm[0]; }
      });
      model.updateMatrixWorld(true);
      var box = new T.Box3().setFromObject(model), h = Math.max(0.1, box.max.y - box.min.y);
      var bones = mapBones(model, false);
      var c = { name: name, holder: holder, model: model, bones: bones, clips: g.animations || [], skinned: skinned, rawH: h, minY: box.min.y, rest: {} };
      // rest pose (model space, before any holder transform)
      Object.keys(bones).forEach(function (k) { var b = bones[k]; c.rest[k] = { q: b.quaternion.clone(), p: b.position.clone(), wq: b.getWorldQuaternion(new T.Quaternion()), wp: b.getWorldPosition(new T.Vector3()) }; });
      if (c.rest.hips) c.restHipH = c.rest.hips.wp.y - box.min.y;
      if (c.clips.length) { c.mixer = new T.AnimationMixer(model); c.actions = {}; c.clips.forEach(function (cl) { c.actions[cl.name.toLowerCase()] = c.mixer.clipAction(cl); }); }
      return c;
    });
  }

  /* ---- per-frame pose copy ---- */
  var V = {}, Qs = {};
  function tmp() { var T = THREE(); if (V.a) return; ['a', 'b', 'c', 'd', 'e', 'f', 'g'].forEach(function (k) { V[k] = new T.Vector3(); }); ['a', 'b', 'c', 'd'].forEach(function (k) { Qs[k] = new T.Quaternion(); }); V.m = new T.Matrix4(); }
  function basisQ(up, right, out) {
    var T = THREE(); var u = up.clone().normalize(), r = right.clone().sub(u.clone().multiplyScalar(right.dot(u))).normalize(), f = new T.Vector3().crossVectors(r, u);
    return out.setFromRotationMatrix(new T.Matrix4().makeBasis(r, u, f));
  }
  function setWorldQ(bone, wq) { var T = THREE(); var pq = bone.parent ? bone.parent.getWorldQuaternion(new T.Quaternion()) : new T.Quaternion(); bone.quaternion.copy(pq.invert().multiply(wq)); bone.updateMatrixWorld(true); }

  function frame(dt) {
    var c = S.active; if (!c) return;
    var nc = native(); if (!nc || !nc.root) return;
    var T = THREE(); tmp();
    if (c.nativeRoot !== nc.root) { c.nativeRoot = nc.root; c.nb = mapBones(nc.root, true); c.hidden = []; c.saHipH = 0.95; S.info = Object.keys(c.nb).length + ' game bones, ' + Object.keys(c.bones).length + ' model bones'; }
    var sc = scene(); if (sc && c.holder.parent !== sc) sc.add(c.holder);
    // hide the native body meshes (they may be re-shown by the game, so do it every frame)
    nc.root.traverse(function (o) { if (o.isMesh && o.visible) { o.visible = false; if (c.hidden.indexOf(o) < 0) c.hidden.push(o); } });
    var vis = true; for (var p = nc.root; p; p = p.parent) if (p.visible === false) { vis = false; break; }
    c.holder.visible = vis; if (!vis) return;
    nc.root.updateMatrixWorld(true);
    var nb = c.nb, useCopy = (S.mode === 'copy' || (S.mode === 'auto')) && nb.hips && nb.lthigh && nb.rthigh && nb.spine && Object.keys(nb).length >= 10 && c.bones.hips && c.bones.lthigh && c.bones.rthigh;
    var P = {}; Object.keys(nb).forEach(function (k) { P[k] = nb[k].getWorldPosition(new T.Vector3()); });
    var rootPos = nc.root.getWorldPosition(V.a);
    var scale = S.height / c.rawH; c.holder.scale.setScalar(scale);
    if (useCopy) {
      // facing
      var right = new T.Vector3().subVectors(P.rthigh, P.lthigh); if (P.rup && P.lup) right.add(new T.Vector3().subVectors(P.rup, P.lup)); right.y = 0;
      var gr = new T.Vector3().subVectors(c.rest.rthigh.wp, c.rest.lthigh.wp); if (c.rest.rup && c.rest.lup) gr.add(new T.Vector3().subVectors(c.rest.rup.wp, c.rest.lup.wp));
      var yaw = Math.atan2(gr.z, gr.x) - Math.atan2(right.z, right.x);
      c.holder.quaternion.setFromAxisAngle(new T.Vector3(0, 1, 0), yaw);
      var feetY = Math.min(P.lfoot ? P.lfoot.y : P.hips.y - 0.9, P.rfoot ? P.rfoot.y : P.hips.y - 0.9) - 0.08;
      var hh = P.hips.y - feetY; if (hh > c.saHipH) c.saHipH += (hh - c.saHipH) * 0.05;
      c.holder.position.set(P.hips.x, feetY - c.minY * scale, P.hips.z);
      // reset to rest
      Object.keys(c.bones).forEach(function (k) { c.bones[k].quaternion.copy(c.rest[k].q); });
      c.bones.hips.position.copy(c.rest.hips.p);
      c.holder.updateMatrixWorld(true);
      // hips position (keeps crouch/sit height)
      var k = (c.restHipH * scale) / Math.max(0.3, c.saHipH);
      var tgt = new T.Vector3(P.hips.x, feetY + hh * k, P.hips.z);
      if (c.bones.hips.parent) { c.bones.hips.parent.worldToLocal(tgt); c.bones.hips.position.copy(tgt); }
      // hips orientation
      var saB = basisQ(new T.Vector3().subVectors(P.spine, P.hips), new T.Vector3().subVectors(P.rthigh, P.lthigh), new T.Quaternion());
      var glUp = c.rest.spine ? new T.Vector3().subVectors(c.rest.spine.wp, c.rest.hips.wp) : new T.Vector3(0, 1, 0);
      var glB = basisQ(glUp, new T.Vector3().subVectors(c.rest.rthigh.wp, c.rest.lthigh.wp), new T.Quaternion());
      setWorldQ(c.bones.hips, saB.multiply(glB.invert()).multiply(c.rest.hips.wq));
      // limbs: swing each bone toward the game's bone direction
      CHAINS.forEach(function (ch) {
        var b = c.bones[ch[0]], cb = c.bones[ch[1]]; if (!b || !cb || !P[ch[0]] || !P[ch[1]]) return;
        var dsa = new T.Vector3().subVectors(P[ch[1]], P[ch[0]]); if (dsa.lengthSq() < 1e-8) return; dsa.normalize();
        var dc = new T.Vector3().subVectors(cb.getWorldPosition(new T.Vector3()), b.getWorldPosition(new T.Vector3())); if (dc.lengthSq() < 1e-10) return; dc.normalize();
        var q = new T.Quaternion().setFromUnitVectors(dc, dsa);
        setWorldQ(b, q.multiply(b.getWorldQuaternion(new T.Quaternion())));
      });
    } else {
      // no usable game skeleton: follow position and heading, play the model's own clips
      var last = c.lastPos || rootPos.clone(); var sp = Math.hypot(rootPos.x - last.x, rootPos.z - last.z) / Math.max(dt, 1e-3); c.lastPos = rootPos.clone();
      if (sp > 0.05) c.yaw = Math.atan2(rootPos.x - last.x, rootPos.z - last.z);
      c.holder.position.set(rootPos.x, rootPos.y - 0.95 - c.minY * scale, rootPos.z);
      c.holder.quaternion.setFromAxisAngle(new T.Vector3(0, 1, 0), c.yaw || 0);
      if (c.mixer) {
        var want = sp > 4 ? ['run', 'sprint', 'jog', 'walk'] : sp > 0.4 ? ['walk', 'jog', 'run'] : ['idle', 'stand', 'breath'];
        var pick = null; for (var i = 0; i < want.length && !pick; i++) for (var n in c.actions) if (n.indexOf(want[i]) >= 0) { pick = c.actions[n]; break; }
        if (!pick) pick = c.actions[Object.keys(c.actions)[0]];
        if (pick !== c.cur) { if (c.cur) c.cur.fadeOut(0.2); pick.reset().fadeIn(0.2).play(); c.cur = pick; }
        c.mixer.update(dt);
      }
    }
  }
  S.frame = frame;

  var lastT = 0;
  function loop(t) { requestAnimationFrame(loop); var dt = lastT ? Math.min(0.1, (t - lastT) / 1000) : 0.016; lastT = t; try { frame(dt); } catch (e) { if (!S._err) { S._err = 1; chat('model error: ' + e.message); } } }
  requestAnimationFrame(loop);

  function unload() {
    var c = S.active; if (!c) return; S.active = null;
    if (c.holder.parent) c.holder.parent.remove(c.holder);
    (c.hidden || []).forEach(function (o) { o.visible = true; });
    c.model.traverse(function (o) { if (o.isMesh) { try { o.geometry.dispose(); } catch (e) {} } });
  }
  S.use = function (name) {
    return S.get(name).then(function (rec) {
      if (!rec) throw new Error('no saved model called "' + name + '"');
      return build(rec.data, name);
    }).then(function (c) {
      unload(); S.active = c; S._err = 0;
      try { localStorage.setItem('rr.skin', JSON.stringify({ glb: name, h: S.height, mode: S.mode })); } catch (e) {}
      var msg = 'Now playing as ' + name + '.';
      if (!c.bones.hips || !c.bones.lthigh) msg += ' Its bones have unusual names, so it follows you with its own animations' + (c.clips.length ? '' : ' (it has none, so it will slide)') + '.';
      chat(msg); return c;
    });
  };
  S.usePed = function (ped) {
    unload(); try { localStorage.setItem('rr.skin', JSON.stringify({ ped: ped })); } catch (e) {}
    var f = RR().swapPlayerPed; if (!f) { chat('Character switching is not ready yet.'); return; }
    Promise.resolve(f(ped)).then(function () { chat('Now playing as ' + ped + '.'); }, function (e) { chat('Could not switch to ' + ped + ': ' + (e && e.message || e)); });
  };
  function pick() {
    var inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.glb,.gltf,model/gltf-binary'; inp.style.display = 'none'; document.body.appendChild(inp);
    inp.onchange = function () {
      var f = inp.files && inp.files[0]; inp.remove(); if (!f) return;
      if (f.size > 80 * 1024 * 1024) { chat('That file is over 80 MB; please use a smaller model.'); return; }
      var name = f.name.replace(/\.(glb|gltf)$/i, '').slice(0, 40) || 'model';
      f.arrayBuffer().then(function (buf) { return build(buf, name).then(function () { return S.save(name, buf); }); })
        .then(function () { chat('Saved "' + name + '".'); return S.use(name); }).then(function () { panel(true); })
        .catch(function (e) { chat('Could not load that model: ' + (e && e.message || e) + '. Use a rigged .glb (textures packed inside).'); });
    };
    inp.click();
  }
  S.pick = pick;

  /* ---- small picker panel ---- */
  function panel(refresh) {
    var el = document.getElementById('rr-skin-panel');
    if (el && !refresh) { el.remove(); return; }
    if (!el) { el = document.createElement('div'); el.id = 'rr-skin-panel'; el.style.cssText = 'position:fixed;right:16px;top:80px;z-index:99999;background:rgba(10,12,18,.92);color:#fff;font:14px sans-serif;padding:12px;border-radius:10px;min-width:220px;max-height:70vh;overflow:auto;box-shadow:0 4px 18px #0008'; document.body.appendChild(el); }
    S.list().then(function (names) {
      function btn(label, fn, act) { return '<button data-a="' + fn + '" style="display:block;width:100%;margin:4px 0;padding:7px;border:0;border-radius:6px;cursor:pointer;background:' + (act ? '#2f7d4f' : '#2a2f3a') + ';color:#fff;text-align:left">' + label + '</button>'; }
      var cur = S.active && S.active.name, h = '<b>Player model</b>';
      h += btn('CJ', 'ped:cj', 0) + btn('Ryder', 'ped:ryder', 0);
      names.forEach(function (n) { h += '<div style="display:flex;gap:4px">' + btn(n.replace(/</g, ''), 'glb:' + encodeURIComponent(n), n === cur).replace('width:100%', 'flex:1') + '<button data-a="del:' + encodeURIComponent(n) + '" style="border:0;border-radius:6px;background:#5a2a2a;color:#fff;cursor:pointer">✕</button></div>'; });
      h += btn('+ Load .glb model…', 'load', 0) + btn('Close', 'close', 0);
      h += '<div style="opacity:.6;font-size:11px;margin-top:6px">Saved on this device only. Height: ' + S.height + ' m</div>';
      el.innerHTML = h;
      el.onclick = function (ev) {
        var a = ev.target && ev.target.getAttribute('data-a'); if (!a) return;
        if (a === 'close') return el.remove();
        if (a === 'load') return pick();
        if (a.indexOf('ped:') === 0) { S.usePed(a.slice(4)); return panel(true); }
        if (a.indexOf('glb:') === 0) { S.use(decodeURIComponent(a.slice(4))).then(function () { panel(true); }, function (e) { chat(e.message); }); return; }
        if (a.indexOf('del:') === 0) { var n = decodeURIComponent(a.slice(4)); if (S.active && S.active.name === n) S.usePed('cj'); S.del(n).then(function () { panel(true); }); }
      };
    });
  }
  S.panel = panel;

  function cmd(a) {
    a = (a || []).map(String); var c = (a[0] || '').toLowerCase(), rest = a.slice(1).join(' ');
    if (!c) return panel();
    if (c === 'load' || c === 'add') return pick();
    if (c === 'cj' || c === 'ryder') return S.usePed(c);
    if (c === 'list') return S.list().then(function (n) { chat(n.length ? 'Saved models: ' + n.join(', ') : 'No saved models yet. Use /skin load.'); });
    if (c === 'use') return S.use(rest).catch(function (e) { chat(e.message); });
    if (c === 'delete' || c === 'del') return S.del(rest).then(function () { chat('Deleted ' + rest + '.'); });
    if (c === 'height') { var h = parseFloat(rest); if (h > 0.5 && h < 3) { S.height = h; chat('Model height ' + h + ' m.'); try { var s = JSON.parse(localStorage.getItem('rr.skin') || '{}'); s.h = h; localStorage.setItem('rr.skin', JSON.stringify(s)); } catch (e) {} } else chat('Use /skin height 1.6 to 2.1'); return; }
    if (c === 'mode') { if (/^(auto|copy|clips)$/.test(rest)) { S.mode = rest; chat('Animation mode: ' + rest); } else chat('Use /skin mode auto|copy|clips'); return; }
    if (c === 'status') return chat(S.active ? 'Playing as ' + S.active.name + ' (' + S.info + ', ' + S.active.clips.length + ' clips, mode ' + S.mode + ')' : 'Using a game character.');
    if (c === 'off') { S.usePed('cj'); return; }
    return S.use(a.join(' ')).catch(function () { chat('Usage: /skin, /skin load, /skin use <name>, /skin cj, /skin ryder, /skin list, /skin height <m>'); });
  }
  window.__RR_EXTCMDS = window.__RR_EXTCMDS || {};
  window.__RR_EXTCMDS.skin = { args: '[load|use <name>|cj|ryder|list|height <m>|mode auto|copy|clips]', help: 'Play as your own rigged .glb character model', fn: cmd };
  window.__RR_EXTCMDS.model = window.__RR_EXTCMDS.skin;

  // restore last choice once the game character exists
  var tries = 0, iv = setInterval(function () {
    if (++tries > 120) return clearInterval(iv);
    if (!native() || !RR().GLTFLoader) return;
    clearInterval(iv);
    try { var s = JSON.parse(localStorage.getItem('rr.skin') || 'null'); if (s) { if (s.h) S.height = s.h; if (s.mode) S.mode = s.mode; if (s.glb) S.use(s.glb).catch(function () {}); } } catch (e) {}
  }, 1000);
})();

/* v9.7 loading screen: both worlds load together (San Andreas and New York at the same time, New York starting
 * as soon as the game is up, not when you get close). When you press play, a loading screen covers everything
 * and you are held in place until the ground under you, New York's buildings, props, roads, lights and
 * interiors, the highway and the people and traffic around you are in. Then the screen goes and you can move.
 * A "Play now" button appears after 25 s, and it never waits longer than 90 s. /nyc loading on|off */
(function () {
  'use strict';
  var N = window.RRNYC; if (!N || N.LOADSCREEN) return;
  var CFG = N.cfg || {}, MAX = (CFG.LOADSCREEN_MAX || 90) * 1000;
  var LS = N.LOADSCREEN = { shown: false, done: false, t0: 0, held: null, steps: [], kicked: 0 };
  function st() { return N.store ? N.store() : {}; }
  function menuUp() { var gm = document.getElementById('game-menu'); if (gm && ('title' in gm.dataset || 'mobileTitle' in gm.dataset) && gm.getClientRects().length) return true; var g = document.querySelector('#game-menu .menu'); return !!(g && g.hasAttribute('data-title') && g.getClientRects().length); }
  function started() { try { var s = N.sim && N.sim(); return !!(s && s.player && N.world && N.world() && N.pos() && !menuUp()); } catch (e) { return false; } }
  // start New York right away, in parallel with San Andreas
  function kick() {
    try {
      if (st().enabled === false) return;
      // v9.8: only what is in your load circle: New York's city picture starts here only when you start in (or next to)
      // New York; from anywhere else it loads on the way, once you are within LOAD_WITHIN of it
      var kp = started() ? N.pos() : null, near = kp && N.distToNyc && N.distToNyc(kp) < (CFG.LOAD_WITHIN || 4500);
      if (N.ready && N.LAYER && N.LAYER.state === 'idle' && (near || N._startTrip)) { N.LAYER.request(); LS.kicked++; }
      if (N.ready && !N.loaded && !N._loading && N.load) N.load().catch(function () {});
    } catch (e) {}
  }
  function groundUnder(p) {
    try { var R = N.rapier(), w = N.world(); if (!R || !w || !w.castRay) return true; return !!w.castRay(new R.Ray({ x: p.x, y: p.y + 2, z: p.z }, { x: 0, y: -1, z: 0 }), 80, true, R.QueryFilterFlags ? R.QueryFilterFlags.ONLY_FIXED : undefined); } catch (e) { return true; }
  }
  function steps(p) {
    var L = N.LAYER, lst = L ? L.state : 'none', nycOK = !L || lst === 'unsupported' || (lst === 'failed' && !L.wantBuild);
    var inNyc = p && N.distToNyc && N.distToNyc(p) < 300, cityDone = nycOK || !p || (!inNyc && !N._startTrip) || (L.ready() && N.loaded); // v9.8: New York only when you start there
    var props = !L || nycOK || !L.props || !inNyc || L.props.state === 'ready';
    var peds = !inNyc || nycOK || !L.peds || !L.peds.on || L.peds.list.length > 0 || performance.now() - LS.t0 > 20000;
    var trf = !inNyc || nycOK || !L.traffic || L.traffic.list.length > 0 || performance.now() - LS.t0 > 20000;
    var us = !N.US || !N.US.enabled || N.US.built;
    if (!us && p) { try { var U = N.US, nearHw = U.hwNear ? U.hwNear(p.x, p.z).d < 600 : false, outSA = U.outsideSA ? U.outsideSA(p.x, p.z) > 0 : false; if (!nearHw && !outSA && !inNyc) us = true; } catch (e) {} } // v9.8: only when it is near you
    return [
      ['San Andreas ground and buildings around you', !!(p && groundUnder(p) && LS.groundSince && performance.now() - LS.groundSince > 1200)],
      ['New York buildings' + (nycOK && L ? ' (' + (lst === 'unsupported' ? 'this device can\'t draw New York' : 'skipped') + ')' : (p && !inNyc && !N._startTrip) ? ' (not near you: loads on the way there)' : lst === 'loading' ? ' ' + (L.pct || 0) + '%' : ''), cityDone],
      ['Roads, props, street lights', cityDone && props],
      ['Interiors', !!N.INT || nycOK || !inNyc],
      ['Highway and bridge', us],
      ['People and traffic', cityDone && peds && trf],
      ['Your start spot', !N._startTrip && (N._spawnChecked || performance.now() - LS.t0 > 6000)]
    ];
  }
  var el = null;
  function ui() {
    if (el) return el;
    el = document.createElement('div'); el.id = 'rr-loading';
    el.style.cssText = 'position:fixed;inset:0;z-index:2147483000;background:radial-gradient(ellipse at 50% 40%,#1b2530 0%,#07090c 75%);color:#fff;font:15px/1.4 system-ui,sans-serif;display:flex;align-items:center;justify-content:center;pointer-events:all';
    el.innerHTML = '<div style="width:min(520px,86vw)"><div style="font-size:26px;font-weight:800;letter-spacing:.5px">Realism Roleplay</div><div style="opacity:.7;margin:2px 0 18px">Loading San Andreas and New York</div>'
      + '<div style="height:8px;background:#ffffff1f;border-radius:6px;overflow:hidden"><div data-bar style="height:100%;width:0;background:linear-gradient(90deg,#4fa3ff,#7dffb0);transition:width .4s"></div></div>'
      + '<div data-list style="margin-top:14px;font-size:13px"></div><div data-tip style="margin-top:14px;font-size:12px;opacity:.6"></div>'
      + '<button data-go style="display:none;margin-top:16px;background:#ffffff1a;color:#fff;border:1px solid #ffffff55;border-radius:8px;padding:7px 16px;cursor:pointer">Play now</button></div>';
    el.querySelector('[data-go]').onclick = function () { finish('skipped'); };
    document.body.appendChild(el); return el;
  }
  function block(e) { if (!LS.shown) return; if (/^F\d+$/.test(e.key || '')) return; e.stopImmediatePropagation(); e.preventDefault(); }
  ['keydown', 'keyup', 'keypress'].forEach(function (k) { window.addEventListener(k, block, true); });
  function placeAt(h) {
    try { var b = N.vbody && N.vbody(); if (b) { b.setTranslation({ x: h.x, y: h.y, z: h.z }, true); b.setLinvel({ x: 0, y: 0, z: 0 }, true); return; } var s0 = N.sim(); if (s0 && s0.placePlayerFeet) s0.placePlayerFeet(h.x, h.y, h.z); else if (window.__game && window.__game.placePlayer) window.__game.placePlayer(h.x, h.y + 1.0, h.z); } catch (e) {}
  }
  LS.rehold = function () { var p = N.pos(); LS.held = p ? { x: p.x, y: p.y, z: p.z } : null; LS.groundSince = 0; };
  function finish(how) {
    LS.shown = false; LS.done = true; LS.how = how; LS.ms = Math.round(performance.now() - LS.t0); LS.held = null;
    if (el) { el.style.transition = 'opacity .5s'; el.style.opacity = '0'; el.style.pointerEvents = 'none'; setTimeout(function () { if (el) { el.remove(); el = null; } }, 600); }
    try { N.say('loading screen closed (' + how + ') after ' + LS.ms + ' ms'); } catch (e) {}
  }
  function tick() {
    kick();
    if (LS.done || st().loadingScreen === false) return;
    if (!started()) { if (!LS.shown && !LS.t0) return; }
    var now = performance.now();
    if (!LS.shown) { LS.shown = true; LS.t0 = now; ui(); LS.rehold(); }
    var p = N.pos();
    if (p && !LS.held && !N._startTrip) LS.rehold();
    if (p && groundUnder(p)) { if (!LS.groundSince) LS.groundSince = now; } else LS.groundSince = 0;
    // hold you where you'll start: no falling through ground that isn't there yet
    if (p && LS.held && !N._startTrip && (p.y < LS.held.y - 1.2 || Math.hypot(p.x - LS.held.x, p.z - LS.held.z) > 2.5)) {
      if (Math.hypot(p.x - LS.held.x, p.z - LS.held.z) > 40) LS.rehold(); else placeAt(LS.held); // moved far: the game placed you somewhere else
    }
    var S = steps(p), ok = S.filter(function (s) { return s[1]; }).length, x = ui();
    x.querySelector('[data-bar]').style.width = Math.round(ok / S.length * 100) + '%';
    x.querySelector('[data-list]').innerHTML = S.map(function (s) { return '<div style="opacity:' + (s[1] ? '.55' : '1') + '">' + (s[1] ? '\u2713 ' : '\u2026 ') + s[0] + '</div>'; }).join('');
    var waited = now - LS.t0; x.querySelector('[data-tip]').textContent = waited > 4000 ? 'Loading for ' + Math.round(waited / 1000) + ' s' : '';
    if (waited > 25000) x.querySelector('[data-go]').style.display = '';
    if (ok === S.length) finish('loaded'); else if (waited > MAX) finish('timed out');
  }
  setInterval(function () { try { tick(); } catch (e) { if (!LS._e) { LS._e = 1; N.say('loading screen: ' + e.message); } } }, 250);
  LS.cmd = function (a) {
    var s = st();
    if (a === 'off') { s.loadingScreen = false; N.saveStore && N.saveStore(); if (LS.shown) finish('turned off'); return 'Loading screen off: you appear as soon as the game starts.'; }
    if (a === 'on') { s.loadingScreen = true; N.saveStore && N.saveStore(); return 'Loading screen on (from the next start).'; }
    return 'Loading screen ' + (s.loadingScreen === false ? 'off' : 'on') + (LS.ms != null ? ', last start took ' + (LS.ms / 1000).toFixed(1) + ' s (' + LS.how + ')' : '') + '. New York started loading ' + (LS.kicked ? 'with the game' : 'on its own') + '. /nyc loading on|off';
  };
})();
