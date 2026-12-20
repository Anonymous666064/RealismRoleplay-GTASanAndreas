import type {Page} from '@playwright/test';

export async function skipPrologueScene(page:Page,scene:'PROLOG1'|'PROLOG3'){
 await page.waitForFunction(name=>{
  const cutscene=(window as any).__game?.missionForProfiling()?.runtime.game.cutscene;
  return cutscene?.name===name&&cutscene.running&&cutscene.time>0;
 },scene,{timeout:90000});
 await page.keyboard.press('Space',{delay:150});
}

const directions=[['KeyW'],['KeyW','KeyD'],['KeyD'],['KeyS','KeyD'],['KeyS'],['KeyS','KeyA'],['KeyA'],['KeyW','KeyA']];
/** A walking direction in browser coordinates, relative to the camera. */
export function walkKeys(dx:number,dz:number,yaw:number){
 const angle=Math.atan2(dx*Math.cos(yaw)-dz*Math.sin(yaw),-dx*Math.sin(yaw)-dz*Math.cos(yaw));
 return directions[(Math.round(angle/(Math.PI/4))+8)%8];
}

type TutorialTouch={
 drive(keys:string[],mounted:boolean):Promise<unknown>;
 tap(name:string):Promise<unknown>;
 sampleTutorial?(sample:{ms:number;leg:number;x:number;y:number;speed:number;riding:boolean;contacts:string[]}):Promise<void>;
};
export async function rideTutorialToJohnsonHouse(page:Page,bike:number,at:{x:number;y:number},touch?:TutorialTouch){
 const enter=async(exit=false)=>touch?touch.tap(exit?'Exit':'Enter'):page.keyboard.press('KeyF',{delay:150});
 const walk=async(to:{x:number;y:number},radius:number)=>{
  const deadline=Date.now()+20000;
  let last:unknown;
  while(Date.now()<deadline){
   const p=await page.evaluate(()=>{
    const g=(window as any).__game,state=g.state(),r=g.missionForProfiling().runtime;
    const intro1=r.active.some(({thread}:any)=>thread.name==='INTRO1'&&thread.thisMustBeTheOnlyMissionRunning);
    return {...r.world.pedPosition(1),yaw:state.camera.yaw,intro1};
   });
   const dx=to.x-p.x,dz=p.y-to.y;
   last={x:p.x,y:p.y};
   if(p.intro1||Math.hypot(dx,dz)<radius)return;
   await hold(walkKeys(dx,dz,p.yaw),130);
  }
  throw new Error(`CJ did not walk within ${radius} units of (${to.x}, ${to.y}): ${JSON.stringify(last)}`);
 };
 const hold=async(keys:string[],ms:number,mounted=false)=>{
  if(touch){
   try{
    await touch.drive(keys,mounted);
    await page.waitForTimeout(ms);
   }finally{await touch.drive([],mounted);}
   return;
  }
  try{
   for(const key of keys)await page.keyboard.down(key);
   await page.waitForTimeout(ms);
  }finally{
   for(const key of keys)await page.keyboard.up(key);
  }
 };
 const mount=async()=>{
  await enter();
  await page.waitForFunction(handle=>{
   const r=(window as any).__game.missionForProfiling().runtime;
   return r.world.pedVehicle(1)===handle&&!r.playerOnAMission()&&!r.game.alreadyRunningAMissionScript;
  },bike,{timeout:45000});
 };
 await walk(at,1.7);
 await mount();
 if(touch)await touch.tap('Arrows');
 // Turns from the connected nodes23/nodes15 surface route, ending on the cul-de-sac road.
 // Turn into the southbound lane before accelerating away from the alley.
 const route=[[2267.75,-1260],[2268.75,-1384.125],[2342.375,-1384.25],[2342.625,-1658.875],
  [2473.5,-1658.75],[2475.625,-1671.25],[2483.625,-1677]];
 let leg=0,remounts=0,arrived=false;
 const recent:unknown[]=[];
 const deadline=Date.now()+210000;
 while(Date.now()<deadline){
  const p=await page.evaluate(handle=>{
   const g=(window as any).__game,m=g.missionForProfiling(),b=m.vehicles.entity(handle);
   if(!b||b.wrecked)throw new Error('The original tutorial BMX is no longer rideable.');
   const p=b.body.translation(),q=b.body.rotation(),v=b.body.linvel();
   const contacts=new Set<string>(),sources=g.terrainForProfiling()?.sources;
   const physics=g.sim.world as import('@dimforge/rapier3d-compat').World;
   for(let i=0;i<b.body.numColliders();i++){
    physics.contactPairsWith(b.body.collider(i),other=>{
     if(other.isSensor())return;
     const owner=other.parent()?.handle,fleet=g.fleet();
     const car=owner===undefined?undefined:fleet?.carByBody(owner)??fleet?.vehicleByBody(owner);
     contacts.add(sources?.get(other.handle)?.modelName??(car?`vehicle ${car.modelId}`:`collider ${other.handle}`));
    });
   }
   return {ms:g.gameTimeMs(),x:p.x,y:-p.z,fx:-2*(q.x*q.z+q.w*q.y),fy:1-2*(q.x*q.x+q.y*q.y),yawRate:b.body.angvel().y,speed:Math.hypot(v.x,v.z),
    riding:m.runtime.world.pedVehicle(1)===handle&&b.occupied,contacts:[...contacts]};
  },bike);
  await touch?.sampleTutorial?.({...p,leg});
  recent.push({leg,x:p.x,y:p.y,speed:p.speed,riding:p.riding,contacts:p.contacts});
  if(recent.length>8)recent.shift();
  if(!p.riding){
   if(++remounts>2)throw new Error(`CJ repeatedly left the tutorial BMX: ${JSON.stringify(recent)}`);
   await page.waitForFunction(()=>{
    const {sim}=(window as any).__game;
    return sim.player.grounded&&sim.knockdown===0;
   });
   await walk(p,1.7);
   await mount();
   continue;
  }
  while(leg<route.length-1&&Math.hypot(route[leg][0]-p.x,route[leg][1]-p.y)<2.25)leg++;
  const dx=route[leg][0]-p.x,dy=route[leg][1]-p.y,distance=Math.hypot(dx,dy);
  if(leg===route.length-1&&distance<3){
   if(p.speed<1){arrived=true;break;}
   await hold(['Space'],140,true);
   continue;
  }
  // Aim a short distance along the lane. Aiming at the far junction lets the
  // steering dead zone hide an entire lane of sideways drift on long streets.
  let aimX=dx,aimY=dy;
  if(leg>0&&distance>18){
   const sx=route[leg][0]-route[leg-1][0],sy=route[leg][1]-route[leg-1][1];
   const length=Math.hypot(sx,sy);
   const back=Math.max(0,(dx*sx+dy*sy)/length-18);
   aimX-=back*sx/length;
   aimY-=back*sy/length;
  }
  const angle=Math.atan2(p.fx*aimY-p.fy*aimX,p.fx*aimX+p.fy*aimY),steer=angle-p.yawRate*.1;
  const pace=distance<8||Math.abs(angle)>.6?3.5:Math.abs(angle)>.3||distance<18?6:9;
  const keys=steer>.1?['ArrowLeft']:steer<-.1?['ArrowRight']:[];
  if(p.speed<pace)keys.push('KeyW');
  else if(p.speed>pace+2)keys.push('Space');
  await hold(keys,135,true);
 }
 if(!arrived)throw new Error(`Tutorial BMX did not reach Grove Street: ${JSON.stringify(recent)}`);
 await enter(true);
 await page.waitForFunction(()=>(window as any).__game.missionForProfiling().runtime.world.pedVehicle(1)==null);
 const {contact,exit,bikeAt}=await page.evaluate(handle=>{
  const r=(window as any).__game.missionForProfiling().runtime;
  return {contact:{x:r.globals.getFloat32(459*4,true),y:r.globals.getFloat32(460*4,true)},
   exit:r.world.pedPosition(1),bikeAt:r.world.vehiclePosition(handle)};
 },bike);
 const dx=exit.x-bikeAt.x,dy=exit.y-bikeAt.y,distance=Math.hypot(dx,dy);
 if(distance>.1)await walk({x:exit.x+3*dx/distance,y:exit.y+3*dy/distance},.9);
 // Approach the marker along the sidewalk rather than through the car parked in front of the house.
 await walk({x:2486,y:-1684},1.1);
 await walk(contact,1);
 await waitForIntro1(page);
}

