import {expect,test,vi} from 'vitest';
import {WorldPedestrians} from '../src/simulation/WorldPedestrians';
import {WorldTraffic} from '../src/simulation/WorldTraffic';
import {GangDriveBy} from '../src/simulation/GangDriveBy';

function fixture(){
 const ped:any={health:100,armour:0},speeds={walk:1,run:2,sprint:3},stats={attack:1,defend:1};
 const catalog={models:[{}],modelSpeeds:[speeds],modelStats:[stats],pedModelStats:()=>stats,character:async()=>({}),characterSpeeds:async()=>speeds,characterStats:async()=>stats};
 const onCreated=vi.fn(()=>({health:ped.health,armour:ped.armour})),response=vi.fn();
 const host:any=Object.assign(Object.create(WorldPedestrians.prototype),{catalog,disposed:false,nearestNode:()=>({position:[0,0,0]}),createPed:vi.fn(()=>ped),layDragged:(_p:any,_lying:any,then:()=>void)=>then(),jackedResponse:response,fleeCar:response});
 const spawn=(kind:string,model:number|string,vitals?:{health:number;armour:number})=>kind==='jacked'?host.spawnJacked(model,{x:0,y:0,z:0},0,undefined,{position:()=>({x:0,y:0,z:0})},false,undefined,onCreated,vitals):kind==='fleeing'?host.spawnFleeing(model,{x:0,y:0,z:0},0,undefined,{from:{x:1,y:0,z:1},safe:15},vitals):host.spawnRoadRage(model,{x:0,y:0,z:0},0,undefined,vitals);
 return {ped,host,onCreated,response,spawn};
}
for(const kind of ['jacked','fleeing','road rage'])for(const model of [0,'MALE01']){
 test(`${kind} model ${model} retains wounds when its foot body is constructed`,async()=>{
  const {ped,host,onCreated,spawn}=fixture(),vitals={health:37.5,armour:12.25};expect(spawn(kind,model,vitals)).toBe(true);await vi.waitFor(()=>expect(host.createPed).toHaveBeenCalledOnce());expect(ped).toMatchObject(vitals);if(kind==='jacked')expect(onCreated.mock.results[0].value).toEqual(vitals);
 });
}
test.each(['jacked','fleeing','road rage'])('%s keeps constructor defaults when no retained vitals exist',async kind=>{
 const {ped,host,spawn}=fixture();expect(spawn(kind,0)).toBe(true);await vi.waitFor(()=>expect(host.createPed).toHaveBeenCalledOnce());expect(ped).toMatchObject({health:100,armour:0});
});
test('an exit copies a positive fractional scripted health without applying a new damage threshold',async()=>{
 const {ped,host,spawn}=fixture();spawn('jacked','MALE01',{health:.5,armour:7});await vi.waitFor(()=>expect(host.createPed).toHaveBeenCalledOnce());expect(ped).toMatchObject({health:.5,armour:7});
});
test('a carjacked driver still appears at the exit position without a loaded pedestrian node',async()=>{
 const {ped,host,onCreated,spawn}=fixture();
 host.nearestNode=()=>undefined;
 expect(spawn('jacked',0,{health:40,armour:5})).toBe(true);
 await vi.waitFor(()=>expect(onCreated).toHaveBeenCalledOnce());
 expect(host.createPed).toHaveBeenCalledWith(expect.objectContaining({node:undefined,position:{x:0,y:0,z:0}}));
 expect(ped).toMatchObject({health:40,armour:5});
});
test('a traffic driver description retains its current surviving health',()=>{
 const car={},host:any=Object.assign(Object.create(WorldTraffic.prototype),{drivers:[{car,health:37.5}],driverModel:()=> 'MALE01'});expect(host.driverOf(car)).toMatchObject({vitals:{health:37.5,armour:0},dead:false});
});
test('gang driver, passenger and undragged-passenger exits retain their own wounds',()=>{
 const car={},unit:any={car,driver:'FAM1',driverHealth:37.5,shooterHealth:63.25,shooter:{model:'FAM2',gunState:{active:true}}},host:any=Object.assign(Object.create(GangDriveBy.prototype),{units:[unit]});expect(host.driverOf(car)).toMatchObject({vitals:{health:37.5,armour:0}});expect(host.frontPassengerOf(car)).toMatchObject({vitals:{health:63.25,armour:0}});expect(host.crewLeave(car)).toMatchObject({vitals:{health:63.25,armour:0}});
});

test('a drive-by crew counts a dead passenger until he actually leaves his seat',()=>{
 const car={driverOut:false},unit={car,gang:1,shooterDead:true,shooterGone:false,shooter:{gunState:{active:false}}};
 const host=Object.assign(Object.create(GangDriveBy.prototype),{units:[unit]}) as GangDriveBy;
 expect([...host.seatedPopulation()]).toEqual([{gang:1},{gang:1}]);
 car.driverOut=true;
 expect([...host.seatedPopulation()]).toEqual([{gang:1}]);
 host.dragPassenger(car as Parameters<GangDriveBy['dragPassenger']>[0]);
 expect([...host.seatedPopulation()]).toEqual([]);
});

test.each([true,false])('a pending vehicle exit is counted once until model loading settles (success: %s)',async success=>{
 const {host,ped}=fixture();
 host.people=[];
 let finish!:()=>void;
 host.catalog.character=()=>new Promise((resolve,reject)=>{finish=()=>success?resolve({}):reject(new Error('unavailable'));});
 host.createPed.mockImplementation(()=>{host.people.push(ped);return ped;});
 const settled=vi.fn();
 expect(host.spawnParkedDriver('MALE01',{x:0,y:0,z:0},0,undefined,undefined,settled)).toBe(true);
 expect(host.populationCounts().counted.civilians).toBe(1);
 finish();
 await vi.waitFor(()=>expect(settled).toHaveBeenCalledExactlyOnceWith(success?ped:undefined));
 expect(host.populationCounts().counted.civilians).toBe(success?1:0);
});

test.each([true,false])('a recruited passenger retains its native population slot during model loading (success: %s)',async success=>{
 const {host,ped}=fixture();host.people=[];host.nextId=1;
 host.nearestNode=()=>undefined;
 let finish!:()=>void;
 host.catalog.character=()=>new Promise((resolve,reject)=>{finish=()=>success?resolve({}):reject(new Error('unavailable'));});
 host.createPed.mockImplementation(()=>{
  expect(host.populationCounts().counted.gangs).toBe(0);
  host.people.push(ped);return ped;
 });
 const exit=host.spawnPassenger('fam1',{x:0,y:0,z:0},0,true,{id:8,pedType:'GANG2',gang:1,slot:0,health:27,armour:8});
 expect(host.populationCounts().byGang[1]).toBe(1);
 finish();
 expect(await exit).toBe(success);
 expect(host.populationCounts().byGang[1]).toBe(success?1:0);
 if(success){
  expect(host.createPed).toHaveBeenCalledWith(expect.objectContaining({node:undefined,position:{x:0,y:0,z:0}}));
  expect(ped).toMatchObject({id:8,health:27,armour:8,follow:true,followSlot:0});
 }
 else expect(host.error).toContain('unavailable');
});
