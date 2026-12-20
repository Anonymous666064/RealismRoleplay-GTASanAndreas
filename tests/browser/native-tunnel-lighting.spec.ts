import {expect,test} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('the real tunnel zone blends the scene lighting and lets the camera look back into daylight',async({page})=>{
 test.setTimeout(120000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await endStoryMission(page);
 await page.waitForFunction(()=>{
  const g=(window as any).__game,s=g.state();
  return s.player.grounded&&!s.terrainHold&&s.fadeAlpha===0&&s.lighting.area===0&&g.cullZones().tunnelZones.length>0;
 });

 const readLighting=()=>page.evaluate(()=>{
  const game=(window as any).__game,render=game.render();
  return {timeMs:game.gameTimeMs(),inTunnelness:game.weather().inTunnelness,inZone:game.cullZones().camTunnelLighting,
   ambient:render.lighting.nativeWorldAmbient,sky:render.lighting.nativeSkyTop,far:render.camera.far};
 });
 const look=async(x:number,z:number,targetX:number,targetZ:number)=>page.evaluate(({x,z,targetX,targetZ})=>{
  const render=(window as any).__game.render(),position=render.camera.position.clone().set(x,6,z);
  const target=position.clone().set(targetX,6,targetZ);
  render.fixedCamera={position,target:()=>target};
 },{x,z,targetX,targetZ});

 expect((await readLighting()).inTunnelness).toBe(0);
 // Inside the first Los Santos road tunnel zone, looking away from its mouth.
 await look(185,1030,285,1030);
 await expect.poll(async()=>(await readLighting()).inTunnelness,{timeout:10000}).toBeGreaterThan(.05);
 await expect.poll(async()=>(await readLighting()).inTunnelness,{timeout:10000}).toBe(1);
 const full=await readLighting();
 expect(full.inZone).toBe(true);
 expect(full.ambient).toEqual([30,30,30].map(v=>Math.fround(v/255)));
 expect(full.sky).toEqual([255,255,255]);
 expect(full.far).toBe(400);

 await page.keyboard.press('Escape');
 const resume=page.getByRole('button',{name:'Resume game',exact:true});
 await expect(resume).toBeVisible();
 const held=await readLighting();
 await look(185,1030,85,1020);
 await page.setViewportSize({width:1320,height:820});
 await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
 expect((await readLighting()).timeMs).toBe(held.timeMs);
 expect((await readLighting()).inTunnelness).toBe(1);
 await resume.click();

 await expect.poll(async()=>(await readLighting()).inTunnelness,{timeout:10000}).toBeLessThan(.03);
 const atMouth=await readLighting();
 expect(atMouth.inZone).toBe(true);
 expect(atMouth.inTunnelness).toBeGreaterThan(0);
 expect(atMouth.sky).not.toEqual(full.sky);
 await look(85,1020,0,1020);
 await expect.poll(async()=>{
  const {inTunnelness,inZone}=await readLighting();
  return {inTunnelness,inZone};
 },{timeout:10000}).toEqual({inTunnelness:0,inZone:false});
 expect(errors).toEqual([]);
});
