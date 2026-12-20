import {Quaternion,Vector3} from 'three';
import {expect,test} from 'vitest';
import {parkingOnApproachSide,parkingStep} from '../src/vehicle/nativeParking';
import {WorldTraffic} from '../src/simulation/WorldTraffic';

test('perpendicular parking targets the street until it reaches the entrance line',()=>{
  const street=[-538.375,284.5,1] as const,spot=[-538.375,301.75,1.375] as const;
  expect(parkingStep('perpendicular','approach',street,spot,{x:-532.375,y:302.75,z:2.375}))
    .toEqual({target:{x:street[0],y:street[1]},phase:'approach'});
  expect(parkingStep('perpendicular','approach',street,spot,{x:-536.625,y:302.739990234375,z:2.375}))
    .toEqual({target:{x:spot[0],y:spot[1]},phase:'final'});
  expect(parkingStep('perpendicular','final',street,spot,{x:-536.375,y:301.75,z:2.375}).phase).toBe('final');
  expect(parkingStep('perpendicular','final',street,spot,{x:-536.5,y:301.75,z:2.375}).phase).toBe('parked');
});

test('parallel parking approaches one unit beyond the bay before steering to the actual spot',()=>{
  const street=[641.625,-577.5,15.125] as const,spot=[636.75,-577.5,15.125] as const;
  expect(parkingStep('parallel','approach',street,spot,{x:638.75,y:-575.489990234375,z:16.125}))
    .toEqual({target:{x:635.75,y:-577.5},phase:'final'});
  expect(parkingStep('parallel','final',street,spot,{x:636.75,y:-577.5,z:16.125}))
    .toEqual({target:{x:636.75,y:-577.5},phase:'parked'});
  expect(parkingOnApproachSide('parallel',street,spot,{x:641,y:-575,z:16}, {x:-1,y:0,z:0})).toBe(true);
  expect(parkingOnApproachSide('parallel',street,spot,{x:641,y:-580,z:16}, {x:-1,y:0,z:0})).toBe(false);
  expect(parkingOnApproachSide('perpendicular',street,spot,{x:638,y:-575,z:16}, {x:-1,y:0,z:0})).toBe(true);
  expect(parkingOnApproachSide('perpendicular',street,spot,{x:631,y:-575,z:16}, {x:-1,y:0,z:0})).toBe(false);
});

test('ambient bays are gated by active script and traffic maneuvers until they stop',()=>{
  let scriptParking=false;
  const other={car:{disposed:false},parking:{phase:'stopping'}};
  const traffic=Object.assign(Object.create(WorldTraffic.prototype),{
    scriptParkingActive:()=>scriptParking,drivers:[other],parkingSpotFree:()=>true,
    parkingCenter:new Vector3(),parkingRotation:new Quaternion(),
  });
  const car={modelId:400,assets:{vehicle:{type:'car'}},car:{body:{
    rotation:()=>({x:0,y:0,z:0,w:1}),translation:()=>({x:0,y:0,z:0}),
  }}};
  const link={from:{position:[0,-10,0]},to:{position:[4,-10,0]}};
  const available=()=>traffic.parkingAvailability({car},link,'perpendicular').available;
  expect(available()).toBe(true);
  scriptParking=true;expect(available()).toBe(false);
  scriptParking=false;other.parking.phase='final';expect(available()).toBe(false);
  other.car.disposed=true;expect(available()).toBe(true);
});
