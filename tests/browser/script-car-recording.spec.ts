import {test,expect} from '@playwright/test';
import {scmOpcode} from '../../src/engine/scmOpcodes';
import {endStoryMission} from './freeRoam';
/** CVehicleRecording: REQUEST_CAR_RECORDING streams the file from carrec.img, and a playback puts the car on the
 * recording each frame, between the frames either side of its clock. INTRO waits on files 706 and 707. */
test('a script car plays back a recording streamed from carrec.img',async({page})=>{
 test.setTimeout(240000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling()?.snapshot()?.started??false),{timeout:60000}).toBe(true);
 await endStoryMission(page);
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.game.vehicleRecordings.requestRecordingFile(706));
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.game.vehicleRecordings.hasRecordingFileBeenLoaded(706)),{timeout:30000}).toBe(true);
 const start=await page.evaluate(()=>(window as any).__game.carRecordings().framesOf(706)[0].position);
 const car=await page.evaluate(p=>(window as any).__game.missionForProfiling().vehicles.create(596,{x:p[0],y:p[1],z:p[2]},0),start);
 await page.waitForFunction(c=>!!(window as any).__game.missionForProfiling().vehicles.entity(c),car,{timeout:60000});
 expect(await page.evaluate(c=>(window as any).__game.startCarPlayback(c,706),car)).toBe(0);
 // Sampled over the playback: the car is where the recording is at its clock.
 const samples:{d:number;t:number;drawn:number}[]=[];
 for(let k=0;k<6;k++){
  await page.waitForTimeout(1500);
  const s=await page.evaluate(c=>{const g=(window as any).__game,m=g.missionForProfiling(),p=m.runtime.game.vehicleRecordings.playbacks[0];if(!p)return undefined;
   const f=g.carRecordings().framesOf(706);let i=0;while(i+2<f.length&&f[i+1].time<=p.runningTime)i++;
   const a=f[i],b=f[i+1],u=Math.min(1,Math.max(0,(p.runningTime-a.time)/(b.time-a.time)));
   const want=[0,1,2].map(j=>a.position[j]*(1-u)+b.position[j]*u),at=m.vehicles.positionOf(c);
   // What is drawn: the render root, interpolated from where the step began to the body.
   const e=m.vehicles.entity(c),root=e.car.root.position,body=e.car.body.translation();
   return {t:p.runningTime,d:Math.hypot(at.x-want[0],at.y-want[1],at.z-want[2]),drawn:Math.hypot(root.x-body.x,root.y-body.y,root.z-body.z)};},car);
  if(s)samples.push(s);
 }
 expect(samples.length).toBeGreaterThan(2);
 expect(samples.at(-1)!.t).toBeGreaterThan(samples[0].t);
 // Within a few units: a frame's worth of the car's own motion between the sample and the render.
 for(const s of samples)expect(s.d).toBeLessThan(4);
 // The car is drawn where it is, not part way back to where the playback took it over (its step skipped the pose the
 // render interpolates from, so INTRO's police car was drawn trailing, low and turning early).
 for(const s of samples)expect(s.drawn).toBeLessThan(1);
 expect(errors).toEqual([]);
});

/** CVehicleRecording plays on any vehicle: TWAR7's Ballas rider leaves the house on a PCJ-600 along recording 30, and
 * the mission waits on him. The bike once stood still, its body never handed to the playback. */
