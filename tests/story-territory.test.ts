import {readFileSync} from 'node:fs';
import {expect,test} from 'vitest';
import {ScmRuntime} from '../src/engine/ScmRuntime';
import {STAT_MISSIONS_PASSED,STAT_PROGRESS_MADE,STAT_RESPECT_MISSION} from '../src/engine/ScmGameState';
import {captureIntroCheckpoint,readIntroCheckpoint,restoreIntroCheckpoint} from '../src/simulation/introCheckpoint';

const file=new Uint8Array(readFileSync('public/play/world/files/scripts/main.scm'));
function session(labels=['GLN1','GAN1']){
 const doors=new Map<string,boolean>();
 let active=false;
 const {runtime:r}=ScmRuntime.load(file,{fade(){},switchEntryExit:(key,on)=>doors.set(key,on),
  setGangWarsActive:state=>{active=state;},getTerritoryUnderControlPercentage:()=>35,
  updatePickupMoneyPerDay:(id,rate)=>{r.game.pickups.at(id)!.moneyPerDay=rate;}});
 const pop=labels.map(()=>({gangStrength:Array(10).fill(0),dealerStrength:0}));
 r.game.zones.load(labels,pop);
 const g=new DataView(r.scriptSpace.buffer),put=(at:number,n:number)=>g.setInt32(at,n,true),get=(at:number)=>g.getInt32(at,true);
 put(1768,11);
 return {r,pop,doors,put,get,active:()=>active};
}
function staged(stage:number){
 const s=session(),{r,put}=s;
 const complete=stage===12;
 for(const [at,n] of [[260,3],[1792,2],[1808,Math.min(stage-2,9)],[1812,complete?3:0],[1816,complete?4:1],[1820,complete?5:2],
  [1824,complete?2:1],[1828,complete?1:0],[1832,complete?1:0],[228,complete?1:0],[5372,1],[5384,1],[10308,1],[268,1]])put(at,n);
 const stats=r.game.stats,count=complete?26:stage+4;
 stats.set(STAT_MISSIONS_PASSED,count);stats.set(STAT_PROGRESS_MADE,count);
 stats.set(STAT_RESPECT_MISSION,complete?159:stage===10?86:96);
 stats.set(68,107.5);stats.set(234,3);stats.set(235,1);stats.set(237,8);
 r.game.zones.setGangStrength('GLN1',1,40);r.game.zones.setGangStrength('GAN1',0,16);
 r.game.zones.setDealerStrength('GAN1',7);
 return s;
}

