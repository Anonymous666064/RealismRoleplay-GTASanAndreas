// Separate red-light braking, player input and roadside contacts at the westbound
// junction used by two early mission sweeps. Each run starts in a new profile.
import { startNewGame } from './start-game.mjs';
import {chromium} from '@playwright/test';
import {mkdirSync,writeFileSync} from 'node:fs';
import {endStoryMission} from '../../tests/browser/freeRoam.ts';

const url='http://127.0.0.1:'+Number(process.argv[2]??5331);
const lane={x:2255,y:-1655.54,heading:75};
const cases=[
 {...lane,mode:'keyboard'},
 {...lane,mode:'order'},
 {x:2272,y:-1651.4,heading:90,mode:'keyboard'},
];
const dir='artifacts/gameplay-audit';
mkdirSync(dir,{recursive:true});
const file=dir+'/ganton-junction-'+Date.now()+'.json';
console.log(file);
const browser=await chromium.launch(),runs=[];
try{
 for(const setup of cases){
  const page=await browser.newPage();
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(url);
  await startNewGame(page);
  await endStoryMission(page);
  await page.waitForFunction(()=>window.__game.sim.player.grounded);
  const h=await page.evaluate(async({x,y,heading})=>{
   const g=window.__game,m=g.missionForProfiling();
   m.runtime.world.setPedCoordinatesDontWarpGang(1,x+5,y,-100);
   while(g.sceneForProfiling().terrainPause)await new Promise(requestAnimationFrame);
   return m.vehicles.create(492,{x,y,z:-100},heading);
  },setup);
  await page.waitForFunction(h=>!!window.__game.missionForProfiling().vehicles.entity(h)?.car,h);
  await page.evaluate(({h,heading})=>{
   const w=window.__game.missionForProfiling().runtime.world;
   w.warpPedIntoCar(1,h);
   w.setVehicleHeading(h,heading);
  },{h,heading:setup.heading});
  await page.waitForTimeout(1000);
  await page.evaluate(({h,mode})=>{
   const g=window.__game,m=g.missionForProfiling(),car=m.vehicles.entity(h),body=car.car.body;
   const w=m.runtime.world,start=g.gameTimeMs(),hits=[];
   const onCollision=car.onCollision;
   car.onCollision=function(hit){
    onCollision?.call(car,hit);
    if(hit.impulse<.01)return;
    const src=g.terrainForProfiling().sources.get(hit.other.handle);
    hits.push({t:g.gameTimeMs()-start,model:src?.modelName,impulse:hit.impulse});
   };
   const rows=window.junctionTrace=[];
   if(mode==='order')w.givePedScriptedTask(1,{kind:'carDriveToCoord',vehicle:h,
    x:2089.3,y:-1649,z:13.6,speed:22,driveStyle:0,model:-1,drivingStyle:0},0x05d1);
   const round=n=>typeof n==='number'?Math.round(n*100)/100:null;
   let previous=-100;
   function sample(){
    const t=g.gameTimeMs()-start;
    if(t-previous>=99){
     const p=body.translation(),v=body.linvel(),c=g.scriptCars().missions.get(car)?.roadControl;
     rows.push({t,contacts:hits.splice(0),x:round(p.x),y:round(-p.z),speed:round(Math.hypot(v.x,v.z)),
      heading:round(w.vehicleHeading(h)),gas:round(car.gasPedal),brake:round(car.audio.brakePedal),
      light:c?.light,bridge:c?.bridge,cap:round(c?.trafficSpeed)});
     previous=t;
     if(p.x<2205||p.x>2290||Math.abs(p.z-1651)>20||t>28000){window.junctionDone=true;return;}
    }
    requestAnimationFrame(sample);
   }
   sample();
  },{h,mode:setup.mode});
  if(setup.mode==='keyboard')await page.keyboard.down('KeyW');
  await page.waitForFunction(()=>window.junctionDone,undefined,{timeout:90000});
  if(setup.mode==='keyboard')await page.keyboard.up('KeyW');
  const rows=await page.evaluate(()=>window.junctionTrace);
  const summary={...setup,end:rows.at(-1),stoppedOnRed:rows.filter(r=>r.light&&r.brake>0&&r.speed<.1).length,
   contacts:[...new Set(rows.flatMap(r=>r.contacts.map(c=>c.model)))],errors};
  console.log(JSON.stringify(summary));
  runs.push({summary,rows});
  writeFileSync(file,JSON.stringify(runs));
  if(errors.length)process.exitCode=1;
  await page.close();
 }
}finally{await browser.close();}
