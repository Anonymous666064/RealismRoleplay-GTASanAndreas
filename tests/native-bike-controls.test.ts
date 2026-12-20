import {expect,test} from 'vitest';
import {bikePedals,bikeSteerFraction,bikeSteeringAngle} from '../src/simulation/nativeBikeControls';
import {steerFraction} from '../src/simulation/nativeQuadSteer';

test('CBike::ProcessControlInputs steers in proportion to the raw steer; CAutomobile squares it',()=>{
 expect(bikeSteerFraction(.5)).toBe(.5);expect(bikeSteerFraction(-.5)).toBe(-.5);expect(bikeSteerFraction(1.2)).toBe(1);
 expect(steerFraction(.5)).toBe(.25);
});

test('the bike pedals: the opposite pedal brakes while rolling, reverse only from a standstill, no BMX burnout',()=>{
 const p=(accelerate:number,brake:number,forwardSpeed:number,bmx=false)=>bikePedals({accelerate,brake,forwardSpeed,bmx});
 // Rolling forward: S brakes; W drives.
 expect(p(0,255,.2)).toMatchObject({gas:0,brake:1});expect(p(255,0,.2)).toMatchObject({gas:1,brake:0});
 // Rolling back: W brakes; S drives back.
 expect(p(255,0,-.2)).toMatchObject({gas:0,brake:1});expect(p(0,255,-.2)).toMatchObject({gas:-1,brake:0});
 // At a standstill S reverses; both held past 150 is a burnout, but not on a BMX.
 expect(p(0,255,.005)).toMatchObject({gas:-1,brake:0});
 expect(p(200,200,0)).toMatchObject({burnout:true,gas:200/255,brake:200/255});
 expect(p(200,200,0,true)).toMatchObject({burnout:false,gas:0,brake:0});
 // The player's controls off: full brake, the handbrake, and the 0.28 cap.
 expect(bikePedals({accelerate:255,brake:0,forwardSpeed:.3,bmx:false,controlsDisabled:true})).toEqual({gas:0,brake:1,burnout:false,handbrake:true,speedCap:.28});
});

test('motorcycle steering matches iOS ARM64 captures for limited lock and return to centre',()=>{
 const base={requested:0,previous:0,lean:0,lock:.6108652949333191,velocityX:0,velocityY:0,forwardSpeed:.5,timeStep:1,
  player:true,frontContact:true,tarmacAdhesion:2.2,rearLoose:false,traction:1.8,speedSteer:1,slipSteer:1};
 const captures=[
  {input:{requested:-.022220605984330177,velocityX:-.1,timeStep:.25},angle:-.0023063041735440493},
  {input:{requested:.09456779807806015,lock:.4363323152065277,velocityX:.4,velocityY:-.1,timeStep:50/60,
   rearLoose:true,traction:1.2,speedSteer:.5},angle:.004577749874442816},
  {input:{previous:.25205308198928833,lock:.5235987901687622,velocityX:.001,forwardSpeed:.02,frontContact:false,
   rearLoose:true,traction:2,slipSteer:.5},angle:.241970956325531},
  {input:{requested:-.23924800753593445,lean:.25,velocityX:.4,forwardSpeed:.4,frontContact:false},angle:-.23924800753593445},
 ];
 for(const {input,angle} of captures)expect(bikeSteeringAngle({...base,...input})).toBe(angle);
});
