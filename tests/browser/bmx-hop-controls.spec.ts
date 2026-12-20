import {expect,test} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('all vehicle fire inputs charge and release a BMX hop',async({page})=>{
 test.setTimeout(180000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded,undefined,{timeout:45000});
 await endStoryMission(page);
 const handle=await page.evaluate(()=>{
  const game=(window as any).__game,position=game.sim.player.position;
  return game.missionForProfiling().vehicles.create(481,{x:position.x+3,y:-position.z,z:-100},0) as number;
 });
 await page.waitForFunction(handle=>(window as any).__game.missionForProfiling().vehicles.entity(handle)?.body.isEnabled(),handle);
 await page.evaluate(handle=>(window as any).__game.missionForProfiling().runtime.world.warpPedIntoCar(1,handle),handle);
 await page.locator('canvas.world').hover({position:{x:400,y:300}});
 const input=[
  {label:'left Ctrl',down:()=>page.keyboard.down('ControlLeft'),up:()=>page.keyboard.up('ControlLeft')},
  {label:'right Ctrl',down:()=>page.keyboard.down('ControlRight'),up:()=>page.keyboard.up('ControlRight')},
  {label:'left mouse',down:()=>page.mouse.down(),up:()=>page.mouse.up()},
 ];
 const bike=()=>page.evaluate(()=>{
  const bike=(window as any).__game.fleet().occupiedBike;
  return {charge:bike.controlJump as number,y:bike.body.translation().y as number};
 });
 await page.waitForFunction(()=>{
  const bike=(window as any).__game.fleet().occupiedBike;
  return bike?.constructor.hopClipSeconds?.(bike.modelId)>0&&Math.abs(bike.body.linvel().y)<.05;
 });
 for(const {label,down,up} of input){
  const start=(await bike()).y;
  await down();
  try{
   await expect.soft.poll(async()=>(await bike()).charge,{message:`${label} charges a hop`,timeout:2500}).toBeGreaterThan(5);
  }finally{await up();}
  await expect.soft.poll(async()=>(await bike()).y-start,{message:`releasing ${label} lifts the bike`,timeout:2500,intervals:[25]}).toBeGreaterThan(.15);
  await expect.poll(async()=>Math.abs((await bike()).y-start),{timeout:5000}).toBeLessThan(.05);
 }
 await page.waitForFunction(()=>{
  const b=(window as any).__game.fleet().occupiedBike,w=b.wheelContacts();
  return w.front&&w.rear&&Math.abs(b.body.linvel().y)<.05&&!b.controlJump;
 });
 // Keep a single, grounded pose so only the live stats and the number
 // of unsupported steps can change the impulse between samples.
 const launches=await page.evaluate(()=>{
  const g=(window as any).__game,b=g.fleet().occupiedBike,stats=g.missionForProfiling().runtime.game.stats;
  const sample=()=>{
   const v=b.body.linvel(),w=b.body.angvel();
   b.launchBunnyHop(25);
   const next=b.body.linvel();
   b.body.setLinvel(v,true);b.body.setAngvel(w,true);
   return Math.hypot(next.x-v.x,next.y-v.y,next.z-v.z);
  };
  stats.set(21,1000);stats.set(230,0);
  const heavy=sample();
  stats.set(230,1000);
  const trained=sample();
  const support=b.tyreSupport;
  try{
   b.tyreSupport=()=>undefined;
   for(let i=0;i<4;i++)b.beforeStep(1/60);
   const brief=sample();
   b.beforeStep(1/60);
   return {heavy,trained,brief,expired:sample()};
  }finally{b.tyreSupport=support;}
 });
 expect(launches.heavy).toBeCloseTo(3,4);
 expect(launches.trained).toBeCloseTo(9,4);
 expect(launches.brief).toBeCloseTo(9,4);
 expect(launches.expired).toBe(0);
 expect(errors).toEqual([]);
});
