import {expect,test} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test.use({viewport:{width:844,height:390},hasTouch:true,isMobile:true});
test('Ryder health cue and other script flashes follow game frames and clear without changing the bars',async({page})=>{
 test.setTimeout(90000);
 await page.goto('/?touch=1');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).tap({timeout:60000});
 await endStoryMission(page);
 await expect(page.locator('.health-bar')).toBeVisible();
 const samples=await page.evaluate(async()=>{
  const path='/src/engine/scmOpcodes.ts',{scmOpcode}=await import(/* @vite-ignore */ path);
  const g=(window as any).__game,r=g.missionForProfiling().runtime;
  const elements=['.health-bar','.armour-bar','.breath-bar','.minimap-button'].map(s=>document.querySelector<HTMLElement>(s)!);
  g.sim.player.armour=50;
  g.sim.player.breath=1;
  const rows=[];
  // INTRO2 issues FLASH_HUD_OBJECT 4 with FUDHLP1, then -1 with FUDHLP2.
  for(const item of [4,-1,3,10,8,-1]){
   const code=new Uint8Array(6),view=new DataView(code.buffer);
   view.setUint16(0,scmOpcode('FLASH_HUD_OBJECT'),true);
   code[2]=4;view.setInt8(3,item);
   view.setUint16(4,scmOpcode('TERMINATE_THIS_SCRIPT'),true);
   r.start(0,[],{space:code}).thread.run(g.gameTimeMs(),100,1);
   const start=g.gameTimeMs();
   while(g.gameTimeMs()-start<660){
    await new Promise(requestAnimationFrame);
    g.sim.player.breath=1;
    if(g.gameTimeMs()===start)continue;
    const hidden=elements.map(el=>!el.getClientRects().length||getComputedStyle(el).visibility==='hidden'||getComputedStyle(el).opacity==='0');
    rows.push({item,script:r.game.hudItemToFlash,frame:g.gameFrame(),hidden});
   }
  }
  return rows;
 });
 for(const item of [4,3,10,8,-1]){
  const frames=samples.filter(r=>r.item===item);
  expect(new Set(frames.map(r=>r.frame&8)).size).toBe(2);
  const bad=frames.find(r=>r.script!==item||r.hidden.some((hidden,i)=>hidden!==([4,3,10,8][i]===item&&(r.frame&8)===0)));
  expect(bad).toBeUndefined();
 }
 await expect(page.locator('.health-bar')).toHaveAttribute('aria-valuenow','100');
 await expect(page.locator('.armour-bar')).toHaveAttribute('aria-valuenow','50');
});
