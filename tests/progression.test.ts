import {beforeAll,expect,test} from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import {Progression} from '../src/simulation/Progression';
import {Simulation} from '../src/simulation/Simulation';
import {WeaponInventory} from '../src/weapons/Inventory';
import {readFileSync} from 'node:fs';
import {readWeaponData} from '../src/weapons/weaponData';
import {NativeDrivingTraining} from '../src/simulation/nativeDrivingTraining';
import {readActionReactionStats} from '../src/simulation/nativeStatReactions';
import {ScmGameState,STAT_CITY_UNLOCKED,STAT_FLYING_SKILL,STAT_MISSIONS_PASSED,STAT_PROGRESS_MADE,STAT_RESPECT_MISSION} from '../src/engine/ScmGameState';
import {captureIntroCheckpoint,readIntroCheckpoint,restoreIntroCheckpoint} from '../src/simulation/introCheckpoint';
import {readFlightSchoolLayout,readFlightSchoolProgress,writeFlightSchoolProgress} from '../src/assets/scmFlightSchool';
import {ScmRuntime} from '../src/engine/ScmRuntime';
import {BLIP_CONTACT_POINT,BLIP_DISPLAY_BOTH,BLIP_DISPLAY_BLIPONLY} from '../src/engine/ScmRadar';
import {ScmThread} from '../src/engine/ScmThread';
import {readScmHeader,decodeScmInstructions} from '../src/assets/scm';
beforeAll(async()=>{await RAPIER.init();});
test('versioned checkpoint saves restore the active weapon, ammo, money and practice',()=>{const sim=new Simulation(),inv=new WeaponInventory();let raw='';const storage={getItem:()=>raw,setItem:(_:string,v:string)=>{raw=v;}};try{const p=new Progression(inv,sim,storage);p.savedLocation={x:2510,y:-1680,z:13.2,heading:1,timeMinutes:720};inv.refill();inv.select(31);inv.fire();sim.money=999;p.hit(31);p.save();const restored=new WeaponInventory();new Progression(restored,sim,storage);expect(restored.selected).toBe(31);expect(restored.ammo.get(31)?.clip).toBe(49);expect(restored.practice.get(31)).toBe(5);expect(sim.money).toBe(999);raw=JSON.stringify({version:1,money:'lots',ammo:[[31,Infinity,-1]],practice:[[31,999999]],selected:999,savedLocation:p.savedLocation});const safe=new WeaponInventory();new Progression(safe,sim,storage);expect(safe.selected).toBe(0);expect(safe.ammo.get(31)?.clip).toBe(0);expect(safe.practice.size).toBe(0);}finally{sim.dispose();}});
test('a missing or invalid checkpoint leaves the player unarmed and keeps the autosaved parachute',()=>{
 const sim=new Simulation();
 try{
  for(const savedLocation of [undefined,{x:2510,y:-1680,z:13.2,heading:1,timeMinutes:-1}]){
   const inventory=new WeaponInventory(),raw=JSON.stringify({version:1,owned:[0,31,46],selected:46,ammo:[[31,7,23]],savedLocation});
   const progression=new Progression(inventory,sim,{getItem:()=>raw,setItem:()=>{}});
   expect(progression.hadSave).toBe(true);expect(progression.savedLocation).toBeUndefined();
   expect(inventory.selected).toBe(0);expect(inventory.owned.has(46)).toBe(true);expect(inventory.ammo.get(31)).toEqual({clip:7,reserve:23});
  }
 }finally{sim.dispose();}
});
test('practice has bounded effects',()=>{const sim=new Simulation(),inv=new WeaponInventory(),p=new Progression(inv,sim);try{inv.select(31);for(let i=0;i<1000;i++)p.hit(31);expect(inv.proficiency).toBe(1);expect(inv.reloadDuration).toBeCloseTo(inv.weapon.reload*.8);}finally{sim.dispose();}});
test('saves from before the Activities were removed still load, their fields dropped on the next save',()=>{const sim=new Simulation();let raw=JSON.stringify({version:1,money:1234,drivingSkill:40,distances:{walk:10,drive:20},completed:['walk'],missions:{current:2},missionCounters:{kills:3}});const storage={getItem:()=>raw,setItem:(_:string,v:string)=>{raw=v;}};try{const p=new Progression(new WeaponInventory(),sim,storage);expect(sim.money).toBe(1234);expect(p.drivingSkill).toBe(40);expect(p.save()).toBe(true);const data=JSON.parse(raw);for(const key of ['distances','completed','missions','missionCounters'])expect(data).not.toHaveProperty(key);}finally{sim.dispose();}});
test('native driving awards persist without duplicate distance awards from autosave movement or teleports',()=>{
 const sim=new Simulation();let raw='';const storage={getItem:()=>raw,setItem:(_:string,v:string)=>{raw=v;}};
 try{const p=new Progression(new WeaponInventory(),sim,storage),training=new NativeDrivingTraining(readActionReactionStats(readFileSync('public/play/world/files/data/ar_stats.dat','utf8')));training.counter=300001;
  p.drivingSkill=training.step(50/30,{velocity:[1,0,0],automobile:true,contactWheels:4,skill:p.drivingSkill}).skill;
  expect(p.drivingSkill).toBe(20);p.tick(1/60,true,false);
  for(let i=0;i<2500;i++){sim.player.position.x++;p.tick(1/60,true,false);}
  expect(p.drivingSkill).toBe(20);expect(p.snapshot().drivingSkill).toBe(20);p.save();
  const restored=new Progression(new WeaponInventory(),sim,storage);expect(restored.drivingSkill).toBe(20);sim.player.position.x=100000;restored.tick(1/60,true,false);expect(restored.drivingSkill).toBe(20);
 }finally{sim.dispose();}
});
for(const [saved,expected] of [[40.75,40],[-1,-1],[1500,1500],[2147483610,2147483610],[-2147483648,-2147483648],['40',0],[-1.5,0],[2147483648,0]] as const)test(`driving save preserves native integers or migrates old distance fractions ${saved}`,()=>{
 const sim=new Simulation();let raw=JSON.stringify({version:1,drivingSkill:saved});try{const p=new Progression(new WeaponInventory(),sim,{getItem:()=>raw,setItem:(_:string,v:string)=>{raw=v;}});expect(p.drivingSkill).toBe(expected);p.save();expect(JSON.parse(raw).drivingSkill).toBe(expected);}finally{sim.dispose();}
});
test('actual MAIN driving default runs before saved ownership without overwriting an early save or healing',()=>{
 const sim=new Simulation();let raw=JSON.stringify({version:1,drivingSkill:80});
 try{const p=new Progression(new WeaponInventory(),sim,{getItem:()=>raw,setItem:(_:string,v:string)=>{raw=v;}}),game=new ScmGameState(),bytes=new Uint8Array(readFileSync('public/play/world/files/scripts/main.scm')),header=readScmHeader(bytes);
  const write=decodeScmInstructions(bytes,header.entry,header.mainSize).find(i=>i.name==='SET_FLOAT_STAT'&&i.parameters[0]?.value===160)!;expect(write.offset).toBe(56079);
  const thread=new ScmThread(bytes,write.offset,0,undefined,{game,startScript(){throw new Error('unexpected script');}});
  try{thread.run(0,1);}catch(error){if(!String(error).includes('watchdog'))throw error;}
  expect(game.stats.get(160)).toBe(0);expect(p.drivingSkill).toBe(80);p.save();expect(JSON.parse(raw).drivingSkill).toBe(80);
  sim.player.health=37;const messages:any[]=[];game.stats.onUpdateMessage=(...args)=>messages.push(args);p.bindDrivingStats(game.stats);
  expect(game.stats.get(160)).toBe(80);expect(sim.player.health).toBe(37);expect(messages).toEqual([]);
  game.stats.increment(160,20);p.save();expect(JSON.parse(raw).drivingSkill).toBe(100);
 }finally{sim.dispose();}
});
test('the original story unlock commands survive continuing from a save point after MAIN initializes',()=>{
 const sim=new Simulation();let raw='';
 const storage={getItem:()=>raw,setItem:(_:string,v:string)=>{raw=v;}};
 try{
  const bytes=new Uint8Array(readFileSync('public/play/world/files/scripts/main.scm')),h=readScmHeader(bytes);
  const write=(game:ScmGameState,start:number,end:number)=>{
   const i=decodeScmInstructions(bytes,start,end).find(i=>i.name==='SET_INT_STAT'&&i.parameters[0]?.value===STAT_CITY_UNLOCKED);
   if(!i)throw new Error('Missing story city unlock command');
   const thread=new ScmThread(bytes,i.offset,0,undefined,{game,startScript(){throw new Error('unexpected script');}});
   try{thread.run(0,1);}catch(error){if(!String(error).includes('watchdog'))throw error;}
  };
  const game=new ScmGameState(),p=new Progression(new WeaponInventory(),sim,storage);
  write(game,h.entry,h.mainSize);p.bindCityUnlocked(game.stats);
  expect(game.stats.get(STAT_CITY_UNLOCKED)).toBe(0);
  for(const [id,value] of [[38,1],[63,2]] as const){
   const m=h.missions[id];write(game,m.start,m.end);
   expect(game.stats.get(STAT_CITY_UNLOCKED)).toBe(value);
  }
  p.savedLocation={x:-2000,y:300,z:30,heading:0,timeMinutes:720};
  expect(p.save()).toBe(true);
  const loaded=new ScmGameState();
  write(loaded,h.entry,h.mainSize);expect(loaded.stats.get(STAT_CITY_UNLOCKED)).toBe(0);
  new Progression(new WeaponInventory(),sim,storage).bindCityUnlocked(loaded.stats);
  expect(loaded.stats.get(STAT_CITY_UNLOCKED)).toBe(2);
  const save=JSON.parse(raw);
  for(const old of [{...save,savedLocation:undefined},{...save,cityUnlocked:undefined}]){
   raw=JSON.stringify(old);
   const opening=new ScmGameState();write(opening,h.entry,h.mainSize);
   new Progression(new WeaponInventory(),sim,storage).bindCityUnlocked(opening.stats);
   expect(opening.stats.get(STAT_CITY_UNLOCKED)).toBe(0);
  }
 }finally{sim.dispose();}
});

