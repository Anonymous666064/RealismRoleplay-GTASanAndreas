import {expect,test} from 'vitest';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

// The porting pipeline's census (scripts/port/census.mjs) reads the packaged script with the game's own decoder
// and the handler table the runtime dispatches through. Without a reference checkout its reference columns read
// unknown, but the inventory itself must still come out whole.
test('the census inventories every command of the original script and ranks the gaps',()=>{
 const out=mkdtempSync(join(tmpdir(),'census-'));
 const run=spawnSync('node',['scripts/port/census.mjs','--offline','--ref',join(out,'none'),'--out',out],{encoding:'utf8',timeout:120000});
 expect(run.status,run.stderr).toBe(0);
 const census=JSON.parse(readFileSync(join(out,'census.json'),'utf8'));
 // MAIN and the 135 missions (360,439 instructions, 1,455 commands) and script.img's 78 streamed scripts.
 expect(census.totals.instructions).toBe(416669);
 expect(census.totals.commands).toBe(1570);
 expect(census.reference).toBeNull();
 const byName=new Map(census.missions.map((m:any)=>[m.name,m]));
 // The opening and the first story mission reach no command the game has to skip, nor one that stops their thread.
 for(const name of ['INTRO','INTRO1']){expect((byName.get(name) as any).byStatus.skipped).toBe(0);expect((byName.get(name) as any).byStatus.stops).toBe(0);}
 // Nor do the streamed scripts of the Ammu-Nation counter and the restaurants stop.
 for(const name of ['ammu.scm','junkfud.scm'])expect((byName.get(name) as any).byStatus.stops).toBe(0);
 // Every queued command is one the census flagged, and each names where it is first used.
 expect(census.totals.byStatus.skipped).toBe(0);
 expect(census.queue.length).toBeGreaterThan(0);
 for(const q of census.queue){expect(['authored','silent','skipped','stops']).toContain(q.status);expect(q.firstMission).toBeTruthy();}
 // The mission-audio slots and the mission-passed tune have a host that plays them (the iOS port's SCRIPT and BEATS packs).
 for(const name of ['LOAD_MISSION_AUDIO','PLAY_MISSION_AUDIO','CLEAR_MISSION_AUDIO'])expect(census.queue.find((q:any)=>q.name===name)).toBeUndefined();
 expect(census.queue.find((q:any)=>q.name==='PLAY_MISSION_PASSED_TUNE')).toBeUndefined();
 // The main host wires REQUEST_COLLISION by a named function reference, not an inline callback.
 expect(census.queue.find((q:any)=>q.name==='REQUEST_COLLISION')).toBeUndefined();
},130000);

test('engine census excludes both spellings of disabled hooks and self-call stubs',()=>{
 const ref=mkdtempSync(join(tmpdir(),'engine-census-'));
 try{
  const source=join(ref,'source','game_sa'),out=join(ref,'report');
  mkdirSync(source,{recursive:true});
  writeFileSync(join(source,'Probe.cpp'),`
   RH_ScopedClass(CProbe);
   RH_ScopedInstall(Default, 0xf00001);
   RH_ScopedInstall(Enabled, 0xf00002, { .Reversed = true });
   RH_ScopedInstall(Disabled, 0xf00003, { .Reversed = false });
   RH_ScopedInstall(Legacy, 0xf00004, { .reversed=false });
   RH_ScopedInstall(Stub, 0xf00005);
   void CProbe::Stub(){ plugin::Call<0xf00005>(); }
  `);
  const run=spawnSync(process.execPath,['scripts/port/engine-census.mjs','--ref',ref,'--out',out],{encoding:'utf8'});
  expect(run.status,run.stderr).toBe(0);
  const report=JSON.parse(readFileSync(join(out,'engine-census.json'),'utf8'));
  expect(report.totals).toMatchObject({functions:5,reversed:2});
  expect(report.classes[0].missing).toEqual(['Default 0xf00001','Enabled 0xf00002']);
 }finally{rmSync(ref,{recursive:true,force:true});}
});
