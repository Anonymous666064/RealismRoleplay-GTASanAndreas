import {test,expect,type Page} from '@playwright/test';
import {endStoryMission} from './freeRoam';
/** CHud's other big-message styles: the script's queue hands the front of each style over every frame. The mission title
 * (STYLE_BOTTOM_RIGHT) runs its own clock past its queue time, then fades and goes; the odd-job title
 * (STYLE_MIDDLE_SMALLER_HIGHER) shows while queued, and gives way to a mission title. */
test('the mission title and the odd-job styles draw from the script’s big-message queues',async({page})=>{
 test.setTimeout(240000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling()?.snapshot()?.started??false),{timeout:60000}).toBe(true);
 await endStoryMission(page);
 // USJ in the odd-job title's style, while it is queued.
 await page.evaluate(()=>{const g=(window as any).__game,r=g.missionForProfiling().runtime;r.game.messages.addBigMessage2('USJ',60000,4,true,g.gameTimeMs());});
 const oddJob=page.locator('.oddjob-title');
 await expect(oddJob).toBeVisible({timeout:10000});await expect(oddJob).toHaveText(/stunt/i);
 // A mission title, queued for a moment only, holds its own time and takes the odd-job title's place.
 await page.evaluate(()=>{const g=(window as any).__game,r=g.missionForProfiling().runtime;r.game.messages.addBigMessage2('SKIP',100,1,true,g.gameTimeMs());});
 const title=page.locator('.mission-title');
 await expect(title).toBeVisible({timeout:10000});await expect(oddJob).toBeHidden();
 expect((await title.textContent())?.length).toBeGreaterThan(0);
 const box=await title.boundingBox(),view=page.viewportSize()!;
 expect(box!.x+box!.width).toBeGreaterThan(view.width*.8);expect(box!.y).toBeGreaterThan(view.height*.5);
 await expect(title).toBeHidden({timeout:60000});
 await expect(oddJob).toBeVisible();
 expect(errors).toEqual([]);
});

async function resultHud(page:Page){
 // Keep the menu DOM, stylesheet and fonts. The two HUD clocks stay fixed across view changes.
 await page.route('**/src/main.ts*',route=>route.fulfill({contentType:'application/javascript',body:''}));
 await page.goto('/');
 await page.evaluate(async()=>{
  const style='/src/style.css',module='/src/ui/Hud.ts';
  await import(/* @vite-ignore */ style);
  const {Hud}=await import(/* @vite-ignore */ module);
  const hud=(window as any).__resultHUD=new Hud(document.querySelector('#app'),document.createElement('canvas'),document.querySelector('#game-menu'));
  hud.setMenu(false);
  await document.fonts.load('700 40px Unifraktur');
 });
}

test('the companion direction yields to script and loading prompts without counting as a brief',async({page})=>{
 await page.setViewportSize({width:667,height:375});
 await resultHud(page);
 const states=await page.evaluate(()=>{
  const hud=(window as any).__resultHUD;
  const prompt=document.querySelector('.prompt')!;
  const lines:string[]=[];
  const read=()=>lines.push(prompt.textContent!);
  hud.setGraphicsNotice('Graphics adjusted');
  hud.setCompanionNotice('Meet Ryder at the blue marker (1075 m).');
  const active=hud.messageShowing;
  read();
  hud.message('Mission instruction');
  read();
  hud.setLoadingNotice('Loading');
  read();
  hud.setLoadingNotice('');
  read();
  hud.message('');
  read();
  hud.setCompanionNotice();
  read();
  return {active,lines};
 });
 const cue='Meet Ryder at the blue marker (1075 m).';
 expect(states).toEqual({active:false,lines:[cue,'Mission instruction','Loading','Mission instruction',cue,'Graphics adjusted']});
});

test('a simultaneous mission result stays clear when a visible death or arrest message rotates',async({page})=>{
 await resultHud(page);
 for(const label of ['wasted','busted']){
  await page.setViewportSize({width:844,height:390});
  await page.evaluate(label=>{
   const h=(window as any).__resultHUD;
   h.bigMessage('mission failed!','',5000);
   h.whiteMiddleMessage(label,4000);
  },label);
  for(const [width,height] of [[844,390],[390,844],[568,320],[1440,900]]){
   await page.setViewportSize({width,height});
   await expect.poll(()=>page.evaluate(()=>{
    const hud=(window as any).__resultHUD.element;
    const status=hud.querySelector('.white-middle-message').getBoundingClientRect();
    const result=hud.querySelector('.big-message b').getBoundingClientRect();
    return status.height>0&&result.height>0&&Math.abs(status.height-1.25*16*2.1*innerHeight/448)<1&&
     status.bottom+6<=result.top&&status.left>=0&&status.right<=innerWidth&&result.bottom<=innerHeight;
   })).toBe(true);
  }
 }
});

