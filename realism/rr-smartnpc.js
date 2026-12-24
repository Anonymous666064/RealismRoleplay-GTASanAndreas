/* Realism Roleplay – SmartNPC AI (rr-smartnpc.js)
   Persistent, schedule-driven NPC population with needs, personality, Utility AI,
   behaviour trees, state machines, reactions, professions, police/fire/EMS dispatch,
   relationships, long-term memory, L0–L3 simulation tiers and IndexedDB persistence.

   Install: copy this file to realism/ and add 'rr-smartnpc.js' to the files array in
   realism/boot.js (after 'rr-jobs.js'). Everything talks to the game through the adapter
   layer at the bottom of "ADAPTERS", so missing game hooks never crash the add-on.

   Public API:  window.SmartNPC     Terminal: npc help     Storage prefix: rrsmartnpc */
(function () {
  'use strict';
  if (window.SmartNPC) return;

  var VERSION = '1.0.0';
  var LOG = '[SmartNPC]';

  // ===========================================================================
  // 1. CONFIGURATION (defaults mirror config/*.json; user overrides in localStorage)
  // ===========================================================================
  var DEFAULT_CONFIG = {
    enabled: true,
    seed: 1337,
    population: { size: 600, maxPopulation: 5000, importantShare: 0.05, ageMin: 18, ageMax: 80 },
    tiers: {
      // separate enter/exit distances = hysteresis, in map units (≈ metres)
      L0: { enter: 90, exit: 120, intervalMs: 150, max: 40 },
      L1: { enter: 220, exit: 260, intervalMs: 700, max: 120 },
      L2: { enter: 700, exit: 800, intervalMs: 4000 },
      L3: { intervalMs: 15000, batch: 250 },
      reassignMs: 1000,
      frameBudgetMs: 2.5
    },
    ai: {
      hysteresis: 0.15,         // new activity must beat the current score by 15%
      minCommitMinutes: 20,     // game minutes before an NPC may switch voluntarily
      criticalNeed: 0.2,        // below this a need becomes an emergency
      randomness: 0.08,
      maxCatchUpSteps: 12       // activity completions simulated per compressed update
    },
    needs: {
      // value = satisfaction 0..1, decay per game hour
      hunger:  { decay: 0.055, critical: 0.2 },
      energy:  { decay: 0.040, critical: 0.15 },
      social:  { decay: 0.030, critical: 0.15 },
      fun:     { decay: 0.035, critical: 0.1 },
      hygiene: { decay: 0.025, critical: 0.15 },
      safety:  { decay: -0.08, critical: 0.3 }   // negative decay = recovers on its own
    },
    movement: { walkSpeed: 80, driveSpeed: 900, driveDistance: 400 }, // map units per game minute
    reactions: { gunshotRadius: 120, crimeRadius: 60, crashRadius: 50, playerRadius: 6, reportChance: 0.6 },
    dispatch: { maxUnitsPerIncident: 3, resolveMinutes: 25, incidentTimeoutMinutes: 240 },
    memory: { maxPerNpc: 24, decayPerDay: 0.08, forgetBelow: 0.05 },
    social: { maxActiveInteractions: 12, radius: 25 },
    death: { permadeathImportant: true, permadeathBackground: false, respawnHours: 24 },
    persistence: { enabled: true, autosaveSeconds: 60, dbName: 'rrsmartnpc', dbVersion: 1 },
    clock: { realSecondsPerGameMinute: 1 },  // only used when the game clock is unavailable
    debug: { overlay: false, logEvents: false }
  };

  var CFG_KEY = 'rrsmartnpc.cfg';
  function deepMerge(a, b) {
    var o = Array.isArray(a) ? a.slice() : {};
    Object.keys(a || {}).forEach(function (k) { o[k] = a[k]; });
    Object.keys(b || {}).forEach(function (k) {
      o[k] = (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a && typeof a[k] === 'object') ? deepMerge(a[k], b[k]) : b[k];
    });
    return o;
  }
  function readJSON(key, fb) { try { var s = localStorage.getItem(key); return s ? JSON.parse(s) : fb; } catch (e) { return fb; } }
  function writeJSON(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); return true; } catch (e) { return false; } }
  var CFG = deepMerge(DEFAULT_CONFIG, readJSON(CFG_KEY, {}));

  // ===========================================================================
  // 2. UTILITIES
  // ===========================================================================
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function now() { return (window.performance && performance.now) ? performance.now() : Date.now(); }
  function dist2(a, b) { var dx = a.x - b.x, dy = a.y - b.y; return dx * dx + dy * dy; }
  function dist(a, b) { return Math.sqrt(dist2(a, b)); }
  function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  var rng = mulberry32(CFG.seed);
  function rand(a, b) { return a + (b - a) * rng(); }
  function pick(arr) { return arr[Math.floor(rng() * arr.length)]; }
  function weighted(obj) { var tot = 0, k; for (k in obj) tot += obj[k]; var r = rng() * tot; for (k in obj) { r -= obj[k]; if (r <= 0) return k; } return k; }
  var idSeq = 0;
  function uid(p) { idSeq++; return p + Date.now().toString(36) + idSeq.toString(36); }
  function ok(data) { return { ok: true, data: data }; }
  function fail(msg) { return { ok: false, error: String(msg) }; }
  function safe(fn, fb) { try { return fn(); } catch (e) { return fb; } }
  function diag(msg) { safe(function () { window.RRCore && window.RRCore.diag && window.RRCore.diag.asset && window.RRCore.diag.asset('rr-smartnpc.js', msg); }); }
  function clockStr(min) { min = ((Math.floor(min) % 1440) + 1440) % 1440; return ('0' + Math.floor(min / 60)).slice(-2) + ':' + ('0' + (min % 60)).slice(-2); }
  function hourOf(abs) { return Math.floor((((abs % 1440) + 1440) % 1440) / 60); }

  // ===========================================================================
  // 3. STATIC DATA: professions, schedules, activities, places, names
  // ===========================================================================
  var PROFESSIONS = {
    unemployed:   { label: 'Unemployed', work: null, schedule: 'unemployed', income: 0 },
    office:       { label: 'Office worker', work: 'office', schedule: 'day', income: 3 },
    shopkeeper:   { label: 'Shopkeeper', work: 'shop', schedule: 'day', income: 2 },
    mechanic:     { label: 'Mechanic', work: 'garage', schedule: 'day', income: 2.5 },
    construction: { label: 'Construction worker', work: 'construction', schedule: 'early', income: 2.5 },
    cook:         { label: 'Cook', work: 'restaurant', schedule: 'evening', income: 2 },
    bartender:    { label: 'Bartender', work: 'bar', schedule: 'night', income: 2 },
    taxi:         { label: 'Taxi driver', work: 'roam', schedule: 'evening', income: 2, drives: true },
    doctor:       { label: 'Doctor', work: 'hospital', schedule: 'day', income: 5 },
    police:       { label: 'Police officer', work: 'police_station', schedule: 'shift', income: 3.5, responder: 'police', drives: true },
    firefighter:  { label: 'Firefighter', work: 'fire_station', schedule: 'shift', income: 3.5, responder: 'fire', drives: true },
    paramedic:    { label: 'Paramedic', work: 'hospital', schedule: 'shift', income: 3, responder: 'ems', drives: true },
    student:      { label: 'Student', work: 'school', schedule: 'student', income: 0 },
    retired:      { label: 'Retired', work: null, schedule: 'retired', income: 1 }
  };
  var PROFESSION_WEIGHTS = { unemployed: 8, office: 16, shopkeeper: 9, mechanic: 6, construction: 8, cook: 6, bartender: 4, taxi: 5, doctor: 2, police: 7, firefighter: 3, paramedic: 3, student: 10, retired: 8 };

  // schedule blocks: [startHour, endHour, activity]  (end may wrap past midnight)
  var SCHEDULES = {
    day:        [[23, 7, 'sleep'], [9, 17, 'work']],
    early:      [[21, 5, 'sleep'], [6, 14, 'work']],
    evening:    [[2, 10, 'sleep'], [14, 22, 'work']],
    night:      [[8, 16, 'sleep'], [20, 4, 'work']],
    shift:      [[0, 7, 'sleep'], [8, 18, 'work']],
    student:    [[23, 7, 'sleep'], [8, 15, 'work']],
    unemployed: [[1, 10, 'sleep']],
    retired:    [[22, 7, 'sleep']]
  };

  // need effects are per game hour while the activity runs
  var ACTIVITIES = {
    sleep:     { place: 'home', state: 'sleeping', minutes: [360, 540], effects: { energy: 0.14, hunger: -0.02 }, base: 1.0 },
    eat:       { place: ['restaurant', 'home', 'shop'], state: 'idle', minutes: [25, 50], effects: { hunger: 1.2 }, base: 1.0 },
    work:      { place: 'work', state: 'working', minutes: [120, 240], effects: { fun: -0.03, energy: -0.02 }, base: 1.0 },
    socialize: { place: ['park', 'bar', 'home'], state: 'talking', minutes: [30, 90], effects: { social: 0.6, fun: 0.2 }, base: 0.8 },
    leisure:   { place: ['park', 'gym', 'bar'], state: 'idle', minutes: [40, 120], effects: { fun: 0.45, energy: -0.03 }, base: 0.8 },
    shop:      { place: 'shop', state: 'idle', minutes: [15, 40], effects: { fun: 0.1 }, base: 0.5 },
    wash:      { place: 'home', state: 'idle', minutes: [15, 30], effects: { hygiene: 2.0 }, base: 0.9 },
    idle:      { place: null, state: 'idle', minutes: [10, 30], effects: {}, base: 0.15 },
    flee:      { place: 'home', state: 'fleeing', minutes: [10, 20], effects: { safety: 0.6 }, base: 0, special: true },
    respond:   { place: 'incident', state: 'responding', minutes: [15, 40], effects: {}, base: 0, special: true },
    report:    { place: null, state: 'waiting', minutes: [2, 4], effects: {}, base: 0, special: true }
  };
  // which need each voluntary activity satisfies (for urgency)
  var ACTIVITY_NEED = { sleep: 'energy', eat: 'hunger', socialize: 'social', leisure: 'fun', wash: 'hygiene', shop: 'fun' };

  // Approximate San Andreas anchor points (map units). Edit config/places.json to refine.
  var DISTRICTS = [
    { id: 'ls_downtown', city: 'LS', x: 1480, y: -1740, r: 260 },
    { id: 'ls_ganton', city: 'LS', x: 2420, y: -1680, r: 220 },
    { id: 'ls_idlewood', city: 'LS', x: 2050, y: -1750, r: 200 },
    { id: 'ls_vinewood', city: 'LS', x: 1000, y: -1000, r: 260 },
    { id: 'ls_santa_maria', city: 'LS', x: 400, y: -1800, r: 220 },
    { id: 'sf_downtown', city: 'SF', x: -1900, y: 600, r: 280 },
    { id: 'sf_doherty', city: 'SF', x: -2050, y: 150, r: 220 },
    { id: 'lv_strip', city: 'LV', x: 2040, y: 1500, r: 300 },
    { id: 'lv_north', city: 'LV', x: 2300, y: 2300, r: 260 }
  ];
  var FIXED_PLACES = [
    { id: 'lspd', type: 'police_station', name: 'LSPD Pershing Square', x: 1555, y: -1675, z: 16 },
    { id: 'sfpd', type: 'police_station', name: 'SFPD', x: -1605, y: 710, z: 13 },
    { id: 'lvpd', type: 'police_station', name: 'LVPD', x: 2287, y: 2432, z: 10 },
    { id: 'ls_allsaints', type: 'hospital', name: 'All Saints General', x: 1172, y: -1323, z: 15 },
    { id: 'ls_countygen', type: 'hospital', name: 'County General', x: 2034, y: -1404, z: 17 },
    { id: 'sf_hospital', type: 'hospital', name: 'SF Medical Center', x: -2655, y: 640, z: 14 },
    { id: 'lv_hospital', type: 'hospital', name: 'LV Hospital', x: 1607, y: 1820, z: 10 },
    { id: 'ls_fire', type: 'fire_station', name: 'LS Fire Station', x: 1760, y: -1450, z: 13 },
    { id: 'sf_fire', type: 'fire_station', name: 'SF Fire Station', x: -2025, y: 75, z: 28 },
    { id: 'lv_fire', type: 'fire_station', name: 'LV Fire Station', x: 1770, y: 2075, z: 10 },
    { id: 'ganton_gym', type: 'gym', name: 'Ganton Gym', x: 2229, y: -1721, z: 13 },
    { id: 'pershing_park', type: 'park', name: 'Pershing Square', x: 1480, y: -1740, z: 13 },
    { id: 'glen_park', type: 'park', name: 'Glen Park', x: 1970, y: -1200, z: 25 },
    { id: 'tensgreens', type: 'bar', name: 'Ten Green Bottles', x: 2310, y: -1645, z: 14 }
  ];
  var GENERATED_PER_DISTRICT = { home: 40, office: 4, shop: 4, garage: 2, construction: 1, restaurant: 3, bar: 2, park: 1, gym: 1, school: 1 };

  var FIRST_M = ['Carl', 'Sean', 'Marcus', 'Luis', 'Tony', 'Darnell', 'Kevin', 'Mike', 'Andre', 'Jamal', 'Ricky', 'Victor', 'Eddie', 'Frank', 'Omar', 'Hector', 'Jerome', 'Ray', 'Dwayne', 'Paul', 'Chris', 'Tyrone', 'Manny', 'Jake'];
  var FIRST_F = ['Kendl', 'Denise', 'Maria', 'Tasha', 'Lisa', 'Keisha', 'Rosa', 'Angela', 'Monique', 'Sarah', 'Nina', 'Carmen', 'Jasmine', 'Tina', 'Gloria', 'Erica', 'Brenda', 'Alicia', 'Vanessa', 'Kim'];
  var LAST = ['Johnson', 'Harris', 'Lopez', 'Garcia', 'Williams', 'Brown', 'Davis', 'Martinez', 'Wilson', 'Moore', 'Taylor', 'Thomas', 'Jackson', 'White', 'Clark', 'Lewis', 'Walker', 'Young', 'Hall', 'Allen', 'Ramirez', 'King', 'Scott', 'Green'];
  var TRAITS = ['aggression', 'friendliness', 'confidence', 'fearfulness', 'awareness', 'sociability', 'patience', 'risk_tolerance', 'conscientiousness', 'curiosity'];
  var NEEDS = Object.keys(DEFAULT_CONFIG.needs);
  var MODELS = { m: ['male01', 'bmyst', 'wmybu', 'hmyst', 'bmydj', 'wmygol1'], f: ['bfyst', 'wfyst', 'hfyst', 'bfori', 'wfyri'] };

  // ===========================================================================
  // 4. EVENT BUS
  // ===========================================================================
  var EVENT_TYPES = ['NPC_CREATED', 'NPC_SPAWNED', 'NPC_DESPAWNED', 'NPC_WOKE_UP', 'NPC_LEFT_HOME', 'NPC_ARRIVED_AT_WORK', 'NPC_STARTED_WORK', 'NPC_FINISHED_WORK', 'NPC_CHANGED_ACTIVITY', 'NPC_NEEDS_CHANGED', 'NPC_MET_PLAYER', 'NPC_INTERACTION_COMPLETED', 'NPC_RELATIONSHIP_CHANGED', 'NPC_MEMORY_CREATED', 'NPC_REPORTED_INCIDENT', 'NPC_DIED', 'NPC_TIER_CHANGED', 'INCIDENT_CREATED', 'INCIDENT_ASSIGNED', 'UNIT_DISPATCHED', 'UNIT_ARRIVED', 'INCIDENT_RESOLVED', 'ROUTE_FAILED', 'VEHICLE_ASSIGNED', 'WORLD_WEATHER_CHANGED', 'WORLD_TIME_CHANGED', 'STIMULUS'];
  var Bus = (function () {
    var subs = {}, queue = [], history = [], counts = {};
    function on(type, fn) { (subs[type] = subs[type] || []).push(fn); return function () { off(type, fn); }; }
    function off(type, fn) { var l = subs[type]; if (l) { var i = l.indexOf(fn); if (i >= 0) l.splice(i, 1); } }
    function make(e) {
      return { event_id: e.event_id || uid('ev'), event_type: String(e.event_type || e.type), simulation_timestamp: e.simulation_timestamp != null ? e.simulation_timestamp : Clock.abs(), source_id: e.source_id || null, target_id: e.target_id || null, position: e.position || null, location_id: e.location_id || null, payload: e.payload || {}, priority: e.priority || 0 };
    }
    function publish(e, immediate) { var ev = make(e); if (immediate) dispatch(ev); else queue.push(ev); return ev; }
    function dispatch(ev) {
      counts[ev.event_type] = (counts[ev.event_type] || 0) + 1;
      history.push(ev); if (history.length > 200) history.shift();
      if (CFG.debug.logEvents) console.log(LOG, ev.event_type, ev.source_id || '', ev.payload);
      [ev.event_type, '*'].forEach(function (t) { (subs[t] || []).slice().forEach(function (fn) { try { fn(ev); } catch (err) { console.warn(LOG, 'listener error', t, err); } }); });
    }
    function flush(max) { queue.sort(function (a, b) { return b.priority - a.priority; }); var n = 0; while (queue.length && n < (max || 200)) { dispatch(queue.shift()); n++; } return n; }
    return { on: on, off: off, publish: publish, flush: flush, history: function () { return history.slice(); }, counts: function () { return Object.assign({}, counts); }, pending: function () { return queue.length; } };
  })();

  // ===========================================================================
  // 5. ADAPTERS (all game calls live here; replace any with SmartNPC.setAdapter)
  // ===========================================================================
  function gameApi() { return safe(function () { return window.__WG_API || null; }, null); }
  function rrui() { return window.RRUI || null; }
  var Adapters = {
    clock: {
      gameMinutes: function () { var a = gameApi(); var t = safe(function () { return a && a.isStarted && a.isStarted() && typeof a.time === 'function' ? a.time() : null; }, null); return (typeof t === 'number' && isFinite(t)) ? t : null; },
      isPaused: function () {
        if (document.hidden) return true;
        var a = gameApi(); if (a && a.isStarted && !safe(function () { return a.isStarted(); }, false)) return true;
        if (a && a.isPaused && safe(function () { return a.isPaused(); }, false)) return true;
        var R = rrui(); var top = R && R.top ? safe(function () { return R.top(); }, null) : null;
        return !!(top && /pause|start|chars/.test(String(top)));
      }
    },
    world: {
      playerPosition: function () {
        var R = rrui(); var p = R && R.playerMap ? safe(function () { return R.playerMap(); }, null) : null;
        if (p && isFinite(p.x) && isFinite(p.y)) return { x: p.x, y: p.y, z: p.z || 0 };
        var a = gameApi(); p = a && a.position ? safe(function () { return a.position(); }, null) : null;
        return (p && isFinite(p.x) && isFinite(p.z)) ? { x: p.x, y: -p.z, z: p.y || 0 } : null; // sim (y up) -> map (x, -z)
      },
      weather: function () { var a = gameApi(); return a && a.weather ? safe(function () { return a.weather(); }, null) : null; },
      wanted: function () { var a = gameApi(); return a && a.wanted ? safe(function () { return a.wanted(); }, 0) : 0; },
      playerInCar: function () { var a = gameApi(); return a && a.inCar ? !!safe(function () { return a.inCar(); }, false) : false; }
    },
    character: {
      // The base game has no "spawn a ped" call, but it does expose its own street pedestrians
      // (__WG_API.rrPedsNear). A SmartNPC near the player "takes over" the nearest free street ped:
      // that ped then carries the NPC's name, job, needs and memory. Handle = { pedId, model }.
      // Native peds walk on their own; SmartNPC reads their position but can't steer them.
      _bound: {}, _cache: null, _cacheAt: 0,
      _peds: function () {
        var C = Adapters.character, t = now();
        if (C._cache && t - C._cacheAt < 250) return C._cache;
        var a = gameApi(); var list = (a && typeof a.rrPedsNear === 'function') ? safe(function () { return a.rrPedsNear(400); }, null) : null;
        C._cache = Array.isArray(list) ? list : []; C._cacheAt = t; return C._cache;
      },
      _find: function (pedId) { var L = Adapters.character._peds(); for (var i = 0; i < L.length; i++) if (L[i].id === pedId) return L[i]; return null; },
      spawn: function (npc) {
        var C = Adapters.character, L = C._peds(); if (!L.length) return null;
        var best = null, bd = 1e12;
        for (var i = 0; i < L.length; i++) {
          var q = L[i]; if (C._bound[q.id] || q.cuffed) continue;
          var m = { x: q.x, y: -q.z }, d = (m.x - npc.pos.x) * (m.x - npc.pos.x) + (m.y - npc.pos.y) * (m.y - npc.pos.y);
          if (d < bd) { bd = d; best = q; }
        }
        if (!best || Math.sqrt(bd) > CFG.tiers.L0.exit) return null;
        C._bound[best.id] = npc.id;
        npc.pos.x = best.x; npc.pos.y = -best.z; npc.pos.z = best.y;
        return { pedId: best.id, model: best.model, native: true };
      },
      despawn: function (npc, handle) { if (handle && handle.pedId != null) delete Adapters.character._bound[handle.pedId]; },
      moveTo: function (npc, handle, target, running) { /* native street peds can't be steered from add-ons */ },
      position: function (npc, handle) {
        if (!handle || handle.pedId == null) return null;
        var q = Adapters.character._find(handle.pedId);
        if (!q) { handle.lost = true; return null; }
        handle.down = !!q.down; handle.cuffed = !!q.cuffed;
        return { x: q.x, y: -q.z, z: q.y };
      },
      animate: function (npc, handle, anim) { },
      isAlive: function (npc, handle) { return true; }, // a ped that vanished is unbound, not killed (it may just have streamed out)
      reset: function () { Adapters.character._bound = {}; Adapters.character._cache = null; }
    },
    vehicle: {
      request: function (npc, type) { return null; },          // hook up to rr-vehicle-system when ready
      release: function (npc, vehicle) {}
    },
    navigation: {
      // Straight-line fallback. A road/ped router can replace this.
      route: function (from, to, mode) { return { points: [from, to], length: dist(from, to), mode: mode, valid: true }; }
    },
    ui: {
      toast: function (msg) { var R = rrui(); if (R && R.toast) safe(function () { R.toast(msg); }); }
    }
  };

  // ===========================================================================
  // 6. SIMULATION CLOCK (absolute game minutes since first boot)
  // ===========================================================================
  var Clock = (function () {
    var abs = readJSON('rrsmartnpc.clock', null) || 8 * 60, lastGame = null, lastReal = now(), paused = false, scale = 1;
    function tick() {
      var real = now(), realDt = Math.min(1000, real - lastReal); lastReal = real;
      if (paused || Adapters.clock.isPaused()) { lastGame = Adapters.clock.gameMinutes(); return 0; }
      var g = Adapters.clock.gameMinutes(), d;
      if (g != null) {
        if (lastGame == null) { lastGame = g; var dayStart = Math.floor(abs / 1440) * 1440; abs = dayStart + g; if (abs < dayStart) abs += 1440; return 0; }
        d = g - lastGame; if (d < -720) d += 1440; else if (d > 720 || d < 0) { d = 0; abs = Math.floor(abs / 1440) * 1440 + g; Bus.publish({ event_type: 'WORLD_TIME_CHANGED', payload: { to: g } }); }
        lastGame = g;
      } else d = (realDt / 1000) / Math.max(0.01, CFG.clock.realSecondsPerGameMinute);
      d *= scale; abs += d; return d;
    }
    return {
      tick: tick, abs: function () { return abs; }, set: function (v) { abs = v; }, minuteOfDay: function () { return ((abs % 1440) + 1440) % 1440; },
      hour: function () { return hourOf(abs); }, day: function () { return Math.floor(abs / 1440); },
      pause: function () { paused = true; }, resume: function () { paused = false; lastReal = now(); }, isPaused: function () { return paused; },
      setScale: function (s) { scale = clamp(+s || 1, 0, 100); }, scale: function () { return scale; }
    };
  })();

  // ===========================================================================
  // 7. PLACES + SPATIAL GRID
  // ===========================================================================
  var Places = { byId: {}, byType: {}, list: [] };
  function addPlace(p) { if (Places.byId[p.id]) return; p.z = p.z || 13; Places.byId[p.id] = p; (Places.byType[p.type] = Places.byType[p.type] || []).push(p); Places.list.push(p); }
  function buildPlaces() {
    var prng = mulberry32(CFG.seed ^ 0x9e3779b9);
    FIXED_PLACES.forEach(function (p) { addPlace(Object.assign({}, p)); });
    (CFG.extraPlaces || []).forEach(function (p) { addPlace(Object.assign({}, p)); });
    DISTRICTS.forEach(function (d) {
      Object.keys(GENERATED_PER_DISTRICT).forEach(function (type) {
        for (var i = 0; i < GENERATED_PER_DISTRICT[type]; i++) {
          var ang = prng() * Math.PI * 2, rr = Math.sqrt(prng()) * d.r;
          addPlace({ id: d.id + '_' + type + '_' + i, type: type, district: d.id, city: d.city, name: type + ' ' + (i + 1) + ' (' + d.id + ')', x: Math.round(d.x + Math.cos(ang) * rr), y: Math.round(d.y + Math.sin(ang) * rr), z: 13 });
        }
      });
    });
    Places.list.forEach(function (p) { if (!p.district) p.district = nearestDistrict(p).id; if (!p.city) p.city = nearestDistrict(p).city; });
  }
  function nearestDistrict(pos) { var best = DISTRICTS[0], bd = Infinity; DISTRICTS.forEach(function (d) { var dd = dist2(d, pos); if (dd < bd) { bd = dd; best = d; } }); return best; }
  function nearestPlace(type, pos, city) {
    var l = Places.byType[type] || [], best = null, bd = Infinity;
    for (var i = 0; i < l.length; i++) { if (city && l[i].city !== city) continue; var d = dist2(l[i], pos); if (d < bd) { bd = d; best = l[i]; } }
    if (!best && city) return nearestPlace(type, pos, null);
    return best;
  }
  var Grid = (function () {
    var CELL = 100, cells = {};
    function key(x, y) { return Math.floor(x / CELL) + ',' + Math.floor(y / CELL); }
    function update(npc) { var k = key(npc.pos.x, npc.pos.y); if (npc._cell === k) return; if (npc._cell && cells[npc._cell]) { var a = cells[npc._cell], i = a.indexOf(npc.id); if (i >= 0) a.splice(i, 1); } (cells[k] = cells[k] || []).push(npc.id); npc._cell = k; }
    function remove(npc) { if (npc._cell && cells[npc._cell]) { var a = cells[npc._cell], i = a.indexOf(npc.id); if (i >= 0) a.splice(i, 1); } npc._cell = null; }
    function query(pos, radius) {
      var out = [], r2 = radius * radius, x0 = Math.floor((pos.x - radius) / CELL), x1 = Math.floor((pos.x + radius) / CELL), y0 = Math.floor((pos.y - radius) / CELL), y1 = Math.floor((pos.y + radius) / CELL);
      for (var x = x0; x <= x1; x++) for (var y = y0; y <= y1; y++) { var c = cells[x + ',' + y]; if (!c) continue; for (var i = 0; i < c.length; i++) { var n = Registry.get(c[i]); if (n && n.alive && dist2(n.pos, pos) <= r2) out.push(n); } }
      return out;
    }
    return { update: update, remove: remove, query: query, clear: function () { cells = {}; } };
  })();

  // ===========================================================================
  // 8. NPC REGISTRY (persistent identity – separate from the in-world character)
  // ===========================================================================
  var Registry = (function () {
    var map = {}, list = [], dirty = {}, entityIndex = new Map();
    function add(npc) { map[npc.id] = npc; list.push(npc); dirty[npc.id] = 1; Grid.update(npc); return npc; }
    function remove(id) { var n = map[id]; if (!n) return false; delete map[id]; var i = list.indexOf(n); if (i >= 0) list.splice(i, 1); Grid.remove(n); dirty[id] = 'deleted'; return true; }
    return {
      add: add, remove: remove, get: function (id) { return map[id] || null; }, all: function () { return list; }, count: function () { return list.length; },
      markDirty: function (id) { dirty[id] = dirty[id] === 'deleted' ? 'deleted' : 1; }, takeDirty: function () { var d = dirty; dirty = {}; return d; },
      bindEntity: function (h, id) { if (h && typeof h === 'object') entityIndex.set(h, id); }, unbindEntity: function (h) { if (h && typeof h === 'object') entityIndex.delete(h); },
      byEntity: function (h) { var id = entityIndex.get(h); return id ? map[id] : null; },
      clear: function () { map = {}; list = []; dirty = {}; entityIndex = new Map(); Grid.clear(); }
    };
  })();

  function makeTraits(template) {
    var t = {}; TRAITS.forEach(function (k) { t[k] = clamp((rng() + rng() + rng()) / 3 + rand(-0.1, 0.1), 0, 1); });
    if (template && template.traits) Object.keys(template.traits).forEach(function (k) { t[k] = clamp(+template.traits[k], 0, 1); });
    return t;
  }
  function createNPCRecord(template, location) {
    template = template || {};
    if (!Places.list.length) buildPlaces(); // API used before Initialize()
    var gender = template.gender || (rng() < 0.5 ? 'm' : 'f');
    var profId = PROFESSIONS[template.profession] ? template.profession : weighted(PROFESSION_WEIGHTS);
    var age = template.age || Math.round(profId === 'student' ? rand(18, 24) : profId === 'retired' ? rand(65, CFG.population.ageMax) : rand(CFG.population.ageMin, 64));
    var anchor = location || pick(DISTRICTS);
    var home = template.homeId && Places.byId[template.homeId] ? Places.byId[template.homeId] : nearestPlace('home', { x: anchor.x + rand(-150, 150), y: anchor.y + rand(-150, 150) }, anchor.city);
    var prof = PROFESSIONS[profId], work = null;
    if (template.workplaceId && Places.byId[template.workplaceId]) work = Places.byId[template.workplaceId];
    else if (prof.work && prof.work !== 'roam') work = nearestPlace(prof.work, home, home.city);
    var needs = {}; NEEDS.forEach(function (k) { needs[k] = clamp(rand(0.5, 1), 0, 1); });
    var npc = {
      id: template.id || uid('npc_'), name: template.name || (pick(gender === 'm' ? FIRST_M : FIRST_F) + ' ' + pick(LAST)), gender: gender, age: age,
      model: template.model || pick(MODELS[gender]), profession: profId, homeId: home ? home.id : null, workId: work ? work.id : null,
      schedule: template.schedule || prof.schedule, scheduleOffset: Math.round(rand(-1, 1)), traits: makeTraits(template), needs: needs,
      money: Math.round(rand(50, 2000)), important: !!template.important || rng() < CFG.population.importantShare,
      alive: true, diedAt: null, state: 'idle', activity: 'idle', activityScore: 0, plan: null, activityStart: 0, commitUntil: 0,
      pos: home ? { x: home.x + rand(-4, 4), y: home.y + rand(-4, 4), z: home.z } : { x: anchor.x, y: anchor.y, z: 13 },
      tier: 3, lastSim: Clock.abs(), relationships: {}, memories: [], assignment: null, metPlayer: 0, createdAt: Clock.abs(), stats: { decisions: 0, incidents: 0 }
    };
    return npc;
  }

  // ===========================================================================
  // 9. STATE MACHINE (high-level physical state)
  // ===========================================================================
  var STATES = {
    idle: ['walking', 'driving', 'waiting', 'talking', 'working', 'sleeping', 'fleeing', 'responding', 'dead'],
    walking: ['idle', 'driving', 'waiting', 'talking', 'working', 'sleeping', 'fleeing', 'responding', 'dead'],
    driving: ['idle', 'walking', 'working', 'responding', 'fleeing', 'dead', 'waiting'],
    waiting: ['idle', 'walking', 'driving', 'talking', 'working', 'fleeing', 'responding', 'dead'],
    talking: ['idle', 'walking', 'driving', 'fleeing', 'responding', 'dead', 'waiting'],
    working: ['idle', 'walking', 'driving', 'fleeing', 'responding', 'dead', 'waiting'],
    sleeping: ['idle', 'walking', 'fleeing', 'responding', 'dead'],
    fleeing: ['idle', 'walking', 'driving', 'waiting', 'dead'],
    responding: ['idle', 'walking', 'driving', 'working', 'waiting', 'dead'],
    dead: []
  };
  var STATE_ANIM = { idle: 'idle_stance', walking: 'walk_civi', driving: 'car_sit', waiting: 'idle_chat', talking: 'idle_chat', working: 'work_std', sleeping: 'sleep', fleeing: 'run_scared', responding: 'run_civi', dead: 'ko_shot_front' };
  function setState(npc, s) {
    if (npc.state === s) return true;
    var allowed = STATES[npc.state] || [];
    if (allowed.indexOf(s) < 0) return false;
    npc.state = s;
    if (npc._entity) Adapters.character.animate(npc, npc._entity, STATE_ANIM[s]);
    return true;
  }

  // ===========================================================================
  // 10. BEHAVIOUR TREES (execution of multi-step activities)
  // ===========================================================================
  var BT = {
    SUCCESS: 1, FAILURE: 2, RUNNING: 3,
    seq: function (children) { return { t: 'seq', c: children }; },
    sel: function (children) { return { t: 'sel', c: children }; },
    act: function (name, args) { return { t: 'act', n: name, a: args || {} }; },
    cond: function (name, args) { return { t: 'cond', n: name, a: args || {} }; }
  };
  var BT_ACTIONS = {
    travel: function (npc, a, dt, mem) {
      var target = resolveTarget(npc, a.to); if (!target) return BT.FAILURE;
      var d = dist(npc.pos, target);
      if (d < 3) { npc.pos.x = target.x; npc.pos.y = target.y; npc.pos.z = target.z || npc.pos.z; return BT.SUCCESS; }
      var drives = d > CFG.movement.driveDistance || (PROFESSIONS[npc.profession].drives && (a.urgent || d > 150));
      setState(npc, drives ? 'driving' : (a.urgent && npc.activity !== 'respond' ? 'fleeing' : (npc.activity === 'respond' ? 'responding' : 'walking')));
      if (!mem.route) { mem.route = Adapters.navigation.route(npc.pos, target, drives ? 'vehicle' : 'foot'); if (!mem.route || !mem.route.valid) { Bus.publish({ event_type: 'ROUTE_FAILED', source_id: npc.id, payload: { to: a.to } }); return BT.FAILURE; } if (drives && npc.tier <= 1) { var v = Adapters.vehicle.request(npc, npc.profession); if (v) { mem.vehicle = v; Bus.publish({ event_type: 'VEHICLE_ASSIGNED', source_id: npc.id }); } } }
      var speed = (drives ? CFG.movement.driveSpeed : CFG.movement.walkSpeed) * (a.urgent ? 1.6 : 1);
      var step = speed * dt;
      if (npc._entity && npc.tier === 0) {
        var real = Adapters.character.position(npc, npc._entity);
        if (real && isFinite(real.x)) { npc.pos.x = real.x; npc.pos.y = real.y; npc.pos.z = real.z || npc.pos.z; }
        else moveToward(npc.pos, target, step);
        Adapters.character.moveTo(npc, npc._entity, target, !!a.urgent);
      } else moveToward(npc.pos, target, step);
      Grid.update(npc);
      if (dist(npc.pos, target) < 3) { if (mem.vehicle) { Adapters.vehicle.release(npc, mem.vehicle); mem.vehicle = null; } return BT.SUCCESS; }
      return BT.RUNNING;
    },
    perform: function (npc, a, dt, mem) {
      var act = ACTIVITIES[npc.activity];
      if (mem.left == null) { mem.left = a.minutes; setState(npc, act.state); onActivityBegin(npc); }
      applyEffects(npc, act.effects, Math.min(dt, mem.left));
      mem.left -= dt;
      return mem.left <= 0 ? BT.SUCCESS : BT.RUNNING;
    },
    report: function (npc, a, dt, mem) {
      setState(npc, 'waiting');
      if (mem.left == null) mem.left = a.minutes || 3;
      mem.left -= dt;
      if (mem.left > 0) return BT.RUNNING;
      Bus.publish({ event_type: 'NPC_REPORTED_INCIDENT', source_id: npc.id, position: a.pos, payload: { type: a.type, severity: a.severity || 1 }, priority: 5 });
      addMemory(npc, 'reported_' + a.type, 0.6, { pos: a.pos });
      return BT.SUCCESS;
    },
    handleIncident: function (npc, a, dt, mem) {
      var inc = Incidents.get(npc.assignment);
      if (!inc || inc.status === 'resolved') return BT.SUCCESS;
      setState(npc, 'working');
      if (!mem.arrived) { mem.arrived = true; Incidents.unitArrived(inc, npc); }
      inc.progress += dt; return inc.status === 'resolved' ? BT.SUCCESS : BT.RUNNING;
    }
  };
  var BT_CONDS = {
    atTarget: function (npc, a) { var t = resolveTarget(npc, a.to); return !!t && dist(npc.pos, t) < 3; },
    hasAssignment: function (npc) { return !!npc.assignment; }
  };
  function runBT(node, npc, dt, mem, path) {
    var key = path || 'r'; var m = mem[key] = mem[key] || {};
    if (node.t === 'act') return BT_ACTIONS[node.n](npc, node.a, dt, m);
    if (node.t === 'cond') return BT_CONDS[node.n](npc, node.a) ? BT.SUCCESS : BT.FAILURE;
    var i = m.i || 0;
    for (; i < node.c.length; i++) {
      var r = runBT(node.c[i], npc, dt, mem, key + '.' + i);
      if (r === BT.RUNNING) { m.i = i; return r; }
      if (node.t === 'seq' && r === BT.FAILURE) { m.i = 0; return r; }
      if (node.t === 'sel' && r === BT.SUCCESS) { m.i = 0; return r; }
      dt = 0; // remaining children start next tick with fresh time
    }
    m.i = 0; return node.t === 'seq' ? BT.SUCCESS : BT.FAILURE;
  }
  function moveToward(p, t, step) { var dx = t.x - p.x, dy = t.y - p.y, d = Math.sqrt(dx * dx + dy * dy); if (d <= step || d === 0) { p.x = t.x; p.y = t.y; p.z = t.z || p.z; } else { p.x += dx / d * step; p.y += dy / d * step; } }
  function resolveTarget(npc, to) {
    if (!to) return null;
    if (typeof to === 'object') return to;
    if (to === 'home') return Places.byId[npc.homeId];
    if (to === 'work') { if (PROFESSIONS[npc.profession].work === 'roam') { if (!npc._roam || dist(npc.pos, npc._roam) < 5) npc._roam = randomPoint(npc); return npc._roam; } return Places.byId[npc.workId]; }
    if (to === 'incident') { var inc = Incidents.get(npc.assignment); return inc ? inc.pos : null; }
    return Places.byId[to] || null;
  }
  function randomPoint(npc) { var d = nearestDistrict(npc.pos); var a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * d.r; return { x: d.x + Math.cos(a) * r, y: d.y + Math.sin(a) * r, z: 13 }; }

  function buildPlan(npc, activity, extra) {
    var act = ACTIVITIES[activity], minutes = Math.round(rand(act.minutes[0], act.minutes[1]));
    var target = extra && extra.target ? extra.target : choosePlace(npc, act.place);
    if (activity === 'respond') return BT.seq([BT.act('travel', { to: 'incident', urgent: true }), BT.act('handleIncident')]);
    if (activity === 'report') return BT.seq([BT.act('report', { type: extra.type, pos: extra.pos, severity: extra.severity, minutes: minutes })]);
    if (activity === 'flee') return BT.seq([BT.act('travel', { to: extra && extra.away ? extra.away : 'home', urgent: true }), BT.act('perform', { minutes: minutes })]);
    if (!target) return BT.seq([BT.act('perform', { minutes: minutes })]);
    return BT.seq([BT.sel([BT.cond('atTarget', { to: target }), BT.act('travel', { to: target })]), BT.act('perform', { minutes: minutes })]);
  }
  function choosePlace(npc, place) {
    if (!place) return null;
    if (place === 'home' || place === 'work' || place === 'incident') return place === 'work' && !npc.workId && PROFESSIONS[npc.profession].work !== 'roam' ? null : place;
    var types = Array.isArray(place) ? place : [place];
    var type = types[Math.floor(rng() * types.length)];
    if (type === 'home') return 'home';
    var home = Places.byId[npc.homeId] || npc.pos;
    var p = nearestPlace(type, rng() < 0.7 ? npc.pos : home, home.city);
    return p ? p.id : 'home';
  }

  // ===========================================================================
  // 11. NEEDS, UTILITY AI, SCHEDULE
  // ===========================================================================
  function applyEffects(npc, effects, minutes) {
    var hrs = minutes / 60;
    for (var k in effects) npc.needs[k] = clamp(npc.needs[k] + effects[k] * hrs, 0, 1);
  }
  function decayNeeds(npc, minutes) {
    var hrs = minutes / 60, before = npc._critCount || 0, crit = 0;
    NEEDS.forEach(function (k) {
      var c = CFG.needs[k]; var dec = c.decay;
      if (k === 'energy' && npc.state === 'sleeping') dec = 0;
      if (k === 'hunger' && npc.state === 'sleeping') dec *= 0.4;
      npc.needs[k] = clamp(npc.needs[k] - dec * hrs, 0, 1);
      if (npc.needs[k] < c.critical) crit++;
    });
    if (crit !== before) { npc._critCount = crit; if (npc.tier <= 1) Bus.publish({ event_type: 'NPC_NEEDS_CHANGED', source_id: npc.id, payload: { critical: crit } }); }
  }
  function scheduledActivity(npc, absMin) {
    var blocks = SCHEDULES[npc.schedule] || SCHEDULES.day, h = (hourOf(absMin) - (npc.scheduleOffset || 0) + 24) % 24;
    for (var i = 0; i < blocks.length; i++) { var b = blocks[i], s = b[0], e = b[1]; if (s < e ? (h >= s && h < e) : (h >= s || h < e)) return b[2]; }
    return null;
  }
  function isWorkDay(npc, absMin) { var day = Math.floor(absMin / 1440) % 7; if (npc.profession === 'police' || npc.profession === 'firefighter' || npc.profession === 'paramedic') return (day + (npc.id.charCodeAt(npc.id.length - 1) % 3)) % 3 !== 0; return day < 5 || npc.profession === 'shopkeeper' || npc.profession === 'cook' || npc.profession === 'bartender' || npc.profession === 'taxi'; }

  function personalityModifier(npc, a) {
    var t = npc.traits;
    switch (a) {
      case 'socialize': return 0.5 + t.sociability * 0.8 + t.friendliness * 0.3;
      case 'leisure': return 0.6 + t.curiosity * 0.5 + t.risk_tolerance * 0.2;
      case 'work': return 0.6 + t.conscientiousness * 0.8;
      case 'wash': return 0.7 + t.conscientiousness * 0.4;
      case 'shop': return 0.5 + t.curiosity * 0.5;
      case 'idle': return 0.6 + t.patience * 0.6;
      default: return 1;
    }
  }
  function contextModifier(npc, a, absMin) {
    var h = hourOf(absMin), m = 1, w = Adapters.world.weather();
    if ((a === 'leisure' || a === 'socialize') && w != null && /^(8|16|19)$/.test(String(w))) m *= 0.6; // rainy/sandstorm ids
    if ((a === 'leisure' || a === 'shop') && (h < 7 || h >= 23)) m *= 0.3;
    if (a === 'sleep' && (h >= 21 || h < 6)) m *= 1.4;
    if (npc.needs.safety < CFG.needs.safety.critical && a !== 'sleep') m *= 0.5;
    return m;
  }
  function scoreActivity(npc, a, absMin) {
    var act = ACTIVITIES[a]; if (act.special) return 0;
    var urgency = 0.35, need = ACTIVITY_NEED[a];
    if (need) { var v = npc.needs[need]; urgency = Math.pow(1 - v, 2) * 1.6 + (v < CFG.needs[need].critical ? 1.5 : 0); }
    var sched = scheduledActivity(npc, absMin), sm = 1;
    if (a === 'work') { if (sched === 'work' && isWorkDay(npc, absMin) && (npc.workId || PROFESSIONS[npc.profession].work === 'roam')) { urgency = 1.2; sm = 2.2; } else return 0; }
    if (a === 'sleep') sm = sched === 'sleep' ? 2.2 : (npc.needs.energy < 0.25 ? 1 : 0.25);
    else if (sched === 'sleep') sm = need && npc.needs[need] < CFG.needs[need].critical ? 0.8 : 0.15;
    if (a === 'shop' && npc.money < 20) return 0;
    return act.base * urgency * personalityModifier(npc, a) * contextModifier(npc, a, absMin) * sm * (1 + rand(-CFG.ai.randomness, CFG.ai.randomness));
  }
  function decide(npc, absMin, force) {
    if (npc.activity === 'respond' || npc.activity === 'report' || (npc.activity === 'flee' && npc.plan)) return false;
    var best = null, bestScore = 0;
    ['sleep', 'eat', 'work', 'socialize', 'leisure', 'shop', 'wash', 'idle'].forEach(function (a) { var s = scoreActivity(npc, a, absMin); if (s > bestScore) { bestScore = s; best = a; } });
    if (!best) best = 'idle';
    npc.stats.decisions++;
    var cur = npc.plan ? scoreActivity(npc, npc.activity, absMin) : 0;
    if (!force && npc.plan && best !== npc.activity) {
      if (absMin < npc.commitUntil) return false;
      if (bestScore < cur * (1 + CFG.ai.hysteresis)) return false;
    }
    if (npc.plan && best === npc.activity && !force) return false;
    startActivity(npc, best, bestScore);
    return true;
  }
  function startActivity(npc, activity, score, extra) {
    var prev = npc.activity;
    if (prev === 'work' && npc.plan && activity !== 'work') Bus.publish({ event_type: 'NPC_FINISHED_WORK', source_id: npc.id });
    if (prev === 'sleep' && activity !== 'sleep') Bus.publish({ event_type: 'NPC_WOKE_UP', source_id: npc.id });
    if (npc.state === 'sleeping' && activity !== 'sleep') npc.state = 'idle';
    if (npc.state === 'talking') npc.state = 'idle';
    npc.activity = activity; npc.activityScore = score || 0; npc.activityStart = Clock.abs();
    npc.commitUntil = Clock.abs() + CFG.ai.minCommitMinutes; npc.plan = buildPlan(npc, activity, extra); npc.planMem = {};
    if (Places.byId[npc.homeId] && dist(npc.pos, Places.byId[npc.homeId]) < 10 && activity !== 'sleep' && activity !== 'wash' && npc.tier <= 2) Bus.publish({ event_type: 'NPC_LEFT_HOME', source_id: npc.id });
    if (prev !== activity) Bus.publish({ event_type: 'NPC_CHANGED_ACTIVITY', source_id: npc.id, payload: { from: prev, to: activity } });
    Registry.markDirty(npc.id);
  }
  function onActivityBegin(npc) {
    if (npc.activity === 'work') {
      Bus.publish({ event_type: 'NPC_ARRIVED_AT_WORK', source_id: npc.id, location_id: npc.workId });
      Bus.publish({ event_type: 'NPC_STARTED_WORK', source_id: npc.id, location_id: npc.workId });
    }
    if (npc.activity === 'shop') npc.money = Math.max(0, npc.money - Math.round(rand(5, 60)));
    if (npc.activity === 'eat') npc.money = Math.max(0, npc.money - Math.round(rand(3, 25)));
    if (npc.activity === 'socialize') Social.tryStart(npc);
  }

  // ===========================================================================
  // 12. PER-NPC UPDATE (shared by all tiers; dt in game minutes)
  // ===========================================================================
  function updateNPC(npc, absMin) {
    if (!npc.alive) { maybeRespawn(npc, absMin); npc.lastSim = absMin; return; }
    var dt = absMin - npc.lastSim; npc.lastSim = absMin;
    if (dt <= 0) return;
    if (npc._entity && npc._entity.lost) { despawnCharacter(npc); }
    if (npc._entity && !Adapters.character.isAlive(npc, npc._entity)) { kill(npc, 'killed'); return; }
    var steps = 0, remaining = dt, maxStep = npc.tier >= 2 ? 30 : dt;
    while (remaining > 0 && steps < CFG.ai.maxCatchUpSteps) {
      var step = Math.min(remaining, maxStep); remaining -= step; steps++;
      var t = absMin - remaining;
      decayNeeds(npc, step);
      if (!npc.plan) decide(npc, t, true);
      else if (npc.tier <= 1 || steps === 1) decide(npc, t, false);
      var r = runBT(npc.plan, npc, step, npc.planMem);
      if (r !== BT.RUNNING) finishPlan(npc, r, t);
    }
    if (remaining > 0) decayNeeds(npc, remaining); // anything beyond the catch-up cap only ages needs
    if (PROFESSIONS[npc.profession].income && npc.activity === 'work') npc.money += PROFESSIONS[npc.profession].income * dt / 60;
    Grid.update(npc);
    Registry.markDirty(npc.id);
  }
  function finishPlan(npc, result, t) {
    var a = npc.activity;
    if (a === 'respond') { npc.assignment = null; }
    npc.plan = null; npc.planMem = null;
    if (npc.state !== 'dead') setState(npc, 'idle');
    if (result === BT.FAILURE) npc.commitUntil = 0;
    decide(npc, t, true);
  }

  // ===========================================================================
  // 13. RELATIONSHIPS, MEMORY, SOCIAL
  // ===========================================================================
  function rel(npc, otherId) { return npc.relationships[otherId] = npc.relationships[otherId] || { trust: 0.5, affinity: 0.5, fear: 0, familiarity: 0, last: Clock.abs() }; }
  function changeRel(npc, otherId, d) {
    var r = rel(npc, otherId), changed = false;
    ['trust', 'affinity', 'fear', 'familiarity'].forEach(function (k) { if (d[k]) { r[k] = clamp(r[k] + d[k], 0, 1); changed = true; } });
    r.last = Clock.abs();
    var keys = Object.keys(npc.relationships);
    if (keys.length > 40) { keys.sort(function (a, b) { return npc.relationships[a].familiarity - npc.relationships[b].familiarity; }); delete npc.relationships[keys[0]]; }
    if (changed) Bus.publish({ event_type: 'NPC_RELATIONSHIP_CHANGED', source_id: npc.id, target_id: otherId, payload: d });
    Registry.markDirty(npc.id);
  }
  function addMemory(npc, kind, importance, data) {
    var m = { kind: kind, at: Math.round(Clock.abs()), imp: clamp(importance, 0, 1), d: data || null };
    npc.memories.push(m);
    if (npc.memories.length > CFG.memory.maxPerNpc) { npc.memories.sort(function (a, b) { return b.imp - a.imp; }); npc.memories.length = CFG.memory.maxPerNpc; }
    if (importance >= 0.4) Bus.publish({ event_type: 'NPC_MEMORY_CREATED', source_id: npc.id, payload: { kind: kind, importance: importance } });
    Registry.markDirty(npc.id);
  }
  function decayMemories(npc, days) {
    if (!npc.memories.length) return;
    npc.memories.forEach(function (m) { m.imp -= CFG.memory.decayPerDay * days * (m.imp > 0.8 ? 0.3 : 1); });
    npc.memories = npc.memories.filter(function (m) { return m.imp > CFG.memory.forgetBelow; });
  }
  var Social = (function () {
    var active = [];
    function tryStart(npc) {
      if (active.length >= CFG.social.maxActiveInteractions || npc.tier > 1) { if (npc.tier > 1) background(npc); return; }
      var near = Grid.query(npc.pos, CFG.social.radius).filter(function (o) { return o !== npc && o.alive && (o.state === 'idle' || o.state === 'talking') && o.activity !== 'respond'; });
      if (!near.length) return;
      var other = near[Math.floor(rng() * near.length)];
      setState(other, 'talking');
      active.push({ a: npc.id, b: other.id, until: Clock.abs() + rand(5, 20) });
    }
    function background(npc) {
      // compressed social: interact with someone they already know or a random neighbour
      var known = Object.keys(npc.relationships); var otherId = known.length && rng() < 0.7 ? pick(known) : null;
      if (!otherId) { var n = Grid.query(npc.pos, 80).filter(function (o) { return o !== npc; }); if (n.length) otherId = pick(n).id; }
      if (otherId && Registry.get(otherId)) interact(npc, Registry.get(otherId));
    }
    function interact(a, b) {
      var compat = 1 - Math.abs(a.traits.sociability - b.traits.sociability) * 0.5 - Math.abs(a.traits.aggression - b.traits.aggression) * 0.5;
      var good = rng() < clamp(compat * 0.6 + (a.traits.friendliness + b.traits.friendliness) * 0.25, 0.05, 0.95);
      var d = good ? { affinity: 0.05, trust: 0.03, familiarity: 0.08 } : { affinity: -0.06, trust: -0.03, familiarity: 0.05 };
      changeRel(a, b.id, d); changeRel(b, a.id, d);
      a.needs.social = clamp(a.needs.social + 0.15, 0, 1); b.needs.social = clamp(b.needs.social + 0.15, 0, 1);
      if (!good && rng() < 0.3) { addMemory(a, 'argument', 0.35, { with: b.id }); addMemory(b, 'argument', 0.35, { with: a.id }); }
      Bus.publish({ event_type: 'NPC_INTERACTION_COMPLETED', source_id: a.id, target_id: b.id, payload: { positive: good } });
    }
    function update() {
      var t = Clock.abs();
      for (var i = active.length - 1; i >= 0; i--) {
        var s = active[i], a = Registry.get(s.a), b = Registry.get(s.b);
        if (!a || !b || !a.alive || !b.alive) { active.splice(i, 1); continue; }
        if (t >= s.until) { interact(a, b); if (b.state === 'talking' && b.activity !== 'socialize') setState(b, 'idle'); active.splice(i, 1); }
      }
    }
    return { tryStart: tryStart, update: update, count: function () { return active.length; }, clear: function () { active = []; } };
  })();

  // ===========================================================================
  // 14. REACTION ENGINE (stimuli -> flee / watch / report / confront)
  // ===========================================================================
  var STIMULI = {
    gunshot: { radius: function () { return CFG.reactions.gunshotRadius; }, fear: 0.6, reportable: 'shooting', severity: 3 },
    crime: { radius: function () { return CFG.reactions.crimeRadius; }, fear: 0.35, reportable: 'crime', severity: 2 },
    crash: { radius: function () { return CFG.reactions.crashRadius; }, fear: 0.15, reportable: 'traffic_accident', severity: 1 },
    fire: { radius: function () { return 80; }, fear: 0.4, reportable: 'fire', severity: 2 },
    injury: { radius: function () { return 30; }, fear: 0.2, reportable: 'medical', severity: 2 },
    explosion: { radius: function () { return 160; }, fear: 0.8, reportable: 'fire', severity: 3 }
  };
  function stimulus(type, pos, sourceId, opts) {
    var s = STIMULI[type]; if (!s || !pos) return fail('Unknown stimulus or missing position');
    var witnesses = Grid.query(pos, s.radius()), reported = false, reactions = { flee: 0, watch: 0, report: 0, confront: 0 };
    witnesses.forEach(function (npc) {
      if (!npc.alive || npc.activity === 'respond' || npc.id === sourceId) return;
      var t = npc.traits, d = dist(npc.pos, pos), closeness = 1 - d / s.radius();
      var aware = rng() < clamp(0.3 + t.awareness * 0.7 + closeness * 0.3, 0, 1); if (!aware) return;
      var fear = s.fear * closeness * (0.5 + t.fearfulness) * (1.2 - t.confidence * 0.5);
      npc.needs.safety = clamp(npc.needs.safety - fear, 0, 1);
      addMemory(npc, 'witnessed_' + type, clamp(0.3 + fear, 0, 1), { pos: { x: Math.round(pos.x), y: Math.round(pos.y) }, by: sourceId || null });
      if (sourceId && sourceId !== 'player') changeRel(npc, sourceId, { fear: fear * 0.5, trust: -fear * 0.3 });
      if (sourceId === 'player') npc.playerFear = clamp((npc.playerFear || 0) + fear * 0.5, 0, 1);
      var r = PROFESSIONS[npc.profession].responder;
      if (r && npc.activity === 'work') { reactions.report++; if (!reported) { reported = true; Bus.publish({ event_type: 'NPC_REPORTED_INCIDENT', source_id: npc.id, position: pos, payload: { type: s.reportable, severity: s.severity }, priority: 6 }); } return; }
      if (t.aggression > 0.75 && t.confidence > 0.7 && fear < 0.35 && type !== 'gunshot' && type !== 'explosion') { reactions.confront++; startActivity(npc, 'idle', 0); setState(npc, 'waiting'); return; }
      if (fear > 0.25 || type === 'gunshot' || type === 'explosion') {
        reactions.flee++;
        var away = { x: npc.pos.x + (npc.pos.x - pos.x) / (d || 1) * 60, y: npc.pos.y + (npc.pos.y - pos.y) / (d || 1) * 60, z: npc.pos.z };
        startActivity(npc, 'flee', 10, { away: away });
        if (!reported && rng() < CFG.reactions.reportChance * (0.5 + t.conscientiousness)) { reported = true; reactions.report++; npc._pendingReport = { type: s.reportable, pos: pos, severity: s.severity }; }
        return;
      }
      if (!reported && rng() < CFG.reactions.reportChance * t.conscientiousness) { reported = true; reactions.report++; startActivity(npc, 'report', 5, { type: s.reportable, pos: pos, severity: s.severity }); return; }
      reactions.watch++;
    });
    Bus.publish({ event_type: 'STIMULUS', source_id: sourceId || null, position: pos, payload: { type: type, witnesses: witnesses.length, reactions: reactions } });
    return ok({ witnesses: witnesses.length, reactions: reactions });
  }
  Bus.on('NPC_CHANGED_ACTIVITY', function (e) {
    var npc = Registry.get(e.source_id);
    if (npc && e.payload.from === 'flee' && npc._pendingReport) { var r = npc._pendingReport; npc._pendingReport = null; startActivity(npc, 'report', 5, r); }
  });

  // ===========================================================================
  // 15. INCIDENTS + DISPATCH (police / fire / EMS)
  // ===========================================================================
  var INCIDENT_SERVICES = { shooting: ['police', 'ems'], crime: ['police'], traffic_accident: ['police', 'ems'], fire: ['fire', 'ems'], medical: ['ems'], disturbance: ['police'] };
  var Incidents = (function () {
    var map = {}, list = [];
    function create(data) {
      data = data || {};
      if (!data.position || !isFinite(data.position.x) || !isFinite(data.position.y)) return fail('Incident needs position {x,y}');
      var type = INCIDENT_SERVICES[data.type] ? data.type : 'disturbance';
      var near = list.filter(function (i) { return i.status !== 'resolved' && i.type === type && dist(i.pos, data.position) < 40; })[0];
      if (near) { near.severity = Math.max(near.severity, data.severity || 1); near.reports++; return ok(near); }
      var inc = { id: uid('inc_'), type: type, pos: { x: data.position.x, y: data.position.y, z: data.position.z || 13 }, severity: clamp(data.severity || 1, 1, 3), status: 'open', reportedBy: data.reportedBy || null, units: [], arrived: [], progress: 0, createdAt: Clock.abs(), reports: 1 };
      map[inc.id] = inc; list.push(inc);
      Bus.publish({ event_type: 'INCIDENT_CREATED', source_id: inc.reportedBy, target_id: inc.id, position: inc.pos, payload: { type: type, severity: inc.severity }, priority: 6 }, true);
      Dispatch.evaluate(inc);
      return ok(inc);
    }
    function unitArrived(inc, npc) {
      if (inc.arrived.indexOf(npc.id) < 0) inc.arrived.push(npc.id);
      inc.status = 'on_scene';
      Bus.publish({ event_type: 'UNIT_ARRIVED', source_id: npc.id, target_id: inc.id, position: inc.pos });
    }
    function update() {
      var t = Clock.abs();
      for (var i = list.length - 1; i >= 0; i--) {
        var inc = list[i];
        if (inc.status === 'resolved') { if (t - inc.resolvedAt > 120) { delete map[inc.id]; list.splice(i, 1); } continue; }
        if (inc.status === 'open' && inc.units.length === 0) Dispatch.evaluate(inc);
        if (inc.progress >= CFG.dispatch.resolveMinutes * inc.severity / Math.max(1, inc.arrived.length)) resolve(inc, 'handled');
        else if (t - inc.createdAt > CFG.dispatch.incidentTimeoutMinutes) resolve(inc, 'timeout');
      }
    }
    function resolve(inc, how) {
      inc.status = 'resolved'; inc.resolvedAt = Clock.abs(); inc.outcome = how;
      inc.units.forEach(function (id) { var n = Registry.get(id); if (n) { n.assignment = null; n.stats.incidents++; addMemory(n, 'handled_' + inc.type, 0.4 + inc.severity * 0.1, { incident: inc.id }); } });
      if (inc.reportedBy) { var r = Registry.get(inc.reportedBy); if (r) addMemory(r, 'incident_resolved', 0.3, { incident: inc.id }); }
      Bus.publish({ event_type: 'INCIDENT_RESOLVED', target_id: inc.id, position: inc.pos, payload: { type: inc.type, outcome: how } });
    }
    return { create: create, get: function (id) { return id ? map[id] || null : null; }, all: function () { return list; }, unitArrived: unitArrived, update: update, resolve: resolve, clear: function () { map = {}; list = []; } };
  })();
  var Dispatch = {
    evaluate: function (inc) {
      var services = INCIDENT_SERVICES[inc.type] || ['police'], want = Math.min(CFG.dispatch.maxUnitsPerIncident, inc.severity + 0);
      services.forEach(function (svc) {
        var have = inc.units.filter(function (id) { var n = Registry.get(id); return n && PROFESSIONS[n.profession].responder === svc; }).length;
        var need = Math.max(1, Math.ceil(want / services.length)) - have; if (need <= 0) return;
        var cands = Registry.all().filter(function (n) { return n.alive && !n.assignment && PROFESSIONS[n.profession].responder === svc && (n.activity === 'work' || n.state === 'idle') && n.activity !== 'sleep'; });
        cands.sort(function (a, b) { return dist2(a.pos, inc.pos) - dist2(b.pos, inc.pos); });
        cands.slice(0, need).forEach(function (n) {
          n.assignment = inc.id; inc.units.push(n.id); inc.status = inc.status === 'open' ? 'assigned' : inc.status;
          startActivity(n, 'respond', 99);
          Bus.publish({ event_type: 'INCIDENT_ASSIGNED', source_id: n.id, target_id: inc.id, payload: { service: svc } });
          Bus.publish({ event_type: 'UNIT_DISPATCHED', source_id: n.id, target_id: inc.id, position: inc.pos, payload: { service: svc, distance: Math.round(dist(n.pos, inc.pos)) } });
          if (n.tier <= 1) Tiers.forceTier(n, Math.min(n.tier, 1));
        });
      });
    }
  };
  Bus.on('NPC_REPORTED_INCIDENT', function (e) { Incidents.create({ type: e.payload.type, position: e.position, severity: e.payload.severity, reportedBy: e.source_id }); });

  // ===========================================================================
  // 16. DEATH / PERMADEATH
  // ===========================================================================
  function kill(npc, cause) {
    if (!npc.alive) return;
    npc.alive = false; npc.diedAt = Clock.abs(); npc.state = 'dead'; npc.plan = null; npc.assignment = null; npc.deathCause = cause || 'unknown';
    Bus.publish({ event_type: 'NPC_DIED', source_id: npc.id, position: npc.pos, payload: { cause: npc.deathCause } }, true);
    Object.keys(npc.relationships).forEach(function (id) { var o = Registry.get(id); if (o && o.alive && o.relationships[npc.id] && o.relationships[npc.id].affinity > 0.6) addMemory(o, 'friend_died', 0.9, { who: npc.id }); });
    Registry.markDirty(npc.id);
  }
  function maybeRespawn(npc, absMin) {
    var perma = npc.important ? CFG.death.permadeathImportant : CFG.death.permadeathBackground;
    if (perma) return;
    if (absMin - npc.diedAt >= CFG.death.respawnHours * 60) {
      npc.alive = true; npc.state = 'idle'; npc.activity = 'idle'; npc.plan = null; npc.deathCause = null;
      var home = Places.byId[npc.homeId]; if (home) { npc.pos = { x: home.x, y: home.y, z: home.z }; }
      NEEDS.forEach(function (k) { npc.needs[k] = 0.7; });
      addMemory(npc, 'recovered_in_hospital', 0.7, null);
      Registry.markDirty(npc.id);
    }
  }

  // ===========================================================================
  // 17. SIMULATION TIERS (L0 active … L3 inactive) + budgeted scheduler
  // ===========================================================================
  var Tiers = (function () {
    var counts = [0, 0, 0, 0], lastAssign = 0, cursors = [0, 0, 0, 0], buckets = [[], [], [], []], nextDue = [0, 0, 0, 0];
    function desiredTier(npc, p) {
      if (!p) return 3;
      var d = dist(npc.pos, p), T = CFG.tiers, cur = npc.tier;
      var boost = (npc.assignment && d < T.L1.exit * 2) ? 1 : 0;
      var t;
      if (d < (cur === 0 ? T.L0.exit : T.L0.enter)) t = 0;
      else if (d < (cur <= 1 ? T.L1.exit : T.L1.enter)) t = 1;
      else if (d < (cur <= 2 ? T.L2.exit : T.L2.enter)) t = 2;
      else t = 3;
      return Math.max(0, t - boost);
    }
    function setTier(npc, t) {
      if (npc.tier === t) return;
      var old = npc.tier; npc.tier = t;
      if (t === 0 && !npc._entity && npc.alive) spawnCharacter(npc);
      if (t !== 0 && npc._entity) despawnCharacter(npc);
      Bus.publish({ event_type: 'NPC_TIER_CHANGED', source_id: npc.id, payload: { from: old, to: t } });
    }
    function assign() {
      var p = Adapters.world.playerPosition(), all = Registry.all(), want = [];
      for (var i = 0; i < all.length; i++) { var n = all[i]; want.push([n, desiredTier(n, p), p ? dist2(n.pos, p) : Infinity]); }
      // performance budget: cap L0 and L1 counts, nearest first
      want.sort(function (a, b) { return a[2] - b[2]; });
      var c = [0, 0, 0, 0], max0 = CFG.tiers.L0.max, max1 = CFG.tiers.L1.max;
      buckets = [[], [], [], []];
      want.forEach(function (w) {
        var n = w[0], t = w[1];
        if (t === 0 && (c[0] >= max0 || !n.alive)) t = 1;
        if (t === 1 && c[1] >= max1) t = 2;
        c[t]++; setTier(n, t); buckets[t].push(n);
        if (t === 0 && p && n.alive && w[2] < CFG.reactions.playerRadius * CFG.reactions.playerRadius) metPlayer(n);
      });
      counts = c;
    }
    function forceTier(n, t) { setTier(n, t); }
    function run(budgetMs) {
      var t0 = now(), abs = Clock.abs(), processed = 0;
      if (t0 - lastAssign > CFG.tiers.reassignMs) { lastAssign = t0; assign(); }
      var intervals = [CFG.tiers.L0.intervalMs, CFG.tiers.L1.intervalMs, CFG.tiers.L2.intervalMs, CFG.tiers.L3.intervalMs];
      for (var tier = 0; tier < 4; tier++) {
        if (t0 < nextDue[tier] && cursors[tier] === 0) continue;
        var b = buckets[tier], limit = tier === 3 ? CFG.tiers.L3.batch : Infinity, n = 0;
        while (cursors[tier] < b.length && n < limit) {
          if (tier > 0 && now() - t0 > budgetMs) break;
          var npc = b[cursors[tier]++]; if (npc && Registry.get(npc.id)) { updateNPC(npc, abs); processed++; n++; }
        }
        if (cursors[tier] >= b.length) { cursors[tier] = 0; nextDue[tier] = t0 + intervals[tier]; }
        if (now() - t0 > budgetMs) break;
      }
      return processed;
    }
    return { run: run, assign: assign, forceTier: forceTier, counts: function () { return counts.slice(); }, reset: function () { cursors = [0, 0, 0, 0]; buckets = [[], [], [], []]; nextDue = [0, 0, 0, 0]; } };
  })();
  function spawnCharacter(npc) {
    var h = Adapters.character.spawn(npc);
    npc._entity = h || null;
    if (h) { Registry.bindEntity(h, npc.id); Adapters.character.animate(npc, h, STATE_ANIM[npc.state]); }
    Bus.publish({ event_type: 'NPC_SPAWNED', source_id: npc.id, position: npc.pos, payload: { visible: !!h } });
  }
  function despawnCharacter(npc) {
    if (!npc._entity) return;
    var real = Adapters.character.position(npc, npc._entity); if (real && isFinite(real.x)) { npc.pos.x = real.x; npc.pos.y = real.y; npc.pos.z = real.z || npc.pos.z; }
    Adapters.character.despawn(npc, npc._entity); Registry.unbindEntity(npc._entity); npc._entity = null;
    Bus.publish({ event_type: 'NPC_DESPAWNED', source_id: npc.id });
  }
  function metPlayer(npc) {
    var t = Clock.abs(); if (t - (npc.metPlayer || -1e9) < 120) return;
    var first = !npc.metPlayer; npc.metPlayer = t;
    var wanted = Adapters.world.wanted();
    if (wanted > 0) npc.playerFear = clamp((npc.playerFear || 0) + 0.1 * wanted, 0, 1);
    npc.playerFamiliarity = clamp((npc.playerFamiliarity || 0) + 0.05, 0, 1);
    if (first) addMemory(npc, 'met_player', 0.4, null);
    Bus.publish({ event_type: 'NPC_MET_PLAYER', source_id: npc.id, payload: { first: first, wanted: wanted } });
  }

  // ===========================================================================
  // 18. PERSISTENCE (IndexedDB, throttled, dirty-only; localStorage fallback)
  // ===========================================================================
  var Store = (function () {
    var db = null, opening = null, saving = false, lastSave = 0;
    function open() {
      if (db) return Promise.resolve(db);
      if (opening) return opening;
      if (!window.indexedDB) return Promise.resolve(null);
      opening = new Promise(function (res) {
        var req; try { req = indexedDB.open(CFG.persistence.dbName, CFG.persistence.dbVersion); } catch (e) { return res(null); }
        req.onupgradeneeded = function () { var d = req.result; if (!d.objectStoreNames.contains('npcs')) d.createObjectStore('npcs', { keyPath: 'id' }); if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta', { keyPath: 'k' }); };
        req.onsuccess = function () { db = req.result; res(db); };
        req.onerror = function () { console.warn(LOG, 'IndexedDB open failed', req.error); res(null); };
        req.onblocked = function () { res(null); };
      });
      return opening;
    }
    function serialize(n) {
      var o = {}; Object.keys(n).forEach(function (k) { if (k.charAt(0) !== '_' && k !== 'plan' && k !== 'planMem') o[k] = n[k]; });
      o.activity = (n.activity === 'respond' || n.activity === 'report' || n.activity === 'flee') ? 'idle' : n.activity; o.assignment = null; o.state = n.alive ? (n.state === 'sleeping' ? 'sleeping' : 'idle') : 'dead'; o.tier = 3;
      return o;
    }
    function save(full) {
      if (!CFG.persistence.enabled) return Promise.resolve(fail('Persistence disabled'));
      if (saving) return Promise.resolve(fail('Save already running'));
      saving = true;
      var dirty = Registry.takeDirty(), ids = full ? Registry.all().map(function (n) { return n.id; }) : Object.keys(dirty);
      writeJSON('rrsmartnpc.clock', Clock.abs());
      return open().then(function (d) {
        if (!d) { // fallback: compact snapshot in localStorage (may hit quota for big populations)
          var okW = writeJSON('rrsmartnpc.population', Registry.all().map(serialize));
          saving = false; lastSave = now(); return okW ? ok({ saved: Registry.count(), backend: 'localStorage' }) : fail('localStorage quota exceeded');
        }
        return new Promise(function (res) {
          var tx = d.transaction(['npcs', 'meta'], 'readwrite'), st = tx.objectStore('npcs'), n = 0;
          ids.forEach(function (id) { var npc = Registry.get(id); if (npc) { st.put(serialize(npc)); n++; } else if (dirty[id] === 'deleted') st.delete(id); });
          tx.objectStore('meta').put({ k: 'state', version: VERSION, clock: Clock.abs(), seed: CFG.seed, count: Registry.count(), savedAt: Date.now() });
          tx.oncomplete = function () { saving = false; lastSave = now(); res(ok({ saved: n, backend: 'indexedDB' })); };
          tx.onerror = tx.onabort = function () { saving = false; Object.keys(dirty).forEach(function (k) { Registry.markDirty(k); }); res(fail(tx.error || 'IndexedDB write failed')); };
        });
      }).catch(function (e) { saving = false; return fail(e); });
    }
    function load() {
      return open().then(function (d) {
        if (!d) { var arr = readJSON('rrsmartnpc.population', null); return arr ? ok({ npcs: arr, meta: { clock: readJSON('rrsmartnpc.clock', null) } }) : ok({ npcs: [], meta: null }); }
        return new Promise(function (res) {
          var tx = d.transaction(['npcs', 'meta'], 'readonly'), out = { npcs: [], meta: null };
          var r1 = tx.objectStore('npcs').getAll(); r1.onsuccess = function () { out.npcs = r1.result || []; };
          var r2 = tx.objectStore('meta').get('state'); r2.onsuccess = function () { out.meta = r2.result || null; };
          tx.oncomplete = function () { res(ok(out)); };
          tx.onerror = function () { res(fail(tx.error || 'IndexedDB read failed')); };
        });
      }).catch(function (e) { return fail(e); });
    }
    function wipe() {
      try { localStorage.removeItem('rrsmartnpc.population'); localStorage.removeItem('rrsmartnpc.clock'); } catch (e) { }
      return open().then(function (d) { if (!d) return ok(true); return new Promise(function (res) { var tx = d.transaction(['npcs', 'meta'], 'readwrite'); tx.objectStore('npcs').clear(); tx.objectStore('meta').clear(); tx.oncomplete = function () { res(ok(true)); }; tx.onerror = function () { res(fail(tx.error)); }; }); });
    }
    function autosave() { if (CFG.persistence.enabled && now() - lastSave > CFG.persistence.autosaveSeconds * 1000 && !saving) { lastSave = now(); save(false); } }
    return { save: save, load: load, wipe: wipe, autosave: autosave };
  })();

  // ===========================================================================
  // 19. PROFILER + DEBUG OVERLAY
  // ===========================================================================
  var Prof = { frame: 0, avg: 0, max: 0, processed: 0, frames: 0 };
  var Overlay = (function () {
    var el = null, timer = 0;
    function show() {
      if (el) return; el = document.createElement('div'); el.id = 'rr-smartnpc-dbg';
      el.style.cssText = 'position:fixed;right:8px;top:60px;z-index:9300;background:rgba(8,10,14,.85);color:#d6e2ee;font:11px/1.4 Consolas,monospace;padding:8px 10px;border-left:3px solid #ffb02e;pointer-events:none;white-space:pre;min-width:220px';
      document.body.appendChild(el); timer = setInterval(render, 500); render();
    }
    function hide() { if (el) { el.remove(); el = null; } clearInterval(timer); }
    function render() {
      if (!el) return; var s = stats().data, a = {};
      Registry.all().forEach(function (n) { if (n.tier <= 1) a[n.activity] = (a[n.activity] || 0) + 1; });
      el.textContent = 'SmartNPC ' + VERSION + (running ? '' : ' (stopped)') + '\n' +
        'Game time  ' + clockStr(Clock.minuteOfDay()) + '  day ' + Clock.day() + '\n' +
        'Population ' + s.total + ' (' + s.alive + ' alive)\n' +
        'Tiers      L0 ' + s.tiers[0] + '  L1 ' + s.tiers[1] + '  L2 ' + s.tiers[2] + '  L3 ' + s.tiers[3] + '\n' +
        'Visible    ' + s.visible + '\n' +
        'Incidents  ' + s.incidentsOpen + ' open\n' +
        'Social     ' + s.interactions + ' active\n' +
        'Frame      ' + Prof.avg.toFixed(2) + ' ms avg, ' + Prof.max.toFixed(2) + ' max\n' +
        'Nearby     ' + Object.keys(a).map(function (k) { return k + ' ' + a[k]; }).join(', ');
    }
    return { show: show, hide: hide, toggle: function () { el ? hide() : show(); return !!el; } };
  })();

  // ===========================================================================
  // 20. MAIN LOOP
  // ===========================================================================
  var running = false, rafId = 0, initialized = false, lastMemDay = -1, lastWeather = null;
  function frame() {
    rafId = requestAnimationFrame(frame);
    var t0 = now();
    try {
      var dt = Clock.tick();                                   // 1. advance simulation clock
      if (dt > 0 || Prof.frames % 30 === 0) {
        Bus.flush(100);                                        // 2. process queued events
        Prof.processed = Tiers.run(CFG.tiers.frameBudgetMs);   // 3-6. tiers, decisions, BT execution, tier assignment
        Social.update();                                       // 7. social interactions
        Incidents.update();                                    // 8. incidents / dispatch
        var day = Clock.day();
        if (day !== lastMemDay) { if (lastMemDay >= 0) Registry.all().forEach(function (n) { decayMemories(n, day - lastMemDay); }); lastMemDay = day; } // 9. memory decay
        var w = Adapters.world.weather(); if (w !== lastWeather) { if (lastWeather !== null) Bus.publish({ event_type: 'WORLD_WEATHER_CHANGED', payload: { from: lastWeather, to: w } }); lastWeather = w; }
        Store.autosave();                                      // 10. throttled persistence
      }
    } catch (e) { console.warn(LOG, 'update error', e); diag('update error: ' + (e && e.message)); }
    var ft = now() - t0; Prof.frames++; Prof.avg = Prof.avg * 0.95 + ft * 0.05; Prof.max = Math.max(Prof.max * 0.995, ft);
  }
  function start() { if (running || !CFG.enabled) return; running = true; rafId = requestAnimationFrame(frame); }
  function stop() { running = false; cancelAnimationFrame(rafId); }

  function generatePopulation(n) {
    n = clamp(Math.floor(n), 0, CFG.population.maxPopulation - Registry.count());
    for (var i = 0; i < n; i++) { var npc = Registry.add(createNPCRecord(null, null)); Bus.publish({ event_type: 'NPC_CREATED', source_id: npc.id }); }
    // seed friendships among neighbours so relationships exist from day one
    Registry.all().forEach(function (npc) { if (Object.keys(npc.relationships).length) return; Grid.query(npc.pos, 60).slice(0, 3).forEach(function (o) { if (o !== npc) { var r = rel(npc, o.id); r.familiarity = rand(0.2, 0.6); r.affinity = rand(0.4, 0.8); } }); });
    return n;
  }

  function initialize(conf) {
    if (initialized) return Promise.resolve(ok({ already: true, count: Registry.count() }));
    if (conf && typeof conf === 'object') CFG = deepMerge(CFG, conf);
    rng = mulberry32(CFG.seed);
    initialized = true;
    buildPlaces();
    return Store.load().then(function (r) {
      var loaded = 0;
      if (r.ok && r.data.npcs.length) {
        r.data.npcs.forEach(function (o) { if (!o || !o.id) return; o.tier = 3; o.plan = null; o.needs = o.needs || {}; NEEDS.forEach(function (k) { if (o.needs[k] == null) o.needs[k] = 0.7; }); o.relationships = o.relationships || {}; o.memories = o.memories || []; o.stats = o.stats || { decisions: 0, incidents: 0 }; if (!PROFESSIONS[o.profession]) o.profession = 'unemployed'; Registry.add(o); loaded++; });
        if (r.data.meta && isFinite(r.data.meta.clock)) Clock.set(r.data.meta.clock);
        var abs = Clock.abs(); Registry.all().forEach(function (n) { if (!isFinite(n.lastSim) || n.lastSim > abs) n.lastSim = abs; });
      }
      if (!loaded) generatePopulation(CFG.population.size);
      Registry.takeDirty(); if (!loaded) Registry.all().forEach(function (n) { Registry.markDirty(n.id); });
      console.log(LOG, 'v' + VERSION + ' ready:', Registry.count(), 'NPCs', loaded ? '(loaded)' : '(generated)', '·', Places.list.length, 'places');
      start();
      return ok({ count: Registry.count(), loaded: loaded > 0 });
    }).catch(function (e) { console.warn(LOG, 'init failed', e); diag('init failed: ' + (e && e.message)); return fail(e); });
  }

  // ===========================================================================
  // 21. PUBLIC API  (window.SmartNPC)
  // ===========================================================================
  function publicView(n) {
    if (!n) return null;
    var prof = PROFESSIONS[n.profession];
    return { id: n.id, name: n.name, age: n.age, gender: n.gender, profession: n.profession, professionLabel: prof.label, home: n.homeId, workplace: n.workId, schedule: n.schedule,
      alive: n.alive, important: n.important, state: n.state, activity: n.activity, tier: n.tier, position: { x: Math.round(n.pos.x), y: Math.round(n.pos.y), z: Math.round(n.pos.z) },
      needs: Object.assign({}, n.needs), traits: Object.assign({}, n.traits), money: Math.round(n.money), relationships: Object.keys(n.relationships).length, memories: n.memories.slice(-5),
      assignment: n.assignment, visible: !!n._entity, playerFear: n.playerFear || 0, playerFamiliarity: n.playerFamiliarity || 0 };
  }
  function stats() {
    var all = Registry.all(), s = { total: all.length, alive: 0, dead: 0, visible: 0, tiers: Tiers.counts(), byProfession: {}, byActivity: {}, incidentsOpen: 0, interactions: Social.count(), gameTime: clockStr(Clock.minuteOfDay()), day: Clock.day(), frameMs: +Prof.avg.toFixed(3), events: Bus.counts() };
    all.forEach(function (n) { n.alive ? s.alive++ : s.dead++; if (n._entity) s.visible++; s.byProfession[n.profession] = (s.byProfession[n.profession] || 0) + 1; s.byActivity[n.activity] = (s.byActivity[n.activity] || 0) + 1; });
    s.incidentsOpen = Incidents.all().filter(function (i) { return i.status !== 'resolved'; }).length;
    return ok(s);
  }
  function needNPC(id) { var n = Registry.get(id); return n ? n : null; }

  var SmartNPC = {
    version: VERSION,
    Initialize: initialize,
    Shutdown: function () { stop(); Registry.all().forEach(function (n) { if (n._entity) despawnCharacter(n); }); return Store.save(true).then(function (r) { Overlay.hide(); return r; }); },
    Update: function (dt) { if (running) return fail('Automatic loop is running; call Pause() first to drive updates manually'); if (dt) Clock.set(Clock.abs() + (+dt || 0)); Tiers.run(50); Social.update(); Incidents.update(); Bus.flush(); return ok(true); },
    Pause: function () { Clock.pause(); return ok(true); },
    Resume: function () { Clock.resume(); if (!running) start(); return ok(true); },
    Stop: function () { stop(); return ok(true); },

    CreateNPC: function (template, location) {
      if (template != null && typeof template !== 'object') return fail('profile_template must be an object');
      if (Registry.count() >= CFG.population.maxPopulation) return fail('Population limit reached (' + CFG.population.maxPopulation + ')');
      if (template && template.id && Registry.get(template.id)) return fail('NPC id already exists');
      if (location && (!isFinite(location.x) || !isFinite(location.y))) return fail('location must be {x,y}');
      var loc = location ? Object.assign({ city: nearestDistrict(location).city }, location) : null;
      var npc = Registry.add(createNPCRecord(template || {}, loc));
      if (location) { npc.pos = { x: +location.x, y: +location.y, z: +location.z || 13 }; Grid.update(npc); }
      Bus.publish({ event_type: 'NPC_CREATED', source_id: npc.id });
      return ok(publicView(npc));
    },
    GetNPC: function (id) { var n = needNPC(id); return n ? ok(publicView(n)) : fail('No NPC with id ' + id); },
    GetNPCByEntity: function (h) { var n = Registry.byEntity(h); if (!n && (typeof h === 'number' || (h && h.id != null && typeof h !== 'function'))) { var pid = typeof h === 'number' ? h : h.id, own = Adapters.character._bound[pid]; n = own ? Registry.get(own) : null; } return n ? ok(publicView(n)) : fail('Entity is not a SmartNPC'); },
    FindNPCs: function (filter) {
      filter = filter || {}; var out = Registry.all().filter(function (n) {
        return (!filter.profession || n.profession === filter.profession) && (!filter.activity || n.activity === filter.activity) && (filter.tier == null || n.tier === +filter.tier) && (filter.alive == null || n.alive === !!filter.alive) && (!filter.name || n.name.toLowerCase().indexOf(String(filter.name).toLowerCase()) >= 0) && (!filter.near || dist(n.pos, filter.near) <= (filter.radius || 50));
      });
      return ok(out.slice(0, filter.limit || 100).map(publicView));
    },
    SpawnNPC: function (id) { var n = needNPC(id); if (!n) return fail('No NPC with id ' + id); if (!n.alive) return fail('NPC is dead'); Tiers.forceTier(n, 0); return ok({ visible: !!n._entity, note: n._entity ? null : 'No character spawn hook on __WG_API; NPC is simulated but not rendered. See README › Adapters.' }); },
    DespawnNPC: function (id) { var n = needNPC(id); if (!n) return fail('No NPC with id ' + id); if (n._entity) despawnCharacter(n); n.tier = 3; return ok(true); },
    KillNPC: function (id, cause) { var n = needNPC(id); if (!n) return fail('No NPC with id ' + id); kill(n, cause); return ok(true); },
    RemoveNPC: function (id) { var n = needNPC(id); if (!n) return fail('No NPC with id ' + id); if (n._entity) despawnCharacter(n); Registry.remove(id); return ok(true); },

    SetNPCProfession: function (id, prof) { var n = needNPC(id); if (!n) return fail('No NPC with id ' + id); if (!PROFESSIONS[prof]) return fail('Unknown profession. Options: ' + Object.keys(PROFESSIONS).join(', ')); n.profession = prof; n.schedule = PROFESSIONS[prof].schedule; var w = PROFESSIONS[prof].work; var p = w && w !== 'roam' ? nearestPlace(w, n.pos, null) : null; n.workId = p ? p.id : null; n.plan = null; Registry.markDirty(id); return ok(publicView(n)); },
    SetNPCHome: function (id, homeId) { var n = needNPC(id); if (!n) return fail('No NPC with id ' + id); if (!Places.byId[homeId]) return fail('Unknown place ' + homeId); n.homeId = homeId; Registry.markDirty(id); return ok(true); },
    SetNPCWorkplace: function (id, placeId) { var n = needNPC(id); if (!n) return fail('No NPC with id ' + id); if (placeId !== null && !Places.byId[placeId]) return fail('Unknown place ' + placeId); n.workId = placeId; n.plan = null; Registry.markDirty(id); return ok(true); },
    SetNPCSchedule: function (id, schedule) {
      var n = needNPC(id); if (!n) return fail('No NPC with id ' + id);
      if (typeof schedule === 'string') { if (!SCHEDULES[schedule]) return fail('Unknown schedule. Options: ' + Object.keys(SCHEDULES).join(', ')); n.schedule = schedule; }
      else if (Array.isArray(schedule) && schedule.every(function (b) { return Array.isArray(b) && b.length === 3 && ACTIVITIES[b[2]]; })) { var key = 'custom_' + id; SCHEDULES[key] = schedule; n.schedule = key; n._customSchedule = schedule; }
      else return fail('schedule must be a name or [[startHour,endHour,activity],…]');
      n.plan = null; Registry.markDirty(id); return ok(true);
    },
    SetNPCImportant: function (id, v) { var n = needNPC(id); if (!n) return fail('No NPC with id ' + id); n.important = !!v; Registry.markDirty(id); return ok(true); },

    PublishEvent: function (e) { if (!e || !(e.event_type || e.type)) return fail('event_type required'); return ok(Bus.publish(e)); },
    On: function (type, fn) { if (typeof fn !== 'function') return fail('handler must be a function'); return ok(Bus.on(type, fn)); },
    Stimulus: function (type, pos, sourceId) { return stimulus(type, pos || Adapters.world.playerPosition(), sourceId || 'player'); },
    CreateIncident: function (data) { return Incidents.create(data); },
    GetIncidents: function () { return ok(Incidents.all().map(function (i) { return { id: i.id, type: i.type, status: i.status, severity: i.severity, position: i.pos, units: i.units.slice(), arrived: i.arrived.slice(), outcome: i.outcome || null }; })); },
    ResolveIncident: function (id) { var i = Incidents.get(id); if (!i) return fail('No incident ' + id); Incidents.resolve(i, 'manual'); return ok(true); },

    GetRelationship: function (a, b) { var n = needNPC(a); if (!n) return fail('No NPC with id ' + a); return ok(n.relationships[b] ? Object.assign({}, n.relationships[b]) : null); },
    AddMemory: function (id, kind, importance, data) { var n = needNPC(id); if (!n) return fail('No NPC with id ' + id); addMemory(n, String(kind), +importance || 0.3, data); return ok(true); },

    GetPopulationStatistics: stats,
    GeneratePopulation: function (count) { var n = generatePopulation(+count || 0); return ok({ created: n, total: Registry.count() }); },
    Save: function () { return Store.save(true); },
    Load: function () { stop(); Registry.all().forEach(function (n) { if (n._entity) despawnCharacter(n); }); Registry.clear(); Incidents.clear(); Social.clear(); Tiers.reset(); initialized = false; Places.byId = {}; Places.byType = {}; Places.list = []; return initialize(); },
    Reset: function () { stop(); Registry.all().forEach(function (n) { if (n._entity) despawnCharacter(n); }); return Store.wipe().then(function () { Registry.clear(); Incidents.clear(); Social.clear(); Tiers.reset(); initialized = false; Places.byId = {}; Places.byType = {}; Places.list = []; rng = mulberry32(CFG.seed); return initialize(); }); },

    GetConfig: function () { return ok(JSON.parse(JSON.stringify(CFG))); },
    SetConfig: function (patch, persist) { if (!patch || typeof patch !== 'object') return fail('patch must be an object'); CFG = deepMerge(CFG, patch); if (persist !== false) { var saved = readJSON(CFG_KEY, {}); writeJSON(CFG_KEY, deepMerge(saved, patch)); } return ok(true); },
    ResetConfig: function () { try { localStorage.removeItem(CFG_KEY); } catch (e) { } CFG = deepMerge(DEFAULT_CONFIG, {}); return ok(true); },
    setAdapter: function (name, impl) { if (!Adapters[name]) return fail('Unknown adapter. Options: ' + Object.keys(Adapters).join(', ')); Object.keys(impl || {}).forEach(function (k) { if (typeof impl[k] === 'function') Adapters[name][k] = impl[k]; }); return ok(true); },
    Debug: { overlay: function (v) { if (v === true) Overlay.show(); else if (v === false) Overlay.hide(); else Overlay.toggle(); return ok(true); }, events: function () { return Bus.history(); }, places: function () { return Places.list.slice(); }, profiler: function () { return Object.assign({}, Prof); }, clock: Clock },
    Data: { PROFESSIONS: PROFESSIONS, SCHEDULES: SCHEDULES, ACTIVITIES: ACTIVITIES, DISTRICTS: DISTRICTS, EVENT_TYPES: EVENT_TYPES },
    _internal: { Registry: Registry, Bus: Bus, Clock: Clock, Tiers: Tiers, Incidents: Incidents, updateNPC: updateNPC, Store: Store, Adapters: Adapters }
  };
  window.SmartNPC = SmartNPC;

  // ===========================================================================
  // 22. TERMINAL COMMANDS (RRTerminal.cmd(names, usage, desc, fn(args, raw), dev))
  // ===========================================================================
  function tprint(t, cls) { safe(function () { window.RRTerminal.print(t, cls); }); }
  function pad(s, n) { s = String(s); while (s.length < n) s += ' '; return s; }
  function bar(v) { var n = Math.round(clamp(v, 0, 1) * 10); return '[' + '##########'.slice(0, n) + '..........'.slice(n) + '] ' + Math.round(v * 100) + '%'; }
  function findOne(q) { if (!q) return null; var n = Registry.get(q); if (n) return n; q = q.toLowerCase(); return Registry.all().filter(function (x) { return x.name.toLowerCase().indexOf(q) >= 0; })[0] || null; }
  var NPC_HELP = [
    'npc stats                     population, tiers, incidents, frame time',
    'npc list [profession|activity] list up to 25 NPCs (nearest first)',
    'npc near [radius]             NPCs near you',
    'npc inspect <id|name>         needs, traits, activity, memories',
    'npc create [profession]       create an NPC next to you',
    'npc spawn <id|name>           force an NPC to the active tier',
    'npc kill <id|name>            kill an NPC (permadeath rules apply)',
    'npc incident <type> [1-3]     create an incident at your position (shooting|crime|fire|medical|traffic_accident)',
    'npc incidents                 list incidents and assigned units',
    'npc stimulus <type>           gunshot|crime|crash|fire|explosion at your position',
    'npc debug                     toggle the debug overlay',
    'npc events [n]                last events on the bus',
    'npc save | load | reset       persistence (reset wipes and regenerates)',
    'npc pause | resume            pause the simulation',
    'npc config <path> <value>     e.g. npc config tiers.L0.max 25'
  ];
  function terminalHandler(a) {
    var sub = (a[0] || 'help').toLowerCase(), rest = a.slice(1), p = Adapters.world.playerPosition();
    switch (sub) {
      case 'help': tprint('SmartNPC commands:', 'c'); NPC_HELP.forEach(function (l) { tprint('  ' + l); }); return;
      case 'stats': { var s = stats().data; tprint('SmartNPC ' + VERSION + ' · ' + s.gameTime + ' day ' + s.day + ' · ' + s.total + ' NPCs (' + s.alive + ' alive, ' + s.visible + ' visible)', 'c'); tprint('  Tiers L0 ' + s.tiers[0] + ' · L1 ' + s.tiers[1] + ' · L2 ' + s.tiers[2] + ' · L3 ' + s.tiers[3] + ' · frame ' + s.frameMs + ' ms'); tprint('  Activities: ' + Object.keys(s.byActivity).map(function (k) { return k + ' ' + s.byActivity[k]; }).join(', ')); tprint('  Incidents open ' + s.incidentsOpen + ' · social ' + s.interactions); return; }
      case 'list': case 'near': {
        var f = rest[0], r = sub === 'near' ? (+rest[0] || 100) : Infinity;
        var l = Registry.all().filter(function (n) { return sub === 'near' ? (p && dist(n.pos, p) <= r) : (!f || n.profession === f || n.activity === f); });
        if (p) l.sort(function (x, y) { return dist2(x.pos, p) - dist2(y.pos, p); });
        l.slice(0, 25).forEach(function (n) { tprint('  ' + pad(n.id, 22) + pad(n.name, 18) + pad(PROFESSIONS[n.profession].label, 20) + pad(n.alive ? n.activity : 'DEAD', 10) + 'L' + n.tier + (p ? '  ' + Math.round(dist(n.pos, p)) + 'm' : '')); });
        tprint(l.length + ' match(es)' + (l.length > 25 ? ', showing 25' : ''), 'm'); return;
      }
      case 'inspect': {
        var n = findOne(rest.join(' ')); if (!n) return tprint('No NPC matches "' + rest.join(' ') + '"', 'e');
        tprint(n.name + ' (' + n.id + ') · ' + n.age + ' · ' + PROFESSIONS[n.profession].label + (n.important ? ' · important' : '') + (n.alive ? '' : ' · DEAD (' + n.deathCause + ')'), 'c');
        tprint('  ' + n.activity + ' / ' + n.state + ' · tier L' + n.tier + ' · $' + Math.round(n.money) + ' · schedule ' + n.schedule + ' · at ' + Math.round(n.pos.x) + ', ' + Math.round(n.pos.y));
        NEEDS.forEach(function (k) { tprint('  ' + pad(k, 9) + bar(n.needs[k])); });
        tprint('  Traits: ' + TRAITS.map(function (k) { return k + ' ' + n.traits[k].toFixed(2); }).join(', '), 'm');
        tprint('  Relationships ' + Object.keys(n.relationships).length + ' · memories: ' + (n.memories.slice(-5).map(function (m) { return m.kind + ' (' + m.imp.toFixed(2) + ')'; }).join(', ') || 'none'));
        return;
      }
      case 'create': { var res = SmartNPC.CreateNPC(rest[0] ? { profession: rest[0], important: true } : { important: true }, p ? { x: p.x + 3, y: p.y + 3, z: p.z } : null); if (!res.ok) return tprint(res.error, 'e'); tprint('Created ' + res.data.name + ' (' + res.data.id + '), ' + res.data.professionLabel, 'ok'); return; }
      case 'spawn': { var sn = findOne(rest.join(' ')); if (!sn) return tprint('No match', 'e'); if (p) { sn.pos = { x: p.x + 4, y: p.y + 4, z: p.z }; Grid.update(sn); } var sr = SmartNPC.SpawnNPC(sn.id); tprint(sr.ok ? (sr.data.visible ? 'Spawned ' + sn.name : 'Moved ' + sn.name + ' next to you. ' + sr.data.note) : sr.error, sr.ok ? 'ok' : 'e'); return; }
      case 'kill': { var kn = findOne(rest.join(' ')); if (!kn) return tprint('No match', 'e'); kill(kn, 'terminal'); tprint(kn.name + ' died.', 'ok'); return; }
      case 'incident': { if (!p) return tprint('Start the game first.', 'e'); var ir = Incidents.create({ type: rest[0] || 'crime', severity: +rest[1] || 1, position: p }); if (!ir.ok) return tprint(ir.error, 'e'); tprint('Incident ' + ir.data.type + ' created · ' + ir.data.units.length + ' unit(s) dispatched', 'ok'); return; }
      case 'incidents': { var li = Incidents.all(); if (!li.length) return tprint('No incidents.', 'm'); li.forEach(function (i) { tprint('  ' + pad(i.type, 18) + pad(i.status, 10) + 'sev ' + i.severity + ' · units ' + i.units.length + ' (' + i.arrived.length + ' on scene)' + (p ? ' · ' + Math.round(dist(i.pos, p)) + 'm' : '')); }); return; }
      case 'stimulus': { if (!p) return tprint('Start the game first.', 'e'); var st = stimulus(rest[0] || 'gunshot', p, 'player'); if (!st.ok) return tprint(st.error, 'e'); var rc = st.data.reactions; tprint(st.data.witnesses + ' witness(es): flee ' + rc.flee + ', report ' + rc.report + ', watch ' + rc.watch + ', confront ' + rc.confront, 'ok'); return; }
      case 'debug': case 'overlay': Overlay.toggle(); return;
      case 'events': Bus.history().slice(-(+rest[0] || 15)).forEach(function (e) { tprint('  ' + clockStr(e.simulation_timestamp) + ' ' + pad(e.event_type, 26) + (e.source_id || '') + ' ' + JSON.stringify(e.payload).slice(0, 80), 'm'); }); return;
      case 'save': Store.save(true).then(function (r) { tprint(r.ok ? 'Saved ' + r.data.saved + ' NPCs (' + r.data.backend + ')' : 'Save failed: ' + r.error, r.ok ? 'ok' : 'e'); }); return;
      case 'load': SmartNPC.Load().then(function (r) { tprint(r.ok ? 'Loaded ' + r.data.count + ' NPCs' : 'Load failed: ' + r.error, r.ok ? 'ok' : 'e'); }); return;
      case 'reset': SmartNPC.Reset().then(function (r) { tprint(r.ok ? 'Population wiped and regenerated (' + r.data.count + ')' : 'Reset failed: ' + r.error, r.ok ? 'ok' : 'e'); }); return;
      case 'pause': Clock.pause(); tprint('SmartNPC paused', 'ok'); return;
      case 'resume': Clock.resume(); if (!running) start(); tprint('SmartNPC running', 'ok'); return;
      case 'config': {
        if (!rest[0]) return tprint(JSON.stringify(CFG).slice(0, 1500), 'm');
        var path = rest[0].split('.'), val = rest[1]; var v = val === 'true' ? true : val === 'false' ? false : isFinite(+val) ? +val : val;
        var patch = {}, cur = patch; path.forEach(function (k, i) { if (i === path.length - 1) cur[k] = v; else cur = cur[k] = {}; });
        SmartNPC.SetConfig(patch, true); tprint('Set ' + rest[0] + ' = ' + JSON.stringify(v) + ' (saved)', 'ok'); return;
      }
      default: tprint('Unknown subcommand. Type "npc help".', 'e');
    }
  }
  var termArgs = ['npc smartnpc', 'npc <help|stats|list|inspect|…>', 'SmartNPC AI: population, incidents, debug', terminalHandler, true];
  if (window.RRTerminal && typeof window.RRTerminal.cmd === 'function') safe(function () { window.RRTerminal.cmd.apply(null, termArgs); });
  else (window.__RR_TERM_QUEUE = window.__RR_TERM_QUEUE || []).push(termArgs);

  // ===========================================================================
  // 23. BOOT
  // ===========================================================================
  function boot() {
    if (!CFG.enabled) { console.log(LOG, 'disabled in config'); return; }
    initialize().then(function () { if (CFG.debug.overlay) Overlay.show(); });
  }
  window.addEventListener('beforeunload', function () { writeJSON('rrsmartnpc.clock', Clock.abs()); if (initialized) Store.save(false); });
  document.addEventListener('visibilitychange', function () { if (document.hidden && initialized) Store.save(false); });
  // Optional hook-ups to other add-ons, all feature-detected:
  var R = window.RRUI;
  if (R && typeof R.on === 'function') safe(function () { R.on('start', function () { if (!initialized) boot(); }); });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else setTimeout(boot, 0);
})();
