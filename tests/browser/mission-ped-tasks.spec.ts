import {test,expect} from '@playwright/test';
import {endStoryMission,stageGroveStreet} from './freeRoam';

test('MANSIO1 can launch both peds and CAT4 can keep the player crouched for three seconds',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click();
 await endStoryMission(page);await stageGroveStreet(page);
 const ped=await page.evaluate(()=>{
  const g=(window as any).__game,p=g.sim.player.position;
  return g.missionForProfiling().peds.create(4,'MALE01',{x:p.x+4,y:-p.z-3,z:p.y});
 });
 await page.waitForFunction(h=>{
  const p=(window as any).__game.missionForProfiling().peds.entity(h);
  return p&&!p.collisionWait;
 },ped);
 const result=await page.evaluate(async h=>{
  const g=(window as any).__game,r=g.missionForProfiling().runtime;
  const bytes=new Uint8Array(await (await fetch('/play/world/files/scripts/main.scm')).arrayBuffer());
  const run=(at:number,size:number,slot?:number)=>{
   const code=new Uint8Array(size+2);code.set(bytes.subarray(at,at+size));code[size]=0x4e;
   const Thread=r.active[0].thread.constructor;
   const t=new Thread(code,0,0,new DataView(new ArrayBuffer(512)),{game:r.game,world:r.world},r.scriptSpace);
   if(slot)t.locals.setInt32(slot*4,h,true);
   if(t.run(0)!=='terminated')throw Error('Instruction at '+at+' did not complete');
  };
  const velocities=[];
  for(const [offset,slot] of [[2437432,101],[2437557,102]]){
   run(offset,20,slot);
   velocities.push(r.world.pedVelocity(h).z);
  }
  run(1310329,8);
  return {velocities,crouched:g.sim.player.crouched,start:g.gameTimeMs()};
 },ped);
 expect(result.velocities).toEqual([.04,.04]);expect(result.crouched).toBe(true);
 await page.waitForFunction(start=>(window as any).__game.gameTimeMs()-start>=2500,result.start);
 expect(await page.evaluate(()=>(window as any).__game.sim.player.crouched)).toBe(true);
 await page.waitForFunction(() => !(window as any).__game.sim.player.crouched,undefined,{timeout:5000});
 expect(await page.evaluate(()=>(window as any).__game.gameTimeMs())-result.start).toBeGreaterThanOrEqual(2950);
});

test('a non-interruptible animation keeps its pose while the pedestrian falls and lands',async({page})=>{
 test.setTimeout(90000);
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click();
 await endStoryMission(page);await stageGroveStreet(page);
 const ped=await page.evaluate(()=>{
  const g=(window as any).__game,p=g.sim.player.position;
  return g.missionForProfiling().peds.create(4,'MALE01',{x:p.x+4,y:-p.z-3,z:p.y});
 });
 await page.waitForFunction(h=>{
  const p=(window as any).__game.missionForProfiling().peds.entity(h);
  return p&&!p.collisionWait&&!p.air;
 },ped);
 await page.evaluate(h=>{
  const w=(window as any).__game.missionForProfiling().runtime.world;
  w.givePedScriptedTask(h,{kind:'playAnim',animationName:'PARA_FLOAT',animationFile:'PARACHUTE',blendSpeed:4,
   loop:true,lockX:false,lockY:false,keepLastFrame:true,time:-1,interruptable:false},0x0812);
 },ped);
 await page.waitForFunction(h=>(window as any).__game.missionForProfiling().runtime.world.pedIsPlayingAnim(h,'PARA_FLOAT'),ped);
 const {airborne,landed}=await page.evaluate(async h=>{
  const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world,p=m.peds.entity(h);
  const start=p.actor.player.position.y;
  w.setPedVelocity(h,{x:0,y:0,z:.32});
  let airborne=false,landed=false;
  for(let frame=0;frame<300;frame++){
   await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
   if(!w.pedIsPlayingAnim(h,'PARA_FLOAT'))throw Error('Lost pose to '+p.view.reactionName);
   if(p.air?.vz<-5&&p.actor.player.position.y>start+4)airborne=true;
   if(airborne&&!p.air&&Math.abs(p.actor.player.position.y-start)<.2){landed=true;break;}
  }
  return {airborne,landed};
 },ped);
 expect({airborne,landed}).toEqual({airborne:true,landed:true});
});
