import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';
import type {Pedestrian} from '../../src/simulation/WorldPedestrians';
/** The group buttons as the game's help text states them: "Hold PED_LOCK_TARGET to target a gang member and press
 * GROUP_CONTROL_FWD or GROUP_CONTROL_BWD to recruit him"; with a group, BWD tells it to stay in position and FWD to
 * follow; holding either for 1.2 s (iOS ProcessGroupBehaviour) disbands it. */
test('G and H recruit a targeted homie, order stay and follow, and a held button disbands',async({page})=>{
 test.setTimeout(240000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});await endStoryMission(page);
 // Supply mission respect without directly setting the derived total.
 await page.evaluate(()=>{const stats=(window as any).__game.missionForProfiling().runtime.game.stats;stats.increment(224,600);});
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.maxGroupMembers()),{timeout:10000}).toBe(4);
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.state().pedestrians.people.some((p:any)=>p.gang===1&&p.health>0)),{timeout:90000}).toBe(true);
 // A Families member two and a half units ahead of CJ.
 await page.evaluate(()=>{const g=(window as any).__game,p=g.state().player.position,ped=g.pedestrians().people.find((p:any)=>p.gang===1&&p.health>0);
  const b=ped.body.translation();ped.body.setTranslation({x:p.x,y:b.y-ped.actor.player.position.y+p.y,z:p.z-2.5},true);ped.actor.player.position={x:p.x,y:p.y,z:p.z-2.5};
  // Unarmed (a gang member may spawn with a gun), so joining arms him.
  const held=ped.weapon?.info.type;if(held!==undefined)g.pedestrians().clearWeapon(ped,held);
  g.turnPlayer(Math.PI);});
 const crew=()=>page.evaluate(()=>(window as any).__game.pedestrians().people.filter((p:any)=>p.follow).length);
 const staying=()=>page.evaluate(()=>(window as any).__game.pedestrians().people.filter((p:any)=>p.follow&&p.holdPosition).length);
 const frames=async(n:number)=>{const t=await page.evaluate(()=>(window as any).__game.gameTimeMs());await expect.poll(()=>page.evaluate(()=>(window as any).__game.gameTimeMs()),{timeout:30000}).toBeGreaterThan(t+n*34);};
 // Not targeted: nothing to command, nobody joins.
 await page.keyboard.press('KeyG');await frames(3);
 expect(await crew()).toBe(0);
 await page.mouse.move(700,450);await page.mouse.down({button:'right'});await frames(3);
 await page.keyboard.press('KeyG');await frames(3);await page.mouse.up({button:'right'});
 await expect.poll(crew,{timeout:30000}).toBe(1);
 // CPed::GiveWeaponWhenJoiningGang: the unarmed recruit takes a pistol with 200 rounds.
 expect(await page.evaluate(()=>{const m=(window as any).__game.pedestrians().people.find((q:any)=>q.follow);return [m.weaponType,m.totalAmmo];})).toEqual([22,200]);
 await page.keyboard.press('KeyH');await expect.poll(staying,{timeout:30000}).toBe(1);
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.forcePlayerGroupToAlwaysFollow(0,true));
 await expect.poll(staying).toBe(0);
 await page.keyboard.press('KeyH',{delay:135});await frames(3);
 expect(await staying()).toBe(0);
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.forcePlayerGroupToAlwaysFollow(0,false));
 await page.keyboard.press('KeyH');await expect.poll(staying).toBe(1);
 await page.keyboard.press('KeyG');await expect.poll(staying,{timeout:30000}).toBe(0);
 expect(await crew()).toBe(1);
 // CTaskComplexGangFollower by a still CJ: member slot 0 stands at Offsets[0] (-1, 1), a unit west and a unit north.
 const offSpot=()=>page.evaluate(()=>{const g=(window as any).__game,p=g.state().player.position,m=g.pedestrians().people.find((q:any)=>q.follow),q=m.actor.player.position;return Math.hypot(q.x-(p.x-1),q.z-(p.z-1));});
 await expect.poll(offSpot,{timeout:30000}).toBeLessThan(.7);
 // CreateNextSubTask after a stand: (int)(R16 × 30) == 20 turns it to face a member; the only one picks itself, so it
 // faces the leader.
 const facingCJ=()=>page.evaluate(()=>{const g=(window as any).__game,p=g.state().player.position,m=g.pedestrians().people.find((q:any)=>q.follow),q=m.actor.player;
  const d=Math.atan2(p.x-q.position.x,p.z-q.position.z)-q.heading;return Math.abs(Math.atan2(Math.sin(d),Math.cos(d)));});
 await page.evaluate(()=>{const g=(window as any).__game,m=g.pedestrians().people.find((q:any)=>q.follow);m.actor.player.heading+=2;g.pedestrians().followRandom=()=>.69;});
 await expect.poll(facingCJ,{timeout:4000}).toBeLessThan(.25);
 await page.evaluate(()=>{(window as any).__game.pedestrians().followRandom=Math.random;});
 // A mission's cleanup puts the group on FOLLOW_LIMITED until the next group command.
 const allocator=()=>page.evaluate(()=>(window as any).__game.pedestrians().playerGroupAllocator);
 await page.evaluate(()=>(window as any).__game.pedestrians().missionCleanup());expect(await allocator()).toBe('followLimited');
 await page.keyboard.press('KeyG');await expect.poll(allocator,{timeout:30000}).toBe('random');
 // ProcessGroupBehaviour's hold: 1200 ms of GROUP_CONTROL_BWD with a group and nobody targeted disbands it.
 await page.keyboard.down('KeyH');await frames(15);
 expect(await crew()).toBe(1);
 await expect.poll(crew,{timeout:60000}).toBe(0);
 await page.keyboard.up('KeyH');
 expect(errors).toEqual([]);
});

