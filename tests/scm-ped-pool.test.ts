import {describe,expect,test} from 'vitest';
import {ScmPedPool,type ScmPedPoolHost} from '../src/simulation/ScmPedPool';

/** A ped the fake browser holds, with everything the script can say about one. */
interface FakePed {area?:number;id:number;position:{x:number;y:number;z:number};heading:number;health:number;armour?:number;accuracy:number;shootingRate?:number;
 invulnerable:boolean;proofs:string[];alive:boolean;scripted:boolean;animGroup?:string;weapon?:{type:number;ammo:number};kept?:unknown}
/** A host whose spawning finishes only when the test says so, which is what the browser's really does. */
function pool(options:{currentArea?:()=>number;fails?:boolean;scriptDriverChanged?:ScmPedPoolHost<FakePed>['scriptDriverChanged']}={}){
 let nextId=1;
 const spawned:FakePed[]=[];
 const pending:(()=>void)[]=[];
 const host:ScmPedPoolHost<FakePed>={
  currentArea:options.currentArea,areaOf:ped=>ped.area,setArea:(ped,area)=>{ped.area=area;},
  scriptDriverChanged:options.scriptDriverChanged,
  spawn:(_type,_model,position)=>new Promise(resolve=>{
   pending.push(()=>{
    if(options.fails){resolve(undefined);return;}
    const ped:FakePed={id:nextId++,position:{...position},heading:0,health:100,accuracy:60,invulnerable:false,
     proofs:[],alive:true,scripted:true};
    spawned.push(ped);resolve(ped);
   });
  }),
  spawnRandomInCar:(vehicle,seat)=>host.spawnInCar(4,'random',vehicle,seat),
  spawnOnCar:(type,model,vehicle)=>host.spawnInCar(type,model,vehicle,0),
  spawnInCar:(_type,_model,_vehicle,_seat)=>new Promise(resolve=>{
   pending.push(()=>{
    if(options.fails){resolve(undefined);return;}
    const ped:FakePed={id:nextId++,position:{x:0,y:0,z:0},heading:0,health:100,accuracy:60,invulnerable:false,
     proofs:[],alive:true,scripted:true};
    spawned.push(ped);resolve(ped);
   });
  }),
  place:(ped,position)=>{ped.position={...position};},
  setHeading:(ped,degrees)=>{ped.heading=degrees;},
  positionOf:ped=>ped.position,
  headingOf:ped=>ped.heading,
  healthOf:ped=>ped.health,
  setHealth:(ped,health)=>{ped.health=health;},
  armourOf:ped=>ped.armour??0,
  setArmour:(ped,armour)=>{ped.armour=armour;},
  kill:ped=>{ped.health=0;},
  setAccuracy:(ped,accuracy)=>{ped.accuracy=accuracy;},
  setShootingRate:(ped,rate)=>{ped.shootingRate=rate;},
  setInvulnerable:(ped,enabled)=>{ped.invulnerable=enabled;},
  setAnimGroup:(ped,group)=>{ped.animGroup=group;return true;},
  giveWeapon:(ped,type,ammo)=>{ped.weapon={type,ammo};},
  weaponOf:ped=>ped.weapon,
  carried:ped=>ped.kept,
  carry:(ped,kept)=>{ped.kept=kept;},
  setProofs:(ped,proofs)=>{ped.proofs=Object.entries(proofs).filter(([,on])=>on).map(([name])=>name);},
  aliveOf:ped=>ped.alive,
  remove:ped=>{ped.alive=false;},
  release:ped=>{ped.scripted=false;},
 };
 return {pool:new ScmPedPool(host),spawned,settle:async(newestFirst=false)=>{
  const queued=pending.splice(0);
  for(const run of newestFirst?queued.reverse():queued)run();
  await Promise.resolve();await Promise.resolve();
 }};
}

