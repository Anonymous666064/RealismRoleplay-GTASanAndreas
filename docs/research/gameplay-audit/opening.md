# Opening missions · What breaks and what the script expects

[Starting a game](entry-page.md) covers the campaign menu, loading a save and the first terrain download. [Bicycle grip and the opening chase](bicycle-slip.md) covers tyre slip, two street edges, the escort car and finding a companion on the phone radar.

[Story saves and retries](angel-pine.md) cover the five later discs, mission labels and reloading through the first Catalina contact.

[Opening ride and bike physics](bike-cornering.md) covers the uninterrupted prologue, boarding, wheel contact, braking and the escort car.

[Ryder replay and exit checks](food-menus.md) cover the first meal, an unintended menu choice and the landing outside the pizza shop.

[Two touch replays](compact-controls.md) reached Ryder with one opening mission pass each. Separate barber checks cover the missing controls at the price screen.

[Cutscene and terrain checks](cutscene-terrain.md) cover vehicles falling through the street, characters sinking into pavement and blocked exits before animations load.

[Mission retry checks](mission-retries.md) cover recovery during a wait, repeat scenes after loading, duplicate race credit and the two mobile Skip buttons.

[Vehicle impact checks](vehicle-impacts.md) cover unwanted stars on light contact, crash damage, traffic reactions and the mission reward on small screens.

[Steering and traffic checks](bike-traffic.md) cover the BMX turning too sharply at speed, driver orders and the ride through to Ryder.

[Door camera and vehicle checks](doors-and-vehicles.md) cover the house exit, V02 and V03, and collision queries immediately after a vehicle moves.

[Territory and checkpoint checks](territory-checkpoints.md) cover the opening radar, mission cleanup and saves through Reuniting the Families. [First ride checks](first-ride.md) cover boarding, steering and the chase.

[Dialogue checks](dialogue.md) update O07 and the speech portions of O13 and O17. [CRASH checkpoint checks](crash-checkpoints.md) extend the save review.

[Mission terrain checks](mission-ground.md) update O09 and trace the car check between the barber and pizza shop in Ryder.

[BMX and camera rechecks](rider-view.md) cover the chase and the conversation at home.

[Accidental skips and scene visibility](scene-input-rechecks.md) traces two unrequested prologue skips and the den cleanup.

[The follow-up on O18](hood-rechecks.md) traces the walk after the dealer scene. [Tag and rooftop checks](tagging-rechecks.md) update O15 and O16. [Recovery and interior checks](opening-recovery.md) update the interruption, door and clock findings. [Phone rechecks](mobile-clock-rechecks.md) cover the touch route from the alley to Ryder, O05, the ambient task switch in O09, the HUD in O11 and the player exit guard in O12.

This report describes the baseline build. See [opening rechecks](opening-rechecks.md) and [ride, group orders and cash cleanup](ride-replay.md) for subsequent changes and unresolved cases.

[Audit overview](README.md) · [Selected replay samples](opening-traces.json) · [Command details](commands.md) · [Offsets by mission](sites.tsv)

Audited web revision `355ac3c`. The walkthrough uses the original mission script and separates fresh keyboard travel, assisted movement, isolated instructions and earlier repository results. File offsets are decimal. A script global such as `$448` below means index 448. Native positions use east, north and elevation. Replay timestamps are sampled simulation milliseconds, not frame-exact timings.

The [script index](sites.tsv) has 400 call sites for the reviewed commands in these five story blocks. They include 29 in INTRO, 119 in INTRO1, 78 in INTRO2, 80 in SWEET1 and 94 in SWEET1B. The associated barber, fast food and food worker scripts add 93. Counts include working cases and alternate branches. The O numbers below identify investigation notes, including controls.

## What to fix first

| Order | Where the player notices it | Reproduction | Acceptance test |
|---|---|---|---|
| 1 | [R01 · Finding the shops in Ryder](navigation.md) | The live map received both targets over 2,400 units from their doors. The bot uses a separate door lookup. | Approach both shops using the visible radar. Check direction and height before entering and after leaving. |
| 2 | O10 · Ryder, after buying pizza | Both purchases completed but the first of the initial three runs stayed locked until cutoff. Two passed. | On every valid menu close, CJ reaches the scene or regains control. Log both the counter location and the shop flag. |
| 3 | O14 · Reloading after Ryder | Two separate checkpoints kept the debit but lost the haircut and purchase history. | Check the equipped style, ownership, budgets and clothing respect after both reloads. |
| 4 | O05 · First BMX chase | A fresh keyboard run barely moved for over ten seconds at the hillside bend. | Verify that the rider can escape contact using normal controls and complete both rendezvous without placement. Diagnose contact before adjusting mission difficulty. |
| 5 | O01–O04 · Opening presentation and traffic | All three branches exposed a mission-flag mismatch. The full branch still had divergent density after control returned. | Compare the mission flag, driver cap, cleared entities and camera transforms on all branches through arrival at Grove Street. |

