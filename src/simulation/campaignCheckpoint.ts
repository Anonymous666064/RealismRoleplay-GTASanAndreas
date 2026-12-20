import {requireAsset} from '../assets/binary';
import {decodeScmInstructions,readScmHeader} from '../assets/scm';
import type {ScmRuntime} from '../engine/ScmRuntime';
import {NUM_SCRIPT_BRAINS} from '../engine/ScmScriptBrains';
import {ZONE_GANG_COUNT} from '../engine/ScmZones';

// CTheScripts::Save / Load (0x5D4C40). Only MAIN offsets are portable across
// sessions. The archive supplies the immutable chunk header and executable bytes.
const layouts=new WeakMap<Uint8Array,{id:string;size:number;instructions:Set<number>;streams:number}>();
function layout(file:Uint8Array){
 const cached=layouts.get(file);if(cached)return cached;
 const h=readScmHeader(file);
 let checksum=2166136261;
 for(const byte of file)checksum=Math.imul(checksum^byte,16777619);
 const result={id:[h.build,file.length,checksum>>>0].join('-'),size:h.globalBytes,streams:h.streamed.length,
  instructions:new Set(decodeScmInstructions(file,h.entry,h.mainSize).map(i=>i.offset))};
 layouts.set(file,result);return result;
}
function encode(bytes:Uint8Array){
 let binary='';
 for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
 return btoa(binary);
}
function decode(text:string,size:number){
 requireAsset(typeof text==='string'&&text.length===4*Math.ceil(size/3),'Invalid script checkpoint size.');
 const data=atob(text);
 requireAsset(data.length===size,'Incomplete script checkpoint.');
 return Uint8Array.from(data,c=>c.charCodeAt(0));
}
function snapshot(runtime:ScmRuntime,now:number,gangWars:boolean,nextAttackMs?:number){
 const game=runtime.game,archive=layout(runtime.scriptArchive!);
 const bytes=runtime.scriptSpace.slice(8,8+archive.size);
 // PSAVE1 temporarily owns ONMISSION while the save menu is open.
 if(game.onAMissionFlag)new DataView(bytes.buffer).setInt32(game.onAMissionFlag-8,0,true);
 const threads=runtime.active.reverse().filter(({thread:t})=>!t.isExternal&&t.externalType===-1).map(({id,thread:t})=>{
  requireAsset(!t.base&&t.scriptSpace===runtime.scriptSpace&&!t.terminated&&!t.thisMustBeTheOnlyMissionRunning,'Cannot save a mission thread.');
  return {id,ip:t.ip,name:t.name,stack:t.stack,locals:encode(new Uint8Array(t.locals.buffer,t.locals.byteOffset,t.locals.byteLength)),
   delay:Math.max(0,t.wakeTime-Math.floor(now)),logical:t.logical,condition:t.condition,skip:t.sceneSkipIp,
   cleanup:t.usesMissionCleanup,death:t.deathArrestEnabled,arrested:t.doneDeathArrest,text:t.isTextBlockOverride};
 });
 return {version:1,archive:archive.id,globals:encode(bytes),threads,flag:game.onAMissionFlag,
  passed:game.missionPassedKey,age:game.missionPassedAge(now),
  floats:Array.from(game.stats.floats),ints:Array.from(game.stats.ints),brains:game.scriptBrains.brains,
  pickups:game.pickups.checkpoint(),radar:game.radar.traces,zones:game.zones.all,gangWars,nextAttackMs};
}
export type CampaignCheckpoint=ReturnType<typeof snapshot>;
const int=(n:number,max=0x7fffffff,min=0)=>Number.isInteger(n)&&n>=min&&n<=max;
const word=(n:number)=>int(n,0x7fffffff,-0x80000000);
const byte=(n:number)=>int(n,255);
const finite=(n:number)=>Number.isFinite(n)&&Number.isFinite(Math.fround(n));
const label=(s:string)=>typeof s==='string'&&s.length<=32;
const model=(v:number|string)=>typeof v==='string'?label(v):word(v);
const position=(v:{x:number;y:number;z:number})=>[v.x,v.y,v.z].every(finite);
function check(ok:unknown):asserts ok{requireAsset(ok,'Invalid campaign checkpoint.');}
function validate(runtime:ScmRuntime,data:CampaignCheckpoint){
 const file=runtime.scriptArchive;check(file);
 const archive=layout(file),game=runtime.game;
 check(data.version===1&&data.archive===archive.id&&data.flag===game.onAMissionFlag);
 check(data.flag===0||int(data.flag,archive.size+4,8)&&data.flag%4===0);
 const globals=decode(data.globals,archive.size);
 if(data.flag)check(new DataView(globals.buffer).getInt32(data.flag-8,true)===0);
 check(Array.isArray(data.threads)&&int(data.threads.length,96,1));
 const ids=new Set<number>();
 const locals=data.threads.map(t=>{
  check(int(t.id,95)&&!ids.has(t.id)&&label(t.name)&&archive.instructions.has(t.ip));
  ids.add(t.id);
  check(Array.isArray(t.stack)&&t.stack.length<=8&&t.stack.every(ip=>archive.instructions.has(ip)));
  check(int(t.delay,0xffffffff)&&(int(t.logical,9)||int(t.logical,29,21)));
  check(t.skip===undefined||t.skip===0||archive.instructions.has(t.skip));
  check([t.condition,t.cleanup,t.death,t.arrested,t.text].every(b=>typeof b==='boolean'));
  return decode(t.locals,136);
 });
 check(int(data.age,0xffffffff,-1)&&(data.passed===undefined||label(data.passed)));
 check(Array.isArray(data.floats)&&data.floats.length===game.stats.floats.length&&data.floats.every(finite));
 check(Array.isArray(data.ints)&&data.ints.length===game.stats.ints.length&&data.ints.every(word));
 check(Array.isArray(data.brains)&&data.brains.length<=NUM_SCRIPT_BRAINS);
 for(const b of data.brains)check(int(b.streamedScriptIndex,archive.streams-1)&&int(b.typeOfBrain,5)&&
  (b.model===undefined||model(b.model))&&(b.name===undefined||label(b.name))&&word(b.percentageChance)&&
  finite(b.activationRadius)&&word(b.objectGroupingId)&&typeof b.active==='boolean');
 const p=data.pickups,handles=new Set<number>();
 check(int(p.next,0x7fffffff,1)&&Array.isArray(p.rows)&&p.rows.length<=2000&&int(p.nextReport,19)&&
  Array.isArray(p.reports)&&p.reports.length===20&&p.reports.every(word));
 for(const row of p.rows){
  check(int(row.handle,p.next-1,1)&&!handles.has(row.handle)&&model(row.model)&&byte(row.type)&&word(row.ammo)&&
   position(row.position)&&typeof row.collected==='boolean'&&(row.price===undefined||word(row.price))&&
   (row.moneyPerDay===undefined||finite(row.moneyPerDay))&&(row.text===undefined||label(row.text)));
  handles.add(row.handle);
 }
 check(Array.isArray(data.radar)&&data.radar.length===game.radar.traces.length);
 for(const r of data.radar)check(position(r.position)&&int(r.counter,65535)&&int(r.type,8)&&
  [r.entityHandle,r.colour,r.sprite,r.blipSize,r.display,r.coordAppearance,r.appearance,r.sphereRadius].every(finite)&&
  (r.entryExit===null||word(r.entryExit))&&[r.bright,r.tracking,r.shortRange,r.friendly,r.remain,r.fade].every(v=>typeof v==='boolean'));
 check(typeof data.gangWars==='boolean'&&(data.nextAttackMs===undefined||finite(data.nextAttackMs)));
 check(Array.isArray(data.zones)&&data.zones.length===game.zones.all.length);
 for(const z of data.zones)check(Array.isArray(z.gangStrength)&&z.gangStrength.length===ZONE_GANG_COUNT&&z.gangStrength.every(byte)&&
  byte(z.dealerStrength)&&byte(z.popType)&&byte(z.radarMode)&&byte(z.races)&&typeof z.noCops==='boolean'&&
  Array.isArray(z.colour)&&z.colour.length===4&&z.colour.every(byte));
 return {globals,locals};
}
export function captureCampaign(runtime:ScmRuntime,now:number,scripted:boolean,gangWars=false,nextAttackMs?:number){
 if(!runtime.scriptArchive||runtime.game.alreadyRunningAMissionScript||runtime.missionRunning||(!scripted&&runtime.playerOnAMission()))return;
 const data=structuredClone(snapshot(runtime,now,gangWars,nextAttackMs));
 validate(runtime,data);
 return data;
}
export function restoreCampaign(runtime:ScmRuntime,saved:CampaignCheckpoint,now:number){
 const data=structuredClone(saved),{globals,locals}=validate(runtime,data),game=runtime.game;
 const threads=runtime.replaceMainThreads(data.threads);
 runtime.scriptSpace.set(globals,8);
 threads.forEach((t,i)=>{
  const row=data.threads[i];
  t.name=row.name;t.logical=row.logical;t.condition=row.condition;t.wakeTime=(now+row.delay)>>>0;
  t.usesMissionCleanup=row.cleanup;t.deathArrestEnabled=row.death;t.doneDeathArrest=row.arrested;
  t.isTextBlockOverride=row.text;t.sceneSkipIp=row.skip;t.restoreMainStack(row.stack);
  new Uint8Array(t.locals.buffer,t.locals.byteOffset,t.locals.byteLength).set(locals[i]);
 });
 game.stats.floats.set(data.floats);game.stats.ints.set(data.ints);
 game.missionPassedKey=data.passed;game.restoreMissionPassedAge(now,data.age);
 game.scriptBrains.brains.splice(0,Infinity,...data.brains);
 game.pickups.restoreCheckpoint(data.pickups);
 game.radar.traces.splice(0,Infinity,...data.radar);
 data.zones.forEach(({gangStrength,dealerStrength,popType,radarMode,noCops,races,colour},i)=>{
  Object.assign(game.zones.all[i],{gangStrength,dealerStrength,popType,radarMode,noCops,races,colour});
 });
 runtime.world?.setGangWarsActive?.(data.gangWars);
}
