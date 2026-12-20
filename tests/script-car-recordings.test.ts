import {describe,expect,test} from 'vitest';
import {openAsBlob} from 'node:fs';
import RAPIER from '@dimforge/rapier3d-compat';
import {ScriptCarRecordingStore} from '../src/simulation/scriptCarRecordings';
import {nativeMatrixOf,recordingVehicle,rotationFromNativeRows} from '../src/simulation/recordingBody';
import {setScriptVehicleAngularVelocity,syncFrozenVehicle} from '../src/simulation/nativeFrozenVehicle';
import {ScmEntityPending,ScmThread,type ScmThreadHost,type ScmWorldCommands} from '../src/engine/ScmThread';
import {ScmGameState} from '../src/engine/ScmGameState';
import {scmOpcode} from '../src/engine/scmOpcodes';
import type {CarRecordingVehicle} from '../src/engine/carRecordingPlayback';

describe('the car recordings’ streaming',()=>{
 test('a requested file is read from carrec.img and reported loaded; asked again, it is loaded again from the cache',async()=>{
  let fetches=0;const store=new ScriptCarRecordingStore(async()=>{fetches++;return openAsBlob('public/play/world/files/data/paths/carrec.img');});
  const loaded:number[]=[];
  await new Promise<void>(resolve=>store.request(706,n=>{loaded.push(n);resolve();}));
  expect(loaded).toEqual([706]);expect(store.framesOf(706)?.length).toBe(115);
  await new Promise<void>(resolve=>store.request(706,n=>{loaded.push(n);resolve();}));
  expect(loaded).toEqual([706,706]);expect(fetches).toBe(1);
  // A number no entry has streams slot 0, as FindIndexWithFileNameNumber answers.
  await new Promise<void>(resolve=>store.request(6,()=>resolve()));
  expect(store.framesOf(6)).toBe(store.framesOf(1));
 });
 test('a blocking load waits for every requested recording, including cold index lookup',async()=>{
  const file=await openAsBlob('public/play/world/files/data/paths/carrec.img');
  let unlock!:(blob:Blob)=>void,fetches=0;
  const store=new ScriptCarRecordingStore(()=>new Promise<Blob>(resolve=>{unlock=resolve;fetches++;}));
  expect(store.flushRequested()).toBeUndefined();
  for(const n of [201,201,205,206])store.request(n);
  const waiting=store.flushRequested();
  expect(waiting).toBeDefined();
  expect(fetches).toBe(1);
  store.release(205);
  unlock(file);
  await waiting;
  expect(store.framesOf(201)?.length).toBeGreaterThan(0);
  expect(store.framesOf(205)).toBeUndefined();
  expect(store.framesOf(206)?.length).toBeGreaterThan(0);
  store.request(201);
  expect(store.flushRequested()).toBeUndefined();
 });
 test('a second blocking load retries a failed file without a second request opcode',async()=>{
  let fetches=0;
  const store=new ScriptCarRecordingStore(async()=>{
   if(++fetches===1)throw new TypeError('network unavailable');
   return openAsBlob('public/play/world/files/data/paths/carrec.img');
  });
  store.request(201);
  await expect(store.flushRequested()).rejects.toThrow('network unavailable');
  expect(store.framesOf(201)).toBeUndefined();
  await store.flushRequested();
  expect(store.framesOf(201)?.length).toBeGreaterThan(0);
  expect(fetches).toBe(2);
  expect(store.flushRequested()).toBeUndefined();
 });
 test('a later request retries failed archive and entry reads, sharing the successful entry read',async()=>{
  const file=await openAsBlob('public/play/world/files/data/paths/carrec.img');
  let fetches=0,reads=0;
  const archive=Object.assign(file,{readRange:async(from:number,to:number)=>{
   if(++reads===1)throw new Error('entry temporarily unavailable');
   return new Uint8Array(await file.slice(from,to).arrayBuffer());
  }});
  const store=new ScriptCarRecordingStore(async()=>{
   if(++fetches===1)throw new Error('archive temporarily unavailable');
   return archive;
  });
  const loaded:number[]=[];
  store.request(52,n=>loaded.push(n));
  await expect.poll(()=>store.error).toContain('archive temporarily unavailable');
  store.request(52,n=>loaded.push(n));
  await expect.poll(()=>store.error).toContain('entry temporarily unavailable');
  expect(loaded).toEqual([]);
  await Promise.all([0,1].map(()=>new Promise<void>(resolve=>store.request(52,n=>{
   loaded.push(n);resolve();
  }))));
  expect(loaded).toEqual([52,52]);expect(fetches).toBe(2);expect(reads).toBe(2);
  expect(store.framesOf(52)?.length).toBeGreaterThan(0);
 });
});

