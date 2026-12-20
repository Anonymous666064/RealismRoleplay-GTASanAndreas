import {expect,test,type Page} from '@playwright/test';
import {endStoryMission} from './freeRoam';
import {missionBotTick} from './missionBot';

for(const escortsNearby of [false,true]){
 const ending=escortsNearby?'after defeating the nearby escorts':'after escaping the escorts at the pier';
 test(`MUSIC3 returns control at the rendezvous, starts the pursuit, and passes ${ending}`,async({page},info)=>{
 test.setTimeout(210000);
 const errors:string[]=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click();
 await endStoryMission(page);
 await page.evaluate(`window.__missionBotTick=${missionBotTick.toString()}`);
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.loadAndLaunchMission(33));

 let car=0;
 const deadline=Date.now()+55000;
 while(!car&&Date.now()<deadline){
  const state=await page.evaluate(()=>{
   const game=(window as any).__game,{runtime}=game.missionForProfiling();
   const thread=runtime.active.find(({thread}:any)=>thread.name==='MUSIC3')?.thread;
   const convoy=thread?.locals.getInt32(73*4,true);
   if(convoy&&thread.locals.getInt32(142*4,true)===1&&runtime.world.pedVehicle(1)===convoy)return {car:convoy};
   if(runtime.game.cutscene.running){game.skipCutscene();return {};}
   return {action:(window as any).__missionBotTick(.35)?.action};
  });
  car=state.car??0;
  if(state.action==='press enter car')await page.keyboard.press('KeyF');
  if(!car)await page.waitForTimeout(350);
 }
 expect(car).toBeGreaterThan(0);
 await page.evaluate(car=>{
  const game=(window as any).__game,{world}=game.missionForProfiling().runtime,population=game.pedestrians();
  const flash=population.onCameraFlash;
  (window as any).__cameraFlashes=0;
  population.onCameraFlash=(at:{x:number;y:number;z:number})=>{(window as any).__cameraFlashes++;flash?.(at);};
  // Keep the actual stolen car and stage the original west-facing parking position.
  world.setVehicleCoordinates(car,1306.4,-1137.5,22.5);
  world.setVehicleHeading(car,90);
 },car);

 const status=()=>page.evaluate(()=>{
  const game=(window as any).__game,mission=game.missionForProfiling(),{runtime}=mission;
  const thread=runtime.active.find(({thread}:any)=>thread.name==='MUSIC3')?.thread;
  if(!thread)return {ended:true,gaveUp:mission.snapshot().gaveUp,objective:runtime.game.messages.briefs?.[0]?.key};
  const local=(index:number)=>thread.locals.getInt32(index*4,true);
  const alive=Array.from({length:20},(_,i)=>mission.peds.entity(local(34+i))).filter(ped=>ped?.health>0).length;
  const phase=local(122);
  const playersCar=local(73);
  const lead=mission.vehicles.entity(local(72)),follower=mission.vehicles.entity(local(74));
  const drivers=game.scriptCars(),follow=drivers.missions.get(follower);
  return {phase,control:mission.playerControl,alive,flashes:(window as any).__cameraFlashes,
   driversInCars:runtime.world.pedVehicle(local(75))===local(72)&&runtime.world.pedVehicle(local(77))===local(74),
   followingLead:!!(lead&&follow?.target===lead&&follow.kind.startsWith('followCar')&&follow.followDistance===27&&follow.cruise===15&&follow.style===1),
   markedConvoy:[lead,mission.vehicles.entity(playersCar),follower].every(car=>car?.partOfConvoy===true),
   keepsFollower:!!follower&&drivers.keepsConvoyVehicle(follower),
   passengersInPlayersCar:phase>=5&&[102,103].every(i=>runtime.world.pedVehicle(local(i))===playersCar),
   gaveUp:mission.snapshot().gaveUp};
 });
 await expect.poll(status,{timeout:50000}).toMatchObject({phase:3,control:true,alive:20,driversInCars:true,followingLead:true,markedConvoy:true,keepsFollower:true,gaveUp:[]});
 const handoff=await page.evaluate(()=>(window as any).__game.gameTimeMs());
 await page.waitForFunction(start=>(window as any).__game.gameTimeMs()-start>=2000,handoff);
 const convoy=await status();
 expect(convoy).toMatchObject({phase:3,control:true,alive:20,gaveUp:[]});
 expect(convoy.flashes).toBeGreaterThan(0);
 await info.attach('Convoy ready after the on-time scene',{body:await page.screenshot(),contentType:'image/png'});

 await page.evaluate(()=>{
  const {runtime}=(window as any).__game.missionForProfiling(),{world}=runtime;
  const thread=runtime.active.find(({thread}:any)=>thread.name==='MUSIC3').thread;
  // Stage the convoy at the awards stop and leave the cutscene and boarding tasks to the original script.
  for(const [index,x] of [[72,1015.1],[73,1027.1],[74,1038]]){
   const vehicle=thread.locals.getInt32(index*4,true);
   world.setVehicleCoordinates(vehicle,x,-1139.2,22.9);
   world.setVehicleHeading(vehicle,90);
  }
 });
 if(escortsNearby){
  // Use the original awards scene skip to seat the full escort cast for the fight branch.
  await page.waitForFunction(()=>{
   const {runtime}=(window as any).__game.missionForProfiling();
   const thread=runtime.active.find(({thread}:any)=>thread.name==='MUSIC3')?.thread;
   return thread?.locals.getInt32(122*4,true)===4&&thread.sceneSkipIp!==undefined;
  },undefined,{timeout:35000});
  await page.keyboard.press('Enter',{delay:100});
 }
 await expect.poll(status,{timeout:45000}).toMatchObject({phase:5,control:true,passengersInPlayersCar:true,gaveUp:[]});
 await info.attach('Passengers boarded at the awards',{body:await page.screenshot(),contentType:'image/png'});

 await page.keyboard.down('KeyW');
 try{
  await page.waitForFunction(()=>{
   const game=(window as any).__game,mission=game.missionForProfiling(),{runtime,vehicles}=mission;
   const thread=runtime.active.find(({thread}:any)=>thread.name==='MUSIC3')?.thread;
   const local=(index:number)=>thread?.locals.getInt32(index*4,true);
   return local(122)===5&&[72,74].every(index=>{
    const escort=vehicles.entity(local(index));
    return game.scriptCars().missions.get(escort)?.kind?.startsWith('blockPlayer');
   });
  },undefined,{timeout:10000});
 }finally{await page.keyboard.up('KeyW');}

 const pierX=escortsNearby?833.9:836.9;
 await page.evaluate(({car,pierX,escortsNearby})=>{
  const {runtime}=(window as any).__game.missionForProfiling(),{world}=runtime;
  world.setVehicleCoordinates(car,pierX,-2021.5,11.8);
  world.setVehicleHeading(car,180);
  if(escortsNearby){
   const thread=runtime.active.find(({thread}:any)=>thread.name==='MUSIC3').thread;
   for(const [index,x,y] of [[72,831,-1980],[74,841,-1987]]){
    const escort=thread.locals.getInt32(index*4,true);
    world.setVehicleCoordinates(escort,x,y,12);
    world.setVehicleHeading(escort,180);
   }
  }
 },{car,pierX,escortsNearby});
 await page.waitForFunction(({car,pierX,tolerance})=>{
  const {runtime,vehicles}=(window as any).__game.missionForProfiling();
  const ride=vehicles.entity(car);
  return Math.abs(runtime.world.vehiclePosition(car).x-pierX)<tolerance&&!ride?.waitingForCollision&&ride?.car?.body?.isEnabled();
 },{car,pierX,tolerance:escortsNearby?2:3},{timeout:25000});
 await page.keyboard.down('KeyW');
 try{
  await page.waitForFunction(({car,bailoutY})=>(window as any).__game.missionForProfiling().runtime.world.vehiclePosition(car).y<=bailoutY,
   {car,bailoutY:escortsNearby?-2050:-2058},{timeout:15000});
  await page.keyboard.press('KeyF');
 }finally{await page.keyboard.up('KeyW');}
 await page.waitForFunction(()=>{
  const mission=(window as any).__game.missionForProfiling(),{runtime}=mission;
  const thread=runtime.active.find(({thread}:any)=>thread.name==='MUSIC3')?.thread;
  return thread?.locals.getInt32(122*4,true)===5&&thread.locals.getInt32(123*4,true)===1&&
   !mission.playerControl&&!runtime.world.pedVehicle(1)&&runtime.game.widescreenOn;
 },undefined,{timeout:10000});
 expect(await page.evaluate(()=>(window as any).__game.state().cheats.timeScale)).toBeCloseTo(.3);
 await info.attach('Slow-motion shot after the bailout',{body:await page.screenshot(),contentType:'image/png'});
 if(escortsNearby)await fightNearbyEscorts(page);
 const completion=()=>page.evaluate(car=>{
  const game=(window as any).__game,mission=game.missionForProfiling(),{runtime}=mission;
  return {active:runtime.active.some(({thread}:any)=>thread.name==='MUSIC3'),passed:runtime.game.missionPassedKey,
   alive:runtime.world.pedHealth(1)>0,submerged:mission.vehicles.exists(car)&&runtime.world.vehicleIsInWater(car),
   control:mission.playerControl,widescreen:runtime.game.widescreenOn,gaveUp:mission.snapshot().gaveUp};
 },car);
 await expect.poll(completion,{timeout:20000}).toEqual({active:false,passed:'STRAP_3',alive:true,submerged:true,control:true,
  widescreen:false,gaveUp:[]});
 expect(await page.evaluate(()=>(window as any).__game.state().cheats.timeScale)).toBe(1);
 await info.attach('Mission passed at the pier',{body:await page.screenshot(),contentType:'image/png'});
 expect(errors).toEqual([]);
});
}

