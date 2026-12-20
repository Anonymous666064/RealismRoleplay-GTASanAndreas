import {expect,test} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('script visibility follows the camera, the ped origin and the object collision sphere',async({page},info)=>{
 test.setTimeout(120000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await endStoryMission(page);
 const handles=await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),p=g.sim.player.position;
  const at={x:p.x+8,y:-p.z-4,z:p.y+.25};
  return {ped:m.peds.create(4,'MALE01',at),car:m.vehicles.create(492,at,0),
   objects:[1226,1337].map(model=>m.runtime.game.objects.create(model,at,{external:false,missionCleanup:false}).handle)};
 });
 await page.waitForFunction(({ped,car,objects})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),views=g.scriptObjectViews();
  return g.sim.player.grounded&&m.peds.entity(ped)&&m.vehicles.entity(car)&&objects.every(h=>views?.boundsRadius(h));
 },handles);
 const riders=await page.evaluate(car=>{
  const m=(window as any).__game.missionForProfiling();
  return {seated:m.peds.createInCar(4,'MALE01',car,0),
   attached:m.peds.createOnCar(4,'MALE01',car,{x:3,y:0,z:.6})};
 },handles.car);
 await page.waitForFunction(riders=>Object.values(riders).every(h=>(window as any).__game.missionForProfiling().peds.entity(h)),riders);
 const player=await page.evaluate(async()=>{
  const g=(window as any).__game,{runtime:r}=g.missionForProfiling(),camera=r.game.camera;
  const p=g.sim.player.position,z=p.y+1,source={x:p.x+18,y:-p.z,z};
  const look=async(x:number)=>{
   camera.setCamPositionForFixedMode(source,{x:0,y:0,z:0});
   camera.takeControlNoEntity({x,y:-p.z,z},1,2);
   for(let i=0;i<5;i++)await new Promise(requestAnimationFrame);
   return r.world.pedIsOnScreen(1);
  };
  return {towards:await look(p.x),away:await look(p.x+36)};
 });
 await page.screenshot({path:info.outputPath('camera-looking-away.jpg')});
 await page.keyboard.press('Escape');
 const results=await page.evaluate(async({handles,riders})=>{
  const dependencies='/tests/fixtures/native-render-dependencies.ts',{THREE}=await import(dependencies);
  const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime,views=g.scriptObjectViews(),camera=g.render().camera;
  camera.updateWorldMatrix(true,false);
  const projection=new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
  const frustum=new THREE.Frustum().setFromProjectionMatrix(projection,camera.coordinateSystem,camera.reversedDepth);
  const boundary=frustum.planes[0],middle=new THREE.Vector3(0,0,-24).applyMatrix4(camera.matrixWorld);
  const edge=middle.clone().addScaledVector(boundary.normal,-boundary.distanceToPoint(middle));
  const offsets=[-5,-2,-.3,.1,.8,1.3,1.8,2.4,3.4,5,7,12];
  const visible=(at:typeof edge,radius:number)=>frustum.intersectsSphere(new THREE.Sphere(at,radius));
  const atDistance=(distance:number)=>edge.clone().addScaledVector(boundary.normal,-distance);
  const q=new THREE.Quaternion(),left=new THREE.Vector3(0,1,0);
  const foot=m.peds.entity(handles.ped).actor.player;
  const vehicle=m.vehicles.entity(handles.car);
  const mismatch={foot:0,seated:0,attached:0,objects:handles.objects.map(()=>0)};
  for(const distance of offsets){
   const origin=atDistance(distance);
   foot.position={x:origin.x,y:origin.y-1,z:origin.z};
   if(r.world.pedIsOnScreen(handles.ped)!==visible(origin,1))mismatch.foot++;
   vehicle.car.body.setTranslation(origin,false);
   q.setFromAxisAngle(left,distance);
   vehicle.car.body.setRotation(q,false);
   const seat=r.world.pedMatrix(riders.seated).position;
   if(r.world.pedIsOnScreen(riders.seated)!==visible(new THREE.Vector3(seat.x,seat.z,-seat.y),1))mismatch.seated++;
   const mounted=new THREE.Vector3(3,.6,0).applyQuaternion(q).add(origin);
   if(r.world.pedIsOnScreen(riders.attached)!==visible(mounted,1))mismatch.attached++;
   for(const [i,handle] of handles.objects.entries()){
    const object=r.game.objects.at(handle),bounds=views.views.get(handle).col.bounds;
    object.usesCollision=false;
    object.position={x:origin.x,y:-origin.z,z:origin.y};
    object.heading=distance;object.rotation={x:.2,y:-.3,z:.4};
    object.scale=3;
    const basis=r.game.objects.matrix(handle),[x,y,z]=bounds.center;
    const offset=(axis:'x'|'y'|'z')=>basis.right[axis]*x+basis.forward[axis]*y+basis.up[axis]*z;
    const center=origin.clone().add(new THREE.Vector3(offset('x'),offset('z'),-offset('y')));
    if(r.world.objectIsOnScreen(handle)!==visible(center,bounds.radius))mismatch.objects[i]++;
   }
  }
  return mismatch;
 },{handles,riders});
 expect.soft(player).toEqual({towards:true,away:false});
 expect(results).toEqual({foot:0,seated:0,attached:0,objects:[0,0]});
 expect(errors).toEqual([]);
});
