# BMX player pedal and energy decision

The BMX, Chopper and Mountain Bike previously skipped ordinary vehicle energy
recovery without running CBmx's own sprint controller. Their player energy
and button memory therefore stayed frozen while riding. The host now runs
the captured BMX decision once per active player bicycle control frame.
Retained sprint-button input can supply gas when both pedals are zero, and
the rider's pedal clock follows that resulting gas.

## Reference and scope

The harness executes selected iOS CBmx code `0x100459478..0x100459558`,
including branches at `0x1004597c0..0x100459884`. The actual native
ControlButtonSprint, GetButtonSprintResults, HandleSprintEnergy and capacity
stat modifier run unchanged. Pad queries and the existing BIKE_SPRINT
association are declared inputs; the final cycling-training call is logged,
not executed. This is a decision-block capture, not the complete rider task
or an independent original-PC execution.

The pinned binary is 14,226,544 bytes with SHA256
`9bc5884cc0f671ad426b2d8143ec3db3a88c78ab756685ed4352af7a08471e78`.
The block starts with the original caller's S8=1 precondition. Native CBike
control clears the boost bit before the decision; the pure helper preserves
an existing supplied bit, while the host clears it each frame.

All 217 native profiles match exactly, covering retained/released/pressed
sprint input, energy at capacity/zero/exhaustion, steering cutoff, brake and
gas values, initial boost/coefficient, accelerator pressure/press edges,
fast-association blend boundaries, flags and six time steps.

```sh
PYTHONPATH=artifacts/reversing-deps python scripts/research/emulate-bmx-pedal-control.py \
  --binary artifacts/gta3sa-ios-reference --output artifacts/bmx-pedal-regenerated.json
cmp tests/fixtures/bmx-pedal-control-reference.json artifacts/bmx-pedal-regenerated.json
```

## Behavior and limits

The controller uses native sprint mode 1 and the player's shared energy and
button memory. It snaps steering angles smaller than float32(0.0001) to zero.
Straight nonzero accelerator input can set boost without a sprint-button
press. The fallback recovers energy with max(0.5, 1 - accelerator/255 × 0.5),
using native float32 steps. The divisor in the executable is **-255**.
Native recovery may overshoot capacity. Retained button input sets the pedal
coefficient to float32(4.9) and supplies gas only when both gas and brake are
zero. At negative energy, the accelerator's press edge and coefficient decay
follow the captured branches.

The host supplies the steering angle from its handling lock and smoothed
steering, current pedal/brake state and actual sprint press edges. Scripted
bicycle drivers and motor-driven vehicles do not consume this player branch.
Frozen, unloaded and skipped-physics bikes retain their existing early exits.
The runtime supplies the current sprint association blend and hands the pedal
coefficient to the bicycle rider animation. [Cycling training](CYCLING_STAT_TRAINING.md)
consumes the gas, boost and velocity at the original stat-call position.

The [player adapter](../../src/simulation/nativeBmxPedalControl.ts) clears
stored taps and presents neutral sprint input during service braking or
when reverse pressure cancels or exceeds acceleration. Released pedals
still allow retained taps. This is a [browser handling choice](gameplay-audit/pedals-and-door.md)
outside the captured block. Space operates the separate handbrake.

## Scripted bursts and rear-wheel traction

The direct and road steering blocks request a coefficient of 10 when a
bicycle's target speed exceeds its current speed by more than 3 CarAI units.
The racing acceleration block requests 15. The bike accepts the request once
its previous coefficient reaches zero, then decays it on the same frame.
The ordinary AI decay rates are 0.02 per native time step above 5 and 0.01 at
or below 5. `IMPROVE_CAR_BY_CHEATING` uses the faster rate throughout
and raises the NPC pedal force by 25%. The current coefficient drives
sprint and crank animation.

The mobile force block applies extra acceleration along the bicycle's
forward axis while its coefficient is above 5 and either rear suspension
line has a hit. The two lines sit one-quarter wheel diameter ahead of and
behind the rear wheel center. Heavy lean or drive-by blends suppress gas and
the pedal force. Player force also uses the live fat, stamina, muscle and
cycling skill stats.

The browser checks both suspension lines in Rapier and applies the captured
impulse when either one reaches the ground. On steep banks the solid wheel
can touch the surface beyond the reach of both lines. In this case a
[contact check along the bank normal](gameplay-audit/bank-drive.md)
verifies that the tread is within 2 mm of the surface at the current pose.
Synthetic roads advance distant mission bicycles without a traction impulse.
The original suspension dynamics remain an open part of bicycle physics.

The pinned ARM64 request, decay, force, stat and suspension blocks were run
against 432 request cases, 168 decay cases, 1,024 force, pose and stat cases,
and 192 rear line pairs. The pre-existing direct and road steering outputs
also matched their 23,936 captured cases. Browser checks exercise the three
scripted driving modes, rider animation and the change in acceleration when
the bike leaves the ground.
[Pinned iOS package](https://github.com/Google61/gta3sa.app/tree/67f70cb72eb207aeca650ea9e8c10b0e7dda166a).

The December 4 regression run passed 19,103 unit tests with 51 skips.
Browser coverage included the courier's checkpoints and payout, five SWEET4
respray approaches, bicycle trip skips, and the full INTRO2 replay with its
haircut, meal and mission award. The production smoke test passed with
zero page errors and failed requests.

## Host validation

The 962 focused checks pass, including all 217 decision captures and the
741 existing sprint captures. TypeScript validation passes. The native
fixture regenerates byte-identically.

Three browser regressions pass (53.2 seconds): actual W/D/Shift riding,
crank/pedal articulation for all three bicycle models, and the phone's
Bunny hop control. The energy check observes live host steps and seeds only
energy to expose recovery below capacity. Idle and turning recovery agree
exactly with native float32 arithmetic; straight acceleration selects boost,
retained Shift input supplies gas and advances the pedal clip, and repeated
presses drain energy. Fast tap pairs use DOM keyboard events in one browser
turn because separate automation protocol calls can span enough physics
steps to lose released button memory. No controller result is injected.
Evidence: `artifacts/bmx-pedal-browser-final.log`,
`artifacts/bmx-player-energy.json` and `artifacts/bmx-pedal-focused.log`.

An earlier browser run was invalidated by a source-comment edit triggering
HMR. A subsequent attempt exposed an automation timing gap between Shift
release and press; its trace showed the intervening native decay. Both are
recorded separately and excluded from the final passing run.

The complete unit suite passes: **9,432 passed / 51 skipped** across
867 passing files (193.31 seconds), recorded in
`artifacts/bmx-pedal-full-unit.log`.
The production build and deployed-base-path smoke test also pass. The built
game resumes a save, walks, enters/drives a car, opens the map, pauses/resumes,
takes off and operates landing gear with no page errors or failed requests.
Evidence: `artifacts/bmx-pedal-build.log` and
`artifacts/bmx-pedal-production.log`.
