// Shared browser actions for the two stage 3 checkpoint probes.
export async function enterJohnsonHouse(page) {
  await page.evaluate(() => {
    const g = window.__game,
      y = g.groundAt(2495.33, 1690.75, 16);
    if (!Number.isFinite(y)) throw Error('Porch not loaded');
    g.placePlayer(2495.33, y, 1690.75);
  });
  const inside = () =>
    page.waitForFunction(
      () => {
        const s = window.__game.state();
        return (
          s.lighting.area === 3 && !s.entryExits.loading && s.player.grounded && s.fadeAlpha === 0 && !s.terrainHold
        );
      },
      undefined,
      { timeout: 45000 },
    );
  await inside();
  return inside;
}
export async function saveAndReload(page, play, inside, capture, i) {
  await capture('inside ' + i);
  await page.evaluate(() => {
    const g = window.__game,
      r = g.missionForProfiling().runtime;
    const [x, y, z] = [886, 904, 922].map((i) => r.globals.getFloat32(i * 4, true)),
      floor = g.groundAt(x, -y, z + 1);
    if (!Number.isFinite(floor)) throw Error('No disc floor');
    r.world.setPedCoordinatesNoOffset(1, x, y, floor);
  });
  const button = page.getByRole('button', { name: 'Save checkpoint', exact: true });
  await button.waitFor({ timeout: 18000 });
  await capture('menu ' + i);
  await button.click();
  const overwrite = page.getByRole('button', { name: /^overwrite/i });
  if (await overwrite.isVisible()) await overwrite.click();
  await page.waitForFunction(() => !window.__game.state().paused, undefined, { timeout: 12000 });
  await capture('saved ' + i);
  await page.reload();
  await play();
  await inside();
}
export async function leaveJohnsonHouse(page) {
  // Use the interior side of CARLS, as in the native-entry-exit browser test.
  await page.evaluate(() => {
    const g = window.__game;
    const floor = g.groundAt(2496.05, 1692.73, 1016);
    if (!Number.isFinite(floor)) throw Error('Missing interior floor');
    g.placePlayer(2496.05, floor, 1692.73);
  });
  await page.waitForFunction(
    () => {
      const s = window.__game.state();
      return (
        s.lighting.area === 0 &&
        !s.entryExits.stack.length &&
        !s.entryExits.loading &&
        s.player.grounded &&
        s.fadeAlpha === 0
      );
    },
    undefined,
    { timeout: 60000 },
  );
}
