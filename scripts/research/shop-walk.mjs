// Fresh profile. Stage the entrance, then walk with the keyboard from the interior spawn.
import { startNewGame } from './start-game.mjs';
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync, appendFileSync } from 'node:fs';
import { endStoryMission } from '../../tests/browser/freeRoam.ts';
import { monitor } from './counter-monitor.mjs';
const port = Number(process.argv[2] ?? 5331),
  mode = process.argv[3] ?? 'walk';
if (!['walk', 'run', 'fast', 'still'].includes(mode)) throw Error('Unknown control');
const label = process.argv[4] ?? mode;
if (!/^[a-z0-9-]+$/.test(label)) throw Error('Invalid label');
const dir = 'artifacts/gameplay-audit/shop-' + label;
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error(e.message));
  writeFileSync(dir + '/trace.jsonl', '');
  await page.exposeFunction('counterTick', (row) =>
    appendFileSync(dir + '/trace.jsonl', JSON.stringify(row) + '\n'),
  );
  await page.addInitScript(monitor);
  await page.goto('http://127.0.0.1:' + port + '/');
  await startNewGame(page);
  await page.waitForFunction(() => window.__game?.state().entryExits?.count === 376, undefined, {
    timeout: 90000,
  });
  await endStoryMission(page);
  await page.evaluate(() => {
    const g = window.__game,
      e = g.entryExits().pool.find((p) => p.name === 'FDPIZA' && p.area === 0);
    g.sim.money = 300;
    g.placePlayer((e.rect[0] + e.rect[2]) / 2, e.entranceZ - 1, -(e.rect[1] + e.rect[3]) / 2);
  });
  await page.waitForFunction(
    () => {
      const g = window.__game,
        m = g.missionForProfiling();
      return (
        m.runtime.game.currentArea === 5 &&
        m.runtime.active.some((a) => a.thread.name === 'JFUD') &&
        g.sim.player.grounded &&
        m.playerControl &&
        !g.state().entryExits.loading
      );
    },
    undefined,
    { timeout: 60000 },
  );
  await page.waitForTimeout(1200);
  if (mode === 'still')
    await page.evaluate(() => {
      const g = window.__game;
      g.placePlayer(374, g.groundAt(374, 119.64, 1002), 119.64);
    });
  else {
    const keys = [
      ['KeyW'],
      ['KeyW', 'KeyD'],
      ['KeyD'],
      ['KeyS', 'KeyD'],
      ['KeyS'],
      ['KeyS', 'KeyA'],
      ['KeyA'],
      ['KeyW', 'KeyA'],
    ];
    for (let i = 0; i < 72; i++) {
      const { x, z, yaw, menu } = await page.evaluate(() => {
        const g = window.__game;
        return {
          ...g.sim.player.position,
          yaw: g.state().camera.yaw,
          menu: g.missionForProfiling().runtime.game.menus.inUse.some(Boolean),
        };
      });
      if (menu) break;
      const dx = 374 - x,
        dz = 119.641 - z,
        d = Math.hypot(dx, dz);
      if (d < 0.43) {
        await page.waitForTimeout(180);
        continue;
      }
      const angle = Math.atan2(dx * Math.cos(yaw) - dz * Math.sin(yaw), -dx * Math.sin(yaw) - dz * Math.cos(yaw));
      const held = [...keys[(Math.round((angle * 4) / Math.PI) + 8) % 8]];
      if (mode === 'walk' || d < 1.55) held.push('AltLeft');
      for (const k of held) await page.keyboard.down(k);
      await page.waitForTimeout(130);
      for (const k of held) await page.keyboard.up(k);
    }
  }
  await page.waitForFunction(
    () => window.__game.missionForProfiling().runtime.game.menus.inUse.some(Boolean),
    undefined,
    { timeout: 5000 },
  );
  await page.waitForTimeout(mode === 'fast' ? 150 : 1300);
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('ShiftLeft', { delay: 160 });
    await page.waitForTimeout(500);
    if (await page.evaluate(() => window.__game.sim.money < 300)) break;
  }
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('KeyF', { delay: 140 });
    await page.waitForTimeout(800);
    if (!(await page.evaluate(() => window.__game.missionForProfiling().runtime.game.menus.inUse.some(Boolean))))
      break;
  }
  await page.waitForTimeout(1800);
  await page.screenshot({ path: dir + '/after.jpg' });
  console.log(
    await page.evaluate(() => {
      const g = window.__game,
        m = g.missionForProfiling();
      return { money: g.sim.money, control: m.playerControl, p: m.runtime.world.pedPosition(1) };
    }),
  );
} catch (e) {
  await browser
    .contexts()[0]
    ?.pages()[0]
    ?.screenshot({ path: dir + '/failure.jpg' });
  throw e;
} finally {
  await browser.close();
}
