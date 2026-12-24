/* Realism Roleplay · Marker config & in-game marker editor (v15)
 *  - Every RP marker (shops, ATMs, City Hall, jobs, houses, house interiors...) can be moved with a saved override:
 *    x / y / z (game coordinates, z = height) and area (0 = outside, any other number = an interior).
 *  - F6 › Markers (or F2): list markers, "Move here" (snaps to where you stand, inside interiors too), nudge,
 *    snap to ground, hide, reset, add your own markers, export / import the config as JSON.
 *  - Terminal: marker [list|here <id>|set <id> x y z [area]|reset <id>|add <label>|export|import]
 *  Config is saved in localStorage under rr_marker_cfg_v1. Loads before rr-roleplay.js so overrides apply on creation.
 */
(function () {
  'use strict';
  if (window.RRMarkers) return;
  var KEY = 'rr_marker_cfg_v1';
  var cfg = load();
  function load() {
    try { var o = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; if (!o.over) o.over = {}; if (!Array.isArray(o.custom)) o.custom = []; return o; }
    catch (e) { return { over: {}, custom: [] }; }
  }
  function store() { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (e) { } }
  function A() { return window.__WG_API; }
  function RP() { return window.RRRP; }
  function toast(m, k, ms) { try { window.RRUI ? window.RRUI.toast(m, k || 'ok', ms || 2600) : RP().toast(m, k, ms); } catch (e) { try { RP().toast(m, k, ms); } catch (x) { } } }
  function r2(v) { return Math.round(v * 100) / 100; }
  function area() { try { return A().area() | 0; } catch (e) { return 0; } }
  function me() { try { var p = A().position(); return { x: p.x, y: -p.z, z: p.y }; } catch (e) { return null; } }

  // ------------------------------------------------------------ apply overrides (called by RRRP.point)
  function apply(p) {
    if (!p || !p.id) return p;
    if (p.ox == null) { p.ox = p.x; p.oy = p.y; p.oz = p.z; p.oarea = p.area || 0; p.ofixed = !!p.fixed; }
    var o = cfg.over[p.id];
    if (!o) { p.custom = !!p.custom; p.overridden = false; return p; }
    if (isFinite(o.x)) p.x = +o.x;
    if (isFinite(o.y)) p.y = +o.y;
    if (o.z === null) p.z = null; else if (isFinite(o.z)) p.z = +o.z;
    p.area = (o.area | 0);
    p.fixed = o.ground ? false : (o.fixed !== false);
    if (o.r) p.r = +o.r;
    p.hidden = !!o.hidden;
    if (p.hidden && !p._hideWrap) { var w = p.when; p._hideWrap = true; p.when = function () { return !p.hidden && (!w || w()); }; }
    p.overridden = true;
    return p;
  }
  function pointById(id) { var l = RP() ? RP().points() : []; for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i]; return null; }
  function reapply(p) {
    if (!p) return;
    p.x = p.ox; p.y = p.oy; p.z = p.oz; p.area = p.oarea || 0; p.fixed = !!p.ofixed; p.hidden = false;
    apply(p);
    try { RP().refreshPoint(p); } catch (e) { }
    syncHouse(p);
  }
  // Houses: keep the E-to-enter spot on the moved marker.
  function syncHouse(p) {
    try {
      if (!/^house_/.test(p.id) || !window.RRHousing) return;
      var h = window.RRHousing.prop(p.id.slice(6)); if (!h) return;
      h.mx = p.x; h.my = p.y; h.mz = p.z;
    } catch (e) { }
  }
  function setOver(id, o) {
    var cur = cfg.over[id] || {};
    for (var k in o) cur[k] = o[k];
    cfg.over[id] = cur; store();
    var c = customById(id); if (c) { if (isFinite(cur.x)) c.x = cur.x; if (isFinite(cur.y)) c.y = cur.y; if (isFinite(cur.z)) c.z = cur.z; c.area = cur.area | 0; store(); }
    reapply(pointById(id));
  }
  function resetOver(id) { delete cfg.over[id]; store(); reapply(pointById(id)); }
  function hereFor(id) {
    var m = me(); if (!m) return 'Start the game first';
    setOver(id, { x: r2(m.x), y: r2(m.y), z: r2(m.z), area: area(), fixed: true, ground: false });
    return 'Moved ' + id + ' to ' + r2(m.x) + ' ' + r2(m.y) + ' ' + r2(m.z) + (area() ? ' (interior ' + area() + ')' : '');
  }

  // ------------------------------------------------------------ custom markers
  function customById(id) { for (var i = 0; i < cfg.custom.length; i++) if (cfg.custom[i].id === id) return cfg.custom[i]; return null; }
  function regCustom(c) {
    var rp = RP(); if (!rp) return;
    rp.point({ id: c.id, x: c.x, y: c.y, z: c.z, area: c.area | 0, fixed: true, custom: true, color: c.color || '#4fc3f7', label: c.label, name: c.label, group: 'My markers',
      use: function () { rp.page({ title: c.label, text: (c.note || 'Your marker.') + '\nXYZ ' + c.x + ' ' + c.y + ' ' + c.z + (c.area ? ' · interior ' + c.area : ''), items: [{ label: 'Edit marker', fn: function () { editMarker(c.id); } }] }); } });
  }
  function addCustom(label) {
    var m = me(); if (!m) return null;
    var c = { id: 'my_' + Date.now().toString(36), label: label || 'My marker', x: r2(m.x), y: r2(m.y), z: r2(m.z), area: area(), color: '#4fc3f7' };
    cfg.custom.push(c); store(); regCustom(c); return c;
  }
  function delCustom(id) { cfg.custom = cfg.custom.filter(function (c) { return c.id !== id; }); delete cfg.over[id]; store(); try { RP().removePoint(id); } catch (e) { } }

  // ------------------------------------------------------------ export / import
  function exportJson() { return JSON.stringify({ format: 'rr-markers', version: 1, over: cfg.over, custom: cfg.custom }, null, 2); }
  function importJson(txt) {
    var o = JSON.parse(txt);
    if (!o || typeof o !== 'object') throw new Error('Not a marker config');
    cfg.over = o.over || {}; cfg.custom = Array.isArray(o.custom) ? o.custom : []; store();
    applyAll(); return Object.keys(cfg.over).length + ' overrides, ' + cfg.custom.length + ' custom markers';
  }
  function download(name, txt) {
    try { var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'application/json' })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500); return true; } catch (e) { return false; }
  }
  function copy(txt) { try { navigator.clipboard.writeText(txt); return true; } catch (e) { return false; } }
  function applyAll() {
    var rp = RP(); if (!rp) return;
    cfg.custom.forEach(function (c) { if (!pointById(c.id)) regCustom(c); });
    rp.points().slice().forEach(function (p) { if (/^my_/.test(p.id) && !customById(p.id)) rp.removePoint(p.id); else reapply(p); });
  }

  // ------------------------------------------------------------ editor UI (F6 › Markers)
  function dist(p) { var m = me(); return m ? Math.round(Math.hypot(p.x - m.x, p.y - m.y)) : 0; }
  function coordTxt(p) { return 'XYZ ' + r2(p.x) + ' ' + r2(p.y) + ' ' + (p.z == null ? 'ground' : r2(p.z)) + ' · area ' + (p.area | 0); }
  function editorMenu() {
    var rp = RP(); if (!rp) return;
    rp.page({ title: 'Markers', build: function () {
      var l = rp.points().slice(), ar = area(), n = Object.keys(cfg.over).length;
      return { text: 'You are in area ' + ar + (ar ? ' (interior)' : ' (outside)') + '. Markers only show in the area they belong to.\n' + n + ' moved · ' + cfg.custom.length + ' of your own. F3 shows coordinates.',
        items: [
          { label: 'Nearest markers (move / edit)', fn: function () { listMenu('near'); } },
          { label: 'Markers in this area', right: l.filter(function (p) { return (p.area | 0) === ar; }).length, fn: function () { listMenu('area'); } },
          { label: 'Moved markers', right: n, fn: function () { listMenu('moved'); } },
          { label: 'All markers by group', right: l.length, fn: groupsMenu },
          { label: 'Add a new marker here', fn: function () { rp.ask('New marker', 'Name for the marker at your position', 'My marker', function (v) { var c = addCustom(v); if (c) { toast('Added ' + c.label); editMarker(c.id); } }); } },
          { label: 'Export config (download + copy)', fn: function () { var t = exportJson(); var d = download('rr-markers.json', t), c = copy(t); toast((d ? 'Downloaded rr-markers.json' : 'Export ready') + (c ? ' · copied' : ''), 'ok', 3500); } },
          { label: 'Import config (paste JSON)', fn: function () { rp.ask('Import markers', 'Paste the JSON from an export', '', function (v) { try { toast('Imported ' + importJson(v)); } catch (e) { toast('Import failed: ' + e.message, 'err', 4000); } rp.refresh(); }); } },
          { label: 'Reset every marker', fn: function () { rp.confirm('Reset markers', 'Put every marker back where it was and delete your own markers?', function () { cfg = { over: {}, custom: [] }; store(); applyAll(); toast('Markers reset'); rp.refresh(); }); } }
        ] };
    } });
  }
  function groupOf(p) { return p.group || (/^atm/.test(p.id) ? 'ATMs' : /^house/.test(p.id) ? 'Houses' : /^job|^work/.test(p.id) ? 'Jobs' : /^cloth/.test(p.id) ? 'Clothing' : 'Places & shops'); }
  function groupsMenu() {
    var rp = RP(), g = {};
    rp.points().forEach(function (p) { var k = groupOf(p); g[k] = (g[k] || 0) + 1; });
    rp.page({ title: 'Marker groups', items: Object.keys(g).sort().map(function (k) { return { label: k, right: g[k], fn: function () { listMenu('group', k); } }; }) });
  }
  function listMenu(mode, grp) {
    var rp = RP();
    rp.page({ title: mode === 'near' ? 'Nearest markers' : mode === 'area' ? 'This area' : mode === 'moved' ? 'Moved markers' : grp, build: function () {
      var ar = area(), l = rp.points().slice();
      if (mode === 'area') l = l.filter(function (p) { return (p.area | 0) === ar; });
      if (mode === 'moved') l = l.filter(function (p) { return cfg.over[p.id]; });
      if (mode === 'group') l = l.filter(function (p) { return groupOf(p) === grp; });
      if (mode === 'near') l = l.filter(function (p) { return (p.area | 0) === ar; });
      l.sort(function (a, b) { return dist(a) - dist(b); });
      if (mode === 'near') l = l.slice(0, 25);
      return { text: l.length ? 'Tap a marker to edit it.' : 'No markers here.', items: l.slice(0, 120).map(function (p) {
        return { label: (cfg.over[p.id] ? '✎ ' : '') + (p.name || p.label || p.id), right: ((p.area | 0) !== ar ? 'area ' + (p.area | 0) : dist(p) + ' m'), fn: function () { editMarker(p.id); } };
      }) };
    } });
  }
  function editMarker(id) {
    var rp = RP();
    function nudge(axis, d) { var p = pointById(id); if (!p) return; var o = {}; o.x = r2(p.x); o.y = r2(p.y); o.z = p.z == null ? r2(RP().groundFor(p)) : r2(p.z); o[axis] = r2(o[axis] + d); o.area = p.area | 0; o.fixed = true; o.ground = false; setOver(id, o); rp.refresh(); }
    rp.page({ title: 'Edit marker', build: function () {
      var p = pointById(id); if (!p) return { text: 'That marker is gone.' };
      var c = customById(id), o = cfg.over[id];
      return { text: (p.name || p.label || id) + '\nid: ' + id + '\n' + coordTxt(p) + (o ? '\n(moved · original ' + r2(p.ox) + ' ' + r2(p.oy) + ' ' + (p.oz == null ? 'ground' : r2(p.oz)) + ' · area ' + (p.oarea | 0) + ')' : '') + (p.hidden ? '\nHidden' : ''),
        items: [
          { label: 'Move here (my exact position)', fn: function () { toast(hereFor(id)); rp.refresh(); } },
          { label: 'Type coordinates', fn: function () { rp.ask('Coordinates', 'x y z [area]  (game coords, z = height)', r2(p.x) + ' ' + r2(p.y) + ' ' + (p.z == null ? '' : r2(p.z)) + ' ' + (p.area | 0), function (v) { var a = String(v).trim().split(/[\s,]+/).map(Number); if (a.length < 2 || !isFinite(a[0]) || !isFinite(a[1])) return toast('Need at least x and y', 'err'); setOver(id, { x: a[0], y: a[1], z: isFinite(a[2]) ? a[2] : null, area: isFinite(a[3]) ? a[3] | 0 : (p.area | 0), fixed: isFinite(a[2]), ground: !isFinite(a[2]) }); rp.refresh(); }); } },
          { label: 'X +1', fn: function () { nudge('x', 1); } }, { label: 'X −1', fn: function () { nudge('x', -1); } },
          { label: 'Y +1', fn: function () { nudge('y', 1); } }, { label: 'Y −1', fn: function () { nudge('y', -1); } },
          { label: 'Z (height) +0.25', fn: function () { nudge('z', 0.25); } }, { label: 'Z (height) −0.25', fn: function () { nudge('z', -0.25); } },
          { label: 'Snap to ground under it', fn: function () { setOver(id, { x: r2(p.x), y: r2(p.y), z: null, area: p.area | 0, fixed: false, ground: true }); rp.refresh(); } },
          { label: 'Set area to my current area (' + area() + ')', fn: function () { setOver(id, { x: r2(p.x), y: r2(p.y), z: p.z, area: area() }); rp.refresh(); } },
          { label: 'GPS to it', fn: function () { rp.setNav({ name: p.name || p.label || id, x: p.x, y: p.y }); rp.close(); } },
          { label: 'Teleport to it', fn: function () { rp.close(); try { A().teleport(p.x, (p.z == null ? null : p.z + 1), -p.y); } catch (e) { } } },
          { label: p.hidden ? 'Show marker' : 'Hide marker', fn: function () { setOver(id, { hidden: !p.hidden, x: p.x, y: p.y, z: p.z, area: p.area | 0 }); rp.refresh(); } },
          c ? { label: 'Rename', fn: function () { rp.ask('Rename', 'New name', c.label, function (v) { c.label = v || c.label; store(); regCustom(c); reapply(pointById(id)); rp.refresh(); }); } } : null,
          c ? { label: 'Delete this marker', fn: function () { rp.confirm('Delete', 'Delete ' + c.label + '?', function () { delCustom(id); rp.back(); rp.refresh(); }); } } : null,
          o && !c ? { label: 'Reset to original position', fn: function () { resetOver(id); rp.refresh(); } } : null,
          { label: 'Copy as JSON', fn: function () { var t = JSON.stringify({ id: id, x: r2(p.x), y: r2(p.y), z: p.z == null ? null : r2(p.z), area: p.area | 0 }); toast(copy(t) ? 'Copied ' + t : t, 'ok', 4000); } }
        ] };
    } });
  }

  // ------------------------------------------------------------ hook up once RRRP exists
  (function hook(n) {
    var rp = RP();
    if (!rp || !rp.points) { if (n < 120) setTimeout(function () { hook(n + 1); }, 500); return; }
    rp.addMenu('Markers (move / add / export)', editorMenu, 80);
    applyAll(); // points created before we were ready
    setTimeout(applyAll, 6000); // houses are rebuilt once the native door list is ready
  })(0);
  window.addEventListener('keydown', function (e) {
    if (e.code !== 'F2' || e.repeat || e.shiftKey) return;
    var t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    var rp = RP(); if (!rp || !rp.started()) return;
    e.preventDefault(); editorMenu();
  }, true);
  (function term(n) {
    var TT = window.RRTerminal; if (!TT || !TT.cmd) { if (n < 60) setTimeout(function () { term(n + 1); }, 1000); return; }
    TT.cmd('marker', 'marker [menu|list|near|here <id>|set <id> x y z [area]|ground <id>|reset <id>|add <label>|export|import <json>]', 'Move / add RP markers', function (a) {
      var c = (a[0] || 'menu').toLowerCase(), id = a[1];
      if (c === 'menu') { editorMenu(); return 'Opened'; }
      if (c === 'list' || c === 'near') { var l = RP().points().slice().sort(function (x, y) { return dist(x) - dist(y); }).slice(0, 15); return l.map(function (p) { return p.id + ' · ' + coordTxt(p) + ' · ' + dist(p) + ' m'; }).join('\n'); }
      if (c === 'here' && id) return pointById(id) ? hereFor(id) : 'No marker ' + id;
      if (c === 'set' && id) { var v = a.slice(2).map(Number); if (!pointById(id)) return 'No marker ' + id; setOver(id, { x: v[0], y: v[1], z: isFinite(v[2]) ? v[2] : null, area: isFinite(v[3]) ? v[3] | 0 : 0, fixed: isFinite(v[2]), ground: !isFinite(v[2]) }); return 'Set ' + id; }
      if (c === 'ground' && id) { var p = pointById(id); if (!p) return 'No marker ' + id; setOver(id, { x: p.x, y: p.y, z: null, area: p.area | 0, ground: true, fixed: false }); return 'Snapped ' + id; }
      if (c === 'reset' && id) { resetOver(id); return 'Reset ' + id; }
      if (c === 'add') { var cc = addCustom(a.slice(1).join(' ')); return cc ? 'Added ' + cc.id : 'Start the game first'; }
      if (c === 'export') { var t = exportJson(); copy(t); return t; }
      if (c === 'import') { try { return 'Imported ' + importJson(a.slice(1).join(' ')); } catch (e) { return 'Import failed: ' + e.message; } }
      return 'Usage: marker [menu|list|here <id>|set <id> x y z [area]|ground <id>|reset <id>|add <label>|export|import <json>]';
    });
  })(0);

  window.RRMarkers = { version: '1.0', apply: apply, config: function () { return cfg; }, set: setOver, reset: resetOver, here: hereFor, add: addCustom, remove: delCustom, export: exportJson, import: importJson, menu: editorMenu, edit: editMarker, applyAll: applyAll };
})();
