# Gameplay and checkpoint audit

## Opening checks · December 17

[Story recovery and the first save](story-recovery.md) covers scene, cast and audio failures, a missing prop, phone prompts and the continuous touch route from New Game.

## First session checks · December 16

[First ride controls](first-ride-controls.md) covers a stale car icon after a bicycle appeared, full steering lock after a pause, a late permission answer that changed the saved controls, and turning the phone while the house save slots were open.

[What survives the first house save](first-house-save.md) covers an incorrect date on reload, a lost script clock, and six vehicle and stunt stats that reset to zero. The assisted Ryder run kept both purchases and $298 through a reload, then started SWEET1. The gym bench enforced the restored workout limit until the next game date.

[Pavement corners on the first ride](pavement-corners.md) shows why the bicycle spun with the steering released. Across 34 recorded approaches the median sideways drift fell from 7.58 m to 0.24 m. One full compact touch run from New Game finished the chase, completed the house tutorial and started INTRO2 with 32.4 health remaining. The driver knew the route and skipped cinematics.

[Opening scripts](opening-scripts.md) covers a character running two scripts, repeated population scans and 3,120 temporary records removed from four seconds of the prologue. The full touch ride cleared the skatepark and ran out of health 173 m from home. The staged retry reached the next mission after a save and reload.

[First session reliability](first-session-reliability.md) covers a single HTTP 503 that skipped the first scene, a tap on the bicycle icon that selected a car, and the paused map's work on Chrome and WebKit.

At `64d3f3e9` the [entry check](../../../scripts/research/first-load.mjs) matched all nine menu and load records between the development server and a production preview under `/web-gta/`. Both offered New Game, disabled Load Game without a save and loaded slot 4 after a save. In this local Chrome run the preview enabled Start Game at 549 ms on first load and 335 ms on refresh. The service worker served the cached response and revalidated with HTTP 304. An offline visit also matched the saved slot list. The 95th percentile interval between animation callbacks during the opening was 17 ms. The longest interval was 17 ms. Chrome reported one 85 ms long task during first load and none during the opening. These measurements do not establish frame rate on a physical phone or latency on a live host.

