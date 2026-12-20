import {expect,test} from 'vitest';
import type {WorldCar} from '../src/simulation/WorldCar';
import type {WorldBike} from '../src/simulation/WorldBike';
import type {WorldPlane} from '../src/simulation/WorldPlane';
import type {WorldBoat} from '../src/simulation/WorldBoat';
import {evaluateCarPosition,vehicleForEntry} from '../src/simulation/nativeCarChoice';
test('CPlayerInfo::EvaluateCarPosition: a car ahead at 4 beats one behind at 2',()=>{
 const ahead=evaluateCarPosition(0,0,4),behind=evaluateCarPosition(0,Math.PI,2);
 expect(ahead).toBeCloseTo(6,9);expect(behind).toBeCloseTo(4,9);expect(ahead).toBeGreaterThan(behind);
 // The angle wraps: facing just under 2π and a bearing of 0 are the same direction.
 expect(evaluateCarPosition(2*Math.PI-.01,0,0)).toBeCloseTo(10*(1-.01/(2*Math.PI)),9);
});

const player={heading:0,position:{x:0,y:0,z:0}};
const available=()=>true;
const pool=()=>({cars:new Set<WorldCar>(),bikes:new Set<WorldBike>(),boats:new Set<WorldBoat>(),planes:new Set<WorldPlane>()});
function vehicle<T extends WorldCar|WorldBike|WorldBoat|WorldPlane>(z:number){
 return {disposed:false,occupied:false,wrecked:false,consideredByPlayer:true,distance:()=>Math.abs(z),body:{translation:()=>({x:0,y:0,z})},enterCheck:()=>''} as unknown as T;
}

test('a blocked car and an occupied saddle cannot hide an available bike',()=>{
 const fleet=pool();
 const near=vehicle<WorldCar>(1),far=vehicle<WorldCar>(6);
 const ridden=vehicle<WorldBike>(2),bike=vehicle<WorldBike>(4);
 fleet.cars.add(near).add(far);
 fleet.bikes.add(ridden).add(bike);
 const pick=()=>vehicleForEntry(fleet,player,c=>c!==near,b=>b!==ridden)?.vehicle;
 expect(pick()).toBe(bike);
 bike.consideredByPlayer=false;
 expect(pick()).toBe(far);
 far.wrecked=true;
 expect(pick()).toBeUndefined();
});

test('the facing choice among cars precedes the comparison with other vehicles',()=>{
 const fleet=pool(),rear=vehicle<WorldCar>(-3),front=vehicle<WorldCar>(5);
 const bike=vehicle<WorldBike>(4);
 fleet.cars.add(rear).add(front);
 const pick=()=>vehicleForEntry(fleet,player,available,available)?.vehicle;
 expect(pick()).toBe(front);
 fleet.bikes.add(bike);
 expect(pick()).toBe(bike);
 front.consideredByPlayer=false;
 expect(pick()).toBe(rear);
});

test('rejected boats and aircraft are passed over before choosing a ride',()=>{
 const fleet=pool();
 const boat=vehicle<WorldBoat>(1),plane=vehicle<WorldPlane>(2),ride=vehicle<WorldBoat>(3);
 fleet.boats.add(boat).add(ride);
 fleet.planes.add(plane);
 const pick=()=>vehicleForEntry(fleet,player,available,available)?.vehicle;
 expect(pick()).toBe(boat);
 boat.enterCheck=()=>'Not aboard';
 expect(pick()).toBe(plane);
 plane.enterCheck=()=>'Too fast';
 expect(pick()).toBe(ride);
 ride.disposed=true;
 expect(pick()).toBeUndefined();
});

test('no door probe for a car outside the search radius or retired from the world',()=>{
 const fleet=pool();
 const retired=vehicle<WorldCar>(1);
 retired.disposed=true;
 retired.body.translation=()=>{throw Error('retired body')};
 const corner=vehicle<WorldCar>(9);
 corner.body.translation=()=>({x:9,y:0,z:9});
 corner.distance=()=>Math.hypot(9,9);
 fleet.cars.add(retired).add(corner);
 expect(vehicleForEntry(fleet,player,()=>{throw Error('door check')},available)).toBeUndefined();
});

test('a tap rechecks only the pictured bicycle even when the nearby car would now win',()=>{
 const fleet=pool(),car=vehicle<WorldCar>(2),bike=vehicle<WorldBike>(4);
 fleet.bikes.add(bike);
 const shown=vehicleForEntry(fleet,player,available,available)!;
 fleet.cars.add(car);
 expect(vehicleForEntry(fleet,player,available,available)?.vehicle).toBe(car);
 const tap=(seat=available)=>vehicleForEntry(fleet,player,()=>{throw Error('unrelated door check');},seat,shown);
 expect(tap()?.vehicle).toBe(bike);
 expect(tap(()=>false)).toBeUndefined();
 bike.distance=()=>11;
 expect(tap()).toBeUndefined();
 bike.distance=()=>4;
 bike.consideredByPlayer=false;
 expect(tap()).toBeUndefined();
 bike.consideredByPlayer=true;
 fleet.bikes.delete(bike);
 bike.distance=()=>{throw Error('removed bike');};
 expect(tap()).toBeUndefined();
});
