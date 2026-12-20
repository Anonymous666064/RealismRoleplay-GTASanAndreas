import {inspectHead} from './inspectHead';
import {expect,test} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('a haircut rebuilds the live face and scalp, and cancel restores them even during another build',async({page})=>{
 test.setTimeout(100000);
 const errors:string[]=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return g.sim.player.grounded&&g.render().nativeCharacter?.snapshot().bodySwaps>0;
 });
 const inspect=()=>inspectHead(page);
 const torsoVersion=()=>page.evaluate(()=>{
  let version:number|undefined;
  (window as any).__game.render().nativeCharacter.owner.root.traverse((mesh:any)=>{
   if(mesh.isSkinnedMesh&&mesh.userData.nativeAtomic===0)version=mesh.geometry.attributes.position.version;
  });
  return version;
 });
 const torso=await torsoVersion();
 expect(torso).toBeDefined();
 const change=(...names:string[])=>page.evaluate(names=>{
  const {game,world}=(window as any).__game.missionForProfiling().runtime,c=game.clothes;
  for(const name of names){
   if(name==='cancel')c.restoreState();
   else{
    if(!c.haveBeenStored)c.storeState();
    c.setTextureAndModel(name,name==='afro'?'afro':'head',1);
   }
   world.buildPlayerModel(0);
  }
 },names);
 const original=await inspect();
 await change('tash');
 await expect.poll(async()=>(await inspect()).face).not.toBe(original.face);
 const short=await inspect();
 expect(short).toMatchObject({...original,face:short.face,swaps:original.swaps+1});
 await change('afro');
 await expect.poll(async()=>(await inspect()).geometry).not.toBe(original.geometry);
 const raised=await inspect();
 expect(raised.face).not.toBe(short.face);
 expect(raised).toMatchObject({skeleton:original.skeleton,mesh:original.mesh,swaps:original.swaps+2});
 await change('goatee','cancel');
 await expect.poll(inspect).toEqual({...original,swaps:raised.swaps+1});
 await change('tash','cancel');
 await page.waitForFunction(()=>!!(window as any).__game.sim.player.grounded);
 await page.evaluate(()=>new Promise<void>(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
 expect(await inspect()).toEqual({...original,swaps:raised.swaps+1});
 expect(await torsoVersion()).toBe(torso);
 expect(errors).toEqual([]);
});

test('a cutscene loaded again after a haircut uses the new look on its own skeleton',async({page})=>{
 test.setTimeout(180000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await page.waitForFunction(()=>(window as any).__game?.sim.player.grounded);
 await endStoryMission(page);
 for(const style of ['player_face','afro']){
  await page.evaluate(style=>{
   const m=(window as any).__game.missionForProfiling();
   m.runtime.game.clothes.setTextureAndModel(style,style==='afro'?'afro':'head',1);
   m.runtime.game.currentArea=3;
   m.world.loadCutscene('INTRO1A');
  },style);
  await page.waitForFunction(()=>(window as any).__game.missionForProfiling().world.cutsceneState()?.state==='loaded',undefined,{timeout:60000});
  await page.evaluate(()=>(window as any).__game.missionForProfiling().world.startCutscene());
  await page.waitForFunction(()=>(window as any).__game.cutscene()?.timeMs>300);
  const live=await inspectHead(page),scene=await inspectHead(page,true);
  expect(scene.face).toBe(live.face);
  expect(scene.vertices).toBe(live.vertices);
  expect(scene.vertices>581).toBe(style==='afro');
  expect(scene.skeleton).not.toBe(live.skeleton);
  await page.evaluate(()=>{
   const g=(window as any).__game,m=g.missionForProfiling();
   g.skipCutscene();m.runtime.game.currentArea=0;m.world.clearCutscene();
  });
  await page.waitForFunction(()=>{
   const g=(window as any).__game,s=g.state();
   return !g.sim.playerHeld&&!s.terrainHold&&s.lighting.area===0&&s.following?.pending===null;
  });
 }
});


test('a tank preview darkens the live torso and cancel restores the original material',async({page})=>{
 test.setTimeout(100000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>(window as any).__game.render().nativeCharacter?.snapshot().bodySwaps>0);
 const light=()=>page.evaluate(()=>{
  let sum=0;
  (window as any).__game.render().nativeCharacter.owner.root.traverse((mesh:any)=>{
   if(!mesh.isSkinnedMesh||mesh.userData.nativeAtomic!==0)return;
   const mat=Array.isArray(mesh.material)?mesh.material[0]:mesh.material;
   const data=mat.map.image.data;
   for(let i=0;i<data.length;i+=4)sum+=data[i]+data[i+1]+data[i+2];
  });
  return sum;
 });
 const initial=await light();
 expect(initial).toBeGreaterThan(0);
 const preview=(cancel:boolean)=>page.evaluate(cancel=>{
  const {game,world}=(window as any).__game.missionForProfiling().runtime;
  if(cancel)game.clothes.restoreState();
  else{
   game.clothes.storeState();
   game.clothes.setTextureAndModel('vestblack','vest',0);
  }
  world.buildPlayerModel(0);
 },cancel);
 await preview(false);
 await expect.poll(light).toBeLessThan(initial*.95);
 await preview(true);
 await expect.poll(light).toEqual(initial);
});
