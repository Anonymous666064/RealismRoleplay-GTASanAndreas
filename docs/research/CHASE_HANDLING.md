# Bicycle chase and passenger aiming

## Why the gun looked frozen

The script calls a lateral drive-by task during INTRO1. The old trace contained
47 shots but also long periods at the aim frame. Holding the clip there is
deliberate. The missing step was tracking the moving target while the clip waits.

The [reversed task](https://github.com/gta-reversed/gta-reversed/blob/master/source/game_sa/Tasks/TaskTypes/TaskSimpleGangDriveBy.cpp)
selects a direction separately from the passenger seat, uses 0.2667, 0.3 and
0.4333 seconds for hold, fire and loop end, and calls ProcessAiming separately.
ProcessAiming is a stub in that reference. The browser uses its existing
upper-arm solver with a bounded partial correction so recoil still comes from
the clip. The authored hold, ammunition and burst timers remain independent.
The test in driveby-foot-source.spec.ts moves a target out and back at zero
fire rate and checks the rendered hand axis, clip, drift and shot count.

## Crossing and road contact

The escort used to ignore riders below 3 m/s and could brake for a collision
beyond its prediction window. BicycleEscort now intersects the time intervals
of the moving footprints along both vehicles' axes over 1.25 seconds. It leaves
an escort already in the intersection room to clear the lane. This is local
avoidance for a side escort. The pedestrian path graph and mission scripts are
unchanged. The [vehicle controller](https://github.com/gta-reversed/gta-reversed/blob/master/source/game_sa/CarCtrl.cpp)
does not supply a complete implementation of this escort routine.

The browser uses rigid wheel spheres for bicycles. The [bike reference](https://github.com/gta-reversed/gta-reversed/blob/master/source/game_sa/Entity/Vehicle/Bike.cpp)
also leaves core suspension work unresolved. The following are port-specific
decisions.

- Refine a confirmed step within its 5 cm probe interval to about 3 mm.
  The old 15 cm curb fixture produced a 22 cm single-frame rise.
- Give the collision body immediate clearance, then take up that correction
  in the shared bike and rider transform with a 45 ms time constant. Actual
  airborne motion and gravity still come from the physics body.
- Project pedal force along the average contact plane where both tyres
  support a grade. Preserve one-wheel, steep bank and rider lean control.
- Exercise narrow rails, speed bumps, raised pavement, wall impacts, 15%
  and 35% climbs, uphill starts and recovery from curved bowls. The curb
  and rail test bounds upward visual motion at 9 cm per 60 Hz step.
