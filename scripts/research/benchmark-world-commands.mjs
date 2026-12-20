import {runnerImport} from 'vite';
import {resolve} from 'node:path';
import {benchmark} from './paired-simulation.mjs';
const frames=10000;
async function workloads(root){
 const load=async path=>(await runnerImport(resolve(root,'src/'+path+'.ts'))).module;
 const shadows=await load('render/nativeScriptShadow');
 const {NativeDriveTargetScan}=await load('ped/nativeDriveTargetScan');
 const peds=Array.from({length:20},(_,i)=>({position:{x:i,y:0,z:0},dead:false}));
 const scanner=new NativeDriveTargetScan({peds:()=>peds,ped:p=>p,vehicles:()=>[],vehicle:v=>v});
 const player={alive:true,seated:true,range:15,player:true};
 const shadow=shadows.scriptShadow(1,0,0,0,0,1,255,0,0,0);
 return {
  scan(){
   let n=0;
   for(let i=0;i<frames;i++){
    scanner.tick(peds[0],player);
    n+=scanner.blocked(peds[0],peds[0],peds[1].position)?2:1;
   }
   return n;
  },
  stored(){
   let n=0;
   const queue=new shadows.NativeScriptShadowQueue();
   for(let i=0;i<frames;i++){
    for(let j=0;j<6;j++)queue.store(shadow);
    const scripts=queue.take(),peds=Array(38).fill(shadow),cars=Array(10).fill(shadow);
    shadows.limitStoredShadows?.(scripts,peds,cars);
    n+=scripts.length+peds.length+cars.length;
   }
   return n;
  },
 };
}
await benchmark(workloads,frames);
