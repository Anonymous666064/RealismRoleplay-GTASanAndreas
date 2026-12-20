import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';
/** The Display settings' Subtitles (FrontEndMenuManager.m_bShowSubtitles, the PC's and the mobile ports' option, on by
 * default): switched off on the pause menu's Display page, the game's scripts read it off (ARE_SUBTITLES_SWITCHED_ON, and
 * the ~z~ lines they print are dropped) and it is kept for the next visit. */
test.use({hasTouch:true,isMobile:true,viewport:{width:844,height:390}});
test('a phone switches subtitles off on the Display page, and the game hears it',async({page})=>{
 test.setTimeout(240000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/?touch=1');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});
 await endStoryMission(page);
 const shown=()=>page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.game.showSubtitles as boolean);
 // Run INTRO1's actual reminder followed by a spoken line. A hidden line
 // should leave the instruction visible and stay out of the Briefs menu.
 const printPair=()=>page.evaluate(async()=>{
  const g=(window as any).__game,r=g.missionForProfiling().runtime;
  const path='/src/assets/gxt.ts',{loadedText}=await import(/* @vite-ignore */ path);
  const script=new Uint8Array(await (await fetch('/play/world/files/scripts/main.scm')).arrayBuffer());
  loadedText().loadMissionText('INTRO1');
  const messages=r.game.messages;
  messages.clearSmallMessagesOnly();
  messages.previousBriefs.fill(undefined);
  const code=new Uint8Array([...script.subarray(474211,474227),...script.subarray(476328,476344),0x4e,0]);
  const {thread}=r.start(0,[],{space:code,mission:true});
  thread.usesMissionCleanup=false;
  thread.run(g.gameTimeMs(),10,1);
  return {front:messages.briefs[0]?.key,history:messages.previousBriefs.filter(Boolean).map((b:any)=>b.key)};
 });
 await expect.poll(shown).toBe(true);
 expect(await printPair()).toEqual({front:'INT1_EA',history:['INT1_EA','INTRO2J']});
 await expect(page.locator('.prompt')).toContainText('CJ');
 await page.locator('.touch-button.pause').dispatchEvent('pointerdown',{pointerType:'touch'});
 await page.getByRole('button',{name:'Display',exact:true}).tap();
 const subtitles=page.getByLabel('Subtitles',{exact:true});await expect(subtitles).toBeChecked();
 await subtitles.uncheck();
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('grove-display-v1')!))).toMatchObject({subtitles:false});
 await page.getByRole('button',{name:'Resume game',exact:true}).tap();
 await expect.poll(shown,{timeout:10000}).toBe(false);
 expect(await printPair()).toEqual({front:'INTRO2J',history:['INTRO2J']});
 await expect(page.locator('.prompt')).toContainText('Ryder');
 // Kept for the next visit.
 await page.reload();await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('grove-display-v1')!).subtitles)).toBe(false);
 await page.getByRole('button',{name:'Display',exact:true}).tap().catch(()=>{});
 await expect(page.getByLabel('Subtitles',{exact:true})).not.toBeChecked();
 expect(errors).toEqual([]);
});
