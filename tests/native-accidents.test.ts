import {describe,expect,test} from 'vitest';
import {NativeAccidentManager,NUM_ACCIDENTS,type AccidentPed} from '../src/ped/nativeAccidents';
import {vehicleBlocksPedTarget} from '../src/ped/nativeAttachedDive';
import {ambulanceDue,emergencyDispatchOpen,emergencyDispatchTick,findNearestFire,fireTruckAim,fireTruckAtTarget,fireTruckDue,medicCanTreat,medicShouldWalk} from '../src/simulation/WorldEmergency';

const ped=(x:number,y:number,o:Partial<{mission:boolean;allowMedics:boolean;submerged:boolean;headless:boolean}>={}):AccidentPed=>({
 mission:!!o.mission,allowMedics:o.allowMedics??true,headless:!!o.headless,submerged:()=>!!o.submerged,position:()=>({x,y,z:0})});

describe('CAccidentManager',()=>{
 test('ReportAccident skips mission peds and those medics may not revive, and never doubles a ped',()=>{
  const m=new NativeAccidentManager<AccidentPed>(),a=ped(0,0);
  m.report(ped(1,1,{mission:true}));m.report(ped(2,2,{allowMedics:false}));
  m.report(a);m.report(a);
  expect(m.accidents.filter(x=>x.ped).length).toBe(1);
  expect(m.numberOfFree()).toBe(1);
 });
 test('sixteen slots, the seventeenth report goes unrecorded',()=>{
  const m=new NativeAccidentManager<AccidentPed>();
  for(let i=0;i<NUM_ACCIDENTS+1;i++)m.report(ped(i,0));
  expect(m.numberOfFree()).toBe(NUM_ACCIDENTS);
 });
 test('IsFree: not treated, not revived, not under water',()=>{
  const m=new NativeAccidentManager<AccidentPed>();
  const a=ped(0,0),b=ped(5,0),c=ped(9,0,{submerged:true});m.report(a);m.report(b);m.report(c);
  expect(m.numberOfFree()).toBe(2);
  m.of(a)!.treated=true;expect(m.numberOfFree()).toBe(1);
  m.of(b)!.revived=true;expect(m.numberOfFree()).toBe(0);
 });
 test('the nearest free accident, by 3D distance, passing over the one excepted and the headless when asked',()=>{
  const m=new NativeAccidentManager<AccidentPed>();
  const near=ped(2,0,{headless:true}),mid=ped(5,0),far=ped(9,0);m.report(far);m.report(near);m.report(mid);
  expect(m.nearestFree({x:0,y:0,z:0},false)?.ped).toBe(near);
  expect(m.nearestFree({x:0,y:0,z:0},true)?.ped).toBe(mid);
  expect(m.nearestFreeExcept({x:0,y:0,z:0},m.of(mid),true)?.ped).toBe(far);
 });
 test('a ped gone from the world leaves its slot empty, and a revived one keeps his',()=>{
  const m=new NativeAccidentManager<AccidentPed>(),a=ped(0,0);m.report(a);
  m.of(a)!.revived=true;m.report(a);expect(m.accidents.filter(x=>x.ped===a).length).toBe(1);
  m.forget(a);expect(m.of(a)).toBeUndefined();
 });
 test('reusing a vacant index cannot redirect a pending claim to a new casualty',()=>{
  const m=new NativeAccidentManager<AccidentPed>(),a=ped(0,0),b=ped(5,0);
  m.report(a);
  const claim=m.of(a)!;
  claim.treated=true;
  m.forget(a);m.report(b);
  expect(claim.ped).toBeUndefined();
  expect(m.accidents[0].ped).toBe(b);
  expect(m.nearestFreeExcept({x:0,y:0,z:0},claim,true)?.ped).toBe(b);
 });
});

