// Run against a production preview. Exercise the first service-worker install,
// refresh and new game in a single empty mobile browser profile.
import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
const url=new URL(process.argv[2]??'http://127.0.0.1:5394/web-gta/');
const local=process.argv.includes('--local');
const compare=process.argv.indexOf('--compare');
if(compare!==-1){
 assert.ok(!local&&process.argv[compare+1],'Use first-load.mjs PREVIEW_URL --compare DEV_URL');
 const dev=new URL(process.argv[compare+1]);
 const published=await firstLoad(url,false);
 assert.deepEqual(await firstLoad(dev,true),published);
 console.log('Matched',Object.keys(published).length,'menu and load records');
}else await firstLoad(url,local);

async function firstLoad(url,local){
 const browser=await chromium.launch(process.env.PW_CHROMIUM_EXECUTABLE
  ? {executablePath:process.env.PW_CHROMIUM_EXECUTABLE} : {channel:'chrome'});
 try{return await checkSession(browser,url,local);}
 finally{await browser.close();}
}

async function checkSession(browser,url,local){
 const records={};
 function recordMenu(key,value){
  records[key]=value;
  console.log(key,JSON.stringify(value));
 }
 const context=await browser.newContext({viewport:{width:667,height:375},hasTouch:true,isMobile:true});
 // The normal browser suite deliberately disables shell registration.
 await context.addInitScript(()=>{
  Object.defineProperty(navigator,'webdriver',{value:false});
  window.longTasks=[];
  new PerformanceObserver(list=>window.longTasks.push(...list.getEntries().map(e=>Math.round(e.duration)))).observe({type:'longtask'});
 });
 const page=await context.newPage();
 const scene=new URL('play/world-start.scene.bin',url).href;
 const requests=[],errors=[];
 context.on('response',res=>{
  if(res.url()===scene)requests.push({worker:!!res.request().serviceWorker(),intercepted:res.fromServiceWorker(),status:res.status(),bytes:Number(res.headers()['content-length']??0)});
 });
 page.on('pageerror',e=>errors.push(e.message));
 const dir='artifacts/gameplay-audit/first-load'+(local?'-local':'');
 mkdirSync(dir,{recursive:true});
 for(const visit of ['first','repeat']){
  await page.goto(url.href,{waitUntil:'commit'});
  await page.waitForSelector('#play:enabled',{timeout:90000});
  const ready=await page.evaluate(()=>Math.round(performance.now()));
  assert.equal(await page.locator('#play').textContent(),'Start Game');
  if(!local)await page.waitForFunction(()=>!!navigator.serviceWorker.controller,null,{timeout:30000});
  const info=await page.evaluate(async scene=>{
   const kept=await caches.match(scene,{cacheName:'web-gta-play-v1'});
   return {stored:!!kept,tag:kept?.headers.get('etag'),tasks:window.longTasks};
  },scene);
  if(!local)assert.ok(info.stored,'The first download must be reusable before the first refresh');
  if(visit==='repeat'&&info.tag)assert.ok(requests.some(r=>r.worker&&r.status===304),JSON.stringify(requests));
  console.log(visit,JSON.stringify({ready,...info,requests:requests.splice(0)}));
  if(visit==='first')await page.screenshot({path:dir+'/start.png'});
 }
 const origin=await page.evaluate(()=>performance.timeOrigin);
 const buttonsIn=selector=>page.locator(selector+' button:visible').evaluateAll(buttons=>buttons.map(button=>{
  const {x,y,width,height}=button.getBoundingClientRect();
  return [button.getAttribute('aria-label')??button.textContent,button.disabled,x,y,width,height];
 }));
 recordMenu('menu-start',await buttonsIn('#game-menu'));
 await page.locator('#play').tap();
 assert.ok(await page.locator('#campaign-load').isDisabled());
 const menu=await buttonsIn('#game-menu');
 assert.deepEqual(menu.filter(([name])=>name==='New Game'||name==='Load Game').map(row=>row.slice(0,2)),
  [['New Game',false],['Load Game',true]]);
 recordMenu('menu',menu);
 await page.screenshot({path:dir+'/campaign.png'});
 await page.locator('#campaign-new').tap();
 await page.getByRole('button',{name:'Start new game',exact:true}).tap();
 await page.waitForSelector('#game-menu',{state:'hidden',timeout:60000});
 assert.equal(await page.evaluate(()=>performance.timeOrigin),origin,'New Game reloaded the page');
 assert.deepEqual(requests,[],'New Game requested the terrain a second time');
 const stats=await page.evaluate(async()=>{
  const profile=()=>window.__game?.state().frameProfile;
  const initial=profile();
  const start=performance.now(),frames=[];
  window.longTasks=[];
  let last=start;
  while(last-start<10000){
   const t=await new Promise(requestAnimationFrame);
   if(t>last)frames.push(t-last);
   last=t;
  }
  frames.sort((a,b)=>a-b);
  const final=profile();
  const drawn=final?.frames-initial?.frames;
  const engine=initial&&final&&{drawn,averageRenderMs:(final.render-initial.render)/drawn,averageStepsMs:(final.steps-initial.steps)/drawn};
  return {engine,callbacks:frames.length,p95:Math.round(frames[Math.floor(frames.length*.95)]),max:Math.round(frames.at(-1)),tasks:window.longTasks};
 });
 console.log('opening',JSON.stringify({stats,errors}));
 await page.screenshot({path:dir+'/opening.png'});
 // Use the displayed controls alone so the same check can run against
 // the production bundle. One tap from the alley must start the walk.
 const button=name=>page.getByRole('button',{name,exact:true});
 await button('Skip').tap({timeout:60000});
 const enter=button('Enter');
 // Playwright treats a control under a fully transparent parent as visible.
 // Wait for the camera fade to reveal the action a player would see.
 await page.waitForFunction(()=>{
  const button=document.querySelector('.touch-controls button[aria-label="Enter"]');
  if(!button?.offsetWidth)return false;
  let opacity=1;
  for(let el=button;el;el=el.parentElement)opacity*=Number(getComputedStyle(el).opacity);
  return opacity>=.8;
 },undefined,{timeout:60000});
 const art=await enter.locator('.widget-art').getAttribute('data-art');
 assert.equal(art,'hud_bicycle');
 await page.screenshot({path:dir+'/first-enter.png'});
 await enter.tap();
 const steering=page.getByRole('dialog',{name:'Choose steering'});
 await steering.waitFor({state:'visible',timeout:15000});
 await button('Gas').waitFor({state:'visible',timeout:5000});
 const options=await buttonsIn('.touch-controls [role="dialog"]');
 assert.deepEqual(options.map(row=>row[0]),['Stick','Arrows','Tilt']);
 recordMenu('menu-bike',{art,options});
 await page.screenshot({path:dir+'/first-steering.png'});
 await button('Arrows').tap();
 await steering.waitFor({state:'hidden',timeout:5000});
 for(const name of ['Steer left','Steer right','Gas'])await button(name).waitFor({state:'visible',timeout:5000});
 // Check slot selection on the built site too. This context is isolated
 // from the user's saves, and the first slot is intentionally empty.
 const slot='web-gta.progress.v1.slot4';
 const record=JSON.stringify({version:1,revision:4,money:5678,savedLocation:{x:2510,y:-1680,z:13.2,heading:1,timeMinutes:600}});
 await page.evaluate(({slot,record})=>localStorage.setItem(slot,record),{slot,record});
 await page.goto(url.href,{waitUntil:'commit'});
 await page.locator('#play:enabled').tap({timeout:90000});
 await page.locator('#campaign-load').tap();
 const slots=await buttonsIn('dialog[open]');
 assert.equal(slots.length,9);
 assert.deepEqual(slots.filter(row=>!row[1]).map(row=>row[0]),['Slot 4 Saved game','Back']);
 recordMenu('menu-load',slots);
 await page.getByRole('button',{name:'Slot 4 Saved game'}).tap();
 await Promise.all([
  page.waitForEvent('domcontentloaded'),
  page.getByRole('button',{name:'Load selected game'}).tap(),
 ]);
 await page.waitForSelector('#game-menu',{state:'hidden',timeout:90000});
 assert.ok(!new URL(page.url()).searchParams.has('load-slot'));
 assert.equal(await page.evaluate(slot=>localStorage.getItem(slot),slot),record);
 if(local)await page.waitForFunction(()=>window.__game?.state().money===5678);
 // The built game has no development state API. Check the amount painted by
 // the HUD after restoring the selected save and the actual phone controls.
 await page.waitForFunction(()=>document.querySelector('.status .cash')?.textContent?.endsWith('5678'));
 await page.locator('.minimap-button').tap({timeout:15000});
 await page.locator('.world-map-panel canvas').waitFor({state:'visible',timeout:10000});
 assert.equal(await page.locator('.map-aircraft,.map-fly').count(),0);
 const mapButtons=await buttonsIn('.world-map-panel');
 assert.equal(mapButtons.length,2);
 recordMenu('menu-map',mapButtons);
 await page.screenshot({path:dir+'/map.png'});
 const alpha=await page.locator('.map-close').evaluate(button=>{
  let opacity=1;
  for(let el=button;el;el=el.parentElement)opacity*=Number(getComputedStyle(el).opacity);
  return opacity;
 });
 assert.equal(alpha,1,'The map must remain visible while the game fade is paused');
 for(const [width,height] of [[320,480],[390,844],[568,320]]){
  await page.setViewportSize({width,height});
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const buttons=await buttonsIn('.world-map-panel');
  assert.equal(buttons.length,2,'Map closed on rotation to '+width);
  assert.ok(buttons.every(([,disabled,x,y,w,h])=>!disabled&&x>=0&&y>=0&&x+w<=width&&y+h<=height&&h>=44));
  recordMenu('menu-map-'+width,buttons);
  await page.screenshot({path:dir+'/map-'+width+'.png'});
 }
 await page.locator('.map-close').tap();
 await page.locator('.world-map-panel').waitFor({state:'hidden'});
 if(!local){
  // Leave the running world before cutting the network. A new navigation
  // must rebuild the menu and saved-slot list from the installed files.
  await page.goto('about:blank');
  await page.setViewportSize({width:667,height:375});
  await context.setOffline(true);
  const response=await page.goto(url.href,{waitUntil:'commit'});
  assert.ok(response?.fromServiceWorker()&&response.ok());
  await page.locator('#play:enabled').tap({timeout:30000});
  assert.ok(await page.locator('#campaign-new').isEnabled());
  await page.locator('#campaign-load').tap();
  assert.deepEqual(await buttonsIn('dialog[open]'),slots);
  assert.equal(await page.evaluate(slot=>localStorage.getItem(slot),slot),record);
  console.log('Offline menu matched saved slots');
 }
 recordMenu('loaded',{slot:4,errors});
 assert.deepEqual(errors,[]);
 return records;
}
