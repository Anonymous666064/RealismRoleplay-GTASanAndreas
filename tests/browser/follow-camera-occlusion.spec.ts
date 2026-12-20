import { expect, test } from '@playwright/test';
import { endStoryMission } from './freeRoam';

test('a lagging follow target leaves the street visible when the player crosses the camera', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore San Andreas', exact: true }).click({ timeout: 60000 });
  await endStoryMission(page);
  await page.waitForFunction(() => {
    const g = (window as any).__game;
    return g.sim.player.grounded && g.render().nativeCharacter;
  });
  const cases = await page.evaluate(async () => {
    const path = '/src/input/Input.ts';
    const { Input } = await import(path);
    const g = (window as any).__game, renderer = g.render(), player = renderer.nativeCharacter.root;
    const input = new Input(renderer.canvas, () => {});
    const p = g.sim.player.position;
    const originalDistance = g.sim.cameraDistance, originalDraw = renderer.renderer.render;
    const drawVisibility: boolean[] = [];
    renderer.renderer.render = function (scene: any, camera: any) {
      if (scene === renderer.scene && camera === renderer.camera) drawVisibility.push(player.visible);
      return originalDraw.call(this, scene, camera);
    };
    try {
      // Keep the smoothed target behind the player for this frame, with a full boom in empty space.
      g.sim.cameraDistance = () => 2.9;
      renderer.yaw = renderer.pitch = 0;
      renderer.boomLength = renderer.distance = 2.9;
      for (const height of [1.3, 4]) {
        renderer.target.set(p.x, p.y + height, p.z - 2.9);
        renderer.update(0, 1, input, renderer.lastElapsed);
      }
      return { drawVisibility, restored: player.visible };
    } finally {
      renderer.renderer.render = originalDraw;
      g.sim.cameraDistance = originalDistance;
      input.dispose();
    }
  });
  expect(cases).toEqual({ drawVisibility: [false, true], restored: true });
});

test('a fall can clear a thin obstruction but a blocked sightline still shortens the view', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore San Andreas', exact: true }).click({ timeout: 60000 });
  await endStoryMission(page);
  await page.waitForFunction(() => (window as any).__game.sim.player.grounded);
  const results = await page.evaluate(async () => {
    const path = '/src/input/Input.ts';
    const { Input } = await import(path);
    const g = (window as any).__game, view = g.render(), sim = g.sim;
    const input = new Input(view.canvas, () => {});
    const original = sim.cameraDistance, knockdown = sim.knockdown;
    const p = sim.player.position;
    const cars = g.fleet().cars, iterator = cars[Symbol.iterator];
    let scans = 0;
    cars[Symbol.iterator] = function () { scans++; return iterator.call(this); };
    try {
      for (let i = 0; i < 120; ++i) sim.cameraCollisionFilter().body({ handle: -1 });
      const walkingScans = scans;
      const check = (falling: boolean, wall: boolean) => {
        const filters = new Set();
        let casts = 0;
        sim.cameraDistance = (origin: any, _direction: any, _length: number, filter: any) => {
          casts++;
          if (filter) filters.add(filter);
          return wall || Math.abs(origin.z - p.z) > .1 ? .6 : 2.9;
        };
        sim.knockdown = falling ? 2 : 0;
        view.target.set(p.x, p.y + 1.3, p.z - 1);
        view.boomLength = view.distance = 2.9;
        view.updateCamera(1 / 30, input, view.lastElapsed, false);
        return { distance: view.followDistance, casts, filters: filters.size };
      };
      return { walkingScans, walking: check(false, false), clear: check(true, false), wall: check(true, true) };
    } finally {
      delete cars[Symbol.iterator];
      sim.knockdown = knockdown;
      sim.cameraDistance = original;
      input.dispose();
    }
  });
  expect(results).toEqual({
    walkingScans: 0,
    walking: { distance: .6, casts: 1, filters: 1 },
    clear: { distance: 2.9, casts: 2, filters: 1 },
    wall: { distance: .6, casts: 3, filters: 1 },
  });
});
