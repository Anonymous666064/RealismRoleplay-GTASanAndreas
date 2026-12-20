// Compare the shop ledger, script wardrobe and graphics resources on a real barber visit.
import { startNewGame } from './start-game.mjs';
import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { endStoryMission } from '../../tests/browser/freeRoam.ts';
const port = Number(process.argv[2] ?? 5331),
  mode = process.argv[3] ?? 'cancel';
if (!['cancel', 'buy', 'other', 'afro', 'poor', 'leave'].includes(mode)) throw Error('Unknown barber mode');
// --compact exercises the shop through Chromium touch hit testing at maximum button size.
const compact = process.argv.includes('--compact');
const dir = 'artifacts/gameplay-audit/barber-' + (compact ? 'compact-' : '') + mode;
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch(
  process.env.PW_CHROMIUM_EXECUTABLE
    ? { executablePath: process.env.PW_CHROMIUM_EXECUTABLE }
    : { channel: 'chrome' },
);
const errors = [],
  rows = [];
try {
  const page = await browser.newPage(compact
    ? { viewport: { width: 667, height: 375 }, hasTouch: true, isMobile: true }
    : { viewport: { width: 1280, height: 800 } });
  if (compact) await page.addInitScript(() => localStorage.setItem('grove-touch-v1', JSON.stringify({ buttonScale: 1.3 })));
  page.on('pageerror', (e) => errors.push(e.message));
  const capture = async (label) => {
    const row = await page.evaluate(async (label) => {
      const g = window.__game,
        m = g.missionForProfiling(),
        r = m.runtime,
        b = r.game,
        c = b.clothes,
        view = g.render().nativeCharacter;
      const geometry = [],
        maps = [],
        textures = [],
        materials = [],
        seen = new Set();
      view.owner.root.traverse((o) => {
        if (!o.isMesh) return;
        const geo = o.geometry;
        geometry.push(geo.attributes.position.array);
        if (geo.attributes.uv) geometry.push(geo.attributes.uv.array);
        if (geo.index) geometry.push(geo.index.array);
        for (const mat of Array.isArray(o.material) ? o.material : [o.material]) {
          materials.push([mat.id, mat.map?.id]);
          const map = mat.map;
          if (!map || seen.has(map)) continue;
          seen.add(map);
          const image = map.image;
          textures.push([map.name, image?.width, image?.height]);
          if (image?.data) maps.push(image.data);
          else if (image?.width) {
            const canvas = document.createElement('canvas');
            canvas.width = image.width;
            canvas.height = image.height;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(image, 0, 0);
            maps.push(ctx.getImageData(0, 0, image.width, image.height).data);
          }
        }
      });
      const digest = async (pieces) => {
        const data = await new Blob(pieces).arrayBuffer();
        return {
          bytes: data.byteLength,
          sha256: Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)), (v) =>
            v.toString(16).padStart(2, '0'),
          ).join(''),
        };
      };
      const k = (i) => r.globals.getInt32(i, true);
      return {
        label,
        ms: g.gameTimeMs(),
        area: b.currentArea,
        cash: g.sim.money,
        hair: c.textureKeys[1],
        head: c.modelKeys[1],
        stored: c.haveBeenStored ? c.storedState?.textureKeys[1] : null,
        spent: b.stats.get(31),
        respect: b.stats.get(66),
        purchases: b.shopping.hasBought.filter(Boolean).length,
        models: m.playerModelsBuilt,
        body: g.playerBody(),
        stats: [b.stats.get(21), b.stats.get(23)],
        swaps: g.state().nativeCharacter.bodySwaps,
        stage: k(38976),
        action: k(39188),
        offer: k(38932) >>> 0,
        price: k(38928),
        control: m.playerControl,
        mini: b.miniGameInProgress,
        shop: b.shopping.shopLoaded,
        menu: b.menus.menus.flatMap((v, i) =>
          b.menus.inUse[i]
            ? [{ title: v.title, row: v.selectedRow, names: v.rowTitles[0].slice(0, v.numRows) }]
            : [],
        ),
        faults: g.state().subsystemFaults,
        gaveUp: m.gaveUp.slice(),
        materials,
        textures,
        geometry: await digest(geometry),
        maps: await digest(maps),
      };
    }, label);
    if (compact) {
      row.pad = await page.evaluate(() => {
        const g = window.__game, game = g.missionForProfiling().runtime.game;
        return { reads: [15, 16].map(n => game.pads.reads(0, n)), current: game.menus.currentMenuInUse,
          menus: game.menus.menus.map(m => m?.interactive), help: document.querySelector('.help-box')?.innerText };
      });
      console.log('pad', label, JSON.stringify(row.pad));
      row.buttons = await page.locator('.touch-controls button:visible').evaluateAll(buttons => buttons.map(b => b.getAttribute('aria-label') ?? b.textContent));
      await page.screenshot({ path: dir + '/' + label.replaceAll(' ', '-') + '.jpg' });
    }
    rows.push(row);
    console.log(
      label,
      row.area,
      row.stage,
      row.action,
      row.menu.map((v) => [v.title, v.row]),
      row.hair,
      row.cash,
      row.control,
      row.models,
      row.swaps,
      row.maps.bytes,
    );
    return row;
  };
  await page.goto('http://127.0.0.1:' + port + '/');
  await startNewGame(page, compact);
  await page.waitForFunction(() => window.__game?.state().entryExits?.count === 376, undefined, {
    timeout: 90000,
  });
  await endStoryMission(page);
  await page.waitForFunction(
    () => window.__game.sim.player.grounded && window.__game.playerBody().ratios,
    undefined,
    { timeout: 60000 },
  );
  const door = await page.evaluate((mode) => {
    const g = window.__game;
    g.sim.money = mode === 'poor' ? 0 : 350;
    const e = g.entryExits().pool.find((p) => p.name === 'BARBERS' && p.area === 0);
    return [(e.rect[0] + e.rect[2]) / 2, e.entranceZ - 1, -(e.rect[1] + e.rect[3]) / 2];
  }, mode);
  await capture('outside');
  await page.evaluate((p) => window.__game.placePlayer(...p), door);
  await page.waitForFunction(
    () => {
      const s = window.__game.state();
      return s.lighting.area !== 0 && !s.entryExits.loading && s.player.grounded;
    },
    undefined,
    { timeout: 90000 },
  );
  await page.waitForFunction(
    () => {
      const m = window.__game.missionForProfiling();
      return (
        m.runtime.game.shopping.shopLoaded.toLowerCase().startsWith('barber') &&
        m.runtime.globals.getFloat32(2720, true) > 900
      );
    },
    undefined,
    { timeout: 30000 },
  );
  await capture('entered');
  await page.evaluate(() => {
    const g = window.__game,
      r = g.missionForProfiling().runtime;
    const [x, y, z] = [2712, 2716, 2720].map((i) => r.globals.getFloat32(i, true));
    g.placePlayer(x, g.groundAt(x, -y, z + 1.5) ?? z, -y);
  });
  await page.waitForFunction(
    () => window.__game.missionForProfiling().runtime.game.menus.inUse.some(Boolean),
    undefined,
    { timeout: 25000 },
  );
  await page.waitForTimeout(1200);
  const tap = async (key) => {
    if (!compact) return page.keyboard.press(key, { delay: 165 });
    const label = { ShiftLeft: 'Select', KeyF: 'Back', KeyS: 'Down' }[key];
    const b = page.getByRole('button', { name: label, exact: true });
    await b.waitFor({state:'visible',timeout:5000});
    const rect = await b.boundingBox();
    const x = key === 'KeyF' ? 6 : key === 'ShiftLeft' ? rect.width - 6 : rect.width / 2;
    await page.touchscreen.tap(rect.x + x, rect.y + rect.height / 2);
  };
  await capture('list');
  if (mode === 'other' || mode === 'afro') {
    for (let i = 0; i < (mode === 'afro' ? 3 : 1); i++) {
      await tap('KeyS');
      await page.waitForTimeout(500);
    }
    await capture('moved');
  }
  if (mode !== 'leave') {
    await tap('ShiftLeft');
    await page.waitForFunction(
      () => window.__game.missionForProfiling().runtime.globals.getInt32(38976, true) === 7,
      undefined,
      { timeout: 14000 },
    );
    await page.waitForTimeout(600);
    await capture('preview');
    await tap(mode === 'cancel' ? 'KeyF' : 'ShiftLeft');
    await page.waitForTimeout(2900);
    await capture('decision');
  }
  for (let i = 0; i < 4 && !rows.at(-1).control; i++) {
    if (compact) {
      // A purchase or cancellation plays an exit animation with no menu.
      await page.waitForFunction(() => window.__game.missionForProfiling().playerControl ||
        document.querySelector('.touch-button.store-cancel')?.offsetWidth, undefined, {timeout: 25000});
      if (await page.evaluate(() => window.__game.missionForProfiling().playerControl)) break;
    }
    await tap('KeyF');
    await page.waitForTimeout(2500);
    await capture('back ' + (i + 1));
  }
  await page.waitForTimeout(2400);
  const settled = await capture('settled');
  if (compact) {
    const original = rows[0], preview = rows.find(r => r.label === 'preview');
    const bought = mode === 'buy' || mode === 'other' || mode === 'afro';
    assert.equal(settled.control, true);
    if (preview) {
      assert.match(preview.pad.help, /SELECT.*buy/i);
      assert.ok(preview.buttons.includes('Select') && preview.buttons.includes('Back'));
      assert.ok(!preview.buttons.includes('Sprint') && !preview.buttons.includes('Enter'));
      assert.notEqual(preview.hair, original.hair);
      assert.notEqual(preview.maps.sha256, original.maps.sha256);
      if (mode === 'afro') {
        assert.equal(preview.price, 150);
        assert.notEqual(preview.geometry.sha256, original.geometry.sha256);
      }
    }
    assert.equal(settled.hair, bought ? preview.hair : original.hair);
    assert.equal(settled.head, bought ? preview.head : original.head);
    assert.deepEqual(settled.maps, bought ? preview.maps : original.maps);
    assert.deepEqual(settled.geometry, bought ? preview.geometry : original.geometry);
    assert.equal(settled.cash, original.cash - (bought ? preview.price : 0));
    assert.equal(settled.purchases, original.purchases + Number(bought));
    assert.deepEqual(errors, []);
  }
  const swaps = rows.at(-1).swaps;
  await page.evaluate(() => {
    const g = window.__game;
    g.missionForProfiling().runtime.game.stats.set(21, 1000);
    g.rebuildPlayerIfNeeded();
  });
  try {
    await page.waitForFunction((n) => window.__game.state().nativeCharacter.bodySwaps > n, swaps, {
      timeout: 15000,
    });
    await capture('body control');
  } catch (error) {
    if (error.name !== 'TimeoutError') throw error;
    await capture('body control timed out');
    process.exitCode = 1;
  }
} finally {
  writeFileSync(dir + '/trace.json', JSON.stringify({ mode, errors, rows }, null, 2) + '\n');
  await browser.close();
}
