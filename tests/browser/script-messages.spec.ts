import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('the script\'s brief, big message and help reach the HUD, and CMessages::Process expires them',async({page})=>{
 test.setTimeout(120000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await expect.poll(()=>page.evaluate(()=>!!(window as any).__game.missionForProfiling()?.runtime),{timeout:60000}).toBe(true);
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.state().player.grounded),{timeout:60000}).toBe(true);
 await page.evaluate(()=>{
  const g=(window as any).__game.missionForProfiling().runtime.game,now=(window as any).__game.gameTimeMs();
  // PRINT_NOW CHEAT1 1500 ms, PRINT_BIG with STYLE_MIDDLE, and PRINT_HELP CHEAT8.
  g.messages.addMessageJump('CHEAT1',1500,0,false,now);
  g.messages.addBigMessage2('CHEAT8',1500,0,true,now);
  g.help.set('CHEAT8',true,false,false,g.messages);
 });
 await expect(page.locator('.prompt')).toHaveText('Cheat activated',{timeout:5000});
 await expect(page.locator('.big-message b')).toHaveText('Cheat deactivated');
 // A stat the scripts bump as they start can take the box first (SetHelpMessageStatUpdate replaces a help not yet
 // drawn), so the help is printed again until it is up.
 await expect.poll(()=>page.evaluate(()=>{
  const g=(window as any).__game.missionForProfiling().runtime.game,box=document.querySelector('.help-box') as HTMLElement;
  if(box.textContent!=='Cheat deactivated'||box.hidden)g.help.set('CHEAT8',true,false,false,g.messages);
  return box.hidden?'':box.textContent;
 }),{timeout:10000}).toBe('Cheat deactivated');
 // IS_HELP_MESSAGE_BEING_DISPLAYED and IS_THIS_HELP_MESSAGE_BEING_DISPLAYED read the box that is up.
 const showing=()=>page.evaluate(()=>{const w=(window as any).__game.missionForProfiling().runtime.world;return {any:w.isHelpMessageBeingDisplayed(),mine:w.isThisHelpMessageBeingDisplayed('CHEAT8'),other:w.isThisHelpMessageBeingDisplayed('CHEAT1')};});
 await expect.poll(showing,{timeout:5000}).toEqual({any:true,mine:true,other:false});
 // The quick help goes after its 3 s; the same help printed again comes back.
 await expect(page.locator('.help-box')).toBeHidden({timeout:15000});
 await expect.poll(showing,{timeout:5000}).toEqual({any:false,mine:false,other:false});
 await page.evaluate(()=>{const g=(window as any).__game.missionForProfiling().runtime.game;g.help.set('CHEAT8',true,false,false,g.messages);});
 await expect(page.locator('.help-box')).toHaveText('Cheat deactivated',{timeout:5000});
 // The queue's front expires after its time and the brief line clears.
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.game.messages.briefs[0]??null),{timeout:10000}).toBeNull();
 await expect(page.locator('.prompt')).toHaveText('',{timeout:5000});
 expect(errors).toEqual([]);
});

test('a terrain hold restores the active script brief on the first resumed frame',async({page},testInfo)=>{
 test.setTimeout(180000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await endStoryMission(page);
 await page.waitForFunction(()=>{
  const state=(window as any).__game.state();return state.player.grounded&&!state.terrainHold&&state.following?.pending===null;
 },undefined,{timeout:60000});
 const prompt=page.locator('.prompt');
 await page.evaluate(()=>{
  const game=(window as any).__game, messages=game.missionForProfiling().runtime.game.messages;
  messages.addMessageJump('CHEAT1',6000,0,false,game.gameTimeMs());
 });
 await expect(prompt).toHaveText('Cheat activated');
 await page.evaluate(()=>{
  const game=(window as any).__game,prompt=document.querySelector('.prompt')!;
  (window as any).__terrainPromptCheck=new Promise(resolve=>{
   let loading=false;
   const frame=()=>{
    const hold=game.sceneForProfiling().terrainPause,text=prompt.textContent;
    if(hold&&text==='Loading nearby terrain…')loading=true;
    if(loading&&!hold){resolve({text,playerX:game.sim.player.position.x});return;}
    requestAnimationFrame(frame);
   };
   requestAnimationFrame(frame);
  });
  game.missionForProfiling().runtime.world.setPedCoordinatesNoOffset(1,-2591,150,13.2);
 });
 const resumed=await page.waitForFunction(async()=>await (window as any).__terrainPromptCheck,undefined,{timeout:90000});
 const result=await resumed.jsonValue();
 expect(result.playerX).toBeCloseTo(-2591,0);
 expect(result.text).toBe('Cheat activated');
 await page.waitForFunction(()=>{
  const state=(window as any).__game.state();return state.player.grounded&&!state.terrainHold;
 },undefined,{timeout:15000});
 await page.screenshot({path:testInfo.outputPath('terrain-hold-resumed.png')});
 await expect(prompt).toHaveText('',{timeout:15000});
 expect(errors).toEqual([]);
});
