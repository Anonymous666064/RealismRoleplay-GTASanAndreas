// Inventory the same instructions the browser executes. No game launch required.
import {readFileSync,existsSync} from 'node:fs';
import {withSources} from '../port/ts.mjs';
const bytes=new Uint8Array(readFileSync('public/play/world/files/scripts/main.scm'));
const {cutscenes}=JSON.parse(readFileSync('public/play/cuts/manifest.json','utf8'));
await withSources(async load=>{
 const {decodeScmInstructions,readScmHeader}=await load('/src/assets/scm.ts');
 const {missionReferences}=await load('/tests/missionAlignment.ts');
 const missions=readScmHeader(bytes).missions.map(({start,end},id)=>{
  const ops=decodeScmInstructions(bytes,start,end);
  const name=ops.find(i=>i.name==='SCRIPT_NAME')?.parameters[0]?.value;
  const tasks={};
  for(const {name} of ops)if(name.startsWith('TASK_'))tasks[name]=(tasks[name]??0)+1;
  return {id,name,...missionReferences(ops),tasks};
 });
 const scenes=[...new Set(missions.flatMap(m=>m.scenes))];
 const missing=scenes.filter(key=>{
  const file=cutscenes[key]?.bundle?.file;
  return !file||!existsSync('public/play/cuts/'+file);
 });
 console.log(JSON.stringify({blocks:missions.length,sceneNames:scenes.length,missing,missions},null,2));
 if(missing.length)process.exitCode=1;
});
