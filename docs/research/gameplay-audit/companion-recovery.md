# Regrouping on the first ride

## Riding all the way home without the group

A fresh game in desktop Chrome used touch input at 667 × 375 with maximum button size. The driver tapped Skip for the scenes, rode the original BMX from the alley, followed street waypoints on both legs and waited at the finish. This run omitted the optional brake for a trailing companion. Nothing repositioned the player or riders.

| Game time | What happened |
| ---: | --- |
| 287.65 s | The marked rider stopped at (2052.52, −1615.90). The player had pulled ahead on the road back to the house. |
| 305.98 s | The player reached the last three metres of the finish. |
| 591.55 s | The replay timed out. The blue marker was still 443.6 m away. The player had 93.4 health and zero passes. |

The 4,618 samples recorded no skipped commands, abandoned threads or subsystem faults. The warning told the player to stay with Ryder even though he could no longer catch up. This was a failed run. It reproduces the [distance rule](opening-rechecks.md#further-chase-observations) without staging it.

At offset 475506 in the installed main.scm, INTRO1 checks a square extending 130 units each way. At 475621 and 475632 it can hold both rider and vehicle outside that square. It checks the riders in turn. A waiting bike has to be released by the script before it can resume its route. Speed zero alone can also mean a normal stop, a corner or an obstacle.

The [radar data](../../../src/simulation/ScmMission.ts) identifies a marked companion whose bicycle is actually held. During the two existing separation warnings, the [HUD](../../../src/ui/nativeRadar.ts) now points the player back to the blue marker and shows straight-line distance rounded to five metres. With the radar turned off it points to the map instead. The mission keeps its timing, message history, positions and progress checks. Entering the release square restores the regular instruction. The game still requires the player to go back.

## What a mission counts as stopped

The [PC stop checks](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Scripts/TheScripts.cpp#L1083-L1112) check the vehicle for a seated character. On foot they exclude running stops, jump launch, glide and landing. Ryder uses a stopped-on-foot check for the pizza counter at 484608. That check and the shop state must agree.

The previous player path multiplied the change in horizontal position by 60. In one synthetic transfer it reported 780 m/s for a stationary BMX. A car passenger still reported zero after the vehicle velocity was changed to (3, 4, 0) m/s. The companion failed the stop test even at rest. In a jump from rest the player qualified twice while a jump animation was still active.

At `68b79081`, [the adapter](../../../src/main.ts) reads physical velocity only when a script requests motion. Riders and vehicles use the same stop threshold. The browser uses velocity as an approximation of the original displacement per step. At a fixed rate the native threshold corresponds to 0.5 m/s. Contacts and abrupt velocity changes can still differ from a displacement measurement. The [regressions](../../../tests/browser/script-stop.spec.ts) use two BMX drivers and a car with a driver and passenger. They check rest, 0.5, 0.51, vertical motion, combined motion, a jump and a sprint stop.

The separate assisted Ryder replay bought the haircut and meal, returned home, passed and reloaded the shop checkpoint. It recorded 504 samples and no skipped commands, abandoned commands, page errors or terrain warnings.

## Staged separation and the map

The [ride probe](../../../scripts/research/keyboard-ride.mjs) can now stage the separation on either leg. It stages the trip to the first contact, rides using the phone controls, then moves only the player's bike away and back. During the hold it checks the pause clock, the blue marker on the full map, the absence of jam recovery and the on-screen instruction. It checks that the message clears and the companion travels another ten metres after release.

The original probe assumed every blue trace was a square. Two trials reached the return hold with the companion about 10.5 m above the player. The map drew an upward triangle. Its centroid was 1.28 CSS pixels below the centre of its bounds, exceeding the test's one-pixel tolerance. The revised check accounts for [the shape](../../../src/ui/NativeMap.ts) and applies the same one-pixel tolerance to the predicted centroid. A separate attempt ended at 100.75 game seconds with zero health during the first pursuit. The variation in damage between rides is still open.

The outbound replay had subtitles disabled. It showed a 215 m instruction, held Sweet from 61.216 s and saw him ten metres farther along by 74.766 s. The map stayed at 61.416 s during its pause. With the original line wrapping the unit appeared alone on the last line. The [layout check](../../../tests/browser/hud-big-message-styles.spec.ts) keeps the number and unit together between the touch controls at 568 × 320, 667 × 375 and 844 × 390.

The final return replay reached the split with 39.02 health. Ryder stopped at 121.466 s. The warning showed 300 m. The map stayed at 121.600 s with the companion 10.52 m above the player. The measured centroid was within 0.02 CSS pixels of the predicted position. At 133.183 s Ryder had advanced over eleven metres along the x axis and the regroup message was gone. Both staged checks stop after verifying release. Neither represents a continuous mission pass.

With retries disabled, 16 browser cases covering movement and vehicles and nine HUD cases passed. Vitest reported 20,098 passes and 51 skips. The production build passed with its existing bundle warning. Nine menu and loading records matched on development and the local production preview. Phone checks used Chrome touch emulation.

Run the following with a development server on port 5391. Use a fresh label for each run.

```sh
node scripts/research/keyboard-ride.mjs 5391 outbound-hold --touch --compact --stage-hold --check-map --subtitles-off
node scripts/research/keyboard-ride.mjs 5391 return-hold --touch --compact --stage-return-hold --check-map --crossings --health
```
