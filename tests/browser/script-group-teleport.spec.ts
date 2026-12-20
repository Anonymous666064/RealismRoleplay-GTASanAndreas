import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';
/** The normal and no-offset commands move a group with its leader. The no-gang form leaves the followers in place. */
test('the player\'s gang is warped with him, except by the no-gang form',async({page})=>{
 test.setTimeout(300000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling()?.snapshot()?.started??false),{timeout:60000}).toBe(true);
 await endStoryMission(page);
 const w=(fn:string,...args:unknown[])=>page.evaluate(({fn,args})=>(window as any).__game.missionForProfiling().runtime.world[fn](...args),{fn,args});
 const start=await w('pedPosition',1);
 const ped=await page.evaluate(p=>(window as any).__game.missionForProfiling().peds.create(8,'FAM1',{x:p.x+3,y:p.y,z:p.z-1}),start);
 await page.waitForFunction(h=>!!(window as any).__game.missionForProfiling().peds.entity(h),ped,{timeout:60000});
 const group=await w('getPlayerGroup');await w('setGroupMember',group,ped);
 // Along Grove Street, inside the streamed window.
 const to={x:start.x-40,y:start.y+2,z:-100};
 // A follower can still be falling when the leader moves the group, as in SWEET1B.
 const motion=await page.evaluate(({ped,to})=>{
  const m=(window as any).__game.missionForProfiling(),w=m.runtime.world,p=m.peds.entity(ped);
  w.setPedVelocity(ped,{x:.1,y:0,z:-1});
  const falling=w.pedVelocity(ped).z;
  w.setPedCoordinates(1,to.x,to.y,to.z);
  return {falling,velocity:w.pedVelocity(ped),inAir:!!p.air};
 },{ped,to});
 expect(motion.falling).toBeCloseTo(-1);
 expect(motion.inAir).toBe(false);
 expect(Math.hypot(motion.velocity.x,motion.velocity.y,motion.velocity.z)).toBe(0);
 const near=async()=>{const a=await w('pedPosition',1),b=await w('pedPosition',ped);return Math.hypot(a.x-b.x,a.y-b.y);};
 expect(await near()).toBeLessThan(4);
 await w('setPedCoordinatesDontWarpGang',1,start.x,start.y,-100);
 expect(await near()).toBeGreaterThan(30);
 const placed=await page.evaluate(({start,ped})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world;
  const raw={x:start.x+2,y:start.y,z:start.z+1};
  w.setPedCoordinatesNoOffset(1,raw.x,raw.y,raw.z);
  const player=w.pedPosition(1),follower=w.pedPosition(ped);
  const playerFeet=g.sim.player.position.y;
  w.setPedCoordinatesNoOffset(ped,raw.x+3,raw.y,raw.z+2);
  const npc=w.pedPosition(ped);
  const pending=m.peds.create(8,'FAM1',{x:raw.x+4,y:raw.y,z:raw.z-1});
  w.setPedCoordinatesNoOffset(pending,raw.x+4,raw.y,raw.z+3);
  return {raw,player,playerFeet,follower,npc,pending:w.pedPosition(pending)};
 },{start,ped});
 expect(placed.player.z).toBeCloseTo(placed.raw.z,4);
 expect(placed.playerFeet).toBeCloseTo(placed.raw.z-1,4);
 expect(placed.follower.z).toBeCloseTo(placed.raw.z,4);
 expect(Math.hypot(placed.follower.x-placed.raw.x,placed.follower.y-placed.raw.y)).toBeLessThan(4);
 expect(placed.npc.z).toBeCloseTo(placed.raw.z+2,4);
 expect(placed.pending.z).toBeCloseTo(placed.raw.z+3,4);
 expect(errors).toEqual([]);
});

test('a group shares its leader’s deferred ground height when the destination streams in',async({page})=>{
 test.setTimeout(180000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await endStoryMission(page);
 await page.waitForFunction(()=>{
  const s=(window as any).__game.state();
  return s.player.grounded&&!s.terrainHold&&s.following?.pending===null;
 },undefined,{timeout:45000});
 const ped=await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),p=g.sim.player.position;
  return m.peds.create(8,'FAM1',{x:p.x+3,y:-p.z,z:p.y});
 });
 await page.waitForFunction(handle=>!!(window as any).__game.missionForProfiling().peds.entity(handle),ped,{timeout:30000});

 const target={x:-2244.669,y:132.167};
 const fallback=await page.evaluate(({ped,x,y})=>{
  const g=(window as any).__game,w=g.missionForProfiling().runtime.world;
  w.setGroupMember(w.getPlayerGroup(),ped);
  w.freezePedPosition(ped,true);
  w.setPedCoordinatesNoOffset(1,x,y,-100);
  return {player:w.pedPosition(1),follower:w.pedPosition(ped),held:g.sceneForProfiling().terrainPause};
 },{ped,...target});
 expect(fallback.held).toBe(true);
 expect(fallback.player.z).toBe(20);expect(fallback.follower.z).toBe(20);

 await page.waitForFunction(({x,y})=>{
  const g=(window as any).__game,p=g.sim.player.position;
  return !g.sceneForProfiling().terrainPause&&g.sim.player.grounded&&Math.hypot(p.x-x,p.z+y)<.5;
 },target,{timeout:45000});
 const frozen=await page.evaluate(handle=>{
  const w=(window as any).__game.missionForProfiling().runtime.world;
  const pose=w.pedPosition(handle);
  w.freezePedPosition(handle,false);
  return pose;
 },ped);
 expect(frozen.z).toBeCloseTo(20,3);
 await expect.poll(()=>page.evaluate(({ped,x,y})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world;
  const leader=w.pedPosition(1),follower=w.pedPosition(ped),floor=g.groundAt(follower.x,-follower.y,1000);
  return !g.sceneForProfiling().terrainPause&&g.sim.player.grounded&&floor>30&&Math.abs(follower.z-1-floor)<.15&&
   Math.hypot(leader.x-x,leader.y-y)<.5&&Math.hypot(follower.x-x,follower.y-y)<4;
 },{ped,...target}),{timeout:1500,intervals:[30,60,100]}).toBe(true);
});
