// Check the model-space assumption behind local car attachment positions
// against the published archive without starting a renderer.
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {Matrix4,Vector3} from 'three';
import {withSources} from '../port/ts.mjs';

const base='public/play/world/';
const manifest=JSON.parse(readFileSync(base+'manifest.json','utf8'));
const directory=new Blob([readFileSync(base+manifest.archive.directory.file)]);
const ranges=new Map(manifest.ranges.map(range=>[range.offset,range]));

await withSources(async load=>{
 const {readImgIndex}=await load('/src/assets/img.ts');
 const {readDff}=await load('/src/assets/dff.ts');
 const index=await readImgIndex({size:manifest.archive.bytes,slice:(from,to)=>directory.slice(from,to)});
 const entries=new Map(index.map(e=>[e.name.toLowerCase(),ranges.get(e.offset)]));
 const result={models:0,points:0,nested:0,repairs:[],differences:[]};
 for(const vehicle of manifest.vehicles){
  if(!['car','mtruck','quad','trailer'].includes(vehicle.type))continue;
  const name=vehicle.model,range=entries.get(name.toLowerCase()+'.dff');
  if(!range)throw Error('Missing vehicle '+name);
  const data=gunzipSync(readFileSync(base+manifest.chunks[range.chunk].file));
  const bytes=new Uint8Array(data.subarray(range.start,range.start+range.length));
  let model;
  try{
   model=readDff(bytes);
  }catch(error){
   // Mirror readModel's repair pass and report every invocation.
   if(!error.message.includes('Non-finite model coordinate'))throw error;
   model=readDff(bytes,undefined,true);
   result.repairs.push(name);
  }
  result.models++;
  for(const frame of model.frames){
   if(!/^(engine|ped_frontseat|ped_backseat|exhaust|headlights|taillights|petrolcap)$/.test(frame.name))continue;
   result.points++;
   const local=new Vector3().fromArray(frame.matrix,12),position=local.clone();
   if(frame.parent>=0&&model.frames[frame.parent].parent>=0)result.nested++;
   // CVehicleModelInfo::PreprocessHierarchy accumulates the parent
   // transforms up to, but excluding, the clump root.
   for(let i=frame.parent;i>=0&&model.frames[i].parent>=0;i=model.frames[i].parent){
    position.applyMatrix4(new Matrix4().fromArray(model.frames[i].matrix));
   }
   const delta=local.distanceTo(position);
   if(delta>.001)result.differences.push({name,frame:frame.name,delta});
  }
 }
 console.log(JSON.stringify(result,null,2));
 if(!result.points||result.differences.length)process.exitCode=1;
});
