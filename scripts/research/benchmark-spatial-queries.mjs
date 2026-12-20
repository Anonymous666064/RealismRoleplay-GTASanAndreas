import {build,runnerImport} from 'vite';
import {resolve} from 'node:path';
import {benchmark} from './paired-simulation.mjs';

const frames=30000;
async function workloads(root){
 const modules={
  NativeAudioZones:'audio/nativeAudioZones',
  NativeAccidentManager:'ped/nativeAccidents',
  pedSightAngleAndRange:'ped/nativePedSight',
  NativeFireManager:'combat/nativeFire',
  findNearestFire:'simulation/WorldEmergency',
 };
 const entries=Object.entries(modules).map(([name,file])=>[name,resolve(root,'src/'+file+'.ts')]);
 // Bundle outside the timed region to exclude Vite's development import getters.
 let api;
 if(process.env.BENCH_DEV){
  api=Object.fromEntries(await Promise.all(entries.map(async ([name,path])=>[name,(await runnerImport(path)).module[name]])));
 }else{
  const source=entries.map(([name,path])=>'export {'+name+'} from '+JSON.stringify(path)).join('\n');
  const [result]=await build({configFile:false,logLevel:'error',publicDir:false,
   plugins:[{name:'query-entry',resolveId:id=>id.endsWith('virtual:queries')?id:null,load:id=>id.endsWith('virtual:queries')?source:null}],
   build:{write:false,lib:{entry:'virtual:queries',formats:['es']},rolldownOptions:{output:{codeSplitting:false}}}});
  api=await import('data:text/javascript;base64,'+Buffer.from(result.output[0].code).toString('base64'));
 }
 const {NativeAudioZones,NativeAccidentManager,pedSightAngleAndRange,NativeFireManager,findNearestFire}=api;
 const origin={x:0,y:0,z:0},forward={x:1,y:0};
 const points=Array.from({length:64},(_,i)=>({x:i,y:1,z:2}));
 const zones=new NativeAudioZones();
 zones.load(points.map(p=>({name:'A',id:p.x,active:true,box:{min:[p.x,0,0],max:[p.x+3,5,5]}})));
 const accidents=new NativeAccidentManager(),fires=new NativeFireManager();
 for(const p of points.slice(0,16)){
  accidents.report({mission:false,allowMedics:true,submerged:()=>false,headless:false,position:()=>p});
  fires.startFire(p,1000,0,{nowMs:0,random:()=>0});
 }
 return {
  audio(){
   let count=0;
   for(let i=0;i<frames;i++){zones.update(i===0,[i%64,1,2],i);count+=zones.activeBoxes.length;}
   return count;
  },
  sight(){
   let count=0;
   for(let i=0;i<frames;i++)if(pedSightAngleAndRange(origin,forward,points[i%64]))count++;
   return count;
  },
  medics(){
   let sum=0;
   for(let i=0;i<frames;i++)sum+=accidents.nearestFree(points[i%64],false).ped.position().x;
   return sum;
  },
  firefighters(){
   let sum=0;
   for(let i=0;i<frames;i++)sum+=findNearestFire(fires.fires,points[i%64]).position.x;
   return sum;
  },
  fireRange(){
   let count=0;
   for(let i=0;i<frames;i++)count+=fires.numFiresInRange(points[i%64],5);
   return count;
  }
 };
}
await benchmark(workloads,frames);