export async function launchIntro1AtJohnsonHouse(page:Page,bike:number,at:{x:number;y:number;z:number}){
 // Assist the walk, but let normal input mount the original bike and end INTRO.
 await page.evaluate(({x,y,z})=>(window as any).__game.missionForProfiling().runtime.world.setPedCoordinates(1,x-1.1,y,z),at);
 await page.waitForFunction(()=>(window as any).__game.sim.player.grounded);
 await page.keyboard.press('KeyF',{delay:150});
 await page.waitForFunction(handle=>{
  const r=(window as any).__game.missionForProfiling().runtime;
  return r.world.pedVehicle(1)===handle&&!r.playerOnAMission()&&!r.game.alreadyRunningAMissionScript;
 },bike,{timeout:45000});
 await page.keyboard.press('KeyF',{delay:150});
 await page.waitForFunction(()=>(window as any).__game.missionForProfiling().runtime.world.pedVehicle(1)==null);
 await page.evaluate(()=>{
  const r=(window as any).__game.missionForProfiling().runtime;
  const [x,y,z]=[459,460,461].map(i=>r.globals.getFloat32(i*4,true));
  r.world.setPedCoordinates(1,x,y,z);
 });
 await waitForIntro1(page);
}

async function waitForIntro1(page:Page){
 await page.waitForFunction(()=>{
  const r=(window as any).__game.missionForProfiling().runtime;
  return r.playerOnAMission()&&r.active.some(({thread}:any)=>thread.name==='INTRO1'&&thread.thisMustBeTheOnlyMissionRunning);
 },undefined,{timeout:45000});
}
