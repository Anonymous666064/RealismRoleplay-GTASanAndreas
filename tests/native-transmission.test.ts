import {expect,test} from 'vitest';
import {readFileSync} from 'node:fs';
import {readHandling} from '../src/assets/handling';
import {prepareHandling} from '../src/simulation/nativeHandling';
import {stepNativeBikeTransmission,stepNativeTransmission,type TransmissionInput} from '../src/simulation/nativeTransmission';
const handling=()=>prepareHandling(readHandling('DIAGNOSTIC 1200 2400 0 0 0 0 75 .8 .9 .5 5 180 24 10 R P 8 .6 0 35 1.2 .15 .02 .3 -.2 .55 .1 .25 .7 12345 0 0 1 2 3').records[0],0);
const input:TransmissionInput={velocity:0,throttle:1,timeStep:1,hasDriveWheelContact:true};
test('drive increment follows gear boost, throttle and native timestep independently of mass forces',()=>{
  const h=handling();expect(stepNativeTransmission(h,{gear:1},input).acceleration).toBeCloseTo(.003072,8);
  expect(stepNativeTransmission(h,{gear:1},{...input,throttle:.5,timeStep:.5}).acceleration).toBeCloseTo(.000768,8);
  expect(stepNativeTransmission(h,{gear:0},{...input,velocity:-.02,throttle:-1}).acceleration).toBeCloseTo(-.003456,8);
  h.values.handlingFlags=3;expect(stepNativeTransmission(h,{gear:1},input).acceleration).toBeCloseTo(.004608,8);
  h.values.handlingFlags=2;expect(stepNativeTransmission(h,{gear:1},input).acceleration).toBeCloseTo(.00384,8);
  h.values.gears=1;expect(stepNativeTransmission(h,{gear:0},{...input,velocity:-.02,throttle:-1}).acceleration).toBeCloseTo(-.000768,8);
});
test('forward and reverse selection respects throttle direction and exact shift boundaries',()=>{
  const h=handling();expect(stepNativeTransmission(h,{gear:0},input).state.gear).toBe(1);
  expect(stepNativeTransmission(h,{gear:1},{...input,velocity:-.02,throttle:-1}).state.gear).toBe(0);
  expect(stepNativeTransmission(h,{gear:1},{...input,velocity:-.02}).state.gear).toBe(1);
  const up=h.gears[1].changeUpVelocity;expect(stepNativeTransmission(h,{gear:1},{...input,velocity:up}).state.gear).toBe(1);
  expect(stepNativeTransmission(h,{gear:1},{...input,velocity:up+.001}).state.gear).toBe(2);
  const down=h.gears[3].changeDownVelocity;expect(stepNativeTransmission(h,{gear:3},{...input,velocity:down}).state.gear).toBe(3);
  expect(stepNativeTransmission(h,{gear:3},{...input,velocity:down-.001}).state.gear).toBe(2);
});
test('multi-gear shifts omit inertia and cheat effects for the remainder of that call',()=>{
  const h=handling(),prior={gear:1,inertia:{ratio:.2,smoothing:.3}},before=structuredClone(prior);
  const result=stepNativeTransmission(h,prior,{...input,velocity:.5,cheat:'nitros'});
  expect(result.shifts).toBe(2);expect(result.state.gear).toBe(3);expect(prior).toEqual(before);
  expect(result.state.inertia).toEqual({ratio:Math.fround(.2),smoothing:Math.fround(.3)});
  expect(result.acceleration).toBe(stepNativeTransmission(h,{gear:3},{...input,velocity:.5}).acceleration);
});
test('ground contact smooths inertia while airborne updates memory without damping this increment',()=>{
  const h=handling(),prior={gear:1,inertia:{ratio:0,smoothing:1}};
  const grounded=stepNativeTransmission(h,prior,input);
  expect(grounded.state.inertia!.smoothing).toBeCloseTo(.865,6);expect(grounded.acceleration).toBeCloseTo(.003072*.865,8);
  const next=stepNativeTransmission(h,grounded.state,input);expect(next.acceleration).toBeGreaterThan(grounded.acceleration);
  const airborne=stepNativeTransmission(h,prior,{...input,hasDriveWheelContact:false});
  expect(airborne.state.inertia!.ratio).toBeCloseTo(.01,7);expect(airborne.state.inertia!.smoothing).toBe(Math.fround(.1));
  expect(airborne.acceleration).toBe(stepNativeTransmission(h,{gear:1},input).acceleration);expect(prior.inertia).toEqual({ratio:0,smoothing:1});
});
test('unshifted modifiers, global speed bounds and per-gear taper remain separate',()=>{
  const h=handling(),plain=stepNativeTransmission(h,{gear:1},input).acceleration;
  expect(stepNativeTransmission(h,{gear:1},{...input,cheat:'perfect'}).acceleration).toBeCloseTo(plain*1.2,8);
  expect(stepNativeTransmission(h,{gear:1},{...input,cheat:'nitros'}).acceleration).toBeCloseTo(plain*2,8);
  for(const velocity of [h.values.maxVelocity+.01,h.maxReverseVelocity-.01]){
    const result=stepNativeTransmission(h,{gear:2}, {...input,velocity});expect(result.acceleration).toBe(0);expect(result.state.gear).toBe(2);expect(result.shifts).toBe(0);
  }
  // Isolate the taper branch with a diagnostic gear max below its shift threshold.
  h.gears[1].maxVelocity=.1;
  expect(stepNativeTransmission(h,{gear:1},{...input,velocity:.125}).acceleration).toBeCloseTo(plain*.5,7);
  expect(stepNativeTransmission(h,{gear:1},{...input,velocity:.16}).acceleration).toBe(0);
});
test('invalid numeric and inertia inputs fail without partially committing transmission state',()=>{
  const h=handling(),prior={gear:1,inertia:{ratio:0,smoothing:1}},before=structuredClone(prior);
  for(const bad of [{velocity:NaN},{throttle:2},{timeStep:4},{timeStep:-1}])expect(()=>stepNativeTransmission(h,prior,{...input,...bad})).toThrow();
  expect(()=>stepNativeTransmission(h,{gear:6},input)).toThrow(/gear/);
  h.values.engineInertia=0;expect(()=>stepNativeTransmission(h,prior,{...input,hasDriveWheelContact:false})).toThrow(/inertia/);
  expect(prior).toEqual(before);
});

