import {chromium,expect} from '@playwright/test';
import {preview} from 'vite';
import {access,mkdir} from 'node:fs/promises';
const remote=process.argv[2];
const server=remote?undefined:await preview({base:'/web-gta/',preview:{host:'127.0.0.1',port:5190,strictPort:true}});
const url=remote??'http://127.0.0.1:5190/web-gta/';
const executablePath=process.env.PW_CHROMIUM_EXECUTABLE;
const browser=await chromium.launch(executablePath?{executablePath}:{channel:'chrome'});
async function verifyOfflineShell(){
 const context=await browser.newContext();
 let releasePack=()=>{};
 const packGate=new Promise(resolve=>{releasePack=resolve;});
 try{
  await context.addInitScript(()=>{
   Object.defineProperty(navigator,'webdriver',{get:()=>false});
   const serviceWorker=navigator.serviceWorker,register=serviceWorker.register.bind(serviceWorker);
   window.__shellRegistrations=0;
   serviceWorker.register=(...args)=>{window.__shellRegistrations++;return register(...args);};
  });
  const shellPage=await context.newPage();
  await shellPage.route('**/world-start.scene.bin',async route=>{await packGate;await route.continue();},{times:1});
  await shellPage.goto(url);
  expect(await shellPage.evaluate(()=>window.__shellRegistrations)).toBe(0);
  releasePack();
  await shellPage.waitForFunction(()=>!!navigator.serviceWorker.controller,undefined,{timeout:30000});
  expect(await shellPage.evaluate(()=>window.__shellRegistrations)).toBe(1);
  const shellFiles=await shellPage.evaluate(async()=>{
   const name=(await caches.keys()).find(key=>key.startsWith('web-gta-shell-'));
   if(!name)throw new Error('Offline shell did not populate Cache Storage');
   return (await (await caches.open(name)).keys()).map(({url})=>new URL(url).pathname);
  });
  const workers=shellFiles.map(path=>path.match(/\/([^/]+)\.worker-[\w-]+\.js$/)?.[1]).filter(Boolean);
  expect(workers).toEqual(expect.arrayContaining(['staticWorld','sunTexture','worldBytes']));
  expect(workers).not.toContain('import');expect(workers).not.toContain('model');
  // A long-running session without a controlling service worker must
  // still reach the barber after the previous build rotates off Pages.
  expect(shellFiles.some(path=>/\/playerHair-[\w-]+\.js$/.test(path)),'Hair styling ships with the client').toBe(false);
  const terrainWorker=shellFiles.find(path=>/\/staticWorld\.worker-[\w-]+\.js$/.test(path));
  const terrainWorkerHasPhysics=await shellPage.evaluate(async path=>{
   const cached=await caches.match(new URL(path,location.origin).href);
   if(!cached)throw new Error('The terrain worker is missing from the offline shell');
   return /AGFzbQEAAA|rapier_wasm3d/.test(await cached.text());
  },terrainWorker);
  expect(terrainWorkerHasPhysics,'The terrain worker only decodes content').toBe(false);
  for(const chunk of ['WorldPedestrians','ScmMission']){
   expect(shellFiles.some(path=>path.split('/').at(-1)?.startsWith(`${chunk}-`)),`Offline shell contains ${chunk}`).toBe(true);
  }
  // The initial page may have requested its start package before the worker claimed it.
  await shellPage.reload();
  const play=shellPage.getByRole('button',{name:'Start Game',exact:true});
  await expect(play).toBeEnabled({timeout:120000});
  await context.setOffline(true);
  expect((await shellPage.reload())?.fromServiceWorker()).toBe(true);
  await expect(play).toBeEnabled({timeout:30000});
 }finally{releasePack();await context.close();}
}
let page;
async function verifyFreshCampaign(){
 const fresh=await browser.newPage({viewport:{width:844,height:390},isMobile:true,hasTouch:true});
 const errors=[];fresh.on('pageerror',error=>errors.push(error.message));
 try{
  const launchUrl=new URL(url);
  launchUrl.search=new URLSearchParams({touch:'1',perf:'1',sceneTest:'unused',characterTest:'unused'}).toString();
  await fresh.goto(launchUrl.href);
  await expect(fresh.locator('#new-game')).toBeHidden();
  await expect(fresh.locator('.menu-workshop,#lighting,input[type=file],.arsenal')).toHaveCount(0);
  const start=fresh.getByRole('button',{name:'Start Game',exact:true});
  await expect(start).toBeEnabled({timeout:120000});
  await start.tap();
  await expect(fresh.getByRole('button',{name:'Load Game',exact:true})).toBeDisabled();
  await expect(fresh.getByRole('button',{name:'Delete Game',exact:true})).toBeDisabled();
  const buttons=await fresh.getByRole('dialog',{name:'San Andreas'}).getByRole('button').all();
  for(const button of buttons)expect((await button.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await fresh.getByRole('button',{name:'New Game',exact:true}).tap();
  await fresh.getByRole('button',{name:'Start new game',exact:true}).tap();
  await expect(fresh.locator('.menu-backdrop')).toBeHidden();
  await expect(fresh.locator('.widescreen-border.top')).toBeVisible({timeout:90000});
  await expect(fresh.locator('.touch-controls')).toHaveAttribute('data-mode','cutscene');
  const saved=JSON.stringify({version:1,money:1234,savedLocation:{x:2493,y:-1683,z:13.3,heading:0,timeMinutes:480}});
  await fresh.evaluate(saved=>localStorage.setItem('web-gta.progress.v1',saved),saved);
  await fresh.reload();
  await start.tap({timeout:120000});
  await fresh.getByRole('button',{name:'Load Game',exact:true}).tap();
  const load=fresh.getByRole('dialog',{name:'Load Game',exact:true});
  const slots=load.getByRole('button',{name:/^Slot \d/});
  await expect(slots).toHaveCount(8);
  for(const button of await slots.all())expect((await button.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await load.getByRole('button',{name:'Back',exact:true}).tap();
  await fresh.getByRole('button',{name:'New Game',exact:true}).tap();
  await fresh.getByRole('button',{name:'Start new game',exact:true}).tap();
  await expect(fresh.locator('.menu-backdrop')).toBeHidden();
  await expect(fresh.locator('.widescreen-border.top')).toBeVisible({timeout:90000});
  await fresh.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
  expect(await fresh.evaluate(()=>localStorage.getItem('web-gta.progress.v1'))).toBe(saved);
  expect(errors).toEqual([]);
 }finally{await fresh.close();}
}
async function verifySafehouseSlots(){
 const touch=await browser.newPage({viewport:{width:844,height:390},isMobile:true,hasTouch:true});
 try{
  await touch.addInitScript(()=>{
   if(sessionStorage.getItem('verified-safehouse-seed'))return;
   sessionStorage.setItem('verified-safehouse-seed','1');
   // The same branch counters can result from two different mission orders.
   for(const [slot,lastPassed] of [[2,'SWEET_4'],[3,'SMOKE_2']]){
    localStorage.setItem('web-gta.progress.v1.slot'+slot,JSON.stringify({version:1,savedLocation:{
     x:2495.53,y:-1711.88,z:1013.26,heading:0,timeMinutes:600,area:3,
     intro:{stage:7,smoke:2,tutorial:3,passes:9,progress:9,respect:35,attempts:11,lastPassed},
    }}));
   }
   localStorage.setItem('web-gta.progress.v1',JSON.stringify({version:1,money:456,savedLocation:{
    x:2495.53,y:-1711.88,z:1013.26,heading:0,timeMinutes:600,area:3,intro:{tutorial:3,passes:1,progress:1,respect:3},
   }}));
  });
  const launchUrl=new URL(url);launchUrl.searchParams.set('touch','1');
  await touch.goto(launchUrl.href);
  await touch.getByRole('button',{name:'Start Game',exact:true}).tap({timeout:120000});
  await touch.getByRole('button',{name:'Load Game',exact:true}).tap();
  const existing=touch.getByRole('button',{name:'Slot 1 Saved game',exact:true});
  await expect(existing).toContainText('Big Smoke');
  await expect(touch.getByRole('button',{name:'Slot 2 Saved game',exact:true})).toContainText('Drive-By');
  await expect(touch.getByRole('button',{name:'Slot 3 Saved game',exact:true})).toContainText('Running Dog');
  await existing.tap();
  await touch.getByRole('button',{name:'Load selected game',exact:true}).tap();
  const save=touch.getByRole('dialog',{name:'Save game',exact:true});
  await expect(save).toBeVisible({timeout:90000});
  const before=await touch.evaluate(()=>localStorage.getItem('web-gta.progress.v1'));
  await save.getByRole('button',{name:'Slot 8 Empty',exact:true}).tap();
  await save.getByRole('button',{name:'Back',exact:true}).tap();
  await save.getByRole('button',{name:'Slot 8 Empty',exact:true}).tap();
  await save.getByRole('button',{name:'Save checkpoint',exact:true}).tap();
  await expect(save).toBeHidden();
  expect(await touch.evaluate(()=>({
   source:localStorage.getItem('web-gta.progress.v1'),destination:JSON.parse(localStorage.getItem('web-gta.progress.v1.slot8')),
  }))).toMatchObject({source:before,destination:{money:456,savedLocation:{area:3,intro:{tutorial:3,passes:1}}}});
 }finally{await touch.close();}
}
try{
 page=await browser.newPage({viewport:{width:1440,height:900}});const errors=[],failures=[];
 // Resume a valid checkpoint with an owned pistol to exercise input and inventory through the player UI.
 await page.addInitScript(()=>{
  if(!sessionStorage.getItem('verified-save-seed')){
   sessionStorage.setItem('verified-save-seed','1');
   const location={x:2493,y:-1683,z:13.3,heading:Math.PI,timeMinutes:480};
   localStorage.setItem('web-gta.progress.v1',JSON.stringify({version:1,money:123,savedLocation:location}));
   localStorage.setItem('web-gta.progress.v1.slot2',JSON.stringify({version:1,money:0,owned:[22],selected:22,ammo:[[22,8,24]],savedLocation:location}));
  }
  window.__productionOpeningReady=false;
  document.addEventListener('DOMContentLoaded',()=>{
   const hud=document.querySelector('.game-ui'),observer=new MutationObserver(records=>{
    if(records.some(r=>(r.oldValue??'').split(' ').includes('screen-faded'))&&!hud.classList.contains('screen-faded')){window.__productionOpeningReady=true;observer.disconnect();}
   });
   if(hud)observer.observe(hud,{attributes:true,attributeFilter:['class'],attributeOldValue:true});
  },{once:true});
 });
 page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400)failures.push(`${r.status()} ${r.url()}`);});
 await page.goto(url,{waitUntil:'domcontentloaded'});
 const start=page.getByRole('button',{name:'Start Game',exact:true});await expect(start).toBeEnabled({timeout:120000});
 await start.click();
 await page.keyboard.press('Escape');
 await expect(start).toBeFocused();
 await start.click();
 const play=page.getByRole('button',{name:'Load Game',exact:true});await expect(play).toBeEnabled();
 const deleteGame=page.getByRole('button',{name:'Delete Game',exact:true}),deleteDialog=page.getByRole('dialog',{name:'Delete Game',exact:true});
 await deleteGame.click();
 await deleteDialog.getByRole('button',{name:'Slot 1 Saved game',exact:true}).click();
 await deleteDialog.getByRole('button',{name:'No',exact:true}).click();
 await expect(deleteDialog.getByRole('button',{name:'Slot 1 Saved game',exact:true})).toBeFocused();
 await deleteDialog.getByRole('button',{name:'Slot 1 Saved game',exact:true}).click();
 await deleteDialog.getByRole('button',{name:'Delete selected game',exact:true}).click();
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('web-gta.progress.v1')).reset)).toBe(true);
 await expect(play).toBeEnabled();
 await expect(page.locator('#save, #continue, #import, #export, .radar-wrap')).toHaveCount(0);
 await expect(page.getByRole('button',{name:'New Game',exact:true})).toBeVisible();
 await expect(page.locator('.scene-choices,.menu-workshop,#character-workshop,#lighting,.arsenal,.map-fly,.map-aircraft')).toHaveCount(0);
 if(!remote){
  for(const workshop of ['assets.html','models.html']) await expect(access(new URL(`../dist/${workshop}`,import.meta.url))).rejects.toMatchObject({code:'ENOENT'});
 }
 await play.click();
 const loadDialog=page.getByRole('dialog',{name:'Load Game',exact:true});
 await expect(loadDialog.getByRole('button',{name:'Slot 1 Empty',exact:true})).toBeDisabled();
 await loadDialog.getByRole('button',{name:'Slot 2 Saved game',exact:true}).click();
 const confirmedSlot=await page.evaluate(()=>localStorage.getItem('web-gta.progress.v1.slot2'));
 await loadDialog.getByRole('button',{name:'Load selected game',exact:true}).click();
 await expect(page.locator('.menu-backdrop')).not.toBeVisible({timeout:120000});
 await page.waitForFunction(()=>window.__productionOpeningReady,undefined,{timeout:120000});
 await expect(page.locator('.screen-fade')).toHaveCSS('opacity','0',{timeout:30000});
 await page.keyboard.press('KeyM');await expect(page.locator('.world-map-panel')).toBeVisible();await expect(page.locator('.map-status')).toContainText('North is up');await page.locator('.world-map-panel canvas').click({position:{x:100,y:100}});await expect(page.locator('.map-status')).toContainText('Waypoint');await page.keyboard.press('KeyM');
 const before=await page.screenshot();await page.keyboard.down('KeyW');await page.waitForTimeout(800);await page.keyboard.up('KeyW');
 const after=await page.screenshot();expect(before.equals(after)).toBe(false);
 // Stay inside the native ten-unit search around the Greenwood at (2491, -1680); its task walks to the door.
 await page.keyboard.press('KeyF');
 // Entry is the native door-and-seat task, which shows no instruction prompt: CHud names the car once CJ is in it.
 await expect(page.locator('.game-ui')).toHaveClass(/\bin-vehicle\b/,{timeout:30000});
 await expect(page.locator('.vehicle-name')).toContainText('Greenwood');await page.keyboard.down('KeyW');await page.waitForTimeout(2000);await page.keyboard.up('KeyW');
 await mkdir('artifacts',{recursive:true});await page.screenshot({path:`artifacts/pages-${remote?'live':'production'}.png`});
 await page.keyboard.press('Escape');const resume=page.getByRole('button',{name:'Resume game',exact:true});await expect(resume).toBeVisible();
 await resume.click();await expect(page.locator('.menu-backdrop')).not.toBeVisible();
 await page.keyboard.down('Space');await page.waitForTimeout(2500);await page.keyboard.up('Space');await page.keyboard.press('KeyF');
 await expect(page.locator('.game-ui')).not.toHaveClass(/\bin-vehicle\b/,{timeout:30000});
 // The owned weapon exercises the crosshair independently of the developer arsenal.
 await page.keyboard.press('Backquote');
 await expect(page.locator('.arsenal')).toHaveCount(0);
 await page.mouse.move(750,420);await page.mouse.down({button:'right'});
 await expect(page.locator('.weapon-crosshair')).toBeVisible({timeout:10000});
 await page.mouse.up({button:'right'});
 await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
 expect(await page.evaluate(()=>localStorage.getItem('web-gta.progress.v1.slot2'))).toBe(confirmedSlot);
 expect(errors).toEqual([]);expect(failures).toEqual([]);expect(await page.evaluate(()=>typeof window.__game)).toBe('undefined');
 await page.close();page=undefined;
 await verifyFreshCampaign();
 await verifySafehouseSlots();
 if(!remote)await verifyOfflineShell();
 console.log(JSON.stringify({url,loaded:true,saveResume:true,walkingFramesChanged:true,nativeCarEntered:true,nativeMapWaypoint:true,pauseResume:true,cleanCampaignStart:true,eightSaveSlots:true,weaponAim:true,offlineShell:remote?undefined:true,errors,failedRequests:failures}));
}catch(error){
 if(page){await mkdir('artifacts',{recursive:true});await page.screenshot({path:`artifacts/pages-${remote?'live':'production'}-failure.png`}).catch(()=>{});}
 throw error;
}finally{await browser.close();await server?.close();}