describe('the peds a script creates before the browser can load them',()=>{
 test('driver changes follow script order when two bodies finish loading in reverse order',async()=>{
  const seats:[number,boolean][]=[];
  const {pool:peds,settle}=pool({scriptDriverChanged:(vehicle,present)=>seats.push([vehicle,present])});
  const handle=peds.createInCar(24,210,9,'driver');
  peds.warpIntoCar(handle,10,'driver');
  peds.delete(handle);
  expect(seats).toEqual([[9,true],[9,false],[10,true],[10,false]]);
  await settle(true);
  expect(seats).toEqual([[9,true],[9,false],[10,true],[10,false]]);
 });
 test('a failed driver spawn releases its reserved seat',async()=>{
  const seats:[number,boolean][]=[];
  const {pool:peds,settle}=pool({fails:true,scriptDriverChanged:(vehicle,present)=>seats.push([vehicle,present])});
  const handle=peds.createInCar(24,210,9,'driver');
  expect(seats).toEqual([[9,true]]);
  await settle();await Promise.resolve();
  expect(peds.exists(handle)).toBe(false);
  expect(seats).toEqual([[9,true],[9,false]]);
  peds.markNoLongerNeeded(handle);
  expect(peds.count).toBe(0);
  expect(seats).toEqual([[9,true],[9,false]]);
 });
 test('cleanup forgets a streamed-out driver without handing its disposed body back to the host',async()=>{
  const seats:[number,boolean][]=[];
  const {pool:peds,settle}=pool({scriptDriverChanged:(vehicle,present)=>seats.push([vehicle,present])});
  const handle=peds.createInCar(24,210,9,'driver');
  await settle();
  const driver=peds.entity(handle)!;
  driver.alive=false;
  peds.markNoLongerNeeded(handle);
  peds.markNoLongerNeeded(handle);
  expect(seats).toEqual([[9,true],[9,false]]);
  expect(driver.scripted).toBe(true);
  expect(peds.handleOf(driver)).toBeUndefined();
  expect(peds.count).toBe(0);
 });
 test('damage references still name the attacker when its body is replaced, until its script handle is released',async()=>{
  const {pool:peds,settle}=pool(),handle=peds.create(4,'MALE01',{x:1,y:2,z:3});
  await settle();
  const onFoot=peds.entity(handle)!;
  expect(peds.damageSourceHandle(onFoot)).toBe(handle);
  peds.warpIntoCar(handle,9,'driver');
  expect(peds.handleOf(onFoot)).toBeUndefined();
  expect(peds.damageSourceHandle(onFoot)).toBe(handle);
  await settle();
  const seated=peds.entity(handle)!;
  peds.detachFromCar(handle,{x:4,y:5,z:6});
  await settle();
  expect(peds.damageSourceHandle(onFoot)).toBe(handle);
  expect(peds.damageSourceHandle(seated)).toBe(handle);
  peds.markNoLongerNeeded(handle);
  expect(peds.damageSourceHandle(onFoot)).toBeUndefined();
  expect(peds.damageSourceHandle(seated)).toBeUndefined();
 });
 test.each([false,true])('a rapid seat change keeps the newest body and its carried state (newest loads first: %s)',async newestFirst=>{
  const {pool:peds,settle,spawned}=pool(),handle=peds.create(4,'MALE01',{x:1,y:2,z:3});
  await settle();
  const original=peds.entity(handle)!;
  const carried={weaponDamage:28,attacker:{}};
  original.health=71;original.kept=carried;
  peds.warpIntoCar(handle,9,'driver');
  const destination={x:4,y:5,z:6},arrivals:FakePed[]=[];
  peds.detachFromCar(handle,destination,ped=>arrivals.push(ped));
  await settle(newestFirst);
  expect(peds.entity(handle)).toBe(arrivals[0]);
  expect(peds.entity(handle)).toMatchObject({health:71,position:destination,alive:true});
  expect(peds.entity(handle)?.kept).toBe(carried);
  expect(spawned.filter(ped=>ped.alive)).toEqual(arrivals);
  expect(peds.damageSourceHandle(original)).toBe(handle);
 });
 test('the creation area survives slow model loads, explicit moves and vehicle rebuilds',async()=>{
  let area=9;
  const {pool:peds,settle}=pool({currentArea:()=>area});
  const clerk=peds.create(4,'MALE01',{x:1,y:2,z:3}),visitor=peds.create(4,'MALE01',{x:4,y:5,z:6});
  area=0;
  expect(peds.areaOf(clerk)).toBe(9);
  peds.setArea(visitor,13);
  await settle(true);
  expect(peds.entity(clerk)?.area).toBe(9);
  expect(peds.entity(visitor)?.area).toBe(13);
  peds.warpIntoCar(clerk,9,'driver');await settle();
  peds.detachFromCar(clerk,{x:3,y:2,z:1});await settle();
  expect(peds.entity(clerk)?.area).toBe(9);
 });
 test('vehicle changes preserve implicit visibility and explicit area assignments separately',async()=>{
  const {pool:peds,settle}=pool(),h=peds.create(4,'MALE01',{x:1,y:2,z:3});
  await settle();expect(peds.areaOf(h)).toBe(0);
  peds.warpIntoCar(h,9,'driver');await settle();
  expect(peds.entity(h)?.area).toBeUndefined();
  peds.setArea(h,5);peds.detachFromCar(h,{x:3,y:2,z:1});expect(peds.areaOf(h)).toBe(5);
  peds.setArea(h,0);await settle();expect(peds.entity(h)?.area).toBe(0);
 });
 test('armour assigned before loading reads live losses and survives both vehicle rebuilds',async()=>{
  const {pool:peds,settle}=pool(),h=peds.create(4,'MALE01',{x:1,y:2,z:3});
  peds.setArmour(h,75);expect(peds.armourOf(h)).toBe(75);await settle();
  expect(peds.entity(h)?.armour).toBe(75);peds.entity(h)!.armour=31;
  expect(peds.armourOf(h)).toBe(31);peds.warpIntoCar(h,9,'driver');await settle();
  expect(peds.entity(h)?.armour).toBe(31);peds.setArmour(h,45);
  peds.detachFromCar(h,{x:3,y:2,z:1});await settle();expect(peds.entity(h)?.armour).toBe(45);
 });
 test('the handle comes back at once and the ped follows',async()=>{
  const {pool:peds,settle,spawned}=pool();
  const handle=peds.create(4,'MALE01',{x:10,y:20,z:3});
  expect(peds.exists(handle)).toBe(true);
  expect(peds.isDead(handle)).toBe(false);
  expect(spawned.length).toBe(0);
  await settle();
  expect(spawned.length).toBe(1);
  expect(peds.positionOf(handle)).toEqual({x:10,y:20,z:3});
 });

 test('everything the script says before the ped arrives is applied when it does, in order',async()=>{
  const {pool:peds,settle,spawned}=pool();
  const handle=peds.create(4,'MALE01',{x:0,y:0,z:0});
  peds.setPosition(handle,{x:5,y:6,z:7});
  peds.setHeading(handle,90);
  peds.setHealth(handle,250);
  peds.setAccuracy(handle,95);
  // m_nWeaponShootingRate is a byte.
  peds.setShootingRate(handle,300);
  peds.setInvulnerable(handle,true);
  peds.setProofs(handle,{bullet:true,fire:false,explosion:true,collision:false,melee:false});
  // Reading back before it arrives gives what the script itself set.
  expect(peds.positionOf(handle)).toEqual({x:5,y:6,z:7});
  expect(peds.headingOf(handle)).toBe(90);
  expect(peds.healthOf(handle)).toBe(250);
  await settle();
  const ped=spawned[0];
  expect(ped.position).toEqual({x:5,y:6,z:7});
  expect(ped.heading).toBe(90);expect(ped.health).toBe(250);expect(ped.accuracy).toBe(95);expect(ped.shootingRate).toBe(44);
  expect(ped.invulnerable).toBe(true);expect(ped.proofs).toEqual(['bullet','explosion']);
 });

 test('no health kills the ped rather than setting the field',async()=>{
  const {pool:peds,settle,spawned}=pool();
  const handle=peds.create(4,'MALE01',{x:0,y:0,z:0});
  peds.setHealth(handle,0);
  expect(peds.isDead(handle)).toBe(true);
  expect(peds.healthOf(handle)).toBe(0);
  await settle();
  expect(spawned[0].health).toBe(0);
  expect(peds.isDead(handle)).toBe(true);
 });

 test('a ped still on the default maximum takes its new health as the maximum too',()=>{
  const {pool:peds}=pool();
  const handle=peds.create(4,'MALE01',{x:0,y:0,z:0});
  expect(peds.maxHealthOf(handle)).toBe(100);
  peds.setHealth(handle,250);
  expect(peds.maxHealthOf(handle)).toBe(250);
  // A maximum the script set itself is not raised again by a later health.
  const other=peds.create(4,'MALE01',{x:0,y:0,z:0});
  peds.setMaxHealth(other,400);
  peds.setHealth(other,150);
  expect(peds.maxHealthOf(other)).toBe(400);
 });

 test('a ped killed after it arrives is dead at once',async()=>{
  const {pool:peds,settle,spawned}=pool();
  const handle=peds.create(4,'MALE01',{x:0,y:0,z:0});
  await settle();
  peds.kill(handle);
  expect(spawned[0].health).toBe(0);
  expect(peds.isDead(handle)).toBe(true);
 });

 test('a ped deleted before it arrives never joins the world',async()=>{
  const {pool:peds,settle,spawned}=pool();
  const handle=peds.create(4,'MALE01',{x:0,y:0,z:0});
  peds.delete(handle);
  expect(peds.exists(handle)).toBe(false);
  await settle();
  expect(spawned[0].alive).toBe(false);
  expect(peds.count).toBe(0);
 });

 test('a ped let go before it arrives is still handed back to the streamer when it does',async()=>{
  const {pool:peds,settle,spawned}=pool();
  const handle=peds.create(4,'MALE01',{x:0,y:0,z:0});
  peds.markNoLongerNeeded(handle);
  expect(peds.exists(handle)).toBe(false);
  await settle();
  expect(spawned[0].alive).toBe(true);
  expect(spawned[0].scripted).toBe(false);
 });

 test('a ped let go after it arrives stays in the world and stops being the script’s',async()=>{
  const {pool:peds,settle,spawned}=pool();
  const handle=peds.create(4,'MALE01',{x:0,y:0,z:0});
  await settle();
  peds.markNoLongerNeeded(handle);
  expect(spawned[0].alive).toBe(true);expect(spawned[0].scripted).toBe(false);
  expect(peds.exists(handle)).toBe(false);
 });

 test('a model the browser cannot load leaves a handle that names a dead ped',async()=>{
  const {pool:peds,settle}=pool({fails:true});
  const handle=peds.create(4,'NOSUCH',{x:0,y:0,z:0});
  expect(peds.exists(handle)).toBe(true);
  await settle();
  expect(peds.exists(handle)).toBe(false);
  expect(peds.isDead(handle)).toBe(true);
 });

 test('a street ped taken twice keeps one handle, as CPools::GetPedRef gives one reference per ped',()=>{
  const {pool:peds}=pool();
  const street:FakePed={id:99,position:{x:1,y:2,z:3},heading:0,health:100,accuracy:60,invulnerable:false,proofs:[],alive:true,scripted:false};
  const first=peds.adopt(street,4,254,street.position,0);
  expect(peds.adopt(street,4,254,street.position,0)).toBe(first);
  // Deleted, the ped's next adoption is a new handle.
  peds.delete(first);
  expect(peds.adopt(street,4,254,street.position,0)).not.toBe(first);
 });
 test('the ped is the type the script asked for, and only two types are female',()=>{
  const {pool:peds}=pool();
  // ePedType: 4 is PED_TYPE_CIVMALE, 5 PED_TYPE_CIVFEMALE, 22 PED_TYPE_PROSTITUTE, 17 PED_TYPE_DEALER.
  expect(peds.typeOf(peds.create(4,'MALE01',{x:0,y:0,z:0}))).toBe(4);
  expect(peds.isMale(peds.create(4,'MALE01',{x:0,y:0,z:0}))).toBe(true);
  expect(peds.isMale(peds.create(5,'WFYST',{x:0,y:0,z:0}))).toBe(false);
  expect(peds.isMale(peds.create(22,'WFYPRO',{x:0,y:0,z:0}))).toBe(false);
  expect(peds.isMale(peds.create(17,'DEALER',{x:0,y:0,z:0}))).toBe(true);
 });

 test('a ped made inside a car rides there, and one on foot rides nowhere',async()=>{
  const {pool:peds,settle,spawned}=pool();
  // CREATE_CHAR_INSIDE_CAR: the seat is the driver's or one the script numbers.
  const rider=peds.createInCar(4,'MALE01',1024,'driver'),walker=peds.create(4,'MALE01',{x:0,y:0,z:0});
  expect(peds.rideOf(rider)).toEqual({vehicle:1024,seat:'driver'});
  expect(peds.rideOf(walker)).toBeUndefined();
  expect(peds.exists(rider)).toBe(true);
  await settle();
  expect(spawned.length).toBe(2);
  expect(peds.exists(rider)).toBe(true);
  // A rider the script lets go stops being addressable, as any other ped does.
  peds.markNoLongerNeeded(rider);
  expect(peds.rideOf(rider)).toBeUndefined();
 });

 test('a ped warped into a car stops walking and keeps its handle',async()=>{
  const {pool:peds,settle,spawned}=pool();
  const handle=peds.create(4,'MALE01',{x:1,y:2,z:3});
  await settle();
  const walker=spawned[0];
  expect(peds.rideOf(handle)).toBeUndefined();
  peds.warpIntoCar(handle,1024,'driver');
  // The ride is the script's word at once; the browser's rider follows.
  expect(peds.rideOf(handle)).toEqual({vehicle:1024,seat:'driver'});
  await settle();
  // The walking ped is taken out of the world, and the handle now names the new one.
  expect(walker.alive).toBe(false);
  expect(spawned.length).toBe(2);
  expect(peds.entity(handle)).toBe(spawned[1]);
  expect(peds.exists(handle)).toBe(true);
 });

 test('a holstered weapon stays off the actor through seat changes',async()=>{
  const {pool:peds,settle}=pool(),h=peds.create(7,'FAM1',{x:1,y:2,z:3});
  await settle();
  peds.setWeapon(h,29,37,true);
  peds.warpIntoCar(h,1024,0);await settle();
  expect(peds.entity(h)?.weapon).toBeUndefined();
  peds.detachFromCar(h,{x:2,y:3,z:4});await settle();
  expect(peds.entity(h)?.weapon).toBeUndefined();
  expect(peds.weaponOf(h)).toEqual({type:29,ammo:37,holstered:true});
 });

 test('a ped carries its remaining ammo through both seat rebuilds',async()=>{
  const {pool:peds,settle}=pool(),h=peds.create(7,'FAM1',{x:1,y:2,z:3});
  await settle();
  peds.setWeapon(h,32,12);
  peds.entity(h)!.weapon={type:32,ammo:9};
  peds.warpIntoCar(h,1024,0);await settle();
  expect(peds.entity(h)?.weapon).toEqual({type:32,ammo:9});
  peds.entity(h)!.weapon!.ammo=4;
  peds.detachFromCar(h,{x:2,y:3,z:4});await settle();
  expect(peds.entity(h)?.weapon).toEqual({type:32,ammo:4});
 });

 test('a ped attached to a car hangs from it, and letting go puts it back on the ground',async()=>{
  const {pool:peds,settle,spawned}=pool();
  const handle=peds.create(4,'MALE01',{x:1,y:2,z:3});
  await settle();
  peds.attachToCar(handle,1024,{x:0,y:1,z:2});
  expect(peds.rideOf(handle)).toEqual({vehicle:1024,seat:0,offset:{x:0,y:1,z:2}});
  await settle();
  // The ped that was walking has gone and the handle names the one hanging from the car.
  expect(spawned[0].alive).toBe(false);
  expect(peds.entity(handle)).toBe(spawned[1]);
  peds.detachFromCar(handle,{x:9,y:8,z:7});
  expect(peds.rideOf(handle)).toBeUndefined();
  await settle();
  expect(spawned[1].alive).toBe(false);
  expect(peds.positionOf(handle)).toEqual({x:9,y:8,z:7});
  expect(()=>peds.attachToCar(handle,1024,{x:Number.NaN,y:0,z:0})).toThrow(/Invalid/);
 });

 test('handles are distinct and a placement that is not a number is refused',()=>{
  const {pool:peds}=pool();
  const first=peds.create(4,'MALE01',{x:0,y:0,z:0}),second=peds.create(4,'MALE01',{x:0,y:0,z:0});
  expect(first).not.toBe(second);
  expect(()=>peds.create(4,'MALE01',{x:Number.NaN,y:0,z:0})).toThrow(/Invalid/);
  expect(()=>peds.positionOf(999)).toThrow(/names nothing/);
 });
});

