import {beforeAll,expect,test} from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import {Scene} from 'three';
import {Simulation} from '../src/simulation/Simulation';
import {WorldFleet} from '../src/simulation/WorldFleet';
import {WorldTraffic} from '../src/simulation/WorldTraffic';
import {railCollisionLength} from '../src/vehicle/nativeRailPlacement';

beforeAll(async()=>{await RAPIER.init();});

const ground=()=>({front:{height:0},rear:{height:0},framesSinceWorldHit:0});

// UpdateCarOnRails holds a car through TEMPACT_WAIT and TEMPACT_BRAKE (ModifySpeed(0)); at the end of its road, with no
// next link to time a curve by, it simply stands.
test('a car on rails holds still through a wait, with or without a next link',()=>{
 const sim=new Simulation(),scene=new Scene(),fleet=new WorldFleet(sim,scene,{} as never,undefined,'rails-hold-test:'),traffic=new WorldTraffic(sim,fleet,'rails-hold-test:');
 try{
  const node=(x:number)=>({position:[x,0,0],address:{area:0,node:x}});
  const link={from:node(0),to:node(10),navigationAddress:{area:0,node:0},
   navigation:{position:[5,0],direction:[1,0],width:0,oppositeLanes:0,sameLanes:1},start:{x:0,z:0},end:{x:10,z:0},length:10,dx:10,dz:0};
  const placed:unknown[]=[],body={translation:()=>({x:5,y:1,z:0}),rotation:()=>({x:0,y:0,z:0,w:1}),linvel:()=>({x:0,y:0,z:0})};
  const driver=(next:unknown)=>({car:{car:{body,placeOnRails:(...a:unknown[])=>placed.push(a)}},current:link,currentLane:0,nextLane:0,next,seed:0,
   rails:{enteredMs:0,spendMs:1000,speed:5,length:railCollisionLength(-2,2),ground:ground()}});
  const stepRails=(d:unknown)=>(traffic as unknown as {stepRails(d:unknown,now:number,dt:number,speed:number,stop:boolean,hold:boolean):void}).stepRails(d,100,1/60,10,false,true);
  const end=driver(undefined);
  expect(()=>stepRails(end)).not.toThrow();expect(end.rails.speed).toBe(0);
  const onRoad=driver(link);stepRails(onRoad);expect(onRoad.rails.speed).toBe(Math.fround(.01));
  expect(placed).toHaveLength(2);expect(placed[1]).toEqual([{x:5,y:1,z:0},{x:0,y:0,z:0,w:1},{x:0,y:0,z:0}]);
 }finally{traffic.dispose();fleet.dispose();sim.dispose();}
});

test('rail placement uses the sampled velocity and keeps it when both navigation addresses are identical',()=>{
 const sim=new Simulation(),scene=new Scene(),fleet=new WorldFleet(sim,scene,{} as never,undefined,'rails-velocity-test:');
 const traffic=new WorldTraffic(sim,fleet,'rails-velocity-test:');
 try{
  const node=(x:number,y:number,id:number)=>({position:[x,y,0],address:{area:0,node:id}});
  const link=(from:ReturnType<typeof node>,to:ReturnType<typeof node>,position:number[],direction:number[],id:number)=>({
   from,to,navigationAddress:{area:0,node:id},navigation:{position,direction,width:0,oppositeLanes:0,sameLanes:1},
  });
  const first=link(node(0,0,1),node(10,0,2),[5,0],[1,0],7);
  const second=link(node(35,20,3),node(35,40,4),[35,30],[0,1],15);
  const originalVelocity={x:3,y:.5,z:-4},body={translation:()=>({x:5,y:1,z:0}),rotation:()=>({x:0,y:0,z:0,w:1}),linvel:()=>originalVelocity};
  const placed:unknown[][]=[];
  const driver=(next:typeof first)=>({car:{randomSeed:19,assets:{collision:{bounds:{min:[-1,-2,-1],max:[1,2,1]}}},
   car:{body,roadPose:{frontHeight:1},placeOnRails:(...args:unknown[])=>placed.push(args)}},current:first,next,
   currentLane:0,nextLane:0,rails:{enteredMs:0,spendMs:3516,speed:5,length:railCollisionLength(-2,2),ground:ground(),curve:undefined as object|undefined}});
  const step=(d:unknown,now:number,speed=5)=>(traffic as unknown as {stepRails(d:unknown,now:number,dt:number,speed:number,stop:boolean):void}).stepRails(d,now,1/60,speed,false);

  const bend=driver(second);
  step(bend,1758);
  expect(placed[0][2]).toEqual({x:8.494200706481934,y:0,z:-8.570304870605469});
  const cached=bend.rails.curve;
  expect(cached).toBeDefined();
  step(bend,1775);
  expect(bend.rails.curve).toBe(cached);
  step(driver(first),1758);
  expect(placed[2][2]).toEqual(originalVelocity);
  const phase=(1780-bend.rails.enteredMs)/bend.rails.spendMs;
  step(bend,1780,6);
  expect(bend.rails.curve).toBe(cached);
  expect(Number.isInteger(bend.rails.spendMs)).toBe(true);
  expect(((1780-bend.rails.enteredMs)>>>0)/bend.rails.spendMs).toBeCloseTo(phase,3);
  // The first retime must preserve the entry pose when the float32 clock rounds up or saturates.
  for(const now of [1758,16_777_219,0x8000_0011]){
   step({...driver(second),rails:undefined},now,6);
   expect(placed.at(-1)?.[0]).toMatchObject({x:5,y:1,z:expect.closeTo(0,6)});
  }
 }finally{traffic.dispose();fleet.dispose();sim.dispose();}
});
