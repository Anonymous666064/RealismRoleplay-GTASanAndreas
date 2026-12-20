import {test,expect,devices} from '@playwright/test';
import {endStoryMission} from './freeRoam';
/** A game controller on a phone (the Gamepad API, a standard-mapping pad stood in for here, its state set by the test):
 * the left stick walks CJ and cross sprints, as on the PS2's pad; the touch buttons stand aside while it plays and come
 * back at a touch, and help names its buttons meanwhile; Start pauses, the D-pad and cross work the menu, and Start plays
 * on. */
const {defaultBrowserType,...phone}=devices['Pixel 7 landscape'];
test.use({...phone});
test('a held accelerator and a jump leave the prologue running until a fresh Cross press',async({page})=>{
 test.setTimeout(120000);
 await page.addInitScript(()=>{
  const pad={connected:true,mapping:'standard',axes:[0,0,0,0],buttons:Array.from({length:17},(_,i)=>({pressed:i===0,value:i===0?1:0}))};
  Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[pad]});
 });
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 const waitForScene=(time:number)=>page.waitForFunction(t=>{
  const scene=(window as any).__game?.missionForProfiling()?.runtime.game.cutscene;
  return scene?.running&&scene.name==='PROLOG1'&&scene.time>=t;
 },time);
 await waitForScene(1000);
 const press=(button:number)=>page.evaluate(index=>{
  const pad=navigator.getGamepads()[0]!;
  pad.buttons.forEach((b,i)=>Object.assign(b,{pressed:i===index,value:i===index?1:0}));
 },button);
 await press(2);
 await waitForScene(2000);
 await press(0);
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.globals.getInt32(5353*4,true)),{timeout:15000}).toBe(1);
});

test('a controller plays on a phone and works the pause menu',async({page,context})=>{
 test.setTimeout(240000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{const w=window as any;
  w.__pad={connected:true,mapping:'standard',axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))};
  Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[w.__pad]});
  localStorage.setItem('grove-touch-v1',JSON.stringify({steering:'stick'}));});
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});
 await endStoryMission(page);
 const state=()=>page.evaluate(()=>(window as any).__game.state());
 const button=(index:number,on:boolean)=>page.evaluate(({index,on})=>{(window as any).__pad.buttons[index]={pressed:on,value:on?1:0};},{index,on});
 const stick=(x:number,y:number)=>page.evaluate(({x,y})=>{(window as any).__pad.axes=[x,y,0,0];},{x,y});
 await page.evaluate(()=>{const g=(window as any).__game;g.placePlayer(2495,g.groundAt(2495,1687,300)+.05,1687);g.turnPlayer(Math.PI);});
 await expect.poll(async()=>{const s=await state();return !s.terrainHold&&s.player.grounded;},{timeout:30000}).toBe(true);
 await expect(page.locator('.touch-controls')).toBeVisible();
 await page.evaluate(()=>{const g=(window as any).__game.missionForProfiling().runtime.game;g.help.set('Press ~k~~VEHICLE_ENTER_EXIT~ to get in, ~k~~PED_LOCK_TARGET~ to aim and ~k~~GROUP_CONTROL_FWD~ to recruit.',false,true,false,g.messages);});
 const help=page.locator('.help-box');
 await expect(help).toContainText('Press ENTER to get in');
 // The left stick pushed forward walks CJ off; the touch buttons give way to the pad.
 const before=(await state()).player.position;await stick(0,-1);
 await expect.poll(async()=>{const p=(await state()).player.position;return Math.hypot(p.x-before.x,p.z-before.z);},{timeout:20000}).toBeGreaterThan(1.5);
 await expect(page.locator('.touch-controls')).toBeHidden();
 // Help names the pad's buttons while it plays (the stand-in names no maker, so the Xbox letters).
 const named=()=>page.evaluate(async()=>{const gxt='/src/assets/gxt.ts',{gxtHudText}=await import(gxt);return gxtHudText('Press ~k~~VEHICLE_ENTER_EXIT~ to get in.') as string;});
 await expect.poll(named).toBe('Press Y to get in.');
 // The help box draws the pad's buttons: a face button as its own symbol in its colour, a shoulder as a chip, the D-pad
 // as its arrow.
 await expect(help.locator('.help-key.pad')).toHaveText(['Y','RB','▲']);await expect(help).toContainText('Press Y to get in, RB to aim and');
 // Cross held sprints.
 await button(0,true);await expect.poll(async()=>(await state()).nativeCharacter?.action,{timeout:10000}).toBe('sprint');
 // An overlay can open and close between two polls. The script's Cross still reflects the held button.
 const beforeMap=(await state()).tick;
 await page.evaluate(()=>{
  const panel=document.querySelector<HTMLElement>('.world-map-panel')!;
  document.querySelector<HTMLButtonElement>('.minimap-button')!.click();
  if(panel.hidden)throw new Error('The map did not open');
  panel.querySelector<HTMLButtonElement>('.map-close')!.click();
  if(!panel.hidden)throw new Error('The map did not close');
 });
 await expect.poll(async()=>(await state()).tick).toBeGreaterThan(beforeMap+4);
 expect(await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.game.pads.pads[0].cross)).toBe(255);
 // The keyboard can keep sprint held after the controller lets Cross go.
 await page.keyboard.down('Shift');
 try{
  await button(0,false);
  const releaseTick=(await state()).tick;
  await expect.poll(async()=>(await state()).tick).toBeGreaterThan(releaseTick+12);
  expect((await state()).nativeCharacter?.action).toBe('sprint');
 }finally{await page.keyboard.up('Shift');}
 await expect.poll(async()=>(await state()).nativeCharacter?.action).not.toBe('sprint');
 await stick(0,0);
 // Start pauses; the D-pad moves along the menu and cross presses: Controls opens its panel.
 await button(9,true);await expect.poll(async()=>(await state()).paused).toBe(true);await button(9,false);
 for(let i=0;i<8&&!(await page.evaluate(()=>document.activeElement?.textContent==='Controls'));i++){await button(13,true);await page.waitForTimeout(250);await button(13,false);await page.waitForTimeout(250);}
 await expect(page.getByRole('button',{name:'Controls',exact:true})).toBeFocused();
 await button(0,true);await expect(page.locator('.touch-settings:not(.touch-display)')).toBeVisible();await button(0,false);
 // Start plays on.
 await page.waitForTimeout(300);await button(9,true);await expect.poll(async()=>(await state()).paused).toBe(false);await button(9,false);
 // A touch on the screen brings the touch buttons back.
 const cdp=await context.newCDPSession(page);
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:600,y:150,id:1}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 await expect(page.locator('.touch-controls')).toBeVisible();await expect.poll(named).toBe('Press ENTER to get in.');
 await expect(help).toContainText('Press ENTER to get in');
 // An unplugged controller restores touch input immediately, including the names in the active help.
 await stick(0,-1);
 await expect(page.locator('.touch-controls')).toBeHidden();
 await page.evaluate(()=>{(window as any).__pad.connected=false;});
 await expect(page.locator('.touch-controls')).toBeVisible();
 await expect.poll(named).toBe('Press ENTER to get in.');
 expect(errors).toEqual([]);
});
