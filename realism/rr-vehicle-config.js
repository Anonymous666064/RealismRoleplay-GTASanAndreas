/*
 * rr-vehicle-config.js · v37 · HARD-CODED custom .glb vehicle slots (read-only)
 *
 * Reads custom/vehicle_config.json once at start. Every entry in "slots" is one custom vehicle.
 * To add a vehicle: put the .glb in custom/models/vehicles/, fill an open slot (custom_01 ... custom_10):
 * set "file", "name", "category" and "enabled": true. It then shows up in its category tab:
 *   - vehicle spawner (Car menu / pause menu), terminal "vehicle list <category>"
 *   - phone Dealer app (if "buyable": true) for "price" dollars, then in the Garage
 *
 * category    car | bike | heli | plane | boat | trailer | train   (unknown value -> car)
 * class       which base car's handling/physics it drives with (compact, sedan, sports, pickup, ...)
 *
 * Players can NOT add, import or edit vehicles in game: no editor, no file picker, no drag & drop,
 * no browser-saved overrides. The config file is the only source.
 *
 * Fixes the usual .glb problems (all set in the config file):
 *   forward      which way the model's nose points in the file: "+z" "-z" "+x" "-x" or "auto"
 *   yaw          extra turn in degrees (fine-tune)
 *   wheels       node names of the 4 wheels {lf, rf, lb, rb}; each wheel spins around its own hub
 *   wheelAxis    axle axis the wheels spin on, after the model is turned: "x" (normal) "y" or "z"
 *   spinDir      1 or -1 (wheels spin backwards -> set -1)
 *   steer / steerAxis / steerDir / maxSteer   front wheel steering
 *
 * Terminal (~):  vcfg list | vcfg info <slot> | vcfg spawn <slot> | vcfg reload | vcfg fields   (read-only)
 */
