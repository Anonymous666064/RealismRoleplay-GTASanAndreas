# Open gameplay gaps

The fidelity target is PC 1.0. Engine research also uses the pinned iOS package. See [asset provenance](ASSETS.md).

| Area | Remaining work |
| --- | --- |
| Campaign | Extend [story saves beyond Badlands](research/gameplay-audit/angel-pine.md). [Group routing and opening controls](research/gameplay-audit/hood-rechecks.md) need unassisted phone coverage. Retest [accidental scene skips](research/gameplay-audit/scene-input-rechecks.md) on a physical phone and controller. Finish a playable run of every mission with its own objectives, NPC tasks, cutscenes, and cleanup. Use the [script census](port/CENSUS.md), [sweep results](port/STATUS.md), and [mission roadmap](port/ROADMAP.md) to find unverified sequences. |
| Side jobs and minigames | One Paramedic replay completed all 12 levels and 78 rescues with staged ambulance positioning, live patient pickups, hospital drop-offs, payouts, and the 176 health cap. Controller runs finished level 1 with and without the audio banks. The longest run also boarded both level 2 patients using regular driving inputs. A staged Vigilante replay cleared 12 waves, credited all 78 suspects as criminals, paid $32,500, unlocked 150 armour, and continued to level 13. Staged aim replays cleared the first wave with the Rhino's standard fire control and a rifle. The rifle replay verified that the script's forced-death flag kept the suspect in the driver's seat. A Los Santos junction replay checks the PC route seed with the vehicle level-transition bit clear and set. Verify both jobs with regular controls throughout. Finish the casino, rhythm, sports, and dating flows. |
| Interiors and customization | Expand ambient interior population and staff, complete clothing and tattoo model changes, refine [procedural haircut styles](research/gameplay-audit/barber-rendering.md), and verify wardrobe and tuning-shop flows end to end. Some shop speech banks are unavailable. |
| Movement and vehicles | Check vehicle collision across interiors after the [visibility fix](research/gameplay-audit/scene-input-rechecks.md). Compare movement, camera, and animation transitions with reference traces. Verify specialized vehicle controls, flight choreography, and vehicle damage across missions. |
| Population, police, and combat | Complete task and damage-event responses, population scheduling, cover behavior, roadblock placement, and pursuit and arrest exceptions. See [combat and population](research/COMBAT_AND_POPULATION.md) and [police](research/NATIVE_POLICE.md). |
| Audio | Complete speech selection and dispatch behavior. See [radio and speech asset limits](ASSETS.md). |
| Rendering and streaming | Match reference captures for remaining lighting, effects and equipment behavior. Measure frame pacing, memory and terrain handoffs on long routes and physical phones. |
| Mobile verification | Verify long sessions, browser interruptions, and controls in full missions on physical phones and tablets. Check cached play and recovery at the edge of downloaded terrain. |

Use the [engine census](port/ENGINE_CENSUS.md) for individual routines, the [fidelity audit](FIDELITY_AUDIT.md) for implementation evidence, and the [research register](research/SOURCES.md) for sources.

[Tagging checks](research/gameplay-audit/tagging-rechecks.md) cover all 100 tag centers and scripted placement at the rooftop corner. Full manual missions on phones and [procedural interior occupants](research/gameplay-audit/opening-recovery.md#o19-and-room-occupants) remain open.

[Touch route and timing checks](research/gameplay-audit/mobile-clock-rechecks.md) cover two rides from the alley to Ryder, the game clock, independent bicycle lean input, the doorway camera and three script switches. The [bicycle balance checks](research/gameplay-audit/bicycle-balance.md) cover physical weight transfer, recovery after a fall and a third ride to Ryder. [Opening recovery](research/gameplay-audit/opening-recovery.md) covers the full walk back after arrest, hospital and station prompts, health progression and assigned interior doors. Physical phones and the original alley interruption still need verification.

[Opening traffic rechecks](research/gameplay-audit/traffic-rechecks.md) cover companion holds, bike spacing, vehicle dimensions and phone instructions. All five attempts in that round ended with zero health. [Later chase replays](research/gameplay-audit/chase-rechecks.md) reached mission completion with keyboard and touch after correcting the BMX vehicle class and testing the uphill kerb. The new driving task checks cover missed boarding and loss of a seat.

[Opening and slope checks](research/gameplay-audit/slope-checks.md) cover scene input, timed camera motion and riding out of both bowls. A touch replay completed the chase after staged travel to the house. Rapid health loss and close traffic still need investigation.

[Bicycle rechecks](research/gameplay-audit/bicycle-rechecks.md) cover repeated kerb lifts, midair steering, loose vehicle parts, companion collisions and phone camera framing.

[Opening rechecks](research/gameplay-audit/opening-rechecks.md) cover inadvertent skips, the BMX camera, phone controls, escort contact and navigation. [Shop tests](research/gameplay-audit/shops.md) cover food and barber progression. [Counter rechecks](research/gameplay-audit/counter-rechecks.md) cover the post-purchase lock and the sweep’s cash expectations.

[Mission cleanup tests](research/gameplay-audit/opening.md#o21--money-left-behind-by-mission-cleanup) found collectible cash left behind by nine area clears across five opening scripts.

[Movement and controller tests](research/gameplay-audit/movement.md) found a pickup timer that freezes on the BMX and in cars, two radio buttons that both tune forward and a missing controller input for Trip Skip.

[Collection rechecks](research/gameplay-audit/collectible-rechecks.md) verified single payouts on both 50-location tours and one-time completion of tags and snapshots. The phone prompt still interrupts the station tutorial.

See the [opening save replays](research/gameplay-audit/shop-rechecks.md) and [mission starts, interruptions and rotating the HUD](research/gameplay-audit/mission-rechecks.md). Rendering the saved outfit and extending story checkpoints beyond the opening branches remain open.

See [core rechecks](research/gameplay-audit/core-rechecks.md) for the assisted BMX chase pass, hospital transfer, recovered controls, visit history and remaining mission checks. See [Ryder navigation](research/gameplay-audit/navigation.md) for the original shop marker failures and their rechecks. See [basic controls and entry](research/gameplay-audit/basics.md) for the ledge drop, wall crossing and misleading touch button. See the [opening mission replays](research/gameplay-audit/opening.md) for the BMX chase and Ryder’s pizza counter. The [December 2026 gameplay audit](research/gameplay-audit/README.md) also includes checkpoint reproductions, browser regressions and a command index by script offset.
