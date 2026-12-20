import {describe,expect,it,test} from 'vitest';
import {regroupInstruction,limitRadarPoint,radarNorth,radarPoint,radarRange} from '../src/ui/nativeRadar';

describe('CRadar::DrawMap range',()=>{
 it('shows 180 units on foot and widens from 180 to 350 with vehicle speed',()=>{
  expect(radarRange({inVehicle:false})).toBe(180);
  expect(radarRange({inVehicle:true,speed:.2})).toBe(180);
  expect(radarRange({inVehicle:true,speed:.6})).toBeCloseTo(265,6);
  expect(radarRange({inVehicle:true,speed:1})).toBe(350);
 });
 it('scales with altitude in a plane',()=>{
  expect(radarRange({inVehicle:true,plane:true,altitude:10})).toBe(340);
  expect(radarRange({inVehicle:true,plane:true,altitude:500})).toBe(350);
 });
});
describe('radar space',()=>{
 it('puts what the camera faces at the top and north on the rim',()=>{
  // Looking north (heading pi): a point 90 units north is halfway up, east is right.
  const north=radarPoint({x:0,z:-90},Math.PI,180),east=radarPoint({x:90,z:0},Math.PI,180);
  expect(north.u).toBeCloseTo(0,9);expect(north.v).toBeCloseTo(.5,9);expect(east.u).toBeCloseTo(.5,9);expect(east.v).toBeCloseTo(0,9);
  // Looking east (heading pi/2): north is on the left of the rim.
  const n=radarNorth(Math.PI/2,180);expect(n.u).toBeCloseTo(-1,9);expect(n.v).toBeCloseTo(0,9);
  expect(Math.hypot(...Object.values(limitRadarPoint({u:3,v:4})))).toBeCloseTo(1,9);
 });
});

import {blipAlpha} from '../src/ui/NativeMap';
test('CRadar::CalculateBlipAlpha fades with radar distance to no less than 70, wrapping past 6 as the unsigned does',()=>{
 expect([blipAlpha(0),blipAlpha(1),blipAlpha(3),blipAlpha(5)]).toEqual([255,213,128,70]);
 // 255 - 297 as an unsigned, kept to its low byte.
 expect(blipAlpha(7)).toBe(214);
});

import {displayThisBlip} from '../src/ui/NativeMap';
test('CRadar::DisplayThisBlip indoors keeps only traces and the centre, north, waypoint, casino, school and cash sprites',()=>{
 for(const sprite of [0,2,4,25,36,41,44,52])expect(displayThisBlip(sprite,true)).toBe(true);
 for(const sprite of [5,10,20,63])expect(displayThisBlip(sprite,true)).toBe(false);
 expect(displayThisBlip(10,false)).toBe(true);
});

test('remote mode keeps the on-foot radar range even in a fast or high occupied vehicle',()=>{
 expect(radarRange({inVehicle:true,speed:1,remote:true})).toBe(180);
 expect(radarRange({inVehicle:true,plane:true,altitude:700,remote:true})).toBe(180);
});

test('regroup directions follow the marked, held rider and the script release box',()=>{
 const home={x:2493,z:1670},rider={x:2052.52,z:1615.9,friendly:true,waitingRider:true};
 expect(regroupInstruction('INTRO2J',[rider],home,true)).toBe('Meet Ryder at the blue marker (445\u00a0m).');
 expect(regroupInstruction('INTRO2J',[rider],home,false)).toBe('Ryder is waiting 445\u00a0m away. Check the map.');
 expect(regroupInstruction('INTRO2G',[rider],{x:rider.x+215,z:rider.z},true)).toBe('Meet Sweet at the blue marker (215\u00a0m).');
 // Diagonal distance can exceed 130 m while the rider is inside the script's square.
 expect(regroupInstruction('INTRO2G',[rider],{x:rider.x+130,z:rider.z-130},true)).toBeUndefined();
 expect(regroupInstruction('INTRO2J',[{...rider,waitingRider:false}],home,true)).toBeUndefined();
 expect(regroupInstruction('INTRO2J',[{...rider,friendly:false}],home,true)).toBeUndefined();
 expect(regroupInstruction('INTRO2J',[],home,true)).toBeUndefined();
 expect(regroupInstruction('INTRO2K',[rider],home,true)).toBeUndefined();
});

test('the touch chase distinguishes an overtaken rider from one the player must catch',()=>{
 // First straight in the compact replay. The player has passed Sweet.
 const player={x:1345,z:1148},sweet={friendly:true,waitingRider:false,x:1263,z:1148};
 const east=Math.PI/2;
 expect(regroupInstruction('INTRO2G',[sweet],player,true,east)).toBe('Sweet is behind you. Stay close.');
 expect(regroupInstruction('INTRO2J',[sweet],player,false,-east)).toBe('Ryder is ahead. Catch up.');
 // Turning across the road and the six-second brief lingering inside the
 // script's 60 × 60 half extents both use the normal script text.
 expect(regroupInstruction('INTRO2G',[sweet],player,true,0)).toBeUndefined();
 expect(regroupInstruction('INTRO2G',[sweet],{x:1323,z:1208},true,east)).toBeUndefined();
 expect(regroupInstruction('INTRO2G',[{...sweet,friendly:false}],player,true,east)).toBeUndefined();
 expect(regroupInstruction('INTRO2G',[{x:1263,z:1148,friendly:true}],player,true,east)).toBeUndefined();
 expect(regroupInstruction('INTRO2K',[sweet],player,true,east)).toBeUndefined();
 expect(regroupInstruction('INTRO2G',[sweet],player,true)).toBeUndefined();
 expect(regroupInstruction('INTRO2G',[{...sweet,waitingRider:true,x:1130}],player,true,east))
  .toBe('Meet Sweet at the blue marker (215\u00a0m).');
});
