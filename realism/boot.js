// Realism Roleplay · Free Roam boot. Loads ONLY the Realism Roleplay engine scripts, in order.
// No old graphics, overhaul, performance or UI add-ons are loaded.
(function () {
  'use strict';
  var base = (document.currentScript && document.currentScript.src) ? document.currentScript.src.replace(/boot\.js(\?.*)?$/, '') : './realism/';
  var files = ['rr-core.js', 'rr-engine.js', 'engine-panel-addon.js', 'vehicle-physics-addon.js', 'rr-vehicle-system.js', 'freeroam-settings.js', 'rr-ui-core.js', 'rr-start.js', 'rr-gfx.js', 'rr-lantern.js', 'rr-modshop.js', 'rr-pause.js', 'rr-terminal.js', 'rr-phone.js', 'rr-radio.js', 'rr-dashboard.js', 'rr-sleep.js', 'rr-charges-data.js', 'rr-charges.js', 'rr-police.js', 'rr-perf.js', 'rr-pad.js', 'rr-recorder.js', 'rr-mobile.js', 'rr-custom.js', 'rr-world.js', 'rr-taser.js', 'rr-grove.js', 'rr-rarecars.js', 'rr-mem.js', 'rr-vegfix.js', 'rr-remix.js', 'rr-vehicles.js', 'rr-vehicle-config.js', 'rr-boost.js', 'rr-markers.js', 'rr-marker-style.js', 'rr-roleplay.js', 'rr-jobs.js', 'rr-smartnpc.js', 'rr-clothing.js', 'rr-housing.js', 'rr-places.js', 'rr-interiors.js', 'rr-property-markers.js', 'rr-engine-audio.js', 'rr-coords.js', 'rr-gta5-hud.js', 'rr-weapons.js', 'rr-inventory.js', 'rr-equipment.js', 'rr-rp-framework.js', 'rr-cloth.js', 'rr-roads.js', 'rr-visuals.js', 'rr-atmosphere-config.js', 'rr-atmosphere.js', 'rr-items-config.js', 'rr-slots.js', 'rr-flashlight.js', 'rr-medkits.js', 'rr-ui-theme.js', 'rr-hud-compact.js', 'rr-radio-ui.js'];
  var VER = '37';
  window.__RR_BOOT = { version: VER, files: files.slice(), loaded: [], failed: [], started: Date.now() };
  (function next(i) {
    if (i >= files.length) { window.__RR_BOOT.done = Date.now(); return; }
    var s = document.createElement('script');
    s.src = base + files[i] + '?v=' + VER; // version tag: never run a stale cached copy
    s.onload = function () {
      window.__RR_BOOT.loaded.push(files[i]);
      if (files[i] === 'rr-core.js' && window.RRCore) {
        // Core is up: hand it the boot record and back up saved settings BEFORE any add-on can migrate them.
        try { window.RRCore.diag.boot = window.__RR_BOOT; window.RRCore.store.bootBackup(VER); } catch (e) { console.warn('[RR boot] core init failed', e); }
      }
      next(i + 1);
    };
    s.onerror = function () {
      console.warn('[RR boot] could not load', files[i]);
      window.__RR_BOOT.failed.push({ file: files[i], t: Date.now() });
      try { if (window.RRCore) window.RRCore.diag.asset(files[i], 'script failed to load'); } catch (e) { }
      next(i + 1); // one missing add-on never stops the rest of the game from loading
    };
    document.head.appendChild(s);
  })(0);
})();
