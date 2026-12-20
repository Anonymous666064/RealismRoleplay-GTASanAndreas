# Opening story and recovery tests

December 17–18, 2026 · [Gameplay audit](README.md) · [Earlier opening checks](first-session-reliability.md)

## Five-hour result

One 667 × 375 Chrome touch session started at New Game and passed ten missions without a story skip. The game clock crossed 18,000 seconds on the walk home from the hospital. The player had $0 and 37 respect. This measures elapsed simulation time including retries and idle time during debugging. The browser loaded corrections to individual methods during play. No checkpoint was imported into this run and no mission was selected through a developer shortcut.

| Milestone | Elapsed game time | What the run showed |
|---|---:|---|
| Opening ride | 0h 12m | All four opening scenes and the alley ride completed |
| Ryder | 0h 18m | The haircut and meal left $298 |
| Tagging Up Turf | 0h 36m | The player returned after arrest and covered all six tags |
| Cleaning the Hood | 1h 04m | The interior exit worked after a death and replay |
| Drive-Thru | 1h 19m | The chase ended and the crew returned |
| Nines and AKs | 1h 38m | The player finished the range and bought a tank top |
| Drive-By | 2h 18m | The garage repaired the car and cleared two stars |
| Sweet’s Girl | 2h 58m | The rescue and drive home completed |
| Cesar Vialpando | 3h 09m | The contest ended and the player could walk away |
| Home Invasion | 4h 23m | Three crates reached the lockup |
| Five-hour mark | 5h 00m | OG Loc and Catalyst remained open |

The tests use touch events for play and read positions and script variables to choose inputs. This gives precise aim and timing. It cannot establish human difficulty, visual fidelity, continuous audible sync or performance on Android. The later clean replays and isolated browser fixtures below have separate clocks.

**What to check next.** Gang drive-bys delivered the fatal hit in three of the last four deaths in the continuous session. The first Catalyst attempt lost 98.22 health to 15 hits in 9.65 seconds during pursuit. The damage log identifies the shooter. It does not establish a reference hit rate. The continuous session predates the change that suppresses some encounters. A controlled comparison of spawn frequency, accuracy against moving targets and cover is still needed before tuning damage. OG Loc also needs a complete chase and delivery.

At 18,129 seconds the player was back on Grove Street after saving. The exported checkpoint contains 27 attempts, ten passes and 37 respect. The earlier ten-pass save with $341 was retained for separate tests.

## Keeping the opening intact

Two failed downloads of the first scene used to send a new player straight to the next one. The [loader](../../../src/render/CutscenePlayer.ts) now keeps the mission waiting when the scene, a cast member or the audio fails. The game holds its clock and presents a choice. Retry restarts the load. Continuing requires an explicit choice to skip a completely missing scene or play with the available parts. A retry after missing audio refreshes the track list and the file, including when the previous list was valid but stale.

Checking every actor uncovered a dropped prop in the second family scene. The bouquet names both the bone and its numeric tag. The [binding code](../../../src/animation/bind.ts) now accepts a tagged name if the tag identifies a unique frame with the matching name. Literal names and explicit IDs still take precedence. Two later models also have different names in their clips and their exported skeletons. Only those two models use the additional frame aliases.

The [cast check](../../../scripts/research/check-cutscene-cast.mjs) bound and sampled all 805 non-player entries in 147 published scenes at the start, midpoint and end. This included all 212 entries in the 40 scenes checked for the early story. It excludes 146 player slots that depend on the current outfit. It does not load textures, render the results or assess whether the poses look right.

## Getting back to the next objective

At the first police station tutorial a pending call could replace the third instruction. The phone script uses the mission eligibility check. A stationary character met that check even while another script had disabled player control. The [station test](../../../tests/browser/station-call.spec.ts) now observes all four instructions in order, then the answer prompt. Tapping Action starts the call. This is an isolated post-tagging checkpoint with station placement.

The touch button now announces Exit on a vehicle and Enter again on foot. The forklift help uses the Lift widget and its drag directions. A separate 667 × 375 touch run checked entering and leaving the BMX, accelerating, braking, the map and waypoint, pause and resume, jumping and landing. The forklift wording has unit coverage. Physical phones and a screen reader still need testing.

## Two fresh starts

Chrome played both prologue scenes, the police ride and both family scenes. At the last samples the four scene clocks read 22, 79, 100 and 80 seconds. Both runs observed the expected 6, 11, 5 and 6 cast members and the corresponding tracks playing. Each rider finished with $350, one attempt, one pass, three respect points and story stage 1. No previous progress was loaded.

| Touch viewport | Opening conditions | First pass on the game clock | Health left | Damage events |
| --- | --- | --- | --- | --- |
| 844 × 390 | Two failed scene requests, 1.5 seconds held, manual Retry | 12 min 23 s | 52.74 | 9 |
| 667 × 375 | Normal loading, maximum button size | 12 min 17 s | 46.14 | 10 |

The larger layout lost its rider at 571.58 seconds and regained the bike at 575.62 seconds using touch. Both cleared the skatepark and the fence. Neither run gained a wanted star. These observations leave the failure and retry paths, a missed rendezvous and the experience of finding the route unaided open.

Both players walked into the house. The compact player walked through the hall to the save disc, chose Slot 1, reloaded the page and used Load Game. The restored player was inside with the same $350, one pass, one attempt, three respect points, tutorial state 2 and last passed mission INTRO_1. The driver had to walk around the plant beside the staircase. A straight walk into it was a route error.

After leaving the house, both players answered the first call. The call prompt cleared before Ryder started. The uninterrupted run reached the mission at 790.77 game seconds and the compact run at 45.57 seconds on the new clock after reload. Both still had one pass, three respect points and $350, with the attempt count now two.

## Ryder and returning control

The first uninterrupted trip reached the barber and pizza shop. There were three distinct problems.

* The marker instruction could remain under the price list. The HUD now retires the two directions when the counter takes over. It leaves the message history and any new feedback intact. In the compact replay the barber direction appeared at the entrance, then disappeared at the chair while the instruction was still in the script queue.
* The restaurant still showed Back and Select after payment. Tapping Back immediately did nothing. The input layer kept the last half-second of button reads, even after the script had stopped listening for them. A purchase now discards those two old reads. The controls return when the shop requests them again.
* After paying $50 for the haircut and $2 for the meal, the player reached the street with $298 and 72.74 health, up from 52.74. The stick moved but the character remained at (2101.47, −1806.45). The game reported player control enabled, no terrain hold and no freeze. A stand-still command was still active after more than 40 game seconds. The restaurant exit issues a zero-duration placement hold and then hands back control. The [player task manager](../../../src/simulation/playerScriptTasks.ts) now ends that direct hold on the handoff. Timed waits, explicit indefinite waits, sequences and NPCs keep their previous behavior.

