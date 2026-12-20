import {expect,test} from 'vitest';
import {closestStealableObject,findLiftableObjectAhead} from '../src/simulation/nativeClosestStealableObject';
const point={x:0,y:0,z:0},object=(handle:number,x:number,y:number,z:number,stealable=true)=>({handle,position:{x,y,z},stealable});

test('the loot query takes planar candidates, then chooses their nearest 3D origin within twice the radius',()=>{
 expect(closestStealableObject([object(1,0,0,8)],point,5)).toBe(1);
 expect(closestStealableObject([object(1,0,0,10)],point,5)).toBe(-1);
 expect(closestStealableObject([object(1,1,0,7),object(2,4,0,0)],point,5)).toBe(2);
 expect(closestStealableObject([object(1,0,0,0,false)],point,5)).toBe(-1);
});

test('strict float32 planar bounds, first ties and no extra object-state filters match the handler',()=>{
 expect(closestStealableObject([object(1,3,4,0)],point,5)).toBe(-1);
 expect(closestStealableObject([object(1,5-1e-8,0,0)],point,5)).toBe(-1);
 expect(closestStealableObject([object(1,4.999,0,0)],point,5)).toBe(1);
 const held={...object(1,-1,0,0),visible:false,usesCollision:false,heldBy:{ped:1}};
 expect(closestStealableObject([held,object(2,1,0,0)],point,5)).toBe(1);
 expect(closestStealableObject([object(2,-1,0,0),held],point,5)).toBe(1);
 for(const radius of [0,-5,NaN])expect(closestStealableObject([object(1,0,0,0)],point,radius)).toBe(-1);
});

test('non-stealable objects consume the sixteen candidate slots; out-of-range objects do not',()=>{
 const clutter=Array.from({length:16},(_,i)=>object(i,1,0,0,false)),loot=object(99,.1,0,0);
 expect(closestStealableObject([loot,...clutter],point,5)).toBe(-1);
 expect(closestStealableObject([loot,...clutter.slice(1)],point,5)).toBe(99);
 expect(closestStealableObject([loot,...clutter.map(o=>({...o,position:{x:10,y:0,z:0}}))],point,5)).toBe(99);
 expect(closestStealableObject([...clutter,loot],point,5)).toBe(99);
});

test('the repeat lists wrap at 16 sectors and an object spanning several sectors consumes one slot',()=>{
 const old=object(1,0,1,0),recent=object(2,800,1,0);
 expect(closestStealableObject([old,recent],{x:400,y:1,z:0},450)).toBe(2);
 const clutter=Array.from({length:15},(_,i)=>({...object(i+2,100,100,0,false),bounds:{minX:99,minY:99,maxX:101,maxY:101}}));
 expect(closestStealableObject([object(1,101,101,0),...clutter],{x:100,y:100,z:0},5)).toBe(1);
});

test('the carry input selects the last match after traversing the repeated lists',()=>{
 const forward={x:0,y:1,z:0},at={x:100,y:100,z:1};
 const older=object(1,100,101.65,1),nearest=object(2,100,100.75,1);
 expect(findLiftableObjectAhead([older,nearest],at,forward)).toBe(older);
 const laterSector=object(3,100,100.95,1),earlierSector=object(4,99.9,100.75,1);
 expect(findLiftableObjectAhead([earlierSector,laterSector],at,forward)).toBe(laterSector);
 const spanning={...earlierSector,bounds:{minX:99,minY:100,maxX:101,maxY:101}};
 expect(findLiftableObjectAhead([spanning,laterSector],at,forward)).toBe(spanning);
 expect(findLiftableObjectAhead([object(5,100,100.75,2.5)],at,forward)).toBeUndefined();
});
