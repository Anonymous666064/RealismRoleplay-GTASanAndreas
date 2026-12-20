import { expect, test } from 'vitest';
import { roadTrafficScan, roadVehicleView, roadVehicles } from '../src/simulation/roadTraffic';
import type { WorldBike } from '../src/simulation/WorldBike';
import type { WorldCar } from '../src/simulation/WorldCar';

test('traffic projects a rotated, asymmetric collision centre separately from the origin', () => {
  const body = {
    translation: () => ({x:10,y:7,z:20}),
    rotation: () => ({x:0,y:-Math.SQRT1_2,z:0,w:Math.SQRT1_2}),
    linvel: () => ({x:15,y:1,z:-5}),
  };
  const bike = {
    modelId:481, car:{body}, assets:{collision:{bounds:{center:[.25,.75,.5]}}},
    nativeBody:{boundsMin:{y:-.8},boundsMax:{x:.4,y:1.2}},
  } as unknown as WorldBike;
  const view = roadVehicleView(bike);
  expect(view.position).toEqual({x:10,y:-20,z:7});
  expect(view.centre.x).toBeCloseTo(10.75,5);
  expect(view.centre.y).toBeCloseTo(-20.25,5);
  expect(view.centre.z).toBeCloseTo(7.5,5);
  expect(view.forward.x).toBeCloseTo(1,5);
  expect(view.moveSpeed).toEqual({x:.3,y:.1,z:.02});
  expect(view).toMatchObject({bicycle:true,front:1.2,back:.8,halfWidth:.4});
});

test('the live road scan skips a retired body and an offscreen bike on a synthetic road', () => {
  const car = {disposed:false} as WorldCar;
  const retired = {disposed:false,body:{isEnabled(){ throw Error('freed body'); }}} as unknown as WorldBike;
  const ghost = {disposed:false,body:{isEnabled:()=>false}} as unknown as WorldBike;
  const live = {disposed:false,body:{isEnabled:()=>true}} as unknown as WorldBike;
  const vehicles = roadVehicles({cars:new Set([car]),bikes:new Set([retired,ghost,live])});
  expect(vehicles.next().value).toBe(car);
  retired.disposed = true;
  expect([...vehicles]).toEqual([live]);
});

test('drivers share ordered road samples and skip cars removed mid-step', () => {
  const car = {disposed:false} as WorldCar;
  let checks = 0;
  const bike = {disposed:false,body:{isEnabled:()=>{ ++checks; return true; }}} as unknown as WorldBike;
  const fleet = {cars:new Set([car]),bikes:new Set([bike])};
  const scan = roadTrafficScan(fleet, vehicle => {
    if (vehicle.disposed) throw Error('freed body');
    return {vehicle};
  });
  expect(checks).toBe(0);
  const first = [...scan()];
  expect(first.map(v=>v.vehicle)).toEqual([car,bike]);
  car.disposed = true;
  fleet.cars.delete(car);
  for (let i=0;i<12;i++) {
    const live = [...scan()];
    expect(live).toHaveLength(1);
    expect(live[0]).toBe(first[1]);
  }
  expect(checks).toBe(1);
  bike.disposed = true;
  expect([...scan()]).toEqual([]);
});
