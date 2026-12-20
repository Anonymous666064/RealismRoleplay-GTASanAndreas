# Porting pipeline

The game already runs the original `main.scm`: every one of its 1,455 commands dispatches. What is left is
making each command *behave* like the original, and building the engine systems those commands reach. This
pipeline takes stock of all of it at once, runs the missions headless, and ranks what to port next. It is how the
rest of the game is ported without waiting for a bug report per mission.

```sh
npm run port -- census                 # static census: docs/port/CENSUS.md, census.json   (~3 s)
npm run port -- sweep 2,11,12          # headless mission sweep: artifacts/port/sweep.json (minutes per mission)
npm run port -- sweep story --seconds 600   # every mission (hours)
npm run port -- report                 # docs/port/STATUS.md from both
npm run port -- all 2,11               # all three
npm run port -- sweep 11 --bot         # the objective bot plays from the radar (SWEEP_BOT)
npm run port -- engine                 # engine census: docs/port/ENGINE_CENSUS.md
```

## Checking a subsystem change

1. Trace the command from the packaged script through its TypeScript handler and actor task. Check the corresponding native implementation first. Record platform differences and any unresolved native calls.
2. Use `node scripts/research/mission-alignment.mjs > /tmp/mission-sites.json` to find other callers in the mission blocks of `main.scm`. This also checks named cutscene bundles on disk. Main-thread and streamed scripts are outside this inventory.
3. Reproduce the difference with fixed inputs in a short test. Change the shared task before considering a mission exception. For routes, the player and NPCs share planning inputs, arrival, slowdown and continuation. The player drives the pad and NPCs retain local avoidance.
4. Benchmark the same workload on both revisions. For routes, run the commands below from the repository root. The optional first tree is the baseline. Compare movement counts, median and p90 after warmup. Keep browser and build jobs idle during timing.
5. Run a focused browser case, then use campaign play for integration checks.

```sh
before=$(mktemp -d)
ln -s "$PWD/node_modules" "$before/node_modules"
git archive HEAD src | tar -x -C "$before"
# After changing the implementation
node scripts/research/benchmark-script-tasks.mjs "$before" .
npx vitest run tests/script-route.test.ts tests/player-script-tasks.test.ts tests/native-follow-node-route.test.ts
```

The route benchmark includes task assignment and execution against a fixed planner. The playback workload cycles through loading, starting, finishing or skipping, and clearing with diagnostics disabled. Neither includes path search, rendering, streaming and physics. Use separate workloads for changes to those systems.

The reference for patrol entry, animation sequencing and reversal is [FollowPatrolRoute](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Tasks/TaskTypes/TaskComplexFollowPatrolRoute.cpp).
[FollowNodeRoute](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Tasks/TaskTypes/TaskComplexFollowNodeRoute.cpp) distinguishes intermediate nodes from the final approach.
[CutsceneMgr](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/CutsceneMgr.cpp) distinguishes a skip from normal completion. These PC references help interpret the mobile data.

### Pedestrian combat, pursuit and placement

Run `node scripts/research/benchmark-pedestrians.mjs "$before"` and then `node scripts/research/benchmark-pedestrians.mjs` using the source snapshot above. The script times searches on a synthetic street grid with blocked placements, a full four-officer pursuit roster, and seeded pistol rays. Compare probe counts, roster size and the endpoint checksum before interpreting timings. These workloads exclude renderer, streaming and live collision costs.

- [CCopPed](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Entity/Ped/CopPed.cpp) sets accuracy and shooting rate separately. The character model selects the defaults. Mission commands may override them independently.
- [CWeapon](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Weapon.cpp) selects range from the actual target. The mobile spread formula in `npcGun.ts` and packaged weapon data determine the shot line. The seeded torso test measures dispersion in isolation. Real hit rates also depend on cover, movement, animation and body geometry.
- [KillPedOnFootArmed](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Tasks/TaskTypes/TaskComplexKillPedOnFootArmed.cpp) uses actor distance and the victim’s approach when switching from seek to fire. The browser checks active lines each tick so newly placed walls interrupt fire immediately. The PC reference can reuse a clear sight check for five seconds.
- [EventHandler](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Events/EventHandler.cpp) assigns an NPC chase its own seek task. [CWanted](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Wanted.cpp) governs displacement from player pursuit. Test both task ownership and distance ties.
- [Population](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Population.cpp) supplies the visibility bands. The browser rechecks placement after loading a model because the crowd can move during the request.

### Reading a sweep

Each result includes an `alignment` record. Set `SWEEP_VERIFY_ALIGNMENT=1` for a strict integration check. It disables automatic skipping during the measured mission and fails after writing the report if any issue remains. Use `SWEEP_FULL_CUTSCENES=1` alone to collect evidence without requiring a pass.

The check requires a completed mission, a matching literal pass key and one pass increment. It tracks scene outcomes in playback order, outstanding loads, errors, abandoned scripts and new unsupported commands across all threads during the launch window. Concurrent ambient failures are included. A successful script fallback can still record a failed scene.

Literal scene sites form a multiset. Conditional branches can leave sites unseen. Unknown keys and unmatched sites require review. A clean result does not establish branch order, dialogue completeness, visual correctness or campaign continuity. Check bot and teleport fields for assistance. The sweep can skip the prologue during setup and direct launches are independent.

## Stage 1: census (`scripts/port/census.mjs`)

It decodes every instruction of MAIN, the 135 mission blocks and the 78 streamed scripts of `script.img` (the shops,
gyms, machines and casino games, listed right after MAIN) with the game's own decoder (loaded from `src/`
through Vite, so it can never disagree with what the game runs) and classifies each command two ways.

**How the port answers it**, read from the source:

| Status | Meaning |
|---|---|
| `core`, `nop` | the interpreter's own commands and the 242 PC no-ops |
| `faithful` | dispatches, and nothing in its handler or its `ScmMission` adapter says otherwise |
| `authored` | the handler's or adapter's comments say it is an authored stand-in (`AUTHORED`, "stands in for", "approximation", "the browser has no …") |
| `silent` | it calls an optional host member that no layer implements, so it does nothing |
| `skipped` | a required `ScmWorldCommands` member is missing: the game skips the command (its output variables read as nothing found, -1 for a handle and 0 for a number, a condition as false) and the mission runs on without it. The outputs come from `src/engine/scmCommandSignatures.ts`, generated from the Sanny Builder library by `node scripts/port/signatures.mjs` |
| `stops` | the command has no handler at all, so the thread gives up there (the streamed scripts still use a few) |

