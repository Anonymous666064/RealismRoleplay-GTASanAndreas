// Real shop menus, a vending machine and isolated purchases in a fresh browser.
import { startNewGame } from './start-game.mjs';
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { endStoryMission } from '../../tests/browser/freeRoam.ts';
const port = Number(process.argv[2] ?? 5331),
  mode = process.argv[3] ?? 'chicken';
const options = {
  chicken: 'FDCHICK',
  pizza: 'FDPIZA',
  salad: 'FDCHICK',
  large: 'FDCHICK',
  late: 'FDCHICK',
  filling: 'FDCHICK',
  overeat: 'FDCHICK',
  clockMeal: 'FDCHICK',
  fullPortion: 'FDCHICK',
  clockControl: null,
  drinkLong: 'X7_11S',
  drinkMax: 'X7_11S',
  drinkNear: 'X7_11S',
  drinkLeave: 'X7_11S',
  cursor: 'FDCHICK',
  menuHealth: 'FDCHICK',
  threshold: null,
  balanced: null,
  fractional: null,
  repeat: 'FDCHICK',
  vending: 'X7_11S',
  drinkFull: 'X7_11S',
  drinkPoor: 'X7_11S',
  direct: null,
  regular: null,
  healthy: null,
};
if (!Object.hasOwn(options, mode)) throw Error('Unknown food mode');
const dir = 'artifacts/gameplay-audit/food-' + mode;
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch(
  process.env.PW_CHROMIUM_EXECUTABLE
    ? { executablePath: process.env.PW_CHROMIUM_EXECUTABLE }
    : { channel: 'chrome' },
);
const errors = [],
  rows = [];
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('http://127.0.0.1:' + port + '/');
  await startNewGame(page);
  await page.waitForFunction(() => window.__game?.state().entryExits?.count === 376, undefined, { timeout: 90000 });
  await endStoryMission(page);
  await page.waitForFunction(() => window.__game.sim.player.grounded, undefined, { timeout: 60000 });
  await page.evaluate(async () => {
    const g = window.__game,
      b = g.missionForProfiling().runtime.game;
    g.sim.money = 5000;
    window.foodHours = b.stats.player.hunger;
    const buy = b.shopping.buy;
    window.sales = [];
    window.foodSpeech = [];
    const world = g.missionForProfiling().runtime.world, say = world.pedSayContext;
    world.pedSayContext = function(handle, phrase) {
      const result = say.call(this, handle, phrase);
      window.foodSpeech.push({ms:g.gameTimeMs(),handle,phrase,result});
      return result;
    };
    b.shopping.buy = function (s, key) {
      const price = this.price(key);
      buy.call(this, s, key);
      window.sales.push({ ms: g.gameTimeMs(), key, price });
    };
    window.foodState = (label) => {
      const m = g.missionForProfiling(),
        p = g.sim.player,
        stats = b.stats;
      return {
        label,
        ms: g.gameTimeMs(),
        area: b.currentArea,
        cash: g.sim.money,
        health: p.health,
        limit: b.playerInfo.maxHealth,
        fat: stats.get(21),
        healthStat: stats.get(24),
        credit: stats.foodHealthCredit,
        meals: stats.get(200),
        food: stats.get(20),
        total: stats.get(62),
        hours: window.foodHours?.hoursDidntEat,
        count: m.runtime.globals.getInt32(2696, true),
        speech: window.foodSpeech.slice(),
        cries: g.state().audio.native?.painCries,
        offsets: m.runtime.active
          .filter((a) => ['VENDING', 'JFUD'].includes(a.thread.name))
          .map((a) => [a.thread.name, a.thread.ip - a.thread.base]),
        control: m.playerControl,
        mini: b.miniGameInProgress,
        menu: b.menus.menus.flatMap((v, i) =>
          b.menus.inUse[i]
            ? [
                {
                  title: v.title,
                  row: v.selectedRow,
                  accepted: v.acceptedRow,
                  titles: v.rowTitles[0].slice(0, v.numRows),
                  can: v.selectable.slice(0, v.numRows),
                  interactive: v.interactive,
                },
              ]
            : [],
        ),
        sales: window.sales.length,
        gaveUp: m.gaveUp.slice(),
        faults: g.state().subsystemFaults,
      };
    };
  });
  const capture = async (label) => {
    const row = await page.evaluate((label) => window.foodState(label), label);
    rows.push(row);
    return row;
  };
  const tap = (key) => page.keyboard.press(key, { delay: 160 });
  const door = options[mode],
    drink = door === 'X7_11S';
  await page.waitForFunction(() => !!window.foodHours, undefined, { timeout: 10000 });
  await capture('outside');
  if (['clockControl', 'clockMeal', 'fullPortion', 'menuHealth', 'cursor', 'overeat'].includes(mode)) {
    await page.evaluate((mode) => {
      window.__game.sim.player.health = mode === 'overeat' ? 25 : 50;
    }, mode);
    for (let i = 0; i < 50; i++) {
      if (await page.evaluate(() => window.foodHours.hoursDidntEat >= 47)) break;
      await page.evaluate(() => window.__game.sim.passTime(60));
      await page.waitForTimeout(90);
    }
    await capture('clock loaded');
  }
  if (door) {
    await page.evaluate((name) => {
      const g = window.__game,
        e = g.entryExits().pool.find((p) => p.name === name && p.area === 0);
      g.missionForProfiling().runtime.world.setPedCoordinates(1, (e.rect[0] + e.rect[2]) / 2, (e.rect[1] + e.rect[3]) / 2, e.entranceZ - 1);
    }, door);
    await page.waitForFunction(
      () => {
        const s = window.__game.state();
        return s.lighting.area !== 0 && !s.entryExits.loading && s.player.grounded;
      },
      undefined,
      { timeout: 90000 },
    );
    await page.waitForFunction(
      (drink) => {
        const m = window.__game.missionForProfiling();
        return drink
          ? m.brainObjectsSnapshot().some((b) => b.model === 'CJ_SPRUNK1')
          : m.runtime.active.some((a) => a.thread.name === 'JFUD');
      },
      drink,
      { timeout: 30000 },
    );
    await page.evaluate((mode) => {
      const g = window.__game,
        p = g.sim.player.position;
      let x = 368.79,
        y = -6.86;
      if (mode === 'pizza') {
        x = 374;
        y = -119.64;
      } else if (mode.startsWith('drink') || mode === 'vending') {
        const b = g
            .missionForProfiling()
            .brainObjectsSnapshot()
            .find((b) => b.model === 'CJ_SPRUNK1'),
          h = (b.heading * Math.PI) / 180;
        x = b.position.x + Math.sin(h);
        y = b.position.y - Math.cos(h);
      }
      g.placePlayer(x, g.groundAt(x, -y, p.y + 1.5) ?? p.y, -y);
    }, mode);
    await page.waitForFunction(
      (drink) => {
        const r = window.__game.missionForProfiling().runtime;
        return drink ? r.active.some((a) => a.thread.name === 'VENDING') : r.game.menus.inUse.some(Boolean);
      },
      drink,
      { timeout: 35000 },
    );
    await page.waitForTimeout(2100);
  }
  await page.evaluate((mode) => {
    const g = window.__game;
    if (['clockControl', 'clockMeal', 'fullPortion', 'menuHealth', 'cursor', 'overeat'].includes(mode)) return;
    g.sim.player.health =
      mode === 'drinkNear'
        ? 95
        : ['drinkFull', 'drinkMax'].includes(mode)
          ? 100
          : mode === 'direct'
            ? 100
            : mode === 'repeat'
              ? 25
              : 50;
    if (mode === 'drinkPoor') g.sim.money = 0;
    window.foodHours.hoursDidntEat = 47;
  }, mode);
  const start = await capture('staged');
  if (mode === 'clockControl') {
    await page.waitForTimeout(500);
  } else if (!door) {
    const batch = await page.evaluate((mode) => {
      const g = window.__game,
        b = g.missionForProfiling().runtime.game,
        shop = b.shopping;
      shop.loadShop('FDpiza');
      const results = [];
      for (let i = 1; i <= (mode === 'direct' ? 51 : 26); i++) {
        const idx = mode === 'direct' ? 0 : mode === 'healthy' ? 3 : 1;
        if (mode === 'threshold' || mode === 'balanced') g.sim.player.health = 50;
        if (mode === 'fractional') g.sim.player.health = 60.75;
        shop.buy(b, shop.itemInShop(mode === 'balanced' ? 3 : idx));
        if ([1, 2, 3, 24, 25, 26, 49, 50, 51].includes(i)) results.push(window.foodState('buy ' + i));
      }
      return results;
    }, mode);
    rows.push(...batch);
    await page.waitForTimeout(1250);
  } else {
    const right = ['fullPortion', 'menuHealth', 'cursor'].includes(mode);
    const next = mode === 'cursor' ? 'ArrowRight' : right ? 'KeyD' : mode === 'filling' ? 'KeyS' : 'ArrowDown';
    const count = ['large', 'fullPortion', 'cursor', 'filling'].includes(mode)
      ? 2
      : ['menuHealth', 'salad'].includes(mode)
        ? 3
        : 0;
    for (let i = 0; i < count; i++) {
      await tap(next);
      await page.waitForTimeout(right ? 2000 : 600);
      await capture(next + ' ' + i);
    }
    const multi = ['repeat', 'overeat'].includes(mode);
    for (let n = 0; n < (multi ? 60 : 5); n++) {
      await tap(drink ? 'KeyF' : 'ShiftLeft');
      await page.waitForTimeout(1450);
      const s = await capture('press ' + (n + 1));
      if (multi ? s.sales >= 12 || !s.menu.length : s.cash !== start.cash) break;
    }
    if (mode === 'drinkLeave') {
      await page.keyboard.down('KeyW');
      await page.waitForTimeout(1500);
      await page.keyboard.up('KeyW');
    }
    await page.waitForTimeout(3000);
    await capture('after');
    if (!drink && !multi) {
      await tap('KeyF');
      await page.waitForTimeout(3800);
    }
  }
  if (['drinkLong', 'drinkNear', 'drinkMax', 'drinkLeave', 'overeat'].includes(mode)) {
    for (let i = 1; i <= 14; i++) {
      await page.waitForTimeout(1000);
      await capture('delay ' + i);
    }
  }
  if (['late', 'filling', 'clockMeal', 'clockControl', 'fullPortion', 'cursor', 'menuHealth'].includes(mode)) {
    for (let i = 1; i <= 5; i++) {
      await page.evaluate(() => window.__game.sim.passTime(60));
      await page.waitForTimeout(250);
      await capture('hour ' + i);
    }
  }
  const last = await capture('end');
  console.log(JSON.stringify({ mode, last }));
} finally {
  const sales = await browser
    .contexts()[0]
    ?.pages()[0]
    ?.evaluate(() => window.sales)
    .catch(() => []);
  writeFileSync(dir + '/trace.json', JSON.stringify({ mode, errors, rows, sales }, null, 2) + '\n');
  await browser.close();
}
