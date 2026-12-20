import {runnerImport} from 'vite';
import {resolve} from 'node:path';
import {benchmark} from './paired-simulation.mjs';

const frames=30000;
async function workloads(root){
 const load=async file=>(await runnerImport(resolve(root,'src/'+file+'.ts'))).module;
 const {NativeFireAudio}=await load('audio/native/NativeFireAudio');
 const {NativeSound,NativeAudioEnvironment}=await load('audio/native/NativeSound');
 const {newScriptDriveBy,stepScriptDriveBy}=await load('simulation/scriptDriveBy');
 const {fallenDuringGetUp}=await load('ped/nativeGetUp');
 const env=new NativeAudioEnvironment(),bank={isSoundBankLoaded:()=>true};
 const car={car:{body:{isValid:()=>true}},animGroup:{id:0}};
 const info={fire:'instant',type:28,clip:30},shooter={health:100,seat:0};
 const world={entityTarget:()=>undefined};
 return {
  movingFire(){
   const sounds=[],clock={timeMs:0,frame:0},pos={x:0,y:0,z:0};
   const audio=new NativeFireAudio({playSound(params){
    const sound=new NativeSound(env,clock);sound.initialise(params);sounds.push(sound);return sound;
   }},bank,()=>0);
   let sum=0;
   for(let i=1;i<=frames;i++){
    clock.frame=i;clock.timeMs=i*16;pos.x=i%100;
    audio.service(pos);
    audio.updateParameters(sounds[0],i);
    sum+=1+sounds[0].currPos.x;
   }
   return sum;
  },
  driveBy(){
   const task=newScriptDriveBy({kind:'ped',handle:1,offset:{x:0,y:0,z:0}},40,100,true);
   for(let i=0;i<frames;i++)stepScriptDriveBy(task,car,info,1,1/30,world,shooter);
   return task.seconds+task.gun.rounds;
  },
  recovery(){
   let sum=0;
   for(let i=0;i<frames;i++)if(fallenDuringGetUp(i%90/60,1.37))sum++;
   return sum;
  },
 };
}
await benchmark(workloads,frames);
