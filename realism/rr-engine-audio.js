// Realism Roleplay · Engine audio v1.1 (v20): deeper tone, rpm now follows real road speed through a 6-speed gearbox.
// v1.0 (v19) base:
// Replaces the game's GTA:SA engine loop with a live Web Audio engine driven by the vehicle physics
// add-on (rpm, gear, speed) and your throttle. Engine profiles are named after the sound sets in
// SpiritsCreations' FiveM Engine Sound Pack. That pack ships FiveM/RAGE audio files (.rel/.awc inside
// a resource), which a browser cannot play, so each profile is a tuned synthesis of that engine type.
// Toggle and pick a profile in F6 › Engine sound, or in the terminal: enginesound on|off|<profile>.
(function () {
  'use strict';
  var KEY = 'rr_engine_audio_v1';
  // cyl: firing pulses per revolution*2, idle/max in RPM, tone: lowpass base, grit: distortion, noise: intake hiss
  var PROFILES = {
    auto:        { name: 'Auto (match vehicle)' },
    lg21focusrs: { name: 'Focus RS I4 turbo', cyl: 4, idle: 850, max: 7000, tone: 900, grit: 0.45, noise: 0.10, turbo: 0.05 },
    k20a:        { name: 'Honda K20 I4 VTEC', cyl: 4, idle: 900, max: 8600, tone: 1300, grit: 0.35, noise: 0.08, turbo: 0 },
    rb26dett:    { name: 'Skyline RB26 I6 twin-turbo', cyl: 6, idle: 900, max: 8000, tone: 1200, grit: 0.30, noise: 0.09, turbo: 0.07 },
    ea888:       { name: 'VW EA888 I4 turbo', cyl: 4, idle: 800, max: 6800, tone: 800, grit: 0.30, noise: 0.08, turbo: 0.04 },
    lsxv8:       { name: 'LSX V8 muscle', cyl: 8, idle: 650, max: 6600, tone: 520, grit: 0.70, noise: 0.06, turbo: 0, lope: 0.18 },
    hellcat:     { name: 'Hellcat V8 supercharged', cyl: 8, idle: 700, max: 6500, tone: 600, grit: 0.75, noise: 0.07, turbo: 0, whine: 0.06 },
    v10s:        { name: 'Lambo V10', cyl: 10, idle: 1000, max: 8500, tone: 1500, grit: 0.45, noise: 0.07, turbo: 0 },
    f12v12:      { name: 'Ferrari V12', cyl: 12, idle: 1000, max: 9000, tone: 1900, grit: 0.35, noise: 0.06, turbo: 0 },
    diesel6:     { name: 'Truck diesel I6', cyl: 6, idle: 600, max: 3200, tone: 350, grit: 0.80, noise: 0.14, turbo: 0.06 },
    '2strkbeng': { name: '2-stroke bike', cyl: 2, idle: 1600, max: 11500, tone: 2200, grit: 0.85, noise: 0.12, turbo: 0 },
    cbr1000:     { name: 'Superbike I4', cyl: 4, idle: 1300, max: 13500, tone: 2400, grit: 0.40, noise: 0.08, turbo: 0 }
  };
  function load() { try { return Object.assign({ on: true, profile: 'auto', vol: 0.55, muteGame: true, pitch: 0.7 }, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { return { on: true, profile: 'auto', vol: 0.55, muteGame: true, pitch: 0.7 }; } }
  var cfg = load();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (e) { } applyMute(); }
  function applyMute() { window.__RR_ENGINE_MUTE = (cfg.on && cfg.muteGame && running) ? 100 : 0; }

  // Pick a profile from the vehicle model when "auto".
  function autoProfile() {
    var v = null; try { v = window.__WG_API && __WG_API.vehicle && __WG_API.vehicle(); } catch (e) { }
    var n = ''; try { n = String((v && (v.modelName || v.name || (v.model && (v.model.name || v.model)) || (v.car && v.car.modelName))) || '').toLowerCase(); } catch (e) { }
    if (/pcj|fcr|nrg|bf400|freeway|wayfarer|sanchez|faggio|pizzaboy|bmx|quad/.test(n)) return /faggio|pizzaboy|sanchez|quad/.test(n) ? '2strkbeng' : 'cbr1000';
    if (/linerun|roadtrain|tanker|flatbed|dumper|dft30|mule|benson|yankee|boxville|bus|coach|trash|cement|packer|firetruk/.test(n)) return 'diesel6';
    if (/infernus|cheetah|turismo/.test(n)) return /cheetah/.test(n) ? 'f12v12' : 'v10s';
    if (/banshee|bullet|hotring|supergt|comet/.test(n)) return 'rb26dett';
    if (/sabre|buffalo|blade|savanna|voodoo|tahoma|broadway|remington|slamvan|clover|hustler|tornado|phoenix|stallion/.test(n)) return /buffalo|phoenix/.test(n) ? 'hellcat' : 'lsxv8';
    if (/elegy|sultan|jester|flash|uranus|stratum|zr350|euros/.test(n)) return /sultan|elegy/.test(n) ? 'lg21focusrs' : 'k20a';
    return 'ea888';
  }
  function prof() { var k = cfg.profile === 'auto' ? autoProfile() : cfg.profile; return PROFILES[k] && PROFILES[k].cyl ? PROFILES[k] : PROFILES.ea888; }

  // ---------- Web Audio graph ----------
  var ac = null, g = null, running = false, lastProfile = null;
  function curve(k) { var n = 1024, c = new Float32Array(n); for (var i = 0; i < n; i++) { var x = i * 2 / n - 1; c[i] = (1 + k) * x / (1 + k * Math.abs(x)); } return c; }
  function build() {
    try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return false; }
    var o = {};
    o.out = ac.createGain(); o.out.gain.value = 0; o.out.connect(ac.destination);
    o.lp = ac.createBiquadFilter(); o.lp.type = 'lowpass'; o.lp.Q.value = 0.9; o.lp.connect(o.out);
    o.sh = ac.createWaveShaper(); o.sh.oversample = '2x'; o.sh.connect(o.lp);
    o.pre = ac.createGain(); o.pre.connect(o.sh);
    o.o1 = ac.createOscillator(); o.o1.type = 'sawtooth';
    o.o2 = ac.createOscillator(); o.o2.type = 'triangle';
    o.o3 = ac.createOscillator(); o.o3.type = 'sine'; // sub-harmonic body
    o.g1 = ac.createGain(); o.g2 = ac.createGain(); o.g3 = ac.createGain();
    o.g1.gain.value = 0.32; o.g2.gain.value = 0.10; o.g3.gain.value = 0.85;
    // second lowpass stage takes the fizz off the sawtooth
    o.lp2 = ac.createBiquadFilter(); o.lp2.type = 'lowpass'; o.lp2.Q.value = 0.7; o.lp.disconnect(); o.lp.connect(o.lp2); o.lp2.connect(o.out);
    o.o1.connect(o.g1).connect(o.pre); o.o2.connect(o.g2).connect(o.pre); o.o3.connect(o.g3).connect(o.lp);
    // lope (cam) LFO for V8 idle
    o.lfo = ac.createOscillator(); o.lfo.type = 'sine'; o.lfoG = ac.createGain(); o.lfoG.gain.value = 0; o.lfo.connect(o.lfoG).connect(o.pre.gain);
    // intake / exhaust noise
    var len = ac.sampleRate * 2, buf = ac.createBuffer(1, len, ac.sampleRate), ch = buf.getChannelData(0); for (var i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
    o.ns = ac.createBufferSource(); o.ns.buffer = buf; o.ns.loop = true; o.nbp = ac.createBiquadFilter(); o.nbp.type = 'bandpass'; o.nbp.Q.value = 0.8; o.ng = ac.createGain(); o.ng.gain.value = 0;
    o.ns.connect(o.nbp).connect(o.ng).connect(o.out);
    // turbo / supercharger whine
    o.tw = ac.createOscillator(); o.tw.type = 'sine'; o.tg = ac.createGain(); o.tg.gain.value = 0; o.tw.connect(o.tg).connect(o.out);
    [o.o1, o.o2, o.o3, o.lfo, o.ns, o.tw].forEach(function (s) { s.start(); });
    g = o; return true;
  }
  function setProfile(p) { if (!g || lastProfile === p) return; lastProfile = p; g.sh.curve = curve(p.grit * 8); g.lfoG.gain.value = p.lope || 0; }

  // ---------- inputs ----------
  var thr = 0, keys = {};
  addEventListener('keydown', function (e) { keys[e.code] = 1; if (ac && ac.state === 'suspended') ac.resume(); }, true);
  addEventListener('keyup', function (e) { keys[e.code] = 0; }, true);
  addEventListener('pointerdown', function () { if (ac && ac.state === 'suspended') ac.resume(); }, true);
  function throttleNow() {
    var t = (keys.KeyW || keys.ArrowUp) ? 1 : 0;
    try { var pads = navigator.getGamepads ? navigator.getGamepads() : []; for (var i = 0; i < pads.length; i++) if (pads[i] && pads[i].buttons[7]) t = Math.max(t, pads[i].buttons[7].value || 0); } catch (e) { }
    return t;
  }
  function inCar() { try { var a = window.__WG_API; if (!a) return false; var c = typeof a.inCar === 'function' ? a.inCar() : a.inCar; return !!(c || (a.vehicle && a.vehicle())); } catch (e) { return false; } }
  function engineOn() {
    var v = null; try { v = window.__WG_API && __WG_API.vehicle && __WG_API.vehicle(); } catch (e) { }
    if (!v) return false;
    return v.engineRunning !== false && v.engineOn !== false; // manual ignition sets engineRunning=false when off
  }
  function tele() { try { return (window.RRVehicle && RRVehicle.telemetry && RRVehicle.telemetry()) || (window.RRVehiclePhysics && RRVehiclePhysics.telemetry && RRVehiclePhysics.telemetry()) || null; } catch (e) { return null; } }

  // ---------- road speed + simulated gearbox (v1.1) ----------
  // The built-in car physics doesn't report rpm, so rpm is worked out here from the car's real speed:
  // a 6-speed box whose ratios are spread over that car's top speed (learned per model and remembered).
  var TOPKEY = 'rr_engine_audio_top_v1', tops = {}; try { tops = JSON.parse(localStorage.getItem(TOPKEY) || '{}'); } catch (e) { tops = {}; }
  var GEARS = [0, 0.19, 0.33, 0.48, 0.63, 0.80, 1.0]; // fraction of top speed at the redline in each gear
  function vehObj() { try { var w = window.__WG; return (w && w.fleet && (w.fleet.occupied || w.fleet.occupiedBike)) || (w && w.worldCar && w.worldCar.occupied) || null; } catch (e) { return null; } }
  function modelKey() { var v = vehObj(); try { return String((v && ((v.assets && v.assets.vehicle && v.assets.vehicle.model) || (v.car && v.car.assets && v.car.assets.vehicle && v.car.assets.vehicle.model) || v.modelName || v.name)) || 'car'); } catch (e) { return 'car'; } }
  function roadSpeed() {
    var v = vehObj();
    try { var b = v && ((v.car && v.car.body) || v.body); if (b && b.linvel) { var l = b.linvel(); return Math.hypot(l.x, l.z); } } catch (e) { }
    try { var T = window.__RR_VPHYS && __RR_VPHYS.telemetry && __RR_VPHYS.telemetry(); if (T && isFinite(T.speed)) return Math.abs(T.speed); } catch (e) { }
    return 0;
  }
  var gear = 1, shiftT = 0, rpmS = 0.15, lastT = performance.now(), curKey = '', top = 40, saveT = 0;
  function tick() {
    requestAnimationFrame(tick);
    var now = performance.now(), dt = Math.min(0.1, (now - lastT) / 1000); lastT = now;
    var active = cfg.on && inCar() && engineOn();
    if (!active) { if (g && running) { g.out.gain.setTargetAtTime(0, ac.currentTime, 0.12); running = false; applyMute(); } return; }
    if (!g && !build()) return;
    if (!running) { running = true; applyMute(); }
    var p = prof(); setProfile(p);
    thr += (throttleNow() - thr) * Math.min(1, dt * 6);
    // learn this model's top speed
    var k = modelKey(); if (k !== curKey) { curKey = k; top = tops[k] || (p.cyl <= 2 || p.max > 10000 ? 45 : p.max < 4000 ? 28 : 40); gear = 1; }
    var spd = roadSpeed();
    if (spd > top * 0.98) { top = spd * 1.02; tops[k] = top; if (now - saveT > 3000) { saveT = now; try { localStorage.setItem(TOPKEY, JSON.stringify(tops)); } catch (e) { } } }
    // gear selection: upshift earlier on light throttle, later on full throttle, downshift when lugging
    var bike = p.cyl <= 2 || p.max > 10000, nG = GEARS.length - 1;
    var inGear = function (gg) { return spd / Math.max(1, GEARS[gg] * top); };
    if (shiftT > 0) shiftT -= dt;
    else {
      var upAt = 0.55 + 0.38 * thr;
      if (gear < nG && inGear(gear) > upAt) { gear++; shiftT = 0.25; }
      else if (gear > 1 && inGear(gear - 1) < (thr > 0.5 ? 0.78 : 0.5)) { gear--; shiftT = 0.2; }
    }
    if (spd < 1.2) gear = 1;
    var target;
    if (spd < 1.5) target = 0.15 + 0.6 * thr; // stopped or crawling: clutch in, free revving
    else target = Math.max(0.15 + 0.05 * thr, Math.min(1, inGear(gear)));
    if (shiftT > 0.12 && thr > 0.3) target *= 0.9; // short dip while the clutch is in
    rpmS += (target - rpmS) * Math.min(1, dt * (target > rpmS ? 7 : 5));
    // keep the old physics-addon rpm for bikes if it is live (it still drives bikes)
    if (bike) { var t = tele(); if (t && t.rpm > 0.16 && isFinite(t.rpm)) rpmS = rpmS * 0.5 + t.rpm * 0.5; }
    var rpm = p.idle + (p.max - p.idle) * Math.max(0, (rpmS - 0.15) / 0.85);
    // firing frequency, then pitched down: a raw synth at the true firing rate sounds thin and whiny
    var f = rpm / 60 * Math.min(p.cyl / 2, 2.5) * (cfg.pitch || 0.7), at = ac.currentTime; // big V8/V10/V12s capped so the top end stays in range
    f = Math.max(14, Math.min(f, 320));
    g.o1.frequency.setTargetAtTime(f, at, 0.04); g.o2.frequency.setTargetAtTime(f * 1.5, at, 0.04); g.o3.frequency.setTargetAtTime(f / 2, at, 0.04);
    g.lfo.frequency.setTargetAtTime(Math.max(2, f / 8), at, 0.1);
    var cut = Math.min(2200, p.tone * 0.55 * (0.6 + 0.8 * thr) * (0.6 + 0.8 * rpmS));
    g.lp.frequency.setTargetAtTime(cut, at, 0.06); g.lp2.frequency.setTargetAtTime(cut * 1.3, at, 0.06);
    g.pre.gain.setTargetAtTime(0.4 + 0.6 * thr, at, 0.05);
    g.nbp.frequency.setTargetAtTime(250 + 900 * rpmS, at, 0.05); g.ng.gain.setTargetAtTime(p.noise * 0.6 * (0.3 + thr) * rpmS, at, 0.05);
    var boost = (p.turbo || 0) * thr * rpmS + (p.whine || 0) * rpmS;
    g.tw.frequency.setTargetAtTime(900 + 2200 * rpmS, at, 0.2); g.tg.gain.setTargetAtTime(boost * 0.08, at, 0.2);
    g.out.gain.setTargetAtTime(cfg.vol * (0.35 + 0.4 * thr + 0.25 * rpmS), at, 0.06);
    window.__RR_ENGINE_AUDIO_STATE = { speed: spd, top: top, gear: gear, rpm: Math.round(rpm), freq: Math.round(f) };
  }
  requestAnimationFrame(tick);

  // ---------- menu / terminal ----------
  function menu() {
    var rp = window.RRRP; if (!rp) return;
    rp.page({ title: 'Engine sound', build: function () {
      var items = [
        { label: 'Engine sound: ' + (cfg.on ? 'new (Web Audio)' : 'original game'), fn: function () { cfg.on = !cfg.on; save(); rp.refresh(); } },
        { label: 'Mute original engine while on: ' + (cfg.muteGame ? 'yes' : 'no'), fn: function () { cfg.muteGame = !cfg.muteGame; save(); rp.refresh(); } },
        { label: 'Volume', right: Math.round(cfg.vol * 100) + '%', fn: function () { cfg.vol = cfg.vol >= 1 ? 0.2 : Math.round((cfg.vol + 0.1) * 10) / 10; save(); rp.refresh(); } },
        { label: 'Pitch (lower = deeper)', right: Math.round((cfg.pitch || 0.7) * 100) + '%', fn: function () { var x = (cfg.pitch || 0.7) + 0.1; cfg.pitch = x > 1.21 ? 0.4 : Math.round(x * 10) / 10; save(); rp.refresh(); } }
      ];
      Object.keys(PROFILES).forEach(function (k) { items.push({ label: (cfg.profile === k ? '● ' : '○ ') + PROFILES[k].name, right: k, fn: function () { cfg.profile = k; save(); rp.refresh(); } }); });
      return { text: 'Live engine sound: rpm follows your road speed through a 6-speed gearbox, plus throttle. Profiles follow the FiveM Engine Sound Pack names.', items: items };
    } });
  }
  (function hook(n) {
    var rp = window.RRRP; if (!rp || !rp.addMenu) { if (n < 120) setTimeout(function () { hook(n + 1); }, 500); return; }
    try { rp.addMenu('Engine sound', menu, 48); } catch (e) { }
    try { var T = window.RRTerminal; if (T && T.cmd) T.cmd('enginesound esound', 'enginesound on|off|<profile>|pitch <30-150>|debug|resettop', 'Engine sound: toggle or pick a profile', function (a) {
      var x = String((a && a[0]) || '').toLowerCase();
      if (x === 'on' || x === 'off') { cfg.on = x === 'on'; save(); return 'Engine sound ' + x; }
      if (PROFILES[x]) { cfg.profile = x; save(); return 'Profile: ' + PROFILES[x].name; }
      if (x === 'pitch') { var pv = parseFloat(a[1]); if (isFinite(pv)) { cfg.pitch = Math.max(0.3, Math.min(1.5, pv > 3 ? pv / 100 : pv)); save(); } return 'Pitch: ' + Math.round(cfg.pitch * 100) + '%'; }
      if (x === 'debug') { return JSON.stringify(window.__RR_ENGINE_AUDIO_STATE || {}); }
      if (x === 'resettop') { tops = {}; try { localStorage.removeItem(TOPKEY); } catch (e) { } return 'Learned top speeds cleared'; }
      return 'Profiles: ' + Object.keys(PROFILES).join(', ');
    }); } catch (e) { }
  })(0);
  applyMute();
  window.RREngineAudio = { version: '1.1', profiles: PROFILES, config: function () { return Object.assign({}, cfg); }, set: function (o) { Object.assign(cfg, o || {}); save(); }, menu: menu, current: function () { return cfg.profile === 'auto' ? autoProfile() : cfg.profile; } };
})();
