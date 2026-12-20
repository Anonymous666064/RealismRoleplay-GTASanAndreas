import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';
/** The Display settings' Radar (FrontEndMenuManager.m_nRadarMode, the PC's and the mobile ports' Radar Mode): Blips
 * only draws the blips with no map or disc under them, Off no radar at all, and the pause menu's Map (the PC front
 * end's first page) opens the full map, the one way to it on a touch screen with the radar off. */
test.use({hasTouch:true,isMobile:true,viewport:{width:844,height:390}});
test('a phone sets the radar to blips only or off, and opens the map from the pause menu',async({page})=>{
 test.setTimeout(240000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{
  const paints={radar:0,map:0},clear=CanvasRenderingContext2D.prototype.clearRect;
  Object.assign(window,{radarPaints:paints});
  CanvasRenderingContext2D.prototype.clearRect=function(x,y,w,h){
   if(this.canvas.parentElement?.classList.contains('minimap-button'))paints.radar++;
   if(this.canvas.parentElement?.classList.contains('world-map-panel'))paints.map++;
   return clear.call(this,x,y,w,h);
  };
 });
 await page.goto('/?touch=1');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});
 await endStoryMission(page);
 const radar=page.locator('.minimap-button');await expect(radar).toBeVisible();
 const paints=()=>page.evaluate(()=>(window as unknown as {radarPaints:{radar:number;map:number}}).radarPaints);
 const visiblePaints=await paints();await expect.poll(async()=>(await paints()).radar).toBeGreaterThan(visiblePaints.radar);
 // A mission can hide the HUD radar while gameplay continues, then bring it back.
 const showMissionRadar=(on:boolean)=>page.evaluate(on=>{(window as any).__game.missionForProfiling().runtime.game.displayRadar=on;},on);
 await showMissionRadar(false);await expect(radar).toBeHidden();
 const missionHidden=await paints();
 await page.evaluate(()=>{
  const game=(window as any).__game,start=game.gameTimeMs();
  return new Promise<void>(resolve=>{
   function check(){if(game.gameTimeMs()-start>=150)resolve();else requestAnimationFrame(check);}
   requestAnimationFrame(check);
  });
 });
 expect((await paints()).radar).toBe(missionHidden.radar);
 await showMissionRadar(true);await expect(radar).toBeVisible();
 // How much of the radar canvas is drawn on, a ring between its centre and its rim (the map's area, not the blips'
 // centre arrow).
 const covered=()=>page.evaluate(()=>{const c=document.querySelector<HTMLCanvasElement>('.minimap-button canvas')!,x=c.getContext('2d')!,d=x.getImageData(0,0,c.width,c.height).data,C=c.width/2;
  let drawn=0,all=0;for(let y=0;y<c.height;y+=3)for(let i=0;i<c.width;i+=3){const r=Math.hypot(i-C,y-C);if(r<C*.35||r>C*.8)continue;all++;if(d[(y*c.width+i)*4+3]>0)drawn++;}return drawn/all;});
 await expect.poll(covered,{timeout:10000}).toBeGreaterThan(.95);
 const setRadar=async(mode:string)=>{
  await page.locator('.touch-button.pause').dispatchEvent('pointerdown',{pointerType:'touch'});
  // The menu keeps the page last opened.
  const select=page.locator('#display-radar');if(!await select.isVisible())await page.getByRole('button',{name:'Display',exact:true}).tap();
  await select.selectOption(mode);
  await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('grove-display-v1')!).radarMode)).toBe(mode);
 };
 // Blips only: the map and the disc go, the blips stay (most of the ring is bare).
 await setRadar('blips');await page.getByRole('button',{name:'Resume game',exact:true}).tap();
 await expect(radar).toBeVisible();await expect.poll(covered,{timeout:10000}).toBeLessThan(.2);
 // Off: no radar; the pause menu's Map opens the full map over the game.
 await setRadar('off');await expect(radar).toBeHidden();
 const offPaints=await paints();
 await page.getByRole('button',{name:'Map',exact:true}).tap();
 await expect(page.locator('.world-map-panel')).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.state().paused)).toBe(true);
 await expect(radar).toBeHidden();
 await expect.poll(async()=>(await paints()).map).toBeGreaterThan(offPaints.map+3);
 expect((await paints()).radar).toBe(offPaints.radar);
 await page.getByRole('button',{name:/^Close/}).tap();
 await expect(page.getByRole('button',{name:'Resume game',exact:true})).toBeVisible();
 // Back to the map and blips: kept for the next visit.
 await page.reload();await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('grove-display-v1')!).radarMode)).toBe('off');
 expect(errors).toEqual([]);
});

