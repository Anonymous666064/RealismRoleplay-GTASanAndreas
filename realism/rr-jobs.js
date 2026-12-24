/* RealismRoleplay · Jobs v1.0 (v14)
 * SA-MP roleplay style job system that plugs into the roleplay core (RRRP).
 * - Job Center at every City Hall, plus a headquarters marker for each job (walk in, press \ ).
 * - Join one job at a time, go on duty, get the job vehicle, run missions (checkpoint routes), quit.
 * - Per-job skill level 1 to 5 (more missions = more pay), salary on every payday while you worked.
 * - Licence and RP-level requirements, like SA-MP RP servers.
 * Jobs: bus driver, trucker, taxi, pizza boy, courier, garbage collector, street sweeper, mechanic,
 *       paramedic, firefighter, police officer, farmer, lumberjack, miner, fisherman, pilot,
 *       security (cash transport), detective, ice cream vendor.
 * F6 › Jobs.  Terminal: job [list|join <id>|quit|duty|start|stop|car|status]
 * Single-player: there are no other players, so "calls" are generated missions.
 */
(function () {
  'use strict';
  if (window.RRJobs) return;
  var R = function () { return window.RRUI; };
  var A = function () { return window.__WG_API; };
  var RP = function () { return window.RRRP; };

  function boot(n) {
    if (!window.RRRP || !window.RRUI) { if (n < 120) setTimeout(function () { boot(n + 1); }, 500); return; }
    init();
  }

  function init() {
    var rp = RP(), toast = rp.toast, money = rp.money;
    function D() { var d = rp.data(); if (!d.jobs || typeof d.jobs !== 'object') d.jobs = {}; return d; }
    function loc(key, fb) { try { var l = R().findLoc(key); if (l && isFinite(l.x)) return { x: l.x, y: l.y, z: l.z }; } catch (e) { } return fb; }

    // ------------------------------------------------------------------ job table
    // kind: route = visit checkpoints spread around town; site = work spots around the HQ; fly = airport to airport
    var JOBS = [
      { id: 'bus', name: 'Bus Driver', hq: { x: 1752, y: -1894, z: 13.5 }, veh: 431, lic: ['driver'], lvl: 1, kind: 'route', n: 6, pay: 55, salary: 250, radius: 1600, verb: 'Bus stop' },
      { id: 'trucker', name: 'Trucker', hq: { x: 2760, y: -2440, z: 13.6 }, veh: 403, lic: ['driver', 'truck'], lvl: 2, kind: 'route', n: 1, far: true, pay: 1400, salary: 400, radius: 6000, verb: 'Deliver cargo to' },
      { id: 'taxi', name: 'Taxi Driver', hq: { x: 1780, y: -1930, z: 13.5 }, veh: 420, lic: ['driver'], lvl: 1, kind: 'route', n: 2, pay: 160, salary: 200, radius: 1800, verb: 'Fare', fare: true },
      { id: 'pizza', name: 'Pizza Boy', hq: { x: 2101, y: -1800, z: 13.6 }, veh: 448, lic: [], lvl: 1, kind: 'route', n: 3, pay: 70, salary: 120, radius: 900, verb: 'Deliver pizza to' },
      { id: 'courier', name: 'Courier / Mail', hq: { x: 1640, y: -1520, z: 13.5 }, veh: 498, lic: ['driver'], lvl: 1, kind: 'route', n: 4, pay: 90, salary: 180, radius: 1400, verb: 'Drop parcel at' },
      { id: 'trash', name: 'Garbage Collector', hq: { x: 2180, y: -1985, z: 13.6 }, veh: 408, lic: ['driver'], lvl: 1, kind: 'route', n: 6, pay: 60, salary: 220, radius: 1300, verb: 'Bins at' },
      { id: 'sweeper', name: 'Street Sweeper', hq: { x: 1625, y: -1890, z: 13.5 }, veh: 574, lic: [], lvl: 1, kind: 'route', n: 6, pay: 40, salary: 150, radius: 900, verb: 'Sweep' },
      { id: 'icecream', name: 'Ice Cream Vendor', hq: { x: 1858, y: -1860, z: 13.5 }, veh: 423, lic: ['driver'], lvl: 1, kind: 'route', n: 5, pay: 50, salary: 120, radius: 1100, verb: 'Sell ice cream at' },
      { id: 'mechanic', name: 'Mechanic', hq: { x: 1040, y: -1030, z: 32.1 }, veh: 525, lic: ['driver'], lvl: 1, kind: 'route', n: 1, pay: 260, salary: 260, radius: 1700, verb: 'Broken-down car at', perk: 'Repair your own vehicle for free (F6 › Jobs)' },
      { id: 'medic', name: 'Paramedic', hq: { x: 1182, y: -1310, z: 13.6 }, veh: 416, lic: ['driver'], lvl: 2, kind: 'route', n: 1, pay: 320, salary: 450, radius: 1600, verb: 'Patient at', back: true, perk: 'Heal yourself for free (F6 › Jobs)' },
      { id: 'fire', name: 'Firefighter', hq: { x: 1750, y: -1450, z: 13.5 }, veh: 407, lic: ['driver'], lvl: 2, kind: 'route', n: 1, pay: 340, salary: 450, radius: 1600, verb: 'Fire reported at' },
      { id: 'police', name: 'Police Officer (LSPD)', hq: loc('lspd', { x: 1553, y: -1675, z: 16.2 }), veh: 596, skin: 'lapd1', lic: ['driver', 'weapon'], lvl: 3, kind: 'route', n: 1, pay: 380, salary: 600, radius: 1700, verb: 'Respond to call at', perk: 'LSPD uniform and weapons while on duty' },
      { id: 'farmer', name: 'Farmer', hq: { x: -60, y: -30, z: 3.1 }, veh: 532, lic: [], lvl: 1, kind: 'site', n: 8, spread: 120, pay: 35, salary: 160, verb: 'Harvest field' },
      { id: 'lumber', name: 'Lumberjack', hq: { x: -1960, y: -2440, z: 30.6 }, veh: 455, lic: ['driver'], lvl: 1, kind: 'site', n: 6, spread: 140, pay: 60, salary: 180, verb: 'Cut trees', onFoot: true },
      { id: 'miner', name: 'Miner', hq: { x: 620, y: 860, z: -42 }, veh: 406, lic: [], lvl: 1, kind: 'site', n: 6, spread: 90, pay: 70, salary: 200, verb: 'Mine rock', onFoot: true },
      { id: 'fisher', name: 'Fisherman', hq: { x: 383, y: -2060, z: 7.8 }, veh: 453, lic: ['boat', 'fishing'], lvl: 2, kind: 'sea', n: 4, pay: 120, salary: 150, verb: 'Fishing spot' },
      { id: 'pilot', name: 'Pilot', hq: { x: 1960, y: -2380, z: 13.5 }, veh: 593, lic: ['pilot'], lvl: 3, kind: 'fly', n: 1, pay: 2600, salary: 700, verb: 'Fly to' },
      { id: 'security', name: 'Security (cash transport)', hq: { x: 1470, y: -1020, z: 26.8 }, veh: 428, lic: ['driver', 'weapon'], lvl: 2, kind: 'banks', n: 3, pay: 240, salary: 450, verb: 'Collect cash at' },
      { id: 'detective', name: 'Private Detective', hq: { x: 1490, y: -1765, z: 18.8 }, veh: 0, lic: [], lvl: 2, kind: 'route', n: 3, pay: 150, salary: 300, radius: 1500, verb: 'Find a clue at', onFoot: true }
    ];
    var AIRPORTS = [
      { name: 'Los Santos Intl', x: 1960, y: -2380, z: 13.5 }, { name: 'San Fierro Intl', x: -1350, y: -250, z: 14.1 },
      { name: 'Las Venturas Airport', x: 1480, y: 1600, z: 10.8 }, { name: 'Verdant Meadows', x: 414, y: 2533, z: 16.5 }
    ];
    var JOBCENTERS = [
      { id: 'jc_ls', name: 'Job Center (LS City Hall)', x: 1488, y: -1760, z: 18.8 }, { id: 'jc_sf', name: 'Job Center (SF City Hall)', x: -2760, y: 382, z: 6.3 },
      { id: 'jc_lv', name: 'Job Center (LV City Hall)', x: 2394, y: 2472, z: 10.8 }
    ];
    function J(id) { return JOBS.find(function (j) { return j.id === id; }); }
    function st(id) { var d = D(); var s = d.jobs[id]; if (!s || typeof s !== 'object') s = d.jobs[id] = { lvl: 1, xp: 0, done: 0, earned: 0, shift: 0 }; return s; }
    function need(l) { return l * 6; }
    function mult(id) { return 1 + 0.2 * (st(id).lvl - 1); }

    // ------------------------------------------------------------------ requirements
    function missing(j) {
      var d = D(), out = [];
      if (d.level < j.lvl) out.push('RP level ' + j.lvl);
      (j.lic || []).forEach(function (k) { if (!rp.hasLic(k)) out.push(rp.lic[k] ? rp.lic[k].name : k); });
      if (j.id === 'police') { var w = 0; try { w = A().wanted(); } catch (e) { } if (w > 0) out.push('a clean record (lose your wanted level)'); }
      return out;
    }
    function join(id) {
      var j = J(id); if (!j) return toast('Unknown job', 'err');
      var d = D();
      if (d.job === id) return toast('You already work as ' + j.name, 'warn');
      if (d.job) return toast('Quit your current job (' + J(d.job).name + ') first', 'err');
      var m = missing(j); if (m.length) return toast(j.name + ' needs: ' + m.join(', '), 'err', 5000);
      d.job = id; d.duty = false; st(id); rp.save();
      toast('You are now a ' + j.name + '. Go on duty at the HQ (F6 › Jobs › GPS to HQ).', 'ok', 5000);
      rp.refresh();
    }
    function quit() {
      var d = D(); if (!d.job) return toast('You have no job', 'warn');
      var j = J(d.job); stopMission(true); if (d.duty) offDuty(true);
      d.job = null; d.duty = false; rp.save(); toast('You quit your job as ' + (j ? j.name : 'worker'), 'ok'); rp.refresh();
    }

    // ------------------------------------------------------------------ duty + uniform + vehicle
    var prevSkin = null, jobCar = false;
    function nearHq(j) { var m = rp.me(); return m && Math.hypot(m.x - j.hq.x, m.y - j.hq.y) < 40; }
    function onDuty() {
      var d = D(), j = J(d.job); if (!j) return toast('Join a job first', 'err');
      if (d.duty) return toast('Already on duty', 'warn');
      if (!nearHq(j)) { rp.setNav({ name: j.name + ' HQ', x: j.hq.x, y: j.hq.y }); return toast('Go on duty at the ' + j.name + ' HQ. GPS set.', 'warn'); }
      d.duty = true; rp.save();
      if (j.skin) { try { prevSkin = A().skin ? A().skin() : null; } catch (e) { } R().applySkin(j.skin); }
      if (j.id === 'police') { try { A().giveWeapon(24, 70); A().giveWeapon(25, 30); A().giveWeapon(3, 1); A().setArmour(100); } catch (e) { } }
      toast('On duty: ' + j.name + '. Start a mission from F6 › Jobs.', 'ok');
      rp.refresh();
    }
    function offDuty(silent) {
      var d = D(); if (!d.duty) return; d.duty = false; stopMission(true); rp.save();
      if (prevSkin) { R().applySkin(prevSkin); prevSkin = null; }
      if (!silent) toast('Off duty', 'ok');
      rp.refresh();
    }
    function getCar() {
      var d = D(), j = J(d.job); if (!j) return toast('Join a job first', 'err');
      if (!d.duty) return toast('Go on duty first', 'err');
      if (!j.veh) return toast(j.name + ' works on foot', 'warn');
      if (!nearHq(j)) { rp.setNav({ name: j.name + ' HQ', x: j.hq.x, y: j.hq.y }); return toast('Job vehicles are handed out at the HQ. GPS set.', 'warn'); }
      var v = R().findVehicle(j.veh); if (!v) return toast('Job vehicle not available in this build', 'err');
      R().spawn(v, { drive: true }).then(function (car) { if (car) jobCar = true; });
    }

    // ------------------------------------------------------------------ missions
    var mis = null, timer = null;
    function nearbyLocs(c, radius, minD) {
      var pool = (R().LOC || []).map(function (l) { return { name: l.name, x: l.x, y: l.y, z: l.z }; });
      (rp.shops || []).forEach(function (s) { pool.push({ name: s.name, x: s.x + 6, y: s.y + 6, z: s.z }); });
      Object.keys(rp.places || {}).forEach(function (k) { var p = rp.places[k]; pool.push({ name: p.name, x: p.x + 8, y: p.y - 8, z: p.z }); });
      return pool.filter(function (l) { var d = Math.hypot(l.x - c.x, l.y - c.y); return d < radius && d > (minD || 120); });
    }
    function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var k = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[k]; a[k] = t; } return a; }
    function makeStops(j) {
      var m = rp.me() || j.hq, stops = [];
      if (j.kind === 'site') {
        for (var i = 0; i < j.n; i++) { var a = Math.random() * Math.PI * 2, r = 25 + Math.random() * j.spread; stops.push({ name: j.verb + ' #' + (i + 1), x: j.hq.x + Math.cos(a) * r, y: j.hq.y + Math.sin(a) * r, z: null }); }
        stops.push({ name: 'Drop off at ' + j.name + ' HQ', x: j.hq.x, y: j.hq.y, z: j.hq.z, end: true });
      } else if (j.kind === 'sea') {
        for (var s = 0; s < j.n; s++) stops.push({ name: j.verb + ' #' + (s + 1), x: 150 + Math.random() * 700, y: -2250 - Math.random() * 450, z: null, catchFish: true });
        stops.push({ name: 'Sell the catch at the pier', x: j.hq.x, y: j.hq.y, z: j.hq.z, end: true });
      } else if (j.kind === 'fly') {
        var opts = AIRPORTS.filter(function (p) { return Math.hypot(p.x - m.x, p.y - m.y) > 800; });
        var t = opts[Math.floor(Math.random() * opts.length)] || AIRPORTS[1];
        stops.push({ name: j.verb + ' ' + t.name, x: t.x, y: t.y, z: t.z, r: 40 });
      } else if (j.kind === 'banks') {
        var b = ['bankls', 'banksf', 'banklv'].map(function (k) { return rp.places[k]; }).filter(Boolean);
        var atms = nearbyLocs(j.hq, 2500, 200);
        shuffle(atms).slice(0, j.n).forEach(function (l) { stops.push({ name: j.verb + ' ' + l.name, x: l.x, y: l.y, z: l.z }); });
        stops.push({ name: 'Deliver to ' + (b[0] ? b[0].name : 'the bank'), x: j.hq.x, y: j.hq.y, z: j.hq.z, end: true });
      } else {
        var pool = nearbyLocs(j.far ? m : j.hq, j.radius, j.far ? 1500 : 120);
        if (!pool.length) pool = nearbyLocs(m, 4000, 150);
        shuffle(pool);
        if (j.fare) { var a1 = pool[0], b1 = pool[1] || pool[0]; stops.push({ name: 'Pick up passenger at ' + a1.name, x: a1.x, y: a1.y, z: a1.z }); stops.push({ name: 'Drop passenger at ' + b1.name, x: b1.x, y: b1.y, z: b1.z }); }
        else {
          // simple nearest-neighbour ordering so routes don't zig-zag
          var left = pool.slice(0, Math.max(j.n, 1)), cur = m;
          while (left.length) { left.sort(function (p, q) { return Math.hypot(p.x - cur.x, p.y - cur.y) - Math.hypot(q.x - cur.x, q.y - cur.y); }); cur = left.shift(); stops.push({ name: j.verb + ' ' + cur.name, x: cur.x, y: cur.y, z: cur.z }); }
        }
        if (j.back) stops.push({ name: 'Bring the patient to ' + j.name + ' HQ', x: j.hq.x, y: j.hq.y, z: j.hq.z, end: true });
        if (j.id === 'bus') stops.push({ name: 'Return to the depot', x: j.hq.x, y: j.hq.y, z: j.hq.z, end: true });
      }
      return stops;
    }
    function startMission() {
      var d = D(), j = J(d.job); if (!j) return toast('Join a job first', 'err');
      if (!d.duty) return toast('Go on duty first', 'err');
      if (mis) return toast('Finish or stop the current mission first', 'warn');
      var stops = makeStops(j); if (!stops.length) return toast('No mission available here right now', 'err');
      var m = rp.me() || j.hq, dist = 0, prev = m;
      stops.forEach(function (s) { dist += Math.hypot(s.x - prev.x, s.y - prev.y); prev = s; });
      var pay = Math.round((j.pay * stops.length * (j.kind === 'route' && !j.far && !j.fare ? 1 : 1) + (j.fare || j.far ? dist * 0.25 : dist * 0.03)) * mult(j.id));
      if (j.far || j.kind === 'fly') pay = Math.round((j.pay + dist * 0.35) * mult(j.id));
      mis = { j: j, stops: stops, i: 0, pay: pay, start: Date.now(), fish: 0 };
      rp.close(); setCp(); clearInterval(timer); timer = setInterval(tick, 300);
      toast(j.name + ' mission: ' + stops.length + ' stop' + (stops.length > 1 ? 's' : '') + ' · about ' + money(pay), 'ok', 4500);
    }
    function setCp() {
      var s = mis.stops[mis.i];
      rp.point({ id: 'job_cp', x: s.x, y: s.y, z: s.z, r: s.r || 6, tall: 6, color: '#ff4040', label: s.name, when: function () { return !!mis; } });
      rp.setNav({ name: '[' + (mis.i + 1) + '/' + mis.stops.length + '] ' + s.name, x: s.x, y: s.y });
    }
    var warnedCar = 0;
    function tick() {
      if (!mis) return;
      var m = rp.me(); if (!m) return;
      var s = mis.stops[mis.i], d = Math.hypot(s.x - m.x, s.y - m.y);
      var r = (s.r || 6) + (rp.inCar() ? 6 : 0);
      if (d > r) return;
      var j = mis.j;
      if (j.veh && !j.onFoot && !rp.inCar()) { if (Date.now() - warnedCar > 5000) { warnedCar = Date.now(); toast('Get back in your ' + j.name + ' vehicle to complete the stop', 'warn'); } return; }
      if (s.catchFish) { var n = 1 + Math.floor(Math.random() * 3); mis.fish += n; rp.addItem('fish', n); toast('Caught ' + n + ' fish', 'ok'); }
      else if (j.onFoot && j.kind === 'site') toast(s.end ? 'Load delivered' : 'Done: ' + s.name, 'ok', 1500);
      mis.i++;
      if (mis.i >= mis.stops.length) return finish();
      setCp();
    }
    function finish() {
      var mm = mis; mis = null; clearInterval(timer); rp.removePoint('job_cp'); rp.setNav(null);
      var j = mm.j, s = st(j.id), mins = (Date.now() - mm.start) / 60000;
      var pay = mm.pay;
      if (mm.fish) { var inv = D().inv; var sold = Math.min(inv.fish || 0, mm.fish); inv.fish = (inv.fish || 0) - sold; pay += Math.round(sold * 45 * mult(j.id)); }
      var tip = j.fare ? Math.round(pay * Math.random() * 0.25) : 0;
      R().addCash(pay + tip, 'Job: ' + j.name);
      s.done++; s.earned += pay + tip; s.shift++; s.xp++;
      var up = '';
      if (s.lvl < 5 && s.xp >= need(s.lvl)) { s.xp -= need(s.lvl); s.lvl++; up = '\nJob skill up! ' + j.name + ' level ' + s.lvl + ' (+20% pay)'; }
      var p = R().profile; p.stats = p.stats || { jobs: 0, earned: 0 }; p.stats.jobs = (p.stats.jobs || 0) + 1; p.stats.earned = (p.stats.earned || 0) + pay + tip;
      try { rp.addNeed('energy', -6); } catch (e) { }
      rp.save();
      toast(j.name + ' mission complete: +' + money(pay + tip) + (tip ? ' (incl. ' + money(tip) + ' tip)' : '') + ' in ' + Math.max(1, Math.round(mins)) + ' min' + up, 'ok', 6000);
    }
    function stopMission(silent) {
      if (!mis) return; mis = null; clearInterval(timer); rp.removePoint('job_cp'); rp.setNav(null);
      if (!silent) toast('Mission cancelled', 'warn');
    }

    // salary: only if you actually worked since the last payday
    rp.onPayday(function (d) {
      if (!d.job) return null;
      var j = J(d.job), s = st(d.job); if (!j) return null;
      if (!s.shift) return null;
      var amt = Math.round(j.salary * mult(j.id)); s.shift = 0;
      return ['Salary (' + j.name + ', skill ' + s.lvl + ')', amt];
    });

    // ------------------------------------------------------------------ menus
    function jobInfo(j) {
      rp.page({ title: j.name, build: function () {
        var d = D(), s = st(j.id), m = missing(j), mine = d.job === j.id;
        var txt = 'Needs: ' + ((j.lic || []).map(function (k) { return rp.lic[k] ? rp.lic[k].name : k; }).concat(j.lvl > 1 ? ['RP level ' + j.lvl] : []).join(', ') || 'nothing') +
          '\nPay: about ' + money(j.pay * (j.n || 1)) + '+ per mission · salary ' + money(j.salary) + ' per payday worked' +
          (j.perk ? '\nPerk: ' + j.perk : '') + '\nYour skill: level ' + s.lvl + '/5 · ' + s.done + ' missions · earned ' + money(s.earned) +
          (m.length ? '\n\nMissing: ' + m.join(', ') : '');
        return { text: txt, items: [
          mine ? { label: 'Quit this job', fn: function () { rp.confirm('Quit', 'Quit your job as ' + j.name + '?', quit); } } : { label: 'Join this job', disabled: !!m.length || !!d.job, fn: function () { join(j.id); } },
          { label: 'GPS to HQ', fn: function () { rp.setNav({ name: j.name + ' HQ', x: j.hq.x, y: j.hq.y }); rp.close(); } }
        ] };
      } });
    }
    function jobList() {
      rp.page({ title: 'Job Center', build: function () {
        var d = D();
        return { text: d.job ? 'Current job: ' + J(d.job).name + '. Quit it before taking another.' : 'Pick a job. Some need licences (City Hall / DMV) or a higher RP level.', items: JOBS.map(function (j) {
          var m = missing(j); return { label: j.name + (d.job === j.id ? ' ✓' : ''), right: m.length ? 'locked' : 'Lv ' + st(j.id).lvl, fn: function () { jobInfo(j); } };
        }) };
      } });
    }
    function myJob() {
      var d = D();
      if (!d.job) return jobList();
      rp.page({ title: 'My job', build: function () {
        var dd = D(), j = J(dd.job); if (!j) return { text: 'No job', items: [] };
        var s = st(j.id);
        var items = [
          dd.duty ? { label: 'Go off duty', fn: function () { offDuty(); } } : { label: 'Go on duty' + (nearHq(j) ? '' : ' (at HQ)'), fn: onDuty },
          { label: mis ? 'Stop current mission' : 'Start a mission', disabled: !dd.duty, fn: function () { mis ? stopMission() : startMission(); rp.refresh(); } },
          j.veh ? { label: 'Get job vehicle (at HQ)', disabled: !dd.duty, fn: getCar } : null,
          { label: 'GPS to HQ', fn: function () { rp.setNav({ name: j.name + ' HQ', x: j.hq.x, y: j.hq.y }); rp.close(); } }
        ];
        if (j.id === 'mechanic') items.push({ label: 'Repair my vehicle (free)', disabled: !dd.duty, fn: function () { if (!rp.inCar()) return toast('Get in a vehicle first', 'err'); try { A().fixVehicle(); toast('Vehicle repaired', 'ok'); } catch (e) { toast('Repair failed', 'err'); } } });
        if (j.id === 'medic') items.push({ label: 'Heal myself (free)', disabled: !dd.duty, fn: function () { try { A().heal(); toast('Healed', 'ok'); } catch (e) { } } });
        items.push({ label: 'Job info / quit', fn: function () { jobInfo(j); } });
        items.push({ label: 'Job Center (all jobs)', fn: jobList });
        return { text: j.name + ' · skill ' + s.lvl + '/5 (' + s.xp + '/' + need(s.lvl) + ' xp)\n' + (dd.duty ? 'ON DUTY' : 'Off duty') + (mis ? ' · mission ' + (mis.i + 1) + '/' + mis.stops.length + ' · ' + money(mis.pay) : '') + '\nMissions this payday: ' + s.shift + ' · total earned ' + money(s.earned), items: items.filter(Boolean) };
      } });
    }
    rp.addMenu('Jobs', myJob, 20);
    rp.addGps(function () { var l = JOBCENTERS.map(function (c) { return { name: c.name, x: c.x, y: c.y, z: c.z }; }); JOBS.forEach(function (j) { l.push({ name: j.name + ' HQ', x: j.hq.x, y: j.hq.y, z: j.hq.z }); }); return l; });

    // ------------------------------------------------------------------ world markers
    JOBCENTERS.forEach(function (c) { rp.point({ id: c.id, x: c.x, y: c.y, z: c.z, color: '#4a8fe7', label: c.name, use: jobList }); });
    JOBS.forEach(function (j) { rp.point({ id: 'hq_' + j.id, x: j.hq.x, y: j.hq.y, z: j.hq.z, color: '#4a8fe7', label: j.name + ' HQ', use: function () { if (D().job === j.id) myJob(); else jobInfo(j); } }); });
    if (rp.items && !rp.items.fish) rp.items.fish = { name: 'Fish', price: 45, food: 15 };

    // ------------------------------------------------------------------ terminal
    (function term(n) {
      var TT = window.RRTerminal; if (!TT || !TT.cmd) { if (n < 60) setTimeout(function () { term(n + 1); }, 1000); return; }
      TT.cmd('job', 'job [list|join <id>|quit|duty|start|stop|car|status]', 'Roleplay jobs', function (a) {
        var c = (a[0] || 'status').toLowerCase(), d = D();
        if (c === 'list') return JOBS.map(function (j) { var m = missing(j); return j.id + ' · ' + j.name + (m.length ? ' (needs ' + m.join(', ') + ')' : ''); }).join('\n');
        if (c === 'join') { join((a[1] || '').toLowerCase()); return 'Job: ' + (D().job || 'none'); }
        if (c === 'quit') { quit(); return 'Done'; }
        if (c === 'duty') { d.duty ? offDuty() : onDuty(); return 'Duty: ' + (D().duty ? 'on' : 'off'); }
        if (c === 'start') { startMission(); return mis ? 'Mission started' : 'No mission'; }
        if (c === 'stop') { stopMission(); return 'Stopped'; }
        if (c === 'car') { getCar(); return 'Requested'; }
        var j = J(d.job); if (!j) return 'No job. Try: job list';
        var s = st(j.id); return j.name + ' · skill ' + s.lvl + ' · ' + (d.duty ? 'on duty' : 'off duty') + (mis ? ' · stop ' + (mis.i + 1) + '/' + mis.stops.length : '') + ' · earned ' + money(s.earned);
      });
    })(0);

    // a mission in progress doesn't survive a reload; duty does (uniform is reapplied on duty only)
    try { var d0 = D(); if (d0.duty) { d0.duty = false; rp.save(); } } catch (e) { }

    window.RRJobs = { version: '1.0', jobs: JOBS, join: join, quit: quit, onDuty: onDuty, offDuty: offDuty, start: startMission, stop: stopMission, mission: function () { return mis; }, menu: myJob, center: jobList, car: getCar };
  }
  boot(0);
})();
