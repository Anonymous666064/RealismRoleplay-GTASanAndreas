import {expect,test} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {endStoryMission} from './freeRoam';

const samples=readFileSync('tests/fixtures/bmx-pavement.tsv','utf8').trim().split('\n').slice(1).map(line=>{
 const [ride,...data]=line.split('\t');
 const [ms,x,y,height,fx,fy,speed,yaw,pitch,vertical,steer,lean,rawSteer]=data.map(Number);
 return {ride,ms,x,y,height,fx,fy,speed,yaw,pitch,vertical,steer,lean,rawSteer};
});

test('a BMX holds its line through recorded approaches to the car park pavement',async({page})=>{
 test.setTimeout(90000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.setPedCoordinates(1,1530,-1039,24));
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return Math.abs(g.sim.player.position.x-1530)<2&&g.sim.player.grounded;
 });
 const results=await page.evaluate(async starts=>{
  const g=(window as any).__game;
  const [{openStaticWorld},{openStaticWorldVehicles},{loadFixedWorldBike},{WorldBike},{Simulation},{THREE,RAPIER}]=await Promise.all([
   '/src/assets/staticWorldArchive.ts','/src/assets/staticWorldVehicles.ts','/src/assets/fixedWorldBike.ts',
   '/src/simulation/WorldBike.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts',
  ].map(path=>import(path)));
  const catalog=await openStaticWorldVehicles(await openStaticWorld(new URL('/play/world/',location.href).href));
  const assets=await loadFixedWorldBike(catalog,{modelId:481,primaryColor:-1,secondaryColor:-1});
  // Copy the three fixed meshes into an empty world. The city supplies
  // the collision surfaces without traffic, mission AI or steering inputs.
  const sources=g.terrainForProfiling().sources;
  const meshes=new Map<string,import('@dimforge/rapier3d-compat').Collider>();
  g.sim.world.forEachCollider((c:import('@dimforge/rapier3d-compat').Collider)=>{
   const name=sources.get(c.handle)?.modelName;
   if(c.isEnabled()&&c.shapeType()===RAPIER.ShapeType.TriMesh&&['road03_lan2','cpark04_lan2','freeway6_lan2'].includes(name))
    meshes.set(name,c);
  });
  if(meshes.size!==3)throw Error('Missing car park surfaces');
  return starts.map(s=>{
   const sim=new Simulation(),world=sim.world;
   for(const mesh of meshes.values()){
    const p=mesh.translation();
    const body=world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(p.x,p.y,p.z));
    world.createCollider(RAPIER.ColliderDesc.trimesh(mesh.vertices(),mesh.indices()).setSolverGroups(mesh.solverGroups()),body);
   }
   const at={x:s.x,y:s.height,z:-s.y},bike=new WorldBike(sim,new THREE.Scene(),assets,at,0);
   try{
    world.step();
    bike.finishEnter();
    const angle=-Math.atan2(s.fx,s.fy);
    bike.place(at,new THREE.Quaternion().setFromEuler(new THREE.Euler(s.pitch,angle,0,'YXZ')));
    bike.body.setLinvel({x:s.fx*s.speed,y:s.vertical,z:-s.fy*s.speed},true);
    bike.body.setAngvel({x:0,y:s.yaw,z:0},true);
    bike.steer=s.steer;bike.rawSteer=s.rawSteer;bike.lean=s.lean;
    let peak=0;
    for(let i=0;i<48;i++){
     bike.beforeStep(1/60,{throttle:1,steer:0,brake:false});
     world.step();
     bike.afterStep();
     peak=Math.max(peak,Math.abs(bike.body.angvel().y));
    }
    const end=bike.body.translation();
    return {ride:s.ride,peak,mounted:bike.occupied,side:(end.x-s.x)*s.fy+(end.z+s.y)*s.fx,forward:(end.x-s.x)*s.fx-(end.z+s.y)*s.fy};
   }finally{bike.dispose();sim.dispose();}
  });
 },samples);
 expect(results).toHaveLength(34);
 for(const result of results){
  const detail=JSON.stringify(result);
  expect(result.mounted,detail).toBe(true);
  expect(result.peak,detail).toBeLessThan(3);
  expect(Math.abs(result.side),detail).toBeLessThan(2);
  expect(result.forward,detail).toBeGreaterThan(14);
 }
});