The [isolated shop regression](../../../tests/browser/shop-handoff.spec.ts) checks direction visibility, preserved feedback and movement by touch after the control handoff. The original player was left in place when the blocker was diagnosed. Replays start from the earned Slot 1 or from New Game.

The compact continuation used the save actually earned in the house, opened in a fresh 667 × 375 browser context. After the $2 meal, Back was absent at the first payment sample and returned 1.07 game seconds later. One tap then worked. The player walked more than ten metres in the first 2.5 seconds outside, got into the truck and drove home. The truck retained 1,000 health and the passenger was aboard at every sampled point on the two drives. The mission ended with $298, two passes, six respect points, stage 2 and Sweet available. The next contact started the tagging mission. Steering selection and the way around the parked truck required adjustments to the research driver. These observations use real touch events and a known route, with no scene skip, teleport or artificial pass.

## Continuous run through Ryder and a failed tagging attempt

On an 844 × 390 viewport, two failed requests for the prologue were followed by a tap on Retry. This run stayed in the same browser from New Game through the chase, the house, the phone call, the haircut, the meal, the drive home and the start of Sweet’s first job. At 1,120.33 game seconds the player had $298, 69.71 health, two passes, six respect points and stage 2. Ryder was aboard in every driving sample (499 outbound and 643 returning). The truck retained 1,000 health. This run walked around the car manually to reach the driver’s door during the next mission.

The compact continuation showed why that detour mattered. From the passenger side, Enter opened the door, found a protected passenger, closed the door and left the player outside. The [entry logic](../../../src/simulation/CarEntry.ts) now avoids that seat when the driver’s seat is free. The approach follows both corners at the nearer end of the vehicle and measures remaining walking distance around it. The [browser test](../../../tests/browser/car-entry.spec.ts) covers three approach angles and an obstructed driver’s door. These checks use an isolated vehicle. Both live browsers had loaded the earlier code.

Both players watched the demonstration, covered the first two walls, drove to the second neighborhood and reached four tags including the demonstration. Standing in front of the fourth wall was insufficient. On the larger screen the counter stayed at three until an upward camera drag changed the spray trajectory. On both attempts the player died near the guarded wall. The larger run recorded gunfire reducing health from 69.71 to 20.21 during the first neighborhood’s walking sections, followed by more hits in the second neighborhood. The scripts lower local gang strength during the job. The zone reader consults live script values, but the frequency and accuracy of attacks have yet to be compared with the mobile game.

After the hospital tutorial, both players had 100 health, $198, two passes, three painted tags, no spray can and an available Sweet marker. The compact player walked back to the marker and started the job again. A street conversation on the way exposed reversed Yes and No instructions. The [text generator](../../../scripts/content/touch-text.mjs) now accounts for the touch sentence listing the positive response first. The [regression test](../../../tests/touch-gxt-text.test.ts) checks the actual words paired with each button.

A separate New Game run reached the first family scene with only 25.42 health. After boarding the bike, the player waited 110 game seconds. The blue marker prompt gave a distance of 150 metres and the mission remained active. The player resumed riding and died before the midpoint. This run ended at zero health and cannot establish what happened on recovery.

## Delayed departure and mission retries

Another compact New Game run boarded the bike at 514.35 seconds and waited 52 game seconds. The instruction to meet Sweet appeared at 531.68 seconds with 150 metres remaining. The player followed the route through the midpoint and regained control at home at 782.82 seconds with 28.39 health, stage 1, one pass and no stars. Use `--wait-for-group=52` with the compact full replay to repeat this case.

The delayed run continued from the house through both purchases and the drive home. The $2 meal raised health from 28.39 to 48.39. At 1,163.63 seconds Ryder had passed once, bringing the totals to $298, two passes and six respect points. Ryder was aboard for all 577 outbound and 769 return driving samples. The truck’s health fell from 1,000 to 995.88 on the way home. The game recorded no unsupported instructions or subsystem faults.

Both hospital returns reached Sweet again on foot and played his scene again. During the compact retry traffic moved the marked car while the player was painting. Enter picked a different car twice. Walking to the current driver’s door worked. The touch button now exposes the vehicle name as its accessible description. The [selection test](../../../tests/browser/vehicle-choice.spec.ts) checks the name when walking between a car and a bicycle.

Spraying the guards on the compact retry led to a second loss. On the larger screen the player approached from farther south and reached paint level 112 of 255 on the guarded wall before an arrest. After the station lesson the player had $98, no stars, no spray can, three finished tags, two passes and an available Sweet marker. No mission pass was credited.

Reviewing that encounter exposed a separate problem. Spray from a non-player character could cause the player to receive a crime report. The [weapon system](../../../src/weapons/WeaponSystem.ts) now passes the owner through to the damage handler. [Tests](../../../tests/foot-ped-crime.test.ts) cover the spray can and extinguisher, including an NPC whose collider handle is zero. This change leaves the player’s own spray subject to the usual police response.

## Returning to the walls

The delayed compact run loaded the new entry code. One tap from (2512.2, −1670.3) with Sweet already aboard started the detour to the free door at (2506.7, −1667.3). The player boarded the marked car and drove away with Sweet. The player completed four tags, then died before reaching the guards. Six hits from three distinct attackers followed the meal. Health fell by 8.25 on each of the first five hits. The sixth exhausted the remaining 7.14. The hospital restored control and the player walked back to Sweet and started the job again.

On the larger layout, the player walked from the police station to Sweet, replayed the full scene, repeated the demonstration and reached the guards with 94.75 health. Approaching from the south, aiming just above the default camera angle and holding Fire completed the guarded tag. The game recorded five finished tags and switched to the alley objective. One star remained. The player was arrested again on the way to the alley and returned to the station with $0. The replay paused between movement commands, leaving the player exposed. This run does not establish the difficulty of a continuous escape.

## Stationary movement and competing recovery events

In the compact run the player reached the guarded wall again with 91.75 health. While holding Fire the player moved out of range. On a later approach the player moved about 2.6 metres laterally in three seconds while spraying. This is also a risk when trying to hold aim in other encounters.

