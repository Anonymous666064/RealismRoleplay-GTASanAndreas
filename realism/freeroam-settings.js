// Realism Roleplay · Free Roam settings (F4). Gameplay toggles only, backed by window.RRGameplay.
(function () {
  'use strict';
  var LABELS = {
    noRoadblocks: 'Remove police roadblocks / barriers',
    openCities: 'All cities open (no locked bridges)',
    openBuildings: 'All buildings enterable, any time',
    pressE: 'Press E to enter buildings (no walk-in triggers)',
    gpsOnly: 'Minimap only in vehicles (GPS)'
  };
  var box;
  function api() { return window.RRGameplay; }
  function build() {
    box = document.createElement('div');
    box.id = 'rr-freeroam-settings';
    box.style.cssText = 'position:fixed;top:60px;right:20px;z-index:99980;background:rgba(10,14,16,.92);color:#e8e8e8;font:13px Arial,sans-serif;padding:14px 16px;border:1px solid #3a5;border-radius:6px;min-width:300px;display:none';
    document.body.appendChild(box);
    render();
  }
  function render() {
    var g = api(); if (!g || !box) return;
    var cur = g.get();
    box.innerHTML = '<b style="font-size:15px">Free Roam settings</b> <span style="color:#889">(F4)</span><br><br>';
    Object.keys(LABELS).forEach(function (k) {
      var l = document.createElement('label'); l.style.cssText = 'display:block;margin:6px 0;cursor:pointer';
      var c = document.createElement('input'); c.type = 'checkbox'; c.checked = !!cur[k];
      c.onchange = function () { var p = {}; p[k] = c.checked; g.set(p); };
      l.appendChild(c); l.appendChild(document.createTextNode(' ' + LABELS[k])); box.appendChild(l);
    });
    var r = document.createElement('button'); r.textContent = 'Reset to defaults';
    r.style.cssText = 'margin-top:8px;padding:5px 10px;background:#222;color:#fff;border:1px solid #555;cursor:pointer';
    r.onclick = function () { g.set(typeof g.defaults === 'function' ? g.defaults() : g.defaults); render(); }; box.appendChild(r);
  }
  function toggle() {
    if (!box) build();
    var open = box.style.display === 'none';
    box.style.display = open ? 'block' : 'none';
    if (open) { render(); window.__WG_uiOpen && window.__WG_uiOpen('freeroam-settings'); }
    else window.__WG_uiClose && window.__WG_uiClose('freeroam-settings');
  }
  window.addEventListener('keydown', function (e) { if (e.key === 'F4') { e.preventDefault(); toggle(); } }, true);
  window.RRFreeRoamSettings = { toggle: toggle };
})();
