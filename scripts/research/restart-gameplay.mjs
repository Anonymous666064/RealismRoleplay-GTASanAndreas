// Replay INTRO until the alley, except free-* controls which use tests/browser/freeRoam.ts setup.
// Run against a local Vite server with published assets. All state changes stay in a fresh browser context.
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
const mode = process.argv[3] ?? 'alley';
const modes = [
  'alley',
  'riding',
  'roam',
  'sentinels',
  'script',
  'arrest',
  'timed',
  'hunger',
  'save',
  'drain',
  'free-save',
  'free-arrest',
  'free-history',
  'free-locked',
  'free-opcodes',
  'free-unlocked',
  'recovery',
  'precinct',
  'car-hunger',
  'car-timed',
  'repeat',
];
if (!modes.includes(mode)) throw Error('Choose ' + modes.join(', '));
const dir = 'artifacts/gameplay-audit/restart-' + mode;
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
  await page.goto('http://127.0.0.1:' + Number(process.argv[2] ?? 5331) + '/?direct-play');
  await page.getByRole('button', { name: 'Explore San Andreas', exact: true }).click({ timeout: 90000 });
  if (mode.startsWith('free-')) {
    await page.waitForFunction(() =>
      window.__game?.missionForProfiling()?.runtime.active.some((a) => a.thread.name === 'INTRO'),
    );
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
  } else {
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
  }
  const capture = async (label) => {
    const row = await page.evaluate((label) => {
      const g = window.__game,
        m = g.missionForProfiling(),
        r = m.runtime,
        b = r.game,
        p = g.sim.player,
        s = g.state(),
        w = r.world,
        h = r.globals.getInt32(240, true);
      return {
        label,
        ms: Math.round(m.elapsed),
        logic: s.gameLogicState,
        fade: s.fadeAlpha,
        terrain: s.terrainHold,
        position: w.pedPosition(1),
        deathTimer: g.sim.deathRemaining,
        respawn: g.sim.respawn,
        health: p.health,
        armour: p.armour,
        grounded: p.grounded,
        control: m.playerControl,
        padSafe: b.pads.playerSafe[0],
        infoDamageable: b.playerInfo.canBeDamaged,
        simDamageable: g.sim.playerCanBeDamaged,
        backOff: b.playerInfo.everybodyBackOff,
        maxStat: b.stats.get(24),
        maxHealth: b.playerInfo.maxHealth,
        hospTutorial: r.globals.getInt32(476, true),
        area: b.currentArea,
        minute: g.sim.timeMinutes,
        day: g.sim.weekDay,
        safehouse: b.stats.get(136),
        visits: b.stats.get(135),
        arrests: b.stats.get(133),
        days: b.stats.get(134),
        money: g.sim.money,
        level: s.wanted?.level,
        pending: b.stats.get(176),
        career: b.stats.get(177),
        drunk: b.playerInfo.drunkenness,
        drunkFade: b.playerInfo.fadeDrunkenness,
        shop: b.shopping.shopLoaded,
        shake: b.camera.camShakeForce,
        brief: b.messages.briefs?.[0]?.key,
        big: b.messages.big.map((x) => x[0]?.key).filter(Boolean),
        help: b.help.message,
        mission: r.playerOnAMission(),
        missionHost: m.playerOnAMission(),
        riding: w.pedVehicle(1),
        bikeExists: !!m.vehicles.entity(h),
        threads: r.active
          .filter(
            (a) =>
              a.thread.base > 0 ||
              ['INT', 'INTROST', 'PSAVE1', 'HOSP', 'HOSP2', 'HOSPITAL'].includes(a.thread.name),
          )
          .map((a) => [a.thread.name, a.thread.ip - a.thread.base]),
        gaveUp: m.gaveUp,
        faults: s.subsystemFaults,
      };
    }, label);
    samples.push(row);
    return row;
  };
  if (!mode.startsWith('free-')) await capture('alley');
  if (mode.startsWith('free-')) {
    // Apply the repository's freeRoam.ts termination pattern before the opening cutscene.
    await page.evaluate(() => {
      const g = window.__game,
        r = g.missionForProfiling().runtime;
      for (const slot of [...r.active]) if (slot.thread.base > 0) r.terminateAllWithName(slot.thread.name);
      r.game.alreadyRunningAMissionScript = false;
      if (r.game.onAMissionFlag) r.globals.setUint32(r.game.onAMissionFlag, 0, true);
      r.world.fade(1, 1, performance.now());
      r.game.displayAreaName = true;
    });
    await page.waitForFunction(() => {
      const s = window.__game.state();
      return s.entryExits?.count === 376 && s.player.grounded && !s.terrainHold && s.fadeAlpha === 0;
    });
  } else if (mode !== 'alley') {
    await page.keyboard.press('f', { delay: 100 });
    await page.waitForFunction(() => window.__game.fleet()?.occupiedBike, undefined, { timeout: 10000 });
    if (!['riding', 'timed', 'hunger'].includes(mode)) {
      await page.waitForFunction(
        () => !window.__game.missionForProfiling().runtime.active.some((x) => x.thread.name === 'INTRO'),
        undefined,
        { timeout: 20000 },
      );
      await page.keyboard.press('f', { delay: 120 });
      await page.waitForFunction(
        () => !window.__game.fleet()?.occupiedBike && window.__game.sim.player.grounded,
        undefined,
        { timeout: 12000 },
      );
    }
  }
  if (mode.startsWith('car-')) {
    const h = await page.evaluate(() => {
      const g = window.__game,
        m = g.missionForProfiling();
      g.placePlayer(2232, 22.99, 1261.8);
      return m.vehicles.create(492, { x: 2239.37, y: -1261.78, z: -100 }, 90);
    });
    await page.waitForFunction((h) => {
      const v = window.__game.missionForProfiling().vehicles.entity(h);
      return (v?.body ?? v?.car?.body)?.isEnabled();
    }, h);
    await page.evaluate((h) => window.__game.missionForProfiling().runtime.world.warpPedIntoCar(1, h), h);
    await page.waitForFunction((h) => window.__game.missionForProfiling().runtime.world.pedVehicle(1) === h, h);
  }
  if (mode === 'free-opcodes') {
    await page.evaluate(async () => {
      const { ScmThread } = await import('/src/engine/ScmThread.ts');
      const source = new Uint8Array(await (await fetch('/play/world/files/scripts/main.scm')).arrayBuffer());
      const r = window.__game.missionForProfiling().runtime;
      // Each instruction below has seven bytes in the pinned script. Use the real command handlers and globals.
      window.auditRestartCommand = (offset, name) => {
        const code = new Uint8Array(9);
        code.set(source.subarray(offset, offset + 7));
        code[7] = 0x4e;
        const t = new ScmThread(
          code,
          0,
          0,
          new DataView(new ArrayBuffer(136)),
          { game: r.game, world: r.world },
          r.scriptSpace,
        );
        if (t.run(0) !== 'terminated') throw Error('Command did not finish: ' + name);
      };
    });
  }
  await capture('before');
  await page.evaluate((mode) => {
    const g = window.__game,
      m = g.missionForProfiling(),
      r = m.runtime,
      b = r.game;
    if (mode === 'free-history') {
      b.stats.set(134, 17);
      b.stats.set(135, 4);
      b.stats.set(133, 3);
      b.stats.set(136, 8);
    }
    if (mode === 'save') m.scriptRestart().overrideNextRestart([2510, -1680, 13.1], 90);
    if (mode.startsWith('free-')) {
      b.stats.set(176, 7);
      // Fix the restart to a loaded street near the house. The ordinary restart fee and cleanup still run.
      m.scriptRestart().overrideNextRestart([2510, -1680, 13.1], 90);
    }
    if (['sentinels', 'script', 'arrest', 'save'].includes(mode)) {
      b.stats.set(176, 7);
      b.playerInfo.drunkenness = 65;
      b.playerInfo.fadeDrunkenness = 34;
      b.help.set('HELP21', false, true, false, b.messages);
      b.shopping.loadShop('BARBERS');
      b.messages.addMessageJump('INTROB', 60000, 1, false, m.elapsed);
    }
    if (mode === 'free-opcodes') {
      window.auditRestartCommand(277448, 'SET_PLAYER_CONTROL off');
      window.auditRestartCommand(2210113, 'SET_CHAR_HEALTH 0');
      if (m.playerControl || g.sim.player.health !== 0) throw Error('Unexpected script setup');
    } else if (mode === 'free-locked' || mode === 'free-unlocked') {
      if (mode === 'free-locked') r.world.setPlayerControl(0, false);
      g.sim.killPlayer();
    } else if (mode === 'script') r.world.resetStuffUponResurrection();
    else if (mode === 'arrest' || mode === 'free-arrest' || mode === 'precinct') {
      g.setWantedLevel(2);
      g.sim.knockdown = 8;
      const p = g.sim.player.position;
      g.placeCop(p.x + 1, p.y + 0.1, p.z);
    } else if (mode.endsWith('hunger') || mode === 'drain') {
      // Stage exhaustion of food reserves and advance the hour between ticks. Leave damage to the hunger code.
      b.stats.set(21, 0);
      b.stats.set(23, 0);
      g.sim.player.health = 2;
    } else if (['timed', 'save', 'free-save', 'free-history', 'recovery', 'car-timed', 'repeat'].includes(mode))
      g.sim.killPlayer();
    else g.sim.player.health = 0;
  }, mode);
  const start = await capture('event');
  if (mode.endsWith('hunger') || mode === 'drain') {
    for (let i = 0; i < 65; i++) {
      await page.evaluate(() => {
        window.__game.sim.passTime(60);
      });
      await page.waitForTimeout(82);
      if ((await capture('hour')).health <= 0) break;
    }
  }
  let after = null;
  for (let i = 0; i < 115; i++) {
    await page.waitForTimeout(210);
    const s = await capture('tick');
    if (
      !after &&
      (mode === 'script' ||
        s.visits > start.visits ||
        s.arrests > start.arrests ||
        samples.some((v) => v.logic > 0)) &&
      s.health > 0 &&
      s.logic === 0
    ) {
      after = s;
      await page.screenshot({ path: dir + '/first.jpg' });
    }
    if (after && s.ms - after.ms > 6000 && !s.terrain) break;
    if (s.ms - start.ms > 22000) break;
  }
  if (!after) throw Error('No recovery observed in ' + mode);
  await capture('before walk');
  await page.keyboard.down('w');
  await page.waitForTimeout(1300);
  await page.keyboard.up('w');
  await capture('walk');
  if (mode === 'free-locked' || mode === 'free-opcodes') {
    if (mode === 'free-opcodes')
      await page.evaluate(() => window.auditRestartCommand(281601, 'SET_PLAYER_CONTROL on'));
    else await page.evaluate(() => window.__game.missionForProfiling().runtime.world.setPlayerControl(0, true));
    await page.keyboard.down('w');
    await page.waitForTimeout(1300);
    await page.keyboard.up('w');
    await capture('released');
  }
  if (mode === 'repeat') {
    for (let i = 2; i <= 8; i++) {
      await page.waitForFunction(
        () => {
          const g = window.__game,
            s = g.state();
          return g.missionForProfiling().playerControl && !s.terrainHold && s.fadeAlpha === 0 && s.player.grounded;
        },
        undefined,
        { timeout: 65000 },
      );
      await page.evaluate(() => window.__game.sim.killPlayer());
      await page.waitForFunction(
        (n) => {
          const g = window.__game;
          return g.missionForProfiling().runtime.game.stats.get(135) >= n && g.sim.player.health > 0;
        },
        i,
        { timeout: 60000 },
      );
      console.log('visit', JSON.stringify(await capture('visit ' + i)));
    }
  }
  if (mode === 'precinct') {
    for (let i = 0; i < 150; i++) {
      await page.waitForTimeout(420);
      const s = await capture('precinct');
      if (s.control && s.ms - after.ms > 34000) break;
    }
    await page.keyboard.down('w');
    await page.waitForTimeout(1200);
    await page.keyboard.up('w');
    await capture('walk after tutorial');
  }
  if (['save', 'free-save', 'free-arrest', 'free-history', 'recovery'].includes(mode)) {
    for (let i = 0; i < 85; i++) {
      await page.waitForTimeout(420);
      const s = await capture('hospital');
      if (s.control && s.ms - after.ms > 15000) break;
    }
  }
  if (['save', 'free-save', 'free-arrest', 'free-history'].includes(mode)) {
    await capture('street');
    await page.evaluate(() => {
      const g = window.__game;
      const y = g.groundAt(2495.33, 1690.75, 16);
      if (!Number.isFinite(y)) throw Error('No loaded Johnson house porch');
      g.placePlayer(2495.33, y, 1690.75);
    });
    if (mode === 'save') {
      // INTRO disables CARLS, so touching the porch can be a negative control.
      await page.waitForTimeout(5000);
      await capture('porch');
    } else {
      await page
        .waitForFunction(
          () => {
            const s = window.__game?.state();
            return (
              s?.lighting.area === 3 &&
              !s.entryExits.loading &&
              s.player.grounded &&
              !s.terrainHold &&
              s.fadeAlpha === 0
            );
          },
          undefined,
          { timeout: 30000 },
        )
        .catch(async (e) => {
          await capture('no-entry');
          throw e;
        });
      await capture('entered');

      await page.evaluate(async () => {
        const g = window.__game,
          r = g.missionForProfiling().runtime;
        const { readInitialSavePoints } = await import('/src/assets/scmSavePoints.ts');
        const [x, y, z] = readInitialSavePoints(
          new Uint8Array(await (await fetch('/play/world/files/scripts/main.scm')).arrayBuffer()),
        ).find((p) => p.slot === 0).pickup;
        const floor = g.groundAt(x, -y, z + 1);
        if (!Number.isFinite(floor)) throw Error('No loaded disc floor');
        r.world.setPedCoordinatesNoOffset(1, x, y, floor);
      });
      await capture('disc');
      const button = page.getByRole('button', { name: 'Save checkpoint' });
      await button.waitFor({ timeout: 12000 }).catch(async (e) => {
        await capture('no-menu');
        await page.screenshot({ path: dir + '/no-menu.jpg' });
        throw e;
      });
      await capture('menu');
      await button.click();
      await page.waitForFunction(() => !!JSON.parse(localStorage.getItem('web-gta.progress.v1')).savedLocation);
      await capture('confirmed');
      await page.reload();
      await page.getByRole('button', { name: 'Explore San Andreas', exact: true }).click();
      await page.waitForFunction(
        () => {
          const s = window.__game?.state();
          return s?.lighting.area === 3 && s.player.grounded && !s.terrainHold && s.fadeAlpha === 0;
        },
        undefined,
        { timeout: 60000 },
      );
      await capture('reload');
      await page.waitForTimeout(2000);
      await capture('settled');
    }
  }
  await page.screenshot({ path: dir + '/walk.jpg' });
  console.log(mode, JSON.stringify({ start, after, last: samples.at(-1) }));
} finally {
  writeFileSync(dir + '/trace.json', JSON.stringify({ mode, errors, samples }, null, 2) + '\n');
  await browser.close();
}
