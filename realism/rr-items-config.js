// Realism Roleplay · ITEM SETTINGS (v32) — the one file to edit for the flashlight and medkits.
// Change a value, save, reload the page. Nothing else needs touching.
// Units: metres, degrees (for angles/rotations), colours as '#rrggbb'.
// Live tweaking in-game: open the terminal and type  flashlight reload  after editing window.RRItemsConfig in the console.
(function () {
  'use strict';
  window.RRItemsConfig = window.RRItemsConfig || {
    flashlight: {
      // ---- 3D model held in the character's hand -------------------------------------------------
      // Path is relative to the custom/ folder (custom/models/flashlight.glb), or a full https:// URL, or /absolute/path.
      // If the file is missing or fails to load, a simple built-in flashlight mesh is used instead.
      modelPath: 'models/flashlight.glb',
      modelScale: 1.0,                          // one number, or { x: 1, y: 1, z: 1 }
      modelOffset: { x: 0.04, y: 0.02, z: 0.05 },   // position inside the hand bone
      modelRotation: { x: 0, y: 0, z: -90 },    // degrees, rotation inside the hand bone
      handBone: 24,                             // native character bone index for the right hand
      proceduralFallback: true,                 // show the built-in mesh while/if the .glb can't be loaded
      glbLoadTimeoutMs: 15000,
      // used only when there is no hand bone (first-person / bone not found): model sits in front of the camera
      cameraOffset: { x: 0.22, y: -0.2, z: -0.45 },

      // ---- the light -----------------------------------------------------------------------------
      light: {
        type: 'spot',                           // 'spot' (cone, recommended) or 'directional'
        color: '#ffffff',                       // bright white
        intensity: 6.0,                         // brightness
        distance: 28,                           // spot: how far it reaches (0 = no limit)
        angleDeg: 22,                           // spot: half-angle of the cone
        penumbra: 0.35,                         // spot: soft edge 0..1
        decay: 1.0,                             // spot: falloff
        castShadow: false,                      // true looks nicer but costs FPS on low-end devices
        groundTargetDistance: 6,                // the beam aims at the ground this far in front of the character
        originHeight: 1.15,                     // height of the beam origin above the character's feet (if no hand bone)
        followHand: true                        // beam starts at the flashlight in the hand when possible
      },

      // ---- visible beam cone + bright spot on the ground -----------------------------------------
      beam: { visible: true, opacity: 0.10, color: '#ffffff' },
      groundSpot: { enabled: true, radius: 1.6, opacity: 0.35, color: '#ffffff' }
    },

    medkits: {
      startCount: 2,                            // medkits every new player spawns with (given once per save)
      houseSpawns: {
        enabled: true,
        perHouse: 1,                            // medkits per home interior
        respawnMinutes: 30,                     // a taken medkit comes back after this long (0 = never)
        streamRadius: 60,                       // only place medkits for houses this close to the player
        offset: { x: 0.8, y: 0, z: 0.05 },      // shift from the kitchen/fridge spot (SA units: x/y = floor, z = height above floor)
        spacing: 0.45                           // gap between medkits when perHouse > 1
      }
    }
  };
})();
