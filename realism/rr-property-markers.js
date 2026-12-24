// Realism Roleplay · Property & usage marker rules (v23).
// v23: outside every building there are only two markers: ENTER (the door) and PROPERTY (buy / sell / rent).
//      Exterior service/shop/clothing markers are hidden once the building has a door marker; their counters live inside.
// One data-driven pass over every registered marker that enforces the three marker types:
//   A. OUTSIDE property/business marker: info, buy, sell (owner only, confirmed), enter.
//      Outside markers never run in-store services any more (shop, bank, gym, clothing...).
//   B. INTERIOR usage markers: register, racks, changing room, bed, tattoo chair... open to customers.
//      They win over any overlapping marker, and the old "SA place" bookmark markers inside interiors are hidden.
//   C. OWNER management marker: one per home/business interior, visible only to the owner.
(function () {
  'use strict';
  var RP = function () { return window.RRRP; };
  var A = function () { return window.__WG_API; };
  function toast(m, k, ms) { try { RP().toast(m, k || 'ok', ms); } catch (e) { } }
  function money(n) { try { return RP().money(n); } catch (e) { return '$' + Math.round(n).toLocaleString(); } }
  function H() { return window.RRHousing; }
  function owns(id) { try { return (H().owned() || []).indexOf(id) >= 0; } catch (e) { return false; } }
  function curArea() { try { return RP().area() | 0; } catch (e) { return 0; } }

  // Outside markers that used to run the in-store service directly. Their service now lives inside.
  var SERVICE_IDS = /^(bankls|banksf|banklv|hospls|hospls2|hospsf|hosplv|gymls|gymsf|gymlv|ammu1|ammu2|ammusf)$/;
  function isShopId(id) { try { var sh = RP().shops; sh = typeof sh === 'function' ? sh() : sh; return (sh || []).some(function (s) { return s.id === id; }); } catch (e) { return false; } }

  // Nearest street door (game entry/exit) to an outside marker.
  function doorNear(x, y, maxD) {
    var l = []; try { l = A().entryExits() || []; } catch (e) { }
    var best = null, bd = maxD || 45;
    l.forEach(function (d) { if (!d || Math.abs(d.z) > 500 || !d.area) return; var dd = Math.hypot(d.x - x, d.y - y); if (dd < bd) { bd = dd; best = d; } });
    return best;
  }
  function enterDoor(d, name) {
    try { if (A().inCar && A().inCar()) return toast('Get out of the vehicle first', 'err'); } catch (e) { }
    try { RP().close(); } catch (e) { }
    var ok = false; try { ok = A().enterDoor(d.index); } catch (e) { ok = false; }
    if (!ok) toast('Could not enter ' + name + '. You stay outside.', 'err');
  }

  // A. Generic outside marker page for a service building.
  function outsidePage(p) {
    var name = (p._pmName || p.label || 'Building').replace(/ clothing \(.*\)$/, ' clothing');
    var d = doorNear(p.x, p.y);
    var items = [];
    if (d) items.push({ label: 'Enter ' + name, fn: function () { enterDoor(d, name); } });
    var slug = p._pmSlug, I = window.RRInteriors;
    if (slug && I && I.bizPrice && I.bizPrice(slug)) items.push({ label: (I.bizOwned(I.bizKey(slug)) ? 'Ownership · sell' : 'Buy this business'), right: money(I.bizPrice(slug)), fn: function () { I.biz(slug, name); } });
    var inside = d && RP().points().some(function (q) { return q.group === 'Interiors' && (q.area | 0) === (d.area | 0); });
    if (!inside && p._pmOrig) items.push({ label: d ? 'Use counter (no counter marker inside yet)' : 'Use counter (no walk-in interior here)', fn: p._pmOrig });
    RP().page({ title: name, text: inside ? 'Services are inside: walk to the counter, rack or desk marker once you are in.' : 'This building has no walk-in interior in the game, so its counter is served from here.', items: items });
  }
  var CLOTH_SLUG = { Binco: 'binco', 'Didier Sachs': 'didier_sachs', ProLaps: 'prolaps', SubUrban: 'suburban', Victim: 'victim', ZIP: 'zip', Zip: 'zip' };

  // A. Business entrance: one marker = info, buy/sell (owner, confirmed) and enter.
  function businessDoorPage(p, slug, index, name) {
    var I = window.RRInteriors, price = I && I.bizPrice ? I.bizPrice(slug) : 0;
    RP().page({ title: name, build: function () {
      var owned = price && I.bizOwned(I.bizKey(slug));
      var items = [{ label: 'Enter ' + name, fn: function () { enterDoor({ index: index }, name); } }];
      if (price) items.push({ label: owned ? 'Ownership · sell' : 'Buy business', right: money(price), fn: function () { I.biz(slug, name); } });
      return { text: price ? (owned ? 'Owner: you. Manage stock and the till from the back office inside.' : 'For sale · ' + money(price) + '. Customers can walk in without owning it.') : 'Open to customers.', items: items };
    } });
  }

  // C. Owner-only home management (replaces the old "Home menu" marker that every visitor saw).
  function homeManage(p) {
    if (!owns(p.id)) return toast('Only the owner can manage this home', 'err');
    try { H().home(p.id); } catch (e) { try { H().menu(); } catch (e2) { } }
  }

  // ---- v23 helpers: one ENTER marker + one PROPERTY marker per building ----
  var FALLBACK = {}; // door index -> {name, fn}: buildings whose counter has no marker inside yet
  function doorMarkerFor(index) {
    var re = new RegExp('^door_.+_' + index + '$');
    return RP().points().filter(function (q) { return re.test(String(q.id || '')); })[0] || null;
  }
  function counterInside(area) { return RP().points().some(function (q) { return q.group === 'Interiors' && (q.area | 0) === (area | 0); }); }
  // Exterior service marker: hidden as soon as the building's door marker exists (the door is the one ENTER marker).
  // If there is no counter marker inside, its service is offered from the door marker instead of a second marker.
  function tryHideService(p) {
    if (p._pmHidden) return;
    var d = doorNear(p.ox != null ? p.ox : p.x, p.oy != null ? p.oy : p.y);
    if (!d) return; // no walk-in interior: this stays the single building marker (enter/info/counter)
    if (!doorMarkerFor(d.index)) return; // door marker not registered yet: try again next sweep
    if (!counterInside(d.area) && p._pmOrig) FALLBACK[d.index] = { name: p._pmName || p.label, fn: p._pmOrig };
    p._pmHidden = true; p._pmDone = true; p.when = function () { return false; };
  }
  function doorWithCounter(idx, nm, fb) {
    RP().page({ title: nm, text: 'This interior has no counter marker yet, so its service is offered here.', items: [
      { label: 'Enter ' + nm, fn: function () { enterDoor({ index: idx }, nm); } },
      { label: 'Use counter · ' + String(fb.name).replace(/ · enter.*$/, ''), fn: fb.fn }] });
  }
  // Property marker beside a door: buy / sell the business (never runs a service, never enters).
  function propertyMarker(pid, door, name, open, valid) {
    var rp = RP(); if (!rp || !rp.point) return;
    if (rp.points().some(function (q) { return q.id === pid; })) return;
    if (valid && !valid()) return;
    var bx = door.ox != null ? door.ox : door.x, by = door.oy != null ? door.oy : door.y, bz = door.oz != null ? door.oz : door.z;
    rp.point({ id: pid, x: bx + 2.4, y: by, z: bz, area: 0, fixed: true, r: 1.4, prio: 0, color: '#3ddc84', group: 'Property',
      label: name + ' · property (buy / sell)', name: name + ' property', use: open });
  }
  function bizPropertyPage(slug, name) {
    var I = window.RRInteriors; if (!I || !I.bizPrice) return toast('Business system not loaded', 'err');
    var price = I.bizPrice(slug);
    RP().page({ title: name + ' · property', build: function () {
      var owned = I.bizOwned(I.bizKey(slug));
      return { text: owned ? 'Owner: you. Income every payday; manage the till in the back office inside.' : 'For sale · ' + money(price) + '. Customers can walk in without owning it.',
        items: [{ label: owned ? 'Ownership · sell' : 'Buy business', right: money(price), fn: function () { I.biz(slug, name); } }] };
    } });
  }
  // Audit: every visible OUTSIDE marker that sits within 25 m of a building door. Should be at most 2 per door.
  function audit() {
    var pts = RP().points(), doors = []; try { doors = (A().entryExits() || []).filter(function (d) { return d && d.area && Math.abs(d.z) < 500; }); } catch (e) { }
    var out = [];
    doors.forEach(function (d) {
      var near = pts.filter(function (q) { return (q.area | 0) === 0 && !(q.when && !safeWhen(q)) && Math.hypot(q.x - d.x, q.y - d.y) < 25 && !/^atm/i.test(String(q.id)); });
      if (near.length > 2) out.push({ door: d.index, n: near.length, ids: near.map(function (q) { return q.id; }) });
    });
    return out;
  }
  function safeWhen(q) { try { return !!q.when(); } catch (e) { return true; } }

  function sweep() {
    var rp = RP(); if (!rp || !rp.points) return;
    var pts = rp.points(), area = curArea();
    var canon = pts.filter(function (q) { return q.group === 'Interiors' || q.group === 'Owner' || /^housein_/.test(q.id); });
    pts.forEach(function (p) {
      if (p._pmDone) return;
      var id = String(p.id || '');
      // B. Old SA-place bookmark markers inside interiors: hidden (they only offered Go there / GPS / Edit).
      if (/^sa_/.test(id) && (p.area | 0) > 0) { p._pmDone = true; p.when = function () { return false; }; return; }
      // A. Service buildings: outside marker becomes info/enter.
      if ((p.area | 0) === 0 && (SERVICE_IDS.test(id) || isShopId(id) || /^cloth_/.test(id))) {
        if (p._pmSvc) { tryHideService(p); return; }
        p._pmSvc = true; p._pmOrig = p.use; p._pmName = p.label;
        if (/^cloth_/.test(id)) { var b = (p.label || '').split(' clothing')[0]; p._pmSlug = CLOTH_SLUG[b] || null; p.label = b + ' · enter / info'; }
        else p.label = p.label + ' · enter / info';
        p.use = function () { outsidePage(p); }; tryHideService(p); return;
      }
      // A. Business entrances: merge the door and the "For sale" listing into one marker.
      var m = /^door_(.+)_(\d+)$/.exec(id);
      if (m) {
        p._pmDone = true; var nm = (p.label || '').replace(/^Enter /, '').replace(/ · enter.*$/, ''), slug = m[1], idx = +m[2];
        p.label = 'Enter / exit · ' + nm; p.prio = 1;
        p.use = function () { var fb = FALLBACK[idx]; if (fb) return doorWithCounter(idx, nm, fb); enterDoor({ index: idx }, nm); };
        propertyMarker('bizprop_' + slug + '_' + idx, p, nm, function () { return bizPropertyPage(slug, nm); }, function () { var I = window.RRInteriors; return !!(I && I.bizPrice && I.bizPrice(slug)); });
        return;
      }
      if (/^bizsale_/.test(id)) { p._pmDone = true; p.when = function () { return false; }; return; }
      // A. Houses: the house_ door marker already offers buy / sell / enter; the extra sale sign is a duplicate.
      if (/^sale_/.test(id)) { p._pmDone = true; p.when = function () { return false; }; return; }
      // Gas stations: outside marker = enter the store + business ownership (pumps stay at the pumps).
      if (/^gas_\d+$/.test(id)) {
        p._pmDone = true; var go = p.use, gname = (p.label || '').replace(/^Enter store · /, '');
        p.label = 'Enter / exit · ' + gname + ' store'; p.use = function () { try { RP().close(); } catch (e) { } go(); };
        propertyMarker('gasprop_' + id, p, gname, function () { return bizPropertyPage('24_7', '24/7 stores'); }, function () { var I = window.RRInteriors; return !!(I && I.bizPrice && I.bizPrice('24_7')); });
        return;
      }
      // C. Home management inside: owner only, one marker.
      var hm = /^housein_(.+)$/.exec(id);
      if (hm) {
        p._pmDone = true; var hid = hm[1], w = p.when, prop = null; try { prop = H().prop(hid); } catch (e) { }
        p.group = 'Owner'; p.prio = 1; p.color = '#b388ff';
        p.label = 'Manage home (owner) · ' + (prop ? prop.name : hid);
        p.when = function () { return owns(hid) && (!w || w()); };
        var ou = p.use; p.use = function () { if (!owns(hid)) return toast('Only the owner can manage this home', 'err'); ou(); }; return;
      }
      // Custom markers sitting on top of a home/interior marker (duplicates): hidden, never deleted.
      if (p.custom && (p.area | 0) > 0 && /home|house/i.test(p.label || '')) {
        var dup = canon.some(function (q) { return (q.area | 0) === (p.area | 0) && Math.hypot(q.x - p.x, q.y - p.y) < 3; });
        if (dup) { p._pmDone = true; p.when = function () { return false; }; p.label = p.label + ' (hidden duplicate)'; }
      }
    });
  }

  (function hook(n) {
    var rp = RP(); if (!rp || !rp.point) { if (n < 120) setTimeout(function () { hook(n + 1); }, 500); return; }
    sweep(); setInterval(sweep, 2000);
    window.RRPropertyMarkers = { version: '1.1', sweep: sweep, owns: owns, audit: audit };
    (function term(k) {
      var T = window.RRTerminal; if (!T || !T.cmd) { if (k < 60) setTimeout(function () { term(k + 1); }, 1000); return; }
      T.cmd(['markeraudit', 'maudit'], 'markeraudit', 'List buildings with more than 2 markers outside (enter + property)', function () {
        var r = audit(); if (!r.length) return T.print('OK: no building has more than 2 outside markers.', 'ok');
        r.forEach(function (x) { T.print('door ' + x.door + ': ' + x.n + ' markers · ' + x.ids.join(', '), 'err'); });
      });
    })(0);
  })(0);
})();
