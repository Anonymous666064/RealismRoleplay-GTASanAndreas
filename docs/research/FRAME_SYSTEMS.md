# Frame timing and vehicle checks

The comparison uses the local gta-reversed reference at
`0076f9017b4aeef7433957ac2bd8b6988e9df166`, under `source/game_sa`.
The observations below describe that source. Matching retail PC traces remain unverified.

## Differences reproduced

- `Timer.h` converts the float timestep from 50 Hz ticks to seconds, then to milliseconds.
  A 13 ms input becomes just under 13 ms. Direct truncation gave 13 whole milliseconds.
  The shared conversion gives 12 in `Scripts/TheScripts.cpp` (including sleeping threads),
  `UpsideDownCarCheck.cpp`, `OnscreenTimerEntry.cpp` and `PlayerInfo.cpp` (parachute).
  Standard 30 and 60 Hz steps still give 33 and 16 whole milliseconds.
  The browser scheduler, elapsed sample time and garage door travel retain their own clocks.
- `OnscreenTimerEntry.cpp` only handles the two known directions. An unknown direction
  used to count down and could sound a beep.
- `Hud.cpp` keeps the result's off timer as a float. At 30 Hz the result comes back
  on frame 150. Double precision left a tiny positive remainder until frame 151.
- `Camera.cpp` stores music direction separately from screen direction and rounds the
  wait, duration and gain as floats. A one-second fade at 60 Hz first lowers gain on
  frame 44. The previous calculation started on frame 43. Existing visual fade
  behavior, including the zero-duration iOS case, is unchanged.
- `StuckCarCheck.cpp` compares the magnitude of the displacement between float
  positions with a float radius. At x = 2000, a move to 2001.99999 reaches a radius
  of 2. Comparing host doubles flagged the car as stuck. The slot now reuses a
  private position snapshot so the world can return a mutable position.
- `Clock.cpp` multiplies elapsed milliseconds by 60 in unsigned 32-bit arithmetic
  before division. The standalone clock previously wrapped only the final seconds
  field. Normal gameplay follows the simulation clock separately.

## Reproduction

Run the focused tests from the project root.

```sh
npx vitest run tests/scm-{runtime,car-checks,onscreen-timer,camera-fade,clock-day-offset,game-state}.test.ts tests/native-{hud-big-messages,parachute-timer}.test.ts
node scripts/research/benchmark-frame-systems.mjs
```

For a paired comparison, append the current and baseline roots as two arguments.
Each needs its source tree and installed dependencies. The benchmark alternates
order, warms up four times per tree, then records 13 samples per tree. Each
sample runs 120,000 frames. Checksums must be stable within each version.
The HUD visibility count and accumulated fade gain intentionally differ across versions.

Median elapsed milliseconds on this machine with Node 24.22.3, using
`4ccda086` as the baseline. These isolated costs exclude rendering and loading.

| Workload | Before | After |
| --- | ---: | ---: |
| Eight sleeping threads, roof check and HUD clock | 49.978 | 49.323 |
| Sixteen watched vehicles | 8.306 | 6.103 |
| Alternating screen and audio fades | 0.631 | 0.631 |
| HUD result cycle | 1.249 | 1.247 |
| Aircraft parachute check | 0.124 | 0.634 |
| Standalone calendar | 0.267 | 0.256 |

The parachute conversion added about 4 ns per simulated step in this run.
Small differences in sub-millisecond workloads are sensitive to JIT compilation and host load.

## Further gameplay systems

The second pass used a source snapshot after the initial timing fixes. It included
22 new regression cases that failed before their respective changes. The comparison
still uses the local reference revision above. The original retail executable was
not run.

