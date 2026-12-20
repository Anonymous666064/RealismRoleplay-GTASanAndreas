import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';

// CPostEffects::UnderWaterRipple: with the camera under the water surface the frame is redrawn as a swaying strip of
// the captured copy, tinted and darkened with depth.
test('underwater ripples follow gameplay time through pauses, dives and resurfacing',async({page})=>{
 test.setTimeout(180000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 const state=()=>page.evaluate(()=>(window as any).__game.state());
 await expect.poll(async()=>(await state()).player.grounded,{timeout:60000}).toBe(true);
 await endStoryMission(page);
 // The sea off Santa Maria: CJ swims at the surface, the camera above it.
 for(let i=0;i<40&&!(await page.evaluate(()=>{const g=(window as any).__game;g.placePlayer(560,1.5,1950);return g.state().player.swimming;}));i++)await page.waitForTimeout(400);
 await page.waitForTimeout(1000);
 expect((await state()).postEffects.underwater.active).toBe(false);
 // Put the fixed camera below the surface while the game is held. A resize redraws the paused world.
 await page.keyboard.press('Escape');const resume=page.getByRole('button',{name:'Resume game',exact:true});
 await expect(resume).toBeVisible();
 const sampleClock=()=>page.evaluate(()=>{
  const g=(window as any).__game,s=g.state(),render=g.render();
  const ripple=render.scene.getObjectByName('Native underwater ripple');
  return {time:g.gameTimeMs(),frame:s.frameProfile.frames,exposure:s.colourFilter.extraMult,uvVersion:ripple.geometry.getAttribute('uv')?.version,immersion:render.lighting.skyWeather.underwaterness,gradedImmersion:g.gradedCameraImmersion,...s.postEffects.underwater};
 });
 const paused=await sampleClock();
 await page.evaluate(()=>{
  const g=(window as any).__game,render=g.render(),point=render.camera.position.clone();
  const surface=render.lighting.water.levels.level(560,-1949.6,0);
  if(surface===undefined)throw new Error('The sea camera probe has no water surface.');
  const height=surface+.3;
  render.fixedCamera={position:point.clone().set(560,height,1950),target:()=>point.clone().set(560,height,1940)};
  const timecycle=render.lighting.nativeTimecycle;
  render.lighting.nativeTimecycle=(...args:any[])=>{
   render.lighting.nativeTimecycle=timecycle;g.gradedCameraImmersion=args[3];
   return timecycle(...args);
  };
 });
 await page.setViewportSize({width:1320,height:820});
 await expect.poll(async()=>(await sampleClock()).frame,{timeout:8000}).toBeGreaterThan(paused.frame);
 const shallow=await sampleClock();
 expect(shallow.immersion).toBeCloseTo(.25,2);
 expect(shallow.gradedImmersion).toBe(shallow.immersion);
 expect(shallow.active).toBe(false);
 await page.evaluate(()=>{
  const g=(window as any).__game,render=g.render(),point=render.camera.position.clone();
  render.fixedCamera={position:point.clone().set(560,-2,1950),target:()=>point.clone().set(560,-2,1940)};
  g.missionForProfiling().runtime.world.setTimeScale(.125);
 });
 await page.setViewportSize({width:1280,height:800});
 await expect.poll(async()=>{const s=await sampleClock();return s.frame>paused.frame&&s.active;},{timeout:8000}).toBe(true);
 const held=await sampleClock();
 expect(held.immersion).toBe(1);
 expect(held.time).toBe(paused.time);expect(held.green).toBe(0);
 expect(held.rows).toBeGreaterThan(10);
 await expect.poll(async()=>(await sampleClock()).frame,{timeout:8000}).toBeGreaterThan(held.frame);
 const redraw=await sampleClock();
 expect(redraw.time).toBe(held.time);expect(redraw.green).toBe(0);expect(redraw.exposure).toBe(held.exposure);expect(redraw.uvVersion).toBe(held.uvVersion);
 await resume.click();
 await expect.poll(async()=>(await sampleClock()).time-held.time,{timeout:10000}).toBeGreaterThanOrEqual(66);
 const slow=await sampleClock();
 expect(Math.abs(slow.green-(slow.time-held.time)/20)).toBeLessThan(.12);
 expect(slow.uvVersion).toBeGreaterThan(held.uvVersion);
 await page.evaluate(()=>{
  const g=(window as any).__game;g.render().fixedCamera=undefined;
  g.missionForProfiling().runtime.world.setTimeScale(1);
 });
 await expect.poll(async()=>(await sampleClock()).active,{timeout:8000}).toBe(false);
 // Hold the dive key until the camera follows CJ under.
 await page.keyboard.down('ControlLeft');
 await expect.poll(async()=>(await state()).postEffects.underwater.active,{timeout:15000}).toBe(true);
 await page.waitForTimeout(800);
 const under=(await state()).postEffects.underwater;
 expect(under.depth).toBeGreaterThan(0);expect(under.rows).toBeGreaterThan(10);expect(under.visible).toBe(true);expect(under.green).toBeGreaterThan(0);
 const probe=await page.evaluate(()=>(window as any).__game.postEffectPixelProbe(['Native underwater ripple']));
 expect(probe.quads).toBe(1);expect(probe.changed/probe.pixels).toBeGreaterThan(.3);
 await page.screenshot({path:'artifacts/native-underwater-ripple.png'});
 await page.keyboard.up('ControlLeft');
 // Surfacing: the ripple goes and s_WaterGreen resets.
 await page.keyboard.down('Space');
 await expect.poll(async()=>(await state()).postEffects.underwater.active,{timeout:20000}).toBe(false);
 await page.keyboard.up('Space');
 expect((await state()).postEffects.underwater.green).toBe(0);
 expect(errors).toEqual([]);
});
