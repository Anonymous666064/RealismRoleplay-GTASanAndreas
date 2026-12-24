/* RealismRoleplay vehicle system v1.0
 * Manual ignition (I), headlights (K), blinkers (, left  . right  / hazards), HUD strip, touch buttons.
 * The game (TS) leaves the engine OFF when the player gets in (window.__RR_MANUAL_IGNITION !== false).
 * Cars render blinkers through car.rrBlinker (0 off, 1 left, 2 right, 3 hazards) and headlights through car.rrHeadlights.
 */
(function () {
  'use strict';
  if (window.RRVehicleSystem) return;
  const W = () => window.__WG;
  const toast = (m, k, ms) => { try { window.RRUI?.toast?.(m, k || 'ok', ms || 1600); } catch {} };
  const veh = () => { try { return W()?.vehicle || null; } catch { return null; } };
  const typing = e => { const t = e.target; return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable); };
  const busy = () => { try { return !!(window.__WG_uiAnyOpen?.() || W()?.menuOpen); } catch { return false; } };
  const wrecked = v => !!(v && (v.wrecked || v.engineBroken));
  const isOn = v => !!(v && (v.engineRunning === true || v.engineOn === true) && v.engineRunning !== false);

  // ---------- sound (tiny WebAudio clicks, no assets) ----------
  let ac = null;
  const ctx = () => { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); return ac; } catch { return null; } };
  function beep(freq, dur, vol, type) {
    const a = ctx(); if (!a) return;
    const o = a.createOscillator(), g = a.createGain();
    o.type = type || 'square'; o.frequency.value = freq; g.gain.value = vol || 0.04;
    g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + dur);
    o.connect(g).connect(a.destination); o.start(); o.stop(a.currentTime + dur);
  }
  function starter() { // cranking: a few rough low pulses
    const a = ctx(); if (!a) return;
    for (let i = 0; i < 5; i++) setTimeout(() => beep(55 + Math.random() * 15, 0.09, 0.06, 'sawtooth'), i * 120);
  }

  // ---------- engine ----------
  let cranking = null;
  function toggleEngine() {
    const v = veh(); if (!v) return;
    if (cranking) return;
    if (wrecked(v)) { toast('Engine is broken', 'err'); return; }
    if (!isOn(v) && window.RRFuel && window.RRFuel.empty(v)) { starter(); toast('Out of fuel. Push it to a gas station or call it in.', 'err'); return; }
    if (isOn(v)) { v.engineRunning = false; toast('Engine off'); beep(120, 0.15, 0.04, 'sine'); return; }
    starter(); toast('Starting engine…', 'ok', 800);
    const target = v;
    cranking = setTimeout(() => {
      cranking = null;
      if (veh() !== target || wrecked(target)) return;
      target.engineRunning = true; toast('Engine started'); hint(false);
    }, 700);
  }

  // ---------- lights ----------
  function toggleHeadlights() {
    const v = veh(); if (!v) return;
    // undefined (game auto) -> on -> off -> on ...
    const cur = v.rrHeadlights === undefined ? !!v.lightsOn : v.rrHeadlights;
    v.rrHeadlights = !cur; beep(900, 0.04, 0.03);
    toast(v.rrHeadlights ? 'Headlights on' : 'Headlights off');
  }
  function setBlinker(n) {
    const v = veh(); if (!v) return;
    v.rrBlinker = (v.rrBlinker | 0) === n ? 0 : n;
    blinkStartSteer = null;
    beep(1400, 0.03, 0.03);
  }

  // ---------- keys ----------
  window.addEventListener('keydown', e => {
    if (e.repeat || typing(e) || busy() || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!veh()) return;
    let used = true;
    switch (e.code) {
      case 'KeyI': toggleEngine(); break;
      case 'KeyK': toggleHeadlights(); break;
      case 'Comma': setBlinker(1); break;
      case 'Period': setBlinker(2); break;
      case 'Slash': setBlinker(3); break;
      default: used = false;
    }
    if (used) { e.preventDefault(); e.stopPropagation(); }
  }, true);

  // ---------- HUD ----------
  const css = document.createElement('style');
  css.textContent = `#rr-vs{position:fixed;left:50%;bottom:14px;transform:translateX(-50%);z-index:9500;display:none;gap:10px;align-items:center;
  font:600 13px system-ui,sans-serif;color:#ddd;background:rgba(0,0,0,.55);padding:6px 12px;border-radius:10px;pointer-events:none;user-select:none}
  #rr-vs span{opacity:.35;transition:opacity .08s}#rr-vs span.on{opacity:1}#rr-vs .bl.on{color:#ffb000;text-shadow:0 0 8px #ffb000}
  #rr-vs .eng.on{color:#5f5}#rr-vs .eng.off{color:#f66;opacity:1}#rr-vs .hl.on{color:#bfe3ff;text-shadow:0 0 8px #bfe3ff}
  #rr-vs-hint{position:fixed;left:50%;bottom:56px;transform:translateX(-50%);z-index:9500;display:none;font:600 15px system-ui,sans-serif;color:#fff;
  background:rgba(0,0,0,.6);padding:8px 14px;border-radius:8px;pointer-events:none}
  #rr-vs-touch{position:fixed;right:10px;top:40%;z-index:9500;display:none;flex-direction:column;gap:8px}
  #rr-vs-touch button{width:52px;height:44px;border-radius:10px;border:1px solid #fff4;background:rgba(0,0,0,.5);color:#fff;font:700 14px system-ui}`;
  (document.head || document.documentElement).appendChild(css);
  const hud = document.createElement('div'); hud.id = 'rr-vs';
  hud.innerHTML = '<span class="bl l">◀</span><span class="eng">ENGINE</span><span class="hl">◉ LIGHTS</span><span class="bl r">▶</span>';
  const hintEl = document.createElement('div'); hintEl.id = 'rr-vs-hint'; hintEl.textContent = 'Press I to start the engine';
  const touch = document.createElement('div'); touch.id = 'rr-vs-touch';
  touch.innerHTML = '<button data-a="eng">🔑</button><button data-a="hl">💡</button><button data-a="l">◀</button><button data-a="r">▶</button><button data-a="hz">⚠</button>';
  touch.addEventListener('pointerdown', e => {
    const a = e.target?.dataset?.a; if (!a) return; e.preventDefault(); e.stopPropagation();
    ({ eng: toggleEngine, hl: toggleHeadlights, l: () => setBlinker(1), r: () => setBlinker(2), hz: () => setBlinker(3) })[a]?.();
  });
  const mount = () => { if (!document.body) return setTimeout(mount, 50); document.body.append(hud, hintEl, touch); };
  mount();
  const isTouch = () => matchMedia?.('(pointer:coarse)').matches || 'ontouchstart' in window;
  let hintTimer = null;
  function hint(show) {
    hintEl.style.display = show ? 'block' : 'none';
    clearTimeout(hintTimer); if (show) hintTimer = setTimeout(() => (hintEl.style.display = 'none'), 6000);
    if (show && isTouch()) hintEl.textContent = 'Tap 🔑 to start the engine';
  }

  // ---------- per-frame ----------
  let lastV = null, blinkStartSteer = null, steerPeak = 0;
  function frame() {
    const v = veh();
    if (v !== lastV) {
      if (lastV) { try { lastV.rrBlinker = 0; lastV.rrHeadlights = undefined; } catch {} }
      if (cranking) { clearTimeout(cranking); cranking = null; }
      lastV = v; steerPeak = 0;
      if (v && !isOn(v) && !wrecked(v) && window.__RR_MANUAL_IGNITION !== false) hint(true); else hint(false);
    }
    const show = !!v && !busy();
    hud.style.display = show ? 'flex' : 'none';
    touch.style.display = show && isTouch() ? 'flex' : 'none';
    if (!v) return;
    const b = v.rrBlinker | 0, phase = Math.floor(performance.now() / 370) % 2 === 0;
    const q = s => hud.querySelector(s);
    q('.l')?.classList.toggle('on', phase && (b === 1 || b === 3));
    q('.r')?.classList.toggle('on', phase && (b === 2 || b === 3));
    const on = isOn(v), eng = q('.eng');
    if (eng) { eng.classList.toggle('on', on); eng.classList.toggle('off', !on); }
    if (eng) eng.textContent = wrecked(v) ? 'ENGINE ✖' : on ? 'ENGINE ON' : 'ENGINE OFF';
    q('.hl')?.classList.toggle('on', !!v.lightsOn);
    // tick sound in sync with the lamps
    if (b && phase !== frame.lastPhase) beep(phase ? 1800 : 1300, 0.025, 0.02);
    frame.lastPhase = phase;
    // auto-cancel left/right blinker once a turn in that direction is done
    if (b === 1 || b === 2) {
      const steer = +(v.steer ?? v.car?.steer ?? 0) || 0, dir = b === 1 ? 1 : -1;
      // sign convention differs between vehicles: track magnitude toward either side, cancel on return to centre
      const s = Math.abs(steer);
      if (s > 0.45) steerPeak = Math.max(steerPeak, s);
      else if (steerPeak > 0.45 && s < 0.1) { v.rrBlinker = 0; steerPeak = 0; }
      void dir;
    } else steerPeak = 0;
  }
  function hook() {
    if (!window.__WG) return false;
    const prev = window.__WG_tick;
    window.__WG_tick = (a, c) => { if (prev) prev(a, c); try { frame(); } catch (e) { if (!hook.w) { hook.w = 1; console.warn('[RRVehicleSystem]', e); } } };
    return true;
  }
  if (window.__WG) hook(); else window.addEventListener('webgta:ready', () => setTimeout(hook, 0), { once: true });

  window.RRVehicleSystem = { version: '1.0.0', toggleEngine, toggleHeadlights, setBlinker, keys: { engine: 'I', headlights: 'K', left: ',', right: '.', hazards: '/' } };
})();
