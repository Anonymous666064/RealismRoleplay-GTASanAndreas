# First controls, vehicle entry and mission handoffs

[Door camera and vehicle checks](doors-and-vehicles.md) cover the house exit, V02 and V03, and collision queries immediately after a vehicle moves.

[Input and visibility rechecks](scene-input-rechecks.md) cover accidental phone and controller skips and scene changes.

This report describes the baseline build. See [mission entry and phone layout rechecks](mission-rechecks.md) and [opening rechecks](opening-rechecks.md) for subsequent changes and unresolved cases.

Chrome replays of web revision `355ac3c`. Each alley test starts a new game and skips PROLOG1. Times are samples from the mission clock. The difference between the last sample before pressing a button and the first positive sample includes input and capture time. It bounds the observed transition. Exact animation duration can differ.

[Selected observations](basics-traces.json) accompany the [alley probe](../../../scripts/research/alley-gameplay.mjs) and [Ryder probe](../../../scripts/research/ryder-counter.mjs). The [earlier mission walkthrough](opening.md) covers the uninterrupted introduction, first chase, saves and subsequent missions. The PC links below are source comparisons. These runs exercised the web game.

See [recovery after death or arrest](recovery.md) for the BMX seat that can survive a hospital restart, the hospital tutorial's three timed messages and progress that changes on reload.

The [street pickup tests](collectibles.md) cover an armour icon that stays available after collection and a double payment on the first horseshoe or oyster. Both full tours used empty collections.

See the [movement and controller tests](movement.md) for sprint cost, the starting BMX, a frozen pickup timer, radio controls and Trip Skip.

## Gaps a player can trigger with the keyboard

### A01 · One F press drops CJ from a ledge and takes the bike

**Reproduced without placement.** In the starting alley move forward for about 650 ms, release, turn right with D and jump toward the wall. Release Space after the jump, let CJ hang, then release D. Tap F once to let go. At 12,650 ms CJ was still climbing, 4.5 units from the bike. By 12,950 he had dropped and the bike approach timer was already at 0.23 s. He walked along the wall and was seated at 14,183. The player loses control of the next movement even after releasing F.

The repeat captured exactly one F keydown at 13,000 ms while climbing and one keyup at 13,100 after dropping. CJ boarded at 14,500. The no-press control stayed on the ledge through 16,200 ms with no approach. A separate press during a normal forward jump started an approach and eventually boarded, so the doubled action is specific to using F to drop from a ledge in the first test.

