import { chromium } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import { storyTouch } from './story-touch.mjs';
import { touchRideInput } from './touch-ride-input.mjs';

export async function replayFromHouse({ passes, last, bindings }, play) {
  const [, , port, save, dir] = process.argv;
  if (!/^\d+$/.test(port) || !save || !dir)
    throw Error('Expected server port, save path and output directory');
  const slot = readFileSync(save, 'utf8');
  mkdirSync(dir, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome' });
  let page;
  try {
    page = await browser.newPage({ viewport: { width: 667, height: 375 }, isMobile: true, hasTouch: true });
    const input = await touchRideInput(page, dir);
    const controls = storyTouch(page, input, dir, { localSeats: true, coords: [462, 463, 464], ...bindings });
    const { read, leaveHouse } = controls;
    await page.goto('http://127.0.0.1:' + port + '/?touch=1');
    await page.evaluate((slot) => localStorage.setItem('web-gta.progress.v1', slot), slot);
    await page.reload();
    for (const name of ['Start Game', 'Load Game', /^Slot 1 /, 'Load selected game'])
      await page.getByRole('button', { name, exact: true }).tap({ timeout: 45000 });
    await page.waitForFunction(
      () => {
        const g = window.__game,
          s = g?.state();
        return (
          s?.player.grounded &&
          g.missionForProfiling()?.playerControl &&
          s.fadeAlpha === 0 &&
          s.lighting.area === 3 &&
          !s.entryExits.loading
        );
      },
      undefined,
      { timeout: 80000 },
    );
    const before = await read('loaded');
    if (before.passes !== passes || before.last !== last)
      throw Error(`Expected ${passes} passes after ${last}`);
    await leaveHouse();
    await play({ page, input, dir, before, ...controls });
  } finally {
    try {
      await page?.screenshot({ path: dir + '/end.jpg' });
    } finally {
      await browser.close();
    }
  }
}

export async function replayFromGrove({ mission, ...options }, play) {
  return replayFromHouse(options, async (context) => {
    const { walk, until, walkStep, collectPistol } = context;
    if (mission === 'RYDER3') {
      await collectPistol();
      await walk('returnstreet', [2496, -1676], 1, true);
    }
    for (const pt of [
      [2474, -1675],
      [2468, -1674],
      [2465, -1665],
      [2459, -1664],
      [2456, -1676],
      [2454, -1686],
    ])
      await walk('ryder-' + pt.join('_'), pt, 0.85);
    await until(
      mission,
      (s) => s.mission === mission,
      (s) => walkStep(s, [2459.55, -1687.75], 0.18),
      59000,
    );
    await play(context);
  });
}
