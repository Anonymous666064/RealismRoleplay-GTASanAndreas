import {expect,test} from 'vitest';
import {NativeDriveTargetScan} from '../src/ped/nativeDriveTargetScan';

const point=(x=0,y=0,z=0)=>({x,y,z});
const ped=(position=point())=>({position,dead:false,removed:false});
const vehicle=(position=point(),radius=1)=>({position,radius,removed:false});
function fixture(driver=ped(),own=vehicle()){
 const peds=[driver],vehicles=[own],goal=point();
 const scan=new NativeDriveTargetScan({
  peds:()=>peds,vehicles:()=>vehicles,
  ped:p=>p.removed?undefined:p,
  vehicle:v=>v.removed?undefined:v,
 });
 return {scan,peds,vehicles,blocked:()=>scan.blocked(driver,own,goal),
  tick:(player=false,seated=true)=>scan.tick(driver,{alive:true,seated,player,missionCreated:!player,range:15})};
}

test('a ped must enclose the target strictly, and its own position is checked in 3D without rescanning',()=>{
 const driver=ped(point(6)),own=vehicle(point(4),4),f=fixture(driver,own),target=ped(point(0,0,1));
 f.peds.push(target);f.tick();
 expect(f.blocked()).toBe(false);
 target.position.z=.875;expect(f.blocked()).toBe(true);
 driver.position.x=6.125;expect(f.blocked()).toBe(false);
 driver.position=point(0,0,6);expect(f.blocked()).toBe(true);
 target.removed=true;expect(f.blocked()).toBe(false);
});

test('vehicle blockers use their own bound radius and a strict 3D cutoff from the driven vehicle',()=>{
 const own=vehicle(point(1,1,2)),f=fixture(ped(point(1)),own),target=vehicle(point(0,0,1));
 f.vehicles.push(target);f.tick();
 expect(f.blocked()).toBe(false);
 target.position.z=.875;expect(f.blocked()).toBe(false);
 own.position.z=1.875;expect(f.blocked()).toBe(true);
 target.removed=true;expect(f.blocked()).toBe(false);
});

test('the driven vehicle takes a slot but cannot block; there is no replacement for a removed cached entity until refresh',()=>{
 const f=fixture(ped(),vehicle()),closer=Array.from({length:15},()=>vehicle(point(2))),next=vehicle(point(4),5);
 f.vehicles.push(...closer,next);f.tick();
 expect(f.blocked()).toBe(false);
 closer[0].removed=true;
 for(let i=0;i<16;i++)f.tick();
 expect(f.blocked()).toBe(false);
 f.tick();expect(f.blocked()).toBe(true);
});

test('a seated player keeps the on-foot vehicle list but keeps scanning for peds',()=>{
 const f=fixture(ped(),vehicle(point(4),3)),cached=vehicle(point(4),2);
 f.vehicles.push(cached);f.tick(true,false);
 const late=vehicle(point(),2);f.vehicles.push(late);
 for(let i=0;i<17;i++)f.tick(true);
 expect(f.blocked()).toBe(false);
 cached.position=point();expect(f.blocked()).toBe(true);
 cached.removed=true;expect(f.blocked()).toBe(false);
 const dead=ped();dead.dead=true;f.peds.push(dead);
 for(let i=0;i<17;i++)f.tick(true);
 expect(f.blocked()).toBe(true);
 dead.removed=true;
 for(let i=0;i<17;i++)f.tick(true,false);
 expect(f.blocked()).toBe(true);
});

test('seated observers retain scan order and resolve deaths, duck state and removal between scans',()=>{
 const f=fixture(),near=ped(point(1)),far=ped(point(4));
 f.peds.push(far,near);f.tick();
 const dead=()=>f.scan.deadCandidates(p=>({alive:!p.dead,ducking:p===near}));
 expect(dead()).toEqual([]);
 near.dead=far.dead=true;far.position.x=.5;
 expect(dead()).toEqual([{position:near.position,ducking:true},{position:far.position,ducking:false}]);
 near.removed=true;
 expect(dead()).toHaveLength(1);
 for(let i=0;i<17;i++)f.tick();
 expect(dead()).toEqual([]);
});
