import {readFileSync} from 'node:fs';
import {Matrix4} from 'three';
import {expect,test,vi} from 'vitest';
import {readFurnitureCatalog} from '../src/assets/furniture';
import {OBJECT_MISSION,OBJECT_MISSION2,OBJECT_TEMPORARY} from '../src/engine/ScmObjects';
import {ScmMission,type ScmMissionWorld} from '../src/simulation/ScmMission';
import {NativeInteriorRoom} from '../src/simulation/nativeInteriorRoom';
import type {EntryExit} from '../src/world/nativeEntryExits';

const script=new Uint8Array(readFileSync('public/play/world/files/scripts/main.scm'));
const subgroup=readFurnitureCatalog('GROUP: FIXTURE\nSUBGROUP: LOOT 1 1 1 1 0 0 1\nITEM: sample 0 0 100 0').get('FIXTURE')!.get('LOOT')!;
const item=subgroup.items[0];
const street=[0,0,1,1] as const;
const door=[10,10,11,11] as const;
const sameDoor=[10,10+1e-8,11,11] as const;
const nextDoor=[10,10.25,11,11] as const;
const makeRoom=(identity='fixture-house',type=2)=>new NativeInteriorRoom({type,groupId:1,position:[20,50,75],rotation:90,
 width:8,depth:6,height:4,door:4,seed:0,status:0,doorRanges:[[-1,-1],[-1,-1],[-1,-1]],windowRanges:[[-1,-1],[-1,-1],[-1,-1]],
 exclusions:[[-1,-1,-1,-1],[-1,-1,-1,-1],[-1,-1,-1,-1]]},new Matrix4(),identity);

function setup(overrides:Partial<ScmMissionWorld>={}){
 const mission=new ScmMission(script,{infoLabels:['TEST'],population:[]} as any,{
  objectModelBounds:()=>({min:{x:-.25,y:-.25,z:-.25},max:{x:.25,y:.25,z:.25}}),
  ...overrides,
 } as any);
 const game=mission.runtime.game,objects=game.objects;
 const transfer=(area:number,rect:EntryExit['rect'])=>{
  game.currentArea=area;
  mission.finishInteriorLootTransfer(area,rect);
 };
 const place=(room:NativeInteriorRoom,x=3)=>mission.placeInteriorLoot(room,subgroup,item,{x,y:3,lift:0,turn:0},()=>0);
 const carry=(handle:number)=>{objects.at(handle).heldBy={ped:1,offset:{x:0,y:0,z:0},node:0,flags:0,rotation:0};};
 transfer(8,door);
 return {mission,objects,place,transfer,carry};
}

test('taking one prop through the outside door suppresses only that slot after the Boxville removes the object',()=>{
 const {mission,objects,place,transfer,carry}=setup(),room=makeRoom();
 const carried=place(room)!,leftover=place(room,5)!;
 carry(carried);
 transfer(0,street);
 mission.retireInteriorLoot();
 expect(objects.at(carried)).toMatchObject({areaCode:0,objectType:OBJECT_TEMPORARY});
 expect(objects.exists(leftover)).toBe(false);
 objects.remove(carried);

 transfer(8,sameDoor);
 const revisited=makeRoom();
 expect(place(revisited)).toBeUndefined();
 expect(revisited.tileAt(3,3)).toBe(0);
 expect(place(revisited,5)).toBeGreaterThan(leftover);
 expect(place(makeRoom('other room'))).toBeGreaterThan(leftover);

 transfer(8,nextDoor);
 mission.retireInteriorLoot();
 expect(place(makeRoom())).toBeGreaterThan(leftover);
});

test('pickup and drop within the house allow the prop to be placed again on a later visit',()=>{
 const {mission,objects,place,transfer,carry}=setup();
 const handle=place(makeRoom())!;
 carry(handle);
 delete objects.at(handle).heldBy;
 transfer(0,street);
 mission.retireInteriorLoot();
 expect(objects.exists(handle)).toBe(false);
 transfer(8,door);
 expect(place(makeRoom())).toBeGreaterThan(handle);
});

test('bringing the same prop back clears the stolen slot and lets the new room retire the returned object',()=>{
 const {mission,objects,place,transfer,carry}=setup();
 const handle=place(makeRoom())!;
 carry(handle);
 transfer(0,street);
 mission.retireInteriorLoot();
 transfer(8,door);
 const revisited=makeRoom();
 expect(objects.at(handle).areaCode).toBe(8);
 expect(place(revisited)).toBeUndefined();
 expect(objects.handles).toEqual([handle]);
 delete objects.at(handle).heldBy;
 transfer(0,street);
 mission.retireInteriorLoot();
 expect(objects.exists(handle)).toBe(false);
 transfer(8,door);
 expect(place(makeRoom())).toBeGreaterThan(handle);
});

