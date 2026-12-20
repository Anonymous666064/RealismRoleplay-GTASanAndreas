import {WORLD_START} from '../src/assets/worldStart';
import {readSceneVegetation} from '../src/assets/nativeVegetationFolder';
import {nativeScenePlantEntities} from '../src/world/nativeScenePlants';
import {readNativeProcAssets} from '../src/assets/nativeProcAssets';
import {readSceneCollisionSources} from '../src/assets/sceneCollisionSources';
import {readImgIndex} from '../src/assets/img';
import {PLAYER_CLASSIC_FILES} from '../src/assets/readPlayerBaseBody';
import {test,expect} from 'vitest';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {openAsBlob} from 'node:fs';
import {join,basename} from 'node:path';
import {gzipSync} from 'node:zlib';
import {planWorldFolder,type WorldFolderFile} from '../src/assets/worldFolder';
import {readScene} from '../src/assets/scene';
import {encodeScenePack} from '../src/assets/scenePack';

test.skipIf(!process.env.GTA_PUBLISH_PACK)('build the included GitHub Pages native scene',async()=>{
 const depot=process.env.GTA_CONTENT_DIR!;
 const archive=await openAsBlob(join(depot,'gta3.img'));Object.defineProperty(archive,'name',{value:'gta3.img'});
 const files:WorldFolderFile[]=[{path:'depot/gta3.img',file:archive as File}];
 const {resources}=JSON.parse(await readFile('scripts/content/world-sources.json','utf8'));
 for(const resource of resources){if(resource.path==='gta3.img'||resource.path==='scenes.json')continue;const path=resource.path;files.push({path:`depot/${path}`,file:new File([await readFile(join(depot,path))],basename(path))});}
 for(const path of [...PLAYER_CLASSIC_FILES.map(name=>`player/${name}`),'animations/ped.ifp'])files.push({path:`depot/${path}`,file:new File([await readFile(join(depot,path))],basename(path))});
 // The source lock uses the same manifest companion paths as the folder loader.
 const request=await planWorldFolder(files,'grove-street'),loaded=await readScene(request);
 expect(loaded.omitted).toBe(0);
 const vegetation=(await readSceneVegetation(request.environment))!;
 const entities=nativeScenePlantEntities(loaded.scene,vegetation.surfaceInfo,vegetation.objects,0);
 const surfaces=new Set(entities.flatMap(entity=>[...entity.collision.mesh.materials]));
 const names=[...new Set(vegetation.proceduralRules.filter(rule=>surfaces.has(rule.surface)).map(rule=>rule.modelName))];
 const collisions=await readSceneCollisionSources({file:request.file,allArchiveCollisions:true},await readImgIndex(request.file));
 const proceduralAssets=await readNativeProcAssets(names,{file:request.file,associations:request.associations,parents:request.parents,collisions:collisions.models!,objects:vegetation.objects});
 expect(proceduralAssets).toHaveLength(names.length);
 expect(vegetation.proceduralRules.filter(rule=>names.includes(rule.modelName)).every(rule=>rule.useGrid===0)).toBe(true);
 const buffers:Uint8Array[]=[],ids=new WeakMap<object,number>();
 async function binary(key:object,bytes:()=>Promise<Buffer>|Buffer){let id=ids.get(key);if(id!==undefined)return id;id=buffers.length;ids.set(key,id);buffers.push(new Uint8Array());buffers[id]=await bytes();return id;}
 async function encode(value:any):Promise<any>{
  if(value instanceof Blob)return {$native:'File',name:(value as File).name,type:value.type,buffer:await binary(value,async()=>Buffer.from(await value.arrayBuffer()))};
  if(ArrayBuffer.isView(value))return {$native:value.constructor.name,buffer:await binary(value.buffer,()=>Buffer.from(value.buffer)),offset:value.byteOffset,length:value.byteLength};
  if(Array.isArray(value))return Promise.all(value.map(encode));
  if(value&&typeof value==='object')return Object.fromEntries(await Promise.all(Object.entries(value).map(async([k,v])=>[k,await encode(v)])));
  return value;
 }
 const pack=await encode({parts:loaded.scene,timecycleBoxes:loaded.timecycleBoxes,proceduralAssets,environment:request.environment,datasetIdentity:WORLD_START.datasetIdentity,preferredSpawn:WORLD_START.spawn});
 const expanded=encodeScenePack(pack,buffers);expect(expanded.length).toBeLessThan(256*1024*1024);const data=gzipSync(expanded,{level:9});expect(data.length).toBeLessThan(50*1024*1024);
 await mkdir('public/play',{recursive:true});await writeFile(`public/play/${WORLD_START.file}`,data);
 await writeFile('/tmp/web-gta-pages-san-andreas-pack.json',JSON.stringify({region:'san-andreas',bytes:data.length,expandedBytes:expanded.length,parts:loaded.scene.length,instances:loaded.scene.reduce((n,p)=>n+p.placements.length,0),proceduralModels:proceduralAssets.length,environment:Object.keys(request.environment)},null,2));
},120000);
