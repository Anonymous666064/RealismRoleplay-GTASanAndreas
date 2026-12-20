import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 667, height: 375 }, hasTouch: true });

// Isolate the two handoffs in free roam. The full touch replay exercises
// the actual shop scripts and the journey from New Game.
test('a shop replaces its marker prompt and preserves subsequent feedback', async ({ page }) => {
  test.setTimeout(120000);
  await page.goto('/?direct-play&touch=1');
  await page.evaluate(() =>
    localStorage.setItem(
      'web-gta.progress.v1',
      JSON.stringify({
        version: 1,
        money: 298,
        savedLocation: { x: 2101.47, y: -1806.45, z: 13.57, heading: 0, timeMinutes: 600 },
      }),
    ),
  );
  await page.reload();
  await page.getByRole('button', { name: 'Explore San Andreas', exact: true }).tap({ timeout: 60000 });
  await page.waitForFunction(
    () => {
      const g = (window as any).__game,
        s = g?.state();
      return (
        s?.player.grounded &&
        !s.terrainHold &&
        s.fadeAlpha === 0 &&
        g.sim.money === 298 &&
        g.missionForProfiling()?.playerControl
      );
    },
    undefined,
    { timeout: 45000 },
  );
  const prompt = page.locator('.prompt');
  for (const key of ['INT2_9', 'INT2_13']) {
    await page.evaluate((key) => {
      const m = (window as any).__game.missionForProfiling(),
        game = m.runtime.game;
      game.miniGameInProgress = false;
      game.messages.addMessageJump(key, 5000, 1, true, m.elapsed);
    }, key);
    await expect(prompt).not.toHaveText('');
    await page.evaluate(() => {
      (window as any).__game.missionForProfiling().runtime.game.miniGameInProgress = true;
    });
    await expect(prompt).toHaveText('');
    const current = await page.evaluate(() => {
      const m = (window as any).__game.missionForProfiling(),
        messages = m.runtime.game.messages;
      const key = messages.briefs[0]?.key;
      messages.addMessageJump('SHOPNO', 5000, 1, true, m.elapsed);
      return key;
    });
    expect(current).toBe(key);
    await expect(prompt).not.toHaveText('');
  }
});
