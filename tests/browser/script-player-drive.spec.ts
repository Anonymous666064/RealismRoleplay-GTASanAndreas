import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';
/** The player's driving tasks: TASK_CAR_TEMP_ACTION and TASK_CAR_DRIVE_TO_COORD on the car he sits in drive it on its
 * autopilot with him at the wheel, and the pad has the car back once they are over. */
test('a script drives the player’s car forward a moment, then to a point',async({page})=>{
 test.setTimeout(240000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:60000});
 await expect.poll(async()=>await page.evaluate(()=>(window as any).__game.missionForProfiling()?.snapshot()?.started??false),{timeout:60000}).toBe(true);
 await endStoryMission(page);
 const car=await page.evaluate(()=>{const g=(window as any).__game,m=g.missionForProfiling(),p=g.state().player.position;return m.vehicles.create(400,{x:p.x+6,y:-p.z,z:p.y},90);});
 await page.waitForFunction((car:number)=>!!(window as any).__game.missionForProfiling().vehicles.entity(car),car,{timeout:45000});
 await page.evaluate((car:number)=>(window as any).__game.missionForProfiling().runtime.world.warpPedIntoCar(1,car),car);
 await expect.poll(()=>page.evaluate((car:number)=>(window as any).__game.missionForProfiling().runtime.world.pedIsSittingInCar(1,car),car),{timeout:10000}).toBe(true);
 const TEMP=0x06c7,DRIVE=0x05d1;
 const status=(opcode:number)=>page.evaluate(opcode=>(window as any).__game.missionForProfiling().runtime.world.scriptTaskStatus(1,opcode),opcode);
 const at=()=>page.evaluate((car:number)=>(window as any).__game.missionForProfiling().vehicles.positionOf(car),car);
 // TEMPACT_GOFORWARD (9) for a second and a half: the car rolls on west and the task ends.
 const from=await at();
 await page.evaluate(({car,opcode})=>(window as any).__game.missionForProfiling().runtime.world.givePedScriptedTask(1,{kind:'carTempAction',vehicle:car,actionId:9,time:1500},opcode),{car,opcode:TEMP});
 await expect.poll(()=>status(TEMP),{timeout:5000}).toBe(1);
 await expect.poll(()=>status(TEMP),{timeout:30000}).toBe(7);
 const rolled=await at();
 expect(Math.hypot(rolled.x-from.x,rolled.y-from.y)).toBeGreaterThan(1);
 expect(await page.evaluate((car:number)=>(window as any).__game.missionForProfiling().vehicles.entity(car).scriptDriven,car)).toBe(false);
 // TASK_CAR_DRIVE_TO_COORD twelve units on, using the destination-ground sentinel in the bytecode.
 const goal=await page.evaluate(({car,opcode})=>{
  const m=(window as any).__game.missionForProfiling(),{runtime}=m,c=m.vehicles.positionOf(car),x=c.x-12,y=c.y;
  const operands=[1,car,x,y,-100,266.75,2,-1,2],floatOperands=[2,3,4,5];
  const end=2+operands.length*5,bytes=new Uint8Array(end+2),view=new DataView(bytes.buffer);
  view.setUint16(0,opcode,true);
  for(let i=0;i<operands.length;i++){
   const offset=2+i*5,floating=floatOperands.includes(i);
   bytes[offset]=floating?6:1;
   if(floating)view.setFloat32(offset+1,operands[i],true);else view.setInt32(offset+1,operands[i],true);
  }
  view.setUint16(end,0x004e,true);
  runtime.start(0,[],{space:bytes});
  return {x,y,z:runtime.world.groundZForCoord(Math.fround(x),Math.fround(y))};
 },{car,opcode:DRIVE});
 await expect.poll(()=>page.evaluate(car=>{
  const g=(window as any).__game,c=g.missionForProfiling().vehicles.entity(car);
  return g.scriptCars().missions.get(c)?.goal.y;
 },car),{timeout:5000}).toBeCloseTo(goal.z,4);
 expect(await page.evaluate(car=>{
  const g=(window as any).__game,c=g.missionForProfiling().vehicles.entity(car);
  return g.scriptCars().missions.get(c)?.cruise;
 },car)).toBe(10);
 await expect.poll(()=>status(DRIVE),{timeout:60000}).toBe(7);
 const there=await at();
 expect(Math.hypot(there.x-goal.x,there.y-goal.y)).toBeLessThan(6);
 const after=await page.evaluate((car:number)=>{const e=(window as any).__game.missionForProfiling().vehicles.entity(car);return {scripted:e.scriptDriven,autopilot:e.autopilot??null,occupied:e.occupied};},car);
 expect(after).toEqual({scripted:false,autopilot:null,occupied:true});

 // At the same XY but a storey below: the autopilot stops while the seat task keeps control.
 await page.evaluate(({car,opcode})=>{
  const m=(window as any).__game.missionForProfiling(),at=m.vehicles.positionOf(car);
  m.runtime.world.setVehicleCruiseSpeed(car,21);
  m.runtime.world.setVehicleDrivingStyle(car,4);
  m.runtime.world.givePedScriptedTask(1,{kind:'carDriveToCoord',vehicle:car,...at,z:at.z+5,speed:10,driveStyle:2,model:-1,drivingStyle:2},opcode);
 },{car,opcode:DRIVE});
 await expect.poll(()=>page.evaluate(({car,opcode})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),e=m.vehicles.entity(car);
  return {mission:g.scriptCars().mission(e),status:m.runtime.world.scriptTaskStatus(1,opcode),scripted:e.scriptDriven};
 },{car,opcode:DRIVE}),{timeout:5000}).toEqual({mission:'none',status:1,scripted:true});
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.clearPedTasks(1));
 await expect.poll(()=>status(DRIVE)).toBe(7);
 expect(await page.evaluate(car=>{
  const g=(window as any).__game,e=g.missionForProfiling().vehicles.entity(car);
  return {...g.scriptCars().autopilotSettings(e),scripted:e.scriptDriven,autopilot:e.autopilot??null};
 },car)).toEqual({cruiseSpeed:21,drivingStyle:4,scripted:false,autopilot:null});
 expect(errors).toEqual([]);
});
