// Render both real HUD channels in isolation. Count pixels painted by both over the same background.
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';

const check = process.argv.includes('--recheck');
const label = process.argv.includes('--busted') ? 'busted' : 'wasted';
const dir = (check ? 'artifacts/gameplay-audit/rechecks/hud' : 'artifacts/gameplay-audit/hud') +
  (label === 'busted' ? '-busted' : '');
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch(
  process.env.PW_CHROMIUM_EXECUTABLE
    ? { executablePath: process.env.PW_CHROMIUM_EXECUTABLE }
    : { channel: 'chrome' },
);
const rows = [];
try {
  const page = await browser.newPage();
  // Preserve the checkout's menu DOM and load the HUD module without starting the world.
  await page.route('**/src/main.ts*', (route) =>
    route.fulfill({ contentType: 'application/javascript', body: '' }),
  );
  await page.goto('http://127.0.0.1:' + Number(process.argv[2] ?? 5331) + '/');
  await page.evaluate(async () => {
    await import('/src/style.css');
    const { Hud } = await import('/src/ui/Hud.ts');
    window.auditHud = new Hud(
      document.querySelector('#app'),
      document.createElement('canvas'),
      document.querySelector('#game-menu'),
    );
    window.auditHud.setMenu(false);
    await document.fonts.load('700 40px Unifraktur');
    if (!document.fonts.check('700 40px Unifraktur')) throw Error('HUD font unavailable');
  });
  await page.addStyleTag({ content: '.white-middle-message {transition:none!important}' });
  for (const [width, height] of [
    [1440, 900],
    [1280, 800],
    [844, 390],
    [390, 844],
    [1920, 1080],
    [568, 320],
    [320, 568],
  ]) {
    await page.setViewportSize({ width, height });
    // Wait for the ResizeObserver that backs elementSize before opening the messages.
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
    );
    const rects = await page.evaluate((label) => {
      const h = window.auditHud;
      if (label === 'busted') h.whiteMiddleMessage(label, 4000);
      h.bigMessage('mission failed!', '', 5000);
      if (label === 'wasted') h.whiteMiddleMessage(label, 4000);
      return ['.big-message b', '.white-middle-message'].map((sel) => {
        const { x, y, width, height } = h.element.querySelector(sel).getBoundingClientRect();
        return { x, y, width, height };
      });
    }, label);
    if (Math.abs(rects[1].height - (height * 1.25 * 16 * 2.1) / 448) > 2) throw Error('Stale viewport dimensions');
    const clip = { x: 0, y: Math.floor(height * 0.25), width, height: Math.ceil(height * 0.4) };
    const frames = [];
    for (const mask of [0, 1, 2, 3]) {
      await page.evaluate((mask) => {
        const h = window.auditHud.element;
        h.querySelector('.big-message').style.visibility = mask & 1 ? 'visible' : 'hidden';
        h.querySelector('.white-middle-message').style.visibility = mask & 2 ? 'visible' : 'hidden';
      }, mask);
      const frame = await page.screenshot({ clip });
      if (mask === 3) writeFileSync(dir + '/' + width + 'x' + height + '.png', frame);
      else frames.push(frame.toString('base64'));
    }
    const counts = await page.evaluate(async (frames) => {
      const pixels = await Promise.all(
        frames.map(async (frame) => {
          const img = new Image();
          img.src = 'data:image/png;base64,' + frame;
          await img.decode();
          const canvas = document.createElement('canvas');
          canvas.width = img.width;
          canvas.height = img.height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0);
          return ctx.getImageData(0, 0, img.width, img.height).data;
        }),
      );
      const [base, failed, wasted] = pixels;
      let a = 0,
        b = 0,
        both = 0;
      for (let i = 0; i < base.length; i += 4) {
        const visible = (data) => Math.max(...[0, 1, 2].map((c) => Math.abs(data[i + c] - base[i + c]))) > 32;
        const f = visible(failed),
          w = visible(wasted);
        if (f) a++;
        if (w) b++;
        if (f && w) both++;
      }
      return { failed: a, middle: b, intersection: both };
    }, frames);
    if (!counts.failed || !counts.middle) throw Error('Missing text layer');
    rows.push({ width, height, label, rects, ...counts });
    console.log(width, height, counts);
  }
  const resize = [];
  for (const [width, height, show] of [
    [844, 390, true],
    [390, 844, false],
    [390, 844, true],
  ]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
    );
    resize.push(
      await page.evaluate(({show,label}) => {
        const h = window.auditHud;
        if (show) h.whiteMiddleMessage(label, 4000);
        const el = h.element.querySelector('.white-middle-message'),
          { width, height } = el.getBoundingClientRect();
        return { viewport: [innerWidth, innerHeight], show, fontSize: el.style.fontSize, width, height };
      }, {show,label}),
    );
  }
  if (check) {
    if (rows.some((row) => row.intersection || row.rects[1].y + row.rects[1].height >= row.rects[0].y))
      throw Error('Result and death text overlap');
    if (Math.abs(resize[1].height - resize[2].height) > 1 || Math.abs(resize[1].width - resize[2].width) > 1)
      throw Error('The visible death message did not resize with the viewport');
  }
  console.log(resize);
  writeFileSync(dir + '/resize.json', JSON.stringify(resize, null, 2) + '\n');
  writeFileSync(dir + '/samples.json', JSON.stringify(rows, null, 2) + '\n');
} finally {
  await browser.close();
}
