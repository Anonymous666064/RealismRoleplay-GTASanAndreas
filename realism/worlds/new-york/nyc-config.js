/* Realism Roleplay: New York City region, central settings (v8.3).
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
    // v8.3: New York sits where it is in real life on a 1:100 map of the United States (see US below);
    // the anchor is worked out from NYC_REAL at the bottom of this file. heading 29.02 = Manhattan's real grid.
    NYC_WORLD_ORIGIN: { x: 451.34, y: -2969.32, z: -1.95, heading: 29.02 },
    // the source city's origin (5th Ave & 42nd St) in real life
    NYC_REAL: { lat: 40.7527, lon: -73.9817 },

    // v8.3: the United States. San Andreas stays exactly where it is and stands in for California; every other
    // place is put where it is in real life, 1 game metre = SCALE real metres. Blank flat land (built in
    // three.js, with collision) fills the lower 48 states between the worlds; ocean around it. Add a state:
    // give it a REAL lat/lon and project it with RRNYC_CONFIG.usProject(lat, lon).
    US: {
      ENABLED: true,
      SCALE: 100,                                  // real metres per game metre (San Andreas itself is about 1:100)
      REF_LAT: 39,                                 // map projection: equirectangular, true scale at 39 N
      LA_REAL: { lat: 34.0522, lon: -118.2437 },   // downtown Los Angeles...
      LA_GTA: { x: 1500, y: -1300 },               // ...is downtown Los Santos
      SA_BOX: { x0: -3000, y0: -3000, x1: 3000, y1: 3000 }, // the San Andreas map: no blank land or ocean inside it
      NYC_HOLE: { x0: -9000, x1: 9000, z1: 12000 }, // New York's own water (source frame), from its northern cut south
      NYC_LAND: { x0: -14000, x1: 30000, z0: -14000, z1: 22000 }, // land around New York's real-size world (source frame)
      CELL: 500,                                   // grid size of the blank land (metres)
      LAND_DROP: 0.15,                             // blank land sits this far below New York's streets (2.05 m -> 1.9 m)
      WATER_LEVEL: -0.12, SEA_FLOOR: -8,
      OCEAN_MARGIN: 6000,                          // ocean this far beyond the coasts
      SA_HIDE_BEYOND: 2500,                        // San Andreas (its map, traffic, people) is hidden this far outside it
      // the road out of San Andreas: a bridge from Las Venturas' east shore (Linden Side) to the blank land, heading east
      BRIDGE_AT: { x: 3060, y: 1300 }, BRIDGE_SA_FALLBACK: { x: 2905, y: 1300, z: 10 }
    },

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
    // to the corner. The playable streets are Manhattan up to about 132nd St. The real New York (v8.1)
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

    // v8.4: the sides of the map. Manhattan (the middle) stays as it is. On the New Jersey side (west, across the
    // Hudson) and the Brooklyn/Queens side (east, across the East River) the old skyline blocks are gone, and the game
    // builds its own run-down neighbourhoods: a street grid, walk-ups, tenements, projects, vacant lots, warehouses,
    // street lights, power lines and trees, with Parkway Gardens (a bigger copy of the Chicago complex) on the east
    // side. A bridge on 34th St links Manhattan to the west side; the East River bridges land on the east side's grid.
    // Source frame (x = grid east, z = grid south, metres).
    DISTRICTS: {
      ENABLED: true,
      VIEW: 1500,            // build what is within this many metres (low quality: 1000)
      COLLIDE: 260,          // solid within this many metres
      CHUNK: 400,
      GRID: { SX: 150, SZ: 100, STREET: 12, AVENUE: 20, AVE_EVERY: 4, BLVD_EVERY: 6, SIDEWALK: 4 },
      AREAS: [
        { id: 'west', name: 'Westside Bottoms', side: 'New Jersey side', lands: ['newJersey'], x0: -6400, x1: -1300, z0: -7080, z1: 7600, xAlign: 0, zAlign: 640.5 },
        { id: 'east', name: 'Eastbank', side: 'Brooklyn/Queens side', lands: ['brooklyn', 'queens'], x0: 800, x1: 6600, z0: -7080, z1: 9800, xAlign: 0, zAlign: 0 }
      ],
      // the bridge across the Hudson on 34th St (z of W 34th St), 4 lanes
      HUDSON_BRIDGE: { z: 640.5, WIDTH: 18, HEIGHT: 24, GRADE: 0.06 },
      // Parkway Gardens: the Chicago complex, laid out bigger (about 2x), on the east side
      PARKWAY_GARDENS: { ENABLED: true, area: 'east', cx: 4350, cz: 6400, w: 840, d: 560 }
    },

    // The real New York (v8.1): mrdoob/slop-newyork's base map (no traffic, no people), drawn into the game.
    // Needs WebGPU: without it New York cannot be entered. Teleports wait until it has loaded.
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

    // Water around the city (the San Andreas water stops at the edge of its map)
    WATER_LEVEL: 0,
    SEA_FLOOR: -8,

    // Map / navigation
    MAP_KEY: 'KeyN',           // opens the New York map while you are in or near New York
    DEBUG: false
  };
  // ---- v8.3: real-world placement ----
  var C = window.RRNYC_CONFIG, U = C.US || {};
  C.usProject = function (lat, lon) {
    var R = 6371000, k = Math.PI / 180, S = U.SCALE || 100, la = U.LA_REAL || { lat: 34.0522, lon: -118.2437 }, g = U.LA_GTA || { x: 1500, y: -1300 };
    return { x: g.x + R * (lon - la.lon) * k * Math.cos((U.REF_LAT || 39) * k) / S, y: g.y + R * (lat - la.lat) * k / S };
  };
  if (U.ENABLED !== false && C.NYC_REAL) {
    // put the source origin (5th Ave & 42nd St) on its real spot: solve the anchor from the pivot and heading
    var o = C.NYC_WORLD_ORIGIN, pv = C.SOURCE_PIVOT, E = C.usProject(C.NYC_REAL.lat, C.NYC_REAL.lon);
    var th = o.heading * Math.PI / 180 * (C.HEADING_CLOCKWISE === false ? -1 : 1), c = Math.cos(th), s = Math.sin(th);
    var ex = E.x, ez = -E.y, ax = ex + pv.x * c - pv.z * s, az = ez + pv.x * s + pv.z * c;
    o.x = Math.round(ax * 100) / 100; o.y = Math.round(-az * 100) / 100;
  }
  // v8.4: tell the city picture which side areas the game rebuilds (their old buildings are left out)
  if (C.DISTRICTS && C.DISTRICTS.ENABLED !== false) window.RRNYC_SLOP_CLEAR = (C.DISTRICTS.AREAS || []).map(function (a) { return { x0: a.x0, x1: a.x1, z0: a.z0, z1: a.z1 }; });
})();
