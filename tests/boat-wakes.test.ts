import {beforeAll,expect,test} from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import {BufferAttribute,PerspectiveCamera,Scene} from 'three';
import {Simulation} from '../src/simulation/Simulation';
import {WorldFx} from '../src/simulation/fx/WorldFx';
import {WAKE} from '../src/simulation/nativeBuoyancy';
import {BoatWakes,wakeAlpha,wakeWidth} from '../src/render/BoatWakes';
import type {WorldBoat} from '../src/simulation/WorldBoat';

beforeAll(async()=>{await RAPIER.init();});

test('wake widths grow with age and speed; alphas fade along the trail',()=>{
 const width=wakeWidth(2,WAKE.lifetime,10);
 expect(wakeWidth(2,WAKE.lifetime-75,10)).toBeGreaterThan(width);
 expect(wakeWidth(2,WAKE.lifetime-75,50)).toBeGreaterThan(wakeWidth(2,WAKE.lifetime-75,10));
 // Newest point is transparent (preserved source behavior); the tail fades out.
 expect(wakeAlpha(0,8,50,10)).toBe(0);
 expect(wakeAlpha(7,8,50,10)).toBeGreaterThan(0);
 expect(wakeAlpha(4,8,50,10)).toBeGreaterThan(wakeAlpha(6,8,50,10));
 expect(wakeAlpha(4,8,10,10)).toBeLessThan(wakeAlpha(4,8,50,10));
 expect(wakeAlpha(4,8,50,70)).toBeLessThan(wakeAlpha(4,8,50,10));
});

const rig=(coords:{x:number;y:number}[],modelId=430,occupied=false):WorldBoat=>({
 wake:{coords,speeds:coords.map(()=>50),counters:coords.map(()=>WAKE.lifetime)},
 body:{translation:()=>({x:coords[0]?.x??0,y:0,z:-(coords[0]?.y??0)}),rotation:()=>({x:0,y:0,z:0,w:1})},
 assets:{collision:{bounds:{max:[2.6,3,1],min:[-2.6,-3,-1]}}},modelId,occupied,
}) as unknown as WorldBoat;
const frame={camera:{x:0,z:-40},forward:{x:0,z:-1},windClipped:.5,gameTimeMs:1000};

test('indexed wake strips use the native winding and upload only their live vertices',()=>{
 const scene=new Scene(),wakes=new BoatWakes(scene);
 try{
  wakes.update([rig([{x:0,y:60},{x:0,y:66},{x:0,y:72}])],frame);
  const {geometry}=wakes.mesh;
  expect(wakes.snapshot().vertices).toBe(32);
  expect(geometry.drawRange.count).toBe(48);
  expect(wakes.mesh.visible).toBe(true);
  expect(Array.from(geometry.getIndex()!.array.slice(0,6))).toEqual([0,2,1,0,3,2]);
  const alpha=geometry.getAttribute('color') as BufferAttribute;
  expect(alpha.normalized).toBe(true);
  expect(alpha.array[3]).toBe(0);
  expect(Math.max(...alpha.array.slice(0,128).filter((_,i)=>i%4===3))).toBeGreaterThan(0);
  expect(alpha.updateRanges).toEqual([{start:0,count:128}]);
  expect((geometry.getAttribute('uv') as BufferAttribute).updateRanges).toEqual([{start:0,count:64}]);
  wakes.update([rig([{x:0,y:60}])],frame);
  expect(wakes.snapshot().vertices).toBe(0);
  expect(wakes.mesh.visible).toBe(false);
  expect(geometry.drawRange.count).toBe(0);
  expect(alpha.updateRanges).toHaveLength(0);
 }finally{wakes.dispose();}
});

test('the Skimmer wake matches captured iOS vertices, including the three-unit direction threshold',()=>{
 const scene=new Scene(),wakes=new BoatWakes(scene);
 const boat=rig([{x:0,y:60},{x:0,y:57},{x:1,y:53.5},{x:4,y:37},{x:6.5,y:32.75},{x:8,y:22}],460);
 boat.wake.speeds.splice(0,6,50,108,54,255,187,101);
 boat.wake.counters.splice(0,6,150,144,109.0506614310627,93,88,31.616954663775978);
 try{
  wakes.update([boat],{camera:{x:60,z:-60},forward:{x:-1,z:0},windClipped:0,gameTimeMs:2048});
  const {geometry}=wakes.mesh;
  expect(wakes.snapshot().vertices).toBe(64);
  expect(Array.from(geometry.getAttribute('color').array.slice(0,16))).toEqual([255,255,255,0,255,255,255,0,255,255,255,36,255,255,255,14]);
  expect(Array.from(geometry.getAttribute('uv').array.slice(0,8))).toEqual([.831000030040741,1,.9154999852180481,1,.6976252198219299,.25,.39525043964385986,.25]);
  const actual=geometry.getAttribute('position').array,expected=[-.6759999394416809,.1289053112268448,-60,-.33799999952316284,.12049798667430878,-60,-1.2094991207122803,.1698300987482071,-57,-2.4189982414245605,.16228267550468445,-57];
  expected.forEach((value,i)=>expect(actual[i]).toBeCloseTo(value,6));
 }finally{wakes.dispose();}
});

test('wake rendering keeps four eligible hulls, including the player, and covers their full trails',()=>{
 const scene=new Scene(),wakes=new BoatWakes(scene);
 const at=(x:number,y:number,occupied=false)=>rig(Array.from({length:WAKE.max},(_,i)=>({x,y:y-i*4})),430,occupied);
 try{
  const boats=[at(0,-50),at(0,100),at(2,10),at(3,12),at(4,14),at(5,16),at(6,18),at(7,20,true)];
  wakes.update(boats,{...frame,camera:{x:0,z:0}});
  const vertices=(WAKE.max-1)*16;
  expect(wakes.snapshot().vertices).toBe(4*vertices);
  const pos=wakes.mesh.geometry.getAttribute('position');
  expect([0,1,2,3].map(i=>pos.getZ(i*vertices))).toEqual([-20,-12,-14,-16]);
 }finally{wakes.dispose();}
});

test('burning hulls route native health and wrecked state through boat fire, without car overheat smoke',()=>{
 const sim=new Simulation(),scene=new Scene(),camera=new PerspectiveCamera(55,1,.1,100);
 const fx=new WorldFx(scene,sim,camera);
 const calls:{overheat:number[];fire:[number,boolean][]}={overheat:[],fire:[]};
 const fakeBoat=(health:number,wrecked:boolean)=>({
  splashes:[],health,wrecked,onFire:!wrecked&&health<250,inWater:true,
  body:{translation:()=>({x:0,y:0,z:0}),rotation:()=>({x:0,y:0,z:0,w:1}),linvel:()=>({x:0,y:0,z:0})},
  assets:{collision:{bounds:{min:[-2,-4,-1],max:[2,4,1]}}},
 }) as unknown as WorldBoat;
 try{
  (fx as unknown as {manager:{update():void;clear():void}}).manager={update(){},clear(){}};
  (fx as unknown as {effects:object}).effects={
   statics:{},boatSplash(){},
   overheat:(current:unknown,health:number)=>{calls.overheat.push(health);return undefined;},
   boatFire:(current:unknown,health:number,wrecked:boolean)=>{calls.fire.push([health,wrecked]);return undefined;},
  };
  fx.step(1/60,[],[],[],[],[fakeBoat(500,false),fakeBoat(100,false),fakeBoat(0,true)]);
  expect(calls.overheat).toEqual([]);
  expect(calls.fire).toEqual([[500,false],[100,false],[0,true]]);
 }finally{fx.dispose();sim.dispose();}
});
