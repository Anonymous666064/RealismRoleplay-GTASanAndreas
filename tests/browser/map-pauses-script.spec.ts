import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';
/** The full map holds the game, and the script with it, as the original's frontend map does: the script's time must not
 * run on while the world stands still. */
test('the script stands still while the full map is open',async({page})=>{
 test.setTimeout(240000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true&&(window as any).__game.missionForProfiling()?.snapshot()?.started,undefined,{timeout:90000});
 const scriptMs=()=>page.evaluate(()=>(window as any).__game.missionForProfiling().elapsed as number);
 // The clock the script's WAITs are measured against, as the frame hands it to the script.
 await page.evaluate(()=>{const m=(window as any).__game.missionForProfiling(),step=m.step.bind(m);m.step=(now:number,dt:number)=>{(window as any).__scriptNow=now;return step(now,dt);};});
 const scriptNow=()=>page.evaluate(()=>(window as any).__scriptNow as number);
 // The first step through the wrapper records the clock before the map opens, so nothing is compared against undefined.
 await page.waitForFunction(()=>typeof (window as any).__scriptNow==='number',undefined,{timeout:30000});
 await page.keyboard.press('KeyM');await expect(page.locator('.world-map-panel')).toBeVisible();
 // A frame may still step between the key and the map opening.
 await page.waitForTimeout(300);const opened=await scriptMs(),openedNow=await scriptNow();
 await page.waitForTimeout(1500);
 expect(await scriptMs()-opened).toBe(0);
 await page.keyboard.press('KeyM');
 // The first step after the map closes carries a clock that stood still with it, not one 1.5 s on.
 await expect.poll(async()=>await scriptMs()-opened,{timeout:20000}).toBeGreaterThan(0);
 expect(await scriptNow()-openedNow).toBeLessThan(500);
 await expect.poll(async()=>await scriptMs()-opened,{timeout:20000}).toBeGreaterThan(0);
 expect(errors).toEqual([]);
});

test.describe('mobile overlay timing',()=>{
 test.use({hasTouch:true,isMobile:true,viewport:{width:844,height:390}});
 test('opening the map and closing either overlay do not advance game time on a delayed frame',async({page})=>{
  test.setTimeout(120000);
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>Object.defineProperty(navigator,'webdriver',{get:()=>false}));
  await page.goto('/?touch=1');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).tap({timeout:90000});
  await endStoryMission(page);
  const transition=(action:{key:string}|{button:string})=>page.evaluate(async action=>{
   const game=(window as any).__game,mission=game.missionForProfiling();
   const callbacks:FrameRequestCallback[]=[];
   const request=window.requestAnimationFrame;
   window.requestAnimationFrame=callback=>-callbacks.push(callback);
   try{
    // Hold the next game frame long enough that using the previous frame as a baseline would spend the full time cap.
    await new Promise(resolve=>setTimeout(resolve,125));
    if(!callbacks.length)throw new Error('No frame queued');
    const world=game.gameTimeMs(),script=mission.elapsed,stamp=performance.now();
    if('button' in action)document.querySelector<HTMLButtonElement>(action.button)!.click();
    else for(const type of ['keydown','keyup'])document.querySelector('canvas.world')!.dispatchEvent(new KeyboardEvent(type,{bubbles:true,code:action.key}));
    // A queued RAF timestamp can precede the click even though the callback runs after it.
    for(const callback of callbacks.splice(0))callback(stamp);
    return {world:game.gameTimeMs()-world,script:mission.elapsed-script};
   }finally{
    window.requestAnimationFrame=request;
    for(const callback of callbacks)window.requestAnimationFrame(callback);
   }
  },action);
  const mapOpen=await transition({key:'KeyM'});
  await expect(page.locator('.world-map-panel')).toBeVisible();
  const mapClose=await transition({button:'.map-close'});
  await expect(page.locator('.world-map-panel')).toBeHidden();
  const arsenalOpen=await transition({key:'Backquote'});
  await expect(page.locator('.arsenal')).toBeVisible();
  const arsenalClose=await transition({button:'.arsenal-close'});
  await expect(page.locator('.arsenal')).toBeHidden();
  expect({mapOpen,mapClose,arsenalOpen,arsenalClose}).toEqual({
   mapOpen:{world:0,script:0},mapClose:{world:0,script:0},arsenalOpen:{world:0,script:0},arsenalClose:{world:0,script:0},
  });
  const elapsed=()=>page.evaluate(()=>(window as any).__game.missionForProfiling().elapsed as number);
  const after=await elapsed();await expect.poll(elapsed).toBeGreaterThan(after);
  expect(errors).toEqual([]);
 });
});
