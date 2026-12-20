import type {EntryExit} from '../world/nativeEntryExits';
import {requireAsset} from '../assets/binary';
import type {ScriptGroundPosition} from './fixedGround';
import {ScmEntityPool} from './ScmEntityPool';
/* The peds a script creates, held for a browser whose spawning is asynchronous.
 *
 * CPopulation::AddPed builds the ped inside the command, so CREATE_CHAR's very next instruction can set its
 * health, its accuracy and where it stands. The browser has to load the model first, so ScmEntityPool carries
 * the handle across that gap and everything the script says meanwhile is run on the ped when it arrives. What
 * is here is the part that is a ped's: where it stands, which way it faces, how much health it has, and the
 * protections SET_CHAR_PROOFS grants. */
export interface ScmPedProofs{bullet:boolean;fire:boolean;explosion:boolean;collision:boolean;melee:boolean}
export interface ScriptPedPlacement extends ScriptGroundPosition{
 /** The script provided a model origin. Preserve that pose until movement can resolve any overlap. */
 recoverFromOverlap?:true;
}
export interface ScmPedPoolHost<Ped>{
 currentArea?():number;
 areaOf?(ped:Ped):number|undefined;
 setArea?(ped:Ped,area:number):void;
 /** Build the ped the script asked for, or nothing when it cannot be made. */
 spawn(pedType:number,model:number|string,position:{x:number;y:number;z:number},leaving?:Ped):Promise<Ped|undefined>;
 /** CPopulation::AddPedInCar: the ped is made in a seat of a car rather than on the ground, so it never walks
  * and answers for where it is from the car it rides. */
 spawnInCar(pedType:number,model:number|string,vehicle:number,seat:number|'driver'):Promise<Ped|undefined>;
 /** Change seats on an existing body. Undefined delegates to the host's normal seat construction. */
 reseat?(ped:Ped,seat:number|'driver'):boolean|undefined;
 /** A scripted driver takes or releases the seat in command order, even while the ped model is loading. */
 scriptDriverChanged?(vehicle:number,present:boolean):void;
 /** The same, with the occupation the game would have chosen for that car, which is what the random forms ask. */
 spawnRandomInCar(vehicle:number,seat:number|'driver'):Promise<Ped|undefined>;
 /** CPed::AttachPedToEntity: the ped rides on the car at an offset in the car's own axes rather than in a seat. */
 spawnOnCar(pedType:number,model:number|string,vehicle:number,offset:{x:number;y:number;z:number},turret?:number):Promise<Ped|undefined>;
 /** Place the ped's feet, with any pending ground lookup kept across model loading. */
 place(ped:Ped,position:ScriptPedPlacement):void;
 setHeading(ped:Ped,degrees:number):void;
 positionOf(ped:Ped):{x:number;y:number;z:number};
 headingOf(ped:Ped):number;
 healthOf(ped:Ped):number;
 setHealth(ped:Ped,health:number):void;
 armourOf?(ped:Ped):number|undefined;
 setArmour?(ped:Ped,armour:number):void;
 kill(ped:Ped,drowning?:boolean):void;
 setAccuracy(ped:Ped,accuracy:number):void;
 /** CPed::m_nWeaponShootingRate. */
 setShootingRate?(ped:Ped,rate:number):void;
 setInvulnerable(ped:Ped,enabled:boolean):void;
 /** CPed::m_nAnimGroup and SetMoveAnim (SET_ANIM_GROUP_FOR_CHAR): the named walkcycle's moves; false for a name the
  * browser has no walkcycle for. */
 setAnimGroup?(ped:Ped,group:string):boolean;
 setProofs(ped:Ped,proofs:ScmPedProofs):void;
 /** CPed::GiveWeapon on a body built again (in or out of a car): the weapon the ped held. */
 giveWeapon?(ped:Ped,weaponType:number,ammo:number):void;
 weaponOf?(ped:Ped):{type:number;ammo:number}|undefined;
 /** The rest of CPed the browser holds on the body, read off the old one and handed to the one built again: its
  * m_acquaintance (SET_CHAR_RELATIONSHIP's edits) and its decision maker. */
 carried?(ped:Ped):unknown;
 carry?(ped:Ped,carried:unknown):void;
 /** Whether the browser still holds it, and how to let it go. */
 aliveOf(ped:Ped):boolean;
 remove(ped:Ped):void;
 /** CTheScripts::CleanUpThisPed: the ped goes back to being the population manager's to remove. */
 release(ped:Ped,keepTask?:boolean):void;
}
/** What the script said about a ped, which answers for it until the browser has built one. */
interface ScriptPed{pedType:number;model?:number|string;position:{x:number;y:number;z:number};heading:number;health:number;maxHealth:number;dead:boolean;
 /** The handle outlives both the walking model and its replacement in a vehicle. */
 area?:number;
 door?:EntryExit;
 /** The car the ped rides in, once a script has put it in one. */
 ride?:{vehicle:number;seat:number|'driver';offset?:{x:number;y:number;z:number}};
 /** CPed::m_fArmour, which ADD_ARMOUR_TO_CHAR raises. */
 armour?:number;
 /** The anim group SET_ANIM_GROUP_FOR_CHAR named, which the ped keeps when it is built again (out of a car). */
 animGroup?:string;
 /** CPed::bKeepTasksAfterCleanUp (SET_CHAR_KEEP_TASK). */
 keepTask?:boolean;
 /** What the script set on the ped that the browser keeps on its body, so that the body built when the ped gets in or
  * out of a car carries it on: CPed is one object in SA, in its car or out of it. */
 accuracy?:number;shootingRate?:number;invulnerable?:boolean;proofs?:ScmPedProofs;
 /** The weapon GIVE_WEAPON_TO_CHAR gave it (a browser ped carries one), which it still holds out of the car. */
 weapon?:{type:number;ammo:number;holstered?:boolean};
 /** Body state waiting for the latest seat or foot model to arrive. */
 carried?:unknown;
}
/** ePedType, of which only these two are female. */
const PED_TYPE_CIVMALE=4,PED_TYPE_CIVFEMALE=5,PED_TYPE_PROSTITUTE=22;
/** CPed's starting health, which SET_CHAR_HEALTH raises the maximum along with. */
const DEFAULT_PED_HEALTH=100;
export class ScmPedPool<Ped>{
 private readonly pool:ScmEntityPool<Ped>;
 private readonly said=new Map<number,ScriptPed>();
 private readonly borrowed=new Set<number>();
 private readonly retiredBodies=new WeakMap<object,number>();
 constructor(private readonly host:ScmPedPoolHost<Ped>,first=1){this.pool=new ScmEntityPool(host,first);}
 get count(){return this.pool.count;}
 /** The handles the script holds, in the order it was given them. */
 get handles(){return this.pool.handles;}
 /** CREATE_CHAR and its random forms: the handle comes back at once and the ped follows. */
 create(pedType:number,model:number|string,position:{x:number;y:number;z:number}){
  requireAsset([position.x,position.y,position.z].every(Number.isFinite),'Invalid script ped placement.');
  // CREATE_CHAR in a shop (e.g. JFUD) relies on the current interior. Snapshot
  // it now, before model streaming or a later SET_AREA_VISIBLE changes it.
  const area=this.host.currentArea?.()??0;
  const handle=this.pool.create(()=>this.host.spawn(pedType,model,{...position}));
  this.said.set(handle,{pedType,model,position:{...position},heading:0,health:DEFAULT_PED_HEALTH,maxHealth:DEFAULT_PED_HEALTH,dead:false});
  if(area!==0)this.setArea(handle,area);
  return handle;
 }
 /** A street ped a script took for its own (GET_RANDOM_CHAR_IN_ZONE: the pool hands out a reference to a ped that
  * already exists, and the ped becomes PED_MISSION). */
 adopt(ped:Ped,pedType:number,model:number|string|undefined,position:{x:number;y:number;z:number},heading:number,health=DEFAULT_PED_HEALTH){
  // CPools::GetPedRef: one reference per ped, so a ped the script already holds (a brain's ped picked again, as a
  // BIKDRUG dealer picks himself as his own buyer) keeps the handle it has.
  const known=this.pool.handleOf(ped);if(known!==undefined&&this.pool.exists(known))return known;
  const handle=this.pool.adopt(ped);
  this.said.set(handle,{pedType,model,position:{...position},heading,health,maxHealth:Math.max(health,DEFAULT_PED_HEALTH),dead:false});
  return handle;
 }
 /** GET_DRIVER_OF_CAR names an existing occupant without taking over population ownership. */
 borrowDriver(ped:Ped,pedType:number,model:number|string,vehicle:number){
  const known=this.pool.handleOf(ped);
  if(known!==undefined&&this.pool.exists(known))return known;
  for(const handle of this.borrowed){
   if(this.pool.exists(handle))continue;
   this.pool.forget(handle);this.said.delete(handle);this.borrowed.delete(handle);
  }
  const handle=this.adopt(ped,pedType,model,this.host.positionOf(ped),this.host.headingOf(ped),this.host.healthOf(ped));
  this.word(handle).ride={vehicle,seat:'driver'};
  this.borrowed.add(handle);
  return handle;
 }
 /** A population occupant's exit builds a new body. Keep the script reference through the native reaction. */
 leavePopulationSeat(handle:number,at:{x:number;y:number;z:number},spawn:()=>Promise<Ped|undefined>){
  const said=this.said.get(handle);
  if(!this.borrowed.has(handle)||!said)return false;
  said.ride=undefined;said.position={...at};
  this.rebuild(handle,said,spawn,undefined,false);
  return true;
 }
 /** A population occupant has left the seat while the exit animation still owns his body. */
 beginPopulationExit(handle:number){
  const said=this.said.get(handle);
  if(said&&this.borrowed.has(handle))said.ride=undefined;
 }
 /** An existing street officer at the door becomes a population occupant with the same script handle. */
 beginPopulationEntry(handle:number,occupant:Ped){
  const said=this.said.get(handle);if(!said)return;
  this.borrowed.add(handle);
  this.rebuild(handle,said,()=>Promise.resolve(occupant),undefined,false);
 }
 /** The entry animation finishes and the vehicle's seat takes this occupant. */
 seatPopulationPed(handle:number,vehicle:number,seat:number|'driver'){
  const said=this.said.get(handle);
  if(said&&this.borrowed.has(handle))said.ride={vehicle,seat};
 }
 private storedArea(handle:number){
  const said=this.word(handle);
  return this.pool.read(handle,ped=>this.host.areaOf?.(ped)??said.area,()=>said.area);
 }
 areaOf(handle:number){return this.storedArea(handle)??0;}
 setArea(handle:number,area:number){
  this.word(handle).area=area;
  this.pool.apply(handle,ped=>this.host.setArea?.(ped,area));
 }
 entryExitOf(handle:number){return this.word(handle).door;}
 setEntryExit(handle:number,door:EntryExit|undefined,area:number){
  this.word(handle).door=door;
  this.setArea(handle,area);
 }
 /** The model the script made the ped with, or the one an adopted ped has. */
 modelOf(handle:number){return this.word(handle).model;}
 /** CREATE_CHAR_INSIDE_CAR and its random forms: a handle for a ped that starts in a seat. */
 createInCar(pedType:number,model:number|string,vehicle:number,seat:number|'driver'){
  const handle=this.pool.create(()=>this.host.spawnInCar(pedType,model,vehicle,seat));
  const said:ScriptPed={pedType,model,position:{x:0,y:0,z:0},heading:0,health:DEFAULT_PED_HEALTH,maxHealth:DEFAULT_PED_HEALTH,dead:false};
  this.said.set(handle,said);this.setRide(handle,said,{vehicle,seat});
  return handle;
 }
 /** A ped the game makes attached to a car (CCarGenerator's hot-dog vendor, CPed::AttachPedToEntity): a handle for one
  * that starts on the car at the offset. */
 createOnCar(pedType:number,model:number|string,vehicle:number,offset:{x:number;y:number;z:number},turret?:number){
  const handle=this.pool.create(()=>this.host.spawnOnCar(pedType,model,vehicle,{...offset},turret));
  this.said.set(handle,{pedType,model,position:{x:0,y:0,z:0},heading:0,health:DEFAULT_PED_HEALTH,
   maxHealth:DEFAULT_PED_HEALTH,dead:false,ride:{vehicle,seat:0,offset:{...offset}}});
  return handle;
 }
 /** CREATE_RANDOM_CHAR_AS_DRIVER and AS_PASSENGER: the game picks the occupation. */
 createRandomInCar(vehicle:number,seat:number|'driver'){
  const handle=this.pool.create(()=>this.host.spawnRandomInCar(vehicle,seat));
  const said:ScriptPed={pedType:PED_TYPE_CIVMALE,position:{x:0,y:0,z:0},heading:0,health:DEFAULT_PED_HEALTH,maxHealth:DEFAULT_PED_HEALTH,dead:false};
  this.said.set(handle,said);this.setRide(handle,said,{vehicle,seat});
  return handle;
 }
 private setRide(handle:number,said:ScriptPed,ride:ScriptPed['ride']){
  const previous=said.ride?.seat==='driver'?said.ride.vehicle:undefined;
  said.ride=ride;
  if(!this.host.scriptDriverChanged)return;
  const current=ride?.seat==='driver'?ride.vehicle:undefined;
  if(previous!==undefined&&previous!==current&&!this.seatTaken(previous,'driver'))this.host.scriptDriverChanged(previous,false);
  if(current===undefined)return;
  this.host.scriptDriverChanged(current,true);
  if(!this.pool.settled(handle))void this.pool.whenSettled(handle).then(ped=>{
   if(ped===undefined&&this.said.get(handle)===said&&said.ride===ride)this.setRide(handle,said,undefined);
  });
 }
 /** TASK_WARP_CHAR_INTO_CAR: the ped stops walking and rides, keeping the handle the script already holds. */
 warpIntoCar(handle:number,vehicle:number,seat:number|'driver'){
  const said=this.said.get(handle);if(!said)return;
  this.rebuild(handle,said,()=>this.host.spawnInCar(said.pedType,said.model??PED_TYPE_CIVMALE,vehicle,seat));
  this.setRide(handle,said,{vehicle,seat});
 }
 /** The shuffle changes the seat on the same ped and vehicle. */
 reseat(handle:number,seat:number|'driver'){
  const said=this.said.get(handle),ride=said?.ride,ped=this.pool.entity(handle);
  if(!said||!ride||ride.offset||ped===undefined)return;
  const moved=this.host.reseat?.(ped,seat);
  if(moved===true)this.setRide(handle,said,{vehicle:ride.vehicle,seat});
  else if(moved===undefined)this.warpIntoCar(handle,ride.vehicle,seat);
 }
 /** ATTACH_PED_TO_CAR: the ped leaves the ground and rides on the car at the offset the script names. */
 attachToCar(handle:number,vehicle:number,offset:{x:number;y:number;z:number}){
  const said=this.said.get(handle);if(!said)return;
  requireAsset([offset.x,offset.y,offset.z].every(Number.isFinite),'Invalid script ped attachment.');
  this.setRide(handle,said,{vehicle,seat:0,offset:{...offset}});
  this.rebuild(handle,said,()=>this.host.spawnOnCar(said.pedType,said.model??PED_TYPE_CIVMALE,vehicle,{...offset}));
 }
 /** DETACH_PED_FROM_CAR: the ped is back on the ground where the car had it, and walks again. */
 detachFromCar(handle:number,at:{x:number;y:number;z:number},then?:(ped:Ped)=>void,occupantModel?:number|string){
  const said=this.said.get(handle);if(!said||!said.ride)return;
  const leaving=this.pool.entity(handle);
  said.model??=occupantModel;
  this.setRide(handle,said,undefined);said.position={...at};
  this.rebuild(handle,said,()=>this.host.spawn(said.pedType,said.model??PED_TYPE_CIVMALE,{...at},leaving),then);
 }
 /** The car a ped rides in, or nothing while it is on foot. */
 rideOf(handle:number){return this.said.get(handle)?.ride;}
 /** Whether a live script ped sits in a car's seat (a number, or the driver's). */
 seatTaken(vehicle:number,seat:number|'driver'){
  for(const [handle,said] of this.said)if(said.ride&&!said.ride.offset&&said.ride.vehicle===vehicle&&said.ride.seat===seat&&this.pool.exists(handle)&&!said.dead)return true;
  return false;
 }
 /** CVehicle::m_pDriver among the script's peds: the live one in the car's driving seat. */
 driverOf(vehicle:number){return this.occupantOf(vehicle,'driver');}
 /** The live script ped in a seat of a car: the driver's, or a passenger seat (0 front right, 1 and 2 the rear). */
 occupantOf(vehicle:number,seat:number|'driver'){
  for(const [handle,said] of this.said)if(said.ride&&!said.ride.offset&&said.ride.vehicle===vehicle&&said.ride.seat===seat&&this.pool.exists(handle)&&!said.dead)return handle;
  return undefined;
 }
 /** The live script peds seated in a car, the driver among them (not the ones a script attached to it). */
 ridersOf(vehicle:number){
  const riders:number[]=[];
  for(const [handle,said] of this.said)if(said.ride&&!said.ride.offset&&said.ride.vehicle===vehicle&&this.pool.exists(handle)&&!said.dead)riders.push(handle);
  return riders;
 }
 /** The live script peds in a car's passenger seats. */
 passengersOf(vehicle:number){
  let count=0;
  for(const [handle,said] of this.said)if(said.ride&&!said.ride.offset&&said.ride.vehicle===vehicle&&said.ride.seat!=='driver'&&this.pool.exists(handle)&&!said.dead)count++;
  return count;
 }
 /** CPed::m_fArmour of a script ped: 0 until a script gives it some. */
 armourOf(handle:number){const said=this.word(handle);return this.pool.read(handle,ped=>this.host.armourOf?.(ped)??said.armour??0,()=>said.armour??0);}
 setArmour(handle:number,armour:number){this.word(handle).armour=armour;this.pool.apply(handle,ped=>this.host.setArmour?.(ped,armour));}
 private word(handle:number){const said=this.said.get(handle);requireAsset(said,'Script ped handle names nothing.');return said!;}
 exists(handle:number){return this.pool.exists(handle);}
 /** The browser's own ped, once it has built one. */
 entity(handle:number){return this.pool.entity(handle);}
 /** The handle that names that entity, or nothing when no handle does. */
 handleOf(entity:unknown){return this.pool.handleOf(entity as never);}
 /** Reclaim a missing body without calling back into an already disposed pedestrian. */
 forgetIfGone(handle:number){
  if(this.pool.exists(handle))return false;
  const said=this.said.get(handle);if(said)this.setRide(handle,said,undefined);
  this.pool.forget(handle);this.said.delete(handle);this.borrowed.delete(handle);return true;
 }
 /** A recorded attacker remains the same ped while its browser body is replaced. */
 damageSourceHandle(entity:unknown){
  if(!entity||typeof entity!=='object')return undefined;
  const handle=this.handleOf(entity)??this.retiredBodies.get(entity);
  return handle!==undefined&&this.exists(handle)?handle:undefined;
 }
 /** Whether the making has finished, whether or not it produced anything. */
 settledFor(handle:number){return this.pool.settled(handle);}
 /** GET_CHAR_PED_TYPE: the ePedType the script asked the ped to be, which is m_nPedType. */
 typeOf(handle:number){return this.word(handle).pedType;}
 /** IS_CHAR_MALE: !IsPedTypeFemale, which is every ePedType but PED_TYPE_CIVFEMALE and PED_TYPE_PROSTITUTE. */
 isMale(handle:number){const type=this.typeOf(handle);return type!==PED_TYPE_CIVFEMALE&&type!==PED_TYPE_PROSTITUTE;}
 /** CPed::IsStateDeadForScript. A handle that names no ped counts as dead. */
 isDead(handle:number){
  const said=this.said.get(handle);
  if(!said||!this.pool.exists(handle))return true;
  return this.pool.read(handle,ped=>this.host.healthOf(ped)<=0,()=>said.dead||said.health<=0);
 }
 /** GET_CHAR_COORDINATES: where the ped is once it exists, and what the script last set until then. */
 positionOf(handle:number){const said=this.word(handle);return this.pool.read(handle,ped=>this.host.positionOf(ped),()=>({...said.position}));}
 headingOf(handle:number){const said=this.word(handle);return this.pool.read(handle,ped=>this.host.headingOf(ped),()=>said.heading);}
 healthOf(handle:number){const said=this.word(handle);return this.pool.read(handle,ped=>this.host.healthOf(ped),()=>said.dead?0:said.health);}
 setPosition(handle:number,position:ScriptPedPlacement,originHeight=0){
  const said=this.said.get(handle);if(!said)return;
  requireAsset([position.x,position.y,position.z].every(Number.isFinite),'Invalid script ped position.');
  // A coordinate query during loading returns the ped origin, while the scene host places its feet.
  const feet={...position};
  said.position={x:feet.x,y:feet.y,z:feet.z+originHeight};
  this.pool.apply(handle,ped=>{this.host.place(ped,feet);});
 }
 setHeading(handle:number,degrees:number){
  const said=this.said.get(handle);if(!said)return;
  requireAsset(Number.isFinite(degrees),'Invalid script ped heading.');
  said.heading=degrees;
  this.pool.apply(handle,ped=>{this.host.setHeading(ped,said.heading);});
 }
 /** SET_CHAR_MAX_HEALTH: m_fMaxHealth, which the health command reads before it raises its own. */
 setMaxHealth(handle:number,health:number){const said=this.said.get(handle);if(said)said.maxHealth=health;}
 maxHealthOf(handle:number){return this.word(handle).maxHealth;}
 /** SET_CHAR_HEALTH: no health kills the ped rather than setting the field, and a ped still carrying the
  * default maximum of a hundred takes the new health as its maximum along with it. */
 setHealth(handle:number,health:number){
  const said=this.said.get(handle);if(!said)return;
  if(health<=0){this.kill(handle);return;}
  said.health=health;said.dead=false;
  if(said.maxHealth===DEFAULT_PED_HEALTH)said.maxHealth=health;
  this.pool.apply(handle,ped=>{this.host.setHealth(ped,health);});
 }
 /** A submerged vehicle drains health directly and starts the drowning death task on a lethal tick. */
 drownInVehicle(handle:number,amount:number){
  const said=this.said.get(handle);if(!said||!(amount>0))return;
  const health=this.healthOf(handle)-amount;
  if(health<=0){this.kill(handle,true);return;}
  said.health=health;
  this.pool.apply(handle,ped=>{this.host.setHealth(ped,health);});
 }
 kill(handle:number,drowning?:boolean){
  const said=this.said.get(handle);if(!said)return;
  said.dead=true;said.health=0;
  this.pool.apply(handle,ped=>{this.host.kill(ped,drowning);});
 }
 /** The ped's body built again (into a car, onto one, or out on foot), with the health it has now and what the
  * script set on it. */
 private rebuild(handle:number,said:ScriptPed,spawn:()=>Promise<Ped|undefined>,then?:(ped:Ped)=>void,restoreVitals=true){
  const previous=this.pool.entity(handle);
  if(previous&&typeof previous==='object')this.retiredBodies.set(previous,handle);
  if(previous!==undefined)said.carried=this.host.carried?.(previous);
  const health=this.pool.read(handle,ped=>this.host.healthOf(ped),()=>said.health);
  said.health=health;
  said.dead=health<=0;
  said.armour=this.armourOf(handle);
  said.area=this.storedArea(handle);
  if(this.host.weaponOf&&!said.weapon?.holstered)said.weapon=this.pool.read(handle,this.host.weaponOf,()=>said.weapon);
  this.pool.replace(handle,spawn);
  this.pool.apply(handle,ped=>{
   if(said.area!==undefined)this.host.setArea?.(ped,said.area);
   if(said.carried!==undefined){this.host.carry?.(ped,said.carried);said.carried=undefined;}
   if(restoreVitals){
    this.host.setHealth(ped,said.dead?0:said.health);
    if(said.armour!==undefined)this.host.setArmour?.(ped,said.armour);
   }
   if(said.accuracy!==undefined)this.host.setAccuracy(ped,said.accuracy);
   if(said.shootingRate!==undefined)this.host.setShootingRate?.(ped,said.shootingRate);
   if(said.invulnerable!==undefined)this.host.setInvulnerable(ped,said.invulnerable);
   if(said.proofs)this.host.setProofs(ped,said.proofs);
   if(said.animGroup)this.host.setAnimGroup?.(ped,said.animGroup);
   if(said.weapon&&!said.weapon.holstered)this.host.giveWeapon?.(ped,said.weapon.type,said.weapon.ammo);
   then?.(ped);
  });
 }
 /** GIVE_WEAPON_TO_CHAR, kept for the body built when the ped gets in or out of a car (SWEET1's Sweet takes his spray
  * can into the car and sprays with it once out). */
 setWeapon(handle:number,weaponType:number,ammo:number,holstered=false){
  const said=this.said.get(handle);
  if(said)said.weapon=holstered?{type:weaponType,ammo,holstered}:{type:weaponType,ammo};
 }
 /** The weapon the script last gave the ped, which it holds in a car as out of it. */
 weaponOf(handle:number){return this.said.get(handle)?.weapon;}
 /** REMOVE_WEAPON_FROM_CHAR (that weapon only) and REMOVE_ALL_CHAR_WEAPONS (none given). */
 clearWeapon(handle:number,weaponType?:number){const said=this.said.get(handle);if(said?.weapon&&(weaponType===undefined||said.weapon.type===weaponType))said.weapon=undefined;}
 setAccuracy(handle:number,accuracy:number){const said=this.said.get(handle);if(said)said.accuracy=accuracy;this.pool.apply(handle,ped=>{this.host.setAccuracy(ped,accuracy);});}
 /** SET_CHAR_SHOOT_RATE: the rate is a byte (m_nWeaponShootingRate is a uint8). */
 setShootingRate(handle:number,rate:number){const said=this.said.get(handle);if(said)said.shootingRate=rate&0xff;this.pool.apply(handle,ped=>{this.host.setShootingRate?.(ped,rate&0xff);});}
 setInvulnerable(handle:number,enabled:boolean){const said=this.said.get(handle);if(said)said.invulnerable=enabled;this.pool.apply(handle,ped=>{this.host.setInvulnerable(ped,enabled);});}
 /** SET_CHAR_KEEP_TASK: whether the ped keeps its task when the script lets it go. */
 setKeepTask(handle:number,keep:boolean){const said=this.said.get(handle);if(said)said.keepTask=keep;}
 /** SET_ANIM_GROUP_FOR_CHAR, now or once the ped is built. */
 setAnimGroup(handle:number,group:string){
  const said=this.said.get(handle);if(said)said.animGroup=group;
  this.pool.apply(handle,ped=>{this.host.setAnimGroup?.(ped,group);});
 }
 setProofs(handle:number,proofs:ScmPedProofs){const said=this.said.get(handle);if(said)said.proofs={...proofs};this.pool.apply(handle,ped=>{this.host.setProofs(ped,proofs);});}
 /** DELETE_CHAR: the ped goes now if it is here, and is refused on arrival if it is not. */
 delete(handle:number){
  const said=this.said.get(handle);if(said)this.setRide(handle,said,undefined);
  this.pool.delete(handle);this.said.delete(handle);this.borrowed.delete(handle);
 }
 /** MARK_CHAR_AS_NO_LONGER_NEEDED: the ped stays for the streamer to reclaim and the script lets go of it. */
 markNoLongerNeeded(handle:number){
  if(this.forgetIfGone(handle))return;
  const keepTask=!!this.said.get(handle)?.keepTask;
  this.pool.apply(handle,ped=>{this.host.release(ped,keepTask);});
  this.pool.markNoLongerNeeded(handle);this.said.delete(handle);this.borrowed.delete(handle);
 }
}
