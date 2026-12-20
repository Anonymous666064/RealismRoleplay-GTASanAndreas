import {runnerImport} from 'vite';
import {resolve} from 'node:path';
import {readFileSync} from 'node:fs';
import {benchmark} from './paired-simulation.mjs';
const frames=20000;
async function workloads(root){
 const load=async p=>(await runnerImport(resolve(root,'src/'+p+'.ts'))).module;
 const {TRAIN_TRACK_FILES,readTrainTrack}=await load('simulation/nativeTrainTracks');
 const {createMissionTrain}=await load('simulation/nativeTrain');
 const {worldTrainAudioInput}=await load('audio/native/worldVehicleAudio');
 const {WorldFleet}=await load('simulation/WorldFleet');
 const camera=await load('render/cameraSettings');
 const tracks=TRAIN_TRACK_FILES.map(f=>readTrainTrack(readFileSync('public/play/world/files/data/paths/'+f,'utf8')));
 const model=id=>({model:id,boxLength:18,boxMinZ:-1.2,suspensionLowerLimit:-.1});
 return {
  trains(){
   const cars=createMissionTrain(tracks,{x:2285.15,y:-1257.5,z:23},true,10,model);
   cars[0].cruiseSpeed=25;
   for(let i=0;i<frames;i++)for(const c of cars)c.processControl(tracks,1,50000+i*20,3);
   return cars[0].railDistance+1;
  },
  carriageAudio(){
   const [carriage]=createMissionTrain(tracks,{x:2285.15,y:-1257.5,z:23},true,10,model);
   const body={translation:()=>({x:1,y:2,z:3}),rotation:()=>({x:0,y:0,z:0,w:1})};
   const train={carriage,occupied:true,body,health:1000};
   let sum=0;
   for(let i=0;i<frames;i++){
    carriage.speed=i/frames;
    const v=worldTrainAudioInput(train,true);
    sum+=v.position.x+v.train.speed+Number(v.playerDriver);
   }
   return sum;
  },
  cleanup(){
   const [a,b]=createMissionTrain(tracks,{x:2285.15,y:-1257.5,z:23},true,10,model);
   const engine={carriage:a,occupied:true},cars=[engine,{carriage:b,occupied:false}];
   let n=1;
   const fleet=Object.assign(Object.create(WorldFleet.prototype),{trains:cars,occupiedTrain:engine,removeTrainCarriage(){n++;}});
   for(let i=0;i<frames;i++)fleet.removeAllTrains();
   return n;
  },
  follow(){
   let n=0;
   for(let i=0;i<frames;i++)n+=camera.cameraNominalDistance(i%2?'medium':'near',undefined);
   return n;
  },
 };
}
await benchmark(workloads,frames);
