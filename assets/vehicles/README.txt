Registered vehicles (developer only). Players cannot import vehicles in game.

1. Put the model in a category folder: CARS, SUVs, TRUCKS, MOTORCYCLES, EMERGENCY or SPECIAL.
2. Add an entry to manifest.json in this folder, for example:
{
  "vehicles": [
    {
      "id": "sedan_01", "name": "Standard Sedan", "file": "CARS/sedan_01.glb",
      "category": "sedan", "mass": 1450, "maxSpeed": 160, "acceleration": 8,
      "fuelCapacity": 60, "fuelConsumption": 0.012, "wheelCount": 4,
      "hasInterior": true, "hasDashboard": true, "hasRadio": true, "spawnable": true,
      "scale": 1,
      "offset": [0, 0, 0], "rotation": [0, 0, 0], "spawnHeight": 0,
      "parts": [
        { "file": "PARTS/spoiler_01.glb", "scale": 1,
          "offset": { "x": 0, "y": 0.9, "z": -2.1 },
          "rotation": { "x": 0, "y": 0, "z": 0 } }
      ]
    }
  ]
}
3. Only files listed here load. Paths must be Folder/name.glb (no "..", no web links).
4. Rebuild with the installer. In game: 0 key opens the vehicle spawner (Registered tab).
5. Model fit (owner/dev): "offset" is [left/right, up/down, forward/back] in metres,
   "rotation" is [pitch, yaw, roll] in degrees (yaw 180 turns a backwards car around),
   "scale" 1 = as modelled, "spawnHeight" = metres the car is lifted when it spawns.
   Easier: in game type "dev on", get in the car, press F4 (or type "adjust"), move the
   sliders, then "Copy manifest JSON" and paste those values into this file.
6. Mechanics (owner/dev): in the terminal type "dev on", then "mech".
   Performance: "perf low", "perf medium", "perf high"; "perf" shows the dev overlay.
