// Realism Roleplay boot: a FiveM-style loading screen that lists every file the game pulls in, then a
// San Andreas-style title screen (Play / Settings / Saves / Exit Game). Original code and artwork.
(function () {
  'use strict';
  var R = window.RRUI; if (!R || window.RRStart) return;
  var h = R.h, api = R.api;

  R.css('rr-start-css', [
    // loading screen
    '#rr-load{background:#07080b;display:flex;flex-direction:column;z-index:9800}',
    '#rr-load .bg{position:absolute;inset:0;background:radial-gradient(1200px 600px at 75% 20%,rgba(255,122,24,.22),transparent 60%),radial-gradient(900px 500px at 10% 90%,rgba(255,210,63,.12),transparent 60%),linear-gradient(160deg,#0b0d12,#050608);}',
    '#rr-load .bg:after{content:"";position:absolute;inset:0;background:repeating-linear-gradient(0deg,rgba(255,255,255,.025) 0 1px,transparent 1px 3px);}',
    '#rr-load .top{position:relative;display:flex;align-items:center;gap:22px;padding:6vh 6vw 0}',
    '#rr-load .rr-logo{width:118px;height:118px;filter:drop-shadow(0 0 22px rgba(255,140,30,.45));animation:rrPulse 2.4s ease-in-out infinite}',
    '@keyframes rrPulse{50%{transform:scale(1.04);filter:drop-shadow(0 0 34px rgba(255,160,40,.7))}}',
    '#rr-load .title{font-size:44px;font-weight:800;letter-spacing:.04em;line-height:1}',
    '#rr-load .title span{background:linear-gradient(90deg,#ffd23f,#ff7a18);-webkit-background-clip:text;background-clip:text;color:transparent}',
    '#rr-load .sub{opacity:.6;letter-spacing:.3em;text-transform:uppercase;font-size:12px;margin-top:8px}',
    '#rr-load .files{position:relative;flex:1;margin:4vh 6vw 0;overflow:hidden;font:12px/1.55 Consolas,"Courier New",monospace;color:#b9c0cc;mask-image:linear-gradient(transparent,#000 30%);-webkit-mask-image:linear-gradient(transparent,#000 30%);display:flex;flex-direction:column;justify-content:flex-end}',
    '#rr-load .files div{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '#rr-load .files .ok b{color:#2f9e5b}#rr-load .files .go b{color:#ffb02e}#rr-load .files .bad b{color:#e5484d}',
    '#rr-load .foot{position:relative;padding:18px 6vw 6vh}',
    '#rr-load .stat{display:flex;justify-content:space-between;font-size:13px;margin-bottom:8px;opacity:.85}',
    '#rr-load .bar{height:6px;background:rgba(255,255,255,.1);border-radius:3px;overflow:hidden}',
    '#rr-load .bar i{display:block;height:100%;width:0;background:linear-gradient(90deg,#ffd23f,#ff7a18);box-shadow:0 0 14px #ff7a18;transition:width .25s}',
    '#rr-load .tip{margin-top:12px;font-size:12px;opacity:.55}',
    // title screen
    '#rr-title{display:flex;align-items:stretch;z-index:9700;overflow:hidden}',
    '#rr-title .sky{position:absolute;inset:0;background:linear-gradient(180deg,#1d0f2e 0%,#5a1f3d 38%,#e0612f 66%,#f7b345 80%,#2a1408 81%,#0c0604 100%)}',
    '#rr-title .sun{position:absolute;left:62%;top:46%;width:30vh;height:30vh;border-radius:50%;background:radial-gradient(circle,#ffe7a0,#ff9a3c 60%,transparent 70%);filter:blur(1px);animation:rrSun 30s linear infinite alternate}',
    '@keyframes rrSun{to{transform:translateY(4vh)}}',
    '#rr-title svg.city{position:absolute;left:0;right:0;bottom:19%;width:100%;height:30%}',
    '#rr-title .grain{position:absolute;inset:0;background:radial-gradient(transparent 50%,rgba(0,0,0,.65));}',
    '#rr-title .brand{position:absolute;right:6vw;top:8vh;text-align:right}',
    '#rr-title .brand .big{font:italic 900 9vh/0.9 Georgia,"Times New Roman",serif;letter-spacing:-.02em;color:#fff;text-shadow:4px 4px 0 #000,-2px -2px 0 #000,2px -2px 0 #000,-2px 2px 0 #000}',
    '#rr-title .brand .big em{color:#ffb02e;font-style:italic}',
    '#rr-title .brand .small{font:700 2.2vh Arial,sans-serif;letter-spacing:.55em;color:#ffd23f;text-shadow:2px 2px 0 #000;margin-top:1vh}',
    '#rr-title .menu{position:relative;margin:auto 0 12vh 7vw;display:flex;flex-direction:column;gap:.4vh;min-width:34vw}',
    '#rr-title .mi{font:900 4.6vh/1.15 Georgia,"Times New Roman",serif;font-style:italic;color:#d9d9d9;background:none;border:0;text-align:left;cursor:pointer;padding:0;text-shadow:3px 3px 0 #000;letter-spacing:.02em}',
    '#rr-title .mi:hover,#rr-title .mi:focus,#rr-title .mi.sel{color:#ffb02e;outline:none}',
    '#rr-title .mi[disabled]{opacity:.35;pointer-events:none}',
    '#rr-title .head{font:700 2vh Arial;letter-spacing:.3em;color:#ffd23f;text-shadow:2px 2px 0 #000;margin-bottom:1vh}',
    '#rr-title .panel{background:rgba(0,0,0,.72);border:2px solid #000;box-shadow:0 0 0 2px rgba(255,176,46,.5);padding:14px;max-width:62vw}',
    '#rr-title .slot{display:flex;gap:10px;align-items:center;padding:8px 10px;border-bottom:1px solid rgba(255,255,255,.1);font:15px Arial}',
    '#rr-title .slot .n{flex:1}',
    '#rr-title .hint{position:absolute;left:7vw;bottom:4vh;font:13px Arial;opacity:.7;letter-spacing:.08em}',
    '#rr-title .ver{position:absolute;right:2vw;bottom:2vh;font:11px Arial;opacity:.45}',
    '#rr-bye{background:#000;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:20px;z-index:9900}'
  ].join('\n'));

  // ------------------------------------------------------------------ file tracking
  var files = [], seen = {}, pending = {}, bytes = 0, done = false;
  function shortName(u) { try { var x = new URL(u, location.href); return decodeURIComponent(x.pathname.replace(/^.*?\/(play|assets|realism|src)\//, '$1/')); } catch (e) { return String(u); } }
  function addFile(name, size, state) {
    var key = name;
    if (seen[key]) { seen[key].state = state; if (size) seen[key].size = size; render(); return; }
    var f = { name: name, size: size || 0, state: state, t: performance.now() }; seen[key] = f; files.push(f);
    if (size) bytes += size; render();
  }
  try {
    var po = new PerformanceObserver(function (list) {
      list.getEntries().forEach(function (e) {
        var n = shortName(e.name); delete pending[n];
        var size = e.transferSize || e.encodedBodySize || e.decodedBodySize || 0;
        addFile(n, size, e.responseStatus >= 400 ? 'bad' : 'ok');
      });
    });
    po.observe({ type: 'resource', buffered: true });
  } catch (e) { }
  function worldMissingBanner() {
    console.warn(window.__RR_PLAY_REMOTE ? '[Realism Roleplay] Could not download the game data from ' + window.__RR_PLAY_BASE + ' . Check the internet connection and reload.' : '[Realism Roleplay] World data missing: play/world/manifest.json was not found. Reload with ?play=remote to stream it from the original project.');
    function show() {
      if (document.getElementById('rr-world-missing')) return;
      var b = document.createElement('div'); b.id = 'rr-world-missing';
      b.style.cssText = 'position:fixed;left:50%;top:16px;transform:translateX(-50%);z-index:2147483647;max-width:92vw;padding:12px 16px;border-radius:10px;background:rgba(160,20,20,.94);color:#fff;font:600 14px/1.4 system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.5);text-align:center;cursor:pointer';
      b.innerHTML = 'World data missing: <code>play/world/manifest.json</code> not found.<br>Copy your <b>play/world</b> folder (and GTA data files) from your old project into <b>play/</b>, then reload. <span style="opacity:.7">(tap to hide)</span>';
      b.onclick = function () { b.remove(); };
      (document.body || document.documentElement).appendChild(b);
    }
    if (document.body) show(); else document.addEventListener('DOMContentLoaded', show);
  }
  // Files still downloading show up as "loading" until the browser reports them finished.
  if (window.fetch && !window.fetch.__rr) {
    var of = window.fetch;
    var wrapped = function (input) {
      var u = typeof input === 'string' ? input : (input && input.url) || String(input);
      // Missing world pack: answer repeat requests from memory instead of hitting the network every frame.
      if (/play\/world\/manifest\.json(\?|$)/.test(u) && R.__worldMissing) {
        return Promise.resolve(new Response('{"error":"world pack missing"}', { status: 404, statusText: 'Not Found', headers: { 'Content-Type': 'application/json' } }));
      }
      var n = shortName(u);
      if (!done) { pending[n] = 1; addFile(n, 0, 'go'); }
      var p = of.apply(this, arguments);
      p.then(function (r) { if (r.status === 404 && /play\/world\/manifest\.json(\?|$)/.test(u) && !R.__worldMissing) { R.__worldMissing = true; worldMissingBanner(); } if (!done && seen[n] && seen[n].state === 'go') { seen[n].state = r.ok ? 'ok' : 'bad'; render(); } }, function () { if (seen[n]) { seen[n].state = 'bad'; render(); } });
      return p;
    };
    wrapped.__rr = true; window.fetch = wrapped;
  }

  // ------------------------------------------------------------------ loading screen
  var TIPS = ['Press ESC in game for the pause menu.', 'Press ` or F8 to open the developer console. Type help for every command.',
    'Press P (or the Up arrow while on foot) to pull out your phone.', 'Press U in a car to open the mod shop.',
    'Press F9 to start or stop recording, F10 for the Realism Editor.', 'F1 opens the Realism Roleplay Engine graphics panel.',
    'Shift+F2 opens vehicle physics, F4 opens gameplay settings.', 'F3 shows your XYZ coordinates (press again for the detailed view).', 'F2 (or F6 › Markers) lets you place and configure every marker.', 'Walk up to any house door and press E to go inside.', 'The HUD is GTA V style now. Type "hud sa" in the terminal (F8) for the original look.'];
  var load = h('div', { id: 'rr-load', class: 'rr-ov' });
  var list = h('div', { class: 'files' });
  var bar = h('i'), stL = h('span'), stR = h('span'), tip = h('div', { class: 'tip' }, TIPS[0]);
  load.appendChild(h('div', { class: 'bg' }));
  load.appendChild(h('div', { class: 'top' }, [h('div', { class: 'rr-logo', html: R.LOGO }),
    h('div', null, [h('div', { class: 'title', html: 'REALISM <span>ROLEPLAY</span>' }), h('div', { class: 'sub' }, 'San Andreas · Free Roam Engine')])]));
  load.appendChild(list);
  load.appendChild(h('div', { class: 'foot' }, [h('div', { class: 'stat' }, [stL, stR]), h('div', { class: 'bar' }, bar), tip]));
  function mount(el) { (document.body || document.documentElement).appendChild(el); }
  if (document.body) mount(load); else document.addEventListener('DOMContentLoaded', function () { mount(load); });
  R.takeOver();

  var shown = 0, rq = false, tipI = 0;
  function fmt(b) { return b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : b > 1024 ? Math.round(b / 1024) + ' KB' : b + ' B'; }
  function render() { if (rq || done) return; rq = true; requestAnimationFrame(draw); }
  function progress() {
    var a = api();
    if (a && a.ready && a.ready()) return 1;
    var okCount = files.filter(function (f) { return f.state !== 'go'; }).length;
    // There is no file manifest up front, so the bar eases toward 95% as files land and jumps to 100% when the world is ready.
    return Math.min(0.95, 1 - Math.exp(-okCount / 45) * 0.97);
  }
  function draw() {
    rq = false;
    var rows = files.slice(-40);
    list.innerHTML = '';
    rows.forEach(function (f) {
      var tag = f.state === 'ok' ? '[ OK ]' : f.state === 'bad' ? '[FAIL]' : '[LOAD]';
      list.appendChild(h('div', { class: f.state }, [h('b', null, tag), ' ' + f.name + (f.size ? '  (' + fmt(f.size) + ')' : '')]));
    });
    var p = progress(); shown = Math.max(shown, p);
    bar.style.width = (shown * 100).toFixed(1) + '%';
    var loading = Object.keys(pending).length;
    stL.textContent = shown >= 1 ? 'World ready' : (loading ? 'Loading ' + loading + ' file' + (loading > 1 ? 's' : '') + '…' : 'Building the world…');
    stR.textContent = files.length + ' files · ' + fmt(bytes) + ' · ' + Math.round(shown * 100) + '%';
  }
  var tipT = setInterval(function () { tipI = (tipI + 1) % TIPS.length; tip.textContent = TIPS[tipI]; }, 4500);
  var escBtn = null;
  var poll = setInterval(function () {
    draw();
    // If the world never becomes ready (missing data pack, GPU error), offer the original menu so its message is visible.
    if (!escBtn && performance.now() > 60000) {
      var msg = document.querySelector('#game-menu .menu-message');
      escBtn = h('button', { class: 'rr-btn', style: { marginTop: '12px' }, onclick: function () { document.documentElement.classList.add('rr-classic'); load.remove(); clearInterval(poll); } }, 'Taking long? Show the classic loader' + (msg && msg.textContent ? ' (' + msg.textContent.slice(0, 80) + ')' : ''));
      load.querySelector('.foot').appendChild(escBtn);
    }
    var a = api();
    if (a && a.ready && a.ready()) { clearInterval(poll); clearInterval(tipT); setTimeout(finishLoading, 600); }
  }, 250);

  function finishLoading() {
    done = true; draw();
    load.style.transition = 'opacity .6s'; load.style.opacity = '0';
    setTimeout(function () { load.remove(); }, 650);
    var a = api();
    if (a && a.isStarted()) return; // someone already started the game
    showTitle();
  }

  // ------------------------------------------------------------------ title screen
  var title = null, menu = null, page = 'main';
  var CITY = '<svg class="city" viewBox="0 0 1000 300" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg"><g fill="#0b0605">' +
    '<path d="M0 300V210h40v-30h30v50h25v-90h45v120h20v-60h35v-40h20v100h40V150h50v80h20v-50h30v120h25v-70h35v-110h50v180h25v-80h40v60h30v-120h45v140h30v-60h25v-30h35v90h40V170h40v60h30v-40h40v110z"/>' +
    '<path d="M760 300V120l6-40 6 40v180zM118 300V140l4-25 4 25v160z"/>' +
    '<g transform="translate(860 120)"><path d="M10 180 14 40 18 180z"/><path d="M14 40c-30-10-50 0-60 15 20-12 40-12 60-15zM14 40c30-12 55-4 64 12-22-10-42-10-64-12zM14 40c-14-22-36-26-50-20 18 2 34 8 50 20zM14 40c16-24 40-26 52-18-18 0-36 6-52 18z"/></g>' +
    '<g transform="translate(40 150) scale(.8)"><path d="M10 180 14 40 18 180z"/><path d="M14 40c-30-10-50 0-60 15 20-12 40-12 60-15zM14 40c30-12 55-4 64 12-22-10-42-10-64-12zM14 40c-14-22-36-26-50-20 18 2 34 8 50 20zM14 40c16-24 40-26 52-18-18 0-36 6-52 18z"/></g>' +
    '</g></svg>';

  function showTitle() {
    if (title) return;
    R.takeOver();
    title = h('div', { id: 'rr-title', class: 'rr-ov' });
    title.appendChild(h('div', { class: 'sky' }));
    title.appendChild(h('div', { class: 'sun' }));
    title.appendChild(h('div', { html: CITY }));
    title.appendChild(h('div', { class: 'grain' }));
    title.appendChild(h('div', { class: 'brand' }, [h('div', { class: 'big', html: 'Realism<br><em>Roleplay</em>' }), h('div', { class: 'small' }, 'SAN ANDREAS')]));
    menu = h('div', { class: 'menu' });
    title.appendChild(menu);
    title.appendChild(h('div', { class: 'hint' }, '↑ ↓ select  ·  ENTER confirm  ·  ESC back'));
    title.appendChild(h('div', { class: 'ver' }, 'Realism Roleplay Engine · RRUI ' + R.version));
    document.body.appendChild(title);
    R.open('title', { esc: function () { if (page !== 'main') { go('main'); } return true; } });
    go('main');
  }
  function hideTitle() { if (!title) return; R.close('title', true); title.remove(); title = null; }

  function item(label, fn, dis) { return h('button', { class: 'mi', onclick: fn, disabled: dis || null }, label); }
  function go(p) {
    page = p; menu.innerHTML = '';
    var saves = R.saves(), any = saves.some(Boolean);
    if (p === 'main') {
      menu.appendChild(item('Play', function () { go('play'); }));
      menu.appendChild(item('Settings', function () { go('settings'); }));
      menu.appendChild(item('Saves', function () { go('saves'); }));
      menu.appendChild(item('Exit Game', function () { go('exit'); }));
    } else if (p === 'play') {
      menu.appendChild(h('div', { class: 'head' }, 'PLAY'));
      menu.appendChild(item('Load Game', function () { go('load'); }, !any));
      menu.appendChild(item('Start New Game', function () { draftKind = 'new'; draft = null; go('create'); }));
      menu.appendChild(item('Join Free Roam', function () { draftKind = 'freeroam'; draft = null; go('create'); }));
      menu.appendChild(item('Back', function () { go('main'); }));
    } else if (p === 'create') {
      // Player creation: name, player model and where you spawn. Starts the chosen mode with this character.
      var cur = R.activeCharacter && R.activeCharacter();
      if (!draft) draft = { name: cur ? cur.name : 'Carl Johnson', skin: (cur && cur.skin) || 'cj', spawn: (cur && cur.spawn) || 'grove' };
      menu.appendChild(h('div', { class: 'head' }, draftKind === 'new' ? 'CREATE YOUR CHARACTER' : 'FREE ROAM CHARACTER'));
      var lab = function (t, el) { return h('label', { style: { display: 'block', margin: '0 0 10px' } }, [h('div', { class: 'rr-muted', style: { font: '13px Arial', marginBottom: '3px' } }, t), el]); };
      var nm = h('input', { class: 'rr-in', type: 'text', value: draft.name, maxlength: '32', style: { width: '100%' } });
      nm.addEventListener('input', function () { draft.name = nm.value.slice(0, 32); });
      var sk = h('select', { class: 'rr-in', style: { width: '100%' } });
      R.SKINS.forEach(function (o) { var op = h('option', { value: o[0] }, o[1] + (o[0] === 'cj' ? '' : '  (' + o[0] + ')')); if (o[0] === draft.skin) op.selected = true; sk.appendChild(op); });
      sk.addEventListener('change', function () { draft.skin = sk.value; });
      var spd = h('div', { class: 'rr-muted', style: { font: '12px Arial', marginTop: '3px' } });
      var sp = h('select', { class: 'rr-in', style: { width: '100%' } });
      var spDesc = function () { var o = R.SPAWNS.find(function (x) { return x[0] === draft.spawn; }); spd.textContent = o ? o[2] : ''; };
      R.SPAWNS.forEach(function (o) { var op = h('option', { value: o[0] }, o[1]); if (o[0] === draft.spawn) op.selected = true; sp.appendChild(op); });
      sp.addEventListener('change', function () { draft.spawn = sp.value; spDesc(); }); spDesc();
      menu.appendChild(h('div', { class: 'panel', style: { font: '15px Arial', marginBottom: '1vh', minWidth: '320px' } }, [
        lab('Name', nm), lab('Player model', sk), lab('Spawn location', h('div', null, [sp, spd])),
        h('div', { class: 'rr-muted', style: { font: '12px Arial' } }, (draftKind === 'new' ? 'A new game gives you $500. Your save slots stay untouched. ' : '') + 'Change models and spawn later in ESC → Characters.')
      ]));
      menu.appendChild(item(draftKind === 'new' ? 'Start New Game' : 'Join Free Roam', function () {
        var c = { name: (draft.name || '').trim() || 'Carl Johnson', skin: draft.skin, spawn: draft.spawn };
        var old = R.activeCharacter && R.activeCharacter();
        var ch = Object.assign({ job: 'Civilian', age: 24, color: '#2f9e5b', bio: '', made: Date.now(), played: 0 }, old && old.name === c.name ? old : {}, c);
        begin(draftKind, undefined, ch);
      }));
      menu.appendChild(item('Back', function () { go('play'); }));
    } else if (p === 'confirmNew') {
      menu.appendChild(h('div', { class: 'head' }, 'START A NEW GAME?'));
      menu.appendChild(h('div', { class: 'panel', style: { font: '15px Arial', marginBottom: '1vh' } }, 'A new game starts you at your character\'s spawn location with $500. Your save slots stay untouched.'));
      menu.appendChild(item('Yes', function () { begin('new'); }));
      menu.appendChild(item('No', function () { go('play'); }));
    } else if (p === 'load' || p === 'saves') {
      menu.appendChild(h('div', { class: 'head' }, p === 'load' ? 'LOAD GAME' : 'SAVES'));
      var panel = h('div', { class: 'panel' });
      saves.forEach(function (s, i) {
        var row = h('div', { class: 'slot' }, [h('b', null, (i + 1) + '.'), h('div', { class: 'n' }, s ? [s.name + ' · ' + (s.mode === 'freeroam' ? 'Free Roam' : 'Story'), h('div', { class: 'rr-muted', style: { fontSize: '12px' } }, new Date(s.ts).toLocaleString() + ' · ' + R.money(s.state && s.state.money))] : h('span', { class: 'rr-muted' }, 'Empty slot'))]);
        if (s) {
          row.appendChild(h('button', { class: 'rr-btn', onclick: function () { begin('load', i); } }, 'Load'));
          if (p === 'saves') row.appendChild(h('button', { class: 'rr-btn', onclick: function () { if (confirm('Delete save slot ' + (i + 1) + '?')) { R.deleteSave(i); go('saves'); } } }, 'Delete'));
        }
        panel.appendChild(row);
      });
      if (p === 'saves') panel.appendChild(h('div', { class: 'rr-muted', style: { font: '12px Arial', marginTop: '8px' } }, 'Save during play from the pause menu (ESC → Home → Save Game). Free Roam also saves itself every 30 seconds.'));
      menu.appendChild(panel);
      menu.appendChild(item('Back', function () { go(p === 'load' ? 'play' : 'main'); }));
    } else if (p === 'settings') {
      menu.appendChild(h('div', { class: 'head' }, 'SETTINGS'));
      var g = window.RRGfx;
      menu.appendChild(item('Graphics (Realism Roleplay Engine)', function () { window.RREngine && window.RREngine.open(); }, !window.RREngine));
      menu.appendChild(item('Vehicle Physics', function () { window.RRVehicle && window.RRVehicle.open(); }, !window.RRVehicle));
      menu.appendChild(item('Gameplay', function () { window.RRFreeRoamSettings && window.RRFreeRoamSettings.toggle(); }, !window.RRFreeRoamSettings));
      if (g) menu.appendChild(item('RTX Effects: ' + (g.get('enabled') ? 'On' : 'Off'), function () { g.set('enabled', !g.get('enabled')); go('settings'); }));
      menu.appendChild(item('Back', function () { go('main'); }));
    } else if (p === 'exit') {
      menu.appendChild(h('div', { class: 'head' }, 'EXIT GAME?'));
      menu.appendChild(item('Yes', exitGame));
      menu.appendChild(item('No', function () { go('main'); }));
    }
    var first = menu.querySelector('button:not([disabled])'); if (first) first.focus();
  }
  var draft = null, draftKind = 'new';
  function begin(kind, slot, ch) {
    if (!R.startGame(kind, slot, ch)) return;
    hideTitle();
  }
  function exitGame() {
    hideTitle();
    try { window.close(); } catch (e) { }
    var bye = h('div', { id: 'rr-bye', class: 'rr-ov' }, [h('div', { class: 'rr-logo', style: { width: '90px', height: '90px' }, html: R.LOGO }),
      h('div', { style: { font: 'italic 900 34px Georgia,serif' } }, 'Thanks for playing'),
      h('div', { class: 'rr-muted' }, 'You can close this tab now.'),
      h('button', { class: 'rr-btn', onclick: function () { bye.remove(); showTitle(); } }, 'Back to title screen')]);
    document.body.appendChild(bye);
  }
  // Arrow keys move through the title menu like the original.
  window.addEventListener('keydown', function (e) {
    if (!title || R.top() !== 'title' || R.typing(e)) return;
    var b = Array.prototype.slice.call(menu.querySelectorAll('button:not([disabled])'));
    if (!b.length) return;
    var i = b.indexOf(document.activeElement);
    if (e.code === 'ArrowDown' || e.code === 'ArrowUp') { e.preventDefault(); e.stopImmediatePropagation(); i = (i + (e.code === 'ArrowDown' ? 1 : -1) + b.length) % b.length; b[i].focus(); }
    else if (e.code === 'Enter' || e.code === 'NumpadEnter') { if (i >= 0) { e.preventDefault(); e.stopImmediatePropagation(); b[i].click(); } }
  }, true);

  R.on('start', function () { hideTitle(); });
  window.RRStart = { showTitle: showTitle, hideTitle: hideTitle, files: function () { return files.slice(); }, quitToTitle: function () { R.autosave(); location.reload(); } };
})();