async function fightNearbyEscorts(page:Page){
 await page.waitForFunction(()=>{
  const mission=(window as any).__game.missionForProfiling(),{runtime}=mission;
  const thread=runtime.active.find(({thread}:any)=>thread.name==='MUSIC3')?.thread;
  return mission.playerControl&&thread?.locals.getInt32(122*4,true)===6;
 },undefined,{timeout:20000});
 const guards=await page.evaluate(()=>{
  const game=(window as any).__game,{runtime}=game.missionForProfiling(),{world}=runtime;
  const thread=runtime.active.find(({thread}:any)=>thread.name==='MUSIC3').thread;
  const local=(index:number)=>thread.locals.getInt32(index*4,true);
  // Stage the cars within the leave-car ranges. The script handles dismounts and combat orders.
  for(const [index,x,y] of [[72,833,-2048],[74,842,-2052]]){
   world.setVehicleCoordinates(local(index),x,y,12.6);
   world.setVehicleHeading(local(index),180);
  }
  // Issue the test loadout once the driving weapon has been restored on exit.
  world.givePedWeapon(1,31,300);
  world.setPedCurrentWeapon(1,31);
  world.addArmourToPed(1,100);
  const handles=[75,77,104,105,106,108,109,110].map(local);
  return handles.filter(handle=>world.pedHealth(handle)>0);
 });
 expect(guards).toHaveLength(8);

 let moving=false,firing=false,shots=0,defeated=false;
 const deadline=Date.now()+30000;
 try{
  while(Date.now()<deadline){
   const battle=await page.evaluate(handles=>{
    const game=(window as any).__game,{runtime,peds}=game.missionForProfiling(),{world}=runtime;
    const me=world.pedPosition(1);
    const guards=handles.filter(handle=>world.pedHealth(handle)>0).map(handle=>{
     const position=world.pedPosition(handle);
     return {handle,position,seated:!!world.pedVehicle(handle),distance:Math.hypot(position.x-me.x,position.y-me.y)};
    }).sort((a,b)=>a.distance-b.distance);
    const target=guards.find(guard=>!guard.seated&&guard.distance<36)??guards[0];
    const move=!!target&&target.distance>(target.seated?11:34);
    const aim=!!target&&(!target.seated||!move);
    if(move)game.turnPlayer(Math.atan2(838.4-me.x,me.y-Math.max(target.position.y,-1900)));
    const testWindow=window as typeof window&{fightAim?:number;fightAimTracking?:boolean};
    testWindow.fightAim=aim?target.handle:undefined;
    if(!testWindow.fightAimTracking){
     testWindow.fightAimTracking=true;
     const alignAim=()=>{
      const feet=peds.entity(testWindow.fightAim)?.actor?.player?.position;
      if(feet&&game.weapons().aiming){
       const render=game.render(),camera=render.camera;
       const point=camera.position.clone().set(feet.x,feet.y+1.45,feet.z);
       if(point.clone().applyMatrix4(camera.matrixWorldInverse).z>-.3){
        render.yaw=Math.atan2(camera.position.x-point.x,camera.position.z-point.z);
       }else{
        // Align the camera with the normal aiming reticle at 53%, 40% of the viewport.
        const screen=point.project(camera),tanY=Math.tan(camera.fov*Math.PI/360),tanX=tanY*camera.aspect;
        const correction=(v:number,reticle:number,scale:number)=>Math.min(.4,Math.max(-.4,(Math.atan(v*scale)-Math.atan(reticle*scale))*.64));
        render.yaw-=correction(screen.x,.06,tanX);
        render.pitch=Math.min(1.05,Math.max(-1.1,render.pitch-correction(screen.y,.2,tanY)));
       }
      }
      if(runtime.active.some(({thread}:any)=>thread.name==='MUSIC3'))requestAnimationFrame(alignAim);
     };
     requestAnimationFrame(alignAim);
    }
    return {move,aim,alive:guards.length,shots:game.weapons().inventory.snapshot().shots};
   },guards);
   shots=battle.shots;
   if(battle.alive===0){defeated=true;break;}
   if(battle.move!==moving){
    moving=battle.move;
    if(moving){await page.keyboard.down('KeyW');await page.keyboard.down('ShiftLeft');}
    else{await page.keyboard.up('KeyW');await page.keyboard.up('ShiftLeft');}
   }
   if(battle.aim!==firing){
    firing=battle.aim;
    if(firing){await page.mouse.move(750,420);await page.mouse.down({button:'right'});await page.keyboard.down('ControlLeft');}
    else{await page.keyboard.up('ControlLeft');await page.mouse.up({button:'right'});}
   }
   await page.waitForTimeout(270);
  }
 }finally{await page.keyboard.up('KeyW');await page.keyboard.up('ShiftLeft');await page.keyboard.up('ControlLeft');await page.mouse.up({button:'right'});}
 expect(shots).toBeGreaterThan(0);
 expect(defeated).toBe(true);
}
