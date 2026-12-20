import {expect,test} from 'vitest';
import {pathAreaMaps,worldPaths} from '../src/assets/worldPaths';

const areaSize=20; // Empty path area: five zero count fields.
function pathArchive(readArea:(id:number)=>Promise<Uint8Array<ArrayBuffer>>=async()=>new Uint8Array(areaSize)){
 const entries=new Map(Array.from({length:64},(_,id)=>{
  const name=`nodes${id}.dat`;
  return [name,{name,offset:id*areaSize,length:areaSize,archivedSectors:0}];
 }));
 const file=Object.assign(new File([new Uint8Array(entries.size*areaSize)],'gta3.img'),{
  readRange:(offset:number)=>readArea(offset/areaSize),
 });
 return worldPaths({file,entry:name=>entries.get(name)});
}

test('mission vehicles keep only path areas within their 300-unit rectangle',async()=>{
 const paths=pathArchive();
 try{
  await paths.loadAround(2600,-2600,[{x:-2260,z:2260}]);
  expect([...paths.areas.keys()].sort((a,b)=>a-b)).toEqual([0,1,8,9,54,55,62,63]);
  expect(paths.hasArea(-2260,2260)).toBe(true);
  await paths.loadAround(2600,-2600);
  expect([...paths.areas.keys()]).toEqual([54,55,62,63]);
  expect(paths.hasArea(-2260,2260)).toBe(false);
 }finally{pathAreaMaps.delete(paths.areas);}
});

test('overlapping path requests share reads and a late read cannot restore an abandoned region',async()=>{
 const reads:number[]=[];
 let finishFirst=()=>{};
 const firstRead=new Promise<Uint8Array<ArrayBuffer>>(resolve=>{finishFirst=()=>resolve(new Uint8Array(areaSize));});
 const paths=pathArchive(async id=>{reads.push(id);return id===0?firstRead:new Uint8Array(areaSize);});
 try{
  const earlier=paths.loadAround(-2600,2600),overlapping=paths.loadAround(-2600,2600);
  expect(reads).toEqual([0]);
  await paths.loadAround(2600,-2600);
  finishFirst();
  await Promise.all([earlier,overlapping]);
  expect(reads).toEqual([0,54,55,62,63]);
  expect([...paths.areas.keys()]).toEqual([54,55,62,63]);
 }finally{finishFirst();pathAreaMaps.delete(paths.areas);}
});

test('a road placement request shares its files without changing the streamed neighbourhood',async()=>{
 const reads:number[]=[];
 let finish=()=>{};
 const delayed=new Promise<Uint8Array<ArrayBuffer>>(resolve=>{finish=()=>resolve(new Uint8Array(areaSize));});
 const paths=pathArchive(async id=>{reads.push(id);return id===14?delayed:new Uint8Array(areaSize);});
 try{
  await paths.loadAround(410,21);
  const first=paths.readAreasNear(2074,1794,30),second=paths.readAreasNear(2074,1794,30);
  expect(paths.hasArea(410,21)).toBe(true);
  await paths.loadAround(2600,-2600);
  finish();
  expect((await first).map(a=>a.area)).toEqual([14]);
  expect((await first)[0]).toBe((await second)[0]);
  expect(reads.filter(id=>id===14)).toHaveLength(1);
  expect([...paths.areas.keys()]).toEqual([54,55,62,63]);
 }finally{finish();pathAreaMaps.delete(paths.areas);}
});
