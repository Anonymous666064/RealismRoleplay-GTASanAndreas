import {expect,test} from 'vitest';
import {NativeAudioEngine,NATIVE_AUDIO_FRAME_MS} from '../src/audio/native/NativeAudioEngine';
import {readFileSync} from 'node:fs';
import {NativeBankLoader,BANK,type NativeBankManifest} from '../src/audio/native/NativeBankLoader';
import type {NativeCamera} from '../src/audio/native/NativeSound';
const camera=(x=0,y=0,z=0):NativeCamera=>({position:{x,y,z},right:{x:1,y:0,z:0},forward:{x:0,y:1,z:0},up:{x:0,y:0,z:1},firstPerson:false,justSwitched:false});
const flush=()=>new Promise(r=>setTimeout(r,0));
function syntheticBank(count:number){
  const samples=800,bytes=new Uint8Array(4804+count*samples*2),view=new DataView(bytes.buffer);view.setUint16(0,count,true);
  for(let i=0;i<count;i++){const e=4+i*12;view.setUint32(e,i*samples*2,true);view.setUint32(e+4,0xffffffff,true);view.setUint16(e+8,8000,true);view.setInt16(e+10,0,true);}
  return {bytes,dataBytes:count*samples*2};
}
// Use the shipped loop with its two start phases. A 100 ms one-shot can
// finish before the same wall is sampled twice. Stub unrelated banks.
const manifest:NativeBankManifest=JSON.parse(readFileSync('public/play/audio/banks.json','utf8'));
const cityBank=manifest.banks.find(b=>b.id===BANK.frontendGame)!;
const cityBytes=new Uint8Array(readFileSync('public/play/audio/'+cityBank.path));
const stub=syntheticBank(6);
function engine(){
  const banks=manifest.banks.map(b=>b.id===cityBank.id?b:{...b,bytes:stub.bytes.length,dataBytes:stub.dataBytes,sounds:6});
  const loader=new NativeBankLoader({...manifest,banks},async b=>b.id===cityBank.id?cityBytes:stub.bytes);
  let n=0;return new NativeAudioEngine(loader,undefined,()=>((n++*.6180339)%1));
}
const cityInput=(over={})=>({rain:0,windClipped:0,lightningDuration:0,noRain:false,outside:true,cameraZ:10,
  city:{camPos:{x:0,y:0,z:5},camRight:{x:1,y:0,z:0},camForward:{x:0,y:1,z:0},playerPos:{x:0,y:0,z:0},inVehicle:false,moveSpeed:{x:0,y:0,z:0},los:()=>undefined,...over}});

test('city noise starts its stereo bed outside and stays silent indoors',{timeout:30000},async()=>{
  const e=engine();await flush();
  for(let i=0;i<5;i++){e.frame(NATIVE_AUDIO_FRAME_MS,()=>({camera:camera(),vehicles:[],weather:cityInput()}));await flush();}
  const bed=e.manager.sounds.filter(s=>s.inUse&&s.event===3);
  expect(bed).toHaveLength(2);
  expect(bed.map(s=>s.sound)).toEqual([0,0]);
  // Indoors the bed fades out.
  for(let i=0;i<60;i++){e.frame(NATIVE_AUDIO_FRAME_MS,()=>({camera:camera(),vehicles:[],weather:{...cityInput(),outside:false}}));await flush();}
  expect(e.manager.sounds.filter(s=>s.inUse&&s.event===3)).toHaveLength(0);
});

