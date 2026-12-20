import {expect,test,vi} from 'vitest';
const open=vi.fn();
const readRegion=vi.fn();
vi.mock('../src/assets/staticWorldSource',()=>({
 openStaticWorldSource:(...args:unknown[])=>open(...args),
 readStaticWorldRegion:(...args:unknown[])=>readRegion(...args),
}));
vi.mock('../src/assets/staticWorldArchive',()=>({pruneWorldCache:async()=>0}));
test('a world source that failed to open at startup is opened again by the next terrain request',async()=>{
 const posted:{type:string;followId?:number}[]=[];
 const worker={postMessage:(message:{type:string;followId?:number})=>{posted.push(message);},onmessage:undefined as undefined|((event:{data:unknown})=>Promise<void>)};
 vi.stubGlobal('self',worker);
 const world={source:{hashes:()=>[]},datasetIdentity:'archive',planner:{interiorBounds:async()=>[]},carGenerators:[],occluders:[],pickups:[],stuntJumps:[],savePoints:[],radarBlips:[],restartPoints:[],garages:[],scriptBytes:new Uint8Array()};
 open.mockRejectedValueOnce(new Error('World manifest download failed.')).mockResolvedValue(world);
 readRegion.mockResolvedValue({parts:[]});
 try{
  await import('../src/assets/staticWorld.worker');
  await worker.onmessage!({data:{action:'initialize',base:'https://example.test/play/world/'}});
  expect(posted.map(m=>m.type)).toEqual(['error']);
  const region={x:0,y:0,radius:10},keys=['lamp','/distant/building'];
  await worker.onmessage!({data:{action:'region',id:1,region,resident:{datasetIdentity:'bootstrap',keys}}});
  expect(posted.find(m=>m.type==='terrain')?.followId).toBe(1);
  expect(readRegion).toHaveBeenLastCalledWith(world,region,[]);
  await worker.onmessage!({data:{action:'region',id:2,region,resident:{datasetIdentity:'archive',keys}}});
  expect(posted.at(-1)?.followId).toBe(2);
  expect(readRegion).toHaveBeenLastCalledWith(world,region,keys);
  expect(open).toHaveBeenCalledTimes(2);

  let rejectFollow!:(error:Error)=>void;
  readRegion.mockImplementationOnce(()=>new Promise((_,reject)=>{rejectFollow=reject;}));
  const failedFollow=worker.onmessage!({data:{action:'region',id:3,region}});
  await worker.onmessage!({data:{action:'region',id:-1,region:{...region,x:15}}});
  rejectFollow(new Error('Terrain chunk unavailable.'));
  await failedFollow;
  expect(posted.slice(-2).map(({type,followId})=>[type,followId])).toEqual([['error',3],['terrain',-1]]);

  // The latest follow supersedes both the decoded but unposted window and a queued follow. The transfer still runs.
  let finishFollow!:(window:{parts:unknown[]})=>void;
  readRegion.mockClear().mockImplementationOnce(()=>new Promise(resolve=>{finishFollow=resolve;}));
  const obsolete=worker.onmessage!({data:{action:'region',id:4,region:{...region,x:40}}});
  await vi.waitFor(()=>expect(readRegion).toHaveBeenCalledTimes(1),{interval:1});
  await worker.onmessage!({data:{action:'region',id:5,region:{...region,x:50}}});
  await worker.onmessage!({data:{action:'region',id:-2,region:{...region,x:20}}});
  await worker.onmessage!({data:{action:'region',id:6,region:{...region,x:60}}});
  const sent=posted.length;
  finishFollow({parts:[]});
  await obsolete;
  expect(posted.slice(sent).map(({type,followId})=>[type,followId])).toEqual([['terrain',-2],['terrain',6]]);
  expect(readRegion.mock.calls.map(([,region])=>region.x)).toEqual([40,20,60]);
 }finally{vi.unstubAllGlobals();}
});
