import {expect,test} from 'vitest';
import {readFileSync} from 'node:fs';
import {readWeaponData,nativeWeaponInfo,nativeWeaponReloadMs} from '../src/weapons/weaponData';
import {stepNpcCommandBurst,stepNpcGun,npcBurstLength,npcBurstPause,npcShotEnd,shotgunPelletCount,shotgunPelletOffset,type NpcGunState} from '../src/simulation/npcGun';
const data=readWeaponData(readFileSync('public/play/world/files/data/weapon.dat','utf8'));
test('NPC shots cross native fire markers, consume magazines and pause for reload',()=>{
 const info=nativeWeaponInfo(data,22,3)!,state:NpcGunState={time:0,rounds:2,reload:0,active:false};
 const reload=nativeWeaponReloadMs(data,info)/1000;let shots=0,first=0;
 for(let i=0;i<300&&!state.reload;i++)if(stepNpcGun(state,info,reload,1/60,true)){shots++;first ||= (i+1)/60;}
 expect(shots).toBe(2);expect(first).toBeGreaterThanOrEqual(info.loop.fire);expect(first).toBeLessThan(info.loop.fire+1/60+.00001);
 expect(state.rounds).toBe(0);expect(state.reload).toBe(reload);
 expect(stepNpcGun(state,info,reload,reload,true)).toBe(false);expect(state.rounds).toBe(info.clip);
});
test('an NPC camera reaches its flash marker without spending a round or starting a reload',()=>{
 const camera=nativeWeaponInfo(data,43)!,state:NpcGunState={time:camera.loop.fire-.01,rounds:1,reload:0,active:true};
 expect(stepNpcGun(state,camera,1,.02,true)).toBe(true);
 expect(state.rounds).toBe(1);
 expect(state.reload).toBe(0);
});
test('loss of target cancels the fire marker; weapon loops retain different cadence',()=>{
 const count=(id:number)=>{const info=nativeWeaponInfo(data,id,3)??nativeWeaponInfo(data,id)!;const state={time:0,rounds:10000,reload:0,active:false};let shots=0;
 for(let i=0;i<120;i++)shots+=Number(stepNpcGun(state,info,1,1/60,true));return shots;};
 expect(count(28)).toBeGreaterThan(count(22));
 const info=nativeWeaponInfo(data,22,3)!,state={time:info.loop.fire-.01,rounds:17,reload:0,active:true};
 expect(stepNpcGun(state,info,1,.02,false)).toBe(false);expect(state.time).toBe(0);expect(state.rounds).toBe(17);
});
test('FIREBURST completes its three queued rounds after release, without starting a new burst',()=>{
 const info=nativeWeaponInfo(data,22,3)!,state:NpcGunState={time:0,rounds:17,reload:0,active:false};
 const command={shotsLeft:0};
 const step=(request:boolean)=>stepNpcCommandBurst(state,command,info,1,1/60,true,request);
 for(let i=0;i<120&&state.rounds===17;i++)step(true);
 expect(state.rounds).toBe(16);expect(command.shotsLeft).toBe(2);
 for(let i=0;i<180;i++)step(false);
 expect(state.rounds).toBe(14);expect(command.shotsLeft).toBe(0);expect(state.active).toBe(false);
 for(let i=0;i<120&&state.rounds===14;i++)step(true);
 expect(state.rounds).toBe(13);expect(command.shotsLeft).toBe(2);
});
test('ending FIREBURST during reload discards rounds that cannot be fired',()=>{
 const info=nativeWeaponInfo(data,22,3)!,state:NpcGunState={time:0,rounds:1,reload:0,active:false};
 const command={shotsLeft:0};
 for(let i=0;i<120&&!state.reload;i++)stepNpcCommandBurst(state,command,info,1,1/60,true,true);
 expect(command.shotsLeft).toBe(2);
 for(let i=0;i<180;i++)stepNpcCommandBurst(state,command,info,1,1/60,true,false);
 expect(command.shotsLeft).toBe(0);expect(state.rounds).toBe(info.clip);
});
test('CTaskSimpleGunControl bursts: 4-5 rounds at the default rate 40, 3-4 for a city cop, paused in between',()=>{
 expect([npcBurstLength(17,40,()=>0),npcBurstLength(17,40,()=>.99)]).toEqual([5,4]);
 expect([npcBurstLength(17,30,()=>0),npcBurstLength(17,30,()=>.99)]).toEqual([4,3]);
 expect(npcBurstLength(2,40,()=>0)).toBe(2);expect(npcBurstLength(1,40,()=>.99)).toBe(1);expect(npcBurstLength(30,100,()=>.99)).toBe(30);
 // The pause scales with 1 / (rate × 0.04) around the attack period (2000 ms, iOS 0x100652e78), twice it for
 // projectiles.
 expect(npcBurstPause(false,40,()=>.5)).toBeCloseTo(1.25,6);expect(npcBurstPause(true,40,()=>.5)).toBeCloseTo(2.5,6);
 const state:NpcGunState={time:0,rounds:17,reload:0,active:false};let shots=0,paused=0;
 const info=nativeWeaponInfo(data,22,1)!;
 for(let i=0;i<600;i++){const fired=stepNpcGun(state,info,1,1/60,true,{rate:40,random:()=>0});shots+=Number(fired);if(!state.active)paused++;}
 // Ten seconds: bursts of five with pauses between, never the unbroken stream a clip would give.
 expect(shots).toBeGreaterThan(5);expect(paused).toBeGreaterThan(100);
});
test('An engagement opens with a burst at once, and a reload drops the rest of the burst for a fresh pause',()=>{
 const info=nativeWeaponInfo(data,22,1)!;
 const state:NpcGunState={time:0,rounds:17,reload:0,active:false};let first=-1;
 for(let i=0;i<120&&first<0;i++)if(stepNpcGun(state,info,1,1/60,true,{rate:40,random:()=>0}))first=(i+1)/60;
 // The first shot comes at the fire marker, with no pause before it.
 expect(first).toBeGreaterThan(0);expect(first).toBeLessThan(info.loop.fire+2/60);
 // Two rounds left of a five-round burst: the second empties the clip, and after the reload a pause comes first.
 const low:NpcGunState={time:0,rounds:2,reload:0,active:false};
 for(let i=0;i<120&&!low.reload;i++)stepNpcGun(low,info,.5,1/60,true,{rate:40,random:()=>0});
 expect(low.burstLeft).toBe(0);expect(low.pause).toBeCloseTo(npcBurstPause(false,40,()=>0),6);
});
test.each([1,5])('briefly losing a line after %i shots does not let the NPC skip the burst pause',shotCount=>{
 const info=nativeWeaponInfo(data,22,1)!,state:NpcGunState={time:0,rounds:17,reload:0,active:false};
 const step=(engaged:boolean)=>stepNpcGun(state,info,1,1/60,engaged,{rate:40,random:()=>0});
 for(let i=0;i<180&&17-state.rounds<shotCount;i++)step(true);
 expect(state.rounds).toBe(17-shotCount);
 for(let i=0;i<6;i++)expect(step(false)).toBe(false);
 for(let i=0;i<45;i++)expect(step(true)).toBe(false);
 for(let i=0;i<60&&state.rounds===17-shotCount;i++)step(true);
 expect(state.rounds).toBe(16-shotCount);
});
test('FireInstantHit sends an AI round to the weapon\'s range, its end moved by (100 - accuracy) over the weapon\'s',()=>{
 const pistol=nativeWeaponInfo(data,22,1)!,from={x:0,y:1,z:0};
 // The line runs on through the target to the weapon's range; with the draws at their ends the offset is the spread
 // times 0.2 across (x), 0.2 along native y (renderer -z) and 0.1 up.
 const spread=(100-60)/pistol.accuracy,edge=()=>1,centre=()=>.5;
 const straight=npcShotEnd(from,{x:0,y:1,z:-10},pistol,60,{},centre);
 expect(straight.z).toBeCloseTo(-pistol.weaponRange,4);expect(straight.x).toBeCloseTo(0,6);expect(straight.y).toBeCloseTo(1,6);
 const far=npcShotEnd(from,{x:0,y:1,z:-10},pistol,60,{},edge);
 expect(far.x).toBeCloseTo(.2*spread,4);expect(far.y-1).toBeCloseTo(.1*spread,4);expect(far.z+pistol.weaponRange).toBeCloseTo(-.2*spread,4);
 // The error is fixed at the range's end: a target three units off and thirty off get the same end point offsets.
 const near=npcShotEnd(from,{x:0,y:1,z:-3},pistol,60,{},edge),distant=npcShotEnd(from,{x:0,y:1,z:-30},pistol,60,{},edge);
 expect(near).toEqual(distant);
 // The army (84) misses by less than a street cop (60); the player's speed widens it up to 1.1 (0.8 still).
 expect(npcShotEnd(from,{x:0,y:1,z:-10},pistol,84,{},edge).x).toBeCloseTo(.2*(16/pistol.accuracy),4);
 expect(npcShotEnd(from,{x:0,y:1,z:-10},pistol,60,{targetIsPlayer:true,targetSpeed:0},edge).x).toBeCloseTo(.2*spread*.8,4);
 expect(npcShotEnd(from,{x:0,y:1,z:-10},pistol,60,{targetIsPlayer:true,targetSpeed:1},edge).x).toBeCloseTo(.2*spread*1.1,4);
 // A target in a car: three times the range, so a third of the angle.
 expect(npcShotEnd(from,{x:0,y:1,z:-10},pistol,60,{rangeMultiplier:3},centre).z).toBeCloseTo(-3*pistol.weaponRange,3);
 // A shotgun takes no random end point.
 const shotgun=nativeWeaponInfo(data,25,1)!;
 expect(npcShotEnd(from,{x:0,y:1,z:-10},shotgun,60,{},edge).x).toBeCloseTo(0,6);
});
test('SetUpPelletCol: eight pellets for the SPAS 12, fifteen for the other shotguns, between a fifth and the whole depth off',()=>{
 expect([shotgunPelletCount(25),shotgunPelletCount(26),shotgunPelletCount(27)]).toEqual([15,15,8]);
 for(const r of [0,.25,.5,.999]){const o=shotgunPelletOffset(2,()=>r),d=Math.hypot(o.across,o.up);expect(d).toBeGreaterThanOrEqual(.4-1e-9);expect(d).toBeLessThanOrEqual(2+1e-9);}
});
test('crouched firing uses loop2 timing when weapon.dat sets WEAPON_FLAG.crouchFire',()=>{
 const base=nativeWeaponInfo(data,31,1)!;
 const info={...base,loop:{start:.2,end:.4,fire:.22},loop2:{start:.1,end:.7,fire:.55}};
 const stand:NpcGunState={time:0,rounds:50,reload:0,active:false},crouch:NpcGunState={time:0,rounds:50,reload:0,active:false};
 let standFire=-1,crouchFire=-1;
 for(let i=0;i<120&&(standFire<0||crouchFire<0);i++){
  if(standFire<0&&stepNpcGun(stand,info,1,1/60,true,undefined,false))standFire=(i+1)/60;
  if(crouchFire<0&&stepNpcGun(crouch,info,1,1/60,true,undefined,true))crouchFire=(i+1)/60;
 }
 expect(standFire).toBeCloseTo(.22,1);
 expect(crouchFire).toBeCloseTo(.55,1);
});

test('the last shot of a burst emptying the clip schedules only one pause',()=>{
 const pistol=nativeWeaponInfo(data,22,1)!;
 const state:NpcGunState={rounds:1,burstLeft:1,time:pistol.loop.fire-.005,active:true,reload:0};
 let draws=0;
 expect(stepNpcGun(state,pistol,1,.01,true,{rate:30,random:()=>{draws++;return .5;}})).toBe(true);
 expect(draws).toBe(1);
 expect(state).toMatchObject({rounds:0,reload:1,burstLeft:0,burstFired:false,active:false});
 expect(state.pause).toBeCloseTo(2/1.2);
});
