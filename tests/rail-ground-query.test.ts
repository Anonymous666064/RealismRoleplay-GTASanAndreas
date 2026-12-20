import {afterEach,beforeAll,expect,test,vi} from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import type {ColModel} from '../src/assets/col';
import type {IplInstance} from '../src/assets/ipl';
import {placementMatrix} from '../src/assets/placement';
import {installNativeCollision} from '../src/simulation/nativeCollision';
import type {InstalledCollisionSource} from '../src/simulation/nativeScene';
import {RailGroundQuery,type RailGroundContact} from '../src/simulation/railGroundQuery';
import {NativeTrainCarriage} from '../src/simulation/nativeTrain';

let world:RAPIER.World;
beforeAll(async()=>{await RAPIER.init();});
afterEach(()=>world?.free());

function setup(){
  world=new RAPIER.World({x:0,y:0,z:0});
  const placement:IplInstance={modelId:1,modelName:'road',instanceType:0,interior:0,position:[10,20,5],rotation:[0,0,0,1],lodIndex:-1};
  const model:ColModel={name:'road',id:1,version:3,flags:0,bounds:{min:[0,0,0],max:[8,8,6],center:[4,4,3],radius:7},
    spheres:[],boxes:[],mesh:{positions:new Float32Array([0,0,0,8,0,2,0,8,0,8,8,2,0,0,4,8,0,6,0,8,4]),
      indices:new Uint32Array([0,1,2,1,3,2,4,5,6]),materials:new Uint8Array(3),lights:new Uint8Array([0x2c,0,0x60])},shadow:null,faceGroups:[],warnings:[]};
  const {body,sources}=installNativeCollision(world,model,placement);
  const ground=new RailGroundQuery(world), records=new Map<number,InstalledCollisionSource>();
  const matrix=placementMatrix(placement);
  sources.forEach((source,handle)=>records.set(handle,{modelName:'road',placement,source,matrix,entityKind:'building'}));
  ground.sources=records;
  const prop=world.createCollider(RAPIER.ColliderDesc.cuboid(1,.2,1).setTranslation(11,6.5,-21));
  records.set(prop.handle,{modelName:'prop',placement,matrix,entityKind:'object',
    source:{kind:'box',index:0,surface:{material:0,flags:0,brightness:0,light:0}}});
  world.step();
  return {ground,body,records};
}

test('a cached triangle keeps its road deck through a wider probe, even on a collider with two decks',()=>{
  const {ground}=setup();
  const lower:RailGroundContact={height:0},upper:RailGroundContact={height:0};
  expect(ground.world(lower,11,21,7.5,3)).toBeCloseTo(5.25,5);
  expect(ground.world(upper,12,21,20,3)).toBeCloseTo(9.5,5);
  expect(ground.cached(lower,12,21,20,3)).toBeCloseTo(5.5,5);
  expect(ground.cached(lower,17,27,20,3)).toBeUndefined();
  expect(lower.polygon).toBeUndefined();
  expect(ground.world(lower,17,27,20,3)).toBeCloseTo(6.75,5);
});

test('rail probe drops cached geometry once its collision is disabled or replaced',()=>{
  const {ground,body,records}=setup();
  const contact:RailGroundContact={height:0};
  expect(ground.world(contact,11,21,7.5,3)).toBeCloseTo(5.25,5);
  body.setEnabled(false);
  expect(ground.cached(contact,11,21,7.5,3)).toBeUndefined();
  body.setEnabled(true);
  world.step();
  expect(ground.world(contact,11,21,7.5,3)).toBeCloseTo(5.25,5);
  records.clear();
  expect(ground.cached(contact,11,21,7.5,3)).toBeUndefined();
  expect(ground.world(contact,11,21,7.5,3)).toBeUndefined();
});

test('trains share node colours, retry streamed misses and blend their forward segment as in iOS',()=>{
  const {ground,body,records}=setup();
  const casts=vi.spyOn(world,'castRayAndGetNormal');
  const lower={x:11,y:21,z:5.5,distance:0},upper={x:12,y:21,z:10,distance:10};
  const track={nodes:[lower,upper,{x:18,y:25,z:8,distance:20}],totalLength:30};
  const train=new NativeTrainCarriage({model:537,boxLength:3.5,boxMinZ:-1,suspensionLowerLimit:0});
  const advance=(night:number)=>train.processControl([track],1,60000,3,undefined,{night,lightAt:ground.lightAtTrainNode});

  ground.beginTrainLightingStep(records);
  expect(ground.lightAtTrainNode(lower)).toBe(0x2c); // The higher prop is excluded.
  body.setEnabled(false);
  world.step();
  advance(0);
  expect(train.contactSurfaceBrightness).toBe(0.35333335399627686);
  expect(casts).toHaveBeenCalledTimes(2);
  body.setEnabled(true);
  world.step();
  advance(0);
  expect(casts).toHaveBeenCalledTimes(2);

  ground.beginTrainLightingStep(records);
  advance(.25);
  expect(train.contactSurfaceBrightness).toBe(0.22333335876464844);
  expect(casts).toHaveBeenCalledTimes(3);
  ground.beginTrainLightingStep();
  advance(1);
  expect(train.contactSurfaceBrightness).toBe(0.1133333295583725);
  expect(casts).toHaveBeenCalledTimes(3);
});