test('flight school results survive early autosaves and restore into the loaded script layout',()=>{
 const sim=new Simulation();let raw:string|null=null;
 const storage={getItem:()=>raw,setItem:(_:string,value:string)=>{raw=value;}};
 try{
  const bytes=new Uint8Array(readFileSync('public/play/world/files/scripts/main.scm'));
  const layout=readFlightSchoolLayout(bytes)!,base=layout.scoreBase;
  expect(base).toBe(1942*4);
  const makeSpace=()=>new Uint8Array(new ArrayBuffer(base+60),4);
  const view=(space:Uint8Array)=>new DataView(space.buffer,space.byteOffset,space.byteLength);
  const initial={bestScores:Array<number>(10).fill(0),unlocked:1,selected:1,introduced:false,licenceNoticeShown:false};
  const earned={bestScores:[92,85,0,0,0,0,0,0,0,0],unlocked:4,selected:3,introduced:true,licenceNoticeShown:false};
  const first=new Progression(new WeaponInventory(),sim,storage),game=new ScmGameState(),space=makeSpace();
  writeFlightSchoolProgress(view(space),base,initial);
  first.bindFlightSchool(new ScmRuntime(space,undefined,undefined,game),{scoreBase:base});
  expect(first.save()).toBe(true);
  expect(JSON.parse(raw!)).not.toHaveProperty('flightSchool');
  game.stats.increment(STAT_FLYING_SKILL,120);
  writeFlightSchoolProgress(view(space),base,earned);
  expect(first.save()).toBe(true);

  const continued=new Progression(new WeaponInventory(),sim,storage),nextGame=new ScmGameState(),nextSpace=makeSpace();
  expect(continued.save()).toBe(true);
  writeFlightSchoolProgress(view(nextSpace),base,initial);
  continued.bindFlightSchool(new ScmRuntime(nextSpace,undefined,undefined,nextGame),{scoreBase:base});
  expect(readFlightSchoolProgress(view(nextSpace),base)).toEqual(earned);
  expect(nextGame.stats.get(STAT_FLYING_SKILL)).toBe(120);

  const fresh=new Progression(new WeaponInventory(),sim,storage,true,true),freshGame=new ScmGameState();
  writeFlightSchoolProgress(view(nextSpace),base,initial);
  fresh.bindFlightSchool(new ScmRuntime(nextSpace,undefined,undefined,freshGame),{scoreBase:base});
  expect(readFlightSchoolProgress(view(nextSpace),base)).toEqual(initial);
  expect(freshGame.stats.get(STAT_FLYING_SKILL)).toBe(0);
 }finally{sim.dispose();}
});

test('flight school graduation restores the completed route and upgrades legacy grades without replaying the pass',()=>{
 const bytes=new Uint8Array(readFileSync('public/play/world/files/scripts/main.scm'));
 const layout=readFlightSchoolLayout(bytes)!,story=layout.graduation!;
 expect(story).toMatchObject({completedGlobal:87*4,completedStat:331,stageGlobal:593*4,firstStage:5,finalStage:9,
  lastContact:{stage:8,unlockedGlobal:1389*4,phoneThread:185154}});
 const simulation=new Simulation();let raw:string|null=null;
 const storage={getItem:()=>raw,setItem:(_:string,value:string)=>{raw=value;}};
 const boot=()=>{
  const {runtime}=ScmRuntime.load(bytes),view=new DataView(runtime.scriptSpace.buffer);
  view.setInt32(story.stageGlobal,4,true);
  for(const [marker,sprite] of [[story.schoolMarker,36],[story.storyMarker,5]] as const){
   marker.position.forEach((address,i)=>view.setFloat32(address,i+1,true));
   view.setInt32(marker.sprite,sprite,true);
  }
  const progress=new Progression(new WeaponInventory(),simulation,storage);
  progress.bindFlightSchool(runtime,layout);
  return {runtime,view,progress};
 };
 try{
  const pending=boot();
  writeFlightSchoolProgress(pending.view,layout.scoreBase,{bestScores:Array<number>(10).fill(85),unlocked:12,selected:12,introduced:true,licenceNoticeShown:true});
  pending.view.setInt32(story.completedGlobal,1,true);
  expect(pending.progress.save()).toBe(true);
  expect(JSON.parse(raw!).flightSchoolStory).toBeNull();
  const continued=boot();
  expect(continued.view.getInt32(story.stageGlobal,true)).toBe(4);
  expect(continued.runtime.game.stats.get(story.completedStat)).toBe(0);

  continued.view.setInt32(story.completedGlobal,1,true);
  continued.view.setInt32(story.stageGlobal,5,true);
  continued.runtime.game.stats.set(story.completedStat,1);
  const radar=continued.runtime.game.radar;
  continued.view.setInt32(story.storyMarker.handle,radar.setCoordBlip(BLIP_CONTACT_POINT,{x:1,y:2,z:3},BLIP_DISPLAY_BOTH),true);
  expect(continued.progress.save()).toBe(true);
  const graduated=boot();
  expect(graduated.view.getInt32(story.stageGlobal,true)).toBe(5);
  expect(graduated.runtime.game.stats.get(story.completedStat)).toBe(1);
  expect(graduated.runtime.game.missionPassedKey).toBeUndefined();
  expect(graduated.runtime.active.map(({thread})=>thread.ip)).toEqual([story.storyThread,story.lastContact!.phoneThread]);
  expect(graduated.runtime.game.radar.traces.filter(trace=>trace.tracking).map(trace=>trace.sprite)).toEqual([36,5]);

  const legacy=JSON.parse(raw!);delete legacy.flightSchoolStory;raw=JSON.stringify(legacy);
  const migrated=boot();
  expect(migrated.view.getInt32(story.stageGlobal,true)).toBe(5);
  expect(migrated.runtime.game.stats.get(story.completedStat)).toBe(1);
 }finally{simulation.dispose();}
});

test.each([false,true])('the desert save restores the Truth call and its marker independently of graduation (marker=%s)',hasStoryMarker=>{
 const bytes=new Uint8Array(readFileSync('public/play/world/files/scripts/main.scm'));
 const layout=readFlightSchoolLayout(bytes)!,story=layout.graduation!;
 const {runtime}=ScmRuntime.load(bytes),view=new DataView(runtime.scriptSpace.buffer);
 const simulation=new Simulation();
 let raw=JSON.stringify({version:1,flightSchoolStory:{stage:8,hasStoryMarker}});
 try{
  const progress=new Progression(new WeaponInventory(),simulation,{getItem:()=>raw,setItem:(_,data)=>{raw=data;}});
  progress.bindFlightSchool(runtime,layout);
  expect(view.getInt32(story.stageGlobal,true)).toBe(8);
  expect(view.getInt32(1389*4,true)).toBe(hasStoryMarker?1:0);
  expect(runtime.game.radar.index(view.getUint32(story.storyMarker.handle,true))>=0).toBe(hasStoryMarker);
  expect(runtime.active.map(({thread})=>thread.ip)).toEqual([story.storyThread,185154]);
  expect(progress.save()).toBe(true);
  expect(JSON.parse(raw).flightSchoolStory).toEqual({stage:8,hasStoryMarker});
 }finally{simulation.dispose();}
});

test('a completed desert save restores the native airstrip rewards without repaying the mission',()=>{
 const bytes=new Uint8Array(readFileSync('public/play/world/files/scripts/main.scm'));
 const layout=readFlightSchoolLayout(bytes)!,story=layout.graduation!;
 const {runtime}=ScmRuntime.load(bytes),view=new DataView(runtime.scriptSpace.buffer);
 const simulation=new Simulation();
 let raw=JSON.stringify({version:1,money:34000,flightSchoolStory:{stage:9,hasStoryMarker:false}});
 try{
  const progress=new Progression(new WeaponInventory(),simulation,{getItem:()=>raw,setItem:(_,data)=>{raw=data;}});
  progress.bindFlightSchool(runtime,layout);
  const {pickups,stats}=runtime.game;
  const pack=pickups.all.find(p=>p.model===370);
  const revenue=pickups.at(view.getInt32(7512*4,true));
  expect(pack).toMatchObject({type:15,collected:false,position:{x:431,y:2537.75,z:16.125}});
  expect(revenue).toMatchObject({model:'bigdollar',type:16,price:10000,moneyPerDay:10000});
  expect(view.getInt32(7511*4,true)).toBe(10000);
  expect(stats.get(333)).toBe(1);
  expect(view.getInt32(story.stageGlobal,true)).toBe(9);
  expect(runtime.active.map(({thread})=>thread.ip)).toEqual([story.lastContact!.phoneThread]);
  expect(simulation.money).toBe(34000);
  expect(progress.save()).toBe(true);
  expect(JSON.parse(raw).flightSchoolStory).toEqual({stage:9,hasStoryMarker:false});
 }finally{simulation.dispose();}
});

