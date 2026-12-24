/* RealismRoleplay-sa v33: Atmosphere config (edit these numbers to tune the look).
 * Saved player settings (terminal "atmo ...") override these defaults.
 * Load order: this file runs before rr-atmosphere.js. */
window.RRAtmosphereConfig = window.RRAtmosphereConfig || {
  enabled: true,
  quality: 'auto',        // auto | low | medium | high | ultra   (cloud ray-march steps)

  // (E) Darker, punchier shading. 0 = vanilla, 10 = the "10x darker" look asked for.
  darkness: 10,           // 0..10
  nightDarkness: 0.55,    // extra darkening at night (0..1)
  saturation: 1.08,       // small boost so dark scenes do not look grey
  vignette: 0.28,

  // (B) Ambient + atmospheric lighting
  ambient: 0.7,           // 0..1 how strongly the time-of-day ambient tint is applied
  atmosphere: 0.65,       // 0..1 sky scattering (horizon glow, sun halo, aerial-perspective fog tint)

  // (C) Volumetric clouds
  clouds: 'auto',         // 'auto' = follow weather, or a number 0..1 for fixed coverage
  cloudDensity: 1.0,      // 0.2..2
  cloudBase: 520,         // metres above sea level
  cloudTop: 1050,
  cloudSpeed: 1.0,        // wind speed multiplier

  // (D) Sun rays (screen-space god rays)
  rays: 0.75,             // 0..1.5
  raySamples: 48,         // 16..64

  adaptive: true          // lower cloud/ray quality automatically if FPS drops
};
