import { gunzipSync } from 'node:zlib';
import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 667, height: 375 }, hasTouch: true });
test.setTimeout(150000);

for (const part of ['scene', 'cast', 'audio', 'audio catalog'] as const) {
  test(`New Game holds the first story scene for a failed ${part} and retries without skipping`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const failures = part === 'scene' ? 2 : 1;
    let requests = 0;
    if (part === 'audio catalog') {
      await page.route('**/play/audio/streams/streams.json', async (route) => {
        if (++requests > 1) return route.continue();
        const response = await route.fetch();
        const catalog = await response.json();
        catalog.tracks = catalog.tracks.filter((track: { id: number }) => track.id !== 706);
        await route.fulfill({ response, json: catalog });
      });
    } else if (part === 'cast') {
      // Leave the camera, animation and other actors intact. Simulate one
      // unavailable model in this response only, then serve the original.
      await page.route('**/play/cuts/prolog1.csb', async (route) => {
        if (++requests > 1) return route.continue();
        const packed = await (await route.fetch()).body();
        const body = packed[0] === 31 ? gunzipSync(packed) : packed;
        const end = 8 + body.readUInt32LE(4);
        const model = body.toString('latin1', 0, end).toLowerCase().indexOf('csplay');
        expect(model).toBeGreaterThan(7);
        body.write('absent', model, 'ascii');
        await route.fulfill({ body, contentType: 'application/octet-stream' });
      });
    } else {
      await page.route(
        part === 'scene' ? '**/play/cuts/prolog1.csb' : '**/play/audio/streams/track-706.mp3',
        (route) => (++requests <= failures ? route.fulfill({ status: 503, body: '' }) : route.continue()),
      );
    }
    await page.goto('/?campaign&touch=1');
    for (const name of ['Start Game', 'New Game', 'Start new game'])
      await page.getByRole('button', { name, exact: true }).tap({ timeout: 60000 });
    const dialog = page.getByRole('dialog', { name: 'Story paused' });
    await expect(dialog).toBeVisible({ timeout: 45000 });
    const loss =
      part === 'scene' ? 'Skip this scene' : part === 'cast' ? 'Play incomplete scene' : 'Play without audio';
    await expect(dialog.getByRole('button', { name: loss })).toBeVisible();
    const observe = () =>
      page.evaluate(() => {
        const g = (window as any).__game,
          c = g.cutscene(),
          m = g.missionForProfiling();
        return {
          time: g.gameTimeMs(),
          scene: c.name,
          playing: c.running,
          skipped: m.runtime.game.cutscene.wasSkipped,
          cast: c.cast.length,
          faults: g.state().subsystemFaults,
          abandoned: m.gaveUp,
          audio: g.state().audio.tracksPlayed,
        };
      });
    const held = await observe();
    expect(held).toMatchObject({ scene: 'prolog1', playing: false, skipped: false });
    if (part === 'cast') expect(held.cast).toBe(5);
    await page.keyboard.press('Escape');
    // Longer than the automatic advance to the following scene on a failed download.
    await page.waitForTimeout(1500);
    await expect(dialog).toBeVisible();
    expect(await observe()).toEqual(held);
    expect(requests).toBe(failures);
    await dialog.getByRole('button', { name: 'Retry' }).tap();
    await expect(dialog).toBeHidden();
    await expect.poll(observe, { timeout: 20000 }).toMatchObject({
      scene: 'prolog1',
      playing: true,
      skipped: false,
      cast: 6,
      audio: held.audio + 1,
      faults: [],
      abandoned: [],
    });
    expect(requests).toBe(failures + 1);
    // Leave the scene alone until the script starts the next one itself.
    await expect.poll(observe, { timeout: 45000 }).toMatchObject({
      scene: 'prolog3',
      playing: true,
      skipped: false,
      cast: 11,
      audio: held.audio + 2,
      faults: [],
      abandoned: [],
    });
    expect((await observe()).time - held.time).toBeGreaterThan(21000);
    expect(errors).toEqual([]);
  });
}

test('backgrounding New Game pauses story playback until the player resumes', async ({ page }) => {
  await page.goto('/?campaign&touch=1');
  for (const name of ['Start Game', 'New Game', 'Start new game'])
    await page.getByRole('button', { name, exact: true }).tap({ timeout: 60000 });
  const observe = () =>
    page.evaluate(() => {
      const g = (window as any).__game,
        s = g.state(),
        c = g.cutscene();
      return {
        paused: s.paused,
        scene: c?.name,
        time: c?.timeMs,
        track: s.audio.trackPlaying && g.missionForProfiling()?.runtime.game.cutsceneTrack.trackId,
        skipped: g.missionForProfiling()?.runtime.game.cutscene.wasSkipped,
        faults: s.subsystemFaults,
      };
    });
  await expect
    .poll(observe, { timeout: 50000 })
    .toMatchObject({ scene: 'prolog1', track: 706, skipped: false });
  await expect.poll(async () => (await observe()).time).toBeGreaterThan(1400);
  const before = await observe();
  // Headless Chrome kept the page visible during the lifecycle command.
  // Exercise the same visibility events the mobile browser dispatches.
  const visibility = (hidden: boolean) =>
    page.evaluate((hidden) => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => (hidden ? 'hidden' : 'visible'),
      });
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
  await visibility(true);
  await page.waitForTimeout(2600);
  await visibility(false);
  await expect(page.getByRole('button', { name: 'Resume game', exact: true })).toBeVisible();
  const held = await observe();
  expect(held).toMatchObject({ paused: true, scene: 'prolog1', skipped: false });
  expect(held.time - before.time).toBeLessThan(750);
  await page.waitForTimeout(500);
  expect((await observe()).time).toBe(held.time);
  await page.getByRole('button', { name: 'Resume game', exact: true }).tap();
  await expect
    .poll(observe)
    .toMatchObject({ paused: false, scene: 'prolog1', track: 706, skipped: false, faults: [] });
  await expect.poll(async () => (await observe()).time).toBeGreaterThan(held.time + 1000);
  await expect
    .poll(observe, { timeout: 65000 })
    .toMatchObject({ scene: 'prolog3', skipped: false, faults: [] });
});
