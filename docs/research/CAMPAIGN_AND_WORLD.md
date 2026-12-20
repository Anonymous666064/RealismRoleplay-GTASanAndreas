# Campaign and world regression notes

The reference for this pass was gta-reversed `7beed6d04d`. The [command census](../port/CENSUS.md) counts dispatch coverage. Its categories cannot measure agreement with gameplay. The decoder still excludes `aaa.scm`.

## Checkpoints

`Scripts/TheScripts.cpp` saves globals and active non-external script threads. The earlier browser checkpoint rebuilt selected branches from known counters. Keep that reader and writer for supported early saves. For later free-roam saves, version 1 stores MAIN globals, scheduler order, slot IDs, instruction and return offsets, locals and relative waits. The copy clears the temporary ONMISSION flag owned by the save dialog. The snapshot also carries script brains, stats, mission-passed age, radar traces, pickup handles and events, zones and gang war state.

The loader compares the script identity, decodes instruction boundaries from the installed archive, and validates the serialized data before replacing the scheduler. It never loads executable bytes from local storage. A failed validation leaves the startup scheduler in place and reports that only location loaded. The script identifier detects content changes and provides no authentication.

The packaged-script tests cover duplicate IDs, invalid offsets, saved byte patterns, registration state and repeated clock resets. The browser tests cover an early slot launching Badlands and a staged counter beyond that branch surviving the Angel Pine disc, including one resumed PSAVE1. This is a browser checkpoint format. Native binary saves, arbitrary live entity pools and running mission threads are outside it. Later mission branches need individual integration checks.

## Shared behavior

- `CharacterCommands.cpp` and `PedAttractorManager.cpp` distinguish registration from queue leadership. Ambient effects can have several users. The scripted effect has one slot. Dead-target visibility uses the drive scan for occupants and the geometry analyser's sight flags.
- `GameCommands.cpp` delegates dismissal to the current solicitation task. The wander scan and termination request use the native conditions. The door approach and wait approximate the unreversed controller. The full passenger and payment sequence remains open.
- `Population.cpp` prompted an immediate refresh for supported world objects. The original object manager delegates to the executable. The tests cover distance in three dimensions and the held-object exception.
- `Shadows.cpp` limits temporary submissions to 48. Script, pedestrian and additional vehicle shadows share that limit. Static overlays have separate storage.
- `Train.cpp` separates driver controls from cruise control, checks the carriage chain for overhead cover before derailment and distinguishes general cleanup from mission cleanup. The browser uses a side-distance check for boarding and Rapier dynamics off the rails. Passenger AI, boarding animations and native off-rail collision response remain open.
- `AEVehicleAudioEntity.cpp` supplies the signed player pedal factor and brake loop. The tests check the motor in both directions and loop release on exit.
- `Camera.cpp` supplies the script zoom values. Vehicle follow uses them as offsets to the existing per-model chase distance because the full car follow function is unreversed.

## Furnished homes

The bundled interior archive supplies the stand, television, sofa, bed and cabinet. The reference maps the subgroups in `FurnitureManager_c.cpp`. Its bedroom and lounge schedules are executable calls. The browser uses a deterministic choice of opposite walls based on the room seed. It measures footprints, reserves a central aisle and checks the entrance, windows and exclusions against the room grid. Only the television is removable from this new set. Its collision base rests on the stand and its registry slot uses room-local coordinates. The unit test covers asset readiness, room removal and a second visit after theft. Shop and office layouts, wealth-based variation and occupant schedules remain open.

## Paired simulation measurements

Each row gives median elapsed milliseconds for the whole batch. The harness alternates the pre-change source tree and the working tree, warms each four times and measures thirteen times. Each workload checks its own result across repetitions. The two trees intentionally differ on occupancy, cleanup and stored shadows. Population previously returned without doing any work. These are local microbenchmarks. The scheduler measurement excludes serialization, and the audio adapter measurement excludes mixing.

| Batch | Iterations | Before (ms) | After (ms) |
|---|---:|---:|---:|
| Scheduler with 40 sleeping threads | 5,000 | 20.258 | 20.757 |
| Population refresh on empty world | 12,000 | 0.015 | 0.400 |
| Dismissal without owner | 12,000 | 0.052 | 0.057 |
| Attractor lookup | 12,000 | 0.100 | 0.072 |
| Drive scan | 10,000 | 4.064 | 3.510 |
| Temporary shadows with 54 submissions | 10,000 | 2.966 | 3.152 |
| Two-carriage cruise | 20,000 | 5.838 | 5.619 |
| Train audio adapter | 20,000 | 1.601 | 1.676 |
| Cleanup with occupied engine | 20,000 | 0.293 | 0.990 |
| Three retained rooms with two props before and seven after | 10,000 | 0.488 | 0.417 |
| Foot follow without override | 20,000 | 0.325 | 0.308 |

Run from the project root with BASE pointing to a pre-change tree with its dependencies available.

```sh
for suite in campaign script-state world-commands rail-camera interiors
do
  node "scripts/research/benchmark-$suite.mjs" "$BASE" .
done
```

## Integration checks

Six targeted browser scenarios passed. They covered the early Angel Pine save and Badlands launch, a staged later save, automatic train cruise, scripted train entry with keyboard driving and exit, burglary expiry and the robbery payout after a return visit. The last scenario also checked the lounge models and their collision bodies. The train driver and payout runs emitted terrain support warnings. The tests reported no corresponding failure. The bedroom and tunnel checks used deterministic fixtures.

All 214 rows of the status table match the refreshed command counts. The historical sweep columns match the previous revision. These targeted checks did not rerun the campaign sweep.
