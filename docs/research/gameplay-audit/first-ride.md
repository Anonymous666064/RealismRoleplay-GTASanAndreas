# First bicycle ride on a phone

[Vehicle impact checks](vehicle-impacts.md) cover unwanted stars on light contact, crash damage, traffic reactions and the mission reward on small screens.

[Steering and traffic checks](bike-traffic.md) cover the BMX turning too sharply at speed, driver orders and the ride through to Ryder.

[Door camera and vehicle checks](doors-and-vehicles.md) cover the house exit, V02 and V03, and collision queries immediately after a vehicle moves.

[Audit index](README.md) · [Earlier chase tests](chase-rechecks.md) · [Camera handoff](rider-view.md)

## Controls

The opening movement lesson asked for a stick before the player could see it. [Touch controls](../../../src/input/TouchControls.ts) now show a passive guide while the matching on-foot lesson is visible. The first drag replaces it with the live stick. A touch starting at the centre of the guide moved the player more than a metre. The guide takes no pointer events.

The steering choice covered the rider as soon as the bike was occupied. The [landscape layout](../../../src/style.css) places it below the radar controls. Portrait keeps it above the rider. The [browser checks](../../../tests/browser/opening-input.spec.ts) cover 568 × 320, 844 × 390, 320 × 568 and 390 × 844, including the portrait override, three touch targets and an actual selection. These are emulated phone sizes.

## Boarding

The old entry path called the instant interaction whenever the jump-on clip was loading or both mounting sides were rejected. The rider could appear seated with no mount phase. A 400 ms artificial delay reproduced the missing phase. The camera test previously waited for that phase until its browser timeout in one run. The delay gives a way to reproduce the symptom, though that run did not log clip availability.

[The approach task](../../../src/simulation/BikeApproach.ts) now serves the action button and script requests. It streams the animation while walking, checks the path and seat again at the bike and leaves the player on foot when mounting fails. Movement away, another Enter press, loss of the target and recovery can cancel the request. A two-second wait in simulation time is a browser fallback for a failed stream. Models without an animation group retain direct entry. The [unit cases](../../../tests/bike-approach.test.ts) cover those decisions.

The old four-metre interaction range also doubled as the animation start distance. On the clear side of the yard the last on-foot sample was still 3.88 metres from the bike. The [PC approach task](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Tasks/TaskTypes/TaskComplexGoToCarDoorAndStandStill.cpp#L90-L123) walks to an entry point. This browser implementation walks toward the frame to within 1.6 metres, allowing up to two metres when blocked against it. It still aligns the player to the available side for the animation. A wall separating player and bike rejects entry.

With the shorter approach threshold the same 3.88 metre test reached 1.67 metres before mounting. Those samples use the three-dimensional distance to the bike. The walking controller uses the horizontal distance. Both camera handoff checks passed again, including a drag during the mount.

## Touch replay

The [measurements](first-ride.json) combine a fresh 844 × 390 touch replay and the separate boarding comparison. The replay used the new streaming and mount logic. The shorter approach threshold was added during that run and verified separately. The [driver](../../../scripts/research/keyboard-ride.mjs) deliberately taps Skip for cutscenes. It rides the starting BMX to the house, uses the mission bikes and walks through the house tutorial to the next contact. It does not test uninterrupted cutscene playback.

* The rider turned uphill through the previous trap, crossed the skate park, fell on the return and was riding again 6.73 seconds later.
* The game restored control with 71.55 health and exactly one mission pass. Ryder started with that same pass count and tutorial stage 3. No sampled frame reported a skipped command, abandoned thread or subsystem fault.
* At the house exit the camera was close enough to fade the player. At 402.65 seconds its distance was 0.95 m and opacity was 0.30. By 403.28 seconds the distance had reached 2.08 m and opacity was back to 1. [The follow-up](doors-and-vehicles.md#house-camera) checks standing still and walking out with a fixed camera active.

**Open traffic delay.** Around (1796, −1266) on the return, the automated rider repeatedly pedalled into a stopped car and reversed. The first and last contacts with model 405 were 23.07 seconds apart. The rider continued under normal input. That interval fits the [traffic recovery window](../../../src/vehicle/nativeCarCtrl.ts#L570-L587) of 20–27.5 seconds for cautious drivers. The trace lacks this driver's random seed and recovery state. In a [controlled replay](bike-traffic.md#the-23-second-delay), early steering cleared the recorded approach. The cause of the full delay remains open.

## Reproduce

Run the local development server on port 5331 for the ride. Playwright starts a separate server for the focused tests.

```sh
node scripts/research/keyboard-ride.mjs 5331 first-ride-flow --touch --full --health --ryder
npx vitest run tests/bike-approach.test.ts tests/story-territory.test.ts tests/gang-wars.test.ts
PW_PORT=5372 npx playwright test tests/browser/{opening-input,bike-pick-up,touch-bmx,touch-driving,gang-war-live,gang-wave-cancellation,los-santos-contacts}.spec.ts --workers=1 --retries=0
```