describe('the seats a script’s peds sit in',()=>{
 test('a seat is taken by a live ped riding in it, not by one on the roof or one that died',async()=>{
  const {pool:peds,settle}=pool();
  const rider=peds.createInCar(4,'MALE01',7,0);
  peds.createInCar(4,'MALE01',7,'driver');
  const roof=peds.create(4,'MALE01',{x:0,y:0,z:0});peds.attachToCar(roof,7,{x:0,y:0,z:1});
  await settle();
  expect(peds.seatTaken(7,0)).toBe(true);expect(peds.seatTaken(7,'driver')).toBe(true);
  expect(peds.seatTaken(7,1)).toBe(false);expect(peds.seatTaken(8,0)).toBe(false);
  peds.kill(rider);expect(peds.seatTaken(7,0)).toBe(false);
 });
});

describe('the driver and the armour of a script’s peds',()=>{
 test('the driver is the live ped in the driving seat; armour starts at nothing and is kept',async()=>{
  const {pool:peds,settle}=pool();
  peds.createInCar(4,'MALE01',7,0);
  expect(peds.driverOf(7)).toBeUndefined();
  const driver=peds.createInCar(4,'MALE01',7,'driver');
  await settle();
  expect(peds.driverOf(7)).toBe(driver);expect(peds.driverOf(8)).toBeUndefined();
  expect(peds.armourOf(driver)).toBe(0);peds.setArmour(driver,40);expect(peds.armourOf(driver)).toBe(40);
  peds.kill(driver);expect(peds.driverOf(7)).toBeUndefined();
 });
});

