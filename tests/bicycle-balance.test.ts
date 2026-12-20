import {readFileSync} from 'node:fs';
import {expect,test} from 'vitest';
import {readHandling} from '../src/assets/handling';
import {readBikeHandling} from '../src/assets/bikeHandling';
import {
 bicycleBalanceImpulse,bicycleHeadingRate,bicycleLeanImpulse,bicycleMassShift,bicycleOverPivot,bicycleRoadDirection,bicycleWheelieYaw,
} from '../src/simulation/nativeBicycleBalance';

const handling=readHandling(readFileSync('public/play/world/files/vehicles/handling.cfg','utf8'));
const bmx=readBikeHandling(handling.supplements).get('BMX')!;

test('body weight follows the asymmetric BMX handling offsets',()=>{
 expect(bicycleMassShift(bmx,1)).toBeCloseTo(.35);
 expect(bicycleMassShift(bmx,-.5)).toBeCloseTo(-.15);
 expect(bicycleMassShift(bmx,0)).toBe(0);
});

test('brakes inhibit the rearward push on the road, and forward lean can pitch the bike in flight',()=>{
 const push=(lean:number,gas:number,brake=0,handbrake=false,grounded=true,speed=8)=>
  bicycleLeanImpulse(bmx,lean,speed,gas,brake,handbrake,grounded,.02);
 expect(push(-1,1)).toBeCloseTo(.45);
 expect(push(-1,0)).toBeCloseTo(.225);
 expect(push(-1,1,0,false,true,2.5)).toBeCloseTo(.225);
 expect(push(-1,1,0,false,true,0)).toBe(0);
 expect(push(-1,1,.01)).toBe(0);
 expect(push(-1,1,0,true)).toBe(0);
 expect(push(1,0)).toBe(0);
 expect(push(1,0,0,false,false)).toBeCloseTo(-2.5);
 expect(push(-1,1,1,true,false)).toBeCloseTo(.45);
});

test('balance correction tapers off beyond each handling target and scales with riding skill',()=>{
 const impulse=(error:number,rear=true,skill=0)=>bicycleBalanceImpulse(error,rear,1,10,skill,.02);
 expect(impulse(.15)).toBeCloseTo(.375);
 expect(impulse(.25)).toBeCloseTo(.125);
 expect(impulse(.31)).toBe(0);
 expect(impulse(-.1)).toBeCloseTo(-.1);
 expect(impulse(-.14)).toBeCloseTo(0);
 expect(impulse(-.1,false)).toBeCloseTo(-.25);
 expect(impulse(-.2,false)).toBeCloseTo(-.25);
 expect(impulse(-.31,false)).toBe(0);
 expect(impulse(.1,true,1)).toBeCloseTo(.325);
 expect(impulse(.1,true,2)).toBeCloseTo(.325);
});

test('a tilted bicycle drives and slows along the road tangent',()=>{
 const d=bicycleRoadDirection({x:0,y:.8,z:-.6},{x:0,y:.8,z:.6},{x:0,y:0,z:0});
 expect(d.y).toBeCloseTo(.6);
 expect(d.z).toBeCloseTo(-.8);
 expect(Math.hypot(d.x,d.y,d.z)).toBeCloseTo(1);
 const up={x:0,y:1,z:0};
 expect(bicycleRoadDirection(up,up,{x:-7,y:-1,z:0})).toEqual({x:-1,y:0,z:0});
 expect(bicycleRoadDirection(up,up,up)).toEqual({x:0,y:0,z:0});
});

test('overbalancing distinguishes front and back pivots from recoverable lifts',()=>{
 for(const side of [-1,1]){
  expect(bicycleOverPivot(-side*.8,.6,side*.5,-.2)).toBe(false);
  expect(bicycleOverPivot(-side*.99,Math.sqrt(1-.99**2),side*.5,-.2)).toBe(true);
  expect(bicycleOverPivot(side*.99,Math.sqrt(1-.99**2),side*.5,-.2)).toBe(false);
 }
});

test('rear wheel steering adds a small yaw impulse to the existing turn',()=>{
 expect(bicycleWheelieYaw(.3,.2,bmx.wheelieSteer,.02)).toBeCloseTo(.335);
 expect(bicycleWheelieYaw(.3,-.2,bmx.wheelieSteer,.02)).toBeCloseTo(.265);
 expect(bicycleWheelieYaw(.3,0,bmx.wheelieSteer,.02)).toBe(.3);
});

test('a pitched frame keeps genuine spin independently of its roll rate',()=>{
 for(const pitch of [-.95,-.6,0,.55,.95])for(const heading of [0,1,2.9]){
  const forward={x:Math.cos(pitch)*Math.sin(heading),y:Math.sin(pitch),z:-Math.cos(pitch)*Math.cos(heading)};
  for(const roll of [-5,0,5])for(const spin of [-3,0,3]){
   const angular={x:forward.x*roll,y:spin+forward.y*roll,z:forward.z*roll};
   expect(bicycleHeadingRate(forward,angular)).toBeCloseTo(spin,8);
  }
 }
});

test('a bike balanced on end cannot amplify an impact into unlimited spin',()=>{
 const impact={x:1,y:0,z:0};
 for(const x of [0,.0001,.01,.1,.25,.5]){
  const rate=bicycleHeadingRate({x,y:Math.sqrt(1-x*x),z:0},impact);
  expect(Math.abs(rate)).toBeLessThanOrEqual(2);
  if(!x)expect(rate).toBe(0);
 }
});

test('a new impact cannot be magnified into steering by a steep bicycle pitch',()=>{
 for(const pitch of [-1.55,-1,-.8,0,.8,1,1.55]){
  const forward={x:Math.cos(pitch),y:Math.sin(pitch),z:0};
  const prior={x:forward.x*1.5,y:-.6+forward.y*1.5,z:0};
  const start=bicycleHeadingRate(forward,prior);
  for(const impulse of [{x:0,y:1,z:0},{x:1,y:0,z:0},forward,{x:forward.y,y:-forward.x,z:0}]){
   const after={x:prior.x+impulse.x,y:prior.y+impulse.y,z:0};
   const delta=bicycleHeadingRate(forward,after,prior)-start;
   expect(Math.abs(delta)).toBeLessThanOrEqual(1+1e-8);
   if(impulse===forward)expect(delta).toBeCloseTo(0,8);
   if(!pitch)expect(delta).toBeCloseTo(impulse.y,8);
  }
  expect(bicycleHeadingRate(forward,prior,prior)).toBeCloseTo(start,8);
 }
});
