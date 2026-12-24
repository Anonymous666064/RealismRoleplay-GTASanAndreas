// vehicle-physics-addon.js: GTA IV style vehicle physics for Realism Roleplay.
// Heavy, weighty cars: the body leans into corners and dives under braking on soft,
// slightly bouncy springs, tyres have a grip limit so you understeer if you go in too hot,
// the handbrake kicks the rear out, and a gentle counter-steer helps you catch a slide.
//
// Parts are ported from Sketchbook by swift502 (MIT licence, (c) 2020 swift502,
// https://github.com/swift502/Sketchbook):
//  - SpringSimulator + spring(): mass/damping spring with a fixed-rate frame cache
//    (SimulatorBase), so the feel is the same at 30, 60 or 144 fps.
//  - Car.ts drift correction: steer toward the direction of travel while sliding,
//    with speedFactor = clamp(speed * 0.3, 1, inf).
//  - Car.ts gearbox: per-gear speed bands, shift up/down on power factor, shift timer.
// Adapted to work on top of the game's own Rapier vehicle (it only nudges the body with
// impulses and angular velocity; it never replaces the game's car controller).
//
// While this is on, the physics block of overhaul-drive.js stands down (no double assists);
// its HUD, fuel and suspension tune keep working. Keys: Shift+F2 opens the settings.
(() => {
  'use strict';
  const VERSION = '1.3.0'; // v9: heavier GTA IV retune (more lean/dive, softer springs, progressive grip, lift-off oversteer)

  // ---------- Sketchbook ports ----------
  function spring(source, dest, velocity, mass, damping) {
    let acceleration = dest - source;
    acceleration /= mass;
    velocity += acceleration;
    velocity *= damping;
    return { position: source + velocity, velocity };
  }
  class SpringSim { // SimulatorBase + SpringSimulator, scalar
    constructor(fps, mass, damping, start = 0) {
      this.frameTime = 1 / fps; this.mass = mass; this.damping = damping; this.offset = 0;
      this.position = start; this.velocity = 0; this.target = 0;
      this.cache = [{ position: start, velocity: 0 }, { position: start, velocity: 0 }];
    }
    simulate(timeStep) {
      const total = timeStep + this.offset;
      const n = Math.floor(total / this.frameTime);
      this.offset = total - n * this.frameTime;
      for (let i = 0; i < Math.min(n, 30); i++) {
        const last = this.cache[this.cache.length - 1];
        this.cache.push(spring(last.position, this.target, last.velocity, this.mass, this.damping));
      }
      if (this.cache.length > 2) this.cache.splice(0, this.cache.length - 2);
      const t = this.offset / this.frameTime, a = this.cache[0], b = this.cache[1];
      this.position = a.position + (b.position - a.position) * t;
      this.velocity = a.velocity + (b.velocity - a.velocity) * t;
    }
    reset(v = 0) { this.position = v; this.velocity = 0; this.target = v; this.offset = 0; this.cache = [{ position: v, velocity: 0 }, { position: v, velocity: 0 }]; }
  }

  // ---------- math ----------
  const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
  const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  function qRotate(q, x, y, z) {
    const ix = q.w * x + q.y * z - q.z * y, iy = q.w * y + q.z * x - q.x * z, iz = q.w * z + q.x * y - q.y * x, iw = -q.x * x - q.y * y - q.z * z;
    return { x: ix * q.w + iw * -q.x + iy * -q.z - iz * -q.y, y: iy * q.w + iw * -q.y + iz * -q.x - ix * -q.z, z: iz * q.w + iw * -q.z + ix * -q.y - iy * -q.x };
  }

  const DEF = {
    enabled: true,
    weight: 1,        // weight transfer: nose dive under braking, squat under power
    bodyRoll: 1,      // lean in corners
    springiness: 1,   // how bouncy the body is when it settles (GTA IV wobble)
    grip: 1,          // tyre grip limit
    understeer: 1,    // front pushes wide when you carry too much speed
    handbrake: 1,     // how much the handbrake kicks the rear out
    counterSteer: 1,  // Sketchbook drift correction (help catching slides)
    downforce: 0.5,
    engineBrake: 1,
    airControl: 1,    // stability in the air
    gearbox: true     // simulated gears/RPM (short shift lag like GTA IV)
  };
  const KEY = 'rr.vehicle.v1';
  const load = () => { try { return Object.assign({}, DEF, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { return { ...DEF }; } };
  const S = load();
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };

  const G = 9.81;
  const GEARS = [0, 0.16, 0.3, 0.46, 0.64, 0.82, 1.0]; // fraction of top speed where each gear tops out (Car.ts gearsMaxSpeeds idea)

  // Per-car state
  function newState() {
    return {
      pitch: new SpringSim(60, 9, 0.84), roll: new SpringSim(60, 9, 0.84),
      accelF: new SpringSim(60, 4, 0.6), prevFs: null, gear: 1, shiftTimer: 0, rpm: 0.15,
      top: 45, slip: 0, sliding: false, air: 0
    };
  }
  const states = new WeakMap();
  const stateOf = car => { let s = states.get(car); if (!s) { s = newState(); states.set(car, s); } return s; };
  const tele = { gear: 1, rpm: 0, slip: 0, speed: 0, sliding: false, grounded: true };

  // One physics step on a Rapier-like body. Pure enough to test without the game.
  // in: { body, fwd (world unit vector), steer (-1..1), accel, brake, hand, bike, dt }
  function step(car, inp) {
    const b = inp.body, dt = clamp(inp.dt || 0, 0, 0.1); if (!b || !dt) return null;
    const st = stateOf(car);
    const lv = b.linvel(); const av = b.angvel();
    let m = 1200; try { m = b.mass?.() || m; } catch {}
    const q = b.rotation();
    const up = qRotate(q, 0, 1, 0);
    let fwd = inp.fwd; if (!fwd) return null;
    const right = cross(fwd, up);
    const speed = Math.hypot(lv.x, lv.y, lv.z);
    const fs = dot(lv, fwd), ls = dot(lv, right);
    const grounded = up.y > 0.55 && Math.abs(dot(lv, up)) < 7;
    const bike = !!inp.bike;
    const springK = clamp(S.springiness, 0, 2);
    for (const sp of [st.pitch, st.roll]) { sp.mass = 14 - springK * 2; sp.damping = 0.6 + springK * 0.16; }

    // longitudinal acceleration (smoothed) for weight transfer
    const rawA = st.prevFs == null ? 0 : (fs - st.prevFs) / dt; st.prevFs = fs;
    st.accelF.target = clamp(rawA, -25, 25); st.accelF.simulate(dt);
    const longA = st.accelF.position;
    const yaw = dot(av, up);
    const latA = yaw * fs;

    let nav = { x: av.x, y: av.y, z: av.z };
    const addAng = (axis, w) => { nav.x += axis.x * w; nav.y += axis.y * w; nav.z += axis.z * w; };
    const imp = { x: 0, y: 0, z: 0 };
    const addImp = (v, k) => { imp.x += v.x * k; imp.y += v.y * k; imp.z += v.z * k; };

    if (grounded && !bike) {
      st.air = 0;
      // --- weight transfer and body roll on Sketchbook springs ---
      st.pitch.target = clamp(longA * 0.009 * S.weight, -0.11, 0.11);   // brake -> nose down
      st.roll.target = clamp(latA * 0.0085 * S.bodyRoll, -0.13, 0.13); // lean out of the corner
      const p0 = st.pitch.position, r0 = st.roll.position;
      st.pitch.simulate(dt); st.roll.simulate(dt);
      // drive the body by the spring's change in angle (rotation about right = pitch, about fwd = roll)
      // steer (not add to) the body's pitch/roll rate toward the spring's rate, so it can never build up into a flip
      const pRate = clamp((st.pitch.position - p0) / dt, -0.85, 0.85), rRate = clamp((st.roll.position - r0) / dt, -0.85, 0.85);
      const blend = Math.min(0.5, 30 * dt);
      addAng(right, (pRate - dot(nav, right)) * blend);
      addAng(fwd, (rRate - dot(nav, fwd)) * blend);

      // --- tyre grip limit: lateral slip is cancelled only up to what the tyres can hold ---
      const slipAngle = Math.atan2(Math.abs(ls), Math.max(2, Math.abs(fs)));
      st.slip = slipAngle;
      const dfG = clamp(0.25 * (speed / 40) ** 2 * S.downforce, 0, 0.6);
      let mu = 1.05 * S.grip * (1 + dfG);
      // progressive grip loss past the peak slip angle (GTA IV long, catchable slides instead of a sudden snap)
      mu *= 1 - 0.34 * clamp((slipAngle - 0.12) / 0.26, 0, 1);
      // weight transfer: hard braking unloads the rear, so the car rotates more (lift-off / trail-brake oversteer)
      const unload = clamp(-longA * 0.012 * S.weight, 0, 0.2); mu *= 1 - unload * 0.5;
      if (inp.hand) mu *= 0.28 / Math.max(0.3, S.handbrake);
      const want = -ls * m * Math.min(0.6, 6 * dt);  // impulse that would cancel slip quickly
      const maxImp = mu * G * m * dt;
      addImp(right, clamp(want, -maxImp, maxImp));
      st.sliding = slipAngle > 0.2 && speed > 6;

      // --- understeer: yaw rate can't exceed what the front tyres can hold ---
      if (speed > 8 && !inp.hand && S.understeer > 0) {
        const maxYaw = (mu * G / Math.max(speed, 1)) * (1.35 / S.understeer);
        if (Math.abs(yaw) > maxYaw) addAng(up, -(yaw - Math.sign(yaw) * maxYaw) * Math.min(0.5, 5 * dt));
      }
      // --- handbrake: rear steps out in the steering direction ---
      if (inp.hand && speed > 5 && (Math.abs(yaw) > 0.05 || Math.abs(inp.steer) > 0.1)) {
        const dir = Math.abs(yaw) > 0.05 ? Math.sign(yaw) : Math.sign(inp.steer) * Math.sign(fs || 1);
        addAng(up, dir * 1.9 * S.handbrake * dt * clamp(speed / 15, 0, 1.5));
      }
      // --- trail-brake rotation: braking into a turn tucks the nose in a little (weight on the front tyres) ---
      if (!inp.hand && speed > 8 && Math.abs(yaw) > 0.05 && longA < -2) addAng(up, Math.sign(yaw) * clamp(-longA - 2, 0, 12) * 0.006 * S.weight * dt * 4);
      // --- Sketchbook drift correction: rotate the nose toward the direction of travel ---
      if (st.sliding && !inp.hand && S.counterSteer > 0 && fs > 3) {
        const vel = { x: lv.x, y: 0, z: lv.z }; const vl = Math.hypot(vel.x, vel.z) || 1;
        const v1 = { x: vel.x / vl, y: 0, z: vel.z / vl };
        const ang = Math.atan2(dot(cross(fwd, v1), up), dot(fwd, v1));
        const speedFactor = clamp(speed * 0.3, 1, Infinity);
        addAng(up, clamp(ang, -0.8, 0.8) * 2.2 * S.counterSteer * dt * Math.min(1, 6 / speedFactor + 0.4));
      }
      // --- speed-sensitive steering: calm twitchy yaw at high speed when not drifting (v1.1) ---
      if (speed > 18 && !inp.hand && !st.sliding) addAng(up, -yaw * clamp((speed - 18) / 60, 0, 0.35) * Math.min(1, 4 * dt));
      // --- rolling resistance, stronger when the engine is off (coasting) ---
      if (Math.abs(fs) > 0.3) addImp(fwd, -Math.sign(fs) * Math.min(Math.abs(fs), (inp.engineOff ? 0.9 : 0.25) * dt) * m);
      // --- downforce ---
      if (speed > 8) addImp(up, -clamp(0.18 * (speed / 40) ** 2, 0, 0.5) * G * m * dt * S.downforce);
      // --- engine braking ---
      if (!inp.accel && !inp.brake && Math.abs(fs) > 1.5) addImp(fwd, -Math.sign(fs) * Math.min(Math.abs(fs), 1.3 * dt * S.engineBrake) * m);
      // --- light roll/pitch damping so the springs settle instead of rocking forever ---
      const kD = Math.min(0.4, 2.2 * dt);
      const pr = dot(nav, right), rr = dot(nav, fwd);
      addAng(right, -pr * kD * 0.5); addAng(fwd, -rr * kD * 0.5);
    } else if (!grounded) {
      // --- in the air: calm the spin so jumps land on the wheels (GTA IV cars fly flat-ish) ---
      st.air += dt;
      const k = Math.min(0.3, 1.2 * dt * S.airControl) * (up.y > 0 ? 1 : 0.3);
      const yw = dot(nav, up);
      nav = { x: nav.x - (nav.x - up.x * yw) * k, y: nav.y - (nav.y - up.y * yw) * k, z: nav.z - (nav.z - up.z * yw) * k };
      st.pitch.reset(0); st.roll.reset(0);
    } else if (bike) {
      // bikes: just a grip limit, the game handles the lean
      const slipAngle = Math.atan2(Math.abs(ls), Math.max(2, Math.abs(fs))); st.slip = slipAngle;
      const want = -ls * m * Math.min(0.5, 4 * dt), maxImp = 1.0 * S.grip * G * m * dt;
      addImp(right, clamp(want, -maxImp, maxImp));
    }

    // --- gearbox (Car.ts): speed bands, power factor, shift timer ---
    if (S.gearbox && !bike) {
      st.top = Math.max(st.top * 0.9995, Math.abs(fs) * 1.05, 25);
      const top = st.top, g = st.gear;
      const lo = GEARS[g - 1] * top, hi = GEARS[g] * top;
      const pf = (hi - Math.abs(fs)) / Math.max(1, hi - lo);
      if (st.shiftTimer > 0) st.shiftTimer = Math.max(0, st.shiftTimer - dt);
      else if (pf < 0.1 && g < GEARS.length - 1 && inp.accel) { st.gear++; st.shiftTimer = 0.22; }
      else if (g > 1 && pf > 1.2) { st.gear--; st.shiftTimer = 0.15; }
      st.rpm = clamp(0.18 + 0.82 * (Math.abs(fs) - lo) / Math.max(1, hi - lo), 0.15, 1);
      // shift lag: power drops briefly while the clutch is in
      if (st.shiftTimer > 0 && inp.accel && grounded && fs > 2) addImp(fwd, -2.2 * dt * m);
    }

    if (imp.x || imp.y || imp.z) b.applyImpulse(imp, true);
    if (typeof b.setAngvel === 'function') b.setAngvel(nav, true);

    tele.gear = st.gear; tele.rpm = st.rpm; tele.slip = st.slip; tele.speed = speed; tele.sliding = st.sliding; tele.grounded = grounded;
    return { imp, nav, grounded, slip: st.slip, gear: st.gear, rpm: st.rpm };
  }

  // ---------- game glue ----------
  const W = () => window.__WG;
  const current = () => { const w = W(); return w?.fleet?.occupied || w?.worldCar?.occupied || w?.fleet?.occupiedBike || null; };
  const bodyOf = v => v?.car?.body || v?.body || null;
  const pedalsOf = v => window.RRDrive?._pedals?.(v) || v?.input?.pedals || v?.car?.input?.pedals || W()?.input?.pedals || null;
  let fwdLearn = new Map();
  function forwardOf(v, b) {
    const f = window.RRDrive?._forwardOf?.(v, b); if (f) return f;
    // fallback: learn which local axis matches the direction of travel
    let q; try { q = b.rotation(); } catch { return null; }
    const key = v?.assets?.vehicle?.model || v?.car?.assets?.vehicle?.model || 'car';
    const idx = fwdLearn.get(key); const C = [[0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0]];
    if (idx != null) return qRotate(q, ...C[idx]);
    const lv = b.linvel(); const fsu = typeof v.forwardSpeedUnits === 'function' ? v.forwardSpeedUnits() : null;
    if (Math.hypot(lv.x, lv.z) < 5 || fsu == null || fsu <= 0) return null;
    let best = 0, bd = -2; C.forEach((c, i) => { const d = dot(qRotate(q, ...c), lv) / Math.hypot(lv.x, lv.y, lv.z); if (d > bd) { bd = d; best = i; } });
    if (bd > 0.9) fwdLearn.set(key, best);
    return null;
  }
  const isActiveFor = v => !!(S.enabled && v && bodyOf(v) && typeof bodyOf(v).applyImpulse === 'function');

  let last = 0;
  function frame() {
    const now = performance.now(); const dt = last ? Math.min(0.1, (now - last) / 1000) : 0; last = now;
    if (!S.enabled) return;
    const v = current(); if (!v) return;
    const b = bodyOf(v); if (!b || typeof b.applyImpulse !== 'function') return;
    const fwd = forwardOf(v, b); if (!fwd) return;
    const p = pedalsOf(v) || {};
    const steer = +(v.steer ?? v.car?.steer ?? p.steer ?? 0) || 0;
    const bike = v === W()?.fleet?.occupiedBike;
    // v7: cars are now driven by the built-in GTA IV / Sketchbook raycast model (window.__RR_VPHYS);
    // this add-on stands down for them so nothing is applied twice, and keeps assisting bikes only.
    if (!bike && window.__RR_VPHYS?.active) return;
    const engineOff = v.engineOn === false || v.engineRunning === false;
    try { step(v, { body: b, fwd, steer, accel: engineOff ? 0 : +(p.accelerate || 0), brake: +(p.brake || 0), hand: !!p.handbrake, bike, dt, engineOff }); }
    catch (e) { if (!frame.warned) { frame.warned = true; console.warn('[RRVehicle]', e); } }
  }
  function hook() {
    if (!window.__WG) return false;
    if (window.RROverhaul?.register) window.RROverhaul.register('vehicle-physics', frame);
    else { const prev = window.__WG_tick; window.__WG_tick = (a, c) => { if (prev) prev(a, c); try { frame(); } catch {} }; }
    return true;
  }
  if (typeof window.addEventListener === 'function') {
    if (window.__WG) hook(); else window.addEventListener('webgta:ready', () => setTimeout(hook, 0), { once: true });
  }

  // ---------- settings panel ----------
  function open() {
    const O = window.RROverhaul;
    const row = (k, label, min, max, st) => `<label style="display:flex;justify-content:space-between;gap:8px;margin:4px 0">${label}<input data-k="${k}" type="range" min="${min}" max="${max}" step="${st}" value="${S[k]}"></label>`;
    const chk = (k, label) => `<label style="display:block;margin:4px 0"><input data-k="${k}" type="checkbox" ${S[k] ? 'checked' : ''}> ${label}</label>`;
    const V = window.__RR_VPHYS, vc = V?.get?.();
    const engine = vc ? `<fieldset style="margin:0 0 8px;border:1px solid #fff3;padding:6px"><legend>Car physics engine (v7)</legend>` +
      `<label style="display:block;margin:4px 0"><input data-v="enabled" type="checkbox" ${vc.enabled ? 'checked' : ''}> Raycast car physics (replaces GTA SA)</label>` +
      `<label style="display:flex;justify-content:space-between;gap:8px;margin:4px 0">Preset<select data-v="preset"><option value="gta4" ${vc.preset === 'gta4' ? 'selected' : ''}>GTA IV (heavy, soft)</option><option value="sketchbook" ${vc.preset === 'sketchbook' ? 'selected' : ''}>Sketchbook (grippy, drifty)</option></select></label>` +
      `<p style="opacity:.7;font-size:12px;margin:4px 0">Traffic and parked cars always use the original GTA SA driving and lane system (v11).</p>` +
      ['grip', 'handbrakeGrip', 'sag', 'damping', 'rollStability', 'counterSteer', 'steerRate', 'engine', 'brake'].map(k => `<label style="display:flex;justify-content:space-between;gap:8px;margin:4px 0">${k}<input data-v="${k}" type="range" min="0" max="${k === 'steerRate' ? 8 : 2}" step="0.05" value="${vc.tuning[k]}"></label>`).join('') +
      `</fieldset><p style="opacity:.7;font-size:12px">The sliders below now only affect bikes while the raycast car physics is on.</p>` : '';
    const html = engine + chk('enabled', 'GTA IV vehicle physics') + row('weight', 'Weight transfer', 0, 2, 0.1) + row('bodyRoll', 'Body roll', 0, 2, 0.1) +
      row('springiness', 'Soft, bouncy suspension', 0, 2, 0.1) + row('grip', 'Tyre grip', 0.5, 1.6, 0.05) + row('understeer', 'Understeer', 0, 2, 0.1) +
      row('handbrake', 'Handbrake slide', 0.3, 2, 0.1) + row('counterSteer', 'Slide assist (counter-steer)', 0, 2, 0.1) + row('downforce', 'Downforce', 0, 2, 0.1) +
      row('engineBrake', 'Engine braking', 0, 2, 0.1) + row('airControl', 'Air stability', 0, 2, 0.1) + chk('gearbox', 'Gearbox with shift lag') +
      '<p style="opacity:.7;font-size:12px">Based on Sketchbook by swift502 (MIT).</p>';
    const p = O?.panel?.('Vehicle physics (GTA IV)', html);
    p?.el?.addEventListener?.('input', e => {
      const vk = e.target?.dataset?.v;
      if (vk && window.__RR_VPHYS) {
        const V = window.__RR_VPHYS;
        if (vk === 'preset') V.preset(e.target.value);
        else if (vk === 'enabled') V.set({ enabled: e.target.checked });
        else if (vk === 'scope') V.set({ scope: e.target.checked ? 'all' : 'player' });
        else V.set({ [vk]: +e.target.value });
        return;
      }
      const k = e.target?.dataset?.k; if (!k || !(k in S)) return;
      S[k] = e.target.type === 'checkbox' ? e.target.checked : +e.target.value; persist();
    });
    return !!p;
  }
  if (typeof window.addEventListener === 'function') window.addEventListener('keydown', e => {
    if (e.repeat || e.target?.tagName === 'INPUT' || e.target?.tagName === 'TEXTAREA') return;
    if (e.code === 'F2' && e.shiftKey) { e.preventDefault?.(); e.stopImmediatePropagation?.(); open(); }
  }, true);

  window.RRVehicle = {
    version: VERSION, defaults: { ...DEF },
    settings: () => ({ ...S }), get: k => S[k],
    set(k, v) { if (k in S) { S[k] = v; persist(); } return { ...S }; },
    reset() { Object.assign(S, DEF); persist(); return { ...S }; },
    active: v => isActiveFor(v === undefined ? current() : v),
    telemetry: () => ({ ...tele }), open,
    _step: step, _spring: spring, _SpringSim: SpringSim, _newState: newState, _states: states
  };
})();
