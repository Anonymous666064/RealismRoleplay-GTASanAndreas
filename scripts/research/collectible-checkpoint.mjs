import { enterJohnsonHouse, saveAndReload } from './audit-safehouse.mjs';
// Probe one-time awards on fresh profiles at the Tagging Up Turf milestone. Set up once, then use the save disc.
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
const port = Number(process.argv[2] ?? 5331);
const mode = process.argv[3] ?? 'all';
const item = ['snapshot', 'horseshoe', 'oyster'].includes(mode);
if (!item && !['all', 'one-short', 'partial', 'zero', 'finish', 'paint', 'paint-full'].includes(mode))
  throw Error('Choose all, one-short, partial, zero, finish, paint, paint-full, snapshot, horseshoe or oyster');
const tour = process.argv[4] === 'tour';
const fresh = tour || process.argv[4] === 'fresh';
if (fresh && (!item || mode === 'snapshot')) throw Error('Fresh applies to oysters and horseshoes');
const dir =
  (process.argv.includes('--recheck') ? 'artifacts/gameplay-audit/rechecks/' : 'artifacts/gameplay-audit/') +
  (item ? 'pickup' : 'tag') +
  '-checkpoint-' +
  mode +
  (tour ? '-tour' : fresh ? '-fresh' : '');
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch(
  process.env.PW_CHROMIUM_EXECUTABLE
    ? { executablePath: process.env.PW_CHROMIUM_EXECUTABLE }
    : { channel: 'chrome' },
);
const errors = [],
  samples = [];
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('pageerror', (e) => errors.push(e.message));
  const play = async () => {
    await page.getByRole('button', { name: 'Explore San Andreas', exact: true }).click({ timeout: 90000 });
    await ready();
  };
  const ready = async () => {
    await page.waitForFunction(
      () => {
        const g = window.__game,
          s = g?.state(),
          r = g?.missionForProfiling()?.runtime;
        return (
          s?.player.grounded &&
          !s.terrainHold &&
          s.fadeAlpha === 0 &&
          s.tags?.total === 100 &&
          r?.active.some((a) => a.thread.name === 'SWEET')
        );
      },
      undefined,
      { timeout: 90000 },
    );
  };
  // Observe the live read-ahead and script rows. Restore the method synchronously before leaving the sample.
  const inspectItems = async () =>
    page.evaluate(async (mode) => {
      const { WorldPickups } = await import('/src/simulation/WorldPickups.ts');
      const old = WorldPickups.prototype.snapshot;
      let rows;
      WorldPickups.prototype.snapshot = function () {
        rows = this.states
          .filter((x) => x.pickup.category === mode)
          .map((x) => ({
            id: x.pickup.id,
            position: x.pickup.position,
            disabled: x.disabled,
            script: x.pickup.section === 'script',
          }));
        return old.call(this);
      };
      try {
        window.__game.state();
      } finally {
        WorldPickups.prototype.snapshot = old;
      }
      if (!rows) throw Error('Pickup table missing');
      return rows;
    }, mode);
  let target;
  const capture = async (label) => {
    const row = await page.evaluate((label) => {
      const g = window.__game,
        m = g.missionForProfiling(),
        r = m.runtime,
        b = r.game,
        s = g.state(),
        tag = g.tagsNear(0, 0, 6000),
        slot = JSON.parse(localStorage.getItem('web-gta.progress.v1'));
      const counts = {};
      for (const x of tag) counts[x.alpha] = (counts[x.alpha] ?? 0) + 1;
      return {
        label,
        ms: Math.round(m.elapsed),
        counts,
        tagged: r.world.findNumberTagsTagged(),
        progress: b.stats.get(0),
        passes: b.stats.get(147),
        respect: b.stats.get(224),
        flag: r.globals.getInt32(6076, true),
        scriptCount: r.globals.getInt32(3204, true),
        help: b.help.message,
        area: b.currentArea,
        control: m.playerControl,
        saved: slot.savedLocation?.intro,
        savedCount: slot.tags?.length,
        errors: s.subsystemFaults,
        gaveUp: m.gaveUp,
      };
    }, label);
    if (item) {
      const rows = await inspectItems();
      const native = rows
        .filter((x) => !x.script)
        .sort(
          (a, b) =>
            Math.hypot(a.position[0] - 2495, a.position[1] + 1680) -
            Math.hypot(b.position[0] - 2495, b.position[1] + 1680),
        );
      if (native.length !== 50) throw Error('Need 50 placements');
      target ??= native[0];
      const here = rows.filter((x) => x.position.every((v, i) => v === target.position[i]));
      const dupes = native.filter((t) =>
        rows.some((x) => x.script && x.position.every((v, i) => v === t.position[i]) && !x.disabled && !t.disabled),
      ).length;
      row.item = {
        ...(await page.evaluate((mode) => {
          const g = window.__game,
            m = g.missionForProfiling(),
            r = m.runtime,
            b = r.game,
            s = g.state(),
            slot = JSON.parse(localStorage.getItem('web-gta.progress.v1'));
          const [stat, off] = { snapshot: [231, 6072], horseshoe: [241, 6068], oyster: [243, 6064] }[mode];
          return {
            cash: g.sim.money,
            savedCash: slot.money,
            stored: slot.pickups?.length ?? 0,
            count: s.pickups.counts[mode],
            total: s.pickups.totals[mode],
            stat: b.stats.get(stat),
            statTotal: b.stats.get(stat + 1),
            luck: b.stats.get(233),
            award: r.globals.getInt32(off, true),
            position: g.sim.player.position,
            hold: !!s.terrainHold,
          };
        }, mode)),
        dupes,
        here,
      };
    }
    console.log(JSON.stringify(row));
    samples.push(row);
  };
  await page.goto('http://127.0.0.1:' + port + '/?direct-play');
  await page.evaluate(() =>
    localStorage.setItem(
      'web-gta.progress.v1',
      JSON.stringify({
        version: 1,
        money: 498,
        savedLocation: {
          x: 2495,
          y: -1680,
          z: 13.3,
          heading: 0,
          timeMinutes: 600,
          intro: { stage: 3, tutorial: 3, passes: 3, progress: 3, respect: 9 },
        },
      }),
    ),
  );
  await page.reload();
  await play();
  await capture('baseline');
  if (item) {
    const ids = fresh
      ? []
      : (await inspectItems())
          .filter((x) => !x.script && (mode === 'snapshot' || x.id !== target.id))
          .map((x) => x.id);
    await page.evaluate((ids) => {
      const slot = JSON.parse(localStorage.getItem('web-gta.progress.v1'));
      slot.pickups = ids;
      localStorage.setItem('web-gta.progress.v1', JSON.stringify(slot));
    }, ids);
  } else
    await page.evaluate((mode) => {
      const slot = JSON.parse(localStorage.getItem('web-gta.progress.v1')),
        tags = window.__game.tagsNear(0, 0, 6000);
      if (tags.length !== 100) throw Error('Expected 100 IPL tags');
      const last = tags.findIndex((t) => Math.hypot(t.x - 2422.9, t.y + 1682.3) < 1);
      if (last === -1) throw Error('Missing test tag');
      const pairs = tags.map(({ x, y, z }, i) => [
        [x, y, z].map((v) => v.toFixed(2)).join(','),
        mode === 'zero'
          ? 0
          : mode === 'partial'
            ? i % 2
              ? 228
              : 229
            : (mode === 'one-short' || mode === 'finish' || mode.startsWith('paint')) && i === last
              ? 224
              : 255,
      ]);
      if (new Set(pairs.map((t) => t[0])).size !== 100) throw Error('Nonunique placement keys');
      slot.tags = pairs.filter((t) => t[1] > 0);
      localStorage.setItem('web-gta.progress.v1', JSON.stringify(slot));
    }, mode);
  await page.reload();
  await play();
  const settle = async (name) => {
    await capture(name + ' ready');
    await page.waitForTimeout(4700);
    await capture(name + ' settled');
  };
  await settle('seed');
  const visit = async (label) => {
    await page.evaluate(([x, y, z]) => {
      window.__game.placePlayer(x, z - 1, -y);
    }, target.position);
    await page.waitForTimeout(2400);
    await capture(label);
    await page.evaluate(() => window.__game.placePlayer(2495, 13.3, 1680));
    await ready();
    await settle(label + ' home');
  };
  if (tour) {
    // Move only the player. Let the pickup slices run and check the actual script and world counters separately.
    const stops = (await inspectItems()).filter((x) => !x.script);
    for (const [index, stop] of stops.entries()) {
      target = stop;
      await page.waitForFunction(
        ({ position: [x, y, z] }) => {
          const g = window.__game,
            p = g.sim.player.position;
          if (Math.hypot(p.x - x, p.z + y, p.y + 1 - z) > 0.8) g.placePlayer(x, z - 1, -y);
          return !g.state().terrainHold;
        },
        { position: stop.position },
        { polling: 150, timeout: 30000 },
      );
      for (let tries = 0; tries < 36; tries++) {
        const rows = await inspectItems();
        if (!rows.some((x) => !x.disabled && x.position.every((v, i) => v === target.position[i]))) break;
        await page.evaluate(([x, y, z]) => window.__game.placePlayer(x, z - 1, -y), target.position);
        await page.waitForTimeout(240);
      }
      await capture('location ' + (index + 1));
      if (index === 24 || index === 49) {
        await page.evaluate(() => window.__game.placePlayer(2495, 13.3, 1680));
        await ready();
        await settle(index === 24 ? 'half' : 'end');
      }
    }
  } else if (item && mode !== 'snapshot') {
    await visit('visit');
    await page.reload();
    await play();
    await settle('auto reload');
    await visit('repeat');
  }
  if (mode.startsWith('paint')) {
    // Invoke the game's paint callback at a single loaded tag. Capture each increment before MAIN polls.
    const strokes = await page.evaluate((full) => {
      const g = window.__game,
        r = g.missionForProfiling().runtime;
      const last = () => g.tagsNear(2422.9, -1682.3, 1)[0];
      const { x, y, z, alpha } = last();
      if (alpha !== 224) throw Error('Expected one tag at 224');
      const read = (state) => ({
        alpha: last().alpha,
        state,
        count: r.world.findNumberTagsTagged(),
        percent: r.world.percentageTaggedInArea(x - 0.1, y - 0.1, x + 0.1, y + 0.1),
      });
      const rows = [read('initial')];
      for (let n = 0; n < (full ? 4 : 1); n++) rows.push(read(g.weapons().onSprayPaint([x, y, z], 0.1).state));
      return rows;
    }, mode === 'paint-full');
    console.log(JSON.stringify({ strokes }));
    await settle('paint');
    samples.find((t) => t.label === 'paint ready').strokes = strokes;
  }
  if (mode === 'finish') {
    // Stage the last tag with the area command used by SWEET1. MAIN performs the reward logic.
    await page.evaluate(() => {
      const g = window.__game,
        r = g.missionForProfiling().runtime,
        t = g.tagsNear(2422.9, -1682.3, 1)[0];
      if (t.alpha !== 224) throw Error('Unexpected initial alpha');
      r.world.setTagStatusInArea(t.x - 0.1, t.y - 0.1, t.x + 0.1, t.y + 0.1, 1);
      if (r.world.findNumberTagsTagged() !== 100) throw Error('Last tag not loaded');
    });
    await settle('last tag');
  }
  const inside = await enterJohnsonHouse(page);
  for (let i = 1; i <= 2; i++) {
    await saveAndReload(page, play, inside, capture, i);
    await settle('load ' + i);
  }
} finally {
  writeFileSync(dir + '/trace.json', JSON.stringify({ mode, fresh, tour, errors, samples }, null, 2) + '\n');
  await browser.close();
}