The [movement tests](../../../tests/character-movement.test.ts) isolate an unintended contribution from the physics controller. During the downward ground check, another pedestrian’s moving capsule carried an idle player 0.317 metres in 20 frames. The shop interaction already excluded walkers from that check. The [simulation](../../../src/simulation/Simulation.ts) now applies that exclusion whenever the player is grounded with zero horizontal movement requested and no jump. Walking into a pedestrian still blocks movement. Knockback, animation motion and vehicle motion keep their own contributions. This test isolates the ground check. It does not attribute every displacement during combat to it.

An arrest on the compact run also coincided with zero health. The game waits for the death animation to complete or time out before it starts the hospital sequence. An arrest can already have started. A [game logic check](../../../tests/native-game-logic.test.ts) verified that an arrest in progress still charges once and restarts once even if the death condition becomes true during the fade. The timing relative to the mobile game is unverified.

## Checks after the movement fix

The first fresh player hit a pedestrian on the original BMX. The incident log recorded a vehicle collision report at 267.43 seconds and a wanted star at 267.92 seconds. The arrest occurred before the family scene and the station tutorial started with zero passes. The second fresh player reached the family scenes at full health. Thirteen hits on the first leg from 540.35 to 549.45 seconds reduced health to 33.93. The player died on the final straight. The hospital tutorial played through and control returned at 703.68 seconds with 100 health, stage 0 and no pass. These runs are failures for the uninterrupted route.

The saved run returned from the restaurant and passed Ryder at 425.23 seconds after loading Slot 1. The research driver needed to walk around a chair in the restaurant. At the guarded wall the player held position while firing and painted the fifth tag. A pause between commands allowed police to catch up. On the next attempt the driver kept firing while spray struck the guards, then ran to the alley without a pause. Five tags were complete and the first climbing instruction appeared at the fence at 1,247.38 seconds. Police arrived with the player down to 14.86 health. The arrest came before the jump.

## A complete tagging mission after arrest

The third compact New Game run on the updated build kept the original BMX after a dismount and remount. It finished the opening at 744.00 game seconds with 41.59 health. It then went through the house, answered the phone, bought the $50 haircut and $2 meal, and returned with Ryder at 1,103.93 seconds. Health rose to 61.59, cash fell to $298 and respect reached six. Both drives kept Ryder aboard.

The fifth tag was complete at 1,390.27 seconds. An arrest on the way to the alley cost $100. The station tutorial ran, the first three tags remained complete, and the player ran back to the contact on foot. The retry played the opening scene again. The player reached the alley at 2,050.68 seconds with one star and 77.23 health. Both fences and the low ledge were passable. The first jump at the roof failed. The player stepped back, faced the wall and held Jump, reached the roof, painted the sixth tag, watched the pickup and drove home.

| Run | Tagging pass on the game clock | Health | Cash | Respect | Wanted |
| --- | --- | --- | --- | --- | --- |
| New Game with one arrest | 36 min 33 s | 72.28 | $398 | 9 | 0 |
| Slot 1 with earlier failures and time spent testing the climb | 52 min 11 s after reload | 86.50 | $200 | 9 | 0 |

Both runs recorded three passes, last mission `SWEET_1`, a $200 increase and six tags at 255 coverage. The fresh player answered the call. The final observed phone line was `MHRZ01N` at 2,238.60 seconds, followed by `SWEET1B` at 2,239.67 seconds. On the saved run the call went unanswered. The contact became usable again when the prompt expired.

The grab check can succeed before the jump begins and fail by takeoff because the animation carries the player forward. The successful launches started about 1.5 metres from the roof edge. These observations guided the touch driver. They do not establish that game physics should change. These runs used additional touch commands in the same live browsers to recover and refine the route. Neither is evidence of an unattended pass.

## Cleaning the Hood and the blocked exit

The two browsers observed 11 cast members and audio track 740 during the opening, then six cast members and track 741 at the house. The last sampled scene times were 60.37 and 82.60 seconds on the saved route, 60.40 and 82.63 seconds on the fresh route. The fresh player regained control outside the house at 2,432.60 seconds. Both players crossed the picket fence, completed the street fight, waited through the conversation and walked to the next marker. The blip in the yard and the yellow doorway are about four metres apart. Walking to the blip alone does not enter the building.

Both reached area 5. The first indoor test waited for the script address to increase past the dialogue. The script actually returned to an earlier loop when it handed control back. Both players stood still under attack. This invalidates the first attempts as tests of combat difficulty. The fresh player died, watched the hospital tutorial and returned outside with 103 health, $298, no spray ammunition and three passes. The saved player survived and cleared the remaining opponent after input resumed.

The saved player then stayed trapped at the interior exit. A collision query identified the low sphere of the fallen pedestrian in mission local 64 next to the wall. The player requested 8.76 cm of movement per frame towards the door and moved zero. Trying the other directions and jumping also failed. The [regression test](../../../tests/character-movement.test.ts) uses the measured horizontal separation and a wall. Before the fix, 45 frames of walking moved the player less than a micrometre along the requested axis. The [movement filter](../../../src/simulation/Simulation.ts) now lets the player step over a pedestrian's fallen collision shape. It leaves the collider enabled for other queries and preserves the standing capsule.

To check the same trapped position, the running test browser loaded the updated simulation module. The only changed prototype method was `moveCharacter`. Replacing that method and repeating the same touch walk took the player from the corner to the street with Ryder in 1.73 game seconds. The test did not relocate the player or change the mission, health or inventory. This is a live code reload during a saved run.

### Recovery and fourth pass

On the saved route the driver continued home after the `SW1B_H` warning. Ryder was still by the yard, 331 metres away. Walking into the marker alone did not complete the mission. The script sets a friendly blip on him and removes him from the group. Returning to within ten metres rejoined him and restored the objective. Walking home together gave four passes, last mission `SWEET1B`, 12 respect, $200 and no stars. The postponed call rang again and played from `MHRZ01A` to `MHRZ01N`. Saving in an empty second slot, reloading the page and choosing Slot 2 restored four passes, 12 respect and $200. Health went from 25.78 to 107. Drive-Thru started at the contact.

The fresh player got stuck by boxes on the return from hospital. Jumping and going around the obstruction worked. The player took damage on the way back and started the retry with 61.16 health. Both scenes played again. The player fought unarmed in the yard and picked up the bat. The revised driver waited for the indoor dialogue and the return of player control. The player cleared the fight with 56.21 health and left without being trapped at the exit. This browser still had the pre-fix movement code. The driver waited for Ryder when he fell behind. They got home together.

At **1 h 04 min 18 s** on the fresh game clock the fourth pass was recorded with $298, 12 respect and no wanted stars. This time includes failures, retries and pauses. The player saved to an empty second slot and continued to Drive-Thru without reloading. Saving restored health to 103. The first scene played and all three passengers boarded. The fresh and reloaded routes used separate isolated browser profiles.

