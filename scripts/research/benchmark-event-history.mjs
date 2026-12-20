import {runnerImport} from 'vite';
import {resolve} from 'node:path';
import {benchmark} from './paired-simulation.mjs';

const frames=30000;
async function workloads(root){
 const {module:{WorldPedestrians}}=await runnerImport(resolve(root,'src/simulation/WorldPedestrians.ts'));
 const {module:{EVENT}}=await runnerImport(resolve(root,'src/ped/nativeDecisionMaker.ts'));
 const crowd=Object.assign(Object.create(WorldPedestrians.prototype),{
  frameDue:true,damageRandom:{next:()=>50},runOverVehicles:[{body:{},position:{x:0,z:0},height:0,
   forward:{x:0,z:1},right:{x:1,z:0},boundsMin:{x:-1,y:-2.5},boundsMax:{x:1,y:2.5},forwardSpeed:0,horn:true,playerDriven:true}],
 });
 const ped={actor:{player:{heading:0,position:{x:0,y:0,z:-4}}},health:100,down:0,retaliate:10,flee:0,
  headingChange:1,view:{reactionDuration:()=>.1,playReaction(){}}};
 const shot={type:EVENT.shotFired,source:{}};
 return {
  interruption(){
   let sum=0;
   for(let i=0;i<frames;i++){
    ped.event=shot;
    crowd.stepGetRunOver(ped,.2);
    sum+=crowd.takesPriority(ped,EVENT.gunAimedAt)?2:1;
   }
   return sum;
  },
  priority(){
   let sum=0;ped.event=shot;
   for(let i=0;i<frames;i++)sum+=crowd.takesPriority(ped,i%2?EVENT.damage:EVENT.soundQuiet)?2:1;
   return sum;
  },
 };
}
await benchmark(workloads,frames);