The same key has two consumers. [The climb task](../../../src/ped/nativeClimb.ts#L269) aborts on the held state passed from [the input adapter](../../../src/main.ts#L5832). While climbing, the short circuit in [vehicle entry](../../../src/main.ts#L5366) skips consuming the press. [Keyup](../../../src/input/Input.ts#L54) removes the held key and leaves the queued press. [Consumption](../../../src/input/Input.ts#L166) removes that press once entry runs again. [End-of-frame clearing](../../../src/main.ts#L6216) is conditional. The PC [climb task](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Tasks/TaskTypes/TaskSimpleClimb.cpp#L257) reads the held button and [CPad](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Pad.cpp#L876) separates that from a fresh press.

**Regression check.** After an F drop next to a ride, let two seconds pass with no input. CJ should remain on foot without an approach. A separate F should still work. Include short presses, gamepad and touch in the test matrix.

### A02 · Repeated F restarts a bike approach

**Reproduced without placement.** From spawn tap F, wait about 270 ms after keyup and tap again. The approach clock went from 0.367 s to 0.200 s as the mission clock advanced 233 ms. CJ boarded anyway. [Car entry cancels on the second press](../../../src/main.ts#L5402). [Bike entry](../../../src/main.ts#L5420) creates a new approach. This is an input inconsistency. Whether a second tap should cancel on every vehicle needs a PC gameplay comparison.

Steering away does cancel. A 120 ms S press beginning at approach time 0.167 s cleared the approach by 0.300 s. Turning away after 0.7 s also worked. In both cases CJ stayed on foot. [The bike loop](../../../src/main.ts#L5860) immediately tests stick magnitude over 0.1 and a negative dot product. The ordinary [PC approach cancellation branch](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/CarEnterExit.cpp#L673) has a 500 ms grace period and different magnitude and angle thresholds. The PC routine distinguishes subtasks. Verify which branch owns this bike approach before matching the constants.

## Controlled placement and touch tests

### A03 · F boards a bike through a solid yard wall

**High priority.** The original tutorial BMX stayed at (2246.51, −1263.09, 23.46). Only CJ was placed in the yard on the other side of the alley wall, at (2246.51, −1266.59, 25.39). From his side, horizontal casts 0.35, 0.80 and 1.25 above the ground all hit fixed geometry named `laejeffers04` at 2.876 of 3.50 units. The initial capsule was clear. The entry check returned no refusal. F put CJ on the bike on the far side and progressed the tutorial. The test establishes that entry crosses the barrier. It does not establish how often a player reaches that yard.

| Probe | Situation | First observed outcome after F |
|---|---|---|
| `wall` | Original BMX across the wall | Seated within 334 ms |
| `behind` | Same line, 5.2 units away, three hits at 4.576 | Walked toward the wall, seated within 1,200 ms |
| `range` | Clear line, 3.85 away | Seated within 333 ms |
| `auto` | Original spawn, no placement | Walked up, seated within 1,566 ms |
| `motor-wall` | Model 461 at (2252.50, −1261.78), fixed hit at 1.749 of 3.68 | Seated within 467 ms |
| `car-wall` | Model 492 at the same horizontal spot and the same obstruction | Still outside after 12 seconds |
| `car-open` | Same car approached from the open side | Seated within 4,133 ms |

[WorldBike](../../../src/simulation/WorldBike.ts#L499) checks condition, speed and [3D distance](../../../src/simulation/WorldBike.ts#L420). [The immediate path](../../../src/main.ts#L1522) allows at least four units and falls back to direct interaction if animation clips or space are unavailable. [The longer approach](../../../src/main.ts#L5862) boards within 1.6 horizontal units or after a stall within reach. [BikeMount](../../../src/simulation/BikeMount.ts#L87) checks room at a side point and can disable the player collider and pin CJ there. None of these checks establishes a clear path from the player to that point. The [car approach](../../../src/simulation/CarEntry.ts#L550) is separate.

Check the swept player volume from the current position to a reachable boarding side on both entry paths. Include cold and warm animation caches and preserve clear approaches. The PC [door approach task](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Tasks/TaskTypes/TaskComplexGoToCarDoorAndStandStill.cpp#L159) is a comparison point. A line cast alone cannot decide whether there is a short walk around an obstacle.

### A04 · Touch offers Enter for a reserved bike

**Reproduced in mobile emulation at 844 × 390.** In `phone-rider` a scripted pedestrian took the original BMX through a driver task. The bike was 7.249 units from CJ, the driver seat was taken and the nearest car was 60.925 away. The button showed a bike. Tapping Enter left CJ stationary with no approach or seat through 4,266 ms. This matters near scripted riders such as the first chase companions. The isolation case used a staged rider in the alley.

[Button visibility and icon selection](../../../src/main.ts#L6340) call the unfiltered bike search. [Actual entry](../../../src/main.ts#L5412) passes a predicate excluding script drivers to [the fleet search](../../../src/simulation/WorldFleet.ts#L1182). Check that the icon, visibility and chosen vehicle agree when the nearest bike is reserved and another ride is free. Retain explicit script prompts.

The diagonal-distance theory did not reproduce. In `phone-corner`, 7.72 away on both horizontal axes and 10.957 away overall, Enter was hidden. In `phone`, a touch-only run from spawn, Skip and Enter worked. After selecting stick steering, holding Gas gave speed 13.83, H-brake brought it to zero and Enter dismounted.

## Tutorial timing and working controls

* **A05 · Advice can be obsolete before it clears.** In `actions`, “Get on the bike.” remained visible from the first seated sample at 15,200 ms through 16,967. INTRO remained active through 18,000 and yielded to INTROST and INT by 18,367. The script at 284678 prints INTROB for four seconds, waits on local timer 32 at 284705 and checks the bike again at 284742. In `idle`, the separate help prompt still said “Press F to jump on the bike.” after boarding. [Clearing a print](../../../src/engine/ScmMessages.ts#L94) and clearing help are separate operations, as in the [PC message code](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Messages.cpp#L326). Treat these as tutorial timing issues pending a reference replay.
* In `walkoff`, holding W and Shift past the bike ended INTRO by (2278.48, −1260.14) without ever boarding. The script has a distance escape. This does not show a missing mission requirement.
* In `pause-entry` the clock and CJ’s position held steady at 9,217 ms during the pause. After resuming he boarded by 10,467. In `actions` the first Space from crouch stood CJ up. The next jumped forward about 4.2 units. Map and pause suspended mission time and returned focus. The bike accelerated to 11.66, braked to zero, dismounted and remounted. In `crouch`, F beside the BMX also stood CJ up and seated him.

## Mission checks

### A06 · Ryder's counter can keep control disabled after the sale

**Update for A06 and A07.** The [counter rechecks](counter-rechecks.md) cover the movement fix and corrected sweep assertion. The details below describe the baseline.

The [earlier stall](opening.md#ryder--intro2) lacked a simultaneous shop flag and position reading. A new controlled replay isolates one sufficient cause. It does **not** establish what displaced CJ on the first run.

1. After the $50 haircut and $2 meal, the balance was $298. At 152,600 ms CJ was stopped at the counter (374, −119.641, 1001.517). The menu was open and global 88 was 1.
2. Move only CJ by 1.4 along negative Y before pressing F to close the menu. The half-width on that axis is 1. The first three polls still showed the menu and global 88 at 2, so the probe pressed F again. From 155,133 through 161,300 ms the menu was closed, global 88 was 3, CJ was grounded and stopped and the player had no control. All 13 closed-menu samples were still at INTRO2 offset 6774.
3. Restore only his position. By 161,633 ms execution had advanced to 8399. The scene had already placed him at (372.9, −118.8). Control is intentionally off during that scene. This replay was interrupted later, so it verifies the transition only.

[Condition aggregation](../../../src/engine/ScmThread.ts#L1333) matters here. The two negated conditions following IF 21 at 484604 keep the loop running if either the location test or the shop flag is wrong. The successful control in the earlier walkthrough followed the same script with no correction. Check for drift between shop positioning and menu close, including the actual collision response and animation movement. A fix that only updates global 88 would miss this case.

### A07 · Ryder’s test reports failures after valid passes at $50 and $51

**Test defect.** The ordinary assisted shop path started at $50. The haircut spent all $50. At 150,300 ms CJ still had $0 and had bought one item. At 150,800 ms he had $2 before buying the food. He finished with $0, two purchases, `INTRO_2`, one added pass, +3 respect, the next story stage and the Sweet contact. The [sweep assertion](../../../tests/browser/mission-sweep.spec.ts#L1771) expected −$2.

The barber checks for a balance below $50 and adds $52 under the first haircut conditions at `barber.scm` 2834–2896. During the tutorial `junkfud.scm` 1682–1744 separately checks global 88 below 2, global 169 equal to 1 and cash below $2, then adds $2. The assertion models only the first allowance. Add boundary cases for starts of $49, $50, $51 and $52. A second [live assisted replay](navigation.md) started with $51 and finished with $1 against an expectation of −$1. The script passed, the Sweet contact appeared and control returned outside. The sweep recorded zero teleports, skipped steps or page errors over 523 samples. See `ryderBudget51` in [the evidence](basics-traces.json). Do not change the debit or mission reward to make the negative expectation pass.

### A08 · Drive-Thru failure and missing presentation

The direct mission 15 replay ended after 139 samples without a pass. At 529195 the script checked the death/arrest branch. At the jump to the failure handler at 529204 CJ was arrested with 100 health and the car had 2,495 health. There were no counted teleports, unhandled commands, skipped commands or page errors. The pass count, story stage, respect and cash stayed unchanged. This is an explained mission failure. The [earlier replays](../../port/README.md#L500) distinguish a different timed failure, an assisted pass and staged returns.

Independent source gaps for this mission include the ambient crime switch at 535704 and 542187, the vehicle collision loading request at 535028 and eight facial dialogue starts between 542664 and 543370. See the [handler evidence](commands.md) and [all reviewed call sites](sites.tsv) under `15-SWEET3`. A command being accepted by the interpreter does not verify the visible behavior. None of these gaps has been shown to cause the arrest.

### A09 · Big Smoke starts while a scripted walk still owns CJ

**Confirmed at the original mission dispatch with a staged task.** From a fresh game, mount and leave the tutorial BMX, then place CJ at the Johnson house marker read from globals 459–461. In the same frame assign a walk eight units west. The probe records only calls by the INT thread to the mission-start check. No story stage or pass flags are set by the probe.

| Replay | INT at MAIN 61886 | Outcome |
|---|---|---|
| `contact-free` | Task status 7, no walk | INTRO1 launched normally |
| `contact-walk` | 11,400 ms, status 1, active task, non-driving primary flag false | INTRO1 launched by 11,967 ms |
| `contact-veto` | Return the same gates with only the non-driving primary flag set at 11,400 and 11,667 ms | Still outside the mission. Restoring the original result at 11,933 while the walk was active let INTRO1 launch by 12,500 |

The [PC function](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Entity/Ped/PlayerPed.cpp#L227) rejects a non-driving primary task and a pending script command. The web [opcode handler](../../../src/engine/ScmGameCommands.ts#L2898) asks for both. [The host](../../../src/main.ts#L10422) reports only climbing and an active doorway for the primary task and always reports no pending script event. Yet [script task tracking](../../../src/simulation/ScmMission.ts#L5807) distinguishes queued, running and finished orders, and [the save disk](../../../src/main.ts#L2317) already checks for player tasks. The comparison here isolates the active walk. Confirm the mapping for each task before changing the gate, particularly the simple driving exception.

MAIN also uses this predicate before Ryder at 61998 and the Sweet missions at 62185. The [command index](sites.tsv) has all 72 locations including shop scripts. Only the first mission launch was exercised with this staged walk. Ordinary travel to the marker does not establish that such a task is normally pending there.

## What the player actually sees

### A10 · On mobile, following the mount instruction dismounts CJ

**Touch only, no placement.** At 10,383 ms the game reported CJ riding model 481, the steering chooser was visible, and the help box still instructed him to tap Enter to get on. Following that instruction once put him on foot by 11,250 ms, with the same help still present. A control run waited until the pedaling prompt before pressing Gas and rode away normally.

INTRO shows HELP21 at 285177. The clear requests at 284642 and 284871 go through [CLEAR_THIS_PRINT](../../../src/engine/ScmGameCommands.ts#L456), which touches [the brief queue](../../../src/engine/ScmMessages.ts#L94). [CLEAR_HELP](../../../src/engine/ScmGameCommands.ts#L470) has a different destination. The display issue in A05 therefore has a concrete input consequence on a touch screen. Check the very first seated frame and preserve the steering choice. Repressing Enter should still be able to dismount intentionally.

### A11 · Several early prompts still use the desktop control scheme

**Recheck.** [The BMX lesson and stats display](hood-rechecks.md#opening-controls) now use the live actions. The baseline counts below describe the text tables. They do not count working or broken buttons.

**Source comparison.** The [pinned mobile text file](https://github.com/Google61/gta3sa.app/blob/67f70cb72eb207aeca650ea9e8c10b0e7dda166a/american.gxt) passed the [generator's size and SHA-256 check](../../../scripts/content/touch-text.mjs#L18). Regenerating in a temporary directory matched the web table byte for byte. It supplies 212 rows in 49 tables and leaves 45 candidate rows unchanged.

I matched the keys of PRINT_HELP and PRINT_HELP_FOREVER against the PC and iOS text tables using the [game's key hash](../../../src/engine/nativeKeyGen.ts#L23). For INTRO, INTRO1, INTRO2, SWEET1, SWEET1B, SWEET3, barber, junkfud and foodbrains, 29 call sites had explicit PC control tokens. Of 17 distinct keys, nine use the mobile wording at 17 sites and eight fall back at 12 sites. The [trace](basics-traces.json) lists the sites and input names without the text assets.

* INTRO2D in the first chase and JUMPH1/JUMPH2 in Tagging Up Turf account for five sites with a mobile gesture the [converter excludes](../../../scripts/content/touch-text.mjs#L46). Check the bike hop and climbing tutorials on an actual phone. The web controls have a [separate jump button](../../../src/input/TouchControls.ts#L138).
* BARB_H1 requests four PC actions while the mobile line has two widgets. FOOD_H has four PC actions and no matching widget sequence. HELPMO, HELP26 and MELHLP2 also fall back. [Text lookup](../../../src/assets/gxt.ts#L70) can still substitute touch control names. In fact, the initial move prompt correctly showed the stick. These are adaptation gaps, not eight demonstrated broken controls.
* HELP21 has a mobile mapping. A10 concerns **when** its instruction is visible.

### A12 · Mission failure and death messages obscure each other

**Reproduced at the end of Cleaning the Hood.** The 1440 × 900 failure capture showed “Wasted” covering “Mission Failed” with the return instruction still visible below. [The host](../../../src/main.ts#L6884) forwards the mission result and [the death callback](../../../src/main.ts#L2669) independently. [The CSS](../../../src/style.css#L28) puts the first at 34% from the top and anchors the bottom of the second near 43.3%. [The death banner](../../../src/ui/Hud.ts#L359) scales with the screen. The mission result uses a fixed font size at each breakpoint.

[The layout probe](../../../scripts/research/hud-overlap.mjs) uses the real Hud class, stylesheet and font. It waits for the viewport size observer, disables the opacity transition and captures the same area blank and with each message separately. A pixel counts if at least one RGB channel differs from the blank by over 32. This measures painted overlap, including outlines. It is not a percentage of unreadable letters.

| Viewport | Mission-result pixels | Death-message pixels | Painted by both |
|---|---:|---:|---:|
| 1440 × 900 | 3,317 | 6,835 | 1,104 |
| 1280 × 800 | 3,317 | 5,509 | 1,656 |
| 844 × 390 | 1,503 | 1,934 | 1,034 |
| 390 × 844 | 1,503 | 2,051 | 68 |
| 1920 × 1080 | 3,317 | 10,614 | 500 |

The [PC code draws both](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Hud.cpp#L383) but its [success/failure function is unreversed](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Hud.cpp#L1245). The web readability defect is visible. Exact PC placement needs a separate capture. Test both simultaneous and staggered events, including arrest.

### A13 · Rotating the screen leaves the active death message at its previous scale

**Isolated HUD reproduction.** In landscape at 844 × 390 the label was 36.56 px tall and 144.01 px wide. After rotation to 390 × 844, both measurements stayed unchanged even after two animation frames. Reissuing the same text in portrait immediately changed it to 79.13 px tall and 66.55 px wide. Font size and horizontal stretch are computed when the message is posted. Recheck during the fade and after resizing back.

## Reproduction

Run from the repository root with the game's local assets available. Start Vite in one terminal.

~~~sh
npm run dev -- --port 5331 --strictPort
~~~

Use a separate terminal. Each alley mode opens a fresh Chrome page. The budget replay should currently fail its final cash comparison. The Drive-Thru sweep uses its own port.

~~~sh
for mode in auto actions climb climb-repeat climb-hold air pause-entry contact-free contact-walk contact-veto cancel early-away late-away crouch idle walkoff phone phone-repeat phone-corner phone-rider wall behind range car-wall car-open motor-wall
do
  node scripts/research/alley-gameplay.mjs 5331 "$mode"
done
node scripts/research/hud-overlap.mjs 5331
node scripts/research/ryder-counter.mjs 5331 observe
node scripts/research/ryder-counter.mjs 5331 edge
node scripts/research/ryder-counter.mjs 5331 budget
SWEEP_SECONDS=470 node scripts/research/ryder-counter.mjs 5331 radar
PW_PORT=5333 SWEEP_VERIFY_SWEET3=1 SWEEP_SECONDS=600 SWEEP_ACTIONS=1 SWEEP_REPORT_PATH=artifacts/gameplay-audit/drive-thru.json npx playwright test tests/browser/mission-sweep.spec.ts --project=parallel --workers=1 --retries=0
~~~

Local logs and screenshots go to `artifacts/gameplay-audit/alley-<mode>/`. Counter probes generate a temporary instrumented copy of the existing mission sweep in `artifacts/counter-<mode>/`. The budget evidence here comes from an earlier copy with more frequent shop sampling. The same assertion can also be exercised with `SWEEP_VERIFY_INTRO2=1 SWEEP_CASH=50` on the original sweep. These are diagnostic runs. Verify the sampled state, especially the original mission's pass marker, before classifying a run.
