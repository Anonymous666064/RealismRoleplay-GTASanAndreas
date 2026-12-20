import {expect,test} from '@playwright/test';
import {scmOpcode} from '../../src/engine/scmOpcodes';
import {endStoryMission,stageGroveStreet} from './freeRoam';

const op=(name:string,...args:number[])=>{
 const id=scmOpcode(name);
 return [id&255,id>>8,...args];
};

test('only a stopped foreground mission shows an interruption when the runtime continues',async({page})=>{
 test.setTimeout(90000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click();
 await endStoryMission(page);await stageGroveStreet(page);
 const inject=async(mission:boolean,fail:boolean)=>{
  const code=[
   ...(mission?[
    ...op('SHUT_ALL_CHARS_UP',4,1),
    ...op('SHUT_CHAR_UP_FOR_SCRIPTED_SPEECH',4,1,4,1),
    ...op('START_CHAR_FACIAL_TALK',4,1,5,0x10,0x27),
    ...op('WAIT',5,0xc8,0),
   ]:[]),
   ...(mission&&fail?op('SET_PLAYER_CONTROL',4,0,4,0):[]),
   ...(fail?op('DIV_INT_VAR_BY_VAL',2,8,0,4,0):[]),
   0x4e,0,
  ];
  return page.evaluate(({mission,code})=>{
   const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime;
   const start={time:m.elapsed,errors:m.gaveUp.length,passes:r.game.stats.get(147)};
   if(mission)r.game.alreadyRunningAMissionScript=true;
   r.start(0,[],{space:Uint8Array.from(code),mission});
   return start;
  },{mission,code});
 };
 const prompt=page.locator('.prompt');
 for(const [foreground,fail] of [[true,false],[false,true],[true,true]]){
  const {time,errors,passes}=await inject(foreground,fail);
  if(foreground)await page.waitForFunction(()=>{
   const m=(window as any).__game.missionForProfiling();
   return m.hasFacialTalk&&!m.pedSpeechAllowed();
  },undefined,{timeout:5000});
  await page.waitForFunction(({time,errors})=>{
   const m=(window as any).__game.missionForProfiling();
   return m.elapsed>time+300&&m.gaveUp.length>=errors;
  },{time,errors:errors+Number(fail)},{timeout:10000});
  const result=await page.evaluate(()=>{
   const m=(window as any).__game.missionForProfiling(),r=m.runtime;
   return {voice:m.pedSpeechAllowed(),talk:m.hasFacialTalk,control:m.playerControl,stopped:!!m.stopped,running:r.game.alreadyRunningAMissionScript,
    passes:r.game.stats.get(147),errors:m.gaveUp.length,last:m.gaveUp.at(-1)?.command};
  });
  console.log('mission exit',JSON.stringify({foreground,fail,result,prompt:await prompt.textContent()}));
  expect(result).toMatchObject({voice:true,talk:false,stopped:false,running:false,passes,errors:errors+Number(fail)});
  if(fail)expect(result.last).toBe('DIV_INT_VAR_BY_VAL');
  if(foreground&&fail){
   expect(result.control).toBe(true);
   await expect(prompt).toContainText('Mission interrupted');
  }else await expect(prompt).not.toContainText('Mission interrupted');
 }
});
