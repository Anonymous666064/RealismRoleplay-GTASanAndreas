import {expect,test} from '@playwright/test';

test('Stowaway runs the convoy, cargo bay, and parachute escape',async({page})=>{
 test.setTimeout(150000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(()=>localStorage.setItem('web-gta.progress.v1',JSON.stringify({
  version:1,cityUnlocked:3,ownedProperties:[['3411,20245',80000]],
  savedLocation:{x:429,y:2535.52,z:15.54,heading:0,timeMinutes:720},flyingSkill:600,
  flightSchool:{bestScores:Array(10).fill(85),unlocked:12,selected:12,introduced:true,licenceNoticeShown:true},
  flightSchoolStory:{stage:6,hasStoryMarker:true},
 })));
 await page.goto('/?area=verdant-meadows');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await page.waitForFunction(()=>{
  const g=(window as any).__game,s=g?.state(),m=g?.missionForProfiling();
  return s?.player.grounded&&!s.terrainHold&&s.fadeAlpha===0&&Math.abs(s.player.position.x-429)<2&&
   m?.runtime.active.some(({thread}:any)=>thread.name==='DESERT');
 },undefined,{timeout:30000});
 await page.evaluate(()=>{
  const g=(window as any).__game,{world,globals,game}=g.missionForProfiling().runtime;
  const recordings=game.carRecordingVehicles;
  const vehicle=recordings.vehicle;
  recordings.vehicle=(handle:number)=>{
   const actor=vehicle(handle);
   const playback=game.vehicleRecordings.playbacks.find((p:any)=>p?.vehicle===handle&&p.fileNumber===150);
   const last=playback?.frames?.at(-1);
   if(!actor||!last)return actor;
   // The adapter is cached across recordings. Watch this lookup and sample after both handoff calls.
   let cleared=false,restored=false;
   const capture=()=>{
    if(!cleared||!restored)return;
    const plane=g.missionForProfiling().vehicles.entity(handle);
    const position=actor.getMatrix().position,velocity=actor.getMoveSpeed();
    (window as any).__stowawayRecordingHandoff={dynamic:plane.body.isDynamic(),slot:plane.recordingSlot,
     positionError:Math.hypot(...position.map((v:number,i:number)=>v-last.position[i])),
     velocityError:Math.hypot(...velocity.map((v:number,i:number)=>v-last.velocity[i]))};
   };
   return Object.create(actor,{
    setRecordingId:{value:(slot:number)=>{actor.setRecordingId?.(slot);cleared=slot<0;capture();}},
    setDisableCollisionForce:{value:(disabled:boolean)=>{actor.setDisableCollisionForce?.(disabled);restored=!disabled;capture();}},
   });
  };
  const marker=game.radar.traces[game.radar.index(globals.getUint32(581*4,true))];
  if(!marker)throw new Error('The saved airstrip contact is missing.');
  const {x,y,z}=marker.position,floor=g.groundAt(x,-y,z+4);
  if(floor===null)throw new Error('The airstrip contact has no supporting ground.');
  world.setPedCoordinatesNoOffset(1,x,y,floor);
 });

 const convoy=await page.waitForFunction(()=>{
  const m=(window as any).__game.missionForProfiling(),{game,missionLocals,world}=m.runtime;
  const plane=missionLocals.getInt32(34*4,true),path=game.vehicleRecordings.playbacks;
  const files=[168,450,452,453];
  if(!files.every(file=>path.some((p:any)=>p?.fileNumber===file)))return false;
  const position=world.vehiclePosition(plane);
  return position?.x<-150&&{plane,x:position.x,widescreen:game.widescreenOn,control:m.playerControl};
 },undefined,{timeout:30000}).then(handle=>handle.jsonValue());
 expect(convoy).toMatchObject({widescreen:true,control:false});
 await page.waitForFunction(({plane,x})=>{
  const {game,world}=(window as any).__game.missionForProfiling().runtime;
  return game.vehicleRecordings.isPlaybackGoingOn(plane)&&world.vehiclePosition(plane).x>x+10;
 },convoy as {plane:number;x:number},{timeout:12000});

 await page.waitForFunction(()=>{
  const m=(window as any).__game.missionForProfiling();
  return m.runtime.game.cutscene.running&&m.runtime.missionLocals.getInt32(68*4,true)===21;
 },undefined,{timeout:30000});
 await page.keyboard.press('Enter',{delay:150});
 await page.waitForFunction(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),{game,missionLocals}=m.runtime;
  const bike=g.fleet()?.occupiedBike;
  return missionLocals.getInt32(68*4,true)===2&&m.playerControl&&!game.widescreenOn&&bike?.modelId===461&&bike.scriptAirResistance!==undefined;
 },undefined,{timeout:30000});
 const chase=()=>page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),{game,missionLocals,world}=m.runtime;
  const id=missionLocals.getInt32(34*4,true),plane=m.vehicles.entity(id),bike=g.fleet()?.occupiedBike;
  const marker=missionLocals.getInt32(56*4,true);
  return {plane:world.vehiclePosition(id),ramp:plane?.movingComponentOffset(),bike:bike?.snapshot(),drag:bike?.scriptAirResistance,
   track:game.vehicleRecordings.playbacks[plane?.recordingSlot]?.fileNumber,target:game.objects.at(marker).position,
   failed:m.gaveUp,skipped:[...m.skipped.values()].filter((entry:any)=>entry.thread==='DESERT9')};
 });
 const start=await chase();
 expect(start).toMatchObject({track:149,bike:{modelId:461,occupied:true},failed:[],skipped:[]});
 expect(start.ramp).toBeCloseTo(.375,5);
 expect(start.target.x-start.plane.x).toBeCloseTo(15.223,2);
 expect(start.drag).toBeCloseTo(.004,7);
 await page.keyboard.down('KeyW');
 try{
  await page.keyboard.down('KeyA');
  try{
   await expect.poll(async()=>((await chase()).bike?.position.z??-Infinity)-start.bike.position.z,{timeout:6000,intervals:[80]}).toBeGreaterThan(1.5);
  }finally{await page.keyboard.up('KeyA');}
  await expect.poll(async()=>start.plane.x-(await chase()).plane.x,{timeout:6000,intervals:[80]}).toBeGreaterThan(8);
 }finally{await page.keyboard.up('KeyW');}
 const moving=await chase();
 expect(moving.bike.occupied).toBe(true);
 expect(moving.bike.speed).toBeGreaterThan(10);
 expect(moving.target.x-start.target.x).toBeLessThan(-8);

 // Stage the final meters of the pursuit. Keyboard input crosses the moving ramp marker.
 await page.evaluate(()=>{
  const {world,game,missionLocals}=(window as any).__game.missionForProfiling().runtime;
  const bike=missionLocals.getInt32(35*4,true),marker=game.objects.at(missionLocals.getInt32(56*4,true)).position;
  world.setCarCoordinatesNoOffset(bike,marker.x+9,marker.y,marker.z);
  world.setVehicleHeading(bike,90);
  world.setVehicleForwardSpeed(bike,27);
 });
 await page.keyboard.down('KeyW');
 try{
  await page.waitForFunction(()=>{
   const m=(window as any).__game.missionForProfiling(),{game,missionLocals}=m.runtime;
   return missionLocals.getInt32(68*4,true)===3&&game.widescreenOn&&!m.playerControl;
  },undefined,{timeout:10000});
 }finally{await page.keyboard.up('KeyW');}
 await page.waitForFunction(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),{game,missionLocals}=m.runtime;
  return missionLocals.getInt32(68*4,true)===4&&m.playerControl&&!game.widescreenOn&&g.state().player.position.y>1900;
 },undefined,{timeout:30000});
 const handoff=await page.evaluate(()=>({...(window as any).__stowawayRecordingHandoff,
  released:(window as any).__game.carRecordings().framesOf(150)===undefined}));
 expect(handoff).toMatchObject({dynamic:true,slot:-1,released:true});
 expect(handoff.positionError).toBeLessThan(.001);
 expect(handoff.velocityError).toBeLessThan(.001);
 await page.evaluate(()=>(window as any).__game.turnPlayer(0));
 await page.keyboard.press('ControlLeft',{delay:130});
 await page.waitForFunction(()=>{
  const weapons=(window as any).__game.weapons();
  return weapons.snapshot().satchels===1&&weapons.inventory.selected===40;
 });
 await page.keyboard.press('KeyE',{delay:140});
 await page.waitForFunction(()=>(window as any).__game.weapons().inventory.selected===0);

 let fell=false,gotUp=false;
 const walkTo=async(x:number,z:number,radius=.35)=>{
  await page.keyboard.down('KeyW');
  try{
   const deadline=Date.now()+33000;
   while(Date.now()<deadline){
    const state=await page.evaluate(({x,z,radius})=>{
     const g=(window as any).__game,m=g.missionForProfiling(),{world,missionLocals}=m.runtime;
     const p=g.sim.player.position,distance=Math.hypot(x-p.x,z-p.z);
     if(distance>radius&&g.sim.knockdown===0)g.turnPlayer(Math.atan2(x-p.x,z-p.z));
     return {distance,barrelHit:missionLocals.getInt32(113*4,true)>0,fall:world.pedIsPlayingAnim(1,'KO_SKID_FRONT'),
      getUp:world.pedIsPlayingAnim(1,'GETUP'),alive:g.sim.player.health>0,errors:m.gaveUp};
    },{x,z,radius});
    expect(state.errors).toEqual([]);
    expect(state.alive).toBe(true);
    fell||=state.barrelHit&&state.fall;
    gotUp||=fell&&state.getUp;
    if(state.distance<=radius)return;
    await page.waitForTimeout(85);
   }
   throw new Error(`The player could not reach (${x}, ${z}) in the cargo bay.`);
  }finally{await page.keyboard.up('KeyW');}
 };
 await walkTo(315.75,-1024.55);
 await walkTo(315.75,-983.6);
 expect(fell).toBe(true);
 expect(gotUp).toBe(true);
 await walkTo(318,-983.6);
 await walkTo(318,-981.25);

 const guard=()=>page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),id=m.runtime.missionLocals.getInt32(44*4,true);
  const position=m.peds.positionOf(id),health=m.peds.entity(id)?.health;
  if(!position||health===undefined)throw new Error('The guard carrying the parachute is missing.');
  return {x:position.x,z:-position.y,health};
 });
 for(let attempt=0;attempt<12;attempt++){
  const target=await guard();
  if(target.health<=0)break;
  await walkTo(target.x,target.z,1.08);
  await page.evaluate(({x,z})=>{
   const g=(window as any).__game,p=g.sim.player.position;
   g.turnPlayer(Math.atan2(x-p.x,z-p.z));
  },await guard());
  await page.keyboard.press('ControlLeft',{delay:180});
  await page.waitForTimeout(360);
 }
 expect((await guard()).health).toBe(0);
 await page.waitForFunction(()=>{
  const g=(window as any).__game,m=g.missionForProfiling();
  return m.runtime.missionLocals.getInt32(173*4,true)===2&&g.weapons().inventory.selected===46;
 },undefined,{timeout:5000});

 // Return through the center aisle and down the rear ramp to trigger the script's detonation.
 await walkTo(318,-983.6);
 await walkTo(315.75,-983.6);
 await walkTo(315.75,-1024.55);
 await walkTo(316.1,-1028.4);
 await page.evaluate(()=>(window as any).__game.turnPlayer(Math.PI));
 await page.keyboard.down('KeyW');
 try{
  await page.waitForFunction(()=>{
   const m=(window as any).__game.missionForProfiling(),{missionLocals}=m.runtime;
   return missionLocals.getInt32(68*4,true)===9&&missionLocals.getInt32(178*4,true)===1&&missionLocals.getInt32(180*4,true)===1;
  },undefined,{timeout:12000});
 }finally{await page.keyboard.up('KeyW');}

 const passed=await page.waitForFunction(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),{game,globals}=m.runtime;
  if(game.missionPassedKey!=='DESERT9'||m.playerOnAMission()||!m.playerControl)return false;
  return {stage:globals.getInt32(593*4,true),chute:globals.getInt32(1511*4,true),money:g.sim.money,
   health:g.sim.player.health,proofs:g.sim.playerProofs,widescreen:game.widescreenOn,sprintDisabled:game.playerInfo.sprintDisabled,
   failed:m.gaveUp,skipped:[...m.skipped.values()].filter((entry:any)=>entry.thread==='DESERT9')};
 },undefined,{timeout:20000}).then(handle=>handle.jsonValue());
 expect(passed).toEqual({stage:7,chute:0,money:20000,health:100,widescreen:false,sprintDisabled:false,
  proofs:{bullet:false,fire:false,explosion:false,collision:false,melee:false},failed:[],skipped:[]});
 await page.waitForFunction(()=>(window as any).__game.missionForProfiling().runtime.globals.getInt32(1513*4,true)===1);
 await page.keyboard.press('ControlLeft',{delay:190});
 await page.waitForFunction(()=>{
  const g=(window as any).__game,{globals}=g.missionForProfiling().runtime;
  return globals.getInt32(1513*4,true)===3&&g.sim.player.verticalSpeed>-10;
 },undefined,{timeout:12000});
 expect(errors).toEqual([]);
});
