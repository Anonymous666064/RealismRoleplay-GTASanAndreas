import {runnerImport} from 'vite';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {Matrix4} from 'three';
import {benchmark} from './paired-simulation.mjs';
const frames=10000;
const script=new Uint8Array(readFileSync('public/play/world/files/scripts/main.scm'));
async function workloads(root){
 const load=async name=>(await runnerImport(resolve(root,'src/simulation/'+name+'.ts'))).module;
 const {ScmMission}=await load('ScmMission'),{NativeInteriorRoom}=await load('nativeInteriorRoom');
 const mission=new ScmMission(script,{infoLabels:['TEST'],population:[]},{
  objectModelBounds:()=>({min:{x:-.4,y:-.4,z:0},max:{x:.5,y:.5,z:1}}),groundLevel:()=>0,
 });
 const rooms=[2,3,4].map(type=>new NativeInteriorRoom({type,position:[0,0,2],rotation:0,width:7,depth:7,height:4,
  door:3,seed:2,doorRanges:Array(3).fill([-1,-1]),windowRanges:Array(3).fill([-1,-1]),exclusions:[]},new Matrix4()));
 mission.updateInteriorFurnishings(rooms,true);
 return {retainedRooms(){
  for(let i=0;i<frames;i++)mission.updateInteriorFurnishings(rooms,true);
  return mission.runtime.game.objects.count;
 }};
}
await benchmark(workloads,frames);
