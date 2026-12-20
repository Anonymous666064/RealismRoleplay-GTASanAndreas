import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';
/** A sequence with car tasks in it (CTaskComplexSequence): a ped on foot told to drive gets in at the wheel first
 * (CTaskComplexCarDrive), drives to the point, waits in its seat, gets out once the car is still, and walks on.
 * GET_SEQUENCE_PROGRESS reads the task it is on, and -1 once the sequence is over. (Where the car stops, and at what
 * angle to the kerb, varies, so the walk round it, CTaskComplexWalkRoundCar, is checked by the unit tests.) */
test('a script ped runs a sequence that drives, waits, gets out and walks on',async({page},info)=>{
 test.setTimeout(300000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:60000});
 await expect.poll(async()=>await page.evaluate(()=>(window as any).__game.missionForProfiling()?.snapshot()?.started??false),{timeout:60000}).toBe(true);
 await endStoryMission(page);
 const made=await page.evaluate(()=>{
  const game=(window as any).__game,m=game.missionForProfiling(),p=game.state().player.position;
  // In the street north of CJ's yard, facing west (a heading of 90): the driver's door is on the car's south side,
  // where the driver stands, clear of the yard's fence.
  const car=m.vehicles.create(400,{x:p.x+8,y:-p.z+7,z:p.y},90),driver=m.peds.create(4,'MALE01',{x:p.x+6,y:-p.z+4,z:p.y});
  return {car,driver};
 });
 await page.waitForFunction(({car,driver}:{car:number;driver:number})=>{const m=(window as any).__game.missionForProfiling();return !!(m.vehicles.entity(car)&&m.peds.entity(driver));},made,{timeout:45000});
 const PERFORM=0x0618;
 const plan=await page.evaluate(({car,driver,opcode})=>{
  const m=(window as any).__game.missionForProfiling(),c=m.vehicles.positionOf(car);
  // Walk back east on the driver's side so the restored stop mission cannot leave the car over the walking target.
  const drive={x:c.x-12,y:c.y,z:c.z};
  const walk={x:drive.x+7,y:drive.y-2,z:-100};
  m.runtime.world.setVehicleMission(car,11);
  m.runtime.world.givePedSequence(driver,[
   {kind:'carDriveToCoord',vehicle:car,...drive,speed:10,driveStyle:0,model:-1,drivingStyle:2},
   {kind:'pause',time:800},
   {kind:'leaveAnyCar'},
   {kind:'goStraightToCoord',...walk,speed:4,time:-1},
  ],false,opcode);
  return {drive,walk,progress:m.runtime.world.pedSequenceProgress(driver)};
 },{...made,opcode:PERFORM});
 // First: the drive, with the ped walking to the driver's door.
 expect(plan.progress).toBe(0);
 const progress=()=>page.evaluate(({driver})=>(window as any).__game.missionForProfiling().runtime.world.pedSequenceProgress(driver),made);
 const status=()=>page.evaluate(({driver,opcode})=>(window as any).__game.missionForProfiling().runtime.world.scriptTaskStatus(driver,opcode),{driver:made.driver,opcode:PERFORM});
 await expect.poll(()=>page.evaluate(({driver})=>!!(window as any).__game.missionForProfiling().peds.rideOf(driver),made),{timeout:60000}).toBe(true);
 expect(await status()).toBe(1);
 // Then the pause in the seat, and the walk once out.
 await expect.poll(progress,{timeout:90000}).toBe(1);
 const {stopped,kind}=await page.evaluate(({car})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),r=g.render(),c=m.vehicles.entity(car);
  r.fixedCamera={position:c.worldPoint({x:-5.5,y:-3,z:1.5}),target:()=>c.worldPoint({x:-1.25,y:.3,z:.25})};
  return {stopped:m.vehicles.positionOf(car),kind:g.scriptCars().mission(c)};
 },made);
 expect(kind).toBe('stopForever');
 expect(Math.hypot(stopped.x-plan.drive.x,stopped.y-plan.drive.y)).toBeLessThan(6);
 const exit=await page.waitForFunction(({car,driver,opcode})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world,c=m.vehicles.entity(car);
  const pose=g.carEntry().npcPoses().find(({pose}:any)=>pose.car===c&&pose.seat===0)?.pose;
  if(!pose||pose.seconds<.43||c.doors[2].ratio<.55)return;
  const r=g.render();
  r.renderer.render(r.scene,r.camera);
  const wheels=['wheel_lf_dummy','wheel_lb_dummy','wheel_rf_dummy','wheel_rb_dummy'];
  const wheelFacing=wheels.map(name=>Math.sign(c.car.root.getObjectByName(name)?.matrix.elements[0]??0));
  return {progress:w.pedSequenceProgress(driver),status:w.scriptTaskStatus(driver,opcode),vehicle:w.pedVehicle(driver),
   wheelFacing,image:r.renderer.domElement.toDataURL('image/png')};
 },{...made,opcode:PERFORM},{timeout:30000});
 const exiting=await exit.jsonValue() as {progress:number;status:number;vehicle:number;wheelFacing:number[];image:string};
 expect(exiting).toMatchObject({progress:2,status:1,vehicle:made.car,wheelFacing:[-1,-1,1,1]});
 await info.attach('script sequence opening the driver door',{body:Buffer.from(exiting.image.split(',')[1],'base64'),contentType:'image/png'});
 await page.evaluate(()=>{(window as any).__game.render().fixedCamera=undefined;});
 await expect.poll(progress,{timeout:30000}).toBe(3);
 expect(await page.evaluate(({driver})=>(window as any).__game.missionForProfiling().peds.rideOf(driver)??null,made)).toBeNull();
 await expect.poll(status,{timeout:120000}).toBe(7);
 expect(await progress()).toBe(-1);
 const at=await page.evaluate(({driver})=>(window as any).__game.missionForProfiling().peds.positionOf(driver),made);
 expect(Math.hypot(at.x-plan.walk.x,at.y-plan.walk.y)).toBeLessThan(1.5);
 // An on-foot sequence reads its progress too; a task given on its own is no sequence.
 const onFoot=await page.evaluate(({driver,opcode})=>{
  const w=(window as any).__game.missionForProfiling().runtime.world;
  w.givePedScriptedTask(driver,{kind:'pause',time:5000},0x05d4);const single=w.pedSequenceProgress(driver);
  w.givePedSequence(driver,[{kind:'pause',time:700},{kind:'pause',time:700}],false,opcode);
  return {single,first:w.pedSequenceProgress(driver)};
 },{...made,opcode:PERFORM});
 expect(onFoot).toEqual({single:-1,first:0});
 await expect.poll(progress,{timeout:20000}).toBe(1);
 await expect.poll(progress,{timeout:20000}).toBe(-1);
 expect(errors).toEqual([]);
});
