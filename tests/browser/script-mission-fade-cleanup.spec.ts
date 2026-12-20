import {test,expect} from '@playwright/test';
import {writeFileSync} from 'node:fs';
import {endStoryMission} from './freeRoam';

test('a scripted camera fade stops on pause and reverses from the visible opacity',async({page})=>{
 test.setTimeout(90000);
 await page.addInitScript(()=>localStorage.setItem('web-gta.progress.v1',JSON.stringify({
  version:1,money:0,savedLocation:{x:2493,y:-1683,z:13.3,heading:Math.PI,timeMinutes:480},
 })));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click();
 const sample=()=>page.evaluate(()=>{
  const g=(window as any).__game,fade=g.missionForProfiling().fade;
  return {time:g.gameTimeMs(),value:fade.value,opacity:+getComputedStyle(document.querySelector('.screen-fade')!).opacity};
 });
 await page.waitForFunction(()=>{
  const g=(window as any).__game,m=g?.missionForProfiling();
  if(!m?.snapshot().started||m.fade.value!==0||m.fade.fading||!g.state().player.grounded)return false;
  m.runtime.world.fade(2400,0,g.gameTimeMs());
  return true;
 },undefined,{timeout:45000});
 await page.waitForFunction(()=>(window as any).__game.missionForProfiling().fade.value>64);
 await page.keyboard.press('Escape');
 const resume=page.getByRole('button',{name:'Resume game',exact:true});
 await expect(resume).toBeVisible();
 const paused=await sample();
 expect(paused.value).toBeGreaterThan(0);
 expect(paused.value).toBeLessThan(255);
 // Give any independent opacity transition enough wall time to finish while the game clock is held.
 await page.waitForTimeout(2400);
 const afterPause=await sample();
 expect(afterPause.time).toBe(paused.time);
 expect(afterPause.value).toBe(paused.value);
 expect(afterPause.opacity).toBeCloseTo(paused.value/255,5);
 expect(afterPause.opacity).toBe(paused.opacity);
 await test.info().attach('camera fade paused',{body:await page.screenshot(),contentType:'image/png'});

 await resume.click();
 await expect.poll(async()=> (await sample()).value).toBeGreaterThan(paused.value);
 const reversedAt=await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling();
  m.runtime.world.fade(1400,1,g.gameTimeMs());
  return m.fade.value;
 });
 expect(reversedAt).toBeLessThan(255);
 await page.waitForFunction(value=>{
  const fade=(window as any).__game.missionForProfiling().fade;
  return fade.value>0&&fade.value<value;
 },reversedAt);
 const revealing=await sample();
 expect(revealing.opacity).toBeCloseTo(revealing.value/255,5);
 await expect.poll(async()=> (await sample()).opacity).toBe(0);
 expect((await sample()).value).toBe(0);
 await test.info().attach('camera fade cleared',{body:await page.screenshot(),contentType:'image/png'});
});

test('terminating a mission with an outstanding fade-out restores the shared camera and control',async({page})=>{
 test.setTimeout(180000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});await endStoryMission(page);
 const id=await page.evaluate(()=>{
  const m=(window as any).__game.missionForProfiling();
  const integer=(n:number)=>{const b=new Uint8Array(5);b[0]=1;new DataView(b.buffer).setInt32(1,n,true);return [...b];};
  const op=(n:number,...a:number[][])=>[n&255,n>>8,...a.flat()];
  const code=new Uint8Array([...op(0x1b4,integer(0),integer(0)),...op(0x16a,integer(500),integer(0)),...op(1,integer(1500)),...op(0x4e)]);
  return m.runtime.start(0,[],{space:code,mission:true}).id;
 });
 await page.waitForFunction(()=>{const m=(window as any).__game.missionForProfiling();return m.fade.value===255&&m.runtime.game.scriptHasFadedOut;},undefined,{timeout:15000});
 const black=await page.evaluate(()=>{const m=(window as any).__game.missionForProfiling();return{fade:m.snapshot().fade,control:m.playerControl,safe:m.runtime.game.pads.playerSafe[0]};});
 expect(black.control).toBe(false);expect(black.safe).toBe(true);
 await page.waitForFunction(id=>{const m=(window as any).__game.missionForProfiling();return !m.runtime.active.some((s:any)=>s.id===id)&&m.fade.value===0&&!m.fade.fading&&m.playerControl;},id,{timeout:15000});
 const final=await page.evaluate(()=>{const m=(window as any).__game.missionForProfiling();return{fade:m.snapshot().fade,control:m.playerControl,safe:m.runtime.game.pads.playerSafe[0],flag:m.runtime.game.scriptHasFadedOut,skipped:m.snapshot().skipped,gaveUp:m.snapshot().gaveUp};});
 writeFileSync('artifacts/script-mission-fade-cleanup.json',JSON.stringify({black,final,errors},null,2));
 expect(final.safe).toBe(false);expect(final.flag).toBe(false);expect(final.skipped).toEqual([]);expect(final.gaveUp).toEqual([]);expect(errors).toEqual([]);
});

test('a failed browser cleanup retires the mission and lets the player move',async({page})=>{
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click();
 await endStoryMission(page);
 const id=await page.evaluate(()=>{
  const runtime=(window as any).__game.missionForProfiling().runtime,world=runtime.world;
  const cleanup=world.missionCleanUp;
  world.missionCleanUp=()=>{
   world.missionCleanUp=cleanup;
   cleanup();
   throw new Error('cleanup failed in the browser host');
  };
  const number=(value:number)=>{
   const bytes=new Uint8Array(5);bytes[0]=1;new DataView(bytes.buffer).setInt32(1,value,true);return [...bytes];
  };
  const code=new Uint8Array([0xb4,1,...number(0),...number(0),1,0,...number(600),0x4e,0]);
  const mission=runtime.start(0,[],{space:code,mission:true});
  runtime.game.alreadyRunningAMissionScript=true;
  mission.thread.name='TESTCLN';
  return mission.id;
 });
 const state=()=>page.evaluate(id=>{
  const game=(window as any).__game,mission=game.missionForProfiling();
  return {
   running:mission.runtime.active.some((slot:any)=>slot.id===id&&slot.thread.name==='TESTCLN'),
   control:mission.playerControl,
   padSafe:mission.runtime.game.pads.playerSafe[0],
   damageable:game.sim.playerCanBeDamaged,
   stopped:!!mission.stopped,
   failure:mission.snapshot().gaveUp.find((entry:any)=>entry.thread==='TESTCLN')?.detail??null,
  };
 },id);
 await expect.poll(state).toMatchObject({running:true,control:false,padSafe:true,damageable:false});
 await expect.poll(state).toEqual({running:false,control:true,padSafe:false,damageable:true,stopped:false,failure:'Error: cleanup failed in the browser host'});
 const position=()=>page.evaluate(()=>(window as any).__game.state().player.position);
 const from=await position();
 await page.keyboard.down('KeyW');
 try{
  await expect.poll(async()=>{const to=await position();return Math.hypot(to.x-from.x,to.z-from.z);}).toBeGreaterThan(1);
 }finally{await page.keyboard.up('KeyW');}
});
