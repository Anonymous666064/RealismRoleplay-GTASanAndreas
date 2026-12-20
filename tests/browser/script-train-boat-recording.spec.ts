import {expect,test,type Page} from '@playwright/test';
import {endStoryMission} from './freeRoam';

async function openMissionCommands(page:Page,missionIndex:number){
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});
 await endStoryMission(page);
 return page.evaluateHandle(async missionIndex=>{
  const game=(window as any).__game,mission=game.missionForProfiling(),runtime=mission.runtime;
  const path='/src/assets/scm.ts',{readScmHeader,decodeScmInstruction}=await import(/* @vite-ignore */ path);
  const bytes=new Uint8Array(await(await fetch('/play/world/files/scripts/main.scm')).arrayBuffer());
  const block=readScmHeader(bytes).missions[missionIndex];
  return {
   game,mission,runtime,
   run:(offset:number,name:string,local:number,handle=0,otherLocals:Record<number,number>={})=>{
    if(offset<block.start||offset>=block.end)throw new Error(`Offset ${offset} is outside mission ${missionIndex}`);
    const instruction=decodeScmInstruction(bytes,offset,block.end);
    if(instruction.name!==name)throw new Error(`Expected ${name} at ${offset}, got ${instruction.name}`);
    const length=instruction.end-offset,code=new Uint8Array(length+2);
    code.set(bytes.subarray(offset,instruction.end));code.set([0x4e,0],length);
    const thread=runtime.start(0,[],{space:code,mission:true}).thread;
    thread.usesMissionCleanup=false;
    thread.locals.setInt32(local*4,handle,true);
    for(const [index,value] of Object.entries(otherLocals))thread.locals.setInt32(Number(index)*4,value,true);
    thread.run(game.gameTimeMs(),100,1);
    return thread.locals.getInt32(local*4,true);
   },
  };
 },missionIndex);
}

