import {expect,test} from '@playwright/test';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {scriptSpeechMp3} from '../../src/audio/ScriptSpeech';
import {endStoryMission,stageGroveStreet} from './freeRoam';

test('Ryder restaurant speech returns the offset of the player clip Chrome decodes',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await stageGroveStreet(page);
 await page.waitForFunction(()=>(window as any).__game.state().audio.native?.banks?.slots?.length>0);
 const before=await page.evaluate(async()=>{
  const path='/src/assets/scm.ts',{decodeScmInstruction}=await import(/* @vite-ignore */ path);
  const g=(window as any).__game,r=g.missionForProfiling().runtime,w=r.world;
  const bytes=new Uint8Array(await(await fetch('/play/world/files/scripts/main.scm')).arrayBuffer());
  const site=decodeScmInstruction(bytes,486204);
  const code=new Uint8Array(site.end-site.offset+2);
  code.set(bytes.subarray(site.offset,site.end));
  code.set([0x4e,0],site.end-site.offset); // TERMINATE_THIS_SCRIPT after exactly one request
  w.setAllPedSpeechDisabled(true);
  const global=w.pedSayContextImportant(1,353,true,false,false);
  w.setAllPedSpeechDisabled(false);
  w.shutPedUpForScriptedSpeech(1,true);
  const scripted=w.pedSayContextImportant(1,353,true,false,false);
  w.shutPedUpForScriptedSpeech(1,false);
  w.setPedSpeechDisabled(1,true);
  const ordinary=w.pedSayContext(1,353);
  w.enablePedSpeech(1);
  const hashes:Promise<string>[]=[];
  const decode=AudioContext.prototype.decodeAudioData;
  AudioContext.prototype.decodeAudioData=function(bytes,success,failure){
   hashes.push(crypto.subtle.digest('SHA-256',bytes).then(data=>
    Array.from(new Uint8Array(data),b=>b.toString(16).padStart(2,'0')).join('')));
   return decode.call(this,bytes,success,failure);
  };
  g.voiceHashes=()=>Promise.all(hashes);
  r.globals.setInt32(2563*4,-2,true);
  const count=g.state().audio.native.painCries;
  const slot=r.start(0,[],{space:code,mission:true});
  slot.thread.usesMissionCleanup=false;
  slot.thread.thisMustBeTheOnlyMissionRunning=false;
  slot.thread.name='SAYTEST';
  return {global,scripted,ordinary,count};
 });
 expect(before).toMatchObject({global:-1,scripted:-1,ordinary:-1});
 const output=()=>page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.globals.getInt32(2563*4,true));
 await expect.poll(output).not.toBe(-2);
 const index=await output();
 expect(index).toBeGreaterThanOrEqual(0);
 expect(index).toBeLessThan(10);
 await page.waitForFunction(n=>(window as any).__game.state().audio.native.painCries>n,before.count,{timeout:12000});
 const hashes=await page.evaluate(()=>(window as any).__game.voiceHashes());
 const bank=new Uint8Array(readFileSync('public/play/audio/pain/bank-144.bin'));
 expect(hashes).toContain(createHash('sha256').update(scriptSpeechMp3(bank,134+index)!).digest('hex'));
 console.log('Ryder food speech',index,134+index);
});
