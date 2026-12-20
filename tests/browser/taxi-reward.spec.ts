import {expect,test} from '@playwright/test';
import {endStoryMission,stageGroveStreet} from './freeRoam';

for(const model of [420,438,400]){
 test('the earned taxi boost is restricted to the player driving a cab, model '+model,async({page})=>{
  test.setTimeout(120000);
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/');
  await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click();
  await endStoryMission(page);
  await stageGroveStreet(page);
  await page.evaluate(async model=>{
   const g=(window as any).__game,m=g.missionForProfiling(),x=2487,z=1666;
   const car=await g.fleet().spawnScriptCar(model,{x,y:g.groundAt(x,z,40),z},Math.PI/2);
   m.runtime.game.cheats.set(91,true);
   (window as any).__cabTest={car,start:m.elapsed};
  },model);
  const step=async()=>page.waitForFunction(()=>{
   const w=window as any;
   return w.__game.missionForProfiling().elapsed>w.__cabTest.start+1100;
  });
  const read=()=>page.evaluate(()=>{
   const {car}=(window as any).__cabTest;
   return {driver:car.occupied,installed:car.car.nitro.installed,boosts:car.car.nitro.boosts};
  });
  await step();
  expect(await read()).toMatchObject({driver:false,installed:false});
  await page.evaluate(()=>{
   const w=window as any,g=w.__game,m=g.missionForProfiling();
   m.runtime.game.cheats.set(91,false);
   g.carEntry().warpIn(w.__cabTest.car);w.__cabTest.start=m.elapsed;
  });
  await step();
  expect(await read()).toMatchObject({driver:true,installed:false});
  await page.evaluate(()=>{
   const w=window as any,m=w.__game.missionForProfiling();
   m.runtime.game.cheats.set(91,true);w.__cabTest.start=m.elapsed;
  });
  await step();
  expect(await read()).toEqual({driver:true,installed:model!==400,boosts:model===400?0:101});
  expect(await page.evaluate(()=>(window as any).__game.state().subsystemFaults)).toEqual([]);
  expect(errors).toEqual([]);
 });
}
