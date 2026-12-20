// Measure the bottom of both tyres on each frame as the opening switches cameras.
import { startNewGame } from './start-game.mjs';
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
const port = Number(process.argv[2] ?? 5331);
const width = Number(process.argv[4] ?? 844),
  height = Number(process.argv[5] ?? 390);
const dir = 'artifacts/gameplay-audit/mount-' + (process.argv[3] ?? 'before') + '-' + width;
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch(
  process.env.PW_CHROMIUM_EXECUTABLE
    ? { executablePath: process.env.PW_CHROMIUM_EXECUTABLE }
    : { channel: 'chrome' },
);
try {
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: true, isMobile: true });
  const tap = (name) => page.getByRole('button', { name, exact: true }).tap({ timeout: 30000 });
  await page.goto('http://127.0.0.1:' + port + '/?touch=1');
  await startNewGame(page, true);
  if (width < height) await tap('Play anyway');
  await page.waitForFunction(
    () => window.__game?.missionForProfiling()?.runtime.game.cutscene.running,
    undefined,
    { timeout: 90000 },
  );
  await tap('Skip');
  await page.waitForFunction(
    () => {
      const g = window.__game,
        m = g.missionForProfiling();
      return m.playerControl && m.runtime.game.displayAreaName && g.sim.money === 350 && g.sim.player.grounded;
    },
    undefined,
    { timeout: 60000 },
  );
  await page.evaluate(() => {
    const g = window.__game,
      render = g.render(),
      cam = render.camera;
    const samples = (window.samples = []);
    function frame() {
      const b = g.fleet().occupiedBike;
      if (b && render.bikeView) {
        const point = cam.position.clone(),
          p = b.body.translation(),
          q = b.body.rotation();
        const tyres = b.wheelSupports.map(({ center, radius }) => {
          point.set(center.x, center.z, -center.y).applyQuaternion(q).add(p);
          point.y -= radius;
          point.project(cam);
          return [point.x, point.y];
        });
        samples.push({
          ms: g.gameTimeMs(),
          tyres,
          yaw: render.viewYaw,
          heading: g.sim.player.heading,
          distance: render.followDistance,
          pitch: render.viewPitch,
          fov: cam.fov,
          boom: render.boomLength,
        });
        if (samples.at(-1).ms - samples[0].ms > 2600) return;
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  });
  await tap('Enter');
  await tap('Arrows');
  await page.screenshot({ path: dir + '/first.jpg' });
  await page.waitForFunction(() => window.samples.at(-1)?.ms - window.samples[0]?.ms > 2500);
  const all = await page.evaluate(() => window.samples);
  writeFileSync(dir + '/frames.json', JSON.stringify(all));
  const low = (row) => Math.min(...row.tyres.map((p) => p[1]));
  console.log({
    count: all.length,
    clipped: all.filter((row) => low(row) < -1).length,
    lowest: Math.min(...all.map(low)),
    first: all[0],
    last: all.at(-1),
  });
  await page.screenshot({ path: dir + '/last.jpg' });
} finally {
  await browser.close();
}
