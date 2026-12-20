# From the first save to Ryder

## Directions after loading

On a 568 × 320 Chrome touch viewport, I loaded a staged first-story save in the house through Start Game → Load Game → Slot 1. I walked from the disc to the street using touch input, answered the first call and entered the marker. The call ended before the next mission started. I skipped its scene once and entered the car. Both runs reached the car with no recorded subsystem faults or skipped commands.

| First observation in game time | Before | After |
| --- | ---: | ---: |
| Directions to the R marker | 7.483 s | 7.583 s |
| Old directions to CJ's marker | 7.683 s | Absent |
| Old marker lesson | 19.783 s | Absent |
| Answer the phone | 20.983 s | 21.050 s |

The help key identifies the last instruction the script issued. Text can fade before that key changes. The first run visibly paired the direction to CJ's marker with an instruction to go see Ryder.

The [checkpoint restore](../../../src/simulation/introCheckpoint.ts) used to restart MAIN's HELP thread with global slot 54 at 1 and slot 84 at 0. That allowed HELP at byte offsets 93568 and 93773 to overwrite INTROST at 95237. The [staged retry and save](../../../tests/browser/intro-handoff.spec.ts) had 54 at 2 and 84 at 1 after the pass and at the disc. All supported story saves are past the opening ride, so both values now survive a load, including saves from before this change.

Optional lessons use named save fields. A completed hospital visit retires both hospital triggers in the new session. A station visit retires only the station trigger. MAIN 92266–92878 uses different handles on each launch, so the checkpoint stores completion and looks up current handles. The [round-trip tests](../../../tests/progression.test.ts) also cover the riding, driving, swimming, phone and spray lessons. Older saves cannot tell us which optional lessons the player saw.

## One tap beside a car

I staged an unoccupied vehicle 1.7 metres to the side of the player and waited for the phone skip hint. MAIN 193356 checks pad button 15. [Gameplay input](../../../src/input/Input.ts) also consumed the same press for vehicle entry. The old run entered the approach at 25.433 s and walked 2.30 metres without another input. The new run ended the call with no approach or horizontal movement in the next five seconds. A separate load with the phone lesson already seen suppressed the hint and still accepted the tap.

The [touch regression](../../../tests/browser/safehouse-save-flow.spec.ts) checks directions, answers the call, skips beside a car and requires a separate tap to put the player in that car. It ran twice. The [input test](../../../tests/script-mouse-input.test.ts) holds the button past the end of the call and checks a release and fresh press between ticks.

## The next mission

The first line of dialogue crossed the title at 568 × 320. The [narrow layout](../../../src/style.css) lowers the dialogue while the title is present. The [HUD test](../../../tests/browser/hud-big-message-styles.spec.ts) measures clearance at 568 × 320, 667 × 375, 844 × 390 and 390 × 844.

The separate [assisted Ryder run](../../../tests/browser/mission-sweep.spec.ts) used a scripted driver. It bought a haircut and a meal, returned home, registered INTRO_2 and checked the saved shops after reload. Across 520 samples it reported zero teleports, skipped commands, abandoned commands, terrain warnings and page errors. This run tests mission progression. The opening retry used staged rendezvous and the phone runs used staged saves.

## Entry and performance

The [entry check](../../../scripts/research/first-load.mjs) matched nine records between local development and the production build served locally at /web-gta/. Both started a new game without another terrain request and loaded slot 4. The production preview enabled Start Game after 649 ms on the first visit and 311 ms on repeat. In ten seconds of opening playback the 95th percentile of browser animation callback intervals was 17 ms and the longest was 67 ms. These are single desktop Chrome samples. They do not measure physical phone performance or establish a speedup.

## Verification

With Playwright retries off, 39 opening, entry, recording and HUD cases passed. The three touch save cases passed twice each. A [keyboard ride](../../../tests/browser/introTutorial.ts) after skipping PROLOG3 mounted the original bike, followed the streets to the house, dismounted and reached INTRO1 in a 2.1 minute run. That check ends at the first mission. The staged retry and the assisted Ryder run above checked later progress separately. The production build passed with the existing chunk size warning. Vitest reported 20,097 passes and 51 skips.