test('a script bike plays back a recording too',async({page})=>{
 test.setTimeout(240000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling()?.snapshot()?.started??false),{timeout:60000}).toBe(true);
 await endStoryMission(page);
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.game.vehicleRecordings.requestRecordingFile(30));
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.game.vehicleRecordings.hasRecordingFileBeenLoaded(30)),{timeout:30000}).toBe(true);
 const start=await page.evaluate(()=>(window as any).__game.carRecordings().framesOf(30)[0].position);
 const bike=await page.evaluate(p=>(window as any).__game.missionForProfiling().vehicles.create(461,{x:p[0],y:p[1],z:p[2]},0),start);
 await page.waitForFunction(c=>!!(window as any).__game.missionForProfiling().vehicles.entity(c),bike,{timeout:60000});
 expect(await page.evaluate(c=>(window as any).__game.startCarPlayback(c,30),bike)).toBeGreaterThanOrEqual(0);
 const samples:{d:number;t:number;moved:number;enabled:boolean;visible:boolean;playerDistance:number}[]=[];
 for(let k=0;k<5;k++){
  await page.waitForTimeout(1200);
  const s=await page.evaluate(c=>{const g=(window as any).__game,m=g.missionForProfiling(),p=m.runtime.game.vehicleRecordings.playbacks.find((q:any)=>q&&q.fileNumber===30);if(!p)return undefined;
   const f=g.carRecordings().framesOf(30);let i=0;while(i+2<f.length&&f[i+1].time<=p.runningTime)i++;
   const a=f[i],b=f[i+1],u=Math.min(1,Math.max(0,(p.runningTime-a.time)/(b.time-a.time)));
   const want=[0,1,2].map(j=>a.position[j]*(1-u)+b.position[j]*u),at=m.vehicles.positionOf(c);
   const bike=m.vehicles.entity(c),player=g.sim.player.position;
   return {t:p.runningTime,d:Math.hypot(at.x-want[0],at.y-want[1],at.z-want[2]),moved:Math.hypot(at.x-f[0].position[0],at.y-f[0].position[1]),
    enabled:bike.body.isEnabled(),visible:bike.root.visible,playerDistance:Math.hypot(at.x-player.x,at.y+player.z)};},bike);
  if(s)samples.push(s);
 }
 expect(samples.length).toBeGreaterThan(1);
 expect(samples.at(-1)!.t).toBeGreaterThan(samples[0].t);
 for(const s of samples){
  expect(s.d).toBeLessThan(4);
  expect(s.playerDistance).toBeGreaterThan(250);
  expect(s).toMatchObject({enabled:true,visible:true});
 }
 expect(samples.at(-1)!.moved).toBeGreaterThan(3);
 expect(errors).toEqual([]);
});

