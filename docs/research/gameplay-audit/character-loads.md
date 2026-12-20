# What the first chase was waiting for

The opening mission could pass its loading checks without asking the browser for two of the people in the scene. A slow connection made a useful test because the browser could hold one read at a time. This explains a race during setup. It does not establish why every reported skip happened.

## Reproducing the early handoff

The [browser test](../../../tests/browser/intro-character-streaming.spec.ts) stages the trip to the house, skips the two scenes there and delays the real character catalog on a 667 × 375 viewport. INTRO1 requests special slots at offsets 2375, 2388 and 2401 and pedestrian 102 at 2434. The blocking command ends at 2448.

| Observation | Before | After |
|---|---|---|
| Requests for slot 3 and ID 102 | Zero for both | One each |
| Readiness with both reads held | Both ready | Neither ready |
| Only 102 released | No pending read to release | 102 ready, slot 3 pending, same simulation tick at 2448 |
| Both released | No pending read to release | Reached 7051 with the named character available |

The [PC streamer](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Streaming.cpp#L1774-L1792) assigns names to numbered special models. The [browser request manager](../../../src/engine/ScmModelRequests.ts) now tracks ordinary pedestrians and named slots alongside vehicles. An old read cannot satisfy a replacement request. A separate test released one of two consumers and loaded 35 other characters through the 32-entry cache. The character stayed available until the final release and a second round of reads.

[Readiness without a request](../../../tests/browser/script-model-residency.spec.ts) used vehicle 611 and pedestrian 287. Both returned true on a cold check before the fix. Both now return false by ID and by name until available. A pending read is insufficient. A live vehicle counts, and a vehicle held only by the catalog stops counting after release.

One compatibility case surfaced during review. BCESAR4 requests 290 at 1354579 and tests it at 1354815 without supplying a name there. Requiring a named character in every case left this direct request pending forever in the probe. An unbound numeric request uses the existing roster choice from the browser spawner. The slot remains unnamed. Binding a name starts a new wait. This is a browser fallback. The full later mission was not replayed.

## Shop animations

The [animation probe](../../../tests/browser/script-animation-streaming.spec.ts) runs a short script against the real browser loader. Previously the script could finish without reading SHOP. With the file held, polling now waits while gameplay continues. A blocking request holds the simulation tick. Both paths make one read and release the reference on shutdown. [Unit tests](../../../tests/scm-anim-blocks.test.ts) cover shared model dependencies, late completions, download retries and decode errors.

### Archive survey

The [results](mission-assets.tsv) record the first script offset, number of scripts and total uses for each distinct request. Two runs returned identical results. Of 2,060 request sites, 42 had variable operands and 324 were numeric IDs outside the ordinary pedestrian and vehicle ranges. The [object and shop checks](scene-loading.md) cover 205 references through the used-object table and separately exercise nine of the variable sites. The browser decoded the following literal requests.

| Resource | Sites | Distinct | Decoded |
|---|---:|---:|---:|
| Named character | 149 | 31 | 31 |
| Ordinary pedestrian | 583 | 153 | 153 |
| Vehicle | 451 | 148 | 148 |
| Animation block | 306 | 73 | 72 |
| Named object | 205 | 156 | 156 |
| Total | 1,694 | 561 | 560 |

The archive has no entry for `abcdfets`, requested in `gf_date.scm` at 24094 and 24193. After a confirmed absence, an explicit request can use the existing missing-clip fallback. The block stays unavailable to animation consumers. Failed downloads and model dependencies cannot use this fallback. The survey checks decoding only. It cannot establish appearance, timing or whether a script reaches a particular instruction.

## Gameplay checks

* With the character change, the full prologue handed control to the bicycle tutorial. A separate assisted run completed INTRO2 and SWEET1 with no recorded skips, script failures, teleports, page errors or terrain warnings. The first purchase sequence took cash from 350 to 298 and unlocked the next contact. The following mission included a shop save and reload, finished with 498 and launched mission 14.
* A separate staged run exercised failure and retry on the first ride and reached the house tutorial. The final Chrome checks included interrupted bicycle loading and two held character reads. WebKit also passed the animation and residency probes.
* The local production preview under /web-gta/ and development server matched across nine menu and load records including New Game, Load Game and loading slot 4. These are browser checks on a desktop computer.

## Repeating the survey

Run the [census and gameplay index](README.md) first, then start the development server on port 5189. In a second terminal run the following checks. The survey writes under artifacts/gameplay-audit.

```sh
node scripts/research/mission-assets.mjs artifacts/gameplay-audit 5189
npx playwright test tests/browser/{intro-character-streaming,intro-vehicle-streaming,script-model-residency,script-animation-streaming}.spec.ts --retries=0
SWEEP_VERIFY_EARLY_SWEET_CHAIN=1 SWEEP_SAVE_SWEET1=1 npx playwright test tests/browser/mission-sweep.spec.ts -g 'INTRO2 and SWEET1'
```
