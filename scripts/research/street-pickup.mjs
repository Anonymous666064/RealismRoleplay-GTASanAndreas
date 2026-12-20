import { enterJohnsonHouse, saveAndReload, leaveJohnsonHouse } from './audit-safehouse.mjs';
// Verify that one street pickup disappears for its full cooldown in the actual story world.
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
const port = Number(process.argv[2] ?? 5331);
const disc = process.argv[3] === 'disc';
const info = disc || process.argv[3] === 'info';
const dir = (process.argv.includes('--recheck') ? 'artifacts/gameplay-audit/rechecks/' : 'artifacts/gameplay-audit/') + 'street-pickup' + (disc ? '-disc' : info ? '-tutorial' : '');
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
  await page.waitForTimeout(3800);
  const capture = async (label) => {
    const data = await page.evaluate(
      async ({ label, info }) => {
        const { WorldPickups } = await import('/src/simulation/WorldPickups.ts');
        const g = window.__game,
          p = g.sim.player,
          old = WorldPickups.prototype.snapshot;
        let rows, now, s;
        WorldPickups.prototype.snapshot = function () {
          now = this.seconds;
          rows = this.states
            .filter((x) =>
              ['info', 'armour', 'save', 'propertyForSale', 'propertyLocked', 'revenue'].includes(
                x.pickup.category,
              ),
            )
            .map((x) => ({
              id: x.pickup.id,
              category: x.pickup.category,
              position: x.pickup.position,
              type: x.pickup.type,
              source: x.pickup.section,
              until: x.regenerateAt,
              disabled: x.disabled,
              drawn: !!x.object?.visible,
            }));
          return old.call(this);
        };
        try {
          s = g.state();
        } finally {
          WorldPickups.prototype.snapshot = old;
        }
        const active = rows.filter((x) => !x.disabled);
        const same = (a, b) => a.category === b.category && a.position.every((v, i) => v === b.position[i]);
        const pairs = active.filter(
          (a) => a.source !== 'script' && active.some((b) => b.source === 'script' && same(a, b)),
        );
        const summary = Object.fromEntries(
          [...new Set(active.map((x) => x.category))].map((c) => [
            c,
            [active.filter((x) => x.category === c).length, pairs.filter((x) => x.category === c).length],
          ]),
        );
        const target = rows
          .filter(
            (x) =>
              (info ? x.category === 'info' && Math.abs(x.position[0] - 1550.68) < 1 : x.category === 'armour') &&
              x.source !== 'script',
          )
          .sort(
            (a, b) =>
              Math.hypot(a.position[0] - 2495, a.position[1] + 1680) -
              Math.hypot(b.position[0] - 2495, b.position[1] + 1680),
          )[0];
        const m = g.missionForProfiling(),
          r = m.runtime;
        return {
          ...(info
            ? {
                control: m.playerControl,
                help: r.game.help.message,
                arrests: r.game.stats.get(133),
                done: r.globals.getInt32(504, true),
                area: r.game.currentArea,
                savedArea: JSON.parse(localStorage.getItem('web-gta.progress.v1')).savedLocation.area,
                saved: JSON.parse(localStorage.getItem('web-gta.progress.v1')).pickups,
              }
            : {}),
          label,
          now,
          armour: p.armour,
          point: p.position,
          summary,
          here: rows.filter((x) => same(x, target)),
          faults: s.subsystemFaults,
          gameMs: g.gameTimeMs(),
        };
      },
      { label, info },
    );
    samples.push(data);
    console.log(JSON.stringify(data));
    return data;
  };
  const base = await capture('start');
  const visit = async (label) => {
    await page.evaluate(([x, y, z]) => window.__game.placePlayer(x, z - 1, -y), base.here[0].position);
    await page.waitForTimeout(2400);
    await capture(label);
  };
  await visit('first');
  if (info) {
    const finish = async (label) => {
      for (let i = 0; i < 135; i++) {
        await page.waitForTimeout(600);
        const t = await capture(label);
        if (t.control && t.done === 1) break;
      }
    };
    await finish('first wait');
    await page.evaluate(() => window.__game.placePlayer(2495, 13.3, 1680));
    await ready();
    await page.waitForTimeout(2300);
    await capture('away');
    if (disc) {
      const inside = await enterJohnsonHouse(page);
      await saveAndReload(page, play, inside, capture, 1);
      await capture('loaded inside');
      await leaveJohnsonHouse(page);
    } else {
      await visit('same session');
      await page.reload();
      await play();
    }
    await page.waitForTimeout(3900);
    await capture('reload');
    await visit('revisit');
    await finish('second wait');
  } else
    for (const name of ['second', 'third']) {
      // Simulate armour loss while away without advancing the clock or modifying any pickup.
      await page.evaluate(() => {
        const g = window.__game;
        g.placePlayer(2495, 13.3, 1680);
        g.sim.player.armour = 0;
      });
      await ready();
      await capture('before ' + name);
      await visit(name);
    }
} finally {
  writeFileSync(dir + '/trace.json', JSON.stringify({ errors, samples }, null, 2) + '\n');
  await browser.close();
}