test('city noise whooshes speed up past lateral geometry when driving',{timeout:30000},async()=>{
  const e=engine();await flush();
  e.eventVolumes=new Int8Array(45402);
  for(let i=0;i<5;i++){e.frame(NATIVE_AUDIO_FRAME_MS,()=>({camera:camera(),vehicles:[],weather:cityInput({inVehicle:true,moveSpeed:{x:0,y:2,z:0},los:()=>({point:{x:4+i,y:1,z:5},physical:{x:0,y:0,z:0},entity:i})}) as never}));await flush();}
  const bed=e.manager.sounds.filter(s=>s.inUse&&s.event===3);
  expect(bed.length).toBeGreaterThanOrEqual(1);
  expect(Math.max(...bed.map(s=>s.speed))).toBeGreaterThan(1.75);
  // The same entity a frame later is not new: the bed goes back to its normal speed.
  for(let i=0;i<3;i++){e.frame(NATIVE_AUDIO_FRAME_MS,()=>({camera:camera(),vehicles:[],weather:cityInput({inVehicle:true,moveSpeed:{x:0,y:2,z:0},los:()=>({point:{x:4,y:1,z:5},physical:{x:0,y:0,z:0},entity:'wall'})}) as never}));await flush();}
  expect(Math.max(...e.manager.sounds.filter(s=>s.inUse&&s.event===3).map(s=>s.speed))).toBe(1);
});

test('the two channels listen outwards on opposite sides and a wall can pass twice',async()=>{
 const e=engine();await flush();
 e.eventVolumes=new Int8Array(45402);
 const probes:number[][]=[];
 let wall=false;
 const input=cityInput({camPos:{x:0,y:0,z:0},inVehicle:true,moveSpeed:{x:0,y:.54,z:0},
  los:(from:{x:number},to:{x:number})=>{
   probes.push([from.x,to.x]);
   return wall&&from.x>0?{point:{x:3,y:0,z:0},physical:{x:0,y:0,z:0},entity:'wall'}:undefined;
  }});
 for(let i=0;i<5;i++){e.frame(NATIVE_AUDIO_FRAME_MS,()=>({camera:camera(),vehicles:[],weather:input as never}));await flush();}
 const bed=e.manager.sounds.filter(s=>s.inUse&&s.event===3);
 expect(bed.map(s=>s.currPos.x).sort((a,b)=>a-b)).toEqual([-.906,.906]);
 const right=bed.find(s=>s.currPos.x>0)!,left=bed.find(s=>s.currPos.x<0)!;
 probes.length=0;
 const tick=()=>{for(const s of bed)e.weather.updateParameters(s,1);};
 left.volume=right.volume=0;
 wall=true;tick();
 expect(probes).toContainEqual([1,4]);
 expect(probes).toContainEqual([-1,-4]);
 const peak=20*Math.log10((1-2/6)*.2)+30;
 expect(right.volume).toBeCloseTo(peak,5);
 expect(right.speed).toBeCloseTo(2.1,5);
 expect(left.speed).toBe(1);
 tick();
 expect(right.speed).toBe(1);
 expect(right.volume).toBeCloseTo(peak-1.6,5);
 wall=false;tick();
 wall=true;tick();
 expect(right.speed).toBeCloseTo(2.1,5);
});

test('a wall beside the opening street is sampled at rider height, ignoring sensors',async()=>{
 const {default:rapier}=await import('@dimforge/rapier3d-compat');
 const {cityNoiseProbe}=await import('../src/audio/native/worldVehicleAudio');
 await rapier.init();
 const world=new rapier.World({x:0,y:0,z:0});
 try{
  // Riding east, camera right is south (negative native Y, positive Rapier Z).
  world.createCollider(rapier.ColliderDesc.cuboid(3,1,.1).setTranslation(1345,23,1150).setSensor(true));
  const wall=world.createCollider(rapier.ColliderDesc.cuboid(3,1,.25).setTranslation(1345,23,1151.25));
  world.step();
  const probe=cityNoiseProbe(world,rapier),from={x:1345,y:-1149,z:23},to={...from,y:-1152};
  expect(probe(from,to)).toEqual({entity:wall.handle,point:{x:1345,y:-1151,z:23},physical:{x:0,y:0,z:0}});
  expect(probe({...from,z:26},{...to,z:26})).toBeUndefined();
  expect(probe(from,from)).toBeUndefined();
 }finally{world.free();}
});
