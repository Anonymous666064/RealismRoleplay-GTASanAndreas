Realism Roleplay v8.1 - New York City
=====================================

THE REAL NEW YORK (v8.1: base map only)
  New York is drawn only by mrdoob's slop-newyork: its real streets and road
  markings, 37,000 real Manhattan buildings with facades, storefronts and fire
  escapes, landmarks, trees, street lights, traffic lights, subway entrances,
  the surrounding boroughs and New Jersey, its sky, sunlight and colours.
  v8.1 changes:
  - The old geometric ("classic") city is gone. The game keeps an invisible
    copy of the streets and buildings only for collision.
  - No AI at all in New York: no traffic, no pedestrians, no helicopters, no
    parked New York cars. Only you, your own vehicles and (online) other players.
  - Switching worlds: while you are in New York, the San Andreas map is hidden
    and its traffic and pedestrians stop. The ocean stays. CJ, your weapons,
    money and the car you drive in are the same. Drive back onto the bridge and
    San Andreas returns.
  - Teleports into New York (dev menu, /nyc go, start spot) are locked until
    the city has finished loading. You see the progress in chat. A new session
    that starts in New York waits in San Andreas until it is ready.
  - Loading and memory: the city is built in steps (the game keeps running),
    the part north of the map edge is thrown away, and the rest is streamed by
    distance around the camera like San Andreas' terrain: far pieces stop
    being drawn and are released from graphics memory, and nothing outside
    your field of view is drawn.
  - Needs WebGPU: Chrome or Edge (Windows, Mac, ChromeOS) or a recent Safari.
    Without WebGPU New York cannot be entered, and the game tells you why.
  - The Bronx, Brooklyn, Queens and New Jersey are skyline neighbourhoods with
    no streets to drive on. Manhattan is the playable part.
  Commands:
    /nyc load                 start loading New York now
    /nyc city quality low | medium | high | auto
                              auto = low on Chromebooks, phones and <= 4 GB
    /nyc city time game | golden | midday | twilight | midnight
  Settings for everyone: SLOP in realism/worlds/new-york/nyc-config.js.

WHERE IT IS
  New York sits east of the map's south-east corner, joined to San Andreas by
  a 4-lane highway bridge (about 1 km, with walkways, lamps and guardrails).
  The anchor (5th Ave & 42nd St in New York's own data) is placed at
  X 451.34, Y -2969.32, Z -1.95, heading 14 degrees.
  Change it in: realism/worlds/new-york/nyc-config.js  (NYC_WORLD_ORIGIN)
  The bridge finds the nearest San Andreas ground by itself. To pin it, set
  BRIDGE.SA_END to { x, y, z } in the same file.

WHERE YOU START
  A new session starts in Harlem, on 125th St at Lenox Ave (single player),
  once New York has loaded.
  A saved game that is already in New York stays where it is. In Online Mode
  nobody is moved and teleporting is off: drive over the bridge.
  Change it in-game: dev menu > Worlds & locations > "Start a new session in"
  (GTA San Andreas or New York, and "Start here" on any New York spot).
  Default for everyone: SPAWN in realism/worlds/new-york/nyc-config.js.
  Note: the playable streets are Manhattan only (up to Harlem). The Bronx,
  Brooklyn and Queens have no streets, so the "hood" spots are Harlem and
  East Harlem (the north end of the map, next to the bridge).

DEV MENU: WORLDS & LOCATIONS
  GTA San Andreas   the usual places, plus the San Andreas end of the bridge
  New York City     Harlem 125th St (Lenox, Adam Clayton Powell, Frederick
                    Douglass), 128th St, 116th St, East Harlem 116th / 110th,
                    Lower East Side, Chinatown, Times Square, Wall St:
                    Go = teleport now, Start here = start spot for new sessions
  Landmarks         every place on the New York map, once New York has loaded

CONTROLS
  N           New York map (in or near New York)
  /nyc               status: area, loading progress, bridge
  /nyc go [place]    teleport, e.g. /nyc go harlem, /nyc go chinatown (no place: the bridge)
  /nyc route <place> route on the map and radar, e.g. /nyc route empire state
  /nyc quality low|medium|high|auto
  /nyc load          load New York now (teleports unlock when ready)
  /nyc off | on      turn the whole region off (frees memory) or back on
  /nyc debug         details to send if something looks wrong

SETTINGS (nyc-config.js)
  QUALITY / PRESETS      how far the invisible collision copy streams
  SLOP.QUALITY           how far and how sharp the real city is drawn

ONLINE
  You can drive into New York in online mode; your position syncs as usual.
  Teleporting is single player only.

WEAK DEVICES
  /nyc city quality low. /nyc off removes New York completely.
