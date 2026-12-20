import {WEAPON_FLAG,type NativeWeaponInfo} from '../weapons/weaponData';
export interface NpcGunState {time:number;rounds:number;reload:number;active:boolean;
 /** CTaskSimpleGunControl: the rounds left in the burst, and the seconds until the next one (m_nextAtkTimeMs). */
 burstLeft?:number;burstFired?:boolean;pause?:number;
 /** Seconds into the current 30 fps frame, for a continuous-fire weapon's shot a frame. */
 frameClock?:number}
/** DEFAULT_GUN_ATTACK_PERIOD (0x8D2E78), a value in the executable the reference does not carry: 2000 ms in the iOS
 * one (0x100652e78, read by CTaskSimpleGunControl::ProcessPed at 0x1003b025c). */
export const GUN_ATTACK_PERIOD_MS=2000;
/** CTaskSimpleGunControl's burst: min(4 × the ped's shooting rate / 30, the clip) less 0 or 1, at least 1. */
export function npcBurstLength(clip:number,shootingRate:number,random:()=>number=Math.random){
 let n=clip;
 if(n>1&&shootingRate<100){n=Math.min(Math.trunc(4*shootingRate/30),n);n=Math.max(n-Math.floor(random()*2),1);}
 return n;
}
/** The pause before a burst: the attack period (twice it for projectiles) × 0.75 to 1.25 / (rate × 0.04), in seconds. */
export function npcBurstPause(projectile:boolean,shootingRate:number,random:()=>number=Math.random){
 return (projectile?2:1)*GUN_ATTACK_PERIOD_MS*(.75+random()*.5)/(Math.max(1,shootingRate)*.04)/1000;
}
/** Native weapon.dat fire marker and loop boundaries. With `burst` (a ped's CPed::m_nWeaponShootingRate, 40 unless set)
 * the gun fires in CTaskSimpleGunControl's bursts with a pause before each; without it, it fires every loop. */
export function stepNpcGun(state:NpcGunState,info:NativeWeaponInfo,reloadSeconds:number,dt:number,engaged:boolean,burst?:{rate:number;random?:()=>number},crouched=false){
 const loop=crouched&&(info.flags&WEAPON_FLAG.crouchFire)?info.loop2:info.loop;
 if(state.reload>0){state.reload=Math.max(0,state.reload-dt);state.active=false;state.time=0;if(!state.reload)state.rounds=info.clip;return false;}
 // The first engagement starts without a pending attack timer.
 if(!engaged){
  // Losing a firing line does not let the gun-control task skip its next-attack timer.
  if(burst&&state.burstFired)state.pause=npcBurstPause(info.fire==='projectile',burst.rate,burst.random);
  state.time=0;state.active=false;state.burstLeft=0;state.burstFired=false;
  if(state.pause!==undefined)state.pause=Math.max(0,state.pause-dt)||undefined;
  return false;
 }
 if(burst){
  state.pause??=0;
  if(state.pause>0){state.pause=Math.max(0,state.pause-dt);state.active=false;state.time=0;return false;}
  if(!state.burstLeft)state.burstLeft=npcBurstLength(info.clip,burst.rate,burst.random);
 }
 state.active=true;
 const before=state.time;state.time+=dt;
 let fired=before<=loop.fire&&state.time>loop.fire;
 if(state.time>=loop.end){
  state.time=loop.start+(state.time-loop.end);
  fired ||= loop.fire>=loop.start&&state.time>loop.fire;
 }
 // A continuous-fire weapon (bContinuosFire: the spray can, extinguisher and flamethrower) fires every game frame its
 // animation is past the fire point, as the player's does: Sweet's spray in SWEET1 fills the tag in the time the script
 // gives it.
 if(info.flags&WEAPON_FLAG.continuousFire){
  state.frameClock=(state.frameClock??0)+dt;
  const frame=state.frameClock>=1/30;if(frame)state.frameClock%=1/30;
  fired=frame&&state.time>=loop.fire;
 }
 if(!fired)return false;
 // An empty clip and the last shot of a burst can coincide. Both events end
 // the same burst, so draw the next attack time once and pause after reload.
 const empty=info.fire!=='camera'&&--state.rounds<=0;
 if(empty){state.reload=reloadSeconds;state.active=false;state.time=0;}
 if(burst){
  if(empty||--state.burstLeft!<=0){
   state.burstLeft=0;state.burstFired=false;state.active=false;state.time=0;
   state.pause=npcBurstPause(info.fire==='projectile',burst.rate,burst.random);
  }else state.burstFired=true;
 }
 return true;
}
/** CTaskSimpleUseGun's FIREBURST, separate from the rate-based GunControl bursts.
 * END_LEISURE stops queuing commands; an uninterrupted burst can finish. */