describe('SET_ANIM_GROUP_FOR_CHAR',()=>{
 test('a group named before the ped is built lands on it, and stays through a ride and back out',async()=>{
  const {pool:peds,settle,spawned}=pool();
  const handle=peds.create(4,'MALE01',{x:0,y:0,z:0});
  peds.setAnimGroup(handle,'gang1');
  await settle();
  expect(spawned[0].animGroup).toBe('gang1');
  peds.warpIntoCar(handle,1024,'driver');await settle();
  peds.detachFromCar(handle,{x:9,y:8,z:7});await settle();
  expect(spawned.at(-1)!.animGroup).toBe('gang1');
 });
});

test('a ped keeps its health and what the script set on it through getting in and out of a car',async()=>{
 const {pool:peds,settle,spawned}=pool();
 const handle=peds.create(4,'MALE01',{x:0,y:0,z:0});await settle();
 peds.setHealth(handle,2000);peds.setAccuracy(handle,90);peds.setShootingRate(handle,70);peds.setInvulnerable(handle,true);
 peds.setProofs(handle,{bullet:true,fire:false,explosion:true,collision:false,melee:false});
 // Hurt on foot before getting in: the body in the car carries the health it has now.
 spawned[0].health=1500;
 peds.warpIntoCar(handle,1024,'driver');await settle();
 const rider=spawned[1];
 expect(rider).toMatchObject({health:1500,accuracy:90,shootingRate:70,invulnerable:true,proofs:['bullet','explosion']});
 expect(peds.healthOf(handle)).toBe(1500);
 rider.health=1200;
 peds.detachFromCar(handle,{x:5,y:5,z:0});await settle();
 expect(spawned[2]).toMatchObject({health:1200,accuracy:90,shootingRate:70,invulnerable:true,proofs:['bullet','explosion']});
});
test('a rider killed by the world stays dead while detachment builds its replacement and after it arrives',async()=>{
 const {pool:peds,settle,spawned}=pool(),h=peds.createOnCar(4,'MALE01',1024,{x:0,y:2,z:1});await settle();spawned[0].health=0;
 peds.detachFromCar(h,{x:3,y:4,z:5});expect(peds.isDead(h)).toBe(true);expect(peds.healthOf(h)).toBe(0);expect(peds.exists(h)).toBe(true);await settle();expect(spawned[1].health).toBe(0);expect(peds.isDead(h)).toBe(true);expect(peds.maxHealthOf(h)).toBe(100);
 peds.warpIntoCar(h,1025,0);await settle();expect(spawned[2].health).toBe(0);expect(peds.exists(h)).toBe(true);
});
test('the script’s killed flag is applied to a newly built body instead of leaving its default health',async()=>{
 const {pool:peds,settle,spawned}=pool(),h=peds.createOnCar(4,'MALE01',1024,{x:0,y:2,z:1});await settle();peds.kill(h);peds.detachFromCar(h,{x:3,y:4,z:5});await settle();expect(spawned[1].health).toBe(0);expect(peds.isDead(h)).toBe(true);expect(peds.exists(h)).toBe(true);
});
test('a ped revived by the world does not inherit the stale killed cache when its body is rebuilt',async()=>{
 const {pool:peds,settle,spawned}=pool(),h=peds.createOnCar(4,'MALE01',1024,{x:0,y:2,z:1});await settle();peds.kill(h);spawned[0].health=100;
 peds.detachFromCar(h,{x:3,y:4,z:5});expect(peds.isDead(h)).toBe(false);expect(peds.healthOf(h)).toBe(100);await settle();expect(spawned[1].health).toBe(100);expect(peds.isDead(h)).toBe(false);
});
test('a ped keeps the weapon a script gave it through getting in and out of a car, until the script takes it',async()=>{
 // SWEET1: Sweet is given the spray can on foot, rides to the wall and sprays with it once out.
 const {pool:peds,settle,spawned}=pool();
 const handle=peds.create(4,'MALE01',{x:0,y:0,z:0});await settle();
 peds.setWeapon(handle,41,30000);spawned[0].weapon={type:41,ammo:30000};
 peds.warpIntoCar(handle,1024,'driver');await settle();
 expect(spawned[1].weapon).toEqual({type:41,ammo:30000});
 peds.detachFromCar(handle,{x:5,y:5,z:0});await settle();
 expect(spawned[2].weapon).toEqual({type:41,ammo:30000});
 peds.clearWeapon(handle,22);peds.warpIntoCar(handle,1024,'driver');await settle();
 expect(spawned[3].weapon).toEqual({type:41,ammo:30000});
 peds.clearWeapon(handle);spawned[3].weapon=undefined;peds.detachFromCar(handle,{x:5,y:5,z:0});await settle();
 expect(spawned[4].weapon).toBeUndefined();
});
test('what else of CPed the body holds goes with the ped into a car and out of it',async()=>{
 // TWAR7: OG Loc's hate for Freddy's ped type is set with him on CJ's bike, and his decision maker before that; he
 // keeps both when he comes off it.
 const {pool:peds,settle,spawned}=pool();
 const handle=peds.create(4,'OGLOC',{x:0,y:0,z:0});await settle();
 spawned[0].kept={decisionMaker:148};
 peds.warpIntoCar(handle,1024,1);await settle();
 expect(spawned[1].kept).toEqual({decisionMaker:148});
 spawned[1].kept={decisionMaker:148,hates:24};
 peds.detachFromCar(handle,{x:5,y:5,z:0});await settle();
 expect(spawned[2].kept).toEqual({decisionMaker:148,hates:24});
});
