import {readFileSync} from 'node:fs';
import {afterEach,expect,test,vi} from 'vitest';
import {Scene} from 'three';
import {ScriptObjectViews} from '../src/simulation/ScriptObjectViews';
import {readCol} from '../src/assets/col';
import {PED_ATTRACTOR} from '../src/assets/twoDEffect';
import type {WorldAttractor} from '../src/simulation/nativeScene';
import {ScmModelRequests} from '../src/engine/ScmModelRequests';
import {ScmObjects} from '../src/engine/ScmObjects';
const open=vi.hoisted(()=>vi.fn());vi.mock('../src/assets/staticWorldArchive',()=>({openStaticWorld:(...args:unknown[])=>open(...args)}));
afterEach(()=>{vi.useRealTimers();open.mockReset();});
function fixture(variants=0){
 const col=new Uint8Array(readFileSync('tests/fixtures/dragonff-collision-v2.col')),dff=new Uint8Array(readFileSync('tests/fixtures/dragonff-model.dff')),data=new Uint8Array(col.length+dff.length);data.set(col);data.set(dff,col.length);
 const entries=[{name:'fixture.col',offset:0,length:col.length,archivedSectors:0},{name:'diagnostic_col2.dff',offset:col.length,length:dff.length,archivedSectors:0}],read=vi.fn(async(from:number,to:number)=>data.slice(from,to)),file={size:data.length,readRange:read};
 open.mockResolvedValue({file,entries,entry:(name:string)=>entries.find(e=>e.name===name)});
 const aliases=Array.from({length:variants},(_,i)=>({id:5000+i,model:'object'+i,dictionary:'none',section:'objs'}));
 for(const alias of aliases)entries.push({...entries[1],name:alias.model+'.dff'});
 const views=new ScriptObjectViews(new Scene(),'fixture',[...aliases,{id:102,model:'diagnostic_col2',dictionary:'none',section:'objs'},{id:103,model:'without_col',dictionary:'none',section:'objs'}]),bounds=readCol(col)[0].bounds;
 return {views,read,bounds:{min:{x:bounds.min[0],y:bounds.min[1],z:bounds.min[2]},max:{x:bounds.max[0],y:bounds.max[1],z:bounds.max[2]}}};
}

test('a collision loaded before its bounds query supplies dimensions immediately',async()=>{
 const {views,bounds}=fixture();try{expect((await views.sceneModelPart(102))?.collision).toBeDefined();expect(views.modelBounds(102)).toEqual(bounds);expect(views.modelBounds('DIAGNOSTIC_COL2')).toEqual(bounds);}finally{views.dispose();}
});

test('a bounds query during another collision consumer’s load resolves without starting a second load',async()=>{
 const {views,read,bounds}=fixture();let release!:()=>void;const gate=new Promise<void>(r=>release=r),original=read.getMockImplementation()!;read.mockImplementation(async(from,to)=>{if(from===0)await gate;return original(from,to);});
 try{const pending=views.sceneModelPart(102);await vi.waitFor(()=>expect(read).toHaveBeenCalled());expect(views.modelBounds(102)).toBeUndefined();expect(views.modelBounds(102)).toBeUndefined();release();await pending;expect(views.modelBounds(102)).toEqual(bounds);expect(read.mock.calls.filter(([from])=>from===0)).toHaveLength(2);}finally{release();views.dispose();}
});

test('missing model or absent collision resolves to null rather than pending forever',async()=>{
 const {views}=fixture();try{expect(views.modelBounds(999)).toBeNull();expect(views.modelBounds(103)).toBeUndefined();await vi.waitFor(()=>expect(views.modelBounds(103)).toBeNull());}finally{views.dispose();}
});

test('a transient collision read failure does not poison bounds as permanently absent',async()=>{
 vi.useFakeTimers();const {views,read,bounds}=fixture(),original=read.getMockImplementation()!;let failed=false;read.mockImplementation(async(from,to)=>{if(from===0&&!failed){failed=true;throw Error('temporary COL download failure');}return original(from,to);});
 try{expect(views.modelBounds(102)).toBeUndefined();await vi.waitFor(()=>expect(views.error).toContain('temporary COL'));expect(views.modelBounds(102)).toBeUndefined();await vi.advanceTimersByTimeAsync(2001);expect(views.modelBounds(102)).toBeUndefined();await vi.waitFor(()=>expect(views.modelBounds(102)).toEqual(bounds));}finally{views.dispose();}
});

test('a prop that retires while its model loads leaves no late view',async()=>{
 const {views,read}=fixture();
 let release!:()=>void;
 const gate=new Promise<void>(resolve=>release=resolve),readBytes=read.getMockImplementation()!;
 read.mockImplementation(async(from,to)=>{await gate;return readBytes(from,to);});
 const objects=new ScmObjects(),add=()=>objects.create(102,{x:0,y:0,z:0},{external:false,missionCleanup:false});
 try{
  const retired=add();
  views.update(objects.all);
  await vi.waitFor(()=>expect(read).toHaveBeenCalled());
  objects.remove(retired.handle);
  views.update(objects.all);
  release();
  await views.sceneModelPart(102);
  await new Promise(resolve=>setImmediate(resolve));
  expect(views.groupFor(retired.handle)).toBeUndefined();

  const returned=add();
  views.update(objects.all);
  await vi.waitFor(()=>expect(views.groupFor(returned.handle)).toBeDefined());
 }finally{release();views.dispose();}
});