test('only the weapons with skill stats train, each at its AR_STATS.DAT rate',()=>{
 const sim=new Simulation(),inv=new WeaponInventory(),p=new Progression(inv,sim);
 try{
  p.skillIncrements=new Map([[22,.8],[31,2],[28,.4],[32,.4]]);
  p.hit(22);p.hit(22);p.hit(31);p.hit(32);p.hit(34);p.hit(33);
  expect(inv.practice.get(22)).toBeCloseTo(1.6,6);expect(inv.practice.get(31)).toBe(2);
  // The Tec-9 trains the Micro Uzi's stat; the sniper and country rifle have none to train.
  expect(inv.practice.get(28)).toBeCloseTo(.4,6);expect(inv.practice.has(34)).toBe(false);expect(inv.practice.has(33)).toBe(false);
 }finally{sim.dispose();}
});

test('the fighting style the gyms teach is saved and restored',()=>{
 const sim=new Simulation(),inv=new WeaponInventory();let raw='';const storage={getItem:()=>raw,setItem:(_:string,v:string)=>{raw=v;}};
 try{
  const p=new Progression(inv,sim,storage);inv.fightingStyle=6;inv.allowedAttackMoves=6;p.save();
  const restored=new WeaponInventory();new Progression(restored,sim,storage);
  expect([restored.fightingStyle,restored.allowedAttackMoves]).toEqual([6,6]);
 }finally{sim.dispose();}
});

test('legacy gym saves convert the script command into an unlocked move mask',()=>{
 const sim=new Simulation();let raw=JSON.stringify({version:1,fightingStyle:5,allowedAttackMoves:6});
 const storage={getItem:()=>raw,setItem:(_:string,value:string)=>{raw=value;}};
 try{
  const inventory=new WeaponInventory(),progression=new Progression(inventory,sim,storage);
  expect([inventory.fightingStyle,inventory.allowedAttackMoves]).toEqual([5,15]);
  progression.save();
  const restored=new WeaponInventory();new Progression(restored,sim,storage);
  expect([restored.fightingStyle,restored.allowedAttackMoves]).toEqual([5,15]);
 }finally{sim.dispose();}
});

test('sprayed tags survive a save and a reload',()=>{
 const sim=new Simulation();let raw='';const storage={getItem:()=>raw,setItem:(_:string,v:string)=>{raw=v;}};
 try{
  const p=new Progression(new WeaponInventory(),sim,storage);p.tags=[['tag:2490:-1680',255],['tag:2500:-1700',128]];p.save();
  expect(new Progression(new WeaponInventory(),sim,storage).tags).toEqual([['tag:2490:-1680',255],['tag:2500:-1700',128]]);
 }finally{sim.dispose();}
});

test('a debt survives a reload, a fractional or out-of-range sum does not',()=>{
 const sim=new Simulation();let raw='';const storage={getItem:()=>raw,setItem:(_:string,v:string)=>{raw=v;}};
 try{
  sim.money=-500;new Progression(new WeaponInventory(),sim,storage).save();sim.money=350;
  new Progression(new WeaponInventory(),sim,storage);expect(sim.money).toBe(-500);
  for(const money of [2.5,-10000000]){raw=JSON.stringify({version:1,money});sim.money=350;new Progression(new WeaponInventory(),sim,storage);expect(sim.money).toBe(350);}
 }finally{sim.dispose();}
});

test('a hitman pistol clip saved before WEAPON.DAT loads is restored once it has',()=>{
 const sim=new Simulation();let raw=JSON.stringify({version:1,ammo:[[22,33,777]],practice:[[22,1000]]});const storage={getItem:()=>raw,setItem:(_:string,v:string)=>{raw=v;}};
 try{
  const inv=new WeaponInventory(),p=new Progression(inv,sim,storage);
  // Saved again before the data arrives, the row is kept as it was read.
  p.save();expect(JSON.parse(raw).ammo).toContainEqual([22,33,777]);
  inv.installNative(readWeaponData(readFileSync('public/play/world/files/data/weapon.dat','utf8')));
  expect(inv.ammo.get(22)).toEqual({clip:33,reserve:777});
 }finally{sim.dispose();}
});

test('a save as large as the loader allows is restored, and a failed write says so and keeps the last save',()=>{
 const sim=new Simulation();let raw='';const storage={getItem:()=>raw,setItem:(_:string,v:string)=>{raw=v;}};
 try{
  const p=new Progression(new WeaponInventory(),sim,storage);
  for(let i=0;i<2000;i++)p.pickups.add(`pickup:${String(i).padStart(56,'0')}`);
  for(let i=0;i<256;i++){p.stuntJumpsFound.add(`jump:${String(i).padStart(58,'0')}`);p.stuntJumpsDone.add(`jump:${String(i).padStart(58,'0')}`);}
  expect(p.save()).toBe(true);expect(raw.length).toBeGreaterThan(32768);
  expect(new Progression(new WeaponInventory(),sim,storage).pickups.size).toBe(2000);
  const kept=raw;
  // Far past anything the loader's caps allow: not written.
  for(let i=0;i<20000;i++)p.pickups.add(`extra:${String(i).padStart(56,'0')}`);
  expect(p.save()).toBe(false);expect(raw).toBe(kept);
  expect(new Progression(new WeaponInventory(),sim).save()).toBe(false);
  expect(new Progression(new WeaponInventory(),sim,{getItem:()=>null,setItem:()=>{throw new Error('QuotaExceededError');}}).save()).toBe(false);
 }finally{sim.dispose();}
});

test('a rejected checkpoint leaves its previous location and atmosphere available to the next autosave',()=>{
 const sim=new Simulation();const location={x:1,y:2,z:3,heading:0,timeMinutes:600,
  weather:{old:8,new:5,forced:-1,list:18,interpolation:.2,rain:.4},extraColour:{on:false,inter:.6,hour:3,weather:22}};
 let raw=JSON.stringify({version:1,revision:3,savedLocation:location}),blocked=true;
 const storage={getItem:()=>raw,setItem:(_:string,v:string)=>{if(blocked)throw new Error('QuotaExceededError');raw=v;}};
 try{
  const p=new Progression(new WeaponInventory(),sim,storage),before=raw;
  expect(p.save({location:{...location,x:10,timeMinutes:960,weather:{...location.weather,forced:16},extraColour:{...location.extraColour,on:true}}})).toBe(false);
  expect(p.savedLocation).toMatchObject(location);expect(raw).toBe(before);
  blocked=false;p.tick(5);
  expect(JSON.parse(raw)).toMatchObject({revision:4,savedLocation:location});
  raw=JSON.stringify({version:1,savedLocation:{...location,weather:{...location.weather,old:23}}});
  const repaired=new Progression(new WeaponInventory(),sim,storage).savedLocation;
  expect(repaired).toMatchObject({x:1,timeMinutes:600,extraColour:location.extraColour});
  expect(repaired?.weather).toBeUndefined();
 }finally{sim.dispose();}
});

test('autosaves keep the confirmed story snapshot and bad story data does not invalidate the location',()=>{
 const sim=new Simulation();let raw='';
 const storage={getItem:()=>raw,setItem:(_:string,v:string)=>{raw=v;}};
 const at={x:1,y:2,z:3,heading:0,timeMinutes:600},intro={tutorial:2 as const,passes:1,progress:1,respect:3};
 try{
  const p=new Progression(new WeaponInventory(),sim,storage);
  expect(p.save({location:{...at,intro}})).toBe(true);
  sim.money=15;p.tick(5);
  expect(new Progression(new WeaponInventory(),sim,storage).savedLocation).toMatchObject({...at,intro});
  const sweet={stage:3 as const,tutorial:3 as const,passes:3,progress:3,respect:9};
  expect(p.save({location:{...at,intro:sweet}})).toBe(true);
  expect(new Progression(new WeaponInventory(),sim,storage).savedLocation?.intro).toEqual(sweet);
  const smoke={stage:6 as const,smoke:1 as const,tutorial:3 as const,passes:7,progress:7,respect:26};
  expect(p.save({location:{...at,intro:smoke}})).toBe(true);
  expect(p.checkpointSlots()?.[0].mission).toBe('OG Loc');
  const ryder={stage:7 as const,ryder:1 as const,tutorial:3 as const,passes:8,progress:8,respect:30};
  expect(p.save({location:{...at,intro:ryder}})).toBe(true);
  expect(p.checkpointSlots()?.[0].mission).toBe('Home Invasion');
  for(const invalid of [{...intro,tutorial:1},{...intro,stage:2},{...sweet,tutorial:2},{...sweet,progress:2},{...sweet,stage:10},
   {...smoke,smoke:undefined,loc:1},{...sweet,stage:5,passes:5,progress:5,respect:15},{...ryder,stage:6},{...ryder,respect:29}]){
   raw=JSON.stringify({version:1,savedLocation:{...at,intro:invalid}});
   const restored=new Progression(new WeaponInventory(),sim,storage);
   expect(restored.savedLocation).toMatchObject(at);
   expect(restored.savedLocation?.intro).toBeUndefined();
  }
 }finally{sim.dispose();}
});

