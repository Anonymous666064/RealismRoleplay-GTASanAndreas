// Realism Roleplay: GTA V-style pause menu.
// Tabs: Home, Map, Settings, Characters, RealismRoleplayEngine. Opens on Escape while playing (routed by rr-ui-core),
// holds the game while open and resumes it on close. Original code and art.
(function () {
  'use strict';
  var R = window.RRUI;
  if (!R) { console.warn('[RR pause] rr-ui-core.js is missing'); return; }
  var h = R.h, api = R.api;

  R.css('rr-pause-css', [
    '#rr-pause{background:radial-gradient(ellipse at 30% 20%,rgba(30,40,60,.72),rgba(0,0,0,.86));backdrop-filter:blur(6px) saturate(.8);-webkit-backdrop-filter:blur(6px) saturate(.8);display:flex;flex-direction:column;padding:4vh 6vw}',
    '#rr-pause .top{display:flex;align-items:flex-end;justify-content:space-between;gap:20px}',
    '#rr-pause .title{font:italic 900 42px/1 "Arial Black",Impact,sans-serif;letter-spacing:-1px;text-shadow:0 3px 0 rgba(0,0,0,.4)}',
    '#rr-pause .title small{display:block;font:600 12px "Segoe UI",Arial;letter-spacing:.3em;opacity:.7;margin-top:6px;font-style:normal}',
    '#rr-pause .who{text-align:right;font-size:13px;line-height:1.5}',
    '#rr-pause .who b{font-size:18px}',
    '#rr-pause .who .cash{color:#7ee08c;font-weight:700}',
    '#rr-pause .tabs{display:flex;gap:3px;margin-top:18px}',
    '#rr-pause .tab{flex:1;padding:10px 6px;text-align:center;background:rgba(0,0,0,.55);font-weight:700;font-size:13px;letter-spacing:.04em;text-transform:uppercase;cursor:pointer;border-top:4px solid transparent;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '#rr-pause .tab:hover{background:rgba(255,255,255,.12)}',
    '#rr-pause .tab.on{background:#fff;color:#000;border-top-color:#5aa9ff}',
    '#rr-pause .tabhint{display:flex;justify-content:space-between;font-size:11px;opacity:.6;margin-top:4px}',
    '#rr-pause .body{flex:1;min-height:0;display:flex;gap:10px;margin-top:10px}',
    '#rr-pause .col{background:rgba(0,0,0,.6);padding:14px;min-height:0;overflow:auto;scrollbar-width:thin}',
    '#rr-pause .menu{width:260px;flex:none;display:flex;flex-direction:column;gap:2px;padding:6px}',
    '#rr-pause .mi{padding:10px 12px;cursor:pointer;font-weight:600;display:flex;justify-content:space-between}',
    '#rr-pause .mi:hover{background:rgba(255,255,255,.12)}',
    '#rr-pause .mi.on{background:#fff;color:#000}',
    '#rr-pause .main{flex:1}',
    '#rr-pause .stat{display:grid;grid-template-columns:150px 1fr;gap:6px 14px;font-size:14px}',
    '#rr-pause .stat span:nth-child(odd){opacity:.65}',
    '#rr-pause .meter{height:8px;background:rgba(255,255,255,.15);margin-top:5px}',
    '#rr-pause .meter b{display:block;height:100%}',
    '#rr-pause .sl{display:grid;grid-template-columns:170px 1fr 54px;gap:10px;align-items:center;margin:6px 0}',
    '#rr-pause .sl input{width:100%;accent-color:#5aa9ff}',
    '#rr-pause .sl .v{text-align:right;font-variant-numeric:tabular-nums;opacity:.8}',
    '#rr-pause .foot{display:flex;gap:18px;justify-content:flex-end;font-size:12px;opacity:.75;margin-top:8px}',
    '#rr-pause .foot kbd,#rr-pause kbd{background:#fff;color:#000;border-radius:3px;padding:0 5px;font:700 11px Arial;margin-right:4px}',
    '#rr-pause canvas.map{width:100%;height:100%;display:block;cursor:crosshair;background:#1a2a36}',
    '#rr-pause .char{display:flex;gap:12px;align-items:center;padding:10px;border:1px solid rgba(255,255,255,.15);margin-bottom:6px;cursor:pointer}',
    '#rr-pause .char.on{border-color:#5aa9ff;background:rgba(90,169,255,.15)}',
    '#rr-pause .av{width:46px;height:46px;border-radius:50%;flex:none;display:flex;align-items:center;justify-content:center;font:900 20px Arial}',
    '#rr-panel-shim{display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.5);z-index:9100}',
    '#rr-panel-shim .box{background:#11141a;border:1px solid #333;min-width:340px;max-width:92vw;max-height:86vh;overflow:auto;padding:16px 18px}',
    '@media (max-width:760px){#rr-pause{padding:2vh 2vw}#rr-pause .menu{width:150px}#rr-pause .title{font-size:28px}#rr-pause .sl{grid-template-columns:110px 1fr 44px}}'
  ].join('\n'));

  var TABS = [['home', 'Home'], ['map', 'Map'], ['settings', 'Settings'], ['chars', 'Characters'], ['engine', 'RealismRoleplayEngine']];
  var root = null, tab = 'home', sub = {}, mapTimer = 0, clock = 0, resumeOnClose = true;

  // ---------------------------------------------------------------- characters (kept in the profile)
  var COLORS = ['#e5484d', '#5aa9ff', '#2f9e5b', '#ffb02e', '#a970ff', '#ff7ab6', '#3dd6d0', '#c9c9c9'];
  function chars() {
    var p = R.profile;
    if (!p.chars || !p.chars.list || !p.chars.list.length) {
      p.chars = { active: 0, list: [{ name: 'Carl Johnson', job: 'Civilian', age: 24, color: COLORS[2], bio: 'Back in Los Santos.', made: Date.now(), played: 0 }] };
      R.saveProfile();
    }
    return p.chars;
  }
  function activeChar() { var c = chars(); return c.list[c.active] || c.list[0]; }

  // ---------------------------------------------------------------- open / close
  function open(which) {
    var a = api();
    if (!a || !a.isStarted()) return false;
    if (root) { if (which) show(which); return true; }
    R.takeOver();
    root = h('div', { class: 'rr-ov', id: 'rr-pause' });
    document.body.appendChild(root);
    resumeOnClose = true;
    R.open('pause', { onClose: function () { teardown(); if (resumeOnClose) { var b = api(); if (b && b.isPaused()) b.play(); } } });
    if (!a.isPaused()) a.pause();
    show(which || tab);
    clock = setInterval(header, 1000);
    return true;
  }
  function teardown() { clearInterval(clock); clearInterval(mapTimer); if (root) root.remove(); root = null; }
  function close(resume) { resumeOnClose = resume !== false; R.close('pause'); }
  function isOpen() { return !!root; }

  function header() {
    if (!root) return;
    var w = root.querySelector('.who'); if (!w) return;
    var a = api(), c = activeChar(), t = a.time ? a.time() : 0;
    var near = R.nearest();
    w.innerHTML = '';
    w.appendChild(h('b', null, c.name));
    w.appendChild(h('div', null, [h('span', { class: 'cash' }, R.money(a.money)), ' · Bank ' + R.money(R.profile.bank)]));
    w.appendChild(h('div', { class: 'rr-muted' }, (R.mode === 'freeroam' ? 'Free Roam' : 'Story') + ' · ' + pad(Math.floor(t / 60)) + ':' + pad(Math.floor(t % 60)) + (near ? ' · ' + near.loc.name : '')));
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function show(which) {
    tab = which; if (!root) return;
    clearInterval(mapTimer);
    root.innerHTML = '';
    root.appendChild(h('div', { class: 'top' }, [
      h('div', { class: 'title' }, ['Realism Roleplay', h('small', null, 'SAN ANDREAS · PAUSED')]),
      h('div', { class: 'who' })
    ]));
    var tabs = h('div', { class: 'tabs' });
    TABS.forEach(function (t) { tabs.appendChild(h('div', { class: 'tab' + (t[0] === tab ? ' on' : ''), onclick: function () { show(t[0]); } }, t[1])); });
    root.appendChild(tabs);
    root.appendChild(h('div', { class: 'tabhint' }, [h('span', null, [h('kbd', null, 'Q'), 'previous tab']), h('span', null, [h('kbd', null, 'E'), 'next tab'])]));
    var body = h('div', { class: 'body' });
    root.appendChild(body);
    ({ home: homeTab, map: mapTab, settings: settingsTab, chars: charsTab, engine: engineTab })[tab](body);
    root.appendChild(h('div', { class: 'foot' }, [h('span', null, [h('kbd', null, 'Esc'), 'Resume']), h('span', null, [h('kbd', null, 'Q/E'), 'Tabs']), h('span', null, [h('kbd', null, 'F8'), 'Terminal'])]));
    header();
  }

  // A left menu with pages; the chosen page renders into the main column.
  function paged(body, key, pages) {
    var menu = h('div', { class: 'col menu' }), main = h('div', { class: 'col main' });
    body.appendChild(menu); body.appendChild(main);
    var cur = sub[key] && pages.some(function (p) { return p[0] === sub[key]; }) ? sub[key] : pages[0][0];
    function pick(id) {
      sub[key] = id; cur = id;
      Array.prototype.forEach.call(menu.children, function (m) { m.classList.toggle('on', m.dataset.id === id); });
      main.innerHTML = '';
      var p = pages.find(function (x) { return x[0] === id; });
      try { p[2](main); } catch (e) { main.appendChild(h('div', { class: 'rr-muted' }, 'This page could not load: ' + e.message)); console.warn('[RR pause]', e); }
    }
    pages.forEach(function (p) { menu.appendChild(h('div', { class: 'mi', 'data-id': p[0], onclick: function () { if (p[3]) p[3](); else pick(p[0]); } }, [h('span', null, p[1]), h('span', null, '›')])); });
    pick(cur);
    return { pick: pick, main: main };
  }
  function H(t) { return h('div', { class: 'rr-h' }, t); }
  function btn(label, fn, cls) { return h('button', { class: 'rr-btn' + (cls ? ' ' + cls : ''), onclick: fn }, label); }
  function slider(label, get, set, min, max, step, fmt) {
    var v = h('span', { class: 'v' }, (fmt || String)(get()));
    var i = h('input', { type: 'range', min: min, max: max, step: step, value: get() });
    i.addEventListener('input', function () { set(+i.value); v.textContent = (fmt || String)(+i.value); });
    i.addEventListener('keydown', function (e) { e.stopPropagation(); });
    return h('div', { class: 'sl' }, [h('span', null, label), i, v]);
  }
  function toggle(label, get, set) {
    var b = h('button', { class: 'rr-btn' + (get() ? ' on' : ''), style: { minWidth: '64px', textAlign: 'center' } }, get() ? 'ON' : 'OFF');
    b.onclick = function () { set(!get()); b.classList.toggle('on', !!get()); b.textContent = get() ? 'ON' : 'OFF'; };
    return h('div', { class: 'sl' }, [h('span', null, label), h('span'), b]);
  }
  function choice(label, opts, get, set) {
    var row = h('div', { class: 'rr-row' });
    function draw() { row.innerHTML = ''; opts.forEach(function (o) { row.appendChild(btn(o[1], function () { set(o[0]); draw(); }, get() === o[0] ? 'on' : '')); }); }
    draw();
    return h('div', { style: { margin: '8px 0' } }, [h('div', { class: 'rr-muted', style: { marginBottom: '4px' } }, label), row]);
  }
  var x2 = function (v) { return (+v).toFixed(2); };

  // ---------------------------------------------------------------- Home
  function moneyBox(main) {
    var a = api();
    main.appendChild(H('Give yourself money'));
    var inp = h('input', { class: 'rr-in', type: 'number', min: '1', placeholder: 'Amount', style: { width: '160px' } });
    inp.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.code === 'Enter') give(+inp.value); });
    function give(n) { n = Math.floor(n); if (!(n > 0)) { R.toast('Enter an amount', 'err'); return; } R.addCash(n, 'Gift to self'); R.toast('+' + R.money(n) + ' cash', 'ok'); header(); }
    main.appendChild(h('div', { class: 'rr-row' }, [inp, btn('Give', function () { give(+inp.value); }),
      btn('+$1,000', function () { give(1000); }), btn('+$10,000', function () { give(10000); }), btn('+$100,000', function () { give(100000); }), btn('+$1,000,000', function () { give(1e6); })]));
    main.appendChild(h('div', { class: 'rr-row', style: { marginTop: '8px' } }, [
      btn('Move $10,000 cash → bank', function () { if (a.money < 10000) return R.toast('Not enough cash', 'err'); a.money -= 10000; R.profile.bank += 10000; R.logTx('Deposit', 10000, 'bank'); R.saveProfile(); header(); }),
      btn('Move $10,000 bank → cash', function () { if (R.profile.bank < 10000) return R.toast('Not enough in the bank', 'err'); R.profile.bank -= 10000; a.money += 10000; R.logTx('Withdrawal', -10000, 'bank'); R.saveProfile(); header(); })
    ]));
  }
  function spawnerBox(main) {
    var wrap = h('div', { class: 'rr-spawn-center', style: { maxWidth: '820px', width: '100%', margin: '0 auto', textAlign: 'left' } });
    var hd = H('Vehicle spawner · ' + R.VEH.length + ' vehicles'); hd.style.textAlign = 'center';
    wrap.appendChild(hd);
    wrap.appendChild(R.buildSpawner(function (v) { close(); setTimeout(function () { R.spawn(v); }, 150); }));
    main.appendChild(wrap);
  }
  function modBox(main) {
    var a = api(), inCar = !!(a.inCar && a.inCar());
    main.appendChild(H('Vehicle mod shop'));
    if (!window.RRModShop) { main.appendChild(h('div', { class: 'rr-muted' }, 'The mod shop add-on did not load.')); return; }
    if (!inCar) { main.appendChild(h('div', { class: 'rr-muted' }, 'Get in a car to open the mod shop. Outside the menu, press U in any car.')); }
    main.appendChild(h('div', { class: 'rr-muted', style: { margin: '4px 0 10px' } }, 'Respray, engine, brakes, gearbox, suspension, turbo, tyres, armour, nitro, hydraulics and repairs. Parts are paid from cash first, then the bank.'));
    main.appendChild(btn('Open mod shop', function () { if (window.RRModShop.open({ fromPause: true }) === false) return; }, inCar ? 'on' : ''));
  }
  function homeTab(body) {
    paged(body, 'home', [
      ['status', 'Status', function (m) {
        var a = api(), hp = a.health ? a.health() : 0, ar = a.armour ? a.armour() : 0, w = a.wanted ? a.wanted() : 0, c = activeChar();
        var p = R.profile, vh = a.vehicleHealth ? a.vehicleHealth() : null, model = a.vehicleModel ? a.vehicleModel() : null;
        m.appendChild(H(c.name + ' · ' + c.job));
        m.appendChild(h('div', { class: 'stat' }, [
          h('span', null, 'Cash'), h('span', null, R.money(a.money)),
          h('span', null, 'Bank'), h('span', null, R.money(p.bank)),
          h('span', null, 'Health'), h('span', null, [Math.round(hp) + '', h('div', { class: 'meter' }, h('b', { style: { width: Math.min(100, hp) + '%', background: '#2f9e5b' } }))]),
          h('span', null, 'Armour'), h('span', null, [Math.round(ar) + '', h('div', { class: 'meter' }, h('b', { style: { width: Math.min(100, ar) + '%', background: '#5aa9ff' } }))]),
          h('span', null, 'Wanted level'), h('span', null, w ? '★'.repeat(w) + '☆'.repeat(Math.max(0, 6 - w)) : 'None'),
          h('span', null, 'Vehicle'), h('span', null, vh == null ? 'On foot' : (model ? model + ' · ' : '') + Math.round(vh / 10) + '% condition'),
          h('span', null, 'Jobs done'), h('span', null, String(p.stats.jobs) + ' (' + R.money(p.stats.earned) + ' earned)'),
          h('span', null, 'Garage'), h('span', null, p.garage.length + ' vehicle' + (p.garage.length === 1 ? '' : 's')),
          h('span', null, 'Home'), h('span', null, p.home || 'None yet')
        ]));
        m.appendChild(H('Quick actions'));
        m.appendChild(h('div', { class: 'rr-row' }, [
          btn('Resume', function () { close(); }, 'on'),
          btn('Heal & armour', function () { a.heal(); R.toast('Healed', 'ok'); show('home'); }),
          btn('Repair vehicle', function () { var ok = a.fixVehicle(); R.toast(ok ? 'Vehicle repaired' : 'You are not in a vehicle', ok ? 'ok' : 'err'); }),
          btn('Clear wanted level', function () { a.wanted(0); R.toast('Wanted level cleared', 'ok'); show('home'); }),
          btn('Phone', function () { close(); window.RRPhone && window.RRPhone.open(); }),
          btn('Terminal', function () { close(); window.RRTerminal && window.RRTerminal.open(); }),
          btn('Rockstar-style Editor', function () { close(); window.RRRecorder && window.RRRecorder.openEditor(); })
        ]));
      }],
      ['money', 'Money', moneyBox],
      ['spawn', 'Vehicle Spawner', spawnerBox],
      ['mods', 'Mod Shop', modBox],
      ['save', 'Save Game', function (m) {
        m.appendChild(H('Save slots'));
        var list = h('div');
        function draw() {
          list.innerHTML = '';
          R.saves().forEach(function (s, i) {
            list.appendChild(h('div', { class: 'rr-row', style: { padding: '6px 0', borderBottom: '1px solid rgba(255,255,255,.08)' } }, [
              h('div', { style: { flex: '1' } }, [h('b', null, 'Slot ' + (i + 1) + ': '), s ? s.name + ' · ' + (s.mode === 'freeroam' ? 'Free Roam' : 'Story') + ' · ' + new Date(s.ts).toLocaleString() : h('span', { class: 'rr-muted' }, 'Empty')]),
              btn(s ? 'Overwrite' : 'Save here', function () { R.writeSave(i); draw(); }),
              s ? btn('Delete', function () { R.deleteSave(i); draw(); }) : null
            ]));
          });
        }
        draw(); m.appendChild(list);
      }],
      ['quit', 'Quit to Title', null, function () { if (confirm('Quit to the title screen? Free Roam progress is saved automatically.')) { if (window.RRStart) window.RRStart.quitToTitle(); else location.reload(); } }]
    ]);
  }

  // ---------------------------------------------------------------- Map
  // A drawn overview of San Andreas (6000 × 6000 units) with every saved location; click to set a waypoint and teleport.
  var REGIONS = [
    ['Los Santos', 44, 2900, -2900, 3000, -700, '#2a3d2a'], ['Red County', 0, 300, -700, 3000, 900, '#33402a'],
    ['Flint County', 0, -1600, -2900, 300, -700, '#2f3b2a'], ['Whetstone', 0, -3000, -2900, -1600, -1000, '#2c3b2c'],
    ['San Fierro', 0, -3000, -1000, -1200, 1500, '#2b3540'], ['Tierra Robada', 0, -3000, 1500, -700, 3000, '#3d3a2c'],
    ['Bone County', 0, -700, 500, 900, 3000, '#4a4130'], ['Las Venturas', 0, 900, 600, 3000, 3000, '#453d2e']
  ];
  function mapTab(body) {
    var side = h('div', { class: 'col menu', style: { width: '280px' } });
    var wrap = h('div', { class: 'col main', style: { padding: '0', position: 'relative' } });
    var cv = h('canvas', { class: 'map' }); wrap.appendChild(cv);
    body.appendChild(wrap); body.appendChild(side);
    var hover = null, target = null;
    side.appendChild(btn('Open full GTA map', function () {
      var a = api(); close(false); setTimeout(function () { if (!a.map(true)) { R.toast('The full map is not available right now', 'err'); open('map'); } }, 60);
    }, 'on'));
    side.appendChild(H('Locations · click to teleport'));
    var q = h('input', { class: 'rr-in', placeholder: 'Filter…', style: { width: '100%', marginBottom: '6px' } });
    q.addEventListener('keydown', function (e) { e.stopPropagation(); });
    var list = h('div'); side.appendChild(q); side.appendChild(list);
    function drawList() {
      list.innerHTML = ''; var f = q.value.toLowerCase();
      R.LOC.filter(function (l) { return !f || l.name.toLowerCase().indexOf(f) >= 0; }).forEach(function (l) {
        list.appendChild(h('div', { class: 'mi', style: { fontWeight: '500', padding: '6px 8px' }, onmouseenter: function () { hover = l; draw(); }, onclick: function () { go(l); } }, [h('span', null, l.name), h('span', { class: 'rr-muted' }, Math.round(R.distTo(l.x, l.y) / 10) / 100 + ' km')]));
      });
    }
    q.addEventListener('input', drawList);
    function go(l) { close(); setTimeout(function () { R.tpLoc(l); }, 120); }
    function size() { var r = wrap.getBoundingClientRect(); var d = Math.min(devicePixelRatio || 1, 2); cv.width = Math.max(200, r.width * d); cv.height = Math.max(200, r.height * d); }
    function proj(x, y) { var s = Math.min(cv.width, cv.height) / 6000, ox = (cv.width - 6000 * s) / 2, oy = (cv.height - 6000 * s) / 2; return [ox + (x + 3000) * s, oy + (3000 - y) * s, s]; }
    function unproj(px, py) { var s = Math.min(cv.width, cv.height) / 6000, ox = (cv.width - 6000 * s) / 2, oy = (cv.height - 6000 * s) / 2; return [(px - ox) / s - 3000, 3000 - (py - oy) / s]; }
    function draw() {
      var g = cv.getContext('2d'); if (!g) return;
      g.fillStyle = '#16303f'; g.fillRect(0, 0, cv.width, cv.height);
      REGIONS.forEach(function (r) {
        var a = proj(r[2], r[5]), b = proj(r[4], r[3]);
        g.fillStyle = r[6]; g.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
        g.fillStyle = 'rgba(255,255,255,.28)'; g.font = Math.round(12 * (devicePixelRatio || 1)) + 'px Arial'; g.fillText(r[0].toUpperCase(), a[0] + 8, a[1] + 18);
      });
      g.strokeStyle = 'rgba(255,255,255,.06)'; g.lineWidth = 1;
      for (var i = -3000; i <= 3000; i += 500) { var p1 = proj(i, -3000), p2 = proj(i, 3000); g.beginPath(); g.moveTo(p1[0], p1[1]); g.lineTo(p2[0], p2[1]); g.stroke(); var p3 = proj(-3000, i), p4 = proj(3000, i); g.beginPath(); g.moveTo(p3[0], p3[1]); g.lineTo(p4[0], p4[1]); g.stroke(); }
      var dpr = devicePixelRatio || 1;
      R.LOC.forEach(function (l) {
        var p = proj(l.x, l.y), on = l === hover || l === target;
        g.fillStyle = l.key.indexOf('sh_') === 0 || l.key.indexOf('pd') >= 0 || l.key.indexOf('fib') === 0 ? '#5aa9ff' : '#ffd23f';
        g.beginPath(); g.arc(p[0], p[1], (on ? 6 : 3.5) * dpr, 0, 7); g.fill();
        if (on) { g.fillStyle = '#fff'; g.font = 'bold ' + Math.round(13 * dpr) + 'px Arial'; g.fillText(l.name, p[0] + 9 * dpr, p[1] - 6 * dpr); }
      });
      var me = R.playerMap();
      if (me) {
        var pp = proj(me.x, me.y), a = api(), hd = a.heading ? a.heading() : 0;
        g.save(); g.translate(pp[0], pp[1]); g.rotate(-hd); g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 2 * dpr;
        g.beginPath(); g.moveTo(0, -10 * dpr); g.lineTo(7 * dpr, 8 * dpr); g.lineTo(0, 4 * dpr); g.lineTo(-7 * dpr, 8 * dpr); g.closePath(); g.stroke(); g.fill(); g.restore();
      }
    }
    cv.addEventListener('mousemove', function (e) {
      var r = cv.getBoundingClientRect(), d = cv.width / r.width, mx = (e.clientX - r.left) * d, my = (e.clientY - r.top) * d, best = null, bd = 14 * d;
      R.LOC.forEach(function (l) { var p = proj(l.x, l.y), dd = Math.hypot(p[0] - mx, p[1] - my); if (dd < bd) { bd = dd; best = l; } });
      if (best !== hover) { hover = best; draw(); }
    });
    cv.addEventListener('click', function (e) {
      if (hover) return go(hover);
      var r = cv.getBoundingClientRect(), d = cv.width / r.width, w = unproj((e.clientX - r.left) * d, (e.clientY - r.top) * d);
      if (Math.abs(w[0]) > 3000 || Math.abs(w[1]) > 3000) return;
      if (confirm('Teleport to this spot (' + Math.round(w[0]) + ', ' + Math.round(w[1]) + ')?')) { close(); setTimeout(function () { R.teleport(w[0], w[1], null) && R.toast('Teleported', 'ok'); }, 120); }
    });
    requestAnimationFrame(function () { size(); draw(); drawList(); });
    mapTimer = setInterval(function () { if (root && tab === 'map') { size(); draw(); } }, 1000);
  }

  // ---------------------------------------------------------------- Settings
  function settingsTab(body) {
    paged(body, 'settings', [
      ['graphics', 'Graphics (RTX)', function (m) {
        var g = window.RRGfx;
        if (!g) { m.appendChild(h('div', { class: 'rr-muted' }, 'The graphics add-on did not load.')); return; }
        m.appendChild(H('Visual preset'));
        m.appendChild(choice('Preset', (g.presets ? Object.keys(g.presets) : ['off', 'performance', 'rtx', 'ultra']).map(function (k) { return [k, k.toUpperCase()]; }),
          function () { return g.get('preset'); }, function (v) { if (g.preset) g.preset(v); else g.set('preset', v); show('settings'); }));
        (g.toggles || []).forEach(function (t) { var k = Array.isArray(t) ? t[0] : t, l = Array.isArray(t) ? t[1] : t; m.appendChild(toggle(l, function () { return !!g.get(k); }, function (v) { g.set(k, v); })); });
        m.appendChild(H('Post-processing'));
        (g.sliders || []).forEach(function (s) { m.appendChild(slider(s[1], function () { return +g.get(s[0]); }, function (v) { g.set(s[0], v); }, s[2], s[3], s[4], x2)); });
        var st = g.status ? g.status() : null;
        if (st) m.appendChild(h('div', { class: 'rr-muted', style: { marginTop: '10px' } }, 'Status: ' + (typeof st === 'string' ? st : JSON.stringify(st))));
      }],
      ['visuals', 'Visuals & Shadows', function (m) {
        var V = window.RRVisuals;
        if (!V) { m.appendChild(h('div', { class: 'rr-muted' }, 'The visuals add-on did not load.')); return; }
        m.appendChild(H('Visuals preset'));
        m.appendChild(choice('Preset', V.presets.map(function (k) { return [k, k.toUpperCase()]; }),
          function () { return V.get('preset'); }, function (v) { V.preset(v); show('settings'); }));
        V.toggles.forEach(function (t) { m.appendChild(toggle(t[1], function () { return !!V.get(t[0]); }, function (v) { V.set(t[0], v); })); });
        m.appendChild(choice('Shadow map size', V.maps, function () { return +V.get('shadowMap'); }, function (v) { V.set('shadowMap', v); }));
        V.sliders.forEach(function (s) { m.appendChild(slider(s[1], function () { return +V.get(s[0]); }, function (v) { V.set(s[0], v); }, s[2], s[3], s[4], x2)); });
        var st = V.status();
        m.appendChild(h('div', { class: 'rr-muted', style: { marginTop: '10px' } }, 'Status: shadows ' + (st.shadows ? 'on' : (st.heldOffByLowEndPreset ? 'held off (Potato/Low preset)' : 'off')) + ', ' + st.casters + ' casters, ' + st.texturesSharpened + ' textures sharpened' + (st.errors.length ? ', errors: ' + st.errors.join('; ') : '')));
        m.appendChild(h('div', { class: 'rr-muted' }, 'Sharp textures fixes blur and pixel shimmer on the textures the game already has. New road textures need your own road pack: open the terminal and run "roads import".'));
      }],
      ['lantern', 'Lantern lighting', function (m) {
        var L = window.RRLantern;
        if (!L) { m.appendChild(h('div', { class: 'rr-muted' }, 'The Lantern lighting add-on did not load.')); return; }
        m.appendChild(H('Lantern preset'));
        m.appendChild(choice('Preset', L.presets.map(function (k) { return [k, k.toUpperCase()]; }),
          function () { return L.get('preset'); }, function (v) { L.preset(v); show('settings'); }));
        m.appendChild(choice('Quality', L.qualities.map(function (k) { return [k, k.charAt(0).toUpperCase() + k.slice(1)]; }),
          function () { return L.get('quality'); }, function (v) { L.set('quality', v); }));
        L.toggles.forEach(function (t) { m.appendChild(toggle(t[1], function () { return !!L.get(t[0]); }, function (v) { L.set(t[0], v); })); });
        m.appendChild(H('Lighting & shaders'));
        L.sliders.forEach(function (s) { m.appendChild(slider(s[1], function () { return +L.get(s[0]); }, function (v) { L.set(s[0], v); }, s[2], s[3], s[4], x2)); });
        var st = L.status();
        m.appendChild(h('div', { class: 'rr-muted', style: { marginTop: '10px' } }, 'Status: ' + (st.active ? 'active' : st.enabled ? (st.failed ? 'failed (' + st.reason + '), using ' + st.fallback : 'waiting for renderer') : 'off') + ' · render scale ' + st.scale + ' · ' + st.hdr));
        m.appendChild(h('div', { class: 'rr-muted' }, 'While Lantern is active it replaces the Graphics (RTX) post-processing. Based on Lantern (MIT).'));
      }],
      ['display', 'Display & FPS', function (m) {
        var E = window.RREngine;
        if (!E) { m.appendChild(h('div', { class: 'rr-muted' }, 'The engine panel did not load.')); return; }
        m.appendChild(choice('Quality preset', [['auto', 'Auto'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra']], function () { return E.get('preset'); }, function (v) { E.set('preset', v); }));
        m.appendChild(choice('FPS cap', [[0, 'Off'], [30, '30'], [60, '60']], function () { return +E.get('fpsCap') || 0; }, function (v) { E.set('fpsCap', v); }));
        m.appendChild(toggle('Auto resolution', function () { return !!E.get('autoQuality'); }, function (v) { E.set('autoQuality', v); }));
        m.appendChild(toggle('FPS meter', function () { return !!E.get('fpsMeter'); }, function (v) { E.set('fpsMeter', v); }));
        m.appendChild(slider('Target FPS', function () { return +E.get('targetFps'); }, function (v) { E.set('targetFps', v); }, 30, 144, 1));
        m.appendChild(slider('Render scale', function () { return +E.get('renderScale'); }, function (v) { E.set('renderScale', v); }, 0.5, 1, 0.05, x2));
        m.appendChild(slider('Max pixel ratio', function () { return +E.get('maxPixelRatio'); }, function (v) { E.set('maxPixelRatio', v); }, 0.5, 3, 0.25, x2));
        m.appendChild(slider('Draw distance (0 = preset)', function () { return +E.get('drawDistance'); }, function (v) { E.set('drawDistance', v); }, 0, 150, 5));
        m.appendChild(slider('Fog distance', function () { return +E.get('fogScale'); }, function (v) { E.set('fogScale', v); }, 0.3, 3, 0.05, x2));
        m.appendChild(h('div', { style: { marginTop: '10px' } }, btn('Open full engine panel (F1)', function () { close(); E.open(); })));
      }],
      ['perf', 'Performance (world)', function (m) {
        var P = window.RRPerf;
        if (!P || !P.available()) { m.appendChild(h('div', { class: 'rr-muted' }, 'The performance budget is not ready yet. Start the game first.')); return; }
        var b = P.get();
        m.appendChild(H('How much of the world loads'));
        m.appendChild(choice('Preset', [['auto', 'Auto'], ['potato', 'Potato'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra']],
          function () { var c = P.get(); return c.auto ? 'auto' : c.preset; }, function (v) { v === 'auto' ? P.auto(true) : P.preset(v); show('settings'); }));
        m.appendChild(slider('Streaming radius (m)', function () { return Math.round(P.get().streamRadius); }, function (v) { P.set({ streamRadius: v }); }, 250, 1000, 10));
        m.appendChild(slider('Building detail distance (m)', function () { return Math.round(P.get().buildingDist); }, function (v) { P.set({ buildingDist: v }); }, 80, 600, 10));
        m.appendChild(slider('Skyline distance (m)', function () { return Math.round(P.get().farDist); }, function (v) { P.set({ farDist: v }); }, 300, 1500, 25));
        m.appendChild(slider('City props: lamps, poles, lights (m)', function () { return Math.round(P.get().propDist); }, function (v) { P.set({ propDist: v }); }, 30, 260, 5));
        m.appendChild(slider('Vegetation amount', function () { return +P.get().vegetation; }, function (v) { P.set({ vegetation: v }); }, 0.2, 1.2, 0.05, x2));
        m.appendChild(slider('Render scale', function () { return +P.get().renderScale; }, function (v) { P.set({ renderScale: v }); }, 0.5, 2, 0.05, x2));
        m.appendChild(slider('Lowest auto render scale', function () { return +P.get().minRenderScale; }, function (v) { P.set({ minRenderScale: v }); }, 0.4, 1, 0.05, x2));
        m.appendChild(toggle('Match graphics preset to it', function () { return P.linkGfx(); }, function (v) { P.linkGfx(v); }));
        var st = h('div', { class: 'rr-muted', style: { marginTop: '10px' } }, P.status());
        m.appendChild(st);
        var t = setInterval(function () { if (!document.body.contains(st)) return clearInterval(t); st.textContent = P.status(); }, 700);
        m.appendChild(h('div', { class: 'rr-muted', style: { marginTop: '6px' } }, 'Lower values load less around you, so driving stays smooth. Potato / Low are for weak laptops and phones and show more pop-in.'));
      }],
      ['pad', 'Controller', function (m) {
        var C = window.RRPad;
        if (!C) { m.appendChild(h('div', { class: 'rr-muted' }, 'The controller add-on did not load.')); return; }
        m.appendChild(H('Connected controllers'));
        var list = h('div');
        function drawPads() {
          list.innerHTML = ''; var l = C.pads();
          if (!l.length) list.appendChild(h('div', { class: 'rr-muted' }, 'No controller found. Plug in or pair your DualSense / Xbox pad and press any button.'));
          l.forEach(function (p) { list.appendChild(h('div', { class: 'rr-row', style: { padding: '3px 0' } }, [h('kbd', null, 'Pad ' + (p.index + 1)), h('span', null, p.name + (p.active ? '  (active)' : '')), h('span', { class: 'rr-muted', style: { fontSize: '11px' } }, p.id.slice(0, 48))])); });
        }
        drawPads(); m.appendChild(list);
        var t = setInterval(function () { if (!document.body.contains(list)) return clearInterval(t); drawPads(); }, 1000);
        m.appendChild(H('Settings'));
        m.appendChild(choice('Control layout', [['gta5', 'GTA V'], ['sa', 'San Andreas']], function () { return C.get().layout; }, function (v) { C.set({ layout: v }); show('settings'); }));
        m.appendChild(slider('Stick deadzone', function () { return +C.get().deadzone; }, function (v) { C.set({ deadzone: v }); }, 0.02, 0.4, 0.01, x2));
        m.appendChild(slider('Look sensitivity', function () { return +C.get().sensitivity; }, function (v) { C.set({ sensitivity: v }); }, 0.2, 3, 0.05, x2));
        m.appendChild(slider('Trigger threshold', function () { return +C.get().triggerThreshold; }, function (v) { C.set({ triggerThreshold: v }); }, 0.02, 0.5, 0.01, x2));
        m.appendChild(toggle('Invert look Y', function () { return !!C.get().invertY; }, function (v) { C.set({ invertY: v }); }));
        m.appendChild(toggle('Vibration', function () { return !!C.get().vibration; }, function (v) { C.set({ vibration: v }); }));
        m.appendChild(h('div', { class: 'rr-row', style: { marginTop: '8px' } }, [btn('Test rumble', function () { if (!C.rumble(450, 1)) R.toast('No controller driver yet', 'err'); }), btn('Reset', function () { C.reset(); show('settings'); })]));
        if (C.get().layout === 'gta5') {
          [['On foot', C.layout.foot], ['In a vehicle', C.layout.car]].forEach(function (sec) {
            m.appendChild(H(sec[0]));
            sec[1].forEach(function (k) { m.appendChild(h('div', { class: 'rr-row', style: { padding: '2px 0' } }, [h('kbd', null, k[0]), h('span', null, k[1])])); });
          });
        }
      }],
      ['gameplay', 'Gameplay', function (m) {
        var G = window.RRGameplay;
        m.appendChild(H('Gameplay'));
        if (G && G.get) {
          var cur = G.get(), defs = G.defaults || cur;
          Object.keys(defs).forEach(function (k) {
            var v = cur[k];
            if (typeof v === 'boolean') m.appendChild(toggle(k, function () { return !!G.get()[k]; }, function (nv) { var o = {}; o[k] = nv; G.set(o); }));
            else if (typeof v === 'number') m.appendChild(slider(k, function () { return +G.get()[k]; }, function (nv) { var o = {}; o[k] = nv; G.set(o); }, 0, Math.max(2, v * 3), v % 1 ? 0.05 : 1));
          });
        }
        m.appendChild(h('div', { style: { marginTop: '10px' } }, btn('Open full gameplay settings (F4)', function () { close(); window.RRFreeRoamSettings && window.RRFreeRoamSettings.toggle(); })));
      }],
      ['keys', 'Controls', function (m) {
        m.appendChild(H('Realism Roleplay keys'));
        [['Esc', 'Pause menu'], ['F1', 'Engine settings panel'], ['F4', 'Gameplay settings'], ['F8 or `', 'RAGE terminal'], ['P', 'Flip phone'], ['U', 'Mod shop (in a car)'],
          ['F9', 'Start / stop recording'], ['F10', 'Rockstar-style Editor (clips)'], ['Shift+F2', 'Vehicle physics'], ['Q / E', 'Switch pause menu tabs'], ['Controller', 'DualSense / Xbox, GTA V layout (see Settings > Controller)']].forEach(function (k) {
            m.appendChild(h('div', { class: 'rr-row', style: { padding: '4px 0' } }, [h('kbd', null, k[0]), h('span', null, k[1])]));
          });
      }]
    ]);
  }

  // ---------------------------------------------------------------- Characters
  function charsTab(body) {
    var list = h('div', { class: 'col menu', style: { width: '320px' } }), main = h('div', { class: 'col main' });
    body.appendChild(list); body.appendChild(main);
    function draw() {
      var c = chars(); list.innerHTML = '';
      list.appendChild(H('Your characters'));
      c.list.forEach(function (ch, i) {
        list.appendChild(h('div', { class: 'char' + (i === c.active ? ' on' : ''), onclick: function () { edit(i); } }, [
          h('div', { class: 'av', style: { background: ch.color } }, ch.name.charAt(0).toUpperCase()),
          h('div', null, [h('b', null, ch.name), h('div', { class: 'rr-muted', style: { fontSize: '12px' } }, ch.job + ' · age ' + ch.age + (i === c.active ? ' · ACTIVE' : ''))])
        ]));
      });
      if (c.list.length < 6) list.appendChild(btn('+ Create character', function () { c.list.push({ name: 'New Character', job: 'Civilian', age: 25, color: COLORS[c.list.length % COLORS.length], bio: '', skin: 'cj', spawn: 'grove', made: Date.now(), played: 0 }); R.saveProfile(); draw(); edit(c.list.length - 1); }));
    }
    function edit(i) {
      var c = chars(), ch = c.list[i]; main.innerHTML = '';
      main.appendChild(H(i === c.active ? 'Active character' : 'Character'));
      function field(label, k, type) {
        var inp = h('input', { class: 'rr-in', type: type || 'text', value: ch[k], style: { width: '100%' } });
        inp.addEventListener('keydown', function (e) { e.stopPropagation(); });
        inp.addEventListener('change', function () { ch[k] = type === 'number' ? Math.max(16, Math.min(99, +inp.value || 18)) : inp.value.slice(0, 32) || ch[k]; R.saveProfile(); draw(); header(); });
        return h('label', { style: { display: 'block', margin: '8px 0' } }, [h('div', { class: 'rr-muted' }, label), inp]);
      }
      main.appendChild(field('Name', 'name')); main.appendChild(field('Age', 'age', 'number'));
      main.appendChild(choice('Occupation', ['Civilian', 'Taxi Driver', 'Paramedic', 'Police Officer', 'Sheriff Deputy', 'Mechanic', 'Trucker', 'Criminal', 'Business Owner'].map(function (j) { return [j, j]; }),
        function () { return ch.job; }, function (v) { ch.job = v; R.saveProfile(); draw(); }));
      if (R.SKINS) {
        var isActive = i === c.active;
        var sk = h('select', { class: 'rr-in', style: { width: '100%' } });
        R.SKINS.forEach(function (o) { var op = h('option', { value: o[0] }, o[1] + (o[0] === 'cj' ? '' : '  (' + o[0] + ')')); if (o[0] === (ch.skin || 'cj')) op.selected = true; sk.appendChild(op); });
        sk.addEventListener('keydown', function (e) { e.stopPropagation(); });
        sk.addEventListener('change', function () { ch.skin = sk.value; R.saveProfile(); if (isActive && R.started()) R.applySkin(ch.skin); });
        main.appendChild(h('label', { style: { display: 'block', margin: '8px 0' } }, [h('div', { class: 'rr-muted' }, 'Player model' + (isActive ? ' (changes right away)' : '')), sk]));
        main.appendChild(choice('Spawn location (new game, Free Roam join, respawn button below)', R.SPAWNS.map(function (o) { return [o[0], o[1]]; }),
          function () { return ch.spawn || 'grove'; }, function (v) { ch.spawn = v; R.saveProfile(); }));
        if (isActive) main.appendChild(h('div', { class: 'rr-row' }, [btn('Go to spawn now', function () { var l = R.spawnLoc(ch.spawn); if (R.teleport(l.x, l.y, l.z)) { R.toast('Moved to ' + l.name, 'ok'); close(); } })]));
      }
      var sw = h('div', { class: 'rr-row' }); COLORS.forEach(function (col) { sw.appendChild(h('div', { style: { width: '26px', height: '26px', borderRadius: '50%', background: col, cursor: 'pointer', outline: col === ch.color ? '2px solid #fff' : 'none' }, onclick: function () { ch.color = col; R.saveProfile(); draw(); edit(i); } })); });
      main.appendChild(h('div', { style: { margin: '8px 0' } }, [h('div', { class: 'rr-muted', style: { marginBottom: '4px' } }, 'Badge colour'), sw]));
      var bio = h('textarea', { class: 'rr-in', rows: '3', style: { width: '100%' } }); bio.value = ch.bio || '';
      bio.addEventListener('keydown', function (e) { e.stopPropagation(); }); bio.addEventListener('change', function () { ch.bio = bio.value.slice(0, 300); R.saveProfile(); });
      main.appendChild(h('label', { style: { display: 'block', margin: '8px 0' } }, [h('div', { class: 'rr-muted' }, 'Backstory'), bio]));
      main.appendChild(h('div', { class: 'rr-row', style: { marginTop: '10px' } }, [
        i === c.active ? h('span', { class: 'rr-muted' }, 'Playing as this character') : btn('Play as ' + ch.name, function () { c.active = i; R.saveProfile(); R.toast('Now playing as ' + ch.name, 'ok'); if (R.applySkin && R.started()) R.applySkin(ch.skin || 'cj'); draw(); edit(i); header(); }, 'on'),
        c.list.length > 1 ? btn('Delete', function () { if (!confirm('Delete ' + ch.name + '?')) return; c.list.splice(i, 1); if (c.active >= c.list.length) c.active = 0; R.saveProfile(); draw(); edit(c.active); }) : null
      ]));
      main.appendChild(h('div', { class: 'rr-muted', style: { marginTop: '14px', fontSize: '12px' } }, 'The character you play as is shown on the pause menu, the phone and the terminal, and its occupation decides which phone jobs pay a bonus.'));
    }
    draw(); edit(chars().active);
  }

  // ---------------------------------------------------------------- RealismRoleplayEngine
  function engineTab(body) {
    var E = window.RREngine, V = window.RRVehicle;
    paged(body, 'engine', [
      ['perf', 'Performance', function (m) {
        var info = h('div', { class: 'stat' }); m.appendChild(H('Live performance')); m.appendChild(info);
        function upd() {
          if (!info.isConnected) return clearInterval(t);
          var s = (window.RR && window.RR.stats) || {}, g = window.RRGfx && window.RRGfx.status ? window.RRGfx.status() : null;
          info.innerHTML = '';
          [['FPS', s.fps ? Math.round(s.fps) : '–'], ['Frame time', s.avgMs ? s.avgMs.toFixed(1) + ' ms' : '–'], ['1% low', s.low1Ms ? s.low1Ms.toFixed(1) + ' ms' : '–'],
            ['Graphics', g ? (typeof g === 'string' ? g : JSON.stringify(g)) : '–'], ['Engine preset', E ? E.get('preset') : '–'], ['FPS cap', E ? (E.get('fpsCap') || 'Off') : '–']].forEach(function (r) { info.appendChild(h('span', null, r[0])); info.appendChild(h('span', null, String(r[1]))); });
        }
        var t = setInterval(upd, 500); upd();
        m.appendChild(H('One-click targets'));
        m.appendChild(h('div', { class: 'rr-row' }, [
          btn('60 FPS · balanced', function () { E && (E.set('fpsCap', 60), E.set('targetFps', 60), E.set('autoQuality', true)); window.RRGfx && (window.RRGfx.preset ? window.RRGfx.preset('rtx') : window.RRGfx.set('preset', 'rtx')); window.RRGfx && window.RRGfx.set('adaptive', true); R.toast('60 FPS balanced profile applied', 'ok'); }),
          btn('Max visuals', function () { E && (E.set('preset', 'ultra'), E.set('fpsCap', 0)); window.RRGfx && (window.RRGfx.preset ? window.RRGfx.preset('ultra') : window.RRGfx.set('preset', 'ultra')); R.toast('Max visuals applied', 'ok'); }),
          btn('Clean recording', function () { window.RRPerf && window.RRPerf.preset('high'); window.RRGfx && (window.RRGfx.preset ? window.RRGfx.preset('clean') : window.RRGfx.set('preset', 'clean')); R.toast('Clean recording profile applied', 'ok'); }),
          btn('Low-end device', function () { window.RRPerf && window.RRPerf.preset('low'); window.RRGfx && (window.RRGfx.preset ? window.RRGfx.preset('lowend') : window.RRGfx.set('preset', 'lowend')); E && E.set('fpsCap', 0); R.toast('Low-end profile applied', 'ok'); }),
          btn('Max FPS', function () { E && (E.set('preset', 'low'), E.set('autoQuality', true), E.set('fpsCap', 0)); window.RRGfx && (window.RRGfx.preset ? window.RRGfx.preset('performance') : window.RRGfx.set('preset', 'performance')); R.toast('Max FPS applied', 'ok'); })
        ]));
      }],
      ['engine', 'Engine Settings', function (m) {
        if (!E) { m.appendChild(h('div', { class: 'rr-muted' }, 'The engine panel did not load.')); return; }
        var S = E.settings || {}, D = E.defaults || S;
        m.appendChild(H('All engine settings'));
        Object.keys(D).forEach(function (k) {
          var v = E.get(k);
          if (typeof v === 'boolean') m.appendChild(toggle(k, function () { return !!E.get(k); }, function (nv) { E.set(k, nv); }));
          else if (typeof v === 'number') {
            var mx = k === 'farClip' ? 5000 : k === 'cullDistance' ? 2000 : k === 'targetFps' ? 144 : k === 'drawDistance' ? 150 : k === 'timeSpeed' ? 20 : Math.max(2, Math.abs(v) * 3);
            var mn = k === 'timeSpeed' ? -1 : k === 'targetFps' ? 30 : 0;
            m.appendChild(slider(k, function () { return +E.get(k); }, function (nv) { E.set(k, nv); }, mn, mx, mx > 50 ? 1 : 0.05, function (x) { return mx > 50 ? String(Math.round(x)) : (+x).toFixed(2); }));
          }
        });
        m.appendChild(h('div', { class: 'rr-row', style: { marginTop: '10px' } }, [btn('Reset engine settings', function () { E.reset && E.reset(); show('engine'); }), btn('Open F1 panel', function () { close(); E.open(); })]));
      }],
      ['vehicle', 'Vehicle Physics', function (m) {
        if (!V) { m.appendChild(h('div', { class: 'rr-muted' }, 'The vehicle physics add-on did not load.')); return; }
        m.appendChild(H('GTA IV-style vehicle physics'));
        m.appendChild(toggle('Enabled', function () { return !!V.get('enabled'); }, function (v) { V.set('enabled', v); }));
        m.appendChild(toggle('Gearbox with shift lag', function () { return !!V.get('gearbox'); }, function (v) { V.set('gearbox', v); }));
        [['weight', 'Weight transfer', 0, 2], ['bodyRoll', 'Body roll', 0, 2], ['springiness', 'Bouncy suspension', 0, 2], ['grip', 'Tyre grip', 0.5, 1.6], ['understeer', 'Understeer', 0, 2],
          ['handbrake', 'Handbrake slide', 0.3, 2], ['counterSteer', 'Slide assist', 0, 2], ['downforce', 'Downforce', 0, 2], ['engineBrake', 'Engine braking', 0, 2], ['airControl', 'Air stability', 0, 2]].forEach(function (s) {
            m.appendChild(slider(s[1], function () { return +V.get(s[0]); }, function (v) { V.set(s[0], v); }, s[2], s[3], 0.05, x2));
          });
        m.appendChild(btn('Reset', function () { V.reset(); show('engine'); }));
      }],
      ['mods', 'Mod Shop', modBox],
      ['spawn', 'Vehicle Spawner', spawnerBox],
      ['money', 'Money', moneyBox],
      ['tools', 'Terminal & Editor', function (m) {
        m.appendChild(H('Developer tools'));
        m.appendChild(h('div', { class: 'rr-row' }, [
          btn('Open RAGE terminal (F8)', function () { close(); window.RRTerminal && window.RRTerminal.open(); }),
          btn(window.RRRecorder && window.RRRecorder.recording() ? 'Stop recording (F9)' : 'Start recording (F9)', function () { close(); window.RRRecorder && window.RRRecorder.toggle(); }),
          btn('Rockstar-style Editor (F10)', function () { close(); window.RRRecorder && window.RRRecorder.openEditor(); })
        ]));
        m.appendChild(H('Loaded add-ons'));
        var b = window.__RR_BOOT || { files: [], loaded: [] };
        b.files.forEach(function (f) { m.appendChild(h('div', null, [(b.loaded.indexOf(f) >= 0 ? '✓ ' : '✗ ') + f])); });
      }]
    ]);
  }

  // Q / E switch tabs while the menu is on top.
  window.addEventListener('keydown', function (e) {
    if (!root || R.top() !== 'pause' || R.typing(e) || e.repeat) return;
    var i = TABS.findIndex(function (t) { return t[0] === tab; });
    if (e.code === 'KeyQ' || e.code === 'KeyE') { e.preventDefault(); e.stopImmediatePropagation(); show(TABS[(i + (e.code === 'KeyE' ? 1 : TABS.length - 1)) % TABS.length][0]); }
  }, true);

  // If the upstream game pauses on its own (focus lost, full map closed), show this menu instead of the hidden upstream one.
  setInterval(function () {
    var a = api(); if (!a || !a.isStarted || !a.isStarted()) return;
    var cls = document.documentElement.classList;
    if (!cls.contains('rr-ui') || cls.contains('rr-classic')) return;
    if (window.__WG_autoPaused || document.hidden) return; // tab hidden: the game resumes by itself
    if (a.isPaused() && !(a.mapOpen && a.mapOpen()) && !R.top() && !root) open();
  }, 400);

  // Panels written for the old overhaul (vehicle physics) draw through RROverhaul.panel; give them a simple host.
  if (!window.RROverhaul) window.RROverhaul = {
    panel: function (title, html) {
      var old = document.getElementById('rr-panel-shim'); if (old) { old.remove(); R.close('rr-panel', true); }
      var box = h('div', { class: 'box' }, [h('div', { class: 'rr-row', style: { justifyContent: 'space-between', marginBottom: '8px' } }, [h('b', null, title), h('button', { class: 'rr-btn', onclick: function () { R.close('rr-panel'); } }, 'Close')]), h('div', { html: html })]);
      var el = h('div', { class: 'rr-ov', id: 'rr-panel-shim' }, box);
      el.addEventListener('keydown', function (e) { if (e.code !== 'Escape') e.stopPropagation(); });
      document.body.appendChild(el);
      R.open('rr-panel', { onClose: function () { el.remove(); } });
      return { el: box };
    }
  };

  window.RRPause = { open: open, close: close, isOpen: isOpen, show: function (t) { open(t); }, character: activeChar, characters: chars };
})();
