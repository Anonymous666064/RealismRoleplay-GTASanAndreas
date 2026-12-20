import {expect,test} from '@playwright/test';
import {endStoryMission,stageGroveStreet} from './freeRoam';

test('the Sweet contact cannot start a mission during a jump or landing',async({page})=>{
 test.setTimeout(90000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click();
 await endStoryMission(page);
 await stageGroveStreet(page);
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return !g.state().terrainHold&&g.sim.player.grounded&&g.render().nativeCharacter?.currentAction==='idle';
 });
 await page.evaluate(()=>{
  const w=window as any,g=w.__game,r=g.missionForProfiling().runtime;
  // Use MAIN's five-byte CAN_PLAYER_START_MISSION, followed by TERMINATE_THIS_SCRIPT.
  const code=new Uint8Array(7);code.set(r.scriptSpace.subarray(62185,62190));code[5]=0x4e;
  const Thread=r.active[0].thread.constructor;
  const query=()=>{
   const t=new Thread(code,0,0,new DataView(new ArrayBuffer(136)),{game:r.game,world:r.world},r.scriptSpace);
   if(t.run(0)!=='terminated')throw Error('Mission probe did not terminate');
   return t.condition;
  };
  const before=query();
  r.world.givePedScriptedTask(1,{kind:'standStill',time:60000},0x05ba);
  const scripted=query();
  r.world.clearPedTasks(1,true);
  const result=w.__missionGate={before,scripted,air:[] as boolean[],land:[] as boolean[],after:null as boolean|null};
  const check=()=>{
   const c=g.render().nativeCharacter;
   if(g.sim.playerInAir)result.air.push(query());
   else if(result.air.length&&g.sim.player.grounded&&c.jumping)result.land.push(query());
   else if(result.air.length&&g.sim.player.grounded&&!c.jumping){result.after=query();return;}
   requestAnimationFrame(check);
  };
  requestAnimationFrame(check);
 });
 await page.keyboard.press('Space');
 await page.waitForFunction(()=>(window as any).__missionGate.after!==null,undefined,{timeout:15000});
 const result=await page.evaluate(()=>(window as any).__missionGate);
 console.log('Sweet mission eligibility',JSON.stringify(result));
 expect(result.before).toBe(true);expect(result.after).toBe(true);
 expect(result.scripted).toBe(false);
 expect(result.air.length).toBeGreaterThan(0);expect(result.land.length).toBeGreaterThan(0);
 expect([...result.air,...result.land]).not.toContain(true);
});
