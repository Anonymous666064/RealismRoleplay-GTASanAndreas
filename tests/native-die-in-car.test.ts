import {expect,test} from 'vitest';
import {raySphere,occupantHeadHit,canPedStepOutCar,dieInCarPlan,OCCUPANT_HEAD_RADIUS,OCCUPANT_HEAD_LIFT,DIE_IN_CAR_OFFSET_MS} from '../src/vehicle/nativeDieInCar';
test('a bullet line reaches a car occupant through one sphere of 0.2 about the head, the nearest of them',()=>{
 expect([OCCUPANT_HEAD_RADIUS,OCCUPANT_HEAD_LIFT]).toEqual([0.2,0.1]);expect(DIE_IN_CAR_OFFSET_MS).toBe(2000);
 expect(raySphere({x:0,y:0,z:0},{x:1,y:0,z:0},{x:5,y:0,z:0},.35)).toBeCloseTo(4.65,9);
 expect(raySphere({x:0,y:0,z:0},{x:1,y:0,z:0},{x:5,y:1,z:0},.35)).toBeUndefined();
 expect(raySphere({x:5,y:0,z:0},{x:1,y:0,z:0},{x:5,y:0,z:0},.35)).toBe(0);
 // Two heads across the car from 10 units off its side: the nearer one, entered 0.2 short of its centre.
 const heads=[{x:-0.5,y:3,z:1.2},{x:0.5,y:3,z:1.2}];
 expect(occupantHeadHit({x:10,y:3,z:1.2},{x:-1,y:0,z:0},heads,60)).toEqual({t:expect.closeTo(9.3,9),index:1});
 // A line through the chest, 0.3 under the head's centre, misses; one out of range does too.
 expect(occupantHeadHit({x:10,y:3,z:0.9},{x:-1,y:0,z:0},heads,60)).toBeUndefined();
 expect(occupantHeadHit({x:10,y:3,z:1.2},{x:-1,y:0,z:0},heads,5)).toBeUndefined();
});
test('seated death chooses an immediate exit, a timed stop or the seat by vehicle, wound and script flag',()=>{
 expect(canPedStepOutCar(1,{x:0,y:0.005,z:0},{x:0,y:0,z:0})).toBe(true);
 expect(canPedStepOutCar(1,{x:0,y:0.02,z:0},{x:0,y:0,z:0})).toBe(false);
 expect(canPedStepOutCar(1,{x:0,y:0,z:0.06},{x:0,y:0,z:0})).toBe(false);
 expect(canPedStepOutCar(1,{x:0,y:0,z:0},{x:0,y:0,z:0.03})).toBe(false);
 expect(canPedStepOutCar(1,{x:.2,y:0,z:0},{x:0,y:0,z:0},true)).toBe(true);
 expect(canPedStepOutCar(.1,{x:.2,y:0,z:0},{x:0,y:0,z:0},true)).toBe(false);
 const driver={forceInCar:false,explosion:false,drowning:false,aircraft:false,automobile:true,driver:true,canStepOut:true};
 expect(dieInCarPlan({...driver,forceInCar:true})).toBe('seat');
 expect(dieInCarPlan({...driver,explosion:true})).toBe('seat');
 expect(dieInCarPlan({...driver,aircraft:true})).toBe('seat');
 expect(dieInCarPlan(driver)).toBe('leaveAndDie');
 expect(dieInCarPlan({...driver,driver:false,canStepOut:false})).toBe('seat');
 expect(dieInCarPlan({...driver,automobile:false,canStepOut:false})).toBe('seat');
 expect(dieInCarPlan({...driver,canStepOut:false})).toBe('wait');
 expect(dieInCarPlan({...driver,drowning:true,canStepOut:false})).toBe('leaveAndDie');
 expect(dieInCarPlan({...driver,drowning:true,forceInCar:true})).toBe('seat');
});
