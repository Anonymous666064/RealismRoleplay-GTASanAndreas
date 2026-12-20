import {expect,test} from 'vitest';
import {readFileSync} from 'node:fs';
import {copGunProfile} from '../src/ped/nativeCopVitals';
import {armedAttack,npcShotEnd,npcTargetOptions} from '../src/simulation/npcGun';
import {nativeWeaponInfo,readWeaponData} from '../src/weapons/weaponData';
import {WorldPedestrians} from '../src/simulation/WorldPedestrians';

const origin={x:0,y:0,z:0};
test('the intended victim closing on the attacker interrupts the two second wait',()=>{
 const attack=(z:number,previous:number,seconds:number,shooting=false,stationary=false)=>
  armedAttack(shooting,seconds,30,stationary,origin,0,{position:{...origin,z},previous:{...origin,z:previous}});
 expect(attack(12,11,1)).toBe(false);
 expect(attack(12,13,1)).toBe(true);
 expect(attack(12,11,2)).toBe(true);
 expect(attack(7.5,7,0)).toBe(true);
 expect(attack(16,17,3)).toBe(false);
 expect(attack(16,17,1,true)).toBe(true);
 expect(attack(16,17,2,true)).toBe(false);
 expect(attack(16,17,2,true,true)).toBe(true);
 expect(attack(30,31,0,false,true)).toBe(false);
});

test('officers have independent weapon accuracy, burst rate and baton ownership',()=>{
 expect(['lapd1','csher','SWAT','FBI','army'].map(name=>Object.values(copGunProfile(name)))).toEqual([
  [60,30,true],[60,30,true],[68,70,false],[76,60,false],[84,80,false]]);
});

test('movement and vehicle range are attached to the target, independent of player proximity',()=>{
 const world=Object.assign(Object.create(WorldPedestrians.prototype),{playerRide:()=>({bike:true,body:{linvel:()=>({x:3,y:4,z:0})}})});
 expect(world.shotOptions('player')).toEqual({targetIsPlayer:true,targetSpeed:.1,rangeMultiplier:1});
 world.playerRide=()=>({bike:false,body:{linvel:()=>origin}});
 expect(world.shotOptions('player').rangeMultiplier).toBe(3);
 for(const key of ['point','ped','bike'])expect(world.shotOptions(key)).toEqual({targetIsPlayer:false,targetSpeed:0,rangeMultiplier:1});
 expect(world.shotOptions('vehicle')).toEqual({targetIsPlayer:false,targetSpeed:0,rangeMultiplier:3});
});

test('fixed pistol rays disperse with distance, movement and officer skill',()=>{
 const data=readWeaponData(readFileSync('public/play/world/files/data/weapon.dat','utf8'));
 const pistol=nativeWeaponInfo(data,22,1)!;
 // Intersect the same torso-sized rectangle at different depths. This tests
 // the spread distribution alone, independent of animation and cover.
 function hits(z:number,model:string,speed:number){
  let seed=1234,hits=0;
  const draw=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  for(let i=0;i<4096;i++){
   const end=npcShotEnd(origin,{...origin,z},pistol,copGunProfile(model).accuracy,npcTargetOptions('player',speed),draw);
   if(Math.abs(end.x*z/end.z)<.3&&Math.abs(end.y*z/end.z)<.6)hits++;
  }
  return hits;
 }
 const standard=hits(10,'lapd1',0);
 expect(standard).toBeGreaterThan(0);
 expect(standard).toBeLessThan(hits(4,'lapd1',0));
 expect(standard).toBeGreaterThan(hits(10,'lapd1',.33));
 expect(standard).toBeLessThan(hits(10,'army',0));
 expect(hits(10,'army',0)).toBeLessThan(4096);
});