describe('a vehicle body’s native rows',()=>{
 test('rows made into a rotation read back the same, right-handed',()=>{
  const c=Math.cos(.7),s=Math.sin(.7);
  // Heading .7 rad from north, nose tipped up a little.
  const forward=[-s*.98,c*.98,.2],right=[c,s,0];
  const q=rotationFromNativeRows(right,forward),m=nativeMatrixOf(q,{x:1,y:2,z:3});
  const len=Math.hypot(...forward);
  forward.forEach((v,i)=>expect(m.forward[i]).toBeCloseTo(v/len,5));
  expect(m.position).toEqual([1,-3,2]);
  const up=[m.right[1]*m.forward[2]-m.right[2]*m.forward[1],m.right[2]*m.forward[0]-m.right[0]*m.forward[2],m.right[0]*m.forward[1]-m.right[1]*m.forward[0]];
  up.forEach((v,i)=>expect(m.up[i]).toBeCloseTo(v,5));
  expect(m.up[2]).toBeGreaterThan(.9);
 });
});

function run(game:ScmGameState,world:Partial<ScmWorldCommands>,opcode:number,ints:number[]){
 const out:number[]=[opcode&0xff,opcode>>8&0xff];
 for(const v of ints){const b=new Uint8Array(4);new DataView(b.buffer).setInt32(0,v,true);out.push(1,...b);}
 const space=Uint8Array.from([...out,0x4e,0]);
 const host:ScmThreadHost={startScript(){},game,world:{fade(){},...world} as ScmWorldCommands};
 const thread=new ScmThread(space,0,0,undefined,host);
 thread.run(0,2);
 return thread;
}
describe('the playback commands',()=>{
 test('a cold start waits for its file and can restart after the last playback releases it',async()=>{
  let fetches=0;
  const game=new ScmGameState(),recordings=game.vehicleRecordings;
  const assets=new ScriptCarRecordingStore(async()=>{fetches++;return openAsBlob('public/play/world/files/data/paths/carrec.img');});
  recordings.assets=assets;
  const file=706,start=scmOpcode('START_PLAYBACK_RECORDED_CAR'),stop=scmOpcode('STOP_PLAYBACK_RECORDED_CAR');
  const thread=run(game,{},start,[7,file]);
  expect(thread.ip).toBe(0);
  expect(recordings.playing).toBe(0);
  await expect.poll(()=>recordings.hasRecordingFileBeenLoaded(file)).toBe(true);
  const first=assets.framesOf(file);
  thread.run(1,2);
  expect(recordings.isPlaybackGoingOn(7)).toBe(true);
  const playback=recordings.playbacks[0];
  expect(playback?.frames).toBe(first);
  run(game,{},start,[8,file]);
  run(game,{},stop,[7]);
  expect(assets.framesOf(file)).toBe(first);
  expect(playback?.frames).toBeUndefined();
  run(game,{},stop,[8]);
  expect(assets.framesOf(file)).toBeUndefined();
  expect(recordings.hasRecordingFileBeenLoaded(file)).toBe(false);

  const resumed=run(game,{},start,[7,file]);
  expect(resumed.ip).toBe(0);
  await expect.poll(()=>recordings.hasRecordingFileBeenLoaded(file)).toBe(true);
  resumed.run(2,2);
  expect(recordings.isPlaybackGoingOn(7)).toBe(true);
  expect(assets.framesOf(file)).not.toBe(first);
  expect(assets.framesOf(file)).toEqual(first);
  expect(fetches).toBe(1);
 });
 test('slot zero shares residency across aliases and an unknown number cannot remove it',async()=>{
  const game=new ScmGameState(),recordings=game.vehicleRecordings;
  const assets=new ScriptCarRecordingStore(()=>openAsBlob('public/play/world/files/data/paths/carrec.img'));
  recordings.assets=assets;
  const remove=scmOpcode('REMOVE_CAR_RECORDING'),start=scmOpcode('START_PLAYBACK_RECORDED_CAR'),stop=scmOpcode('STOP_PLAYBACK_RECORDED_CAR');
  recordings.requestRecordingFile(6);
  await expect.poll(()=>recordings.hasRecordingFileBeenLoaded(6)).toBe(true);
  expect(recordings.hasRecordingFileBeenLoaded(1)).toBe(true);
  run(game,{},remove,[6]);
  expect(assets.framesOf(1)).toBeDefined();
  run(game,{},start,[7,6]);
  run(game,{},start,[8,1]);
  expect(recordings.references(6)).toBe(2);
  run(game,{},remove,[1]);
  run(game,{},stop,[7]);
  expect(assets.framesOf(1)).toBeDefined();
  run(game,{},stop,[8]);
  expect(assets.framesOf(1)).toBeUndefined();
  expect(recordings.hasRecordingFileBeenLoaded(6)).toBe(false);
  recordings.requestRecordingFile(1);
  await expect.poll(()=>recordings.hasRecordingFileBeenLoaded(1)).toBe(true);
  run(game,{},remove,[1]);
  expect(assets.framesOf(1)).toBeUndefined();
 });
 test('START_PLAYBACK_RECORDED_CAR takes the car’s side through the host; STOP gives it back',()=>{
  const game=new ScmGameState(),calls:string[]=[];
  const car:CarRecordingVehicle={getMatrix:()=>({right:[1,0,0],forward:[0,1,0],up:[0,0,1],position:[0,0,0]}),setMatrix(){},getMoveSpeed:()=>[0,0,0],setMoveSpeed(){},resetTurnSpeed(){},
   setSteerAngle(){},setGasPedal(){},setBrakePedal(){},setHandbrake(){},
   setDisableCollisionForce:on=>{calls.push(`force ${on}`);},setCollidable:on=>{calls.push(`collidable ${on}`);},setRecordingId:slot=>{calls.push(`slot ${slot}`);}};
  game.carRecordingVehicles={frames:()=>[],vehicle:h=>h===7?car:undefined};
  run(game,{},scmOpcode('START_PLAYBACK_RECORDED_CAR'),[7,706]);
  expect(game.vehicleRecordings.isPlaybackGoingOn(7)).toBe(true);
  expect(calls).toEqual(['force true','collidable false','slot 0']);
  run(game,{},scmOpcode('STOP_PLAYBACK_RECORDED_CAR'),[7]);
  expect(game.vehicleRecordings.isPlaybackGoingOn(7)).toBe(false);
  expect(calls.slice(3)).toEqual(['slot -1','force false']);
 });
 test('a car still being built holds the start until it is there',()=>{
  const game=new ScmGameState();
  const thread=run(game,{awaitVehicle:()=>{throw new ScmEntityPending('vehicle 7');}},scmOpcode('START_PLAYBACK_RECORDED_CAR'),[7,706]);
  expect(game.vehicleRecordings.isPlaybackGoingOn(7)).toBe(false);expect(thread.ip).toBe(0);
 });
 test('skipping to the last frame restores collision force before applying the frame',()=>{
  const game=new ScmGameState(),calls:string[]=[];
  const car:CarRecordingVehicle={getMatrix:()=>({right:[1,0,0],forward:[0,1,0],up:[0,0,1],position:[0,0,0]}),
   setMatrix:matrix=>{calls.push(`position ${matrix.position.join(',')}`);},getMoveSpeed:()=>[0,0,0],
   setMoveSpeed:speed=>{calls.push(`velocity ${speed.join(',')}`);},resetTurnSpeed(){},setSteerAngle(){},setGasPedal(){},setBrakePedal(){},setHandbrake(){},
   setDisableCollisionForce:on=>{calls.push(`force ${on}`);},setCollidable:on=>{calls.push(`collidable ${on}`);},
   processControlCollisionCheck:()=>{calls.push('collisions');},setRecordingId:slot=>{calls.push(`slot ${slot}`);}};
  game.carRecordingVehicles={vehicle:handle=>handle===7?car:undefined,frames:()=>[
   {time:20,position:[12,-34,56],velocity:[.25,-.5,.125],right:[1,0,0],top:[0,1,0],steer:0,gas:0,brake:0,handbrake:false},
  ]};
  game.vehicleRecordings.loadRecordingFile(150);
  run(game,{},scmOpcode('START_PLAYBACK_RECORDED_CAR'),[7,150]);
  calls.length=0;
  run(game,{},scmOpcode('SKIP_TO_END_AND_STOP_PLAYBACK_RECORDED_CAR'),[7]);
  expect(calls).toEqual(['force false','position 12,-34,56','velocity 0.25,-0.5,0.125','collisions','slot -1']);
  expect(game.vehicleRecordings.playing).toBe(0);
  expect(game.vehicleRecordings.references(150)).toBe(0);
 });
 test.each(['before','during'])('skipping a vehicle frozen %s playback restores physics on release',async when=>{
  await RAPIER.init();
  const world=new RAPIER.World({x:0,y:-9.81,z:0});
  try{
   const body=world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()),actor={body,recordingSlot:-1,frozen:false};
   const game=new ScmGameState();
   game.carRecordingVehicles={vehicle:handle=>handle===7?recordingVehicle(actor):undefined,frames:()=>[
    {time:20,position:[12,-34,56],velocity:[.25,-.5,.125],right:[1,0,0],top:[0,1,0],steer:0,gas:0,brake:0,handbrake:false},
   ]};
   if(when==='before'){actor.frozen=true;syncFrozenVehicle(body,true);}
   run(game,{},scmOpcode('START_PLAYBACK_RECORDED_CAR'),[7,150]);
   if(when==='during'){actor.frozen=true;syncFrozenVehicle(body,true);}
   setScriptVehicleAngularVelocity(body,{x:1,y:2,z:3},false);
   expect(body.bodyType()).toBe(RAPIER.RigidBodyType.KinematicPositionBased);
   run(game,{},scmOpcode('SKIP_TO_END_AND_STOP_PLAYBACK_RECORDED_CAR'),[7]);
   expect(actor.recordingSlot).toBe(-1);
   expect(body.bodyType()).toBe(RAPIER.RigidBodyType.KinematicPositionBased);
   actor.frozen=false;syncFrozenVehicle(body,false);
   expect(body.isDynamic()).toBe(true);
   expect(body.translation()).toMatchObject({x:12,y:56,z:34});
   expect(body.linvel()).toMatchObject({x:12.5,y:6.25,z:25});
   expect(body.angvel()).toMatchObject({x:0,y:0,z:0});
  }finally{world.free();}
 });
 test('CHANGE_PLAYBACK_TO_USE_AI keeps the slot and hands the car back to physics',()=>{
  const game=new ScmGameState(),calls:string[]=[];
  const car:CarRecordingVehicle={getMatrix:()=>({right:[1,0,0],forward:[0,1,0],up:[0,0,1],position:[0,0,0]}),setMatrix(){},getMoveSpeed:()=>[0,0,0],setMoveSpeed(){},resetTurnSpeed(){},
   setSteerAngle(){},setGasPedal(){},setBrakePedal(){},setHandbrake(){},setDisableCollisionForce:on=>{calls.push(`force ${on}`);},
   processControlCollisionCheck:()=>{calls.push('collisions');},setStatusPhysics:()=>{calls.push('physics');}};
  game.carRecordingVehicles={frames:()=>[],vehicle:handle=>handle===7?car:undefined,followRecordedPath:handle=>{calls.push(`follow ${handle}`);}};
  run(game,{},scmOpcode('START_PLAYBACK_RECORDED_CAR'),[7,706]);
  const playback=game.vehicleRecordings.playbacks[0];
  run(game,{},scmOpcode('CHANGE_PLAYBACK_TO_USE_AI'),[7]);
  expect(game.vehicleRecordings.playbacks[0]).toBe(playback);
  expect(playback?.useCarAI).toBe(true);
  expect(calls).toEqual(['force true','follow 7','force false','collisions','physics']);
 });
});
