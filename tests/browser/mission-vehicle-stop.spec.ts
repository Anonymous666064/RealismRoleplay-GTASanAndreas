import {expect,test} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('both Doberman back-off commands stop flagged cars in the calling frame',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await endStoryMission(page);
 await page.waitForFunction(()=>!!(window as any).__game.fleet());
 const results=await page.evaluate(async()=>{
  const g=(window as any).__game,r=g.missionForProfiling().runtime;
  const data=new Uint8Array(await (await fetch('/play/world/files/scripts/main.scm')).arrayBuffer());
  const spawn=(x:number)=>g.fleet().spawnScriptCar(596,{x,y:g.groundAt(x,1666,40),z:1666},0);
  const flagged=await spawn(2481),ordinary=await spawn(2488);
  flagged.lawEnforcer=true;ordinary.lawEnforcer=false;
  return [679289,679296].map(offset=>{
   const info=r.game.playerInfo;info.everybodyBackOff=info.policeBackOff=false;
   for(const car of [flagged,ordinary]){
    car.car.body.setLinvel({x:5,y:1,z:-3},true);
    car.car.body.setAngvel({x:0,y:2,z:0},true);
   }
   const space=Uint8Array.from([...data.subarray(offset,offset+7),0x4e,0]);
   r.start(0,[],{space}).thread.run(g.gameTimeMs(),100,1);
   return {all:info.everybodyBackOff,police:info.policeBackOff,flagged:flagged.car.body.linvel(),
    ordinary:ordinary.car.body.linvel(),spin:flagged.car.body.angvel().y};
  });
 });
 console.log('mission stop',JSON.stringify(results));
 const rest={flagged:{x:0,y:0,z:0},ordinary:{x:5,y:1,z:-3},spin:2};
 expect(results).toEqual([{all:true,police:false,...rest},{all:false,police:true,...rest}]);
});
