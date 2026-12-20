import {expect,test} from 'vitest';
import {Matrix4} from 'three';
import {readIdeAssociations,type IdeInteriorRoom} from '../src/assets/ide';
import {NativeInteriorGroups} from '../src/simulation/nativeInteriorGroups';
import {NativeInteriorRoom} from '../src/simulation/nativeInteriorRoom';

const [definition]=readIdeAssociations(`objs
1 example example 50 0
end
2dfx
1, 0, 0, 0, 5, 2, 9, 7, 4, 0, 6, 0, -1, 25, 4, 7, -1, -1, -1, -1, -1, -1, 4, 8, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1
end`);
const room=definition.interiorRooms![0];

test('group activation uses the rotated world collision box and the active interior',()=>{
 const groups=new NativeInteriorGroups([{name:definition.model,definition,
  collision:{bounds:{min:[-2,-.2,0],max:[2,.2,2],center:[0,0,1],radius:3}},
  placements:[{modelId:1,modelName:definition.model,instanceType:0,interior:8,position:[0,0,0],rotation:[0,0,-Math.sin(Math.PI/8),Math.cos(Math.PI/8)],lodIndex:-1}]}]);
 const camera={x:4,y:2,z:4},feet={x:1.4,y:0,z:1.4};
 groups.update(8,camera,feet,false);
 expect(groups.hasType(0)).toBe(true);
 const initialized=groups.activeRooms()[0];
 expect(initialized.tileAt(5,0)).toBe(7);
 groups.update(8,camera,feet,false);
 expect(groups.activeRooms()[0]).toBe(initialized);
 expect(groups.hasType(8)).toBe(false);
 groups.update(9,camera,feet,false);
 expect(groups.hasType(0)).toBe(false);
 expect(groups.activeRooms()).toHaveLength(0);
 groups.update(8,{x:0,y:1,z:0},camera,false);
 expect(groups.hasType(0)).toBe(true);
 expect(groups.activeRooms()[0]).not.toBe(initialized);
 groups.update(8,camera,feet,true);
 expect(groups.hasType(0)).toBe(false);
 groups.update(0,camera,feet,false);
 expect(groups.hasType(0)).toBe(false);
});

test('an oversubscribed room pool keeps nearby groups whole and admits smaller groups that fit',()=>{
 const rooms=(groupId:number,type:number,x:number,count:number):IdeInteriorRoom[]=>Array.from({length:count},()=>({...room,type,groupId,position:[x,0,1]}));
 const groups=new NativeInteriorGroups([{name:definition.model,definition:{...definition,interiorRooms:[
  ...rooms(1,0,2,3),...rooms(2,1,3,2),...rooms(3,2,1,6),...rooms(4,4,30,1),
 ]},collision:{bounds:{min:[-40,-4,0],max:[40,4,2],center:[0,0,1],radius:41}},
 placements:[{modelId:1,modelName:definition.model,instanceType:0,interior:13,position:[0,0,0],rotation:[0,0,0,1],lodIndex:-1}]}]);
 groups.update(8,{x:0,y:1,z:0},{x:0,y:0,z:0},false);
 expect([0,1,2,-1].filter(type=>groups.hasType(type))).toEqual([0,2]);
 expect(groups.activeRooms().map(room=>room.definition.type)).toEqual([2,2,2,2,2,2,1,1]);
 groups.update(8,{x:100,y:0,z:0},{x:0,y:0,z:0},false);
 expect(groups.hasType(0)).toBe(false);
});

// Executed by the pinned iOS room initializer and each furnished-room prefix with these synthetic inputs.
test.each([
 [99,['00000000','8bb00008','8bb00bb8','80000bb8','90000009','90008888']],
 [2, ['00027720','8bb00008','8bb00bb8','80000bb8','90000009','90008888']],
 [3, ['00007700','8bb07708','8bb00bb8','80000bb8','90000009','90008888']],
 [4, ['03337730','8bb00038','8bb00bb8','83000bb8','93333339','90008888']],
] as const)('room type %i uses the captured doorway, window and exclusion tile states', (type,rows)=>{
 const layout=new NativeInteriorRoom({...room,type,width:8,depth:6,door:5,
  doorRanges:[[1,4],[4,8],[1,4]],windowRanges:[[3,6],[6,8],[3,6]],
  exclusions:[[0,1,3,2],[5,2,2,2],[7,5,2,2]]},new Matrix4());
 expect(rows.map((_,y)=>Array.from({length:8},(_,x)=>layout.tileAt(x,y)!.toString(16)).join(''))).toEqual(rows);
 expect(layout.tileAt(8,5)).toBeUndefined();
 expect(layout.tileAt(0,-1)).toBeUndefined();
});

test('layout points compose the centred IDE effect and placed building rotations',()=>{
 const matrix=new Matrix4().makeRotationZ(Math.PI/2).setPosition(100,100,10);
 const layout=new NativeInteriorRoom({...room,rotation:90,position:[5,3,2],width:8,depth:6,height:4},matrix);
 // Room corner (0,0) is (-4,-3) in the effect frame. The placed building adds a second quarter turn.
 expect(layout.pointAt(0,0,0).toArray()).toEqual([101,108,10]);
 expect(layout.pointAt(4,3,2).toArray()).toEqual([97,105,12]);
});
