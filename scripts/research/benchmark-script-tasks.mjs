// Run from the repository root. An optional second source tree permits paired A/B runs.
import {runnerImport} from 'vite';
import {resolve} from 'node:path';
import {strict as assert} from 'node:assert';

const ticks=600000;
async function routes(root){
 const {module:{PlayerScriptTasks}}=await runnerImport(resolve(root,'src/simulation/playerScriptTasks.ts'));
 const body={position:{x:0,y:0,z:0},heading:0,speed:3,onFoot:true};
 const points=Array.from({length:8},(_,i)=>({x:i+1,y:1,z:0}));
 const plan={points,nodes:[],lastIsTarget:true,resumeAt:0};
 const tasks=new PlayerScriptTasks({planNodeRoute:()=>plan,groundUnder:()=>0,placeOnGround:()=>{}});
 const node={kind:'followNodeRoute',x:8,y:0,z:1,moveState:6,seconds:Infinity};
 const route={kind:'followRoute',points:points.map(({x})=>({x,y:0,z:1})),mode:0,moveState:6};
 const run=()=>{
  let moves=0;
  const start=performance.now();
  for(let i=0;i<ticks;i++){
   const frame=i%80;
   body.position.x=frame*.1;
   if(!frame)tasks.give(i%160?node:route,body);
   if(tasks.step(1/60,body)?.kind==='move')moves++;
  }
  return {count:moves,ms:performance.now()-start};
 };
 return run;
}
async function playback(root){
 const {module:{ScmCutscene}}=await runnerImport(resolve(root,'src/engine/ScmCutscene.ts'));
 const scene=new ScmCutscene();
 return ()=>{
  let count=0;
  const start=performance.now();
  for(let i=0;i<ticks;i++){
   scene.load('sample');scene.loaded();scene.start();
   if(i%4)scene.finish();else scene.skip();
   if(scene.hasFinished&&!scene.wasSkipped)count++;
   scene.clear();
  }
  return {count,ms:performance.now()-start};
 };
}
const roots=process.argv.length>2?process.argv.slice(2):['.'];
for(const workload of [routes,playback]){
 const runs=await Promise.all(roots.map(async root=>({root,run:await workload(root),samples:[]})));
 let expected;
 for(let i=0;i<16;i++){
  for(const r of runs){
   const {count,ms}=r.run();
   expected??=count;
   assert.ok(count>0&&count<ticks);
   assert.equal(count,expected);
   if(i>=3)r.samples.push(ms);
  }
  runs.reverse();
 }
 for(const {root,samples} of runs){
  samples.sort((a,b)=>a-b);
  console.log(JSON.stringify({workload:workload.name,root,ticks,count:expected,medianMs:samples[6],p90Ms:samples[11]}));
 }
}
