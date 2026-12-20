import {expect,test} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('vehicles spawned by a building are reachable from the street',async({page},info)=>{
 test.setTimeout(120000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded,undefined,{timeout:45000});
 await endStoryMission(page);
 await page.evaluate(()=>{
  const game=(window as any).__game;
  game.missionForProfiling().runtime.world.setPedCoordinates(1,1149.31,-1109.4,-100);
 });
 await page.waitForFunction(()=>{
  const {player,terrainHold}=(window as any).__game.state();
  return !terrainHold&&player.grounded&&Math.hypot(player.position.x-1149.31,player.position.z-1109.4)<.2;
 },undefined,{timeout:30000});
 await page.evaluate(()=>(window as any).__game.turnPlayer(0));

 for(const {model,heading,mount} of [
  {model:596,heading:0,mount:false},
  {model:522,heading:Math.PI/2,mount:false},
  {model:522,heading:0,mount:true},
 ]){
  const spawn=await page.evaluate(async({model,heading,mount})=>{
   const dependencies='/tests/fixtures/native-render-dependencies.ts';
   const {THREE}=await import(dependencies);
   const game=(window as any).__game,{player}=game.sim,fleet=game.fleet(),R=game.RAPIER;
   const vehicle=await fleet.spawnCheatVehicle(model,player.position,heading);
   if(!vehicle)return null;
   const body=vehicle.car.body,position=body.translation(),rotation=new THREE.Quaternion().copy(body.rotation());
   const world=game.sim.world,flags=R.QueryFilterFlags.ONLY_FIXED|R.QueryFilterFlags.EXCLUDE_SENSORS;
   const ground=world.castRay(new R.Ray(position,{x:0,y:-1,z:0}),4,true,flags);
   let overlap=0;
   for(let i=0;i<body.numColliders();i++){
    const hull=body.collider(i),shape=hull.shape;
    const center=new THREE.Vector3().copy(hull.translationWrtParent()).applyQuaternion(rotation).add(position);
    const orientation=new THREE.Quaternion().copy(hull.rotationWrtParent()).premultiply(rotation);
    world.intersectionsWithShape(center,orientation,shape,(collider:import('@dimforge/rapier3d-compat').Collider)=>{
     const contact=collider.contactShape(shape,center,orientation,0);
     overlap=Math.max(overlap,-(contact?.distance??0));
     return true;
    },flags);
   }
   const result={position,playerHeight:player.position.y,groundDistance:ground?.timeOfImpact??-1,overlap};
   if(!mount)fleet.removeVehicle(vehicle);
   return result;
  },{model,heading,mount});
  expect(spawn,`model ${model} is available`).not.toBeNull();
  expect.soft(spawn!.groundDistance,`model ${model} starts above solid ground`).toBeGreaterThan(.1);
  expect.soft(Math.abs(spawn!.position.y-spawn!.playerHeight),`model ${model} starts at street level`).toBeLessThan(2);
  expect.soft(spawn!.overlap,`model ${model} fits beside the building at heading ${heading}`).toBeLessThan(.1);
 }

 await page.keyboard.press('KeyF');
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.fleet().occupiedBike?.modelId),{timeout:10000}).toBe(522);
 const height=()=>page.evaluate(()=>(window as any).__game.fleet().occupiedBike?.body.translation().y as number|undefined);
 const mountedAt=await page.evaluate(()=>(window as any).__game.gameTimeMs());
 await page.waitForFunction(start=>(window as any).__game.gameTimeMs()-start>=1200,mountedAt);
 expect(await height()).toBeGreaterThan(22);
 await page.screenshot({path:info.outputPath('motorcycle-at-street-level.png')});
 expect(errors).toEqual([]);
});
