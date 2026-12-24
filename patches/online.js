/* Realism Roleplay: online mode v1 (game side).
 * Needs supabase-config.js (window.RR_SUPABASE) and the SQL in supabase/schema.sql.
 * Players see each other walk and drive with the right character model, can ride in
 * each other's cars, chat, and receive the admin page's actions. */
(function () {
  'use strict';
  if (window.__RR_ONLINE) return;
  var CFG = window.RR_SUPABASE || {};
  var LIB = CFG.libraryUrl || 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js';
  var BUDGET = +CFG.messagesPerSecond || 90;   // Supabase free plan: about 100 messages a second per project
  var sb = null, me = null, srv = null, chan = null, actChan = null, live = false, hbT = 0, sendT = 0;
  var remotes = {}, frozen = null, lastSent = 0, lastPacket = null, peers = 1, timeLock = null, banner = null;

  // ---------- helpers ----------
  function G() { return window.__game || {}; }
  function R() { return window.__RR || {}; }
  function R2() { return window.__RR2 || {}; }
  function sim() { try { return R().sim || G().sim; } catch (e) { return null; } }
  function started() { try { var s = sim(); return !!(s && s.player && s.player.position && document.querySelector('canvas') && !document.querySelector('.paused')); } catch (e) { return false; } }
  function myPos() { try { var p = sim().player.position; return { x: p.x, y: p.y, z: p.z }; } catch (e) { return null; } }
  function myVeh() { try { return R().currentVehicle ? R().currentVehicle() : null; } catch (e) { return null; } }
  function bodyOf(v) { try { return (v && v.car && v.car.body) || (v && v.body) || null; } catch (e) { return null; } }
  function modelIdOf(v) { return v ? (v.modelId != null ? v.modelId : v.car && v.car.modelId) : null; }
  function r2(n) { return Math.round(n * 100) / 100; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function chat(kind, tag, text) { try { if (window.__RR_TERM) window.__RR_TERM.line(kind, tag, text); } catch (e) {} }
  function configured() { return /^https:\/\/.+/.test(CFG.url || '') && !!CFG.publishableKey && !/PASTE|YOUR/i.test(CFG.publishableKey + CFG.url); }
  function log() { try { console.log.apply(console, ['[RR online]'].concat([].slice.call(arguments))); } catch (e) {} }

  function loadLib() {
    if (window.supabase && window.supabase.createClient) return Promise.resolve();
    return new Promise(function (ok, bad) {
      var s = document.createElement('script'); s.src = LIB; s.async = true;
      s.onload = function () { ok(); }; s.onerror = function () { bad(new Error('Could not load the online library. Check your internet connection.')); };
      document.head.appendChild(s);
    });
  }
  function client() {
    if (sb) return Promise.resolve(sb);
    if (!configured()) return Promise.reject(new Error('Online mode is not set up yet: put your Supabase URL and publishable key in supabase-config.js.'));
    return loadLib().then(function () {
      sb = window.supabase.createClient(CFG.url, CFG.publishableKey, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'rr-online-auth' }, realtime: { params: { eventsPerSecond: 40 } } });
      return sb.auth.getSession();
    }).then(function (r) {
      if (r.data && r.data.session) return r.data.session;
      return sb.auth.signInAnonymously().then(function (a) {
        if (a.error) throw new Error(/anonymous/i.test(a.error.message) ? 'Turn on Anonymous sign-ins in Supabase (Authentication > Sign In / Providers).' : a.error.message);
        return a.data.session;
      });
    }).then(function (s) { me = { uid: s.user.id }; return sb; });
  }
  function rpc(fn, args) {
    return client().then(function () { return sb.rpc(fn, args || {}); }).then(function (r) { if (r.error) throw new Error(r.error.message); return r.data; });
  }

  // ---------- banner (warnings, announcements) ----------
  function showBanner(title, text, ms) {
    if (!banner) { banner = document.createElement('div'); banner.id = 'rro-banner'; document.body.appendChild(banner); }
    banner.innerHTML = '<b>' + esc(title) + '</b><span>' + esc(text) + '</span>';
    banner.classList.add('on'); clearTimeout(banner._t);
    banner._t = setTimeout(function () { banner.classList.remove('on'); }, ms || 9000);
  }

  // ---------- server browser ----------
  var ui = null;
  function css() {
    if (document.getElementById('rro-css')) return;
    var st = document.createElement('style'); st.id = 'rro-css';
    st.textContent = '#rro{position:fixed;inset:0;z-index:2147483640;background:rgba(5,8,12,.86);display:flex;align-items:center;justify-content:center;font:14px system-ui,sans-serif;color:#eee}' +
      '#rro .w{width:min(760px,94vw);max-height:90vh;overflow:auto;background:#12171e;border:1px solid #2b3440;border-radius:10px;padding:18px 20px}' +
      '#rro h2{margin:0 0 4px;font-size:22px}#rro .sub{color:#9aa7b4;margin-bottom:12px}' +
      '#rro table{width:100%;border-collapse:collapse;margin:8px 0}#rro td,#rro th{padding:8px 6px;border-bottom:1px solid #232b35;text-align:left}' +
      '#rro button{background:#2f7d4f;color:#fff;border:0;border-radius:6px;padding:7px 12px;cursor:pointer;font:inherit}#rro button.g{background:#38424f}#rro button.r{background:#8a2f2f}' +
      '#rro input,#rro select{background:#0b0f14;color:#eee;border:1px solid #2f3946;border-radius:6px;padding:7px 9px;font:inherit}' +
      '#rro .row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:8px 0}#rro .err{color:#ff8f8f;min-height:18px}#rro .box{border-top:1px solid #2b3440;margin-top:12px;padding-top:10px}' +
      '#rro-banner{position:fixed;left:50%;top:12%;transform:translateX(-50%);z-index:2147483600;background:rgba(10,14,20,.92);border:1px solid #e0b03a;color:#fff;padding:12px 20px;border-radius:8px;font:15px system-ui;max-width:80vw;text-align:center;display:none}' +
      '#rro-banner.on{display:block}#rro-banner b{display:block;color:#e0b03a;font-size:17px;margin-bottom:4px}' +
      '.rro-tag{position:fixed;z-index:2147481000;pointer-events:none;font:bold 12px system-ui;color:#fff;text-shadow:0 0 3px #000,0 0 3px #000;transform:translate(-50%,-100%);white-space:nowrap}' +
      '';
    document.head.appendChild(st);
  }
  function close() { if (ui) { ui.remove(); ui = null; } }
  function open() {
    css(); close();
    ui = document.createElement('div'); ui.id = 'rro';
    ui.innerHTML = '<div class="w"><h2>Online servers</h2><div class="sub">Play San Andreas with other people. Up to 40 players per server.</div>' +
      '<div class="row">Your name <input id="rro-name" maxlength="24" placeholder="Player name"> <button class="g" id="rro-x">Close</button></div>' +
      '<div class="err" id="rro-err"></div><table><thead><tr><th>Server</th><th>Players</th><th>Type</th><th></th></tr></thead><tbody id="rro-list"><tr><td colspan="4">Loading...</td></tr></tbody></table>' +
      '<div class="box"><b>Join a private server</b><div class="row"><input id="rro-pid" placeholder="Server ID (from its owner)"><input id="rro-pcode" placeholder="Join code"><button id="rro-pjoin">Join</button></div></div>' +
      '<div class="box"><b>Your own server</b><div class="row"><input id="rro-cname" maxlength="40" placeholder="Server name"><select id="rro-cvis"><option value="code">Listed, code needed</option><option value="private">Private (ID + code)</option><option value="public">Public</option></select><input id="rro-ccode" placeholder="Join code (4+ characters)"><button id="rro-create">Create</button></div><div id="rro-mine"></div></div></div>';
    document.body.appendChild(ui);
    var q = function (id) { return ui.querySelector('#' + id); };
    q('rro-name').value = localStorage.getItem('rr-online-name') || '';
    q('rro-x').onclick = close;
    ui.addEventListener('keydown', function (e) { e.stopPropagation(); }, true);
    ui.addEventListener('keyup', function (e) { e.stopPropagation(); }, true);
    q('rro-pjoin').onclick = function () { join(q('rro-pid').value.trim().toLowerCase(), q('rro-pcode').value); };
    q('rro-create').onclick = function () {
      err('');
      withName().then(function () { return rpc('rr_create_server', { p_name: q('rro-cname').value, p_visibility: q('rro-cvis').value, p_code: q('rro-ccode').value }); })
        .then(function (id) { refresh('Server created. Its ID is ' + id + '. Share the ID and code with your friends.'); }).catch(function (e) { err(e.message); });
    };
    refresh();
  }
  function err(t) { if (ui) ui.querySelector('#rro-err').textContent = t || ''; }
  function withName() {
    var n = ui ? ui.querySelector('#rro-name').value.trim() : (localStorage.getItem('rr-online-name') || '');
    if (n.length < 2) return Promise.reject(new Error('Type a player name first (2 to 24 letters).'));
    localStorage.setItem('rr-online-name', n);
    return rpc('rr_set_name', { p_name: n });
  }
  function refresh(msg) {
    if (!ui) return;
    err(msg || '');
    rpc('rr_servers_list').then(function (rows) {
      if (!ui) return;
      var tb = ui.querySelector('#rro-list'), mine = ui.querySelector('#rro-mine'); tb.innerHTML = ''; mine.innerHTML = '';
      (rows || []).forEach(function (s) {
        var tr = document.createElement('tr'), type = s.visibility === 'public' ? 'Open' : s.visibility === 'code' ? '&#128274; Code' : '&#128274; Private';
        tr.innerHTML = '<td>' + esc(s.name) + (s.official ? ' <small>(official)</small>' : '') + (s.mine ? ' <small>(yours, ID ' + esc(s.id) + ')</small>' : '') + '</td><td>' + s.online + ' / ' + s.max_players + '</td><td>' + (s.status !== 'online' ? 'Shut down' : type) + '</td><td></td>';
        var b = document.createElement('button'); b.textContent = 'Join'; b.disabled = s.status !== 'online';
        b.onclick = function () {
          var code = null;
          if (s.visibility !== 'public' && !s.mine) { code = prompt('Join code for ' + s.name + ':'); if (code === null) return; }
          join(s.id, code);
        };
        tr.lastChild.appendChild(b); tb.appendChild(tr);
        if (s.mine && !s.official) {
          var d = document.createElement('button'); d.className = 'r'; d.textContent = 'Delete my server "' + s.name + '"';
          d.onclick = function () { if (confirm('Delete ' + s.name + '?')) rpc('rr_delete_server', { p_server: s.id }).then(function () { refresh('Deleted.'); }).catch(function (e) { err(e.message); }); };
          mine.appendChild(d);
        }
      });
      if (!rows || !rows.length) tb.innerHTML = '<tr><td colspan="4">No servers yet. Did you run schema.sql in Supabase?</td></tr>';
    }).catch(function (e) { if (ui) { ui.querySelector('#rro-list').innerHTML = ''; err(e.message); } });
  }

  // ---------- joining ----------
  function join(id, code) {
    if (!id) return err('Pick a server.');
    err('Joining...');
    withName().then(function () { return rpc('rr_join', { p_server: id, p_code: code || null }); }).then(function (info) {
      srv = info; me.name = info.player_name; close();
      if (!started()) { var ca = document.getElementById('campaign-actions'), p = document.getElementById('play'); if (ca && ca.hidden && p && !p.hidden && !p.disabled) p.click(); addTitleButton(); showBanner('Joined ' + info.name, 'Now pick New Game or Load Game. You appear on the server as soon as you are in the world.', 9000); }
      waitAndConnect();
    }).catch(function (e) { err(e.message); });
  }
  function waitAndConnect() {
    var t0 = Date.now();
    (function poll() {
      if (!srv) return;
      if (started()) return connect();
      if (Date.now() - t0 > 600000) { srv = null; return; }
      setTimeout(poll, 1000);
    })();
  }
  function connect() {
    if (!srv || !sb) return;
    var topic = srv.channel || ('rr:' + srv.id);
    Promise.resolve(sb.realtime.setAuth ? sb.realtime.setAuth() : null).catch(function () {}).then(function () {
      chan = sb.channel(topic, { config: { private: false, broadcast: { self: false, ack: false }, presence: { key: me.uid } } });
      chan.on('broadcast', { event: 's' }, function (m) { onState(m.payload); })
        .on('broadcast', { event: 'chat' }, function (m) { var p = m.payload || {}; if (p.u !== me.uid) chat('say', String(p.n || '?').slice(0, 24), String(p.t || '').slice(0, 160)); })
        .on('broadcast', { event: 'bye' }, function (m) { if (m.payload) dropRemote(m.payload.u); })
        .on('presence', { event: 'sync' }, function () {
          var st = chan.presenceState(), ids = Object.keys(st); peers = Math.max(1, ids.length);
          Object.keys(remotes).forEach(function (u) { if (ids.indexOf(u) < 0) dropRemote(u); });
        })
        .subscribe(function (status, e) {
          if (status === 'SUBSCRIBED') {
            live = true; chan.track({ n: me.name });
            chat('info', 'ONLINE', 'Connected to ' + srv.name + '. Press T to talk to everyone on the server.');
            showBanner('Online', 'Welcome to ' + srv.name + ', ' + me.name + '.', 5000);
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            log('channel', status, e);
            if (!live && !chan._rrSwitch) leave('Could not connect to the server' + (e && e.message ? ': ' + e.message : '.') + ' Run the newest schema.sql in Supabase.');
          }
        });
      if (actChan) { try { sb.removeChannel(actChan); } catch (x) {} }
      actChan = sb.channel('rr-actions-' + me.uid).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'rr_actions' }, function (m) { onAction(m.new); }).subscribe();
      clearInterval(hbT); hbT = setInterval(heartbeat, 15000); heartbeat();
      cancelAnimationFrame(sendT); loop();
    });
  }
  function heartbeat() {
    if (!srv) return;
    rpc('rr_heartbeat', { p_server: srv.id }).then(function (h) {
      if (!h || !srv) return;
      if (h.state === 'removed') return leave('You were removed from the server.');
      if (h.state === 'shutdown') return leave('The server was shut down.');
      timeLock = h.time_mode === 'locked' ? h.time_minutes : null;
      if (h.channel && srv.channel && h.channel !== srv.channel) switchChannel(h.channel);
    }).catch(function (e) { log('heartbeat', e.message); });
  }
  // the server's channel name changes after a kick or ban: move everyone still allowed to the new one
  function switchChannel(name) {
    if (!srv) return; srv.channel = name;
    var old = chan; live = false;
    try { if (old) { old._rrSwitch = true; sb.removeChannel(old); } } catch (e) {}
    chan = null; connect();
  }
  function leave(why) {
    var s = srv; srv = null; live = false;
    try { if (chan) { chan.send({ type: 'broadcast', event: 'bye', payload: { u: me && me.uid } }); sb.removeChannel(chan); } } catch (e) {}
    try { if (actChan) sb.removeChannel(actChan); } catch (e) {}
    chan = actChan = null; clearInterval(hbT); frozen = null; timeLock = null;
    Object.keys(remotes).forEach(dropRemote);
    if (s) rpc('rr_leave', { p_server: s.id }).catch(function () {});
    if (why) { showBanner('Online', why, 10000); chat('info', 'ONLINE', why); }
  }

  // ---------- my state out ----------
  function rateHz() { return Math.max(0.5, Math.min(12, BUDGET / (peers * peers))); }
  function packet() {
    var s = sim(), p = myPos(); if (!s || !p) return null;
    var v = myVeh(), pk = { u: me.uid, n: me.name, m: (window.__RR_MYPED && window.__RR_MYPED()) || 'cj', p: [r2(p.x), r2(p.y), r2(p.z)], h: r2(s.player.heading || 0), sp: r2(s.player.speed || 0), t: Date.now() };
    var pas = null; try { pas = G().rrPassenger ? G().rrPassenger() : null; } catch (e) {}
    if (pas && pas.car) {
      var owner = null; Object.keys(remotes).forEach(function (u) { var r = remotes[u]; if (r.car && (r.car === pas.car || r.car.car === pas.car)) owner = u; });
      pk.ps = { o: owner || '?', s: pas.seat };
    } else if (v) {
      var b = bodyOf(v);
      if (b) { var t = b.translation(), q = b.rotation(), lv = b.linvel ? b.linvel() : { x: 0, y: 0, z: 0 };
        pk.c = { md: modelIdOf(v), p: [r2(t.x), r2(t.y), r2(t.z)], q: [r2(q.x * 1e3) / 1e3, r2(q.y * 1e3) / 1e3, r2(q.z * 1e3) / 1e3, r2(q.w * 1e3) / 1e3], v: [r2(lv.x), r2(lv.y), r2(lv.z)] }; }
    }
    return pk;
  }
  function loop() {
    sendT = requestAnimationFrame(loop);
    if (!live || !chan) return;
    var now = Date.now();
    try { applyFreeze(); applyTime(); stepRemotes(now); tags(); } catch (e) { log('loop', e); }
    if (now - lastSent < 1000 / rateHz()) return;
    var pk = packet(); if (!pk) return;
    // skip sending when standing still (still send one every 3 s so others keep you)
    if (lastPacket && !pk.c && !lastPacket.c && Math.abs(pk.p[0] - lastPacket.p[0]) + Math.abs(pk.p[1] - lastPacket.p[1]) + Math.abs(pk.p[2] - lastPacket.p[2]) < 0.05 && now - lastSent < 3000) return;
    lastSent = now; lastPacket = pk;
    try { chan.send({ type: 'broadcast', event: 's', payload: pk }); } catch (e) {}
  }

  // ---------- other players ----------
  function onState(pk) {
    if (!pk || !pk.u || pk.u === me.uid) return;
    var r = remotes[pk.u] || (remotes[pk.u] = { u: pk.u, snaps: [] });
    r.name = String(pk.n || '?').slice(0, 24); r.seen = Date.now();
    r.snaps.push({ t: Date.now(), pk: pk }); if (r.snaps.length > 6) r.snaps.shift();
    r.last = pk;
  }
  function dropRemote(u) {
    var r = remotes[u]; if (!r) return; delete remotes[u];
    removePed(r); removeRider(r); removeCar(r);
    if (r.tag) r.tag.remove();
  }
  function removePed(r) { try { if (r.ped && R2().peds) R2().peds.removeScripted(r.ped); } catch (e) {} r.ped = null; r.pedModel = null; }
  function removeRider(r) { try { if (r.rider && window.__RR_SEAT) window.__RR_SEAT.remove(r.rider); } catch (e) {} r.rider = null; r.riderCar = null; }
  function removeCar(r) {
    try { var f = R2().fleet; if (r.car && f && f.removeVehicle) f.removeVehicle(r.car); } catch (e) {}
    r.car = null; r.carModel = null;
  }
  function spawnPed(r, pk) {
    if (r.spawning) return; var P = R2().peds; if (!P || !P.spawnScripted) return;
    r.spawning = true; var want = String(pk.m || 'MALE01');
    var at = { x: pk.p[0], y: pk.p[1] + 0.5, z: pk.p[2] };
    Promise.resolve(P.spawnScripted(want, at, pk.h || 0, true)).catch(function () { return P.spawnScripted('MALE01', at, pk.h || 0, true); })
      .then(function (ped) {
        r.spawning = false;
        if (!remotes[r.u] || !ped) { if (ped) try { P.removeScripted(ped); } catch (e) {} return; }
        r.ped = ped; r.pedModel = want;
        try { ped.invulnerable = true; ped.neverTargeted = true; ped.cantBeDraggedOut = true; ped.rrRemote = r.u; } catch (e) {}
      }).catch(function (e) { r.spawning = false; log('ped', e); });
  }
  function spawnCar(r, c) {
    if (r.carSpawning) return; var g = G(); if (!g.rrSpawnAt) return;
    r.carSpawning = true;
    Promise.resolve(g.rrSpawnAt(c.md, { x: c.p[0], y: c.p[1], z: c.p[2] }, 0)).then(function (car) {
      r.carSpawning = false;
      if (!car) return;
      if (!remotes[r.u] || !(remotes[r.u].last && remotes[r.u].last.c)) { try { R2().fleet.removeVehicle(car); } catch (e) {} return; }
      r.car = car; r.carModel = c.md; try { car.rrRemote = r.u; car.locked = true; } catch (e) {}
    }).catch(function (e) { r.carSpawning = false; log('car', e); });
  }
  function lerp(a, b, k) { return a + (b - a) * k; }
  function slerp(a, b, k) {
    var d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], s = d < 0 ? -1 : 1;
    var q = [lerp(a[0], b[0] * s, k), lerp(a[1], b[1] * s, k), lerp(a[2], b[2] * s, k), lerp(a[3], b[3] * s, k)];
    var n = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return { x: q[0] / n, y: q[1] / n, z: q[2] / n, w: q[3] / n };
  }
  function sampleCar(r, now) {
    // render 150 ms in the past, between the two packets around that moment
    var t = now - 150, s = r.snaps.filter(function (x) { return x.pk.c; });
    if (!s.length) return null;
    var a = s[0], b = s[s.length - 1];
    for (var i = 0; i < s.length - 1; i++) if (s[i].t <= t && s[i + 1].t >= t) { a = s[i]; b = s[i + 1]; break; }
    if (t > b.t) { // extrapolate a little with the velocity
      var dt = Math.min(0.5, (t - b.t) / 1000), c = b.pk.c;
      return { p: { x: c.p[0] + c.v[0] * dt, y: c.p[1] + c.v[1] * dt, z: c.p[2] + c.v[2] * dt }, q: { x: c.q[0], y: c.q[1], z: c.q[2], w: c.q[3] }, v: c.v };
    }
    var k = b.t === a.t ? 1 : Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t))), A = a.pk.c, B = b.pk.c;
    return { p: { x: lerp(A.p[0], B.p[0], k), y: lerp(A.p[1], B.p[1], k), z: lerp(A.p[2], B.p[2], k) }, q: slerp(A.q, B.q, k), v: B.v };
  }
  function stepRemotes(now) {
    var mp = myPos();
    Object.keys(remotes).forEach(function (u) {
      var r = remotes[u], pk = r.last; if (!pk) return;
      if (now - r.seen > 12000) return dropRemote(u);
      var far = mp && Math.hypot(pk.p[0] - mp.x, pk.p[2] - mp.z) > 400;
      if (far) { removePed(r); removeRider(r); removeCar(r); return; }  // out of range: nothing to draw
      if (pk.c) {                                  // driving
        removePed(r);
        if (r.car && r.carModel !== pk.c.md) { removeRider(r); removeCar(r); }
        if (!r.car) return spawnCar(r, pk.c);
        var s = sampleCar(r, now), b = bodyOf(r.car);
        if (s && b) { try { b.setTranslation(s.p, true); b.setRotation(s.q, true); if (b.setLinvel) b.setLinvel({ x: s.v[0], y: s.v[1], z: s.v[2] }, true); if (b.setAngvel) b.setAngvel({ x: 0, y: 0, z: 0 }, true); } catch (e) {} }
        if (!r.rider && window.__RR_SEAT) { r.rider = window.__RR_SEAT.add(r.car, pk.m); r.riderCar = r.car; }
        return;
      }
      removeCar(r);
      if (pk.ps) {                                  // riding with someone
        removePed(r);
        var host = pk.ps.o === me.uid ? myVeh() : remotes[pk.ps.o] && remotes[pk.ps.o].car;
        if (host && r.riderCar !== host) { removeRider(r); if (window.__RR_SEAT) { r.rider = window.__RR_SEAT.add(host, pk.m); r.riderCar = host; } }
        return;
      }
      removeRider(r);                               // on foot
      if (r.ped && r.pedModel !== String(pk.m)) removePed(r);
      if (!r.ped) return spawnPed(r, pk);
      var P = R2().peds, cur = null; try { cur = r.ped.body.translation(); } catch (e) {}
      if (!cur || !P) return;
      var d = Math.hypot(cur.x - pk.p[0], cur.z - pk.p[2]) + Math.abs(cur.y - pk.p[1]) * 0.5;
      if (d > 12) { try { P.warpToCoord(r.ped, { x: pk.p[0], y: pk.p[1] + 0.3, z: pk.p[2] }); } catch (e) {} r.orderAt = 0; return; }
      if (d > 0.6 && (now - (r.orderAt || 0) > 350 || !r.order || Math.hypot(r.order[0] - pk.p[0], r.order[2] - pk.p[2]) > 1.5)) {
        r.orderAt = now; r.order = pk.p;
        var ms = pk.sp > 5.5 ? 7 : pk.sp > 2.5 ? 6 : 4;
        try { P.giveOrder(r.ped, { kind: 'goToPoint', x: pk.p[0], y: -pk.p[2], z: pk.p[1], moveState: ms, radius: 0.5, moveStateRadius: 0, seconds: 5 }); } catch (e) {}
      }
    });
  }
  // name tags over other players
  function tags() {
    var rr = R(), cam = rr.render && rr.render.camera, T = rr.THREE;
    Object.keys(remotes).forEach(function (u) {
      var r = remotes[u], pk = r.last;
      if (!r.tag) { r.tag = document.createElement('div'); r.tag.className = 'rro-tag'; document.body.appendChild(r.tag); }
      if (!cam || !T || !pk) { r.tag.style.display = 'none'; return; }
      var w = pk.c ? pk.c.p : pk.p, v = new T.Vector3(w[0], w[1] + (pk.c ? 2.2 : 1.2), w[2]);
      var dist = cam.position ? v.distanceTo(cam.position) : 0; v.project(cam);
      if (v.z > 1 || dist > 60) { r.tag.style.display = 'none'; return; }
      r.tag.style.display = 'block'; r.tag.textContent = r.name;
      r.tag.style.left = ((v.x + 1) / 2 * innerWidth) + 'px'; r.tag.style.top = ((1 - v.y) / 2 * innerHeight) + 'px';
    });
  }

  // ---------- riding with another player ----------
  function tryRide() {
    if (!live || myVeh()) return false;
    var mp = myPos(); if (!mp) return false;
    var best = null, bd = 6;
    Object.keys(remotes).forEach(function (u) { var r = remotes[u], b = bodyOf(r.car); if (!b) return; var t = b.translation(), d = Math.hypot(t.x - mp.x, t.z - mp.z); if (d < bd) { bd = d; best = r; } });
    if (!best) return false;
    var g = G(), ok = false;
    for (var s = 0; s <= 2 && !ok; s++) { try { ok = g.rrSeatPassenger(best.car, s) || (best.car.car && g.rrSeatPassenger(best.car.car, s)); } catch (e) {} }
    showBanner('Online', ok ? 'You are riding with ' + best.name + '. Press F to get out.' : 'No free seat in ' + best.name + "'s car.", 4000);
    return ok;
  }
  document.addEventListener('keydown', function (e) {
    if (!live || e.repeat || e.code !== 'KeyG') return;
    var t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    if (tryRide()) { e.preventDefault(); e.stopPropagation(); }
  }, true);

  // ---------- admin actions ----------
  function onAction(a) {
    if (!a || !srv || !me) return;
    if (a.server_id && a.server_id !== srv.id) return;
    if (a.target && a.target !== me.uid) return;
    var p = a.payload || {}, txt = p.text ? String(p.text) : '';
    switch (a.kind) {
      case 'kick': leave('You were kicked from the server' + (txt ? ': ' + txt : '.')); break;
      case 'ban': leave('You were banned' + (p.until ? ' until ' + new Date(p.until).toLocaleString() : '') + (txt ? ': ' + txt : '.')); break;
      case 'timeout': leave('You got a timeout until ' + new Date(p.until).toLocaleTimeString() + (txt ? ': ' + txt : '.')); break;
      case 'warn': showBanner('Warning from the staff', txt || 'Follow the server rules.', 15000); chat('err', 'WARNING', txt || 'Follow the server rules.'); break;
      case 'jail': if (window.__RR_ADMINJAIL) window.__RR_ADMINJAIL(Math.max(1, +p.minutes || 5) * 60); showBanner('Jailed by the staff', (txt ? txt + ' ' : '') + '(' + (Math.max(1, +p.minutes || 5)) + ' min)', 10000); break;
      case 'freeze': frozen = myPos(); showBanner('Frozen', txt || 'A staff member froze you.', 8000); break;
      case 'unfreeze': frozen = null; showBanner('Unfrozen', 'You can move again.', 4000); break;
      case 'announce': showBanner(a.server_id ? 'Server announcement' : 'Announcement from the owner', txt, 15000); chat('info', a.server_id ? 'ANNOUNCEMENT' : 'GLOBAL', txt); break;
      case 'time': timeLock = (+p.minutes >= 0) ? +p.minutes : null; break;
      case 'shutdown': leave('The server was shut down' + (txt ? ': ' + txt : '.')); break;
    }
  }
  function applyFreeze() {
    if (!frozen) return;
    var s = sim(), v = myVeh();
    try {
      if (v) { var b = bodyOf(v); if (b) { b.setLinvel({ x: 0, y: 0, z: 0 }, true); b.setAngvel && b.setAngvel({ x: 0, y: 0, z: 0 }, true); } }
      else if (s && s.placePlayerFeet) { s.placePlayerFeet(frozen.x, frozen.y, frozen.z); s.player.speed = 0; }
      else if (s) { s.player.position.x = frozen.x; s.player.position.z = frozen.z; s.player.speed = 0; }
    } catch (e) {}
  }
  var timeAt = 0;
  function applyTime() {
    var now = Date.now(); if (now - timeAt < 2000) return; timeAt = now;
    var s = sim(), g = G(); if (!s || !g.setTime) return;
    // everyone on a server shares one clock: 1 real second = 1 game minute (a day is 24 minutes)
    var want = timeLock != null ? timeLock : Math.floor(now / 1000) % 1440, cur = s.timeMinutes || 0;
    var diff = Math.abs(((want - cur) % 1440 + 2160) % 1440 - 720);
    if (diff > 2) g.setTime(want);
  }

  // ---------- chat out ----------
  var chatAt = [];
  function say(text) {
    if (!live || !chan) return;
    var now = Date.now(); chatAt = chatAt.filter(function (t) { return now - t < 10000; });
    if (chatAt.length >= 5) return chat('err', 'ONLINE', 'Slow down: 5 messages every 10 seconds.');
    chatAt.push(now);
    try { chan.send({ type: 'broadcast', event: 'chat', payload: { u: me.uid, n: me.name, t: String(text).slice(0, 160) } }); } catch (e) {}
  }

  // ---------- "Play Online" on the title screen ----------
  function addTitleButton() {
    // "Play Online" sits in the Start Game menu, next to New Game and Load Game
    var box = document.getElementById('campaign-actions'), ref = document.getElementById('campaign-new'), b = document.getElementById('rro-btn');
    if (!box) return;
    if (!b) {
      b = document.createElement('button'); b.id = 'rro-btn'; b.type = 'button';
      if (ref && ref.className) b.className = ref.className;
      b.addEventListener('click', function (e) {
        e.preventDefault(); e.stopPropagation();
        try { if (srv) { if (confirm('Leave ' + srv.name + ' and play single player?')) leave('You left the server.'); } else open(); }
        catch (x) { log('open', x); alert('Online mode error: ' + (x && x.message || x)); }
      });
      box.insertBefore(b, ref || box.firstChild);
    }
    b.disabled = false; b.hidden = false;
    var t = srv ? 'Online: ' + srv.name + ' (leave)' : 'Play Online';
    if (b.textContent !== t) b.textContent = t;
  }
  // Title screen: only "Play" and "Settings". Play opens Play Online / New Game / Load Game.
  var inWorld = false;
  function titleScreen() {
    var menu = document.querySelector('#game-menu .menu');
    if (!inWorld && menu && menu.hidden) inWorld = true;           // the menu closed once: we are in the game
    var play = document.getElementById('play'), resume = document.getElementById('title-resume');
    var ca = document.getElementById('campaign-actions'), row = ca && ca.parentNode ? [].filter.call(ca.parentNode.querySelectorAll('.menu-options'), function (x) { return x !== ca; })[0] : null;
    var set = document.getElementById('rro-settings');
    if (inWorld) { if (set) { set.remove(); if (row) row.style.display = ''; } if (resume) resume.style.display = ''; ['menu-map', 'brief', 'install'].forEach(function (id) { var x = document.getElementById(id); if (x) x.style.display = ''; }); return; }
    if (!play || !ca || !row) return;
    if (resume) resume.style.display = 'none';                     // Load Game is inside Play
    if (play.textContent === 'Start Game') play.textContent = 'Play';
    if (!set) {
      set = document.createElement('button'); set.id = 'rro-settings'; set.type = 'button'; set.textContent = 'Settings';
      if (play.className) set.className = play.className;
      set.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); row.dataset.rroOpen = row.dataset.rroOpen ? '' : '1'; titleScreen(); });
      play.parentNode.insertBefore(set, play.nextSibling);
    }
    set.hidden = play.hidden || !ca.hidden;
    // the settings row (Controls, Display, Audio) only shows after pressing Settings
    row.style.display = row.dataset.rroOpen && ca.hidden ? '' : 'none';
    ['menu-map', 'brief', 'install'].forEach(function (id) { var x = document.getElementById(id); if (x) x.style.display = 'none'; });
  }
  setInterval(function () { try { addTitleButton(); titleScreen(); } catch (e) { log('title', e); } }, 500);
  window.addEventListener('pagehide', function () { if (srv) leave(); });

  window.__RR_ONLINE = { open: open, close: close, leave: leave, say: say, live: function () { return live; }, server: function () { return srv; }, ride: tryRide, join: join, configured: configured, players: function () { return Object.keys(remotes).map(function (u) { return remotes[u].name; }); } };
})();
