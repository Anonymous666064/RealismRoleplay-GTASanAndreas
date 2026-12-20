import {beforeAll,expect,test,vi} from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import {Simulation} from '../src/simulation/Simulation';
import {CarEntry} from '../src/simulation/CarEntry';
import {VehicleAnimationLibrary} from '../src/assets/vehicleAnimations';
import {pedEnteredVehicleLeaveDelay} from '../src/simulation/nativePedEnteredVehicle';

beforeAll(async()=>{await RAPIER.init();});

// ComputePedEnteredVehicleResponse (iOS 0x10029f874): a passenger left aboard waits (rand() & 0xffff) / 65536 × 300
// + 300 ms before his leave task, sitting on with the door shut.
test('an NPC get-out with a wait starts only once the wait has run',()=>{
 expect([pedEnteredVehicleLeaveDelay(0),pedEnteredVehicleLeaveDelay(0xffff)]).toEqual([.3,.599]);
 const entry=new CarEntry(new Simulation(),new VehicleAnimationLibrary('wait-test:')) as any;
 const npc={car:{disposed:false},clip:{clip:{duration:1}},time:0,kind:'getOut',done:false,seat:1,wait:.35};
 entry.npcs.push(npc);let steps=0;entry.stepOneNpc=()=>{steps++;};
 for(let i=0;i<4;i++)entry.stepNpc(.1);
 expect(steps).toBe(0);
 entry.stepNpc(.1);expect(steps).toBe(1);
 // No wait: the clip steps at once, as a dragged-out or evicted ped's does.
 entry.npcs.length=0;entry.npcs.push({...npc,wait:0});entry.stepNpc(.1);expect(steps).toBe(2);
});

test('a parked exit waiting for its clip leaves a reassigned rider alone',async()=>{
 let clipReady!:()=>void;
 const ready=new Promise<void>(resolve=>{clipReady=resolve;});
 const entry=new CarEntry(new Simulation(),{loaded:()=>false,load:()=>ready} as any) as any;
 entry.seatDoorPoint=()=>({x:0,y:0,z:0});
 const car={disposed:false,wrecked:false},transition={begin:vi.fn(),place:vi.fn()};
 let seated=true;
 const request={stillSeated:()=>seated,cancel:vi.fn()};
 const exit=entry.exitScriptOccupant(car,'driver',{model:'MALE01',scriptExit:transition},request);
 expect(exit.running()).toBe(true);
 seated=false;clipReady();await ready;
 expect(request.cancel).toHaveBeenCalledOnce();
 expect(transition.begin).not.toHaveBeenCalled();
 expect(transition.place).not.toHaveBeenCalled();
 expect(entry.npcPoses()).toEqual([]);
 expect(exit.running()).toBe(false);
});

test('canceling an animated parking exit releases the car without placing the old rider',()=>{
 const entry=new CarEntry(new Simulation(),{loaded:()=>true} as any) as any;
 entry.seatDoorPoint=()=>({x:0,y:0,z:0});
 entry.slotFor=()=>({key:'exit',clip:{duration:1}});
 const car={disposed:false,wrecked:false,holdForEntry:false,driverLeaving:false};
 const transition={begin:vi.fn(),place:vi.fn()};
 let seated=true;
 const request={stillSeated:()=>seated,cancel:vi.fn()};
 const exit=entry.exitScriptOccupant(car,'driver',{model:'MALE01',scriptExit:transition},request);
 expect(exit.running()).toBe(true);
 expect(transition.begin).toHaveBeenCalledOnce();
 expect(car).toMatchObject({holdForEntry:true,driverLeaving:true});
 seated=false;entry.stepNpc(.1);
 expect(car).toMatchObject({holdForEntry:false,driverLeaving:false});
 expect(request.cancel).toHaveBeenCalledOnce();
 expect(transition.place).not.toHaveBeenCalled();
 expect(entry.npcPoses()).toEqual([]);
 expect(exit.running()).toBe(false);
});
