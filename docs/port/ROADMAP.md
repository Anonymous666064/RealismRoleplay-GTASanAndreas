# Bringing in the rest of the missions

Pool balls consume the original table coordinates, retain staged shots, collide, rebound
and enter pockets. The normal bar flow now accepts a mouse-driven shot and the opponent
responds, live pockets are scored, and the player can acknowledge the result, place
the cue ball after a foul and aim again. A complete single-player match now reaches
its result, rematch wager and refunded quit ([coverage](../research/POOL_MATCH.md)).
Multiplayer remains skipped. See [pool evidence](../research/POOL_BALLS.md) and
[input/shot coverage](../research/SCRIPT_MOUSE_MOVEMENT.md).

Where the port stands, and a plan for making every story mission playable from start to Mission Passed. The
numbers come from the census (`npm run port -- census`, [CENSUS.md](CENSUS.md)) and the sweep
([STATUS.md](STATUS.md)).

## Where it stands

- The script runs live: MAIN.SCM, its missions and streamed scripts use 1,570 distinct commands. The static census
  classifies 1,343 as faithful to their cited source (2026-10-22); this is a source classification, not proof of playability.
- 7 commands are skipped: their engine side is not ported (some attractor tasks and other mission-specific features), so the command does nothing and the mission goes on (step 1). No original command is classified as stopping its thread. Named map-attractor handoffs now approach a
  published effect and start its registered brain; procedural interior population remains partial.
  Object-brain map identities now survive streamed placement reordering, with source-key
  lookup for hide/take operations ([contract](../research/OBJECT_BRAIN_STREAMING.md)).
- 40 commands have authored or partial coverage and 1 does nothing yet. They let a mission go on, but it may play differently.
- The headless sweep teleports CJ to whatever point the mission waits for. Until now it also moved the homies and
  their bikes and cars, which hid missions a player could not finish because an NPC never drove or rode to the
  point. `SWEEP_PLAYER_ONLY=1` now moves CJ alone, so those missions show up as waiting.

Script text now uses the packaged PC atlases and captured ASCII layout rules, and script sprites draw their native
artwork. All 21 referenced main/streamed dictionaries are published. OTB has a complete keyboard-driven bet/race/exit
regression with checked payout and statistics ([source and limits](../research/SCRIPT_SPRITES.md)); that minigame
flow does not establish full casino coverage or campaign completion.

## The plan, in order of payoff

1. **Stop no mission outright (one change, all missions; done).** Replace "the thread gives up" with "the command is
   skipped and logged". An action command with no output becomes a no-op. A condition gets a fixed answer chosen per
   command (for example, `DOES_SEARCHLIGHT_EXIST` answers false). A command that returns a handle or value writes
   `-1` or `0` into its output variables. The output parameters come from the Sanny Builder library, which the census
   already downloads; `node scripts/port/signatures.mjs` turns it into `src/engine/scmCommandSignatures.ts`. The
   census now reports these commands as `skipped` instead of `stops`, and the sweep lists what each mission skipped.
   Missions run on to their end with the skipped features missing, instead of stopping at the first one. This is the
   one step that brings in every mission at once; the steps below fill in what is skipped.
