import {Matrix4} from 'three';
import {expect,test,vi} from 'vitest';
import {furnitureFootprint,readFurnitureCatalog,selectFurnitureItem} from '../src/assets/furniture';
import {NativeInteriorRoom} from '../src/simulation/nativeInteriorRoom';

const table=`GROUP: FIXTURE
SUBGROUP: DISPLAY 1 1 1 1 1 0 1
ITEM: sample_a 1 0 40 0
ITEM: sample_b 1 40 60 0
ITEM: sample_c 2 60 100 5
ITEM: sample_d 0 0 100 0`;

test('furniture selection follows the captured list, variant and inclusive wealth rules',()=>{
 const category=readFurnitureCatalog(table).get('FIXTURE')!.get('DISPLAY')!;
 expect(category).toMatchObject({allowsWindow:true,tall:false,stealable:true});
 const noRoll=vi.fn(()=>0);
 expect(selectFurnitureItem(category,1,0,noRoll)?.model).toBe('sample_b');
 expect(selectFurnitureItem(category,4,100,noRoll)).toBeUndefined();
 expect(noRoll).not.toHaveBeenCalled();
 for(const [wealth,sample,model] of [
  [40,0,'sample_d'],[40,0x8000,'sample_b'],[40,0xffff,'sample_a'],[60,0x10000,'sample_d'],
  [255,0x8000,'sample_b'],[120,0,undefined],[40,0x18000,'sample_b'],
 ] as const)expect(selectFurnitureItem(category,-1,wealth,()=>sample)?.model).toBe(model);
 expect(()=>readFurnitureCatalog(`${table}\nITEM: ../../model 1 0 100 0`)).toThrow('Furniture line');
});

test('item footprints derive from collision bounds and the native fractional tile threshold',()=>{
 const model={min:{x:-1.1,y:-.8},max:{x:1.51,y:.51}};
 expect(furnitureFootprint(model,false)).toEqual({width:2,depth:1});
 expect(furnitureFootprint(model,true)).toEqual({width:3,depth:2});
 expect(furnitureFootprint({min:{x:0,y:0},max:{x:1.019,y:1.021}},true)).toEqual({width:1,depth:2});
});

const layout=()=>new NativeInteriorRoom({type:99,groupId:1,position:[0,0,0],rotation:0,width:8,depth:6,height:4,
 door:-1,seed:0,status:50,doorRanges:[[-1,-1],[-1,-1],[-1,-1]],windowRanges:[[1,3],[-1,-1],[-1,-1]],
 exclusions:[[-1,-1,-1,-1],[-1,-1,-1,-1],[-1,-1,-1,-1]]},new Matrix4());
const item={width:3,depth:2,tall:false,allowsWindow:false,maxAngle:0};

test.each([
 [0,3,2,[-1.5,-1.5,-1.625]],[1,2,3,[-.5,-1.5,-1.625]],
 [2,3,2,[.5,-.5,-1.625]],[3,2,3,[-1.5,.5,-1.625]],
] as const)('floor placement turn %i matches the captured footprint and pivot', (turn,width,depth,expected)=>{
 const room=layout(),create=(matrix:Matrix4)=>matrix.elements.slice(12,15);
 expect(room.placeFloorFurniture(item,{x:2,y:1,lift:.375,turn},()=>0,create)).toEqual(expected);
 expect(room.tileAt(2+width-1,1+depth-1)).toBe(5);
 expect(room.tileAt(2+width,1+depth-1)).toBe(0);
 expect(room.tileAt(2+width-1,1+depth)).toBe(0);
});

test('floor placement leaves conflicts and failed allocations alone and tracks occupied windows',()=>{
 const room=layout(),at={x:0,y:1,lift:0,turn:0} as const;
 const create=vi.fn(()=>'furniture'),sample=vi.fn(()=>0);
 expect(room.placeFloorFurniture({...item,maxAngle:5},at,sample,create)).toBeUndefined();
 expect(create).not.toHaveBeenCalled();expect(sample).not.toHaveBeenCalled();
 const allowed={...item,allowsWindow:true};
 expect(room.placeFloorFurniture(allowed,at,sample,()=>undefined)).toBeUndefined();
 expect(room.tileAt(0,1)).toBe(9);expect(room.tileAt(1,1)).toBe(0);
 expect(room.placeFloorFurniture(allowed,at,sample,create)).toBe('furniture');
 expect(room.tileAt(0,1)).toBe(10);expect(room.tileAt(1,1)).toBe(5);
 expect(room.placeFloorFurniture(allowed,at,sample,create)).toBeUndefined();
 const tall=layout();
 expect(tall.placeFloorFurniture({...allowed,tall:true},at,sample,create)).toBe('furniture');
 expect(tall.tileAt(0,1)).toBe(6);expect(tall.tileAt(1,1)).toBe(6);
});

test('the jitter rotates around the footprint centre without moving the reserved tiles',()=>{
 const room=layout();
 const position=room.placeFloorFurniture({...item,maxAngle:5},{x:2,y:1,lift:.375,turn:1},()=>0xffff,m=>m.elements.slice(12,15))!;
 expect(position[0]).toBeCloseTo(-.43146151,6);
 expect(position[1]).toBeCloseTo(-1.46268582,6);
 expect(position[2]).toBe(-1.625);
 expect(room.tileAt(2,1)).toBe(5);
});

test.each([
 [.5,5.5,1.05,45,-.15,[-3.5,2.5,-.8000000715255737],[-.70710677,.70710677,0]],
 [7.5,5.5,1.05,315,-.28,[3.5,2.5,-.6700000762939453],[.70710689,.70710665,0]],
 [2.25,4.75,.875,90,.125,[-1.75,1.75,-1.25],[-1,-4.3711388e-8,0]],
] as const)('surface furniture at %f, %f follows the captured base and heading without reserving tiles',
 (x,y,lift,heading,minZ,position,forward)=>{
  const room=layout(),{matrix,local}=room.surfaceFurniturePose({x,y,lift,heading},minZ);
  expect(local.toArray()).toEqual(position);
  expect(matrix.elements.slice(12,15)).toEqual(position);
  for(const [i,value] of forward.entries())expect(matrix.elements[4+i]).toBeCloseTo(value,6);
  expect(room.tileAt(Math.floor(x),Math.floor(y))).toBe(0);
 });
