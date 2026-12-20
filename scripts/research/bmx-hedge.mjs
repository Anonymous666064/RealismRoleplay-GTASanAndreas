// Reproduce the late INTRO1 stop beside the hedge, then steer back to the road by touch.
import { startNewGame } from './start-game.mjs';
import {chromium} from '@playwright/test';
import {mkdirSync,writeFileSync} from 'node:fs';
import {endStoryMission} from '../../tests/browser/freeRoam.ts';
import {touchRideInput} from './touch-ride-input.mjs';
const port=Number(process.argv[2]??5331);
const dir='artifacts/gameplay-audit/hedge';
mkdirSync(dir,{recursive:true});
const browser=await chromium.launch(process.env.PW_CHROMIUM_EXECUTABLE?
 {executablePath:process.env.PW_CHROMIUM_EXECUTABLE}:{channel:'chrome'});
const page=await browser.newPage({viewport:{width:667,height:375},isMobile:true,hasTouch:true});
const errors=[],samples=[];
page.on('pageerror',error=>errors.push(error.message));
try{
 const phone=await touchRideInput(page,dir);
 await page.goto('http://127.0.0.1:'+port+'/?touch=1');
 await startNewGame(page, true);
 await endStoryMission(page);
 await page.evaluate(()=>{
  const g=window.__game;
  g.traffic().noSpawn=()=>true;
  g.missionForProfiling().runtime.world.setPedCoordinates(1,2312,-1668,14);
 });
 await page.waitForFunction(()=>{
  const g=window.__game;
  return Math.abs(g.sim.player.position.x-2312)<1&&g.sim.player.grounded&&g.groundAt(2314,1669,15)>0;
 });
 await page.evaluate(async()=>{
  const m=window.__game.missionForProfiling();
  const bike=m.vehicles.create(481,{x:2313.1,y:-1669.5,z:-100},270);
  await m.vehicles.whenSettled(bike);
  m.runtime.world.warpPedIntoCar(1,bike);
 });
 await phone.tap('Arrows');
 const drive=async(name,keys,done)=>{
  const deadline=Date.now()+20000;
  if(await phone.drive(keys,true)===false)throw Error('Missing button for '+name);
  let first;
  do{
   const state=await page.evaluate(()=>{
    const g=window.__game,b=g.fleet().occupiedBike;
    if(!b)throw Error('Rider fell');
    const p=b.body.translation(),q=b.body.rotation(),contacts=new Set();
    for(let i=0;i<b.body.numColliders();i++)g.sim.world.contactPairsWith(b.body.collider(i),other=>{
     const source=g.terrainForProfiling()?.sources?.get(other.handle);
     if(source)g.sim.world.contactPair(b.body.collider(i),other,pair=>{
      if(pair.numContacts())contacts.add(source.modelName);
     });
    });
    return {ms:g.gameTimeMs(),x:p.x,y:-p.z,north:1-2*(q.x*q.x+q.y*q.y),speed:b.speed(),contacts:[...contacts]};
   });
   samples.push({name,...state});
   first??=state.ms;
   if(done(state,state.ms-first)){
    console.log(name,JSON.stringify(state));
    return;
   }
   await page.waitForTimeout(50);
  }while(Date.now()<deadline);
  throw Error('Stalled during '+name);
 };
 await drive('blocked',['KeyW'],(s,ms)=>ms>1250&&Math.abs(s.speed)<.15&&s.contacts.includes('blockitrans_lae'));
 await page.screenshot({path:dir+'/stop.jpg'});
 await drive('back',['KeyS'],s=>s.x<2311);
 await drive('straight',['KeyW'],s=>s.speed>1);
 await drive('turn',['KeyW','ArrowLeft'],s=>s.north>.66);
 await drive('clear',['KeyW'],s=>s.y> -1665);
 await phone.drive([],true);
 if(errors.length)throw Error(errors.join('\n'));
}finally{
 await page.screenshot({path:dir+'/end.jpg'}).catch(()=>{});
 writeFileSync(dir+'/trace.json',JSON.stringify({errors,samples},null,2));
 await browser.close();
}
