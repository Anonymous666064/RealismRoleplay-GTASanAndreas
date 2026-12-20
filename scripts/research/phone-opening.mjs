// Exercise the real tutorial after repeated rotations. Save boxes in CSS pixels.
import { startNewGame } from './start-game.mjs';
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
const port = Number(process.argv[2] ?? 5331),
  name = process.argv[3] ?? 'baseline';
const dir = 'artifacts/gameplay-audit/phone-opening-' + name;
mkdirSync(dir, { recursive: true });
const dimensions = [
  [390, 844],
  [320, 568],
  [430, 932],
  [768, 1024],
  [568, 320],
  [667, 375],
  [844, 390],
  [932, 430],
  [1024, 768],
];
const browser = await chromium.launch(
  process.env.PW_CHROMIUM_EXECUTABLE
    ? { executablePath: process.env.PW_CHROMIUM_EXECUTABLE }
    : { channel: 'chrome' },
);
const errors = [],
  rows = [];
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 1,
  });
  page.on('pageerror', (e) => errors.push(e.message));
  const shot = async (stage, sizes = dimensions) => {
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(230);
      if (stage !== 'start' && (await button('Play anyway').isVisible())) {
        await button('Play anyway').tap();
        await page.waitForTimeout(380);
      }
      if (stage !== 'start' && (await button('Resume game').isVisible())) {
        await button('Resume game').tap();
        await page.waitForTimeout(380);
      }
      const row = await page.evaluate((stage) => {
        const g = window.__game,
          r = g?.missionForProfiling?.()?.runtime;
        const boxes = [];
        const root = document.querySelector('.touch-controls');
        for (const e of document.querySelectorAll(
          '.touch-button,.touch-steering-choice,.touch-steering-choice button,.help-box,.stat-update,.native-navigation,.status,.cash,.game-time,.weapon-slot,.hud-status,.player-status,.hud-money,.location-name,.game-subtitle,.mission-message,.big-message,.subtitles,.touch-top,.touch-context,.hud-help,.zone-name,.vehicle-name,.game-ui canvas',
        )) {
          const b = e.getBoundingClientRect(),
            cs = getComputedStyle(e);
          if (
            !b.width ||
            !b.height ||
            cs.display === 'none' ||
            cs.visibility === 'hidden' ||
            Number(cs.opacity) === 0
          )
            continue;
          const { x, y, width: w, height: h } = b;
          const target = document.elementFromPoint(b.x + w / 2, b.y + h / 2);
          boxes.push({
            key: e.getAttribute('aria-label') || e.className,
            text: e.textContent?.slice(0, 94),
            x,
            y,
            w,
            h,
            out: x < -0.5 || y < -0.5 || x + w > innerWidth + 0.5 || y + h > innerHeight + 0.5,
            overX: e.scrollWidth - e.clientWidth,
            overY: e.scrollHeight - e.clientHeight,
            center: e.contains(target),
            hit: target?.getAttribute('aria-label') || target?.className?.toString().slice(0, 48),
          });
        }
        return {
          stage,
          size: [innerWidth, innerHeight],
          mode: root?.dataset.mode,
          layout: root?.dataset.layout,
          touch: document.documentElement.classList.contains('touch'),
          boxes,
          clock: g?.gameTimeMs?.(),
          help: r?.game.help.message,
          control: g?.missionForProfiling?.()?.playerControl,
          scene: r?.game.cutscene.name,
          vehicle: r?.world.pedVehicle(1),
        };
      }, stage);
      rows.push(row);
      await page.screenshot({ path: dir + '/' + stage + '-' + width + '.jpg', quality: 78 });
      console.log(
        stage,
        width,
        row.mode,
        row.help,
        'out',
        row.boxes
          .filter((v) => v.out)
          .map((v) => v.key)
          .join(','),
      );
    }
  };
  await page.goto('http://127.0.0.1:' + port + '/');
  const button = (name) => page.getByRole('button', { name, exact: true });
  await button('Start Game').waitFor({ timeout: 90000 });
  await shot('start', [
    [390, 844],
    [667, 375],
    [844, 390],
  ]);
  await startNewGame(page, true);
  await page.waitForFunction(
    () => {
      const c = window.__game?.missionForProfiling()?.runtime.game.cutscene;
      return c?.running && c.name === 'PROLOG1' && c.time > 0;
    },
    undefined,
    { timeout: 90000 },
  );
  await shot('scene', [
    [390, 844],
    [568, 320],
    [844, 390],
  ]);
  await button('Skip').tap({ timeout: 10000 });
  await page.waitForFunction(
    () => {
      const g = window.__game,
        m = g.missionForProfiling();
      return m.playerControl && m.runtime.game.displayAreaName && g.sim.money === 350 && g.sim.player.grounded;
    },
    undefined,
    { timeout: 60000 },
  );
  await button('Enter').waitFor({ timeout: 15000 });
  await shot('foot');
  await button('Enter').tap({ timeout: 6000 });
  await page.waitForFunction(() => !!window.__game.fleet()?.occupiedBike, undefined, { timeout: 12000 });
  await shot('bike');
  const choice = page.locator('.touch-steering-choice [data-steering=stick]');
  if (await choice.isVisible()) await choice.tap();
  await shot('steer');
} finally {
  writeFileSync(dir + '/trace.json', JSON.stringify({ errors, rows }, null, 2) + '\n');
  await browser.close();
}