test('a recording keeps scripted turn speed until a frame update or a same-frame stop',async({page})=>{
 test.setTimeout(90000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:45000});
 await endStoryMission(page);
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.game.vehicleRecordings.requestRecordingFile(706));
 await page.waitForFunction(()=>((window as any).__game.carRecordings().framesOf(706)?.length??0)>1,undefined,{timeout:15000});
 const handle=await page.evaluate(async()=>{
  const game=(window as any).__game,{vehicles}=game.missionForProfiling();
  const [x,y,z]=game.carRecordings().framesOf(706)[0].position;
  const car=vehicles.create(596,{x,y,z},90);
  if(!await vehicles.whenSettled(car))throw new Error('Playback car could not spawn.');
  return car;
 });
 const sample=await page.evaluate(({handle,setOpcode,addOpcode,stopOpcode,startOpcode,pauseOpcode})=>{
  const game=(window as any).__game,mission=game.missionForProfiling(),{runtime,vehicles}=mission,{world}=runtime;
  const body=vehicles.entity(handle).body;
  const instruction=(opcode:number,values:number[]=[],integer=false)=>{
   const code=new Uint8Array(7+values.length*5),view=new DataView(code.buffer);
   view.setUint16(0,opcode,true);code[2]=1;view.setInt32(3,handle,true);
   for(const [index,value] of values.entries()){
    const at=7+index*5;code[at]=integer?1:6;
    if(integer)view.setInt32(at+1,value,true);else view.setFloat32(at+1,value,true);
   }
   return code;
  };
  const run=(instructions:Uint8Array[],timeStep:number)=>{
   const code=new Uint8Array(instructions.reduce((length,bytes)=>length+bytes.length,2));
   let at=0;
   for(const bytes of instructions){code.set(bytes,at);at+=bytes.length;}
   new DataView(code.buffer).setUint16(at,0x4e,true);
   const {thread}=runtime.start(0,[],{space:code});
   thread.run(game.gameTimeMs(),100,timeStep);
   return thread;
  };
  const speed=()=>{const {x,y,z}=body.angvel();return [x,y,z];};
  game.startCarPlayback(handle,706);
  world.setVehicleHeading(handle,90);
  run([instruction(setOpcode,[2,4,6])],.5);
  const whilePlaying={rate:speed(),kinematic:body.isKinematic()};
  run([instruction(addOpcode,[1,2,3])],2);
  run([instruction(stopOpcode)],1);
  const stopped={rate:speed(),dynamic:body.isDynamic(),playing:runtime.game.vehicleRecordings.isPlaybackGoingOn(handle)};
  const released=game.carRecordings().framesOf(706)===undefined;
  // The same script can restart a released file with no intervening REQUEST_CAR_RECORDING.
  const restarted=run([instruction(startOpcode,[706],true),instruction(pauseOpcode),instruction(setOpcode,[2,4,6])],.5);
  const awaitingFile=restarted.ip===0&&!runtime.game.vehicleRecordings.isPlaybackGoingOn(handle);
  return {whilePlaying,stopped,released,awaitingFile,gaveUp:mission.snapshot().gaveUp};
 },{handle,setOpcode:scmOpcode('SET_CAR_ROTATION_VELOCITY'),addOpcode:scmOpcode('ADD_TO_CAR_ROTATION_VELOCITY'),stopOpcode:scmOpcode('STOP_PLAYBACK_RECORDED_CAR'),
  startOpcode:scmOpcode('START_PLAYBACK_RECORDED_CAR'),pauseOpcode:scmOpcode('PAUSE_PLAYBACK_RECORDED_CAR')});
 expect(sample.whilePlaying.kinematic).toBe(true);
 [-2,3,-1].forEach((value,index)=>expect(sample.whilePlaying.rate[index]).toBeCloseTo(value,5));
 expect(sample.stopped).toMatchObject({dynamic:true,playing:false});
 [-4,6,-2].forEach((value,index)=>expect(sample.stopped.rate[index]).toBeCloseTo(value,5));
 expect(sample.released).toBe(true);
 expect(sample.awaitingFile).toBe(true);
 expect(sample.gaveUp).toEqual([]);

 await page.waitForFunction(handle=>{
  const {runtime,vehicles}=(window as any).__game.missionForProfiling(),car=vehicles.entity(handle);
  const playback=runtime.game.vehicleRecordings.playbacks[car.recordingSlot];
  const {x,y,z}=car.body.angvel();
  return playback?.paused&&Math.hypot(x,y,z)===0;
 },handle);
 const restored=await page.evaluate(handle=>{
  const game=(window as any).__game,{runtime,vehicles}=game.missionForProfiling();
  const first=game.carRecordings().framesOf(706)[0],body=vehicles.entity(handle).body;
  const velocity=runtime.world.getCarSpeedVector(handle),{x,y,z}=body.angvel();
  return {rate:Math.hypot(x,y,z),playing:runtime.game.vehicleRecordings.isPlaybackGoingOn(handle),
   speedError:Math.hypot(velocity.x-first.velocity[0]*50,velocity.y-first.velocity[1]*50,velocity.z-first.velocity[2]*50)};
 },handle);
 expect(restored).toMatchObject({rate:0,playing:true});
 expect(restored.speedError).toBeLessThan(.001);
 expect(errors).toEqual([]);
});