test('a Drive-Thru checkpoint captures the original campaign counters and restores its durable pass effects',()=>{
 const file=new Uint8Array(readFileSync('public/play/world/files/scripts/main.scm'));
 const {runtime}=ScmRuntime.load(file),globals=new DataView(runtime.scriptSpace.buffer);
 for(const [id,value] of [[65,3],[448,2],[452,3]])globals.setInt32(id*4,value,true);
 const stats=runtime.game.stats;
 stats.set(STAT_MISSIONS_PASSED,5);stats.set(STAT_PROGRESS_MADE,5);stats.set(STAT_RESPECT_MISSION,17);
 const checkpoint=captureIntroCheckpoint(runtime,true);
 expect(checkpoint).toEqual({stage:5,tutorial:3,passes:5,progress:5,respect:17});
 const {runtime:loaded}=ScmRuntime.load(file);
 loaded.game.zones.load(['GAN1','GAN2']);
 restoreIntroCheckpoint(loaded,checkpoint!);
 expect(new DataView(loaded.scriptSpace.buffer).getInt32(452*4,true)).toBe(3);
 expect(loaded.game.zones.gangStrength('GAN1',1)).toBe(40);
 expect(loaded.game.zones.gangStrength('GAN2',1)).toBe(40);
 expect(loaded.game.stats.get(302)).toBe(1);
 globals.setInt32(452*4,4,true);
 stats.set(STAT_MISSIONS_PASSED,6);stats.set(STAT_PROGRESS_MADE,6);stats.set(STAT_RESPECT_MISSION,21);
 expect(captureIntroCheckpoint(runtime,true)?.stage).toBe(6);
 globals.setInt32(454*4,1,true);
 expect(captureIntroCheckpoint(runtime,true)).toBeUndefined();
});

test('an OG Loc checkpoint retains independent contact progress and rejects unsupported branches',()=>{
 const file=new Uint8Array(readFileSync('public/play/world/files/scripts/main.scm'));
 const {runtime}=ScmRuntime.load(file),globals=new DataView(runtime.scriptSpace.buffer);
 for(const [id,value] of [[65,3],[448,2],[452,4],[454,1]])globals.setInt32(id*4,value,true);
 const stats=runtime.game.stats;
 stats.set(STAT_MISSIONS_PASSED,7);stats.set(STAT_PROGRESS_MADE,7);stats.set(STAT_RESPECT_MISSION,26);
 const checkpoint=captureIntroCheckpoint(runtime,true);
 expect(checkpoint).toEqual({stage:6,smoke:1,tutorial:3,passes:7,progress:7,respect:26});
 const {runtime:loaded}=ScmRuntime.load(file);
 restoreIntroCheckpoint(loaded,checkpoint!);
 const restored=new DataView(loaded.scriptSpace.buffer);
 expect([452,454,455].map(id=>restored.getInt32(id*4,true))).toEqual([4,1,0]);
 for(const [id,value] of [[452,5],[454,2],[455,1]])globals.setInt32(id*4,value,true);
 stats.set(STAT_MISSIONS_PASSED,10);stats.set(STAT_PROGRESS_MADE,10);stats.set(STAT_RESPECT_MISSION,38);
 const branched=captureIntroCheckpoint(runtime,true);
 expect(branched).toEqual({stage:7,smoke:2,loc:1,tutorial:3,passes:10,progress:10,respect:38});
 const {runtime:branchLoad}=ScmRuntime.load(file);
 restoreIntroCheckpoint(branchLoad,branched!);
 const branchGlobals=new DataView(branchLoad.scriptSpace.buffer);
 expect([452,453,454,455].map(id=>branchGlobals.getInt32(id*4,true))).toEqual([5,0,2,1]);
 globals.setInt32(453*4,1,true);
 expect(captureIntroCheckpoint(runtime,true)).toBeUndefined();
 stats.set(STAT_MISSIONS_PASSED,11);stats.set(STAT_PROGRESS_MADE,11);stats.set(STAT_RESPECT_MISSION,41);
 const afterBurglary=captureIntroCheckpoint(runtime,true);
 expect(afterBurglary).toEqual({stage:7,ryder:1,smoke:2,loc:1,tutorial:3,passes:11,progress:11,respect:41});
 const {runtime:burglaryLoad}=ScmRuntime.load(file);
 restoreIntroCheckpoint(burglaryLoad,afterBurglary!);
 const burglaryGlobals=new DataView(burglaryLoad.scriptSpace.buffer);
 expect([452,453,454,455].map(id=>burglaryGlobals.getInt32(id*4,true))).toEqual([5,1,2,1]);
 globals.setInt32(453*4,2,true);
 stats.set(STAT_MISSIONS_PASSED,12);stats.set(STAT_PROGRESS_MADE,12);stats.set(STAT_RESPECT_MISSION,48);
 expect(captureIntroCheckpoint(runtime,true)?.ryder).toBe(2);
 globals.setInt32(453*4,3,true);
 stats.set(STAT_MISSIONS_PASSED,13);stats.set(STAT_PROGRESS_MADE,13);stats.set(STAT_RESPECT_MISSION,53);
 const afterFinale=captureIntroCheckpoint(runtime,true);
 expect(afterFinale?.ryder).toBe(3);
 const {runtime:finaleLoad}=ScmRuntime.load(file);
 restoreIntroCheckpoint(finaleLoad,afterFinale!);
 expect(new DataView(finaleLoad.scriptSpace.buffer).getInt32(453*4,true)).toBe(3);
 expect(finaleLoad.game.stats.get(310)).toBe(1);
 expect(finaleLoad.active.some(({thread})=>thread.ip===63122)).toBe(false);
 globals.setInt32(453*4,4,true);
 expect(captureIntroCheckpoint(runtime,true)).toBeUndefined();
 globals.setInt32(453*4,0,true);
 globals.setInt32(454*4,4,true);
 stats.set(STAT_MISSIONS_PASSED,12);stats.set(STAT_PROGRESS_MADE,12);stats.set(STAT_RESPECT_MISSION,53);
 const afterSmoke=captureIntroCheckpoint(runtime,true);
 expect(afterSmoke).toEqual({stage:7,smoke:4,loc:1,tutorial:3,passes:12,progress:12,respect:53});
 const {runtime:smokeLoad}=ScmRuntime.load(file);
 restoreIntroCheckpoint(smokeLoad,afterSmoke!);
 expect(smokeLoad.active.some(({thread})=>thread.ip===63471)).toBe(false);
 expect(smokeLoad.active.some(({thread})=>thread.ip===63814)).toBe(true);
 globals.setInt32(455*4,3,true);
 stats.set(STAT_MISSIONS_PASSED,14);stats.set(STAT_PROGRESS_MADE,14);stats.set(STAT_RESPECT_MISSION,62);
 const afterManagement=captureIntroCheckpoint(runtime,true);
 expect(afterManagement?.loc).toBe(3);
 const {runtime:locLoad}=ScmRuntime.load(file);
 restoreIntroCheckpoint(locLoad,afterManagement!);
 const locGlobals=new DataView(locLoad.scriptSpace.buffer);
 expect(locGlobals.getInt32(455*4,true)).toBe(3);
 expect(locLoad.game.stats.get(303)).toBe(1);
 expect(locLoad.game.radar.traces[locLoad.game.radar.index(locGlobals.getInt32(450*4,true))]?.sprite).toBe(63);
 globals.setInt32(455*4,4,true);
 const afterSetup=captureIntroCheckpoint(runtime,true);
 expect(afterSetup).toMatchObject({loc:4,passes:14,respect:62});
 globals.setInt32(455*4,5,true);
 stats.set(STAT_MISSIONS_PASSED,15);stats.set(STAT_PROGRESS_MADE,15);stats.set(STAT_RESPECT_MISSION,72);
 const afterParty=captureIntroCheckpoint(runtime,true);
 expect(afterParty?.loc).toBe(5);
 const {runtime:partyLoad}=ScmRuntime.load(file);
 restoreIntroCheckpoint(partyLoad,afterParty!);
 expect(partyLoad.game.stats.get(337)).toBe(1);
 expect(partyLoad.active.some(({thread})=>thread.ip===63814)).toBe(false);
 globals.setInt32(454*4,5,true);
 expect(captureIntroCheckpoint(runtime,true)).toBeUndefined();
 globals.setInt32(454*4,4,true);
 globals.setInt32(452*4,6,true);
 stats.set(STAT_MISSIONS_PASSED,16);stats.set(STAT_PROGRESS_MADE,16);stats.set(STAT_RESPECT_MISSION,79);
 const afterCesar=captureIntroCheckpoint(runtime,true);
 expect(afterCesar).toMatchObject({stage:8,smoke:4,loc:5});
 const {runtime:cesarLoad}=ScmRuntime.load(file);
 restoreIntroCheckpoint(cesarLoad,afterCesar!);
 const cesarGlobals=new DataView(cesarLoad.scriptSpace.buffer);
 expect([452,7248].map(id=>cesarGlobals.getInt32(id*4,true))).toEqual([6,1]);
 globals.setInt32(452*4,7,true);
 stats.set(STAT_MISSIONS_PASSED,17);stats.set(STAT_PROGRESS_MADE,17);
 const afterLowrider=captureIntroCheckpoint(runtime,true);
 expect(afterLowrider).toMatchObject({stage:9,passes:17,respect:79});
 const {runtime:lowriderLoad}=ScmRuntime.load(file);
 restoreIntroCheckpoint(lowriderLoad,afterLowrider!);
 const lowriderGlobals=new DataView(lowriderLoad.scriptSpace.buffer);
 expect([452,195,435].map(id=>lowriderGlobals.getInt32(id*4,true))).toEqual([7,1,0]);
 expect(lowriderLoad.game.radar.traces[lowriderLoad.game.radar.index(lowriderGlobals.getInt32(414*4,true))]?.sprite).toBe(27);
});

test('the explored map squares survive a reload',()=>{
 const sim=new Simulation();let raw='';const storage={getItem:()=>raw,setItem:(_:string,v:string)=>{raw=v;}};
 try{
  const p=new Progression(new WeaponInventory(),sim,storage);p.zones.update(0,2495,-1687,true,false);p.zones.update(6000,2495,-1687,true,false);p.save();
  const restored=new Progression(new WeaponInventory(),sim,storage);
  expect(restored.zones.revealed).toBe(1);expect(restored.zones.wasVisited(2495,-1687)).toBe(true);
 }finally{sim.dispose();}
});