## Drive-Thru and the gym call

Both players watched the mission opening and the restaurant scene. The fresh player saw six cast members, track 742 and a last sample at 31.30 seconds in the first scene. The restaurant scene had nine cast members, track 743 and a last sample at 83.23 seconds. All three passengers rode to the restaurant. The initial test turned south too early, first onto a blocked stretch and then beneath an elevated road. The working route went farther west to the surface intersection, then south and east. The test driver used reverse and touch steering to recover.

The passengers engaged the fleeing car while the test drove. The fresh chase lasted 35.40 game seconds, the reloaded chase 14.30 seconds. Both reached the return instruction. The pursuit ended on different streets. An eastward return route ran into a building, so both drivers went back west to the northbound street. Each then drove to the family marker, watched the drop-off and continued with Smoke in the same vehicle. Both entered the driveway from the south after backing up.

| Run | Fifth pass on the current clock | Health | Cash | Respect | Wanted |
| --- | --- | --- | --- | --- | --- |
| New Game without reload | 1 h 19 min 54 s | 103 | $500 | 17 | 0 |
| Reloaded Slot 2 | 17 min 36 s | 107 | $400 | 17 | 0 |

Both recorded `SWEET_3`. The fresh player gained $2 while leaving Grove Street before the $200 reward. The cause of that earlier change is unverified. After exiting the car the fresh player took Sweet's call, saw the gym and dumbbell instructions and regained control outside Smoke's house. No skip input, test relocation, mission dispatch or automatic combat fixture was used for this New Game run. The test data include idle time between actions. A separate staged regression suite deliberately includes a skipped cutscene and does not count toward this route.

## Driver door after the fifth pass

Both players returned to the house after the gym call, saved the fifth pass in Slot 3 and walked back to the contact without reloading. Both saw the opening scene of Nines and AK's. At the Glendale the Enter button appeared at first, then vanished once Smoke took his seat. Walking up to the driver door and waiting 45 game seconds did not bring it back.

The ground ray at the driver door landed on the street. The foot of the [entry capsule](../../../src/simulation/CarEntry.ts) overlapped the adjacent curb. Probing in 5 mm clearance increments found that 6.5 cm of additional clearance would suffice. The passenger seat was protected, so both doors were rejected. Entry now allows a 20 cm step at the feet while keeping the same head height and width. Exit and passenger clearance are unchanged.

The [browser test](../../../tests/browser/car-entry.spec.ts) rejected both a 17 cm curb and a wall before the change. It now admits the curb and rejects the wall. In both live sessions I loaded only the three changed vehicle entry methods into the running page. The button returned and a touch seated the player with Smoke still aboard. Neither session is an uninterrupted test of a single final build.

## Touch aiming at the range

Both sessions played the opening scene with 16 cast members and track 744 through 50.4 seconds, then the range scene with five cast members and track 745 through 38.8 seconds. After the demonstration the tutorial asked the player to press Aim. The mission had marked the bottle as targetable. The list sent to the touch aiming system included only pedestrians and riders. In the saved game, tapping Aim left the crosshair on the ground.

I loaded the [target collection](../../../src/simulation/ScriptObjectViews.ts) and [weapon integration](../../../src/weapons/WeaponSystem.ts) into both sessions. The new list includes collidable, visible, live props that the mission explicitly marks in the current area. It uses the transformed collision centre and the same angle, distance and sight checks as other targets. The crosshair moved to the bottle without a second tap. The separate [object regression](../../../tests/browser/script-object-collision.spec.ts) first returned no target. It now follows a moving object, loses it when collision is disabled, picks it up when collision returns and drops it after destruction.

Both players cleared the single bottle, three standing targets and five crouching targets. A swipe switched the lock in both directions. The old hint said to use WEAPON and the manual lesson said to hold Aim. The [touch wording](../../../src/assets/gxt.ts) now describes swiping and tapping. Both sessions used camera drags and Fire for the manual lesson. The test driver measured the projected fuel cap to guide those drags. This tests the controls and mission response, not how easily a player can see the cap. The game then played the conversation, put both characters in the car and indicated the drive home.

## Clothing, the sixth pass and Slot 4

The call continued while the player walked toward Binco. The camera introduced the shop outside, then showed the changing room and wardrobe help inside. Two paths succeeded.

| Route | Sixth pass on this clock | Balance | Respect | Wanted |
| --- | --- | --- | --- | --- |
| New Game, bought Black Tank | 1 h 38 min 27 s | $490 | 21 | 0 |
| Slot 2 continuation, left without buying | 33 min 22 s | $400 | 21 | 0 |

The purchase took $10 once, recorded $10 of clothing spend and left the new texture key equipped. The preview and receipt still showed the white top. The appearance cache had ignored the torso, and the local publication includes just the white tank texture. The [appearance code](../../../src/assets/playerAppearance.ts) now treats the black tank as a distinct body material. It darkens the shared garment layer before combining it with skin in [both body builds](../../../src/assets/readPlayerBaseBody.ts). This approximates the colour. Other unavailable clothing models and textures remain a gap. A [browser test](../../../tests/browser/player-hair.spec.ts) checked the live material and restoration on cancel. A separate unit test keeps a haircut through the change.

The fresh player returned on foot and saved in Slot 4. A separate browser with the updated code loaded this same slot through the menu. The $490 balance, $10 fashion spend and worn item were present. The dark tank was visible in the house and the following Drive-By scene. Both the continuous and restored routes boarded with all three companions. The earlier New Game browser was still on the old appearance code.

## Drive-By attempts

The first two attempts played the scene with four cast members and track 746 through 39.36 seconds. The Greenwood started at 1,450 health. In the fresh run the three passengers cleared the first two groups, then a member of the third ran west. Driving after him advanced the objective. The fourth group scattered in the park. Driving over the bridge and back along the south side cleared the group and triggered two wanted stars. The game reported zero scripted vehicle relocations. Two cruisers blocked the approach near the garage. The car stopped roughly 18 metres short of the marker. Police arrested the player before the garage opened. The game kept six passes and 21 respect. The player appeared outside the station with $290, down $200.

In the restored run the park wall stopped the car. Entering from farther east worked, and the car fit through the pedestrian arch under the bridge. Chasing the last two into the pond lost the companions. The game displayed the reason and kept the pass count at six. Loading Slot 4 again restored $490. The fresh player took the return route from the station on foot.

### A runner who never stopped