2. **Make the sweep play like a player.** With `SWEEP_PLAYER_ONLY=1`, a mission that waits on an NPC's car, bike or
   foot task shows up as stuck at that task. The next step is to drive CJ's own vehicle with the port's car AI
   (`ScriptCarMissions.gotoCoords` on the player's car) instead of teleporting him. Chases and escorts then get
   exercised the way a player's would, and the sweep's "reached" column becomes a real playability score.
3. **Port the command families in waves, by how many missions each unblocks.** The census groups them. Each
   family is small, self-contained and testable, so it suits parallel agents, one family and its spec per agent:
   - searchlights (CREATE_SEARCHLIGHT, ATTACH_…, POINT_…, MOVE_…, DELETE_…; 7 commands, DRUGS4, WUZI2 and more)
   - helicopter and plane autopilots (HELI_GOTO_COORDS, PLANE_GOTO_COORDS, HELI_FOLLOW_ENTITY, SET_PLANE_THROTTLE,
     PLANE_STARTS_IN_AIR, SET_PLANE_UNDERCARRIAGE_UP; 12+ missions)
   - vehicle attachment (ATTACH_CAR_TO_CAR, DETACH_CAR, IS_TRAILER_ATTACHED_TO_CAB, MARK_CAR_AS_CONVOY_CAR)
   - cranes and ropes (ENABLE_CRANE_CONTROLS, GRAB_/RELEASE_ENTITY_ON_ROPE, SET_ROPE_HEIGHT)
   - races and records (REGISTER_FASTEST_TIME, SET_BOAT_CRUISE_SPEED, CPRACE's checkpoint commands)
   - camera attachments (ATTACH_CAMERA_TO_VEHICLE…, which gta-reversed has reversed)

   These families now have engine implementations, including searchlights, aircraft navigation and pursuit,
   vehicle attachments, crane ropes and helicopter winches. MANSIO2's dogfight steering was added on October 21
   ([source and limits](../research/AIRCRAFT_DOGFIGHT.md)); AI plane guns and missiles are now integrated ([source and limits](../research/AIRCRAFT_WEAPONS.md));
   helicopter attack guns and unguided rockets now have native captures and a
   controlled live flight check ([scope](../research/HELICOPTER_AI_WEAPONS.md)).
   Interdiction's original passenger warp now seats CJ in its recorded Cargobob,
   preserves AI/playback and follows the aircraft without assigning pilot controls.
   Seat queries, cleanup and the aircraft passenger camera have controlled live
   coverage ([scope](../research/AIRCRAFT_PASSENGERS.md)).
   Complete aircraft combat missions and police-specific helicopter weapons still need work.
   Remote-control acquisition, separate input/camera/streaming focus, delayed hand-back and detonation switches
   are now integrated ([source and checks](../research/REMOTE_CONTROL.md)). ZERO2 has no skipped commands in the
   census; its opening, native roof placement and RC input handoff pass a focused browser check.
   A controlled RC-gun regression now kills all five original couriers and reaches the original $5,000 reward
   and delayed cleanup; uninterrupted flight and complete NPC combat parity remain unverified
   ([coverage](../research/ZERO2_VALIDATION.md)). Bike/boat collision follows remote focus
   ([scope](../research/REMOTE_VEHICLE_FOCUS.md)). SET_HELI_STABILISER reaches the native flight controller
   ([evidence](../research/HELICOPTER_STABILISER.md)).
   Population loading and retirement now share the remote world centre. A live
   return check retains released vehicles and ordinary traffic/peds near the RC
   focus, then retires the vehicles after hand-back
   ([evidence](../research/REMOTE_POPULATION_FOCUS.md)).

   Air Raid's original defence now reaches `ZERO_1`, its $3,000 reward and cleanup
   with controlled minigun aim and its full native timer. Player shooting and
   reciprocal partner conversations cover the two exposed result-sequence gaps
   ([coverage and limits](../research/ZERO1_VALIDATION.md)).

   ZERO4 now has a current-pose COL query ([contract](../research/OBJECT_WORLD_INTERSECTION.md)) and oil-puddle
   removal in the permanent-shadow pool ([native checks](../research/REMOVE_OIL_PUDDLES.md)). It has no static
   skipped commands. Its doorless arena now loads with native floor collision, and the original magnet
   picks up, carries and drops its barrel through real physics
   ([evidence](../research/ZERO4_VALIDATION.md)). Controlled original plank placement
   sets both bridge flags, and the original bomb explosion reduces a tank to zero
   health. The extended controlled fixture now reaches the original Bandit goal,
   ZERO_4, $7,000 and a grounded, visible return outside Zero's shop. Manual/
   uninterrupted flight and complete enemy-AI parity remain unverified.
   APPLY_FORCE_TO_CAR now reaches every vehicle family with captured native
   effective-mass/COM math ([scope](../research/SCRIPT_VEHICLE_FORCE.md)).

   Train station skipping applies directional selection, city locks and clock advancement; track initialization
   also uses native station marks and quantized distances ([evidence](../research/TRAIN_STATION_SKIP.md)). ZERO5's
   forced model reaches civilian traffic and resets with mission cleanup ([evidence](../research/FORCED_RANDOM_CAR_MODEL.md)).

   Movable loader parts have native angle and COL transforms on four car models, with partial family coverage kept
   in the authored queue ([scope](../research/MOVABLE_VEHICLE_PARTS.md)). The cement mixer and fire ladder have their
   component drawing; scripts can also create Andromada and control its cargo ramp. DECON's quaternion setter handles its
   non-unit input with explicit physical integration limits ([details](../research/VEHICLE_QUATERNION.md)).
   FINALEC's raw door-angle query now reads the fire ladder's swinging state and its native pitch/sway drawing
   ([evidence](../research/DOOR_ANGLE_AND_LADDER.md)). Use the refreshed queue for the remaining interior attractor
   tasks and vehicle-specific features. The list above records the original wave plan rather than commands still skipped.

   SYND4's skylight entrance and club cutscene pass a focused check using the real ENEX transition
   ([evidence](../research/SYND4_VALIDATION.md)); its full chase remains unverified. STUNT's script shadow is
   drawn with partial shared-slot integration ([scope](../research/SCRIPT_SHADOWS.md)), and WUZI5's scripted
   large-smoke particles reach the existing native FX system ([evidence](../research/SCRIPT_SMOKE_PARTICLE.md)).
   MAF4 and DES10 now give CJ a scripted jetpack with task status and native script-interruption rules; NPC
   coverage remains unported and the command stays authored ([scope](../research/SCRIPT_JETPACK.md)).
   RIOT2's gunshot override now changes mission-ped hearing and restores each ped's ordinary sense range;
   ambient hearing retains its native radius ([evidence](../research/RIOT2_GUNSHOT_RANGE.md)).
   BURGJB can query liftable objects in the live script table, with native distance and buffer rules; full
   world-sector coverage remains partial ([scope](../research/CLOSEST_STEALABLE_OBJECT.md)).
   TWAR7's group-sequence setter now preserves the native resolved-slot contract; the native group routine does
   not issue the recorded sequence from that field ([trace](../research/GROUP_SEQUENCE.md)).
   QUARRY's scorched-object flag selects fixed ambient lighting for both live objects and adopted map placements,
   with independent materials and fade restoration ([evidence](../research/OBJECT_SCORCHED.md)).
   CASINO6's scripted resurrection now restores CJ in place and advances twelve hours through the shared
   restoration path; population/reference integration remains partial ([scope](../research/RESURRECTION_RESET.md)).
   HEIST2's ATM task now records into its repeating guard sequence and plays the default clip once, with shared
   animation-runner limits retained ([evidence](../research/SCRIPT_USE_ATM.md)).
   CASINO6's scripted-attractor query now follows arrival and task ownership in the existing authored use path;
   general registration and ambient-user coverage remain partial ([scope](../research/SCRIPT_ATTRACTOR_QUERY.md)).
   POOL2's object draw-last flag now selects the later sorted render pass with native alpha/depth policy,
   retaining fade and scorched state; shared-list coverage remains partial ([scope](../research/OBJECT_DRAW_LAST.md)).
   Vehicle deaths now carry scorched lighting through player, script-occupant and street-corpse rendering and clear
   it on revival; event/death-task integration remains partial ([scope](../research/PED_SCORCHED.md)).
   SYN6's vehicle targeting flag now gates occupant selection through the touch picker, independently of bullets
   and heat-seeking missiles; full native target scanning remains partial ([scope](../research/VEHICLE_PED_TARGETING.md)).
   Scripted weapon immunity and last-attacker storage now reach bikes, boats and aircraft as well as cars;
   native captures and live shots cover those gates ([evidence](../research/VEHICLE_DAMAGE_GATES.md)).
   Scripted NPC attacks now resolve those non-car bodies, test sight against the actual target and dispatch
   ordinary NPC bullet damage with its creator; complete task behavior remains partial
   ([coverage](../research/SCRIPT_VEHICLE_ATTACK_TARGETS.md)).
   Whole-pool damage toggles, player-safety restoration and nearby vehicle fire cleanup now reach every
   supported vehicle class ([coverage](../research/GLOBAL_VEHICLE_DAMAGE.md)).
   Delayed motorbike, boat and aircraft destruction now respects immunity and clears recovered health on
   accepted destruction; aircraft death queries retain native wrecked status independently of health
   ([captured behavior](../research/VEHICLE_DESTRUCTION_GATES.md)).
   SYN6's original combat, crash stage, mission-passed registration, $18,000 reward and cleanup pass a
   controlled checkpoint browser regression; its uninterrupted drive and chase remain unverified
   ([coverage](../research/SYN6_VALIDATION.md)). Scripted dives now use the installed root-motion
   curve for CJ and NPCs, with the player's initial turn and post-pause turn ([scope](../research/SCRIPT_DIVE_MOTION.md)).
   CASINO1's attachment dive now turns an NPC aboard, detaches at its offset and runs its ten-second dive/recovery
   task. Player and object-attachment cases remain unsupported ([scope](../research/ATTACHED_DIVE.md)).
   Its die-and-detach path also keeps the corpse allocated and dead through the browser's body rebuild, including
   explosion scorch state; full native corpse/animation state remains partial ([scope](../research/SCRIPT_PED_DEATH_REBUILD.md)).

   Corpse hits follow the death clip's actual completion even when medical treatment refreshes removal time;
   full native death-task state remains partial ([scope](../research/CORPSE_HIT_CLOCK.md)).
   DECON's excavation swaps now replace the selected IPL building's model and COL, support restoration and retain
   text-IPL changes through streaming; native resource and save/undo behavior remain partial ([scope](../research/BUILDING_MODEL_SWAPS.md)).

   OTB and POOL2 now measure script text with native font metrics, current text style, resolved control names and
   inserted numbers ([scope](../research/SCRIPT_TEXT_WIDTH.md)). Script text also draws the published PC atlas masks
   with those same advances; exact native UVs, complete formatting and icon/language paths remain partial
   ([assets, pixel checks and limits](../research/PC_SCRIPT_FONTS.md)).

   Attached CJ can now fire while his collider is disabled. Ordinary player instant hits apply the native carrier
   exclusion and wheel filtering; full NPC/path coverage remains partial ([scope](../research/ATTACHED_PLAYER_GUNFIRE.md)).

   Frozen cars, bikes, boats and aircraft now hold motion with collision retained and restore their prior body mode
   on release. Both freeze adapters are classified partial until their complete native flags are covered ([scope](../research/FROZEN_VEHICLES.md)).

   MANSIO2's dead-body sight checks now query cached nearest-ped scans with death-animation phases, direction,
   range and world obstruction. Full native task states and occupant coverage remain partial ([scope](../research/DEAD_BODY_SIGHT.md)).

   DESERT9/CASINO2 NPCs can now approach an object's COL box, turn, lift and carry through later sequence tasks.
   Player/occupant forms and complete native physical/task ownership remain partial ([scope](../research/COMPLEX_OBJECT_PICKUP.md)).

   SYN5's paired NPC greeting now coordinates approach, handshake clips and the speaker/listener chat postlude.
   Complete native partner tasks, alignment and hand signals remain partial ([scope](../research/PARTNER_GREET.md)).

   After each wave, run `npm run port -- all story` so the census and sweep confirm what moved.
4. **Unblock by data, not code.** Cutscenes (`anim/cuts.img`) and the music and beat tracks (`AUDIO/STREAMS`) are
   not in the published depot. Mission dialogue and the beat tracks now come from the iOS port's bundle
   (github.com/Google61/gta3sa.app: `SCRIPT.osw`, `BEATS.osw`), which also has `cutscene.img`, `CUTSCENE.osw` and
   the radio stations' packs. The workshops (`models.html`,
   `assets.html`) already read a local copy of the game in the browser. The same folder picker could hand the game
   these archives from the player's own install for the session, without anything being uploaded or published. That
   brings cutscenes and voiced dialogue back for players who own the game, and leaves the published site as it is.
5. **Keep a per-mission play-test.** For each mission, record a scripted play-through as a browser spec: a list of
   player actions (go to, enter car, drive to, shoot at) that `SWEEP_PLAYER_ONLY` has shown to be enough. The spec
   runs that list and asserts Mission Passed. Once a mission passes, its spec keeps it passing.

## What will not come from a translation

gta-reversed is a DLL that hooks the retail executable, and 715 script commands and many engine routines are still
calls into that executable. There is no complete source to translate mechanically. Steps 1 to 3 are how the missing
pieces get filled in: step 1 stops them from blocking, and step 3 replaces them one family at a time.

## Tools for playing and checking like a player

Three tools came out of taking INTRO1 from "passes with teleports" to playable.

- **The objective bot** (`SWEEP_BOT=1`, `npm run port -- sweep 11 --bot`, `tests/browser/missionBot.ts`). SA tells the
  player what to do through the radar. A friendly car blip means get in, a friendly char blip means follow, a
  hostile char blip means kill, and a coordinate blip means go there. The bot reads the script's own blip table each
  tick and does that at a player's pace, moving nobody but CJ. A mission it cannot finish is one a player cannot
  finish either. `SWEEP_WATCH=65,66,67` logs the mission's characters (where they are, what they ride, their drive
  mission, route, recovery and pedals) to show which NPC is not doing its part.
  - First result: with the homies left to ride for themselves, INTRO1 stalled at 32%. The old sweep's "passed" had
    come from teleporting them. The bot runs then found three real faults: a disposed police car read through a
    freed physics body (which froze the whole game; see `rapierTombstones.ts`), homies' BMXs wedging at kerbs and
    against each other through every recovery mode, and bikes beyond the streamed world freezing.