test('a loaded script prop contributes its transformed effect and current enable flag only in its area',async()=>{
 const {views}=fixture(),objects=new ScmObjects(),object=objects.create(102,{x:15,y:2,z:3},{external:false,missionCleanup:false});
 const scan=(height?:number)=>{const out:WorldAttractor[]=[];views.appendAttractors(objects.all,15,2,30,out,height);return out;};
 try{
  const part=await views.sceneModelPart(102);
  part!.model.geometries[0].effects=[{type:3,position:[2,0,1],attractor:{
   type:PED_ATTRACTOR.seat,queueDir:[1,0,0],useDir:[1,0,0],forwardDir:[1,0,0],
   scriptName:'',probability:100,lookProbability:0,flags:1,
  }}];
  object.heading=Math.PI/2;object.areaCode=2;object.usesCollision=false;views.visibleArea=()=>2;
  views.update(objects.all);
  await vi.waitFor(()=>expect(views.groupFor(object.handle)).toBeDefined());
  const [effect]=scan();
  expect(effect.position.map(n=>Math.round(n))).toEqual([15,4,4]);
  expect(effect.queueDir.map(n=>Math.round(n)+0)).toEqual([0,1,0]);
  expect(effect.enableDisabledAttractors).toBeUndefined();
  expect(scan(33)).toEqual([effect]);
  expect(scan(33.01)).toEqual([]);
  object.enableDisabledAttractors=true;
  expect(scan()[0]).toMatchObject({key:effect.key,enableDisabledAttractors:true});
  views.visibleArea=()=>0;
  expect(scan()).toEqual([]);
  expect(effect.objectOwner?.broken).toBe(false);
  views.visibleArea=()=>2;
  object.broken=true;
  expect(effect.objectOwner?.broken).toBe(true);
  expect(scan()).toEqual([]);
  objects.remove(object.handle);
  expect(scan()).toEqual([]);
 }finally{views.dispose();}
});

test.each(['geometry','collision'])('an immediate script retry can replace a failed %s read',async kind=>{
 vi.useFakeTimers();
 const {views,read,bounds}=fixture(),bytes=read.getMockImplementation()!,requests=new ScmModelRequests(),thread={};
 let failed=false;
 read.mockImplementation(async(from,to)=>{
  if(!failed&&(kind==='geometry')===(from>0)){failed=true;throw new TypeError('lost connection');}
  return bytes(from,to);
 });
 try{
  requests.request(views.scriptObjectModel('DIAGNOSTIC_COL2')!,thread);
  expect(requests.pending).toBe(true);
  await expect(requests.flushRequested()).rejects.toThrow('lost connection');
  expect(requests.ready(102)).toBe(false);
  expect(requests.pending).toBe(true);
  await requests.flushRequested();
  expect(requests.ready(102)).toBe(true);
  expect(requests.pending).toBe(false);
  expect(views.modelBounds(102)).toEqual(bounds);
  const reads=read.mock.calls.length;
  await vi.advanceTimersByTimeAsync(2100);
  await views.sceneModelPart(102);
  expect(read.mock.calls).toHaveLength(reads);
 }finally{requests.releaseThread(thread);views.dispose();}
});

test('released building models can leave the cache while shared requests stay resident',async()=>{
 const {views,read}=fixture(66),requests=new ScmModelRequests(),a={},b={};
 const model=views.scriptObjectModel(102)!;
 try{
  requests.request(model,a);
  requests.request(views.scriptObjectModel('DIAGNOSTIC_COL2')!,b);
  await requests.flushRequested();
  requests.releaseThread(a);
  for(let i=0;i<33;i++)await views.sceneModelPart(5000+i);
  expect(model.resident!()).toBe(true);
  const reads=read.mock.calls.length;
  await views.sceneModelPart(102);
  expect(read.mock.calls).toHaveLength(reads);
  requests.releaseThread(b);
  for(let i=33;i<66;i++)await views.sceneModelPart(5000+i);
  expect(model.resident!()).toBe(false);
  expect(views.scriptObjectModel(5065)?.resident?.()).toBe(true);
 }finally{views.dispose();}
});

test('a full terrain model can supply a requested prop without a second geometry read',async()=>{
 const {views,read}=fixture();
 try{
  const terrain=await views.sceneModelPart(102);
  views.worldModel=name=>name==='without_col'?terrain:undefined;
  const missing=views.scriptObjectModel(103)!;
  expect(missing.resident!()).toBe(true);
  const reads=read.mock.calls.length;
  const owner={};
  await missing.retain(owner);
  views.worldModel=undefined;
  expect((await views.sceneModelPart(103))?.model).toBe(terrain?.model);
  expect(read.mock.calls).toHaveLength(reads);
  missing.release(owner);
 }finally{views.dispose();}
});

test('a live script object remains a source for a later mission after cache eviction',async()=>{
 const {views,read}=fixture(34),objects=new ScmObjects();
 const object=objects.create(102,{x:0,y:0,z:0},{external:false,missionCleanup:false});
 try{
  views.update(objects.all);
  await vi.waitFor(()=>expect(views.groupFor(object.handle)).toBeDefined());
  for(let i=0;i<34;i++)await views.sceneModelPart(5000+i);
  const model=views.scriptObjectModel('DIAGNOSTIC_COL2')!;
  expect(model.resident!()).toBe(true);
  // This fixture has no physics world. Its first retain still has to look
  // up collision, but the live view should supply the geometry.
  const geometryReads=()=>read.mock.calls.filter(([from])=>from!==0).length;
  const reads=geometryReads(),owner={};
  await model.retain(owner);
  expect(geometryReads()).toBe(reads);
  expect(views.modelBounds(102)).toBeTruthy();
  model.release(owner);
 }finally{views.dispose();}
});
