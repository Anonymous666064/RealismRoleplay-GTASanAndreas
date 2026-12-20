import { startNewGame } from './start-game.mjs';
import { chromium } from '@playwright/test';
import { endStoryMission } from '../../tests/browser/freeRoam.ts';
// Isolate the remote straight-road assignment with no chase or companion scripting.
import assert from 'node:assert/strict';
const port = Number(process.argv[2] ?? 5331);
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log(e.message));
  await page.goto('http://127.0.0.1:' + port + '/');
  await startNewGame(page);
  await page.waitForFunction(
    () => window.__game?.state().entryExits?.count === 376 && window.__game?.state().player.grounded,
    undefined,
    { timeout: 90000 },
  );
  await endStoryMission(page);
  const b = await page.evaluate(() =>
    window.__game.missionForProfiling().vehicles.create(481, { x: 1020, y: -1149, z: 23.3 }, 270),
  );
  await page.waitForFunction((h) => window.__game.missionForProfiling().vehicles.entity(h), b);
  const d = await page.evaluate(
    (h) => window.__game.missionForProfiling().peds.createInCar(4, 'male01', h, 'driver'),
    b,
  );
  await page.waitForFunction((h) => window.__game.missionForProfiling().peds.entity(h), d);
  await page.evaluate((h) => {
    const g = window.__game,
      v = g.missionForProfiling().vehicles.entity(h);
    g.scriptCars().gotoCoords(v, { x: 1037, y: 23.3, z: 1149 }, { straight: true, cruise: 20, style: 2 });
  }, b);
  let remoteMotion = false,
    completed = false;
  for (let i = 0; i < 32; i++) {
    await page.waitForTimeout(400);
    const out = await page.evaluate((h) => {
      const g = window.__game,
        v = g.missionForProfiling().vehicles.entity(h),
        b = v.car.body,
        s = g.scriptCars(),
        a = s.missions.get(v),
        p = b.translation();
      return {
        p,
        kind: a.kind,
        link: !!a.link,
        loaded: s.paths()?.hasArea(p.x, p.z),
        on: v.onGhostRoad,
        road: v.scriptGhostRoad,
        mission: v.missionCar,
        ghost: v.needsGhostRoad(),
        dynamic: b.isDynamic(),
        enabled: b.isEnabled(),
        gas: v.gasPedal,
        brake: v.brakePedal,
        speed: v.speed(),
        controller: v.autopilot?.native,
      };
    }, b);
    console.log(JSON.stringify(out));
    if (!out.enabled && out.on && out.link && out.p.x > 1021) remoteMotion = true;
    if (out.kind === 'none') {
      completed = Math.abs(out.p.x - 1037) < 3;
      break;
    }
  }
  assert(remoteMotion, 'No movement on a remote road link observed');
  assert(completed, 'Straight drive never reached the arrival radius');
} finally {
  await browser.close();
}