- **The engine census** (`npm run port -- engine`, [ENGINE_CENSUS.md](ENGINE_CENSUS.md)). It is the script census
  for engine code: every function gta-reversed hooks, class by class, how many are reversed there, and which ones
  this port cites by address or `Class::Function`. It is the ranked list for making basic play faithful. The
  gameplay classes (CPed, CTask*, CAutomobile, CPhysical, CWeapon, CCamera, CPad) come first.
- **The gameplay fuzzer** (`FUZZ=1`, `tests/browser/gameplay-fuzz.spec.ts`). It plays random but plausible
  episodes at places across Los Santos: walking, sprint-jumps, crouching, shooting, punching, spawning and driving,
  jacking, falls, grenades and a wanted level. Every second it checks the game's invariants
  (`gameInvariants.ts`): finite positions, nothing under the world, no physics blow-ups, CJ not stuck under a push,
  ped views on their bodies. It also records page errors, subsystem faults and stale physics bodies. Each finding
  comes with its actions and a screenshot, ready to become a spec. This is how edge cases get found without waiting
  for a bug report.

The loop for each mission: run the bot, and when it stalls, read the watch line. Fix the engine fault it points at,
never the bot, then add a spec for the fault and run the bot again.

### INTRO1, played through

INTRO1 now **passes** under the bot (`M_PASSR`, twenty-five minutes headless) with no teleports of anyone but by the
script itself. The bot drives CJ with the game's own `TASK_CAR_DRIVE_TO_COORD`, the task INTRO1 gives the homies,
and backs up with `TASK_CAR_TEMP_ACTION` when wedged. Every stall on the way was an engine fault, fixed where it
lived:

| What the bot saw | The fault | Fix |
|---|---|---|
| A homie dead at the cemetery, health 2000 to 0 at once | A car strike set health to 0 past the kill intensity; `CTaskSimpleKillPedWithCar` deals 1000 | `carStrikesPed` applies the damage; a ped with more gets up |
| CJ never moved on his BMX | The player's scripted drive tasks only looked for a car | `startCarTask` takes the bike he rides |
| Homies' bikes stuck for good, full throttle | A knock left the body rolled; bikes rode on their side | A ridden bike's roll is taken out (`uprightRollRate`) |
| Every bike stopped east of Market Station | A 0.15-0.2 sliver where two collision meshes meet; ball wheels cannot climb what suspension lines ride over | `WorldBike.stepUp` lifts a ridden bike onto a step up to 0.35 |
| Ryder's bike under the world | The collision check under a bike looked 500 units down and found a structure below an unstreamed road | Forty units, every tenth of a second while moving |
| A homie's bike set down into the void | The unstick put cars on lane points outside the streamed window | Only onto loaded collision, looked for from just over the road |
| CJ fell through the hills after a teleport | `SET_CHAR_COORDINATES` to the ground found no collision yet (FindGroundZForCoord's 20) | The ground is found again when the window arrives |
| (fuzzer) The script's teleport gave up with CJ on a bike | Only cars and on foot were handled | Bikes, boats and aircraft move with him |
| (script) `EXPLODE_CAR_IN_CUTSCENE` | Ran the full `BlowUpCar` blast | `BlowUpCarCutSceneNoExtras`: a molotov's fire, no blast |

Three things made these findable: the sweep's watch line (position, vehicle, drive mission, route, recovery,
pedals and tilt of each mission character), the **HURT** trace (a watched ped's health field records the call
stack of every drop, so a death names the code that dealt it), and `SWEEP_SHOTS=1` screenshots. The status table
now has an **Outcome** column read from the mission's own M_PASS/M_FAIL message.

### SWEET1, played through

