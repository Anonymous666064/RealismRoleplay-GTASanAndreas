# Scenery and props in the opening missions

## The prologue could start the next scene before requesting its scenery

The opening script requests `GWFORUM1_LAE` at 822, tests it at 830 and waits before setting up the camera. It uses a negative number, −99, to index the used-object table in the script header. The browser resolved that reference correctly. The host then ignored the object request and returned ready.

The [mobile browser regression](../../../tests/browser/intro-object-streaming.spec.ts) starts New Game, lets the prologue play and holds the read of model 17511. On the old code the next scene was already playing at 924 with zero reads. Chrome and WebKit now stay at 845 with one read pending. The clock advances because the script polls each frame. A blocking load elsewhere in the game stops the clock.

On a 667 × 375 screen the first fix left only a pause button over black while waiting. When a fully covered camera is waiting on a model, the HUD now shows a loading notice after 1.5 seconds. The notice clears before the scene plays. A separate Chrome run let the whole prologue play and reached the bicycle tutorial.

## What a model request owns

The [reference commands](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Scripts/Commands/ObjectCommands.cpp#L110-L130) register the requesting script and release its claim when it no longer needs a model. [ScriptObjectViews](../../../src/simulation/ScriptObjectViews.ts) supplies geometry, textures and collision lookup to the same [request manager](../../../src/engine/ScmModelRequests.ts) as characters and vehicles. A model can legitimately have no collision file. A failed lookup cannot pass as a completed one.

* A script name and IDE number share the same request. A full-detail model already in the world can supply the geometry. Script requests protect decoded models from eviction. The reusable geometry cache trims to 32 entries when no requests are held. That limit is a browser tuning choice.
* A failed read that would normally stay cached for two seconds can be retried immediately by Resume. [Tests](../../../tests/script-object-bounds-cache.test.ts) interrupt geometry and collision separately and check that the old timer cannot remove the replacement.
* Mission 69 polls `NF_BLACKBOARD` at 25257 without requesting it locally. It launches another script at 25238. MAIN creates the board at 120586. A live object therefore needs to count even after the geometry cache moves on. A regression test keeps the original view alive through 34 other model reads. This checks the shared asset path. The later mission still needs a full replay.

## Ryder and the shops

INTRO2 requests two props at 1342 and 1346, then runs a blocking load at 1350. A probe for model 3045 previously returned true by both name and ID before starting either read. The probe now sees both forms return false until the held collision lookup finishes. It makes one geometry read and one collision lookup.

The [shop probe](../../../tests/browser/shop-model-streaming.spec.ts) runs the actual assignment and request instructions from the streamed scripts and adds a blocking load before shutdown. It exercises nine variable request sites across the branches below. It does not simulate a purchase in each store.

| Script | Request offsets | Branches tested |
|---|---|---|
| barber.scm | 624 | Clerk models 156, 177 and 176 |
| foodbrains.scm | 139, 296, 453 | Three clerk and counter prop combinations |
| junkfud.scm | 487, 492, 497, 502, 514 | Four meal choices and the clerk for pizza, chicken and burgers |

The separate assisted INTRO2 run finished the trip with no recorded teleports, script skips, page errors or terrain warnings. The haircut cost $50 and the meal cost $2. At the end, cash was $298, passes increased from one to two and respect rose from three to six. Saving and reloading at the house preserved progress. The new contact launched SWEET1.

## First load on the production preview

The [first-load check](../../../scripts/research/first-load.mjs) matched nine menu and load records between the development server and a local production build under /web-gta/. Both started with New Game available and Load Game disabled on an empty profile. A test save placed in slot 4 loaded with no page errors. The first ten seconds after New Game had a 17 ms 95th-percentile animation callback interval on both builds. The longest gap was 83 ms on the preview and 17 ms in development. These desktop browser timings describe callback spacing. They do not measure rendered frames on a physical phone.

## Repeating the checks

The [archive survey](character-loads.md#archive-survey) now includes all 205 named object request sites. Testing that the model decodes does not prove it is visible in every camera shot. Terrain streaming still chooses the placements for a camera and distance.

```sh
npx vitest run tests/script-object-bounds-cache.test.ts tests/scm-vehicle-models.test.ts
npx playwright test tests/browser/{intro-object-streaming,shop-model-streaming}.spec.ts --retries=0
PW_WEBKIT=1 npx playwright test tests/browser/{intro-object-streaming,shop-model-streaming}.spec.ts --retries=0
SWEEP_FULL_PROLOGUE=1 npx playwright test tests/browser/intro-handoff.spec.ts -g 'playing the full prologue'
SWEEP_VERIFY_INTRO2=1 SWEEP_SAVE_INTRO2=1 npx playwright test tests/browser/mission-sweep.spec.ts --project=parallel
```
