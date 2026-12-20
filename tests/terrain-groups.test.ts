import {expect,test} from 'vitest';
import {BufferGeometry,Float32BufferAttribute,Group,Mesh,MeshBasicMaterial,PerspectiveCamera,SkinnedMesh} from 'three';
import {TerrainGroups} from '../src/render/terrainGroups';
import {placementFade} from '../src/render/placementFade';

function walls(){
 const geometry=new BufferGeometry();
 geometry.setAttribute('position',new Float32BufferAttribute([
  -1,0,-5, 1,0,-5, 0,1,-5,
  -1,0,5, 1,0,5, 0,1,5,
 ],3));
 // Spans follow the index, not the vertex order.
 geometry.setIndex([3,4,5,0,1,2]);
 geometry.addGroup(0,3,0);
 geometry.addGroup(3,3,1);
 const shared=[new MeshBasicMaterial(),new MeshBasicMaterial()];
 const a=new Mesh(geometry,shared),b=new Mesh(geometry,shared);
 a.userData.nativeAtomic=b.userData.nativeAtomic=0;
 b.rotation.y=Math.PI;
 const root=new Group().add(a,b);
 root.updateMatrixWorld();
 const camera=new PerspectiveCamera(60,1,.1,30);
 const cull=new TerrainGroups();
 const visible=(mesh:typeof a)=>mesh.material.map(m=>m.visible);
 return {geometry,shared,root,a,b,camera,cull,visible};
}

test('identical buildings use independent material slots across camera cuts and object movement',()=>{
 const {shared,root,a,b,camera,cull,visible}=walls();
 cull.draw(root,camera,()=>{
  expect(visible(a)).toEqual([false,true]);
  expect(visible(b)).toEqual([true,false]);
  expect(shared.every(m=>m.visible)).toBe(true);
 });
 expect(a.material).toBe(shared);
 expect(b.material).toBe(shared);
 camera.rotation.y=Math.PI;
 camera.updateMatrixWorld();
 b.position.z=-10;
 b.updateMatrixWorld();
 cull.draw(root,camera,()=>{
  expect(visible(a)).toEqual([true,false]);
  expect(visible(b)).toEqual([false,false]);
 });
});

test('a failed draw releases temporary slots and preserves the current fade and scorched materials',()=>{
 const {root,a,camera,cull,visible}=walls();
 const fade=placementFade(a,0,0,true);
 fade.setAlpha(127,true);
 fade.setScorched(true);
 const materials=a.material;
 expect(()=>cull.draw(root,camera,()=>{
  expect(visible(a)).toEqual([false,true]);
  throw Error('Interrupted');
 })).toThrow('Interrupted');
 expect(a.material).toBe(materials);
 expect(visible(a)).toEqual([true,true]);
 expect(a.material[0].opacity).toBeCloseTo(127/255);
 fade.setScorched(false);
 fade.setAlpha(255,false);
 cull.draw(root,camera,()=>expect(visible(a)).toEqual([false,true]));
 fade.dispose();
});

test('a shared slot stays visible when either span intersects the view',()=>{
 const {root,geometry,a,shared,camera,cull}=walls();
 geometry.groups[1].materialIndex=0;
 cull.draw(root,camera,()=>expect(a.material).toBe(shared));
});

test('bones, morph targets and manually uncullable meshes keep their materials',()=>{
 const {root,a,b,shared,camera,cull,geometry}=walls();
 const skin=new SkinnedMesh(geometry,shared);
 skin.userData.nativeAtomic=0;
 root.add(skin);
 a.frustumCulled=false;
 b.geometry=geometry.clone();
 b.geometry.morphAttributes.position=[geometry.attributes.position.clone()];
 cull.draw(root,camera,()=>{
  for(const mesh of [a,b,skin])expect(mesh.material).toBe(shared);
 });
});