test('an explicit deletion clears saved progress and prevents a later automatic save',()=>{
 const sim=new Simulation();let raw=JSON.stringify({version:1,money:1234,savedLocation:{x:1,y:2,z:3,heading:0,timeMinutes:600}});const storage={getItem:()=>raw,setItem:(_:string,v:string)=>{raw=v;}};
 try{
  const p=new Progression(new WeaponInventory(),sim,storage);expect(p.savedLocation).toBeDefined();
  expect(p.deleteCheckpoint()).toBe(true);const cleared=raw;expect(p.save()).toBe(false);expect(raw).toBe(cleared);
  sim.money=0;const fresh=new Progression(new WeaponInventory(),sim,storage);expect(fresh.savedLocation).toBeUndefined();expect(fresh.hadSave).toBe(false);expect(sim.money).toBe(0);
 }finally{sim.dispose();}
});

test('stale tabs cannot bring back a deleted checkpoint',()=>{
 const sim=new Simulation();let raw=JSON.stringify({version:1,revision:12,money:1234,savedLocation:{x:1,y:2,z:3,heading:0,timeMinutes:600}});
 const storage={getItem:()=>raw,setItem:(_:string,v:string)=>{raw=v;}};
 try{
  const old=new Progression(new WeaponInventory(),sim,storage),current=new Progression(new WeaponInventory(),sim,storage);
  expect(current.deleteCheckpoint()).toBe(true);const cleared=raw;
  expect(old.save()).toBe(false);expect(old.conflict).toBe(true);expect(raw).toBe(cleared);
  sim.money=0;
  const fresh=new Progression(new WeaponInventory(),sim,storage);
  expect(fresh.hadSave).toBe(false);expect(fresh.save()).toBe(true);
  expect(JSON.parse(raw)).toMatchObject({version:1,revision:14,money:0});
  expect(JSON.parse(raw)).not.toHaveProperty('savedLocation');
 }finally{sim.dispose();}
});

test('failed deletion preserves the checkpoint and still allows a fresh game',()=>{
 const sim=new Simulation();let raw=JSON.stringify({version:1,revision:12,money:1234,savedLocation:{x:1,y:2,z:3,heading:0,timeMinutes:600}}),blocked=true;
 const storage={getItem:()=>raw,setItem:(_:string,v:string)=>{if(blocked)throw new Error('QuotaExceededError');raw=v;}};
 try{
  const p=new Progression(new WeaponInventory(),sim,storage);expect(p.savedLocation).toBeDefined();
  expect(p.deleteCheckpoint()).toBe(false);
  sim.money=0;const fresh=new Progression(new WeaponInventory(),sim,storage,true,true);expect(fresh.savedLocation).toBeUndefined();expect(sim.money).toBe(0);
  blocked=false;expect(fresh.save()).toBe(false);
  expect(JSON.parse(raw)).toMatchObject({revision:12,money:1234});
  expect(fresh.save({location:{x:2,y:4,z:3,heading:0,timeMinutes:600}})).toBe(true);expect(JSON.parse(raw)).toMatchObject({version:1,revision:13,money:0});
 }finally{sim.dispose();}
});
test('an interior save keeps its area and door stack; bad ones are dropped',()=>{
 const sim=new Simulation();const at={x:2495.9,y:-1707.4,z:1013.3,heading:0,timeMinutes:600};
 let raw=JSON.stringify({version:1,savedLocation:{...at,area:3,enexStack:[12,-1,'x',400,7],enexLinks:[[12,45],[7,400],[12]]}});const storage={getItem:()=>raw,setItem:(_:string,v:string)=>{raw=v;}};
 try{
  const p=new Progression(new WeaponInventory(),sim,storage);expect(p.savedLocation).toMatchObject({area:3,enexStack:[12,7],enexLinks:[[12,45]]});
  p.save();expect(new Progression(new WeaponInventory(),sim,storage).savedLocation).toMatchObject({area:3,enexStack:[12,7],enexLinks:[[12,45]]});
  for(const area of [0,19,2.5,'3']){raw=JSON.stringify({version:1,savedLocation:{...at,area,enexStack:[1]}});const q=new Progression(new WeaponInventory(),sim,storage);expect(q.savedLocation).toBeDefined();expect(q.savedLocation!.area).toBeUndefined();expect(q.savedLocation!.enexStack).toBeUndefined();}
 }finally{sim.dispose();}
});

test('a new campaign leaves the old checkpoint intact until an explicit replacement or deletion',()=>{
 const sim=new Simulation(),at={x:1,y:2,z:3,heading:0,timeMinutes:600};
 const original=JSON.stringify({version:1,revision:12,money:1234,savedLocation:at});
 let raw=original;
 const storage={getItem:()=>raw,setItem:(_:string,v:string)=>{raw=v;}};
 try{
  const old=new Progression(new WeaponInventory(),sim,storage);
  sim.money=0;
  const fresh=new Progression(new WeaponInventory(),sim,storage,true,true);
  expect(fresh.savedLocation).toBeUndefined();expect(sim.money).toBe(0);
  expect(fresh.replacesCheckpoint).toBe(true);
  fresh.tick(5);fresh.save();expect(raw).toBe(original);
  sim.money=90;expect(fresh.save({location:{...at,x:10}})).toBe(true);
  expect(old.deleteCheckpoint()).toBe(false);
  expect(JSON.parse(raw)).toMatchObject({revision:13,money:90,savedLocation:{x:10}});
  expect(fresh.deleteCheckpoint()).toBe(true);
  expect(JSON.parse(raw)).toMatchObject({revision:14,reset:true});
 }finally{sim.dispose();}
});
test('the periodic save reports a failure once, and again only after a save has worked',()=>{
 const sim=new Simulation();let fail=true,raw='';const storage={getItem:()=>raw,setItem:(_:string,v:string)=>{if(fail)throw new Error('QuotaExceededError');raw=v;}};
 try{
  const p=new Progression(new WeaponInventory(),sim,storage);let told=0;p.onSaveFailed=()=>{told++;};
  p.tick(5,false,false);p.tick(5,false,false);expect(told).toBe(1);
  fail=false;p.tick(5,false,false);expect(raw).not.toBe('');fail=true;sim.money+=1;p.tick(5,false,false);expect(told).toBe(2);
 }finally{sim.dispose();}
});
test('switching checkpoint slots keeps the legacy save separate and guards concurrent writes',()=>{
 const sim=new Simulation(),at={x:1,y:2,z:3,heading:0,timeMinutes:600};
 const legacy=JSON.stringify({version:1,money:123,savedLocation:at});
 const records=new Map([['web-gta.progress.v1',legacy]]);
 const storage={getItem:(key:string)=>records.get(key)??null,setItem:(key:string,value:string)=>{records.set(key,value);}};
 try{
  const p=new Progression(new WeaponInventory(),sim,storage,true,true);
  const slots=p.checkpointSlots()!;
  expect(slots.map(s=>s.occupied)).toEqual([true,false,false,false,false,false,false,false]);
  expect(p.save()).toBe(false);
  sim.money=98;
  expect(p.save({location:{...at,x:10}},slots[1])).toBe(true);
  expect(records.get('web-gta.progress.v1')).toBe(legacy);
  expect(p.save({location:at},slots[1])).toBe(false);
  const continued=new Progression(new WeaponInventory(),sim,storage,false,true,2);
  expect(continued.savedLocation?.x).toBe(10);expect(sim.money).toBe(98);
  const confirmed=records.get('web-gta.progress.v1.slot2');
  sim.money=99;p.tick(5);continued.tick(5);expect(continued.save()).toBe(false);
  expect(records.get('web-gta.progress.v1.slot2')).toBe(confirmed);
  expect(continued.save({location:{...at,x:11}})).toBe(true);
  expect(records.get('web-gta.progress.v1')).toBe(legacy);
  expect(JSON.parse(records.get('web-gta.progress.v1.slot2')!)).toMatchObject({money:99,savedLocation:{x:11}});
  const [legacySlot,newSlot]=continued.checkpointSlots()!;
  expect(continued.deleteCheckpoint(legacySlot)).toBe(true);
  expect(continued.checkpointSlots()?.find(s=>s.number===2)).toEqual(newSlot);
 }finally{sim.dispose();}
});
test('a tab does not save over newer progress another tab has saved since it loaded',()=>{
 const sim=new Simulation();let raw='';const storage={getItem:()=>raw,setItem:(_:string,v:string)=>{raw=v;}};
 try{
  const a=new Progression(new WeaponInventory(),sim,storage),b=new Progression(new WeaponInventory(),sim,storage);
  expect(a.save()).toBe(true);expect(a.save()).toBe(true);
  // B loaded before A's saves: it stops rather than put its older state back, and says why.
  let reason='';b.onSaveFailed=r=>{reason=r;};const before=raw;b.tick(5,false,false);expect(raw).toBe(before);expect(reason).toBe('conflict');
  // A tab that loads the newer save goes on saving.
  const c=new Progression(new WeaponInventory(),sim,storage);expect(c.save()).toBe(true);
 }finally{sim.dispose();}
});
test('a save with nothing changed since the last is not written again',()=>{
 const sim=new Simulation();let raw='',writes=0;const storage={getItem:()=>raw,setItem:(_:string,v:string)=>{raw=v;writes++;}};
 try{
  const p=new Progression(new WeaponInventory(),sim,storage);
  expect(p.save()).toBe(true);expect(p.save()).toBe(true);expect(writes).toBe(1);
  sim.money+=10;expect(p.save()).toBe(true);expect(writes).toBe(2);expect(JSON.parse(raw).money).toBe(sim.money);
 }finally{sim.dispose();}
});