## New Game → In the Beginning

Three fresh Chrome profiles entered through **Explore San Andreas**. One played the entire opening. The others pressed Space during the named scene. No world state was changed by the sampler.

| Branch | First observed handoff | Script / host traffic multiplier five seconds later | Counted clears | Mission flag in script / host |
|---|---:|---|---:|---|
| Full | 192,783 ms | 0 / 1 | 2 | true / false |
| Skip PROLOG1 | 9,599 ms | 1 / 1 | 1 | true / false |
| Skip PROLOG3 | 29,833 ms | 1 / 1 | 2 | true / false |

All three gave control, $350, 100 health and a live bicycle near (2246.51, −1263.09, 23.46). The uninterrupted run showed “Get on the bike.” and the blue marker. No page errors, retired script threads from unsupported commands or subsystem errors appeared in these samples. The separate [handoff tests](../../../tests/browser/intro-handoff.spec.ts#L7) also passed both skip branches and the staged death and retry. The regular suite skips its uninterrupted case by default.

**O01 · Mission status disagrees during the playable tutorial.** The [runtime](../../../src/engine/ScmRuntime.ts#L177) reads the declared flag, consistent with [the PC reconstruction](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Scripts/TheScripts.cpp#L1105-L1107). The [host adapter](../../../src/simulation/ScmMission.ts#L5371) returns false whenever INTRO is present. Its comment says the car recording never finishes. The fresh keyboard run below reached the next mission. This exception can change [on-mission checks](../../../src/main.ts#L2312), [traffic](../../../src/main.ts#L8502), [gang activity](../../../src/main.ts#L10924) and [contact markers](../../../src/simulation/ScmMission.ts#L5387). No inappropriate second mission was observed. Compare those decisions during the alley, while riding and after the handoff. Include dying before reaching Grove Street.

**O02 · Normal traffic is allowed while INTRO requests none.** The full opening had density zero, as requested at byte 277035. [The host](../../../src/simulation/ScmMission.ts#L5379) forces one whenever INTRO is active. [The fleet](../../../src/main.ts#L8326) uses that value, bypassing [the zero-driver cap](../../../src/simulation/WorldFleet.ts#L449). The [existing test](../../../tests/ios-mission-hacks.test.ts#L79) explicitly preserves this workaround. Both skipped runs also diverged before returning to one. Count newly generated drivers separately from parked vehicles and mission cars. The sampled fleet counts alone cannot establish how many extra cars spawned.

**O03 · Three scripted clear requests are deliberately excluded.** The 500-unit spheres at 275789, 277874 and 281996 cover Grove Street and the BMX alley on different branches. [The opcode](../../../src/engine/ScmGameCommands.ts#L694) excludes INTRO and [the adapter](../../../src/simulation/ScmMission.ts#L2541) increments a counter without asking the host to clear the area. The code documents an initialization order issue. Test with one eligible ambient entity just inside and one outside each sphere after population is ready. Keep the original mission entities. A positive count alone misses this difference. [O21](#o21--money-left-behind-by-mission-cleanup) confirms it on the skipped prologue and traces cash left by four later missions.

**O04 · The camera misses scripted motion.** At 281153 and 281519 INTRO requests intensity 3 for 20,000 and 2,500 ms respectively. The full run sampled intensity 3 and ordinary camera force zero at 176,549 ms. [Simple shake](../../../src/engine/ScmCamera.ts#L175) stores its interval. [The renderer](../../../src/main.ts#L4288) consumes [a separate decaying force](../../../src/engine/ScmCamera.ts#L172). The isolated camera probe also read zero one second into an active interval. Verify the rendered transform during each interval and immediately after a skip.

The [restart probes](recovery.md) cover death in the alley, after mounting the BMX and on foot after leaving it. They also distinguish the 24-second hospital tutorial from a control lock that survived a staged reset.

## Big Smoke and Sweet & Kendl · INTRO1

[Later chase replays](chase-rechecks.md) cover the uphill corner and successful keyboard and touch runs. The observations below describe the earlier build.

The [starting alley tests](movement.md) isolate steering, boost, reverse and braking before the chase. The steering and boost calculations agree with the mobile reference on the tested inputs. The road contact problem below remains open.

**O05 · High priority playability issue, repeated BMX trap.** A fresh game skipped PROLOG1, walked to the original BMX, rode to the Johnson house and entered the mission through the real handoff. The harness sent keyboard inputs for the tutorial and chase, using a wide turn and pedal taps. No rendezvous was staged and the sweep recorded zero teleports. Smoke mounted successfully.

* At 174,999 ms CJ was at (1361.69, −1156.66) with both wheels supported, gas 1 and brake 0. Contact samples named vehicle 412 and `road_lawn29`. Across twelve samples over 10.667 seconds every sampled position stayed within 0.068 horizontal units of the first. Eight samples recorded both contacts. Input alternated and the last four samples had the brake on.
* At 185,666 ms health reached zero. The bike was intact, all three companions were alive and Smoke was riding near (1489, −1037). The mission took its death/arrest branch at 455298. Cash stayed $350, the story stage and pass count remained zero and control returned. No script command was skipped or abandoned. No first rendezvous was verified.
* This repeats the [documented hillside problem](../../port/README.md#L303). The replay establishes sustained loss of movement on a valid route. A collision solver defect, an overcommitted steering policy and an intended physical pin are still distinguishable possibilities. Review the [BMX contact setup](../../../src/simulation/WorldBike.ts#L368), the [harness input and position samples](../../../tests/browser/mission-sweep.spec.ts#L1659) and mission car steering together. Regress with the same approach, an earlier turn and manual reverse. Record contact normals, separation and actual inputs. A death away from contact is a separate outcome.

**Reverse input, three fresh attempts.** The [controller](../../../tests/browser/mission-sweep.spec.ts#L1250-L1271) can switch to reverse plus steering for 1.5 seconds when blocked. The [additional samples](bmx-reverse.json) separate three outcomes.

* The first run reached return waypoint 12 and then Grove Street. The process stopped before the final result was written. No pass is credited.
* The next run reached INTRO1 with zero teleports. While CJ was alive, four low-speed samples from 159,266 through 169,466 ms placed him within 0.096 horizontal units of (1362.26, −1151.28), touching vehicle 412 and `road_lawn29`. **He moved in between.** Reverse reached −2.50 units per second and the recorded path took him 2.25 units from the first point. Health reached zero at 170,983 ms and the script took 455298 again. The four later low-speed samples were after death. Count only the live samples when diagnosing movement.
* The third run stopped before INTRO1. The [driver](../../../tests/browser/introTutorial.ts#L74-L81) tried to remount after CJ left the bike. It kept the old target (2417.36, −1658.46) while CJ was at (1550.25, −1675.07) in the station tutorial. The [20-second walking deadline](../../../tests/browser/introTutorial.ts#L12-L30) expired. [A separate recovery check](recovery.md#d10--the-station-tutorial-outlasts-the-walking-test) verified that the script disables control for 32 seconds. The screenshot establishes the tutorial, but cannot establish the cause of the initial dismount.

**Regression check.** Log signed speed and displacement between low-speed samples. Track whether steering returns the rider to the same obstacle. When control changes or a restart moves CJ, stop the walking timer and locate the bike again before choosing a target.

**Route control.** A separate direct launch with the earlier north turn had zero counted teleports. It started with zero cash and no inherited pass. Vehicle 412 and `road_lawn01` appeared together at (1087, −1127) for four low-speed samples, then CJ recovered and continued. Near (1340, −1040), the last three samples recorded braking and only `road_lawn28`. CJ again died at 455298. The reporting test exited green after recording `M_FAIL`. An additional north attempt stopped reporting after two terrain request timeouts under load and was terminated. It supplies no outcome.

**O06 · Companion and story gates can look like a stalled mission.** [Later recordings](opening-rechecks.md#further-chase-observations) separate intentional freezes from a boarding failure and a missed finish marker. The first and second checks at 462584 and 466832 require the relevant rider as well as CJ. Check a missing or still-mounting rider before changing the script. [Earlier replays](../../port/README.md#L278) report an intermittent Smoke mount problem. It did not occur in the fresh run above. After a pass the house tutorial must run, then CJ must return outside before INTROST recreates the contact at 95186. Walking directly to Ryder can find no marker by design. [The staged test](../../../tests/browser/intro-handoff.spec.ts#L39) verifies these prerequisites with rider placements. The staged run passed here, including a save at tutorial stage 2, reload inside the house, exit and launch of INTRO2 from the original contact. It cannot establish that both chase legs are consistently playable.

**O07 · Dialogue animation is incomplete across the first four missions.** The host [writes facialTalk](../../../src/main.ts#L9579) with no matching facial animation reader found. INTRO1 contains 11 starts and 13 stops, Ryder 7 and 14, Tagging Up Turf 4 and 9, Cleaning the Hood 4 and 5. Branches can share cleanup. Compare live in-world conversations separately from preauthored cutscenes and the audio channel.

**O08 · A companion who loses the bike can lose the next driving task.** Eighteen orders from 461633 to 462214 use the current vehicle operand −1. The original browser handler ended the order when the actor was on foot. [The new handler and tests](chase-rechecks.md#recovering-a-driving-order) cover finding a free vehicle and keeping the destination when no model is required. This issue cannot explain a stall in which the companion stayed mounted.

**O09 · Mission switches do not reach their consumers.** INTRO1 disables ambient crime at 456580 and restores it at 473769. Cleaning the Hood uses the same pair at 512290 and 527150. [The flag](../../../src/engine/ScmGameCommands.ts#L1863) has no live reader found. INTRO1 also sets local 51's collision-loading switch to zero at 457931. [The mission](../../../src/simulation/ScmMission.ts#L2600) passes it to [a field store](../../../src/main.ts#L9342) without a corresponding stream decision. Compare the same route with an actual unloaded destination. This has no established link to the observed pin.

## Ryder · INTRO2

The bot can reach both shops with unusable directions. [R01](navigation.md) compares the two live outdoor radar inputs to the associated entrances. [A06 and A07](basics.md#mission-checks) cover the controlled counter stall and both incorrect cash assertions.

The first three assisted replays launch mission 12 directly, give CJ $350, set story stage 1 and seed the preceding tutorial and reward counters for the later save. They use the existing objective bot, real shop menus and Shift/F inputs. They do not establish continuous play from New Game. The [repository's earlier controls](../../port/README.md#L404) also include a zero-cash start, a barber exit without a purchase and a failure branch.

**O10 · High priority intermittent loss of control at Well Stacked Pizza.** [Follow-up and fix](counter-rechecks.md). In the first run the barber was paid and CJ entered area 5. The harness accepted the meal at sample 291 and first pressed back at 292. From sample 294 onward it reported “the pad is off” at the counter. The script kept returning to relative offset 6774. In the second run the sale was confirmed, control remained off through the intended scene and CJ left the shop. Both runs recorded a haircut costing $50 and food costing $2, reducing the balance to $298. At the first run’s 720-second limit, sample 1353 still showed area 5, story stage 1, one inherited pass, control false and the mission active. There were no abandoned commands, skipped commands or page errors. The second run registered `INTRO_2` at sample 506, with two cumulative passes, six respect and story stage 2. The first run did not capture the exact failed predicate. No evidence yet ties this to the collision-waiting pedestrian counted elsewhere in the area.

The relevant sequence has several independent conditions.

1. `junkfud.scm` computes the counter point at 1381, disables control at 2052 and positions the player at 2063. INTRO2 sets global 88 to 1 at 484569. A purchase can advance it to 2 at shop offset 6983. The menu exit paths can set it to 3 at 7236 or 10398.
2. INTRO2 needs both a stopped player on foot within a box of half-extents (1, 1, 3) around globals 678–680 at 484608 and global 88 equal to 3 at 484639. Failing the conjunction runs the loop with WAIT at 484653 and the next instruction at 484657. Subtract the block base 477883 to get 6774. [The locate handler](../../../src/engine/ScmGameCommands.ts#L155) uses [the stopped predicate](../../../src/simulation/ScmMission.ts#L2520), which on foot requires [speed below 0.01 and grounded](../../../src/main.ts#L10389).
3. On the successful attempt the menu was visible near (374.00, −119.64). The next sample had global 88 at 3 and INTRO2 at 8399. On the stalled attempt CJ was near (373, −121) at menu exit and eventually near (369, −124) with input still disabled. The first recording lacks the counter coordinates and shop flag. Compare the counter, grounded state, speed and shopping flag on the **same frame**. Test backing out immediately and after the eating animation. A test that only checks the debit, like the [Cluckin’ Bell purchase test](../../../tests/browser/interior-shops.spec.ts#L90), cannot detect this failure.

A third run recorded the counter itself at (374, −119.641, 1001.517). CJ was grounded and stopped at that point when the balance reached $298. Global 88 was still 1 at 295350 ms, then 2 at 296017 ms with the menu visible. By 297183 ms the menu had closed, global 88 was 3 and the scene was already underway. This confirms the successful ordering. A final position taken after the scene starts cannot diagnose the earlier locate check.

A [controlled follow-up](basics.md#mission-checks) isolated an out-of-bounds counter position as sufficient to hold this loop even after global 88 reached 3. The same report separates a $50 starting-balance assertion failure from gameplay.

**O11 · The health tutorial cannot flash the bar.** INTRO2 pairs FUDHLP1 with item 4 at 484354 and FUDHLP2 with −1 at 484413. [The PC enum](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Enums/eHud.h#L18) identifies health, and [the HUD](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Hud.cpp#L1644) tests the flash state. The web [command](../../../src/engine/ScmGameCommands.ts#L471) writes a field with no drawing consumer found. Verify the bar alternates, then remains visible after the second message. Normal low-health behavior is a separate check.

**O12 · Player protection during the return drive is incomplete.** At 488996 the script sets the player's cannot-be-dragged-out flag and clears it at 492723. [The adapter](../../../src/simulation/ScmMission.ts#L2118) stores a player-only bit. No reader was found in [entry logic](../../../src/simulation/CarEntry.ts#L967) or [the host](../../../src/main.ts#L4015). Compare an attempted forced exit between the calls and after cleanup. Do not extrapolate to the separate NPC path used for Ryder and the cycling companions.

**O13 · Missing audio and pickup timing.** The [instruction review and sequence checks](opening-recovery.md#o13-and-sequence-timing) identify the prop and the missing voice context. The Ryder pickup has no named lift clip. Queued pickups elsewhere now respect sequence order. Exact hand contact timing remains open.

## Saving after Ryder and after Tagging Up Turf

**Rechecked December 15.** Both [save and mission launches](shop-rechecks.md) passed with purchases and appearance keys intact. The table below records the original loss.

**O14 · High, purchases lost on reload in two campaigns.** In one profile, finish Ryder, enter the Johnson house, use the original save disc and reload. In the other, continue from Ryder through Tagging Up Turf on the same page, save there and reload. The sweeps position CJ at contacts and the disc. The haircut and meal were bought through the real menus. No purchase or appearance values were injected.

| Observed value | After Ryder, before → after reload | After Tagging Up Turf, before → after reload |
|---|---:|---:|
| Cash | $298 → $298 | $498 → $498 |
| Mission passes / mission respect | 2 / 6 → 2 / 6 | 3 / 9 → 3 / 9 |
| Hair texture key | 35494100 → 338913607 | 35494100 → 338913607 |
| Purchased-item flags set | 2 → 0 | 2 → 0 |
| Hairdressing / food spend | $50 / $2 → $0 / $0 | $50 / $2 → $0 / $0 |
| Total shopping spend | $52 → $0 | $52 → $0 |
| Clothing respect | 50 → 0 | 50 → 0 |

The hair model key stayed 1855579351, so checking only the model misses the texture loss. The runtime reported no subsystem faults in these snapshots. [Buying](../../../src/engine/ScmShopping.ts#L198) updates a separate ledger. [The save writer](../../../src/simulation/Progression.ts#L379) omits it and the equipped description, while [story capture](../../../src/simulation/introCheckpoint.ts#L155) preserves mission totals. [The reference save](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Shopping.cpp#L795-L814) records ownership separately. [The reference stats](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Enums/eStats.h#L35-L81) distinguish shopping totals from clothing respect. Both existing story checks passed. Extend them to compare these values and equipped hair without charging CJ a second time. This is the story reproduction of [S01–S03](README.md).

## Tagging Up Turf · SWEET1

**Separate checkpoint defect in the baseline.** See [rechecks after restoring collection awards](collectible-rechecks.md). [Finishing the last tag](collectibles.md) after this story milestone raised progress from 3 to 4. Saving and reloading twice raised it to 6 without further paint or mission passes. The controls at 99 and 50 tags stayed at 3.

**Replay result.** MAIN dispatched SWEET1 at 62245 on the same page after Ryder. The assisted sweep completed in 545 samples with `SWEET_1`, +$200, +3 mission respect, wanted level zero and control restored outdoors. Peak and post-cleanup tag alpha were both 255. [The existing assertions](../../../tests/browser/mission-sweep.spec.ts#L1824) also verified the saved tags, IWD1 gang strength 30 and the bedroom pickup after reload. MAIN then dispatched Cleaning the Hood at 62297. The sweep counted zero locate teleports within each mission. Its bot still assists movement, purchases and spraying, and explicitly places CJ at the contacts. This is evidence of working story gates under assistance.


**O15 · Spray detection searched a different set of objects.** [Fixed and checked across all 100 locations](tagging-rechecks.md#o15-and-o16). [The PC routine](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/World.cpp#L1269-L1305) takes up to 15 nearby buildings, then tests which are tags. The earlier web implementation began with just the tag list and capped that at 15. A tag behind fifteen earlier non-tag results could be paintable only in the web build. The synthetic dense case confirmed that difference. Actual failures occurred at the range boundary and when the street was unloaded.

**O16 · Progress and completion sound use different thresholds by design.** Both implementations count a tag when its alpha exceeds 228. From zero, 29 increments of 8 reach 232. Only the 32nd reaches the 255 cap and triggers the painted state. [The reference threshold](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/TagManager.h#L21) and [message timing](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/TagManager.cpp#L156-L166) agree with [the host’s count message and sound separation](../../../src/main.ts#L3911). [Reload checks](collectibles.md) preserved paint values 224, 232 and 255. The last two triggered the duplicate progress award. The mission checks area percentages at 501178, 503685 and 505202. A count before the sound is insufficient evidence of a bug.

**O17 · Dialogue tasks can face one another silently.** The two `TASK_CHAT_WITH_CHAR` calls at 503876 and 503888 pass opposite speaker roles. [Task conversion](../../../src/simulation/nativeScriptedPedTasks.ts#L245) omits the voice context. Verify audible speaker turns as well as the facing and duration. This is separate from the facial animation issue in O07.

For a stalled demonstration, inspect Sweet's task sequence at 499351 and 499500. The two progress reads use local 64. The later mission 102 stall in [M01](README.md) involves different tasks. Shared opcode use does not establish that Sweet gets stuck.

## Cleaning the Hood · SWEET1B

**Replay result.** The chained playthrough stopped at the original mission launch. In a separate [extended fixture](../../../tests/browser/script-sweet1b-flags.spec.ts#L138), the first 90-second wait for the den interior and its actors timed out during a system-wide slowdown. A one-worker repeat of the same test passed in 1.4 minutes, including the return from the den, Ryder's return, +3 respect, one mission pass, one stage advance, unchanged cash and restored control outdoors. The fixture stages positions and encounter outcomes and skips the dealer scene. This verifies the handoffs. The initial timeout is inconclusive for normal play.

**Full-cutscene follow-up.** An assisted direct launch using the native starting state reached dealer stage 2. Across 40 recorded approach samples the largest 3D distance to Ryder was 3.265 units. CJ entered LACRAK by sample 795 and returned outdoors by 890. The bot explicitly positions CJ for the final step through the [exit marker](../../../tests/browser/missionBot.ts#L1547), even though the report counts zero teleports. On the way back to Grove Street the failure capture showed CJ wasted, [overlapping banners](basics.md#what-the-player-actually-sees) and the instruction to return to Sweet’s house. The run ended at sample 1,058 with no mission pass, no reward and no story advance. There were no skipped or abandoned commands or page errors. The reported 99.6% is a bytecode reach metric. It is not mission completion. [Selected samples](basics-traces.json) include the dealer approach and the last return updates.

**O18 · The forced group order and the route to the den.** [The first correction](ride-replay.md) made the order at 512588 take effect. [The next correction](hood-rechecks.md) routes that task around a fence. The original locate boxes at 527201 and 527391 remain intact. The player still needs to return to Ryder if separated.

**O19 · Interior population gating remains open.** [The door and group replay](hood-rechecks.md#full-replay) passed with both characters back outdoors. The fixed map door and the population switch have separate causes. [Four door checks and the mobile group update](opening-recovery.md#o19-and-room-occupants) distinguish doorway crowds from room occupants. Calls at 519573 and 524558 change [the interior population switch](../../../src/simulation/ScmMission.ts#L2013). No corresponding population reader was found. At 521209 Ryder receives a specific door around (2169.72, −1673.14) with radius 20. The old NPC branch preserved only a boolean. [The follow-up](opening-recovery.md#o19-and-assigned-doors) checks two nearby doors and changing the model. Check existing occupants and new ambient spawns separately.

**O20 · Scene effects are incomplete.** [Both branches now restore normal speed](opening-recovery.md#o20-and-clearing-the-time-scale). Drunkenness is set to 100 at 516726 and reset at 518363 or 526902. [The setter](../../../src/engine/ScmGameCommands.ts#L897) updates state without a corresponding camera blur and decay path found. Two more queries at 512637 and 516638 depend on a stored response flag and a constant false result in [the adapter](../../../src/simulation/ScmMission.ts#L2008). [The early story test](../../../tests/browser/script-sweet1b-flags.spec.ts#L6) explicitly checks the current constant values and the stored interior bit. A green test cannot establish the effects.

## O21 · Money left behind by mission cleanup

**Confirmed in staged tests.** In Cleaning the Hood, the mission made five area clears in 50 game milliseconds. A $19 ground drop staged just inside each radius survived each callback. At 9,566 ms, [the cash collection routine](../../../src/main.ts#L6174-L6176) paid $38 in one tick. The balance rose from $350 to $388. A second run with the same five calls and no staged cash stayed at $350. These tests establish a cleanup defect when money is present. They do not show that the mission itself spawns extra cash.

The [nine profiles](clear-cash.json) separate the prologue's missing host call from the later missions' incomplete cleanup. Each staged row uses the live callback and inserts a cash record 0.3 units from its center immediately before the game processes it. The prologue skipped PROLOG1. For 11–14 the probe placed CJ near Grove Street, directly launched each script and skipped running scenes. It stopped shortly after the first clear. The offset is the [mission block start plus the instruction pointer minus 200,000](../../../src/engine/ScmRuntime.ts#L109-L114). Ryder reads its coordinates from variables, so the trace preserves their runtime values.

| Script | File offsets sampled | Radius | World calls | Cash left at each point |
|---|---|---|---:|---|
| INTRO | 281996 | 500 | 0 | Yes |
| INTRO1 | 456825 | 50 | 1 | Yes |
| INTRO2 | 479369 | 6 | 1 | Yes |
| SWEET1 | 495135 | 10 | 1 | Yes |
| SWEET1B | 512294, 512318, 512342, 512667, 512861 | 5, 5, 2, 6, 20 | 5 | Yes |

The [index](sites.tsv) has 43 clear sites in these blocks. The table covers nine distinct sites. INTRO incremented its counter even though [the dispatcher](../../../src/engine/ScmGameCommands.ts#L694) excluded it from the [world call](../../../src/simulation/ScmMission.ts#L2541). For later missions the [world handler](../../../src/main.ts#L9256-L9269) clears eligible pedestrians, traffic and fires but skips cash. The [restart handler](../../../src/main.ts#L714-L725) includes both [dropped cash](../../../src/simulation/MoneyDrops.ts#L86) and [temporary pickups](../../../src/simulation/WorldPickups.ts#L254-L262). The PC [area clear](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/World.cpp#L2822-L2832) calls [pickup removal](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Pickups.cpp#L729-L741) for nearby ordinary money and expiring one-time pickups.

**Collection checks.** Separate alley tests used the actual creation methods and called the mission adapter at radius four. A $37 [script pickup](../../../src/engine/ScmPickups.ts#L50) and a $21 [ground drop](../../../src/simulation/MoneyDrops.ts#L59) both stayed detectable after cleanup. Moving CJ onto them paid $37 and $21 respectively. Calling the drop pool’s removal helper directly on a $20 control made it undetectable, and CJ received nothing. Drop amounts vary with the game’s random draw.

**Regression check.** Seed ordinary cash inside and outside the sphere plus a permanent pickup inside. Clear it with a normal mission instruction and verify both the [script query](../../../src/main.ts#L9367) and the actual payout after contact. Only the ordinary cash inside should disappear. Keep opening population order under separate test as described in O03.

Run the [cash probe](../../../scripts/research/clear-cash.mjs) with Vite on port 5331. Each mode writes its trace under `artifacts/gameplay-audit/clear-cash-<mode>/`.

```sh
for mode in intro 11 12 13 14 14base money wad control
do
  node scripts/research/clear-cash.mjs 5331 "$mode"
done
```

## Replaying the opening

Use the original checkout, locally published world assets and the repository dependencies. With Vite running on 5298, run each of these from the project root.

~~~sh
node scripts/research/opening-gameplay.mjs 5298 full
node scripts/research/opening-gameplay.mjs 5298 PROLOG1
node scripts/research/opening-gameplay.mjs 5298 PROLOG3
~~~

The [sampler](../../../scripts/research/opening-gameplay.mjs) writes local timeline data, handoff and idle screenshots under `artifacts/gameplay-audit/<mode>/`. Its idle player position uses renderer coordinates (x, elevation, −y). The bike and sweep coordinates use native axes. These commands use Playwright's own Vite server on a separate free port. Run one at a time. Allow up to 720 seconds per assisted mission plus setup.

~~~sh
run_mission_sweep() {
  PW_PORT=5314 SWEEP_ACTIONS=1 npx playwright test tests/browser/mission-sweep.spec.ts --project=parallel --workers=1 --retries=0 --reporter=list
}
SWEEP_REPORT_PATH=artifacts/gameplay-audit/fresh.json SWEEP_SECONDS=300 SWEEP_FRESH_INTRO1=1 SWEEP_TUTORIAL_KEYBOARD=1 SWEEP_INTRO1_KEYBOARD=1 SWEEP_INTRO1_WIDE_TURN=1 SWEEP_INTRO1_PEDAL_TAPS=1 SWEEP_INTRO1_SURFACE_RETURN=1 SWEEP_WATCH=65,66,67 SWEEP_GLOBALS=448,65 SWEEP_LOCALS=45 run_mission_sweep
SWEEP_REPORT_PATH=artifacts/gameplay-audit/reverse.json SWEEP_SECONDS=370 SWEEP_INTRO1_REVERSE=1 SWEEP_FRESH_INTRO1=1 SWEEP_TUTORIAL_KEYBOARD=1 SWEEP_INTRO1_KEYBOARD=1 SWEEP_INTRO1_WIDE_TURN=1 SWEEP_INTRO1_PEDAL_TAPS=1 SWEEP_INTRO1_SURFACE_RETURN=1 SWEEP_WATCH=65,66,67 SWEEP_GLOBALS=448,65 SWEEP_LOCALS=45 run_mission_sweep
SWEEP_REPORT_PATH=artifacts/gameplay-audit/north.json SWEEP=11 SWEEP_SECONDS=240 SWEEP_NATIVE_STATE=1 SWEEP_INTRO1_KEYBOARD=1 SWEEP_INTRO1_NORTH_ROUTE=early SWEEP_INTRO1_PEDAL_TAPS=1 SWEEP_INTRO1_SURFACE_RETURN=1 SWEEP_WATCH=65,66,67 run_mission_sweep
SWEEP_REPORT_PATH=artifacts/gameplay-audit/chain.json SWEEP_VERIFY_EARLY_SWEET_CHAIN=1 SWEEP_SAVE_SWEET1=1 run_mission_sweep
SWEEP_REPORT_PATH=artifacts/gameplay-audit/ryder.json SWEEP_VERIFY_INTRO2=1 SWEEP_SAVE_INTRO2=1 SWEEP_SECONDS=500 run_mission_sweep
PW_PORT=5314 SWEEP_STAGED_INTRO1=1 SWEEP_SAVE_INTRO1=1 npx playwright test tests/browser/intro-handoff.spec.ts -g 'skipping PROLOG1' --project=parallel --workers=1 --retries=0
SWEEP_REPORT_PATH=artifacts/gameplay-audit/cleaning.json SWEEP=14 SWEEP_REQUIRE_SWEET1B_PASS=1 SWEEP_FULL_CUTSCENES=1 SWEEP_SECONDS=650 run_mission_sweep
PW_PORT=5314 SWEEP_FULL_SWEET1B=1 npx playwright test tests/browser/script-sweet1b-flags.spec.ts -g 'skipping' --project=parallel --workers=1 --retries=0
~~~

Inspect the JSON fields `passed`, `ended`, `waitingAt`, `gaveUp` and `teleports`. A reporting-only sweep can exit successfully after mission failure. The assisted Ryder and chain runs used temporary copies of [the sweep](../../../tests/browser/mission-sweep.spec.ts#L134) with extra read-only samples. The original commands reproduce the mission path without those additional log entries. Exact trajectories and menu timing vary.


### Collecting the additional shop samples

The temporary instrumentation reads the following values in the sweep's page context. Sample before and after the shop buttons, after `INTRO_2`, immediately before clicking Save checkpoint and after the reloaded house settles. The [trace extract](opening-traces.json) calls the first stalled run `early`, the second chain `follow` and the third counter replay `recheck`. In counter records `globals` lists indices 88, 676 and 10033 and `stats` lists 31 and 20. In purchase records those values are keyed by index.

~~~js
const g = window.__game
const m = g.missionForProfiling()
const r = m.runtime
const b = r.game
const sample = {
  ms: m.elapsed,
  pos: r.world.pedPosition(1),
  goal: [678, 679, 680].map(i => r.globals.getFloat32(4 * i, true)),
  stopped: r.world.pedIsStopped(1),
  control: m.playerControl,
  menu: b.menus.inUse.some(Boolean),
  globals: [88, 676, 10033].map(i => r.globals.getInt32(4 * i, true)),
  threads: r.active.map(({thread: t}) => [t.name, t.ip - t.base]),
  cash: g.sim.money,
  hair: b.clothes.textureKeys[1],
  bought: b.shopping.hasBought.filter(Boolean).length,
  stats: [31, 20].map(i => b.stats.get(i))
}
~~~
