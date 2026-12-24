/* Realism Roleplay – RAGE-style developer terminal.
   Opens with ` (backquote) or F8. Tab completes, Up/Down walks history, Esc closes.
   Same command set as the old dev console, plus a full vehicle spawner (vehspawn / veh / car / spawn / vehlist / garage UI). */
(function () {
  'use strict';
  if (window.RRTerminal) return;
  var R = window.RRUI;
  if (!R) { console.warn('[RR terminal] RRUI missing'); return; }
  var h = R.h, api = R.api;

  R.css('rr-term-css', [
    '#rr-term{position:fixed;left:0;right:0;top:0;height:46vh;min-height:260px;z-index:9400;display:flex;flex-direction:column;background:rgba(8,10,14,.94);border-bottom:2px solid #ffb02e;font:13px/1.45 Consolas,"Cascadia Mono",Menlo,monospace;color:#d6e2ee;box-shadow:0 8px 30px rgba(0,0,0,.6)}',
    '#rr-term .bar{display:flex;align-items:center;gap:10px;padding:6px 12px;background:#11151c;border-bottom:1px solid #222a35;font-family:"Segoe UI",Arial,sans-serif;font-size:12px}',
    '#rr-term .bar b{color:#ffb02e;letter-spacing:.08em}',
    '#rr-term .bar .sp{flex:1}',
    '#rr-term .bar button{background:#1c2430;color:#cfe;border:1px solid #2c3746;border-radius:3px;padding:3px 9px;cursor:pointer;font:inherit}',
    '#rr-term .bar button:hover{background:#ffb02e;color:#000}',
    '#rr-term .out{flex:1;overflow:auto;padding:8px 12px;white-space:pre-wrap;word-break:break-word;scrollbar-width:thin}',
    '#rr-term .out .e{color:#ff6b6b}#rr-term .out .ok{color:#6bdc8b}#rr-term .out .c{color:#ffb02e}#rr-term .out .m{color:#7d8fa3}',
    '#rr-term .line{display:flex;align-items:center;gap:6px;padding:6px 12px;border-top:1px solid #222a35;background:#0b0e13}',
    '#rr-term .line span{color:#ffb02e}',
    '#rr-term .line input{flex:1;background:transparent;border:0;outline:0;color:#fff;font:inherit}',
    '#rr-term .sugg{padding:0 12px 4px 30px;color:#7d8fa3;font-size:12px;min-height:16px}',
    '#rr-vspawn{position:fixed;left:50%;top:50%;right:auto;bottom:auto;transform:translate(-50%,-50%);width:min(760px,92vw);max-height:86vh;overflow:auto;z-index:9450;background:rgba(10,12,16,.96);border:1px solid #333c48;border-top:4px solid #ffb02e;padding:14px;color:#fff;font:14px "Segoe UI",Arial,sans-serif}'
  ].join('\n'));

  var root = null, out = null, inp = null, sugg = null;
  var hist = R.store.get('term.hist', []), hi = hist.length;
  var autorun = R.store.get('term.autorun', []);
  var timers = { god: 0, neverwanted: 0, ammo: 0 };
  var scripts = R.store.get('term.scripts', {});
  var buffer = [];

  function print(text, cls) {
    buffer.push([String(text), cls || '']); if (buffer.length > 400) buffer.shift();
    if (!out) return;
    out.appendChild(h('div', { class: cls || '' }, String(text)));
    while (out.children.length > 400) out.firstChild.remove();
    out.scrollTop = out.scrollHeight;
  }
  function ok(t) { print(t, 'ok'); } function err(t) { print(t, 'e'); } function muted(t) { print(t, 'm'); }
  function needGame() { var a = api(); if (!a || !a.isStarted()) { err('Start the game first.'); return null; } return a; }
  function eng(k, v) { if (!window.RREngine) { err('Engine add-on not loaded.'); return false; } window.RREngine.set(k, v); return true; }
  function gfx(k, v) { if (!window.RRGfx) { err('Graphics add-on not loaded.'); return false; } window.RRGfx.set(k, v); return true; }
  function num(v, d) { var n = parseFloat(v); return isFinite(n) ? n : d; }
  function on(v) { return v === undefined ? null : /^(1|on|true|yes|enable)$/i.test(v) ? true : /^(0|off|false|no|disable)$/i.test(v) ? false : null; }

  // ------------------------------------------------------------------ spawning helpers
  function spawnNamed(q) {
    var drive; q = String(q || '').replace(/\s+(--here|--drive)\b/g, function (m) { drive = m.indexOf('drive') >= 0; return ''; }).trim();
    if (!q) { openSpawner(); muted('Opened the vehicle spawner. Type "veh <name>" to spawn directly.'); return; }
    var v = R.findVehicle(q);
    if (!v) { err('No vehicle matches "' + q + '". Try "vehlist ' + q + '".'); return; }
    if (!needGame()) return;
    print('Spawning ' + v[3] + ' (#' + v[0] + ', ' + v[1] + ')…', 'c');
    if (R.canSpawn && !R.canSpawn(v)) { err(v[3] + " can't be spawned in this build (no playable model)."); return; }
    R.spawn(v, drive === undefined ? undefined : { drive: drive }).then(function (car) { var a = api(), why = a && a.lastSpawnError && a.lastSpawnError(); car ? ok(v[3] + ' spawned.') : err(v[3] + ' could not spawn' + (why ? ': ' + why : ' here.')); });
  }
  function service(name, model, msg) { if (!needGame()) return; var v = R.findVehicle(model); if (!v) return err('Missing ' + name + ' model.'); print(msg, 'c'); R.spawn(v); }
  var spawnerEl = null;
  function openSpawner() {
    if (spawnerEl) return;
    spawnerEl = h('div', { id: 'rr-vspawn', class: 'rr-ov' }, [
      h('div', { class: 'rr-row', style: { justifyContent: 'space-between' } }, [h('b', { style: { fontSize: '18px' } }, 'Vehicle spawner'), h('button', { class: 'rr-btn', onclick: closeSpawner }, 'Close (Esc)')]),
      h('div', { class: 'rr-muted', style: { margin: '4px 0 8px', fontSize: '12px' } }, 'San Andreas vehicles. Tap one to spawn it. "Get in" seats you in it; greyed ones cannot spawn in this build.'),
      R.buildSpawner(function (v) { print('Spawning ' + v[3] + '…', 'c'); R.spawn(v).then(function (car) { if (car && R.store.get('spawnDrive', true) !== false) { closeSpawner(); if (root) close(); } }); })
    ]);
    // Centre it no matter what other stylesheet (or a transformed parent) says: inline !important, on <body>.
    var cs = { position: 'fixed', left: '50%', top: '50%', right: 'auto', bottom: 'auto', inset: 'auto', margin: '0', transform: 'translate(-50%,-50%)', 'z-index': '99990' };
    cs.left = '50%'; cs.top = '50%';
    Object.keys(cs).forEach(function (k) { spawnerEl.style.setProperty(k, cs[k], 'important'); });
    spawnerEl.style.setProperty('left', '50%', 'important'); spawnerEl.style.setProperty('top', '50%', 'important');
    document.body.appendChild(spawnerEl);
    R.open('vspawn', { onClose: function () { if (spawnerEl) { spawnerEl.remove(); spawnerEl = null; } } });
  }
  function closeSpawner() { R.close('vspawn'); }

  // ------------------------------------------------------------------ commands
  var C = {};
  function cmd(names, usage, desc, fn, dev) {
    // accepts 'a b' or ['a', 'b'] (several add-ons pass an array)
    var list = (Array.isArray(names) ? names : String(names == null ? '' : names).split(' ')).map(function (n) { return String(n).trim(); }).filter(Boolean);
    if (!list.length || typeof fn !== 'function') return;
    list.forEach(function (n, i) { C[n] = { usage: usage, desc: desc, fn: fn, dev: !!dev, alias: i > 0 }; });
  }

  cmd('help ?', 'help [command]', 'List commands or show help for one', function (a) {
    if (a[0] && C[a[0]]) { var c = C[a[0]]; print(c.usage + '  –  ' + c.desc, 'c'); return; }
    print('Roleplay commands:', 'c');
    Object.keys(C).filter(function (k) { return !C[k].alias && !C[k].dev; }).forEach(function (k) { print('  ' + pad(C[k].usage, 30) + C[k].desc); });
    print('Developer commands:', 'c');
    Object.keys(C).filter(function (k) { return !C[k].alias && C[k].dev; }).forEach(function (k) { print('  ' + pad(C[k].usage, 30) + C[k].desc); });
    muted('Tab completes · ↑/↓ history · Esc closes · /command also works');
  });
  function pad(s, n) { s = String(s); while (s.length < n) s += ' '; return s; }

  // --- movement
  cmd('tp teleport', 'tp <place | x y [z] | waypoint>', 'Teleport to a named place or coordinates', function (a) {
    if (!needGame()) return;
    if (!a.length) return err('Usage: tp <place> or tp x y [z]. "locations" lists places.');
    if (a.length >= 2 && isFinite(+a[0]) && isFinite(+a[1])) { R.teleport(+a[0], +a[1], a[2] != null && isFinite(+a[2]) ? +a[2] : null) ? ok('Teleported to ' + a[0] + ', ' + a[1]) : err('Teleport failed'); return; }
    var l = R.findLoc(a.join(' ')); if (!l) return err('Unknown place "' + a.join(' ') + '". Type "locations".');
    R.tpLoc(l) ? ok('Teleported to ' + l.name) : err('Teleport failed');
  });
  cmd('house interior', 'house', 'Teleport to your home (buy one in the phone)', function () {
    if (!needGame()) return; var p = R.profile;
    var home = window.RRPhone && window.RRPhone.homeLoc ? window.RRPhone.homeLoc(p.home) : null;
    if (!home) home = R.findLoc('cj');
    R.teleport(home.x, home.y, home.z); ok('Welcome home: ' + home.name);
  });
  cmd('sheriff', 'sheriff [red|flint|whet|tierra|bayside|bone|lv|mont]', 'Teleport to a sheriff station', function (a) { var l = R.findLoc('sh_' + (a[0] || 'red')); if (!l) return err('Unknown station'); needGame() && R.tpLoc(l); });
  cmd('fiboffice fib', 'fib [ls|sf|lv]', 'Teleport to an FIB office', function (a) { var l = R.findLoc('fib_' + (a[0] || 'ls')); if (!l) return err('Unknown office'); needGame() && R.tpLoc(l); });
  cmd('skin model', 'skin [name]', 'Change your player model (no name lists them; cj restores CJ)', function (a) {
    if (!a[0]) { R.SKINS.forEach(function (s) { print('  ' + pad(s[0], 12) + s[1]); }); print('Any other peds.ide model name also works if the world has it.'); return; }
    if (!needGame()) return; var k = String(a[0]).toLowerCase(); print('Loading ' + k + '…');
    R.applySkin(k).then(function (r) { if (r) { var ch = R.activeCharacter(); if (ch) { ch.skin = k; R.saveProfile(); } ok('Now playing as ' + R.skinName(k)); } else err('Could not load model ' + k); });
  });
  cmd('spawnloc setspawn', 'spawnloc [place]', 'Set your character spawn and go there (no place lists them)', function (a) {
    if (!a[0]) { R.SPAWNS.forEach(function (s) { print('  ' + pad(s[0], 12) + s[1] + ' · ' + s[2]); }); return; }
    var k = String(a[0]).toLowerCase(); if (!R.SPAWNS.some(function (s) { return s[0] === k; })) return err('Unknown spawn. Type spawnloc for the list.');
    var ch = R.activeCharacter(); if (ch) { ch.spawn = k; R.saveProfile(); }
    if (!needGame()) return; var l = R.spawnLoc(k); R.teleport(l.x, l.y, l.z) ? ok('Spawn set and moved to ' + l.name) : err('Teleport failed');
  });
  cmd('locations', 'locations [filter]', 'List teleport places', function (a) { var f = (a[0] || '').toLowerCase(); R.LOC.filter(function (l) { return !f || l.key.indexOf(f) >= 0 || l.name.toLowerCase().indexOf(f) >= 0; }).forEach(function (l) { print('  ' + pad(l.key, 14) + l.name); }); });
  cmd('pos', 'pos', 'Print your position and heading', function () { var a = needGame(); if (!a) return; var p = R.playerMap(); var n = R.nearest(); print('X ' + p.x.toFixed(1) + '  Y ' + p.y.toFixed(1) + '  Z ' + p.z.toFixed(1) + '  heading ' + (a.heading() * 180 / Math.PI).toFixed(0) + '°' + (n ? '  near ' + n.loc.name + ' (' + n.dist.toFixed(0) + ' m)' : ''), 'c'); });
  cmd('look', 'look', 'Describe where you are', function () { var a = needGame(); if (!a) return; var n = R.nearest(); var t = a.time(); print((n ? 'You are near ' + n.loc.name + '. ' : '') + 'It is ' + clock(t) + '. ' + (a.inCar() ? 'You are in a vehicle.' : 'You are on foot.') + ' Wanted level ' + a.wanted() + '.', 'c'); });
  cmd('status', 'status', 'Show health, armour, money and wanted level', function () { var a = needGame(); if (!a) return; print('Health ' + Math.round(a.health()) + '  Armour ' + Math.round(a.armour()) + '  Cash ' + R.money(a.money) + '  Bank ' + R.money(R.profile.bank) + '  Wanted ' + a.wanted() + (a.vehicleHealth() != null ? '  Vehicle ' + Math.round(a.vehicleHealth()) + '/1000' : ''), 'c'); });

  // --- services (spawn the service vehicle next to you)
  cmd('backup police', 'backup', 'Call police backup (a patrol car arrives beside you)', function () { service('police', 596, 'Dispatch: backup unit en route.'); });
  cmd('ems', 'ems', 'Call an ambulance and heal up', function () { var a = needGame(); if (!a) return; service('ambulance', 416, 'Dispatch: EMS en route.'); a.heal(); });
  cmd('fire', 'fire', 'Call the fire department', function () { service('fire truck', 407, 'Dispatch: fire crew en route.'); });
  cmd('tow', 'tow', 'Call a tow truck and repair your ride', function () { var a = needGame(); if (!a) return; service('tow truck', 525, 'Dispatch: tow truck en route.'); if (a.fixVehicle()) ok('Your vehicle was repaired.'); });
  cmd('callout', 'callout', 'Get a random roleplay callout', function () { var list = ['Robbery in progress at the 24/7 in Idlewood', 'Speeding sports car heading north on the freeway', 'Domestic disturbance in Ganton', 'Shots fired near Grove Street', 'Abandoned vehicle at Santa Maria Beach', 'Suspicious person at Los Santos Airport', 'Bank alarm in downtown San Fierro', 'Street race reported on the Las Venturas strip']; print('CALLOUT: ' + list[Math.floor(Math.random() * list.length)], 'c'); });
  cmd('offduty', 'offduty', 'Clear wanted level and go off duty', function () { var a = needGame(); if (!a) return; a.wanted(0); ok('You are off duty. Wanted level cleared.'); });
  cmd('siren', 'siren', 'Spawn a police cruiser with siren', function () { service('police', 596, 'Siren on.'); });
  cmd('mdt', 'mdt', 'Mobile data terminal: status + nearby place', function () { C.status.fn([]); C.pos.fn([]); });
  cmd('radio', 'radio <message>', 'Send a radio message', function (a) { print('[RADIO] ' + (a.join(' ') || '10-4'), 'c'); R.toast('Radio: ' + (a.join(' ') || '10-4')); });
  cmd('lane', 'lane', 'Roleplay: pull into a lane (cosmetic)', function () { muted('Lane assist is roleplay only in this build.'); });
  cmd('scene', 'scene [clear]', 'Roleplay scene marker at your position', function (a) { var p = R.playerMap(); if (!p) return err('Start the game first.'); print(a[0] === 'clear' ? 'Scene cleared.' : 'Scene marked at ' + p.x.toFixed(0) + ', ' + p.y.toFixed(0), 'c'); });

  // --- weather / world
  cmd('weather', 'weather <name|id>', 'Set weather: ' + Object.keys(R.WEATHER).join(', '), function (a) {
    var g = needGame(); if (!g) return; if (!a[0]) return err('Usage: weather <' + Object.keys(R.WEATHER).join('|') + '|id>');
    var id = isFinite(+a[0]) ? +a[0] : R.WEATHER[a[0].toLowerCase()]; if (id == null) return err('Unknown weather');
    g.weather(id); ok('Weather set to ' + a[0]);
  });
  cmd('clouds', 'clouds', 'Cloudy weather', function () { C.weather.fn(['cloudy']); });
  cmd('fog', 'fog', 'Foggy weather', function () { C.weather.fn(['fog']); });
  cmd('rain', 'rain', 'Rainy weather', function () { C.weather.fn(['rain']); });
  cmd('time', 'time <hh[:mm]>', 'Set the clock', function (a) {
    var g = needGame(); if (!g) return; if (!a[0]) return print('It is ' + clock(g.time()), 'c');
    var m = /^(\d{1,2})(?::(\d{1,2}))?$/.exec(a[0]); if (!m) return err('Usage: time 14:30');
    g.time((+m[1] % 24) * 60 + (+(m[2] || 0) % 60)); ok('Time set to ' + clock(g.time()));
  });
  function clock(t) { t = Math.floor(t || 0); return ('0' + Math.floor(t / 60)).slice(-2) + ':' + ('0' + (t % 60)).slice(-2); }
  cmd('world', 'world', 'World summary (time, weather, settings)', function () { var g = needGame(); if (!g) return; print('Time ' + clock(g.time()) + ' · mode ' + R.mode + ' · draw distance ' + (window.RREngine ? window.RREngine.get('drawDistance') : '?') + ' · NPC density ' + (window.RREngine ? window.RREngine.get('npcs') : '?'), 'c'); });
  cmd('textures', 'textures [low|medium|high|ultra]', 'Texture / quality preset', function (a) { if (!a[0]) return muted('Current preset: ' + (window.RREngine ? window.RREngine.get('preset') : '?')); eng('preset', a[0]) && ok('Preset ' + a[0]); });

  // --- vehicles
  cmd('despawn delveh', 'despawn', 'Remove the last vehicle you spawned (if you are not in it)', function () { R.despawnLast ? R.despawnLast() : err('Not supported.'); });
  cmd('vehspawn veh car spawn', 'veh <name|id> [--here|--drive]', 'Spawn any San Andreas vehicle (no name = spawner menu)', function (a) { spawnNamed(a.join(' ')); });
  cmd('vehlist', 'vehlist [type|filter]', 'List vehicles (types: ' + Object.keys(R.TYPES).join(', ') + ')', function (a) {
    var f = (a.join(' ') || '').toLowerCase(), byType = R.TYPES[f];
    var list = R.VEH.filter(function (v) { return !f || (byType ? v[2] === f : (v[3].toLowerCase().indexOf(f) >= 0 || v[1].indexOf(f) >= 0)); });
    list.forEach(function (v) { print('  ' + pad('#' + v[0], 6) + pad(v[1], 12) + pad(v[2], 8) + v[3]); });
    muted(list.length + ' vehicle(s). Spawn with: veh <name>');
  });
  cmd('spawner', 'spawner', 'Open the vehicle spawner menu', function () { openSpawner(); });
  cmd('fix repair', 'fix', 'Repair your current vehicle', function () { var g = needGame(); if (!g) return; g.fixVehicle() ? ok('Vehicle repaired.') : err('You are not in a vehicle.'); });
  cmd('modshop', 'modshop', 'Open the mod shop', function () { if (!window.RRModShop) return err('Mod shop not loaded.'); close(); window.RRModShop.open(); });

  // --- player
  cmd('weapon give', 'weapon <name|id> [ammo]', 'Give a weapon: ' + Object.keys(R.WEAPONS).slice(0, 12).join(', ') + '…', function (a) {
    var g = needGame(); if (!g) return; if (!a[0]) return err('Usage: weapon <name> [ammo]. Names: ' + Object.keys(R.WEAPONS).join(', '));
    var id = isFinite(+a[0]) ? +a[0] : R.WEAPONS[a[0].toLowerCase()]; if (!id) return err('Unknown weapon');
    g.giveWeapon(id, num(a[1], 500)); ok('Given ' + a[0]);
  });
  cmd('heal', 'heal', 'Full health and armour', function () { var g = needGame(); if (!g) return; g.heal(); ok('Healed.'); });
  cmd('armor armour', 'armor [0-100]', 'Set armour', function (a) { var g = needGame(); if (!g) return; g.setArmour(num(a[0], 100)); ok('Armour ' + num(a[0], 100)); });
  cmd('money', 'money <amount> | money bank <amount>', 'Give yourself money', function (a) {
    var g = needGame(); if (!g) return;
    if (a[0] === 'bank') { var b = Math.floor(num(a[1], 0)); if (!b) return err('Usage: money bank 50000'); R.profile.bank += b; R.logTx('Gift to self', b, 'bank'); ok('+' + R.money(b) + ' to bank (' + R.money(R.profile.bank) + ')'); return; }
    var n = Math.floor(num(a[0], 0)); if (!n) return print('Cash ' + R.money(g.money) + ' · bank ' + R.money(R.profile.bank), 'c');
    R.addCash(n, 'Gift to self'); ok((n > 0 ? '+' : '') + R.money(n) + ' cash (now ' + R.money(g.money) + ')');
  });
  cmd('wanted', 'wanted <0-6>', 'Set wanted level', function (a) { var g = needGame(); if (!g) return; g.wanted(num(a[0], 0)); ok('Wanted level ' + g.wanted()); });
  cmd('inventory', 'inventory', 'Show money, garage and homes', function () { var p = R.profile; print('Cash ' + R.money(R.cash()) + ' · bank ' + R.money(p.bank), 'c'); print('Garage: ' + (p.garage.length ? p.garage.map(function (g) { var v = R.findVehicle(g.id); return v ? v[3] : '#' + g.id; }).join(', ') : 'empty')); print('Homes: ' + (p.homes.length ? p.homes.join(', ') : 'none')); });
  cmd('chars', 'chars', 'Open Characters in the pause menu', function () { if (!window.RRPause) return err('Pause menu not loaded.'); close(); window.RRPause.open('chars'); });

  // --- UI shortcuts
  cmd('settings', 'settings', 'Open RealismRoleplayEngine settings', function () { if (window.RRPause) { close(); window.RRPause.open('engine'); } else if (window.RREngine) window.RREngine.open(); });
  cmd('phone', 'phone', 'Open the flip phone', function () { if (!window.RRPhone) return err('Phone not loaded.'); close(); window.RRPhone.open(); });

  // --- developer: world/time/performance
  cmd('timescale', 'timescale <0.1-10>', 'Game clock speed', function (a) { eng('timeSpeed', num(a[0], 1)) && ok('Clock speed x' + num(a[0], 1)); }, true);
  cmd('daylength', 'daylength <minutes>', 'Real minutes per in-game day', function (a) { var m = num(a[0], 24); eng('timeSpeed', 24 / Math.max(1, m)) && ok('A day now lasts about ' + m + ' real minutes'); }, true);
  cmd('freezetime', 'freezetime [on|off]', 'Freeze the clock', function (a) { var v = on(a[0]); if (v === null) v = !(window.RREngine && window.RREngine.get('freezeTime')); eng('freezeTime', v) && ok('Freeze time ' + (v ? 'on' : 'off')); }, true);
  cmd('autoweather', 'autoweather', 'Let the weather cycle by itself', function () { eng('weather', 'auto') && ok('Weather cycles automatically'); }, true);
  cmd('lighting brightness', 'brightness <0.3-2>', 'Exposure / brightness', function (a) { var v = num(a[0], 1); eng('exposure', v) && ok('Brightness ' + v); }, true);
  cmd('skydome', 'skydome', 'Sky info', function () { muted('The sky follows the San Andreas timecycle; change it with time / weather.'); }, true);
  cmd('density', 'density <0-2>', 'NPC / traffic density', function (a) { eng('npcs', num(a[0], 1)) && ok('Density ' + num(a[0], 1)); }, true);
  cmd('drawdist', 'drawdist <metres>', 'Draw distance', function (a) { eng('drawDistance', num(a[0], 1)) && ok('Draw distance ' + num(a[0], 1)); }, true);
  cmd('quality', 'quality <auto|low|medium|high|ultra>', 'Engine quality preset', function (a) { eng('preset', a[0] || 'auto') && ok('Quality ' + (a[0] || 'auto')); }, true);
  cmd('resolution', 'resolution <0.5-1.5>', 'Render scale', function (a) { eng('renderScale', num(a[0], 1)) && ok('Render scale ' + num(a[0], 1)); }, true);
  cmd('fps', 'fps [cap|on|off]', 'Toggle FPS meter or set a cap (0 = none)', function (a) { var v = on(a[0]); if (v !== null) return eng('fpsMeter', v) && ok('FPS meter ' + (v ? 'on' : 'off')); if (a[0] != null) return eng('fpsCap', num(a[0], 0)) && ok('FPS cap ' + (num(a[0], 0) || 'off')); eng('fpsMeter', !(window.RREngine && window.RREngine.get('fpsMeter'))); }, true);
  cmd('perf perfinfo', 'perf', 'Performance stats', function () { var s = window.RREngine && window.RREngine.stats ? window.RREngine.stats() : null; if (!s) return err('Engine stats unavailable'); Object.keys(s).forEach(function (k) { print('  ' + pad(k, 16) + (typeof s[k] === 'number' ? Math.round(s[k] * 100) / 100 : JSON.stringify(s[k]))); }); }, true);
  cmd('shadows', 'shadows [on|off]', 'Graphics: bloom/filmic effects stand-in for shadows', function (a) { var v = on(a[0]); gfx('filmic', v === null ? true : v) && ok('Filmic lighting ' + (v === false ? 'off' : 'on')); }, true);
  cmd('reflections', 'reflections <0-1>', 'Graphics: bloom strength', function (a) { gfx('bloom', num(a[0], 0.6)) && ok('Bloom ' + num(a[0], 0.6)); }, true);
  cmd('gfx rtx', 'gfx <off|performance|rtx|ultra>', 'Graphics preset (RTX-style post effects)', function (a) { if (!window.RRGfx) return err('Graphics add-on not loaded.'); if (!a[0]) return print('Graphics ' + (window.RRGfx.get('enabled') ? 'on' : 'off'), 'c'); window.RRGfx.preset ? window.RRGfx.preset(a[0]) : window.RRGfx.set('enabled', a[0] !== 'off'); ok('Graphics ' + a[0]); }, true);
  cmd('player', 'player', 'Player info', function () { C.status.fn([]); C.pos.fn([]); }, true);
  cmd('god', 'god [on|off]', 'Invincibility', function (a) { toggleTimer('god', a[0], function () { var g = api(); g && g.isStarted() && g.heal(); }, 'God mode'); }, true);
  cmd('neverwanted', 'neverwanted [on|off]', 'Police never chase you', function (a) { toggleTimer('neverwanted', a[0], function () { var g = api(); g && g.isStarted() && g.wanted() && g.wanted(0); }, 'Never wanted'); }, true);
  cmd('ammo', 'ammo', 'Refill ammo (gives weapon set)', function () { var g = needGame(); if (!g) return; g.cheat('weaponSet1') ? ok('Weapons and ammo refilled') : err('Not available'); }, true);
  cmd('cheat', 'cheat <name>', 'Run a San Andreas cheat (cheat list)', function (a) {
    var g = needGame(); if (!g) return; var names = g.cheatNames();
    if (!a[0] || a[0] === 'list') { print(names.join(', '), 'c'); return; }
    var n = names.find(function (x) { return x.toLowerCase() === a[0].toLowerCase(); });
    n && g.cheat(n) ? ok('Cheat activated: ' + n) : err('Unknown cheat. Type "cheat list".');
  }, true);
  function toggleTimer(name, arg, fn, label) {
    var v = on(arg); if (v === null) v = !timers[name];
    clearInterval(timers[name]); timers[name] = v ? setInterval(fn, 250) : 0;
    if (v) fn(); ok(label + ' ' + (v ? 'on' : 'off'));
  }

  // --- developer: scripting
  cmd('cls clear', 'cls', 'Clear the terminal', function () { buffer = []; if (out) out.innerHTML = ''; }, true);
  cmd('echo', 'echo <text>', 'Print text', function (a) { print(a.join(' ')); }, true);
  cmd('js', 'js <code>', 'Run JavaScript (window.__WG_API is "api", RRUI is "R")', function (a, raw) {
    try { var r = (new Function('api', 'R', 'return (' + raw + ')'))(api(), R); print(fmt(r), 'ok'); }
    catch (e1) { try { var r2 = (new Function('api', 'R', raw))(api(), R); if (r2 !== undefined) print(fmt(r2), 'ok'); else muted('ok'); } catch (e) { err(e.message); } }
  }, true);
  function fmt(v) { try { return typeof v === 'object' ? JSON.stringify(v, null, 1).slice(0, 2000) : String(v); } catch (e) { return String(v); } }
  cmd('api', 'api', 'List the game API functions', function () { var g = api(); if (!g) return err('Game API not ready'); print(Object.keys(g).join(', '), 'c'); }, true);
  cmd('scripts', 'scripts', 'List saved scripts', function () { var k = Object.keys(scripts); k.length ? k.forEach(function (n) { print('  ' + pad(n, 16) + scripts[n].slice(0, 60)); }) : muted('No scripts. Save one with: editor <name> <command; command; …>'); }, true);
  cmd('editor ide', 'editor <name> <cmd; cmd; …>', 'Save a script made of terminal commands', function (a) { var n = a.shift(); if (!n || !a.length) return err('Usage: editor myscript time 22:00; weather rain; veh infernus'); scripts[n] = a.join(' '); R.store.set('term.scripts', scripts); ok('Saved script ' + n); }, true);
  var running = {};
  cmd('run', 'run <script> [loop seconds]', 'Run a saved script', function (a) {
    var s = scripts[a[0]]; if (!s) return err('No script "' + a[0] + '"');
    var go = function () { s.split(';').forEach(function (c) { if (c.trim()) exec(c.trim(), true); }); };
    go(); if (a[1]) { clearInterval(running[a[0]]); running[a[0]] = setInterval(go, Math.max(1, num(a[1], 10)) * 1000); ok('Looping ' + a[0] + ' every ' + a[1] + ' s'); }
  }, true);
  cmd('stop', 'stop <script|all>', 'Stop a looping script', function (a) { Object.keys(running).forEach(function (k) { if (a[0] === 'all' || a[0] === k) { clearInterval(running[k]); delete running[k]; } }); ok('Stopped'); }, true);
  cmd('autorun', 'autorun <command | clear | list>', 'Commands run every time the game starts', function (a, raw) {
    if (a[0] === 'clear') { autorun = []; R.store.set('term.autorun', autorun); return ok('Autorun cleared'); }
    if (!a.length || a[0] === 'list') return autorun.length ? autorun.forEach(function (c, i) { print('  ' + (i + 1) + '. ' + c); }) : muted('Autorun is empty');
    autorun.push(raw); R.store.set('term.autorun', autorun); ok('Added to autorun: ' + raw);
  }, true);
  cmd('modes', 'modes', 'Show the current game mode', function () { print('Mode: ' + R.mode + ' (story / freeroam)', 'c'); }, true);
  cmd('reload', 'reload', 'Save and reload the game', function () { R.autosave(); location.reload(); }, true);
  cmd('spawnpoint', 'spawnpoint', 'Teleport to your character\'s spawn location', function () { if (!needGame()) return; var ch = R.activeCharacter(), l = R.spawnLoc(ch && ch.spawn); R.teleport(l.x, l.y, l.z) && ok('Moved to ' + l.name); }, true);

  // ------------------------------------------------------------------ execution
  function exec(line, quiet) {
    line = String(line).trim().replace(/^\//, '').replace(/^(tp|teleport)\s*\/\s*/i, 'tp '); if (!line) return;
    if (!quiet) print('> ' + line, 'm');
    var parts = line.split(/\s+/), name = parts.shift().toLowerCase(), c = C[name];
    if (!c) { err('Unknown command "' + name + '". Type help.'); return; }
    try { c.fn(parts, line.slice(name.length).trim()); } catch (e) { err('Error: ' + e.message); console.warn(e); }
  }
  function complete() {
    var v = inp.value, parts = v.split(/\s+/);
    if (parts.length <= 1) {
      var m = Object.keys(C).filter(function (k) { return k.indexOf(v.toLowerCase().replace(/^\//, '')) === 0; });
      if (m.length === 1) inp.value = m[0] + ' '; else if (m.length) sugg.textContent = m.join('  ');
      return;
    }
    var name = parts[0].toLowerCase(), last = parts[parts.length - 1].toLowerCase(), pool = [];
    if (/^(tp|teleport)$/.test(name)) pool = R.LOC.map(function (l) { return l.key; });
    else if (/^(veh|car|spawn|vehspawn)$/.test(name)) pool = R.VEH.map(function (v) { return v[1]; });
    else if (/^(weapon|give)$/.test(name)) pool = Object.keys(R.WEAPONS);
    else if (name === 'weather') pool = Object.keys(R.WEATHER);
    else if (name === 'cheat' && api()) pool = api().cheatNames();
    else if (name === 'help') pool = Object.keys(C);
    else if (name === 'run') pool = Object.keys(scripts);
    var mm = pool.filter(function (k) { return k.toLowerCase().indexOf(last) === 0; });
    if (mm.length === 1) { parts[parts.length - 1] = mm[0]; inp.value = parts.join(' ') + ' '; }
    else if (mm.length) sugg.textContent = mm.slice(0, 40).join('  ') + (mm.length > 40 ? ' …' : '');
  }

  function open() {
    if (root) { inp.focus(); return; }
    out = h('div', { class: 'out' });
    inp = h('input', { spellcheck: 'false', autocomplete: 'off', placeholder: 'Type a command (help)' });
    sugg = h('div', { class: 'sugg' });
    root = h('div', { id: 'rr-term', class: 'rr-ov', style: { inset: 'auto', left: '0', right: '0', top: '0' } }, [
      h('div', { class: 'bar' }, [h('b', null, 'RAGE TERMINAL'), h('span', { class: 'rr-muted' }, 'Realism Roleplay Engine'), h('span', { class: 'sp' }),
        h('button', { onclick: openSpawner }, 'Vehicle spawner'), h('button', { onclick: function () { exec('help'); } }, 'Help'), h('button', { onclick: close }, 'Close')]),
      out, sugg, h('div', { class: 'line' }, [h('span', null, '>'), inp])
    ]);
    buffer.forEach(function (b) { out.appendChild(h('div', { class: b[1] }, b[0])); });
    document.body.appendChild(root);
    out.scrollTop = out.scrollHeight;
    inp.addEventListener('keydown', function (e) {
      if (e.code === 'Escape') return; // the overlay stack closes us
      e.stopPropagation();
      if (e.code === 'Enter') { var v = inp.value; inp.value = ''; sugg.textContent = ''; if (v.trim()) { hist.push(v); if (hist.length > 80) hist.shift(); R.store.set('term.hist', hist); } hi = hist.length; exec(v); }
      else if (e.code === 'Tab') { e.preventDefault(); complete(); }
      else if (e.code === 'ArrowUp') { e.preventDefault(); if (hi > 0) inp.value = hist[--hi] || ''; }
      else if (e.code === 'ArrowDown') { e.preventDefault(); hi = Math.min(hist.length, hi + 1); inp.value = hist[hi] || ''; }
      else if (e.code === 'Backquote' || e.code === 'F8') { e.preventDefault(); close(); }
      else sugg.textContent = '';
    });
    R.open('terminal', { onClose: teardown });
    setTimeout(function () { inp && inp.focus(); }, 0);
    if (!buffer.length) { print('RAGE terminal ready. Type help for commands.', 'c'); }
  }
  function teardown() { if (root) { root.remove(); root = null; out = inp = sugg = null; } }
  function close() { if (root) R.close('terminal'); }
  function toggle() { root ? close() : open(); }

  R.key('Backquote', toggle, { when: function () { return !R.top() || R.top() === 'terminal'; } });
  R.key('F8', toggle, { when: function () { return !R.top() || R.top() === 'terminal'; } });
  R.on('start', function () { autorun.forEach(function (c) { exec(c, true); }); });

  window.RRTerminal = { open: open, close: close, toggle: toggle, isOpen: function () { return !!root; }, exec: exec, print: print, commands: function () { return Object.keys(C); }, openSpawner: openSpawner, cmd: cmd };
  (window.__RR_TERM_QUEUE || []).forEach(function (q) { try { cmd.apply(null, q); } catch (e) { } }); window.__RR_TERM_QUEUE = null;
})();
