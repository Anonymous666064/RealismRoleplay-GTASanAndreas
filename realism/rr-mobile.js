// Realism Roleplay · mobile / touch support.
// The game itself already ships touch controls (stick, look pad, buttons, pause under the radar).
// This add-on makes the Realism Roleplay UI usable without a keyboard:
//  - a small "RR" button (top centre) that opens a tap menu: pause menu, phone, terminal, vehicle spawner,
//    mod shop, recorder, graphics/engine panels, fullscreen
//  - a big Close / Back button while any RR window is open (replaces the Esc key)
//  - touch-friendly CSS: bigger tap targets, full-screen scrollable panels, safe-area insets, no zoom
//  - lighter graphics defaults the first time it runs on a phone
// Active when the device has a coarse pointer (phone / tablet), or with ?touch=1. ?touch=0 turns it off.
(function () {
  'use strict';
  if (window.RRMobile) return;
  var qs = { get: function (k) { var m = String((window.location && location.search) || '').match(new RegExp('[?&]' + k + '=([^&#]*)')); return m ? decodeURIComponent(m[1]) : null; } };
  var flag = qs.get('touch');
  var coarse = false;
  try { coarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches); } catch (e) {}
  var hasTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints || 0) > 0;
  var active = flag === '1' ? true : flag === '0' ? false : (coarse || (hasTouch && Math.min(screen.width || 9999, screen.height || 9999) <= 900));
  window.RRMobile = { active: active, open: function () {}, close: function () {} };
  if (!active) return;

  var R = window.RRUI;
  if (!R) { console.warn('[RR mobile] RRUI missing'); return; }
  var h = R.h;
  document.documentElement.classList.add('rr-touch');

  // ------------------------------------------------------------ viewport: no pinch / double-tap zoom on the page
  (function () {
    var m = document.querySelector('meta[name=viewport]');
    if (!m) { m = document.createElement('meta'); m.name = 'viewport'; document.head.appendChild(m); }
    var c = m.getAttribute('content') || 'width=device-width,initial-scale=1';
    if (c.indexOf('maximum-scale') < 0) c += ',maximum-scale=1';
    if (c.indexOf('user-scalable') < 0) c += ',user-scalable=no';
    if (c.indexOf('viewport-fit') < 0) c += ',viewport-fit=cover';
    m.setAttribute('content', c);
    // iOS ignores user-scalable: stop gesture zoom ourselves.
    ['gesturestart', 'gesturechange'].forEach(function (n) { document.addEventListener(n, function (e) { e.preventDefault(); }, { passive: false }); });
    var lastTap = 0;
    document.addEventListener('touchend', function (e) {
      var t = e.target, now = Date.now();
      if (t && t.closest && t.closest('.rr-ov,#rr-phone,#rr-term,#rr-mob,#rre') && now - lastTap < 320 && !(t.closest('input,textarea,select'))) e.preventDefault();
      lastTap = now;
    }, { passive: false });
  })();

  // ------------------------------------------------------------ touch CSS for every RR window
  R.css('rr-mobile-css', [
    'html.rr-touch .rr-ov,html.rr-touch #rr-phone,html.rr-touch #rr-term,html.rr-touch #rr-mob,html.rr-touch #rre{-webkit-tap-highlight-color:transparent;touch-action:manipulation}',
    'html.rr-touch .rr-scroll,html.rr-touch #rr-pause .col,html.rr-touch #rr-mod .list,html.rr-touch #rr-ed .lib,html.rr-touch #rr-term .out,html.rr-touch #rre .box{-webkit-overflow-scrolling:touch;overscroll-behavior:contain;touch-action:pan-y}',
    'html.rr-touch .rr-btn{min-height:44px;padding:10px 14px}',
    'html.rr-touch .rr-in{min-height:44px;font-size:16px}', // 16px stops iOS zooming into inputs
    'html.rr-touch .rr-btn:hover{background:rgba(255,255,255,.08);color:#fff}html.rr-touch .rr-btn.on:hover{background:#2f9e5b}html.rr-touch .rr-btn:active{background:#fff;color:#000}',
    'html.rr-touch .rr-grid{grid-template-columns:repeat(auto-fill,minmax(140px,1fr))}',
    'html.rr-touch .rr-spawn-list{max-height:none!important}',
    'html.rr-touch #rr-toasts{left:50%;transform:translateX(-50%);top:calc(64px + env(safe-area-inset-top));align-items:center}',
    'html.rr-touch .rr-toast{min-width:0;max-width:86vw}',
    // pause menu
    '@media (max-width:900px),(max-height:560px){',
    ' html.rr-touch #rr-pause{padding:calc(8px + env(safe-area-inset-top)) calc(10px + env(safe-area-inset-right)) calc(8px + env(safe-area-inset-bottom)) calc(10px + env(safe-area-inset-left))!important}',
    ' html.rr-touch #rr-pause .title{font-size:24px}html.rr-touch #rr-pause .who{font-size:11px}',
    ' html.rr-touch #rr-pause .tabs{overflow-x:auto;flex-wrap:nowrap;margin-top:8px;scrollbar-width:none;touch-action:pan-x}',
    ' html.rr-touch #rr-pause .tabs>*{flex:none;min-height:40px}',
    ' html.rr-touch #rr-pause .body{flex-direction:column;overflow:auto}',
    ' html.rr-touch #rr-pause .menu{width:auto;flex-direction:row;overflow-x:auto;flex-wrap:nowrap}',
    ' html.rr-touch #rr-pause .menu .mi{flex:none;min-height:44px}',
    ' html.rr-touch #rr-pause .main{min-height:60vh}',
    ' html.rr-touch #rr-pause .stat{grid-template-columns:110px 1fr;font-size:13px}',
    ' html.rr-touch #rr-pause .sl{grid-template-columns:1fr 1fr 44px}',
    ' html.rr-touch #rr-pause .foot{display:none}',
    // mod shop
    ' html.rr-touch #rr-mod .side{left:calc(8px + env(safe-area-inset-left));top:calc(8px + env(safe-area-inset-top));bottom:calc(8px + env(safe-area-inset-bottom));width:min(360px,62vw)}',
    ' html.rr-touch #rr-mod .ban{height:54px}html.rr-touch #rr-mod .it{min-height:44px}',
    // recorder editor
    ' html.rr-touch #rr-ed .main{flex-direction:column}html.rr-touch #rr-ed .lib{width:auto;max-height:34vh;border-right:0}',
    ' html.rr-touch #rr-ed .top{padding-top:env(safe-area-inset-top)}',
    // terminal
    ' html.rr-touch #rr-term{padding-top:env(safe-area-inset-top)}html.rr-touch #rr-term .bar button{min-height:40px}',
    ' html.rr-touch #rr-term input{font-size:16px!important}',
    // engine / physics / free-roam panels
    ' html.rr-touch #rre .box{width:100vw;max-height:100vh;border-radius:0}html.rr-touch #rre .row{grid-template-columns:1fr 1fr 56px}',
    ' html.rr-touch #rr-vspawn{left:50%;top:50%;right:auto;bottom:auto;transform:translate(-50%,-50%);width:min(760px,94vw);max-height:90vh;max-height:90dvh;overflow:auto;padding:calc(10px + env(safe-area-inset-top)) calc(10px + env(safe-area-inset-right)) calc(10px + env(safe-area-inset-bottom)) calc(10px + env(safe-area-inset-left))}',
    ' html.rr-touch #rr-title .mi,html.rr-touch #rr-title button{min-height:46px}',
    '}',
    // the phone: scaled to fit, bottom-right above the game's buttons, tap keys
    'html.rr-touch #rr-phone{right:calc(10px + env(safe-area-inset-right));transform-origin:100% 100%;transform:scale(var(--rr-phone-scale,1))}',
    'html.rr-touch #rr-phone .k{min-height:34px}html.rr-touch #rr-phone .it{min-height:22px}',
    // RR touch button + menu
    '#rr-mob{position:fixed;left:50%;top:calc(6px + env(safe-area-inset-top));transform:translateX(-50%);z-index:9700;display:flex;gap:6px;font:600 13px/1 "Segoe UI",Roboto,Arial,sans-serif;user-select:none;-webkit-user-select:none}',
    '#rr-mob button{min-width:46px;height:40px;padding:0 12px;border-radius:20px;border:1px solid rgba(255,255,255,.28);background:rgba(10,12,16,.62);color:#fff;font:inherit;backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px)}',
    '#rr-mob button:active{background:#ffb02e;color:#000}',
    '#rr-mob .rr{background:linear-gradient(135deg,#ffd23f,#ff7a18);color:#000;border:0;font-weight:900}',
    'html.rr-mob-hidden #rr-mob .x{display:none}',
    '#rr-mobmenu{display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.6)}',
    '#rr-mobmenu .box{width:min(520px,94vw);max-height:88vh;overflow:auto;background:rgba(14,16,20,.97);border:1px solid rgba(255,255,255,.14);padding:14px;border-radius:10px}',
    '#rr-mobmenu .g{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:8px}',
    '#rr-mobmenu .g .rr-btn{min-height:56px;text-align:center;font-weight:700}'
  ].join('\n'));

  function fit() {
    var s = Math.min(1, (window.innerHeight - 20) / 540, (window.innerWidth * 0.5) / 250);
    document.documentElement.style.setProperty('--rr-phone-scale', String(Math.max(0.55, s).toFixed(3)));
  }
  fit(); window.addEventListener('resize', fit); window.addEventListener('orientationchange', function () { setTimeout(fit, 300); });

  // ------------------------------------------------------------ actions
  function started() { return R.started && R.started(); }
  function need() { if (started()) return true; R.toast('Start the game first', 'err'); return false; }
  function call(name, fn) { return function () { closeMenu(); setTimeout(function () { try { fn(); } catch (e) { console.warn('[RR mobile]', name, e); R.toast(name + ' is not available', 'err'); } }, 60); }; }
  function fullscreen() {
    var d = document, el = d.documentElement;
    if (d.fullscreenElement || d.webkitFullscreenElement) { (d.exitFullscreen || d.webkitExitFullscreen).call(d); return; }
    var f = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!f) { R.toast('Fullscreen not supported here. On iPhone: Share > Add to Home Screen.', 'err'); return; }
    try { var p = f.call(el, { navigationUI: 'hide' }); if (p && p.then) p.then(function () { try { screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(function () {}); } catch (e) {} }, function () {}); } catch (e) {}
  }
  var ACTIONS = [
    ['Pause menu', function () { window.RRPause && RRPause.open(); }],
    ['Vehicle spawner', function () { if (!need()) return; if (window.RRPause && RRPause.isOpen && RRPause.isOpen()) RRPause.close(); if (window.RRTerminal && RRTerminal.openSpawner) RRTerminal.openSpawner(); else R.toast('Spawner not loaded', 'err'); }],
    ['Phone', function () { if (!need()) return; window.RRPhone && (RRPhone.toggle ? RRPhone.toggle() : RRPhone.open()); }],
    ['Terminal', function () { window.RRTerminal && RRTerminal.toggle(); }],
    ['Mod shop', function () { if (!need()) return; window.RRModShop && RRModShop.open(); }],
    ['Remove last vehicle', function () { R.despawnLast && R.despawnLast(); }],
    ['Record clip', function () { if (!need()) return; window.RRRecorder && RRRecorder.toggle(); }],
    ['Clip editor', function () { window.RRRecorder && RRRecorder.openEditor(); }],
    ['Engine settings', function () { window.RREngine && RREngine.toggle(); }],
    ['Vehicle physics', function () { window.RRVehicle && RRVehicle.open(); }],
    ['Free-roam settings', function () { window.RRFreeRoamSettings && RRFreeRoamSettings.toggle(); }],
    ['Fullscreen', fullscreen]
  ];

  var menuEl = null;
  function openMenu() {
    if (menuEl) return;
    var g = h('div', { class: 'g' }, ACTIONS.map(function (a) { return h('button', { class: 'rr-btn', onclick: call(a[0], a[1]) }, a[0]); }));
    menuEl = h('div', { class: 'rr-ov', id: 'rr-mobmenu', onclick: function (e) { if (e.target === menuEl) closeMenu(); } },
      h('div', { class: 'box' }, [h('div', { class: 'rr-row', style: { justifyContent: 'space-between', marginBottom: '10px' } }, [h('b', null, 'Realism Roleplay'), h('button', { class: 'rr-btn', onclick: closeMenu }, 'Close')]), g,
        h('div', { class: 'rr-muted', style: { fontSize: '12px', marginTop: '10px' } }, 'Driving, walking and shooting use the game\'s own on-screen controls. The pause button under the radar also opens the pause menu.')]));
    document.body.appendChild(menuEl);
    R.open('rr-mobmenu', { onClose: function () { if (menuEl) menuEl.remove(); menuEl = null; } });
  }
  function closeMenu() { if (menuEl) R.close('rr-mobmenu'); if (menuEl) { menuEl.remove(); menuEl = null; } }

  function closeTop() {
    var t = R.top && R.top();
    if (t) { R.close(t); return; }
    if (window.RRTerminal && RRTerminal.isOpen()) { RRTerminal.close(); return; }
    if (window.RRPhone && RRPhone.isOpen && RRPhone.isOpen()) { RRPhone.close(); return; }
    if (window.RREngine && RREngine.isOpen && RREngine.isOpen()) { RREngine.close(); return; }
    try { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true })); } catch (e) {}
  }
  function anyOpen() {
    return !!((R.top && R.top()) || (window.RRTerminal && RRTerminal.isOpen()) || (window.RRPhone && RRPhone.isOpen && RRPhone.isOpen()) || (window.RREngine && RREngine.isOpen && RREngine.isOpen()));
  }

  // ------------------------------------------------------------ the floating buttons
  var bar = h('div', { id: 'rr-mob' }, [
    h('button', { class: 'rr', 'aria-label': 'Realism Roleplay menu', onclick: function () { menuEl ? closeMenu() : openMenu(); } }, 'RR'),
    h('button', { class: 'car', 'aria-label': 'Vehicle spawner', onclick: function () { ACTIONS[1][1](); } }, 'Car'),
    h('button', { class: 'ph', 'aria-label': 'Phone', onclick: function () { ACTIONS[2][1](); } }, 'Phone'),
    h('button', { class: 'x', 'aria-label': 'Close', onclick: closeTop }, '✕ Back')
  ]);
  function mount() { if (document.body && !bar.parentNode) document.body.appendChild(bar); }
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
  // Show the quick buttons only in game, the Back button only while something is open.
  function refresh() {
    mount();
    var open = anyOpen(), inGame = started();
    bar.querySelector('.x').style.display = open && !menuEl ? '' : 'none';
    bar.querySelector('.car').style.display = inGame && !open ? '' : 'none';
    bar.querySelector('.ph').style.display = inGame && !open ? '' : 'none';
    bar.style.display = document.getElementById('rr-load') ? 'none' : 'flex';
  }
  setInterval(refresh, 300);

  // ------------------------------------------------------------ lighter graphics the first time on a phone
  if (!R.store.get('mobileTuned', false)) {
    R.store.set('mobileTuned', true);
    setTimeout(function () {
      try { if (window.RRGfx) { RRGfx.set('msaa', false); RRGfx.set('adaptive', true); RRGfx.set('grain', 0); RRGfx.set('aberration', 0); } } catch (e) {}
      try { if (window.RREngine) RREngine.set('autoQuality', true); } catch (e) {}
    }, 500);
  }

  window.RRMobile = { active: true, open: openMenu, close: closeMenu, closeTop: closeTop, refresh: refresh, actions: ACTIONS.map(function (a) { return a[0]; }), fullscreen: fullscreen };
})();
