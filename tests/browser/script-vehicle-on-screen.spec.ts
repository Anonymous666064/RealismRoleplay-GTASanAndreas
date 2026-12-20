import {expect,test} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('a vehicle at the screen edge uses its own collision sphere',async({page})=>{
 test.setTimeout(120000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await endStoryMission(page);
 const handles=await page.evaluate(()=>{
  const m=(window as any).__game.missionForProfiling();
  return [412,431,522,593].map(model=>m.vehicles.create(model,{x:2507,y:-1683,z:14},0) as number);
 });
 await page.waitForFunction(handles=>handles.every(h=>(window as any).__game.missionForProfiling().vehicles.entity(h)),handles);
 await page.keyboard.press('Escape');
 const results=await page.evaluate(async handles=>{
  const dependencies='/tests/fixtures/native-render-dependencies.ts',{THREE}=await import(dependencies);
  const g=(window as any).__game,m=g.missionForProfiling(),camera=g.render().camera;
  camera.updateWorldMatrix(true,false);
  const projection=new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
  const frustum=new THREE.Frustum().setFromProjectionMatrix(projection,camera.coordinateSystem,camera.reversedDepth);
  const depth=25,edge=depth*Math.tan(THREE.MathUtils.degToRad(camera.fov/2))*camera.aspect;
  return handles.map(handle=>{
   const vehicle=m.vehicles.entity(handle),body=vehicle.car.body,bounds=vehicle.assets.collision.bounds;
   let visible=0,hidden=0,mismatches=0;
   for(const rotation of [0,Math.PI/2,Math.PI]){
    const q=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),rotation);
    body.setRotation(q,false);
    for(const sign of [-1,1])for(const offset of [-2,1.25,2.5,3.75,5.25,6.25,7.75,9.25]){
     const at=new THREE.Vector3(sign*(edge+offset),0,-depth).applyMatrix4(camera.matrixWorld);
     body.setTranslation(at,false);
     const [x,y,z]=bounds.center,center=new THREE.Vector3(x,z,-y).applyQuaternion(q).add(at);
     const expected=frustum.intersectsSphere(new THREE.Sphere(center,bounds.radius));
     if(expected)visible++;else hidden++;
     if(m.runtime.world.vehicleIsOnScreen(handle)!==expected)mismatches++;
    }
   }
   return {model:vehicle.modelId,visible,hidden,mismatches};
  });
 },handles);
 for(const result of results){
  expect(result.visible,`visible positions for model ${result.model}`).toBeGreaterThan(0);
  expect(result.hidden,`hidden positions for model ${result.model}`).toBeGreaterThan(0);
  expect(result.mismatches,`screen-edge classifications for model ${result.model}`).toBe(0);
 }
 expect(errors).toEqual([]);
});
