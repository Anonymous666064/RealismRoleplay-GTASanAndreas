# Script work during the opening ride

[Gameplay audit](README.md) · December 16, 2026

## Following the scene owner

During 120 game ticks of the first scene, [the mission host](../../../src/simulation/ScmMission.ts) asked for the entire active script list 120 times. That produced 3,120 temporary records just to check if the thread which loaded the scene still existed. [The runtime](../../../src/engine/ScmRuntime.ts) now checks the live list directly. Over another 120 ticks it built zero lists and the scene stayed active throughout both samples. These counts measure work avoided. They do not measure a change in frame rate.

Checking by name alone would let a new attempt keep a previous scene open. [The retry test](../../../tests/scm-runtime.test.ts) reuses the same name and the same script slot with a new thread. Only the new thread counts as present.

## Starting street scripts

A background scan used the same full list a mission can request to find a random pedestrian. Every half second it computed positions and headings and prepared roof queries, then discarded almost all the results. The new [population queue](../../../src/simulation/WorldPedestrians.ts) records new non-police pedestrians in creation order, drops removed characters and checks eligibility after the caller has had a chance to assign mission ownership.

Two Chrome runs spawned one eligible character near the house, waited for the first money update and watched another 6.5 seconds. The population can change between runs.

| Measurement | Periodic scan | New arrivals |
| --- | ---: | ---: |
| Time to first script action in the sample | 400 ms | 66 ms |
| Full street lists built for registration | 14 | 0 |
| Descriptions prepared by the full search | 37 | 0 |
| Model lookups for registration | 37 | 2 |
| Population at the end of the sample | 5 | 2 |

The [idle test](../../../tests/browser/ped-brains.spec.ts) checks ten passes over an unchanged population. No list or model lookups are needed and the character remains available to a normal search. On moving across town in a separate test, the original character and its thread left together. Another character could start a different instance.

## One character, one script

The [PC registration check](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/ScriptsForBrains.cpp#L237-L257) skips a character who already has a script before drawing a random number. Its [type table](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/ScriptsForBrains.h#L16-L24) supplies the [running thread type](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/ScriptsForBrains.cpp#L110-L130). The [mobile build](https://github.com/Google61/gta3sa.app/tree/67f70cb72eb207aeca650ea9e8c10b0e7dda166a) checks the pedestrian flags for type 0 at 0x1001f4f34, passes 1 for an object at 0x100202220 and uses 3 and 5 for named registrations at 0x1001fbee0 and 0x1001fe2a8.

The browser had separate numbers for registration and execution. In particular, a shop customer started type 2, reserved for a pedestrian generator. [One table](../../../src/engine/ScmScriptBrains.ts) now supplies both. In the [overlap test](../../../tests/script-map-attractor.test.ts), an existing shop customer was also eligible for a random script. Before the ownership check it ran two scripts at once. Afterward only the shop script ran, with no extra random draw.

A separate [shop test](../../../tests/browser/map-attractor.spec.ts) placed two standing characters directly in the exterior while the counter was in interior 9. Their bodies were disabled. In two seconds neither moved and the collision check ran zero times. Staging both in the loaded interior restored the blocked approach and second attempt. Production area filtering is unchanged.

## A ride from New Game

The test opened New Game in desktop Chrome with touch emulation, a 667 × 375 viewport and 130% controls. The rider tapped Skip during cinematics, cycled from the alley to the house, walked to the entrance and started the chase. No checkpoint was loaded. The rider had 100 health at the house and 28.852 on reaching the midpoint at 206.066 seconds of game time. The first 14 losses all occurred with INTRO1 first in the script list.

In 105 approach samples and 1,759 chase samples, the recorder saw 29 distinct street characters with scripts. No handle appeared twice in a sample. No subsystem fault, abandoned script or skipped command was reported. The only pedestrian script observed was DEALER. The separate shop test covers overlapping assignments.

[The observations](opening-owners.tsv) group each script by its character handle, world actor ID and type. The first and last times are sample times. For example, at 121.833 seconds the mission moved the player across town. A character 1,660.79 m away remained visible in the script list at 122.016 seconds. That character disappeared by the next sample at 122.116 seconds, before cycling resumed. Several browser reads shared the same game time during the move.

The [ride driver](../../../scripts/research/keyboard-ride.mjs) now exposes the fields from this experiment through `--street-scripts`. The approach log samples once per wall-clock second. The chase log samples at the driver's input checks. Each row records the first thread name in `head` and each character script in `crowdScripts` as name, handle, actor ID, type and horizontal distance in metres. Changes between samples can be missed. With a Playwright development server running on port 5396, repeat the route with

```sh
node scripts/research/keyboard-ride.mjs 5396 crowd-full --touch --full --compact --health --ryder --crossings --regroup --street-scripts
node scripts/research/ride-health.mjs artifacts/gameplay-audit/touch-crowd-full/trace.jsonl
```

## Checking the final turn

In the [earlier ride](chase-direction.md#compact-touch-recheck), the escort dropped its target at 195.783 seconds near x = 2312.44. The installed script at byte 468245 checks a box centered at x = 2341.85 with half width 30. Bytes 468289 and 468294 clear the previous task and start ordinary traffic movement at speed 20. The observed change matched that boundary. This check left the mission and [health rules](bank-drive.md#health-on-the-final-approach) intact.

On the fresh ride the escort was still following at 307.183 seconds and x = 2310.91. At 307.316 seconds and x = 2313.43 it was cruising at 20. [The health log](opening-health.tsv) records 19 losses. The player ran out of health at 307.650 seconds, about 173 m from the centre of the finish at (2493.82, −1669.91). INTRO1 was still running at offset 11567 and the pass counter was zero. This is the second recent loss on the last straight. How often a new player can finish remains open.

A [separate staged retry](../../../tests/browser/intro-handoff.spec.ts) reached the house, saved, reloaded and launched INTRO2. This verifies the mission handoff independently of the difficulty of riding the route. The focused checks passed TypeScript, 335 unit tests across 19 files and 26 distinct browser cases including the corrected shop setup.
