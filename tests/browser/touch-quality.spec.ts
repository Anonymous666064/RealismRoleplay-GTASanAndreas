import {expect,test} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test.use({hasTouch:true,isMobile:true,viewport:{width:667,height:375}});
test.beforeEach(async({page})=>{
 test.setTimeout(90000);
 await page.addInitScript(()=>{
  Object.defineProperties(navigator,{webdriver:{value:false},hardwareConcurrency:{value:8},deviceMemory:{value:8}});
 });
 await page.goto('/?touch=1');
 await expect(page.getByRole('button',{name:'Explore San Andreas',exact:true})).toBeEnabled({timeout:60000});
 // Inject one slow measurement on demand. Keep the real settings, menu, HUD and frame loop.
 await page.evaluate(async()=>{
  const {AutoQuality}=await import('/src/core/autoQuality.ts' as string);
  AutoQuality.prototype.frame=(_now:number,playing:boolean)=>{
   if(playing&&(window as any).measureSlow){(window as any).measureSlow=false;return 'slow';}
  };
 });
});

test('choosing graphics before New Game cancels automatic preset changes',async({page})=>{
 await page.getByRole('button',{name:'Display',exact:true}).tap();
 await page.getByLabel('Resolution',{exact:true}).selectOption('high');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).tap();
 await endStoryMission(page);
 await page.evaluate(()=>{(window as any).measureSlow=true;});
 await page.waitForFunction(()=>(window as any).__game.state().player.grounded);
 await page.evaluate(()=>new Promise<void>(done=>{
  const g=(window as any).__game,start=g.gameTimeMs();
  const poll=()=>g.gameTimeMs()>start+500?done():requestAnimationFrame(poll);
  poll();
 }));
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('grove-touch-v1')!))).toMatchObject({
  resolution:'high',effects:'high',qualityChosen:true,wheelMeasured:true,flightMeasured:true,
 });
});

test('a graphics notice cannot replace the riding instruction or hold the script',async({page})=>{
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).tap();
 await endStoryMission(page);
 await page.evaluate(()=>{
  const g=(window as any).__game;
  g.hud().message('Follow the rider.',30000);
  (window as any).measureSlow=true;
 });
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem('grove-touch-v1')??'{}').effects==='medium');
 const prompt=page.locator('.prompt');
 const during=await prompt.textContent();
 await page.evaluate(()=>(window as any).__game.hud().message(''));
 const after=await page.evaluate(()=>{
  const g=(window as any).__game;
  return {prompt:document.querySelector('.prompt')?.textContent,showing:g.missionForProfiling().runtime.world.isMessageBeingDisplayed()};
 });
 console.log('Graphics notice',JSON.stringify({during,after}));
 expect(during).toBe('Follow the rider.');
 expect(after.showing).toBe(false);
 expect(after.prompt).toContain('Display');
 await expect(prompt).toBeEmpty({timeout:15000});
});

test('the first BMX steering choice survives a slower graphics preset',async({page})=>{
 const button=(name:string)=>page.getByRole('button',{name,exact:true});
 await button('Explore San Andreas').tap();
 await button('Skip').tap({timeout:60000});
 await page.waitForFunction(()=>{
  const g=(window as any).__game,m=g.missionForProfiling();
  return m.playerControl&&m.runtime.game.displayAreaName&&g.sim.money===350&&g.sim.player.grounded;
 });
 await button('Enter').tap();
 await page.locator('.touch-steering-choice [data-steering=arrows]').tap({timeout:20000});
 await page.evaluate(()=>{(window as any).measureSlow=true;});
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem('grove-touch-v1')??'{}').effects==='medium');
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('grove-touch-v1')!))).toMatchObject({
  steering:'arrows',steeringChosen:true,effects:'medium',
 });
 await expect(page.locator('.touch-controls')).toHaveAttribute('data-steering','arrows');
});
