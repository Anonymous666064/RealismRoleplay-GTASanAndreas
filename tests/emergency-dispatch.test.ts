import {expect,test,vi} from 'vitest';
import {WorldEmergency} from '../src/simulation/WorldEmergency';
import {NativeAccidentManager} from '../src/ped/nativeAccidents';

test('an ambulance explosion frees the casualty without killing the medic already on foot',()=>{
 const accident={ped:{},treated:true,revived:false};
 const driver={seat:0,state:'leaving',clip:{}},partner={seat:2,state:'foot',accident};
 const car={wrecked:true,siren:true,onBlowUp:undefined as (()=>void)|undefined};
 const unit={car,medics:[driver,partner],accident};
 const forget=vi.fn(),emergency=Object.assign(Object.create(WorldEmergency.prototype),{units:[],trucks:[],driving:{forget}});
 emergency.addCrew(unit);
 car.onBlowUp?.();
 expect(accident.treated).toBe(false);
 expect(partner).toMatchObject({state:'foot',accident:undefined});
 expect(emergency.vitals(unit,2).health).toBe(100);
 expect(emergency.vitals(unit,0)).toMatchObject({health:0,dead:true,scorched:true});
 expect(driver).toMatchObject({state:'seated',clip:undefined});
 expect(forget).toHaveBeenCalledExactlyOnceWith(car);
});
test('only the fire engine driver retries after a moving wreck comes to rest',()=>{
 let stopped=false;
 const car={wrecked:true,canStepOut:()=>stopped},truck={car,model:'fireman'};
 const beginTruckExit=vi.fn(),emergency=Object.assign(Object.create(WorldEmergency.prototype),{seconds:10,driving:{forget:vi.fn()},beginTruckExit});
 emergency.vehicleDied(truck);
 emergency.stepWreckDeath(truck);
 stopped=true;emergency.seconds=11.999;
 emergency.stepWreckDeath(truck);
 expect(beginTruckExit).not.toHaveBeenCalled();
 emergency.seconds=12;
 emergency.stepWreckDeath(truck);emergency.stepWreckDeath(truck);
 expect(beginTruckExit).toHaveBeenCalledExactlyOnceWith(truck,0,false);
 expect(emergency.vitals(truck,1)).toMatchObject({health:0,dead:true,scorched:true});
});

test.each(['ambulance','fire truck'] as const)('%s cancels publication if the call is gone when streaming completes',async service=>{
 const position={x:0,y:0,z:0},fires=[1,2,3].map(x=>({active:true,script:false,beingExtinguished:false,position:{x,y:0,z:0}}));
 const casualties=[1,2].map(x=>({position:()=>({x,y:0,z:0}),mission:false,allowMedics:true,submerged:()=>false,headless:false}));
 const accidents=new NativeAccidentManager<(typeof casualties)[number]>();
 for(const ped of casualties)accidents.report(ped);
 const spawnTrafficCar=vi.fn(async(_model:number,_position:object,_heading:number,publish:()=>boolean)=>{
  expect(publish()).toBe(true);
  if(service==='ambulance')accidents.forget(casualties[0]);else fires[0].active=false;
  expect(publish()).toBe(false);
  return undefined;
 });
 const emergency=Object.assign(Object.create(WorldEmergency.prototype),{
  paths:{loadAround:async()=>{},areas:new Map()},fleet:{cars:new Set(),spawnTrafficCar},
  sim:{player:{position}},emergencyPlacement:()=>({position,heading:0}),units:[],trucks:[],accidents,
  crowd:{},fires:{fires},seconds:40,lastAmbulanceMs:0,lastFireTruckMs:0,
  enabled:()=>true,level:()=>1,wanted:()=>0,outside:()=>true,gameLogicBusy:()=>false,
 });
 if(service==='ambulance')emergency.generateAmbulance();else emergency.generateFireTruck();
 await vi.waitFor(()=>expect(service==='ambulance'?emergency.busy:emergency.truckBusy).toBe(false));
 expect(spawnTrafficCar).toHaveBeenCalledOnce();
 expect(emergency.error).toBeUndefined();
 expect(service==='ambulance'?emergency.lastAmbulanceMs:emergency.lastFireTruckMs).toBe(0);
});

test.each([
 ['ambulance','wreck',416],['ambulance','deletion',416],
 ['fire truck','wreck',407],['fire truck','deletion',407],
] as const)('%s dispatch stays blocked after theft until %s',async(service,end,modelId)=>{
 const position={x:0,y:0,z:0},fires=[1,2,3].map(x=>({active:true,script:false,beingExtinguished:false,position:{x,y:0,z:0}}));
 const casualties=[1,2].map(x=>({position:()=>({x,y:0,z:0}),mission:false,allowMedics:true,submerged:()=>false,headless:false}));
 const accidents=new NativeAccidentManager<(typeof casualties)[number]>();
 for(const ped of casualties)accidents.report(ped);
 const ambulance=service==='ambulance';
 const car={modelId,emergencyOnDuty:true,occupied:true,wrecked:false,car:{body:{translation:()=>position}}};
 const member={car,medics:[],passenger:'gone'};
 const cars=new Set([car]),spawnTrafficCar=vi.fn(async()=>undefined);
 const emergency=Object.assign(Object.create(WorldEmergency.prototype),{
  paths:{loadAround:async()=>{},areas:new Map()},fleet:{cars,spawnTrafficCar},
  sim:{player:{position}},emergencyPlacement:()=>({position,heading:0}),
  units:ambulance?[member]:[],trucks:ambulance?[]:[member],accidents,
  crowd:{release:vi.fn()},driving:{forget:vi.fn()},fires:{fires},
  seconds:80,lastAmbulanceMs:40_000,lastFireTruckMs:40_000,
  enabled:()=>true,level:()=>1,wanted:()=>0,outside:()=>true,gameLogicBusy:()=>false,
 });
 const generate=()=>ambulance?emergency.generateAmbulance():emergency.generateFireTruck();
 emergency.cull();
 expect(emergency.covers(car)).toBe(false);
 expect(cars.has(car)).toBe(true);
 generate();
 expect(ambulance?emergency.busy:emergency.truckBusy).toBeFalsy();
 car.occupied=false;
 generate();
 expect(ambulance?emergency.busy:emergency.truckBusy).toBeFalsy();
 if(end==='wreck')car.wrecked=true;else cars.delete(car);
 // An ordinary vehicle of the same model must not count as an active responder.
 cars.add({...car,emergencyOnDuty:false,wrecked:false});
 generate();
 await vi.waitFor(()=>expect(ambulance?emergency.busy:emergency.truckBusy).toBe(false));
 expect(spawnTrafficCar).toHaveBeenCalledOnce();
 expect(emergency.error).toBeUndefined();
});