test('even unchanged progress reports a conflict after another tab replaces the stored record',()=>{
 const sim=new Simulation();let raw:string|null=null,writes=0;
 const storage={getItem:()=>raw,setItem:(_:string,v:string)=>{raw=v;writes++;}};
 try{
  const p=new Progression(new WeaponInventory(),sim,storage);
  expect(p.save()).toBe(true);const last=raw;
  // An import or another client can replace the record at the same revision.
  raw=JSON.stringify({version:1,revision:1,money:900});
  expect(p.save()).toBe(false);expect(p.conflict).toBe(true);expect(writes).toBe(1);
  raw=last;sim.money+=10;
  expect(p.save()).toBe(false);expect(writes).toBe(1);
 }finally{sim.dispose();}
});
test("the safehouse garages' kept cars (CGarages::aCarsInSafeHouse) go into the save and come back; a broken one is dropped",()=>{const sim=new Simulation();let raw='';const storage={getItem:()=>raw,setItem:(_:string,v:string)=>{raw=v;}};try{
 const p=new Progression(new WeaponInventory(),sim,storage);expect(p.storedCars).toHaveLength(20);expect(p.storedCars.every(slot=>slot.length===4&&slot.every(c=>c===null))).toBe(true);
 const car={model:562,position:[2505.1,-1694.2,13.3] as [number,number,number],forward:[0,99,-2] as [number,number,number],colours:[3,1,0,0] as [number,number,number,number],flags:129,nitroBoosts:10};
 p.storedCars[0][1]=car;p.storedCars[19][3]={...car,model:400};p.save();
 const restored=new Progression(new WeaponInventory(),sim,storage);
 expect(restored.storedCars[0]).toEqual([null,car,null,null]);expect(restored.storedCars[19][3]?.model).toBe(400);
 const data=JSON.parse(raw);data.storedCars[0][1].model=-1;data.storedCars[0][2]={junk:true};raw=JSON.stringify(data);
 expect(new Progression(new WeaponInventory(),sim,storage).storedCars[0]).toEqual([null,null,null,null]);
}finally{sim.dispose();}});

test('only permanent rewards survive save, early autosave and a new script runtime',()=>{
 const sim=new Simulation();
 try{
  for(const earned of ['stamina','fire','reload','taxi','pimp','all','none']){
   let raw:string|null=null;
   const storage={getItem:()=>raw,setItem:(_:string,v:string)=>{raw=v;}};
   const fresh=()=>new Progression(new WeaponInventory(),sim,storage);
   const source=fresh(),a=new ScmRuntime(new Uint8Array(8192));
   source.bindScriptProgress(a);
   const on=(name:string)=>earned==='all'||earned===name;
   Object.assign(a.game.playerInfo,{doesNotGetTired:on('stamina'),fireProof:on('fire'),fastReload:on('reload'),maxArmour:150});
   a.game.cheats.set(91,on('taxi'));a.game.cheats.set(90,on('pimp'));a.game.cheats.set(28,true);
   new DataView(a.scriptSpace.buffer).setInt32(1488*4,1,true);
   expect(source.save()).toBe(true);
   expect(fresh().save()).toBe(true);
   const b=new ScmRuntime(new Uint8Array(8192));
   fresh().bindScriptProgress(b);
   expect(b.game.playerInfo).toMatchObject({doesNotGetTired:on('stamina'),fireProof:on('fire'),fastReload:on('reload'),maxArmour:150});
   expect([91,90,28].map(i=>b.game.cheats.isActive(i))).toEqual([on('taxi'),on('pimp'),false]);
   expect(new DataView(b.scriptSpace.buffer).getInt32(1488*4,true)).toBe(1);
   raw=JSON.stringify({...JSON.parse(raw!),rewards:{fireProof:1,taxiBoost:'true',pimp:{},doesNotGetTired:[],fastReload:-1}});
   const c=new ScmRuntime(new Uint8Array(8192));
   fresh().bindScriptProgress(c);
   expect(c.game.cheats.count).toBe(0);
   expect(c.game.playerInfo).toMatchObject({doesNotGetTired:false,fireProof:false,fastReload:false,maxArmour:150});
  }
 }finally{sim.dispose();}
});

test('a balance the reader cannot restore must not replace the last valid save',()=>{
 const sim=new Simulation();let raw:string|null=null;
 const storage={getItem:()=>raw,setItem:(_:string,v:string)=>{raw=v;}};
 try{
  const p=new Progression(new WeaponInventory(),sim,storage);
  for(const money of [-9999999,999999999]){
   sim.money=money;
   expect(p.save()).toBe(true);
   const saved=raw;
   for(const invalid of [-10000000,1000000000,1.25,NaN,Infinity]){
    sim.money=invalid;
    expect(p.save()).toBe(false);expect(raw).toBe(saved);
   }
   new Progression(new WeaponInventory(),sim,storage);
   expect(sim.money).toBe(money);
  }
 }finally{sim.dispose();}
});

test('answered calls recreate pending contacts, keep completed races closed and restore gym access',()=>{
 const bytes=new Uint8Array(readFileSync('public/play/world/files/scripts/main.scm'));
 for(const race of ['not called','invited','lost','won']){
  const {runtime}=ScmRuntime.load(bytes),g=new DataView(runtime.scriptSpace.buffer);
  const flags=[116,5368,5372,5388,5392,5396,5488];
  if(race!=='not called')flags.push(5376);
  if(race==='lost')flags.push(7384,5484);
  if(race==='won')flags.push(1828);
  for(const [offset,value] of [[260,3],[1792,2],[1808,7],[1816,1],[1820,4]])g.setInt32(offset,value,true);
  for(const offset of flags)g.setInt32(offset,1,true);
  const stats=runtime.game.stats;
  stats.set(STAT_MISSIONS_PASSED,14);stats.set(STAT_PROGRESS_MADE,14);stats.set(STAT_RESPECT_MISSION,60);
  const saved=captureIntroCheckpoint(runtime,true)!;
  expect(saved).toMatchObject({stage:9,smoke:1,loc:4});
  const sanitized=readIntroCheckpoint({...saved,flags:[...saved.flags!,'madeUp',99999,'gymTour']});
  expect(sanitized).toEqual(saved);
  const {runtime:loaded}=ScmRuntime.load(bytes),view=new DataView(loaded.scriptSpace.buffer);
  view.setInt32(1776,12,true);view.setInt32(1788,17,true);
  restoreIntroCheckpoint(loaded,sanitized!);
  for(const offset of flags)expect(view.getInt32(offset,true),String(offset)).toBe(1);
  const hasThread=(entry:number)=>loaded.active.some(({thread})=>thread.ip===entry);
  const {radar}=loaded.game;
  const marker=(offset:number)=>radar.traces[radar.index(view.getInt32(offset,true))];
  expect(hasThread(62883)).toBe(true);
  expect(marker(1752)).toMatchObject({sprite:12,display:BLIP_DISPLAY_BOTH,tracking:true});
  expect(hasThread(64441)).toBe(race==='invited'||race==='lost');
  if(hasThread(64441))expect(marker(1760)).toMatchObject({sprite:17,display:BLIP_DISPLAY_BLIPONLY,tracking:true});
  else expect(view.getInt32(1760,true)).toBe(0);
  for(const offset of [488,10520,10524])expect(marker(offset)).toMatchObject({sprite:54,shortRange:true,display:BLIP_DISPLAY_BLIPONLY});
  expect(captureIntroCheckpoint(loaded,true)).toEqual(saved);
  g.setInt32(1828,2,true);expect(captureIntroCheckpoint(runtime,true)).toBeUndefined();
 }
 expect(readIntroCheckpoint({stage:2,tutorial:3,passes:2,progress:2,respect:6,
  flags:['raceWon','runningDogFailed','crashContact','gymTour','call19']})?.flags).toEqual(['call19']);
});

test('a checkpoint preserves collection awards independently of pickup counts and reconstructs their unlocks',()=>{
 const file=new Uint8Array(readFileSync('public/play/world/files/scripts/main.scm'));
 for(const offset of [0,6064,6068,6072,6076]){
  const {runtime}=ScmRuntime.load(file),g=new DataView(runtime.scriptSpace.buffer);
  for(const [i,n] of [[65,3],[448,2],[452,1]])g.setInt32(i*4,n,true);
  if(offset)g.setInt32(offset,1,true);
  const stats=runtime.game.stats;
  stats.set(STAT_MISSIONS_PASSED,3);stats.set(STAT_PROGRESS_MADE,offset?4:3);stats.set(STAT_RESPECT_MISSION,9);
  const checkpoint=captureIntroCheckpoint(runtime,true)!;
  const {runtime:next}=ScmRuntime.load(file);
  restoreIntroCheckpoint(next,checkpoint);
  const restored=new DataView(next.scriptSpace.buffer);
  for(const key of [6064,6068,6072,6076])expect(restored.getInt32(key,true)).toBe(Number(key===offset));
  expect(captureIntroCheckpoint(next,true)).toEqual(checkpoint);
  const start={6068:85927,6072:86107,6076:86294}[offset];
  if(start)for(const {parameters} of decodeScmInstructions(file,start,start+108)){
   const handle=restored.getInt32(Number(parameters[6].value),true);
   expect(next.game.pickups.at(handle)?.model).toBe(parameters[0].value);
  }
 }
});

