import {describe,expect,test,vi} from 'vitest';
import {ScmVehiclePool,type ScmVehiclePoolHost} from '../src/simulation/ScmVehiclePool';

/** A car the fake browser holds, with the place it was last put. */
interface FakeCar {id:number;position:{x:number;y:number;z:number};heading:number;alive:boolean;released?:boolean}
/** A host whose spawning finishes only when the test says so, which is what the browser's really does. */
function pool(options:{fails?:boolean;lift?:number}={}){
 let nextId=1;
 const spawned:FakeCar[]=[];
 const pending:(()=>void)[]=[];
 const host:ScmVehiclePoolHost<FakeCar>={
  spawn:(_model,position,heading)=>new Promise(resolve=>{
   pending.push(()=>{
    if(options.fails){resolve(undefined);return;}
    const car:FakeCar={id:nextId++,position:{...position,z:position.z+(options.lift??0)},heading,alive:true};
    spawned.push(car);resolve(car);
   });
  }),
  place:(car,position,heading)=>{car.position={...position};car.heading=heading;},
  positionOf:car=>car.position,
  headingOf:car=>car.heading,
  aliveOf:car=>car.alive,
  remove:car=>{car.alive=false;},
  release:car=>{car.released=true;},
 };
 return {pool:new ScmVehiclePool(host),spawned,settle:async()=>{const queued=pending.splice(0);for(const run of queued)run();await Promise.resolve();await Promise.resolve();}};
}

describe('the cars a script creates before the browser can build them',()=>{
 test('the handle comes back at once and the car follows',async()=>{
  const {pool:cars,settle,spawned}=pool();
  const handle=cars.create(411,{x:10,y:20,z:3},90);
  expect(handle).toBeGreaterThan(0);
  expect(cars.exists(handle)).toBe(true);
  expect(spawned.length).toBe(0);
  await settle();
  expect(spawned.length).toBe(1);
  expect(cars.exists(handle)).toBe(true);
 });

 test('what the script sets before the car arrives is applied when it does',async()=>{
  const {pool:cars,settle,spawned}=pool();
  const handle=cars.create(411,{x:0,y:0,z:0},0);
  cars.setPosition(handle,{x:100,y:200,z:5});
  cars.setHeading(handle,180);
  // Reading back before it arrives gives what the script itself set.
  expect(cars.positionOf(handle)).toEqual({x:100,y:200,z:5});
  expect(cars.headingOf(handle)).toBe(180);
  await settle();
  expect(spawned[0].position).toEqual({x:100,y:200,z:5});
  expect(spawned[0].heading).toBe(180);
 });

 test('once the car is there its own place is read, not the script’s last word',async()=>{
  const {pool:cars,settle,spawned}=pool();
  const handle=cars.create(411,{x:0,y:0,z:0},0);
  await settle();
  spawned[0].position={x:7,y:8,z:9};
  expect(cars.positionOf(handle)).toEqual({x:7,y:8,z:9});
 });

 test('a car deleted before it arrives is refused on arrival and never joins the world',async()=>{
  const {pool:cars,settle,spawned}=pool();
  const handle=cars.create(411,{x:0,y:0,z:0},0);
  cars.delete(handle);
  expect(cars.exists(handle)).toBe(false);
  await settle();
  expect(spawned.length).toBe(1);
  expect(spawned[0].alive).toBe(false);
  expect(cars.count).toBe(0);
 });

 test('a car deleted after it arrives goes at once',async()=>{
  const {pool:cars,settle,spawned}=pool();
  const handle=cars.create(411,{x:0,y:0,z:0},0);
  await settle();
  cars.delete(handle);
  expect(spawned[0].alive).toBe(false);
  expect(cars.exists(handle)).toBe(false);
 });

 test('a spawn that fails leaves a handle that does not exist',async()=>{
  const {pool:cars,settle}=pool({fails:true});
  const handle=cars.create(99999,{x:0,y:0,z:0},0);
  expect(cars.exists(handle)).toBe(true);
  await settle();
  expect(cars.exists(handle)).toBe(false);
 });

 test('a released car keeps its handle until the streamer reclaims it',async()=>{
  const {pool:cars,settle,spawned}=pool();
  const handle=cars.create(411,{x:0,y:0,z:0},0);
  await settle();
  cars.markNoLongerNeeded(handle);
  expect(spawned[0]).toMatchObject({alive:true,released:true});
  expect(cars.exists(handle)).toBe(true);
  expect(cars.handleFor(spawned[0],411)).toBe(handle);
  expect(cars.entity(handle)).toBe(spawned[0]);
  spawned[0].alive=false;
  expect(cars.exists(handle)).toBe(false);
  expect(cars.entity(handle)).toBeUndefined();
  expect(await cars.whenSettled(handle)).toBeUndefined();
  cars.create(411,{x:0,y:0,z:0},0);
  expect(cars.handles).not.toContain(handle);
 });

 test('a release ordered during spawning applies when the car arrives',async()=>{
  const {pool:cars,settle,spawned}=pool();
  const handle=cars.create(411,{x:0,y:0,z:0},0);
  cars.setHeading(handle,90);
  cars.markNoLongerNeeded(handle);
  await settle();
  expect(cars.entity(handle)).toBe(spawned[0]);
  expect(spawned[0]).toMatchObject({alive:true,released:true,heading:90});
 });

 test('a car the browser has since dropped stops existing',async()=>{
  const {pool:cars,settle,spawned}=pool();
  const handle=cars.create(411,{x:0,y:0,z:0},0);
  await settle();
  spawned[0].alive=false;
  expect(cars.exists(handle)).toBe(false);
 });

 test('handles are distinct and a placement that is not a number is refused',()=>{
  const {pool:cars}=pool();
  const first=cars.create(411,{x:0,y:0,z:0},0),second=cars.create(411,{x:0,y:0,z:0},0);
  expect(first).not.toBe(second);
  expect(()=>cars.create(411,{x:Number.NaN,y:0,z:0},0)).toThrow(/Invalid/);
  expect(()=>cars.positionOf(999)).toThrow(/names nothing/);
 });
});

