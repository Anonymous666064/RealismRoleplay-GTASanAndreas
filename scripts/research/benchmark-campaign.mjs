import {runnerImport} from 'vite';
import {resolve} from 'node:path';
import {readFileSync} from 'node:fs';
import {benchmark} from './paired-simulation.mjs';
const file=new Uint8Array(readFileSync('public/play/world/files/scripts/main.scm')),frames=5000;
async function workloads(root){
 const {module:{ScmRuntime}}=await runnerImport(resolve(root,'src/engine/ScmRuntime.ts'));
 const {runtime,header}=ScmRuntime.load(file);
 for(let i=0;i<40;i++)runtime.start(header.entry).thread.wakeTime=0x7fffffff;
 return {scheduler(){
  for(let i=0;i<frames;i++)runtime.process(i*16,16);
  return runtime.active.length+runtime.headName.length;
 }};
}
await benchmark(workloads,frames);
