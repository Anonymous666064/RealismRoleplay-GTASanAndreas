/* RealismRoleplay sleep + save v1.0 (GTA V style)
 * Go home (any property you own, the Grove Street house is always yours), walk up to the front door or step
 * inside, and press J to sleep. The screen fades out, the clock jumps forward, you wake up healed and the game
 * is saved: pick a save slot, or just sleep (Free Roam is saved automatically either way).
 * Terminal: sleep [hours]  (dev: sleeps anywhere)
 */
(function () {
  'use strict';
  if (window.RRSleep) return;
  var R = function () { return window.RRUI; };
  var W = function () { return window.__WG; };
  var A = function () { return window.__WG_API; };
  var toast = function (m, k, ms) { try { R().toast(m, k || 'ok', ms || 2600); } catch (e) { } };
  var typing = function (e) { var t = e.target; return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable); };
  var busy = function () { try { return !!(window.__WG_uiAnyOpen && window.__WG_uiAnyOpen()) || !!(W() && W().menuOpen); } catch (e) { return false; } };
  var inVeh = function () { try { return !!(W() && (W().inVehicle || W().vehicle)); } catch (e) { return false; } };
  var area = function () { try { var l = W() && W().lighting; return l && typeof l.area === 'number' ? l.area : 0; } catch (e) { return 0; } };
  function me() { try { var p = A() && A().position(); return p ? { x: p.x, y: -p.z, z: p.y } : null; } catch (e) { return null; } }

  var NEAR_DOOR = 9;     // metres from a home's front door
  var ENTRY_LINK = 45;   // an interior entered within this distance of a home door counts as that home
  var HOURS = 6;

  function myHomes() {
    var ph = window.RRPhone, prof = R() && R().profile, out = [];
    var ids = (prof && prof.homes && prof.homes.length ? prof.homes.slice() : []);
    if (ids.indexOf('grove') < 0) ids.unshift('grove');
    ids.forEach(function (id) {
      var l = null;
      try { l = ph && ph.homeLoc ? ph.homeLoc(id) : null; } catch (e) { }
      if (!l && id === 'grove') l = { name: 'Grove Street house', x: 2495, y: -1688, z: 13.5 };
      if (l) out.push({ id: id, name: l.name || id, x: l.x, y: l.y });
    });
    return out;
  }
  function nearestHome(p) {
    var best = null, bd = 1e12;
    myHomes().forEach(function (h) { var d = Math.hypot(h.x - p.x, h.y - p.y); if (d < bd) { bd = d; best = h; } });
    return best ? { h: best, d: bd } : null;
  }

  // Remember where the player went indoors, so an interior can be matched to the house it belongs to.
  var lastOutside = null, insideHome = null, lastArea = 0;
  function track() {
    var a = area(), p = me();
    if (a === 0) { if (p) lastOutside = p; insideHome = null; }
    else if (lastArea === 0 && lastOutside) { var n = nearestHome(lastOutside); insideHome = n && n.d < ENTRY_LINK ? n.h : null; }
    lastArea = a;
  }
  function atBed() {
    if (inVeh() || sleeping) return null;
    if (area() !== 0) return insideHome;
    var p = me(); if (!p) return null;
    var n = nearestHome(p);
    return n && n.d < NEAR_DOOR ? n.h : null;
  }

  // ---------------------------------------------------------------- prompt
  var pr = null, lastPr = 0;
  function prompt(now) {
    if (now - lastPr < 250) return; lastPr = now;
    track();
    var h = !busy() && atBed();
    if (!pr) {
      pr = document.createElement('div');
      pr.style.cssText = 'position:fixed;left:50%;bottom:150px;transform:translateX(-50%);z-index:9400;background:rgba(0,0,0,.72);color:#fff;padding:7px 14px;border-radius:4px;font:14px "Segoe UI",Arial;pointer-events:none;display:none';
      document.body.appendChild(pr);
    }
    pr.style.display = h ? 'block' : 'none';
    if (h) pr.textContent = h.name + ': press J to sleep and save';
  }

  // ---------------------------------------------------------------- sleeping
  var sleeping = false, fade = null;
  function fadeEl() {
    if (fade) return fade;
    fade = document.createElement('div');
    fade.style.cssText = 'position:fixed;inset:0;z-index:9700;background:#000;opacity:0;pointer-events:none;transition:opacity 1.2s ease;display:flex;align-items:center;justify-content:center;color:#fff;font:600 22px "Segoe UI",Arial;letter-spacing:.2em';
    document.body.appendChild(fade); return fade;
  }
  function fmtClock(m) { var h = Math.floor(m / 60) % 24, mm = m % 60; var ap = h >= 12 ? 'PM' : 'AM'; var h12 = h % 12 || 12; return h12 + (mm ? ':' + (mm < 10 ? '0' : '') + mm : '') + ' ' + ap; }

  function doSleep(hours, slot, home) {
    if (sleeping) return; sleeping = true;
    var f = fadeEl(); f.textContent = ''; f.style.pointerEvents = 'auto';
    requestAnimationFrame(function () { f.style.opacity = '1'; });
    setTimeout(function () {
      var api = A(), wakeAt = null;
      try { var now = api.time(); wakeAt = Math.round(now + hours * 60); api.time(wakeAt); } catch (e) { }
      try { var pl = W().sim.player; if (pl && pl.health < 100) pl.health = 100; } catch (e) { }
      f.textContent = 'SLEEPING…';
      setTimeout(function () {
        var saved = false;
        try {
          if (slot != null && slot >= 0) saved = R().writeSave(slot, (home ? home.name : 'Home') + ' (slept)');
          R().autosave(); if (slot == null || slot < 0) saved = true;
        } catch (e) { }
        f.textContent = '';
        f.style.opacity = '0'; f.style.pointerEvents = 'none';
        setTimeout(function () {
          sleeping = false;
          toast('You woke up' + (wakeAt != null ? ' at ' + fmtClock(((wakeAt % 1440) + 1440) % 1440) : '') + ', fully rested.' + (saved ? ' Game saved.' : ''), 'ok', 4200);
        }, 600);
      }, 1500);
    }, 1300);
  }

  // GTA V style menu: pick a slot to save into while you sleep.
  var MID = 'rr-sleep';
  function menu(home) {
    var r = R(); if (!r) return;
    if (r.isOpen(MID)) return;
    var root = document.createElement('div');
    root.style.cssText = 'position:fixed;inset:0;z-index:9650;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;font:14px "Segoe UI",Arial,sans-serif;color:#fff';
    var box = document.createElement('div');
    box.style.cssText = 'width:min(440px,92vw);max-height:86vh;overflow:auto;background:rgba(10,12,16,.96);border:1px solid rgba(255,255,255,.15);border-radius:6px;padding:16px 18px;box-shadow:0 10px 40px rgba(0,0,0,.6)';
    root.appendChild(box);
    function close() { r.close(MID); }
    function done() { if (root.parentNode) root.remove(); }
    var hrs = HOURS;
    box.innerHTML = '<div style="font-weight:700;letter-spacing:.08em;text-transform:uppercase;font-size:13px;opacity:.8">' + home.name + '</div>' +
      '<div style="font-size:22px;font-weight:700;margin:4px 0 10px">Sleep</div>';
    var hrRow = document.createElement('div'); hrRow.className = 'rr-row'; hrRow.style.marginBottom = '10px';
    [2, 6, 8, 12].forEach(function (n) {
      var b = document.createElement('button'); b.className = 'rr-btn' + (n === hrs ? ' on' : ''); b.textContent = n + ' h';
      b.onclick = function () { hrs = n; Array.prototype.forEach.call(hrRow.children, function (c) { c.classList.remove('on'); }); b.classList.add('on'); };
      hrRow.appendChild(b);
    });
    box.appendChild(hrRow);
    var lbl = document.createElement('div'); lbl.className = 'rr-h'; lbl.textContent = 'Save game while you sleep'; box.appendChild(lbl);
    var list = document.createElement('div'); list.style.cssText = 'display:flex;flex-direction:column;gap:5px';
    var saves = []; try { saves = r.saves(); } catch (e) { }
    saves.forEach(function (s, i) {
      var b = document.createElement('button'); b.className = 'rr-btn';
      b.textContent = 'Slot ' + (i + 1) + ': ' + (s ? s.name + ' · ' + new Date(s.ts).toLocaleString() : 'Empty');
      b.onclick = function () { close(); doSleep(hrs, i, home); };
      list.appendChild(b);
    });
    box.appendChild(list);
    var row = document.createElement('div'); row.className = 'rr-row'; row.style.marginTop = '12px';
    var only = document.createElement('button'); only.className = 'rr-btn'; only.textContent = 'Sleep without a save slot';
    only.onclick = function () { close(); doSleep(hrs, -1, home); };
    var cancel = document.createElement('button'); cancel.className = 'rr-btn'; cancel.textContent = 'Cancel (Esc)'; cancel.onclick = close;
    row.appendChild(only); row.appendChild(cancel); box.appendChild(row);
    document.body.appendChild(root);
    r.open(MID, { onClose: done, esc: true });
    root.addEventListener('mousedown', function (e) { if (e.target === root) close(); });
    // Esc closes this menu even when the shared key router doesn't handle it.
    var onKey = function (e) { if (!r.isOpen(MID)) { window.removeEventListener('keydown', onKey, true); return; } if (e.code === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } };
    window.addEventListener('keydown', onKey, true);
  }

  window.addEventListener('keydown', function (e) {
    if (e.code !== 'KeyJ' || e.repeat || typing(e) || sleeping || busy() || !W()) return;
    var h = atBed(); if (!h) return;
    try { if (A() && A().wanted && A().wanted() > 0) { toast('You can\'t sleep with the cops after you', 'err'); return; } } catch (er) { }
    e.preventDefault(); menu(h);
  }, true);

  function hook() { var prev = window.__WG_tick; window.__WG_tick = function (a, c) { prev && prev(a, c); try { prompt(a || performance.now()); } catch (e) { } }; }
  if (window.__WG) hook(); else window.addEventListener('webgta:ready', hook, { once: true });

  window.RRSleep = { version: '1.0', atBed: function () { return !!atBed(); }, sleep: function (h, slot) { doSleep(h || HOURS, slot == null ? -1 : slot, atBed() || { name: 'Here' }); }, homes: myHomes, menu: function () { menu(atBed() || { name: 'Here' }); } };

  var cmd = [['sleep', 'sleep [hours]', 'Sleep and save (anywhere, for testing)', function (a) { doSleep(Math.max(1, Math.min(24, +a[0] || HOURS)), -1, { name: 'Here' }); }, true]];
  if (window.RRTerminal && window.RRTerminal.cmd) cmd.forEach(function (c) { window.RRTerminal.cmd(Array.isArray(c[0]) ? c[0].join(' ') : c[0], c[1], c[2], c[3], c[4]); });
  else { window.__RR_TERM_QUEUE = window.__RR_TERM_QUEUE || []; cmd.forEach(function (c) { window.__RR_TERM_QUEUE.push(c); }); }
})();
