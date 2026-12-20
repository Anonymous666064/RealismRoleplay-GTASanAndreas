import {test,expect,type Page} from '@playwright/test';

const first='web-gta.progress.v1';
const save=JSON.stringify({version:1,revision:4,money:1234,savedLocation:{x:2510,y:-1680,z:13.2,heading:1,timeMinutes:600}});
const button=(page:Page,name:string)=>page.getByRole('button',{name,exact:true});
async function openTitle(page:Page,records:Record<string,string>={}){
 await page.addInitScript(records=>{
  if(sessionStorage.getItem('seeded'))return;
  sessionStorage.setItem('seeded','1');
  for(const [key,value] of Object.entries(records))localStorage.setItem(key,value);
 },records);
 await page.goto('/?campaign');
 await expect(button(page,'Start Game')).toBeEnabled({timeout:90000});
 await expect(page.locator('.menu-workshop')).toBeHidden();
 await expect(page.locator('.world-map-panel canvas')).toHaveCount(1);
 await expect(page.locator('.map-aircraft, .map-fly')).toHaveCount(0);
 await button(page,'Start Game').click();
 await expect(button(page,'New Game')).toBeFocused();
}

test('a first visit offers New Game, keeps empty slots disabled and supports Back',async({page})=>{
 await openTitle(page);
 await expect(button(page,'Load Game')).toBeDisabled();
 await expect(button(page,'Delete Game')).toBeDisabled();
 await button(page,'Back').click();
 await expect(button(page,'Start Game')).toBeFocused();
 await expect(button(page,'New Game')).toBeHidden();
 await page.reload();
 await expect(button(page,'Start Game')).toBeEnabled({timeout:90000});
 expect(await page.evaluate(key=>localStorage.getItem(key),first)).toBeNull();
});

test('holding Enter activates only one title or confirmation button',async({page})=>{
 await page.goto('/?campaign');
 const start=button(page,'Start Game'),fresh=button(page,'New Game');
 await expect(start).toBeEnabled({timeout:90000});
 await page.keyboard.press('Tab');
 await expect(start).toBeFocused();
 const hold=async()=>{
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
 };
 await hold();
 await expect(fresh).toBeFocused();
 await expect(page.getByRole('dialog',{name:'New Game'})).toBeHidden();
 await hold();
 await expect(button(page,'No')).toBeFocused();
 await page.keyboard.press('Escape');
 await expect(fresh).toBeFocused();
 await page.keyboard.press('Escape');
 await expect(start).toBeFocused();
});

test('New Game enters the prologue without a second page load or a change to existing saves',async({page})=>{
 test.setTimeout(120000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await openTitle(page,{[first]:save});
 const time=await page.evaluate(()=>performance.timeOrigin);
 await button(page,'New Game').click();
 await button(page,'No').click();
 await expect(button(page,'New Game')).toBeFocused();
 await button(page,'New Game').click();
 await button(page,'Start new game').click();
 await expect(page.locator('#game-menu')).toBeHidden();
 await page.waitForFunction(()=>{
  const scene=(window as any).__game?.missionForProfiling()?.runtime.game.cutscene;
  return scene?.name==='PROLOG1'&&scene.running&&scene.time>0;
 },undefined,{timeout:90000});
 expect(await page.evaluate(()=>performance.timeOrigin)).toBe(time);
 expect(await page.evaluate(key=>localStorage.getItem(key),first)).toBe(save);
 expect(await page.evaluate(()=>(window as any).__game.state().money)).not.toBe(1234);
 expect(errors).toEqual([]);
});

test('Load Game restores only the selected slot and consumes the request once',async({page})=>{
 test.setTimeout(120000);
 const trained=JSON.stringify({...JSON.parse(save),money:5678,trainingStats:{maxHealth:1000,stamina:1000}});
 await openTitle(page,{[first]:save,[first+'.slot4']:trained});
 await button(page,'Load Game').click();
 await expect(button(page,'Slot 2 Empty')).toBeDisabled();
 await button(page,'Slot 4 Saved game').click();
 await button(page,'Load selected game').click();
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return g?.state().money===5678&&g.state().player.grounded&&!g.state().paused&&g.state().fadeAlpha===0&&g.missionForProfiling()?.playerControl;
 },undefined,{timeout:90000});
 expect(await page.evaluate(()=>{
  const g=(window as any).__game;
  return {health:g.sim.player.health,maxHealth:g.missionForProfiling().runtime.game.playerInfo.maxHealth,
   energy:g.sim.player.stamina,capacity:g.sim.playerSprintCapacity()};
 })).toEqual({health:176,maxHealth:176,energy:3150,capacity:3150});
 expect(page.url()).not.toContain('load-slot');
 expect(await page.evaluate(key=>localStorage.getItem(key),first)).toBe(save);
 await page.reload();
 await expect(button(page,'Start Game')).toBeVisible({timeout:90000});
});

test('a stale menu cannot delete a changed save, and deleting the last slot disables Load',async({page})=>{
 await openTitle(page,{[first]:save});
 await button(page,'Delete Game').click();
 await button(page,'Slot 1 Saved game').click();
 const changed=save.replace('1234','7777');
 await page.evaluate(([key,value])=>localStorage.setItem(key,value),[first,changed]);
 await button(page,'Delete selected game').click();
 await expect(page.locator('[data-campaign-slot-error]')).toBeVisible();
 expect(await page.evaluate(key=>localStorage.getItem(key),first)).toBe(changed);
 await button(page,'No').click();
 await button(page,'Slot 1 Saved game').click();
 await button(page,'Delete selected game').click();
 await expect(button(page,'Load Game')).toBeDisabled();
 await expect(button(page,'New Game')).toBeFocused();
});

