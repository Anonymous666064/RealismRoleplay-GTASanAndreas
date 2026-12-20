import {expect,test} from 'vitest';
import {discoverDistricts,indexDistrictSources} from '../src/assets/discoverDistricts';
import {PermanentObjectPlacements} from '../src/assets/permanentObjectPlacements';
import {readImgIndex} from '../src/assets/img';
import {imgFixture} from './fixtures/native-assets';
const ipl=(name:string,x:number,interior=0)=>new File([`inst\n1 terrain ${interior} ${x} 0 0 0 0 0 1 -1\nend`],name);
test('finds overlapping supplied districts, excludes interior-only and distant sources',async()=>{
 const file=new File([imgFixture([]) as BlobPart],'gta3.img'),paths=new Map([['ipl/a/east.ipl',ipl('east.ipl',0)],['ipl/b/west.ipl',ipl('west.ipl',1)],['ipl/c/far.ipl',ipl('far.ipl',100)],['ipl/d/inside.ipl',ipl('inside.ipl',0,1)]]);
 expect(await discoverDistricts(file,await readImgIndex(file),paths,[],{x:0,y:0,radius:2})).toEqual(['a/east','b/west']);
 await expect(discoverDistricts(file,await readImgIndex(file),paths,[],{x:1000,y:0,radius:2})).rejects.toThrow('No supplied district');
});
test('includes archived binary placements even when the external IPL has no instances',async()=>{
 const bytes=new Uint8Array(116),v=new DataView(bytes.buffer);bytes.set(new TextEncoder().encode('bnry'));v.setUint32(4,1,true);v.setUint32(28,76,true);v.setFloat32(76,10,true);v.setFloat32(100,1,true);v.setInt32(104,1,true);v.setInt32(112,-1,true);
 const file=new File([imgFixture([{name:'east_stream0.ipl',bytes}]) as BlobPart],'gta3.img');
 expect(await discoverDistricts(file,await readImgIndex(file),new Map([['ipl/a/east.ipl',new File(['inst\nend'],'east.ipl')]]),[],{x:10,y:0,radius:1})).toEqual(['a/east']);
});
test('rejects excessive district overlap rather than silently dropping sources',async()=>{
 const file=new File([imgFixture([]) as BlobPart],'gta3.img'),paths=new Map(Array.from({length:17},(_,i)=>[`ipl/a/d${i}.ipl`,ipl(`d${i}.ipl`,0)]));
 await expect(discoverDistricts(file,await readImgIndex(file),paths,[],{x:0,y:0,radius:1})).rejects.toThrow('more than 16 districts');
 await expect(discoverDistricts(file,await readImgIndex(file),new Map(),[],{x:0,y:0,radius:1})).rejects.toThrow('1–100 IPL');
});

test('permanent object metadata preserves text identity and binary children only classify their LOD parents',async()=>{
 const bytes=new Uint8Array(116),view=new DataView(bytes.buffer);
 bytes.set(new TextEncoder().encode('bnry'));
 view.setUint32(4,1,true);view.setUint32(28,76,true);view.setFloat32(100,1,true);view.setInt32(104,2,true);view.setInt32(112,0,true);
 const file=new File([imgFixture([{name:'east_stream0.ipl',bytes}]) as BlobPart],'gta3.img');
 const paths=new Map([['ipl/a/east.ipl',ipl('East.ipl',10)],['ipl/a/west.ipl',ipl('West.ipl',100)]]);
 const {permanentObjects}=await indexDistrictSources(file,await readImgIndex(file),paths,[],false,{
  loadList:['ipl/a/west.ipl','ipl/a/east.ipl'],dummyModels:new Set(['terrain']),
 });
 const index=new PermanentObjectPlacements('sample',permanentObjects);
 const [west,east]=[...index.candidates(1)];
 expect(west).toMatchObject({key:'["sample","west.ipl","text",0]',kind:'dummy',position:{x:100,y:0,z:0}});
 expect(east).toMatchObject({key:'["sample","east.ipl","text",0]',kind:'lod',position:{x:10,y:0,z:0}});
 expect([...index.candidates(2)]).toEqual([]);
 expect([...index.candidates(1,{x:0,y:0,radius:10})]).toEqual([]);
 expect([...index.candidates(1,{x:0,y:0,radius:11})]).toEqual([east]);
 const bounds={minX:9,minY:-1,maxX:11,maxY:1};
 index.replaceModel('EAST.ipl',0,2,bounds);
 expect([...index.candidates(1)]).toEqual([west]);
 expect([...index.candidates(2)]).toEqual([{...east,bounds}]);
 index.replaceModel('East.ipl',0,1,east.bounds);
 expect([...index.candidates(1)]).toEqual([west,east]);
});
