import {Group,Mesh} from 'three';
import {expect,test} from 'vitest';
import {attachBoatWaterDepth,WATER_SURFACE_RENDER_ORDER} from '../src/render/boatWaterDepth';

const maskOf=(root:Group)=>root.getObjectByName('Boat water depth mask') as Mesh;

test('water depth follows the iOS Speeder boundary and Coastguard seam',()=>{
 const root=new Group();
 const speeder=attachBoatWaterDepth(root,452)!;
 const coastguard=new Group(),release=attachBoatWaterDepth(coastguard,472)!;
 try{
  const position=maskOf(root).geometry.getAttribute('position');
  expect(position.getZ(2)).toBeCloseTo(-.06,7);
  const seam=maskOf(coastguard).geometry;
  expect(Array.from(seam.index!.array)).toEqual([0,2,1,1,2,3,2,4,3,3,4,5]);
  expect(seam.getAttribute('position').count).toBe(6);
  expect(seam.getAttribute('position').getZ(2)).toBeCloseTo(-.831,7);
  expect(seam.getAttribute('position').getZ(4)).toBeCloseTo(2.977,6);
  expect(maskOf(coastguard).renderOrder).toBeLessThan(WATER_SURFACE_RENDER_ORDER);
  expect(attachBoatWaterDepth(root,460)).toBeUndefined();
  expect(attachBoatWaterDepth(root,493)).toBeUndefined();
 }finally{speeder.dispose();release.dispose();}
});

test('boats share each hull geometry and release it after the last user',()=>{
 const first=new Group(),second=new Group();
 const closeFirst=attachBoatWaterDepth(first,430)!,closeSecond=attachBoatWaterDepth(second,430)!;
 const a=maskOf(first),b=maskOf(second),material=a.material as import('three').Material;
 let geometryDisposals=0,materialDisposals=0;
 a.geometry.addEventListener('dispose',()=>geometryDisposals++);
 material.addEventListener('dispose',()=>materialDisposals++);
 try{
  expect(a.geometry).toBe(b.geometry);
  expect(material).toBe(b.material);
  closeFirst.setVisible(false);
  expect(a.visible).toBe(false);expect(b.visible).toBe(true);
  closeFirst.dispose();closeFirst.dispose();
  expect(first.children).toHaveLength(0);
  expect(second.children).toEqual([b]);
  expect([geometryDisposals,materialDisposals]).toEqual([0,0]);
  closeSecond.dispose();
  expect([geometryDisposals,materialDisposals]).toEqual([1,1]);
  expect(second.children).toHaveLength(0);
 }finally{closeFirst.dispose();closeSecond.dispose();}
});