test.describe('compact phone campaign',()=>{
 test.use({hasTouch:true,isMobile:true,viewport:{width:667,height:375}});
 test('every slot and Back fit the short screen on the Load and Delete pages',async({page},info)=>{
  test.setTimeout(90000);
  await openTitle(page,{[first]:save,[first+'.slot8']:save.replace('1234','999')});
  for(const [width,height] of [[667,375],[568,320],[844,390],[390,844]]){
   await page.setViewportSize({width,height});
   for(const name of ['Load Game','Delete Game']){
    await button(page,name).tap();
    const dialog=page.getByRole('dialog',{name,exact:true});
    await expect(dialog).toBeVisible();
    const boxes=await dialog.evaluate(el=>{
     const {top,bottom}=el.getBoundingClientRect();
     return {overflow:el.scrollHeight-el.clientHeight,buttons:Array.from(el.querySelectorAll('button'))
      .filter(b=>b.getClientRects().length).map(b=>{
       const box=b.getBoundingClientRect();
       return [b.textContent,box.top>=top&&box.bottom<=bottom,box.width>=44&&box.height>=44];
      })};
    });
    console.log('Campaign slots',width,name,JSON.stringify(boxes));
    if(name==='Load Game')await page.screenshot({path:info.outputPath('slots-'+width+'.jpg')});
    expect.soft(boxes.overflow).toBeLessThanOrEqual(1);
    expect.soft(boxes.buttons).toHaveLength(9);
    expect.soft(boxes.buttons.every(b=>b[1]&&b[2])).toBe(true);
    await dialog.getByRole('button',{name:'Back'}).tap();
   }
  }
 });
});

test.describe('phone campaign',()=>{
 test.use({hasTouch:true,isMobile:true,viewport:{width:667,height:375}});
 test('the campaign keeps developer controls out of the HUD and map after loading',async({page,context,browserName})=>{
  test.setTimeout(120000);
  await openTitle(page,{[first]:save});
  await button(page,'Load Game').tap();
  await button(page,'Slot 1 Saved game').tap();
  await button(page,'Load selected game').tap();
  await page.waitForFunction(()=>{
   const s=(window as any).__game?.state();
   return s?.money===1234&&s.player.grounded&&!s.paused;
  },undefined,{timeout:60000});
  const slot=page.locator('.weapon-slot');
  await expect(slot).toBeVisible();
  const bounds=(await slot.boundingBox())!;
  const client=browserName==='chromium'?await context.newCDPSession(page):undefined;
  const x=bounds.x+bounds.width/2,y=bounds.y+bounds.height/2;
  // WebKit has no CDP long press. Exercise the same pointer handlers
  // there and keep the native touch sequence on Chromium.
  const touch={pointerType:'touch',pointerId:1,clientX:x,clientY:y,bubbles:true};
  if(client)await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,x,y}]});
  else await slot.dispatchEvent('pointerdown',touch);
  await page.waitForTimeout(700);
  if(client)await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  else await slot.dispatchEvent('pointerup',touch);
  await expect(page.locator('.arsenal')).toBeHidden();
  await page.locator('.minimap-button').tap();
  await expect(page.locator('.world-map-panel canvas')).toBeVisible();
  await expect(page.locator('.map-fly,.map-aircraft')).toHaveCount(0);
  for(const [width,height] of [[667,375],[568,320],[390,844],[320,480],[844,390]]){
   await page.setViewportSize({width,height});
   // Wait for the orientation media query's change event before measuring the panel.
   await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
   await expect(page.locator('.world-map-panel')).toBeVisible();
   await expect(page.locator('.touch-rotate')).toBeHidden();
   const fit=await page.locator('.world-map-panel').evaluate(panel=>{
    const bounds=panel.getBoundingClientRect();
    const canvas=panel.querySelector('canvas')!.getBoundingClientRect();
    const controls=[...panel.querySelectorAll('button,select')].map(el=>{
     const r=el.getBoundingClientRect();
     const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
     return {height:r.height,reachable:el.contains(hit)&&r.left>=bounds.left&&r.top>=bounds.top&&
      r.right<=bounds.right&&r.bottom<=bounds.bottom};
    });
    return {controls,side:Math.min(canvas.width,canvas.height),overflow:panel.scrollHeight-panel.clientHeight};
   });
   console.log('Campaign map',width,JSON.stringify(fit));
   expect.soft(fit.side).toBeGreaterThanOrEqual(Math.min(260,Math.min(width,height)-70));
   expect.soft(fit.overflow).toBeLessThanOrEqual(1);
   expect.soft(fit.controls).toHaveLength(3);
   for(const control of fit.controls){
    expect.soft(control.height).toBeGreaterThanOrEqual(44);
    expect.soft(control.reachable).toBe(true);
   }
  }
  const close=page.locator('.map-close');
  const rotate=page.locator('.touch-rotate');
  await page.setViewportSize({width:390,height:844});
  await close.tap();
  await expect(rotate).toBeVisible();
  await page.setViewportSize({width:844,height:390});
  await expect(rotate).toBeHidden();
  // A map opened from pause returns there, even when the phone has turned.
  await page.locator('#menu-map').tap();
  await page.setViewportSize({width:390,height:844});
  await close.tap();
  await expect(page.locator('.world-map-panel')).toBeHidden();
  await expect(rotate).toBeHidden();
  await expect(page.locator('#menu-map')).toBeFocused();
 });
});
