Realism Roleplay v8.0 - New York City
=====================================

THE REAL NEW YORK (new in v8.0)
  New York is now drawn by mrdoob's slop-newyork: its real streets and road
  markings, 37,000 real Manhattan buildings with facades, storefronts and fire
  escapes, landmarks, trees, street lights, traffic lights, subway entrances,
  the surrounding boroughs and New Jersey, its sky, sunlight and colours, and
  its own traffic (cars, yellow cabs, buses, police) and crowds of people.
  You still play as CJ with the game's own physics, cars, HUD and systems,
  and San Andreas is unchanged.
  - Needs WebGPU: Chrome or Edge (Windows, Mac, ChromeOS) or a recent Safari.
    Without WebGPU, the classic v7.8 city is shown (now darker).
  - The first time you get within 4.5 km of New York it is built: expect the
    game to pause a few times for about 15 to 40 seconds in total.
  - Its cars and people see CJ and stop or step aside, but they are scenery:
    they cannot be entered, robbed or hit with the game's physics yet. The
    drivable New York cars are still the parked taxis and cars (stands).
  - The Bronx, Brooklyn, Queens and New Jersey are slop-newyork's skyline
    neighbourhoods (buildings placed to look like those areas from Manhattan),
    with no streets to drive on. Manhattan is the playable part.
  - The part of slop-newyork's map north of Harlem (Upper Manhattan, the
    Bronx) is hidden, because it would sit inside Los Santos.
  Commands:
    /nyc look                 status of the real New York
    /nyc look real | classic  switch between the real and the classic city
    /nyc look quality low | medium | high | auto
                              auto = low on Chromebooks, phones and <= 4 GB
    /nyc look time game | golden | midday | twilight | midnight
                              game = follows the game clock
  Settings for everyone: SLOP in realism/worlds/new-york/nyc-config.js.

WHERE IT IS
  New York sits east of the map's south-east corner, joined to San Andreas by
  a 4-lane highway bridge (about 1 km, with walkways, lamps and guardrails).
  The anchor (5th Ave & 42nd St in New York's own data) is placed at
  X 451.34, Y -2969.32, Z -1.95, heading 14 degrees.
  Change it in: realism/worlds/new-york/nyc-config.js  (NYC_WORLD_ORIGIN)
  The bridge finds the nearest San Andreas ground by itself. To pin it, set
  BRIDGE.SA_END to { x, y, z } in the same file.

WHERE YOU START (new in v8.0)
  A new session starts in Harlem, on 125th St at Lenox Ave (single player).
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
  F           next to a New York car (taxi, sedan, SUV...): take it, then F to get in
  /nyc               status: area, loaded parts, bridge, cars and people around you
  /nyc go [place]    teleport, e.g. /nyc go harlem, /nyc go chinatown (no place: the bridge)
  /nyc route <place> route on the map and radar, e.g. /nyc route empire state
  /nyc quality low|medium|high|auto
  /nyc life on|off   traffic and pedestrians
  /nyc off | on      turn the whole region off (frees memory) or back on
  /nyc debug         details to send if something looks wrong

SETTINGS (nyc-config.js)
  QUALITY / PRESETS      how much of the city is in full detail
  VEHICLES.BASE_MODELS   which game vehicle each New York body sits on
  TRAFFIC.DENSITY        0 none, 1 normal, 2 double
  PEDESTRIANS.DENSITY    same for people
  Vehicles are set only in code and config. Players can't add their own.

ONLINE
  You can drive into New York in online mode; your position syncs as usual.
  Traffic and pedestrians are local scenery, so each player sees their own.
  Taking a traffic car (F) and the parked taxi/Citi Bike/helicopter stands
  are single player only for now, so online players can't create vehicles
  the others don't have.

WEAK DEVICES
  /nyc quality low, or /nyc life off. /nyc off removes it completely.