test.each([10,11,12])('the Los Santos story can be saved at stage %i and keeps territory and only the open contacts',stage=>{
 const {r,put}=staged(stage);
 put(21152,1);
 const checkpoint=captureIntroCheckpoint(r,true);
 expect(checkpoint).toMatchObject({stage});
 const copy=readIntroCheckpoint(JSON.parse(JSON.stringify(checkpoint)));
 expect(copy).toEqual(checkpoint);
 r.game.zones.setGangStrength('GLN1',1,0);
 const loaded=session(['GAN1','GLN1']),{r:next,get,pop,doors}=loaded;
 restoreIntroCheckpoint(next,copy!);
 const starts=(ip:number)=>next.active.filter(s=>s.thread.ip===ip).length;
 expect(pop[1].gangStrength[1]).toBe(40);
 expect(pop[0].gangStrength[0]).toBe(16);expect(pop[0].dealerStrength).toBe(7);
 expect(loaded.active()).toBe(true);
 expect([68,234,235,237].map(i=>next.game.stats.get(i))).toEqual([107.5,3,1,8]);
 expect([get(1808),get(1832),get(10308),get(268)]).toEqual([Math.min(stage-2,9),Number(stage===12),1,1]);
 expect(starts(62069)).toBe(Number(stage===10));expect(starts(64792)).toBe(Number(stage===12));
 expect(get(21152)).toBe(Number(stage===12));
 expect(get(228)).toBe(Number(stage===12));
 expect(next.game.stats.get(314)).toBe(Number(stage===12));
 const marker=(offset:number)=>next.game.radar.traces[next.game.radar.index(get(offset))];
 if(stage===11)expect(get(1740)).toBe(0);
 else expect(marker(1740)).toMatchObject({sprite:11,tracking:true});
 expect(doors.get('AMMUN1')).toBe(true);
 for(const at of [1652,...Array.from({length:10},(_,i)=>10312+4*i)])expect(marker(at)).toMatchObject({tracking:true,shortRange:true,sprite:6});
 expect(starts(86591)).toBe(1);
 const site=next.game.pickups.at(get(2840));
 expect(site).toMatchObject({price:10000});
 const cash=next.active.find(slot=>slot.thread.ip===86591)!.thread;
 cash.run(1,500);cash.run(20002,500);
 expect(site?.moneyPerDay).toBe(1750);
 expect(captureIntroCheckpoint(next,true)).toMatchObject({stage,passes:copy!.passes,respect:copy!.respect});
});
test('a later story state cannot silently resume at a previous Los Santos marker',()=>{
 const {r,put}=staged(12);
 put(1832,2);expect(captureIntroCheckpoint(r,true)).toBeUndefined();
 put(1832,1);put(1828,0);expect(captureIntroCheckpoint(r,true)).toBeUndefined();
 put(1828,1);put(1808,8);expect(captureIntroCheckpoint(r,true)).toBeUndefined();
});

test.each([false,true])('Doberman training restrictions expire with the mission (interrupted %s)',interrupted=>{
 const {r,active}=session();
 const space=Uint8Array.from([...file.slice(681392,681407),...file.slice(681414,681422),1,0,4,10,0x4e,0]);
 const {thread}=r.start(0,[],{mission:true,space});
 r.process(1000,20);
 expect(r.game.gangWarsTrainingMission).toBe(true);
 expect(r.game.canTriggerGangWarWhenOnAMission).toBe(true);
 expect(active()).toBe(true);
 if(interrupted)r.terminateAllWithName(thread.name);else r.process(1050,20);
 expect(r.missionRunning).toBe(false);
 expect(r.game.gangWarsTrainingMission).toBe(false);
 expect(r.game.canTriggerGangWarWhenOnAMission).toBe(false);
 expect(active()).toBe(true);
});

test('bad territory rows or impossible event history cannot grant a later story stage',()=>{
 const {r}=staged(12);
 const saved=captureIntroCheckpoint(r,true,750000)!;
 const territory=saved.territory!,first=territory.zones[0];
 expect(territory.nextAttackMs).toBe(750000);
 for(const bad of [{zones:[first,first]},{zones:[first.slice(1)]},{zones:[[first[0],-1,...first.slice(2)]]},
    {zones:[['bad label',...first.slice(1)]]},{zones:[[...first.slice(0,-1),256]]},
    {record:-1},{taken:1.1},{lost:NaN},{nextAttackMs:Infinity}]){
  expect(readIntroCheckpoint({...saved,territory:{...territory,...bad}})).toBeUndefined();
 }
 for(const bad of [{ryder:2},{smoke:3},{loc:4},{crash:1},{streetRespect:Infinity},{flags:['crashContact','dobermanCall']}]){
  expect(readIntroCheckpoint({...saved,...bad})).toBeUndefined();
 }
});

test('an earned street respect value above 1000 does not cost the player a story save',()=>{
 const {r}=staged(10);
 r.game.stats.set(68,990);r.game.stats.increment(68,45);
 expect(r.game.stats.get(68)).toBe(1035);
 expect(captureIntroCheckpoint(r,true)).toMatchObject({streetRespect:1035,stage:10});
});

