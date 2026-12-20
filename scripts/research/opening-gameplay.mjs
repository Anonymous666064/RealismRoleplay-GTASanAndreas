// Run from the project root with Vite on the given port. A fresh page, no state edits.
// Use "full" to let all the opening scenes run. Otherwise give PROLOG1 or PROLOG3.
import { startNewGame } from './start-game.mjs';
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
const mode = process.argv[3] ?? 'PROLOG1';
if (!['PROLOG1', 'PROLOG3', 'full'].includes(mode)) throw Error('Expected PROLOG1, PROLOG3 or full');
const output = 'artifacts/gameplay-audit/' + mode;
mkdirSync(output, { recursive: true });
const browser = await chromium.launch(
  process.env.PW_CHROMIUM_EXECUTABLE
    ? { executablePath: process.env.PW_CHROMIUM_EXECUTABLE }
    : { channel: 'chrome' },
);
const log = [],
  errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('http://127.0.0.1:' + Number(process.argv[2] ?? 5298) + '/');
  await startNewGame(page);
  let skip = false,
    ready = false,
    prev = '';
  const end = Date.now() + 400000;
  while (Date.now() < end) {
    const sample = await page.evaluate(() => {
      const g = window.__game,
        m = g?.missionForProfiling();
      if (!m) return;
      const r = m.runtime,
        b = r.game,
        cs = b.cutscene;
      const thread = r.active.find((a) => a.thread.name === 'INTRO')?.thread;
      if (!thread && !b.displayAreaName) return;
      const bike = r.globals.getInt32(60 * 4, true);
      const carCount = Array.from(g.fleet()?.cars ?? []).filter((car) => !car.missionCar && !car.occupied).length;
      const p = r.world.pedPosition(1);
      return {
        ms: Math.floor(m.elapsed),
        scene: cs.running ? cs.name : null,
        sceneTime: cs.time,
        offset: thread ? thread.ip - thread.base : null,
        scriptMission: r.playerOnAMission(),
        hostMission: m.playerOnAMission(),
        scriptDensity: b.carDensityMultiplier,
        hostDensity: m.trafficCarDensity(),
        otherCars: carCount,
        clears: m.areasCleared,
        control: m.playerControl,
        cash: g.sim.money,
        health: g.sim.player.health,
        bikeReady: !!m.vehicles.entity(bike)?.body?.isEnabled(),
        x: +p.x.toFixed(2),
        y: +p.y.toFixed(2),
        help: b.messages?.help?.key,
        flags: [65, 448, 5353].map((i) => r.globals.getInt32(i * 4, true)),
        shake: b.camera.shakeIntensity,
        force: b.camera.camShakeForce,
        areaNames: b.displayAreaName,
        faults: g.state().subsystemFaults,
        gaveUp: m.gaveUp,
      };
    });
    if (sample) {
      log.push(sample);
      const state = JSON.stringify([
        sample.scene,
        sample.scriptMission,
        sample.hostMission,
        sample.scriptDensity,
        sample.hostDensity,
        sample.clears,
        sample.control,
        sample.cash,
        sample.bikeReady,
        sample.shake,
        sample.areaNames,
      ]);
      if (state !== prev) {
        console.log(JSON.stringify(sample));
        prev = state;
      }
      if (!skip && mode !== 'full' && sample.scene === mode && sample.sceneTime > 0) {
        await page.keyboard.press('Space', { delay: 150 });
        skip = true;
      }
      if (sample.bikeReady && sample.cash === 350 && sample.control && sample.areaNames) {
        await page.screenshot({ path: output + '/handoff.jpg', quality: 80 });
        ready = true;
        break;
      }
    }
    await page.waitForTimeout(200);
  }
  if (!ready) throw Error('BMX handoff was not observed before timeout');
  // Wait without moving to measure how long the two mission predicates disagree in normal play.
  await page.waitForTimeout(5000);
  const idle = await page.evaluate(() => {
    const g = window.__game,
      m = g.missionForProfiling(),
      r = m.runtime,
      s = g.state(),
      b = r.globals.getInt32(60 * 4, true);
    return {
      position: s.player.position,
      control: m.playerControl,
      cash: g.sim.money,
      health: g.sim.player.health,
      intro: r.active.some((a) => a.thread.name === 'INTRO'),
      scriptMission: r.playerOnAMission(),
      hostMission: m.playerOnAMission(),
      scriptDensity: r.game.carDensityMultiplier,
      hostDensity: m.trafficCarDensity(),
      bike: r.world.vehiclePosition(b),
      gaveUp: m.gaveUp,
    };
  });
  console.log('idle', idle);
  writeFileSync(output + '/idle.json', JSON.stringify(idle, null, 2));
  await page.screenshot({ path: output + '/idle.jpg', quality: 80 });
} finally {
  writeFileSync(output + '/timeline.json', JSON.stringify({ mode, errors, log }, null, 2));
  await browser.close();
}
