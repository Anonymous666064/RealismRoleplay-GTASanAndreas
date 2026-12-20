import {readFileSync} from 'node:fs';
import {expect,test,vi} from 'vitest';
import {PLAYER_VEHICLE_HANDLE,ScmMission} from '../src/simulation/ScmMission';

const script=new Uint8Array(readFileSync('public/play/world/files/scripts/main.scm'));
const position={x:0,y:0,z:0};
const FOLLOW=0x07f8;

function convoy(){
 const car={engineRunning:false,engineBroken:false};
 const follow=vi.fn(()=>true),escort=vi.fn(()=>true),stop=vi.fn();
 let playerVehicle:object|undefined;
 const m=new ScmMission(script,{infoLabels:['TEST'],population:[]} as any,{
  spawnScriptVehicle:async()=>car,scriptVehicleAlive:()=>true,removeScriptVehicle:()=>{},
  playerVehicleEntity:()=>playerVehicle,scriptVehicleFollowCar:follow,scriptVehicleEscortCar:escort,stopScriptVehicle:stop,
 } as any);
 return {m,car,follow,escort,stop,mount:(vehicle:object)=>{playerVehicle=vehicle;}};
}

function convoyCommand(m:ScmMission,opcode:number,car:number,target:number){
 const length=opcode===FOLLOW?17:12,code=new Uint8Array(length+2),data=new DataView(code.buffer);
 data.setUint16(0,opcode,true);
 code[2]=code[7]=1;
 data.setInt32(3,car,true);
 data.setInt32(8,target,true);
 if(opcode===FOLLOW){code[12]=6;data.setFloat32(13,27.5,true);}
 data.setUint16(length,0x004e,true);
 const {thread}=m.runtime.start(0,[],{space:code,mission:true});
 thread.usesMissionCleanup=false;
 return thread;
}

test.each([[FOLLOW,undefined],[0x05f1,'left'],[0x05f2,'right'],[0x05f3,'rear'],[0x05f4,'front']] as const)(
 'convoy opcode %i waits for the lead vehicle and dispatches once',async(opcode,side)=>{
  const {m,car,follow,escort,stop}=convoy(),lead={};
  const carHandle=m.vehicles.create(400,position);
  let publish!:(vehicle:object)=>void;
  const making=new Promise<object>(resolve=>{publish=resolve;});
  const leaderHandle=m.vehicles.create(482,position,0,()=>making);
  await m.vehicles.whenSettled(carHandle);
  const thread=convoyCommand(m,opcode,carHandle,leaderHandle);

  expect(thread.run(1000,100,1)).toBe('waiting');
  expect(thread.ip).toBe(0);
  expect(car.engineRunning).toBe(false);
  expect(follow).not.toHaveBeenCalled();
  expect(escort).not.toHaveBeenCalled();
  expect(stop).not.toHaveBeenCalled();

  publish(lead);
  await m.vehicles.whenSettled(leaderHandle);
  expect(thread.run(1020,100,2)).toBe('terminated');
  if(side){
   expect(escort).toHaveBeenCalledExactlyOnceWith(car,lead,side);
   expect(car.engineRunning).toBe(false);
  }else{
   expect(follow).toHaveBeenCalledExactlyOnceWith(car,lead,27.5);
   expect(car.engineRunning).toBe(true);
  }
 });

test('the follow command resolves the player vehicle and a removed leader separately',async()=>{
 const {m,car,follow,mount}=convoy(),playerCar={};
 const handle=m.vehicles.create(400,position),removed=m.vehicles.create(482,position);
 await Promise.all([m.vehicles.whenSettled(handle),m.vehicles.whenSettled(removed)]);
 mount(playerCar);
 expect(convoyCommand(m,FOLLOW,handle,PLAYER_VEHICLE_HANDLE).run(1000,100,1)).toBe('terminated');
 expect(follow).toHaveBeenLastCalledWith(car,playerCar,27.5);
 m.vehicles.delete(removed);
 car.engineBroken=true;
 expect(convoyCommand(m,FOLLOW,handle,removed).run(1020,100,2)).toBe('terminated');
 expect(follow).toHaveBeenLastCalledWith(car,undefined,27.5);
 expect(car.engineRunning).toBe(false);
});

test('the route seed and convoy flag belong to the resolved vehicle',async()=>{
 const {m,car}=convoy(),handle=m.vehicles.create(400,position);
 const seed=convoyCommand(m,0x048b,handle,-1);
 expect(seed.run(1000,100,1)).toBe('waiting');
 await m.vehicles.whenSettled(handle);
 expect(seed.run(1020,100,2)).toBe('terminated');
 expect(car).toMatchObject({forcedRandomRouteSeed:65535});
 expect(convoyCommand(m,0x04bd,handle,1).run(1020,100,2)).toBe('terminated');
 expect(car).toMatchObject({partOfConvoy:true});
 convoyCommand(m,0x04bd,handle,0).run(1020,100,2);
 convoyCommand(m,0x048b,handle,65536).run(1020,100,2);
 expect(car).toMatchObject({partOfConvoy:false,forcedRandomRouteSeed:0});
});
