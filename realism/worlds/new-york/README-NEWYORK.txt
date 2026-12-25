Realism Roleplay v7.8 - New York City
=====================================

WHERE IT IS
  New York sits east of the map's south-east corner, joined to San Andreas by
  a 4-lane highway bridge (about 1 km, with walkways, lamps and guardrails).
  The anchor (5th Ave & 42nd St in New York's own data) is placed at
  X 451.34, Y -2969.32, Z -1.95, heading 14 degrees.
  Change it in: realism/worlds/new-york/nyc-config.js  (NYC_WORLD_ORIGIN)
  The bridge finds the nearest San Andreas ground by itself. To pin it, set
  BRIDGE.SA_END to { x, y, z } in the same file.

CONTROLS
  N           New York map (in or near New York)
  F           next to a New York car (taxi, sedan, SUV...): take it, then F to get in
  /nyc               status: area, loaded parts, bridge, cars and people around you
  /nyc go <place>    route on the map and radar, e.g. /nyc go empire state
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
