# Ryder disappearing after the dealer scene · December 16

## Why the mission ended

A [browser test](../../../tests/browser/script-sweet1b-flags.spec.ts) could fail when the player watched the full dealer cutscene. The test launches mission 14 directly, skips the preceding movie and moves the occupied Greenwood to the marker. The game runs the exits, the dealer scene and the return to the street. The skipped dealer scene passed even when the longer version failed.

The following samples came from one failed replay before the fix. Height is measured at Ryder's feet in browser coordinates. His script health is separate from the movement controller's player state.

| Game time in seconds | Area | Height | Health | Event |
| ---: | ---: | ---: | ---: | --- |
| 10.133 | 3 | 12.48 | 500 | Interior cutscene running, street body still enabled |
| 13.166 | 3 | −68.58 | 500 | Street no longer supporting the actor |
| 92.916 | 0 | −98.78 | 500 | Control restored |
| 92.950 | 0 | 13.19 | 0 | Placed beside the player, stage 1 |
| 92.983 | 0 | — | — | Script and actor gone |

Mission 14 switches to area 3 at byte 513501 and back to 0 at 513610. The script places Ryder at 513921, sets local 102 to 1 at 514258 and checks for his death at 514295 and 514380. The failure branch here is valid. Changing the script or extending the timeout would leave the underlying fall in place.

## Two independent fixes

1. [WorldPedestrians](../../../src/simulation/WorldPedestrians.ts) gives pedestrians a concrete area. The [PC entity constructor](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Entity/Entity.cpp#L106-L119) initializes the normal world. Area 13 is shared. The controller skips movement, ground reads and buoyancy while the character's area is unloaded. Disabling a Rapier body alone still allowed the movement controller to simulate a fall. The test samples the street actor twice, five game seconds apart, then checks the return to the mission.
2. [CPed::Teleport](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Entity/Ped/Ped.cpp#L3713-L3729) resets motion. The browser previously did this only for a deferred floor lookup or a placement using the model origin. [A group teleport test](../../../tests/browser/script-group-teleport.spec.ts) reproduced a downward velocity surviving a move onto loaded ground. The test now requires the old fall and velocity to clear immediately, before another physics tick.

## Shop regression during development

Assigning every new character to the street initially broke both meal counters. At byte 1337, junkfud.scm creates the cashier without a separate area command. [The script pool](../../../src/simulation/ScmPedPool.ts) captures the current interior when the command runs. This is an inference from the game script and browser replays. An explicit assignment overrides it. [The pool test](../../../tests/scm-ped-pool.test.ts) changes scenes before the model arrives, finishes two loads in reverse order and rebuilds the character through boarding and exiting. Both [restaurant tests](../../../tests/browser/interior-shops.spec.ts) passed after this change.

## Replay results

The full dealer scene and the skipped version both returned control with the mission active and Ryder nearby. The extended skipped-scene replay entered and left the den, returned home and registered SWEET1B once. The pass count and story stage each increased by one. Respect rose by three and cash was unchanged. All nine den actors were released. Travel and the encounters were staged, so this measures progression separately from the difficulty of getting there.

The same build passed the [New Game and Load Game tests](../../../tests/browser/new-game.spec.ts). Two fresh [first-load runs](../../../scripts/research/first-load.mjs) in Chrome with 667 × 375 touch emulation compared the development server with a production build served locally at `/web-gta/`. Labels, enabled states, positions and dimensions matched on eight campaign controls and nine load controls. Both opened slot 4 with no page errors. The deployed site was not changed.

## Reproduce

From the repository root with game data installed, run the following checks. The extended version stages the dealer encounter, travel and den encounters to exercise mission logic.

```sh
node scripts/port/disasm.mjs 14
node scripts/port/disasm.mjs junkfud.scm
npx vitest run tests/scm-ped-pool.test.ts
npx playwright test tests/browser/{script-sweet1b-flags,script-group-teleport,script-entry-exit-history}.spec.ts --workers=1 --retries=0
SWEEP_FULL_SWEET1B=1 npx playwright test tests/browser/script-sweet1b-flags.spec.ts -g 'after skipping' --workers=1 --retries=0
npx playwright test tests/browser/interior-shops.spec.ts -g 'meal|pizza' --workers=1 --retries=0
```
