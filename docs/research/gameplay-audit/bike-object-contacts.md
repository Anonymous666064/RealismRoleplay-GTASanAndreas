# Bicycle impacts and the view after a fall · December 16

The [follow-up ride and traffic tests](crossing-traffic.md) revisit the crossing car and record a separate stall on the return.

## A light object threw the rider even when the bicycle kept moving

In the [controlled collision test](../../../tests/browser/bike-object-impact.spec.ts), a BMX travelling at 18 m/s struck a 10 kg box and continued at 15.24 m/s. Before the change the rider fell. The object received damage inputs of 87.44 and 29.15. The same test after `9c548775` kept the rider mounted and recorded one damage input of 29.15. The bicycle's exit speed stayed the same.

There were three problems in the shared collision path.

* The bicycle used the motorcycle multiplier. The PC code [separates BMX from motorcycle](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Entity/Vehicle/Vehicle.h#L734-L735) and [triples the initial object damage only for motorcycles](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Entity/Physical.cpp#L2734-L2760).
* For fixed obstacles the bike summed impulses across a whole set of contacts. That included work the solver did to separate overlapping shapes. [WorldBike](../../../src/simulation/WorldBike.ts) and [WorldCar](../../../src/simulation/WorldCar.ts) now share the [contact calculation](../../../src/simulation/vehiclePropContacts.ts). It uses speed into the surface at each point, including rotation, and retains the strongest impact. Compare the PC [point calculation](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Entity/Physical.cpp#L1494-L1515) and [damage record](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Entity/Physical.cpp#L684-L693).
* The game freed the object and corrected vehicle velocity, but still used the fixed obstacle force for knockoff and follow-up damage. Once the object moves, [the two masses determine the impact](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Entity/Physical.cpp#L3208-L3230). The [second object damage check](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Entity/Physical.cpp#L4368-L4370) requires intensity above 20.

For collisions with already moving bodies, the browser still uses the solver impulse.

The BMX registered 2.94 against the loose box. Securing the box raised that to 26.99 and slowed the bike to 1.04 m/s. The rider fell. The motorcycle retained its multiplier. The quad rider stayed on at 18 m/s against the fixed box and fell at 26 m/s. The [directional knockoff rules](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Entity/Vehicle/Bike.cpp#L173-L252) distinguish a frontal quad impact.

In the [car and post tests](../../../tests/vehicle-prop-contacts.test.ts), a 10 kg post received 945 once, down from twice. A 100 kg post received 945 followed by 59.06. Each pair required one object lookup. Over 120 road-only updates the object pass made zero vehicle pose reads, down from 360. These counts measure work in one pass. They do not measure frame rate.

## The return route and the camera

The [previous touch recording](blocking-loads.md) listed nearby contacts at two falls. It did not identify which one caused each exit. The [street tests](../../../tests/browser/bike-chase-contacts.spec.ts) reconstruct the approaches from approximate positions, velocities and steering on the streamed streets. They log the actual collider selected. The continuous [ride recorder](../../../scripts/research/keyboard-ride.mjs) also logs the selected bike impact above intensity 5.

| Staged approach in map coordinates | Earlier intensity | Revised intensity | Outcome with either calculation |
| --- | ---: | ---: | --- |
| Newsstand at 1782.83, −1180.77 | 13.70 | 12.33 | Rider stayed on |
| Traffic light at 2350.04, −1663.76 | 16.35 | 14.30–14.39 | Rider fell |

Both objects stayed fixed. The isolated newsstand test leaves the first recorded fall unexplained. At the traffic light the bike hit the pole with enough force to throw the rider. The old view then moved from 4.41 m to 0.65 m in a frame. Ignoring the bicycle in a diagnostic cast left it blocked. Ignoring the pole restored the full range.

At 300 ms, both the smoothed target and the rider's position were too close to the pole. The [renderer](../../../src/render/Renderer.ts) now checks the rider and then the last target within 1.5 m when the normal view collapses during a fall. It checks each line against the current scene. Six replays held about 4.18 m at 300 ms without turning the view sideways. In a [controlled wall test](../../../tests/browser/follow-camera-occlusion.spec.ts) all three paths were blocked and the camera pulled in to 0.6 m. Ordinary walking used one cast. The casts shared one filter per update, and 120 simulated on-foot queries made zero passes through the fleet's car list.

## A continuous ride through the house to Ryder

Run the [touch driver](../../../scripts/research/keyboard-ride.mjs) against a local development server on port 5391 with a fresh browser profile.

```sh
node scripts/research/keyboard-ride.mjs 5391 object-ride --touch --full --compact --regroup --health --incidents --pass-traffic --ryder
```

This run used a 667 × 375 emulated phone with maximum button size. The driver knew the route, tapped Skip deliberately and used the controls from the alley onwards. It ran with the impact changes before the final lookup optimization and camera work. Traffic and timing vary, so this run alone cannot establish why the rider stayed on.

* The first ride reached the house at game time 109.833 s. The rider stayed mounted for the chase. INTRO1 awarded one pass at 382.050 s. The house tutorial reached stage 3 and the Ryder contact started INTRO2 at 428.716 s. Health was 69.51. The recorded samples showed zero script faults, abandoned threads or skipped world commands.
* While riding at script offset 7319, the companion marker was a median 33.4 m away and at most 72.6 m away over 56.4 s. At offset 11567 on the return trip the median rose to 53.0 m and the peak to 171.0 m over 112 s. Median speeds were 17.0 and 13.7 m/s respectively.
* The rider spent about 22 s in traffic near the skate park exit around (1958, −1464). The recorder captured four impacts above 5, with intensities 16.03, 7.27, 6.91 and 5.87. This run predates the extra collider fields, so individual impacts cannot be assigned to specific cars. The [script's distance check](traffic-rechecks.md) uses 130 m along each horizontal axis. The companion was held at 275.383 s with a gap of about (86, −145) m. At 282.116 s the gap reached (87, −147) m. By 287.783 s both axes were in range at (79, −124) m and the companion was moving again. The hold explains part of the long separation. Getting through the traffic and finding the group again remain difficult.

## Checks

The impact changes passed 38 focused browser tests including traffic, hills, curbs, steering, the escort and car contacts. With the camera fix, 53 browser tests passed with retries off, including touch controls, death before mounting, arrest after riding and the mission marker on return. The two street approaches passed four more runs each. These suites overlap. The unit suite passed 20,078 tests with 51 skipped. The production build with `BASE_PATH=/web-gta/` passed with a chunk size warning. The command inventory remained unchanged at 11,829 sites across 126 commands. The offline decoder still excludes the eight-byte `aaa.scm` file.
