/* Realism Roleplay · GTA:SA places (v17)
 *  Your list of interior / place markers, one marker each (group "SA places" in F6 › Markers).
 *  Row format: [id, name, area, x, y, z, image]   x / y / z = game coordinates (z = height, where you stand),
 *  area 0 = outside, any other number = that interior. A marker only shows while you are in its area.
 *  Every marker can be moved, hidden or reset in F2 / F6 › Markers like any other (saved in rr_marker_cfg_v1),
 *  so your edits always win over the numbers below. Edit this list to add / remove places for good.
 *  Go there: F6 › SA places, terminal "place <name>" / "places [filter]", or "Go there" on the marker itself.
 *  Interiors are entered through the game's own door for that interior (the nearest door leading to that area),
 *  then you are moved to the exact spot. If no door leads there, you are teleported to the coordinates only.
 */
(function () {
  'use strict';
  if (window.RRPlaces) return;
  var LIST = [
    ["24_7_1", "24/7 1", 17, -25.884, -185.869, 1003.547, "247.jpg"],
    ["24_7_2", "24/7 2", 10, 6.091, -29.272, 1003.549, "247-2.jpg"],
    ["24_7_3", "24/7 3", 18, -30.947, -89.61, 1003.547, "247.jpg"],
    ["24_7_4", "24/7 4", 16, -25.133, -139.067, 1003.547, "247-2.jpg"],
    ["24_7_5", "24/7 5", 4, -27.312, -29.278, 1003.557, "247.jpg"],
    ["24_7_6", "24/7 6", 6, -26.692, -55.715, 1003.547, "247-2.jpg"],
    ["airport_ticket_desk", "Airport ticket desk", 14, -1827.147, 7.207, 1061.144, "Checkindesk.jpg"],
    ["airport_baggage_reclaim", "Airport baggage reclaim", 14, -1861.937, 54.908, 1061.144, "Baggageclaim.jpg"],
    ["shamal", "Shamal", 1, 1.809, 32.384, 1199.594, "Shamal.jpg"],
    ["andromada", "Andromada", 9, 315.745, 984.969, 1958.919, "Andromada.jpg"],
    ["ammunation_1", "Ammunation 1", 1, 286.149, -40.644, 1001.516, "Amu1.jpg"],
    ["ammunation_2", "Ammunation 2", 4, 286.801, -82.548, 1001.516, "Amu2.jpg"],
    ["ammunation_3", "Ammunation 3", 6, 296.92, -108.072, 1001.516, "Amu3.jpg"],
    ["ammunation_4", "Ammunation 4", 7, 314.821, -141.432, 999.602, "Amu4.jpg"],
    ["ammunation_5", "Ammunation 5", 6, 316.525, -167.707, 999.594, "Amu5.jpg"],
    ["ammunation_booths", "Ammunation booths", 7, 302.293, -143.139, 1004.062, "Booth.jpg"],
    ["ammunation_range", "Ammunation range", 7, 298.508, -141.647, 1004.055, "Range.jpg"],
    ["blastin_fools_hallway", "Blastin fools hallway", 3, 1038.531, 0.111, 1001.284, "Blastinfools.jpg"],
    ["budget_inn_motel_room", "Budget inn motel room", 12, 444.647, 508.239, 1001.419, "Hotelunused.jpg"],
    ["jefferson_motel", "Jefferson motel", 15, 2215.455, -1147.476, 1025.797, "Jeffersonmotel.jpg"],
    ["off_track_betting_shop", "Off track betting shop", 3, 833.27, 10.588, 1004.18, "Offtrackbetting.jpg"],
    ["sex_shop", "Sex shop", 3, -103.559, -24.226, 1000.719, "Sexshop.jpg"],
    ["meat_factory", "Meat factory", 1, 963.419, 2108.292, 1011.03, "Meatprocessingplant.jpg"],
    ["zeros_rc_shop", "Zero's RC shop", 6, -2240.469, 137.06, 1035.414, "ZerosRCshop.jpg"],
    ["dillimore_gas_station", "Dillimore gas station", 0, 663.836, -575.605, 16.343, "Gasstation.jpg"],
    ["catigulas_basement", "Catigula's basement", 1, 2169.461, 1618.798, 999.977, "Casinobasement1.jpg"],
    ["fdc_janitors_room", "FDC Janitors room", 10, 1889.953, 1017.438, 31.883, "Janitorsroom.jpg"],
    ["woozies_office", "Woozie's office", 1, -2159.123, 641.518, 1052.382, "Woozies1.jpg"],
    ["binco", "Binco", 15, 207.738, -109.02, 1005.133, "Binco.jpg"],
    ["didier_sachs", "Didier sachs", 14, 204.333, -166.695, 1000.523, "Didiersachs.jpg"],
    ["prolaps", "Prolaps", 3, 207.055, -138.805, 1003.508, "Prolaps.jpg"],
    ["suburban", "Suburban", 1, 203.778, -48.492, 1001.805, "Suburban.jpg"],
    ["victim", "Victim", 5, 226.294, -7.432, 1002.211, "Victim.jpg"],
    ["zip", "Zip", 18, 161.391, -93.159, 1001.805, "Zip.jpg"],
    ["club", "Club", 17, 493.391, -22.723, 1000.68, "Club.jpg"],
    ["bar", "Bar", 11, 501.981, -69.15, 998.758, "Pub.jpg"],
    ["lil_probe_inn", "Lil' probe inn", 18, -227.028, 1401.23, 27.766, "Probeinn.jpg"],
    ["jays_diner", "Jay's diner", 4, 457.305, -88.428, 999.555, "Jaysdiner.jpg"],
    ["gant_bridge_diner", "Gant bridge diner", 5, 454.974, -110.105, 1000.077, "Gantbridgediner.jpg"],
    ["secret_valley_diner", "Secret valley diner", 6, 435.271, -80.959, 999.555, "Happyvalleysiner.jpg"],
    ["world_of_coq", "World of coq", 1, 452.49, -18.18, 1001.133, "Worldofcoq.jpg"],
    ["welcome_pump", "Welcome pump", 1, 681.558, -455.68, -25.61, "Truckstop.jpg"],
    ["burger_shot", "Burger shot", 10, 375.962, -65.817, 1001.508, "Burgershot.jpg"],
    ["cluckin_bell", "Cluckin' bell", 9, 369.58, -4.487, 1001.859, "Cluckinbell.jpg"],
    ["well_stacked_pizza", "Well stacked pizza", 5, 373.826, -117.271, 1001.5, "Wellstackedpizza.jpg"],
    ["rusty_browns_donuts", "Rusty browns donuts", 17, 381.169, -188.803, 1000.633, "Rustybrowns.jpg"],
    ["denise_room", "Denise room", 1, 244.412, 305.033, 999.148, "Deniseroom.jpg"],
    ["katie_room", "Katie room", 2, 271.885, 306.632, 999.148, "Katieroom.jpg"],
    ["helena_room", "Helena room", 3, 291.283, 310.032, 999.148, "Helenaroom.jpg"],
    ["michelle_room", "Michelle room", 4, 302.181, 300.723, 999.148, "Michelleroom.jpg"],
    ["barbara_room", "Barbara room", 5, 322.198, 302.498, 999.148, "Barbararoom.jpg"],
    ["millie_room", "Millie room", 6, 346.87, 309.259, 999.156, "Millieroom.jpg"],
    ["sherman_dam", "Sherman dam", 17, -959.564, 1848.577, 9.0, "Shermandam.jpg"],
    ["planning_dept", "Planning dept.", 3, 384.809, 173.805, 1008.383, "Planningdept.jpg"],
    ["area_51", "Area 51", 0, 223.432, 1872.4, 13.734, "Area69.jpg"],
    ["ls_gym", "LS gym", 5, 772.112, -3.899, 1000.729, "LSgym.jpg"],
    ["sf_gym", "SF gym", 6, 774.214, -48.924, 1000.586, "SFgym.jpg"],
    ["lv_gym", "LV gym", 7, 773.58, -77.097, 1000.655, "LVgym.jpg"],
    ["b_dups_house", "B Dup's house", 3, 1527.23, -11.574, 1002.097, "Bdupshouse.jpg"],
    ["b_dups_crack_pad", "B Dup's crack pad", 2, 1523.51, -47.821, 1002.131, "Bdupscrackpad.jpg"],
    ["cjs_house", "Cj's house", 3, 2496.05, -1695.238, 1014.742, "Cjshouse.jpg"],
    ["madd_doggs_mansion", "Madd Doggs mansion", 5, 1267.663, -781.323, 1091.906, "Madddoggs.jpg"],
    ["og_locs_house", "Og Loc's house", 3, 513.883, -11.27, 1001.565, "Oglocshouse.jpg"],
    ["ryders_house", "Ryders house", 2, 2454.717, -1700.872, 1013.515, "Rydershouse.jpg"],
    ["sweets_house", "Sweet's house", 1, 2527.654, -1679.388, 1015.499, "Sweetshouse.jpg"],
    ["crack_factory", "Crack factory", 2, 2543.463, -1308.38, 1026.728, "Crackfactory1.jpg"],
    ["big_spread_ranch", "Big spread ranch", 3, 1212.02, -28.663, 1000.953, "Bigspreadranch.jpg"],
    ["fanny_batters", "Fanny batters", 6, 761.413, 1440.192, 1102.703, "Fannybatters.jpg"],
    ["strip_club", "Strip club", 2, 1204.81, -11.587, 1000.922, "Stripclub.jpg"],
    ["strip_club_private_room", "Strip club private room", 2, 1204.81, 13.897, 1000.922, "Stripclubroom.jpg"],
    ["unnamed_brothel", "Unnamed brothel", 3, 942.172, -16.543, 1000.93, "Unnamedbrothel.jpg"],
    ["tiger_skin_brothel", "Tiger skin brothel", 3, 964.107, -53.205, 1001.125, "Tigerskinbrothel.jpg"],
    ["pleasure_domes", "Pleasure domes", 3, -2640.763, 1406.682, 906.461, "Pleasuredomes.jpg"],
    ["liberty_city_outside", "Liberty city outside", 1, -729.276, 503.087, 1371.972, "LCoutside.jpg"],
    ["liberty_city_inside", "Liberty city inside", 1, -794.806, 497.738, 1376.195, "LCinside.jpg"],
    ["gang_house", "Gang house", 5, 2350.34, -1181.65, 1027.977, "Ganghouse.jpg"],
    ["colonel_furhbergers", "Colonel Furhberger's", 8, 2807.62, -1171.9, 1025.57, "Colfurhbergers.jpg"],
    ["crack_den", "Crack den", 5, 318.565, 1118.21, 1083.883, "Crackden.jpg"],
    ["warehouse_1", "Warehouse 1", 1, 1412.64, -1.788, 1000.924, "Warehouse1.jpg"],
    ["warehouse_2", "Warehouse 2", 18, 1302.52, -1.788, 1001.028, "Warehouse2.jpg"],
    ["sweets_garage", "Sweets garage", 0, 2522.0, -1673.384, 14.866, "Sweetsgarage.jpg"],
    ["lil_probe_inn_toilet", "Lil' probe inn toilet", 18, -221.059, 1408.984, 27.773, "Toilet.jpg"],
    ["unused_safe_house", "Unused safe house", 12, 2324.42, -1145.568, 1050.71, "Safehouseunused.jpg"],
    ["rc_battlefield", "RC Battlefield", 10, -975.976, 1060.983, 1345.672, "Rcbattlefield.jpg"],
    ["barber_1", "Barber 1", 2, 411.626, -21.433, 1001.805, "Barber1.jpg"],
    ["barber_2", "Barber 2", 3, 418.653, -82.64, 1001.805, "Barber2.jpg"],
    ["barber_3", "Barber 3", 12, 412.022, -52.65, 1001.898, "Barber3.jpg"],
    ["tatoo_parlour_1", "Tatoo parlour 1", 16, -204.44, -26.454, 1002.273, "Tatooparlour.jpg"],
    ["tatoo_parlour_2", "Tatoo parlour 2", 17, -204.44, -8.47, 1002.273, "Tatooparlour.jpg"],
    ["tatoo_parlour_3", "Tatoo parlour 3", 3, -204.44, -43.652, 1002.273, "Tatooparlour.jpg"],
    ["ls_police_hq", "LS police HQ", 6, 246.784, 63.9, 1003.641, "LSPD1.jpg"],
    ["sf_police_hq", "SF police HQ", 10, 246.376, 109.246, 1003.219, "SFPD.jpg"],
    ["lv_police_hq", "LV police HQ", 3, 288.746, 169.351, 1007.172, "LVPD.jpg"],
    ["car_school", "Car school", 3, -2029.798, -106.676, 1035.172, "Carschool.jpg"],
    ["8_track", "8-Track", 7, -1398.065, -217.029, 1051.116, "Hotring.jpg"],
    ["bloodbowl", "Bloodbowl", 15, -1398.104, 937.631, 1036.479, "Bloodbowl.jpg"],
    ["dirt_track", "Dirt track", 4, -1444.646, -664.526, 1053.573, "Dirttrack.jpg"],
    ["kickstart", "Kickstart", 14, -1465.269, 1557.868, 1052.531, "Kickstart.jpg"],
    ["vice_stadium", "Vice stadium", 1, -1401.83, 107.051, 1032.273, "Vicestadium.jpg"],
    ["sf_garage", "SF Garage", 0, -1790.378, 1436.95, 7.188, "SFgarage.jpg"],
    ["ls_garage", "LS Garage", 0, 1643.84, -1514.82, 13.567, "LSgarage.jpg"],
    ["sf_bomb_shop", "SF Bomb shop", 0, -1685.636, 1035.476, 45.211, "SFbombshop.jpg"],
    ["blueberry_warehouse", "Blueberry warehouse", 0, 76.633, -301.157, 1.578, "Blueberrywarehouse.jpg"],
    ["lv_warehouse_1", "LV Warehouse 1", 0, 1059.896, 2081.686, 10.82, "LVwarehouse1.jpg"],
    ["lv_warehouse_2_hidden_part", "LV Warehouse 2 (hidden part)", 0, 1059.18, 2148.939, 10.82, "LVwarehouse2.jpg"],
    ["catigulas_hidden_room", "Catigula's hidden room", 1, 2131.508, 1600.818, 1008.359, "Casinoroom.jpg"],
    ["bank", "Bank", 0, 2315.953, -1.618, 26.742, ""],
    ["bank_behind_desk", "Bank (behind desk)", 0, 2319.715, -14.838, 26.75, ""],
    ["ls_atruim", "LS Atruim", 18, 1710.434, -1669.379, 20.225, ""],
    ["bike_school", "Bike School", 3, 1494.325, 1304.943, 1093.289, ""]
  ];
  var ON_FOOT = 1.0; // list z is where the player stands (body centre); marker base sits on the floor below it
  var COL_OUT = '#7ee787', COL_IN = '#ffb74d';
  function A() { return window.__WG_API; }
  function RP() { return window.RRRP; }
  function toast(m, k, ms) { try { window.RRUI ? window.RRUI.toast(m, k || 'ok', ms || 2800) : RP().toast(m, k, ms); } catch (e) { } }
  function area() { try { return A().area() | 0; } catch (e) { return 0; } }
  var PLACES = LIST.map(function (r) { return { id: 'sa_' + r[0], name: r[1], area: r[2] | 0, x: r[3], y: r[4], z: r[5], image: r[6] || '' }; });
  function byId(id) { for (var i = 0; i < PLACES.length; i++) if (PLACES[i].id === id) return PLACES[i]; return null; }
  function find(q) {
    q = String(q || '').toLowerCase().trim(); if (!q) return null;
    var exact = null, part = null;
    PLACES.forEach(function (p) { var n = p.name.toLowerCase(), s = p.id.slice(3); if (n === q || s === q) exact = exact || p; else if (!part && (n.indexOf(q) >= 0 || s.indexOf(q.replace(/\s+/g, '_')) >= 0)) part = p; });
    return exact || part;
  }
  // The marker's live position (after any F6 › Markers edit) so "Go there" follows your edits.
  function live(pl) { var l = RP() ? RP().points() : []; for (var i = 0; i < l.length; i++) if (l[i].id === pl.id) return l[i]; return null; }
  function target(pl) { var m = live(pl); if (m) return { x: m.x, y: m.y, z: m.z == null ? null : m.z + ON_FOOT, area: m.area | 0 }; return { x: pl.x, y: pl.y, z: pl.z, area: pl.area }; }

  // Nearest game door whose interior is this area (judged by the door's exit spot inside the interior).
  function doorFor(t) {
    var l = []; try { l = A().entryExits() || []; } catch (e) { }
    var best = null, bd = 1e9;
    l.forEach(function (d) {
      if ((d.area | 0) !== t.area) return;
      var dd = d.exit ? Math.hypot(d.exit[0] - t.x, d.exit[1] - t.y) + Math.abs((d.exit[2] || t.z || 0) - (t.z || 0)) * 0.5 : 5000;
      if (dd < bd) { bd = dd; best = d; }
    });
    return best && bd < 250 ? best : null;
  }
  function tpExact(t) { try { A().teleport(t.x, t.z == null ? null : t.z, -t.y); return true; } catch (e) { return false; } }
  var going = null;
  function go(pl) {
    var a = A(); if (!a) { toast('Start the game first', 'err'); return false; }
    var t = target(pl);
    try { if (a.inCar && a.inCar() && t.area) { toast('Get out of the vehicle first to go inside', 'err'); return false; } } catch (e) { }
    try { RP().close(); } catch (e) { }
    if (!t.area || area() === t.area) { tpExact(t); toast(pl.name); return true; }
    var d = doorFor(t), ok = false;
    if (d) { try { ok = a.enterDoor(d.index); } catch (e) { ok = false; } }
    if (!ok) { tpExact(t); toast(pl.name + ': no game door leads to interior ' + t.area + ' here, so you were teleported to the spot only (the room may not load).', 'warn', 5000); return false; }
    var started = Date.now(); going = pl.id;
    (function wait() {
      if (going !== pl.id) return;
      if (area() === t.area) { setTimeout(function () { tpExact(t); toast(pl.name); }, 700); going = null; return; }
      if (Date.now() - started > 15000) { going = null; toast('The interior did not load in time. Try again.', 'warn'); return; }
      setTimeout(wait, 300);
    })();
    toast('Going to ' + pl.name + '…', 'ok', 1800);
    return true;
  }

  function register() {
    var rp = RP(); if (!rp) return false;
    PLACES.forEach(function (pl) {
      if (live(pl)) return;
      rp.point({ id: pl.id, x: pl.x, y: pl.y, z: pl.z - ON_FOOT, area: pl.area, fixed: true, color: pl.area ? COL_IN : COL_OUT, label: pl.name, name: pl.name, group: 'SA places',
        use: function () { placePage(pl); } });
    });
    return true;
  }
  function placePage(pl) {
    var rp = RP(), t = target(pl);
    rp.page({ title: pl.name, text: (t.area ? 'Interior ' + t.area : 'Outside') + '\nXYZ ' + Math.round(t.x * 100) / 100 + ' ' + Math.round(t.y * 100) / 100 + ' ' + (t.z == null ? 'ground' : Math.round(t.z * 100) / 100) + (pl.image ? '\nPicture: ' + pl.image : ''),
      items: [
        { label: 'Go there', fn: function () { go(pl); } },
        { label: 'GPS to it', fn: function () { rp.setNav({ name: pl.name, x: t.x, y: t.y }); rp.close(); } },
        { label: 'Edit marker (move / hide)', fn: function () { try { window.RRMarkers.edit(pl.id); } catch (e) { } } }
      ] });
  }
  function menu() {
    var rp = RP();
    rp.page({ title: 'SA places', build: function () {
      var ar = area();
      return { text: PLACES.length + ' places. Orange = interior, green = outside. You are in area ' + ar + '.', items: PLACES.map(function (pl) {
        return { label: pl.name, right: pl.area ? 'int ' + pl.area : 'outside', fn: function () { placePage(pl); } };
      }) };
    } });
  }
  function terminal() {
    var T = window.RRTerminal; if (!T || !T.cmd) return false;
    T.cmd('place', 'place <name>', 'Go to one of the SA places (24/7, Ammunation, gyms, police HQs...)', function (a) {
      var p = find(a.join(' ')); if (!p) return T.print('No place matches "' + a.join(' ') + '". Try: places', 'e');
      go(p); T.print('Going to ' + p.name + (p.area ? ' (interior ' + p.area + ')' : ''), 'ok');
    });
    T.cmd('places', 'places [filter]', 'List the SA places', function (a) {
      var f = a.join(' ').toLowerCase();
      PLACES.filter(function (p) { return !f || p.name.toLowerCase().indexOf(f) >= 0; }).forEach(function (p) { T.print('  ' + p.name + (p.area ? '  (int ' + p.area + ')' : '  (outside)'), 'm'); });
    });
    return true;
  }
  (function hook(n) {
    var rp = RP();
    if (!rp || !rp.point) { if (n < 120) setTimeout(function () { hook(n + 1); }, 500); return; }
    register(); rp.addMenu('SA places (go to interiors)', menu, 82);
    try { window.RRMarkers && window.RRMarkers.applyAll(); } catch (e) { }
    (function th(k) { if (!terminal() && k < 60) setTimeout(function () { th(k + 1); }, 500); })(0);
    setTimeout(register, 7000); // in case something rebuilt the point list
  })(0);
  window.RRPlaces = { version: '1.0', list: function () { return PLACES.slice(); }, go: function (q) { var p = typeof q === 'string' ? (byId(q) || find(q)) : q; return p ? go(p) : false; }, find: find, menu: menu, register: register };
})();
