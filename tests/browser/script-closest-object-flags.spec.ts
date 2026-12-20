import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';
/** SET_VISIBILITY_OF_CLOSEST_OBJECT_OF_TYPE (MAIN, SYN7) and SET_USES_COLLISION_OF_CLOSEST_OBJECT_OF_TYPE (SCRASH3,
 * WUZI1): visibility also changes collision, and the collision-only command leaves visibility alone. */
test('the visibility command hides and restores both the nearest object and its collision',async({page})=>{
 test.setTimeout(300000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling()?.snapshot()?.started??false),{timeout:60000}).toBe(true);
 await endStoryMission(page);
 const initialFlags=await page.evaluate(()=>(window as any).__game.scriptPlacementFlags());
 const w=(fn:string,...args:unknown[])=>page.evaluate(({fn,args})=>(window as any).__game.missionForProfiling().runtime.world[fn](...args),{fn,args});
 // The nearest solid map placement to the player whose model has no other placement within 3 units.
 const prop=await page.evaluate(()=>{const g=(window as any).__game,p=g.state().player.position,all=g.propsNamed('.').filter((q:any)=>q.present&&q.solid);
  const d=(q:any)=>Math.hypot(q.position[0]-p.x,q.position[1]+p.z);
  return all.filter((q:any)=>!all.some((o:any)=>o!==q&&o.model===q.model&&Math.hypot(o.position[0]-q.position[0],o.position[1]-q.position[1])<3)).sort((a:any,b:any)=>d(a)-d(b))[0];});
 expect(prop).toBeTruthy();
 const [x,y,z]=prop.position;
 const solid=()=>page.evaluate(({model,position})=>(window as any).__game.propsNamed('.').find((q:any)=>q.model===model&&q.position.every((v:number,i:number)=>v===position[i]))?.solid,prop);
 await w('setUsesCollisionOfClosestObjectOfType',x+.5,y,z,3,prop.model,false);
 expect(await solid()).toBe(false);
 await w('setUsesCollisionOfClosestObjectOfType',x,y,z,3,prop.model,true);
 expect(await solid()).toBe(true);
 await w('setVisibilityOfClosestObjectOfType',x,y,z,3,prop.model,false);
 expect(await solid()).toBe(false);
 const flags=await page.evaluate(()=>(window as any).__game.scriptPlacementFlags());
 expect(flags.hidden.length).toBe(initialFlags.hidden.length+1);expect(flags.solidless.length).toBe(initialFlags.solidless.length+1);
 const key=flags.hidden.find((key:string)=>!initialFlags.hidden.includes(key));
 const start=await w('pedPosition',1);
 const loaded=()=>page.evaluate(({model,key})=>{
  const scene=(window as any).__game.terrainForProfiling();
  return !!scene&&[...scene.objectSearchPlacements(model)].some((p:any)=>p.key===key);
 },{model:prop.model,key});
 await w('setPedCoordinates',1,-2073,250,38);
 await expect.poll(loaded,{timeout:60000}).toBe(false);
 await w('setPedCoordinates',1,start.x,start.y,start.z);
 await expect.poll(loaded,{timeout:60000}).toBe(true);
 expect(await solid()).toBe(false);
 await w('setVisibilityOfClosestObjectOfType',x,y,z,3,prop.model,true);
 expect(await solid()).toBe(true);
 expect(await page.evaluate(()=>(window as any).__game.scriptPlacementFlags())).toEqual(initialFlags);
 // A script object of a model nearer than any map one is the one switched.
 const me=await w('pedPosition',1);
 const box=await page.evaluate(me=>(window as any).__game.missionForProfiling().runtime.game.objects.create('cardboardbox',{x:me.x+3,y:me.y,z:me.z},{external:false,missionCleanup:false}).handle,me);
 const boxFlags=()=>page.evaluate(h=>{const {visible,usesCollision}=(window as any).__game.missionForProfiling().runtime.game.objects.at(h);return {visible,usesCollision};},box);
 await w('setVisibilityOfClosestObjectOfType',me.x+3,me.y,me.z,2,'cardboardbox',false);
 expect(await boxFlags()).toEqual({visible:false,usesCollision:false});
 // Nothing of the model in range: nothing changes.
 await w('setVisibilityOfClosestObjectOfType',me.x+50,me.y,me.z,1,'cardboardbox',true);
 expect(await boxFlags()).toEqual({visible:false,usesCollision:false});
 await w('setUsesCollisionOfClosestObjectOfType',me.x+3,me.y,me.z,2,'cardboardbox',true);
 expect(await boxFlags()).toEqual({visible:false,usesCollision:true});
 await w('setVisibilityOfClosestObjectOfType',me.x+3,me.y,me.z,2,'cardboardbox',true);
 expect(await boxFlags()).toEqual({visible:true,usesCollision:true});
 // The handlers gather by horizontal radius, then accept a 3D distance under twice that radius.
 const raised=await page.evaluate(me=>(window as any).__game.missionForProfiling().runtime.game.objects.create('cardboardbox',{x:me.x+15,y:me.y,z:me.z+4},{external:false,missionCleanup:false}).handle,me);
 await w('setUsesCollisionOfClosestObjectOfType',me.x+15,me.y,me.z,3,'cardboardbox',false);
 const raisedFlags=()=>page.evaluate(h=>{const {visible,usesCollision}=(window as any).__game.missionForProfiling().runtime.game.objects.at(h);return {visible,usesCollision};},raised);
 expect(await raisedFlags()).toEqual({visible:true,usesCollision:false});
 await w('setVisibilityOfClosestObjectOfType',me.x+15,me.y,me.z,3,'cardboardbox',false);
 expect(await raisedFlags()).toEqual({visible:false,usesCollision:false});
 expect(errors).toEqual([]);
});

test('MAIN hides the remote alternate map models before their first terrain window',async({page})=>{
 test.setTimeout(180000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});
 await endStoryMission(page);
 const initial=await page.evaluate(()=>{
  const game=(window as any).__game;
  return {flags:game.scriptPlacementFlags(),x:game.state().player.position.x};
 });
 expect(initial.x).toBeGreaterThan(2000);
 const remote=initial.flags.hidden.filter((key:string)=>JSON.parse(key)[1]==='sfse.ipl');
 expect(remote).toHaveLength(2);
 expect(remote.every((key:string)=>initial.flags.solidless.includes(key))).toBe(true);
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.setPedCoordinates(1,-2167,-236.5,40));
 await page.waitForFunction(()=>{const scene=(window as any).__game.terrainForProfiling();return scene?.parts.some((part:any)=>part.name.toLowerCase()==='cf_ext_dem_sfs');},undefined,{timeout:60000});
 const hidden=await page.evaluate(()=>{
  const game=(window as any).__game,scene=game.terrainForProfiling();
  return ['cf_ext_dem_sfs','lodext_dem_sfs'].map(name=>{
   const index=scene.parts.findIndex((part:any)=>part.name.toLowerCase()===name);
   const model=scene.root.children[index];
   const colliders=[...scene.sources].filter(([,source]:any)=>source.modelName.toLowerCase()===name).map(([handle]:any)=>game.sim.world.getCollider(handle).isEnabled());
   return {name,instances:model?.children.map((object:any)=>object.visible),colliders};
  });
 });
 expect(hidden.every((part:any)=>part.instances?.length&&part.instances.every((visible:boolean)=>!visible))).toBe(true);
 expect(hidden[0].colliders.length).toBeGreaterThan(0);
 expect(hidden[0].colliders.every((enabled:boolean)=>!enabled)).toBe(true);
 expect(errors).toEqual([]);
});
