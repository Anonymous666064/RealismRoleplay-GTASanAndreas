// Prologue movement and pedal traces, one clean browser profile per mode.
import { startNewGame } from './start-game.mjs';
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
const port = Number(process.argv[2] ?? 5331),
  mode = process.argv[3] ?? 'forward';
const inputs = {
  timerBike: [],
  timerCar: [],
  radio: [],
  radioPS: [],
  skip: [],
  skipPS: [],
  skipAfter: [],
  skipSpecific: [],
  skipScript: [],
  timerFoot: [],
  forward: ['w'],
  arrow: ['ArrowUp'],
  shift: ['ShiftLeft'],
  reverse: ['s'],
  idle: [],
  brake: ['Space'],
  both: ['w', 's'],
  heldBrake: ['w', 'Space'],
  tap: ['w'],
  locked: ['w'],
  tired: ['w'],
  turn: ['w', 'ArrowLeft'],
  tiredTurn: ['w', 'ArrowLeft'],
  tiredShift: ['ShiftLeft'],
  cut: ['w'],
  foot: ['w', 'ShiftLeft'],
  walk: ['w', 'AltLeft'],
  run: ['w'],
  footTired: ['w', 'ShiftLeft'],
};
if (!Object.hasOwn(inputs, mode)) throw Error('Unknown mode');
const foot = ['timerFoot', 'foot', 'run', 'walk', 'footTired'].includes(mode);
const skip = mode.startsWith('skip');
const radio = mode.startsWith('radio') || skip;
const car = radio || mode === 'timerCar';
const dir = 'artifacts/gameplay-audit/' + (process.argv.includes('--recheck') ? 'rechecks/' : '') + 'pedals-' + mode;
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch(
  process.env.PW_CHROMIUM_EXECUTABLE
    ? { executablePath: process.env.PW_CHROMIUM_EXECUTABLE }
    : { channel: 'chrome' },
);
const samples = [],
  errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('pageerror', (err) => errors.push(err.message));
  if (radio)
    await page.addInitScript((sony) => {
      window.auditPad = {
        id: sony ? 'DualSense' : 'Xbox',
        connected: true,
        mapping: 'standard',
        axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
      };
      Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [window.auditPad] });
    }, mode.endsWith('PS'));
  await page.goto('http://127.0.0.1:' + port + '/');
  await startNewGame(page);
  await page.waitForFunction(
    () => {
      const cs = window.__game?.missionForProfiling()?.runtime.game.cutscene;
      return cs?.running && cs.name === 'PROLOG1' && cs.time > 0;
    },
    undefined,
    { timeout: 90000 },
  );
  await page.keyboard.press('Space', { delay: 150 });
  await page.waitForFunction(
    () => {
      const g = window.__game,
        m = g.missionForProfiling(),
        r = m.runtime;
      return (
        m.playerControl &&
        r.game.displayAreaName &&
        g.sim.money === 350 &&
        m.vehicles.entity(r.globals.getInt32(240, true))?.body.isEnabled() &&
        g.sim.player.grounded
      );
    },
    undefined,
    { timeout: 90000 },
  );
  const capture = async (label) => {
    const row = await page.evaluate((label) => {
      const g = window.__game,
        m = g.missionForProfiling(),
        r = m.runtime,
        b = r.game,
        s = g.state(),
        p = g.sim.player,
        bike = g.fleet()?.occupiedBike;
      const round = (n) => Number(n?.toFixed(4)),
        v = bike?.body.linvel();
      return {
        label,
        ms: g.gameTimeMs(),
        area: b.currentArea,
        adrenaline: round(p.adrenaline),
        control: m.playerControl,
        health: p.health,
        vehicle: r.world.pedVehicle(1),
        ...(window.auditSkip
          ? {
              trip: {
                target: window.auditSkip,
                car: r.world.vehiclePosition(r.world.pedVehicle(1)),
                gameRight: b.pads.pads[0].dpadRight,
                padRight: window.auditPad.buttons[15].pressed,
                visible: !!document.querySelector('.trip-skip')?.getClientRects().length,
                big: b.messages.big[1][0]?.key,
              },
            }
          : {}),
        ...(window.auditPad
          ? {
              station: document.querySelector('.radio-name')?.textContent,
              hidden: document.querySelector('.radio-name')?.hidden,
              changes: window.auditTunes?.slice(),
            }
          : {}),
        skill: b.stats.get(230),
        stamina: b.stats.get(22),
        energy: round(p.stamina),
        capacity: g.sim.playerSprintCapacity(),
        exhausted: p.sprintExhausted,
        held: p.sprintInputHeld,
        button: round(p.sprintButtonSpeed),
        move: g.sim.footMove,
        speed: round(bike ? bike.speed() : p.speed),
        pos: bike?.body.translation() ?? p.position,
        grounded: p.grounded,
        help: b.help.message,
        bike: bike && {
          model: bike.modelId,
          gas: round(bike.gasPedal),
          brake: round(bike.brakePedal),
          handbrake: bike.brake,
          boost: bike.playerBoost,
          coefficient: round(bike.pedalCoefficient),
          vx: round(v.x),
          vz: round(v.z),
        },
        faults: s.subsystemFaults,
        gaveUp: m.gaveUp,
      };
    }, label);
    samples.push(row);
  };
  const timed = mode.startsWith('timer');
  if (timed) {
    await capture('before');
    await page.evaluate(() => {
      const g = window.__game,
        r = g.missionForProfiling().runtime;
      r.game.pickups.createPickup('adrenaline', 3, r.world.pedPosition(1));
    });
    await page.waitForFunction(() => window.__game.sim.player.adrenaline > 0, undefined, { timeout: 10000 });
    await capture('pickup');
  }
  if (radio)
    await page.evaluate(async () => {
      const { NativeAudioEngine } = await import('/src/audio/native/NativeAudioEngine.ts');
      const tune = NativeAudioEngine.prototype.tuneRadio;
      window.auditTunes = [];
      NativeAudioEngine.prototype.tuneRadio = function (dir) {
        const from = this.radioId,
          name = tune.call(this, dir);
        window.auditTunes.push({ dir, from, to: this.radioId, name });
        return name;
      };
    });
  if (car) {
    const h = await page.evaluate(() => {
      const g = window.__game;
      g.placePlayer(2232, 22.99, 1261.8);
      return g.missionForProfiling().vehicles.create(492, { x: 2239.37, y: -1261.78, z: -100 }, 90);
    });
    await page.waitForFunction((h) => {
      const v = window.__game.missionForProfiling().vehicles.entity(h);
      return (v?.body ?? v?.car?.body)?.isEnabled();
    }, h);
    await page.evaluate((h) => window.__game.missionForProfiling().runtime.world.warpPedIntoCar(1, h), h);
    await page.waitForFunction((h) => window.__game.missionForProfiling().runtime.world.pedVehicle(1) === h, h);
    await page.waitForTimeout(1400);
  } else if (!foot) {
    await page.keyboard.press('f', { delay: 115 });
    await page.waitForFunction(() => !!window.__game.fleet()?.occupiedBike, undefined, { timeout: 10000 });
    await page.waitForTimeout(1450);
  }
  await capture('ready');
  if (skip) {
    await page.evaluate((mode) => {
      const g = window.__game,
        p = g.sim.player.position,
        w = g.missionForProfiling().runtime.world;
      const target = w.nthClosestVehicleNode(p.x - 250, -p.z, p.y, 1);
      window.auditSkip = target;
      const args = [target.x, target.y, target.z, 90];
      if (mode === 'skipAfter') w.setUpSkipAfterMission(...args);
      else if (mode === 'skipSpecific') w.setUpSkipForSpecificVehicle(...args, w.pedVehicle(1));
      else if (mode === 'skipScript') w.setUpSkipForVehicleFinishedByScript(...args, w.pedVehicle(1));
      else w.setUpSkip(...args);
    }, mode);
    await page.locator('.trip-skip').waitFor({ state: 'visible', timeout: 12000 });
    await capture('offered');
    const right = (on) =>
      page.evaluate((on) => (window.auditPad.buttons[15] = { pressed: on, value: Number(on) }), on);
    await right(true);
    await page.waitForTimeout(1400);
    await capture('pad held');
    await right(false);
    await page.waitForTimeout(3600);
    await capture('pad result');
    if (samples.at(-1).trip.visible) {
      await page.keyboard.down('KeyY');
      await page.waitForTimeout(1400);
      await capture('Y held');
      await page.keyboard.up('KeyY');
      await page.waitForTimeout(5000);
      await capture('Y result');
    }
  } else if (radio) {
    for (const key of ['up', 'down', 'N', 'Shift+N', 'down', 'up', 'Shift+N', 'Shift+N']) {
      if (['up', 'down'].includes(key)) {
        const button = (down) =>
          page.evaluate(
            ({ index, down }) => (window.auditPad.buttons[index] = { pressed: down, value: Number(down) }),
            { index: key === 'up' ? 12 : 13, down },
          );
        await button(true);
        await page.waitForTimeout(180);
        await button(false);
      } else await page.keyboard.press(key === 'N' ? 'KeyN' : 'ShiftLeft+KeyN', { delay: 160 });
      await page.waitForTimeout(200);
      await capture(key);
    }
  } else if (timed) {
    const begin = samples.at(-1).ms;
    await page.waitForFunction((begin) => window.__game.gameTimeMs() - begin >= 10000, begin, { timeout: 60000 });
    await capture('ten seconds');
    await page.waitForFunction((begin) => window.__game.gameTimeMs() - begin >= 22000, begin, { timeout: 70000 });
    await capture('twenty-two seconds');
    if (!foot) {
      await page.keyboard.press('f', { delay: 135 });
      await page.waitForFunction(
        () => window.__game.missionForProfiling().runtime.world.pedVehicle(1) == null,
        undefined,
        { timeout: 8000 },
      );
      await page.waitForTimeout(1400);
    }
    await capture('before sprint');
    await page.keyboard.down('ShiftLeft');
    await page.keyboard.down('w');
    for (let i = 0; i < 5; i++) {
      await page.waitForTimeout(300);
      await capture('sprint ' + (i + 1));
    }
    await page.keyboard.up('w');
    await page.keyboard.up('ShiftLeft');
  } else {
    await page.evaluate((mode) => {
      const g = window.__game,
        p = g.sim.player;
      if (mode.toLowerCase().includes('tired')) {
        p.stamina = -150;
        p.sprintButtonSpeed = 0;
        p.sprintExhausted = true;
      }
      if (mode === 'locked') g.missionForProfiling().runtime.world.setPlayerControl(0, false);
    }, mode);
    const press = async (on) => {
      for (const k of inputs[mode]) await page.keyboard[on ? 'down' : 'up'](k);
    };
    await press(true);
    for (let i = 0; i < 14; i++) {
      if (i === 4 && mode === 'cut')
        await page.evaluate(() => window.__game.missionForProfiling().runtime.world.setPlayerControl(0, false));
      if (i > 0 && mode === 'tap' && i < 8) await press(i % 2 === 0);
      await page.waitForTimeout(115);
      await capture('input ' + (i + 1));
    }
    await press(false);
    for (let i = 0; i < 6; i++) {
      await page.waitForTimeout(145);
      await capture('released ' + (i + 1));
    }
  }
  console.log(JSON.stringify({ mode, rows: samples.length, last: samples.at(-1) }));
} finally {
  writeFileSync(dir + '/trace.json', JSON.stringify({ mode, errors, samples }, null, 2) + '\n');
  await browser.close();
}