SWEET1 now **passes** under the bot (`M_PASSS`, twenty minutes headless): Sweet sprays the first wall, CJ sprays his
four, the drive to the Ballas' walls and the drive home. The bot sprays tags (a dev hook lists tags near a point),
drives `STOP_FOR_CARS`, goes round a car left in its lane, and gets out at a place it has sat at for four seconds.

| What the bot saw | The fault | Fix |
|---|---|---|
| Sweet's Greenwood wedged in the side yard at the start | `CREATE_CAR` did not clear its space; the switched-off generator's Greenwood stood where the mission's was made | `CreateCarForScript`'s `ClearSpaceForMissionEntity`; a generator car still loading onto the spot is dropped |
| Sweet stood at the wall for good | The body built when he got out of the car had no weapon, so `TASK_SHOOT_AT_COORD` ended at once | The ped pool keeps `GIVE_WEAPON_TO_CHAR`'s weapon through getting in and out |
| The Greenwood pinned against walls by police cars, no stars | Ambient patrols were never joined to the roads (their paths load only for a dispatch) and drove at the player | `JoinCarWithRoadSystem` for a unit with no link; patrols stop for cars ahead; a car on switched-off road may go on over it |
| The Greenwood ploughed into stopped traffic and burned | Script cars took their cruise speed as the traffic speed in every driving style | `FindMaximumSpeedForThisCarInTraffic` under the stop-for-cars styles |
| The Greenwood reversed away from a red light | The stuck recovery counted a car held on its brake as stuck | Only a car asking for gas can be stuck |

### INTRO2: passes under the bot

Earlier sweeps fixed two blockers on the way to the barber: a mesh-only vehicle collision against the road, and
a duplicate Picador from Ryder's generator. Publishing `gta_int.img` made the shop interiors reachable.

The 2026-12-03 replay started with the $350 INTRO normally awards. CJ spent $50 at the barber and $2 at the pizza
shop, then returned to Grove Street with $298. The script registered `INTRO_2`, awarded three points of mission
respect, and ended with control back outdoors. The replay used assisted movement and skipped cutscenes, but
did not replenish health or clear wanted level during the mission. `BUILD_PLAYER_MODEL` now updates CJ's body
blend and motion group; alternate hair and outfit assets are still missing, so buying a haircut does not yet
verify that it appears on CJ.

### SWEET4: verified pursuit-to-finale checkpoint

The 2026-12-03 ordinary objective-bot sweep reached the Pay 'n' Spray objective,
but the Greenwood was destroyed during the pursuit. A second run without
health or wanted overrides lost the car earlier during the Glen Park waves.
Both ended on `SWE4_04` / `M_FAIL` without a skipped command or page error.
This reproduces the bot failure, not a confirmed mission-script defect.

