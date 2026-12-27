/* Realism Roleplay: the United States map (v8.3).
 * San Andreas stays where it is and stands in for California; New York is placed where it is in real
 * life (nyc-config.js, US). Between them: blank, flat land in the shape of the lower 48 states, built in
 * three.js with Rapier collision, and ocean (with a sea floor) around the coasts. San Andreas and New York
 * keep their own ground: the blank land has a hole for each. A bridge leads from Las Venturas' east shore
 * onto the blank land. Later states get their own hole the same way.
 * Coastline: Natural Earth (public domain), simplified.
 */
(function () {
  'use strict';
  var N = window.RRNYC; if (!N || N.US) return;
  var CFG = N.cfg, UC = CFG.US || {};
  var U = N.US = { built: false, enabled: UC.ENABLED !== false };
  if (!U.enabled) return;
  // New Jersey's shore on the Hudson (source frame x, every 500 m south from the cut), from slop-newyork's map
  var NJ_SHORE = { z0: -7090, step: 500, x: [-3226,-3192,-3251,-3152,-3228,-3194,-3380,-3214,-3245,-3182,-3192,-3355,-3480,-3255,-3376,-3255,-3142,-3583,-2866,-2692,-2652,-2365,-2505,-2389,-2076,-1900,-1761,-1575,-1555,-1917,-2046,-2097,-2292,-3149,-3124,-3810,-2767,-2905,-1614] };
  var LL = [-74.710,45.000,-74.010,45.000,-73.600,45.010,-73.180,45.010,-72.770,45.010,-72.350,45.010,-71.930,45.010,-71.520,45.010,-71.200,45.260,-70.840,45.310,-70.600,45.640,-70.330,45.870,-70.250,46.250,-70.040,46.570,-69.720,46.990,-69.470,47.240,-69.150,47.440,-68.890,47.200,-68.480,47.290,-68.100,47.270,-67.800,46.940,-67.800,46.500,-67.790,46.040,-67.760,45.690,-67.410,45.570,-67.400,45.210,-67.080,44.990,-67.360,44.700,-67.730,44.570,-68.060,44.380,-68.420,44.470,-68.810,44.340,-69.070,44.100,-69.430,43.960,-69.800,43.910,-70.180,43.770,-70.520,43.350,-70.730,43.070,-70.780,42.720,-71.050,42.330,-70.620,42.040,-70.300,41.730,-70.110,42.030,-69.930,41.710,-70.400,41.630,-70.970,41.550,-71.310,41.720,-71.520,41.380,-71.930,41.340,-72.370,41.310,-72.850,41.270,-73.580,41.020,-73.910,40.820,-73.880,41.170,-74.030,40.760,-74.240,40.460,-74.000,40.170,-74.080,39.790,-74.330,39.540,-74.600,39.290,-74.920,38.940,-75.230,39.280,-75.520,39.490,-75.350,39.830,-75.570,39.550,-75.390,39.090,-75.090,38.780,-75.040,38.430,-75.290,38.130,-75.600,37.630,-75.850,37.300,-75.790,37.760,-75.860,38.140,-76.210,38.360,-76.170,38.710,-76.140,39.080,-75.880,39.380,-76.250,39.440,-76.570,39.270,-76.520,38.900,-76.500,38.530,-76.370,38.200,-76.770,38.260,-77.080,38.440,-77.030,38.890,-77.260,38.600,-76.910,38.200,-76.550,38.090,-76.260,37.890,-76.790,37.940,-77.070,38.170,-76.720,37.810,-76.310,37.570,-76.760,37.510,-76.500,37.250,-77.010,37.320,-76.670,37.170,-76.400,36.890,-76.000,36.910,-75.760,36.230,-75.560,35.880,-75.810,36.270,-75.920,36.630,-75.870,36.270,-76.220,36.170,-76.560,36.020,-76.210,35.990,-75.850,35.960,-75.970,35.510,-76.390,35.400,-76.740,35.430,-76.610,35.100,-77.070,35.150,-76.740,34.940,-76.360,34.940,-76.710,34.750,-77.130,34.710,-77.520,34.450,-77.860,34.150,-78.410,33.920,-78.840,33.720,-79.140,33.410,-79.420,33.040,-79.740,32.820,-80.120,32.590,-80.570,32.530,-80.760,32.140,-81.050,31.890,-81.240,31.570,-81.360,31.170,-81.520,30.800,-81.390,30.270,-81.250,29.790,-81.100,29.460,-80.900,29.050,-80.560,28.560,-80.570,28.180,-80.730,28.520,-80.230,27.210,-80.050,26.810,-80.110,26.130,-80.220,25.740,-80.370,25.330,-80.740,25.160,-81.110,25.140,-81.230,25.580,-81.570,25.890,-81.810,26.150,-81.960,26.490,-82.070,26.890,-82.440,27.060,-82.620,27.400,-82.430,27.770,-82.780,27.730,-82.750,28.240,-82.650,28.770,-83.290,29.450,-83.690,29.930,-84.040,30.100,-84.380,29.980,-84.800,29.770,-85.190,29.710,-85.500,29.980,-85.740,30.240,-86.180,30.330,-86.520,30.470,-86.970,30.370,-87.480,30.290,-88.010,30.230,-87.950,30.630,-88.250,30.360,-88.690,30.360,-89.050,30.370,-89.440,30.220,-89.950,30.270,-90.330,30.280,-89.990,30.060,-89.630,29.900,-89.670,29.540,-89.250,29.330,-89.380,28.980,-89.580,29.270,-89.880,29.460,-90.100,29.180,-90.500,29.300,-91.000,29.190,-91.240,29.460,-91.560,29.610,-91.890,29.840,-92.260,29.560,-92.670,29.600,-93.180,29.780,-93.690,29.770,-94.100,29.670,-94.570,29.480,-94.830,29.750,-94.890,29.370,-95.150,29.080,-95.660,28.740,-96.020,28.590,-96.370,28.660,-96.680,28.340,-97.020,28.160,-97.250,27.850,-97.380,27.420,-97.770,27.460,-97.490,27.240,-97.490,26.760,-97.400,26.400,-97.210,26.070,-97.590,25.980,-98.080,26.060,-98.490,26.220,-98.870,26.380,-99.170,26.570,-99.440,27.040,-99.490,27.400,-99.750,27.730,-100.000,28.050,-100.300,28.330,-100.550,28.820,-100.750,29.180,-101.040,29.460,-101.380,29.740,-101.750,29.780,-102.160,29.830,-102.610,29.750,-102.830,29.440,-103.020,29.130,-103.420,29.070,-103.850,29.290,-104.220,29.480,-104.620,29.850,-104.840,30.450,-105.100,30.720,-105.510,30.980,-105.810,31.240,-106.150,31.450,-106.440,31.760,-106.890,31.770,-107.330,31.770,-107.770,31.780,-108.210,31.780,-108.210,31.330,-108.570,31.330,-108.920,31.330,-109.630,31.330,-109.980,31.330,-110.340,31.330,-110.690,31.320,-111.040,31.320,-111.520,31.470,-111.990,31.620,-112.460,31.770,-112.940,31.920,-113.410,32.060,-113.890,32.210,-114.360,32.360,-114.840,32.510,-115.410,32.660,-115.980,32.620,-116.560,32.580,-117.130,32.530,-117.260,32.870,-117.470,33.300,-117.790,33.540,-118.160,33.750,-118.510,34.020,-119.140,34.110,-119.410,34.340,-119.850,34.410,-120.400,34.460,-120.640,34.750,-120.660,35.120,-120.900,35.430,-121.280,35.680,-121.660,36.150,-121.910,36.430,-121.790,36.800,-122.160,36.990,-122.410,37.370,-122.510,37.770,-122.230,37.560,-122.330,37.900,-121.720,38.030,-122.150,38.070,-122.490,37.950,-122.870,38.030,-123.120,38.450,-123.420,38.680,-123.700,38.910,-123.820,39.370,-123.830,39.780,-124.110,40.090,-124.360,40.370,-124.250,40.740,-124.140,41.160,-124.120,41.620,-124.210,41.980,-124.410,42.300,-124.440,42.670,-124.350,43.340,-124.180,43.650,-124.130,44.060,-124.050,44.430,-124.060,44.780,-123.950,45.400,-123.960,45.840,-123.990,46.220,-123.520,46.220,-123.900,46.270,-124.040,46.610,-123.840,46.960,-124.170,47.090,-124.380,47.660,-124.660,47.970,-124.710,48.380,-124.180,48.240,-123.290,48.120,-122.910,48.080,-122.780,47.740,-123.130,47.440,-122.810,47.660,-122.530,47.920,-122.590,47.530,-122.770,47.220,-122.420,47.310,-122.410,47.680,-122.240,48.010,-122.520,48.230,-122.510,48.670,-122.790,48.990,-122.260,48.990,-121.830,48.990,-121.410,48.990,-120.980,48.990,-120.550,48.990,-120.130,48.990,-119.700,48.990,-119.280,48.990,-118.850,48.990,-118.420,48.990,-118.000,48.990,-117.570,48.990,-117.140,48.990,-116.720,48.990,-116.290,48.990,-115.860,48.990,-115.440,48.990,-115.010,48.990,-114.590,48.990,-114.160,48.990,-113.730,48.990,-113.310,48.990,-112.880,48.990,-112.450,48.990,-112.030,48.990,-111.600,48.990,-111.170,48.990,-110.750,48.990,-110.320,48.990,-109.890,48.990,-109.470,48.990,-109.040,48.990,-108.620,48.990,-108.190,48.990,-107.760,48.990,-107.340,48.990,-106.910,48.990,-106.480,48.990,-106.060,48.990,-105.630,48.990,-105.200,48.990,-104.780,48.990,-104.350,48.990,-103.930,48.990,-103.500,48.990,-103.070,48.990,-102.650,48.990,-102.220,48.990,-101.790,48.990,-101.370,48.990,-100.940,48.990,-100.510,48.990,-100.090,48.990,-99.660,48.990,-99.240,48.990,-98.810,48.990,-98.380,48.990,-97.960,48.990,-97.530,48.990,-97.100,48.990,-96.680,48.990,-96.250,48.990,-95.820,48.990,-95.400,48.990,-95.160,49.370,-94.840,49.120,-94.680,48.770,-94.060,48.660,-93.710,48.530,-93.260,48.630,-92.840,48.570,-92.500,48.440,-92.010,48.300,-91.650,48.100,-91.220,48.100,-90.840,48.200,-90.320,48.100,-89.900,48.000,-89.550,48.000,-89.190,48.050,-88.610,48.260,-88.160,48.230,-87.740,48.060,-87.210,47.850,-86.670,47.640,-86.230,47.460,-85.850,47.300,-85.460,47.140,-85.070,46.980,-84.780,46.640,-84.440,46.500,-84.110,46.290,-83.760,46.110,-83.400,45.730,-82.920,45.520,-82.550,45.350,-82.450,44.920,-82.370,44.570,-82.280,44.190,-82.200,43.820,-82.190,43.470,-82.410,43.070,-82.550,42.620,-82.870,42.390,-83.150,42.140,-82.870,41.750,-82.440,41.670,-81.970,41.890,-81.510,42.100,-81.030,42.250,-80.680,42.300,-80.250,42.370,-79.760,42.540,-79.170,42.750,-79.050,43.090,-79.170,43.470,-78.720,43.620,-78.210,43.630,-77.600,43.630,-77.070,43.630,-76.700,43.780,-76.460,44.060,-76.150,44.300,-75.820,44.470,-75.400,44.770,-75.000,44.970,-74.710,45.000]; // lon, lat pairs: the lower 48 states' outline

  // ---------------- geometry helpers (engine x/z: x = east, z = south) ----------------
  var ring = null;
  U.ring = function () {
    if (ring) return ring; ring = [];
    for (var i = 0; i < LL.length; i += 2) { var g = CFG.usProject(LL[i + 1], LL[i]); ring.push(g.x, -g.y); }
    return ring;
  };
  function inRing(r, x, z) { var ins = false; for (var i = 0, j = r.length - 2; i < r.length; j = i, i += 2) { if ((r[i + 1] > z) !== (r[j + 1] > z) && x < (r[j] - r[i]) * (z - r[i + 1]) / (r[j + 1] - r[i + 1]) + r[i]) ins = !ins; } return ins; }
  // New York's world is real size (1:1) on a 1:100 map, so it reaches well past the real coast: the land around
  // it (NYC_LAND, source frame) counts as United States too, so its streets meet the blank land
  var nycLand = null;
  function nycRegion() {
    if (nycLand) return nycLand; var r = UC.NYC_LAND || { x0: -14000, x1: 30000, z0: -14000, z1: 22000 };
    nycLand = ccw([[r.x0, r.z0], [r.x1, r.z0], [r.x1, r.z1], [r.x0, r.z1]].map(function (p) { var e = N.s2e(p[0], p[1]); return [e.x, e.z]; }));
    return nycLand;
  }
  function inConvex(P, x, z) { for (var i = 0; i < P.length; i++) { var a = P[i], b = P[(i + 1) % P.length]; if ((b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0]) < 0) return false; } return true; }
  U.onUS = function (x, z) { return inRing(U.ring(), x, z) || inConvex(nycRegion(), x, z); };
  function area(P) { var a = 0; for (var i = 0; i < P.length; i++) { var p = P[i], q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; }
  function ccw(P) { return area(P) < 0 ? P.slice().reverse() : P; }
  // keep the part of convex polygon P on one side of the line a->b (left: cross >= 0)
  function clip(P, a, b, left) {
    var out = [], ex = b[0] - a[0], ez = b[1] - a[1];
    function side(p) { var c = ex * (p[1] - a[1]) - ez * (p[0] - a[0]); return left ? c : -c; }
    for (var i = 0; i < P.length; i++) {
      var p = P[i], q = P[(i + 1) % P.length], sp = side(p), sq = side(q);
      if (sp >= 0) out.push(p);
      if ((sp >= 0) !== (sq >= 0)) { var t = sp / (sp - sq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
    }
    return out.length >= 3 ? out : [];
  }
  // convex A minus convex hole H: convex pieces
  function subtract(A, H) {
    var pieces = [], cur = A;
    for (var i = 0; i < H.length && cur.length; i++) {
      var a = H[i], b = H[(i + 1) % H.length], outP = clip(cur, a, b, false);
      if (outP.length && Math.abs(area(outP)) > 0.5) pieces.push(outP);
      cur = clip(cur, a, b, true);
    }
    return pieces;
  }
  function bbox(P) { var b = [1e18, 1e18, -1e18, -1e18]; P.forEach(function (p) { b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]); b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]); }); return b; }

  // ---------------- the holes: San Andreas, New York (and later states) ----------------
  U.holes = function () {
    var sa = UC.SA_BOX || { x0: -3000, y0: -3000, x1: 3000, y1: 3000 }, H = [];
    H.push({ id: 'san-andreas', pts: ccw([[sa.x0, -sa.y0], [sa.x1, -sa.y0], [sa.x1, -sa.y1], [sa.x0, -sa.y1]]) });
    // New York's water, from the New Jersey shore (the real city draws New Jersey as land, so the blank land
    // reaches up to the Hudson there) east to the edge of its water: one band every 500 m from the northern cut
    var nh = UC.NYC_HOLE || { x0: -9000, x1: 9000, z1: 12000 }, cut = (CFG.SOURCE_PIVOT || { z: -7090 }).z, xs = NJ_SHORE.x;
    var toE = function (p) { var e = N.s2e(p[0], p[1]); return [e.x, e.z]; };
    for (var i = 0; i + 1 < xs.length; i++) {
      var za = NJ_SHORE.z0 + i * NJ_SHORE.step, zb = Math.min(nh.z1, za + NJ_SHORE.step); if (za >= nh.z1) break;
      var wa = Math.max(nh.x0, xs[i]), wb = Math.max(nh.x0, xs[i + 1]);
      H.push({ id: 'new-york', pts: ccw([[wa, Math.max(cut, za)], [nh.x1, Math.max(cut, za)], [nh.x1, zb], [wb, zb]].map(toE)) });
    }
    (UC.EXTRA_HOLES || []).forEach(function (h) { if (h && h.pts) H.push({ id: h.id, pts: ccw(h.pts) }); });
    H.forEach(function (h) { h.bb = bbox(h.pts); });
    return H;
  };
  U.inSA = function (x, z, m) { var sa = UC.SA_BOX || { x0: -3000, y0: -3000, x1: 3000, y1: 3000 }; m = m || 0; return x > sa.x0 - m && x < sa.x1 + m && -z > sa.y0 - m && -z < sa.y1 + m; };
  // metres outside the San Andreas map (0 inside)
  U.outsideSA = function (x, z) { var sa = UC.SA_BOX || { x0: -3000, y0: -3000, x1: 3000, y1: 3000 }, gy = -z; return Math.hypot(Math.max(0, sa.x0 - x, x - sa.x1), Math.max(0, sa.y0 - gy, gy - sa.y1)); };
  U.plainY = function () { return N.X.ground - (UC.LAND_DROP == null ? 0.15 : UC.LAND_DROP); };

  // ---------------- build: land, ocean, sea floor ----------------
  function noiseTex(T) {
    var cv = document.createElement('canvas'); cv.width = cv.height = 128; var g = cv.getContext('2d'), im = g.createImageData(128, 128), seed = 7;
    function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
    for (var i = 0; i < 128 * 128; i++) { var v = 0.86 + rnd() * 0.14; im.data[i * 4] = 150 * v; im.data[i * 4 + 1] = 140 * v; im.data[i * 4 + 2] = 112 * v; im.data[i * 4 + 3] = 255; }
    g.putImageData(im, 0, 0);
    // faint 50 m grid lines so speed and distance read on the blank land
    g.fillStyle = 'rgba(80,72,55,0.35)'; g.fillRect(0, 0, 128, 2); g.fillRect(0, 0, 2, 128);
    var t = new T.CanvasTexture(cv); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4; if ('colorSpace' in t && T.SRGBColorSpace) t.colorSpace = T.SRGBColorSpace; return t;
  }
  U.compute = function () { // pure geometry (no three.js): { land: {p,i,u}, water: {p,i}, floor: {p,i}, stats }
    var C = UC.CELL || 500, H = U.holes(), r = U.ring(), rb = bbox(pairs(r).concat(nycRegion())), M = UC.OCEAN_MARGIN == null ? 6000 : UC.OCEAN_MARGIN;
    var x0 = Math.floor((rb[0] - M) / C) * C, x1 = Math.ceil((rb[2] + M) / C) * C, z0 = Math.floor((rb[1] - M) / C) * C, z1 = Math.ceil((rb[3] + M) / C) * C;
    var py = U.plainY(), wy = UC.WATER_LEVEL == null ? -0.12 : UC.WATER_LEVEL, fy = UC.SEA_FLOOR == null ? -8 : UC.SEA_FLOOR, RUN = 2000;
    var land = mk(), landNY = mk(), water = mk(), floor = mk(), st = { landCells: 0, oceanCells: 0, cut: 0 }, reg = nycRegion();
    function mk() { return { p: [], i: [], u: [] }; }
    function poly(b, P, y, uv) {
      var base = b.p.length / 3; P.forEach(function (q) { b.p.push(q[0], y, q[1]); if (uv) b.u.push(q[0] / 50, q[1] / 50); });
      for (var k = 1; k + 1 < P.length; k++) b.i.push(base, base + k + 1, base + k); // P is ccw in x/z: this order faces up (+y)
    }
    function emit(kind, P) {
      P = ccw(P);
      if (kind === 'land') { var cx = 0, cz = 0; P.forEach(function (q) { cx += q[0] / P.length; cz += q[1] / P.length; }); poly(inConvex(reg, cx, cz) ? landNY : land, P, py, true); }
      else { poly(water, P, wy, false); poly(floor, P, fy, false); } }
    for (var z = z0; z < z1; z += C) {
      var run = null;
      var flush = function () { if (run) { emit(run.k === 'ocean' ? 'ocean' : 'land', [[run.a, z], [run.a, z + C], [run.b, z + C], [run.b, z]]); run = null; } };
      for (var x = x0; x < x1; x += C) {
        var k = U.onUS(x + C / 2, z + C / 2) ? (inConvex(reg, x + C / 2, z + C / 2) ? 'landNY' : 'land') : 'ocean'; var kk = k; if (k !== 'ocean') st.landCells++; else st.oceanCells++;
        var cell = ccw([[x, z], [x + C, z], [x + C, z + C], [x, z + C]]), hit = H.filter(function (h) { return h.bb[0] < x + C && h.bb[2] > x && h.bb[1] < z + C && h.bb[3] > z; });
        if (hit.length) {
          var pieces = [cell]; hit.forEach(function (h) { var nx = []; pieces.forEach(function (pc) { nx = nx.concat(subtract(pc, h.pts)); }); pieces = nx; });
          var a = pieces.reduce(function (s, pc) { return s + Math.abs(area(pc)); }, 0);
          if (a < C * C - 1) { flush(); if (a > 0) st.cut++; pieces.forEach(function (pc) { emit(k === 'ocean' ? 'ocean' : 'land', ccw(pc)); }); continue; }
        }
        if (run && run.k === k && x + C - run.a <= RUN) run.b = x + C; else { flush(); run = { k: k, a: x, b: x + C }; }
      }
      flush();
    }
    st.landTris = (land.i.length + landNY.i.length) / 3; st.waterTris = water.i.length / 3; st.box = [x0, z0, x1, z1];
    return { land: land, landNY: landNY, water: water, floor: floor, stats: st };
  };
  function pairs(r) { var o = []; for (var i = 0; i < r.length; i += 2) o.push([r[i], r[i + 1]]); return o; }

  var built = null;
  U.build = function () {
    var T = N.T(), sc = N.scene(); if (!T || !sc || !N.world() || !N.rapier()) return false;
    U.remove();
    var G = U.compute(), grp = new T.Group(); grp.name = 'RR_US';
    function geo(b, uv) {
      var g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(b.p, 3));
      if (uv) g.setAttribute('uv', new T.Float32BufferAttribute(b.u, 2));
      var n = b.p.length / 3; g.setIndex(n > 65535 ? new T.Uint32BufferAttribute(b.i, 1) : new T.Uint16BufferAttribute(b.i, 1)); g.computeVertexNormals(); g.computeBoundingSphere(); return g;
    }
    var nt = null; try { nt = noiseTex(T); } catch (e) { N.say('US land texture: ' + e.message); }
    U.mats = U.mats || { land: new T.MeshLambertMaterial(nt ? { map: nt, color: 0xffffff, fog: true } : { color: 0x8f8670, fog: true }), water: new T.MeshLambertMaterial({ color: 0x2f5566, fog: true, transparent: true, opacity: 0.92, depthWrite: true }) };
    var lm = new T.Mesh(geo(G.land, true), U.mats.land); lm.name = 'RR_US_LAND'; lm.receiveShadow = true;
    // around New York: shows the real city's picture (New Jersey, Long Island, its skyline) while the city is drawn
    var nm = new T.Mesh(geo(G.landNY, true), U.mats.land); nm.name = 'RR_US_LAND_NYC'; nm.receiveShadow = true;
    var wm = new T.Mesh(geo(G.water, false), U.mats.water); wm.name = 'RR_US_OCEAN';
    [lm, nm, wm].forEach(function (m) { m.matrixAutoUpdate = false; m.updateMatrix(); grp.add(m); });
    try { U.buildHighway(T, grp); } catch (e) { N.say('highway: ' + e.message); }
    sc.add(grp); grp.updateMatrixWorld(true);
    var landCol = N.addStatic(new Float32Array(G.land.p), G.land.i, 'US land'), nyCol = N.addStatic(new Float32Array(G.landNY.p), G.landNY.i, 'US land near New York'), floorCol = N.addStatic(new Float32Array(G.floor.p), G.floor.i, 'US sea floor');
    built = { grp: grp, landCol: landCol, nyCol: nyCol, floorCol: floorCol, world: N.world(), scene: sc, nyMesh: nm };
    landCol = landCol && nyCol;
    U.built = !!landCol; U.stats = G.stats;
    N.say('United States: ' + G.stats.landTris + ' land tris, ' + G.stats.waterTris + ' ocean tris, ' + G.stats.cut + ' cells cut around San Andreas and New York, collision ' + (landCol && floorCol ? 'ok' : 'FAILED'));
    try { N.makeMaterials(); if (N.B) N.B.build(); } catch (e) { N.say('bridge: ' + e.message); }
    return U.built;
  };
  U.remove = function () {
    if (!built) return;
    if (built.grp.parent) built.grp.parent.remove(built.grp); built.grp.traverse(function (o) { if (o.geometry) o.geometry.dispose(); });
    N.removeStatic(built.landCol); N.removeStatic(built.nyCol); N.removeStatic(built.floorCol); built = null; U.built = false;
    try { if (N.B) N.B.remove(); } catch (e) {}
  };

  // ---------------- v9.7 the highway: San Andreas' bridge to New York across the blank land ----------------
  // From the Las Venturas bridge's east end, across the country (kept on land, clear of New York's water), to the
  // city's northern edge at 8th Ave, where it meets New York's streets. 4 lanes, lamps every 250 m.
  U.highwayPts = function () {
    if (U._hw) return U._hw;
    var b = U.bridgeStart(), C = window.RRNYC_CONFIG, X = N.X, ll = function (la, lo) { var g = C.usProject(la, lo); return { x: g.x, z: -g.y }; };
    var W = (UC.HIGHWAY && UC.HIGHWAY.VIA) || [[36.6, -112], [39.2, -100], [40.4, -88], [41.0, -78.5]];
    var pts = [{ x: b.x, z: b.z }, { x: b.x + 400, z: b.z }];
    W.forEach(function (w) { pts.push(ll(w[0], w[1])); });
    pts.push(N.s2e(X.px - 7000, X.pz - 1500)); pts.push(N.s2e(X.px, X.pz - 1500)); pts.push(N.s2e(X.px, X.pz - 20));
    var len = 0; for (var i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    U._hw = { pts: pts, len: len }; return U._hw;
  };
  function hwTex(T) {
    var cv = document.createElement('canvas'); cv.width = 512; cv.height = 64; var g = cv.getContext('2d');
    g.fillStyle = '#3b3c3e'; g.fillRect(0, 0, 512, 64);
    for (var i = 0; i < 900; i++) { var c = 50 + Math.random() * 25 | 0; g.fillStyle = 'rgba(' + c + ',' + c + ',' + c + ',.5)'; g.fillRect(Math.random() * 512, Math.random() * 64, 2, 2); }
    var W = 24, px = function (m) { return m / W * 512; };
    g.fillStyle = '#e8e8e0'; g.fillRect(px(1.2), 0, px(0.18), 64); g.fillRect(px(W - 1.38), 0, px(0.18), 64);       // edge lines
    g.fillStyle = '#e2b62b'; g.fillRect(px(11.6), 0, px(0.15), 64); g.fillRect(px(12.25), 0, px(0.15), 64);          // double yellow
    g.fillStyle = '#e8e8e0'; [5.0, 8.6, 15.4, 19.0].forEach(function (m) { g.fillRect(px(m), 0, px(0.15), 16); });     // lane dashes
    var t = new T.CanvasTexture(cv); t.wrapS = T.ClampToEdgeWrapping; t.wrapT = T.RepeatWrapping; t.anisotropy = 4; return t;
  }
  U.buildHighway = function (T, grp) {
    var H = U.highwayPts(), pts = H.pts, y = U.plainY() + 0.035, W = 12, p = [], uv = [], idx = [], dense = [];
    for (var i = 0; i + 1 < pts.length; i++) { var a = pts[i], c = pts[i + 1], d = Math.hypot(c.x - a.x, c.z - a.z), n = Math.max(1, Math.ceil(d / 200)); for (var k = 0; k < n; k++) dense.push({ x: a.x + (c.x - a.x) * k / n, z: a.z + (c.z - a.z) * k / n }); }
    dense.push(pts[pts.length - 1]);
    var v = 0;
    for (var j = 0; j < dense.length; j++) {
      var q = dense[j], pa = dense[Math.max(0, j - 1)], pb = dense[Math.min(dense.length - 1, j + 1)], tx = pb.x - pa.x, tz = pb.z - pa.z, tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
      if (j) v += Math.hypot(q.x - dense[j - 1].x, q.z - dense[j - 1].z) / 12;
      var nx = -tz, nz = tx; p.push(q.x + nx * W, y, q.z + nz * W, q.x - nx * W, y, q.z - nz * W); uv.push(0, v, 1, v);
      if (j) { var o = (j - 1) * 2; idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); }
    }
    var g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    var nr = g.getAttribute('normal'); for (var e = 0; e < nr.count; e++) nr.setXYZ(e, 0, 1, 0);
    var mat = new T.MeshLambertMaterial({ map: hwTex(T), color: 0xffffff, fog: true, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    var road = new T.Mesh(g, mat); road.name = 'RR_US_HIGHWAY'; road.receiveShadow = true; road.matrixAutoUpdate = false; road.updateMatrix(); grp.add(road);
    // lamps every 250 m, alternating sides
    var lamps = []; var acc = 0;
    for (var m2 = 1; m2 < dense.length; m2++) { var A = dense[m2 - 1], B = dense[m2], dl = Math.hypot(B.x - A.x, B.z - A.z); acc += dl; if (acc < 250) continue; acc = 0; var ux = (B.x - A.x) / dl, uz = (B.z - A.z) / dl, sd = lamps.length % 2 ? 1 : -1; lamps.push({ x: B.x - uz * (W + 1.2) * sd, z: B.z + ux * (W + 1.2) * sd, a: Math.atan2(-uz * sd, ux * sd) }); }
    var pole = new T.InstancedMesh(new T.CylinderGeometry(0.12, 0.18, 9, 6), new T.MeshLambertMaterial({ color: 0x8a8d90, fog: true }), lamps.length);
    var head = new T.InstancedMesh(new T.BoxGeometry(1.4, 0.25, 0.5), new T.MeshBasicMaterial({ color: 0xffe2b0, fog: true }), lamps.length);
    var mm = new T.Matrix4(), qq = new T.Quaternion(), e3 = new T.Euler();
    lamps.forEach(function (l, i3) { mm.makeTranslation(l.x, y + 4.5, l.z); pole.setMatrixAt(i3, mm); e3.set(0, l.a, 0); qq.setFromEuler(e3); mm.compose(new T.Vector3(l.x + Math.cos(l.a) * -0.6, y + 9, l.z - Math.sin(l.a) * -0.6), qq, new T.Vector3(1, 1, 1)); head.setMatrixAt(i3, mm); });
    pole.name = 'RR_US_HIGHWAY_POLES'; head.name = 'RR_US_HIGHWAY_LAMPS'; grp.add(pole); grp.add(head);
    U.highway = { pts: pts, len: H.len, lamps: lamps.length, verts: p.length / 3 };
    N.say('highway: ' + (H.len / 1000).toFixed(1) + ' km, ' + lamps.length + ' lamps');
  };
  // nearest point on the highway (engine frame): { d, i (segment), t, x, z, along (m from San Andreas) }
  U.hwNear = function (x, z) {
    var pts = U.highwayPts().pts, best = { d: 1e12 }, acc = 0;
    for (var i = 0; i + 1 < pts.length; i++) { var a = pts[i], b = pts[i + 1], dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (L2 || 1))), px = a.x + dx * t, pz = a.z + dz * t, d = Math.hypot(x - px, z - pz), sl = Math.sqrt(L2); if (d < best.d) best = { d: d, i: i, t: t, x: px, z: pz, along: acc + sl * t }; acc += sl; }
    return best;
  };

  // ---------------- the bridge out of San Andreas ----------------
  U.bridgeStart = function () {
    var b = UC.BRIDGE_AT || { x: 3060, y: 1300 };
    return { x: b.x, y: U.plainY(), z: -b.y, d: { x: -1, z: 0 } }; // from the blank land, heading west into Las Venturas
  };
  U.bridgeFallback = function () { var f = UC.BRIDGE_SA_FALLBACK || { x: 2905, y: 1300, z: 10 }; return { x: f.x, y: f.z, z: -f.y, src: 'fallback' }; };

  // overlay hooks: out here there is no San Andreas terrain to wait for
  U.here = function (p) {
    if (!U.built || !p) return false;
    if (U.outsideSA(p.x, p.z) > 2) return true;
    if (N.B && N.B.pts) return N.B.near(p.x, p.z).d < 40;
    return false;
  };

  // ---------------- loop ----------------
  function started() { var g = document.querySelector('#game-menu .menu'); return !!(N.sim() && N.sim().player && N.world() && !(g && g.hasAttribute('data-title'))); }
  var lastLand = null, lowSince = 0;
  function placeAt(x, y, z) {
    var b = N.vbody && N.vbody();
    if (b) { b.setTranslation({ x: x, y: y + 0.8, z: z }, true); b.setLinvel({ x: 0, y: 0, z: 0 }, true); return; }
    var s0 = N.sim(); if (s0 && s0.placePlayerFeet) s0.placePlayerFeet(x, y + 0.2, z); else window.__game.placePlayer(x, y + 1.0, z);
  }
  function tick() {
    try {
      var st = N.store ? N.store() : {}; if (st.enabled === false) { if (built) U.remove(); return; }
      if (!started()) return;
      if (!built || built.world !== N.world() || built.scene !== N.scene() || !built.grp.parent) { U.build(); return; }
      var p = N.pos(); if (!p) return;
      if (N.B) N.B.maybeSearch(p);
      var Ly = N.LAYER, pm = Ly && Ly.on && Ly.pictureMat ? (U.pmat || (U.pmat = Ly.pictureMat([0.56, 0.53, 0.44]))) : null, want = pm || U.mats.land;
      if (built.nyMesh.material !== want) built.nyMesh.material = want;
      // fell into the ocean (no San Andreas water out here): back to the last blank land you stood on
      var out = U.outsideSA(p.x, p.z), inNyc = N.distToNyc && N.distToNyc(p) < 60;
      if (out > 2 && !inNyc) {
        if (p.y > U.plainY() - 0.6 && U.onUS(p.x, p.z)) lastLand = { x: p.x, y: U.plainY(), z: p.z };
        if (p.y < (UC.WATER_LEVEL || 0) - 1.2) {
          var t = performance.now(); if (!lowSince) lowSince = t;
          else if (t - lowSince > 4000) {
            lowSince = 0;
            if (lastLand) { placeAt(lastLand.x, lastLand.y, lastLand.z); N.chat('You were pulled out of the ocean onto dry land.'); }
            else { var g = N.gta2e({ x: 2495, y: -1687, z: 13.5 }); placeAt(g.x, g.y, g.z); N.chat('You were out in the ocean: back to Los Santos.'); }
          }
        } else lowSince = 0;
      } else lowSince = 0;
    } catch (e) { N.say('US: ' + e.message); }
  }
  setInterval(tick, 250);
})();
