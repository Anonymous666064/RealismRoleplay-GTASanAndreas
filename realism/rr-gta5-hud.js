/* RealismRoleplay: GTA V-style HUD (v1.0)
 * Restyles the original San Andreas HUD into a GTA V layout without rebuilding it:
 *  - square radar with a thin dark frame (radar canvas draws square when html.rr-gta5hud is set)
 *  - flat health / armour (and breath) bars directly under the radar
 *  - top-right: clean green cash ($350 instead of $00000350), small white clock, white wanted stars
 *  - area / vehicle names in plain white type, dark translucent help boxes
 * Switch with the terminal command:  hud 5   /   hud sa
 */
(function () {
  if (window.RRHud) return;
  var KEY = 'rr_hud_style_v1';
  var root = document.documentElement;
  var style = '5';
  try { var v = localStorage.getItem(KEY); if (v === 'sa' || v === '5') style = v; } catch (e) { }

  var R = 'min(calc(84 / 448 * var(--screen-h)),calc(84 / 640 * 100vw))';
  var css = [
    'html.rr-gta5hud{--rr5-radar:' + R + '}',
    /* radar: square, thin dark frame */
    'html.rr-gta5hud .minimap-button,html.rr-gta5hud .minimap-button canvas{border-radius:2px!important}',
    'html.rr-gta5hud .minimap-button{border:2px solid rgba(0,0,0,.75);box-shadow:0 2px 8px rgba(0,0,0,.55);background:rgba(10,14,18,.55)}',
    /* top-right status: no SA drop-shadow filter (also lets the bars use fixed positioning) */
    'html.rr-gta5hud .status{filter:none;top:18px;right:24px;gap:10px;align-items:center}',
    'html.rr-gta5hud .status-numbers{align-items:flex-end}',
    'html.rr-gta5hud .cash{order:1;margin-top:0;font-family:"Arial Black","Segoe UI Black",Impact,sans-serif;font-weight:900;font-style:italic;font-size:26px;letter-spacing:0;color:#72c84a;-webkit-text-stroke:0;text-shadow:0 0 2px #000,1px 1px 0 #000,2px 2px 3px rgba(0,0,0,.8)}',
    'html.rr-gta5hud .cash.negative{color:#e04040}',
    'html.rr-gta5hud .game-time{order:2;font-family:Arial,Helvetica,sans-serif;font-weight:700;font-size:15px;letter-spacing:1px;color:#fff;-webkit-text-stroke:0;text-shadow:1px 1px 2px #000;margin-top:2px}',
    'html.rr-gta5hud .weapon{width:34px;height:40px;opacity:.95;filter:drop-shadow(1px 1px 1px #000)}',
    /* wanted stars: white on, faint off, under the cash */
    'html.rr-gta5hud:not(.touch) .wanted-status{top:84px;right:24px}',
    'html.rr-gta5hud .wanted-stars{font-size:22px;letter-spacing:2px}',
    'html.rr-gta5hud .wanted-status{color:#fff;text-shadow:1px 1px 2px #000}',
    'html.rr-gta5hud .wanted-stars b{color:#fff}',
    'html.rr-gta5hud .wanted-stars i{color:rgba(255,255,255,.28);-webkit-text-stroke:0}',
    'html.rr-gta5hud .wanted-status.searching .wanted-stars b{color:#9cc4ff}',
    /* bars: flat, thin, dark track */
    'html.rr-gta5hud .bars{gap:3px;margin-top:6px}',
    'html.rr-gta5hud .health-bar,html.rr-gta5hud .armour-bar,html.rr-gta5hud .breath-bar{height:7px;border:0;box-shadow:0 0 0 1px rgba(0,0,0,.65);width:60px}',
    'html.rr-gta5hud .health-bar{order:1;background:rgba(40,80,40,.55)}html.rr-gta5hud .health-bar i{background:#5fae55}',
    'html.rr-gta5hud .armour-bar{order:2;background:rgba(40,70,110,.55)}html.rr-gta5hud .armour-bar i{background:#4a90d9}',
    'html.rr-gta5hud .breath-bar{order:3;background:rgba(80,100,120,.55)}html.rr-gta5hud .breath-bar i{background:#bfe0ff}',
    /* desktop: bars sit directly under the radar, full radar width, armour track always shown */
    'html.rr-gta5hud:not(.touch) .bars{position:fixed;margin:0;left:calc(87 / 640 * 100vw - var(--rr5-radar) / 2);top:calc(var(--screen-h) - 66 / 448 * var(--screen-h) + var(--rr5-radar) / 2 + 5px);width:var(--rr5-radar);display:flex;z-index:3;pointer-events:none}',
    'html.rr-gta5hud:not(.touch) .bars>div{flex:1 1 0;width:auto;min-width:0}',
    'html.rr-gta5hud:not(.touch) .armour-bar[hidden]{display:block}',
    /* area + vehicle names: plain white GTA V-style type, bottom right */
    'html.rr-gta5hud .location{font-family:"Segoe UI",Arial,Helvetica,sans-serif;font-weight:700;font-style:italic;font-size:calc(17 / 448 * var(--hud-h,var(--screen-h)));color:#fff;-webkit-text-stroke:0;text-shadow:1px 1px 2px #000,0 0 6px rgba(0,0,0,.6);bottom:5%}',
    'html.rr-gta5hud .vehicle-name{font-family:"Segoe UI",Arial,Helvetica,sans-serif;font-weight:700;font-style:italic;font-size:calc(19 / 448 * var(--hud-h,var(--screen-h)));color:#fff;-webkit-text-stroke:0;text-shadow:1px 1px 2px #000,0 0 6px rgba(0,0,0,.6);top:auto;bottom:calc(5% + 34 / 448 * var(--hud-h,var(--screen-h)))}',
    'html.rr-gta5hud .radio-name{font-family:"Segoe UI",Arial,sans-serif;color:#fff;-webkit-text-stroke:0;text-shadow:1px 1px 2px #000}',
    /* help + stat boxes: dark translucent panel, white text */
    'html.rr-gta5hud .help-box,html.rr-gta5hud .stat-update{background:rgba(0,0,0,.78);color:#fff;font-family:Arial,Helvetica,sans-serif;font-weight:600;border-radius:2px}',
    'html.rr-gta5hud .stat-update .stat-bar i{background:#fff}',
    /* RP status panel sits below the stars on desktop */
    'html.rr-gta5hud:not(.touch) #rr-rphud{top:122px!important}',
    /* v18: compact GTA V-style RP status card + prompt */
    'html.rr-gta5hud #rr-rphud{background:linear-gradient(90deg,rgba(0,0,0,0),rgba(0,0,0,.45));padding:6px 10px 4px 22px;border-radius:2px;font-family:"Segoe UI",Arial,sans-serif;font-size:11px;min-width:140px}',
    'html.rr-gta5hud #rr-rphud .bar{height:4px;border-radius:0;background:rgba(255,255,255,.12)}',
    'html.rr-gta5hud #rr-rpprompt{font-family:"Segoe UI",Arial,sans-serif;font-weight:600;letter-spacing:.2px}',
    'html.rr-gta5hud #rr-rp{font-family:"Segoe UI",Arial,sans-serif}'
  ].join('\n');

  function inject() {
    if (document.getElementById('rr-gta5-hud-css')) return;
    var st = document.createElement('style'); st.id = 'rr-gta5-hud-css'; st.textContent = css;
    (document.head || root).appendChild(st);
  }

  /* Cash: "$00000350" -> "$350" (GTA V shows no leading zeros); original text restored in SA mode. */
  var orig = new WeakMap(), busy = false, obs = null;
  function fmtCash(el) {
    if (busy || !el) return;
    var t = el.textContent || '';
    var m = /^(-?)\$(-?)0*(\d+)$/.exec(t.trim());
    if (!m) return;
    var neg = m[1] || m[2];
    var n = (+m[3]).toLocaleString('en-US');
    var out = (neg ? '-' : '') + '$' + n;
    if (out === t) return;
    orig.set(el, t); busy = true; el.textContent = out; busy = false;
  }
  function restoreCash(el) {
    if (!el || !orig.has(el)) return;
    busy = true; el.textContent = orig.get(el); busy = false;
  }
  function hookCash() {
    var el = document.querySelector('.game-ui .cash');
    if (!el) { setTimeout(hookCash, 1000); return; }
    if (obs) obs.disconnect();
    obs = new MutationObserver(function () { if (style === '5') fmtCash(el); });
    obs.observe(el, { childList: true, characterData: true, subtree: true });
    if (style === '5') fmtCash(el);
  }

  function apply() {
    inject();
    root.classList.toggle('rr-gta5hud', style === '5');
    var el = document.querySelector('.game-ui .cash');
    if (el) { if (style === '5') fmtCash(el); else restoreCash(el); }
  }
  function set(v) {
    v = String(v || '').toLowerCase();
    style = (v === 'sa' || v === 'original' || v === 'old') ? 'sa' : '5';
    try { localStorage.setItem(KEY, style); } catch (e) { }
    apply();
    try { window.RRUI && RRUI.toast('HUD: ' + (style === '5' ? 'GTA V style' : 'original San Andreas'), 'ok', 1500); } catch (e) { }
    return style;
  }

  apply();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', apply);
  hookCash();

  (function term(n) {
    var TT = window.RRTerminal; if (!TT || !TT.cmd) { if (n < 60) setTimeout(function () { term(n + 1); }, 1000); return; }
    TT.cmd('hud', 'hud [5|sa]', 'Switch the HUD between GTA V style (5) and the original San Andreas look (sa)', function (a) {
      var c = (a[0] || '').toLowerCase();
      if (!c) return 'HUD is ' + (style === '5' ? 'GTA V style' : 'original San Andreas') + '. Use: hud 5  or  hud sa';
      set(c); return 'HUD set to ' + (style === '5' ? 'GTA V style' : 'original San Andreas');
    });
  })(0);

  window.RRHud = { version: '1.0', style: function () { return style; }, set: set };
})();