test('motorcycle gears and drive increments match iOS ARM64 float32 captures',()=>{
 const {records}=readHandling(readFileSync('public/play/world/files/vehicles/handling.cfg','utf8'));
 const captures=[
  {id:162,gear:4,velocity:.7437935471534729,throttle:1,timeStep:.5,cheat:'perfect',resultGear:4,acceleration:.0011400000657886267},
  {id:162,gear:3,velocity:-.05,throttle:.6290730237960815,timeStep:3,cheat:'nitros',resultGear:1,acceleration:.01207820139825344},
  {id:162,gear:0,velocity:-.05,throttle:-.58,timeStep:1,cheat:'nitros',resultGear:0,acceleration:-.008351999334990978},
  {id:162,gear:5,velocity:.9786680936813354,throttle:1,timeStep:50/30,cheat:'nitros',resultGear:5,acceleration:0},
  {id:166,gear:2,velocity:.12496975064277649,throttle:.82,timeStep:.5,cheat:'perfect',resultGear:2,acceleration:.003070079954341054},
 ] as const;
 for(const {id,gear,resultGear,acceleration,...input} of captures){
  const h=prepareHandling(records[id],id);
  const result=stepNativeBikeTransmission(h,gear,input);
  expect(result.state.gear).toBe(resultGear);
  expect(result.acceleration).toBe(acceleration);
 }
});

test('bicycles shift and apply throttle like the mobile gearbox',()=>{
 const {records}=readHandling(readFileSync('public/play/world/files/vehicles/handling.cfg','utf8'));
 // scripts/research/bicycle-transmission.py runs the mobile function on
 // these handling records. BMX and CHOPPERB agree for this set of speeds.
 const captures=[
  // initial gear, speed, throttle, step, BMX gear and drive, MTB gear and drive
  [1,0,1,50/60,1,.0019200000679120421,1,.003333332948386669],
  [1,0,6/255,50/60,1,.00004517647175816819,1,.0000784313670010306],
  [1,.15,.5,50/60,2,.000645000021904707,2,.0009259257349185646],
  [1,.28,1,1,4,.0006839999696239829,2,.0022222218103706837],
  [1,.395,1,50/60,5,.00048000001697801054,3,.0009629628621041775],
  [4,0,1,1,1,.0023040000814944506,1,.003999999724328518],
  [1,-.023,-1,50/60,0,-.00215999991632998,0,-.0029999997932463884],
  [0,.01,1,50/30,1,.0038400001358240843,1,.006666665896773338],
  [3,.52,1,.5,3,0,4,.0003999999607913196],
 ] as const;
 for(const id of [171,172,173]){
  const bike=prepareHandling(records[id],id);
  for(const [gear,velocity,throttle,timeStep,g,a,mtbGear,mtbDrive] of captures){
   const result=stepNativeBikeTransmission(bike,gear,{velocity,throttle,timeStep});
   expect([result.state.gear,result.acceleration],bike.name+' at '+velocity).toEqual(bike.name==='MTB'?[mtbGear,mtbDrive]:[g,a]);
  }
 }
});
