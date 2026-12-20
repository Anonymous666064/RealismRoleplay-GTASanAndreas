import { expect, test } from '@playwright/test';
import { endStoryMission } from './freeRoam';

test('traffic checks the selected vehicle at its heading before publishing it', async ({page}) => {
  test.setTimeout(90000);
  await page.goto('/');
  await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
  await endStoryMission(page);
  const result = await page.evaluate(async () => {
    const fixture = '/tests/fixtures/native-render-dependencies.ts';
    const { RAPIER } = await import(/* @vite-ignore */ fixture);
    const placement = '/src/vehicle/nativeRandomCarSpawn.ts';
    const { trafficPlacement } = await import(/* @vite-ignore */ placement);
    const g = (window as any).__game, fleet = g.fleet(), world = g.sim.world;
    const {x,z} = g.sim.player.position, y = 100;
    const floor = world.createCollider(RAPIER.ColliderDesc.cuboid(16,.1,16).setTranslation(x,y-.1,z));
    const post = world.createCollider(RAPIER.ColliderDesc.cuboid(.1,1,.1).setTranslation(x+4,y+1,z));
    try {
      const ray = new RAPIER.Ray({x,y:y+3,z},{x:0,y:-1,z:0});
      while (world.castRay(ray,6,true,RAPIER.QueryFilterFlags.ONLY_FIXED)?.collider.handle !== floor.handle)
        await new Promise(requestAnimationFrame);
      const attempt = async (model:number, heading:number) => {
        const car = await fleet.spawnTrafficCar(model,{x,y,z},heading);
        if (!car) return false;
        fleet.removeTrafficCar(car);
        return true;
      };
      const bus = await fleet.trafficCarBounds(431), compact = await fleet.trafficCarBounds(496);
      return {
        lengths: [bus,compact].map(b=>b.max[1]-b.min[1]),
        bus: trafficPlacement(431,bus,.01,10,0x70000000),
        compact: trafficPlacement(496,compact,.01,10,0x70000000),
        across: await attempt(431,0),
        intoPost: await attempt(431,-Math.PI/2),
        clear: await attempt(496,-Math.PI/2),
      };
    } finally {
      world.removeCollider(post,true);
      world.removeCollider(floor,true);
    }
  });
  expect(result.lengths[0]).toBeGreaterThan(10);
  expect(result.lengths[1]).toBeLessThan(5);
  expect(result.bus).toEqual({t:.5,cruise:15});
  expect(result.compact.t).toBeCloseTo((result.lengths[1]/2+1)/10,6);
  expect(result.compact.cruise).toBe(20);
  expect(result,JSON.stringify(result)).toMatchObject({across:true,intoPost:false,clear:true});
});
