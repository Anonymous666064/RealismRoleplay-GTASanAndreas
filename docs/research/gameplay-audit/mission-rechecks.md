# Starting a mission and understanding why it ended

December 15, 2026 · [First controls](basics.md) · [Recorded checks](mission-rechecks.json) · [Save and contact replays](shop-rechecks.md)

## A09 · Starting Big Smoke while a walk owns the player

At the original house marker, the old game could launch Big Smoke while a script was still walking the player away from the contact. The web host counted climbing and doors as primary tasks while leaving out the active walking task. The [script task state](../../../src/simulation/playerScriptTasks.ts#L164-L168) and [mission checks](../../../src/main.ts#L10465-L10480) now cover this case.

Both Chrome profiles started a new game, deliberately skipped PROLOG1 and used the tutorial BMX. The [probe](../../../scripts/research/alley-gameplay.mjs) placed the player at the first contact. It supplied no story counters and made no changes to the result of the mission-start check.

| Profile | INT at file byte 61886 | Observed result |
|---|---|---|
| Free to move | Eligible at 11,100 ms | INTRO1 present at 11,667 ms |
| Walk eight units west from the marker | Blocked at 11,067, 11,333 and 11,600 ms | The walk finished without launching INTRO1. The probe put the player back at the marker. Eligible at 16,400 ms and INTRO1 present at 16,967 ms. |

### Jump and landing

[The regression test](../../../tests/browser/mission-start.spec.ts) reads the actual five-byte player check from Sweet's contact at 62185 and runs it against the live player during a Space jump. It isolates that check from distance to the marker. It does not assert that jumping by itself used to launch a mission.

| Condition | Allowed before | Allowed after |
|---|---:|---:|
| Idle before and after the jump | 2 of 2 | 2 of 2 |
| Scripted standstill | 1 of 1 | 0 of 1 |
| Airborne | 36 of 36 | 0 of 36 |
| Grounded with landing still playing | 30 of 30 | 0 of 30 |

The [PC mission check](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Entity/Ped/PlayerPed.cpp#L227-L253) distinguishes driving from other primary tasks. [Pedestrian control](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Entity/Ped/Ped.cpp#L1852-L1855) excludes being in the air, landing and arrest. The [shared web check](../../../src/main.ts#L2306-L2310) also waits out the launch animation. The script has [72 call sites](sites.tsv), including 58 in MAIN. Coverage of the full task and event queues remains incomplete.

**Test setup exposed by the fix.** The [touch reload test](../../../tests/browser/safehouse-save-flow.spec.ts#L55-L106) used to jump straight from the bedroom to the outdoor contact while the interior was loaded. It could launch while the player was falling. It now uses the house exit, waits for outdoor ground and an empty door stack, then confirms the same Ryder branch starts.

## Mission interruption with the world still running

Previously the host reported a stopped runtime. A [single thread can also fail](../../../src/engine/ScmRuntime.ts#L225-L239) and retire while MAIN continues. [Mission cleanup](../../../src/simulation/ScmMission.ts#L5785-L5812) can restore the camera, controls and free roam. The player could see the mission end without a pass or an explanation.

[The browser test](../../../tests/browser/mission-interruption.spec.ts) runs a clean ending, an isolated background script error and the same deliberate arithmetic error after a foreground mission takes control. The first two cases stay quiet. The third now shows “Mission interrupted by a script error. You can keep exploring.” Control returned, the pass count stayed at zero and the runtime was still running. The console warning retains the failing command and location. The test deliberately injects this condition. Neither opening purchase replay encountered it.

**Still open.** A missing adapter can skip an individual command without retiring the thread. [The handler](../../../src/simulation/ScmMission.ts#L3420-L3444) counts such skips. The new warning only covers a foreground mission that actually stops. A visible warning does not repair the original unsupported instruction. The station tutorial and phone prompts can still compete during the first visit.

## A12 and A13 · Reading the result on a phone

The mission result now moves below the death or arrest message while both are on screen. The active message follows the HUD bounds without restarting its timer or fade. Portrait text keeps at least 80% of its undistorted width. This is a web layout choice.

[Pixel comparisons](../../../scripts/research/hud-overlap.mjs) used both message orders, seven viewports and the game's font. At 844 × 390 the two layers had shared 1,034 painted pixels. The new count was zero in all 14 cases. Rotating to 390 × 844 changed the visible death message from 144.01 × 36.56 to 164.59 × 79.13 pixels. Reissuing it in portrait produced the same measurement. The small landscape case was 568 × 320 and the smallest portrait case was 320 × 568. These are Chrome viewports, with physical device checks still open.

## Repeat the checks

Use a local Vite server on port 5331 for the research scripts. Playwright starts a separate server.

```sh
node scripts/research/alley-gameplay.mjs 5331 contact-free --recheck
node scripts/research/alley-gameplay.mjs 5331 contact-return --recheck
node scripts/research/hud-overlap.mjs 5331 --recheck
node scripts/research/hud-overlap.mjs 5331 --recheck --busted
PW_PORT=5362 npx playwright test tests/browser/{mission-start,mission-interruption,hud-big-message-styles,touch-wasted,seated-arrest}.spec.ts --workers=1 --retries=0
```
