import {expect,test} from 'vitest';
import {readFileSync} from 'node:fs';
import {ScmRuntime} from '../src/engine/ScmRuntime';
import {captureCampaign,restoreCampaign} from '../src/simulation/campaignCheckpoint';

const file=new Uint8Array(readFileSync('public/play/world/files/scripts/main.scm'));
function setup(){
 const {runtime:r,header}=ScmRuntime.load(file);
 r.game.zones.load(['TEST']);
 r.game.onAMissionFlag=100;
 const main=r.start(header.entry).thread;
 main.name='MAIN';
 return {r,main,entry:header.entry,g:new DataView(r.scriptSpace.buffer)};
}

test('late progress round trips byte-exact globals, locals, MAIN slots and handles without external scripts',()=>{
 const {r,main,entry,g}=setup();
 const external=r.startStreamed(new Uint8Array(64)).id;
 const t=r.start(entry).thread;t.name='PSAVE1';
 t.wakeTime=1300;t.condition=true;t.stack.push(entry);
 t.locals.setUint32(132,0xffc01234,true);
 main.locals.setInt32(0,-999,true);
 g.setInt32(100,1,true);g.setInt32(1972,8,true);g.setUint32(9240,0x7fc00001,true);
 const pos={x:100,y:200,z:30};
 const pickup=r.game.pickups.createPickup(123,2,pos);
 const marker=r.game.radar.setCoordBlip(4,pos,3);
 r.game.stats.set(147,84);r.game.zones.at(0).gangStrength[1]=61;
 r.game.scriptBrains.registerForCodeUse(0,'TEST',false);
 expect(captureCampaign(r,1000,false)).toBeUndefined();
 const saved=JSON.parse(JSON.stringify(captureCampaign(r,1000,true)));
 expect(g.getInt32(100,true)).toBe(1);
 const next=setup();restoreCampaign(next.r,saved,5000);
 expect(next.r.active.map(s=>[s.id,s.thread.name])).toEqual([[93,'PSAVE1'],[95,'MAIN']]);
 expect(next.r.start(entry).id).toBe(external);
 const [,a,b]=next.r.active;
 expect(a.thread).toMatchObject({wakeTime:5300,condition:true,stack:[entry]});
 expect(a.thread.locals.getUint32(132,true)).toBe(0xffc01234);
 expect(b.thread.locals.getInt32(0,true)).toBe(-999);
 expect(next.g.getUint32(9240,true)).toBe(0x7fc00001);
 expect(next.g.getInt32(1972,true)).toBe(8);
 expect(next.r.playerOnAMission()).toBe(false);
 expect(next.r.game.pickups.at(pickup)?.position).toEqual(pos);
 expect(next.r.game.pickups.createPickup(234,2,pos)).toBe(pickup+1);
 expect(next.r.game.radar.index(marker)).toBe(0);
 expect(next.r.game.stats.get(147)).toBe(84);
 expect(next.r.game.scriptBrains.brains).toEqual(r.game.scriptBrains.brains);
 expect(next.r.game.zones.at(0).gangStrength[1]).toBe(61);
});
test('invalid campaign data is rejected before any running script or global changes',()=>{
 const {r,main,g}=setup();
 const data=captureCampaign(r,0,false)!;
 g.setInt32(1972,42,true);
 for(const patch of [{archive:'different'},{globals:'bad'},{threads:[...data.threads,...data.threads]},
  {threads:[{...data.threads[0],stack:[3]}]},{threads:[{...data.threads[0],ip:8}]},{zones:[]},{ints:[1]}]){
  expect(()=>restoreCampaign(r,{...data,...patch},0)).toThrow();
  expect(r.active[0].thread).toBe(main);
  expect(g.getInt32(1972,true)).toBe(42);
 }
 r.game.alreadyRunningAMissionScript=true;
 expect(captureCampaign(r,0,true)).toBeUndefined();
});

test('reloading twice preserves the remaining mission-passed voice window',()=>{
 const {r}=setup();
 r.game.registerMissionPassed(1000);
 const a=captureCampaign(r,180900.5,false)!;
 restoreCampaign(r,a,10);
 expect(r.game.currentCJMood(109)).toBe(9);
 const b=captureCampaign(r,109,false)!;
 restoreCampaign(r,b,0);
 expect(r.game.currentCJMood(1)).toBe(5);
 r.game.registerMissionPassed(2);
 expect(r.game.currentCJMood(3)).toBe(9);
});