The [title tests](../../../tests/browser/title-start.spec.ts) cover a dropped renderer import, drawing the street after a delayed download, the first music request and the campaign layout at three landscape sizes. Chrome and WebKit passed all four tests including recovery from a stalled movie. The [idle check](entry-page.md#idle-menu-and-opening-movies) covers the work between redraws. The [media guide](../../ASSETS.md#startup-movies-and-music) describes how the browser uses the four loading cues and where the optional movies fit. The tests exercise skipping and a broken movie. The original videos were unavailable for playback checks.

[The escort in a tight turn](chase-direction.md#when-the-escort-catches-the-bicycle-in-a-turn) covers two collisions and a separate steering mistake in the test driver. The compact touch ride cleared the junction and the skatepark, then ran out of health on the final straight. The staged retry reached the next mission after saving and reloading. TypeScript, 257 unit tests and 48 browser checks passed.

[When only one rider comes home](chase-direction.md#when-only-one-rider-comes-home) explains why the finish could go silent with Ryder still waiting across town.

[Which rider is ahead?](chase-direction.md) corrects the direction of the largest outbound gap. It covers a waypoint that hid the moving companion, touch directions, passenger radar, city audio and the driver searches missed by the earlier profile.

[Steering the marked rider](bike-cornering.md#steering-the-marked-rider) covers a reversed wheel command, an eight-second stop on the way home and the section where the player overtook Sweet. Both compact touch rides reached Ryder.

[Pedalling out of the skatepark](bank-drive.md) covers two ways the bicycle lost drive while its tyres were touching the bank. The city tests replay both stalls, including a position that needs a short reverse before the rider can pedal out.

[Health on the final approach](bank-drive.md#health-on-the-final-approach) accounts for all 14 losses in the ride to Ryder. [Street character cleanup](browser.md#b09--street-character-lifetime) covers a separate leak when a pedestrian disappears.

[BMX landings](bicycle-roll.md#separating-a-new-impact-from-the-existing-turn) covers a steep impact that the steering calculation magnified. Four replays now turn about 70° and still land below the rim.

[Opening dialogue and mission timing](mission-speech.md) traces three voices playing over one subtitle, eight early completions on a keyboard ride and a browser decode check of 843 clips.

[Finding a waiting rider](chase-map.md#when-the-waiting-rider-disappears) covers the first chase when a waypoint covers the blue marker or the rider is off the map. [Bicycle takeoff](bicycle-roll.md#takeoff-at-the-bank) compares 13 mobile launch calculations, the last few frames of wheel contact and 16 touch approaches to the bowl. The focused chase checks passed in Chrome (31) and WebKit (6). The production preview and development server matched on nine menu and load records, including slot 4.

[Scenery and props in the opening missions](scene-loading.md) traces five scenery requests, a blank screen during a slow read and shop models selected by script variables.

[Characters and animations before the chase](character-loads.md) covers actors reported ready before any download, a shop animation that never loaded, checks for uncached models and an archive survey of 561 distinct requests.

[When the second rider reaches the checkpoint](arrival.md) follows a six-minute stall to a bicycle that stopped 1.09 m beyond the mission boundary. It covers both arrival orders, vehicle loading before the chase, steering sampled at four frame rates and a portrait map that intercepted taps on WebKit.

[Short taps and car rendering](steering-taps.md) follows a missed steering correction and two Gas taps counted as one. It covers the touch ride to Ryder, the uninterrupted prologue, car transform comparisons and WebKit menu checks.

[Regrouping on the first ride](companion-recovery.md) traces a 443.6 m gap at the finish, guidance for both companions and mismatched motion readings for riders, passengers and players landing on foot.

[From the first save to Ryder](ryder-directions.md) covers contradictory directions after a load, one tap that both ended a call and sent the player towards a car, overlapping dialogue and the shop checkpoint.

[Failing the first ride and loading a checkpoint](chase-recovery.md) follows a stale instruction through the failure screen, a rider lifted onto the bike frame and two loads that lost 76 health. It includes the latest development and production menu comparison.

[Parked vehicles and chase reminders](alley-generators.md) traces 68 replacements of one parked car in nine seconds, a BMX that appeared after clearing the driveway and dialogue that displaced directions even with subtitles off.

[Bicycle turns, bunny hops and the opening ride](bicycle-roll.md) covers a turn with steering released, the effect of charging a jump on braking, two sources of repeated rendering work and a full touch ride with the opening scenes left to play.

[Bicycle gears and the first road join](bicycle-gears.md) follows a weak launch on the first turn, a loss of braking across a level road seam and an escort that kept the player pinned. It includes two touch rides from New Game.

[Touch steering, crossing traffic and the skate bowl](crossing-traffic.md) covers stale Gas and Skip presses, tilt steering, a missing pedestrian warning and a ride that stalled on the return. It separates a repeatable bank recovery from mixed results on touch.

[Bicycle impacts and the view after a fall](bike-object-contacts.md) follows a false knockoff, a camera collapse at a traffic light and a full touch ride to Ryder. The rider stayed on throughout the chase but lost ground in traffic.

[Mobile graphics and the live menu](mobile-quality.md) covers a graphics change that replaced the riding instruction, manual settings overwritten during play and the first steering choice. It compares the public site with the local build on a short phone.

[Loading the first chase](blocking-loads.md) follows 6.37 m of invisible movement during a slow download, retry after interruption, the touch run to Ryder and the save reloads through Sweet’s next contact. It also measures repeated work in pedestrian effects.

[Passenger animation, bicycle stalls and game time](passenger-and-escort.md) follows a failed touch ride, two controlled replays of the collision and the next ride through the house tutorial. It also covers health lost while the simulation was frozen and mission objects that ran ahead of physics during slow phone frames.

[Population timing and the first bicycle](population-clock.md) covers pedestrians disappearing during a map pause, repeated updates at high refresh rates, missed updates at low rates and parked cars during the opening film.

[Braking and the house tutorial](pedals-and-door.md) follows the first ride from overlapping Gas and Brake inputs through the return to player control at the save point. It also covers a failed ride and a separate test for backing away from a fence.

[Pausing during the opening ride](pausing.md) covers an unintended BMX dismount on keyboard and controller, 100 ms of play on unloaded terrain and the rooftop test that sampled the landing too early.

[Interrupted boarding](boarding.md) covers the first two-thumb approach to the BMX, cancellation, death during mounting, rotation and driver lookup costs. The staged retry also checked that the opening chase awards exactly one pass and unlocks Ryder.

[The first tap](vehicle-choice.md) covers the wrong Enter icon, competing vehicle entry tasks, dialogue left on screen after Skip and the menu comparison through the first steering choice.

[Opening terrain](terrain-draws.md) follows the first street from a missing grass diagnosis to paired camera sweeps. The alley took 429 map draws instead of 517. The same views matched pixel for pixel, with a small CPU cost for visibility checks.

[The phone map](chase-map.md) covers a black screen after Load Game, rotation while paused, locating a companion during the first chase and the wrong street distances shown from inside the house, barber and pizza shop. The latest run passed 28 browser checks for menus, navigation and touch controls, plus three for indoor navigation.

[Cleaning the Hood](dealer-scene.md) traces an intermittent failure to Ryder falling through the unloaded street during the dealer scene. The new checks cover both playing and skipping the scene, the den and mission rewards, and cashiers created inside shops.

[Pedestrian rendering](pedestrian-draws.md) covers the camera sweep and the touch run from New Game through the first chase and house visit to Ryder. [Restaurant speech](restaurant-speech.md) covers two script commands, the voice queue, decoded clips and the cashier lines still missing.

[The first ride profile](ride-profile.md) covers a vehicle upgrade lookup bug and wheels reappearing after detachment. The recorded ride went from 896 nodes searched per frame to zero on the measured Three.js search path. Both builds stayed near 30 FPS in desktop Chrome with touch emulation.

[The barber recheck](barber-rendering.md) covers the first haircut, cancellation, the cutscene model and the stage 2 save. All 33 catalog choices have distinct combinations of textures and geometry. The hairstyles are procedural approximations.

[The escort at a wall](escort-wall.md) replays the approach after a fall. The car and bike went from 26 and 25 ticks of contact to zero on both sides. A separate touch ride reached Ryder with 73.07 health after one fall.

[Mission timing and the first ride](mission-clock.md) covers an early script advance, a touch press that lasted zero or three physics steps, the menu comparison and the next rides. At 120 Hz the browser used to process 24 zero-duration waits in 200 ms of play. It now processes six at every tested display rate from 20 to 120 Hz.

A developer preview and a production build served from /web-gta/ now offer the same campaign actions. The [entry page report](entry-page.md) includes measurements on small screens, save selection, reloading and the first terrain download. [The chase report](bicycle-slip.md) follows the player and the companions through the opening. It includes unsuccessful rides and records which tests deliberately skipped scenes.

An earlier uninterrupted 667 × 375 ride had a 19.2 s wait for the group. The [return junction recheck](bicycle-slip.md#why-ryder-turned-back-at-the-junction) traces a spin to the front wheel catching on a raised edge. Two follow-up rides skipped cinematics deliberately. Both reached Ryder with one pass and no stop to regroup. The second finished with only 10.57 health. The [ride measurements](bicycle-slip.json) include the previous timeout and death. All used desktop Chrome with touch emulation.

The production build passed. The latest Vitest run reported 20,141 passes and 51 skips. With retries disabled, all 35 focused driving and escort checks passed after the drift fix. The [contact changes](bicycle-slip.md#parked-bikes-and-vehicle-contacts) also passed a focused set of 16 browser tests. The broader run across 28 startup, save and touch specifications had 108 passes and one opt-in skip. Separate focused runs verified the held Enter key, the moving bike and the activation of the save slot on the production preview. The suites overlap and ran at different points in the changes.

### Scope of the latest scan

The scan at `64d3f3e9` parsed 851 TypeScript files and inventoried two stylesheets, a total of 119,044 lines. The [updated rows](source-update.tsv) supplement the [original file inventory](source.tsv). Use the new row for a matching path. There are 24 new files and 118 earlier files with changed measurements. A dash means no value. The scan counts 17,323 functions including callbacks and 230 comments containing review terms. Comment matches are leads for review. Identical counts can conceal code changes.

The script scan decoded 416,669 instructions and checked all 11,829 indexed sites for 126 commands against [the original manual review](commands.md). The only change to the generated [site index](sites.tsv) was the automatic status of `RESET_STUFF_UPON_RESURRECTION` in CASINO6 at byte 2216991. It went from authored to unflagged. That status alone cannot establish correct behavior. The eight-byte `aaa.scm` entry still fails decoding. The original command verdicts and browser matrix below are historical. Consult the linked rechecks for fixes and remaining gaps.

## Earlier reports

[Story saves and retries](angel-pine.md) cover the five later discs, mission labels and reloading through the first Catalina contact.

[Opening ride and bike physics](bike-cornering.md) covers the uninterrupted prologue, boarding, wheel contact, braking and the escort car.

[Ryder, meals and shop controls](food-menus.md) covers the street under the player on exit, hunger and health progression, unintended menu choices and touch paint previews.

[Compact phone rechecks](compact-controls.md) cover overlapping controls, two rides to Ryder and five barber visits. Cancel now restores the outfit. The [later rendering pass](barber-rendering.md) made previews and purchases visible.

[Cutscene and terrain checks](cutscene-terrain.md) cover vehicles falling through the street, characters sinking into pavement and blocked exits before animations load.

[Mission retry checks](mission-retries.md) cover recovery during a wait, repeat scenes after loading, duplicate race credit and the two mobile Skip buttons.

[Vehicle impact checks](vehicle-impacts.md) cover unwanted stars on light contact, crash damage, traffic reactions and the mission reward on small screens.

[Steering and traffic checks](bike-traffic.md) cover the BMX turning too sharply at speed, driver orders and the ride through to Ryder.

[Door camera and vehicle checks](doors-and-vehicles.md) cover the house exit, V02 and V03, and collision queries immediately after a vehicle moves.

[Territory and checkpoint checks](territory-checkpoints.md) cover the opening radar, mission cleanup and saves through Reuniting the Families. [First ride checks](first-ride.md) cover boarding, steering and the chase.

**December 15 update** · [Opening dialogue](dialogue.md) covers facial animation and voice interruptions. [CRASH checkpoints](crash-checkpoints.md) cover the two early passes and the next contact on a phone.

**December 15 update** · [Mission terrain and control recovery](mission-ground.md) covers the car check in Ryder, the opening chase switch and pedestrians displaced after a road unloads.

**December 15 update** · [BMX camera, seated gestures and dialogue framing](rider-view.md) follows the opening chase through the conversation at home.

**December 15 update** · [Accidental skips and scene visibility](scene-input-rechecks.md) covers the phone tap, controller reconnect, hidden vehicles and cleanup of the nine den actors.

**December 15 update** · [Cleaning the Hood and opening controls](hood-rechecks.md) covers the fence that split the group, the BMX hop prompt, the stats lesson and the Ganton traffic light. [Tagging Up Turf](tagging-rechecks.md) covers the 100-wall search, a collision on the roof and the return to the car. See [the walk back from the station, phone tutorial layout, repeated deaths and assigned doors](opening-recovery.md). Earlier checks cover [bicycle weight transfer, falls and the latest opening run](bicycle-balance.md) and [the full touch route, game clock, BMX controls and camera](mobile-clock-rechecks.md). See [the latest chase results, kerb fix and recovery of dropped driving tasks](chase-rechecks.md), [companion pauses, shared traffic scans, vehicle placement and phone instructions](traffic-rechecks.md), [scene skips, camera motion, slopes and the completed touch chase](slope-checks.md), [bicycle physics, chase traffic and first mount framing](bicycle-rechecks.md), [keyboard chase, controller input, mission cleanup and companions](ride-replay.md), [core movement, the completed assisted chase and recovery](core-rechecks.md), [opening fixes and replay evidence](opening-rechecks.md), [mission starts, interruptions and phone layout](mission-rechecks.md), [the pizza counter investigation](counter-rechecks.md), [save and mission rechecks](shop-rechecks.md), [collection and street pickup rechecks](collectible-rechecks.md) and [legacy code to remove or rewrite](#legacy-code-to-remove-or-rewrite). The baseline findings below include bugs that have since been fixed. [Shop tests](shops.md) cover hunger, maximum health and haircuts.

Reviewed web revision `355ac3ca9ce7405ca67affb5bee1615f85ea3df0` on December 14, 2026. Start with [basic gameplay and vehicle entry](basics.md) for the ledge input bug, boarding through walls, touch controls and Ryder’s counter. See the [opening mission walkthrough](opening.md) for the prologue, the first BMX chase, Ryder, Tagging Up Turf and Cleaning the Hood. It separates ordinary inputs, assisted replays, source findings and script conditions that can look like bugs.

In the baseline starting alley, one F press can both drop CJ from a ledge and put him on the BMX. On a touch screen, following the delayed prompt to mount can dismount him. In Ryder, the [radar points thousands of units away from both shops](navigation.md). The mission bot bypasses the bad directions by reading door locations directly.

In the baseline, two separate saves after real menu purchases kept the reduced cash balance but reset the haircut, both purchase records, $52 of spending history and 50 clothing respect. One of the first three assisted Ryder runs also stayed locked after the pizza purchase. On the first BMX chase, CJ barely moved for over ten seconds during repeated contact with a car and the road. The underlying collision cause is open. See [the latest save results](shop-rechecks.md) and [the chase after the changes](opening-rechecks.md#the-first-ride).

Beyond the opening, a mission 102 replay stalled during a scripted walk. After a single position correction, the game stopped both a parachute thread and the main mission on the same unsupported NPC command. A separate checkpoint reset four staged job rewards.

| Where to look | What it contains |
|---|---|
| [Mission cleanup](opening.md#o21--money-left-behind-by-mission-cleanup) | Staged cash survived nine clear instructions. Cleaning the Hood paid $38 with the drops and $0 without them. [Nine profiles](clear-cash.json). |
| [Sprint, BMX and controller input](movement.md) | A pickup timer freezes while riding. Radio Down advances the station and D-pad Right cannot accept a trip in a car. [Keyboard and controller samples](movement-traces.json) include mobile reference comparisons. |
| [Pickups and progress](collectibles.md) | Both 50-location tours paid twice and awarded completion halfway. Tags and snapshots awarded progress on every reload. [Fourteen profiles and a street refill test](collectible-traces.json). |
| [BMX contact and tutorial timeouts](opening.md#big-smoke-and-sweet--kendl--intro1) | [Reverse input and recovery samples](bmx-reverse.json) separate repeated contact, an interrupted return and a walk timeout during a station tutorial. |
| [Death, arrest and recovery](recovery.md) | A skipped hospital transfer on the BMX, lost visit history, stale checkpoint credit and a control lock. [The station tutorial repeats after a save](station-tutorial.json). [20 staged runs and sampled evidence](recovery-traces.json). |
| [Ryder navigation](navigation.md) | Both shop markers point over 2,400 units away from their entrances. See [live map inputs and 45 isolated cases](interior-radar.json). |
| [Gameplay probes](basics.md) | Keyboard and mobile checks, controlled entry tests and mission follow-ups with [sampled evidence](basics-traces.json). |
| [Command review](commands.md) | 126 handlers with evidence, line references and specific checks. 40 missing behaviors, 50 partial implementations, 22 observed paths, 4 uncertain cases and 10 controls. Some share the same underlying problem. |
| [Script index](sites.tsv) | All 11,829 occurrences of those commands in 211 script blocks. Filter by mission or command to find the exact byte offsets. |
| [Browser regressions](browser.md) | All [1,413 listed browser cases](browser-results.tsv). 1,329 passed immediately, 12 on retry, 27 failed twice and 45 were skipped. Includes setup defects and controls. |
| [Source inventory](source.tsv) | File-by-file scope of the automated source scan, with line ranges for implementation comments worth reviewing. |
| [Runnable probes](../../../scripts/research/gameplay-audit.mjs) | Checkpoint, vehicle, camera, offline update and boundary cases. |

The review combines a structural scan of every tracked TypeScript source file with manual tracing of selected systems, decoded mission instructions and Chrome replays. **A full manual line-by-line review and a playthrough of every mission remain incomplete.** The results below distinguish observations, source evidence and open questions. An offset shows a possible call, including dead branches. It does not prove that a player encounters a defect there. All findings and line numbers below describe the baseline checkout. The recheck report distinguishes subsequent gameplay changes from open issues.

## Legacy code to remove or rewrite

| Priority | Decision | What must stay true |
|---|---|---|
| Done for tested seats and landings | [Motion checks](companion-recovery.md#what-a-mission-counts-as-stopped) use the vehicle for seated players and companions. | Check transient collisions where velocity can differ from displacement over the last tick. |
| Done for the first call | [One vehicle button](ryder-directions.md#one-tap-beside-a-car) supplies the script pad and reserves the press and hold for the phone. | A second tap after hangup must still work, even during the animation. |
| Done for the first save | [Tutorial state](ryder-directions.md#directions-after-loading) restores completed lessons and retires the opening directions. | Older saves must still offer optional lessons that lack a completion record. |
| Done for first-session flows | [Campaign menus and slots](entry-page.md) share one implementation. Explicit loads restore a slot. | Verify quota and private browsing behavior on physical phones. |
| Done for tested cases | [Shared bike tyre solver](bicycle-slip.md) replaces separate steering force paths and isolates skid state by wheel. | Check mixed surfaces, multiple traffic patterns and simultaneous pedals. |
| Done through Badlands | [Save locations and mission labels](angel-pine.md) use the installed disc tables and the last recorded pass. | Locked discs stay absent, and loading must never issue another pass. |
| Done for tested bikes | [Cornering and braking](bike-cornering.md) replace the speed-based lean target and single contact brake. Bicycle and motorcycle wheels share coasting and grip limits. | Compare sustained opposing pedals and lateral slip with full native rides. |
| Done for tested area changes | [Scripted transfers](food-menus.md) hold physics during the switch in both directions and refresh collision queries before resuming. | The first grounded frame must already clear the street. |
| Done for tested menus | [Controller history and vehicle paint](food-menus.md) now use one pad sample and one update for palette indices and materials. | Held input must not buy a row. Paint previews must update the requested channel. |
| Done for tested group routes | [Followers](hood-rechecks.md#o18-and-the-fence) use pedestrian routes for both formation tasks. The indoor planner supplies the waypoint radius. | Check less common room transitions and groups with several recruits. |
| Done for tested interior doors | [Placed swing doors and scripted hinges](hood-rechecks.md#o19-and-the-solid-door) share angular stops, spring and sleep behavior. | Check clearance against neighboring meshes, exterior hinges and the phone approach. |
| Done for pedal bikes | [Bicycle balance](bicycle-balance.md) uses the same vehicle mass calculation at spawn and while leaning. Both kinds of bike share the pitch damper. | Touch cancellation and dismount must restore the original centre of mass. Keep the simulation checks for both axles and for pickup after a fall. |
| Done | [One simulation clock](mobile-clock-rechecks.md#what-changed-in-the-engine) now supplies time and frame numbers for gameplay and HUD updates. Removed the separate touch automation catch-up limit. | Preserve tick timing through pauses and terrain holds. Test slow frames on real phones. |
| Done | Removed the host’s special cases that forced free roam and traffic during INTRO. [Mission status and traffic](../../../src/simulation/ScmMission.ts#L5378-L5379) use the script state. | Test the full opening, explicit skip and return to player control separately. |
| Done | Replaced separate bike searches for the touch prompt and actual entry with [one eligibility check](../../../src/main.ts#L1528-L1544). Removed held mouse input from scene skip. | The action offered must be possible. A held camera drag must survive the scene change. |
| In progress | [Checkpoint reconstruction](../../../src/simulation/introCheckpoint.ts) now records named events and restores pending contacts. [Both opening saves](shop-rechecks.md) retain purchases, outfit keys and spending. | Verify a continuous playthrough and extend coverage beyond Badlands. |
| Done | [Mission readiness](mission-rechecks.md) now uses the current script task, jump and landing state. Save discs and doors share the player control check. | The player can return to the first contact after a walk ends. A failed foreground script gets a single interruption notice. |
| Done for tested placements | [Street pickups](collectible-rechecks.md) use one saved location and one live handle. A fixed list of 20 recent events replaced a per-handle boolean. | One reward per location. Restoring an item must not generate a new collection report. |
| Done for tested paths | [Area clears](ride-replay.md) now run from MAIN and INTRO. The script and recovery share one world cleanup operation. | Test the remaining clear sites, including startup population timing. |
| Done for tested paths | [Recovery](core-rechecks.md) shares seat release and control restoration across death, arrest and script resets. A confirmed checkpoint commits visit counts once. | [Repeated deaths and touchscreen interruptions](opening-recovery.md) checked. Extend coverage to further vehicle types. |
| Done for tested paths | [Collision and animation](core-rechecks.md) now handle the stalled mission walk and keep a non-interruptible task's pose during a fall. | Replay complete missions and verify the outstanding terrain warnings. |
| Keep separate | [Loading a saved location](../../../src/main.ts#L6699-L6715) deliberately ends INTRO and can restore milestones. [New Game](../../../tests/browser/new-game.spec.ts) discards the old location. The [mission sweep](../../../tests/browser/mission-sweep.spec.ts) can also skip scenes. | A disappearing scene alone cannot establish a skipped mission. Capture the active thread, pass count, story stage and next contact. |

## Reproduced findings

These measurements are from the baseline. [Updated checkpoint results](shop-rechecks.md) cover S01–S09 and V01. The [CRASH recheck](crash-checkpoints.md) resolves part of G01. The [next three checkpoints](territory-checkpoints.md) extend G01 and G02. [The Angel Pine tests](angel-pine.md) extend G01 through Badlands.

High means lost durable progress, an unavailable earned feature or the wrong installed build. Medium means a wrong script result or a material behavior difference. Low covers transient visuals and synthetic edge cases. The numbered findings identify symptoms, several of which share one save schema.

### Mission 102 · Two successive blockers

**M01 · High, scripted movement stall.** A 140-second [mission sweep](browser.md#reproduction) reached the phone scene and stayed in the loop at relative offset 3477. The game showed no subsystem fault and the player could not control the character. [The saved traces](mission-102.json) include the unmodified sweep and two assisted runs.

1. At file byte 2435040 the script constructs a five-step sequence. Step 1 is an untimed walk to native (1598.0504, −784.5205, 349). Step 4 uses the phone.
2. The [player task](../../../src/simulation/playerScriptTasks.ts#L437) stayed at step 1 while local 46 was required to equal 4. The two instrumented runs stopped between 2.84 and 3.05 horizontal units short. The [arrival test](../../../src/simulation/nativeScriptedPedTasks.ts#L344) never passed. The exact obstruction is unresolved.
3. In the position control, moving the player once with `g.placePlayer(1598.05,348.79,784.52)` in browser axes let the actual task reach 4. No script variable was edited in this run. Check collision shapes, actor clearance and steering at the original position. An acceptance replay should advance the phone scene without intervention.

**M02 · High, mission thread termination.** The position control continued after the first auxiliary error. The streamed PARACH thread stopped at `parachute.scm@974`. The main MANSIO1 thread then stopped at runtime address 205349, which corresponds to `main.scm@2437432`. There was no mission pass. The [runtime copies the current mission](../../../src/engine/ScmRuntime.ts#L112) to byte 200000. Mission 102 starts at file byte 2432083, so both addresses identify relative offset 5349.

* Both failures report `SET_CHAR_VELOCITY: a script ped`. [The adapter](../../../src/simulation/ScmMission.ts#L1793) accepts only the player. [The PC handler](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Scripts/Commands/CharacterCommands.cpp#L315-L326) takes a character. [The runtime](../../../src/engine/ScmRuntime.ts#L227) retires a thread on this error. Missing adapter skips use a different path.
* MANSIO1 creates an NPC in local 101 at 2437335 and passes it at 2437432. A second NPC in local 102 is used at 2437557. The [existing regression](../../../tests/browser/script-car-drag-and-models.spec.ts#L66) explicitly expects the unsupported case. The [audit probe](../../../scripts/research/gameplay-audit.mjs) ran both instructions separately against a live NPC. Each terminated its test thread with the same error.
* Retest all six non-player parachute calls and both MANSIO1 sites after correcting the first failure. The five explicit player calls have a separate implementation. A clean Playwright exit for a reporting sweep is insufficient. Check `passed`, `gaveUp` and the waiting location.

### Another mission with a terminating instruction

**M03 · High if reached, CAT4.** At file offset 1310329, the original script requests a three-second duck on the player. The [opcode](../../../src/engine/ScmGameCommands.ts#L1704) creates a duck task. [Conversion](../../../src/simulation/nativeScriptedPedTasks.ts#L321) and the [player task set](../../../src/simulation/playerScriptTasks.ts#L160) leave it unsupported. [The player adapter](../../../src/simulation/ScmMission.ts#L4438) reported `A_PLAYER_TASK_THE_BROWSER_DOES_NOT_RUN: duck` and the isolated probe thread stopped. CAT4 as a whole was not replayed. Regress by requiring the next instruction to execute and checking player posture through the three-second interval.

### Checkpoint round trip

The browser probe starts with fresh storage, lets INITIAL run, ends INTRO using the [free-roam test pattern](../../../tests/browser/freeRoam.ts), then enters the Johnson house. It stages an accepted early checkpoint, sets the balance to $1,000 and calls the game's shopping implementation for `vestblack`, `hairblue` and `4spider`. It sets job reward bits directly to isolate persistence. It uses the actual save disc, confirmation button, page reload and play button. This exercises saving without requiring completion of the jobs or use of the store menus.

| ID | Priority | Before save → after reload | Likely cause and acceptance test |
|---|---|---|---|
| S01 | High | Three purchased items → none owned. $730 → $730. | [Shopping](../../../src/engine/ScmShopping.ts#L198) debits cash and marks ownership. [Progression](../../../src/simulation/Progression.ts#L379) serializes cash without the purchase ledger. Reopen the wardrobe and verify all three ownership queries, without a second debit. |
| S02 | High | Torso texture key 1142040938 → 3139216588, hair 1639626768 → 338913607, tattoo 357739873 → 0. | The equipped description is separate from purchase history. Preserve the current appearance even if other items are owned. Verify the model and texture keys and the rendered outfit. |
| S03 | High | Stats 14, 30, 31, 62, 66, 80 and 200 went from 10, 60, 200, 270, 70, 20 and 11 to seven zeros. | Only selected stats round-trip through [the checkpoint writer](../../../src/main.ts#L2224). Stat 200 was seeded. The other values were sampled after shopping. Preserve counters without replaying purchase effects. |
| S04 | High | Fireproof and never-tired rewards both true → false. Max armour 150 → 150. | The save path handles the armour upgrade explicitly. Compare the reward writes at `123-FIRETRU@2920719` and `125-BURGJB@2949517`. Check persistence independently and together. |
| S05 | High | Taxi and Pimp job flags 91 and 90 both true → false. | [Script reward state](../../../src/engine/ScmCheats.ts#L11) is absent from the record. Compare `121-TAXIODD@2894555` and `127-PIMP@2991087`. Preserve these earned flags separately from transient player-entered cheats. |
| S06 | Medium | SMOKE2 follow-up global at byte 116 (slot 29) goes 1 → 0 on an otherwise accepted checkpoint. | The [opening checkpoint](../../../src/simulation/introCheckpoint.ts#L155) reconstructs selected globals. INITIAL sets byte offset 116 to zero at 194315, SMOKE2 sets it to one at 895428 and MAIN tests it at 188489. Replay the failed Running Dog branch with Smoke progress 1 and fat at least 500. The lost flag is reproduced. Loss of the actual subsequent call still needs a full replay. |
| S07 | Low | First visible grounded height 1013.261, local floor 1013.742. After 1.5 seconds the player is at 1013.721. | [Restore](../../../src/main.ts#L7677) initially uses the [scripted respawn](../../../src/assets/scmSavePoints.ts#L40). The character briefly intersects the floor and recovers. [The current test](../../../tests/browser/interior-save.spec.ts#L22) only establishes the general height. Compare foot height to local support on the first visible frame. |
| S08 | Low | Synthetic balances −10,000,000 and 1,000,000,000 saved successfully and loaded as zero. The adjacent in-range values survived. | [Writer](../../../src/simulation/Progression.ts#L380) and [reader](../../../src/simulation/Progression.ts#L153) accept different domains. Reject or normalize before reporting success. Ordinary play reaching these values is unproven. |

**S09 · High, accepted checkpoint drops a completed branch.** A second fresh browser profile staged the post-SWEET6 counters, completed César race and answered-call flags before CRASH1. The real save dialog wrote an accepted stage 9 record. After reload, Sweet progress remained 7 and the CRASH counter remained zero. The César completion value at byte 1828 (slot 457) and three answered-call flags at 5376, 5388 and 5396 all went from 1 to 0.

The story variant of CPRACE increments 1828 at 1061924. MAIN checks that value at 64460 to close the completed contact and at 64998 and 95876 for subsequent unlocks. The call at 181526 checks 5376, sets it at 181604 and launches CESAR at 181611. Repeated calls and race replay are plausible consequences. Only the flag loss was observed. The [production warning](../../../src/main.ts#L2260) depends on an unavailable checkpoint, so an accepted record escapes that check. The developer build itself does not display that warning. Test the race before and after CRASH1 and verify whether the contact reopens.

PC comparisons support separate persistence of [shopping state](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Shopping.cpp#L795-L814), [equipped clothing](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Entity/Ped/PlayerPed.cpp#L115-L130), [stats](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Stats.cpp#L714-L735), [player rewards](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/PlayerInfo.h#L150-L208) and [both job flags](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/SimpleVariablesSaveStructure.cpp#L95-L99). The PC shopping implementation itself has a caution about the buffer. These references establish the intended fields, without requiring binary save compatibility.

**Controls.** Six globals (448, 452, 453, 454, 455 and 65) round-tripped in 330 synthetic combinations with sufficient respect. Some combinations may be unreachable. The browser checkpoint retained stage 7, Ryder 1, Smoke 2, Loc 1, tutorial 3, 11 passes, 11 progress and 41 respect. Both probe pages reported no subsystem faults. A reload without exceptions is insufficient to detect S01–S06.

### Vehicles, scripts and camera

| ID | Priority | Reproduction and actual result | Source and expected result |
|---|---|---|---|
| V01 | High | In a fresh session, enable reward 91 and seat the player as driver in model 420. After more than two simulated seconds the flag was active, the taxi occupied and nitro still uninstalled. | [WorldCar](../../../src/simulation/WorldCar.ts#L1068) checks the all-cars option. [PC Automobile](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Entity/Vehicle/Automobile.cpp#L420-L430) also handles the separate earned taxi effect. Verify both taxi models, then a regular car as the negative control. Independent of S05. |
| V02 | Medium | Enter a parked car with F. During door opening `pedCarInUse(1)` returned −1, then 1024 after seating. | [ScmMission](../../../src/simulation/ScmMission.ts#L1869) checks current occupancy. [PC CharacterCommands](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Scripts/Commands/CharacterCommands.cpp#L3184-L3195) also resolves the driver or passenger entry target. [Rechecked MAIN at 66905 through cancellation, retry and exit](doors-and-vehicles.md#v02--what-the-script-can-see-during-entry). |
| V03 | Medium | Give a flagged model 596 a horizontal speed of 5. Enable police back-off and call the world stop hook in the same task. Speed remained 5. | [Both ignore commands](../../../src/engine/ScmGameCommands.ts#L908) call an [empty host hook](../../../src/main.ts#L10521). [PC World](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/World.cpp#L1630-L1636) clears movement immediately. [Both commands now stop the flagged car in the same frame](doors-and-vehicles.md#v03--the-missing-stop). |
| V04 | Medium | Model 420 returned ready before the probe requested it. Whether the asset was already resident was uncontrolled. | At baseline the mission adapter accepted an unrequested model. [Cold and delayed checks](character-loads.md) now cover vehicles and pedestrians. [Named objects and shop model variables](scene-loading.md) also have coverage. The remaining 33 variable sites were outside these probes. |
| C01 | Medium | Apply the simple camera event from `2-INTRO@281153`. Duration 20 seconds, intensity 3. After one second the renderer's remaining force was zero. | [ScmCamera](../../../src/engine/ScmCamera.ts#L153) stores a separate interval and intensity. [Rendering](../../../src/main.ts#L4288) reads the ordinary decay path. Compare [PC camera processing](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Camera.cpp#L1691-L1693). Verify simple and ordinary shakes separately. |

### Installed app updates

| ID | Priority | Evidence | Expected check |
|---|---|---|---|
| W01 | High, fixed | Two minimal builds in a fresh Chrome profile reproduced an offline HTTP 200 with build A's page and manifest after B had activated. | [The worker](../../../scripts/serviceWorker.mjs#L29) now serves B for both. The open A tab still fetches its deferred A chunk. An incomplete installation no longer displaces the previous complete cache during cleanup. |
| W02 | Medium, policy choice | With the same caches available an online HTTP 503 returned the outage page. | Fallback handles a rejected fetch. Decide which temporary server failures should also use the last successful response. Test navigation and game data separately, preserving legitimate errors. |

Run `node scripts/research/gameplay-audit.mjs --update` for the [two-tab check](../../../scripts/research/gameplay-audit.mjs#L431). The test server runs on its own loopback port. A successful online visit can show a new release immediately. Until installation finishes, the offline menu stays paired with its own scripts. The [worker tests](../../../tests/service-worker.test.ts) also cover a stale HTTP cache, cached touch controls under `play/` and a failed download between releases.

[Versioning](../../../scripts/serviceWorker.mjs#L8) used to consider only URL names. The [production build](../../../vite.config.ts#L55) now includes the emitted HTML and seven public files by content. Scripts, styles and WebAssembly already have hashes in their names. At `bf1a0bf8`, a check against all 66 emitted shell paths reproduced `66af3be466ea5098` from the files on disk. Changing only the words “New Game” in memory produced `b7bb8d4712e17f05`.

## Further gaps from source inspection

These have source evidence or explicit implementation limits. Player-visible severity and reachability vary. The command table supplies finer-grained checks for related paths.

| ID | Area | Evidence and next test |
|---|---|---|
| G01 | Campaign resume | [Capture](../../../src/simulation/introCheckpoint.ts#L155) originally rejected Sweet progress above 7 or a nonzero global 456. [Both early CRASH passes now reload](crash-checkpoints.md). [Three later passes now reload](territory-checkpoints.md). [The Green Sabre and Badlands now reload](angel-pine.md). Later campaign saves remain open. The [UI warns the player](../../../src/main.ts#L2260) when full story resume is unavailable. Flight school has a separate path. |
| G02 | Territory and time | [Progression](../../../src/simulation/Progression.ts#L379) stores visited zones and selected unlocks. [District strengths and the attack timer now reload](territory-checkpoints.md). [The first house save](first-house-save.md) keeps the calendar and weekday. Compare live events and maximum wanted level before and after reload with [PC zones](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/TheZones.cpp#L375-L414), [war state](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/GangWarsSaveStructure.cpp#L6-L34) and [simple variables](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/SimpleVariablesSaveStructure.cpp#L53-L85). Reconstructed milestones can mask losses. |
| G03 | Script termination | [Runtime](../../../src/engine/ScmRuntime.ts#L227) can retire a thread on an unsupported variant or error while MAIN continues. A registered command can still fail on a particular actor or vehicle. Record thread, operands, objective and cleanup in replays. |
| G04 | Trains | [Rail model](../../../src/simulation/nativeTrain.ts#L12) lacks player train controls, passenger behavior, collision reactions and derailment. Station state changes alone do not establish boardability. Compare [PC Train](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Entity/Vehicle/Train.cpp#L459-L493). |
| G05 | Road traffic | [Fixed the five-metre assumption](traffic-rechecks.md) and tested a bus and a compact on a short link. [Highway creation](../../../src/simulation/nativeCarCreationCoors.ts#L15) omits the corresponding population mix change. |
| G06 | Traffic reactions | [Collision handling](../../../src/simulation/WorldTraffic.ts#L926) only applies the driver's reaction to player-sourced impacts. Compare two AI cars in the same event. |
| G07 | Flight and bikes | [Aircraft ground handling](../../../src/simulation/WorldPlane.ts#L701) has separate wheel grip, braking and steering. [Bike fork](../../../src/simulation/WorldBike.ts#L268) omits steering and stand rotation. Check taxiing, turning and parking. |
| G08 | Movement | [Passenger exit](../../../src/main.ts#L1190) places the player beside the car without the clip. [Dive entry](../../../src/simulation/nativeSwim.ts#L89) omits a vertical adjustment. Compare frame timing and final position. |
| G09 | Radio and stereo | [Radio manager](../../../src/audio/native/NativeRadioTrackManager.ts#L11) excludes normal music packs and talk-show selection. [Stereo EQ](../../../src/audio/native/vehicleRadio.ts#L11) is absent. Emergency audio and mission audio are separate. This includes a documented [asset distribution decision](../../ASSETS.md). |
| G10 | Rendering | [Finish checkpoints](../../../src/world/nativeCheckpoints.ts#L81) omit the chequered flag. [Traffic lights](../../../src/world/nativeTrafficLightCoronas.ts#L34) omit the mobile FX quality gate. [Cutscene repeated clips](../../../src/render/CutscenePlayer.ts#L144) are unsupported, with no known shipped trigger. |
| G11 | Import limits | [Skins](../../../src/assets/skin.ts#L48) reject split remaps, [textures](../../../src/assets/txd.ts#L15) reject non-D3D9, cube and 4-bit formats, [COL](../../../src/assets/col.ts#L32) rejects suspension lines, [DFF](../../../src/assets/dff.ts#L111) rejects native geometry and [IMG](../../../src/assets/img.ts#L27) rejects packed entries. These are explicit format limits. No shipped asset failure is inferred. |

## Coverage and references

* The target is PC 1.0 as described in [the project checklist](../../GAPS_CHECKLIST.md). [gta-reversed at 7beed6d](https://github.com/gta-reversed/gta-reversed/tree/7beed6d04dc4a113dcce06e096c1d432882896de) is an incomplete reconstruction. [Google61's iOS bundle at 67f70cb](https://github.com/Google61/gta3sa.app/tree/67f70cb72eb207aeca650ea9e8c10b0e7dda166a) contains a compiled 2.01 executable. It supplies mobile cross-checks. Neither original game was run side by side.
* The pinned mobile executable SHA-256 was `9bc5884cc0f671ad426b2d8143ec3db3a88c78ab756685ed4352af7a08471e78`. Regenerated scanner and radio tables matched the project copies byte for byte, including 194 areas, 21 crimes, 46 vehicle categories, 128 colors, 188 music tracks, 12 stations and 15 banned runs. Table agreement alone says nothing about playback or scheduling.
* The source scan enumerated 829 tracked files under `src` with 113,431 lines. Rolldown parsed all 827 TypeScript files and traversed 16,853 function nodes including callbacks. Both CSS files were inventoried. Scanning comments for implementation qualifiers yielded 236 ranges. Direct property reads were compared with writes to select candidates for tracing. Computed keys, external APIs and shared names make that heuristic unsuitable for counting defects.
* A fresh [SCM census](../../../scripts/port/census.mjs) decoded MAIN, 135 numbered blocks and 78 of 79 streamed entries. The eight-byte `aaa.scm` entry failed decoding and is excluded. Among 416,669 instructions, 1,570 distinct commands included 153 core, 26 native no-ops, 1,354 classified faithful by heuristic, 35 authored, one silent callback and one skipped command. Zero missing dispatch entries were found in that decoded set. The 89 extra reviewed handlers illustrate why this cannot establish behavior parity.
* The [engine census](../../port/ENGINE_CENSUS.md) method counted 8,732 hooked PC functions in this checkout, 8,476 treated as reversed and 1,793 of those cited locally. Citation counts measure traceability only. A missing citation does not establish missing code.
* Type checking passed. Vitest reported 19,711 passed and 51 skipped across 947 files. A fresh production build served at `/web-gta/` passed launch, walking, driving, waypoint, pause and resume, clean campaign start, eight save slots, save and resume, aiming and single-build offline launch with no page or request failures. [Browser run details](browser.md) cover the separate development suite.

## December 15 verification

[Opening and Angel Pine checkpoints](angel-pine.md) passed 54 save and startup cases plus the separate opening runs and production checks. The full unit run passed 20,012 with 51 skipped.

The [Ryder and shop recheck](food-menus.md#verification) passed 19,998 unit tests with 51 skipped, 37 targeted browser cases and a separate assisted mission replay after the area transfer fix.

The [earlier core rechecks](core-rechecks.md) supersede the two mission 102 failures described above. The counts below refer to that earlier run.

* TypeScript and the production build passed. Vite still warned about large chunks and modules imported both statically and dynamically. Vitest reported 19,741 passed and 51 skipped across 951 files. The visible-height test caught a new use of `vh` in the message spacing. The final rule uses the HUD's own height. All [14 message comparisons](mission-rechecks.md) remained clear after that correction.
* Of 48 targeted browser cases for saving, mission entry, jumping, doors, taxi rewards and opening controls, 45 passed on the first run. One test only applies when interiors are absent. The [touch setup](mission-rechecks.md) needed to leave the house before approaching the contact and passed after correction. The Ganton gym visitor timed out after 12 seconds and passed on an unchanged rerun. Treat it as intermittent.
* A separate, overlapping group of 11 browser cases passed without retries, including mission interruption, jumping, opening input, display styles, seated arrest and phone controls after death. These targeted runs do not resolve every [baseline browser failure](browser.md).
* [Ryder and Tagging Up Turf](shop-rechecks.md) passed the assisted save checks twice each. The second long run logged a [rooftop obstruction](tagging-rechecks.md#the-rooftop-warning) after a scripted placement. [The first BMX ride](opening-rechecks.md#the-first-ride) still needs an unassisted full run, including recovery when a companion loses the bike. Phone measurements used Chrome emulation.

## Reproduction

From the project root with the usual local assets and dependencies, start a fresh Vite server in one terminal and run the probes in a second terminal.

~~~sh
npm run dev -- --port 5298 --strictPort
~~~

~~~sh
node scripts/research/gameplay-audit.mjs 5298
node scripts/research/gameplay-audit.mjs --logic
~~~

The first command in the second terminal also runs the logic probes. The second command is available for a shorter run without Chrome. Set `PW_CHROMIUM_EXECUTABLE` to use a local Chromium binary. The browser uses temporary contexts and writes screenshots, `observed.json` and `race.json` under `artifacts/gameplay-audit/`. The offline test uses a separate temporary server. Compare logged values to the tables above. A zero exit means the diagnostic completed, even when a discrepancy was found.

For the [script index](sites.tsv), offsets are decimal bytes in `main.scm` or local to the named `script.img` member. Numbered names use the header index and first SCRIPT_NAME. Use [the game decoder](../../../src/assets/scm.ts) to examine parameters and the surrounding branch. The census can be repeated with a local checkout of the pinned PC source.

~~~sh
node scripts/port/census.mjs --offline --ref /path/to/gta-reversed --out artifacts/gameplay-audit
node scripts/research/gameplay-index.mjs
~~~

Before claiming completion, replay the remaining campaign and optional branches with ordinary controls, compare equivalent PC traces, repeat cold and warm streaming transitions and test physical mobile devices. The most useful immediate regression is a single save and reload test that verifies cash, wardrobe, purchases, stats, earned flags and story conditions together.
