# A missing scene, a wrong vehicle and the paused map

## One failed request could remove the first scene

I started a new campaign through the menu and returned HTTP 503 once for the first scene. Before the change the browser made one request for that file. The first playing scene was PROLOG3 with 11 cast members. The script's skip flag was false. This reproduces a missing scene. It gives no evidence of a mission pass.

The [PC completion check](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/CutsceneMgr.cpp#L267-L270) treats missing scene data as finished. The [browser mission host](../../../src/simulation/ScmMission.ts#L1221-L1234) releases a failed scene so the script can continue. In a browser a temporary network error used to reach this path immediately.

At `dc025163` the [loader](../../../src/render/CutscenePlayer.ts) gives a broken transfer or HTTP 408, 500, 502, 503 or 504 one fresh request under the same inactivity guard. It respects cancellation and server backoff. A 404 or a stalled download still takes the normal recovery path. The retry applies to the manifest and scene bundles. It does not fetch missing cast models or replace malformed data.

In [New Game](../../../tests/browser/opening-input.spec.ts) on Chrome and WebKit, the same single failure now yielded two requests for PROLOG1. It played with six cast members. Pressing Space after playback began still reached the tutorial. The [loader tests](../../../tests/cutscene-loading.test.ts) also check that the track starts loading once and replacing a scene cancels the old transfer.

## The bicycle icon could send the player to a car

The [PC calculation](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/PlayerInfo.cpp#L158-L179) uses facing and distance. The [mobile widget](https://github.com/Google61/gta3sa.app/tree/67f70cb72eb207aeca650ea9e8c10b0e7dda166a) chooses artwork by vehicle type at ARM64 address 0x1004afd8c. See [widget notes](../MOBILE_TEXTURE_DATABASE.md#L25-L30).

I staged cars 3.08 and 5.11 m away with a bicycle at 4.03 m. Turning between the icon update and a touch on Enter started a walk to the closer car. In `087a9c95` a tap [rechecks the pictured ride](../../../src/simulation/nativeCarChoice.ts) against current fleet membership, access and distance. If that fails the icon refreshes for another tap. Keyboard and controller input keep the normal search. The phone polls every 125 ms of game time in place of every eight redraws. A tap still rechecks immediately.

The [turn test](../../../tests/browser/vehicle-choice.spec.ts) now mounts the bicycle on both engines. A separate fresh campaign test skipped the prologue and used one Enter tap at the original alley position. From 7.25 m away the rider boarded in 2.33 s in Chrome and 2.27 s in WebKit, measured on the game clock.

## Work during the map pause

In the [844 × 390 touch test](../../../tests/browser/touch-paused-redraw.spec.ts) the script clock held still throughout a 2.4 s idle interval. Instrumentation counted canvas clears.

| Work | Chrome before | Chrome after | WebKit after |
| --- | ---: | ---: | ---: |
| Full map paints | 24 | 3 | 3 |
| Radar paints behind the map | 24 | 0 | 0 |
| Full map paints during 550 ms of panning | 6 | 6 | 6 |

At `6fbcf6d7` the [map](../../../src/ui/NativeMap.ts) services held keys and the [700 ms player blink](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Radar.cpp#L973-L983) between world updates. Closing the map repaints the radar immediately. At `03ba7321` it also releases a [finger left down during close](../../../tests/browser/chase-map.spec.ts) so a new waypoint tap works even if capture loss arrives late.

These tests ran on a desktop. Touch emulation and canvas counts cannot establish physical phone battery life or frame rate.

## Mission progress after a retry

The [Chrome handoff check](../../../tests/browser/intro-handoff.spec.ts) deliberately failed the first rendezvous. Failure left the pass count and respect unchanged. A retry added one pass and three respect points. Saving in the house and reloading restored the pass, attempt count, money, respect and tutorial stage. The next contact started INTRO2. This test stages travel to markers, including the two rendezvous. It checks script transitions and persistence. See [the separate ride](chase-direction.md) for steering and separation.

```sh
SWEEP_STAGED_INTRO1=1 SWEEP_SAVE_INTRO1=1 npx playwright test tests/browser/intro-handoff.spec.ts -g 'skipping PROLOG1' --workers=1 --retries=0
npx playwright test tests/browser/opening-input.spec.ts -g 'transient prologue' --workers=1 --retries=0
npx playwright test tests/browser/vehicle-choice.spec.ts tests/browser/chase-map.spec.ts tests/browser/touch-paused-redraw.spec.ts --workers=1 --retries=0
```
