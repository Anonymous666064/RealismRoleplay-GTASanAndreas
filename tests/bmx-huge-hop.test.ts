import {afterEach,expect,test} from 'vitest';
import {WorldBike} from '../src/simulation/WorldBike';
import {CHEATS} from '../src/simulation/nativeCheats';
import type {Vec3} from '../src/core/math';
import {bicycleHopPower} from '../src/simulation/nativeBicycleHop';
import {stepNativeBikeContactTimer} from '../src/simulation/nativeBikeSuspension';
import reference from './fixtures/bmx-hop-reference.json';

afterEach(()=>{WorldBike.playerHopStats=undefined;if(CHEATS.isActive('hugeBunnyHop'))CHEATS.toggle('hugeBunnyHop');});

function hop(charge=25,centreZ=-.05,heading=0,missing=0,occupied=true){
 let v={x:0,y:0,z:0},w={x:0,y:1,z:0};
 const bike=Object.assign(Object.create(WorldBike.prototype),{
  occupied,hopFront:missing===.5?0:4,hopRear:missing===-.5?0:4,
  body:{
   rotation:()=>({x:0,y:Math.sin(heading/2),z:0,w:Math.cos(heading/2)}),
   localCom:()=>({x:0,y:-.09,z:centreZ}),
   linvel:()=>v,setLinvel:(n:Vec3)=>{v=n;},
   angvel:()=>w,setAngvel:(n:Vec3)=>{w=n;},
  },
 });
 bike.launchBunnyHop(charge);
 return {v,w};
}

test('a hop lifts the front about the current centre of mass and preserves existing spin',()=>{
 const full=hop();
 expect(full.v.y).toBeCloseTo(.06*2*50,6);
 expect(full.w.x).toBeCloseTo(.01*2*50*.95,6);
 expect(full.w.y).toBe(1);
 const partial=hop(12.5,-.4,Math.PI/2);
 expect(partial.v.y).toBeCloseTo(4.5,6);
 expect(partial.w.z).toBeCloseTo(-.01*1.5*50*.6,6);
 expect(partial.w.x).toBeCloseTo(0,6);
});

test('the Huge Bunny Hop cheat multiplies lift and pitch together',()=>{
 const plain=hop();
 CHEATS.toggle('hugeBunnyHop');
 const huge=hop();
 expect(huge.v.y).toBeCloseTo(plain.v.y*5,6);
 expect(huge.w.x).toBeCloseTo(plain.w.x*5,6);
});

test('both wheels must be supported before either impulse applies',()=>{
 for(const missing of [-.5,.5])expect(hop(25,-.05,0,missing)).toEqual({v:{x:0,y:0,z:0},w:{x:0,y:1,z:0}});
});

test('the launch multiplier matches the mobile callback including stat and cheat ordering',()=>{
 for(const row of reference.samples){
  expect(bicycleHopPower(row.charge,row.player?row:undefined,row.huge)).toBe(row.power);
 }
});

test('the player’s current cycling stats change lift and pitch together, leaving NPCs alone',()=>{
 let cyclingSkill=0;
 WorldBike.playerHopStats=()=>({fat:1000,cyclingSkill});
 const heavy=hop();
 expect(heavy.v.y).toBe(3);
 cyclingSkill=1000;
 const trained=hop();
 expect(trained.v.y).toBe(9);
 expect(trained.w.x).toBeCloseTo(heavy.w.x*3,6);
 expect(hop(25,-.05,0,0,false).v.y).toBe(6);
});

test('short gaps in support expire after four native steps at different physics rates',()=>{
 for(const hz of [30,50,60,120]){
  const step=50/hz;
  let timer=stepNativeBikeContactTimer(0,true,step);
  for(let i=1;i*step<4;i++){
   timer=stepNativeBikeContactTimer(timer,false,step);
   expect(timer).toBeGreaterThan(0);
  }
  expect(stepNativeBikeContactTimer(timer,false,step)).toBe(0);
 }
});
