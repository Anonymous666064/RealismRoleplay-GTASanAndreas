// Exercise real SCM decoding, including the previous missing-adapter path on older checkouts.
import {readFileSync} from 'node:fs';
import {runnerImport} from 'vite';
import {resolve} from 'node:path';
import {benchmark} from './paired-simulation.mjs';

const frames=12000;
async function workloads(root){
 const load=async name=>(await runnerImport(resolve(root,'src/engine/'+name+'.ts'))).module;
 const {ScmThread}=await load('ScmThread'),{ScmGameState}=await load('ScmGameState');
 const {scmOpcode}=await load('scmOpcodes');
 const {WorldFleet}=(await runnerImport(resolve(root,'src/simulation/WorldFleet.ts'))).module;
 const {ScmMission}=(await runnerImport(resolve(root,'src/simulation/ScmMission.ts'))).module;
 const bytes=new Uint8Array(readFileSync('public/play/world/files/scripts/main.scm'));
 const mission=new ScmMission(bytes,{infoLabels:['TEST'],population:[]},{worldObjectsNear:()=>[],playerPed:()=>({position:{x:0,y:0,z:0}})});
 const adapters=mission.runtime.world;
 const fleet=Object.assign(Object.create(WorldFleet.prototype),{
  sim:{player:{position:{x:0,y:0,z:0}}},currentZone:{populationType:4,livePopulationType:4},
  popRow:()=>({zoneType:4,groups:[]}),
 });
 const currentPopulationZoneType=fleet.populationZoneType?()=>fleet.populationZoneType():()=>fleet.pedZone()?.zoneType??0;
 const op=name=>{const n=scmOpcode(name);return [n&255,n>>8];};
 function loop(bytes){
  const code=new Uint8Array(512);
  code.set([...bytes,...op('WAIT'),4,0],128);
  const game=new ScmGameState(),view=new DataView(code.buffer);
  const world={currentPopulationZoneType,activeCameraMode:()=>4,debugCameraSource:()=>({x:1,y:2,z:3}),debugCameraFront:()=>({x:0,y:0,z:-1})};
  const thread=new ScmThread(code,128,0,undefined,{game,world,skipUnported:()=>true});
  return ()=>{
   let sum=0;
   thread.wakeTime=0;
   for(let frame=0;frame<frames;frame++){
    thread.ip=128;
    thread.run(frame*16,10);
    sum+=thread.ip+view.getInt32(48,true)+game.camera.zoomFollowPed;
   }
   return sum;
  };
 }
 return {
  population(){
   let n=0;
   for(let i=0;i<frames;i++){adapters.manageAllPopulation?.();n++;}
   return n;
  },
  dismiss(){
   let n=0;
   for(let i=0;i<frames;i++){adapters.getRidOfPlayerProstitute();n++;}
   return n;
  },
  registration(){
   let sum=0;
   for(let i=0;i<frames;i++)sum+=adapters.pedUsesMapAttractor(1)?2:1;
   return sum;
  },
  zone:loop([...op('GET_CURRENT_POPULATION_ZONE_TYPE'),2,48,0]),
  mood:loop([...op('SET_PLAYER_MOOD'),4,0,4,5,4,100]),
  camera:loop([...op('SET_CAMERA_ZOOM'),4,2,...op('GET_DEBUG_CAMERA_POINT_AT'),2,40,0,2,44,0,2,48,0]),
 };
}
await benchmark(workloads,frames);
