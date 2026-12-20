import { expect, test } from '@playwright/test';
import { skipPrologueScene } from './introTutorial';

test('timed angular motion reaches the camera and ends on a prologue skip', async ({ page }) => {
  test.setTimeout(130000);
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore San Andreas', exact: true }).click({ timeout: 60000 });
  await page.waitForFunction(() => {
    const game = (window as any).__game, cs = game?.missionForProfiling()?.runtime.game.cutscene;
    return cs?.running && cs.name === 'PROLOG1' && cs.time > 1000 && game.render().fixedCamera;
  });
  // Give this short skip test the longer shake used later in the opening.
  const samples = await page.evaluate(async () => {
    const game = (window as any).__game, render = game.render();
    const camera = game.missionForProfiling().runtime.game.camera;
    camera.addShakeSimple(20000, 1, 3, game.gameTimeMs());
    // Record the orientation after the fly-by's last lookAt in each
    // camera update. The authored target keeps moving between frames.
    const angles: number[] = [];
    const actual = render.camera, look = actual.lookAt, update = render.updateCamera;
    const base = actual.clone(false);
    actual.lookAt = function (...args: unknown[]) {
      look.apply(this, args);
      base.quaternion.copy(this.quaternion);
    };
    render.updateCamera = function (...args: unknown[]) {
      update.apply(this, args);
      if (this.fixedCamera?.roll) base.rotateZ(-this.fixedCamera.roll);
      angles.push(base.quaternion.angleTo(actual.quaternion));
    };
    try {
      while (angles.length < 15) await new Promise(requestAnimationFrame);
    } finally {
      actual.lookAt = look;
      render.updateCamera = update;
    }
    return { angles, translation: camera.shakeLeft(game.gameTimeMs()) };
  });
  expect(samples.translation).toBe(0);
  expect(Math.max(...samples.angles)).toBeGreaterThan(.0001);
  expect(Math.max(...samples.angles)).toBeLessThan(.15);
  await skipPrologueScene(page, 'PROLOG1');
  await page.waitForFunction(() => {
    const g = (window as any).__game, m = g.missionForProfiling();
    return m.playerControl && m.runtime.game.displayAreaName && g.sim.money === 350 && g.sim.player.grounded;
  }, undefined, { timeout: 60000 });
  expect(await page.evaluate(() => {
    const g = (window as any).__game;
    return g.missionForProfiling().runtime.game.camera.endShakeTime;
  })).toBe(-1);
});