test('the phone radar keeps a distant companion visible on its rim',async({page})=>{
 await page.goto('/models.html');
 const rows=await page.evaluate(async()=>{
  const path='/src/ui/NativeMap.ts';
  const {NativeMap}=await import(path);
  const host=document.createElement('div');
  document.body.append(host);
  const map=new NativeMap(host,new Promise(()=>{}));
  map.showRadar(true,true);
  map.setRadarMode('blips');
  const canvas=host.querySelector<HTMLCanvasElement>('.minimap-button canvas')!;
  const ctx=canvas.getContext('2d')!;
  const sample=(touch:boolean,friendly:boolean,distance:number,dz=0)=>{
   document.documentElement.classList.toggle('touch',touch);
   map.setLiveBlips([{x:distance,z:0,dz,colour:'rgb(20,25,200)',size:1,friendly}]);
   map.update({x:0,z:0},0,{range:100,viewHeading:0});
   const {data}=ctx.getImageData(0,0,canvas.width,canvas.height);
   let pixels=0,alpha=0;
   for(let i=0;i<data.length;i+=4){
    if(data[i+2]<=data[i]+20)continue;
    pixels++;
    alpha=Math.max(alpha,data[i+3]);
   }
   return {pixels,alpha};
  };
  return {
   desktop:sample(false,true,500),other:sample(true,false,500),
   square:sample(true,true,500),above:sample(true,true,1200,10),below:sample(true,true,1200,-10),
   removed:sample(true,false,500),
  };
 });
 console.log('Radar companion',JSON.stringify(rows));
 for(const normal of [rows.desktop,rows.other,rows.removed]){
  expect(normal.pixels).toBeGreaterThan(0);
  expect(normal.pixels).toBeLessThan(50);
  expect(normal.alpha).toBeLessThan(130);
 }
 for(const marker of [rows.square,rows.above,rows.below]){
  expect(marker.pixels).toBeGreaterThan(100);
  expect(marker.alpha).toBeGreaterThanOrEqual(200);
 }
});

test('a phone map opens on the player with the separated companion on the correct street',async({page})=>{
 await page.setViewportSize({width:667,height:375});
 await page.goto('/models.html');
 const result=await page.evaluate(async()=>{
  const path='/src/ui/NativeMap.ts';
  const {NativeMap}=await import(path);
  document.documentElement.classList.add('touch');
  const host=document.createElement('div');
  document.body.append(host);
  const map=new NativeMap(host,new Promise(()=>{}));
  const canvas=host.querySelector<HTMLCanvasElement>('.world-map-panel canvas')!;
  canvas.style.cssText='width:339px;height:339px';
  const player={x:1310,z:1148};
  const blue='rgb(20,25,200)';
  // The local point and the street point are deliberately far apart.
  map.streetOffset={x:1200,y:-1048};
  map.update({x:110,z:100},0);
  map.setLiveBlips([{x:-103,z:100,street:{x:player.x-213,z:player.z,dz:0},colour:blue,size:3,friendly:true}]);
  map.toggle(true);
  const measure=()=>{
   const ctx=canvas.getContext('2d')!,w=canvas.width,px=ctx.getImageData(0,0,w,w).data;
   let n=0,sum=0;
   for(let i=0;i<px.length;i+=4){
    if(px[i]===20&&px[i+1]===25&&px[i+2]===200){sum+=(i/4)%w+.5;n++;}
   }
   const scale=339/w;
   return {blueArea:n*scale*scale,leftOfCentre:n?(w/2-sum/n)*scale:0};
  };
  const first=measure();
  map.toggle(false);map.hideMapBlips=true;map.toggle(true);
  return {first,hidden:measure()};
 });
 expect(result.first.blueArea).toBeGreaterThan(28);
 expect(result.first.leftOfCentre).toBeCloseTo(213/6000*339*1100/164,0);
 expect(result.hidden.blueArea).toBe(0);
});