test('RYDER3 releases its recorded freight engine back onto the rails with its flatcar',async({page})=>{
 test.setTimeout(180000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 const scene=await openMissionCommands(page,25);
 const handle=await scene.evaluate(s=>s.run(791530,'CREATE_MISSION_TRAIN',129));
 await expect.poll(()=>scene.evaluate((s,h)=>!!s.mission.vehicles.entity(h),handle),{timeout:60000}).toBe(true);
 const before=await scene.evaluate((s,h)=>{
  const engine=s.mission.vehicles.entity(h),coupled=s.runtime.world.trainCarriage(h,1);
  s.run(791581,'FREEZE_CAR_POSITION',129,h);
  s.run(798601,'REQUEST_CAR_RECORDING',129,h);
  return {distance:engine.carriage.railDistance,type:engine.body.bodyType(),coupled};
 },handle);
 expect(before.coupled).toBeGreaterThan(0);
 await expect.poll(()=>scene.evaluate(s=>s.runtime.game.vehicleRecordings.hasRecordingFileBeenLoaded(490)),{timeout:30000}).toBe(true);
 await scene.evaluate((s,h)=>{
  s.run(799085,'FREEZE_CAR_POSITION',129,h);
  s.run(799092,'START_PLAYBACK_RECORDED_CAR',129,h);
 },handle);
 const sample=()=>scene.evaluate((s,{handle,coupled})=>{
  const engine=s.mission.vehicles.entity(handle),flatcar=s.mission.vehicles.entity(coupled),p=engine.body.translation(),back=flatcar.body.translation();
  const playback=s.runtime.game.vehicleRecordings.playbacks[engine.recordingSlot];
  return {clock:playback?.runningTime??-1,slot:engine.recordingSlot,type:engine.body.bodyType(),position:p,
   distance:engine.carriage.railDistance,gap:Math.hypot(p.x-back.x,p.z-back.z)};
 },{handle,coupled:before.coupled});
 await expect.poll(async()=>{
  const current=await sample();
  return current.clock>1000&&Math.abs(current.distance-before.distance)>10&&current.gap>10&&current.gap<30?true:current;
 },{timeout:20000}).toBe(true);
 const released=await scene.evaluate((s,h)=>{
  const engine=s.mission.vehicles.entity(h),position=engine.body.translation(),speed=engine.carriage.speed;
  s.run(803167,'STOP_PLAYBACK_RECORDED_CAR',129,h);
  return {position,speed};
 },handle);
 expect(Math.abs(released.speed)).toBeGreaterThan(.05);
 await expect.poll(async()=>{
  const stopped=await sample(),delta=Math.hypot(stopped.position.x-released.position.x,stopped.position.z-released.position.z);
  return stopped.slot===-1&&stopped.type===before.type&&delta>.3&&delta<25&&stopped.gap>10&&stopped.gap<30?true:{...stopped,delta};
 },{timeout:10000}).toBe(true);
 expect(errors).toEqual([]);
});

test('STEAL2 pauses and restarts the tram between adjacent recordings',async({page})=>{
 test.setTimeout(180000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 const scene=await openMissionCommands(page,68);
 const handle=await scene.evaluate(s=>s.run(1737037,'CREATE_MISSION_TRAIN',95));
 await expect.poll(()=>scene.evaluate((s,h)=>!!s.mission.vehicles.entity(h),handle),{timeout:60000}).toBe(true);
 await scene.evaluate((s,h)=>{
  s.run(1757187,'REQUEST_CAR_RECORDING',95,h);
  s.run(1757206,'REQUEST_CAR_RECORDING',95,h);
 },handle);
 await expect.poll(()=>scene.evaluate(s=>[77,78].every(file=>s.runtime.game.vehicleRecordings.hasRecordingFileBeenLoaded(file))),{timeout:30000}).toBe(true);
 const railType=await scene.evaluate((s,h)=>{
  const type=s.mission.vehicles.entity(h).body.bodyType();
  s.run(1737991,'START_PLAYBACK_RECORDED_CAR',95,h);
  return type;
 },handle);
 const state=(s:any,h:number)=>{
  const tram=s.mission.vehicles.entity(h),records=s.runtime.game.vehicleRecordings;
  const playback=records.playbacks[tram.recordingSlot];
  return {slot:tram.recordingSlot,type:tram.body.bodyType(),file:playback?.fileNumber??-1,
   clock:playback?.runningTime??-1,position:tram.body.translation(),frameTime:s.game.gameTimeMs(),
   references:records.references(77)};
 };
 const read=()=>scene.evaluate(state,handle);
 await expect.poll(async()=>(await read()).clock,{timeout:15000}).toBeGreaterThan(500);
 await scene.evaluate((s,h)=>s.run(1738295,'PAUSE_PLAYBACK_RECORDED_CAR',95,h),handle);
 const paused=await read();
 await expect.poll(async()=>(await read()).frameTime).toBeGreaterThan(paused.frameTime+250);
 expect(await read()).toMatchObject({file:77,clock:paused.clock,position:paused.position});
 await scene.evaluate((s,h)=>{
  s.run(1738931,'UNPAUSE_PLAYBACK_RECORDED_CAR',95,h);
  s.runtime.game.vehicleRecordings.setSpeed(h,4);
 },handle);
 await expect.poll(read,{timeout:20000}).toMatchObject({slot:-1,type:railType,references:0});
 const end=await read();
 expect(Math.hypot(end.position.x+1613.75,end.position.z+920.875)).toBeLessThan(15);
 await scene.evaluate((s,h)=>s.run(1739141,'START_PLAYBACK_RECORDED_CAR',95,h),handle);
 await expect.poll(async()=>{
  const current=await read();
  return current.file===78&&current.type!==railType&&current.position.x<end.position.x-5?true:current;
 },{timeout:15000}).toBe(true);
 expect(errors).toEqual([]);
});

test('the boat school Coastguard follows its demonstration clip and releases the hull',async({page})=>{
 test.setTimeout(180000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 const scene=await openMissionCommands(page,119);
 const {handle,heli}=await scene.evaluate(s=>({handle:s.run(2815782,'CREATE_CAR',37),heli:s.run(2817248,'CREATE_CAR',46)}));
 await expect.poll(()=>scene.evaluate((s,handles)=>handles.every(h=>!!s.mission.vehicles.entity(h)),[handle,heli]),{timeout:60000}).toBe(true);
 const {idleType,driver}=await scene.evaluate((s,{handle,heli})=>{
  const driver=s.run(2815824,'CREATE_CHAR_INSIDE_CAR',39,0,{37:handle});
  s.run(2815862,'ATTACH_CAMERA_TO_VEHICLE_LOOK_AT_VEHICLE',46,heli,{37:handle});
  s.run(2845866,'REQUEST_CAR_RECORDING',37,handle);
  return {idleType:s.mission.vehicles.entity(handle).body.bodyType(),driver};
 },{handle,heli});
 const engine=()=>scene.evaluate(async(s,h)=>{
  const path='/src/audio/native/worldVehicleAudio.ts';
  const {worldBoatAudioInput}=await import(/* @vite-ignore */ path);
  const boat=s.mission.vehicles.entity(h),{status,engineOn,playerDriver}=worldBoatAudioInput(boat,true);
  return {status,engineOn,playerDriver};
 },handle);
 await expect.poll(()=>scene.evaluate((s,h)=>!!s.mission.peds.entity(h),driver),{timeout:30000}).toBe(true);
 expect(await engine()).toEqual({status:'physics',engineOn:true,playerDriver:false});
 await scene.evaluate((s,h)=>s.runtime.world.setVehicleEngineOn(h,false),handle);
 expect(await engine()).toEqual({status:'physics',engineOn:false,playerDriver:false});
 await scene.evaluate((s,h)=>s.runtime.world.setVehicleEngineOn(h,true),handle);
 await expect.poll(()=>scene.evaluate(s=>s.runtime.game.vehicleRecordings.hasRecordingFileBeenLoaded(752)),{timeout:30000}).toBe(true);
 await scene.evaluate((s,h)=>s.run(2845880,'START_PLAYBACK_RECORDED_CAR',37,h),handle);
 const sample=()=>scene.evaluate((s,h)=>{
  const boat=s.mission.vehicles.entity(h),playback=s.runtime.game.vehicleRecordings.playbacks[boat.recordingSlot];
  const p=boat.body.translation(),speed=boat.body.linvel();
  let error=-1;
  if(playback){
   const a=playback.frames[playback.index/32],b=playback.frames[playback.index/32+1];
   const blend=(playback.runningTime-a.time)/(b.time-a.time);
   const [x,y,z]=a.position.map((value:number,i:number)=>value+(b.position[i]-value)*blend);
   error=Math.hypot(p.x-x,p.y-z,p.z+y);
  }
  const player=s.game.sim.player.position,[x,y,z]=s.game.state().camera.position;
  const depth=boat.root.getObjectByName('Boat water depth mask');
  return {slot:boat.recordingSlot,type:boat.body.bodyType(),enabled:boat.body.isEnabled(),error,visible:boat.root.visible,
   depthIndices:depth?.geometry.index.count??0,
   cameraDistance:Math.hypot(p.x-x,p.y-y,p.z-z),playerDistance:Math.hypot(p.x-player.x,p.y-player.y,p.z-player.z),
   westward:speed.x<-.5,distance:Math.abs(p.x+2323.627),references:s.runtime.game.vehicleRecordings.references(752)};
 },handle);
 await expect.poll(async()=>{
  const current=await sample();
  return current.error>=0&&current.error<.1&&current.enabled&&current.visible&&current.depthIndices===12&&current.westward&&current.distance>5&&
   current.type!==idleType&&current.cameraDistance<250&&current.playerDistance>250?true:current;
 },{timeout:20000}).toBe(true);
 await scene.evaluate((s,h)=>s.run(2846619,'STOP_PLAYBACK_RECORDED_CAR',37,h),handle);
 expect(await sample()).toMatchObject({slot:-1,type:idleType,references:0});
 expect(await engine()).toEqual({status:'physics',engineOn:true,playerDriver:false});
 await scene.evaluate((s,h)=>s.runtime.world.boatStop(h),handle);
 await expect.poll(async()=>{
  const current=await sample();
  return current.enabled&&current.visible&&current.playerDistance>250&&current.cameraDistance<250;
 }).toBe(true);
 expect(await engine()).toEqual({status:'physics',engineOn:false,playerDriver:false});
 await scene.evaluate((s,driver)=>s.run(2846683,'DELETE_CHAR',39,driver),driver);
 expect(await engine()).toEqual({status:'abandoned',engineOn:false,playerDriver:false});
 await scene.evaluate((s,h)=>s.run(2847203,'WARP_CHAR_INTO_CAR',37,h),handle);
 expect(await engine()).toEqual({status:'player',engineOn:true,playerDriver:true});
 expect(errors).toEqual([]);
});

test('both boat-school Vortex demonstrations run outside the player’s driving range',async({page})=>{
 test.setTimeout(180000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 const scene=await openMissionCommands(page,119);
 const heli=await scene.evaluate(s=>s.run(2817248,'CREATE_CAR',46));
 await expect.poll(()=>scene.evaluate((s,h)=>!!s.mission.vehicles.entity(h),heli),{timeout:60000}).toBe(true);
 const clips=[
  {file:759,create:2824441,request:2846076,start:2846138,camera:2824567},
  {file:760,create:2826321,request:2846194,start:2846208,camera:2826401},
 ];
 for(const clip of clips){
  const handle=await scene.evaluate((s,clip)=>{
   const h=s.run(clip.create,'CREATE_CAR',37);
   s.run(clip.request,'REQUEST_CAR_RECORDING',37,h);
   return h;
  },clip);
  await expect.poll(()=>scene.evaluate((s,{handle,file})=>!!s.mission.vehicles.entity(handle)&&s.runtime.game.vehicleRecordings.hasRecordingFileBeenLoaded(file),{handle,file:clip.file}),{timeout:60000}).toBe(true);
  const idleType=await scene.evaluate((s,{handle,heli,clip})=>{
   const car=s.mission.vehicles.entity(handle),[x,y]=s.game.carRecordings().framesOf(clip.file)[0].position;
   s.runtime.world.setVehicleCoordinates(heli,x-10,y-20,10);
   s.run(clip.camera,'ATTACH_CAMERA_TO_VEHICLE_LOOK_AT_VEHICLE',46,heli,{37:handle});
   const type=car.car.body.bodyType();
   s.run(clip.start,'START_PLAYBACK_RECORDED_CAR',37,handle);
   return type;
  },{handle,heli,clip});
  const read=()=>scene.evaluate(async(s,{handle,heli})=>{
   const audioModule='/src/audio/native/worldVehicleAudio.ts';
   const {worldCarAudioInput}=await import(audioModule);
   const car=s.mission.vehicles.entity(handle),body=car.car.body,at=body.translation(),player=s.game.sim.player.position;
   const p=s.runtime.game.vehicleRecordings.playbacks[car.recordingSlot],root=car.car.root;
   const [x,y,z]=s.game.state().camera.position;
   if(p)s.runtime.world.setVehicleCoordinates(heli,at.x-10,-at.z-20,10);
   const blades=root.getObjectByName('static_prop'),blur=root.getObjectByName('moving_prop');
   return {model:car.modelId,slot:car.recordingSlot,file:p?.fileNumber??-1,clock:p?.runningTime??-1,enabled:body.isEnabled(),
    type:body.bodyType(),nearDrawnPose:root.position.distanceTo(at)<1,visible:root.visible&&root.children.length>0,
    cameraDistance:Math.hypot(at.x-x,at.y-y,at.z-z),
    propeller:car.hovercraftPropellerSpeed,bladeSine:blades?.matrix.elements[8],blurVisible:blur?.visible,engineOn:worldCarAudioInput(car,true).engineOn,
    speed:Math.hypot(body.linvel().x,body.linvel().z),playerDistance:Math.hypot(player.x-at.x,player.z-at.z)};
  },{handle,heli});
  await expect.poll(async()=>{
   const v=await read();
   return v.file===clip.file&&v.clock>2000&&v.model===539&&v.enabled&&v.type!==idleType&&v.visible&&
    v.nearDrawnPose&&v.speed>1&&v.playerDistance>1000&&v.cameraDistance<50&&
    v.engineOn&&v.propeller>.02&&Math.abs(v.bladeSine)>.05&&v.blurVisible===false?true:v;
  },{timeout:12000}).toBe(true);
  const offAt=await scene.evaluate((s,handle)=>{
   const car=s.mission.vehicles.entity(handle);
   s.runtime.world.setVehicleEngineOn(handle,false);
   return {clock:s.runtime.game.vehicleRecordings.playbacks[car.recordingSlot].runningTime,propeller:car.hovercraftPropellerSpeed};
  },handle);
  await expect.poll(async()=>{
   const v=await read();
   return v.file===clip.file&&v.clock>offAt.clock+400&&v.nearDrawnPose&&!v.engineOn&&v.propeller<offAt.propeller-.005?true:v;
  },{timeout:8000}).toBe(true);
  const restartedAt=await scene.evaluate((s,handle)=>{
   const car=s.mission.vehicles.entity(handle);
   s.runtime.world.setVehicleEngineOn(handle,true);
   return car.hovercraftPropellerSpeed;
  },handle);
  await expect.poll(async()=>{const v=await read();return v.file===clip.file&&v.engineOn&&v.propeller>restartedAt+.002;}).toBe(true);
  await scene.evaluate((s,h)=>s.run(2846619,'STOP_PLAYBACK_RECORDED_CAR',37,h),handle);
  await expect.poll(read).toMatchObject({slot:-1,type:idleType,enabled:false,engineOn:true});
  await scene.evaluate((s,h)=>s.run(2846640,'DELETE_CAR',37,h),handle);
 }
 expect(errors).toEqual([]);
});

test('the moving boat-school camera streams the docks while the player stays on their own terrain',async({page},info)=>{
 test.setTimeout(180000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 const scene=await openMissionCommands(page,119);
 const {handle,heli}=await scene.evaluate(s=>({handle:s.run(2826321,'CREATE_CAR',37),heli:s.run(2826230,'CREATE_CAR',46)}));
 await expect.poll(()=>scene.evaluate((s,handles)=>handles.every(h=>!!s.mission.vehicles.entity(h)),[handle,heli]),{timeout:60000}).toBe(true);
 const bays=[{x:-2014.267,y:2365.429,z:6.051},{x:-2318.049,y:2312.302,z:10}];
 const initial=await scene.evaluate(s=>{
  const state=s.game.state();
  return {player:state.player.position,requests:state.following.requests};
 });
 await scene.evaluate((s,{handle,heli,at})=>{
  // Both mission scripts place the helicopter at craft XY minus (10, 20), height 10 (iOS BOAT at 2892963).
  s.runtime.world.setVehicleCoordinates(heli,at.x-10,at.y-20,10);
  s.run(2826401,'ATTACH_CAMERA_TO_VEHICLE_LOOK_AT_VEHICLE',46,heli,{37:handle});
 },{handle,heli,at:bays[0]});
 const read=()=>scene.evaluate((s,bays)=>{
  const state=s.game.state(),terrain=s.game.terrainForProfiling(),poses=terrain.parts.flatMap((part:any)=>part.placements);
  const detail=bays.map(at=>poses.filter((p:any)=>p.lodIndex>=0&&Math.hypot(p.position[0]-at.x,p.position[1]-at.y)<75).length);
  const shown=bays.map(at=>terrain.placementsNear(at.x,-at.y,90).filter((p:any)=>p.visible).length);
  const [x,y,z]=state.camera.position;
  const floor=s.game.groundAt(x,z);
  return {detail,shown,requests:state.following.requests,pending:state.following.pending,held:state.terrainHold,
   camera:bays.map(at=>Math.hypot(at.x-x,at.y+z)),cameraClearance:floor===null?null:y-floor,
   grounded:state.player.grounded,player:state.player.position};
 },bays);
 await expect.poll(async()=>{
  const at=await read();
  return at.camera[0]<55&&at.detail[0]>0&&at.shown[0]>0&&(at.cameraClearance??0)>0&&at.grounded&&!at.held?true:at;
 },{timeout:18000}).toBe(true);
 const first=await read();
 // Let the newly streamed models finish the native fade before capturing the shot.
 await page.waitForTimeout(650);
 await info.attach('Loaded shoreline from the boat-school camera',{body:await page.screenshot(),contentType:'image/png'});
 await scene.evaluate((s,{heli,at})=>s.runtime.world.setVehicleCoordinates(heli,at.x+10,at.y-20,10),{heli,at:bays[0]});
 await expect.poll(async()=>(await read()).camera[0]).toBeGreaterThan(first.camera[0]+3);
 expect((await read()).requests).toBe(first.requests);
 await scene.evaluate((s,{handle,heli,at})=>{
  s.runtime.world.setVehicleCoordinates(handle,at.x,at.y,at.z);
  s.runtime.world.setVehicleCoordinates(heli,at.x-10,at.y-20,at.z+17);
 },{handle,heli,at:bays[1]});
 await expect.poll(async()=>{
  const at=await read();
  return at.camera[1]<55&&at.detail[1]>0&&at.detail[0]===0&&at.grounded&&!at.held?true:at;
 },{timeout:18000}).toBe(true);
 const second=await read();
 expect(second.requests).toBeGreaterThan(first.requests);
 expect(second.requests-initial.requests).toBeLessThanOrEqual(4);
 expect(Math.hypot(second.player.x-initial.player.x,second.player.z-initial.player.z)).toBeLessThan(1);
 await scene.evaluate(s=>s.run(2846624,'RESTORE_CAMERA_JUMPCUT',0));
 await expect.poll(read,{timeout:18000}).toMatchObject({detail:[0,0],held:false,grounded:true,pending:null});
 expect(errors).toEqual([]);
});
