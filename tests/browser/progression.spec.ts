import { test, expect } from '@playwright/test';

test('an autosave preserves the loadout while the opening starts unarmed', async ({ page }) => {
  test.setTimeout(120000);
  const play = () => page.getByRole('button', { name: 'Explore San Andreas', exact: true }).click({ timeout: 60000 });
  const state = () => page.evaluate(() => (window as any).__game.state());
  const loadout = async () => {
    const { id, clip, reserve } = (await state()).weapons;
    return { id, clip, reserve };
  };
  await page.goto('/');
  await play();
  await page.keyboard.press('Backquote');
  await page.locator('[data-weapon="31"]').click();
  await expect.poll(async () => (await state()).weapons.ready).toBe(true);
  const initialClip = (await loadout()).clip;
  await page.keyboard.press('ControlLeft');
  await expect.poll(async () => (await loadout()).clip).toBeLessThan(initialClip);
  await page.keyboard.press('Escape');
  const saved = await loadout();
  expect(saved.id).toBe(31);
  await expect(page.getByRole('button', { name: 'Activities', exact: true })).toHaveCount(0);

  await page.reload();
  await play();
  await expect.poll(async () => (await state()).weapons.ready).toBe(true);
  expect((await loadout()).id).toBe(0);
  expect((await state()).wanted.level).toBe(0);
  await page.waitForFunction(() => (window as any).__game.missionForProfiling()?.runtime.active.some(
    (slot: any) => slot.thread.base > 0 && slot.thread.name === 'INTRO',
  ), undefined, { timeout: 30000 });
  const clearInOpening = () => page.evaluate(() => {
    const runtime = (window as any).__game.missionForProfiling().runtime;
    const previous = runtime.currentThread;
    runtime.currentThread = runtime.active.find((slot: any) => slot.thread.base > 0 && slot.thread.name === 'INTRO').thread;
    try { runtime.world.removeAllPedWeapons(1); } finally { runtime.currentThread = previous; }
  });
  await clearInOpening();
  await page.evaluate(() => (window as any).__game.weapons().inventory.select(31));
  expect(await loadout()).toEqual(saved);

  // The protection belongs to the opening's first clear, even if another strip is issued by the same thread.
  await clearInOpening();
  expect((await loadout()).id).toBe(0);
});