test('a new recruit walks to his formation slot without pushing a stationary CJ along the street',async({page})=>{
 test.setTimeout(120000);
 await page.addInitScript(()=>localStorage.setItem('web-gta.progress.v1',JSON.stringify({
  version:1,savedLocation:{x:2510,y:-1680,z:13.2,heading:1,timeMinutes:720},
 })));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await page.waitForFunction(()=>{
  const g=(window as any).__game,p=g?.sim.player;
  return p?.grounded&&Math.hypot(p.position.x-2510,p.position.z-1680)<4&&g.fleet()&&g.pedestrians()?.catalog&&
   g.missionForProfiling()?.runtime.active.length>2&&!g.state().terrainHold;
 });
 await page.evaluate(()=>{
  const g=(window as any).__game,fleet=g.fleet(),{game}=g.missionForProfiling().runtime;
  game.carDensityMultiplier=0;game.pedDensityMultiplier=0;
  for(const car of fleet.cars)if(!car.missionCar&&!car.occupied)fleet.removeTrafficCar(car);
  g.pedestrians().removeAllRandomPeds();
 });
 const entered=await page.evaluate(()=>(window as any).__game.gameTimeMs() as number);
 await page.waitForFunction(time=>{
  const g=(window as any).__game;
  return g.gameTimeMs()>=time+1800&&g.missionForProfiling().adapterRef.pedIsStopped(1);
 },entered);
 const start=await page.evaluate(async()=>{
  const g=(window as any).__game,crowd=g.pedestrians(),p=g.sim.player.position;
  // Slot zero is northwest of CJ, so a recruit on the southeast side has to go around him.
  const recruit=await new Promise<Pedestrian|undefined>((resolve,reject)=>{
   if(!crowd.spawnParkedDriver('FAM1',{x:p.x+.9,y:p.y,z:p.z+.4},0,1,undefined,resolve))reject(new Error('Could not place the recruit.'));
  });
  if(!recruit)throw new Error('The recruit did not stream in.');
  const {stats,playerInfo}=g.missionForProfiling().runtime.game;
  stats.set(68,400);stats.set(64,400);playerInfo.groupStuffDisabled=false;
  const q=recruit.actor.player.position,origin={...g.sim.player.position};
  g.turnPlayer(Math.atan2(q.x-origin.x,q.z-origin.z));
  return {origin,joined:g.groupButton(),time:g.gameTimeMs() as number};
 });
 expect(start.joined).toBe('joined');
 await page.waitForFunction(time=>(window as any).__game.gameTimeMs()-time>=2200,start.time);
 const drift=await page.evaluate(origin=>{
  const {x,z}=(window as any).__game.sim.player.position;
  return Math.hypot(x-origin.x,z-origin.z);
 },start.origin);
 // Allow one capsule radius of contact separation while checking that the recruit never walks CJ down the street.
 expect(drift).toBeLessThan(.35);
 await page.waitForFunction(()=>(window as any).__game.missionForProfiling().adapterRef.pedIsStopped(1),undefined,{timeout:5000});
 // The follow-limited allocator finishes within one unit of its target.
 await expect.poll(()=>page.evaluate(()=>{
  const g=(window as any).__game,p=g.sim.player.position,q=g.pedestrians().people.find((p:Pedestrian)=>p.follow)?.actor.player.position;
  return q?Math.hypot(q.x-(p.x-1),q.z-(p.z-1)):Infinity;
 }),{timeout:12000}).toBeLessThan(1.05);
});