On the next restored attempt the last runner in the park was still fleeing 145 metres from his initial threat. The script gave him a 50 metre safety distance and no time limit. The engine had discarded the distance and advanced to the default idle order while keeping the flee timer active. A later order could also terminate the flight immediately.

The [task translator](../../../src/simulation/nativeScriptedPedTasks.ts) retains the threat handle for character targets. [Pedestrian simulation](../../../src/simulation/WorldPedestrians.ts) resolves the threat when the task starts, uses the existing one-second position updates and keeps the sequence on that step until time or distance ends the flight. [Regression tests](../../../tests/scripted-flee.test.ts) exercise both a moving threat and a fixed point. I loaded the three changed pedestrian methods into the continuous run, which retained the older translator and therefore used the fixed starting point. I started a separate browser with both changes and loaded Slot 4 to check the full behavior.

### When the route breaks down

In the first Slot 4 run with the distance fix the park runner stopped near (2032, −1195). He had zero flight time left, with no active flight task. Approaching from the east cleared him. The other remaining character still had an active attack task. Reaching him triggered two stars with all three passengers seated. The car got through the arch, reversed out of a corner and exited the park to the west. A police car then stopped across the garage doorway. Reversing twice could not clear it and an arrest returned the player to the station. There were zero resprays.

On the continuous retry a different actor ended up idle behind a wall near (2146, −1333). The last panic origin was close to a parked car. Vehicle explosions and nearby knockdowns can both cause the engine to send an idle mission actor running for eight seconds. The recording does not identify which happened here. The original mission only assigns the second group’s attack sequence if the other participants and the car are alive at that moment. The [panic checks](../../../tests/scripted-flee.test.ts) now keep idle mission bystanders in place for those two generic reactions. They preserve the reaction of a person directly hit, ambient witnesses and explicit orders.

Getting out beside the car left the objective active. Walking away triggered failure. I walked back and replayed the intro. The continuous browser loaded the two changed explosion methods before departure. The later knockdown change has separate unit coverage. On this attempt the same character had an active shooting order. After the second group the car caught against a driveway wall. Steering under power then reversing freed it, and the passengers cleared the third group. The driver now checks progress toward each waypoint to avoid treating rocking against a wall as forward travel.

### Seventh pass and another checkpoint

The next continuous attempt cleared all four groups. I drove the Greenwood through the arch underneath the bridge and out of the park on the west side. With two stars it took a wider turn into the garage. The car stopped inside with 451.39 health. The game recorded one respray, zero repair spending and zero scripted vehicle relocations. Both stars cleared, the Greenwood reached 1,450 health and all three passengers retained 100 health. The car returned home via the road east of the garage. After the return conversation the game restored control on foot at 8,347.75 seconds on the session clock. SWEET_4 was pass seven, with $790 (up $500), 27 respect (up six), 92.15 health and no stars. I saved to Slot 5 inside the house. A separate load restored the seventh pass, the tank, the respray, the cash and respect. This clock includes route planning, retries and observation time.

## Sweet’s Girl

The arrest had removed the pistol. The court and rear arch led to a pickup with 35 rounds. It gave 35 rounds twice within seconds. The initial map and running script had each registered a copy in the [pickup pool](../../../src/simulation/WorldPickups.ts). The street versions now share a slot, cooldown and removal. Two [pickup tests](../../../tests/pickup-collect.test.ts) failed before the change and passed afterward. I used the previously earned Slot 5 to verify one pickup, 17 loaded and 18 reserve, both near the pickup and back at the court. The continuous browser still had 70 rounds.

The first attempt played sweet5a with two cast members and track 747 past 21 seconds, then the phone call. The nearby Greenwood was locked. Two failed attempts to enter it cost time. Touch now shows the locked-door message after the animation when no other message is showing. An isolated [entry check](../../../tests/browser/car-entry.spec.ts) verifies one notification and restored controls. Running west then east along the bridge reached the fight with four points on Sweet’s meter. Sweet died. I took an unlocked car from the area and drove it back to retry. On the Slot 5 attempt the car trip left 58 points on the meter. The first angle put a lamppost on the crosshair for several shots. The player ran out of ammunition, died and returned outside the hospital with $690.

On the continuous retry three attackers went down. Shots hit the Greenwood directly in front of the player, and health fell from 107 to 24.5 when the car exploded. The walker then kept trying to reach a remaining attacker through the wreck. Moving sideways worked after the mission failed. The player took another car home and used the save disc in Slot 8 to recover health. A second Slot 5 attempt also ended at the hospital.

Touch aim had tested only fixed scenery between the camera and target. [Visibility](../../../src/input/aimVisibility.ts) now checks intervening cars, bikes and boats while allowing the selected occupant's own vehicle. The [physics test](../../../tests/aim-visibility.test.ts) checks that a blocked lock yields to a visible target and a wall still blocks a seated target. This change affects camera assistance only. Players can still manually fire into obstructions. The open playthroughs used the older camera.

### Stuck at the pickup

After replaying the introduction and the call, the continuous player cleared all five attackers with 13.14 health left. Sweet’s meter was at 32. The player answered the callback, re-entered the original Greenwood (772.92 health), reversed to the pickup and waited through the conversation. Both passengers were in the correct car with 100 health each. The car remained stationary with Gas visible and steering and acceleration pressed. The car was still marked as script-driven. Exiting released the car, but the passengers got out and one died before the team could regroup.

At offset 598669 the script issues a straight handbrake for 2,000,000 milliseconds. At 600997 it restores control without clearing that task. Nineteen of the twenty direct player car actions in the mission blocks use this same long stop. The other lasts 600 milliseconds. [Player tasks](../../../src/simulation/playerScriptTasks.ts) now release the direct long stop when control returns. A [regression](../../../tests/player-script-tasks.test.ts) failed on the original code and passed after the change, including a pending stop, repeated handoffs, a short stop, another driving action and a sequence.

The isolated touch aiming checks had one intermittent failure following a surrender pose. The same case passed three consecutive repeats without changes. The Vite server retained the old main module across page reloads. I restarted the Slot 5 server before checking the new visibility code in the story. The continuous browser loaded the corrected handoff method before the next attempt, without replacing the world or changing the player's save.

### Eighth pass from the earned Slot 5

The restarted browser collected 35 pistol rounds, played sweet5a and the call, and approached from the north. Leaving the car at (2767, −1938) kept it out of the crossfire. Moving past the low wall gave a clear shot at the last attacker on the stairs. The five attackers went down with six rounds left, Sweet’s meter at 44 and the player at 22.85 health. After the callback, both passengers boarded with 100 health. The handbrake was active during boarding and released with control. The car moved about 20 metres in the following 2.53 seconds.