test('mission rewards keep their own lines on phones and desktop',async({page})=>{
 await resultHud(page);
 for(const key of ['M_PASSR','M_PASSS']){
  const lines=await page.evaluate(async key=>{
   const module='/src/assets/gxt.ts';
   const {loadNativeText,gxtHudText}=await import(/* @vite-ignore */ module);
   const text=await loadNativeText(new URL('/play/world/',location.href).href);
   const title=gxtHudText(text.get(key).replace('~1~','500'));
   (window as any).__resultHUD.bigMessage(title);
   return title.split('\n').length;
  },key);
  expect(lines).toBe(key==='M_PASSR'?2:3);
  for(const [width,height] of [[844,390],[320,568],[1440,900]]){
   await page.setViewportSize({width,height});
   const layout=await page.locator('.big-message b').evaluate(async el=>{
    await document.fonts.ready;
    const range=document.createRange();range.selectNodeContents(el);
    const rows=Array.from(range.getClientRects()).filter(r=>r.width>0);
    return {lines:new Set(rows.map(r=>Math.round(r.top))).size,
     fits:rows.every(r=>r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight)};
   });
   expect(layout).toEqual({lines,fits:true});
  }
 }
});

test('a mission title leaves space for dialogue on foot on a narrow phone',async({page})=>{
 await resultHud(page);
 await page.evaluate(()=>{
  document.documentElement.classList.add('touch');
  const h=(window as any).__resultHUD;
  const controls=document.createElement('div');
  controls.className='touch-controls';controls.dataset.mode='foot';h.element.appendChild(controls);
  document.documentElement.style.setProperty('--touch-pad-right','140px');
 });
 for(const [width,height] of [[568,320],[667,375],[844,390],[390,844]]){
  await page.setViewportSize({width,height});
  for(const line of ['Hey, show me how they drive on the East Coast, homie!','Go and see Ryder, he lives down the street.']){
   const layout=await page.evaluate(line=>{
    const h=(window as any).__resultHUD;
    h.bigMessages({missionTitle:{text:'Ryder',alpha:255}});h.message(line);
    const title=h.element.querySelector('.mission-title').getBoundingClientRect();
    const prompt=h.element.querySelector('.prompt').getBoundingClientRect();
    return {gap:prompt.top-title.bottom,bottom:innerHeight-prompt.bottom,width:prompt.width,titleWidth:title.width};
   },line);
   expect(layout.titleWidth).toBeGreaterThan(0);
   expect(layout.width).toBeGreaterThan(0);
   expect(layout.gap,String(width)).toBeGreaterThan(4);
   expect(layout.bottom).toBeGreaterThanOrEqual(4);
  }
 }
});

test('regroup distances stay together between the steering arrows and pedals',async({page})=>{
 await resultHud(page);
 await page.evaluate(()=>{
  document.documentElement.classList.add('touch');
  const h=(window as any).__resultHUD;
  const controls=document.createElement('div');
  controls.className='touch-controls';controls.dataset.mode='vehicle';controls.dataset.steering='arrows';
  h.element.appendChild(controls);
  document.documentElement.style.setProperty('--touch-pad-left','25vw');
  document.documentElement.style.setProperty('--touch-pad-right','30vw');
 });
 for(const [width,height] of [[568,320],[667,375],[844,390]]){
  await page.setViewportSize({width,height});
  const layouts=await page.evaluate(async()=>{
   const path='/src/ui/nativeRadar.ts',{regroupInstruction}=await import(path);
   const h=(window as any).__resultHUD;
   h.message('');
   const measure=(x:number,waitingRider:boolean,radar=true)=>{
    const key=waitingRider?'INTRO2J':'INTRO2G';
    const text=regroupInstruction(key,[{friendly:true,waitingRider,x,z:0}],{x:0,z:0},radar,Math.PI/2);
    if(waitingRider)h.setCompanionNotice(text);
    else h.message(text);
    const prompt=h.element.querySelector('.prompt'),node=prompt.firstChild;
    const range=document.createRange();
    if(waitingRider){
     range.setStart(node,node.textContent.indexOf(String(x)));range.setEnd(node,node.textContent.indexOf('m',range.startOffset)+1);
    }
    const units=range.getClientRects().length;
    range.selectNodeContents(prompt);
    const rects=Array.from(range.getClientRects());
    return {units,left:Math.min(...rects.map(r=>r.left)),right:Math.max(...rects.map(r=>r.right)),
     bottom:Math.max(...rects.map(r=>r.bottom)),lines:rects.length};
   };
   return [measure(445,true),measure(1075,true),measure(1075,true,false),measure(82,false),measure(-82,false)];
  });
  for(const layout of layouts.slice(0,3))expect(layout.units).toBe(1);
  for(const layout of layouts){
   expect(layout.lines).toBeGreaterThan(0);
   expect(layout.lines).toBeLessThanOrEqual(2);
   expect(layout.left).toBeGreaterThan(width*.25);
   expect(layout.right).toBeLessThan(width*.7);
   expect(layout.bottom).toBeLessThan(height);
  }
 }
});