| Reference under `source/game_sa` | Difference covered by regression tests |
| --- | --- |
| `Scripts/TheScripts.cpp`, `FireManager.cpp` | Handle counters must recognise both signed and unsigned representations of the 16-bit reset values. A replacement fire must have its own identity even if the slot is reused between world updates. |
| `FireManager.cpp`, `Fire.cpp` | Starting a second fire on a vehicle releases the first. Script fire allocation can reclaim an ordinary first-generation slot. The spread cap is converted to a byte before comparison. Fixed-duration player fires consume no random draw. |
| `FireManager.cpp`, `Collision/BoundingBox.cpp` | Script queries now see ordinary world fires. Range is horizontal and area is three-dimensional. A script-owned flame is excluded from both. Releasing ownership retains the live strength, removes the interpreter copy, and enables normal decay. |
| `Entity/Ped/Ped.cpp`, `Weapon.cpp` | Newly issued weapons start without the previous occupant's shot delay or drive-by state. Switching away from a weapon still held preserves its own timer. |
| `Wanted.cpp` | The queued position is a value snapshot. Crime multiplication rounds to float before truncation. A float multiplier of 0.01 applied to 400 contributes four chaos points. |
| `Weather.cpp`, `Audio/AudioZones.cpp`, `Collision/Sphere.cpp`, `Collision/Box.cpp` | Float camera positions determine regional boundaries and zone inclusion. Registered sphere centres are independent of the input buffer. |
| `Entity/Ped/Ped.cpp`, `AccidentManager.cpp`, `FireManager.cpp`, `Core/Vector.cpp` | The 40-unit sight limit is strict. At equal float distances the earlier eligible casualty or fire wins. Medics use 3D magnitude and firefighters use squared planar distance. |
| `Animation/AnimBlendAssociation.cpp`, `Plugins/RpAnimBlendPlugin/RpAnimBlend.cpp` | Walking and gun movement now share float blend accumulation and removal. Fading from one at two units per second removes the association on frame 30 at 60 Hz. This change leaves synchronised playback time and root travel integration alone. |
| `Pad.h`, `Pad.cpp` | Vibration duration and frequency enter the controller as a signed short and an unsigned byte. Zero frequency stops vibration. The existing duration-priority behavior is retained. |

The script fire test previously read an array destination as a scalar. It now
reads the actual operand and checks the full handle. The browser mission test
driver also consumes full fire handles. No gameplay code branches on a mission name.

### Paired measurements

Run from the project root, replacing the baseline path with a saved checkout
containing its dependencies. Omit both paths to run the working tree alone.

```sh
node scripts/research/benchmark-gameplay-systems.mjs /path/to/baseline .
node scripts/research/benchmark-spatial-queries.mjs /path/to/baseline .
node scripts/research/benchmark-frame-systems.mjs /path/to/baseline .
```

The first two commands measure 30,000 simulated steps per sample. Spatial
queries use a Vite production library build in memory to exclude development
module getters. Set `BENCH_DEV=1` for the development import path. The original
frame workloads still use 120,000 steps. All use four warmups and 13 measured
samples with alternating order. The scripts print the median, p90 and a
checksum. All 21 checksums matched between the two trees for these workloads.
Boundary differences are exercised separately in the regression tests.

| Workload | Before, ms | After, ms |
| --- | ---: | ---: |
| Walking and sprint transitions | 3.174 | 3.302 |
| Armed movement | 2.064 | 2.255 |
| Vibration | 0.114 | 0.116 |
| Ignition | 2.642 | 2.431 |
| Script handles | 0.708 | 0.742 |
| Fire ownership release | 3.106 | 3.140 |
| Fire synchronisation | 1.468 | 1.511 |
| Weapon inventory | 2.320 | 2.161 |
| Police reports | 0.536 | 0.529 |
| Weather regions | 0.104 | 0.106 |
| Audio zones | 1.193 | 0.617 |
| Pedestrian sight | 0.123 | 0.270 |
| Medic target search | 3.050 | 4.473 |
| Fire engine target search | 1.788 | 3.231 |
| Fire range count | 3.958 | 3.855 |
| Script timers | 51.436 | 51.698 |
| Watched vehicles | 6.346 | 8.001 |
| Fades | 0.678 | 0.697 |
| HUD result cycle | 1.746 | 1.973 |
| Aircraft check | 0.784 | 0.724 |
| Calendar | 0.265 | 0.247 |

The largest added costs in these samples were the vehicle watch and emergency
search loops. The latter each added about 48 ns per search with 16 candidates.
The results describe these workloads only. No whole-game frame-rate change was
measured. The fire system still uses separate world and interpreter storage.
The full-pool test covers reclamation from ordinary fires. Exact allocation
order in a mixed pool and complete campaign behavior remain unverified.