The player drove back with both passengers, waited through the final exchange and received SWEET_5 at 366.0 seconds since the load. The result was eight passes, 34 respect, $790, no wanted level and no vehicle recoveries. Slot 6 was saved at home. A separate continuous retry ran into vehicles left in the street and ran out of time with one attacker remaining.

### Eighth pass without reloading

The continuous retry took a Sentinel back to the start, replayed the scene and call and left the car farther north. The player finished the fight with two pistol rounds left. The callback ran and both passengers boarded with 100 health. The handbrake released, the trip home completed, and the final exchange played through SWE5_EE. The game recorded SWEET_5 at 10,726.63 seconds (2 h 58 min 47 s, including retries and diagnostic pauses with the game running), with 101.42 health, 34 respect, $790, zero stars and no vehicle recoveries. The player saved in Slot 6, walked outside and started the next mission.

## Cesar Vialpando

On the checkpoint branch, sweet6a played with six cast members and track 748. The new objective sent the player to Willowfield. The Greenwood near the street was available for that trip.

The garage demonstration handed over the Savanna. Reversing it into MODLAST opened the upgrade menu. Both of the first two designs showed “Paintjob -1” in the purchase view. CARMOD sets the item number at offset 24268 and fills the separate cost column at 24298. [Column insertion](../../../src/engine/ScmMenus.ts) reset numbers in every column. The [test](../../../tests/scm-menus.test.ts) used to require this and now checks the two columns independently. It failed before the change. After loading the new method in the running shop, I backed out and previewed both choices again. The purchase view showed Paintjob 1 and Paintjob 2, each priced at $500. Buying the second design reduced cash from $790 to $290. The car retained that design leaving the menu.

The first trip to Unity Station ended with one star. The Savanna was stuck on the turn near (2411, −1971) and lost enough health to explode. The mission failed and the player died. The next test loaded Slot 6 at the house and replayed the opening.

### Ninth pass and a blocked handoff

Both runs went north around the traffic on the return trip and reached the station. The wager asked for Jump, Fire and Sprint, but the screen offered driving controls. The brake moved a different input axis. With the corrected buttons both runs raised the $50 stake by one dollar, lowered it again and started the contest. A separate browser check exercises the seated action buttons and hides the steering and pedal overlays during competition. The [touch driver](../../../scripts/research/lowrider-touch.mjs) reads the beat and direction from the running script and drags the hydraulics control. Winning this way proves scoring works with touch. It does not measure how easy the arrows are to read.

The opening played through 57 seconds with six cast members and track 748. Both runs reached 117.5 seconds of the closing scene with seven cast members and track 749. Both received $100, nine passes, SWEET_6, 34 respect, zero stars and no vehicle recoveries. The continuous run reached the pass at 11,399.35 seconds including diagnostic time. Its balance rose from $740 to $741 during the contest and finished at $841. The checkpoint run ended at $840. The source of the extra dollar remains unconfirmed.

Both players were still sitting in midair. Despite the successful mission and enabled controls, the movement stick did nothing. The player task continued a looping seat animation on foot indefinitely. The fix ends interruptible vehicle loops on foot and clears the matching pose. The new test failed before the change. With the updated task methods both players walked away and the checkpoint player took the next call through MCES01P.

### A separate garage failure

A clean Slot 6 replay arrived in a Picador that stopped next to the Savanna. The player moved less than a metre after LOWR_KC. CarEntry reported a blocked approach and the timed task advanced to the seated animation while the player was still outside. The script remained at stage 10, waiting for the driver, through the 205-second test timeout. See `artifacts/gameplay-audit/touch-sweep-c/slot6-clean/tutorial.jpg`. The new regression test saw the sequence advance to step 1 instead of staying at step 0. The fix retries a blocked or expired approach to a usable car under the original deadline. Only a timed script order can invoke the existing fallback. The test now verifies that the deadline is neither skipped nor extended. In a separate browser test a wall obstructed the walk to an accessible seat. The first attempt failed, the approach retried, and the driver was seated at ten seconds. The following Slot 6 replay parked farther away and entered normally.

The Slot 6 replay reached pass nine at 625.58 seconds with $841, walked 12 metres and finished MCES01P by 685.85 seconds. This run used a fresh page without replacing any runtime methods. It predates the follow-up that hides duplicate Look buttons during the contest.

## OG Loc

The continuous player left the station and answered the call in the street. An NPC struck the player repeatedly and health reached zero during MCES01N. The player revived at the hospital with nine passes, 110 health and $741, down $100. The call rang again. On the sidewalk the player took it from MCES01A through MCES01P and went to the next contact. A gang drive-by took 92.4 health on the way there. The damage log attributes all 14 hits to the vehicle shooter. This identifies the source without establishing whether its accuracy matches the original.

SMOKE1A reached 29 seconds with three cast members and track 723. The driver took the Glendale to the police station and SMOKE1B reached 53.26 seconds with six cast members and track 724. All three passengers were in the same vehicle as the driver after the pickup, each at 100 health.

The first chase ended after a crash by the alley. The player got back on, lost the target, rode home and saved Slot 1 with nine passes and $741. The next two attempts lost Smoke on the drive after the pickup. The first of those cars exploded and the hospital charged another $100. On the fourth attempt the drive north via x = 1987 reached the house. After the bell and the full dialogue, the passenger boarded. The bike cleared the alley and reached chase stage 8. Near (1721, −1080) the rider fell and the bike ended up about 29 metres below the rider. The target escaped. The bike impact log reports contact with another model 461 at 13,589,166 ms immediately before the rider fell. It does not establish how the bike reached the lower road.

The fifth attempt lost Smoke at (1814, −1615) before the station pickup. His health went from 100 to unavailable in one 100 ms sampling interval with no car damage. The screenshot shows a pedestrian firing beside the car. The [reference for critical hits](../NPC_CRITICAL_HEADS.md) distinguishes a seated victim from a standing one. An instant kill is possible. The trace does not identify the hit piece.

After another hospital visit a drive-by took 85.8 health from the player on foot. [GangDriveBy](../../../src/simulation/GangDriveBy.ts) checked neither the zero traffic budget before requesting a car nor the everyone-ignore-player flag before shooting. Both [regressions](../../../tests/driveby-player-friendly.test.ts) failed before the change. The spawner now rechecks after loading and the shooter stops firing during protection. The browser attack fixture still sees the crew drive in and fire when allowed. This change preserves the existing accuracy and cooldown. It cannot prevent attacks on an exposed player during ordinary travel.

