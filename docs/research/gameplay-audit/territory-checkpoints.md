# G01 and G02 · Territory and story saves in Los Santos

[Audit index](README.md) · [Measurements](territory-checkpoints.json) · [Previous CRASH checks](crash-checkpoints.md)

## What the player sees

A new game showed 53 coloured territory overlays in the starting alley. Mission activity had already reduced the next attack countdown to 30 seconds. With [campaign activation](../../../src/simulation/GangWars.ts) controlled by the script, the same alley has zero overlays. The timer stays still. The radar gains territory colours when the campaign enables them. The [runtime](../../../src/engine/ScmRuntime.ts) also clears the training and permission flags on mission cleanup, including an interrupted mission.

Previously, saving after Doberman lost the story checkpoint. The next two milestones had the same problem. [The checkpoint](../../../src/simulation/introCheckpoint.ts) now distinguishes all three, including the two that share a Sweet progress value. The table uses byte offsets in the installed main.scm and its global space.

| Last pass | Pass block | Globals 1808 and 1832 | Mission respect added | Next contact checked |
| --- | --- | --- | --- | --- |
| Doberman | 685252–685693 | 8, 0 | 40 | SWEET7 |
| Los Sepulcros | 678345–678424 | 9, 0 | 10 | DRUGS4 after the other branches are complete |
| Reuniting the Families | 1167764–1167824 | 9, 1 | 15 | LA1FIN2 |

The story thread at 95768–95927 introduces the final contact once Sweet, Ryder, Smoke, Loc, CRASH and the race are complete. When global 228 is still zero the thread gets to deliver that introduction. When it is one, the loader recreates the contact from 64792. A pending phone call can postpone a marker launch. In a separate touch check answering the phone changed global 5656 from zero to one, and SWEET7 could start after the call.

[Territory restoration](../../../src/simulation/territoryCheckpoint.ts) saves each district by label with its dealer strength and all ten gang strengths, including zeroes. It updates the live records shared by the map and population after the mission unlocks run. The loader uses the income site in 685327–685361 to find the new pickup handle and connects it to one TCASH thread. It restores the shops and markers from 685361–685426 and 685444–685686. Street respect and mission respect have separate counters.

## Evidence

The [touch save test](../../../tests/browser/safehouse-save-flow.spec.ts) stages the prerequisites, runs the installed Doberman pass block, uses the save disc and reloads. It recovers 14 passes, 86 mission respect, 107.5 street respect, the changed district strengths and a single income site. The daily rate updates to 1,150 at 23% territory. [Contact checks](../../../tests/browser/los-santos-contacts.spec.ts) load prepared later checkpoints and observe one launch each, including both introduction states. [Unit checks](../../../tests/story-territory.test.ts) cover changed district order, malformed rows, high street respect, cleanup and the later story guard.

The PC reference starts with [territory disabled](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/GangWars.cpp#L79-L87), saves [zones](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/TheZones.cpp#L368-L384) and [territory state](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/GangWarsSaveStructure.cpp#L6-L48) and [rebuilds colours after load](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/GenericGameStorage.cpp#L203-L206).

In the [mobile arm64 build](https://github.com/Google61/gta3sa.app/tree/67f70cb72eb207aeca650ea9e8c10b0e7dda166a), the dispatch at 0x1001ff43c sends commands 2220 and 2211 to 0x1001fff60 and 0x100200130. They write bytes 0x100725221 and 0x10072523d via 0x100200824. Cleanup clears them at 0x1001ca164–0x1001ca174 and 0x1001ca1a8. The mobile ownership count at 0x1001b09a8–0x1001b0a64 includes a nonempty tie. The [PC comparison](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/GangWars.cpp#L970-L994) is strict. This port retains the mobile rule.

## Remaining limits

These are staged checkpoint and launch tests. A continuous campaign through these missions remains unverified. The format preserves the next attack countdown, district state and counters. It cannot resume the actors and orders of a live territory incident. [Angel Pine checkpoints](angel-pine.md) extend resume through Badlands and disable territory battles after The Green Sabre. An old slot that never recorded a story checkpoint cannot recover that history.