A [separate browser checkpoint](../../tests/browser/pay-n-spray.spec.ts) stages
the damaged Greenwood in the Idlewood Pay 'n' Spray with SWEET4's two stars
and free resprays. The garage previously zeroed
the wanted level directly. The PC
[`CGarage::Update` respray branch](https://github.com/pedrokilo/ReSA/blob/d9b2031e99aaaa4ba991c63fdaa2c3c2117bb2e7/source/game_sa/Garage.cpp#L999-L1010)
puts CJ on parole when the door starts reopening: the stars are counted as
evaded, but the prior level is retained for `ALTER_WANTED_LEVEL_NO_DROP`.
The checkpoint covers the free repair, control returning, and the pending
stars. It does not replay the pursuit or pass SWEET4.

The [staged mission checkpoint](../../tests/browser/sweet4-respray.spec.ts) lets the original SWEET4 thread
create the Greenwood and board its three passengers. It assists CJ's entry, skips the opening cutscene, resumes
the thread at the original pursuit setup (SCM file offset 584891), and retires the skipped Glen Park marker.
It places the occupied car outside the shop, then the bot follows the actual Pay 'n' Spray marker into the bay
in accurate driving mode and stays aboard until the door closes. The final return-marker placement is assisted.
It does not change health or wanted level. The script sets two stars and
free resprays, recognizes the live garage's respray and parole, and switches to the return objective. Its outro
then registers `SWEET_4`, pays $500 and six mission respect, and restores player control.

The Glen Park sequences also now honor `TASK_STAY_IN_SAME_PLACE` as an instant flag setter instead of blocking
the following `TASK_DESTROY_CAR` forever. The task regression verifies its stationary pause and target-range
gate. A fresh objective-bot sweep after the fix still reached `SWE4_04` / `M_FAIL` during the waves
(`$6637=5`, `77@=12` at the last progress sample), with no skipped commands or page errors. The last sample
showed all three companions aboard and the Greenwood at 285 health; the failing check itself was not captured.
The staged pass does not verify the waves or the drives between checkpoints.

A subsequent traced sweep confirmed a different Glen Park failure at four
defeated Ballas: the Greenwood lost 190 health to gunfire, about 27 to
collisions, and 1,045 to one nearby blast. It burned out from 188 health.
The next script pass found all three riders dead and took the companion-death
branch at file offset 576735, before the separate car-death check.

The port now follows the PC
[`CAutomobile::BlowUpCar`](https://github.com/pedrokilo/ReSA/blob/d9b2031e99aaaa4ba991c63fdaa2c3c2117bb2e7/source/game_sa/Entity/Vehicle/Automobile.cpp#L2796-L2830)
blast placement, including the forward axis and independently sampled height
offset. SWEET4's wave triggers also ask `IS_CHAR_SHOOTING` about Sweet; seated
script peds now report actual drive-by shots through that condition. These
fixes do not change blast falloff or make the Greenwood immune.

On the next direct replay, the trace identified the source as the first
Ballas Voodoo (`523@`, model 412). The bot moved to within 4.8 units of its
blast, which took the Greenwood from 1,207 to 232 health. The same
companion-death branch ran after it burned out. This is evidence against
driving up to the nearest enemy blip, not a reason to reduce blast damage.

The stand-off replay let the crew shoot without CJ closing on the Ballas.
It avoided blast damage but still failed in Glen Park: after five Ballas
were defeated, 51 hostile hits had taken 1,111.5 vehicle health, and the
Greenwood burned out. While investigating that fight, the port found that
the passengers' shots still used a hard-coded accuracy of 60. They now use
the ped's stored accuracy, which SWEET4 sets to 90 for all three riders.

A replay with that correction and the stand-off route cleared the Glen
Park waves (`77@=17`) and entered the original two-star pursuit. The script
failed on the separate car-death check at 576784: the Greenwood was
drowning at 744 health with all three companions at 100 health. The bot
had not picked up the Pay 'n' Spray marker. Its marker filter was using
radar slot indices rather than handles, masking a mission marker if it reused
a shop's slot.

With the marker filter corrected, the next full replay failed earlier, at
12 defeated Ballas. Collisions took about 852 health and gunfire took 228.
A nearby model 517 (Majestic), whose last damage was from a Micro SMG, then
exploded and took the remaining 370 health. The companion-death check at
576735 fired after the Greenwood wrecked. That run did not reach the
corrected pursuit handoff.

The scripted Greenwood passengers now use the Tec-9 the mission gives them
instead of the ambient gang Micro SMG, including its loaded model and
weapon data. Their shooting still uses approximate drive-by animation
timing and muzzle placement.

The revised staged pursuit test follows the live marker and drives into the
bay, then verifies free respray, two stars evaded and the original return's
reward. The start-to-finish Tec-9 replay still failed at 12 defeated Ballas:
33 collisions took about 880 health, 16 gunfire hits took 361, and the
Greenwood burned out. The crew-death check at 576735 fired before the
pursuit. The damaged and undamaged respray cases are covered separately;
this is not evidence that the route from Glen Park to the garage works.

The stand-off bot now prefers firing positions with a clear car-width
approach over nearer positions behind fixed geometry. A second full replay
still failed at the same check and wave: 34 collisions took about 1,023
health and 11 gunfire hits took 247 before the Greenwood burned out. This
change does not establish that the remaining loss is a damage-model bug
rather than a driving or recovery problem.

The next full assisted replay used the original scripted rider's cached
building sight check, entity-relative aim and separate weapon/abort ranges.
It reached 14 of 16 Glen Park defeats before the Greenwood burned out
(crew-death check 576735). It did not trigger the pursuit or register a
pass. The trace records 722 health lost across 32 collision deductions
and 484.5 across 23 gunfire hits. A `telgrphpole02` was the strongest
observed solver contact on 10 deductions totaling about 272 health; the
car repeatedly tried to drive past a pole around
`(1992.5,-1252.2)`. Eleven deductions totaling about 160 health had no
positive solver impulse in the sampled contacts. This narrows the next
comparison to route recovery at that pole and how the host selects a
damage record; it does not prove that the solver contact caused each
deduction. Evidence: `artifacts/port/sweet4-native-targets-trace.json`.

The automobile now uses one [strongest-contact record](../research/VEHICLE_DAMAGE_GATES.md#automobile-collision-records)
for severity, source, impact point, normal and hit component. No health or
damage multipliers were changed. The next 395-second native-state assisted
replay timed out in Glen Park at 13 of 16 defeats, with the Greenwood still
running at about 434 health. It took about 322 collision and 694 gunfire
damage, with no crash deduction lacking a positive sampled solver contact.
This run followed a different path from the previous one; the damage totals
are observations, not a controlled comparison. It did not reach pursuit or
register a pass. At the end CJ was stopped near `(1977,-1222)` and the bot was
waiting for the riders with no driving task. The next route check is whether
the bot can find and reach a firing position from that stop. The staged
pursuit and return still pass separately. Evidence:
`artifacts/port/sweet4-contact-record-trace.json` and
`artifacts/port/sweet4-contact-record-run.log`.

The replay driver now considers firing positions above the enemy's floor,
uses direct steering for short clear approaches, and changes a stalled
goal rather than repeatedly restarting the same driving task. A staged
Glen Park test verifies that the Greenwood starts driving from the recorded
stall with a rider aboard; it does not verify a shot from that position.
In the next full assisted replay, the crew cleared all 16 Glen Park enemies
and the script set two wanted stars and displayed the Pay 'n' Spray marker.
The Greenwood then drowned near `(1974,-1215)` at about 920 health. The
script failed on `IS_CAR_DEAD` (file offset 576784), before the garage
or rewards. The separate staged respray and return still pass. Evidence:
`artifacts/port/sweet4-crew-routes-trace.json` and
`artifacts/port/sweet4-crew-routes-run.log`.

The replay with zero-offset spine aim also cleared Glen Park and reached
stage 6, but the Greenwood drowned again, this time near `(1997,-1208)`
with about 878 health and all three riders alive. The departure trace shows
the drive-to-coordinate task first steering toward the road west of the
park, followed by a collision and recovery attempts; it does not capture
the final approach to the water. On the packaged graph, a position-based
search from the recorded start selects the eastbound road at `y=-1261`
instead. Evidence: `artifacts/port/sweet4-spine-aim-trace.json` and
`artifacts/port/sweet4-spine-aim-run.log`.

Scripted coordinate drives now use that position-based search and initialize
their incoming and outgoing links from the chosen route. On the recorded
spine-aim departure pose, a staged browser test confirms the southern
route and initial movement with all four occupants aboard; it does not
show that the car reaches the road. The next full assisted replay cleared
all 16 enemies, but started the pursuit at a different pose
`(2000,-1228)`. From there the new search still selected a road west of
the park. Within seven replay samples the car reached the water and failed at
`(1976,-1214)` with about 841 health, without a respray or pass. This
leaves the off-road departure unresolved. Evidence:
`artifacts/port/sweet4-position-join-trace.json` and
`artifacts/port/sweet4-position-join-run.log`.

The loaded collision from that failure pose shows a roughly 4.7-unit
step onto the nearer western road. A separate staged drive followed
three short, ground-supported legs southeast, toward `(2037,-1261)`.
The Greenwood reached the road within three units of the last waypoint
with four wheels on the ground, all four occupants aboard, and no loss
of health. Only the starting pose was staged; the driving tasks moved
the car. The final support was `laeroad05` collision. The stand-off replay
driver now uses this exit in the lower park before following the actual
respray marker. The staged handoff passed at this pose; at the earlier
west-facing pose, the same route turned toward the water before reaching
the first leg. Evidence for the successful departure:
`artifacts/port/sweet4-position-join-egress.json`.

The first full replay with the southern exit timed out before it could use
it. The crew defeated 11 of 16 enemies, then had a blocked sightline from
`(2094,-1214)` to the remaining target behind the Jefferson wall. The
Greenwood was still running at about 1,064 health; no pursuit, respray, or
pass registered. Loaded collision shows a narrow opening to the target's
west, between the replay driver's original sample bearings. The driver
now checks those intermediate bearings when the normal scan finds nothing.
A staged browser check selects the opening and gets the car moving with
all four occupants aboard; it does not verify arrival or a shot. Baseline:
`artifacts/port/sweet4-southern-exit-trace.json` and
`artifacts/port/sweet4-southern-exit-run.log`.

The next full native-state replay with the intermediate scan cleared all
16 enemies and took the southern exit from `(2002,-1233)`. It reached the
road with all four occupants aboard and then followed both live respray
markers. It lost time rejoining the road and took repeated police impacts.
The Greenwood reached the shop at 258 health; it hit the building and a
utility pole south of the entrance, then burned out around `(2074,-1828)`.
The original thread failed on the first crew death check (offset 576735)
after the wreck. It restored control but registered no respray or pass.
The staged bay and return still work; the live approach under pursuit is
the remaining blocker for this replay. Evidence:
`artifacts/port/sweet4-narrow-sightline-trace.json` and
`artifacts/port/sweet4-narrow-sightline-run.log`.

The original pursuit script flashes the spray-can icon, then adds a plain
approach marker outside the bay. The replay now follows one street route
regardless of which marker is visible. On arrival, its short legs turn the
Greenwood into the east-facing opening instead of chasing either marker
through the facade or the pole. Staged original-thread runs from the north,
south, and aligned apron reached the real garage with four wheels on the
ground and registered the free respray and two evaded stars. These tests
stage the arrival, not an uninterrupted pursuit from Glen Park. The aligned
test also backs out through the reopened bay door with all four wheels
supported before staging the final return. The
pursuit also exposed a production bug: a police car could still contribute
its siren after the fleet removed its physics body. Traffic now excludes
retired siren sources without changing how it yields to live ones.

A full replay with the new Idlewood route cleared all 16 enemies, took the
southern exit, and found the eastbound road links. It stopped on the handoff
at `(2036,-1262)` with 858 health and the traffic brake held while two police
cars were close. The mission ended with generic failure before it reached
Idlewood, with no recorded crew or vehicle death predicate, no respray, and
no rewards. Evidence: `artifacts/port/sweet4-idlewood-entry-trace.json` and
`artifacts/port/sweet4-idlewood-entry-run.log`.

The next full replay with the eastbound pull-away cleared all 16 enemies,
but a police car rammed the Greenwood on the approach to the southern road.
The shove and attempted reverse left the old leg far enough away for the
car to rejoin the western route. It drowned near `(1995,-1210)` with 855
health and the crew still alive. The thread failed on `IS_CAR_DEAD`
(offset 576784), before the pull-away, respray, or return. The final player
state was `playing`. Evidence:
`artifacts/port/sweet4-east-pullaway-trace.json` and
`artifacts/port/sweet4-east-pullaway-run.log`.

The replay now remembers the pursuit destination during the script's
initial flashing icon, while free resprays are active. If the car is pushed
far from the current park leg, it rebuilds short legs from the displaced
position before rejoining the roads. This does not change the production
car controller's straight-to-road switching rule.

The staged Greenwood drove east with all four occupants aboard and no
health loss, then joined the route toward Idlewood. In the full replay with
the replan, all 16 enemies fell, but the car started the exit facing north
and hit scenery and police cars before reaching the road. It recovered
onto shorter straight legs initially. Later it was pushed north of the park
exit corridor and rejoined a road toward the water. It drowned near
`(2001,-1193)` with 585 health and all three riders alive. The same
`IS_CAR_DEAD` check ended the mission, with no respray or pass. Evidence:
`artifacts/port/sweet4-park-replan-trace.json` and
`artifacts/port/sweet4-park-replan-run.log`.

The replay can now check a short reentry leg from north of the park exit
corridor using chassis-width collision rays and ground samples. In a staged
run from the recorded post-ram position `(2016.73,-1206.75,20.23)`, the
Greenwood reached the southern road with all four occupants aboard and no
health loss. The fixture starts south-facing; it does not reproduce the
police collision itself.

The next full assisted replay cleared all 16 enemies and reached the
eastbound road handoff with 699 health. The car then stalled under pursuit
near `(2116,-1407)` and wrecked near `(2109,-1456)`, before reaching Idlewood.
Police cruiser contacts accounted for 323 health lost during the pursuit.
The thread ended on `IS_CHAR_DEAD 394@` (offset 576735), with all three crew
members dead. No respray or pass registered. Evidence:
`artifacts/port/sweet4-north-recovery-trace.json` and
`artifacts/port/sweet4-north-recovery-run.log`.

The full assisted replay with recurring seated drive dispatch again cleared
all 16 enemies, exited Glen Park, and headed toward Idlewood. After police
impacts and a drop from the road near `(2008,-1454)`, the Greenwood stopped
near `(1978,-1420)` with 333 health. Cruiser contacts cost it 344 health
during pursuit. CJ was arrested; no instrumented crew or vehicle death
check fired, and no respray or pass registered. Evidence:
`artifacts/port/sweet4-drive-lifecycle-trace.json` and
`artifacts/port/sweet4-drive-lifecycle-run.log`.

With seated-task restoration, a full assisted run cleared all 16 enemies
and reached the Idlewood approach under two stars. It arrived from the
north at 21.1 units/s, overshot the turn, and came back from the south. The
Greenwood began its bay entry at 346 health, but police pushed it away before
the garage accepted it. It wrecked near `(2089,-1876)`, and
`IS_CHAR_DEAD 394@` (offset 576735) ended the mission. No respray or pass
registered. Evidence: `artifacts/port/sweet4-drive-restore-trace.json` and
`artifacts/port/sweet4-drive-restore-run.log`.

The assisted driver now asks for lower cruise before reaching the Idlewood
turn, rather than relying on the short lineup legs to brake. A staged
arrival from the north at 21.2 units/s entered the turn at 8.2 units/s and
registered a real respray without overshooting south of the bay. Police
spawns are disabled in that fixture: it isolates approach speed, not
pursuit survival.

The full assisted run with earlier braking cleared all 16 enemies and
reached the same turn under two stars, but still entered it at 15.7 units/s
with 781 health. It overshot before registering any respray, then wrecked
near `(2081,-1887)`. The thread ended on `IS_CHAR_DEAD 394@` (offset
576735); the respray and mission-pass counters did not move. The trace
does not record the live cruise byte or brake at the turn, so it does not
establish why the staged braking result did not carry over. Evidence:
`artifacts/port/sweet4-paced-approach-trace.json` and
`artifacts/port/sweet4-paced-approach-run.log`.

The PC pursuit update now distinguishes police blockers from rammers,
reduces close cruise against a suspect in a car, and gives rammers a short
reverse after chassis contact. With the new telemetry, the staged northern
arrival applied 0.5 brake at live cruise 10, reached the turn at 8.2
units/s, and registered a respray at 0.49 units/s with all four wheels down.

The full assisted run cleared all 16 enemies but entered the pursuit at
410 health. The Greenwood hit Glen Park buildings while cruisers were in
contact, then wrecked near `(2058,-1318)`. `IS_CHAR_DEAD 394@` (offset
576735) ended the mission. No respray or pass registered, and the run never
sampled the Idlewood turn. This leaves the live approach-speed discrepancy
unresolved. Evidence: `artifacts/port/sweet4-pursuit-fidelity-staged.json`,
`artifacts/port/sweet4-pursuit-fidelity-trace.json`, and
`artifacts/port/sweet4-pursuit-fidelity-run.log`.

The seated drive-to-point task now checks the driver's cached nearby
entities and ends if one occupies the destination. An NPC sequence
confirmed that a parked car can end the drive before the arrival radius,
without preventing its pause, exit, or walk.

A full assisted SWEET4 replay on this build cleared all 16 enemies, entered
pursuit at about 1004 health, and reached the Idlewood turn at 6.3 units/s.
The live cruise was 10 while braking on the street before the turn. The
Greenwood entered the bay with all four wheels down and about 379 health.
The mission registered one respray, cleared two wanted stars, and passed
with $500, +6 respect, and restored player control. The run did not override
health, wanted level, or locate results during the mission. This confirms
the assisted route on this run, not keyboard-only play or repeatability.
Evidence: `artifacts/port/sweet4-drive-blocker-trace.json` and
`artifacts/port/sweet4-drive-blocker-run.log`.

The separate high-speed staged fixture passed in isolation, turning at
8.2 units/s and stopping at 0.47 with 1450 health. Two earlier attempts
also got the garage to close but failed the fixture's health check after
damage on the approach. The isolated pass is archived as
`artifacts/port/sweet4-drive-blocker-staged.json`.

The pedestrian-weave build cleared all 16 enemies in a full assisted
replay, but did not pass. The Greenwood was still moving at about 15
units/s when its street drive ended at Idlewood. It overshot the turn,
then wrecked during pursuit; `IS_CHAR_DEAD 394@` at offset 576735 ended
the mission. There were no skipped commands, gave-up entries, or page
errors. Evidence: `artifacts/port/sweet4-ped-weave-trace.json` and
`artifacts/port/sweet4-ped-weave-run.log`.

The replay bot now requests full braking before starting the turn if
the approach is too fast. With the failed run's approach staged at 14.9
units/s and no pursuing traffic, the turn started at 5.2 units/s. The
garage accepted the Greenwood at 0.28 units/s with all four wheels down
and no health loss. The full retry still overshot and wrecked south of
Idlewood, again ending at offset 576735 before a respray or pass. The
log confirms a queued brake order, not sustained braking during the
handoff under pursuit. Evidence: `artifacts/port/sweet4-ped-weave-brake-staged.json`,
`artifacts/port/sweet4-ped-weave-brake-trace.json`, and
`artifacts/port/sweet4-ped-weave-brake-run.log`.

With object weaving enabled, all five staged respray approaches passed.
The full assisted replay cleared all 16 enemies, but CJ was arrested after
the Greenwood stopped on the southern Glen Park exit during the two-star
pursuit. No crew/car death check triggered, and the car never reached Idlewood.
There was no respray or pass. Evidence: `artifacts/port/sweet4-object-weave-trace.json`
and `artifacts/port/sweet4-object-weave-run.log`.

The vehicle-weave replay also cleared all 16 enemies. The Greenwood made it
onto the southern road, but stopped under pursuit near `(2110, -1448)`,
where CJ was arrested with two stars. No crew/car death check triggered,
and no approach, respray, pass, or rewards were recorded. Evidence:
`artifacts/port/sweet4-vehicle-weave-trace.json` and
`artifacts/port/sweet4-vehicle-weave-run.log`.

The close-jam recovery restored the scripted driving handoff without changing
the vehicle-weave fixture. A fresh SWEET4 replay cleared all 16 enemies, then
ended in another two-star arrest, before Idlewood. Near `(2067, -1289)` the
Greenwood held full brake on a live style-0 road order with no temporary
action. The car was within the packed road link's signal stop window, but
the archived timestamps are browser wall time, not game time. They cannot
establish the light phase or distinguish a signal stop from a traffic-speed
limit. There was no death check, respray, or pass. Evidence:
`artifacts/port/sweet4-close-jam-trace.json` and
`artifacts/port/sweet4-close-jam-run.log`.

After the shared signal-clock change, an assisted SWEET4 replay cleared all
16 enemies and passed the earlier stop near `(2067, -1289)`. CJ was arrested
with two stars near `(2094, -1742)`, still short of Idlewood. The stop
persisted after the signal link rotated from current to previous: the
Greenwood projected 3.60 units from the light, within the six-unit
previous-link window, and the group-1 light was red. The bridge flag was false,
and traffic speed was positive in the final samples. There was no crew/car
death check, respray, pass, or reward. Evidence:
`artifacts/port/sweet4-road-signals-trace.json` and
`artifacts/port/sweet4-road-signals-run.log`.

The staged 21.2-unit/s approach still stopped for a signal and reached the
bay at 0.37 units/s with all four wheels down and its full 1,450 health.
That fixture excludes ambient attackers to measure parking without gunfire;
the full pursuit replay does not.

The scripted road-speed scan now accounts for pedestrians and the original
three barrier models. A live test on packed road links uses the actual
`DYN_ROADBARRIER_6` model with its collision off: style 4 stops, style 6
halves cruise, and style 5 ignores it. The `roadworkbarrier1` lookalike does
not affect the limit. The high-speed staged respray still accepted the
Greenwood at 0.37 units/s, on four wheels, at 1,450 health.

A fresh assisted replay cleared all 16 enemies, then ended in a two-star
arrest near `(2067, -1289)`, before Idlewood. This time the live road samples
confirmed a red-light stop: full brake, no bridge, no temporary action, and a
traffic limit equal to the full cruise of 22. The archived samples after
the handoff retained the prior road decision even though autopilot was no
longer driving; that stale diagnostic is now cleared. No death check,
respray, pass, or rewards were recorded. Evidence:
`artifacts/port/sweet4-road-braking-trace.json` and
`artifacts/port/sweet4-road-braking-run.log`.

Ambient stop-for-cars traffic and cruising patrols also use the shared
pedestrian and road-barrier roster. A packed-world fixture brings both to a
stop for model 1459 with its physical collision disabled and verifies that
they resume when it leaves their path. On rails the cap changes on the next
staggered refresh; lights and bridges skip the full scan, while the
between-refresh pedestrian check can still trigger a brake. Patrol pursuit
clears the cruising driver's pending pedestrian action and uses its
existing avoidance steering instead.

The upright-car arrest checkpoint replaces the old crew drag shortcut. A
foot officer reaches the actual door, switches sides when the driver side
is blocked, and arrests CJ while he is still seated after the door opens.
The forced stop overrides script gas through the restart. The live browser
regressions also verify the locked-door failure and the original foot,
bike, and explicit drag paths.

The next assisted SWEET4 replay cleared all 16 enemies, stopped for a red
light near `(2093, -1740)`, and reached Idlewood without an arrest. It
resprayed the Greenwood for free and returned to Grove Street: `SWEET_4`,
$500, +6 respect and +1 mission pass. There were no skipped commands, gave-up
entries, page errors or crew/car death failures. The replay assertion still
failed: wanted decayed from two stars to one before the respray, so the
garage recorded one star evaded. The disagreement between the pinned PC
references is resolved by the retail comparisons below. This was an
assisted run, not a keyboard-only completion. Evidence:
`artifacts/port/sweet4-seated-arrest-trace.json` and
`artifacts/port/sweet4-seated-arrest-run.log`.

The [retail-compared wanted update](../FIDELITY_AUDIT.md#cwanted-audit)
now keeps two or more stars in cities and interiors and keeps every level in
a law vehicle, plane, or helicopter. Weather region and interior are separate
inputs. A playable Los Santos test holds two stars at 200 chaos for 24 game
seconds with no police presence, then verifies one star can still decay.
Both Pay 'n' Spray tests passed. All five staged SWEET4 approaches also
passed with the artificial police witness removed, crediting both stars.
The full mission's two-star reward assertion is unchanged.

The first full assisted replay with this change cleared all 16 enemies,
stopped for a verified red near `(2067, -1289)`, and still had two stars at
200 chaos when a cop arrested CJ through the Greenwood's driver door near
`(2110, -1394)`. The later stop was not red: the car had a traffic cap of
zero before and after a temporary wait, with police-car contact recorded.
There was no crew/car failure predicate, respray or pass. The sweep recorder
completed, but the game did not pass the mission. Evidence:
`artifacts/port/sweet4-wanted-decay-trace.json` and
`artifacts/port/sweet4-wanted-decay-run.log`.

The repeat also cleared all 16 enemies and kept two stars at 200 chaos until
CJ was arrested while seated near `(2109, -1449)`. The later run stopped
at a red light with a positive traffic cap and no temporary action. Neither
run reached Idlewood. Both kept normal traffic, pursuit and arrest enabled;
neither verifies a complete SWEET4 pass with the corrected decay rule.
Evidence: `artifacts/port/sweet4-wanted-decay-repeat-trace.json` and
`artifacts/port/sweet4-wanted-decay-repeat-run.log`.

The assisted pursuit driver now skirts vehicles while obeying signals. Its first run cleared all 16 enemies
but timed out 25 units short of the Idlewood street approach with two stars after backing up near a signal.
The driver's recovery timer now ignores light and bridge stops. In the next
[strict replay](README.md#stage-2-sweep-testsbrowsermission-sweepspects) again cleared all 16 and kept both
stars, but a cop arrested CJ in the Greenwood at a red near `(2110, -1448)`. No respray or pass was recorded.
Evidence: `artifacts/port/sweet4-signal-weave-{trace.json,run.log}` and
`artifacts/port/sweet4-signal-aware-{trace.json,run.log}`.

All five staged approaches still credit both stars. The high-speed north fixture waited out a real red
and parked after 32.5 game seconds, on four wheels at 0.40 units/s and full health. Its old 25-second
wall-clock limit could expire before the approach finished.

The [story territory rules](../FIDELITY_AUDIT.md#cwanted-audit) now raise
wanted to four in locked San Fierro and Las Venturas, both on their own
frame cadence and immediately after passive decay. The original SCM
unlock stat also gates hospital and police restarts. Both cities were
checked in the playable world before and after the unlock; the house
save disc preserves the value on reload. Dying in Las Venturas now sends
CJ to an eligible Los Santos hospital while it is locked and to a Las
Venturas hospital after it opens. The save restores the unlock, not the
rest of the campaign state.

The same stat now gates the three [rail crossings](../FIDELITY_AUDIT.md#mission-trains)
when the script requests a forced slowdown. On the original track, a
script-created train brakes while approaching the locked Flint Country
crossing and accelerates again when San Fierro opens. `SMOKE3` disables
that restriction for its chase; this checkpoint does not verify the full
mission.

Mission trains now use PC rail-segment projection on creation and repositioning. In `SMOKE3`, the original
`SET_MISSION_TRAIN_COORDINATES` puts the engine centre between nodes near Unity Station rather than snapping
its rear to the nearest node. The following carriages keep their spacing as the train updates. See the
[REA capture and retail comparison](../FIDELITY_AUDIT.md#mission-trains).

The four `SMOKE3` roof actors now render at their own offsets on the moving carriage. A staged check
executes the original attachment and animation instructions and follows the second actor's
stumble, hang and recovery timing gates. Separate staged shots reach all four animated hit volumes
without treating the actors as passengers, and the original proofs and cover still block damage.
Smoke's shipped decision-maker and weapon instructions make him acquire and damage a hated roof
actor from the Sanchez. In a staged two-target check, after the first drive-by had run for more
than three seconds, Smoke used to spend another 3.03 game seconds without a target. The scan
cooldown now runs from the scan that raised the event. Once that cooldown has already elapsed,
he acquires the next roof actor within one game second of the first actor dying. The staged
check also traces the animated right-hand muzzle and separate
collision-ray origin used by the PC pillion drive-by, including the longer hitscan ray for a
target attached to a non-bike vehicle. An assisted replay registered 11 accepted hits and rode
through the first bend. A later keyboard run reached the parked-car crossing before losing
the train and ending in `M_FAIL`. A separate staged check confirms the freight engine's
real collision satisfies the original parked-car explosion and release checks even beyond
the player's usual physics range, as long as the crossing collision is loaded. Two
assisted replays also triggered the original explosion, but neither completed the chase.
The retargeting replay again triggered the explosion. It ended in `M_FAIL` after its
keyboard driver hit the telegraph pole at `(2281.23, -1374.45)` and lost the train. A
staged keyboard run with the revised test route cleared that pole and reached the
tunnel interior at `y = -1060` without dismounting. The following live chase reached
`y = -1002` with Smoke still aboard, after the second rooftop actor had entered the
hanging stage. The browser closed during that run, before the mission could report
a result. The following uninterrupted replay hit the bridge collision near
`(2196.48, -1852.95)` and lost the train. The freight still triggered the intended
parked-car explosion. The replay ended in `M_FAIL` with no missing commands or
page errors.

A staged Sanchez crash now sends both CJ and Smoke through the fall and get-up.
Smoke keeps his mission handle, group, health, armour and weapon, then boards again
when CJ returns to the saddle. His stay-on-bike flag prevents the crash dismount for
both riders. The standing check uses the same collision exclusions as the fall, so
Smoke can get up when he lands beside his own bike.

A live replay cleared the bridge, freight-car crossing, tunnel and hanging sequence
with both riders aboard. Smoke shot one roof actor off the train and damaged the
next. At the end of the replay's keyboard route near `(2196, -699)`, the road driver
took over and lost the train. A staged keyboard ride then followed the extended
shoulder past an opposing mission train and reached `y = -550` while still mounted.
The extended live replay hit the mission's track barrier near `(2151.29, -664.91)`.
Both riders came off, and both were back on the Sanchez 8.47 game seconds later.
They rode through to `y = -541` before the keyboard route ended and the script
reported `M_FAIL`. A staged keyboard run with the actual barrier loaded then cleared
it on the outside shoulder.

The outside route then cleared the barrier and followed the hillside down to
`(2468, -282)` with both riders aboard and no crashes. The freight hit the parked car
and the rooftop hanging sequence ran. Smoke killed one actor and wounded another.
The mission reached its train-loss cutscene with two targets still alive.

With more room to build speed on the open stretches, two strict replays cleared the
train and triggered the return objective. The first road handoff stalled at the
embankment. On the next replay both riders rode down to the coastal road near
`(2788, -259)`. An oncoming car then ejected them on the northern shortcut near
`(2301, -1273)`. Staged runs rode the southbound coastal route into Los Santos
and brought both riders inside the driveway's arrival check.

A subsequent attempt slipped off the rail deck beside the ravine. A tighter line
and lower speed cleared that stretch in a staged keyboard run and in the next
live chase. That live chase hit an opposing freight near `(2017, -417)`. The replay
now considers the train's moving collision bounds and leaves more clearance
through the bend. A staged run yielded until the train passed, then rode through
to `y = -389` without a dismount.

The threat scanner now keeps its script settings through boarding and dismounting.
A browser regression records zero shots while the passenger's scanner is disabled,
then confirms that he acquires the target and fires when the script enables in-car
scanning. The permitted modes follow the iOS scanner at `0x1003565f0`.

The strict replay cleared the train and brought Smoke home in one run. The freight
exploded the parked car, both riders stayed mounted through the coast-road handoff,
and the mission registered `SMOKE_3`. It added one pass and five respect points,
restored CJ's controls, and cleared both mission-running flags. The replay reported
zero skipped commands and zero browser errors. It uses keyboard controls for the
chase and the rail exit, with assistance for the road legs, boarding and cutscene
skips.

Ambient main-line trains and San Fierro trams now use the PC selection and retirement rules, with the
shipped random-train switch controlling new spawns. Main-line trains follow the directional speed cap
and station dwell. Driver and passenger generation, boarding, player train controls and derailment are
still separate work. See the [ambient rail evidence](../FIDELITY_AUDIT.md#mission-trains).
