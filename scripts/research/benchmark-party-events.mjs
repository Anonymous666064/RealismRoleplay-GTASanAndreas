import {runnerImport} from 'vite';
import {resolve} from 'node:path';
import {benchmark} from './paired-simulation.mjs';

const frames=30000;
async function workloads(root){
 const load=async path=>(await runnerImport(resolve(root,'src/'+path+'.ts'))).module;
 const {WorldPedestrians}=await load('simulation/WorldPedestrians');
 const {EVENT,TASK}=await load('ped/nativeDecisionMaker');
 const members=Array.from({length:5},(_,i)=>({health:100,retaliate:0,actor:{player:{position:{x:i,y:0,z:0}}}}));
 const party={leader:members[0],members};
 for(const member of members)member.party=party;
 const dm=new Map([EVENT.damage,EVENT.shotFired].map(id=>[id,[{task:TASK.informGroup,chances:[100,100,100,100],onFoot:true}]]));
 const rivals=members.map((_,i)=>({health:100,actor:{player:{position:{x:10-i,y:1,z:2}}}}));
 const other={leader:rivals[0],members:rivals};
 for(const rival of rivals)rival.party=other;
 let count=0;
 const crowd=Object.assign(Object.create(WorldPedestrians.prototype),{
  scriptDecisionMaker:()=>dm,damageRandom:{next:()=>1},
  killPedOnFoot(p,target){p.retaliate=10;count+=target?1+rivals.indexOf(target):1;},
 });
 return {pairing(){
  count=0;
  for(let i=0;i<frames;i++)crowd.informPartyEvent(members[0],EVENT.damage,0,rivals[0],false);
  return count;
 },party(){
  count=0;
  for(let i=0;i<frames;i++)crowd.informPartyEvent(members[0],i%2?EVENT.shotFired:EVENT.damage,0,undefined,false);
  return count;
 }};
}
await benchmark(workloads,frames);
