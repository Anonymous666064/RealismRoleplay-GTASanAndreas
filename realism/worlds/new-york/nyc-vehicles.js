/* Realism Roleplay: New York City region, vehicles (v7.8).
 * Car bodies are built from the body design tables (BODY_SPECS) of slop-newyork's js/cars.js (MIT, Mr.doob):
 * the same lengths, widths, sill / shoulder / belt-line curves, cabin and roof lines and wheel positions for the
 * sedan, taxi, SUV, minivan, pickup and delivery van, and the street-fleet paint palettes and fleet mix from
 * js/traffic.js. The source lofts them with WebGPU-only code (LoftGeometry + TSL materials); here they are lofted
 * again with plain BufferGeometry and vertex colours so they run on the game's WebGL renderer.
 * Also here: dressing a real engine car with a New York body (so it drives with the game's own vehicle physics,
 * camera and enter/exit), the vehicle stands (taxi rank, Citi Bike dock, heliport) and ambient helicopters.
 */
(function () {
  'use strict';
  var N = window.RRNYC; if (!N || N.VEH) return;
  var V = N.VEH = {};
  var CFG = N.cfg, VC = CFG.VEHICLES || {};
  V.SPECS = {"sedan":{"name":"sedan","zFront":2.22,"zRear":-2.28,"wheelRadius":0.35,"wheelZ":1.4,"wheelX":0.8,"halfWidth":[[2.22,0.9],[1.4,0.918],[0,0.926],[-1.4,0.922],[-2.28,0.908]],"sill":[[2.22,0.265],[1.2,0.245],[-1.2,0.245],[-2.28,0.285]],"shoulder":[[2.22,0.68],[1.75,0.76],[1.4,0.772],[0,0.782],[-1.4,0.795],[-2.28,0.77]],"edge":[[2.08,0.81],[1.55,0.865],[0.82,0.948],[0.3,0.97],[-0.4,0.985],[-1.2,1],[-1.58,0.995],[-1.88,0.968],[-2.12,0.94]],"crown":[[2.1,0.04],[0.95,0.035],[0.68,0.004],[-1.66,0.004],[-1.92,0.018],[-2.28,0.014]],"cabin":{"cowl":0.82,"roofFront":-0.02,"roofRear":-1.12,"deck":-1.86,"roofY":[[-0.02,1.41],[-0.55,1.445],[-1.12,1.405]],"rail":[0.62,0.595]}},"suv":{"name":"suv","zFront":2.32,"zRear":-2.35,"wheelRadius":0.38,"wheelZ":1.45,"wheelX":0.845,"halfWidth":[[2.32,0.935],[1.45,0.964],[0,0.97],[-1.45,0.966],[-2.35,0.945]],"sill":[[2.32,0.38],[1.2,0.335],[-1.2,0.335],[-2.35,0.415]],"shoulder":[[2.32,0.81],[1.75,0.885],[1.45,0.9],[0,0.925],[-1.45,0.955],[-2.35,0.94]],"edge":[[2.16,0.985],[1.65,1.068],[1.1,1.098],[0.82,1.105],[0,1.125],[-0.95,1.15],[-1.55,1.185],[-1.9,1.2],[-2.2,1.195],[-2.35,1.17]],"crown":[[2.16,0.048],[0.95,0.042],[0.68,0.004],[-2.35,0.004]],"cabin":{"cowl":0.82,"roofFront":-0.22,"roofRear":-1.7,"deck":-2.2,"roofY":[[-0.22,1.71],[-0.85,1.735],[-1.7,1.67]],"rail":[0.665,0.635]}},"taxi":{"name":"taxi","zFront":2.22,"zRear":-2.28,"wheelRadius":0.35,"wheelZ":1.4,"wheelX":0.8,"halfWidth":[[2.22,0.905],[1.4,0.92],[0,0.926],[-1.4,0.924],[-2.28,0.918]],"sill":[[2.22,0.275],[1.2,0.25],[-1.2,0.25],[-2.28,0.3]],"shoulder":[[2.22,0.66],[1.75,0.74],[1.4,0.755],[0,0.77],[-1.4,0.78],[-2.28,0.74]],"edge":[[2.08,0.835],[1.55,0.885],[0.82,0.945],[0.3,0.968],[-0.4,0.982],[-1.2,0.998],[-1.6,1],[-1.88,0.99],[-2.12,0.975]],"crown":[[2.1,0.03],[0.95,0.028],[0.72,0.004],[-1.46,0.004],[-1.6,0.012],[-2.28,0.01]],"cabin":{"cowl":0.86,"roofFront":0.04,"roofRear":-1.06,"deck":-1.66,"roofY":[[0.04,1.415],[-0.5,1.445],[-1.06,1.41]],"rail":[0.62,0.6]}},"pickup":{"name":"pickup","zFront":2.74,"zRear":-2.94,"wheelRadius":0.435,"wheelZ":1.92,"wheelX":0.91,"halfWidth":[[2.74,0.99],[1.92,1.02],[0,1.025],[-1.92,1.02],[-2.94,1]],"sill":[[2.74,0.51],[1.4,0.48],[-1.4,0.48],[-2.94,0.52]],"shoulder":[[2.74,1.12],[2.15,1.18],[1.92,1.19],[0,1.195],[-1.92,1.195],[-2.94,1.18]],"edge":[[2.62,1.25],[2.15,1.29],[1.4,1.305],[1.14,1.31],[0.1,1.31],[-0.96,1.315],[-1.92,1.315],[-2.82,1.305]],"crown":[[2.62,0.042],[1.35,0.038],[1.02,0.005],[-2.94,0.004]],"cabin":{"cowl":1.14,"roofFront":0.34,"roofRear":-0.68,"deck":-0.96,"roofY":[[0.34,1.965],[-0.16,1.99],[-0.68,1.975]],"rail":[0.75,0.74]}},"van":{"name":"van","zFront":2.8,"zRear":-3.08,"wheelRadius":0.38,"wheelZ":1.8,"wheelX":0.86,"halfWidth":[[2.8,0.95],[1.8,0.99],[0.8,1],[-3.08,1]],"sill":[[2.8,0.36],[2.1,0.42],[1.2,0.45],[-3.08,0.48]],"shoulder":[[2.8,0.66],[2.2,0.82],[1.6,0.9],[-3.08,0.92]],"edge":[[2.64,0.97],[2.2,1.08],[1.75,1.18],[1,1.21],[0.4,1.22],[-3.08,1.22]],"crown":[[2.64,0.03],[1.9,0.025],[1.6,0.004],[-3.08,0]],"cabin":{"cowl":1.75,"roofFront":1.22,"roofRear":0.48,"deck":0.42,"roofY":[[1.22,2.02],[0.48,2.02]],"rail":[0.92,0.94]},"cargo":{"rise":[[1.22,0],[1.08,0.12],[0.9,0.29],[0.7,0.44],[0.5,0.54],[0.28,0.6],[0.05,0.62],[-2.94,0.62],[-3.08,0.585]],"roofEdge":0.15,"roofRound":4,"bumper":[0.42,0.62,0.08]}},"minivan":{"name":"minivan","zFront":2.5,"zRear":-2.67,"wheelRadius":0.37,"wheelZ":1.515,"wheelX":0.845,"halfWidth":[[2.5,0.93],[1.515,0.975],[0,0.985],[-1.515,0.98],[-2.67,0.955]],"sill":[[2.5,0.33],[1.2,0.31],[-1.2,0.31],[-2.67,0.38]],"shoulder":[[2.5,0.72],[1.5,0.8],[0,0.82],[-1.5,0.84],[-2.67,0.84]],"edge":[[2.36,0.88],[1.9,0.95],[1.55,1],[0.8,1.04],[-0.5,1.07],[-1.6,1.11],[-2.3,1.13],[-2.6,1.11]],"crown":[[2.36,0.035],[1.6,0.03],[1.4,0.004],[-2.67,0.004]],"cabin":{"cowl":1.55,"roofFront":0.42,"roofRear":-2.2,"deck":-2.55,"roofY":[[0.42,1.72],[-0.6,1.765],[-1.6,1.755],[-2.2,1.715]],"rail":[0.76,0.72]}}};
  V.PALETTES = {"sedan":["#12151a","#161a20","#f2f4f7","#e6eaef","#c8d0d8","#9aa2ac","#52575e","#363b42","#1c2026","#1d3b6c","#285086","#741d22"],"suv":["#101318","#171b22","#f0f3f7","#e4e8ed","#3a434d","#5c636b","#bec6cf","#181c22","#20385c","#28382e","#682024","#787670"],"minivan":["#111419","#f0f2f5","#aab2bb","#4a5058","#1a1d22","#26354f","#e9ecef","#5a1f24"],"pickup":["#14171b","#f2f3f5","#9da4ab","#3d434a","#1e2f4f","#8f1a1d","#f2f3f5","#2c3a30"],"van":["#f4f5f6","#eef0f2","#b9c0c7","#f4f5f6","#8e959c","#f0f1f2","#15181c","#f4f5f6","#1f3354","#f4f5f6","#9b1c1f"]};
  V.TAXI = '#ffbe14'; V.BORO = '#5cae3e'; V.POLICE = '#f6f9fc';
  // traffic.js CAR_KINDS: half-length for spacing, half-width, axle
  V.KINDS = { taxi: { half: 2.25, hw: 0.86 }, sedan: { half: 2.25, hw: 0.86 }, suv: { half: 2.3, hw: 0.92 }, minivan: { half: 2.6, hw: 0.92 }, pickup: { half: 2.86, hw: 0.96 }, van: { half: 2.96, hw: 0.95 } };
  // traffic.js FLEET_MIX: of every 20 cars, 4 yellow cabs, 5 sedans, 6 SUVs, 2 vans, 2 minivans, 1 pickup
  V.MIX = ['taxi', 'sedan', 'van', 'sedan', 'suv', 'taxi', 'suv', 'minivan', 'suv', 'pickup', 'taxi', 'sedan', 'suv', 'van', 'suv', 'taxi', 'minivan', 'sedan', 'suv', 'sedan'];
  // San Andreas base model each New York body is fitted on when you take one: its physics, sound, damage, enter/exit
  V.BASE = VC.BASE_MODELS || { taxi: 420, sedan: 426, suv: 400, minivan: 418, pickup: 422, van: 482 };

  function interp(c, z) {
    if (!c || !c.length) return 0; if (z >= c[0][0]) return c[0][1]; var L = c[c.length - 1]; if (z <= L[0]) return L[1];
    for (var i = 0; i + 1 < c.length; i++) { var a = c[i], b = c[i + 1]; if (z <= a[0] && z >= b[0]) { var t = (a[0] - z) / ((a[0] - b[0]) || 1); return a[1] + (b[1] - a[1]) * t; } }
    return L[1];
  }
  function hexRGB(h) { var n = parseInt(String(h).replace('#', ''), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; }
  V.hexRGB = hexRGB;
  // rounding of a quantity into the nose / tail tips (superellipse, as the source's nose / tail tables)
  function tipF(d, len, exp) { if (d >= len) return 1; var t = 1 - Math.max(0, d) / len; return Math.pow(Math.max(0, 1 - Math.pow(t, exp)), 1 / exp); }
  function section(sp, z) {
    var hw = interp(sp.halfWidth, z), sill = interp(sp.sill, z), sh = interp(sp.shoulder, z), ed = interp(sp.edge, z), cr = interp(sp.crown, z) || 0;
    var df = sp.zFront - z, dr = z - sp.zRear, k = Math.min(tipF(df, 0.34, 2.8), tipF(dr, 0.3, 2.8));
    var tip = 0.72; hw *= tip + (1 - tip) * k;
    var ke = Math.min(tipF(df, 0.16, 2.4), tipF(dr, 0.12, 2.6)); ed = sh + (ed - sh) * (0.55 + 0.45 * ke); cr *= ke;
    return { hw: hw, sill: sill, sh: Math.min(sh, ed - 0.02), ed: ed, cr: cr };
  }
  var GLASS = [0.07, 0.09, 0.11], TYRE = [0.05, 0.05, 0.055], HUB = [0.55, 0.56, 0.58], TRIM = [0.12, 0.12, 0.13], WHITE = [1, 1, 1];
  function quad(gb, A, B, C, D, col) { var s = gb.v(A[0], A[1], A[2], col[0], col[1], col[2]); gb.v(B[0], B[1], B[2], col[0], col[1], col[2]); gb.v(C[0], C[1], C[2], col[0], col[1], col[2]); gb.v(D[0], D[1], D[2], col[0], col[1], col[2]); gb.tri(s, s + 1, s + 2); gb.tri(s, s + 2, s + 3); }
  function boxG(gb, cx, cy, cz, hx, hy, hz, col) {
    var P = function (x, y, z) { return [cx + x * hx, cy + y * hy, cz + z * hz]; };
    quad(gb, P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1), col); quad(gb, P(1, -1, -1), P(-1, -1, -1), P(-1, 1, -1), P(1, 1, -1), col);
    quad(gb, P(1, -1, 1), P(1, -1, -1), P(1, 1, -1), P(1, 1, 1), col); quad(gb, P(-1, -1, -1), P(-1, -1, 1), P(-1, 1, 1), P(-1, 1, -1), col);
    quad(gb, P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1), P(-1, 1, -1), col); quad(gb, P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1), P(-1, -1, 1), col);
  }
  V.boxG = boxG; V.quad = quad;
  function wheel(gb, x, z, r, w) {
    var n = 10, sx = x > 0 ? 1 : -1, i, a0, a1;
    for (i = 0; i < n; i++) {
      a0 = i / n * Math.PI * 2; a1 = (i + 1) / n * Math.PI * 2;
      var y0 = r + Math.sin(a0) * r, z0 = z + Math.cos(a0) * r, y1 = r + Math.sin(a1) * r, z1 = z + Math.cos(a1) * r;
      quad(gb, [x - w / 2, y0, z0], [x + w / 2, y0, z0], [x + w / 2, y1, z1], [x - w / 2, y1, z1], TYRE);
      var xo = x + sx * w / 2, c = gb.v(xo, r, z, HUB[0], HUB[1], HUB[2]), p0 = gb.v(xo, y0, z0, TYRE[0], TYRE[1], TYRE[2]), p1 = gb.v(xo, y1, z1, TYRE[0], TYRE[1], TYRE[2]);
      if (sx > 0) gb.tri(c, p0, p1); else gb.tri(c, p1, p0);
    }
  }
  // body + cabin + wheels in one geometry (white body, tinted per car), lamps in another; +z is the front
  V.build = function (kind) {
    var sp = V.SPECS[kind === 'taxi' ? 'taxi' : kind] || V.SPECS.sedan, gb = new N.GB(), lg = new N.GB(), n = 16, i, j;
    var Z = []; for (i = 0; i <= n; i++) Z.push(sp.zRear + (sp.zFront - sp.zRear) * (0.5 - 0.5 * Math.cos(Math.PI * i / n)));
    var rings = Z.map(function (z) {
      var s = section(sp, z), t = 0.07;
      return [[s.hw - t, s.sill], [s.hw, s.sh], [s.hw - 0.045, s.ed], [s.hw * 0.55, s.ed + s.cr * 0.8], [0, s.ed + s.cr], [-s.hw * 0.55, s.ed + s.cr * 0.8], [-s.hw + 0.045, s.ed], [-s.hw, s.sh], [-s.hw + t, s.sill]].map(function (p) { return [p[0], p[1], z]; });
    });
    for (i = 0; i < n; i++) for (j = 0; j < 9; j++) { var a = rings[i][j], b = rings[i][(j + 1) % 9], c = rings[i + 1][(j + 1) % 9], d = rings[i + 1][j]; quad(gb, a, d, c, b, j === 8 ? TRIM : WHITE); }
    [0, n].forEach(function (k) { var r = rings[k], cx = 0, cy = 0; r.forEach(function (p) { cy += p[1] / 9; }); var c0 = gb.v(cx, cy, r[0][2], 1, 1, 1); var idx = r.map(function (p) { return gb.v(p[0], p[1], p[2], 1, 1, 1); }); for (var q = 0; q < 9; q++) { if (k) gb.tri(c0, idx[q], idx[(q + 1) % 9]); else gb.tri(c0, idx[(q + 1) % 9], idx[q]); } });
    // glasshouse: cowl -> roof -> deck (vans: roof runs to the back as the cargo box)
    var cb = sp.cabin, cargo = !!sp.cargo, zs = cargo ? [cb.cowl, cb.roofFront, cb.roofRear, sp.zRear + 0.12, sp.zRear + 0.02] : [cb.cowl, cb.roofFront, (cb.roofFront + cb.roofRear) / 2, cb.roofRear, cb.deck];
    var roofTop = function (z) { if (z > cb.roofFront || (!cargo && z < cb.roofRear)) return null; return interp(cb.roofY, Math.max(Math.min(z, cb.roofFront), cb.roofRear)); };
    var cs = zs.map(function (z, k) {
      var s = section(sp, z), belt = s.ed + s.cr * 0.5, top = (k === 0 || (!cargo && k === zs.length - 1)) ? belt + 0.01 : (roofTop(z) != null ? roofTop(z) : interp(cb.roofY, cb.roofRear)), rf = (cb.roofFront - z) / ((cb.roofFront - cb.roofRear) || 1);
      if (cargo && k === zs.length - 1) top = belt + 0.01;
      var tw = (cb.rail[0] + (cb.rail[1] - cb.rail[0]) * Math.max(0, Math.min(1, rf))), bw = s.hw - 0.06;
      if (k === 0 || (!cargo && k === zs.length - 1)) tw = bw * 0.9;
      return { z: z, belt: belt, top: top, bw: bw, tw: Math.min(tw, bw) };
    });
    for (i = 0; i + 1 < cs.length; i++) {
      var A = cs[i], B = cs[i + 1], glassSide = !(cargo && B.z < cb.roofRear - 0.01), front = i === 0, back = !cargo && i === cs.length - 2;
      var sideCol = glassSide ? GLASS : WHITE, roofCol = (front || back) ? GLASS : WHITE;
      quad(gb, [A.bw, A.belt, A.z], [B.bw, B.belt, B.z], [B.tw, B.top, B.z], [A.tw, A.top, A.z], sideCol);
      quad(gb, [-B.bw, B.belt, B.z], [-A.bw, A.belt, A.z], [-A.tw, A.top, A.z], [-B.tw, B.top, B.z], sideCol);
      quad(gb, [-A.tw, A.top, A.z], [A.tw, A.top, A.z], [B.tw, B.top, B.z], [-B.tw, B.top, B.z], roofCol);
    }
    if (cargo) { var Lc = cs[cs.length - 1], Pc = cs[cs.length - 2]; quad(gb, [Pc.bw, Lc.belt, Lc.z], [-Pc.bw, Lc.belt, Lc.z], [-Pc.tw, Pc.top, Pc.z], [Pc.tw, Pc.top, Pc.z], WHITE); }
    // wheels (traffic.js: one wheel model, scaled to the kind's wheel radius)
    var wr = sp.wheelRadius || 0.35, wx = sp.wheelX || 0.8, wz = sp.wheelZ || 1.4;
    [[wx, wz], [-wx, wz], [wx, -wz * (cargo ? 0.9 : 1)], [-wx, -wz * (cargo ? 0.9 : 1)]].forEach(function (w) { wheel(gb, w[0] + (w[0] > 0 ? 0.03 : -0.03), w[1], wr, 0.22); });
    // taxi roof sign (cars.js TOPPER: 1.06 long, 0.33 high)
    if (kind === 'taxi') { var tz = (cb.roofFront + cb.roofRear) / 2, ty = interp(cb.roofY, tz); boxG(gb, 0, ty + 0.05 + 0.165, tz, 0.08, 0.165, 0.53, WHITE); }
    // lamps (separate, they stay bright at night)
    var f = section(sp, sp.zFront - 0.05), r = section(sp, sp.zRear + 0.05), hl = [1, 0.96, 0.82], tl = [0.85, 0.06, 0.05];
    [1, -1].forEach(function (sx) {
      boxG(lg, sx * f.hw * 0.68, f.sh + 0.03, sp.zFront - 0.05, f.hw * 0.2, 0.045, 0.06, hl);
      boxG(lg, sx * r.hw * 0.72, r.sh + 0.07, sp.zRear + 0.05, r.hw * 0.18, 0.05, 0.06, tl);
    });
    return { body: gb.geometry(), lamps: lg.geometry(), len: sp.zFront - sp.zRear, spec: sp };
  };
  V.geo = {};
  V.get = function (kind) { return V.geo[kind] || (V.geo[kind] = V.build(kind)); };
  V.lampMat = function () { var T = N.T(); return V._lm || (V._lm = new T.MeshBasicMaterial({ vertexColors: true, fog: true })); };
  V.pickPaint = function (kind, n) {
    if (kind === 'taxi') return (n % 25) === 3 ? V.BORO : V.TAXI;
    var p = V.PALETTES[kind] || V.PALETTES.sedan; return p[n % p.length];
  };

  // ---------------- dress a real engine car with a New York body ----------------
  // The game's own vehicle keeps its physics, camera, damage, fuel and enter/exit; only the look changes.
  V.dress = function (car, kind, paint) {
    var T = N.T(), root = car && (car.car && car.car.root || car.root); if (!T || !root) return false;
    try {
      var g = V.get(kind), old = [], box = new T.Box3();
      root.children.forEach(function (c) { if (!c.userData.__rrNyc && !c.userData.__rrGlb) old.push(c); });
      root.updateMatrixWorld(true); old.forEach(function (c) { box.expandByObject(c); });
      var size = new T.Vector3(); box.getSize(size); var along = Math.max(size.x, size.z) || g.len;
      var s = Math.max(0.8, Math.min(1.3, along / g.len));
      var grp = new T.Group(); grp.userData.__rrNyc = kind;
      var col = hexRGB(paint || V.pickPaint(kind, 0)), mat = new T.MeshBasicMaterial({ vertexColors: true, fog: true }); mat.color.setRGB(col[0], col[1], col[2]);
      grp.add(new T.Mesh(g.body, mat)); grp.add(new T.Mesh(g.lamps, V.lampMat()));
      grp.scale.setScalar(s);
      var yaw = (VC.DRESS_YAW_DEG == null ? 180 : VC.DRESS_YAW_DEG) * Math.PI / 180; if (size.x > size.z * 1.2) yaw += Math.PI / 2;
      grp.rotation.set(0, yaw, 0);
      var wp = new T.Vector3(); root.getWorldPosition(wp); grp.position.set(0, (isFinite(box.min.y) ? box.min.y - wp.y : -0.6) + (VC.DRESS_LIFT || 0), 0);
      root.children.filter(function (c) { return c.userData.__rrNyc; }).forEach(function (c) { root.remove(c); });
      old.forEach(function (c) { c.visible = false; }); root.add(grp);
      (V.dressed = V.dressed || []).push({ car: car, kind: kind });
      return true;
    } catch (e) { N.say('dress: ' + e.message); return false; }
  };
  function fleetList() { var out = []; try { var f = N.RR().fleet; ['cars', 'bikes', 'boats', 'planes', 'helis'].forEach(function (k) { (f && f[k] || []).forEach(function (c) { if (out.indexOf(c) < 0) out.push(c); }); }); } catch (e) {} return out; }
  V.carBody = function (c) { var b = c && ((c.car && c.car.body) || c.body || (c.car && c.car.car && c.car.car.body)); return b && b.translation ? b : null; };
  // spawn a San Andreas base model through the game's own spawner, then move it to (source x, z), facing yawS
  V.spawnEngine = function (model, sx, sz, yawS, cb) {
    var g = window.__game; if (!g || !g.spawnVehicle) { cb && cb(null, 'vehicle spawning is not available'); return false; }
    var before = fleetList(), ok = false; try { ok = g.spawnVehicle(model); } catch (e) { N.say('spawn: ' + e.message); }
    if (!ok) { cb && cb(null, 'the game could not spawn it'); return false; }
    setTimeout(function () {
      var now = fleetList(), car = null; now.forEach(function (c) { if (before.indexOf(c) < 0) car = c; });
      if (!car) { cb && cb(null, 'could not find the new vehicle'); return; }
      try {
        var b = V.carBody(car), e = N.s2e(sx, sz), ye = yawS - N.X.theta, fx = Math.sin(ye), fz = Math.cos(ye);
        var th = (VC.ENGINE_CAR_FORWARD || '-z') === '-z' ? Math.atan2(-fx, -fz) : Math.atan2(fx, fz);
        if (b) { b.setTranslation({ x: e.x, y: N.X.ground + 1.0, z: e.z }, true); b.setRotation({ x: 0, y: Math.sin(th / 2), z: 0, w: Math.cos(th / 2) }, true); if (b.setLinvel) b.setLinvel({ x: 0, y: 0, z: 0 }, true); if (b.setAngvel) b.setAngvel({ x: 0, y: 0, z: 0 }, true); }
      } catch (x) { N.say('place: ' + x.message); }
      cb && cb(car);
    }, 900);
    return true;
  };

  // ---------------- vehicle stands: fixed, from this file only (players cannot add their own) ----------------
  // Each stand spawns its one vehicle when you walk up to it, and again once that one is gone or driven far away.
  V.STANDS = VC.STANDS || [
    { name: 'Grand Central taxi rank', near: 'Grand Central Terminal', off: [-60, 0], kind: 'taxi', model: 420 },
    { name: 'Times Square taxi rank', plaza: 'Times Square', off: [-14, 0], kind: 'taxi', model: 420 },
    { name: 'Bryant Park Citi Bike dock', near: 'Stephen A. Schwarzman Building', off: [-45, 30], bike: true, model: 509 },
    { name: 'Central Park Citi Bike dock', central: true, off: [0, 0], bike: true, model: 509 },
    { name: 'Downtown Manhattan Heliport', heliport: true, model: 487 }
  ];
  V.standPos = function (st) {
    var G = N.geo, L = G.landmarks || {}, p = null;
    if (st.near && L[st.near]) p = { x: L[st.near].x, z: L[st.near].z };
    if (st.plaza) (G.plazas || []).forEach(function (q) { if (q.name === st.plaza) p = { x: (q.a[0] + q.b[0]) / 2, z: (q.a[1] + q.b[1]) / 2 }; });
    if (st.central && G.centralPark && G.centralPark.bounds) { var b = G.centralPark.bounds; p = { x: (b.minX + b.maxX) / 2, z: b.maxZ + 20 }; }
    if (st.heliport) (G.piers || []).forEach(function (pi) { if (/heliport/i.test(pi.name || '')) p = { x: pi.cx, z: pi.cz }; });
    if (!p) return null; if (st.off) { p.x += st.off[0]; p.z += st.off[1]; }
    // snap to the nearest street centre so the vehicle stands on a road
    var nav = N.geo.nav, bi = -1, bd = 1e18; if (nav && !st.heliport) { for (var k = 0; k < nav.nodes.length; k += 2) { var d = (nav.nodes[k] - p.x) * (nav.nodes[k] - p.x) + (nav.nodes[k + 1] - p.z) * (nav.nodes[k + 1] - p.z); if (d < bd) { bd = d; bi = k; } } if (bi >= 0 && bd < 200 * 200) p = { x: nav.nodes[bi] + 3, z: nav.nodes[bi + 1] }; }
    return p;
  };
  var standState = {};
  V.standsTick = function (pos) {
    if (VC.STANDS_ENABLED === false || N.online()) return;
    var sp = N.e2s(pos.x, pos.z);
    V.STANDS.forEach(function (st, i) {
      var S = standState[i] = standState[i] || {}; if (S.busy) return; if (S.p === undefined) S.p = V.standPos(st); if (!S.p) return;
      var d = Math.hypot(S.p.x - sp.x, S.p.z - sp.z); if (d > 70 || pos.car) return;
      if (S.car) { var b = V.carBody(S.car), alive = fleetList().indexOf(S.car) >= 0; if (alive && b) { var t = b.translation(), q = N.e2s(t.x, t.z); if (Math.hypot(q.x - S.p.x, q.z - S.p.z) < 150) return; } else if (alive) return; }
      S.busy = true;
      V.spawnEngine(st.model, S.p.x, S.p.z, 0, function (car, why) {
        S.busy = false; if (!car) { S.p = null; N.say(st.name + ': ' + why); return; }
        S.car = car; if (st.kind) V.dress(car, st.kind, V.TAXI);
        N.chat(st.name + ': ' + (st.bike ? 'a bike is ready.' : st.heliport ? 'a helicopter is on the pad.' : 'a yellow cab is waiting.'));
      });
    });
  };

  // ---------------- ambient helicopters (circle Midtown and the Hudson) ----------------
  V.heliGeo = function () {
    if (V._hg) return V._hg; var gb = new N.GB(), rb = new N.GB(), B = [0.12, 0.2, 0.42], W2 = [0.9, 0.9, 0.92];
    boxG(gb, 0, 1.3, 0.3, 0.75, 0.75, 1.6, B); boxG(gb, 0, 1.55, 1.75, 0.62, 0.45, 0.25, GLASS); boxG(gb, 0, 1.6, -2.8, 0.15, 0.18, 2.0, B); boxG(gb, 0.12, 2.0, -4.6, 0.04, 0.45, 0.2, W2);
    boxG(gb, 0.6, 0.3, 0.2, 0.05, 0.05, 1.4, TRIM); boxG(gb, -0.6, 0.3, 0.2, 0.05, 0.05, 1.4, TRIM); boxG(gb, 0, 2.15, 0.2, 0.08, 0.12, 0.08, TRIM);
    boxG(rb, 0, 0, 0, 5.2, 0.02, 0.12, TRIM); boxG(rb, 0, 0, 0, 0.12, 0.02, 5.2, TRIM);
    V._hg = { body: gb.geometry(), rotor: rb.geometry() }; return V._hg;
  };
  var helis = [];
  V.helisTick = function (dt, on) {
    var T = N.T(), n = on ? (VC.AMBIENT_HELICOPTERS == null ? 2 : VC.AMBIENT_HELICOPTERS) : 0;
    while (helis.length < n) {
      var g = V.heliGeo(), grp = new T.Group(), body = new T.Mesh(g.body, N.mats.plain), rot = new T.Mesh(g.rotor, N.mats.plain); rot.position.set(0, 2.3, 0.2); grp.add(body); grp.add(rot);
      var k = helis.length; helis.push({ g: grp, rot: rot, t: k * 40, cx: k ? -1500 : -300, cz: k ? -600 : 200, r: k ? 900 : 600, h: k ? 160 : 230, sp: k ? 0.011 : 0.014 }); N.root.add(grp);
    }
    while (helis.length > n) { var h0 = helis.pop(); if (h0.g.parent) h0.g.parent.remove(h0.g); }
    helis.forEach(function (h) {
      h.t += dt; var a = h.t * h.sp * 2; h.g.position.set(h.cx + Math.cos(a) * h.r, N.X.ground + h.h + Math.sin(a * 3) * 6, h.cz + Math.sin(a) * h.r * 1.6);
      h.g.rotation.set(0.06, Math.atan2(-Math.sin(a) * h.r, Math.cos(a) * h.r * 1.6), 0.12); h.rot.rotation.set(0, h.t * 25, 0);
    });
  };
})();