test('a save across midnight commits visit history once and never commits a failed write',()=>{
 const sim=new Simulation();
 let raw='',full=true;
 const storage={getItem:()=>raw||null,setItem:(_:string,v:string)=>{if(full)throw Error('Storage full');raw=v;}};
 try{
  const first=new Progression(new WeaponInventory(),sim,storage),game=new ScmGameState();
  first.bindHistoryStats(game.stats);
  const visitIds=[133,134,135,136];
  const values=(g:ScmGameState)=>visitIds.map(id=>g.stats.get(id));
  visitIds.forEach((id,i)=>game.stats.set(id,[3,17,5,8][i]));
  const checkpoint={location:{x:1,y:2,z:3,heading:0,timeMinutes:240},daysPassed:1};
  expect(first.save(checkpoint)).toBe(false);
  expect(values(game)).toEqual([3,17,5,8]);
  full=false;
  expect(first.save(checkpoint)).toBe(true);
  expect(values(game)).toEqual([3,18,5,9]);
  expect(first.save()).toBe(true);
  const restored=new Progression(new WeaponInventory(),sim,storage),next=new ScmGameState();
  restored.bindHistoryStats(next.stats);
  expect(values(next)).toEqual([3,18,5,9]);
  next.stats.increment(135,1);
  expect(values(next)).toEqual([3,18,6,9]);
 }finally{sim.dispose();}
});

test('early CRASH passes survive saving, including pending calls and the moved Sweet marker',()=>{
 const bytes=new Uint8Array(readFileSync('public/play/world/files/scripts/main.scm'));
 for(const crash of [1,2])for(const call of [0,1]){
  const {runtime}=ScmRuntime.load(bytes),g=new DataView(runtime.scriptSpace.buffer);
  for(const [offset,value] of [[260,3],[1792,2],[1808,7],[1816,1],[1820,2],[1824,crash],
   [5372,1],[5384,call],[204,1],[1624,call?0:1]])g.setInt32(offset,value,true);
  runtime.game.stats.set(STAT_MISSIONS_PASSED,12+crash);
  runtime.game.stats.set(STAT_PROGRESS_MADE,12+crash);
  runtime.game.stats.set(STAT_RESPECT_MISSION,46);
  const checkpoint=captureIntroCheckpoint(runtime,true);
  expect(checkpoint).toMatchObject({stage:9,crash,passes:12+crash});
  const {runtime:loaded}=ScmRuntime.load(bytes),view=new DataView(loaded.scriptSpace.buffer);
  view.setInt32(1776,12,true);view.setInt32(1768,11,true);view.setInt32(1624,32,true);
  restoreIntroCheckpoint(loaded,readIntroCheckpoint(JSON.parse(JSON.stringify(checkpoint)))!);
  const hasThread=(entry:number)=>loaded.active.some(({thread})=>thread.ip===entry);
  const {radar}=loaded.game;
  const marker=(offset:number)=>radar.traces[radar.index(view.getInt32(offset,true))];
  expect([1824,5372,5384,204,1624].map(offset=>view.getInt32(offset,true))).toEqual([crash,1,call,1,call?32:33]);
  expect(hasThread(62883)).toBe(crash===1);
  if(crash===1)expect(marker(1752)).toMatchObject({sprite:12,tracking:true});
  else expect(view.getInt32(1752,true)).toBe(0);
  expect(hasThread(62069)).toBe(true);
  if(call)expect(marker(1740)).toMatchObject({sprite:11,tracking:true,shortRange:false,position:{
   x:expect.closeTo(1365.25),y:expect.closeTo(-1280.12),z:expect.closeTo(12.547)}});
  else expect(view.getInt32(1740,true)).toBe(0);
  expect(captureIntroCheckpoint(loaded,true)).toEqual(checkpoint);
  for(const invalid of [{crash:3},{crash:0},{loc:1},{passes:12},{progress:12}]){
   expect(readIntroCheckpoint({...checkpoint,...invalid})).toBeUndefined();
  }
 }
});

test.each([
 {stage:1,smoke:0,loc:0,crash:0,drive:0,respect:3,keep:[6056]},
 {stage:6,smoke:0,loc:0,crash:0,drive:1,respect:21,keep:[10820]},
 {stage:6,smoke:0,loc:0,crash:0,drive:2,respect:21,keep:[10820]},
 {stage:7,smoke:1,loc:1,crash:0,drive:0,respect:35,keep:[11520,27608]},
 {stage:9,smoke:1,loc:2,crash:1,drive:0,respect:46,keep:[11520,9652,9656,26812]},
])('retry state survives a save only for open missions at stage $stage, drive $drive',({stage,smoke,loc,crash,drive,respect,keep})=>{
 const bytes=new Uint8Array(readFileSync('public/play/world/files/scripts/main.scm'));
 const {runtime}=ScmRuntime.load(bytes),g=new DataView(runtime.scriptSpace.buffer),count=stage+smoke+loc+crash;
 const retry=[6056,9652,9656,10820,11520,21152,26812,27608];
 for(const [offset,value] of [[260,3],[1792,Math.min(stage,2)],[1808,Math.max(0,stage-2)],[1816,smoke],
  [1820,loc],[1824,crash],[5372,crash],[5384,crash],[10816,drive||2]])g.setInt32(offset,value,true);
 for(const offset of retry)g.setInt32(offset,1,true);
 const stats=runtime.game.stats;
 stats.set(STAT_MISSIONS_PASSED,count);stats.set(STAT_PROGRESS_MADE,count);stats.set(STAT_RESPECT_MISSION,respect);
 const saved=readIntroCheckpoint(JSON.parse(JSON.stringify(captureIntroCheckpoint(runtime,true))));
 expect(saved).toBeDefined();
 for(const invalid of [0,3,-1,1.5,'1',null]){
  const sanitized=readIntroCheckpoint({...saved,ogLocDrive:invalid})!;
  expect(sanitized.ogLocDrive).toBeUndefined();
  expect(sanitized.flags??[]).not.toContain('ogLocSkipHelp');
 }
 const {runtime:next}=ScmRuntime.load(bytes);
 restoreIntroCheckpoint(next,saved!);
 const restored=new DataView(next.scriptSpace.buffer);
 for(const offset of retry)expect(restored.getInt32(offset,true),String(offset)).toBe(Number(keep.includes(offset)));
 expect(restored.getInt32(10816,true)).toBe(drive);
 expect(next.game.stats.get(STAT_MISSIONS_PASSED)).toBe(count);
});

test('restored INTRO2 and CRASH4 offer only the scenes reached on an earlier attempt',()=>{
 const bytes=new Uint8Array(readFileSync('public/play/world/files/scripts/main.scm'));
 const {missions}=readScmHeader(bytes);
 for(const [mission,from,end,label,flag] of [
  [12,482577,482602,-6566,'ryderFailed'],
  [21,679835,679860,-2100,'dobermanIntro'],
  [21,683035,683060,-4675,'dobermanTurf'],
 ] as const)for(const seen of [false,true]){
  const {runtime}=ScmRuntime.load(bytes);
  const flags=mission===12?[]:['crashContact','dobermanCall',...(flag==='dobermanTurf'?['dobermanIntro']:[])];
  if(seen)flags.push(flag);
  const saved=readIntroCheckpoint({tutorial:3,flags,...(mission===12?{passes:1,progress:1,respect:3}:
   {stage:9,smoke:1,loc:2,crash:1,passes:13,progress:13,respect:46})})!;
  restoreIntroCheckpoint(runtime,saved);
  runtime.loadAndLaunchMission(mission);
  const thread=runtime.active[0].thread,base=thread.base-missions[mission].start;
  // Stop at the join of the two real branches, before scene creation.
  runtime.scriptSpace.set([1,0,4,0],base+end);
  thread.ip=base+from;
  expect(thread.run(0)).toBe('waiting');
  expect(thread.sceneSkipIp).toBe(seen?label:undefined);
  expect(runtime.game.stats.get(STAT_MISSIONS_PASSED)).toBe(saved.passes);
 }
});

test.each([0,1,2])('OG Loc drive %i restores only its earned trip destination on a retry',drive=>{
 const bytes=new Uint8Array(readFileSync('public/play/world/files/scripts/main.scm'));
 const offers:number[][]=[];
 const {runtime,header}=ScmRuntime.load(bytes,{fade(){},
  setUpSkipForSpecificVehicle:(x,y,z,h,id)=>offers.push([1,x,y,id]),
  setUpSkipForVehicleFinishedByScript:(x,y,z,h,id)=>offers.push([2,x,y,id])});
 const saved=readIntroCheckpoint({stage:6,tutorial:3,passes:6,progress:6,respect:21,ogLocDrive:drive,flags:['ogLocSkipHelp']})!;
 restoreIntroCheckpoint(runtime,saved);
 runtime.loadAndLaunchMission(27);
 const thread=runtime.active[0].thread,base=thread.base-header.missions[27].start;
 thread.locals.setInt32(37*4,135,true);
 runtime.scriptSpace.set([1,0,4,0],base+853679);
 thread.ip=base+853498;
 expect(thread.run(0)).toBe('waiting');
 expect(offers).toEqual(drive===0?[]:drive===1?[[1,Math.fround(1526.9),-1654.5,135]]:[[2,Math.fround(2453.8),-1305,135]]);
 expect(runtime.game.stats.get(STAT_MISSIONS_PASSED)).toBe(6);
});