test('replaying the Lowrider Race results after a checkpoint cannot register a second CESAR_1 pass',()=>{
 const {r}=staged(12);
 const saved=captureIntroCheckpoint(r,true)!;
 expect(saved.flags).toContain('raceWon');
 const {r:next,get}=session();
 restoreIntroCheckpoint(next,saved);
 next.loadAndLaunchMission(35);
 const t=next.active[0].thread;
 // CPRACE case 0 is the first race. Run its original results subroutine
 // and return to a WAIT before the next part of the race script.
 t.ip=t.base+1091097-1042178;
 t.stack.push(t.base+1042270-1042178);
 expect(t.run(40)).toBe('waiting');
 expect(t.registeredMissionPass).toBeUndefined();
 expect(next.game.stats.get(STAT_MISSIONS_PASSED)).toBe(saved.passes);
 expect(next.game.stats.get(STAT_PROGRESS_MADE)).toBe(saved.progress);
 expect([get(9200),get(9320)]).toEqual([1,1]);
});

function angelPine(){
 const s=staged(12);
 s.put(1832,2);s.put(3540,14);
 s.r.game.stats.set(181,1);
 s.r.game.stats.set(STAT_MISSIONS_PASSED,27);s.r.game.stats.set(STAT_PROGRESS_MADE,27);
 return s;
}

test.each([0,1])('Badlands retry with drive flag %i offers only the earned skip',seen=>{
 const {r,put}=angelPine();
 put(8832,seen);
 const saved=readIntroCheckpoint(JSON.parse(JSON.stringify(captureIntroCheckpoint(r,true))));
 expect(saved?.stage).toBe(13);
 const offers:number[][]=[];
 const {runtime,header}=ScmRuntime.load(file,{fade(){},setUpSkip:(...args)=>offers.push(args)});
 restoreIntroCheckpoint(runtime,saved!);
 runtime.loadAndLaunchMission(39);
 const thread=runtime.active[0].thread,base=thread.base-header.missions[39].start;
 runtime.scriptSpace.set([1,0,4,0],base+1194906);
 thread.ip=base+1194866;
 expect(thread.run(0)).toBe('waiting');
 expect(offers).toEqual(seen?[[-2767.8828,-1634.1143,140.3939,.0569].map(Math.fround)]:[]);
 expect(runtime.game.stats.get(STAT_MISSIONS_PASSED)).toBe(27);
 expect(new DataView(runtime.scriptSpace.buffer,runtime.scriptSpace.byteOffset).getInt32(1972,true)).toBe(0);
});

test('leaving Los Santos retires only the pending Grove Street revenue site',()=>{
 const {r}=angelPine();
 const next=session(),pickups=next.r.game.pickups;
 const grove=pickups.createProtectionPickup({x:2502.1,y:-1686.38,z:13},10000,1);
 const other=pickups.createProtectionPickup({x:5,y:15,z:1},5000,7);
 restoreIntroCheckpoint(next.r,captureIntroCheckpoint(r,true)!);
 expect(pickups.at(grove)).toBeFalsy();
 expect(pickups.at(other)).toMatchObject({moneyPerDay:7});
 expect(next.get(2840)).toBe(0);
 expect(next.r.active.some(s=>s.thread.ip===86591)).toBe(false);
 expect(next.active()).toBe(false);
});

test('the Badlands pass closes the retry and later story changes cannot roll back to it',()=>{
 const {r,put,get}=angelPine();
 put(1972,1);put(8832,1);
 r.game.stats.set(STAT_MISSIONS_PASSED,28);r.game.stats.set(STAT_PROGRESS_MADE,28);
 const saved=captureIntroCheckpoint(r,true)!;
 expect(saved.stage).toBe(14);
 expect(saved.flags).not.toContain('badlandsDrive');
 for(const [at,value] of [[256,1],[1964,1],[1968,1],[3540,15]]){
  const previous=get(at);
  put(at,value);
  expect(captureIntroCheckpoint(r,true)).toBeUndefined();
  put(at,previous);
 }
});
