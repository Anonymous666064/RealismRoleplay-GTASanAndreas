// Stage door access in a fresh profile per entrance. Observe the area and room
// groups independently of the doorway's one-time civilian request.
import { startNewGame } from './start-game.mjs';
import {chromium} from '@playwright/test';
import {endStoryMission} from '../../tests/browser/freeRoam.ts';

const browser=await chromium.launch();
try{
 for(const name of ['LACRAK','BARBERS','CARLS','SFHSS1']){
  const page=await browser.newPage();
  try{
   const errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.goto('http://127.0.0.1:'+Number(process.argv[2]??5331));
   await startNewGame(page);
   await endStoryMission(page);
   await page.waitForFunction(()=>window.__game.sim.player.grounded);
   const door=await page.evaluate(name=>{
    const g=window.__game,m=g.missionForProfiling(),w=m.runtime.world;
    if(name==='SFHSS1'){
     g.sim.timeMinutes=1320;
     m.runtime.game.clock.setGameClock(22,0,0,g.gameTimeMs());
     g.entryExits().enableBurglaryHouses(true);
    }
    w.activateInteriorPeds(false);
    w.switchEntryExit(name,true);
    const e=g.entryExits().pool.find(d=>d.name===name&&d.area===0&&(name!=='SFHSS1'||Math.abs(d.exit[0]+1742.97)<.1));
    const x=(e.rect[0]+e.rect[2])/2,y=(e.rect[1]+e.rect[3])/2;
    w.setPedCoordinatesDontWarpGang(1,x,y,e.entranceZ-.95);
    return {name,x,y,area:(e.link??e).area,count:(e.link??e).pedCount};
   },name);
   await page.waitForFunction(({name,area})=>{
    const g=window.__game;
    return g.missionForProfiling().runtime.game.currentArea===area&&g.entryExits().stack.some(e=>e.name===name);
   },door,{timeout:45000});
   const samples=[];
   for(const enabled of [false,true,false]){
    samples.push(await page.evaluate(async enabled=>{
     const g=window.__game,m=g.missionForProfiling(),w=m.runtime.world;
     w.activateInteriorPeds(enabled);
     await new Promise(resolve=>setTimeout(resolve,3300));
     const area=m.runtime.game.currentArea;
     return {enabled:m.runtime.game.interiorPedsActive,area,types:[0,1,2].filter(t=>w.isProceduralInteriorActive(t)),
      rooms:g.terrainForProfiling().activeInteriorRooms().length,
      peds:g.pedestrians().people.filter(p=>p.areaCode===area).length,faults:g.state().subsystemFaults};
    },enabled));
   }
   console.log(JSON.stringify({...door,samples,errors}));
   if(errors.length||samples.some((s,i)=>s.faults.length||s.enabled!==(i===1)||s.area!==door.area))throw Error('Invalid door probe '+name);
  }finally{await page.close();}
 }
}finally{await browser.close();}