describe('the emergency dispatch (iOS CCarCtrl::GenerateEmergencyServicesCar)',()=>{
 test('GenerateRandomCars runs it each time the clock crosses a 4096 ms boundary',()=>{
  expect(emergencyDispatchTick(4095,4096)).toBe(true);expect(emergencyDispatchTick(4096,8191)).toBe(false);
  expect(emergencyDispatchTick(8190,8200)).toBe(true);expect(emergencyDispatchTick(100,200)).toBe(false);
 });
 test('its gate: switched on, playing with no trip skip, three stars at most, outdoors, not the countryside',()=>{
  const open={enabled:true,gameLogicBusy:false,wanted:3,interior:false,level:1};
  expect(emergencyDispatchOpen(open)).toBe(true);
  expect(emergencyDispatchOpen({...open,enabled:false})).toBe(false);
  expect(emergencyDispatchOpen({...open,gameLogicBusy:true})).toBe(false);
  expect(emergencyDispatchOpen({...open,wanted:4})).toBe(false);
  expect(emergencyDispatchOpen({...open,interior:true})).toBe(false);
  expect(emergencyDispatchOpen({...open,level:0})).toBe(false);
 });
 const base={onDuty:0,freeAccidents:2,nearest:true,nowMs:40000,lastCreatedMs:0};
 test('two free accidents, none on duty, 30 s since the last: an ambulance, however far the nearest is',()=>{expect(ambulanceDue(base)).toBe(true);});
 test('one accident, none found, one on duty or within 30 s of the last: none',()=>{
  expect(ambulanceDue({...base,freeAccidents:1})).toBe(false);
  expect(ambulanceDue({...base,nearest:false})).toBe(false);
  expect(ambulanceDue({...base,onDuty:1})).toBe(false);
  expect(ambulanceDue({...base,nowMs:30000})).toBe(false);
  expect(ambulanceDue({...base,nowMs:30001})).toBe(true);
 });
 test('CTaskComplexMedicTreatInjuredPed treats within 1 unit across and 2 up',()=>{
  expect(medicCanTreat({x:0,y:0,z:0},{x:.9,y:0,z:1.9})).toBe(true);
  expect(medicCanTreat({x:0,y:0,z:0},{x:1.1,y:0,z:0})).toBe(false);
  expect(medicCanTreat({x:0,y:0,z:0},{x:0,y:0,z:2.1})).toBe(false);
 });
 test('the medic refreshes the target and begins walking only strictly inside five units in 3D',()=>{
  const origin={x:0,y:0,z:0};
  expect(medicShouldWalk(origin,{x:3,y:0,z:3.99})).toBe(true);
  expect(medicShouldWalk(origin,{x:3,y:0,z:4})).toBe(false);
  expect(medicShouldWalk(origin,{x:3,y:0,z:4.01})).toBe(false);
 });
 test('a rotated vehicle blocks a casualty inside its padded footprint, but not beside or below it',()=>{
  const vehicle={
   position:{x:1,y:2,z:4},right:{x:0,y:1,z:0},forward:{x:-1,y:0,z:0},up:{x:0,y:0,z:1},
   bounds:{min:{x:-1,y:-3,z:-1},max:{x:1,y:3,z:1}},
  };
  expect(vehicleBlocksPedTarget({x:3.5,y:3.2,z:1},vehicle,4,.125)).toBe(true);
  expect(vehicleBlocksPedTarget({x:3.5,y:3.4,z:1},vehicle,4,.125)).toBe(false);
  expect(vehicleBlocksPedTarget({x:3.5,y:3.2,z:.99},vehicle,4,.125)).toBe(false);
 });
});

describe('the fire engine (CTaskComplexDriveFireTruck, FireTruckControl)',()=>{
 test('the cannon task starts only strictly inside 25 units in 3D',()=>{
  const origin={x:0,y:0,z:0};
  expect(fireTruckAtTarget(origin,{x:15,y:0,z:19.99})).toBe(true);
  expect(fireTruckAtTarget(origin,{x:15,y:0,z:20})).toBe(false);
  expect(fireTruckAtTarget(origin,{x:15,y:0,z:20.01})).toBe(false);
 });
 test('FindNearestFire: active, not the script\'s, not being put out, not on a ped, nearest in 2D',()=>{
  const fire=(x:number,o:Partial<{active:boolean;script:boolean;beingExtinguished:boolean;target:{kind:string}}>={})=>({active:o.active??true,script:!!o.script,beingExtinguished:!!o.beingExtinguished,position:{x,y:0,z:x*10},target:o.target});
  const fires=[fire(1,{script:true}),fire(2,{beingExtinguished:true}),fire(3,{target:{kind:'ped'}}),fire(4,{active:false}),fire(9),fire(7)];
  expect(findNearestFire(fires,{x:0,y:0})?.position.x).toBe(7);
  expect(findNearestFire([],{x:0,y:0})).toBeUndefined();
 });
 test('the dispatch wants three fires not the script\'s, a nearest one, none on duty and 35 s since the last engine',()=>{
  const base={onDuty:0,nonScriptFires:3,nearest:true,nowMs:40000,lastCreatedMs:0};
  expect(fireTruckDue(base)).toBe(true);
  expect(fireTruckDue({...base,nonScriptFires:2})).toBe(false);
  expect(fireTruckDue({...base,nearest:false})).toBe(false);
  expect(fireTruckDue({...base,onDuty:1})).toBe(false);
  expect(fireTruckDue({...base,nowMs:35000})).toBe(false);
 });
 test('the nozzle turns a hundredth of a step at a time toward the fire\'s bearing off the heading, and sways ±0.15',()=>{
  // Fire straight to the truck's left (−x) with the truck facing +y: bearing atan2(1, 0) = π/2.
  let aim={yaw:0,pitch:0};
  for(let i=0;i<10;i++)aim=fireTruckAim(aim,{fire:{x:-10,y:0},car:{x:0,y:0},heading:0,timeStep:1,timeMs:1024});
  expect(aim.yaw).toBeCloseTo(.1,6);
  expect(aim.pitch).toBeCloseTo(.15,6);
  for(let i=0;i<1000;i++)aim=fireTruckAim(aim,{fire:{x:-10,y:0},car:{x:0,y:0},heading:0,timeStep:1,timeMs:0});
  expect(Math.abs(aim.yaw-Math.PI/2)).toBeLessThan(.01);
  expect(aim.pitch).toBe(0);
 });
});

test('emergency dispatch keeps the earlier slot when float distances tie',()=>{
 const manager=new NativeAccidentManager<AccidentPed>(),origin={x:2000,y:0,z:0};
 const first=ped(2001.00001,0),second=ped(2001,0);
 manager.report(first);manager.report(second);
 expect(manager.nearestFree(origin,false)?.ped).toBe(first);
 const fires=[first,second].map(p=>({active:true,script:false,beingExtinguished:false,position:p.position()}));
 expect(findNearestFire(fires,origin)).toBe(fires[0]);
});
