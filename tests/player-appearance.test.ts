import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {expect,test,vi} from 'vitest';
import {playerAppearance,PlayerAppearance} from '../src/assets/playerAppearance';
import {stylePlayerHair} from '../src/assets/playerHair';
import {PLAYER_CLASSIC_FILES,readPlayerBaseBody} from '../src/assets/readPlayerBaseBody';
import {nativeUppercaseKey} from '../src/engine/nativeKeyGen';
import {ScmClothes} from '../src/engine/ScmClothes';

const root='public/play/world/files';
const parts=()=>new Map(PLAYER_CLASSIC_FILES.map(name=>[name,new Uint8Array(readFileSync(root+'/player/'+name))]));
const items=readFileSync(root+'/data/shopping.dat','utf8').split('section Haircuts')[1].split(/\bend\b/)[0]
 .split('\n').map(line=>line.trim()).filter(line=>line&&!line.startsWith('#')).map(line=>line.split(/\s+/)[0]);
const hash=(b:ReturnType<typeof readPlayerBaseBody>)=>createHash('sha256')
 .update(b.model.geometries[1].positions).update(b.textures[1].mips[0].data).digest('hex');

test('each haircut in the shipped shop has a distinct appearance and leaves the base available for cancel',()=>{
 const base=readPlayerBaseBody(parts(),{normal:.95,fat:0,ripped:.05},'classic');
 const original=hash(base),seen=new Map<string,string>();
 expect(items.length).toBeGreaterThan(30);
 for(const name of items){
  const item=stylePlayerHair(base,nativeUppercaseKey(name)),digest=hash(item);
  expect(seen.get(digest),name).toBeUndefined();
  seen.set(digest,name);
  const head=item.model.geometries[1],vertices=head.positions.length/3;
  expect(head.skin!.weights.length).toBe(vertices*4);
  expect(head.skin!.indices.length).toBe(vertices*4);
  expect(head.normals!.length).toBe(vertices*3);
  expect(head.uvs[0].length).toBe(vertices*2);
  expect(head.indices.every(i=>i<vertices)).toBe(true);
  expect(head.meshes!.reduce((n,s)=>n+s.count,0)).toBe(head.indices.length);
  expect(head.materialIds.length*3).toBe(head.indices.length);
  expect(head.positions.every(Number.isFinite)).toBe(true);
  expect(head.positions.subarray(0,base.model.geometries[1].positions.length)).toEqual(base.model.geometries[1].positions);
  for(let j=base.model.geometries[1].positions.length;j<head.normals!.length;j+=3){
   const length=Math.hypot(head.normals![j],head.normals![j+1],head.normals![j+2]);
   if(Math.abs(length-1)>.001)throw new Error(name+' normal at '+j+' has length '+length);
  }
  expect(item.model.geometries[0]).toBe(base.model.geometries[0]);
  expect(item.textures[0]).toBe(base.textures[0]);
 }
 expect(hash(base)).toBe(original);
 expect(stylePlayerHair(base,nativeUppercaseKey('player_face'))).toBe(base);
 expect(stylePlayerHair(base,0xdeadbeef)).toBe(base);
});

test('switching haircuts reuses one decoded body and retrying a rejected installation still works',async()=>{
 const files=[...parts()].map(([name,bytes])=>new File([bytes],name));
 const reads=vi.spyOn(files[0],'arrayBuffer');
 const model=new PlayerAppearance(files,{}),clothes=new ScmClothes();
 const look=(name:string,fat=200)=>{
  clothes.setTextureAndModel(name,'head',1);
  return playerAppearance(fat,50,clothes);
 };
 const install=vi.fn(()=>true);
 await model.update(look('player_face'),install);
 const normal=model.requested;
 expect(install).toHaveBeenLastCalledWith(expect.anything(),false);
 expect(reads).toHaveBeenCalledTimes(1);
 const first=look('tash');
 await model.update(first,()=>false);
 expect(model.requested).toBe(normal);
 await model.update(first,install);
 expect(model.requested).toBe(first);
 expect(install).toHaveBeenLastCalledWith(expect.anything(),true);
 await model.update(look('goatee'),install);
 expect(reads).toHaveBeenCalledTimes(1);
 await model.update(look('goatee',1000),install);
 expect(install).toHaveBeenLastCalledWith(expect.anything(),false);
 expect(reads).toHaveBeenCalledTimes(2);
});

test('a pending preview cannot replace the restored style after a slow file read',async()=>{
 const files=[...parts()].map(([name,bytes])=>new File([bytes],name));
 const model=new PlayerAppearance(files,{}),clothes=new ScmClothes();
 const original=model.requested,install=vi.fn(()=>true);
 const bytes=await files[0].arrayBuffer();
 let start!:()=>void,finish!:(data:ArrayBuffer)=>void;
 const started=new Promise<void>(resolve=>{start=resolve;});
 vi.spyOn(files[0],'arrayBuffer').mockImplementationOnce(()=>new Promise(resolve=>{
  finish=resolve;start();
 }));
 clothes.setTextureAndModel('afro','afro',1);
 const preview=model.update(playerAppearance(0,0,clothes),install);
 await started;
 await model.update(original,install);
 finish(bytes);
 await preview;
 expect(model.requested).toBe(original);
 expect(install).not.toHaveBeenCalled();
});

test('black tank preview and cancel change only the garment, even with a haircut',async()=>{
 const files=[...parts()].map(([name,bytes])=>new File([bytes],name));
 const model=new PlayerAppearance(files,{}),clothes=new ScmClothes();
 clothes.setTextureAndModel('tash','head',1);
 const preview=async(name:string)=>{
  clothes.setTextureAndModel(name,'vest',0);
  const install=vi.fn((_body:ReturnType<typeof readPlayerBaseBody>,_headOnly:boolean)=>true);
  await model.update(playerAppearance(200,50,clothes),install);
  expect(install).toHaveBeenCalledWith(expect.anything(),false);
  return install.mock.calls[0][0];
 };
 const white=await preview('vest'),black=await preview('vestblack'),cancel=await preview('vest');
 const pixels=(b:typeof white)=>b.textures[0].mips[0].data;
 const a=pixels(white),b=pixels(black);
 let changed=0;
 for(let i=0;i<a.length;i+=4){
  if(a[i+3]!==b[i+3]||b[i]>a[i])throw Error('Invalid garment shading');
  if(a[i]!==b[i])changed++;
 }
 expect(changed).toBeGreaterThan(1000);
 expect(changed).toBeLessThan(a.length/4);
 expect(hash(black)).toBe(hash(white));
 expect(Buffer.compare(Buffer.from(pixels(cancel)),Buffer.from(a))).toBe(0);
});
