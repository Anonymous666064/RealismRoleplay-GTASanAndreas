import {expect,test} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('scripted weather emits ground splashes and fades haze on game ticks',async({page})=>{
 test.setTimeout(120000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await endStoryMission(page);
 await page.waitForFunction(()=>{
  const game=(window as any).__game,s=game.state();
  return game.worldFx().ready&&s.player.grounded&&!s.terrainHold&&s.fadeAlpha===0;
 });
 await page.evaluate(()=>{
  const game=(window as any).__game,fx=game.worldFx();
  const probe=game.rainParticleProbe={splashes:0,haze:0};
  const count=(name:string,key:'splashes'|'haze')=>{
   const system=fx.effects.statics[name],add=system.addParticle;
   system.addParticle=function(...args:any[]){probe[key]++;return add.apply(this,args);};
  };
  count('prt_splash','splashes');count('prt_sand2','haze');
  game.missionForProfiling().runtime.game.forceWeatherNow(16);
  game.weather().rain=.75;
 });
 const read=()=>page.evaluate(()=>{
  const game=(window as any).__game,fx=game.worldFx();
  return {...game.rainParticleProbe,alpha:fx.effects.rainHazeAlpha,rain:game.weather().rain,time:game.gameTimeMs(),
   hazeAlive:fx.manager.prims.some((p:any)=>p.system.name==='prt_sand2'&&p.particles.some((part:any)=>part.multColor[3]>0)),
   high:game.render().camera.position.y>900};
 });
 await expect.poll(async()=>(await read()).splashes,{timeout:10000}).toBeGreaterThan(48);
 await expect.poll(async()=>(await read()).alpha,{timeout:10000}).toBeGreaterThan(.055);
 expect((await read()).haze).toBeGreaterThan(0);
 await expect.poll(async()=>(await read()).hazeAlive).toBe(true);

 await page.keyboard.press('Escape');
 const resume=page.getByRole('button',{name:'Resume game',exact:true});
 await expect(resume).toBeVisible();
 const paused=await read();
 await page.evaluate(()=>{
  const render=(window as any).__game.render(),position=render.camera.position.clone();position.y=901;
  const target=position.clone();target.z-=20;
  render.fixedCamera={position,target:()=>target};
 });
 await page.setViewportSize({width:1320,height:820});
 await expect.poll(async()=>(await read()).high).toBe(true);
 expect(await read()).toMatchObject({splashes:paused.splashes,haze:paused.haze,alpha:paused.alpha,time:paused.time});
 await resume.click();
 await expect.poll(async()=>(await read()).time).toBeGreaterThan(paused.time+180);
 expect(await read()).toMatchObject({splashes:paused.splashes,haze:paused.haze,alpha:paused.alpha,high:true});

 await page.evaluate(()=>{(window as any).__game.render().fixedCamera=undefined;});
 await expect.poll(async()=>(await read()).splashes).toBeGreaterThan(paused.splashes);
 const raining=await read();
 await page.evaluate(()=>{
  const game=(window as any).__game;game.missionForProfiling().runtime.game.forceWeatherNow(1);game.weather().rain=0;
 });
 await expect.poll(async()=>(await read()).alpha).toBeLessThan(raining.alpha);
 const fading=await read();
 expect(fading.rain).toBe(0);
 expect(fading.alpha).toBeGreaterThan(0);
 await expect.poll(async()=>(await read()).alpha).toBe(0);
 expect((await read()).splashes).toBe(fading.splashes);
 expect(errors).toEqual([]);
});
