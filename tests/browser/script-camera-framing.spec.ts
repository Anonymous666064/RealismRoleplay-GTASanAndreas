import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('the widescreen conversation at home keeps both seated faces inside the picture',async({page})=>{
 test.setTimeout(90000);
 await page.setViewportSize({width:844,height:390});
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 // INTRO1, relative offsets 16703 and 16735. Probe the two riders at face height.
 await page.evaluate(()=>{
  const game=(window as any).__game.missionForProfiling().runtime.game;
  game.widescreenOn=true;
  game.camera.setCamPositionForFixedMode({x:2490,y:-1667.5375,z:13.7938},{x:0,y:0,z:0});
  game.camera.takeControlNoEntity({x:2489.04395,y:-1667.49658,z:13.5038},2,1);
 });
 await page.waitForFunction(()=>Math.abs((window as any).__game.render().camera.position.x-2490)<.01);
 for(const width of [844,693,844]){
  await page.setViewportSize({width,height:390});
  await page.waitForFunction(w=>Math.abs((window as any).__game.render().camera.aspect-w/390)<.001,width);
  const frame=await page.evaluate(()=>{
   const c=(window as any).__game.render().camera;
   const top=document.querySelector('.widescreen-border.top')!.getBoundingClientRect().bottom;
   const bottom=document.querySelector('.widescreen-border.bottom')!.getBoundingClientRect().top;
   const faces=[[2487.17,1666.3],[2487.31,1668.37]].map(([x,z])=>{
    const p=c.position.clone().set(x,13.9,z).project(c);
    return {x:(1+p.x)*innerWidth/2,y:(1-p.y)*innerHeight/2};
   });
   return {top,bottom,faces};
  });
  expect(frame.top).toBeGreaterThan(0);
  for(const p of frame.faces){
   expect.soft(p.y,JSON.stringify(frame)).toBeGreaterThan(frame.top);
   expect.soft(p.y).toBeLessThan(frame.bottom);
   expect.soft(p.x).toBeGreaterThan(0);expect.soft(p.x).toBeLessThan(width);
  }
 }
 // Same fixed camera, same requested FOV. Leaving widescreen restores the ordinary projection.
 await page.evaluate(()=>{(window as any).__game.missionForProfiling().runtime.game.widescreenOn=false;});
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.render().camera.fov)).toBeCloseTo(2*Math.atan(Math.tan(35*Math.PI/180)*390/844)*180/Math.PI,3);
});