Two more attempts ended before delivery. A companion died on the drive and another pursuit stopped at a wall near (2633, −1207). OG Loc remained open when the player returned to Ryder. The drive-by change was tested separately and was absent from the original browser.

## Home Invasion

A separate browser loaded Slot 1 through Load Game. The player walked to Ryder, watched RYDER1A, drove the truck to the house, walked inside and carried the first crate back to the truck. The Enter button could name a nearby car even when pressing it would lift a crate. The [touch regression](../../../tests/browser/stealable-crate.spec.ts) checks the action offered before and after lifting one.

The second trip stopped at the kitchen door. The panel stalled at about six degrees. Rapier reported four solver contacts and 2.6 cm of overlap with a fixed box at the hinge. The door already ignored the frame's triangles. The fix identifies hinge boxes and suppresses their solver forces against the swinging door while preserving collision for walkers.

Daylight expired with one crate loaded. After the failure scene the game requested area 0 and put the player back outside, but the terrain remained in area 8. The player fell through the missing street. The window selection now checks height as well as horizontal distance. A [separate browser fixture](../../../tests/browser/interior-swing-door.spec.ts) walks through the kitchen door, then exercises the script's exit coordinates and checks for a grounded player on exterior terrain. This fixture stages the starting room and exit command. It does not count as story progress.

The next run from Slot 1 followed the upstairs route. RYDER1A reached 60.56 seconds with three cast members and track 718. The player carried crates 97, 98 and 96, one from downstairs and two from upstairs. The noise meter was at zero after each delivery. At the third delivery 3 minutes 19 seconds remained. The truck entered the lockup from the north and the player watched the closing sequence. At 588.25 seconds control returned outside on foot with ten passes, RYDER_1, 37 respect, $741, no stars and no vehicle recoveries. This route ran before the final doorframe tolerance change and did not use the kitchen.

In the unattended replay the truck picked up one wanted star near (2833, −1660) and a second near (2851, −1661). The script replaced the lockup destination with Pay ’n’ Spray. The driver followed the old destination and found the lockup closed. The [driver](../../../scripts/research/home-invasion-touch.mjs) now checks for stars before the turn and attempts the repair trip when needed.

The continuous New Game player returned to Grove Street and used the save menu to reach the mission hours. After the first delivery the original browser stopped offering the pickup action upstairs. I loaded the changed carry and touch methods into the running page. The player took the second and third crates downstairs, drove to the lockup and finished the closing sequence. At 15,813.45 seconds the player had ten passes, 37 respect, $341, 105.75 health, zero stars and zero vehicle recoveries. On the walk home the player jumped over a curb obstruction, went around a fence and saved in Slot 7.

In a fresh replay from Slot 1 the truck arrived with no stars. A blue car was in the garage entrance. Reversing and reapproaching failed for 18 seconds and the test stopped. The script clears vehicles at offset 783874 only after the truck stops inside and the screen fades. The open garage alone does not guarantee an accessible route.

## Catalyst

The player walked from the save point to Ryder. RYDER3A played for 86 seconds with nine cast members and track 720. The player drove the Picador to the train and exited with fists selected. The test spent multiple attempts punching the air before selecting the SMG via the HUD.

The script orders sentries to stay in place. Several fled when shots were fired. One ran about 75 metres west of the train. Two separate gaps contributed. The on-foot scanner gated sight responses on gang membership even for actors of mission types 24 and 25. The web depot also lacked the mission decision table loaded by this script. Without a decision, the gunshot handler used its flee fallback.

The [scanner](../../../src/simulation/WorldPedestrians.ts) now checks the existing list of nearby actors for visible hostile targets, respecting disabled scanning and leaving active orders in place. [The fallback](../../../src/simulation/ScmMission.ts) uses the on-foot hostile-sighting response observed for m_norm and m_tough in the local Android package, plus gunshot and hostile damage and aim responses for m_tough. It leaves published tables and script edits in control. Other missing decisions remain unimplemented. The [browser fixture](../../../tests/browser/mission-sight.spec.ts) failed before the correction and passed afterward. It checks nearest target, heading, disabled scanning and a busy guard.

A separate browser loaded the ten-pass save. Both waves cleared close to the train. The player reached the train instruction at 215.65 seconds with 117 health, no stars and the same $341. The original browser had already spawned both waves before the fix. After wave one the player had eight rounds. Walking to the motel and up the rear stairs brought the player to a rooftop weapon. Action disappeared with the one-time tip. I loaded the revised offer logic into that page. The tap then worked but the older browser awarded 268 rounds, including a duplicate 130. The [isolated exchange test](../../../tests/browser/weapon-exchange.spec.ts) on the revised build waits 11 seconds, taps Action and checks that 8 plus 130 gives exactly 138 rounds and the control disappears. In the original session the player died pursuing the last opponent near (2460, −1224) and returned to hospital with $241. I loaded the new on-foot decision methods into that browser after the failure.

On the original retry, the player took the northern road from the hospital, picked up the pistol and played RYDER3A again. The old pickup system credited 70 instead of 35. The test stopped firing with 36 remaining. The opponents stayed near the train and the second wave began. The player died trying to retrieve another gun. A further death on the way back from the motel used the last $41.

In a fresh replay from Slot 7 the pistol pickup gave exactly 35. The [Catalyst driver](../../../scripts/research/catalyst-touch.mjs) uses the active camera, the two vehicles’ velocities and the existing ballistic helper to choose touch drags. It holds Fire until the power meter is full, then releases. Fourteen releases produced ten catches with 48.387 seconds remaining, 97.2 health and $341. This check ends before the getaway.

A second fresh run caught ten crates with 62.775 seconds remaining. The player was automatically seated in the Picador near (2241, −1573) with three stars. The test initially waited for an on-foot handoff. After the wait, I continued by touch along the rail bridge to the street. Pay ’n’ Spray took $100, cleared all three stars and incremented the respray counter. The player drove to Grove Street and watched the closing sequence. At 540.95 seconds control returned on foot with RYDER_3, 11 passes, 44 respect, $241, 67.67 health, no stars and zero vehicle recoveries.

The player walked back inside and saved through the menu. The exported save records RYDER_3, 11 passes, 26 attempts and 44 respect.

The optional `--through-getaway` driver follows that route. The train moves throughout the throws. When the last catch happens outside the measured bridge stretch the driver stops. The fight, crate and getaway inputs were run in sequence in the same browser. The combined command with the corrected seat check has only had a syntax check.

## Clean New Game follow-up

