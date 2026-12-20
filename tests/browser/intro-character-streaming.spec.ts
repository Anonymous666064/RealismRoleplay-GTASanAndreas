import {expect,test} from '@playwright/test';
import {launchIntro1AtJohnsonHouse,skipPrologueScene} from './introTutorial';

test.use({hasTouch:true,isMobile:true,viewport:{width:667,height:375}});
test('the opening convoy waits for both a named actor and an ordinary pedestrian',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/?campaign');
 for(const name of ['Start Game','New Game','Start new game'])
  await page.getByRole('button',{name,exact:true}).tap({timeout:60000});
 await skipPrologueScene(page,'PROLOG1');
 await page.waitForFunction(()=>{
  const g=(window as any).__game,m=g.missionForProfiling();
  return m.playerControl&&g.sim.money===350&&g.sim.player.grounded;
 });
 const {bike,at}=await page.evaluate(()=>{
  const g=(window as any).__game,r=g.missionForProfiling().runtime;
  const bike=r.globals.getInt32(60*4,true);
  const catalog=g.pedestrians().catalog,retain=catalog.retainCharacter;
  const ordinary=catalog.pedModelName(102).toLowerCase();
  const probe=g.actorProbe={named:0,ordinary:0};
  catalog.retainCharacter=async function(name:string,...args:unknown[]){
   const key=name.toLowerCase();
   if(key==='ryder2'||key===ordinary){
    if(key===ordinary)probe.ordinary++;else probe.named++;
    await new Promise<void>(resolve=>{if(key===ordinary)g.finishOrdinary=resolve;else g.finishNamed=resolve;});
   }
   return retain.call(this,name,...args);
  };
  return {bike,at:r.world.vehiclePosition(bike)};
 });
 await launchIntro1AtJohnsonHouse(page,bike,at);
 for(const name of ['INTRO1A','INTRO1B']){
  await page.waitForFunction(name=>{
   const scene=(window as any).__game.missionForProfiling().runtime.game.cutscene;
   return scene.name===name&&scene.running&&scene.time>0;
  },name,{timeout:35000});
  await page.keyboard.press('Space',{delay:120});
 }
 await page.waitForFunction(()=>(window as any).__game.missionForProfiling().runtime.game.specialCharacters.at(3)==='RYDER2');
 const sample=()=>page.evaluate(()=>{
  const g=(window as any).__game,r=g.missionForProfiling().runtime;
  const t=r.active.find(({thread}:any)=>thread.name==='INTRO1')?.thread;
  return {...g.actorProbe,ip:t.ip-t.base,tick:g.state().tick,ordinaryReady:r.world.hasModelLoaded(102),namedReady:r.world.hasModelLoaded(292)};
 });
 const before=await sample();
 console.log('Character requests',JSON.stringify(before));
 expect(before).toMatchObject({ip:2448,named:1,ordinary:1,namedReady:false,ordinaryReady:false});
 await page.evaluate(()=>(window as any).__game.finishOrdinary());
 await expect.poll(sample).toEqual({...before,ordinaryReady:true});
 await expect(page.getByText('Loading mission data…',{exact:true})).toBeVisible();
 expect(await sample()).toEqual({...before,ordinaryReady:true});
 await page.evaluate(()=>(window as any).__game.finishNamed());
 await page.waitForFunction(()=>{
  const g=(window as any).__game,r=g.missionForProfiling().runtime;
  const t=r.active.find(({thread}:any)=>thread.name==='INTRO1')?.thread;
  return t&&t.ip-t.base===7051&&g.pedestrians().catalog.loadedCharacter('ryder2')!==undefined;
 },undefined,{timeout:45000});
 expect(await sample()).toMatchObject({named:1,ordinary:1,namedReady:true});
});

test('street traffic cannot evict a requested actor until the last owner releases it',async({page})=>{
 await page.goto('/models.html');
 const result=await page.evaluate(async()=>{
  const path='/src/assets/worldPedestrians.ts';
  const {openWorldPedestrians}=await import(path) as typeof import('../../src/assets/worldPedestrians');
  const catalog=await openWorldPedestrians(new URL('/play/world/',location.href).href);
  const actor='ryder2',script={},others:string[]=[];
  for(let id=7;id<290&&others.length<35;id++){
   const name=catalog.pedModelName(id);
   if(name&&catalog.hasModel(name)&&!catalog.characterRequested(name))others.push(name);
  }
  const churn=async()=>{for(const name of others)await catalog.character(name);};
  const pending=catalog.retainCharacter(actor,script);
  await catalog.retainCharacter(actor.toUpperCase());
  await pending;
  const source=catalog.loadedCharacter(actor)?.source;
  catalog.releaseCharacter(actor);
  await churn();
  const retained=!!source&&catalog.loadedCharacter(actor)?.source===source;
  catalog.releaseCharacter(actor,script);
  const reused=await catalog.character(actor)===source;
  await churn();
  const evicted=!catalog.characterRequested(actor);
  // A thread ending during the download cannot pin the result retroactively.
  const late=catalog.retainCharacter(actor,script);
  catalog.releaseCharacter(actor,script);
  await late;
  await churn();
  return {count:others.length,retained,reused,evicted,stillRequested:catalog.characterRequested(actor)};
 });
 expect(result).toEqual({count:35,retained:true,reused:true,evicted:true,stillRequested:false});
});
