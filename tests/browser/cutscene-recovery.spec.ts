import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { encodeCutsceneBundle } from '../../src/assets/cutsceneBundle';
import { writeAnp3 } from '../../src/assets/ifpWrite';
import { scmOpcode } from '../../src/engine/scmOpcodes';
import { endStoryMission } from './freeRoam';

const name = 'recovery_test';
const file = name + '.csb';
const bundle = Buffer.from(encodeCutsceneBundle(
  Buffer.from('info\noffset 2495 -1687 15\nend\n'),
  Buffer.from('0\n;\n0\n;\n0\n;\n0\n;\n'),
  writeAnp3({ format: 'ANP3', name, animations: [] }, () => false),
));
const load = scmOpcode('LOAD_CUTSCENE');
const code = [load & 255, load >> 8, 14, name.length, ...Buffer.from(name),
  1, 0, 1, 0x60, 0xea, 0, 0, // Wait so the test can see cleanup before the script clears the scene.
  0x4e, 0];

for (const failure of ['bundle', 'terrain', 'worker', 'timeout'] as const) {
  test(`a failed cutscene ${failure} waits for an explicit skip before releasing the player`, async ({ page }, info) => {
    test.setTimeout(90_000);
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/play/cuts/manifest.json', async route => {
      const manifest = JSON.parse(await readFile('public/play/cuts/manifest.json', 'utf8'));
      manifest.cutscenes[name] = { bundle: { file } };
      await route.fulfill({ json: manifest });
    });
    await page.route('**/play/cuts/' + file, route =>
      failure === 'bundle' ? route.fulfill({ status: 503 }) : route.fulfill({ body: bundle }));
    if (failure !== 'bundle') {
      await page.addInitScript(failure => {
        const BrowserWorker = window.Worker;
        window.Worker = class extends BrowserWorker {
          postMessage(message: any, transfer?: any) {
            if (message.action === 'region' && message.region?.interior === 42) {
              queueMicrotask(() => {
                if (failure === 'worker') this.dispatchEvent(new ErrorEvent('error', { cancelable: true }));
                else if (failure === 'timeout') {
                  Object.assign(window, { deliverLateCutsceneWindow: () => this.dispatchEvent(new MessageEvent('message', {
                    data: { type: 'terrain', followId: message.id },
                  })) });
                }
                else this.dispatchEvent(new MessageEvent('message', {
                  data: { type: 'error', followId: message.id, message: 'Simulated terrain download failure.' },
                }));
              });
            } else super.postMessage(message, transfer ?? []);
          }
        };
      }, failure);
    }
    await page.goto('/');
    await page.getByRole('button', { name: 'Explore San Andreas', exact: true }).click();
    await endStoryMission(page);

    const requested = page.waitForRequest(request => request.url().endsWith('/' + file));
    const id = await page.evaluate(({ code, failure }) => {
      const runtime = (window as any).__game.missionForProfiling().runtime;
      if (failure !== 'bundle') runtime.game.currentArea = 42;
      return runtime.start(0, [], { space: new Uint8Array(code), mission: true }).id;
    }, { code, failure });
    await requested;
    const dialog = page.getByRole('dialog', { name: 'Story paused' });
    await expect(dialog).toBeVisible({ timeout: failure === 'timeout' ? 55000 : 5000 });
    expect(await page.evaluate(() => (window as any).__game.missionForProfiling().runtime.game.cutscene.hasLoaded)).toBe(false);
    await dialog.getByRole('button', { name: 'Skip this scene' }).click();
    await expect.poll(() => page.evaluate(id => {
      const game = (window as any).__game, mission = game.missionForProfiling();
      return {
        active: mission.runtime.active.some((slot: any) => slot.id === id),
        loaded: mission.runtime.game.cutscene.hasLoaded,
        scene: game.cutscene().state,
      };
    }, id)).toEqual({ active: true, loaded: true, scene: 'none' });
    if (failure === 'timeout') await page.evaluate(() => (window as any).deliverLateCutsceneWindow());

    const position = () => page.evaluate(() => (window as any).__game.state().player.position as {x:number;z:number});
    const before = await position();
    await page.keyboard.down('KeyD');
    try {
      await expect.poll(async () => {
        const after = await position();
        return Math.hypot(after.x - before.x, after.z - before.z);
      }).toBeGreaterThan(0.5);
    } finally { await page.keyboard.up('KeyD'); }
    await page.screenshot({ path: info.outputPath('movement-after-cutscene-failure.png') });
    expect(errors).toEqual([]);
  });
}
