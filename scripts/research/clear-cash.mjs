// Exercise the opening scripts' real clear callbacks and a separate, collectible cash fixture.
import { startNewGame } from './start-game.mjs';
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';

const port = Number(process.argv[2] ?? 5331),
  mode = process.argv[3] ?? '11',
  baseline = mode === '14base',
  missionId = baseline ? 14 : Number(mode);
if (!['11', '12', '13', '14', '14base', 'money', 'wad', 'control', 'intro'].includes(mode))
  throw Error('Unknown clear trial');
const dir = 'artifacts/gameplay-audit/' + (process.argv.includes('--recheck') ? 'rechecks/' : '') + 'clear-cash-' + mode;
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch(
  process.env.PW_CHROMIUM_EXECUTABLE
    ? { executablePath: process.env.PW_CHROMIUM_EXECUTABLE }
    : { channel: 'chrome' },
);
const errors = [],
  result = { mode, errors };
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('http://127.0.0.1:' + port + '/');
  await startNewGame(page);
  await page.waitForFunction(
    () => {
      const c = window.__game?.missionForProfiling()?.runtime.game.cutscene;
      return c?.running && c.name === 'PROLOG1' && c.time > 0;
    },
    undefined,
    { timeout: 90000 },
  );
  if (!Number.isNaN(missionId) || mode === 'intro') {
    await page.evaluate((mode) => {
      const g = window.__game,
        m = g.missionForProfiling(),
        r = m.runtime,
        w = r.world,
        d = g.moneyDrops(),
        callback = w.clearExcitingStuffFromArea,
        host = m.world.clearArea;
      window.collectedCash = [];
      const step = d.step;
      d.step = function (...args) {
        const value = step.apply(this, args);
        if (value) window.collectedCash.push({ ms: g.gameTimeMs(), value });
        return value;
      };
      window.cashClears = [];
      window.cashCalls = 0;
      m.world.clearArea = function (...args) {
        window.cashCalls++;
        return host.apply(this, args);
      };
      w.clearExcitingStuffFromArea = function (point, radius, flag) {
        const fromMission = r.currentThread?.usesMissionCleanup;
        if (mode !== 'intro' && !fromMission) return callback.call(this, point, radius, flag);
        const row = {
          point: { ...point },
          radius,
          flag,
          fromMission,
          threads: r.active.filter((a) => a.thread.base > 0).map((a) => [a.thread.name, a.thread.ip]),
          clock: g.gameTimeMs(),
        };
        const at = { x: point.x, y: point.z, z: -point.y },
          n = d.snapshot().length;
        // Direct placement keeps the same fixture even during a cutscene terrain swap.
        if (mode !== '14base')
          d.wads.push({ position: { ...at, x: at.x + Math.min(0.3, radius / 2) }, age: 0, value: 19 });
        const items = d.snapshot().slice(n);
        const snapshot = () => ({
          host: window.cashCalls,
          areas: m.areasCleared,
          items: items.map((a) => ({
            ...a,
            inside: Math.hypot(a.position.x - at.x, a.position.y - at.y, a.position.z - at.z) < radius,
            exists: d.anyInSphere(a.position, 0.01),
          })),
        });
        row.before = snapshot();
        const value = callback.call(this, point, radius, flag);
        row.after = snapshot();
        window.cashClears.push(row);
        return value;
      };
    }, mode);
  }
  await page.keyboard.press('Space', { delay: 150 });
  await page.waitForFunction(
    () => {
      const g = window.__game,
        m = g.missionForProfiling();
      return m.playerControl && m.runtime.game.displayAreaName && g.sim.money >= 350 && g.sim.player.grounded;
    },
    undefined,
    { timeout: 60000 },
  );
  if (!Number.isNaN(missionId)) {
    await page.evaluate(() =>
      window.__game.missionForProfiling().runtime.world.setPedCoordinates(1, 2495, -1687, 13.4),
    );
    await page.waitForTimeout(1900);
    await page.evaluate((id) => {
      const g = window.__game,
        r = g.missionForProfiling().runtime;
      for (const slot of [...r.active]) if (slot.thread.base > 0) r.terminateAllWithName(slot.thread.name);
      r.game.alreadyRunningAMissionScript = false;
      window.cashClears = [];
      window.cashCalls = 0;
      r.loadAndLaunchMission(id);
    }, missionId);
    const end = Date.now() + 45000;
    while (Date.now() < end) {
      const info = await page.evaluate(() => {
        const c = window.__game.missionForProfiling().runtime.game.cutscene;
        return { done: window.cashClears.some((v) => v.fromMission), skip: c?.running && c.time > 0 };
      });
      if (info.done) break;
      if (info.skip) await page.keyboard.press('Space', { delay: 150 });
      await page.waitForTimeout(300);
    }
    if (!(await page.evaluate(() => window.cashClears.some((v) => v.fromMission))))
      errors.push('no clear after launch');
    await page.waitForTimeout(missionId === 14 ? 1800 : 650);
  }
  if (['money', 'wad', 'control'].includes(mode)) {
    result.start = await page.evaluate((mode) => {
      const g = window.__game,
        m = g.missionForProfiling(),
        r = m.runtime,
        w = r.world,
        p = w.pedPosition(1),
        d = g.moneyDrops();
      const target = { x: p.x - 7, y: p.y, z: p.z };
      if (mode === 'money') r.game.pickups.createMoneyPickup(target, 37);
      else {
        const n = d.snapshot().length;
        d.drop({ x: target.x, y: target.z, z: -target.y }, 19);
        const v = d.snapshot()[n];
        if (!v) throw Error('No dropped cash on floor');
        Object.assign(target, { x: v.position.x, y: -v.position.z, z: v.position.y });
        window.wad = v;
      }
      window.target = target;
      return { target, wad: window.wad, cash: g.sim.money };
    }, mode);
    await page.waitForFunction(
      () => {
        const p = window.target;
        return window.__game.missionForProfiling().runtime.world.moneyPickupAtCoords(p.x, p.y, p.z);
      },
      undefined,
      { timeout: 6000 },
    );
    result.trial = await page.evaluate((mode) => {
      const g = window.__game,
        m = g.missionForProfiling(),
        w = m.runtime.world,
        p = window.target;
      const read = () => ({
        moneyPresent: w.moneyPickupAtCoords(p.x, p.y, p.z),
        cash: g.sim.money,
        areas: m.areasCleared,
      });
      const before = read();
      if (mode === 'control') g.moneyDrops().removeInSphere({ x: p.x, y: p.z, z: -p.y }, 4);
      else w.clearExcitingStuffFromArea(p, 4, true);
      const after = read();
      w.setPedCoordinates(1, p.x, p.y, p.z);
      return { before, after };
    }, mode);
    await page.waitForTimeout(1800);
  }
  Object.assign(
    result,
    await page.evaluate(() => {
      const g = window.__game,
        m = g.missionForProfiling(),
        w = m.runtime.world,
        p = window.target;
      return {
        collected: window.collectedCash,
        clears: window.cashClears,
        cash: g.sim.money,
        present: p && w.moneyPickupAtCoords(p.x, p.y, p.z),
        faults: g.state().subsystemFaults,
        gaveUp: m.gaveUp,
      };
    }),
  );
  console.log(JSON.stringify(result));
} finally {
  writeFileSync(dir + '/trace.json', JSON.stringify(result, null, 2) + '\n');
  await browser.close();
}