test('a script starts a physical AI driver on a loaded recording',async({page})=>{
 test.setTimeout(120000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:45000});
 await endStoryMission(page);
 // DRUGS3 starts recording 342 in AI mode and sets its playback speed to .85.
 const file=342;
 await page.evaluate(file=>(window as any).__game.missionForProfiling().runtime.game.vehicleRecordings.requestRecordingFile(file),file);
 await page.waitForFunction(file=>(window as any).__game.missionForProfiling().runtime.game.vehicleRecordings.hasRecordingFileBeenLoaded(file),file);
 await page.evaluate(file=>{
  const game=(window as any).__game,[x,y,z]=game.carRecordings().framesOf(file)[24].position;
  game.missionForProfiling().runtime.world.setPedCoordinates(1,x+5,y+5,z+1);
 },file);
 await page.waitForFunction(()=>{const state=(window as any).__game.state();return state.player.grounded&&!state.terrainHold;},undefined,{timeout:60000});
 const starting=await page.evaluate(async({file,startOpcode,speedOpcode})=>{
  const game=(window as any).__game,{runtime,vehicles}=game.missionForProfiling(),frame=game.carRecordings().framesOf(file)[24];
  const [x,y,z]=frame.position,[east,north]=frame.top;
  const handle=vehicles.create(596,{x,y,z},Math.atan2(-east,north)*180/Math.PI);
  const car=await vehicles.whenSettled(handle);
  if(!car)throw new Error('Recording car could not spawn.');
  const start=car.body.translation();
  const code=new Uint8Array(26),view=new DataView(code.buffer);
  for(const [at,opcode] of [[0,startOpcode],[12,speedOpcode]]){
   view.setUint16(at,opcode,true);code[at+2]=1;view.setInt32(at+3,handle,true);
  }
  code[7]=1;view.setInt32(8,file,true);
  code[19]=6;view.setFloat32(20,.85,true);view.setUint16(24,0x4e,true);
  runtime.start(0,[],{space:code}).thread.run(game.gameTimeMs(),100,1);
  const recording=runtime.game.vehicleRecordings.playbacks[car.recordingSlot];
  return {handle,start,index:recording?.index??-1,speed:recording?.speed,ai:recording?.useCarAI};
 },{file,startOpcode:scmOpcode('START_PLAYBACK_RECORDED_CAR_USING_AI'),speedOpcode:scmOpcode('SET_PLAYBACK_SPEED')});
 expect(starting.ai).toBe(true);
 expect(starting.speed).toBeCloseTo(.85);
 expect(starting.index).toBe(24*32);
 await expect.poll(()=>page.evaluate(({handle,start,index})=>{
  const game=(window as any).__game,{runtime,vehicles}=game.missionForProfiling(),car=vehicles.entity(handle);
  const current=car.body.translation(),recording=runtime.game.vehicleRecordings.playbacks[car.recordingSlot];
  return {dynamic:car.body.isDynamic(),moving:Math.hypot(current.x-start.x,current.z-start.z)>3,
   advanced:(recording?.index??-1)>index,clock:recording?.runningTime};
 },starting),{timeout:20000}).toEqual({dynamic:true,moving:true,advanced:true,clock:0});
 const seek=await page.evaluate(({handle,file,opcode})=>{
  const game=(window as any).__game,{runtime,vehicles}=game.missionForProfiling(),car=vehicles.entity(handle);
  const recording=runtime.game.vehicleRecordings.playbacks[car.recordingSlot],previous=recording.index;
  const code=new Uint8Array(14),view=new DataView(code.buffer);
  view.setUint16(0,opcode,true);code[2]=1;view.setInt32(3,handle,true);
  code[7]=6;view.setFloat32(8,-12,true);view.setUint16(12,0x4e,true);
  runtime.start(0,[],{space:code}).thread.run(game.gameTimeMs(),100,1);
  const cursor=recording.index/32,[x,y,z]=game.carRecordings().framesOf(file)[cursor].position,at=car.body.translation();
  return {previous,cursor:recording.index,error:Math.hypot(at.x-x,at.y-z,at.z+y),time:game.gameTimeMs()};
 },{handle:starting.handle,file,opcode:scmOpcode('SKIP_IN_PLAYBACK_RECORDED_CAR')});
 expect(seek.cursor).toBeLessThan(seek.previous);
 expect(seek.error).toBeLessThan(.001);
 await page.waitForFunction(({handle,time})=>{
  const game=(window as any).__game,car=game.missionForProfiling().vehicles.entity(handle);
  return game.gameTimeMs()>time&&car.body.isDynamic()&&car.autopilot?.native&&car.input.ai===car.autopilot.native;
 },{handle:starting.handle,time:seek.time});
 expect(errors).toEqual([]);
});
