# Mission failures, retries and touch controls

[Cutscene and terrain checks](cutscene-terrain.md) cover vehicles falling through the street, characters sinking into pavement and blocked exits before animations load.

[Audit overview](README.md) · [Opening missions](opening.md) · [Test results and script offsets](mission-retries.json)

## A restart could leave the old scene in charge

A sleeping mission still had its old wake time after a restart. In a second failure mode the mission had already returned to its failure handler when a Skip press sent it back into the scene. This reproduced with both a restart and a forced failure. A normal Skip was the control.

The [PC scheduler](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Scripts/RunningScript.cpp#L910-L935) checks the scene label, death or arrest, forced failure and the timer in that order. Its [restart handler](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Scripts/RunningScript.cpp#L375-L394) clears the wake time. The [mobile build](https://github.com/Google61/gta3sa.app/tree/67f70cb72eb207aeca650ea9e8c10b0e7dda166a) agrees at 0x1001ce07c–0x1001ce130 and 0x1001df934–0x1001dfa00.

[ScmThread](../../../src/engine/ScmThread.ts#L1376) now lets the [scheduler](../../../src/engine/ScmRuntime.ts#L184) apply recovery between the scene jump and the timer check. A restart wakes the thread immediately. A plain forced failure retains a pending wait. [Five bytecode cases](../../../tests/scm-missions.test.ts#L214) exercise those differences with a ten-second wait.

## A saved failure could behave like a first attempt

The [touch test](../../../tests/browser/safehouse-save-flow.spec.ts#L224) stages the first pass and places the actual Ryder script inside its one-second wait. The host reports a restart. The original failure code ran in 33–34 ms, returned control and left one mission pass. The save disc originally dropped the retry flag. Saving and reloading now returns one Ryder contact, one pass and the retry flag. The test injects the restart and moves to the save disc. It does not simulate a whole failed outing.

[Checkpoint loading](../../../src/simulation/introCheckpoint.ts#L125-L140) keeps only relevant flags for open missions. Existing saves remain readable. Where an old save omitted a retry flag, the next attempt follows the first-attempt path until the script records it again.

| Mission | State kept across saves | What was exercised |
| --- | --- | --- |
| Ryder | Prior failure | Failure handler, touch save, reload, barber scene skip eligibility |
| Doberman | Two separate scenes | Both original skip checks with and without prior viewing |
| Home Invasion | Tutorial shown | Checkpoint round trip |
| OG Loc | First or second drive destination and script help flag | Original script on attempts with zero, one and two destinations reached |
| [Badlands](angel-pine.md) | The script set global 8832 | The original drive prompt appears only on the eligible retry |
| Gray Imports, Madd Dogg’s Rhymes, The Green Sabre | Reached the drive destination | Checkpoint round trips and story prerequisites |
| High Stakes, Low-Rider | First-win record and the opening race count | Replayed the original results branch after loading a completed race |

The [retry tests](../../../tests/progression.test.ts#L770) stop at the join of the script branches. They check which option the player receives. The [race test](../../../tests/story-territory.test.ts#L110) previously registered CESAR_1 a second time when the results routine was explicitly re-entered. The main race contact was already closed. This does not establish that a player could immediately replay the race from that contact.

## Two separate mobile buttons

* **Scene Skip** used to require a jump label or a running cutscene. The installed script also has 31 direct button checks. The [interpreter](../../../src/engine/ScmThread.ts#L1340) tracks whether changing the input would change the complete condition. The [touch test](../../../tests/browser/touch-cutscene.spec.ts#L38) loops the actual Burning Desire condition and its success write. Either guard hides the button. With both satisfied a tap sets the success flag and ends the loop. A zero label and a blocked mobile script do not offer Skip.
* **Trip Skip** remained tappable in widescreen. The [HUD check](../../../src/main.ts#L7045) now runs after script updates alongside radar visibility, following the [PC HUD](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Hud.cpp#L346-L365). The [phone test](../../../tests/browser/touch-trip-skip.spec.ts#L19) hides the radar, restores it and uses the original trip offer.

These checks cover the browser build with emulated touch. The scripted branch tests isolate the conditions and leave the full mission routes and physical device testing open.

## Verification on December 15

[Opening handoff](../../../tests/browser/intro-handoff.spec.ts) passed with the full prologue and each intentional skip. The uninterrupted run kept the skip flag at zero, handed back control with $350 and 100 health, and placed the player and BMX within two units of their expected positions. The PROLOG1 run injected a death at the first rendezvous and checked that the mission was offered again. A separate PROLOG3 run used [walking and riding inputs](../../../tests/browser/introTutorial.ts) to reach the Grove Street marker and start INTRO1. That ride covers the approach to the house. For the later group chase, see the [chase replays](bike-traffic.md).

The combined runs passed 57 distinct browser scenarios, counting the keyboard route separately and counting reruns once. The full unit run passed 19,849 with 51 skipped. Type checking, production build and audit link and offset checks passed. The build warned about chunk size. Some staged vehicle arrivals logged a terrain support warning before passing their position and ride checks. The [follow-up](cutscene-terrain.md) reproduces two falls and distinguishes them from warnings on test ramps.