(function () {
  'use strict';
  if (window.RRVehicleConfig) return;
  var CATS = ['car', 'bike', 'heli', 'plane', 'boat', 'trailer', 'train'];
  var FIELDS = [
    ['enabled', 'bool', 'Show this vehicle in the spawner / dealer'],
    ['name', 'text', 'Name shown in menus'],
    ['short', 'text', 'Short name for search / terminal'],
    ['file', 'text', '.glb file in custom/models/vehicles/ (or a full https URL)'],
    ['category', 'select:car,bike,heli,plane,boat,trailer,train', 'Menu tab it is listed under (spawner, dealer, terminal)'],
    ['class', 'select:compact,sedan,coupe,sports,super,muscle,suv,pickup,van,truck,bike,police,taxi', 'Handling class (which base car drives it)'],
    ['baseModel', 'number', 'Exact base car model id (overrides class, 0 = use class)'],
    ['price', 'number', 'Dealer price in $'],
    ['buyable', 'bool', 'Sold in the phone Dealer app'],
    ['size', 'number', 'Length in metres (0 = match base car)'],
    ['scale', 'number', 'Extra scale multiplier (0 = none)'],
    ['forward', 'select:auto,+z,-z,+x,-x', 'Which way the nose points in the .glb'],
    ['yaw', 'number', 'Extra turn, degrees'],
    ['rot', 'vec', 'Rotation x y z, degrees'],
    ['offset', 'vec', 'Offset x y z, metres (y = up)'],
    ['groundY', 'number', 'Raise / lower, metres'],
    ['hideBase', 'bool', 'Hide the base car underneath'],
    ['color', 'text', 'Paint colour (#rrggbb, empty = from file)'],
    ['spinWheels', 'bool', 'Spin wheels while driving'],
    ['wheels.lf', 'text', 'Left-front wheel node name (empty = auto)'],
    ['wheels.rf', 'text', 'Right-front wheel node name'],
    ['wheels.lb', 'text', 'Left-back wheel node name'],
    ['wheels.rb', 'text', 'Right-back wheel node name'],
    ['wheelAxis', 'select:x,y,z', 'Axis the wheels spin on'],
    ['spinDir', 'select:1,-1', 'Spin direction'],
    ['wheelRadius', 'number', 'Wheel radius in metres (0 = measure)'],
    ['steer', 'bool', 'Front wheels steer'],
    ['steerAxis', 'select:y,x,z', 'Steering axis'],
    ['steerDir', 'select:1,-1', 'Steering direction'],
    ['maxSteer', 'number', 'Max steering angle, degrees']
  ];
  var DEF = { enabled: false, name: '', short: '', file: '', category: 'car', 'class': 'sports', baseModel: 0, price: 50000, buyable: true, size: 0, scale: 0,
    forward: 'auto', yaw: 0, rot: [0, 0, 0], offset: [0, 0, 0], groundY: 0, hideBase: true, color: '', spinWheels: true,
    wheels: { lf: '', rf: '', lb: '', rb: '' }, wheelAxis: 'x', spinDir: 1, wheelRadius: 0, steer: true, steerAxis: 'y', steerDir: 1, maxSteer: 30 };

  var slots = [], loaded = null;
  function toast(m, k) { if (window.RRUI && window.RRUI.toast) window.RRUI.toast(m, k); else console.log('[vcfg]', m); }
  function BASE() { if (window.__RR_CUSTOM_BASE) return window.__RR_CUSTOM_BASE; var s = document.querySelector && document.querySelector('script[src*="realism/boot.js"]'); return s ? s.src.replace(/realism\/boot\.js.*$/, 'custom/') : 'custom/'; }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function cat(c) { c = String(c || '').toLowerCase().trim(); return CATS.indexOf(c) >= 0 ? c : 'car'; }
  function fill(s) {
    var o = clone(DEF); Object.keys(s || {}).forEach(function (k) { if (k === 'wheels') o.wheels = Object.assign(o.wheels, s.wheels || {}); else o[k] = s[k]; });
    o.id = String(o.id || '').toLowerCase(); o.category = cat(o.category); o.enabled = o.enabled === true;
    return o;
  }
  function find(id) { id = String(id || '').toLowerCase().replace(/^custom:/, ''); return slots.find(function (s) { return s.id === id || String(s.short).toLowerCase() === id; }) || null; }
  // only files shipped with the game (relative path) or a full http(s) URL; never blob:/local: files
  function okFile(f) { f = String(f || ''); return !!f && !/^(blob:|local:|data:|file:)/i.test(f); }
  function toEntry(s) {
    if (!okFile(s.file)) return null;
    var e = clone(s); e.wheels = {}; ['lf', 'rf', 'lb', 'rb'].forEach(function (k) { if (s.wheels[k]) e.wheels[k] = s.wheels[k]; });
    if (!Object.keys(e.wheels).length) delete e.wheels;
    if (!+e.baseModel) delete e.baseModel; if (!+e.size) delete e.size; if (!+e.scale) delete e.scale; if (!+e.wheelRadius) delete e.wheelRadius; if (!e.color) delete e.color;
    return e;
  }
  function apply() {
    var V = window.RRVehicles, rows = [];
    if (V && V.clearRegistered) V.clearRegistered();
    slots.forEach(function (s) {
      if (!s.enabled) return; var e = toEntry(s); if (!e) return;
      if (V && V.register) V.register(e);
      rows.push({ id: s.id, name: s.name || s.id, short: s.short || s.id, price: +s.price || 0, buyable: s.buyable !== false, category: s.category, 'class': s['class'] });
    });
    if (window.RRUI && window.RRUI.setCustomVehicles) window.RRUI.setCustomVehicles(rows);
    return rows;
  }
  function load() {
    loaded = fetch(BASE() + 'vehicle_config.json', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; }).then(function (j) {
      slots = ((j && j.slots) || []).filter(function (s) { return s && s.id && String(s.id).charAt(0) !== '_'; }).map(fill);
      var V = window.RRVehicles, wait = V && V.ready ? Promise.resolve(V.ready()).catch(function () {}) : Promise.resolve();
      return wait.then(apply);
    });
    return loaded;
  }
  function spawnSlot(id) {
    var s = find(id); if (!s) { toast('No slot ' + id, 'err'); return Promise.resolve(null); }
    if (!s.enabled || !okFile(s.file)) { toast(s.id + ' is not enabled in custom/vehicle_config.json', 'err'); return Promise.resolve(null); }
    var R = window.RRUI, v = R && R.findVehicle && R.findVehicle('custom:' + s.id);
    if (v && R.spawn) return R.spawn(v);
    return window.RRVehicles ? window.RRVehicles.spawn('custom:' + s.id, {}) : Promise.resolve(null);
  }
  function respawn(id) { var V = window.RRVehicles; try { if (V && V.spawned && V.spawned().length && V.despawnLast) V.despawnLast(); } catch (e) {} return spawnSlot(id); }

  // ---------- terminal (read-only) ----------
  function term(args, print) {
    var a = [].concat(args || []).map(String), c = (a[0] || 'list').toLowerCase(), out = function (m) { if (print) print(m); return m; };
    if (c === 'list' || c === 'slots') return out(slots.map(function (s) { return (s.enabled ? '[on]  ' : '[off] ') + s.id + '  ' + (s.name || 'open slot') + '  [' + s.category + ']' + (s.file ? '  ' + s.file : '') + '  $' + s.price + (s.buyable ? '' : ' (not sold)'); }).join('\n') || 'No slots. Check custom/vehicle_config.json');
    if (c === 'info') { var s = find(a[1]); return out(s ? JSON.stringify(s, null, 1) : 'No slot ' + a[1]); }
    if (c === 'spawn') { spawnSlot(a[1]); return out('Spawning ' + a[1]); }
    if (c === 'reload') { load(); return out('Reloading vehicle_config.json'); }
    if (c === 'fields') return out(FIELDS.map(function (f) { return f[0] + ' (' + f[1] + ') ' + f[2]; }).join('\n'));
    if (/^(edit|set|enable|disable|price|load|reset|import|export)$/.test(c)) return out('Vehicles are hard-coded: change them in custom/vehicle_config.json, not in game.');
    return out('vcfg list | info <slot> | spawn <slot> | reload | fields');
  }
  var TERM = [['vcfg', 'vehcfg'], 'vcfg list|info|spawn|reload|fields', 'Custom .glb vehicle slots (read-only, from custom/vehicle_config.json)', term];
  if (window.RRTerminal && window.RRTerminal.cmd) window.RRTerminal.cmd.apply(null, TERM); else (window.__RR_TERM_QUEUE = window.__RR_TERM_QUEUE || []).push(TERM);

  window.RRVehicleConfig = { version: '1.1', hardcoded: true, categories: CATS.slice(), fields: FIELDS, defaults: DEF, load: load, reload: load, apply: apply,
    slots: function () { return slots.map(clone); }, get: function (id) { var s = find(id); return s ? clone(s) : null; },
    spawn: spawnSlot, respawn: respawn, terminal: term, ready: function () { return loaded || load(); } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', load); else load();
})();