A clean compact replay on the revised code finished the opening ride and the two purchases with $298. After Sweet demonstrated tagging, the player stopped moving near (2085.58, −1653.59). A Tahoma was in range of Enter. The [walking test](../../../scripts/research/tags-touch.mjs) now tries a second crossing south of the first one after a stall.

The next clean run crossed without a blockage, painted five tags and climbed both fences. A timed backstep from the low ledge dropped the player from z = 25.82 to 24.03. The test now measures the backstep distance and can climb back up. A clean end-to-end repeat of that change remains outstanding.

## App switching

A [New Game visibility test](../../../tests/browser/story-recovery.spec.ts) simulated hiding the page during PROLOG1 for 2.6 seconds. The pause menu stayed open on return. The scene clock stayed still until Resume, then advanced with track 706 before PROLOG3 started. The test dispatches visibility events because the headless browser reported no lifecycle events when asked to freeze. It does not test operating-system suspension, process eviction, audible sync or a physical phone.

## Repeating the checks

Run the development server with the local published world, then run each command below from the repository root in another terminal. Use separate output labels for subsequent runs. The story driver uses Chrome touch emulation, reads mission and position data, and follows a known route. It cannot measure whether a first-time player understands the instructions.

```sh
PLAYWRIGHT_TEST=5331 node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5331 --strictPort
```

```sh
node scripts/research/check-cutscene-cast.mjs 5331
node scripts/research/keyboard-ride.mjs 5331 retry-opening --touch --full --watch --retry-opening --health --incidents --through-ryder --crossings --regroup --street-scripts
node scripts/research/keyboard-ride.mjs 5331 save-opening --touch --full --watch --health --incidents --ryder --crossings --regroup --street-scripts --compact --save-reload
```

The experimental `--to-roof` option attempts Ryder, all six tags, both climbs and the drive home. It checks the last passed mission, reward, respect and tag coverage. It does not automate a return from the station. The experimental `--to-house-scene` option adds the next phone call and both Cleaning the Hood scenes. `--through-hood` also attempts the fights, exit and return with Ryder. The `--through-drive-thru` option continues through Slot 2, the restaurant, pursuit, both passenger stops and the gym call. The `--through-range` option adds the third slot, the two following scenes, shooting lessons and trip back to Smoke’s home. The `--through-binco` option continues through the clothes shop and checks the purchase and sixth pass. The experimental `--through-drive-by` adds Slot 4, the four groups, the respray and the return trip. The experimental `--through-rescue` adds Slot 5, the pistol pickup if needed, the rescue and the drive back. The experimental `--through-lowrider` adds Slot 6, the garage, the contest a walk away from the car and the next phone call. The experimental `--to-pursuit` adds the two OG Loc scenes, the drives, the doorbell and boarding the bike. These options combine observed legs and have yet to pass unattended. Moving traffic can obstruct the route. Screenshots and per-phase samples distinguish a blocked walk from loss of control.

Keep all three options `--touch --full --watch` together. The complete route uses the menu, the original journey from the alley and the two chase legs. Other modes of the same research script can stage the trip or skip scenes. The [playback checks](../../../scripts/research/story-watch.mjs) require the correct sequence, duration thresholds, cast counts, matching audio playback and no reported skip, unsupported command or subsystem fault. Audio telemetry cannot establish perceived sync or intelligibility.

The longer experimental route uses the same New Game start and tries to reach the motorcycle pickup. The last two commands load unedited Slot 7 and Slot 1 exports in separate browser contexts using the load menu. All runs depend on traffic and player survival.

```sh
node scripts/research/keyboard-ride.mjs 5331 fresh-story --touch --full --watch --health --incidents --to-pursuit --compact --crossings --regroup --street-scripts
node scripts/research/catalyst-touch.mjs 5331 artifacts/gameplay-audit/touch-sweep-c/slot-7-pass10.json artifacts/gameplay-audit/replay-catalyst
node scripts/research/home-invasion-touch.mjs 5331 artifacts/gameplay-audit/touch-sweep-c/slot-1.json artifacts/gameplay-audit/replay-home
```

## Early street interactions and population checks

The compact touch run in `artifacts/gameplay-audit/touch-basic-1` started before this batch of changes. It played the opening scenes from New Game, rode both legs home, took the call, entered the house and continued to Ryder. The haircut reduced cash from $350 to $300 and the meal reduced it to $298. Ryder passed at 1,113,200 ms with 46.344 health, six respect and no wanted stars. The run continued into Tagging Up Turf. This run records baseline behavior.

A separate 667 × 375 replay used the unedited nine-pass save after SWEET_6 with the population and interaction changes. CJ and three companions shared vehicle 1025 after Unity Station, with health 110, 100, 100 and 100. The replay reached the doorstep, watched the scene and verified both motorcycles and the passenger when control returned at 503,466 ms. The evidence ends at the beginning of the pursuit. It does not establish an OG Loc pass. The reusable command below runs the same route using the shared house loader.

```sh
node scripts/research/og-loc-replay.mjs 5331 artifacts/gameplay-audit/touch-sweep-c/slot-1.json artifacts/gameplay-audit/replay-og
```

Focused checks exercise cases that depend on timing or traffic in a continuous run.

- `tests/ambient-spawn-guards.test.ts` checks standing room, resident gang members and pending attacks when the player moves, turf changes or a mission suppresses random gangs.
- `tests/browser/traffic.spec.ts` changes the driver budget or puts a pedestrian on the selected lane while a vehicle loads. `tests/browser/gang-shootout.spec.ts` checks that mission protection interrupts active fire and prevents new attacks.
- The touch control, passenger and station call tests cover posture, jumping, sprinting, seat restrictions and the call button. The bike mount test covers tilted ground, triggers, solid barriers and a blocked exit. The two motorcycle patrol scenarios exercise the handoff from rider to officer.

The wider street suite initially passed 59 of 62 checks. Both patrol cases failed when neither side offered a dismount. After adjusting the ground clearance and testing a rear exit, both passed three consecutive runs each. The locked-door pullout test also timed out intermittently. In one trace the runner detected and approached the car, then fled on foot before reaching the door. A fresh vehicle scan isolates the staged car but did not eliminate the timeout. The final driver suite passed all 15 checks. Keep the intermittent approach under investigation.

The baseline New Game run ended at the guarded wall in Tagging Up Turf. Four losses of 8.25 health during the first set of tags left 13.344 health before the alley. Health reached zero at 1,398,666 ms during spraying. Four tags were complete. The trace does not identify the earlier damage source. Recheck this route on the revised population code before attributing any change in survivability to it.
