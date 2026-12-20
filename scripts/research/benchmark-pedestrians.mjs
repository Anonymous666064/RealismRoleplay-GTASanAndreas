// Run on both revisions with the same Node build. Fixed inputs, no renderer or network.
import {runnerImport} from 'vite';
import assert from 'node:assert/strict';
const root=process.argv[2]??'.';
const {module:{WorldPedestrians}}=await runnerImport(root+'/src/simulation/WorldPedestrians.ts');
const {module:{npcShotEnd}}=await runnerImport(root+'/src/simulation/npcGun.ts');
const origin={x:0,y:0,z:0};
const crowd=Object.assign(Object.create(WorldPedestrians.prototype),{
 sim:{player:{position:origin,heading:0,health:100}},people:[],pursuers:new Set(),clock:0,
 law:{level:3,native:{maxCopsInPursuit:4}},pcdm:()=>1,limits:()=>({total:26,civilians:18}),
 busy:false,disposed:false,nextCheck:0,noCivilians:()=>false,canSpawn:()=>true,populationSpawnPosition:()=>undefined,footOfficerLimit:()=>0,
 catalog:{models:[{}],areas:new Map(),loadAround:async()=>{}},canStreamPopulationModels:()=>false,
});
for(let i=0;i<9;i++){
 const nodes=[],nodeBounds=[];
 for(let j=0;j<2048;j++){
  const x=(i%3-1)*512+(j%64)*8-256,y=(Math.floor(i/3)-1)*512+Math.floor(j/64)*16-256;
  nodes.push({kind:j<512?'vehicle':'pedestrian',position:[x,y,0],linkCount:2});
  if(j%32===0)nodeBounds.push({min:[x,y,0],max:[x+248,y,0]});
 }
 crowd.catalog.areas.set(i,{nodes,nodeBounds,vehicleCount:512});
}
async function measure(name,run){
 const samples=[];
 let expected;
 for(let i=0;i<11;i++){
  const start=performance.now(),count=await run(),ms=performance.now()-start;
  expected??=count;assert.equal(count,expected);
  if(i>=2)samples.push(ms);
 }
 samples.sort((a,b)=>a-b);
 console.log(JSON.stringify({name,root,count:expected,medianMs:samples[4],p90Ms:samples[8]}));
}
await measure('100 placement passes, no free standing space',async()=>{
 let probes=0;crowd.clock=0;crowd.nextCheck=0;
 crowd.populationSpawnPosition=()=>{probes++;};
 for(let i=0;i<100;i++){
  crowd.update(i*1000+1000,1);
  while(crowd.busy)await Promise.resolve();
  assert.ok(!crowd.error,crowd.error);
 }
 assert.ok(probes>0);
 return probes;
});
crowd.people=Array.from({length:32},(_,i)=>({officer:i<8,health:100,actor:{player:{position:{x:i+1,y:0,z:0}}}}));
await measure('50000 pursuit roster updates',()=>{
 for(let i=0;i<50000;i++)crowd.stepPursuitRoster();
 assert.equal(crowd.pursuers.size,4);
 return crowd.pursuers.size;
});
const info={type:22,weaponRange:35,accuracy:1},target={x:12,y:1,z:3},options={targetIsPlayer:true,targetSpeed:.2};
await measure('300000 shot endpoints',()=>{
 let seed=1234,sum=0;
 const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
 for(let i=0;i<300000;i++)sum+=npcShotEnd(origin,target,info,60,options,random).x;
 return Math.round(sum);
});
