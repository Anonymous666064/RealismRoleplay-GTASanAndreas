import { expect, test } from '@playwright/test';

// Isolate a pending post-tagging call at the station. The full story run
// separately starts at New Game, without this checkpoint or positioning.
test.use({ hasTouch: true, viewport: { width: 844, height: 390 } });
test('the first station visit keeps all four instructions, then offers the pending call', async ({
  page,
}) => {
  test.setTimeout(150000);
  await page.goto('/?direct-play&touch=1');
  await page.evaluate(() =>
    localStorage.setItem(
      'web-gta.progress.v1',
      JSON.stringify({
        version: 1,
        money: 498,
        savedLocation: {
          x: 2495,
          y: -1680,
          z: 13.3,
          heading: 0,
          timeMinutes: 600,
          intro: { stage: 3, tutorial: 3, passes: 3, progress: 3, respect: 9 },
        },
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
        s.tags?.total === 100 &&
        g.missionForProfiling()?.runtime.active.some((a: any) => a.thread.name === 'SWEET')
      );
    },
    undefined,
    { timeout: 45000 },
  );
  await page.evaluate(() => (window as any).__game.placePlayer(1550.625, 14, 1675.375));
  const read = () =>
    page.evaluate(() => {
      const g = (window as any).__game,
        m = g.missionForProfiling(),
        r = m.runtime;
      return {
        control: m.playerControl,
        help: r.game.help.message,
        done: r.globals.getInt32(126 * 4, true),
        time: g.gameTimeMs(),
      };
    });
  const prompts: string[] = [];
  const start = Date.now();
  while (Date.now() - start < 65000) {
    const s = await read();
    if (!s.control && s.help && prompts.at(-1) !== s.help) {
      prompts.push(s.help);
      console.log(s.time, s.help);
    }
    if (s.control && s.done === 1) break;
    await page.waitForTimeout(150);
  }
  expect(prompts).toEqual(['BUST_1', 'BUST_2', 'BUST_3', 'BUST_4']);
  expect(await read()).toMatchObject({ control: true, done: 1 });
  await expect.poll(read, { timeout: 35000 }).toMatchObject({ control: true, help: 'ANSWER' });
  await page.getByRole('button', { name: 'Action', exact: true }).tap();
  await expect.poll(read, { timeout: 12000 }).toMatchObject({ help: 'CELSKIP' });
  const enter=page.getByRole('button',{name:'Enter',exact:true});
  await expect(enter).toBeVisible();
  await expect(enter).toHaveAttribute('aria-description','End call');
  await expect(enter.locator('.widget-art')).toHaveAttribute('data-art','hud_Cellphone');
});
