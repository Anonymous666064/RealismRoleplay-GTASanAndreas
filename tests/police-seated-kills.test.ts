import {expect,test,vi} from 'vitest';
import {WorldPolice} from '../src/simulation/WorldPolice';
import {WorldPedestrians} from '../src/simulation/WorldPedestrians';
import {EVENT} from '../src/ped/nativeDecisionMaker';

function fixture(){
 const car:any={wrecked:false,occupied:false},unit:any={car,member:{model:'fbi'},seatHealth:[100,100],seatArmour:[100,100],seats:[true,true],leaving:[],entering:[],deadSeats:[false,false],seconds:7,siren:true};
 const killed=vi.fn((_car,_seat,_creator)=>{expect(unit.seatHealth[_seat]).toBe(0);expect(unit.deathAccounted[_seat]).toBe(true);});
 const host:any=Object.assign(Object.create(WorldPolice.prototype),{units:[unit],onCrewKilled:killed});return {car,unit,host,killed};
}
test('a living cop transferring to a seat is counted at the door within a strict 3D radius',()=>{
 const {car,unit,host}=fixture();
 const door={x:0,y:3,z:0},point={x:0,y:0,z:0};
 Object.assign(car,{car:{body:{isValid:()=>true}},driverOut:true,worldPoint:(p:object)=>p});
 Object.assign(host,{doorPoint:()=>door,fleet:{cars:[],bikes:[],planes:[]}});
 unit.seats=[false,false];
 unit.entering=[{seat:0}];
 expect(host.presence(point,3)).toBe(0);
 expect(host.presence(point,3.01)).toBe(1);
 unit.deadSeats[0]=true;
 expect(host.presence(point,3.01)).toBe(0);
});
test.each(['ped','vehicle','remote'] as const)('a %s fatal hit reports a seated cop once, with its creator and retained corpse state',creator=>{
 for(const seat of [0,1]){
  const {car,unit,host,killed}=fixture(),ref={car,seat};unit.scriptSeats=new Map([[seat,ref]]);
  host.onSeatVehicleEvent=vi.fn();
  expect(host.crewShot(car,seat,25,22,false,creator)).toBe('hit');expect(killed).not.toHaveBeenCalled();
  expect(host.crewShot(car,seat,25,22,true,creator)).toBe('killed');expect(unit.seatArmour[seat]).toBe(50);expect(killed).toHaveBeenCalledExactlyOnceWith(car,seat,creator);
  host.crewShot(car,seat,1000,22,true,creator);host.crewShot(car,seat,1000,22,true,creator);expect(killed).toHaveBeenCalledOnce();expect(unit.seatArmour[seat]).toBe(50);
  expect(host.onSeatVehicleEvent.mock.calls).toEqual([[ref,EVENT.damage],[ref,EVENT.damage]]);
  const description=seat?host.frontPassengerOf(car):host.driverOf(car);expect(description).toMatchObject({dead:true,deathAccounted:true,officer:{vitals:{health:0,armour:50}}});
 }
});
test.each(['occupied','wrecked','dead seat','zero health'])('a %s entry does not report a new police kill',kind=>{
 const {car,unit,host,killed}=fixture();if(kind==='occupied')car.occupied=true;if(kind==='wrecked')car.wrecked=true;if(kind==='dead seat')unit.deadSeats[0]=true;if(kind==='zero health')unit.seatHealth[0]=0;
 host.crewShot(car,0,1000,22,true,'ped');expect(killed).not.toHaveBeenCalled();expect(unit.seatArmour[0]).toBe(100);
});
test.each(['stopped','moving','forced','group follower'])('terminal ignition chooses the %s patrol response before a live exit',kind=>{
 const {car,unit,host,killed}=fixture();
 const driver={car,seat:0};unit.scriptSeats=new Map([[0,driver]]);
 car.health=0;car.canStepOut=()=>kind!=='moving';
 host.isSeatForcedToDieInCar=()=>kind==='forced';
 host.isSeatedGroupFollower=()=>kind==='group follower';
 host.onSeatVehicleEvent=vi.fn();host.beginExit=vi.fn();
 host.vehicleOnFire(car);
 expect(unit.seatHealth).toEqual([kind==='group follower'?100:0,0]);
 expect(unit.seatArmour).toEqual([100,100]);
 expect(unit.deadSeats).toEqual([kind==='forced',kind==='moving']);
 expect(unit.driverDying).toEqual(kind==='moving'?{at:7}:undefined);
 expect(host.onSeatVehicleEvent.mock.calls).toEqual(kind==='group follower'?[]:[[driver,EVENT.vehicleOnFire]]);
 expect(host.beginExit.mock.calls.map(([,seat]:unknown[])=>seat)).toEqual(kind==='stopped'?[0,1]:kind==='moving'?[]:[1]);
 expect(killed).not.toHaveBeenCalled();
});
test('a patrol explosion scorches only living crew still in the car',()=>{
 const {car,unit,host,killed}=fixture();
 host.units=[];host.addUnit(unit);
 const passenger=host.exposeSeat(unit,1);
 unit.leaving.push({seat:1,fire:true});
 car.wrecked=true;car.occupied=true;car.onBlowUp(false);
 expect(unit.seatHealth).toEqual([100,0]);
 expect(unit.deadSeats).toEqual([false,true]);
 expect(unit.scorchedSeats).toEqual(new Set([1]));
 expect(unit.leaving).toEqual([]);
 expect(passenger.health).toBe(0);
 expect(passenger.exists()).toBe(true);
 expect(car.driverDead).toBeUndefined();
 expect(killed).not.toHaveBeenCalled();
 host.dropUnit(0);
 expect(passenger.exists()).toBe(false);
});
test('a patrol explosion finalizes a previously killed driver without scorching or recrediting him',()=>{
 const {car,unit,host,killed}=fixture();
 host.units=[];host.addUnit(unit);
 host.crewShot(car,0,1000,22,true,'ped');
 expect(unit.driverDying).toBeDefined();
 car.wrecked=true;car.onBlowUp(true);
 expect(unit.driverDying).toBeUndefined();
 expect(unit.deadSeats).toEqual([true,true]);
 expect(unit.scorchedSeats).toEqual(new Set([1]));
 expect(killed).toHaveBeenCalledOnce();
});
test('a blast replaces a pending live exit and a stopped crew leaves to die under the same handles',()=>{
 const {car,unit,host,killed}=fixture();
 host.units=[];host.addUnit(unit);
 const passenger=host.exposeSeat(unit,1);
 unit.leaving.push({seat:1,fire:true});
 car.wrecked=true;car.canStepOut=()=>true;
 host.clips={slot:()=>({key:'getout',clip:{duration:1}})};
 car.onBlowUp(true);host.stepWreckDeath(unit,0);
 expect(unit.deadSeats).toEqual([false,false]);
 expect(unit.leaving).toMatchObject([{seat:0,fire:false,time:0},{seat:1,fire:false,time:0}]);
 expect(passenger.exists()).toBe(true);
 expect(passenger.health).toBe(0);
 expect(killed).not.toHaveBeenCalled();
});
test('a moving wreck keeps the passenger seated and checks the driver again after two seconds',()=>{
 const {car,unit,host}=fixture();
 host.units=[];host.addUnit(unit);
 car.wrecked=true;
 let stopped=false;
 car.canStepOut=()=>stopped;
 host.clips={slot:()=>({key:'getout',clip:{duration:1}})};
 car.onBlowUp(true);host.stepWreckDeath(unit,0);
 expect(unit.deadSeats).toEqual([false,true]);
 stopped=true;unit.seconds=8.999;
 host.stepWreckDeath(unit,1/60);
 expect(unit.leaving).toEqual([]);
 unit.seconds=9;host.stepWreckDeath(unit,1/60);
 expect(unit.leaving).toMatchObject([{seat:0,fire:false}]);
});
test.each([false,true])('body reconstruction retains armour and only new deaths take weapon damage (accounted=%s)',accounted=>{
 const ped:any={health:100,armour:0,money:50,collider:{handle:8}},damage=vi.fn(()=>{ped.health=0;}),restore=vi.fn((p:any)=>{p.health=0;});
 const host:any=Object.assign(Object.create(WorldPedestrians.prototype),{damageCollider:damage,restoreDeadScriptPed:restore,spawnFromCar:(...args:any[])=>{args[5](ped);return true;}});
 expect(host.spawnDead('fbi',{x:0,y:0,z:0},0,undefined,false,false,{armour:50,accounted})).toBe(true);
 expect(ped).toMatchObject({health:0,armour:50,money:0});expect(damage).toHaveBeenCalledTimes(accounted?0:1);expect(restore).toHaveBeenCalledTimes(accounted?1:0);
});
