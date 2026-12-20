import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';
// The tracked sprint ends only beyond 60 units from both origins; population cleanup may remove the runner first.
test('peds that hear the player fire start a tracked sprint away from him',async({page})=>{
 test.setTimeout(120000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await page.waitForFunction(()=>(window as any).__game?.state().weapons?.ready&&(window as any).__game.state().nativeCharacter&&((window as any).__game.state().pedestrians?.people??[]).length>0,undefined,{timeout:60000});
 const state=()=>page.evaluate(()=>(window as any).__game.state());
 await page.keyboard.press('Backquote');await page.locator('[data-weapon="22"]').click();await expect.poll(async()=>(await state()).weapons.ready).toBe(true);
 // MAIN turns CJ to its own start heading once the script runs; read his heading after that.
 await expect.poll(async()=>await page.evaluate(()=>(window as any).__game.missionForProfiling()?.snapshot()?.started??false),{timeout:60000}).toBe(true);
 await endStoryMission(page);
 await page.waitForTimeout(500);
 // The camera stays where it was when the script turns him; put it behind him so the shot goes where he faces.
 await page.evaluate(()=>{const g=(window as any).__game;g.turnPlayer(g.state().player.heading);});
 const s0=await state(),p=s0.player.position,h=s0.player.heading;
 // Eight units to the side, out of the line of fire.
 // Street civilians arrive once the popcycle targets and the zone roster exist; the debug ped is one of them.
 await expect.poll(async()=>(await state()).pedestrians.people.some((p:any)=>!p.officer&&p.health>0),{timeout:60000}).toBe(true);
 const id=await page.evaluate(([x,y,z])=>(window as any).__game.placePed(x,y,z),[p.x+Math.cos(h)*8,p.y,p.z-Math.sin(h)*8]);
 await page.waitForTimeout(300);
 await page.mouse.move(720,300);await page.mouse.down({button:'right'});await page.waitForTimeout(300);await page.mouse.down();await page.waitForTimeout(60);await page.mouse.up();await page.mouse.up({button:'right'});
 let last={state:'',distance:0},beyond25At=0;
 const ped=async()=>{const s=await state(),q=s.pedestrians.people.find((x:any)=>x.id===id);if(!q)return {state:'removed',distance:last.distance};last={state:q.state,distance:Math.hypot(q.position.x-s.player.position.x,q.position.z-s.player.position.z)};if(last.distance>25&&!beyond25At)beyond25At=Date.now();return last;};
 await expect.poll(async()=>(await ped()).state).toBe('flee');
 const tracked=await page.evaluate(id=>{
  const p=(window as any).__game.pedestrians().people.find((q:any)=>q.id===id);
  return {safe:p?.fleePlayer?.safe,heading:p?.fleePlayer?.tracked?.direction,hasGaze:!!p?.look};
 },id);
 expect(tracked).toEqual({safe:60,heading:expect.any(Number),hasGaze:true});
 await expect.poll(async()=>(await ped()).state,{timeout:30000}).not.toBe('flee');
 // The flee ends at 60 units; CPopulation::ManagePed removes an off-screen ped 4 s after it passed 25 units, so the
 // runner may be gone first, but not before that.
 const end=await ped();
 if(end.state==='removed'){expect(end.distance).toBeGreaterThan(25);expect(Date.now()-beyond25At).toBeGreaterThanOrEqual(3000);}
 else expect(end.distance).toBeGreaterThanOrEqual(59.5);
 expect(errors).toEqual([]);
});

test('a civilian answers delayed damage based on what CJ is holding now',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>(window as any).__game.state().pedestrians?.ready);
 const id=await page.evaluate(()=>{
  const g=(window as any).__game,{x,y,z}=g.sim.player.position;
  return g.placePed(x+5,y,z);
 });
 await page.waitForFunction(id=>(window as any).__game.pedestrians().people.some((p:any)=>p.id===id),id);
 const equip=async(id:number)=>{
  await page.keyboard.press('Backquote');
  await page.locator(`[data-weapon="${id}"]`).click();
  await page.waitForFunction(id=>{const w=(window as any).__game.state().weapons;return w.id===id&&w.ready;},id);
 };
 const stageHit=(weapon:number)=>page.evaluate(async({id,weapon})=>{
  const modulePath='/src/ped/nativeDecisionMaker.ts';
  const {EVENT,TASK}=await import(/* @vite-ignore */ modulePath);
  const g=(window as any).__game,crowd=g.pedestrians(),p=crowd.people.find((p:any)=>p.id===id);
  if(!p)throw new Error('Staged civilian disappeared');
  const decide=crowd.scriptDecisionMaker;
  crowd.scriptDecisionMaker=(slot:number)=>slot===p.decisionMaker?new Map([[EVENT.damage,[
   {task:TASK.killPedOnFoot,chances:[100,100,100,100],onFoot:true,inVehicle:false}
  ]]]):decide?.(slot);
  p.event=undefined;p.retaliate=0;p.flee=0;p.fleePlayer=undefined;
  try{
   crowd.damageResponse(p,weapon);
   return {fight:p.retaliate>0,safe:p.fleePlayer?.safe??null};
  }finally{crowd.scriptDecisionMaker=decide;}
 },{id,weapon});
 await equip(22);
 expect(await stageHit(5)).toEqual({fight:false,safe:60});
 await equip(5);
 expect(await stageHit(22)).toEqual({fight:true,safe:null});
});
