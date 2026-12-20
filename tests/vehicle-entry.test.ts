import { beforeAll, expect, test, vi } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import { VehicleAnimationLibrary } from '../src/assets/vehicleAnimations';
import { CarEntry } from '../src/simulation/CarEntry';
import { Simulation } from '../src/simulation/Simulation';
import type { WorldCar } from '../src/simulation/WorldCar';
import { approachStall, steeringQuitsEntry } from '../src/vehicle/entry';

beforeAll(async () => { await RAPIER.init(); });

test.each([false, true])('forced exit before clips load checks both seat offsets, left blocked = %s', blocked => {
  const sim = new Simulation();
  try {
    const entry = new CarEntry(sim, new VehicleAnimationLibrary('unloaded:'));
    const frame = {x: .5, y: .8, z: 0};
    const body = sim.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    sim.world.createCollider(RAPIER.ColliderDesc.cuboid(5, .5, 5).setTranslation(0, -.5, 0));
    if (blocked) sim.world.createCollider(RAPIER.ColliderDesc.cuboid(.1, 2, 1).setTranslation(-1.45, 2, 0));
    sim.world.step();
    const setPedOut = vi.fn();
    const car = {
      occupied: true, animGroup: {first: 0, second: 0, flags: 0}, seat: () => frame, heading: () => 0, setPedOut,
      car: {body, nativeFramePosition: () => frame},
      worldPoint: (point: typeof frame) => point,
      assets: {handling: {values: {seatOffset: .7}}},
    } as unknown as WorldCar;
    entry.abandon(car);
    expect(setPedOut).toHaveBeenCalledWith({x: blocked ? 1.2 : -1.2, y: expect.closeTo(.03), z: 0}, 0);
  } finally {
    sim.dispose();
  }
});

test('the approach stall clock runs on the ground only: a jump the enter press came in is not a blocked door', () => {
  let stall = 0;
  for (let i = 0; i < 90; i++) stall = approachStall(stall, 1 / 60, false);
  expect(stall).toBe(0);
  for (let i = 0; i < 30; i++) stall = approachStall(stall, 1 / 60, true);
  expect(stall).toBeCloseTo(.5, 6);
  expect(approachStall(stall, 1, false)).toBeCloseTo(.5, 6);
});


test('entry steering gives the player 500 ms and requires over three quarters stick travel',()=>{
  const heading=Math.PI;
  expect(steeringQuitsEntry(0,-1,0,heading,.5)).toBe(false);
  expect(steeringQuitsEntry(0,-1,0,heading,.501)).toBe(true);
  expect(steeringQuitsEntry(0,-.75,0,heading,1)).toBe(false);
  expect(steeringQuitsEntry(0,-.76,0,heading,1)).toBe(true);
});

test('the entry heading follows the camera and includes the 45 degree boundary',()=>{
  const heading=Math.PI;
  for(const side of [-1,1]){
    expect(steeringQuitsEntry(side,1,0,heading,1)).toBe(false);
    expect(steeringQuitsEntry(side,.99,0,heading,1)).toBe(true);
    expect(steeringQuitsEntry(0,1,side*Math.PI/2,heading,1)).toBe(true);
    expect(steeringQuitsEntry(side,0,side*Math.PI/2,heading,1)).toBe(false);
  }
});
