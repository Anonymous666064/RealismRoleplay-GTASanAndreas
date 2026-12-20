import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';
/** The next scripted ped tasks of the early story: TASK_GOTO_CHAR_OFFSET (SWEET1), TASK_LOOK_ABOUT and
 * TASK_DIE_NAMED_ANIM (SWEET1B), TASK_LOOK_AT_OBJECT (SWEET2), TASK_FLEE_POINT and TASK_SHUFFLE_TO_NEXT_CAR_SEAT
 * (SWEET4). */
test('a script ped seeks an offset, looks about, looks at an object, flees, dies with a clip and shuffles seats',async({page})=>{
 test.setTimeout(300000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling()?.snapshot()?.started??false),{timeout:60000}).toBe(true);
 await endStoryMission(page);
 const ped=await page.evaluate(()=>{const g=(window as any).__game,p=g.state().player.position;return g.missionForProfiling().peds.create(4,'MALE01',{x:p.x+6,y:-p.z,z:p.y});});
 await page.waitForFunction(h=>!!(window as any).__game.missionForProfiling().peds.entity(h),ped,{timeout:60000});
 const give=(task:object)=>page.evaluate(({h,task})=>(window as any).__game.missionForProfiling().runtime.world.givePedScriptedTask(h,task,0x0600),{h:ped,task});
 const at=()=>page.evaluate(h=>{const e=(window as any).__game.missionForProfiling().peds.entity(h),q=e.actor.player.position,p=(window as any).__game.state().player;return {x:q.x,z:q.z,px:p.position.x,pz:p.position.z,heading:p.heading,order:e.order?.kind??null,health:e.health,look:!!e.look};},ped);
 // Two units out at 90 degrees from his heading: native (-sin a, cos a) x 2 with a his heading plus 90, which in the
 // renderer's x and z is (cos yaw, -sin yaw) x 2 for his yaw.
 await give({kind:'gotoPedOffset',target:1,time:-1,offsetX:2,offsetY:90});
 await expect.poll(async()=>(await at()).order,{timeout:60000}).not.toBe('gotoPed');
 const seek=await at(),yaw=seek.heading,left={x:seek.px+Math.cos(yaw)*2,z:seek.pz-Math.sin(yaw)*2};
 expect(Math.hypot(seek.x-left.x,seek.z-left.z)).toBeLessThan(1.5);
 await give({kind:'lookAbout',time:2000});
 expect((await at()).order).toBe('playAnim');
 const box=await page.evaluate(()=>{const g=(window as any).__game,p=g.state().player.position;return g.missionForProfiling().runtime.game.objects.create('cardboardbox',{x:p.x+3,y:-p.z+3,z:p.y},{external:false,missionCleanup:false}).handle;});
 await give({kind:'lookAtObject',object:box,time:3000});
 expect((await at()).look).toBe(true);
 const before=await at();
 await give({kind:'fleePoint',x:before.x,y:-before.z,z:-100,radius:20,time:8000});
 await expect.poll(async()=>{const a=await at();return Math.hypot(a.x-before.x,a.z-before.z);},{timeout:60000}).toBeGreaterThan(5);
 await give({kind:'dieNamedAnim',animationName:'KO_shot_front',animationFile:'ped',blendSpeed:4,time:-1});
 await expect.poll(async()=>(await at()).health,{timeout:20000}).toBe(0);
 // A passenger in the front right shuffles to the empty driver's seat.
 const car=await page.evaluate(()=>{const g=(window as any).__game,p=g.state().player.position;return g.missionForProfiling().vehicles.create(596,{x:p.x-6,y:-p.z+7,z:-100},0);});
 await page.waitForFunction(c=>!!(window as any).__game.missionForProfiling().vehicles.entity(c),car,{timeout:60000});
 const rider=await page.evaluate(c=>(window as any).__game.missionForProfiling().peds.createInCar(7,'MALE01',c,0),car);
 await page.waitForFunction(h=>!!(window as any).__game.missionForProfiling().peds.entity(h),rider,{timeout:60000});
 await page.evaluate(({h,c})=>(window as any).__game.missionForProfiling().runtime.world.givePedScriptedTask(h,{kind:'shuffleToNextCarSeat',vehicle:c},0x0676),{h:rider,c:car});
 await expect.poll(()=>page.evaluate(c=>(window as any).__game.missionForProfiling().runtime.world.vehicleDriver(c),car)).toBe(rider);
 expect(errors).toEqual([]);
});

