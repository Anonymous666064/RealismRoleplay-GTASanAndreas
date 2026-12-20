import {expect,test} from '@playwright/test';
import {launchIntro1AtJohnsonHouse,skipPrologueScene} from './introTutorial';

test.use({hasTouch:true,isMobile:true,viewport:{width:667,height:375}});
for(const retry of [false,true])test(retry?'Resume retries the interrupted BMX request without duplicating the convoy':
 'INTRO1 waits for the BMX model once before it creates all four bicycles',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/?campaign');
 for(const name of ['Start Game','New Game','Start new game'])
  await page.getByRole('button',{name,exact:true}).tap({timeout:60000});
 await skipPrologueScene(page,'PROLOG1');
 await page.waitForFunction(()=>{
  const g=(window as any).__game,m=g.missionForProfiling();
  return m.playerControl&&g.sim.money===350&&g.sim.player.grounded;
 });
 const {bike,at}=await page.evaluate(retry=>{
  const g=(window as any).__game,r=g.missionForProfiling().runtime;
  const bike=r.globals.getInt32(60*4,true);
  const catalog=g.fleet().catalog;
  const capture=g.vehicleProbe={reads:0,creates:0,requested:false,loads:0,releases:0,extraDownloads:0};
  const request=r.world.requestModel,retain=catalog.retainModel,spawn=r.world.createCar;
  r.world.requestModel=(model:number|string)=>{
   if(model===481)capture.requested=true;
   return request(model);
  };
  catalog.retainModel=async function(id:number,...args:unknown[]){
   if(id===481){
    capture.reads++;
    if(capture.reads===1){
     await new Promise<void>(resolve=>{g.finishBmx=resolve;});
     if(retry)throw new TypeError('BMX download interrupted');
    }
   }
   return retain.call(this,id,...args);
  };
  const load=catalog.load,release=catalog.releaseModel;
  catalog.load=function(id:number,...args:unknown[]){
   const pending=this.pendingVehicleModels();
   const result=load.call(this,id,...args);
   if(id===481&&capture.creates){
    capture.loads++;
    if(this.pendingVehicleModels()>pending)capture.extraDownloads++;
   }
   return result;
  };
  catalog.releaseModel=function(id:number,...args:unknown[]){
   if(id===481&&capture.requested)capture.releases++;
   return release.call(this,id,...args);
  };
  r.world.createCar=(model:number,...args:unknown[])=>{
   if(model===481)capture.creates++;
   return spawn(model,...args);
  };
  return {bike,at:r.world.vehiclePosition(bike)};
 },retry);
 await launchIntro1AtJohnsonHouse(page,bike,at);
 for(const name of ['INTRO1A','INTRO1B']){
  await page.waitForFunction(name=>{
   const scene=(window as any).__game.missionForProfiling().runtime.game.cutscene;
   return scene.name===name&&scene.running&&scene.time>0;
  },name,{timeout:35000});
  await page.keyboard.press('Space',{delay:120});
 }
 await page.waitForFunction(()=>(window as any).__game.vehicleProbe.requested);
 const sample=()=>page.evaluate(()=>{
  const g=(window as any).__game,r=g.missionForProfiling().runtime;
  const t=r.active.find(({thread}:any)=>thread.name==='INTRO1')?.thread;
  return {...g.vehicleProbe,tick:g.state().tick,ip:t?.ip-t?.base,ready:r.world.hasModelLoaded(481)};
 });
 const before=await sample();
 console.log('BMX request',before);
 expect(before).toMatchObject({ip:2448,reads:1,creates:0,ready:false,releases:0});
 await expect(page.getByText('Loading mission data…',{exact:true})).toBeVisible({timeout:5000});
 expect(await sample()).toEqual(before);
 await page.evaluate(()=>(window as any).__game.finishBmx());
 if(retry){
  await expect(page.getByText('Mission data could not be loaded. Resume to retry.')).toBeVisible();
  expect(await sample()).toEqual(before);
  await page.getByRole('button',{name:'Resume game',exact:true}).tap();
 }
 await page.waitForFunction(()=>((window as any).__game.vehicleProbe.creates===4),undefined,{timeout:30000});
 await expect.poll(sample,{timeout:5000}).toMatchObject({reads:retry?2:1,creates:4,loads:4,releases:1,extraDownloads:0});
});

test('a mission and the traffic system can independently retain the same model',async({page})=>{
 await page.goto('/models.html');
 const result=await page.evaluate(async()=>{
  const [{openStaticWorld},{openStaticWorldVehicles}]=await Promise.all([
   '/src/assets/staticWorldArchive.ts','/src/assets/staticWorldVehicles.ts',
  ].map(p=>import(p)));
  const catalog=await openStaticWorldVehicles(await openStaticWorld(new URL('/play/world/',location.href).href));
  const owner={},traffic=catalog.retainModel(596),script=catalog.retainModel(596,owner);
  await traffic;
  catalog.releaseModel(596,owner);
  const stillHeld=catalog.retainModel(596);
  const a=await catalog.load(596),b=await catalog.load(596);
  catalog.releaseModel(596);
  const fresh=catalog.retainModel(596);
  await fresh;
  catalog.releaseModel(596);
  return {shared:traffic===script,kept:traffic===stillHeld,separate:a.model!==b.model,released:fresh!==traffic};
 });
 expect(result).toEqual({shared:true,kept:true,separate:true,released:true});
});
