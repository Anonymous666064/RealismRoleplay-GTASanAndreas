import {test,expect} from '@playwright/test';
import {endStoryMission,stageGroveStreet} from './freeRoam';

test('a foot cop sees and shoots CJ on the bike he rides, and a wall still hides him',async({page})=>{
 test.setTimeout(180000);await page.goto('/models.html');const result=await page.evaluate(async()=>{
  const [{WorldPedestrians},{WantedSystem},{Simulation},{playerBikeHit},{THREE,RAPIER}]=await Promise.all(['/src/simulation/WorldPedestrians.ts','/src/simulation/WantedSystem.ts','/src/simulation/Simulation.ts','/src/vehicle/playerSeatShot.ts','/tests/fixtures/native-render-dependencies.ts'].map(p=>import(/* @vite-ignore */ p)));
  await RAPIER.init();const sim=new Simulation(),scene=new THREE.Scene(),base=new URL('/play/world/',location.href).href;
  sim.world.createCollider(RAPIER.ColliderDesc.cuboid(200,.5,200).setTranslation(2490,12,1680));
  sim.respawn={x:2490,y:12.55,z:1670};sim.resetPlayer();sim.world.step();sim.player.grounded=true;
  const law=new WantedSystem(),crowd=new WorldPedestrians(sim,scene,base,()=>undefined,law) as any;
  crowd.pedTargets=()=>({dealers:0,gangs:0,cops:0,other:1,gangStrengths:Array(10).fill(0)});
  try{
   for(let i=0;i<300&&crowd.snapshot().people.length<1;i++){crowd.update(i*1600);await new Promise(r=>setTimeout(r,20));}
   await crowd.spawnOfficer('lapd1',22,{x:2490,y:12.55,z:1680},Math.PI);
   const cop=crowd.people.find((p:any)=>p.officer);if(!cop)throw new Error('no cop');
   // CJ on a bike: his collider is off and he sits on the bike's body.
   const bike=sim.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(2490,12.95,1670));sim.world.createCollider(RAPIER.ColliderDesc.cuboid(.3,.4,1),bike);
   sim.playerCollider.setEnabled(false);sim.world.step();
   const target=sim.player.position,see=()=>crowd.spotTarget(cop,target,[]).visible;
   const unhooked=see();crowd.playerRide=()=>({body:bike,bike:true});const riding=see();
   const wall=sim.world.createCollider(RAPIER.ColliderDesc.cuboid(3,3,.2).setTranslation(2490,14,1675));sim.world.step();
   const walled=see();sim.world.removeCollider(wall,false);sim.world.step();
   // The production host supplies the animated rider query. This isolated visibility fixture supplies one torso
   // sphere at its static target; original-model player driver/pillion geometry is checked in player-bike-shot.
   let canBeShot=true;crowd.seatedShot=(from:any,direction:any,range:number,own:any,_body:any,first:any)=>{const hit=playerBikeHit({body:bike,canBeShot,spheres:()=>[{center:{...target,y:target.y+1},radius:.3,piece:3}]},from,direction,first?.distance??range,own);return hit?{...hit,direct:true,victim:sim.player,hit:(damage:number,weapon:number)=>first.playerHit(damage,weapon,hit.piece)}:undefined;};
   // CWorld::bIncludeBikers: the cop's rounds strike CJ on the bike though his collider is off.
   cop.gunAccuracy=100;const before=sim.player.health,spot=crowd.spotTarget(cop,target,[]);
   for(let i=0;i<120&&sim.player.health===before;i++)crowd.stepPedGun(cop,cop.weapon,spot.eye,spot.aim,[],1/30,true);
   const shot=before-sim.player.health;canBeShot=false;const protectedHealth=sim.player.health;
   for(let i=0;i<120;i++)crowd.stepPedGun(cop,cop.weapon,spot.eye,spot.aim,[],1/30,true);
   return {unhooked,riding,walled,shot,protected:sim.player.health===protectedHealth};
  }finally{crowd.dispose?.();sim.dispose();}
 });
 expect(result.unhooked).toBe(false);
 expect(result.riding).toBe(true);
 expect(result.walled).toBe(false);
expect(result.shot).toBeGreaterThan(0);
expect(result.protected).toBe(true);
});

test('a foot cop sees CJ through the passenger side of a car',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await endStoryMission(page);
 await stageGroveStreet(page);
 await page.waitForFunction(()=>(window as any).__game.state().pedestrians?.ready,undefined,{timeout:60000});
 const handle=await page.evaluate(()=>(window as any).__game.missionForProfiling().vehicles.create(492,{x:2512,y:-1680,z:-100},0));
 await page.waitForFunction(handle=>(window as any).__game.missionForProfiling().vehicles.entity(handle)?.wheelTouchedGround,handle);
 await page.evaluate(handle=>(window as any).__game.missionForProfiling().runtime.world.warpPedIntoCarAsPassenger(1,handle,0),handle);
 await page.waitForFunction(handle=>(window as any).__game.missionForProfiling().runtime.world.pedVehicle(1)===handle,handle);
 const observed=await page.evaluate(async handle=>{
  const g=(window as any).__game,crowd=g.pedestrians(),car=g.missionForProfiling().vehicles.entity(handle);
  const p=g.sim.player.position,x=p.x+3,z=p.z,y=g.groundAt(x,z,p.y+5);
  if(y===null||!await g.placeCop(x,y+.05,z))throw Error('Could not place the observing officer');
  const officer=crowd.people.find((ped:any)=>ped.officer);
  const see=()=>crowd.spotTarget(officer,p,g.fleet().cars).visible;
  const clear=see();
  const wall=g.sim.world.createCollider(g.RAPIER.ColliderDesc.cuboid(.1,2,2).setTranslation(x-1,y+1,z));
  // Publish the temporary wall to the same scene query used by the live officer.
  g.sim.refreshCollisionQueries();
  const blocked=see();
  g.sim.world.removeCollider(wall,false);
  return {clear,blocked,seated:!g.sim.playerCollider.isEnabled(),driver:car.occupied};
 },handle);
 expect(observed).toEqual({clear:true,blocked:false,seated:true,driver:false});
});