test.each([OBJECT_MISSION,OBJECT_MISSION2])('mission object type %i changes area without marking its slot stolen',type=>{
 const {mission,objects,place,transfer,carry}=setup();
 const handle=place(makeRoom())!;
 objects.at(handle).objectType=type;
 carry(handle);
 transfer(0,street);
 mission.retireInteriorLoot();
 expect(objects.at(handle)).toMatchObject({areaCode:0,objectType:type});
 objects.remove(handle);
 transfer(8,door);
 expect(place(makeRoom())).toBeGreaterThan(handle);
});

test('burglary rooms furnish automatically when both models are ready and keep a stable slot on return',()=>{
 const cabinet={min:{x:-.5,y:-.3,z:0},max:{x:.5,y:.5,z:1.05}};
 const microwave={min:{x:-.2,y:-.2,z:-.15},max:{x:.2,y:.2,z:.15}};
 let ready=false;
 const bounds=vi.fn((model:number|string)=>model==='cj_kitch2_m'?cabinet:ready?microwave:undefined);
 const {mission,objects,transfer,carry}=setup({objectModelBounds:bounds,groundLevel:()=>73});
 const room=makeRoom('kitchen',4);
 mission.updateInteriorFurnishings([room],false);
 expect(bounds).not.toHaveBeenCalled();
 mission.updateInteriorFurnishings([room],true);
 expect(bounds).toHaveBeenCalledTimes(2);
 expect(objects.count).toBe(0);
 ready=true;
 mission.updateInteriorFurnishings([room],true);
 expect(objects.count).toBe(2);
 const [counter,loot]=objects.all;
 expect(counter).toMatchObject({model:'cj_kitch2_m',areaCode:8,interiorFixture:true,isStatic:true,dontApplySpeed:true});
 expect(loot).toMatchObject({model:'cj_microwave1',areaCode:8,stealable:true});
 expect(loot.position.z+microwave.min.z).toBeCloseTo(counter.position.z+cabinet.max.z,6);
 expect(room.tileAt(0,5)).toBe(5);
 bounds.mockClear();
 mission.updateInteriorFurnishings([room],true);
 expect(bounds).not.toHaveBeenCalled();
 expect(objects.count).toBe(2);

 carry(loot.handle);
 transfer(0,street);
 mission.updateInteriorFurnishings(undefined,false);
 expect(objects.handles).toEqual([loot.handle]);
 objects.remove(loot.handle);
 transfer(8,door);
 mission.updateInteriorFurnishings([makeRoom('kitchen',4)],true);
 expect(objects.all).toMatchObject([{model:counter.model,position:counter.position,interiorFixture:true}]);
});

test('living spaces wait for bounds, keep a clear aisle and retain a stolen television slot',()=>{
 let ready=false;
 const {mission,objects,transfer,carry}=setup({groundLevel:()=>73,objectModelBounds:model=>
  !ready&&model==='med_tv_1'?undefined:{min:{x:-.5,y:-.5,z:-.1},max:{x:1.5,y:.5,z:.8}}});
 const rooms=[makeRoom('lounge'),makeRoom('bedroom',3)];
 mission.updateInteriorFurnishings(rooms,true);
 expect(objects.all.map(o=>o.model)).toEqual(['med_bed_1','med_cabinet_1']);
 ready=true;
 mission.updateInteriorFurnishings(rooms,true);
 mission.updateInteriorFurnishings(rooms,true);
 expect(objects.count).toBe(5);
 const [stand,tv,couch]=objects.all.slice(2);
 expect(tv).toMatchObject({model:'med_tv_1',stealable:true});
 expect(tv.position.z-stand.position.z).toBeCloseTo(.9,5);
 expect(Math.abs(couch.position.y-stand.position.y)).toBeCloseTo(7);
 carry(tv.handle);transfer(0,street);
 mission.updateInteriorFurnishings(undefined,false);
 expect(objects.handles).toEqual([tv.handle]);
 objects.remove(tv.handle);transfer(8,door);
 mission.updateInteriorFurnishings([makeRoom('lounge')],true);
 expect(objects.all.map(o=>o.model)).toEqual(['cj_tv_table1','med_couch_1']);
});