**What the reference offers**, from a gta-reversed checkout (`source/game_sa/Scripts/Commands/*.cpp`):
`handler` (reversed, with the function's file and line, and whether its body still calls into the executable),
`handler-disabled` (written, registration commented out), `nop`, `unimplemented`, or `absent`. The Sanny Builder
library (fetched once from raw.githubusercontent.com into `scripts/port/.cache`) adds each command's description.

The **work queue** in `CENSUS.md` lists every `authored`, `silent`, `skipped` and `stops` command, earliest launch first, then
by instruction sites. A row marked *portable* has a reversed handler to translate.

The census reads source, not behaviour: `faithful` is a claim to check in play, not a proof.

## Stage 2: sweep (`tests/browser/mission-sweep.spec.ts`)

Each direct launch uses a fresh browser context. Terminating an unfinished mission does not run its
authored cleanup, and reusing that world can send the next replay to stale pickups or map markers.

For a fresh-game check before direct mission launches, run `tests/browser/intro-handoff.spec.ts`.
It skips each original prologue cutscene in a separate new session, checks the $350 and BMX tutorial, and verifies
the Johnson house launches INTRO1 through MAIN. Set `SWEEP_FULL_PROLOGUE=1` to include the unskipped opening.
The handoff check assists positioning, but uses the normal bike entry input and does not launch the mission directly.
The PROLOG1 skip case also stages CJ's death once INTRO1 hands back control at the BMX rendezvous. It checks that
the mission cleans up, leaves `$448` and the pass rewards unchanged, and can be started again at the Johnson house.

A Playwright spec, skipped unless `SWEEP` or a `SWEEP_VERIFY_*` option is set. It boots the game, ends the opening, and launches each mission as
MAIN would (`LOAD_AND_LAUNCH_MISSION_INTERNAL`) from free roam. An autopilot stands in for the player where a static
reading allows: while the mission thread waits in a loop, CJ (and the characters the same condition group tests,
with the bike or car they ride) is put at the literal coordinates of the locate or area tests round the wait,
rotating through the candidates every fifteen seconds while the thread stays put; a loop waiting for CJ in a car or bike it names puts him in it; CJ is kept alive and unwanted.
Only fully literal coordinates become destinations; 2D and 3D area boxes use their respective corner layouts.
An interior destination near a linked, enabled entrance routes CJ to that entrance in the current area, so the
normal ENEX transition loads the interior and updates its area and stack. Movement waits while script control
is off, a cutscene runs, or an entrance transition is active.
It records, per mission: how far into its block the thread was seen, whether it ended, any command the port gave up
on, page errors, and the loop it was left waiting in. `passed` comes from the launched thread's own
`REGISTER_MISSION_PASSED`, not the last result in the shared game state. `teleports` counts samples using the fallback warp;
`botSamples` counts samples with an objective-bot action, including waits and assisted movement.

The autopilot cannot drive a chase, win a fight or pick a menu item, so a mission it cannot finish is reported with
where it waited. `SWEEP_PLAYER_ONLY=1` moves CJ alone and leaves the mission's own characters to get where the
script sends them, as they must for a player; a mission that then waits on a homie or a chase car shows where an NPC
task is not doing its part. Each result also lists the commands the game skipped in that mission. The headless renderer runs the game several times slower than real time; give each mission
minutes, not seconds.

For missions that rely on a wanted level, `SWEEP_NATIVE_STATE=1` enables the
objective bot without the sweep's health, wanted, or locate overrides. It
writes `artifacts/port/native-state-sweep.json` so the ordinary sweep is preserved.
Set `SWEEP_REPORT_PATH` to write a replay to a separate file without overwriting its default report.
For the INTRO1 BMX chase, `SWEEP=11 SWEEP_WATCH=65,66,67` also records the first source failure predicate,
with CJ's position and health and the state of his bike and the three riders. The report retains up to twelve
recent accepted health losses, including their weapon and source position when available.
With `SWEEP_NATIVE_STATE=1 SWEEP_INTRO1_KEYBOARD=1`, the first chase leg uses held keyboard input along the
original route instead of giving CJ driving tasks. Both keyboard replays stalled near `(1346, -1148)` and
ended with a weapon-28 death. The second recorded sustained physics contact with the Voodoo while CJ held
accelerate; bunny hops did not free the BMX. This rules out the replay's driving task as a prerequisite for
the stall, but does not establish a difference from retail physics. `SWEEP_INTRO1_WIDE_TURN=1` took a later
line and reached `(1362, -1151)`, then likewise sustained Voodoo contact and ended at the original
death/arrest check at 455298. The pinned iOS escort controller also applies the brakes when its station is
close and not far enough ahead (0x10019d03c–0x10019d064); removing that braking would not be source-faithful.
`SWEEP_INTRO1_REVERSE=1` backs up with ordinary controls on sustained blocking contact. The contact trace near
`(1361, -1153)` showed full forward pedal, no brake, and the Voodoo's body blocking the BMX while the road
contact was nearly perpendicular to travel. The BMX moved briefly after a reverse input but did not get past the Voodoo; the
original death check ended the replay. The signed follow-up confirmed negative gas for one second and reverse
speed up to 2.50 m/s, followed by braking to a stop. CJ died from weapon 28 with the BMX intact. This run
did not reach the first rendezvous, but it rules out a missing reverse input in that contact. Another attempt
had stalled earlier without Voodoo contact, so not every stall has the same demonstrated cause.
`SWEEP_INTRO1_NORTH_ROUTE=1` turned north on the original road network at x=1263 rather than approaching
the previous intersection. The trace recorded vehicle 412 blocking the BMX with gas held and no brake,
then weapon-28 death at `(1262.93, -1145.43)` and the same 455298 check. Neither keyboard route reached
the first rendezvous; the death was not a bike wreck.
With `SWEEP_FULL_CUTSCENES=1`, the opening scenes finished before the same north turn ended the
mission at `(1262.82, -1144.86)` through 455298. The Voodoo was touching the BMX with both its wheels
still on the road in the final stall samples, and the three crew members retained full health.
The required rider `67@` got past the earlier crew stall and reached roughly `(1402, -1039)`,
still short of the rendezvous box. This separates the repeated player contact from the crew's
earlier stall near `(1344, -1156)`.
`SWEEP_INTRO1_NORTH_ROUTE=early` instead turns north at the original junction near x=1083. It
cleared the turn, but the trace recorded contact with the Voodoo before CJ could reach the parallel
street. The BMX still had both wheels on the road and recovered brief reverse motion; the original
death check at 455298 ended the run at `(1087.17, -1131.43)` after weapon-28 hits. Rider `67@`
stalled separately near `(1247, -1148)` on the authored route. Neither actor reached the rendezvous.
`SWEEP_INTRO1_SOUTH_ROUTE=1` uses the original descent at x=1216, bypassing both earlier turns.
CJ rode as far as `(1212.99, -1275.27)`, where the Voodoo again blocked the bike and weapon 28 ended the
mission through 455298. This route also had temporary stops at a traffic-light collider and a traffic vehicle.
Adding keyboard reverse recovery did not complete the chase. In the uninterrupted run, CJ died at
`(1080.14, -1140.35)` from weapon 28 via 455298. The final samples showed no direct bike–Voodoo
contact, and the Voodoo was still about four units away. This is a separate failure from the
contact at the southern turn.

`SWEEP_INTRO1_PEDAL_TAPS=1` taps the game's BMX sprint input in addition to the normal
accelerator. That replay held about 20 m/s along the first straight and recovered from
Voodoo contact at the first bend, but the Voodoo and the `halgroundlan2` collider blocked it
again near `(1378.3, -1050.3)`. It ended with `M_FAIL`, not a rendezvous or pass. The original
road nodes at that bend run through `(1368.625, -1050.125)` and `(1368.375, -1036.375)`;
the replay's chord had drifted about ten units east of the road center.
With `SWEEP_INTRO1_NORTH_ROUTE=road-centers`, the sprint-tap replay stayed on the linked
roads and cleared that hillside turn. Rider `67@` was last sampled near `(1577, -1035)` on
the route to the rendezvous, while CJ died at `(1413.65, -1035.30)` from weapon 28 at 455298.
There was no Voodoo contact in the final stall sample. The first rendezvous still did not pass.

A replay that braked only for sharp turns still hit the Voodoo near `(1078.45, -1140.81)`.
It recovered, but CJ died from weapon 28 near `(1360.17, -1141.42)`. Preserving the original
early throttle and changing it only after the hillside turn reached `(1361.01, -1125.53)`,
where the bike repeatedly contacted police cruiser model 596 before the same scripted death
check. The two scripted riders continued to x≈1509 and x≈1504, where both were sampled
at zero speed west of the rendezvous. Neither run triggered the first rendezvous fade at
464443, and neither used a sweep locate teleport.
Adding ordinary reverse recovery to the road-center replay let CJ and rider `67@` reach
the first box together with no repositioning during travel. The script played the rendezvous
cutscene, restored control at 466481, and sent rider `66@` toward Grove Street. The replay
then followed Ryder using the game's driving task. At the 170-second cutoff CJ was near
`(2028, -1552, 6)` and Ryder was near `(2106, -1617, 13)`. This confirms the first chase
gate, not a mission pass or a fresh-campaign completion. A longer repeat of the same
setup died before the gate, with the bike pinned between the Voodoo and `skyscrapn201`
near `(1377.85, -1156.94)`. The first-leg result is not yet repeatable.
A wider turn at the hillside also ended at the original death check: CJ died from weapon
28 at `(1362.14, -1145.05)` with the BMX and all three scripted riders still at 2,000 HP.
`SWEEP=11 SWEEP_NATIVE_STATE=1 SWEEP_STAGE_INTRO1_FIRST=1` isolates the return by
placing only CJ's BMX and rider `67@` at the first gate. The original cutscene places
Ryder and starts his return sequence; nothing is repositioned after that first staging.
The replay followed Ryder through the storm drain and onto the Grove Street approach.
The original return logic reissues the drive-by at 467803 or 468041. CJ's health reached zero from weapon 28
near `(2298.26, -1662.85)` and the death check at 455298 ran near `(2343.29, -1663.14)`.
The report records the first-gate placement separately from automatic teleports.
The final return gate at 466770/466807 and `INTRO_1` were not reached in this run.
Adding `SWEEP_INTRO1_RETURN_ROUTE=1` reads the seven return waypoints and speeds from
the original driving sequence at 461775–461973, rather than continually aiming at
Ryder's moving position. It changes only CJ's replay driving. The first run with those
waypoints used accurate driving on the last leg and stalled just past the drain near
`(2052, -1617)`; CJ died from the original drive-by. The replay now uses the original
drive mode for all seven orders and logs stopped-bike contacts and controller state.
With only the first gate staged, that replay recovered after contact with the Voodoo
near `(2049.16, -1616.39)`, reached Grove Street with Ryder, played the closing sequence,
and the launched thread registered `INTRO_1` at 473471. This verifies the return without
positioning either rider during that leg; it is not a fully unstaged campaign pass.
A repeat with the first gate staged died at the same drain exit near `(2052.82, -1617.67)`.
While stopped, the BMX had full throttle, no brake or traffic signal, and contacts with
model 412 and the street geometry. Issuing a reverse order earlier did not free the BMX;
that replay experiment was removed. A later repeat passed the drain, but CJ died at
`(2375.92, -1662.86)` with the bike intact. Its original first-gate branch (462584) was
captured; the final branch (466832) was not taken, and cash, respect and the story stage
were unchanged. Another repeat lost CJ to the same weapon near `(2350.55, -1662.83)`;
it also reached only the first gate. A run combining both unstaged travel legs used the
same acceptance radius for a tight turn and for stalled-bike recovery, fixing a replay gap
between 3.2 and 7 units. It cleared the first gate, recovered at the drain, and died near
`(2294.59, -1671.80)` before Grove Street. Its mission-pass count, respect, and story stage
were unchanged. No unstaged `INTRO_1` pass has been observed.
A further unstaged travel repeat took 462584 with CJ and rider `67@` in the first
box and CJ at 53.3 health. On the return, the BMX stalled against `laeroad47`
near `(2042, -1551)`, with no longitudinal vehicle contact in the stopped samples.
The Voodoo's weapon-28 hits took CJ to zero health, and 455298 ended the mission.
The BMX remained intact, and cash, respect, pass count, and story stage were unchanged.
A direct replay with full cutscenes and neither rendezvous staged also took 462584,
with CJ at 49.2 health, and began the original return route. It reached the storm
drain before timing out. It did not reach 466832 or award a pass or rewards.
A longer full-scene repeat reached 462584 at 9.6 health and got out of the drain.
It stopped at `(2056, -1619)` with longitudinal contact against the chase Voodoo
and timed out before 466832. The replay also exposed a police diagnostic read of
a removed Rapier body; snapshots now omit disposed bodies even before the next
police update.
A full-scene repeat with reverse recovery took 462584 at full health and cleared
the drain without staging either rendezvous. It stopped about 25 units short of
the return marker near `(2470, -1661)`, with longitudinal contact against a
model-596 police car. Reverse and steer input did not free the BMX. No Rapier
removed-body warning was recorded; 466832 and `INTRO_1` were not reached.
A repeat with the same full scenes and both gates unstaged died on the first leg
instead, near `(1357.47, -1141.99)`. The trace recorded the Voodoo blocking the
BMX, weapon 28 reducing CJ to zero health, and 455298 ending the mission. The
BMX and three riders survived, and neither gate or reward fired.
A further full-scene repeat again took 455298 after weapon-28 hits at the hillside
turn near `(1357.49, -1142.47)`. The trace recorded longitudinal contact with the
Voodoo while the BMX had full gas and no brake. Neither gate fired, and the
mission cleaned up without awarding cash, respect, or story progress.
`SWEEP_INTRO1_FIRST_ROUTE=1` reads the outbound waypoints and cruise speeds from the
original rider sequence at 461633–461732. Unlike the keyboard replay, it gives CJ
the same road-driving tasks the script gives the crew. With the scenes skipped
and neither rendezvous staged, the Voodoo caught up alongside the moving BMX
before the hillside junction. Weapon 28 emptied CJ's health near
`(1302.71, -1147.73)` and the original death check at 455298 ended the mission.
The full-scene repeat likewise lost CJ to weapon 28 while moving near
`(1348.82, -1148.74)`. Neither run reached the first gate or granted rewards.
These runs did not require a sustained vehicle-contact stall to fail.
A separate control staged only the first gate. It rode the original seven return
waypoints, took 466832 at 49.18 health, and entered the closing sequence.
The 195-second cutoff was during dialogue, before a pass was registered.
A longer first-gate-only staged control took 466832 at 79.67 health, finished the
closing sequence and registered `INTRO_1`. It advanced `$448` from 0 to 1, added
one mission pass and +3 respect with no cash change, and restored control with
zero wanted stars. The first rendezvous was placed; the return used the original
road tasks with no placement. This does not establish an unstaged pass.
The opening slope alone did not reproduce Smoke's intermittent mount failure.
A fixture using the original BMX position and Smoke's 460331 placement boarded
without a warp. An unstaged chase trace also showed the BMX stationary with
its brake set through the approach, then Smoke riding it through the outbound
waypoints. Earlier full and skipped runs still observed him pursuing it on foot;
there is not yet evidence that changing parking physics or mount points would
fix those runs.

The Voodoo passenger's 462952 task uses style 4 (`DRIVEBY_AI_SIDE`) with a
right-hand seat, not a fixed right-hand shot. The matching PC `TaskAttack.cpp`
selects the target side independently of the seat, chooses the window or
cross-roof animation, then fires from the hand with a separate collision-face
ray origin. The port had used the right window even for a shot to the left.
Style 4 now selects the correct side and uses the matching animated hand and
face when the pose is available. Burst timing remains approximate; this change
does not alter the mission's accuracy, damage or weapon range.
A post-fix replay with skipped scenes and neither rendezvous staged verified
Smoke riding his original BMX on the outbound leg. It still lost CJ to weapon
28 while the two vehicles rode alongside each other: the fatal hit landed
near `(1253.87, -1147.26)` and 455298 ended the mission. Neither gate fired;
the pass count, story stage, money and respect were unchanged.
With full scenes and keyboard steering on the hillside road, an unstaged
replay took 462584 at 54.26 health and reached the midpoint cutscene before
the 275-second cutoff. Smoke mounted and reached the rendezvous with the
others. The return gate and pass were not reached in that run. A separate
fresh `PROLOG1` skip verified the original Intro1 failure and retry, both
staged rendezvous, the pass and exact rewards, and the Johnson-house save
tutorial leading to Ryder's contact.
A skipped-scene repeat used the keyboard to reach the same first gate at
94.92 health, then used the original return waypoints without placement.
Near `(2057.58, -1620.33)`, CJ's BMX had full throttle, no brake, and
longitudinal contact with model 412 plus `laealpha1` and `laeroad39`. The
Voodoo's weapon-28 hits killed CJ, and 455298 ended the mission without
466832, a pass, or rewards. The repeated drain-exit contact is distinct from
the moving-bike death on the scripted outbound replay.

`SWEEP_INTRO1_SURFACE_RETURN=1` steers CJ along connected original surface
roads rather than through the storm drain. It leaves Ryder's route and the
final rendezvous unchanged. With only the first rendezvous staged, CJ and
Ryder reached 466832 under their own movement. The mission registered
`INTRO_1` with +3 respect, `$448` advanced from 0 to 1, no cash change, control
restored and wanted clear. A separate attempt with neither rendezvous staged
never reached the surface return: the keyboard replay slowed to a near stop
at the outbound hillside turn near `(1358, -1141)`, and weapon 28 killed CJ
before 462584. A wider keyboard turn cleared that corner but the Voodoo
caught CJ riding east near `(1489, -1039)`. Both attempts took 455298
before either gate and awarded nothing. In the wider run, Smoke reached
the still-parked BMX but did not board; it dropped below its initial
height only after Smoke walked away and the replay moved on. The late
height change does not explain the initial missed mount.

A full-scene direct replay using the wide turn and surface route reached
both original checks, 462584 and 466832, with CJ at 100 health. Neither
rendezvous was staged. The mission registered `INTRO_1`: +3 respect,
`$448` advanced from 0 to 1, no cash change, control restored and wanted
clear. This verifies both chase legs in one direct launch, not a fresh
campaign handoff. `SWEEP_FRESH_INTRO1=1` instead skips `PROLOG1` through
normal input, mounts the original tutorial BMX, and lets MAIN launch
`INTRO1` at the Johnson house. It assists the tutorial walk and travel
to the house, but does not stage either chase rendezvous or seed rewards.
The first fresh run used full Intro1 scenes and the same route as the
direct pass. At the hillside turn the Voodoo held the BMX in longitudinal
contact under full throttle. Weapon 28 killed CJ before 462584; 455298
ended the mission. The prologue's $350, mission-pass count, respect and
`$448` were unchanged. A second fresh run took the earlier hill junction
and confirmed Smoke mounted his original BMX. The final weapon-28 hit
landed near `(1322, -1041)` while CJ was still moving, before either gate.
That run took the same failure branch with no rewards.

The scripted BMX approach now follows the unrolled basis and lean offset
in PC `CBike::GetCorrectedWorldDoorPosition`. Previously the approach
point rotated with the entire chassis, so a leaning bike could move the
point vertically as well as sideways. This changes the NPC walking
target, not the player's mount animation, the final saddle position, or
the mission script. Smoke's intermittent missed mount is not yet
attributed to this difference.
Scripted bicycle and motorcycle drivers also check room at the mount
point before choosing a side, as in PC `GetNearestCarDoor` and
`IsRoomForPedToLeaveCar`. The regression places a vehicle beside the
nearer mount point: the rider picks the opposite side, then picks the
nearer side again when the obstacle is removed.

With the corrected approach, Smoke mounted in fresh full-scene and
skipped-scene keyboard replays. Both still took 455298 after longitudinal
Voodoo contact at the hillside corner. The fatal hits landed at about
`(1361, -1143)` and `(1365, -1142)` with CJ's BMX moving at less than 1 m/s.
A fresh replay using the original four outbound driving orders also took
455298 after Voodoo contact, near `(1359, -1135)`. In that run Smoke came
within about one unit of the approach target before changing sides and
walking away; the bike was still supported when he changed direction.
A fourth fresh replay used BMX hop input rather than reverse. It got past
the same hillside corner and a later `halgroundlan2` contact, but the last
weapon-28 hit landed near `(1550, -1030)` at about 11 m/s. None reached
462584 or awarded a pass.

After the driver clearance change, a fresh replay through MAIN at the
Johnson house played both Intro1 scenes and completed both chase legs
without staging either rendezvous. Smoke mounted his original BMX. CJ
took 462584 and 466832 at 94.918 health, registered `INTRO_1`, earned
+3 respect, and advanced `$448` from 0 to 1. Cash remained $350; control
returned outdoors with wanted clear. There were no skipped opcodes or
page errors. The replay used the wide keyboard turn with pedal taps and
hop recovery outbound and the surface-road driver on the return. Travel
from the prologue tutorial to the initial Johnson-house contact was
assisted, so this does not verify unassisted travel from the opening.
The separate `SWEEP_TUTORIAL_KEYBOARD=1` prologue handoff replay walked
to the original BMX, rode the connected surface roads to Grove Street,
and approached the actual MAIN contact on foot, without positioning CJ
or the bike. MAIN launched Intro1 from its original on-foot check at
61844 and launch at 61948. This replay ended at the launch, not the pass.
The conservative keyboard route passed again after skipping `PROLOG3`.
The separate `PROLOG1` skip replay verified the assisted failure and retry;
the uninterrupted prologue reached MAIN both with assisted travel and
with keyboard travel on the original BMX. Use `SWEEP_FULL_PROLOGUE=1`
for the uninterrupted branch and add `SWEEP_TUTORIAL_KEYBOARD=1` to
verify keyboard travel. These replays stop when Intro1 launches.
One fresh-chain attempt exhausted the 150-second keyboard travel budget
near `(2464, -1660)` before Intro1. With 210 seconds available, the
next repeat reached the contact but still took 455298 at the hillside
turn: the BMX had throttle applied and was nearly stationary against
the Voodoo and `road_lawn29`. It did not take either chase gate.
The same flag can be used with `SWEEP_FRESH_INTRO1=1` to include that
route in a full Intro1 attempt. The first chained attempt reached the
outbound hillside turn but ended at 455298 after weapon-28 hits. CJ
was still moving at about 8 m/s when the last hit landed. Neither gate
ran, and $350, the pass count, respect, and `$448` were unchanged.
In that run the Voodoo stayed roughly 2–4 units alongside CJ during the logged
hits; several landed 166–167 ms apart while the BMX was traveling at 17–20 m/s.
That spacing matches the source's intra-burst loop interval, so the damage
trace alone does not show that burst cadence caused the failure. A skipped-scene
repeat ended earlier: CJ was repeatedly knocked off the tutorial BMX on the
southbound road near `(2348, -1542)` and never triggered Intro1.
A slower keyboard tutorial route reached MAIN and launched the skipped-scene
Intro1 run. This time CJ cleared the hillside turn but died at 455298 near
`(1550, -1049)`, with the Voodoo in contact and no rendezvous taken. Smoke
approached within one unit of the original BMX, changed sides while it
remained supported, then ran away before his collision wait began. The
driver clearance fix therefore did not eliminate the intermittent missed mount.
Two direct-launch repeats with close-range mount sampling also missed.
Smoke stalled about 0.8 units short of the selected door with no active
building or door detour. The last character sweep saw only the floor
or no collision while he stalled; after he began moving away, it also
hit a model-481 BMX. The live log then showed `ev_dive` with the
enter-car order still active. The native potential-run-over event can
affect an on-foot mission ped, so the reaction alone does not establish
a port bug or identify what stopped the initial approach.
A repeat mounted Smoke while the script was at 462327, before either
of the later authored warps, with no logged evade. CJ still died near
`(1637, -1163)` before the first rendezvous, so a successful mount does
not by itself clear the chase.
The Voodoo shooter now follows the native `LookForTarget` distinction:
style 4 can select an initial window or roof pose 15°–165° off the nose,
but cannot fire until the lateral firing arc. Later it keeps the pose
until a lateral quadrant chooses another. A deterministic fixture checks
both transitions; burst timing, weapon range, accuracy and damage are unchanged.
A new full-scene keyboard tutorial repeat still took 455298 at the first
hillside turn, with the BMX stationary against the Voodoo and `road_lawn29`.
Smoke again changed sides near the parked BMX and walked away. Neither
rendezvous was taken, and the mission ended with $350 and no progression.
A separate skipped-scene repeat rode the tutorial BMX from the start,
launched Intro1 through MAIN and took the first rendezvous at 462584 with
54.262 health. Smoke mounted the original BMX in that run. The 155-second
chase budget ended while CJ was recovering from skatepark geometry contact
on the return route. The second rendezvous and pass remain unverified in
the same run as keyboard tutorial travel. A longer repeat mounted Smoke
but ended earlier at the 455298 death check near `(1352, -1146)`;
extending the budget did not reproduce the first gate.
A later keyboard-tutorial chain with the assisted outbound driver also
mounted Smoke before the script's warps, at 462327. CJ lost most of his
health beside the Voodoo near `(1168, -1155)`, then died at 455298 near
`(1535, -1040)` after a second weapon-28 burst. Neither gate ran, and
cash, respect, pass count, and `$448` remained unchanged.
A wide keyboard turn with pedal taps reproduced the model-412 and
`road_lawn29` wedge near `(1362, -1152)` without taking either gate.
Taking the earlier north bypass avoided that wedge and Smoke boarded
before either authored warp, at 462327. CJ stalled separately near
`(1342, -1042)` against `mtraffic1` and `road_lawn28`, recovered, then
died at 455298 near `(1485, -1039)` after twelve weapon-28 hits. He was
still riding at nearly 15 m/s when the fatal shot landed. Neither gate
ran, and the trace does not establish a damage-model defect.

`SWEEP_VERIFY_INTRO2=1` starts INTRO2 with the cash and story stage it normally inherits. The assisted replay
earned `INTRO_2`, spent $50 on a haircut and $2 on food, and finished outdoors with $298, +3 respect and
`$448` advanced from 1 to 2. Moving CJ to the Sweet marker then launched SWEET1 through the contact started
by INTRO2. This verifies that handoff without requiring an INTRO1 pass in the same campaign.
A repeat with `SWEEP_FULL_CUTSCENES=1` played the full scenes and confirmed the same purchases,
rewards, cleanup and Sweet handoff. Both runs used assisted movement after a direct launch.
Starting with $0 also passed: BARBER granted $52, the haircut and meal used all $52, and
the Sweet contact opened. A separate replay exited the actual barber interior without buying
or threatening him. The original thread repeated `INT2_8` and stayed active outdoors with
`$676=0`, `$2749=0`, and no change to rewards or story progress. In the threat
replay, the fire input inside the shop set `$2749=1` through BARBER. With
`$676` still zero, INTRO2 printed `INT2_14` at 481662, took the failure jump
at 481678, and ended inside the shop with control restored and no rewards or
story advance. A portal exit was not required for that branch.
The original INTRO1 pass removes the old `INT` contact. Before Ryder's marker can launch INTRO2, `INTROST`
requires CJ to enter the Johnson house (area 3), see the save tutorial, and return outside near Grove
Street. It then recreates `INT` at offset 95186; going directly to Ryder's marker after the pass is not enough.
An unskipped opening replay reached player control and the BMX handoff. A separate staged INTRO1 pass replay
verified that control returns before the house tutorial and that Ryder starts only at the next on-foot contact,
not as another automatically queued cutscene.
`SWEEP_STAGED_INTRO1=1` checks this from the fresh-game retry: it places the riders at the two authored
rendezvous, verifies `INTRO_1` and +3 respect, and uses the actual house doors to trigger the tutorial and
Ryder's mission. At each rendezvous it first places only CJ and observes the original wait instruction
with the required rider still outside the gate. It does not verify either chase leg without that positioning.

`script-sweet-progression.spec.ts` seeds `$452` independently for stages 0–6, then
enters the original on-foot Sweet contact at 62143. It verifies MAIN's exact dispatch at
62245, 62297, 62349, 62401, 62453, 62505 and 62557, respectively, including the
matching mission block and active script thread. The same suite checks the stage-7 C.R.A.S.H.
callback and stage-8 respect and hour gates. These are seeded contact checks, not a continuous campaign.

`SWEEP_VERIFY_EARLY_SWEET_CHAIN=1` starts at INTRO2 with its inherited
cash and story stage, replays the haircut and meal, and keeps the same
page and campaign state for SWEET1. It places CJ on the original Sweet
marker to trigger MAIN at 62245, checks the actual tag mission and its
rewards, then uses the same contact to dispatch SWEET1B at 62297. It
does not seed `$452`, replay Intro1, play SWEET1B beyond its launch, or
verify keyboard travel to the contacts.
The chained replay registered `INTRO_2` and `SWEET_1`, carried $298
and +3 respect into Sweet1, finished with $498 and +6 cumulative
respect, and recorded both original dispatch offsets.

For SWEET1B, `SWEEP=14 SWEEP_TRACE_RYDER_EXIT=1` records Ryder's seat and task during the dealer cutscene
handoff. Set `SWEEP_FULL_CUTSCENES=1` to let the sweep's cutscenes play out.
The focused SWEET1B fixture also checks the original regroup rule: leaving Ryder outside the script's 30-by-30-by-8
locate box switches the objective to Ryder; getting within the 10-by-10-by-8 box restores the dealer marker.
The staged approach then crosses the dealer's separate six-unit gate and confirms the outdoor melee tutorial.
`SWEEP_FULL_SWEET1B=1` extends that fixture through the normal den entry and exit, Ryder's return, and the
original `SWEET1B` pass with +3 respect and no cash award. This stages the defeats and positions; it does not
verify unassisted combat or travel.
A native-state direct launch let Ryder exit the original car and played
the dealer cutscene. Afterward the bot alternated between the dealer and
Ryder: the original 30-unit separation check at 527201 changed the blip
to Ryder, and the 10-unit rejoin check at 527391 restored the dealer
objective. It did not reach the six-unit dealer check at 514795 or the
den. Slowing the replay's on-foot approach also reproduced the loop;
the SCM predicate itself is not the blocker. A later trace showed Ryder following
while still grouped, but pinned at `y = -1687.778` even after each successful regroup.
A focused reproduction identified the fixed `lae2_landhub01` collision at that crossing.
The matching PC formation follower creates a seek task that takes pedestrian nodes and retains
its route when the target is unchanged. The port previously walked straight at the formation
offset; simply adding the planner still failed because the periodic scan discarded the detour.
With node routing and unchanged-target retention, a focused browser test crosses the same
obstacle and brings Ryder within five units of CJ without moving Ryder directly. The fixture
places CJ and Ryder on opposite sides initially; it does not verify the full dealer approach.
`SWEEP=14 SWEEP_REQUIRE_SWEET1B_PASS=1` requires the original registration, +3 respect,
unchanged cash, the story-stage increment and normal cleanup. The replay uses collision-aware
player walking tasks on the sidewalk around the west end of the retaining wall; it is assisted,
not keyboard play.
The first guided replay kept Ryder within 3.3 units in the sampled approach, never switched
to the regroup objective, and advanced the dealer stage from 1 to 2 through 514795. It cleared
the outdoor fight, used the original LACRAK entrance, and reached the interior fight after
the den cutscene. Its 275-second budget expired before the three-attacker exit gate, so it did
not register a pass.
A longer full-cutscene repeat kept the sampled dealer approach separation
below 3.3 units and did not trigger regroup. It fought through the outdoor
and den enemies without staging defeats, reached the den-exit objective
that follows the three-death check at 523903–523925, and used LACRAK to
return outside. CJ and Ryder took the joint Grove Street return, then
the thread registered `SWEET1B` at 526772. The strict replay confirmed
+3 respect, no cash award, one `$452` increment, zero wanted stars and
outdoor control. This is an assisted direct launch, not a keyboard run
or a Sweet contact handoff.

A later run caught a fence collision on the walk to the den. See the
[follow-up](../research/gameplay-audit/hood-rechecks.md) for the route change.
The strict replay now records group membership, doors, area changes and the
regroup flag in `ryderDoor` as well as the earlier `ryderRegroup` samples.

In SWEET1, the bot checks the 3D distance from its spray origin and approaches tags from their front.
The tag near `(2046.4, -1635.8)` can be within horizontal range while CJ is on a ledge above it.
`SWEEP=13 SWEEP_TRACE_SWEET1_SPRAY=1` records the final tag's shot attempts, accepted shots, nearby ped
impacts and paint results. These distinguish a shot intercepted before it reaches the wall from one the weapon
never fired. In the single-shot baseline, 45 of 46 accepted shots were intercepted by the two scripted rivals
before CJ was arrested. The native `CShotInfo::Update` also checks nearby eligible peds before painting tags;
the subsequent cleanup resetting the final tag is an original failure action at SCM offset 509282.
The driver now holds the trigger between samples rather than firing once per sample. That replay finished both
tag pairs and returned to Grove Street. The strict assisted replay (`SWEEP_VERIFY_SWEET1=1`) confirmed the
`SWEET_1` thread pass, $200, +3 respect, the `$452` advance, final tag alpha 255 and wanted level zero.
It also confirmed the 1,000-round refill and the 1,000-round bedroom pickup at `(2492.5, -1700.75, 1017.75)`,
the signed one-eighth-unit coordinates of the pickup created at SCM offset 509396.

For SWEET3, `SWEEP=15 SWEEP_NATIVE_STATE=1 SWEEP_SWEET3_CREW_ONLY=1` leaves the combat to the scripted
passengers without granting CJ an M4. The replay records the exact branch to the original mission-failure
handler and the two protected-ped death checks so reused dialogue labels are not mistaken for causes.
In the crew-only run, Sweet and Ryder hit both Ballas. The replay still reached the original timed
`TASK_DIE` sequence for the protected pair and failed at both `IS_CHAR_DEAD` predicates (537223 and 537228).
CJ, all three crew members, and their car were still alive. A follow-up captured full magazines and 99,999 total
rounds after the first reload. The cars were about 70–130 units apart while shots plateaued, outside the Tec-9's
35-unit range; firing resumed when the cars closed. The plateau was not a reload or ammo bug.
A strict crew-only repeat followed the attackers back to Grove Street but
again took both protected-ped death checks and the failure jump at 537256.
CJ was neither dead nor arrested, all three passengers were still seated,
and the original Greenwood still had about 1,992 HP. No drop-off ran.
Those runs reproduce the source's timed failure without CJ firing.
A later rolling-pursuit replay did win with no shots from CJ: Sweet
and Ryder delivered the two final Tec-9 hits. Assisted driving kept
the attackers in range and took both source drop-off branches at
538897 and 540822 in the same original Greenwood. The run registered
`SWEET_3`, awarded $200 and +5 respect, advanced `$452` once, and
restored outdoor control with zero wanted stars. It was a direct launch,
with no staged attackers or drop-offs, not keyboard play or a campaign handoff.
In the assisted return replay, both attackers went down before the timed attack. The Greenwood then got stuck
near `(2300, -1888)` with one wanted star. The engine's death/arrest restart at 529195 called the failure handler
at 529204: CJ was arrested with full health, both protected peds alive, and the Greenwood still drivable.
The first eastbound detour cleared that spot and reached `(2419, -1737)`. After switching back to
stop-for-cars driving, the Greenwood stopped again and CJ was arrested at the same script branch, with both
protected peds alive and about 2,549 car health. The return locate at 538846 requires the Greenwood within
four units in each axis, CJ seated and all wheels down; it does not require clearing the wanted level.
The overlapping steering-and-fire replay defeated both attackers, used the eastbound detour, and cleared
that Grove Street gate. This is not the pass: stage 5 sends CJ and Smoke to `(2066.465, -1695.444, 12.555)`
and checks the car, seated player, and wheels again at 540771–540817. On the first run to reach stage 5,
the Greenwood stopped near Grove Street and CJ was arrested at the same restart branch before Smoke's
drop-off. Both protected peds survived and no pass rewards were recorded.
A rerun with traffic avoidance on both drop-offs instead reached the protected-ped death branch (537223–537256)
before the first drop-off. Neither run registered `SWEET_3`.
A live-chase repeat with `SWEEP_STAGE_SWEET3_DROPOFFS=1` was arrested at 529204
before either drop-off could be staged. A separate finish fixture
(`SWEEP_VERIFY_SWEET3=1 SWEEP_STAGE_SWEET3_DROPOFFS=1 SWEEP_STAGE_SWEET3_ATTACKERS=1`)
set the health of the two original attackers to zero after they spawned, then
positioned the occupied Greenwood at each return only while the thread was
waiting for that stop. The original branches at 538897 and 540822 both ran.
The thread registered `SWEET_3` and awarded $200 and +5 respect, advanced
`$452`, cleared wanted, and returned control outdoors. This verifies the
finish sequence, not a live-chase pass.

The live replay also reached Smoke's neighborhood without an arrest, but
repeatedly steered through the north wall outside the drop-off. The original
`laesmokeshse` collision has a wall across that approach; the radar marker
points into the yard, not at the driveway entrance. The attacker-only
fixture used the shared driveway clearance check, took both branches
without positioning the Greenwood, then registered `SWEET_3`, $200,
+5 respect and a one-stage `$452` advance. The same clearance heuristic
selected a poor lineup under live traffic; CJ was arrested at 529204
with 100 health just north of the wall after taking 538897 but before
540822. The replay now lines up from the east, south of the wall, and
records both taken branches in the original Greenwood. Attacker defeat
and drop-off staging remain independent. With a single east lineup and
direct entry, the live replay defeated both attackers, took 538897 and
540822 in the same Greenwood, and registered `SWEET_3` with neither
attackers nor drop-offs staged. It awarded $200 and +5 respect, advanced
`$452`, cleared wanted, and returned control outdoors. This was a
direct launch with assisted driving and fire, not a campaign handoff.

`SWEEP_VERIFY_SWEET2=1` requires the original `SWEET_2` thread pass, +4 respect, a one-stage `$452` advance,
and restored control outdoors. Dropping off Smoke is not the pass: the original script then takes CJ to Binco,
waits for the clothing tutorial in interior area 15, and requires him to leave on foot. The assisted Chrome
replay registered that pass after the Binco visit; it was a direct launch, not natural story progression.

In Sweet's Girl (block 18, `HOODS5`), the optional pistol can appear as both a sprite and a plain pickup
blip. The first bot run stalled trying to reach it by car. Following the rescue marker instead crossed
the source's 100-unit approach check at 596914, spawned the attackers and reached combat, but the thread
failed before boarding or return. The rescue replay now records the native defense counter (`$6681`)
and the exact death/arrest or script failure branch. `SWEEP_STAGE_SWEET5_RESCUE=1` bypasses the initial
drive without changing that counter or the attacker objectives.
The staged run crossed the approach, defeated four of the required five attackers, and failed on CJ's death
at 593307 with the counter still at 84. It did not reach the passenger pickup or return.
A repeat died at the same restart branch with four defeats and 86 defense
remaining. The next replay aimed at the animated torso because the original
attackers use `TASK_TOGGLE_DUCK` (597379). It defeated all five, satisfying
597889 and advancing `127@` to 3. It then followed the optional pistol blip
away from the rescue and did not reach the pickup on that run.
Ignoring both pistol markers and waiting on foot let the original phone call
place the pickup marker at 598320. Standing inside it on foot did not qualify.
A later replay obtained an eligible four-door traffic car, crossed the pickup
gate, and both passengers boarded the same car, advancing `127@` to 6.
That run was still driving back to Grove Street at the cutoff.
A separate replay (`SWEEP=18 SWEEP_NATIVE_STATE=1 SWEEP_STAGE_SWEET5_RESCUE=1
SWEEP_STAGE_SWEET5_PICKUP=1`) supplied a Greenwood at the pickup after the live
five-attacker fight and phone call. Both passengers boarded through the
original tasks. The assisted driver returned them to Grove Street without
repositioning the car on the return; the thread registered `SWEET_5` at
608557, awarded +7 respect, advanced `$452`, and restored outdoor control
with no cash change.
A later native-state direct launch used neither rescue nor pickup staging.
CJ drove to the rescue, defeated all five attackers with 56 defense
remaining, waited for the phone call, and brought an eligible traffic car
into the pickup box at 598433. Both passengers were in that same car at
stage 6. The mission itself can seat a passenger who has not boarded yet
(600851 and 600885); the replay did not reposition the passengers.
The run cleared the original Grove Street checks at 602769–602902 and
registered `SWEET_5` at 608557, with +7 respect, `$452` advancing once,
no cash change, no wanted level, and outdoor control restored. This was
a direct launch with assisted driving and aiming, not a campaign handoff.
A staged repeat instead lost the car after both passengers boarded and
failed at 594052, with CJ neither wasted nor arrested. The pass assertions
separately require the five defeats, the seated pickup, and the original
same-car return. A second native-state run without explicit staging
passed those assertions at 596914, 598433, and 602902; the pickup and
return used the same traffic car.

The natural Sweet route is not numeric block order. `MAIN` launches blocks 13–19 for `$452` stages 0–6.
At stage 7, `MOB_LA1` makes the call that unlocks block 21 (`CRASH_2`) once the C.R.A.S.H. chain has
advanced `$456` past zero. An earlier `MOB_LA1` call starts that chain once `$455` is above 1, and block 22
(`CRASH_1`) advances `$456` from 0. Passing `CRASH_2` advances `$452` to 8; `MAIN` then launches block 20
(`SWEET_7`) only when CJ can recruit at least two group members and the in-game hour is 09:00–16:59.
The seeded `script-sweet-progression.spec.ts` replay observed the stage-7 rejection, waited for the original
`MOB_LA1` scheduler to offer call 18, and answered it with Tab. The script set `$1346`, released the mission flag
and placed the C.R.A.S.H. contact, which launched block 21. A separate test verified the stage-8 respect gate,
rejections at 08:00 and 17:00, and the original contact launching `SWEET7` at 09:00 with enough respect.
These are campaign-gate tests, not C.R.A.S.H. or SWEET7 mission passes.

Isolated direct launches removed stale objectives from the preceding mission. The clean block-19 replay
reached the lowrider tutorial dialogue. The longer replay entered the scripted lowrider, reached the
hydraulics demonstration (`35@=12`, `LOWR_KF`), then entered and left the real modification garage.
The script incremented `$1920` at 616525 and created the competition marker at 616713. The driver
stalled leaving the garage district; it did not reach the contest, place a wager, or earn `SWEET_6`.
A surface-apron repeat reached the modification menu and resumed driving with the original
lowrider, but stopped around `(2648, -2017)` before the competition's arrival checks.
A longer straight departure had a different blocker: the replay never reached `MODLAST`.
It stayed at `34@=2, 35@=10` with CJ on foot, before the hydraulics demo. The original
sequence requests entry into `71@` for up to 10 seconds at 613783; the wait at
613926–613939 requires CJ in that car and off foot. This does not test the second
departure line.
A timed-entry trace on another run completed the original approach, alignment,
get-in and door-close sequence. After the modification menu, the longer
departure line cleared the apron on the original lowrider and joined the surface
road. At the 280-second budget it was still en route near `(2517, -1930)`,
without a wager or pass. This establishes an apron exit, not a contest arrival.
A longer unstaged repeat reached Unity Station, but the generic direct approach
repeatedly hit the east side near `(1814, -1909)`. The original lowrider caught
fire and the mission reported `S6_34` / `M_FAIL`; SCM issues `S6_34` when that
car is dead (637710–637738). The replay now follows the original road nodes
around the north side of the lot rather than aiming directly through the barrier.
With that route, `SWEEP_VERIFY_SWEET6=1` passed without staging the garage-to-contest
drive. The original car reached the competition, the $50 wager reduced cash
from $450 to $400, and live numpad inputs won `LOWGAME` 27,400 to 840.
The thread registered `SWEET_6`, paid $100, incremented the pass count and
`$452`, set `$195`, and restored outdoor control with zero wanted. The run
was a direct launch with assisted driving, not a campaign handoff.
With `SWEEP_STAGE_LATE_SWEET_TRAVEL=1` the same scripted lowrider was placed at the competition
marker after the garage. It satisfied the original arrival checks (625242/625290), entered stage
4, and debited the default $50 wager from $450 (627372). This replay stopped at the final wager
prompt (`35@=6`) without starting `LOWGAME`. A follow-up used Shift (native pad Cross while
script control is held), then used the numpad on `LOWGAME`'s actual cues. The chart ended at
25,560 to 860; the original thread registered `SWEET_6`, paid $100 ($400 to $500), advanced
`$452`, set `$195`, and restored outdoor player control. This verifies the staged competition
and its rewards, not the garage-to-contest drive. To require the same result, use
`SWEEP_VERIFY_SWEET6=1 SWEEP_STAGE_LATE_SWEET_TRAVEL=1`.
A separate Sweet 7 replay seeded respect before direct launch, recruited two Grove members, seated both in
the original car, and started the funeral trip (`55@=20` at 656536). Its driver stalled at the storm-drain
ramp near `(1974, -1493)` without reaching the cemetery gate at 657846. With
`SWEEP_STAGE_LATE_SWEET_TRAVEL=1`, only that trip was bypassed, with both recruits already in the original
car. The cemetery sequence ran and opened combat; CJ died from weapon 28 at `(885.93, -1058.90)` and
the original death/arrest branch called failure from 645954. No `SWEET_7` pass or progression reward.
The clean block-21 replay
entered the actual Ammu-Nation (area 1), then ran back into the entrance on departure. The original 681471
checks the `GLN1` zone, not a weapon purchase. The Los Santos shop's exit is west of its outdoor entrance
trigger (`LAn2.ipl`), so heading straight east after leaving can cycle back inside. A wider route around
the trigger cleared the shop, reached Glen Park, and provoked a gang war (`state=1`). It did not complete
the waves or Kane's objective.

For Burning Desire, `SWEEP=22 SWEEP_NATIVE_STATE=1 SWEEP_STAGE_CRASH1_PICKUP=1` bypasses only the initial
drive. It places CJ beside the mission's original pickup and records the real collection, the script's
accepted window count, the first area-5 entry and the failure call site. The first staged replay collected
all 20 molotovs and counted two window hits with the original `IS_PROJECTILE_IN_AREA` checks. It called
the script's failure handler from 687566 before entering the house, with no reward or `$456` advance.
A second run confirmed CJ reached zero health and satisfied `IS_CHAR_DEAD` at 687127. This runs before
the player restart state changes to dead; the failure was not Denise's death or an arrest.
`SWEEP_STAGE_CRASH1_HOUSE=1` additionally bypasses the drive from the real pickup to the house exterior.
Two such runs reached the same player-death branch after two accepted windows: crossing directly toward
the rear windows recorded fire damage (37), and routing around the house recorded pistol damage (22).
The source arms the five exterior guards with weapon 22. A follow-up fought the guards with an assisted
weapon loadout, routed around the exterior, hit all five windows with real molotovs, and used the original
`GANG` door to enter area 5. The replay reached rescue stage 6 and CJ exited through the same portal, but
the script did not advance to Denise's outdoor scene. At 698396–698538 it requires CJ outside and Denise
in one of two downstairs volumes before setting `322@`. A player-only exit is not an escape or a mission pass.
The extinguisher follow-up confirmed actual collection of all 30,000 rounds at the authored pickup, with no
ammo spent before CJ exited. Denise remained upstairs (`z=1031.53`) with `322@=0`. The initial fire
telemetry mistakenly used packed SCM handles as array indices; slot and generation are now checked separately,
so the earlier inactive readings are not evidence that the fires were out.
In the close-range replay, CJ stayed in area 5 and spent 2,791 rounds attempting to douse slot 24.
The script still marked that fire active, with Denise upstairs at `z=1032.00` and `322@=0`.
The run established that the extinguisher fired, not that the water reached that fire.
A subsequent replay measured the water particles themselves: 91 hit within the 0.5-unit radius, and SCM
marked slot 24 extinguished. Denise still stopped upstairs at `(2343.04, -1176.68, 1032.00)` with
`TASK_FOLLOW_FOOTSTEPS` active, `328@=0` and `322@=0`. Two other route fires remained active. The run
separates successful fire extinguishing from the unresolved escort route; it did not earn `CRASH_1`.
The ordered-route baseline cleared both upstairs fires (slots 23 and 24), then held at route
index `196@=1`. CJ was at the next waypoint, but Denise stopped seven units away upstairs,
with her follow task active and neither the fire-wait nor the escape flag set. The matching PC
[`CTaskComplexFollowPedFootsteps`](https://github.com/Almamu/gtasa-pc-matching/blob/7703484ad4faf6b1ecccce98122eec8ce0a95c26/src/Game/Task/TaskSeekEntity.cpp#L704-L822)
keeps a point route when it loses sight of the target. The port now gives scripted NPC followers
that route rather than only steering toward the target's current position. The isolated Chrome
test checks that the follower takes a corner before turning toward the obscured leader. In the
staged mission replay, Denise reached the second waypoint box and the script set `328@=1` at
715985 with that waypoint's fire still active. The replay initially backtracked to the previous
waypoint instead of approaching the fire. After changing the replay to approach an active fire
gate, the extinguisher cleared slots 23 and 24 with 182 particle overlaps. The original script
resumed Denise's follow task and advanced `196@` to 2. Denise stopped upstairs at
`(2341.67, -1183.13, 1032.00)`, westward travel to the third waypoint remained incomplete, and
`322@` stayed zero. This was not an escape or a `CRASH_1` pass.
The source also starts a seek-entity subtask when the follower is separated on restart. The port
now seeks around obstructions when the restarted task has no visible target or recorded route.
When the current remembered waypoint is itself blocked, it now seeks that point through the
pedestrian route planner instead of walking directly into the partition.
The staged replay cleared the third waypoint and all three tracked fires (slots 23–25, 273
water-particle overlaps). At `196@=3`, the next box at 716367 required Denise downstairs. The
replay moved CJ onto the lower floor, but she remained roughly four units above him, and `322@`
stayed zero. This verifies the restart and third waypoint, not the staircase or the escape.
An offline IPL transform initially put the ramp near x=2349.2, but that line actually runs
through the upstairs bedroom and its bed. The loaded `ganghse_int2` collision faces put
the ramp near x=2319.7, descending south from y=-1180.68 to y=-1186.61.
An earlier browser fixture started both actors in the upper hall without the breakable wall.
CJ walked to the west landing and down the ramp; Denise followed him to the lower floor
and around the corner into the fourth escort box (716367).
A diagnostic that kept CJ upstairs and aimed east toward the bedroom stalled:
CJ stopped near x=2342 while Denise stopped near x=2336, both at z=1032. The replay's
five-unit separation guard then held CJ in place. An interior-planner retry reached the same
upper hall; Denise stopped at `(2336.27, -1181.61, 1032.33)` and the lower fire remained active.
An isolated task restart with the original Denise model and those landing positions caught up
to CJ, so the full replay's stall was not reproduced with a fresh task. Neither run exercised
the ramp descent with Denise.
A live task trace reproduced the split-floor stall: Denise was at `(2328.19, -1180.02,
1032.00)`, CJ was four units below her, and the active seek contained only CJ's downstairs
point. The replay had positioned CJ downstairs without using the ramp, so it demonstrates
the failed cross-floor route fallback, not whether Denise can follow a player down the ramp.
The first physical replay instead stalled before the landing, with CJ near
`(2329.23, -1179.88, 1032.00)` and Denise about 1.4 units behind. A capsule sweep through the
loaded collision confirmed a level westward passage. The replay now lines up with that passage
and walks it directly before turning down the ramp, as in the isolated check.
A subsequent full replay cleared both upstairs fires (182 particle overlaps) but stalled
earlier at `196@=1`: CJ reached `(2342.31, -1184.83, 1032.00)`, while Denise stayed north of
the partition at `(2343.04, -1176.87, 1032.00)`. A collision probe found a route east around
the partition, and a separate browser test walked Denise into the second escort box (715907)
using that route. The full replay did not reach the west ramp or register `CRASH_1`.
A longer retry reached `196@=3` again, but stopped at `(2329.20, -1179.74, 1032.00)` even with
straight pedestrian movement. The isolated fixture reproduced the stall after adding
the original `BREAK_WALL_2B` prop (created at 717440). A route slightly north of the prop,
at y≈−1178.55, let both CJ and Denise descend the ramp and reach the fourth escort box with
the original prop present. Walking the upper hall in a mission replay reached `196@=3`, but
turning north immediately from x≈2335 stalled CJ. The isolated fixture now starts near the
third box too: walking west to `(2331.4, -1180.6)` before turning north still reached the
fourth box with the prop enabled. The next mission replay used that line, walked both actors
down the ramp, and advanced the original script to `196@=4`. The replay then lost floor
support while stepping across the lower hall. Denise remained downstairs; the exit flag
and `CRASH_1` were not reached. In the isolated interior, pathfinding kept CJ grounded but
stopped him near `(2341.12, -1176.89, 1028.00)` and Denise near `(2337.72, -1176.13, 1028.00)`,
outside both exit boxes. A straight southern approach did not reach its first waypoint either.
A capsule probe found a clear opening near y=-1181. A staged fixture walked Denise into
the exact southern exit box through that opening with only `BREAK_WALL_2B` present.
With the original `BREAK_WALL_3B` added (717627), the fixture reproduced the live stop
near `(2336, -1181, 1028)`. A capsule sweep hit that collider at x≈2335.84 and found
a separate opening near y=-1177. Approaching it directly from the west also stalled.
The route that loops north via y≈-1173.5 then turns south into that opening let Denise
walk into the exact northern exit box with both walls present in the fixture.
The staged-start mission replay then followed the same route, advanced `196@` to 5,
and got Denise into that box without relocating either actor during the escort.
CJ's diagonal approach to the portal stopped at the wall near `(2350, -1179, 1028)`.
That run did not exit or set `322@`.
Two repeats walked around the partition to the `GANG` entrance and triggered the real
transition. The first sampled CJ and Denise outside with `314@=0`, `322@=1`, and
Denise's authored kiss scene (`35@=12`); the second reached the outdoor return at
`34@=7`, `35@=2`. Both runs stopped in the replay diagnostic when Denise no longer
had a rendered on-foot entity. Those samples confirm the escape and outdoor handoff,
not the subsequent home arrival or `CRASH_1`.
With the diagnostic fixed, a staged-start replay drove Denise home in CJ's car without placing
either actor on the return leg. It reached the scene after 699415, where SCM requires Denise in
the home box and, if she is riding, CJ in the same vehicle. Denise left the car and reached the
front walk, but the closing scene held at `35@=11`. SCM queries `BD_GF_WAVE` at 700317 and
requires its normalized time to equal 1 at 700365. The native association reaches its exact
end and then blends out at rate 4; the port removed it as soon as the clock reached the end.
The slide-and-play task now lets the completed clip blend out so SCM can observe that last
frame. `SWEEP_REQUIRE_CRASH1_PASS=1` requires the escape, home arrival, wave completion,
registered pass and cleanup; it does not enable any staging.
The isolated Chrome replay reproduces and verifies the exact `BD_GF_WAVE` query and final
frame. A separate closing-scene fixture started at `35@=11` with the original wave task.
The original mission thread accepted time 1 at 700365, walked Denise to the house, and
registered `CRASH_1`: stat 147 and `$456` advanced by one, `$406` bit 0 was set, cash stayed
unchanged, wanted was zero, and control returned. A staged-start repeat stalled earlier
at the upstairs partition (`196@=1`) before reaching the repaired scene.
The next strict replay cleared the upstairs partition and reached `196@=3`, but stopped
with Denise near `BREAK_WALL_2B` and CJ at the west landing. The original
`CTaskComplexFollowPedFootsteps::ControlSubTask` sight query includes objects as well as
buildings. The port's fixed-only ray missed kinematic script objects, so the follower
could steer directly into one instead of following CJ's recorded turn. The follower now
checks script-object colliders too, using the same obstacle filter as interior pathfinding.
Once sight is lost, the follower continues toward its waypoint instead of applying the visible
stand-still radius. As in the matching PC source, the waypoint follows the leader each frame
while the last line-of-sight check was clear; the check itself runs less often. The task ends
if the leader dies.
An isolated kinematic-wall replay failed before this change and passed afterward; the
original upstairs, stair-ramp, and lower-doorway fixtures still pass.
The first post-fix mission replay descended the ramp, crossed the lower doorway, and
took the original escape gate at 698559. Denise rode with CJ on the way home, but the
275-second cutoff came before either the home gate or the pass.
A longer run with `SWEEP_STAGE_CRASH1_PICKUP=1 SWEEP_STAGE_CRASH1_HOUSE=1` and
`SWEEP_REQUIRE_CRASH1_PASS=1` completed all five windows, 698559 (escape),
699415 (home arrival, Denise and CJ in vehicle 1025), and 700365 (wave progress exactly 1)
in the same run. The launched thread registered `CRASH_1`, increased stat 147 and
`$456` by one, set `$406` bit 0, left cash unchanged, and restored control with no
wanted level. Only the approach to the molotov pickup and the house was staged;
no actor was repositioned during the escort or drive home. This does not verify
unassisted starting travel or the campaign contact.

The isolated Gray Imports launch (block 23, `DRUGS3`) completed its opening scene skip and
started the drive to the original dock marker. CJ's assisted driver stopped near `(1660, -1453)`,
short of the `LOCATE_CHAR_ANY_MEANS_2D` check at 728934. The thread was still running when the
replay ended; the warehouse fight and the `CRASH_3` pass at 747367 were not reached.
With `SWEEP_STAGE_DRUGS3_DOCKS=1`, CJ was placed at the original marker only after the script
enabled it. The scripted dock sequence restored player control at 734202 and advanced `141@`
to 8. The first run reached the lock tutorial (`149@=2`) but left the lock intact and ended
with CJ at zero health. An assisted combat replay defeated multiple dock guards but remained
at stage 8. At 734626, the script tests damage to the lock object in `51@`, not arrival at the
warehouse marker; merely standing at that marker does not open the warehouse. The SCM model
table resolves `-140` to `SEC_KEYPAD`, whose `OBJECT.DAT` damage effect is 200. The isolated
browser test uses the same frozen, player-only object with 10 health: setting health does not
satisfy the predicate, and an M4 hit breaks the keypad and does. The staged combat replay
selected the keypad but CJ died before the predicate flipped. The original failure call was at
728006 (weapon 29); this does not establish that a bullet hit the keypad at the docks.
A longer run fired 191 shots from near `(2179.15, -2254.25)` and ended at the time limit
with the keypad still on 10 health and no last damaging weapon. Its sight ray hit
`imrancomp1_las2` (model 5131) before the keypad. This exposed a replay aiming problem, not
evidence of a broken damage predicate.
A nearby-angle search moved CJ less than a metre to expose the real keypad. The recorded
bullet ended at the keypad, the mission advanced to `141@=11`, and its own thread registered
`CRASH_3` at 747367 with no skipped or abandoned commands. Only the initial dock arrival
was staged; this does not verify the unstaged drive. Use `SWEEP_VERIFY_DRUGS3=1` to require
the pass and its effects. The strict staged retry reproduced the pass: `$456` and stat 147
both went from 0 to 1, cash stayed at $0, wanted was zero, and outdoor control returned.
A longer unstaged retry reached the original dock marker and advanced to `141@=8`. It
ran out of time with CJ still in the car near `(2265.9, -2178.2, 6.6)`, before the keypad
tutorial. Another unstaged run reached stage 8 and the keypad approach near `(2188, -2253)`,
but the car stopped just outside the replay's generic exit range. The original keypad
tutorial accepts either travel mode within 15 units on each horizontal axis (734359).
The replay now uses that box to stop and exit with the normal control instead of trying
to drive to the lock itself. The next unstaged drive exited with `KeyF`, hit the original
`SEC_KEYPAD` in one shot, and advanced the script to `141@=11`. CJ then died in the warehouse
fight (weapon 22; failure call at 728006), with no pass or reward.
A staged repeat found a line from CJ's eye to the lock but 378 fired rounds left its health
unchanged: the last bullet stopped at the wall short of the keypad. The replay now also tests
clearance from the rendered muzzle. Its first retry died before taking a keypad shot. The
next repeat fired one round and took the exact damage predicate at 734626, reaching
`141@=11`. CJ then died to weapon 22 at 728006; there was no new `CRASH_3` pass or reward.

A separate 55-second direct-launch batch ran the next five blocks with native damage and
wanted rules. Each reached its initial assisted drive; all five were still running at the
replay cutoff, with no `REGISTER_MISSION_PASSED`, skipped commands, abandoned commands, or page
errors. These are travel observations, not evidence that their subsequent sections pass.

| Block | Original destination | Last sampled travel position |
| --- | --- | --- |
| 24 `GUNS1` | `(2819.900, -1181.700)`, in-car check at 756212 | `(2723, -1590)`, moving |
| 25 `RYDER3` | `(2278.177, -1144.882)`, marker at 792621 | `(2345, -1398)`, stopped |
| 26 `RYDER2` | `(2699.293, -2395.013)`, car check at 814106 | `(2213, -1761)`, moving after a temporary stop |
| 27 `TWAR7` | `(1532.800, -1672.900)`, in-car check at 854148 | `(1895, -1749)`, moving |
| 28 `SMOKE2` | `(2514.340, -1411.930)`, assigned to `$6893–$6895` at 884196–884216 | `(2316, -1661)`, moving after leaving the driveway |

Longer assisted replays of blocks 24 and 26 reached their original arrivals without staging
the drive. `GUNS1` reached the burglary interior in area 8 and remained active at the cutoff.
`RYDER2` reached the docks, shot both scripted keypads, and exposed the next car objective;
neither of those runs registered a pass.
The dock replay initially mistook `34@=5,35@=7` for the getaway. In the original SCM,
stage 5 still requires CJ seated in the forklift and six crates brought to the van's
rear loading volume (825924–826062, 826926). Getting back into the original van at
that stage does not start the getaway. The actual van handoff is in stage 6
(828586–829218). The replay now keeps those stages separate. A focused replay used a
`CJ_CARDBRD_PICKUP` fixture configured with the mission's mass and collision settings.
The tines contact surface 65 and uproot the settled crate. The static-load response
uses the shared native vehicle/object uproot calculation and threshold. The controlled
fixture checks lift, short straight carry, and lowering; a frozen crate stays in place.
Approaching the stacks, turning with a load, and
depositing all six crates in the mission remain unverified.
An isolated replay (`SWEEP=26 SWEEP_NATIVE_STATE=1 SWEEP_STAGE_RYDER2_DOCKS=1
SWEEP_STAGE_RYDER2_CARGO=1`) supplies the original crates one at a time at the
rear loading volume, without changing the cargo counter. The script accepted all
six, restored control after each loading animation, and ran the stage-6 handoff.
CJ exited the forklift with the enter/exit control, boarded the original van with
replay assistance, and drove out through the military pursuit. This verifies the
loading checks and handoff, not physical crate lifting. In the first getaway
replay, the van was destroyed near `(2300, -1975)` before reaching the lockup.
The thread took the original van-death branch at 841443–841501, printed
`RY2_25` and `M_FAIL`, and did not register `RYDER_2`.
A quicker assisted return kept the van alive and approached from the south,
but the driving controller stopped near `(2472, -1998)`, short of the original
four-unit lockup box at `(2454.626, -1972.534, 12.562)`. At the cutoff, all
six loads and the original-van handoff were verified; the thread was still
active and cash, respect, pass count, and `$453` were unchanged.
With the same dock and cargo fixtures and `SWEEP_STAGE_RYDER2_LOCKUP=1`, the
original van drove out of the docks and through the pursuit to the west side of
the lockup neighborhood. The fixture placed it in the final box from roughly
42 units away. The original thread registered `RYDER_2`: +5 respect, one pass,
no cash change, `$453` advanced, stat 310 set, wanted cleared, and outdoor control
restored. This verifies the finish and rewards, not an unstaged drive into the box.
A separate unstaged return spent longer under pursuit leaving the dock and was
still driving near `(2258, -2051)` with 247 van health at cutoff. It did not
register a pass or change rewards.
On a repeat with dock and cargo fixtures, Ryder died (841388), triggering
`RY2_22` and `M_FAIL` before the van got close enough for lockup staging. The
debug-key branch at 831934 can run when the location check fails, so the replay instead records
the successful all-wheels check at 831894, which is reached only after the
original-van and location checks succeed. The repeat with the corrected trace
again confirmed both keypad hits and six staged loads, then took the same
Ryder-death branch. The trace recorded neither lockup entry nor staging, and
rewards did not change. A later staged repeat took the successful 831894
predicate while CJ was in the original van and registered `RYDER_2` with the
same rewards. The van was placed in the final box from roughly 44 units west;
driving into the box without that placement remains unverified. A repeat staged
only dock arrival and the six cargo transfers, then drove the original van to
within roughly 40 units south of the box. It took the original van-loss branch
(`RY2_25`, `M_FAIL`) after the van caught fire; the all-wheels gate and rewards
did not change.

For `RYDER3`, aiming straight at the compound marker sent the assisted driver
towards a blocked turn near `(2332, -1355)`. Following the west and north turns
from the original `nodes23.dat` instead reached the 100-unit approach gate at
794373 without placing the car. The script then reached the stopped-car check
and started the guard fight. Ryder died before the guards were cleared, taking
807102–807130 (`RYD3_B`, then `M_FAIL`); there was no `RYDER_3` pass.
A second replay stopped on the west road inside the original stopped-car box
(795555), exited with the enter/exit control, and cleared the four original guards
with Ryder alive. It reached the reinforcement fight at `89@=8`. The remaining
reinforcements were not cleared before cutoff, so the climb and cargo sequence
were not verified. A later replay cleared both guard waves with Ryder alive and
reached the climb trigger at 798257. The browser gave up on `TASK_CLIMB $3 1`
at 798461 because its player task runner did not support scripted climbs.
CJ now runs both scripted jump orders through the existing launch, climb, and
landing controller, including forced pull-up without a jump-button press. A
focused browser case verifies that behavior against a fixed collision fixture
with player controls disabled; it does not verify the authored wall animation.
The mission replay now proceeds past 798461, attaches CJ to the original caboose
at 799514, and uses the actual fire key to charge and release crates. Ryder
caught three of the ten required before the 90-second timer expired. The thread
took the original timeout path (802860, then `RYD3_T` at 804009). A later assisted
replay aimed the camera using the SCM's launch position and velocity (800383–800559)
and used the same fire key to charge and release. Ryder caught all ten; the script
detached CJ, resumed in the original car, and set the authored three-star wanted
level. The run ended in `M_FAIL` during the getaway rather than reaching
`REGISTER_MISSION_PASSED` at 807318. `SWEEP_REQUIRE_RYDER3_CARGO=1` checks the original
ten-catch branch, not the mission pass. A strict repeat took that branch at 802783
with 76.074 seconds left on the timer, then drove the original car under pursuit
to about `(2177, -1726)` on the way to Idlewood. It ended in `M_FAIL` again, with
no reward or `$453` advance. A third ten-catch run traced the exact failure at
789125: CJ was arrested with 100 HP and three wanted stars near `(2168, -1648)`.
Ryder was alive at the last sample, and rewards stayed unchanged. No replay
verified a respray, home arrival, or the authored wall animation.

The `GUNS1` replay initially targeted an upstairs crate from directly underneath it. Restricting
selection to the current floor and using the normal carry button reached the actual
`IS_CHAR_HOLDING_OBJECT` check at 774176. CJ carried two crates through the original exit
and loaded them at the van's check at 774621, taking `35@` from 1 after the tutorial
to 3. Four crates remained, the replay stalled targeting crates upstairs, and `RYDER_1`
did not register.
A longer repeat loaded three more after the tutorial crate (`35@=4`, `47@=3`). The
original script offered the getaway to `(2742, -2008)`; the run was still driving
there at the cutoff. Four crates in the van meet the original `35@ > 3` checks
(including 773566); collecting all seven is not required.
An extended repeat confirmed four crates and reached the `RYD1_34` parking prompt
at the original outer car locate (783724). The van repeatedly stopped northeast of
the smaller parking box centered at `(2741.241, -2011.274, 13.587)` (783790).
It did not reach the lockup sequence or register `RYDER_1`.
The replay now lines up with the lockup from the north and drives into that
parking box instead of aiming directly for the radar point. An assisted direct
launch loaded four crates, drove the van into the original stopped-car check
without repositioning it on the getaway, played the lockup sequence, and
registered `RYDER_1` at 788652. Use `SWEEP=24 SWEEP_NATIVE_STATE=1
SWEEP_REQUIRE_RYDER1_PASS=1 SWEEP_SECONDS=445` to require the thread pass, crate
transfer, respect, story advance, and outdoor cleanup.
The strict repeat also loaded four crates and reached the stop box after
several frontage contacts. It registered `RYDER_1`, awarded +3 respect,
advanced `$453`, and finished outdoors with control restored and wanted
clear. Cash was unchanged; the original block computes a crate value at
788595–788603 but does not add it to CJ's balance on the pass path.

Another 55-second direct-launch batch covered blocks 30–34. None registered a pass.
Just Business (`DRUGS1`) initially stalled in the Glendale at Smoke's driveway before the
in-car gate at 919884. An assisted rerun pulled forward before handing off to road routing,
reached the authored arrival, and entered area 18 at 923827. It reached the on-foot fight
(`SMO4_EK`), not the subsequent chase. A longer run also reached the fight (`SMO4_DA`);
the replay kept firing at the same hostile from near `(1739, -1646, 14)` and did not advance
to the recorded bike chase. A torso-height aim retry reached Smoke at the original exit
and the exterior fight (`SMO4_EF`, 932064), then displayed `M_FAIL` before the recorded
bike chase. During the interior fight the replay also followed enemies below the floor,
so the retry does not establish a clean route through the warehouse. A separate exit-gate
trace ended one step short of each alternate (`$6898=5`, `124@=10`) with Smoke about ten
units east of his exit box. Later repeats reached `$6898=6`, `124@=11`, crossed the
warehouse exit, and reached `$6898=9` in the exterior fight. The exact trace took the
original death/arrest cleanup at 916855: CJ died to weapon 29 with six of seven exterior
guards counted. It did not reach the bike recording at 933639.
A ranged torso-aim retry took the separate Smoke-death branch at 918248 after three guards
were counted. CJ still had 68.65 HP. Holding back kept CJ alive, but did not get both actors
to the bike. Another direct launch reached the same branch at three guards with CJ at
91.75 HP, again before recording 250.
With the exact predicate hook enabled, another repeat observed 929555 with `$6898=6`
and `124@=11`. It again took the Smoke-death branch at 918248 after three exterior
guards; CJ had 29.05 HP, and neither the exterior gate nor recording 250 fired.
The other travel legs stayed active at cutoff:

| Block | Original destination | Sampled travel position |
| --- | --- | --- |
| 31 `MUSIC1` | Verona Beach, vehicle clearance at 973312 | `(785, -1611)`, stopped in a car |
| 32 `MUSIC2` | `(1239.032, -741.106)`, marker at 986052 | `(791, -1632)`, driving |
| 33 `MUSIC3` | `(1118.300, -1140.900)`, marker at 997141 | `(1217, -922)`, boarding the convoy car |

`MUSIC5` ended with `STP4_07`: the first-visit branch at 1039339 moves the contact and
advances `$455` to 4 but does not register `STRAP_4`. A separate browser test seeded `$455=3`
and visited the original `STRAP` contact. It verified the first launch, marker relocation,
unchanged pass count and respect, rejection at 19:00, and a new `MUSIC5` thread at 20:00.
That verifies the contact handoff and evening gate, not the second visit's combat or pass.

A 55-second native-state direct-launch batch also covered blocks 35–39. `CPRACE` began the
race at about `(1515, -1875)` but did not reach `CESAR_1` (1091144). An on-foot direct launch
of `CESAR1` failed its `STORE_CAR_CHAR_IS_IN` at 1096171: it bypassed MAIN's explicit lowrider
gate. A separate test used the original `CESAR` contact: MAIN displayed `CES_CK1` on foot and
in an ordinary SUV, then saved the Blade in `$2197` and launched `CESAR1`. The original
lead-car recording finished and the script returned control to CJ in the Blade. Staging only
the two vehicles at their authored arrival points then let `CESAR1` set `$2336=1` and MAIN
start `CPRACE` and set `$2336=2`. The pass count stayed unchanged: this verifies the staged
handoff, not the full drive or race. `DRUGS4` reached the drive toward `(2256.239, -1146.909)`,
`LA1FIN2` the drive toward `(1631.791, -1867.288)`, and `BCRASH1` the initial countryside
objective from the direct launch's Grove Street start. None registered a pass.

The next 55-second direct-launch batch covered Catalina's blocks 40–45. `CATALIN` began
its opening dialogue and remained active; `CATCUT` ended without a pass, as its source has
no pass instruction. `CAT1` reached the boat pursuit, `CAT3` reached vehicle boarding,
and `CAT4` reached the explosive-charge checks. A repeat of `CAT2` traced `M_FAIL` to
1245301, following `HAS_DEATHARREST_BEEN_EXECUTED` at 1245292. CJ died at the bank
with three wanted stars and Catalina still at 100 health; her death branch did not fire.
None reached the original `CAT_1`
through `CAT_4` pass instructions (1245026, 1275693, 1296974, 1316983), and these direct
launches do not verify the countryside story contacts or their order.

The next direct-launch batch covered blocks 46–50. `TRUTH2` used the flamethrower
on the original crop rows but did not reach `TRUTH_2`. `BCESAR4` played its initial
cutscene (`$492=0`), which goes to cleanup rather than either of its pass commands.
The default `TRUTH1` launch started at the scripted Angel Pine coordinates with the
city unlock missing and ended at four stars. The original Los Santos finale sets
stat 181 to 1 at 1188215. With that prerequisite supplied, `TRUTH1` stayed at zero
stars, boarded a car, and drove toward the farm gate at 1319793; the assisted route
went into water before the gate. The garage replays with stat 181 also supplied
still stopped short: `GARAG1` boarded the van and stopped around `(-2000, 309)`,
and `DECON` repeatedly attempted to shoot the initial objective without advancing.
These are partial direct launches, not verified mission passes or contact handoffs.

For Wrong Side of the Tracks, `SWEEP_VERIFY_SMOKE3=1` enables the native-state replay
and requires a mission pass. The replay driver first pulls the
Glendale forward out of Smoke's driveway before handing off to the road
planner. In the baseline, the road task reversed toward the house and got
stuck. Once both actors are on the original Sanchez, the driver uses
keyboard input along the south side of the tracks and through the first
bend. It yields to crossing traffic and follows the shoulder around the
parked-car wreck and along the hillside and the later rail crossings. The replay
assists the initial drive and boarding and skips cutscenes.

The report's `smoke3Trace` records the parked car's collision availability,
bike handoffs and the contacts that eject the riders. The strict replay checks
that the script registers `SMOKE_3`, adds one mission pass and five respect points,
restores player control, and clears both mission-running flags.

For the SWEET4 failure trace, add `SWEEP=17 SWEEP_TRACE_SWEET4=1` to a
native-state sweep. `artifacts/port/sweet4-trace.json` records the first true
crew/car death check, the player state when the mission thread ends, and
Greenwood health losses, including the type and source of any nearby blast.
Pursuit samples record wall time separately from game time, the bot's last
requested order, the live mission and applied pedals. `roadControl` reports
the signal clock, light and bridge stops, and the traffic speed limit when
road-follow steering controls the pedals. The limit includes the scripted
driver's style-specific vehicle, pedestrian, and road-barrier scans.
`pursuitTail` keeps the last 64
pursuit samples even if the car never reaches Idlewood. `pursuitFirstApproach`
retains the first 32 near-bay samples even if a long stall fills the rolling
`pursuitApproach` trace.
It also records mission rewards, respray and wanted stats, and player
control before and after the replay. If the native-state replay reports a
SWEET4 pass, it checks those results against
the original mission's rewards and cleanup.
Add `SWEEP_SWEET4_STANDOFF=1` to try a more cautious Glen Park driving route:
the bot stays back and lets the passengers shoot instead of driving up to a
Ballas blip. If no firing position is found, the bot checks intermediate
bearings for narrow gaps. In the lower park it takes short direct legs
toward the southern road, rebuilding them if a ram pushes the car away.
From the recorded displacement north of that corridor, it checks for
solid ground and fixed obstacles before picking a short leg back into it.
It pulls away along the eastbound lane before rejoining the road route.
It treats the flashing spray-can icon and nearby approach marker as one
destination. At Idlewood it brakes for a fast approach before issuing the
short tasks that line up the car for the bay. On the
return marker it backs
through the reopened door before driving toward Grove Street. These are
replay routes, not production AI changes. Tracing logs the selected firing positions, cached
rider sight, initial pursuit route and final bay approach in
`artifacts/port/sweet4-standoff-trace.json`.

The archived `artifacts/port/sweet4-drive-blocker-trace.json` is a full
assisted pass, not a staged respray. Check `results[0].passed` for `SWEET_4`
and compare `sweet4Before` with `sweet4After` for its rewards and cleanup;
a successful Playwright exit alone does not establish a mission pass.

For a strict full SWEET4 replay:

```sh
SWEEP_VERIFY_SWEET4=1 npx playwright test tests/browser/mission-sweep.spec.ts --project=parallel --workers=1 --retries=0
```

This selects mission 17 with native state, tracing, and the assisted standoff route. It fails unless the game
records `SWEET_4`, $500, +6 respect, two stars evaded, one respray, one mission pass, and normal player control
after cleanup. The pursuit driver skirts vehicles but stops for lights and bridges. One strict run
cleared all 16 enemies, then ended in a seated arrest before Idlewood.
The next repeat cleared the waves and reached Idlewood, but model-596
police cars pinned the Greenwood during the east-facing bay approach. A
subsequent hit on `laesprayshop` left it stationary just north of the
opening at about `(2074.5, -1827.0)`. The officer opened the right door and
arrested CJ while seated, before the original wanted-clear check or any
respray reward. This is a late pursuit failure, not a failed garage
transaction.
In a 640-second strict repeat, wave 17 armed the original free respray
at 584891 and set two stars at 584924. The same Greenwood entered the
bay and exited with one respray, two stars evaded, and wanted clear;
the script advanced through the wanted-clear and return stages. CJ
reached Grove Street and lost control for the scripted outro (the
same-car return checks at 586944–587013 precede that at 587020).
The run ran out of time during the outro: no `SWEET_4`, cash, respect,
or mission-pass increment was recorded. This verifies the pursuit and
respray without staging, not a strict mission pass.
A 780-second repeat failed earlier, not in the outro. A model-561 car
explosion during wave 5 reduced the Greenwood from about 1447 HP to
483. Gunfire later brought it below the fire threshold, and it exploded
on wave 13 near `(2014, -1253)`. The original check at 576735 led to
`SWE4_04` and `M_FAIL`; no respray or pass was recorded.
A 720-second strict repeat cleared the waves, entered the Idlewood bay
with two stars, and drove the original Greenwood back to Grove Street.
This time the outro finished and registered `SWEET_4` at 592400.
The report confirmed $500, +6 respect, one respray, two stars evaded,
zero wanted stars, normal control, and the free-respray flag cleared.
This was an assisted direct launch with no staged travel or defeats.

For the stricter INTRO2 replay:

```sh
SWEEP_VERIFY_INTRO2=1 npx playwright test tests/browser/mission-sweep.spec.ts --project=parallel --retries=0
```

The replay launches INTRO2 directly with the $350 that INTRO normally awards. Set
`SWEEP_CASH=0` to exercise BARBER's first-haircut allowance: the streamed script gives
CJ $52 if he has less than $50 during INTRO2 and has not yet bought the haircut
(BARBER offsets 2846–2896).
The objective bot leaves each shop after one purchase and runs without the
sweep's locate fallback or in-mission health and wanted overrides. The replay
checks both purchases against spending stats and cash, the `INTRO_2` pass
registration, the respect reward, and the return of player control outdoors.
Output goes to `artifacts/port/intro2-replay.json`.
The bot still uses assisted player movement and skips cutscenes; this is not a
keyboard-only playthrough or a check of hairstyle rendering.
Add `SWEEP_SAVE_INTRO2=1` to confirm a checkpoint at the Johnson house disc after
Ryder's mission, reload and use the original house exit. The replay checks the
saved balance and mission rewards, restored map icons and gang strength, and
that Sweet's marker launches Tagging Up Turf from `MAIN.SCM` offset 62245.
`SWEEP_VERIFY_EARLY_SWEET_CHAIN=1 SWEEP_SAVE_SWEET1=1` seeds the completed Big Smoke
checkpoint state, plays Ryder and Tagging Up Turf through the original Sweet contact,
then saves and reloads at the Johnson house. It verifies restored painted tags,
the upstairs spray can, and launch of Cleaning the Hood at offset 62297.
Add `SWEEP_INTRO2_LEAVE_BARBER=1` to back out without a purchase and stop after the
original repeat prompt instead of requiring a mission pass.
Use `SWEEP_INTRO2_THREAT_BARBER=1` instead to check the original failure inside the
shop before any purchase.

For the staged SWEET4 pursuit-to-finale checkpoint:

```sh
npx playwright test tests/browser/sweet4-respray.spec.ts --project=parallel --workers=1 --retries=0
```

The test lets the mission create and board its crew, then skips the Glen Park waves by resuming at the
original pursuit setup and retiring the skipped objective marker. It places the occupied Greenwood
outside the shop with random traffic and police spawns disabled, then follows the live Pay 'n' Spray
marker into the bay. The script sets two stars, which hold in the city without a police witness and clear
at the garage. The approach deadline is measured in game time so the car can wait through a real signal
cycle. The test assists the final return placement and checks the original respray, mission rewards, and
cleanup. It is not a full replay.

## Stage 3: report (`scripts/port/pipeline.mjs report`)

`STATUS.md` joins the two: per mission the census counts and the sweep's result, then the next commands to port.

## Can the whole game be ported in one go?

Not by a mechanical translation, and it is worth being plain about why:

- **There is no complete source to translate.** gta-reversed, the reference this project ports from, is a
  reverse-engineering in progress: many engine routines and 715 script commands are still `plugin::Call` into the
  retail executable or registered as unimplemented. Those behaviours exist only as x86 machine code, and an
  automatic x86-to-TypeScript translation of a whole game engine (with its D3D9 renderer, streaming and audio
  hardware paths) is not something any tool does reliably.
- **Some data is not in the published depot.** Cutscenes (`anim/cuts.img`), music and cutscene streams
  (`AUDIO/STREAMS`) are absent, and the hosts the content scripts use are not reachable from every environment. No
  code port brings those back. Mission dialogue (`AUDIO/SFX/SCRIPT`) is taken from the iOS port's bundle instead
  (`SCRIPT.osw`, packaged by `scripts/content/package-script-speech.mjs`), which also holds the cutscene archive and
  the stream packs.
- **Compiling the reference to WebAssembly** does not work either: gta-reversed is a DLL that hooks into the retail
  executable and cannot run without it.

What does scale is this pipeline: the census shows every gap at once, the reference column says which ones have a
reversed function to translate, and the sweep shows which ones actually stop a mission. Each queue item is small,
self-contained and testable, which makes it suitable for fanning out to parallel agents (one command family per
agent, each with its spec), then re-running the census and sweep to confirm.
