import {expect,test,vi} from 'vitest';
import {Frustum,Group,PerspectiveCamera} from 'three';
import {populationOutsideView} from '../src/render/populationVisibility';
test('spawns wait outside the whole viewport including entity bounds and camera turns',()=>{
 const camera=new PerspectiveCamera(70,16/9,.1,250);camera.position.set(0,2,0);camera.lookAt(0,2,-10);
 expect(populationOutsideView(camera,{x:0,y:2,z:-70},6)).toBe(false);
 expect(populationOutsideView(camera,{x:0,y:2,z:70},6)).toBe(true);
 // A bounding sphere crossing the right edge must also wait.
 expect(populationOutsideView(camera,{x:87,y:2,z:-70},6)).toBe(false);
 camera.lookAt(0,2,70);expect(populationOutsideView(camera,{x:0,y:2,z:70},6)).toBe(false);
});

test('reuses the camera planes until its projection or parent moves',()=>{
 const camera=new PerspectiveCamera(80,1,.1,250),parent=new Group(),point={x:7,y:0,z:-10};
 parent.add(camera);
 const rebuild=vi.spyOn(Frustum.prototype,'setFromProjectionMatrix');
 try{
  expect(populationOutsideView(camera,point,.1)).toBe(false);
  expect(populationOutsideView(camera,point,.1)).toBe(false);
  expect(rebuild).toHaveBeenCalledTimes(1);
  camera.fov=45;camera.updateProjectionMatrix();
  expect(populationOutsideView(camera,point,.1)).toBe(true);
  expect(rebuild).toHaveBeenCalledTimes(2);
  parent.position.x=7;
  expect(populationOutsideView(camera,point,.1)).toBe(false);
  expect(rebuild).toHaveBeenCalledTimes(3);
 }finally{rebuild.mockRestore();}
});
