/* Realism Roleplay: New York City region, central settings (v8.0).
 * Change the numbers here instead of editing positions anywhere else. Every NYC object
 * (ground, buildings, trees, markings, bridge, map, routes) is placed from NYC_WORLD_ORIGIN.
 *
 * Coordinates are GTA San Andreas map coordinates, the ones the in-game coordinate readout shows:
 *   x = east, y = north, z = up (metres). heading = compass degrees, 0 = north, 90 = east (clockwise).
 * The engine itself stores positions as (x, height, -y); nyc-core.js does that conversion.
 */
(function () {
  window.RRNYC_CONFIG = {
    // The anchor: where New York's road network meets the bridge (the north end of Frederick Douglass
    // Blvd / 8th Ave on the source map's northern edge). It is NOT the spawn point.
    NYC_WORLD_ORIGIN: { x: 451.34, y: -2969.32, z: -1.95, heading: 14 },

    // Which point of the source city sits on the anchor, in the source's own frame
    // (metres, x = Manhattan-grid east, z = grid south, origin = 5th Ave & 42nd St).
    // -859.7 is the 8th Ave / Frederick Douglass Blvd centreline, -7090 the northern edge of the data.
    SOURCE_PIVOT: { x: -859.7, z: -7090 },

    // Street level of New York above the anchor's z. The anchor z (-1.95) is below San Andreas sea
    // level (0), so streets are lifted to z = -1.95 + 4.0 = 2.05 m, just above the water.
    STREET_LIFT: 4.0,

    // If the city looks mirrored or turned the wrong way in-game, flip this (see README-NYC.txt).
    HEADING_CLOCKWISE: true,

    // Where a new session starts. WORLD: 'new-york' or 'san-andreas'. SPOT: an id from SPOTS below.
    // The dev menu (Worlds & locations) can change this on your own device.
    SPAWN: { WORLD: 'new-york', SPOT: 'harlem-125-lenox' },

    // Named New York spots for the dev menu teleport and the spawn point (source frame: x = grid east,
    // z = grid south, metres). They are street corners from the city data; you land on the avenue next
    // to the corner. The playable streets are Manhattan up to about 132nd St. The real New York (v8.0)
    // shows Brooklyn, Queens and New Jersey as skyline neighbourhoods without streets, so the "hood"
    // spots are in Harlem.
    SPOTS: [
      { id: 'harlem-125-lenox', name: 'Harlem: 125th St & Lenox Ave', area: 'Harlem (the hood)', x: -315.8, z: -6722.5 },
      { id: 'harlem-125-acp',   name: 'Harlem: 125th St & Adam Clayton Powell Jr Blvd', area: 'Harlem (the hood)', x: -575.7, z: -6722.5 },
      { id: 'harlem-125-fdb',   name: 'Harlem: 125th St & Frederick Douglass Blvd', area: 'Harlem (the hood)', x: -859.7, z: -6722.1 },
      { id: 'harlem-128-lenox', name: 'Harlem: 128th St & Lenox Ave', area: 'Harlem (the hood)', x: -315.1, z: -6966.3 },
      { id: 'harlem-116-lenox', name: 'Harlem: 116th St & Lenox Ave', area: 'Harlem (the hood)', x: -317.6, z: -5992.3 },
      { id: 'east-harlem-116',  name: 'East Harlem: 116th St & Lexington Ave', area: 'East Harlem (the hood)', x: 468.2, z: -5992.5 },
      { id: 'east-harlem-110',  name: 'East Harlem: 110th St & Lexington Ave', area: 'East Harlem (the hood)', x: 468.1, z: -5507.6 },
      { id: 'les-delancey',     name: 'Lower East Side: Delancey St & Essex St', area: 'Lower East Side', x: 1342.8, z: 3702.3 },
      { id: 'chinatown',        name: 'Chinatown: Canal St & Mott St', area: 'Chinatown', x: 729.6, z: 4252.2 },
      { id: 'times-square',     name: 'Times Square: 7th Ave & W 45th St', area: 'Midtown', x: -585.4, z: -245.7 },
      { id: 'wall-st',          name: 'Wall St & Broad St', area: 'Financial District', x: 298.0, z: 5722.7 }
    ],

    // The real New York (v8.0): mrdoob/slop-newyork's city, traffic and people, drawn into the game.
    // Needs WebGPU; otherwise the classic city below is used. In game: /nyc look real|classic.
    SLOP: {
      ENABLED: true,
      QUALITY: 'auto',        // low | medium | high | auto (auto = low on Chromebooks, phones and <= 4 GB devices)
      TIME: 'game',           // game = follows the game clock; or golden | midday | twilight | midnight
      BUILD_WITHIN: 4500,     // start building it when you are this close (metres)
      SHOW_WITHIN: 3500,      // draw it when you are this close
      SKY_WITHIN: 400,        // use New York's sky when you are this close (otherwise San Andreas' sky)
      CLIP_NORTH: true, CLIP_Z: -7150, // hide its Bronx / Upper Manhattan, which would sit inside Los Santos
      VIEW_DISTANCE: 16000
    },
    CLASSIC_BRIGHTNESS: 0.72, // the classic (non-WebGPU) city is drawn this much darker than v7.9

    // Quality presets. 'auto' picks 'low' when Memory saver is on or the device has <= 4 GB.
    QUALITY: 'auto',
    PRESETS: {
      low:    { near: 380, far: 1800, trees: 220, colliders: 140, chunkBudgetMs: 4 },
      medium: { near: 600, far: 2800, trees: 320, colliders: 160, chunkBudgetMs: 6 },
      high:   { near: 850, far: 4000, trees: 450, colliders: 180, chunkBudgetMs: 8 }
    },
    CHUNK: 250,               // streaming chunk size in metres (source grid)
    TALL_LOD_MIN_HEIGHT: 45,  // buildings at least this tall stay visible as the far skyline
    LOAD_WITHIN: 4500,        // start downloading NYC data when the player is this close to it (metres)

    // Bridge between San Andreas and New York
    BRIDGE: {
      // San Andreas end. null = found in-game along the heading line (first dry land north of NYC).
      // Use /nyc bridge here while standing on a road to set it; it is saved on this device.
      SA_END: null,
      SEARCH_FROM: 250, SEARCH_TO: 1800,  // metres from the anchor along the heading, for the automatic search
      FALLBACK_SA_END: { x: 681.1, y: -2047.5, z: 4.0 },
      LANES_EACH_WAY: 2, LANE_WIDTH: 3.6, MEDIAN: 1.2, WALKWAY: 2.4, RAIL_HEIGHT: 1.15,
      CLEARANCE: 14,          // extra height in the middle of the span, over the water
      LAND_RAMP: 45,          // metres of road laid on the ground at each end
      LAMP_EVERY: 40, PIER_EVERY: 60
    },

    // New York vehicles: bodies are set only here in code (players cannot add their own)
    VEHICLES: {
      // engine vehicle ids each New York body is fitted onto (the game's own physics, entry/exit, saving)
      BASE_MODELS: { taxi: 420, sedan: 426, suv: 400, minivan: 418, pickup: 422, van: 482 },
      STANDS_ENABLED: true,      // parked taxis, Citi Bikes and a helicopter at the Downtown heliport (offline only)
      AMBIENT_HELICOPTERS: 2,    // helicopters circling Midtown (scenery)
      DRESS_YAW_DEG: 180, DRESS_LIFT: 0, ENGINE_CAR_FORWARD: '-z'
    },

    // New York traffic
    TRAFFIC: {
      DENSITY: 1.0,              // 0 = none, 1 = normal, 2 = double (on top of the quality preset: low 22, medium 36, high 56 cars)
      SPAWN_RADIUS: null,        // metres; null = by quality (200 low, 250 otherwise)
      RETIRE_RADIUS: null,       // metres; null = by quality (300 low, 380 otherwise)
      COLLIDERS: 6,              // nearest traffic cars that get solid bodies you can hit
      SIGNAL_CYCLE: 40,          // seconds for one full traffic-light cycle
      TAKE_KEY: 'KeyF'           // next to a New York car with nothing else close: take it
    },

    // New York pedestrians
    PEDESTRIANS: {
      DENSITY: 1.0,              // 1 = normal (cap 70 low, 130 medium, 200 high)
      RADIUS: null               // metres around you that are populated; null = by quality
    },

    // Water around the city (the San Andreas water stops at the edge of its map)
    WATER_LEVEL: 0,
    SEA_FLOOR: -8,

    // Map / navigation
    MAP_KEY: 'KeyN',           // opens the New York map while you are in or near New York
    DEBUG: false
  };
})();
