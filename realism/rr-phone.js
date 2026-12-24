/* Realism Roleplay – old-school flip phone.
   P (or the terminal "phone" command) flips it open. Arrow keys / mouse move, Enter selects, Backspace goes back, P or Esc closes.
   Apps: Jobs, Garage, Dealership, Bank, Home, Settings, plus Editor (recorder) and Contacts (services). */
(function () {
  'use strict';
  if (window.RRPhone) return;
  var R = window.RRUI;
  if (!R) { console.warn('[RR phone] RRUI missing'); return; }
  var h = R.h, api = R.api, money = R.money;

  R.css('rr-phone-css', [
    '#rr-phone{position:fixed;right:34px;bottom:-560px;z-index:9300;width:250px;transition:bottom .32s cubic-bezier(.2,.9,.3,1.2);font-family:"Trebuchet MS",Verdana,sans-serif;user-select:none}',
    '#rr-phone.up{bottom:22px}',
    '#rr-phone .lid{height:250px;border-radius:34px 34px 12px 12px;background:linear-gradient(160deg,#4a4f58,#1d2026 60%,#2b2f36);box-shadow:inset 0 2px 0 rgba(255,255,255,.18),0 10px 30px rgba(0,0,0,.6);padding:16px 18px 12px;position:relative;transform-origin:bottom;transition:transform .28s}',
    '#rr-phone.closed .lid{transform:perspective(600px) rotateX(-178deg)}',
    '#rr-phone .ear{width:46px;height:6px;border-radius:3px;background:#0b0c0f;margin:0 auto 10px;box-shadow:inset 0 1px 2px #000}',
    '#rr-phone .scr{height:196px;border-radius:6px;background:var(--ph,#2f9e5b);box-shadow:inset 0 0 0 3px #0b0c0f,inset 0 0 18px rgba(0,0,0,.55);overflow:hidden;position:relative;color:#071a0e;image-rendering:pixelated}',
    '#rr-phone .scr.w1{background-image:repeating-linear-gradient(45deg,rgba(0,0,0,.08) 0 6px,transparent 6px 12px)}',
    '#rr-phone .scr.w2{background-image:radial-gradient(circle at 70% 20%,rgba(255,255,255,.35),transparent 50%)}',
    '#rr-phone .scr.w3{background-image:linear-gradient(transparent 50%,rgba(0,0,0,.07) 50%);background-size:100% 4px}',
    '#rr-phone .sb{display:flex;justify-content:space-between;font:bold 10px/14px monospace;padding:2px 6px;background:rgba(0,0,0,.18)}',
    '#rr-phone .ti{font:bold 12px/18px monospace;text-align:center;border-bottom:2px solid rgba(0,0,0,.35);text-transform:uppercase;letter-spacing:.08em}',
    '#rr-phone .bd{height:142px;overflow:auto;font:11px/15px monospace;padding:3px 6px;scrollbar-width:none}',
    '#rr-phone .bd::-webkit-scrollbar{display:none}',
    '#rr-phone .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;padding:4px}',
    '#rr-phone .ic{display:flex;flex-direction:column;align-items:center;font:bold 9px/11px monospace;padding:4px 0;border-radius:4px;cursor:pointer}',
    '#rr-phone .ic i{font-style:normal;font-size:20px;line-height:24px;filter:grayscale(1) contrast(1.4)}',
    '#rr-phone .it{padding:2px 4px;border-radius:2px;cursor:pointer;display:flex;justify-content:space-between;gap:6px}',
    '#rr-phone .it span:last-child{opacity:.8}',
    '#rr-phone .sel{background:#071a0e;color:var(--ph,#2f9e5b)}',
    '#rr-phone .txt{padding:2px 4px;white-space:pre-wrap}',
    '#rr-phone .sk{display:flex;justify-content:space-between;font:bold 10px/14px monospace;padding:1px 6px;background:rgba(0,0,0,.18);position:absolute;left:0;right:0;bottom:0}',
    '#rr-phone .base{height:270px;margin-top:-6px;border-radius:12px 12px 30px 30px;background:linear-gradient(170deg,#3a3f47,#15171b);box-shadow:inset 0 2px 0 rgba(255,255,255,.12),0 14px 30px rgba(0,0,0,.6);padding:14px 18px}',
    '#rr-phone .nav{display:grid;grid-template-columns:1fr 1.2fr 1fr;gap:6px;align-items:center;margin-bottom:10px}',
    '#rr-phone .k{background:linear-gradient(#5b616b,#30343b);border-radius:9px;color:#dfe6ee;font:bold 11px/24px Verdana;text-align:center;cursor:pointer;box-shadow:0 2px 0 #0b0c0f}',
    '#rr-phone .k:active{transform:translateY(1px);box-shadow:none}',
    '#rr-phone .dpad{width:70px;height:70px;border-radius:50%;margin:0 auto;background:radial-gradient(circle,#6a717c 0 30%,#3a3f47 31% 100%);position:relative;box-shadow:0 2px 0 #0b0c0f}',
    '#rr-phone .dpad b{position:absolute;width:24px;height:24px;cursor:pointer}',
    '#rr-phone .keys{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}',
    '#rr-phone .keys .k{line-height:26px}',
    '#rr-phone .call{color:#7dffa0}#rr-phone .end{color:#ff8b8b}',
    '#rr-jobhud{position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:8800;background:rgba(0,0,0,.72);color:#fff;border-left:4px solid #ffb02e;padding:6px 14px;font:13px/18px "Segoe UI",Arial,sans-serif;pointer-events:none;min-width:220px;text-align:center}',
    '#rr-jobhud b{color:#ffb02e}#rr-jobhud .ar{display:inline-block;font-size:18px;transition:transform .2s}'
  ].join('\n'));

  // ------------------------------------------------------------------ data
  var JOBS = [
    { id: 'taxi', name: 'Taxi Driver', icon: '🚕', pay: [180, 420], veh: 420, rate: 0.42, text: 'Pick up a fare and drive them across town.' },
    { id: 'pizza', name: 'Pizza Boy', icon: '🍕', pay: [90, 220], veh: 448, rate: 0.30, text: 'Deliver hot pizza before it goes cold.' },
    { id: 'tow', name: 'Tow Trucker', icon: '🛻', pay: [250, 520], veh: 525, rate: 0.40, text: 'Collect a broken-down car for a client.' },
    { id: 'para', name: 'Paramedic', icon: '🚑', pay: [300, 650], veh: 416, rate: 0.55, text: 'Reach the patient in time.' },
    { id: 'cop', name: 'Police Patrol', icon: '🚓', pay: [320, 700], veh: 596, rate: 0.55, text: 'Respond to the call and secure the scene.' },
    { id: 'fire', name: 'Firefighter', icon: '🚒', pay: [340, 720], veh: 407, rate: 0.55, text: 'A building fire was reported.' },
    { id: 'truck', name: 'Trucker', icon: '🚚', pay: [700, 1600], veh: 403, rate: 0.75, text: 'Haul cargo to another city.', far: true },
    { id: 'courier', name: 'Courier', icon: '📦', pay: [120, 300], veh: 462, rate: 0.32, text: 'Drop off a parcel on the scooter.' },
    { id: 'race', name: 'Street Racer', icon: '🏁', pay: [500, 1200], veh: 411, rate: 1.1, text: 'Reach the finish before the clock runs out.', timed: true }
  ];
  var HOMES = [
    { id: 'grove', name: 'Grove Street Starter', loc: 'grove', price: 0, garage: 2, text: 'Your old family house.' },
    { id: 'jeff', name: 'Jefferson Motel Room', loc: 'jefferson', price: 9500, garage: 1 },
    { id: 'santam', name: 'Santa Maria Beach Flat', loc: 'santamaria', price: 65000, garage: 2 },
    { id: 'mulh', name: 'Mulholland Villa', loc: 'mulholland', price: 420000, garage: 6, text: 'Hillside mansion with a view.' },
    { id: 'vinewood', name: 'Vinewood Penthouse', loc: 'vinewood', price: 260000, garage: 4 },
    { id: 'doherty', name: 'Doherty Garage Loft', loc: 'doherty', price: 120000, garage: 5, text: 'SF loft with a big workshop.' },
    { id: 'calton', name: 'Calton Heights House', loc: 'calton', price: 180000, garage: 3 },
    { id: 'lvstrip', name: 'Strip Royal Suite', loc: 'strip', price: 350000, garage: 4 },
    { id: 'prickle', name: 'Prickle Pine Mansion', loc: 'prickle', price: 300000, garage: 5 },
    { id: 'verdant', name: 'Verdant Meadows Hangar', loc: 'verdant', price: 500000, garage: 8, text: 'Airstrip with room for planes.' },
    { id: 'palomino', name: 'Palomino Creek Cabin', loc: 'palomino', price: 40000, garage: 2 },
    { id: 'angel', name: 'Angel Pine Trailer', loc: 'angelpine', price: 7000, garage: 1 }
  ];
  var HOME_XYZ = {
    jefferson: [2233, -1159, 25.9], santamaria: [330, -1800, 4.6], mulholland: [1298, -799, 84.1],
    vinewood: [1010, -1050, 31.4], doherty: [-2026, 156, 28.8], calton: [-2706, 869, 70.7],
    strip: [2023, 1007, 10.8], prickle: [2448, 2696, 10.8], verdant: [414, 2533, 16.5],
    palomino: [2245, 37, 26.5], angelpine: [-2160, -2384, 30.6]
  };
  function homeLoc(hm) {
    if (typeof hm === 'string') hm = HOMES.find(function (x) { return x.id === hm; });
    if (!hm) return null;
    var c = HOME_XYZ[hm.loc];
    if (c) return { key: hm.loc, name: hm.name, x: c[0], y: c[1], z: c[2] };
    var l = R.findLoc(hm.loc);
    if (!l) { var i = HOMES.indexOf(hm); l = R.LOC[(i * 7) % R.LOC.length]; }
    return l;
  }
  var THEMES = [['Classic Green', '#2f9e5b'], ['Amber', '#e0a630'], ['Ice Blue', '#5fb7d9'], ['Pink', '#e07aa8'], ['Grey', '#9aa3a8'], ['Red', '#d9534f']];

  // ------------------------------------------------------------------ phone shell
  var root = null, scr = null, body = null, title = null, sbl = null, sbr = null, skl = null, skr = null;
  var page = null, stack = [], sel = 0, items = [], clockTimer = 0;
  function P() { return R.profile; }
  function ph() { var p = P(); p.phone = p.phone || { theme: '#2f9e5b', wall: 0, h24: true, clicks: true }; return p.phone; }

  var actx = null;
  function beep(f) {
    if (!ph().clicks) return;
    try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); var o = actx.createOscillator(), g = actx.createGain(); o.type = 'square'; o.frequency.value = f || 1250; g.gain.value = 0.03; o.connect(g); g.connect(actx.destination); o.start(); o.stop(actx.currentTime + 0.05); } catch (e) { }
  }

  function build() {
    var k = function (label, cls, fn) { return h('div', { class: 'k ' + (cls || ''), onclick: function (e) { e.stopPropagation(); beep(); fn(); } }, label); };
    var d = function (st, fn) { return h('b', { style: st, onclick: function (e) { e.stopPropagation(); beep(); fn(); } }); };
    scr = h('div', { class: 'scr' }, [
      h('div', { class: 'sb' }, [sbl = h('span', null, '▂▄▆ RR'), sbr = h('span', null, '')]),
      title = h('div', { class: 'ti' }, 'Menu'),
      body = h('div', { class: 'bd' }),
      h('div', { class: 'sk' }, [skl = h('span', null, 'Select'), skr = h('span', null, 'Back')])
    ]);
    var keys = h('div', { class: 'keys' });
    '1 2 3 4 5 6 7 8 9 * 0 #'.split(' ').forEach(function (n) { keys.appendChild(k(n, '', function () { digit(n); })); });
    root = h('div', { id: 'rr-phone', class: 'closed' }, [
      h('div', { class: 'lid' }, [h('div', { class: 'ear' }), scr]),
      h('div', { class: 'base' }, [
        h('div', { class: 'nav' }, [
          k('Select', 'call', function () { press('Enter'); }),
          h('div', { class: 'dpad' }, [
            d({ left: '23px', top: '0' }, function () { press('ArrowUp'); }), d({ left: '23px', bottom: '0' }, function () { press('ArrowDown'); }),
            d({ left: '0', top: '23px' }, function () { press('ArrowLeft'); }), d({ right: '0', top: '23px' }, function () { press('ArrowRight'); }),
            d({ left: '23px', top: '23px', borderRadius: '50%' }, function () { press('Enter'); })
          ]),
          k('Back', 'end', function () { press('Backspace'); })
        ]),
        keys
      ])
    ]);
    document.body.appendChild(root);
    applyTheme();
  }
  function applyTheme() {
    if (!root) return;
    var p = ph(); root.style.setProperty('--ph', p.theme);
    scr.className = 'scr' + (p.wall ? ' w' + p.wall : '');
  }
  function clock() {
    if (!sbr) return;
    var a = api(), m = a && a.time ? a.time() : 0, hh = Math.floor(m / 60), mm = m % 60;
    var t = ph().h24 ? (hh < 10 ? '0' : '') + hh + ':' + (mm < 10 ? '0' : '') + mm : ((hh % 12) || 12) + ':' + (mm < 10 ? '0' : '') + mm + (hh < 12 ? 'a' : 'p');
    sbr.textContent = t + ' ▮▮▮';
  }

  // A page is { title, render(body) -> items[], select?(item), digit? }
  function show(pg, push) {
    if (push !== false && page) stack.push({ page: page, sel: sel });
    page = pg; sel = pg.sel || 0; draw();
  }
  function back() {
    if (!stack.length) { close(); return; }
    var s = stack.pop(); page = s.page; sel = s.sel; draw();
  }
  function draw() {
    if (!page || !body) return;
    title.textContent = page.title;
    body.innerHTML = '';
    items = [];
    var res = page.render(body) || [];
    items = res;
    if (sel >= items.length) sel = Math.max(0, items.length - 1);
    items.forEach(function (it, i) {
      it.el.classList.toggle('sel', i === sel);
      it.el.addEventListener('click', function (e) { e.stopPropagation(); sel = i; beep(); choose(); });
      it.el.addEventListener('mouseenter', function () { if (sel !== i) { sel = i; mark(); } });
    });
    skl.textContent = page.left || (items.length ? 'Select' : '');
    skr.textContent = stack.length ? 'Back' : 'Close';
    mark();
  }
  function mark() {
    items.forEach(function (it, i) { it.el.classList.toggle('sel', i === sel); });
    var it = items[sel]; if (it && it.el.scrollIntoView) try { it.el.scrollIntoView({ block: 'nearest' }); } catch (e) { }
  }
  function choose() { var it = items[sel]; if (it && it.fn) it.fn(); }
  function press(code) {
    if (!root || root.classList.contains('closed')) return;
    var cols = page && page.grid ? 3 : 1;
    if (code === 'ArrowDown') { sel = Math.min(items.length - 1, sel + cols); mark(); beep(1100); }
    else if (code === 'ArrowUp') { sel = Math.max(0, sel - cols); mark(); beep(1100); }
    else if (code === 'ArrowRight') { if (cols > 1) { sel = Math.min(items.length - 1, sel + 1); mark(); } else if (page.right) page.right(items[sel]); beep(1100); }
    else if (code === 'ArrowLeft') { if (cols > 1) { sel = Math.max(0, sel - 1); mark(); } else if (page.leftKey) page.leftKey(items[sel]); beep(1100); }
    else if (code === 'Enter') { beep(1400); choose(); }
    else if (code === 'Backspace') { beep(900); back(); }
  }
  function digit(n) {
    if (page && page.digit) return page.digit(n);
    var i = '123456789*0#'.indexOf(n); if (page && page.grid && items[i]) { sel = i; mark(); choose(); }
  }

  function row(text, right, fn) { var el = h('div', { class: 'it' }, [h('span', null, text), h('span', null, right == null ? '' : String(right))]); body.appendChild(el); return { el: el, fn: fn }; }
  function txt(t) { body.appendChild(h('div', { class: 'txt' }, t)); }
  function info(titleText, lines) { show({ title: titleText, render: function () { txt(lines); return []; } }); }
  function confirm(q, yes) {
    show({ title: 'Confirm', render: function () { txt(q); return [row('Yes', '', function () { back(); yes(); }), row('No', '', back)]; } });
  }
  function msg(t, kind) { R.toast(t, kind || 'ok'); }

  // Numeric amount entry using the keypad (or the keyboard digits).
  function amountPage(titleText, hint, done) {
    var val = '';
    var pg = {
      title: titleText, left: 'OK',
      render: function () {
        txt(hint);
        body.appendChild(h('div', { class: 'txt', style: { fontSize: '16px', fontWeight: 'bold', textAlign: 'center', padding: '8px 0', border: '1px dashed rgba(0,0,0,.4)' } }, money(+val || 0)));
        txt('Keys 0-9 type, * clears, # = all');
        return [row('Confirm', '', function () { var n = +val || 0; back(); if (n > 0) done(n); }),
          row('+$100', '', function () { val = String((+val || 0) + 100); draw(); }),
          row('+$1,000', '', function () { val = String((+val || 0) + 1000); draw(); })];
      },
      digit: function (n) { if (n === '*') val = ''; else if (n === '#') val = String(pg.all ? pg.all() : 0); else if (val.length < 9) val += n; draw(); }
    };
    return pg;
  }

  // ------------------------------------------------------------------ home menu
  var APPS = [
    ['Jobs', '💼', jobsApp], ['Garage', '🔧', garageApp], ['Dealer', '🚗', dealerApp],
    ['Bank', '🏦', bankApp], ['Home', '🏠', homeApp], ['Settings', '⚙️', settingsApp],
    ['Editor', '🎬', editorApp], ['Contacts', '☎️', contactsApp], ['Map', '🗺️', function () { close(); var a = api(); if (a && a.map) a.map(true); }],
    ['Spawner', '🚙', function () { if (window.RRTerminal && window.RRTerminal.openSpawner) { close(); window.RRTerminal.openSpawner(); } else msg('Spawner not loaded', 'err'); }],
    ['Mod Shop', '🛠️', function () { if (window.RRModShop) { close(); window.RRModShop.open(); } else msg('Mod shop not loaded', 'err'); }],
    ['Status', '📊', statusApp]
  ];
  function homeMenu() {
    return {
      title: 'Menu', grid: true,
      render: function () {
        var g = h('div', { class: 'grid' }); body.appendChild(g);
        return APPS.map(function (a) { var el = h('div', { class: 'ic' }, [h('i', null, a[1]), a[0]]); g.appendChild(el); return { el: el, fn: function () { a[2](); } }; });
      }
    };
  }

  // ------------------------------------------------------------------ Jobs
  var job = null, jobHud = null, jobTimer = 0;
  function pickTarget(far) {
    var p = R.playerMap(); var list = R.LOC.slice();
    if (!p) return list[Math.floor(Math.random() * list.length)];
    list = list.map(function (l) { return { l: l, d: Math.hypot(l.x - p.x, l.y - p.y) }; })
      .filter(function (o) { return far ? o.d > 1500 : (o.d > 250 && o.d < 1600); });
    if (!list.length) list = R.LOC.map(function (l) { return { l: l, d: Math.hypot(l.x - p.x, l.y - p.y) }; }).filter(function (o) { return o.d > 150; });
    var o = list[Math.floor(Math.random() * list.length)]; return o ? o.l : R.LOC[0];
  }
  function startJob(j) {
    var a = api(); if (!a || !a.isStarted()) { msg('Start the game first', 'err'); return; }
    if (job) endJob(false, true);
    var t = pickTarget(j.far), p = R.playerMap(), d = p ? Math.hypot(t.x - p.x, t.y - p.y) : 800;
    var payout = Math.round(Math.max(j.pay[0], Math.min(j.pay[1] * 1.5, j.pay[0] + d * j.rate)));
    job = { j: j, t: t, pay: payout, start: Date.now(), limit: j.timed ? Math.max(40, Math.round(d / 22)) : 0, dist0: d };
    jobHud = jobHud || h('div', { id: 'rr-jobhud' });
    if (!jobHud.parentNode) document.body.appendChild(jobHud);
    msg(j.name + ': head to ' + t.name + ' (' + money(payout) + ')', 'ok');
    clearInterval(jobTimer); jobTimer = setInterval(tickJob, 250); tickJob();
  }
  function tickJob() {
    if (!job) return;
    var a = api(); if (!a || !a.isStarted()) return;
    var p = R.playerMap(); if (!p) return;
    var dx = job.t.x - p.x, dy = job.t.y - p.y, d = Math.hypot(dx, dy);
    var hd = a.heading ? a.heading() : 0; // simulation heading (radians)
    var bearing = Math.atan2(dx, dy);
    var rel = ((bearing + hd) * 180 / Math.PI) % 360;
    var left = job.limit ? Math.max(0, job.limit - (Date.now() - job.start) / 1000) : 0;
    jobHud.innerHTML = '';
    jobHud.appendChild(h('div', null, [h('b', null, job.j.icon + ' ' + job.j.name), '  →  ' + job.t.name]));
    jobHud.appendChild(h('div', null, [h('span', { class: 'ar', style: { transform: 'rotate(' + rel.toFixed(0) + 'deg)' } }, '⬆'), '  ' + Math.round(d) + ' m  ·  ' + money(job.pay) + (job.limit ? '  ·  ' + Math.ceil(left) + ' s' : '')]));
    if (job.limit && left <= 0) { endJob(false); return; }
    if (d < 28) endJob(true);
  }
  function endJob(win, silent) {
    clearInterval(jobTimer);
    if (jobHud && jobHud.parentNode) jobHud.remove();
    if (!job) return;
    var j = job; job = null;
    if (win) {
      var mins = (Date.now() - j.start) / 60000, bonus = j.j.timed ? 0 : Math.round(j.pay * Math.max(0, 0.25 - mins * 0.03));
      var total = j.pay + bonus;
      R.addCash(total, 'Job: ' + j.j.name);
      var p = P(); p.stats = p.stats || { jobs: 0, earned: 0 }; p.stats.jobs++; p.stats.earned += total; R.saveProfile();
      msg(j.j.name + ' complete! +' + money(total) + (bonus ? ' (incl. ' + money(bonus) + ' speed bonus)' : ''), 'ok');
      beep(1600);
    } else if (!silent) msg(j.j.name + ' failed.', 'err');
  }
  function jobsApp() {
    show({
      title: 'Jobs',
      render: function () {
        var out = [];
        if (job) {
          out.push(row('► Active: ' + job.j.name, '', function () { info(job ? job.j.name : 'Job', job ? 'Go to: ' + job.t.name + '\nPay: ' + money(job.pay) : 'No job'); }));
          out.push(row('✖ Quit current job', '', function () { endJob(false); draw(); }));
        }
        var st = P().stats || { jobs: 0, earned: 0 };
        JOBS.forEach(function (j) {
          out.push(row(j.icon + ' ' + j.name, '$' + j.pay[0] + '+', function () {
            show({
              title: j.name, render: function () {
                txt(j.text + '\nPay ' + money(j.pay[0]) + ' to ' + money(j.pay[1]) + (j.timed ? '\nTimed run.' : ''));
                return [row('Start job', '', function () { stack = []; page = homeMenu(); startJob(j); close(); }),
                  row('Start + get vehicle', '', function () { stack = []; page = homeMenu(); startJob(j); var v = R.findVehicle(j.veh); if (v) R.spawn(v); close(); })];
              }
            });
          }));
        });
        out.push(row('Done: ' + st.jobs + '  Earned', money(st.earned), null));
        return out;
      }
    });
  }

  // ------------------------------------------------------------------ Garage
  function cap() { var p = P(), c = 2; (p.homes || []).forEach(function (id) { var hm = HOMES.find(function (x) { return x.id === id; }); if (hm) c += hm.garage; }); return c; }
  function garageApp() {
    show({
      title: 'Garage',
      render: function () {
        var p = P(), g = p.garage || (p.garage = []), out = [];
        txt(g.length + '/' + cap() + ' spaces');
        out.push(row('+ Store current vehicle', '', storeCurrent));
        g.forEach(function (c, i) {
          var v = R.findVehicle(c.id);
          out.push(row((v ? v[3] : (String(c.id).indexOf('custom:') === 0 ? 'Custom vehicle (not loaded): ' + String(c.id).slice(7) : 'Vehicle #' + c.id)), c.plate || '', function () {
            show({
              title: v ? v[3] : 'Vehicle', render: function () {
                txt('Plate ' + (c.plate || '-') + '\nValue ' + money(c.price || (v ? R.price(v) : 0)));
                return [
                  row('Deliver to me', '', function () { if (!v) { msg('That custom vehicle is not loaded. Enable its slot in custom/vehicle_config.json or the Vehicle config editor.'); return; } if (v) { close(); R.spawn(v).then(function (car) { if (car && c.paint && api().paintCar) try { api().paintCar(car, c.paint[0], c.paint[1]); } catch (e) { } }); } }),
                  row('Mod shop', '', function () { if (window.RRModShop) { close(); window.RRModShop.open(); } }),
                  row('Sell (' + money(Math.round((c.price || 0) * 0.5)) + ')', '', function () {
                    confirm('Sell for ' + money(Math.round((c.price || 0) * 0.5)) + '?', function () { var amt = Math.round((c.price || 0) * 0.5); g.splice(i, 1); p.bank += amt; R.logTx('Sold ' + (v ? v[3] : 'vehicle'), amt, 'bank'); R.saveProfile(); msg('Sold. ' + money(amt) + ' to bank'); back(); draw(); });
                  })
                ];
              }
            });
          }));
        });
        if (!g.length) txt('No cars yet. Buy one at the Dealer.');
        return out;
      }
    });
  }
  function plate() { var s = ''; for (var i = 0; i < 7; i++) s += i === 3 ? ' ' : 'ABCDEFGHJKLMNPRSTUVWXYZ0123456789'[Math.floor(Math.random() * 33)]; return s; }
  function storeCurrent() {
    var a = api(); if (!a || !a.isStarted()) return msg('Start the game first', 'err');
    var id = a.vehicleModel ? a.vehicleModel() : null;
    if (id == null) return msg('Get in a vehicle first', 'err');
    var v = R.findVehicle(id), p = P(); p.garage = p.garage || [];
    if (p.garage.length >= cap()) return msg('Garage full. Buy a bigger home.', 'err');
    p.garage.push({ id: v ? v[0] : id, plate: plate(), price: v ? Math.round(R.price(v) * 0.6) : 5000, t: Date.now() });
    R.saveProfile(); msg((v ? v[3] : 'Vehicle') + ' stored in your garage'); draw();
  }

  // ------------------------------------------------------------------ Dealership
  function dealerApp() {
    show({
      title: 'Dealership',
      render: function () {
        return Object.keys(R.TYPES).filter(function (t) { return t !== 'train' && t !== 'trailer'; }).map(function (t) {
          return row(R.TYPES[t], R.VEH.filter(function (v) { return v[2] === t && (!R.isBuyable || R.isBuyable(v)); }).length, function () { dealerList(t); });
        });
      }
    });
  }
  function dealerList(t) {
    show({
      title: R.TYPES[t],
      render: function () {
        return R.VEH.filter(function (v) { return v[2] === t && (!R.isBuyable || R.isBuyable(v)); }).sort(function (a, b) { return R.price(a) - R.price(b); }).map(function (v) {
          return row(v[3], money(R.price(v)), function () { buy(v); });
        });
      }
    });
  }
  function buy(v) {
    var pr = R.price(v);
    show({
      title: v[3], render: function () {
        txt(v[3] + '\n' + R.TYPES[v[2]] + ' · #' + v[0] + '\nPrice ' + money(pr) + '\nCash ' + money(R.cash()) + '  Bank ' + money(P().bank));
        return [
          row('Buy & deliver', '', function () { if (R.canSpawn && !R.canSpawn(v)) { msg(v[3] + " can't be delivered in this build. Buy it to your garage instead.", 'err'); return; } if (doBuy(v, pr)) { close(); R.spawn(v).then(function (car) { if (!car) msg('Saved in your garage: use Deliver to me to try again', 'err'); }); } }),
          row('Buy to garage', '', function () { if (doBuy(v, pr)) back(); }),
          row('Test drive', '', function () { if (R.canSpawn && !R.canSpawn(v)) { msg(v[3] + " can't be spawned in this build", 'err'); return; } close(); R.spawn(v).then(function (car) { if (car) msg('Test drive: bring it back in one piece!'); }); })
        ];
      }
    });
  }
  function doBuy(v, pr) {
    var p = P(); p.garage = p.garage || [];
    if (p.garage.length >= cap()) { msg('Garage full (' + cap() + '). Buy a bigger home or sell a car.', 'err'); return false; }
    if (!R.pay(pr, 'Bought ' + v[3])) return false;
    p.garage.push({ id: v[0], plate: plate(), price: pr, t: Date.now() }); R.saveProfile();
    msg(v[3] + ' bought for ' + money(pr), 'ok'); return true;
  }

  // ------------------------------------------------------------------ Bank
  function bankApp() {
    show({
      title: 'Maze Bank',
      render: function () {
        var p = P();
        txt('Cash  ' + money(R.cash()) + '\nBank  ' + money(p.bank));
        return [
          row('Deposit', '', function () { var pg = amountPage('Deposit', 'Cash → bank', function (n) { n = Math.min(n, R.cash()); if (n <= 0) return msg('No cash', 'err'); R.cash(R.cash() - n); P().bank += n; R.logTx('Deposit', n, 'bank'); msg('Deposited ' + money(n)); draw(); }); pg.all = function () { return R.cash(); }; show(pg); }),
          row('Withdraw', '', function () { var pg = amountPage('Withdraw', 'Bank → cash', function (n) { n = Math.min(n, P().bank); if (n <= 0) return msg('Bank empty', 'err'); P().bank -= n; R.addCash(n); R.logTx('Withdraw', -n, 'bank'); msg('Withdrew ' + money(n)); draw(); }); pg.all = function () { return P().bank; }; show(pg); }),
          row('Deposit all cash', '', function () { var n = R.cash(); if (!n) return msg('No cash', 'err'); R.cash(0); P().bank += n; R.logTx('Deposit', n, 'bank'); msg('Deposited ' + money(n)); draw(); }),
          row('Give myself money', '', function () { show(amountPage('Give money', 'Adds cash to your wallet', function (n) { R.addCash(n, 'Gift to self'); msg('+' + money(n) + ' cash'); draw(); })); }),
          row('Transactions', (p.log || []).length, function () {
            show({ title: 'History', render: function () { var l = P().log || []; if (!l.length) txt('No transactions'); return l.slice(0, 40).map(function (t) { return row((t.amt >= 0 ? '+' : '') + money(t.amt).replace('$', '') + ' ' + t.what, t.acct, null); }); } });
          })
        ];
      }
    });
  }

  // ------------------------------------------------------------------ Home / property
  function homeApp() {
    show({
      title: 'Home',
      render: function () {
        var p = P(); p.homes = p.homes || [];
        if (p.homes.indexOf('grove') < 0) { p.homes.unshift('grove'); if (!p.home) p.home = 'grove'; R.saveProfile(); }
        var cur = HOMES.find(function (x) { return x.id === p.home; });
        txt('Home: ' + (cur ? cur.name : 'none'));
        var out = [];
        if (cur) {
          out.push(row('Go home', '', function () { close(); R.tpLoc(homeLoc(cur)); }));
          out.push(row('Sleep (save game)', '', function () { var a = api(); if (!a || !a.isStarted()) return msg('Start the game first', 'err'); a.time(7 * 60); a.heal && a.heal(); var s = R.saves(), i = s.findIndex(function (x) { return !x; }); R.writeSave(i < 0 ? 0 : i, cur.name); }));
        }
        out.push(row('My properties', p.homes.length, function () {
          show({
            title: 'My properties', render: function () {
              return P().homes.map(function (id) {
                var hm = HOMES.find(function (x) { return x.id === id; }); if (!hm) return null;
                return row((P().home === id ? '★ ' : '') + hm.name, '', function () {
                  show({
                    title: hm.name, render: function () {
                      txt((hm.text || '') + '\nGarage +' + hm.garage);
                      var r = [row('Set as home', '', function () { P().home = id; R.saveProfile(); msg(hm.name + ' is now home'); back(); }),
                        row('Go there', '', function () { close(); R.tpLoc(homeLoc(hm)); })];
                      if (hm.price) r.push(row('Sell (' + money(hm.price * 0.6) + ')', '', function () { confirm('Sell ' + hm.name + '?', function () { var pp = P(); pp.homes = pp.homes.filter(function (x) { return x !== id; }); if (pp.home === id) pp.home = 'grove'; pp.bank += Math.round(hm.price * 0.6); R.logTx('Sold ' + hm.name, Math.round(hm.price * 0.6), 'bank'); R.saveProfile(); back(); back(); draw(); }); }));
                      return r;
                    }
                  });
                });
              }).filter(Boolean);
            }
          });
        }));
        out.push(row('Buy property', HOMES.length, function () {
          show({
            title: 'Real estate', render: function () {
              return HOMES.filter(function (hm) { return P().homes.indexOf(hm.id) < 0; }).map(function (hm) {
                return row(hm.name, money(hm.price), function () {
                  show({
                    title: hm.name, render: function () {
                      txt((hm.text || homeLoc(hm).name) + '\nGarage +' + hm.garage + '\nPrice ' + money(hm.price));
                      return [row('Buy', '', function () { if (!R.pay(hm.price, 'Bought ' + hm.name)) return; var pp = P(); pp.homes.push(hm.id); pp.home = hm.id; R.saveProfile(); msg('Welcome home: ' + hm.name); back(); draw(); }),
                        row('Visit', '', function () { close(); R.tpLoc(homeLoc(hm)); })];
                    }
                  });
                });
              });
            }
          });
        }));
        return out;
      }
    });
  }

  // ------------------------------------------------------------------ Settings
  function settingsApp() {
    show({
      title: 'Settings',
      render: function () {
        var p = ph(), th = THEMES.find(function (t) { return t[1] === p.theme; });
        var g = window.RRGfx ? window.RRGfx.get() : null;
        return [
          row('Theme', th ? th[0] : 'Custom', function () { var i = THEMES.findIndex(function (t) { return t[1] === p.theme; }); p.theme = THEMES[(i + 1) % THEMES.length][1]; R.saveProfile(); applyTheme(); draw(); }),
          row('Wallpaper', ['Plain', 'Stripes', 'Glow', 'LCD'][p.wall || 0], function () { p.wall = ((p.wall || 0) + 1) % 4; R.saveProfile(); applyTheme(); draw(); }),
          row('Clock', p.h24 ? '24h' : '12h', function () { p.h24 = !p.h24; R.saveProfile(); clock(); draw(); }),
          row('Key sounds', p.clicks ? 'On' : 'Off', function () { p.clicks = !p.clicks; R.saveProfile(); draw(); }),
          row('Graphics', g && g.preset ? g.preset : '-', function () { if (!window.RRGfx) return; var ps = ['performance', 'rtx', 'ultra', 'off'], i = ps.indexOf(window.RRGfx.get().preset); window.RRGfx.set('preset', ps[(i + 1) % ps.length]); draw(); }),
          row('Engine settings', 'F1', function () { if (window.RREngine) { close(); window.RREngine.open(); } }),
          row('Vehicle physics', '', function () { if (window.RRVehicle && window.RRVehicle.open) { close(); window.RRVehicle.open(); } }),
          row('Pause menu', 'Esc', function () { if (window.RRPause) { close(); window.RRPause.open(); } }),
          row('About', '', function () { info('About', 'RR Flip v1\nRealism Roleplay\nP: open/close\nArrows/Enter/Backspace'); })
        ];
      }
    });
  }

  // ------------------------------------------------------------------ Contacts (services)
  function contactsApp() {
    var S = [
      ['Mechanic', 'Repair my vehicle', function () { var a = api(); if (a && a.fixVehicle && a.fixVehicle()) msg('Vehicle repaired'); else msg('Get in a vehicle first', 'err'); }],
      ['Medic', 'Heal me ($200)', function () { if (R.pay(200, 'Medic')) { api().heal(); msg('Healed'); } }],
      ['Ammu-Nation', 'Armour ($500)', function () { if (R.pay(500, 'Armour')) { api().setArmour(100); msg('Armour on'); } }],
      ['Ammu-Nation', 'Pistol kit ($400)', function () { if (R.pay(400, 'Pistol')) { api().giveWeapon(22, 120); msg('Pistol delivered'); } }],
      ['Lawyer', 'Clear wanted ($1,000)', function () { if (R.pay(1000, 'Lawyer')) { api().wanted(0); msg('Wanted level cleared'); } }],
      ['Taxi', 'Ride to waypoint home', function () { var hm = HOMES.find(function (x) { return x.id === P().home; }); if (hm && R.pay(150, 'Taxi')) { close(); R.tpLoc(homeLoc(hm)); } }],
      ['Weather guy', 'Make it sunny', function () { var a = api(); if (a) { a.weather(1); msg('Sunny skies'); } }]
    ];
    show({ title: 'Contacts', render: function () { return S.map(function (s) { return row(s[0], s[1].replace(/\s*\(.*\)/, ''), function () { var a = api(); if (!a || !a.isStarted()) return msg('Start the game first', 'err'); confirm('Call ' + s[0] + '?\n' + s[1], function () { try { s[2](); } catch (e) { msg('Call failed', 'err'); } }); }); }); } });
  }

  function statusApp() {
    show({
      title: 'Status', render: function () {
        var a = api(); if (!a || !a.isStarted()) { txt('Game not started'); return []; }
        var n = R.nearest(), st = P().stats || {};
        txt('Health ' + Math.round(a.health()) + '\nArmour ' + Math.round(a.armour()) + '\nCash ' + money(a.money) + '\nBank ' + money(P().bank) + '\nWanted ' + (a.wanted ? a.wanted() : 0) + '\nNear ' + (n ? n.loc.name : '-') + '\nJobs ' + (st.jobs || 0));
        return [];
      }
    });
  }
  function editorApp() {
    var Rec = window.RRRecorder;
    show({
      title: 'Editor', render: function () {
        if (!Rec) { txt('Recorder not loaded'); return []; }
        return [
          row(Rec.recording() ? '■ Stop recording' : '● Start recording', 'F9', function () { Rec.toggle(); draw(); }),
          row('Open Rockstar-style editor', '', function () { close(); Rec.openEditor(); })
        ];
      }
    });
  }

  // ------------------------------------------------------------------ open / close
  function open() {
    if (!root) build();
    if (!page) page = homeMenu();
    R.open('phone', { esc: function () { if (stack.length) { back(); return true; } return false; }, onClose: function () { hide(); } });
    root.classList.add('up'); setTimeout(function () { root && root.classList.remove('closed'); }, 120);
    beep(1500); clock(); clearInterval(clockTimer); clockTimer = setInterval(clock, 1000);
    draw();
  }
  function hide() {
    if (!root) return;
    root.classList.add('closed'); setTimeout(function () { root && root.classList.remove('up'); }, 150);
    clearInterval(clockTimer); stack = []; page = homeMenu();
  }
  function close() { if (R.isOpen('phone')) R.close('phone'); else hide(); }
  function isOpen() { return R.isOpen('phone'); }
  function toggle() { isOpen() ? close() : open(); }

  // Phone navigation keys only while it is the top screen.
  window.addEventListener('keydown', function (e) {
    if (R.top() !== 'phone' || R.typing(e)) return;
    var c = e.code;
    if (c === 'ArrowUp' || c === 'ArrowDown' || c === 'ArrowLeft' || c === 'ArrowRight' || c === 'Enter' || c === 'Backspace' || c === 'NumpadEnter') {
      e.preventDefault(); e.stopImmediatePropagation(); press(c === 'NumpadEnter' ? 'Enter' : c); return;
    }
    var m = /^(?:Digit|Numpad)([0-9])$/.exec(c); if (m) { e.preventDefault(); e.stopImmediatePropagation(); digit(m[1]); }
  }, true);
  R.key('KeyP', toggle, { when: function () { var a = api(); return a && a.isStarted() && (!R.top() || R.top() === 'phone'); } });

  window.RRPhone = { open: open, close: close, toggle: toggle, isOpen: isOpen, jobs: JOBS, homes: HOMES, job: function () { return job; }, endJob: endJob, homeLoc: homeLoc, startJob: function (id) { var j = JOBS.find(function (x) { return x.id === id; }); if (j) startJob(j); return !!j; } };
})();