export function stepNpcCommandBurst(state:NpcGunState,command:{shotsLeft:number},info:NativeWeaponInfo,reloadSeconds:number,
 dt:number,canFire:boolean,requestsBurst:boolean,crouched=false){
 if(!canFire||state.reload>0&&!requestsBurst)command.shotsLeft=0;
 else if(!state.reload&&requestsBurst&&command.shotsLeft===0)command.shotsLeft=3;
 const fired=stepNpcGun(state,info,reloadSeconds,dt,canFire&&command.shotsLeft>0,undefined,crouched);
 if(fired)command.shotsLeft--;
 return fired;
}
/** The shotguns, whose shot takes no random end point (their pellets spread instead). */
export const SHOTGUN_TYPES:ReadonlySet<number>=new Set([25,26,27]);
/** CWeapon::FireInstantHit's line for a ped that is not the player, aiming at a target (the iOS executable's, at
 * 0x100494b6c; SA's is unreversed): the line runs from the muzzle through the target to the weapon's range, times
 * TargetWeaponRangeMultiplier (3 for a non-bike vehicle or a ped seated in or attached to one), and its end moves by
 * spread × (U(±0.2), U(±0.2), U(±0.1)) native units, spread being (100 − CPed::m_nWeaponAccuracy) over the weapon.dat
 * row's accuracy (none for a shotgun); against the player it is scaled by 0.8 + 0.3 × min(his speed, 0.33) / 0.33 (units
 * a frame). So the error is fixed at the range's end, an angle that does not grow with the target's distance, and the
 * shooter's own movement does not enter. Renderer axes in and out (native x, y, z are x, −z, y). */
export function npcShotEnd(start:{x:number;y:number;z:number},target:{x:number;y:number;z:number},info:{type:number;weaponRange:number;accuracy:number},accuracy:number,
 o:{targetIsPlayer?:boolean;targetSpeed?:number;rangeMultiplier?:number}={},random:()=>number=Math.random){
 const f=Math.fround,dx=target.x-start.x,dy=target.y-start.y,dz=target.z-start.z,length=Math.max(Math.sqrt(dx*dx+dy*dy+dz*dz),.01),reach=f(info.weaponRange*(o.rangeMultiplier??1));
 const end={x:start.x+dx/length*reach,y:start.y+dy/length*reach,z:start.z+dz/length*reach};
 let spread=SHOTGUN_TYPES.has(info.type)?0:f((100-accuracy)/info.accuracy);
 if(spread>0&&o.targetIsPlayer)spread=f(spread*(.8+.3*Math.min(o.targetSpeed??0,.33)/.33));
 if(spread>0){end.x+=spread*(random()*.4-.2);end.z-=spread*(random()*.4-.2);end.y+=spread*(random()*.2-.1);}
 return end;
}
/** SetUpPelletCol (iOS 0x100499000): a shotgun's pellets (eight for the SPAS 12, fifteen otherwise), the first down the
 * line and each other at a random angle and a distance from it of U(0.2, 1) × the depth, |hit − start| × 1.3 × the
 * spread rate (0.05 over the weapon's accuracy). */
export const shotgunPelletCount=(type:number)=>type===27?8:15;
export function shotgunPelletOffset(depth:number,random:()=>number=Math.random){
 const angle=random()*2*Math.PI-Math.PI,r=.2*depth+random()*.8*depth;
 return {across:Math.cos(angle)*r,up:Math.sin(angle)*r};
}

type Position={x:number;y:number;z:number};
export type ShotTarget='player'|'bike'|'vehicle'|'ped'|'point';
/** CWeapon::TargetWeaponRangeMultiplier and FireInstantHit. Only a player target
 * receives player movement spread. A nearby pedestrian or coordinate never does. */
export function npcTargetOptions(target:ShotTarget,playerSpeed=0,inNonBike=false){
 return {targetIsPlayer:target==='player',targetSpeed:playerSpeed,
  rangeMultiplier:target==='vehicle'||target==='player'&&inNonBike?3:1};
}

/** CTaskComplexKillPedOnFootArmed::CreateFirstSubTask and ControlSubTask.
 * Use actor origins for range and the intended victim's motion for closing speed.
 * A stationary order still obeys the outer firing range. */
export function armedAttack(shooting:boolean,secondsSinceShot:number,range:number,stationary:boolean,
 origin:Position,heading:number,target:{position:Position;previous:Position}){
 const q=target.position,x=q.x-origin.x,y=q.y-origin.y,z=q.z-origin.z;
 const d2=x*x+y*y+z*z,r2=range*range;
 if(d2>=r2)return false;
 if(stationary)return true;
 if(shooting)return d2<r2/4||secondsSinceShot<2;
 if(d2<=r2/16)return true;
 if(d2>r2/4)return false;
 return secondsSinceShot>=2||(q.x-target.previous.x)*Math.sin(heading)+(q.z-target.previous.z)*Math.cos(heading)<0;
}
