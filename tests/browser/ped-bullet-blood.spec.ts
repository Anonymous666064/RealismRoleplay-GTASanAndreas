import {test,expect} from '@playwright/test';
import {writeFileSync} from 'node:fs';
import {endStoryMission} from './freeRoam';

test('native blood particles use post-hit health, head/shotgun scaling and distinct sniper proof behavior',async({page})=>{
 test.setTimeout(240000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:60000});await endStoryMission(page);
 await page.waitForFunction(()=>!!(window as any).__game.weapons().fx?.effects,undefined,{timeout:45000});
 const cases=[{weapon:22,head:false,health:10000,proof:false,count:8},{weapon:22,head:true,health:10000,proof:false,count:16},{weapon:22,head:true,health:1,proof:false,count:32},{weapon:25,head:false,health:10000,proof:false,count:4},{weapon:22,head:true,health:10000,proof:true,count:0},{weapon:34,head:true,health:10000,proof:false,count:8},{weapon:34,head:true,health:10000,proof:true,count:8}],results:any[]=[];
 for(const c of cases){
  const handle=await page.evaluate(()=>{const g=(window as any).__game,p=g.sim.player.position;return g.missionForProfiling().peds.create(4,'MALE01',{x:p.x+10,y:-p.z,z:p.y});});
  await page.waitForFunction(h=>{const p=(window as any).__game.missionForProfiling().peds.entity(h);return p?.view.hasHitSpheres&&!p.collisionWait&&!p.collider.isSensor();},handle,{timeout:45000});
  await page.evaluate(id=>{
   const world=(window as any).__game.missionForProfiling().runtime.world;
   world.givePedWeapon(1,id,100);world.setPedCurrentWeapon(1,id);
  },c.weapon);
  await page.waitForFunction(id=>{const w=(window as any).__game.weapons();return w.inventory.selected===id&&w.ready;},c.weapon,{timeout:45000});
  results.push(await page.evaluate(({handle,c})=>{
   const g=(window as any).__game,m=g.missionForProfiling(),host=m.runtime.world,w=g.weapons(),p=m.peds.entity(handle);
   host.freezePedPosition(handle,true);host.setPedSuffersCriticalHits(handle,false);host.setPedHealth(handle,c.health);host.setPedProofs(handle,{bullet:c.proof,fire:false,explosion:false,collision:false,melee:false});
   const piece=c.head?9:3,spheres=p.view.hitSpheres().filter((s:any)=>s.piece===piece),axes=[{x:1,y:0,z:0},{x:-1,y:0,z:0},{x:0,y:0,z:1},{x:0,y:0,z:-1},{x:0,y:-1,z:0},{x:0,y:1,z:0}],ray=spheres.flatMap((s:any)=>axes.map(direction=>({direction,source:{x:s.center.x-direction.x*6,y:s.center.y-direction.y*6,z:s.center.z-direction.z*6}}))).find((r:any)=>{const hit=w.ray(r.source,r.direction,12,g.sim.playerBody);return hit?.collider.handle===p.collider.handle&&hit.pedPiece===piece;});
   if(!ray)throw Error('No clear pedestrian bullet line');
   const playerStart={...g.sim.player.position},fx=w.fx,oldBlood=fx.effects.blood,oldMuzzle=w.muzzle,oldSpread=w.aimSpread,oldRandom=Math.random,blood:any[]=[];
   fx.effects.blood=function(...args:any[]){blood.push({count:args[2],health:p.health});return oldBlood.apply(this,args);};w.muzzle=()=>ray.source;w.aimSpread=(d:any)=>d;
   try{
    g.placePlayer(ray.source.x,ray.source.y-1.3,ray.source.z);Math.random=()=>.5;w.inventory.cooldown=0;w.firstPerson=c.weapon===34?'sniper':undefined;w.aiming=true;
    const fired=w.fire({origin:ray.source,direction:ray.direction});if(c.weapon===34)w.tick(1/60);
    return {...c,fired,blood,after:p.health,weakness:p.defendMult};
   }finally{fx.effects.blood=oldBlood;w.muzzle=oldMuzzle;w.aimSpread=oldSpread;Math.random=oldRandom;w.firstPerson=undefined;g.placePlayer(playerStart.x,playerStart.y,playerStart.z);}
  },{handle,c}));
  await page.evaluate(h=>(window as any).__game.missionForProfiling().runtime.world.deletePed(h),handle);
 }
 writeFileSync('artifacts/ped-bullet-blood.json',JSON.stringify({results,errors},null,2));
 for(const r of results){expect(r.fired).toBe(true);expect(r.blood.map((b:any)=>b.count)).toEqual(r.count?[r.count]:[]);if(r.proof)expect(r.after).toBe(r.health);else expect(r.after).toBeLessThan(r.health);if(r.blood.length)expect(r.blood[0].health).toBe(r.after);if(r.count===32)expect(r.after).toBe(0);}
 expect(errors).toEqual([]);
});