test('save slots use the last passed mission when two routes reach identical branch counters',()=>{
 const sim=new Simulation(),records=new Map<string,string>();
 const storage={getItem:(key:string)=>records.get(key)??null,setItem:(key:string,value:string)=>{records.set(key,value);}};
 const file=new Uint8Array(readFileSync('public/play/world/files/scripts/main.scm'));
 try{
  const profile=new Progression(new WeaponInventory(),sim,storage,true,true);
  // Either Drive-By or Running Dog can be last. A subsequent failed
  // attempt should count without changing which mission was passed.
  for(const [i,pass,key] of [[0,592400,'SWEET_4'],[1,895444,'SMOKE_2']] as const){
   const {runtime:r}=ScmRuntime.load(file);
   const globals=new DataView(r.scriptSpace.buffer,r.scriptSpace.byteOffset);
   for(const [at,value] of [[260,3],[1792,2],[1808,5],[1816,2]])globals.setInt32(at,value,true);
   r.game.stats.set(147,8);r.game.stats.set(0,9);r.game.stats.set(224,35);r.game.stats.set(146,10);
   r.start(0,[],{space:Uint8Array.from([...file.slice(pass,pass+11),...file.slice(478791,478793),0x4e,0])}).thread.run(0,10);
   const intro=captureIntroCheckpoint(r,true);
   expect(intro).toMatchObject({stage:7,smoke:2,passes:9,attempts:11,lastPassed:key});
   expect(profile.save({location:{x:1,y:2,z:3,heading:0,timeMinutes:600,intro}},profile.checkpointSlots()![i])).toBe(true);
   const loaded=new Progression(new WeaponInventory(),sim,storage,false,true,i+1);
   const {runtime:next}=ScmRuntime.load(file);
   restoreIntroCheckpoint(next,loaded.savedLocation!.intro!);
   expect(next.game.stats.get(146)).toBe(11);
   expect(next.game.missionPassedKey).toBe(key);
   expect(next.game.stats.get(147)).toBe(9);
   expect(captureIntroCheckpoint(next,true)).toEqual(intro);
  }
  expect(profile.checkpointSlots()?.slice(0,2).map(slot=>slot.mission)).toEqual(['Drive-By','Running Dog']);
 }finally{sim.dispose();}
});

test('untrusted or premature mission names and invalid attempt counts cannot change the story',()=>{
 const intro={stage:2,passes:2,progress:2,respect:6,tutorial:3};
 for(const lastPassed of ['SWEET_1','BCRASH1','CESAR_1','__proto__',7,null]){
  expect(readIntroCheckpoint({...intro,lastPassed,attempts:-1})).toEqual(intro);
 }
 expect(readIntroCheckpoint({...intro,lastPassed:'INTRO_2',attempts:2.5})).toEqual({...intro,lastPassed:'INTRO_2'});
});

test('discarded story data leaves a visible location-only checkpoint warning',()=>{
 const sim=new Simulation();
 try{
  const intro={stage:2,passes:2,progress:2,respect:6,tutorial:3};
  const load=(fields:object)=>new Progression(new WeaponInventory(),sim,{
   getItem:()=>JSON.stringify({version:1,savedLocation:{x:5,y:4,z:3,heading:0,timeMinutes:600,...fields}}),setItem(){},
  }).savedLocation!;
  expect(load({intro:{...intro,stage:44}})).toMatchObject({storyUnavailable:true,x:5});
  expect(load({intro,storyUnavailable:true}).storyUnavailable).toBeUndefined();
  expect(load({}).storyUnavailable).toBeUndefined();
 }finally{sim.dispose();}
});

test('the HELP thread resumes its optional lessons and removes only finished recovery pickups',()=>{
 const file=new Uint8Array(readFileSync('public/play/world/files/scripts/main.scm'));
 const {runtime}=ScmRuntime.load(file),g=new DataView(runtime.scriptSpace.buffer);
 for(const [id,n] of [[65,3],[448,2],[452,1],[21,1],[82,1],[85,1],[119,1],[248,4],[410,1],[1418,1]])g.setInt32(id*4,n,true);
 const stats=runtime.game.stats;
 stats.set(STAT_MISSIONS_PASSED,3);stats.set(STAT_PROGRESS_MADE,3);stats.set(STAT_RESPECT_MISSION,9);
 const saved=readIntroCheckpoint(JSON.parse(JSON.stringify(captureIntroCheckpoint(runtime,true))))!;
 const {runtime:loaded}=ScmRuntime.load(file),pickups=loaded.game.pickups,restored=new DataView(loaded.scriptSpace.buffer);
 const handles=[669,670,671].map(slot=>{
  const handle=pickups.createPickup(-1,3,{x:0,y:0,z:0});
  restored.setInt32(slot*4,handle,true);return handle;
 });
 restoreIntroCheckpoint(loaded,saved);
 const get=(id:number)=>restored.getInt32(id*4,true);
 expect([21,54,82,83,84,85,119,126,248,410,1418].map(get)).toEqual([1,2,1,0,1,1,1,0,4,1,1]);
 expect(handles.map(handle=>pickups.exists(handle))).toEqual([false,false,true]);
 expect(captureIntroCheckpoint(loaded,true)).toEqual(saved);
});

test('the first story save retires alley directions but leaves optional lessons available',()=>{
 const file=new Uint8Array(readFileSync('public/play/world/files/scripts/main.scm'));
 const legacy={tutorial:2,passes:1,progress:1,respect:3};
 const {runtime}=ScmRuntime.load(file);
 restoreIntroCheckpoint(runtime,readIntroCheckpoint(legacy)!);
 const restored=new DataView(runtime.scriptSpace.buffer);
 const get=(id:number)=>restored.getInt32(id*4,true);
 expect([54,84,21,82,85,119,248].map(get)).toEqual([2,1,0,0,0,0,0]);
 for(const swimmingLesson of [9,1.1,-1,'4',null]){
  expect(readIntroCheckpoint({...legacy,swimmingLesson,flags:['bikeControls','sprayTutorial','unknown']})).toEqual(legacy);
 }
});

test('legacy and malformed calendars do not invalidate the rest of a checkpoint',()=>{
 const sim=new Simulation();
 try{
  const savedLocation={x:3,y:2,z:1,heading:.3,timeMinutes:735.5,weekDay:6};
  const read=(calendar?:unknown)=>{
   const text=JSON.stringify({version:1,savedLocation:{...savedLocation,calendar}});
   const progress=new Progression(new WeaponInventory(),sim,{getItem:()=>text,setItem:()=>{}});
   expect(progress.savedLocation).toMatchObject(savedLocation);
   return progress.savedLocation?.calendar;
  };
  for(const value of [undefined,null,'June',{}, {days:1,month:13},{days:32,month:10},{days:1.5,month:1}])
   expect(read(value)).toBeUndefined();
  const date={days:30,month:2};
  expect(read({...date,stored:{...date,hours:24,minutes:0}})).toEqual(date);
  const stored={days:29,month:2,hours:23,minutes:59};
  expect(read({...date,stored:{...stored,extra:true}})).toEqual({...date,stored});
 }finally{sim.dispose();}
});

test('wheel records and garage spending survive reload, but the last run is never replayed',()=>{
 const sim=new Simulation();
 try{
  let raw='';
  const storage={getItem:()=>raw||null,setItem:(_:string,v:string)=>{raw=v;}};
  const first=new Progression(new WeaponInventory(),sim,storage),game=new ScmGameState();
  first.bindHistoryStats(game.stats);
  const ids=[10,11,12,17,18,19,16,138],values=[58.25,17.5,32.75,7,3,4,200,3];
  ids.forEach((id,i)=>game.stats.set(id,values[i]));
  expect(first.save()).toBe(true);
  const second=new Progression(new WeaponInventory(),sim,storage),loaded=new ScmGameState();
  second.bindHistoryStats(loaded.stats);
  expect(ids.map(id=>loaded.stats.get(id))).toEqual(values);
  expect(Object.values(loaded.wheelStats.takeBests()).every(value=>value===0)).toBe(true);
  loaded.stats.setNewRecord(10,29);
  loaded.stats.setNewRecord(11,28.25);
  expect(second.save()).toBe(true);
  expect(JSON.parse(raw).vehicleStats).toMatchObject({10:58.25,11:28.25});
 }finally{sim.dispose();}
});

test('a legacy jump list restores its totals once and invalid vehicle records stay isolated',()=>{
 const sim=new Simulation();
 try{
  const raw=JSON.stringify({version:1,stuntJumpsFound:['jump:212669','jump:212669','jump:212720','garbage'],
   stuntJumpsDone:['jump:212669'],vehicleStats:{10:1.25,11:-1,12:1e100,17:'7',138:3.5,147:27}});
  const progress=new Progression(new WeaponInventory(),sim,{getItem:()=>raw,setItem:()=>{}});
  const game=new ScmGameState();
  progress.bindHistoryStats(game.stats);
  progress.bindHistoryStats(game.stats);
  expect([144,145,10,11,12,17,138,147].map(id=>game.stats.get(id))).toEqual([2,1,1.25,0,0,0,0,0]);
 }finally{sim.dispose();}
});

test('workout history keeps the independent check and limit dates and rejects invalid script values',()=>{
 const sim=new Simulation();
 try{
  const load=(gym:unknown)=>{
   let raw=JSON.stringify({version:1,gym});
   const p=new Progression(new WeaponInventory(),sim,{getItem:()=>raw,setItem:(_,s)=>{raw=s;}});
   const runtime=new ScmRuntime(new Uint8Array(24000)),g=new DataView(runtime.scriptSpace.buffer);
   for(const at of [21380,21384,21388,21392])g.setInt32(at,-1,true);
   p.bindScriptProgress(runtime);
   expect(p.save()).toBe(true);
   return JSON.parse(raw).gym;
  };
  const initial={day:-1,month:-1};
  const gym={checked:{day:30,month:2},limited:initial,training:19.25};
  expect(load(gym)).toEqual(gym);
  expect(load({checked:initial,limited:initial,training:0})).toBeUndefined();
  for(const bad of [{checked:{day:-1,month:2}},{limited:{day:32,month:1}},{limited:null},{training:-.1},{training:1e70}])
   expect(load({...gym,...bad})).toBeUndefined();
 }finally{sim.dispose();}
});