describe('turning or moving a car that has driven off',()=>{
 test('a heading given before the car arrives turns it where its spawning set it down',async()=>{
  const {pool:cars,settle,spawned}=pool({lift:.6});
  // CREATE_CAR names a point on the ground; the spawn lifts the car off the base of its model.
  const handle=cars.create(481,{x:10,y:20,z:3},0);
  cars.setHeading(handle,283);
  expect(cars.headingOf(handle)).toBe(283);
  await settle();
  expect(spawned[0].position).toEqual({x:10,y:20,z:3.6});expect(spawned[0].heading).toBe(283);
  // A move before arrival still wins, with the heading given since.
  const other=cars.create(481,{x:0,y:0,z:0},0);
  cars.setHeading(other,90);cars.setPosition(other,{x:5,y:6,z:7});
  await settle();
  expect(spawned[1].position).toEqual({x:5,y:6,z:7});expect(spawned[1].heading).toBe(90);
 });

 test('a move before the car arrives is lifted off the point by the arrived car\'s own model',async()=>{
  const {pool:cars,settle,spawned}=pool();
  const handle=cars.create(411,{x:0,y:0,z:0},0);
  // SET_CAR_COORDINATES names a point on the road; only the built car knows its base-of-model height.
  const lift=vi.fn(()=>.8);
  cars.setPosition(handle,{x:5,y:6,z:2},lift);cars.setHeading(handle,45);
  await settle();
  expect(spawned[0].position).toEqual({x:5,y:6,z:2.8});expect(spawned[0].heading).toBe(45);
  cars.setHeading(handle,90);
  expect(spawned[0].position).toEqual({x:5,y:6,z:2.8});expect(spawned[0].heading).toBe(90);
  expect(lift).toHaveBeenCalledTimes(1);
  // Once it is there the script's command lifts the point itself, and no second rise is added.
  cars.setPosition(handle,{x:9,y:9,z:3.5},()=>.8);
  expect(spawned[0].position).toEqual({x:9,y:9,z:3.5});
 });

 test('a heading turns the car where it is now, and a move keeps the heading it has now',async()=>{
  const {pool:cars,settle,spawned}=pool();
  const handle=cars.create(411,{x:0,y:0,z:1},0);
  cars.setPosition(handle,{x:5,y:0,z:1});
  await settle();
  // The car drives away and turns by itself.
  spawned[0].position={x:50,y:60,z:1};spawned[0].heading=30;
  cars.setHeading(handle,90);
  expect(spawned[0].position).toEqual({x:50,y:60,z:1});expect(spawned[0].heading).toBe(90);
  spawned[0].heading=45;
  cars.setPosition(handle,{x:7,y:8,z:1});
  expect(spawned[0].position).toEqual({x:7,y:8,z:1});expect(spawned[0].heading).toBe(45);
 });
});
