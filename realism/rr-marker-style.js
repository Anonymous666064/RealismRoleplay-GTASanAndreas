// rr-marker-style.js (v34): one look for every world marker.
// The user's reference is FiveM DrawMarker(25, ...): a thin flat circle on the ground, 2.0 wide, RGBA alpha 180.
// rr-roleplay.js draws the ring; this file decides its colour, width and size by what the marker is for:
//   yellow = enter / exit an interior, blue = property & management, red = outside interaction (pickups, fuel, shops, jobs).
// Terminal:  marker style            show settings
//            marker style colors yellow=#ffdc00 blue=#2f80ff red=#ff3030
//            marker style alpha 0.71 | width 0.14 | fill 0.1 | size 1 | mode role|original | reset
(function () {
  'use strict';
  var KEY = 'rr_marker_style_v1';
  var DEF = { mode: 'role', alpha: 180 / 255, width: 0.14, fill: 0.1, size: 1,
    colors: { yellow: '#ffdc00', blue: '#2f80ff', red: '#ff3030' } };
  function load() {
    var c = JSON.parse(JSON.stringify(DEF));
    try { var s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s && typeof s === 'object') { for (var k in s) if (k !== 'colors') c[k] = s[k]; if (s.colors) for (var j in s.colors) c.colors[j] = s.colors[j]; } } catch (e) { }
    c.alpha = clamp(+c.alpha, 0.1, 1, DEF.alpha); c.width = clamp(+c.width, 0.03, 0.5, DEF.width);
    c.fill = clamp(+c.fill, 0, 0.6, DEF.fill); c.size = clamp(+c.size, 0.4, 3, DEF.size);
    return c;
  }
  function clamp(v, a, b, d) { return isFinite(v) ? Math.max(a, Math.min(b, v)) : d; }
  var C = load();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(C)); } catch (e) { } }

  var BLUE_GROUPS = { 'Houses': 1, 'Home menu': 1, 'Property': 1, 'Owner': 1, 'For sale': 1 };
  var YELLOW_GROUPS = { 'Entrances': 1 };
  // Returns 'yellow' | 'blue' | 'red' | null (null = keep the marker's own colour).
  function roleFor(p) {
    if (!p) return 'red';
    var k = String(p.kind || '').toLowerCase(), id = String(p.id || ''), g = String(p.group || ''), lab = String(p.label || '');
    if (p.custom || g === 'My markers' || /^my_/.test(id)) return null;
    if (/^(door|entrance|exit|enter|interior)$/.test(k)) return 'yellow';
    if (/^(property|manage|management|owner|home)$/.test(k)) return 'blue';
    if (k) return 'red';
    if (BLUE_GROUPS[g] || /^(house_|housein_|office_|bizsale_|sale_|prop)/.test(id)) return 'blue';
    if (YELLOW_GROUPS[g] || /^(gasexit_|gasin_|gas_[0-9]|door_|exit_|enter_)/.test(id) || /^(enter|exit|leave)\b/i.test(lab)) return 'yellow';
    if (g === 'SA places') return p.area ? 'yellow' : 'red';
    if (g === 'Gas stations' && /store|enter|exit/i.test(lab + ' ' + id)) return 'yellow';
    return 'red';
  }
  // Called by RRRP.point() for every marker, after per-id overrides.
  function style(p) {
    if (!p) return p;
    if (p.ocolor == null) p.ocolor = p.color;
    var r = C.mode === 'original' ? null : roleFor(p);
    p.role = r || 'custom';
    p.color = r ? C.colors[r] : (p.ocolor || p.color);
    return p;
  }
  // Ring radius in metres. Reference marker: scale 2.0 => radius 1 at the default marker size (0.5).
  function radius(p, ms) {
    var base = Math.max(0.6, Math.min(2.5, ((p && p.r) || 1.6) / 1.6));
    return base * ((ms || 0.5) / 0.5) * C.size;
  }
  function cfg() { return C; }
  function restyleAll() {
    try { var rp = window.RRRP; if (!rp || !rp.points) return 0; var l = rp.points(); l.forEach(function (p) { style(p); rp.refreshPoint && rp.refreshPoint(p); }); return l.length; } catch (e) { return 0; }
  }
  function set(k, v) {
    if (k === 'colors' && v && typeof v === 'object') { for (var j in v) if (C.colors[j] != null) C.colors[j] = String(v[j]); }
    else if (k === 'mode') C.mode = v === 'original' ? 'original' : 'role';
    else if (k in DEF) C[k] = +v;
    save(); C = load(); restyleAll(); return C;
  }
  function reset() { try { localStorage.removeItem(KEY); } catch (e) { } C = load(); restyleAll(); return C; }

  window.RRMarkerStyle = { version: '1.0', cfg: cfg, style: style, roleFor: roleFor, radius: radius, set: set, reset: reset, restyleAll: restyleAll, defaults: DEF };

  function term(args, out) {
    out = function (s) { if (window.RRTerminal && window.RRTerminal.print) window.RRTerminal.print(s); else console.log(s); return s; };
    var a = (args || []).filter(function (x) { return x !== 'style'; });
    var sub = (a[0] || '').toLowerCase();
    if (!sub) { out('marker style: mode ' + C.mode + ', alpha ' + C.alpha.toFixed(2) + ', width ' + C.width + ', fill ' + C.fill + ', size ' + C.size + ', yellow ' + C.colors.yellow + ' blue ' + C.colors.blue + ' red ' + C.colors.red); return; }
    if (sub === 'reset') { reset(); out('marker style reset'); return; }
    if (sub === 'colors' || sub === 'color') {
      var o = {}; a.slice(1).forEach(function (kv) { var m = /^(yellow|blue|red)=(#?[0-9a-f]{3,8})$/i.exec(kv); if (m) o[m[1].toLowerCase()] = m[2][0] === '#' ? m[2] : '#' + m[2]; });
      set('colors', o); out('marker colours: yellow ' + C.colors.yellow + ', blue ' + C.colors.blue + ', red ' + C.colors.red); return;
    }
    if (/^(alpha|width|fill|size|mode)$/.test(sub)) { set(sub, a[1]); out('marker ' + sub + ' = ' + C[sub]); return; }
    out('usage: marker style [colors yellow=#.. blue=#.. red=#.. | alpha n | width n | fill n | size n | mode role|original | reset]');
  }
  var TERM = [['markerstyle', 'mstyle'], 'markerstyle [colors|alpha|width|fill|size|mode|reset]', 'v34 ground-ring marker look and colours', function (args) { term(args); }];
  if (window.RRTerminal && window.RRTerminal.cmd) { try { window.RRTerminal.cmd.apply(null, TERM); } catch (e) { } }
  else (window.__RR_TERM_QUEUE = window.__RR_TERM_QUEUE || []).push(TERM);

  // Restyle anything that was created before this file loaded.
  setTimeout(restyleAll, 0);
})();
