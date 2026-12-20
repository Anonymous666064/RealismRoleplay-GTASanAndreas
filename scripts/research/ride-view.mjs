// Measure the initial bike framing through the same touch handoff as a first-time player.
import { startNewGame } from './start-game.mjs';
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
const port = Number(process.argv[2] ?? 5331),
  name = process.argv[3] ?? 'base',
  width = Number(process.argv[4] ?? 844),
  height = Number(process.argv[5] ?? 390);
const dir = 'artifacts/gameplay-audit/ride-view-' + name + '-' + width;
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch(
  process.env.PW_CHROMIUM_EXECUTABLE
    ? { executablePath: process.env.PW_CHROMIUM_EXECUTABLE }
    : { channel: 'chrome' },
);
const rows = [],
  errors = [];
try {
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: true, isMobile: true });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('http://127.0.0.1:' + port + '/');
  const button = (name) => page.getByRole('button', { name, exact: true });
  const tap = (name) => button(name).tap({ timeout: 90000 });
  await startNewGame(page, true);
  if (width < height) await tap('Play anyway');
  await page.waitForFunction(
    () => {
      const c = window.__game?.missionForProfiling()?.runtime.game.cutscene;
      return c?.running && c.name === 'PROLOG1' && c.time > 0;
    },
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
  await tap('Enter');
  await page.waitForFunction(() => !!window.__game.fleet()?.occupiedBike, undefined, { timeout: 12000 });
  const sample = async (label, shot = false) => {
    const row = await page.evaluate((label) => {
      const g = window.__game,
        m = g.missionForProfiling(),
        r = g.render(),
        c = r.camera,
        b = g.fleet().occupiedBike,
        p = b.body.translation(),
        v = c.position.clone().copy(p);
      const project = (y) => {
        const a = v.clone();
        a.y += y;
        a.project(c);
        return [(a.x + 1) / 2, (1 - a.y) / 2];
      };
      const help = document.querySelector('.help-box');
      const directions = [0, 0.1, -0.1, 0.2, -0.2, 0.4, -0.4, 0.6, -0.6];
      return {
        label,
        ms: g.gameTimeMs(),
        mode: r.cameraSettings.vehicle,
        distance: r.followDistance,
        nominal: r.vehicleDistance,
        shadow: g.sim.cameraDistance(r.target, r.camDir, 9),
        height: r.target.y - p.y,
        p,
        speed: b.speed(),
        yaw: r.viewYaw,
        pitch: r.viewPitch,
        camera: c.position,
        target: r.target,
        fov: c.fov,
        center: project(0),
        tire: project(-0.52),
        saddle: project(0.4),
        head: project(1.2),
        help: m.runtime.game.help.message,
        shown: help && !help.hidden ? help.textContent : null,
        distances: directions.map((a) =>
          g.sim.cameraDistance(r.target, r.camDir.clone().applyAxisAngle({ x: 0, y: 1, z: 0 }, a), 9),
        ),
        faults: g.state().subsystemFaults,
        gaveUp: m.gaveUp,
      };
    }, label);
    rows.push(row);
    if (shot) await page.screenshot({ path: dir + '/' + label + '.jpg', quality: 80 });
  };
  for (let i = 0; i < 15; i++) {
    await page.waitForTimeout(220);
    await sample('mounted' + i, [3, 13].includes(i));
  }
  const choice = page.locator('.touch-steering-choice [data-steering=stick]');
  if (await choice.isVisible()) await choice.tap();
  await page.waitForTimeout(1800);
  await sample('parked', true);
  const cdp = await page.context().newCDPSession(page);
  const box = await button('Gas').boundingBox({ timeout: 6000 });
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2, id: 0 }],
  });
  for (let i = 0; i < 18; i++) {
    await page.waitForTimeout(105);
    await sample('pedal' + i, [4, 12, 17].includes(i));
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  console.log(name, width, rows.length);
} finally {
  writeFileSync(dir + '/trace.json', JSON.stringify({ name, width, height, rows, errors }, null, 2) + '\n');
  await browser.close();
}
