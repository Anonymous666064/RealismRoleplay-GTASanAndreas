import {expect,test} from 'vitest';
import type {ColModel} from '../src/assets/col';
import {objectWalkRoundFootprint,walkRoundObjectPoseChanged} from '../src/ped/nativeWalkRoundObject';

const surface={material:0,flags:0,brightness:0,light:0};
const object:ColModel={
 name:'fixture',id:0,version:3,flags:0,
 bounds:{min:[-1,-.5,-2],max:[1,.5,2],center:[0,0,0],radius:3},
 spheres:[],boxes:[],mesh:{positions:new Float32Array(),indices:new Uint32Array(),materials:new Uint8Array(),lights:new Uint8Array()},
 shadow:null,faceGroups:[],warnings:[],
};

test('a tipped object projects its longer upright axis into the walking plane',()=>{
 const turn=Math.SQRT1_2;
 const footprint=objectWalkRoundFootprint(object,{x:4,y:8,z:-3},{x:0,y:0,z:turn,w:turn},8)!;
 expect(footprint.center).toEqual({x:4,z:-3});
 expect(Math.abs(footprint.forward.x)).toBeCloseTo(1);
 expect(footprint.halfLength).toBeCloseTo(2);
 expect(footprint.halfWidth).toBeCloseTo(.5);
});

test('tall object routing uses the collision primitives at the ped’s height',()=>{
 const tall:ColModel={...object,bounds:{min:[0,0,0],max:[6,6,10],center:[3,3,5],radius:7},spheres:[
  {center:[1,2,1],radius:.4,surface},
  {center:[4,4,8],radius:1,surface},
 ]};
 const position={x:0,y:0,z:0},rotation={x:0,y:0,z:0,w:1};
 const footprint=objectWalkRoundFootprint(tall,position,rotation,1)!;
 expect(footprint.center).toEqual({x:1,z:-2});
 expect(footprint.halfLength).toBeCloseTo(.4);
 expect(footprint.halfWidth).toBeCloseTo(.4);
 expect(objectWalkRoundFootprint(tall,position,rotation,4)).toBeUndefined();
});

test('the detour accepts translations through a quarter unit and checks both orientation axes',()=>{
 const position={x:4,y:8,z:-3},rotation={x:0,y:Math.SQRT1_2,z:0,w:Math.SQRT1_2};
 expect(walkRoundObjectPoseChanged(position,rotation,{...position,y:8.25},rotation)).toBe(false);
 expect(walkRoundObjectPoseChanged(position,rotation,{...position,y:8.251},rotation)).toBe(true);
 // Post-multiply the cached 90° yaw by a local rotation about the specified axis.
 const turn=(axis:'x'|'y'|'z',degrees:number)=>{
  const angle=degrees*Math.PI/360,s=Math.sin(angle)*Math.SQRT1_2,c=Math.cos(angle)*Math.SQRT1_2;
  return axis==='x'?{x:s,y:c,z:-s,w:c}:axis==='y'?{x:0,y:c+s,z:0,w:c-s}:{x:s,y:c,z:s,w:c};
 };
 for(const axis of ['x','y','z'] as const){
  expect(walkRoundObjectPoseChanged(position,rotation,position,turn(axis,25))).toBe(false);
  expect(walkRoundObjectPoseChanged(position,rotation,position,turn(axis,27))).toBe(true);
 }
});
