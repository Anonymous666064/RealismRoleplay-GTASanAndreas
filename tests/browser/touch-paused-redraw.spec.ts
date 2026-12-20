import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';
/** On the start screen and under the pause menu the world is held and does not move: after a few frames it is drawn again only when something
 * may change it (a tap in the menu, a setting) or every two seconds, not ten times a second, so a phone left paused
 * keeps its GPU idle; resumed, every frame draws again. */
test.use({hasTouch:true,isMobile:true,viewport:{width:844,height:390}});
test('a phone on the title or paused stops redrawing the held world, and draws again for a setting or on resuming',async({page})=>{
 test.setTimeout(240000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/?touch=1');const explore=page.getByRole('button',{name:'Explore San Andreas',exact:true});await explore.waitFor({timeout:120000});
 const frames=()=>page.evaluate(()=>(window as any).__game.state().frameProfile.frames as number);
 const drawnOver=async(ms:number)=>{const a=await frames();await page.waitForTimeout(ms);return (await frames())-a;};
 // The start screen holds the world too: once it has settled, four seconds draw a few frames, not forty.
 await page.waitForTimeout(6000);
 const title=await page.evaluate(async()=>{
  const game=(window as any).__game,hud=game.hud(),update=hud.update;
  const frames=()=>game.state().frameProfile.frames;
  const start=frames();
  let updates=0,writes=0;
  hud.update=function(...args:unknown[]){updates++;return update.apply(this,args);};
  const observer=new MutationObserver(records=>{writes+=records.length;});
  for(const el of document.querySelectorAll('.flight-instruments,.weapon-crosshair,.weapon-ammo,.radio-name'))
   observer.observe(el,{attributeFilter:['hidden']});
  try{
   await new Promise(resolve=>setTimeout(resolve,4000));
   return {draws:frames()-start,updates,writes};
  }finally{observer.disconnect();hud.update=update;}
 });
 console.log('TITLE ACTIVITY',title);
 expect(title.draws).toBeGreaterThan(0);
 expect(title.draws).toBeLessThanOrEqual(6);
 expect(title.updates).toBe(title.draws);
 expect(title.writes).toBe(0);
 await explore.click();
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});
 await endStoryMission(page);
 expect(await drawnOver(2000)).toBeGreaterThan(4);
 await page.locator('.touch-button.pause').dispatchEvent('pointerdown',{pointerType:'touch'});
 await page.waitForTimeout(1000);
 // Held: four seconds draw at most the two-second refreshes (and not the forty a ten-a-second menu would).
 expect(await drawnOver(4000)).toBeLessThanOrEqual(3);
 // A setting changed in the menu draws the world again, to show it.
 const before=await frames();
 await page.getByRole('button',{name:'Display',exact:true}).tap();
 await page.getByLabel('Resolution',{exact:true}).selectOption('low');
 await expect.poll(frames,{timeout:3000}).toBeGreaterThan(before);
 await page.getByLabel('Resolution',{exact:true}).selectOption('standard');
 // Resumed, every frame draws again.
 await page.getByRole('button',{name:'Resume game',exact:true}).tap();
 expect(await drawnOver(2000)).toBeGreaterThan(4);
 expect(errors).toEqual([]);
});

test('a stationary map repaints for the player blink and keeps the radar idle until close',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/?touch=1');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).tap({timeout:90000});
 await endStoryMission(page);
 await page.locator('.minimap-button').tap();
 await expect(page.locator('.world-map-panel')).toBeVisible();
 await page.waitForTimeout(1000);
 const counts=await page.evaluate(async()=>{
  const game=(window as any).__game,time=game.gameTimeMs();
  const context=(selector:string)=>document.querySelector<HTMLCanvasElement>(selector+' canvas')!.getContext('2d')!;
  const full=context('.world-map-panel'),mini=context('.minimap-button');
  const clear=full.clearRect,clearRadar=mini.clearRect;
  let paints=0,radar=0;
  full.clearRect=(...args)=>{paints++;clear.apply(full,args);};
  mini.clearRect=(...args)=>{radar++;clearRadar.apply(mini,args);};
  try{
   await new Promise(resolve=>setTimeout(resolve,2400));
   const idle={paints,radar,elapsed:game.gameTimeMs()-time};
   const panel=document.querySelector<HTMLElement>('.world-map-panel')!;
   const key=(type:string)=>panel.dispatchEvent(new KeyboardEvent(type,{code:'ArrowLeft',bubbles:true}));
   key('keydown');
   await new Promise(resolve=>setTimeout(resolve,550));
   key('keyup');
   document.querySelector<HTMLButtonElement>('.map-close')!.click();
   return {...idle,panning:paints-idle.paints,closed:radar-idle.radar};
  }finally{full.clearRect=clear;mini.clearRect=clearRadar;}
 });
 console.log('MAP ACTIVITY',counts);
 expect(counts.elapsed).toBe(0);
 expect(counts.paints).toBeGreaterThanOrEqual(2);
 expect(counts.paints).toBeLessThanOrEqual(6);
 expect(counts.radar).toBe(0);
 expect(counts.panning).toBeGreaterThan(2);
 expect(counts.closed).toBe(1);
});
