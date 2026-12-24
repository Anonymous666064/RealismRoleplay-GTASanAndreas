// =====================================================================
//  REALISM ROLEPLAY ENGINE  ·  v1.0
//  The runtime layer that sits between the game bundle and every add-on.
//
//  What it does
//   1. One master frame loop (requestAnimationFrame) that measures real
//      frame time and drives everything registered with RR.onFrame().
//   2. A budgeted task scheduler: RR.every(ms, fn, {priority}) runs work on
//      the frame loop instead of free-running setInterval timers. Low
//      priority work is pushed to a later frame when the current one is
//      already over budget, so background chores never cause a hitch.
//   3. A time-sliced job queue: RR.walk(root, visit) walks a three.js scene
//      a slice at a time (default 1.5 ms per frame) instead of one long
//      scene.traverse() that freezes a frame.
//   4. A 60 FPS governor: watches the 1%-low and average frame time and
//      steps quality down (resolution first, then shadows/density) when the
//      game can't hold the target, and back up when there is headroom.
//   5. The __WG_tick chain: add-ons keep using
//         const prev = window.__WG_tick; window.__WG_tick = (a,b)=>{prev&&prev(a,b); ...}
//      The engine wraps every link so one add-on throwing can't kill the
//      others, and times each link so RR.profile() shows who is slow.
//   6. An event bus (RR.on / RR.emit) and service registry (RR.provide /
//      RR.use) so add-ons can talk without polling for each other.
//
//  Console: RR.info() · RR.profile() · RR.governor.set({targetFps:60}) ·
//           RR.governor.enable(false)
//  Loaded as a classic script before perf-addon.js, so it exists before the
//  game bundle and every add-on.
// =====================================================================
(function () {
  'use strict';
  if (window.RR && window.RR.engine === 'Realism Roleplay') return;

  var now = function () { return performance.now(); };
  var VERSION = '1.0.0';
  var LS = 'rr-engine-v1';
  var CFG = { targetFps: 60, frameBudgetMs: 4, sliceMs: 1.5, governor: true, minScale: 0.6, maxScale: 1 };
  try { var saved = JSON.parse(localStorage.getItem(LS) || '{}'); for (var k in saved) if (k in CFG) CFG[k] = saved[k]; } catch (e) {}
  function saveCfg() { try { localStorage.setItem(LS, JSON.stringify(CFG)); } catch (e) {} }

  // ------------------------------------------------------------ event bus + services
  var listeners = Object.create(null);
  function on(name, fn) { (listeners[name] || (listeners[name] = [])).push(fn); return function () { off(name, fn); }; }
  function off(name, fn) { var l = listeners[name]; if (!l) return; var i = l.indexOf(fn); if (i >= 0) l.splice(i, 1); }
  function once(name, fn) { var u = on(name, function (d) { u(); fn(d); }); return u; }
  function emit(name, data) {
    var l = listeners[name]; if (!l || !l.length) return;
    l = l.slice();
    for (var i = 0; i < l.length; i++) { try { l[i](data); } catch (e) { console.warn('[RR] listener', name, e); } }
  }
  var services = Object.create(null), waiters = Object.create(null);
  function provide(name, api) { services[name] = api; var w = waiters[name]; if (w) { delete waiters[name]; w.forEach(function (r) { r(api); }); } emit('service:' + name, api); return api; }
  function use(name) { return services[name] ? Promise.resolve(services[name]) : new Promise(function (r) { (waiters[name] || (waiters[name] = [])).push(r); }); }

  // ------------------------------------------------------------ frame stats
  // ring buffer of the last 120 frame times, no allocation per frame
  var N = 120, ft = new Float32Array(N), fi = 0, fCount = 0;
  var stats = { fps: 0, avgMs: 0, low1Ms: 0, frame: 0, lastMs: 0, overBudget: 0, deferred: 0 };
  var sortBuf = new Float32Array(N);
  function computeStats() {
    var n = Math.min(fCount, N); if (!n) return;
    var sum = 0; for (var i = 0; i < n; i++) { sum += ft[i]; sortBuf[i] = ft[i]; }
    stats.avgMs = sum / n; stats.fps = 1000 / stats.avgMs;
    var sub = sortBuf.subarray(0, n); sub.sort();
    stats.low1Ms = sub[Math.max(0, Math.floor(n * 0.99) - 1)];
  }

  // ------------------------------------------------------------ frame callbacks + scheduler
  var frameFns = [];   // {fn, pri}
  var tasks = [];      // {fn, every, next, pri, name, cost}
  var jobs = [];       // generators / step functions for RR.walk and RR.job
  var PRI = { critical: 0, high: 1, normal: 2, low: 3, idle: 4 };
  function pri(p) { return typeof p === 'number' ? p : (PRI[p] != null ? PRI[p] : 2); }

  function onFrame(fn, opts) {
    var e = { fn: fn, pri: pri(opts && opts.priority), name: (opts && opts.name) || fn.name || 'frame' };
    frameFns.push(e); frameFns.sort(function (a, b) { return a.pri - b.pri; });
    return function () { var i = frameFns.indexOf(e); if (i >= 0) frameFns.splice(i, 1); };
  }
  function every(ms, fn, opts) {
    var t = { fn: fn, every: Math.max(0, +ms || 0), next: now() + (opts && opts.delay != null ? opts.delay : 0), pri: pri(opts && opts.priority), name: (opts && opts.name) || fn.name || 'task', cost: 0, runs: 0, whenHidden: !!(opts && opts.whenHidden) };
    tasks.push(t);
    return function () { var i = tasks.indexOf(t); if (i >= 0) tasks.splice(i, 1); };
  }
  function after(ms, fn, opts) { var cancel = every(0, function () { cancel(); fn(); }, { delay: ms, priority: opts && opts.priority, name: opts && opts.name }); return cancel; }

  // A job is a function returning true when finished; it is called repeatedly while time is left in the slice.
  function job(step, opts) {
    return new Promise(function (resolve) { jobs.push({ step: step, done: resolve, name: (opts && opts.name) || 'job', pri: pri(opts && opts.priority) }); });
  }

  // Time-sliced scene walk. visit(obj) is called for every Object3D under root
  // (depth first, like traverse). Returns a promise that resolves when done.
  // Same-name walks are merged: if a walk with that key is still running the
  // existing promise is returned instead of starting a second one.
  var activeWalks = Object.create(null);
  function walk(root, visit, opts) {
    var key = opts && opts.key;
    if (key && activeWalks[key]) return activeWalks[key];
    if (!root) return Promise.resolve(0);
    var stack = [root], count = 0, limit = (opts && opts.limit) || Infinity;
    var p = job(function () {
      var o = stack.pop(); if (!o) return true;
      count++;
      try { if (visit(o) === false) return true; } catch (e) { /* keep going */ }
      if (count >= limit) return true;
      var ch = o.children; if (ch) for (var i = ch.length - 1; i >= 0; i--) stack.push(ch[i]);
      return stack.length === 0;
    }, { name: key || 'walk', priority: opts && opts.priority }).then(function () { if (key) delete activeWalks[key]; return count; });
    if (key) activeWalks[key] = p;
    return p;
  }

  // ------------------------------------------------------------ __WG_tick chain (crash-proof + profiled)
  var tickProfile = [];    // {name, ms, calls, errors}
  var tickHead = window.__WG_tick || null;
  function wrapLink(fn) {
    if (!fn || fn.__rrLink) return fn;
    var rec = { name: guessName(), ms: 0, calls: 0, errors: 0 };
    tickProfile.push(rec);
    var link = function (a, b) {
      var t0 = now();
      try { return fn(a, b); }
      catch (e) { rec.errors++; if (rec.errors < 5) console.warn('[RR] tick link "' + rec.name + '" threw', e); }
      finally { var d = now() - t0; rec.calls++; rec.ms = rec.ms * 0.95 + d * 0.05; }
    };
    link.__rrLink = true; link.__rrInner = fn;
    return link;
  }
  function guessName() {
    try { var s = new Error().stack || ''; var m = s.match(/realism\/([\w\-]+)\.js/g); if (m) { for (var i = 0; i < m.length; i++) if (m[i].indexOf('rr-engine') < 0) return m[i].replace('realism/', '').replace('.js', ''); } } catch (e) {}
    return 'link' + (tickProfile.length + 1);
  }
  try {
    Object.defineProperty(window, '__WG_tick', {
      configurable: true, enumerable: true,
      get: function () { return tickHead; },
      set: function (fn) { tickHead = typeof fn === 'function' ? wrapLink(fn) : fn; }
    });
    if (tickHead) tickHead = wrapLink(tickHead);
  } catch (e) { console.warn('[RR] could not install tick chain guard', e); }

  // ------------------------------------------------------------ 60 FPS governor
  // Works with perf-addon (WebGTAPerf) when present; otherwise drives the renderer directly.
  var gov = { scale: 1, step: 0, lowStreak: 0, highStreak: 0, lastChange: 0, history: [] };
  // quality steps beyond resolution: each entry is applied on top of the current preset
  var STEPS = [
    null,                                   // 0: preset as chosen
    { drawDistanceMul: 0.85 },              // 1
    { drawDistanceMul: 0.7, density: 0.75 },// 2
    { shadows: false, drawDistanceMul: 0.6, density: 0.6 } // 3: last resort
  ];
  function renderer() { var w = window.__WG; return w && w.renderer; }
  function setScale(s) {
    s = Math.max(CFG.minScale, Math.min(CFG.maxScale, s));
    if (Math.abs(s - gov.scale) < 0.01) return;
    gov.scale = s;
    var P = window.WebGTAPerf;
    if (P && P.setScale) { P.setScale(s); return; }
    if (window.__RR_PERF) return; // v6: resolution belongs to the perf budget
    var r = renderer(); if (!r) return;
    var base = Math.min(window.devicePixelRatio || 1, 2);
    try { (r.setPixelRatio ? r : r.renderer).setPixelRatio(+(base * s).toFixed(2)); } catch (e) {}
  }
  function setStep(n) {
    n = Math.max(0, Math.min(STEPS.length - 1, n)); if (n === gov.step) return;
    gov.step = n;
    var P = window.WebGTAPerf, st = STEPS[n];
    if (P && P.override) {
      var p = (P.presets && P.presets[P.level]) || {};
      P.override('drawDistance', st && st.drawDistanceMul && p.drawDistance ? Math.round(p.drawDistance * st.drawDistanceMul) : null);
      P.override('density', st && st.density != null ? Math.min(st.density, p.density || 1) : null);
      P.override('shadows', st && st.shadows === false ? false : null);
    }
    emit('quality:step', n);
  }
  function governorTick(t) {
    if (!CFG.governor || fCount < N) return;
    var w = window.__WG; if (!w || !w.renderer || w.menuOpen || document.hidden) return;
    if (t - gov.lastChange < 1500) return;          // let the last change settle
    var targetMs = 1000 / CFG.targetFps;
    // vsync: a 60 Hz display reports ~16.7 ms; allow 8% slack before calling it slow
    var slow = stats.avgMs > targetMs * 1.08 || stats.low1Ms > targetMs * 2.2;
    var fast = stats.avgMs < targetMs * 0.92 && stats.low1Ms < targetMs * 1.6;
    if (slow) { gov.lowStreak++; gov.highStreak = 0; } else if (fast) { gov.highStreak++; gov.lowStreak = 0; } else { gov.lowStreak = 0; gov.highStreak = 0; }
    if (gov.lowStreak >= 2) {
      gov.lowStreak = 0; gov.lastChange = t;
      if (gov.scale > CFG.minScale + 0.001) setScale(gov.scale - 0.1); else setStep(gov.step + 1);
      log('slower');
    } else if (gov.highStreak >= 6) {
      gov.highStreak = 0; gov.lastChange = t;
      if (gov.step > 0) setStep(gov.step - 1); else if (gov.scale < CFG.maxScale) setScale(gov.scale + 0.05);
      log('faster');
    }
  }
  function log(dir) { gov.history.push({ t: Math.round(now()), dir: dir, fps: Math.round(stats.fps), scale: +gov.scale.toFixed(2), step: gov.step }); if (gov.history.length > 30) gov.history.shift(); }

  // ------------------------------------------------------------ master loop
  var last = 0, running = false, statT = 0, govT = 0;
  function loop(t) {
    requestAnimationFrame(loop);
    var dt = last ? t - last : 16.7; last = t;
    if (dt > 250) dt = 250;                          // tab switch / long hitch: don't poison stats
    else { ft[fi] = dt; fi = (fi + 1) % N; fCount++; }
    stats.frame++; stats.lastMs = dt;
    var start = now();
    var hidden = document.hidden;

    // 1. frame callbacks (always run, in priority order)
    for (var i = 0; i < frameFns.length; i++) { var f = frameFns[i]; try { f.fn(t, dt); } catch (e) { console.warn('[RR] onFrame', f.name, e); } }

    // 2. scheduled tasks within budget (critical/high always run when due)
    var budgetEnd = start + CFG.frameBudgetMs;
    for (var j = 0; j < tasks.length; j++) {
      var k = tasks[j];
      if (t < k.next) continue;
      if (hidden && !k.whenHidden) continue;
      if (k.pri >= 2 && now() > budgetEnd) { stats.deferred++; continue; }
      var t0 = now();
      k.next = t + k.every;
      try { k.fn(t, dt); } catch (e) { console.warn('[RR] task', k.name, e); }
      k.runs++; k.cost = k.cost * 0.9 + (now() - t0) * 0.1;
    }

    // 3. time-sliced jobs get what is left (at most sliceMs)
    if (jobs.length && !hidden) {
      var sliceEnd = Math.min(budgetEnd + CFG.sliceMs, now() + CFG.sliceMs);
      var ops = 0;
      while (jobs.length) {
        var jb = jobs[0], finished = false;
        try { finished = jb.step(); } catch (e) { finished = true; console.warn('[RR] job', jb.name, e); }
        if (finished) { jobs.shift(); try { jb.done(); } catch (e) {} }
        if ((++ops & 31) === 0 && now() > sliceEnd) break;   // check the clock every 32 steps
      }
    }
    if (now() - start > CFG.frameBudgetMs + CFG.sliceMs) stats.overBudget++;

    // 4. stats twice a second, governor once a second
    if (t - statT > 500) { statT = t; computeStats(); emit('stats', stats); }
    if (t - govT > 1000) { govT = t; governorTick(t); }
  }
  function start() { if (running) return; running = true; requestAnimationFrame(loop); }

  // ------------------------------------------------------------ public API
  var RR = {
    engine: 'Realism Roleplay', version: VERSION, config: CFG,
    on: on, off: off, once: once, emit: emit, provide: provide, use: use,
    onFrame: onFrame, every: every, after: after, job: job, walk: walk,
    get stats() { return stats; },
    get hidden() { return document.hidden; },
    governor: {
      get scale() { return gov.scale; }, get step() { return gov.step; }, history: gov.history,
      enable: function (v) { CFG.governor = v !== false; saveCfg(); if (!CFG.governor) { setStep(0); setScale(1); } return CFG.governor; },
      set: function (o) { for (var k in o) if (k in CFG) CFG[k] = o[k]; saveCfg(); return Object.assign({}, CFG); },
      reset: function () { setStep(0); setScale(1); }
    },
    info: function () {
      return { engine: RR.engine, version: VERSION, fps: Math.round(stats.fps), avgMs: +stats.avgMs.toFixed(2), low1Ms: +stats.low1Ms.toFixed(2),
        targetFps: CFG.targetFps, governor: CFG.governor, resolutionScale: +gov.scale.toFixed(2), qualityStep: gov.step,
        frameCallbacks: frameFns.length, tasks: tasks.length, jobsQueued: jobs.length, deferredTasks: stats.deferred, overBudgetFrames: stats.overBudget };
    },
    profile: function () {
      var rows = tickProfile.map(function (r) { return { link: r.name, avgMs: +r.ms.toFixed(3), calls: r.calls, errors: r.errors }; })
        .concat(tasks.map(function (t) { return { task: t.name, every: t.every, avgMs: +t.cost.toFixed(3), runs: t.runs }; }));
      try { console.table(rows); } catch (e) {}
      return rows;
    }
  };
  window.RR = RR;
  window.RealismRoleplay = RR;

  // engine lifecycle events from the game
  window.addEventListener('webgta:ready', function () { emit('ready', window.__WG); });
  document.addEventListener('visibilitychange', function () { last = 0; emit(document.hidden ? 'hidden' : 'visible'); });
  start();
  console.log('%c Realism Roleplay engine ' + VERSION + ' ', 'background:#1d3b6e;color:#fff;font-weight:bold', '· target ' + CFG.targetFps + ' FPS · RR.info()');
})();
