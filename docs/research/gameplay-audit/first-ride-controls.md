# From the first Enter tap to the house save

[Audit index](README.md) · [PC vehicle choice and mobile artwork](first-session-reliability.md#the-bicycle-icon-could-send-the-player-to-a-car)

## A newly available bicycle

In a staged run on Grove Street, a bicycle appeared 1.5 m from the player. At 1,283 ms of game time the Enter button still showed a car. The tap sent the player to model 492, 8.1 m away. Both the prompt and the action had used the previous search.

The [fleet](../../../src/simulation/WorldFleet.ts) now signals a new vehicle once when it joins a pool. On touch screens a new vehicle within the [10 m search range](../../../src/simulation/nativeCarChoice.ts) schedules a search for the next draw. A disposed target also expires on the next draw. Distant arrivals leave the ordinary 125 ms timer alone. A tap before the draw still checks the vehicle pictured when the player tapped.

The [regression](../../../tests/browser/vehicle-choice.spec.ts) removes a bicycle from the pool, waits for the car icon, and restores the bicycle. With the notification disabled the next draw still showed a car. With it enabled the first draw showed the bicycle. The check follows rendered frames because the game can skip browser animation callbacks. A separate single tap from the campaign alley mounted the bicycle from 7.25 m away in 2.33 seconds of game time.

The [driving checks](../../../tests/browser/touch-driving.spec.ts) now tap the displayed controls. The BMX check waits for bicycle artwork. The taxi check had also timed out once before the change. Its later trace chose the taxi and the repeated test passed. The earlier timeout alone cannot establish its cause.

## Steering after interruptions

The [touch controls](../../../src/input/TouchControls.ts) used to save a choice on any finger lift over the prompt. They now require the same pointer to start and finish the choice. A cancelled gesture, loss of focus or a scene transition clears the press. The player can still activate a focused choice with the keyboard.

A phone held at an angle could resume at full steering lock. Rotation, hiding controls and losing focus now release the angle. Steering waits at neutral for a fresh reading. The handler skips orientation work for Stick and Arrows.

A delayed motion permission answer could also replace a newer choice. The pause menu could display Stick after a refusal while the bike was using Arrows. A refresh while the permission sheet was open could discard a grant. Each [interruption check](../../../tests/browser/touch-pointer-ownership.spec.ts) failed before its fix. All five passed in Chrome and WebKit using simulated input and permission responses. The [campaign check](../../../tests/browser/opening-input.spec.ts) started a new game at 667 × 375, used Skip, mounted the BMX, selected Tilt, switched to Arrows in Pause and resumed. Granting the old request left Arrows saved and the rider seated. Physical sensors and operating system dialogs still need device testing.

## Coming back from the save slots

Turning upright while the slots were open bypassed the rotation card on Cancel. Save slots now share the map's handling of the clock, inputs, quality sampling and sound. The [house check](../../../tests/browser/safehouse-save-flow.spec.ts) stages entry to the house, opens the real save disc, turns the viewport to 375 × 667 and cancels. The game clock stays still through the turn back to landscape and advances on Resume. The separate slot 8 check saved and reloaded inside the house.

## Verification at `64d3f3e9`

TypeScript, the production build and 1,267 tests in 32 unit test files passed. The build still warned about chunks over 500 kB. Browser checks used one worker. The seven final Chrome checks covered a tap outside Skip, the delayed Tilt answer, compact layouts, recovery from one failed prologue download, the taxi, BMX pedalling and the competing vehicle choices. The retry played PROLOG1 with six cast members and its skip flag clear. See the [entry measurements](README.md) for the local production preview.
