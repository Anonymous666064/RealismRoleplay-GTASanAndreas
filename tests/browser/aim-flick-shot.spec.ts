import { expect, test } from '@playwright/test';
import type { Vector3 } from 'three';
import { endStoryMission } from './freeRoam';
import { AIM_CROSSHAIR_NDC } from '../../src/input/aimAssist';

for (const { weapon, scoped, description } of [
  { weapon: 22, scoped: false, description: 'raising a pistol while walking' },
  { weapon: 34, scoped: true, description: 'already looking through the sniper scope' },
]) test(`a turn and fire tap use the same camera when ${description}`, async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore San Andreas', exact: true }).click({ timeout: 60000 });
  await endStoryMission(page);
  await page.keyboard.press('Backquote');
  await page.locator(`[data-weapon="${weapon}"]`).click();
  await page.waitForFunction(id => {
    const g = (window as any).__game, weapons = g.weapons();
    return weapons.ready && weapons.inventory.selected === id && g.sim.player.grounded;
  }, weapon);

  if (scoped) {
    await page.mouse.move(720, 450);
    await page.mouse.down({ button: 'right' });
    await page.waitForFunction(() => (window as any).__game.render().firstPersonReady);
  } else {
    await page.keyboard.down('AltLeft');
    await page.keyboard.down('KeyW');
    await page.waitForFunction(() => (window as any).__game.sim.player.speed > .3);
  }

  await page.evaluate(({ scoped, crosshair }) => {
    const g = (window as any).__game, renderer = g.render(), weapons = g.weapons();
    const fire = weapons.fire, afterRender = renderer.afterRender;
    const samples: { origin: Vector3; direction: Vector3; alignment?: number; originError?: number; expectedTurn?: number }[] = [];
    const yawBefore = renderer.yaw;
    g.aimFlickSamples = samples;
    weapons.fire = function (shot: { origin: Vector3; direction: Vector3 }, facing?: number) {
      const sample = { origin: shot.origin.clone(), direction: shot.direction.clone() };
      const fired = fire.call(this, shot, facing);
      if (fired) samples.push(sample);
      return fired;
    };
    renderer.afterRender = () => {
      afterRender?.();
      const sample = samples.at(-1);
      if (!sample || sample.alignment !== undefined) return;
      const view = renderer.camera, direction = view.position.clone();
      if (scoped) view.getWorldDirection(direction);
      else direction.set(crosshair.x, crosshair.y, .5).unproject(view).sub(view.position).normalize();
      sample.alignment = direction.dot(sample.direction);
      sample.originError = view.position.distanceTo(sample.origin);
      sample.expectedTurn = Math.abs(renderer.yaw - yawBefore);
    };
    const canvas = renderer.canvas;
    canvas.focus();
    if (!scoped) canvas.dispatchEvent(new MouseEvent('mousedown', { button: 2, bubbles: true }));
    canvas.dispatchEvent(new MouseEvent('mousemove', { movementX: -140, movementY: 45, bubbles: true }));
    for (const type of ['keydown', 'keyup']) canvas.dispatchEvent(new KeyboardEvent(type, { code: 'ControlLeft', bubbles: true }));
  }, { scoped, crosshair: AIM_CROSSHAIR_NDC });
  await page.waitForFunction(() => (window as any).__game.aimFlickSamples[0]?.alignment !== undefined);
  const samples = await page.evaluate(() => (window as any).__game.aimFlickSamples);
  expect(samples).toHaveLength(1);
  expect(samples[0].expectedTurn).toBeGreaterThan(.25);
  expect(samples[0].alignment).toBeGreaterThan(.9999);
  expect(samples[0].originError).toBeLessThan(.01);
  expect(errors).toEqual([]);
  if (scoped) await page.screenshot({ path: testInfo.outputPath('scoped-turn.png') });
});
