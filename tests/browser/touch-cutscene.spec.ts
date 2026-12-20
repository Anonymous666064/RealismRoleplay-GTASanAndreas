import {readFileSync} from 'node:fs';
import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';
/** While a cutscene runs the touch controls give way to a Skip button, as the iOS and Android port's do, which presses
 * the cutscene skip (CCutsceneMgr::IsCutsceneSkipButtonBeingPressed). The controls come back after it. A scripted
 * scene in the widescreen bars clears them too, with Skip only while the script can skip it; the script holding the
 * player does not, as its minigames read the buttons. */
test.use({hasTouch:true});
test('a phone skips a cutscene with the Skip button',async({page})=>{
 test.setTimeout(180000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/?touch=1');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});
 await endStoryMission(page);
 const controls=page.locator('.touch-controls'),skip=page.getByRole('button',{name:'Skip',exact:true});
 await expect(controls).toHaveAttribute('data-mode','foot');await expect(skip).toBeHidden();
 await page.evaluate(()=>{const c=(window as any).__game.missionForProfiling().runtime.game.cutscene;c.load('TOUCH');c.loaded();c.start();});
 await expect(controls).toHaveAttribute('data-mode','cutscene');await expect(skip).toBeVisible();
 await expect(page.locator('.touch-button.fire:not([hidden])')).toHaveCount(0);await expect(page.locator('.touch-stick-zone')).toBeHidden();
 // The script has the camera: the camera-view button goes too.
 await expect(page.getByRole('button',{name:'Camera view',exact:true})).toBeHidden();
 // Watch the skip button the script reads, each frame, while Skip is tapped.
 const seen=page.evaluate(()=>new Promise<boolean>(done=>{const world=(window as any).__game.missionForProfiling().world;let frames=0;
  const look=()=>{if(world.cutsceneSkipPressed?.())return done(true);if(++frames>240)return done(false);requestAnimationFrame(look);};look();}));
 const box=(await skip.boundingBox())!;
 for(const type of ['pointerdown','pointerup'])await page.evaluate(({type,x,y})=>document.querySelector('.touch-button.skip')!.dispatchEvent(new PointerEvent(type,{pointerId:71,pointerType:'touch',clientX:x,clientY:y,bubbles:true,cancelable:true})),{type,x:box.x+box.width/2,y:box.y+box.height/2});
 expect(await seen).toBe(true);
 await page.evaluate(()=>{const c=(window as any).__game.missionForProfiling().runtime.game.cutscene;c.finish();c.clear();});
 await expect(controls).toHaveAttribute('data-mode','foot');await expect(skip).toBeHidden();
 await expect(page.getByRole('button',{name:'Camera view',exact:true})).toBeVisible();
 // A scripted scene (SWITCH_WIDESCREEN on): no stick or buttons over the subtitles, and no Skip until the script sets
 // SKIP_CUTSCENE_START's label.
 // Use dedicated waiting threads (WAIT 60000, END). An arbitrary
 // ambient thread can retire before the next label is installed.
 const startHead=(name:string)=>page.evaluate(name=>{
  const w=window as any,r=w.__game.missionForProfiling().runtime;
  const t=r.start(0,[],{space:new Uint8Array([1,0,1,0x60,0xea,0,0,0x4e,0])}).thread;
  t.name=name;
  if(name==='LABEL')w.__skipThread=t;
  return {head:r.headName,offered:r.offersSceneSkip};
 },name);
 await startHead('LABEL');
 const scene=(widescreen:boolean,skipLabel:number|undefined)=>page.evaluate(({widescreen,skipLabel})=>{const w=window as any,r=w.__game.missionForProfiling().runtime;
  r.game.widescreenOn=widescreen;w.__skipThread.sceneSkipIp=skipLabel;},{widescreen,skipLabel});
 await scene(true,undefined);
 await expect(controls).toHaveAttribute('data-mode','cutscene');await expect(page.locator('.touch-stick-zone')).toBeHidden();
 await expect(page.locator('.touch-buttons .touch-button:not([hidden])')).toHaveCount(0);
 await scene(true,0);await expect(skip).toBeHidden();
 await scene(true,1234);await expect(skip).toBeVisible();
 await scene(true,undefined);await expect(skip).toBeHidden();
 // Burning Desire polls Skip between two local guards without registering a label.
 // Retain the original IF and success write, looping on WAIT 0 until a tap succeeds.
 const file=readFileSync('public/play/world/files/scripts/main.scm');
 const loop=[1,0,4,0,...file.subarray(690917,690937),0x4d,0,1,0,0,0,0,...file.subarray(690944,690951),0x4e,0];
 await page.evaluate(code=>{
  const w=window as any,r=w.__game.missionForProfiling().runtime;
  const t=w.__pollSkip=r.start(0,[],{space:new Uint8Array(code),mission:true}).thread;
  t.usesMissionCleanup=t.thisMustBeTheOnlyMissionRunning=false;
  t.name='CRASH1';
 },loop);
 const guards=(ready:number,used:number)=>page.evaluate(async({ready,used})=>{
  const t=(window as any).__pollSkip;
  t.locals.setInt32(352*4,ready,true);t.locals.setInt32(354*4,used,true);
  for(let i=0;i<5;i++)await new Promise(requestAnimationFrame);
 },{ready,used});
 await guards(0,0);await expect(skip).toBeHidden();
 await guards(1,1);await expect(skip).toBeHidden();
 await guards(1,0);await expect(skip).toBeVisible();
 // The mobile exception checks the newest active script, while any
 // thread can offer Skip. Ambient scripts may have started since CRASH1.
 // Put a new waiting script at the head for each case.
 expect(await startHead('ZERO1')).toEqual({head:'ZERO1',offered:true});
 await expect(skip).toBeHidden();
 expect(await startHead('NEWER')).toEqual({head:'NEWER',offered:true});
 await expect(skip).toBeVisible();
 await skip.tap();
 await page.waitForFunction(()=>(window as any).__pollSkip.terminated);
 expect(await page.evaluate(()=>(window as any).__pollSkip.locals.getInt32(354*4,true))).toBe(1);
 await expect(skip).toBeHidden();
 await scene(false,undefined);await expect(controls).toHaveAttribute('data-mode','foot');
 // The script holding the player (SET_PLAYER_CONTROL off) leaves the buttons: a gym's machine or a dance reads the pad
 // itself while it holds him, and its help asks for them ("Press SPRINT rapidly to begin to pedal").
 const setControl=(on:boolean)=>page.evaluate(on=>{(window as any).__game.missionForProfiling().playerControl=on;},on);
 await setControl(false);await page.waitForTimeout(300);
 await expect(controls).toHaveAttribute('data-mode','foot');await expect(page.locator('.touch-button.sprint:not([hidden])')).toBeVisible();
 await setControl(true);
 expect(errors).toEqual([]);
});
