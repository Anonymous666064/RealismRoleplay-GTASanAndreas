import {test,expect} from '@playwright/test';
import {writeFileSync} from 'node:fs';
import {endStoryMission,stageGroveStreet} from './freeRoam';

test('stand-still script members retain friendly damage, practice exclusion and recruited kill accounting',async({page})=>{
 test.setTimeout(300000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});await endStoryMission(page);
 await page.waitForFunction(()=>{const g=(window as any).__game;return g?.state().player.grounded&&g.weapons().inventory.info(22);},undefined,{timeout:60000});
 const saved=await page.evaluate(()=>{const g=(window as any).__game,m=g.missionForProfiling(),group=m.runtime.world.getPlayerGroup(0),saved={group,allocator:m.groups.get(group).defaultTaskAllocator,respect:m.runtime.game.stats.get(68),skill:m.runtime.game.stats.get(69)};m.runtime.world.setGroupDefaultTaskAllocator(group,2);g.sim.playerCanBeDamaged=false;return saved;});
 const rows:any[]=[];
 for(const mode of ['grouped','separated','removed following','melee','player kill','npc kill']){
  await page.waitForFunction(()=>(window as any).__game.weapons().inventory.cooldown<=0,undefined,{timeout:15000});
  if(mode==='melee')await stageGroveStreet(page);
  const handle=await page.evaluate(mode=>{const g=(window as any).__game,p=g.sim.player.position;return g.missionForProfiling().peds.create(mode==='removed following'?7:8,'MALE01',mode==='melee'?{x:p.x,y:-p.z-1,z:p.y}:{x:p.x+10,y:-p.z,z:p.y});},mode);await page.waitForFunction(h=>{const p=(window as any).__game.missionForProfiling().peds.entity(h);return p?.view.hasHitSpheres&&!p.collisionWait;},handle,{timeout:45000});
  await page.evaluate(({handle,group,mode})=>{const g=(window as any).__game,m=g.missionForProfiling();m.runtime.world.freezePedPosition(handle,true);m.runtime.world.setPedSuffersCriticalHits(handle,false);m.runtime.world.setGroupDefaultTaskAllocator(group,mode==='removed following'?0:2);m.adapterRef.setGroupMember(group,handle);}, {handle,group:saved.group,mode});
  await page.waitForFunction(({handle,following})=>{const g=(window as any).__game,p=g.missionForProfiling().peds.entity(handle);return p.follow===following&&g.pedestrians().inPlayerGroup(p);},{handle,following:mode==='removed following'},{timeout:15000});
  if(mode==='melee'){
   await page.evaluate(handle=>{const g=(window as any).__game,m=g.missionForProfiling(),crowd=g.pedestrians(),p=m.peds.entity(handle),stats=m.runtime.game.stats;stats.set(68,100);m.runtime.world.setPedHealth(handle,1000);m.peds.setArmour(handle,0);crowd.scriptFall(p,'ko_shot_front',5000);g.placePlayer(p.actor.player.position.x,p.actor.player.position.y,p.actor.player.position.z-1);const s={p,oldReaction:crowd.damageReaction,responses:[] as any[],member:crowd.inPlayerGroup(p),follow:p.follow,practice:crowd.trainsSkill(p.collider.handle)};g.__groupMelee=s;crowd.damageReaction=function(...args:any[]){if(args[0]===p)s.responses.push({health:args[2],armour:args[9]});return s.oldReaction.apply(this,args);};},handle);
   await page.waitForFunction(()=>{const g=(window as any).__game,s=g.__groupMelee;return g.sim.player.grounded&&s.p.down>0&&s.p.view.reactionPlayedOut;},undefined,{timeout:15000});
   const fired=await page.evaluate(()=>{const g=(window as any).__game,s=g.__groupMelee,w=g.weapons(),at=g.sim.player.position;g.sim.player.heading=Math.atan2(s.p.actor.player.position.x-at.x,s.p.actor.player.position.z-at.z);w.inventory.give(0,1);w.inventory.select(0);return w.fire({origin:{...at,y:at.y+1.3},direction:{x:0,y:0,z:1}});});
   await page.waitForFunction(()=>(window as any).__game.__groupMelee.responses.length>0,undefined,{timeout:15000});
   rows.push(await page.evaluate(fired=>{const g=(window as any).__game,s=g.__groupMelee;g.pedestrians().damageReaction=s.oldReaction;return {mode:'melee',fired,member:s.member,follow:s.follow,practice:s.practice,health:s.p.health,responses:[...s.responses]};},fired));
  }else{
   rows.push(await page.evaluate(async({handle,mode})=>{
    const g=(window as any).__game,m=g.missionForProfiling(),host=m.runtime.world,crowd=g.pedestrians(),p=m.peds.entity(handle),w=g.weapons(),stats=m.runtime.game.stats;
    if(mode==='separated'||mode==='removed following')m.adapterRef.removePedFromGroup(handle);host.setPedHealth(handle,mode.endsWith('kill')?1:1000);m.peds.setArmour(handle,0);stats.set(68,100);stats.set(69,0);
    const member=crowd.inPlayerGroup(p),follow=p.follow,practice=crowd.trainsSkill(p.collider.handle),canDamagePlayer=crowd.damagesPlayer(p,22),before={others:stats.get(120),player:stats.get(121),recruited:stats.get(163),respect:stats.get(68),skill:stats.get(69)},center=p.view.hitSpheres().find((s:any)=>s.piece===3).center;
    const ray=[{x:1,y:0,z:0},{x:-1,y:0,z:0},{x:0,y:0,z:1},{x:0,y:0,z:-1}].map(d=>({d,from:{x:center.x-d.x*4,y:center.y,z:center.z-d.z*4}})).find(r=>{const hit=w.npcBulletLine(r.from,r.d,8,g.sim.playerBody);return hit?.collider.handle===p.collider.handle&&hit.pedPiece===3;});if(!ray)throw Error('No script-group torso ray');
    let cop:any;if(mode==='npc kill'){const id=await crowd.spawnOfficer('lapd1',22,{x:ray.from.x,y:ray.from.y-1.6,z:ray.from.z},0);cop=crowd.people.find((q:any)=>q.id===id);if(!cop?.weapon)throw Error('No cop pistol');cop.mission=true;cop.gunAccuracy=100;}
    const oldReaction=crowd.damageReaction,oldKill=crowd.onKill,oldShot=crowd.onShot,oldMuzzle=w.muzzle,oldSpread=w.aimSpread,oldAim=w.aiming,start={...g.sim.player.position},responses:any[]=[],kills:any[]=[];let shots=0;
    crowd.damageReaction=function(...args:any[]){if(args[0]===p)responses.push({health:args[2],armour:args[9]});return oldReaction.apply(this,args);};crowd.onKill=(v:any)=>{if(v.id===p.id)kills.push(v);oldKill?.(v);};crowd.onShot=(...args:any[])=>{if(cop&&args[4]?.id===`ped:${cop.id}`)shots++;oldShot?.(...args);};
    try{let fired:boolean;if(cop){const eye={...cop.actor.player.position,y:cop.actor.player.position.y+1.6};for(let i=0;i<180&&!shots;i++)crowd.stepPedGun(cop,cop.weapon,eye,center,[],1/30,true);fired=shots===1;}else{g.placePlayer(ray.from.x,ray.from.y-1.3,ray.from.z);w.inventory.give(22,100);w.inventory.select(22);w.aiming=true;w.muzzle=()=>ray.from;w.aimSpread=(d:any)=>d;fired=w.fire({origin:ray.from,direction:ray.d});}
     return {mode,fired,member,follow,practice,canDamagePlayer,health:p.health,responses,kills:kills.map(v=>({recruit:v.recruit,byPlayer:v.byPlayer})),delta:{others:stats.get(120)-before.others,player:stats.get(121)-before.player,recruited:stats.get(163)-before.recruited,respect:stats.get(68)-before.respect,skill:stats.get(69)-before.skill}};
    }finally{crowd.damageReaction=oldReaction;crowd.onKill=oldKill;crowd.onShot=oldShot;w.muzzle=oldMuzzle;w.aimSpread=oldSpread;w.aiming=oldAim;if(cop)crowd.removeScripted(cop);else g.placePlayer(start.x,start.y,start.z);}
   },{handle,mode}));
  }
  writeFileSync('artifacts/player-group-context-progress.json',JSON.stringify({rows,errors},null,2));await page.evaluate(h=>(window as any).__game.missionForProfiling().runtime.world.deletePed(h),handle);
 }
 await page.evaluate(saved=>{const g=(window as any).__game,m=g.missionForProfiling();m.runtime.world.setGroupDefaultTaskAllocator(saved.group,saved.allocator);m.runtime.game.stats.set(68,saved.respect);m.runtime.game.stats.set(69,saved.skill);g.sim.playerCanBeDamaged=true;},saved);
 writeFileSync('artifacts/player-group-context.json',JSON.stringify({rows,errors},null,2));
 for(const r of rows){expect(r.fired).toBe(true);expect(r.follow).toBe(r.mode==='removed following');expect(r.member).toBe(!['separated','removed following'].includes(r.mode));expect(r.practice).toBe(['separated','removed following'].includes(r.mode));if(r.mode==='removed following')expect(r.canDamagePlayer).toBe(true);if(r.mode==='melee'){expect(r.health).toBe(991.75);expect(r.responses).toEqual([{health:8.25,armour:0}]);continue;}
  if(r.mode.endsWith('kill')){expect(r.health).toBe(0);expect(r.responses).toEqual([{health:1,armour:0}]);expect(r.kills).toEqual([{recruit:true,byPlayer:r.mode==='player kill'}]);expect(r.delta).toMatchObject({others:r.mode==='npc kill'?1:0,player:r.mode==='player kill'?1:0,recruited:1,respect:r.mode==='npc kill'?-2:-5,skill:0});}
  else{expect(r.health).toBe(r.mode==='grouped'?997.25:972.5);expect(r.responses).toEqual([{health:r.mode==='grouped'?2.75:27.5,armour:0}]);expect(r.kills).toEqual([]);if(['separated','removed following'].includes(r.mode))expect(r.delta.skill).toBeGreaterThan(0);else expect(r.delta.skill).toBe(0);}
 }expect(errors).toEqual([]);
});
