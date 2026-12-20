import {expect,test,vi} from 'vitest';
import {WorldTraffic} from '../src/simulation/WorldTraffic';
import {EVENT,TASK} from '../src/ped/nativeDecisionMaker';

function fixture(){
 const car:any={occupied:false,driverOut:false,wrecked:false,autopilot:{},health:249},driver:any={car,health:5000,fleeScene:true,cruiseSpeed:10};
 const killed=vi.fn((_car,_creator)=>{expect(driver.health).toBe(0);expect(driver.deathAccounted).toBe(true);expect(car.driverDead).toBe(true);});
 const host:any=Object.assign(Object.create(WorldTraffic.prototype),{drivers:[driver],elapsed:7,driverModel:()=> 'MALE01',driverStats:()=>({defend:1.1}),onDriverKilled:killed});return {car,driver,host,killed};
}
test.each(['ped','vehicle','remote'] as const)('a traffic %s hit applies weakness, then reports a forced head death and its creator once',creator=>{
 const {car,driver,host,killed}=fixture();expect(host.driverShot(car,25,false,creator)).toBe('hit');expect(driver.health).toBe(4972.5);expect(killed).not.toHaveBeenCalled();
 expect(host.driverShot(car,25,true,creator)).toBe('killed');expect(killed).toHaveBeenCalledExactlyOnceWith(car,creator);
 expect(host.driverShot(car,1000,true,creator)).toBe('killed');expect(host.driverShot(car,1000,true,creator)).toBe('killed');expect(killed).toHaveBeenCalledOnce();
 expect(host.driverOf(car)).toEqual({model:'MALE01',vitals:{health:0,armour:0},dead:true,deathAccounted:true});expect(driver.dying).toEqual({at:7000});
});
test.each(['occupied','out','wrecked','no autopilot','dead','fled','raged','zero health'])('a %s driver entry reports no new kill',kind=>{
 const {car,driver,host,killed}=fixture();if(kind==='occupied')car.occupied=true;if(kind==='out')car.driverOut=true;if(kind==='wrecked')car.wrecked=true;if(kind==='no autopilot')car.autopilot=undefined;if(kind==='dead')driver.dead=true;if(kind==='fled')driver.fled=true;if(kind==='raged')driver.raged=true;if(kind==='zero health')driver.health=0;
 host.driverShot(car,1000,true,'ped');expect(killed).not.toHaveBeenCalled();
});
test('native weakness is applied before the ordinary one-HP death boundary',()=>{
 const {car,driver,host}=fixture();driver.health=28.5;expect(host.driverShot(car,25)).toBe('hit');expect(driver.health).toBe(1);
 driver.health=28;expect(host.driverShot(car,25)).toBe('killed');expect(driver.health).toBe(0);
});
test('traffic drivers report accepted hits, not a vehicle warning they ignore or contacts after death',()=>{
 const {car,driver,host}=fixture();
 host.onDriverVehicleEvent=vi.fn();
 host.driverDecisionMaker=()=>2;
 host.random=()=>.99;
 host.tyreShot(driver,'player');
 expect(host.onDriverVehicleEvent).not.toHaveBeenCalled();
 host.random=()=>0;
 host.tyreShot(driver,'player');
 host.random=()=>.5;
 host.collisionEvent(driver,20,true);
 host.driverShot(car,25,true);
 host.tyreShot(driver,'player');
 host.collisionEvent(driver,20,true);
 expect(host.onDriverVehicleEvent.mock.calls).toEqual([[car,EVENT.vehicleDamageWeapon],[car,EVENT.vehicleDamageCollision],[car,EVENT.damage]]);
});
test.each([false,true])('vehicle destruction retains the driver in his seat (already fatally shot: %s)',accounted=>{
 const {car,driver,host,killed}=fixture();
 if(accounted)host.driverShot(car,25,true,'ped');
 driver.armour=17;car.wrecked=true;car.autopilot=undefined;
 host.onDriverDeadInSeat=vi.fn();host.driverVehicleDied(driver,!accounted);
 expect(host.onDriverDeadInSeat).toHaveBeenCalledExactlyOnceWith(car,true,!accounted);
 expect(host.driverOf(car)).toMatchObject({vitals:{health:0,armour:17},dead:true,deathAccounted:accounted});
 expect(driver.dying).toBeUndefined();
 expect(killed).toHaveBeenCalledTimes(accounted?1:0);
});
test('vehicle destruction does not reacquire a traffic driver handed off to an exit task',()=>{
 const {car,driver,host}=fixture();driver.fired=true;car.driverOut=true;host.onDriverDeadInSeat=vi.fn();
 host.driverVehicleDied(driver,true);
 expect(driver.health).toBe(5000);
 expect(host.onDriverDeadInSeat).not.toHaveBeenCalled();
});
test.each(['stopped','moving then stopped','keeps moving','forced'])('wreck death follows the %s driver branch',kind=>{
 const {car,driver,host,killed}=fixture();
 car.wrecked=true;
 let stopped=kind==='stopped'||kind==='forced';
 car.canStepOut=()=>stopped;
 host.driverForcedToDieInCar=()=>kind==='forced';
 host.onDriverDiesOut=vi.fn();
 host.driverVehicleDied(driver,true);
 host.stepWreckDeath(driver,7000);
 if(kind!=='stopped')expect(host.onDriverDiesOut).not.toHaveBeenCalled();
 if(kind==='moving then stopped')stopped=true;
 host.stepWreckDeath(driver,8999);
 if(kind!=='stopped')expect(host.onDriverDiesOut).not.toHaveBeenCalled();
 host.stepWreckDeath(driver,9000);
 host.stepWreckDeath(driver,10000);
 if(stopped&&kind!=='forced')expect(host.onDriverDiesOut).toHaveBeenCalledExactlyOnceWith(car,{armour:0,accounted:true,scorched:true});
 else expect(host.onDriverDiesOut).not.toHaveBeenCalled();
 expect(killed).not.toHaveBeenCalled();
});
test.each(['zero health','dying','dead','already exiting','occupied','out'])('a %s entry does not take a live exit at ignition',kind=>{
 const {car,driver,host}=fixture();if(kind==='zero health')driver.health=0;if(kind==='dying')driver.dying={at:0};if(kind==='dead')driver.dead=true;if(kind==='already exiting')driver.fired=true;if(kind==='occupied')car.occupied=true;if(kind==='out')car.driverOut=true;host.onFire=vi.fn();host.driverFireTask=()=>TASK.leaveCarAndFlee;host.vehicleOnFire(car);expect(host.onFire).not.toHaveBeenCalled();
});
test('a stopped driver exits once if his seated decision selects the fire response',()=>{
 const {car,driver,host}=fixture();car.autopilot=undefined;host.onFire=vi.fn();
 host.driverFireTask=()=>TASK.none;host.vehicleOnFire(car);
 expect(host.onFire).not.toHaveBeenCalled();expect(driver.fired).toBeUndefined();
 host.driverFireTask=()=>TASK.leaveCarAndFlee;host.vehicleOnFire(car);host.vehicleOnFire(car);
 expect(host.onFire).toHaveBeenCalledExactlyOnceWith(car);expect(driver.fired).toBe(true);
});
test.each(['denied','forced','still','moving'])('terminal traffic ignition handles a %s driver without treating the warning as damage',kind=>{
 const {car,driver,host,killed}=fixture();
 car.health=0;car.canStepOut=()=>kind==='still'||kind==='forced';driver.armour=17;
 host.driverForcedToDieInCar=()=>kind==='forced';
 host.driverFireTask=()=>kind==='denied'?TASK.none:TASK.leaveCarAndFlee;
 host.onFire=vi.fn();host.onDriverVehicleEvent=vi.fn();host.onDriverDiesOut=vi.fn();host.onDriverDeadInSeat=vi.fn();
 host.vehicleOnFire(car);host.vehicleOnFire(car);
 expect(driver.health).toBe(kind==='denied'?5000:0);
 expect(driver.armour).toBe(17);
 expect(killed).not.toHaveBeenCalled();expect(host.onFire).not.toHaveBeenCalled();
 expect(host.onDriverVehicleEvent.mock.calls).toEqual(kind==='denied'?[]:[[car,EVENT.vehicleOnFire]]);
 if(kind==='still')expect(host.onDriverDiesOut).toHaveBeenCalledExactlyOnceWith(car,{armour:17,accounted:true});
 else expect(host.onDriverDiesOut).not.toHaveBeenCalled();
 expect(host.onDriverDeadInSeat).toHaveBeenCalledTimes(kind==='forced'?1:0);
 expect(driver.dying).toEqual(kind==='moving'?{at:7000}:undefined);
});