test('the CASINO5 passenger finishes the shuffle before taking the wheel and driving',async({page})=>{
 test.setTimeout(120000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:45000});
 const fixture=await page.evaluate(async()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),world=m.runtime.world,at=world.pedPosition(1);
  const vehicle=world.createCar(416,at.x+5,at.y+7,at.z),car=await m.vehicles.whenSettled(vehicle);
  if(!car)throw Error('The mission ambulance could not spawn');
  world.freezeVehiclePosition(vehicle,true);
  await g.carEntry().clips.load(car.animGroup);
  return {vehicle,ped:m.peds.createInCar(24,275,vehicle,0)};
 });
 await page.waitForFunction(ped=>!!(window as any).__game.missionForProfiling().peds.entity(ped),fixture.ped,{timeout:45000});
 await page.waitForFunction(vehicle=>{
  const g=(window as any).__game,m=g.missionForProfiling(),car=m.vehicles.entity(vehicle);
  return !!g.occupants().boneOf(`script:${car.car.body.handle}:0`,0);
 },fixture.vehicle,{timeout:15000});
 const initial=await page.evaluate(async({vehicle,ped})=>{
  const threadPath='/src/engine/ScmThread.ts',decoderPath='/src/assets/scm.ts';
  const {ScmThread}=await import(threadPath),{decodeScmInstruction}=await import(decoderPath);
  const bytes=new Uint8Array(await(await fetch('/play/world/files/scripts/main.scm')).arrayBuffer());
  const offsets=[2176668,2176696,2176707,2176725,2176730,2176742];
  const commands=offsets.map(offset=>decodeScmInstruction(bytes,offset));
  const names=['OPEN_SEQUENCE_TASK','TASK_SHUFFLE_TO_NEXT_CAR_SEAT','TASK_CAR_DRIVE_WANDER','CLOSE_SEQUENCE_TASK','PERFORM_SEQUENCE_TASK','CLEAR_SEQUENCE_TASK'];
  if(commands.some((command,i)=>command.name!==names[i]))throw Error('The packaged CASINO5 sequence changed');
  const code=new Uint8Array(commands.reduce((size,command)=>size+command.end-command.offset,2));
  let at=0;for(const command of commands){const data=bytes.subarray(command.offset,command.end);code.set(data,at);at+=data.length;}
  code[at]=0x4e; // TERMINATE_THIS_SCRIPT
  const g=(window as any).__game,m=g.missionForProfiling(),{runtime}=m,world=runtime.world,car=m.vehicles.entity(vehicle);
  g.__shuffleActor=m.peds.entity(ped);
  world.setPedHealth(ped,74);m.peds.setArmour(ped,16);
  const occupants=g.occupants(),key=`script:${car.car.body.handle}:0`,selected=g.carEntry().clips.slot(car.animGroup,21),originalUpdate=occupants.update;
  g.__shuffleRender={selected:selected.key,view:occupants.views.get(key).view,frames:[],originalUpdate};
  occupants.update=function(poses:any[],...args:any[]){
   originalUpdate.call(this,poses,...args);
   const pose=poses.find(pose=>pose.key===key&&pose.clip===selected.key),bone=pose&&this.boneOf(key,0);
   if(pose&&bone)g.__shuffleRender.frames.push({clip:this.bonePoseOf(key,0)?.clip,time:pose.seconds,x:car.car.root.worldToLocal(bone).x,
    driver:world.vehicleDriver(vehicle),step:world.pedSequenceProgress(ped)});
  };
  const locals=new DataView(new ArrayBuffer(1024*4));locals.setInt32(57*4,vehicle,true);locals.setInt32(69*4,ped,true);
  new ScmThread(code,0,0,locals,runtime,runtime.scriptSpace).run(10,10);
  return {seat:m.peds.rideOf(ped)?.seat,driver:world.vehicleDriver(vehicle),step:world.pedSequenceProgress(ped),driving:g.scriptCars().mission(car)??null};
 },fixture);
 expect(initial).toEqual({seat:0,driver:-1,step:0,driving:null});
 await expect.poll(()=>page.evaluate(({vehicle,ped})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),car=m.vehicles.entity(vehicle),rider=m.peds.entity(ped);
  return {driver:m.runtime.world.vehicleDriver(vehicle),seat:rider?.seat,step:m.runtime.world.pedSequenceProgress(ped),driving:g.scriptCars().mission(car),
   sameBody:rider===g.__shuffleActor,health:m.peds.healthOf(ped),armour:m.peds.armourOf(ped)};
 },fixture),{timeout:12000}).toEqual({driver:fixture.ped,seat:'driver',step:1,driving:'cruise',sameBody:true,health:74,armour:16});
 const render=await page.evaluate(vehicle=>{
  const g=(window as any).__game,car=g.missionForProfiling().vehicles.entity(vehicle),occupants=g.occupants(),capture=g.__shuffleRender;
  occupants.update=capture.originalUpdate;
  return {clip:capture.selected,frames:capture.frames,sameView:capture.view===occupants.views.get(`script:${car.car.body.handle}:driver`)?.view};
 },fixture.vehicle);
 expect(render.sameView).toBe(true);
 expect(render.frames.length).toBeGreaterThan(2);
 expect(render.frames.every((frame:any)=>frame.clip===render.clip&&frame.driver===-1&&frame.step===0)).toBe(true);
 expect(render.frames.at(-1).time).toBeGreaterThan(render.frames[0].time);
 expect(render.frames.at(-1).x).toBeLessThan(render.frames[0].x-.35);

 // Another occupant claims the destination while the driver is shuffling back across the front row.
 const occupied=await page.evaluate(({vehicle,ped})=>{
  const m=(window as any).__game.missionForProfiling(),world=m.runtime.world;
  world.givePedScriptedTask(ped,{kind:'shuffleToNextCarSeat',vehicle},0x0676);
  return {animating:!!m.peds.entity(ped).shuffle?.pose,blocker:m.peds.createInCar(24,275,vehicle,0)};
 },fixture);
 expect(occupied.animating).toBe(true);
 await page.waitForFunction(({ped,blocker})=>{
  const m=(window as any).__game.missionForProfiling();
  return !m.peds.entity(ped).shuffle&&!!m.peds.entity(blocker);
 },{ped:fixture.ped,blocker:occupied.blocker},{timeout:8000});
 const cancelled=await page.evaluate(({vehicle,ped,blocker})=>{
  const m=(window as any).__game.missionForProfiling(),world=m.runtime.world;
  const occupied={driver:world.vehicleDriver(vehicle),passenger:m.peds.occupantOf(vehicle,0)};
  world.deletePed(blocker);
  world.givePedScriptedTask(ped,{kind:'shuffleToNextCarSeat',vehicle},0x0676);
  const started=!!m.peds.entity(ped).shuffle?.pose;
  world.clearPedTasks(ped);
  return {occupied,started,stillAnimating:!!m.peds.entity(ped).shuffle,driver:world.vehicleDriver(vehicle)};
 },{...fixture,blocker:occupied.blocker});
 expect(cancelled).toEqual({occupied:{driver:fixture.ped,passenger:occupied.blocker},started:true,stillAnimating:false,driver:fixture.ped});
 await page.evaluate(({vehicle,ped})=>{
  const world=(window as any).__game.missionForProfiling().runtime.world;
  world.givePedScriptedTask(ped,{kind:'shuffleToNextCarSeat',vehicle},0x0676);
 },fixture);
 await expect.poll(()=>page.evaluate(({vehicle,ped})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),car=m.vehicles.entity(vehicle),rider=m.peds.entity(ped);
  return {driver:m.runtime.world.vehicleDriver(vehicle),seat:rider.seat,passenger:m.peds.occupantOf(vehicle,0),sameBody:rider===g.__shuffleActor,
   sameView:g.occupants().views.get(`script:${car.car.body.handle}:0`)?.view===g.__shuffleRender.view};
 },fixture),{timeout:8000}).toEqual({driver:-1,seat:0,passenger:fixture.ped,sameBody:true,sameView:true});
 expect(errors).toEqual([]);
});
