import {expect,test} from '@playwright/test';
import {endStoryMission} from './freeRoam';
import type {CarRecordingFrame} from '../../src/assets/carRecordings';

test('a motorcycle accelerates across the sloped collision mesh from TWAR7’s launch point',async({page})=>{
 test.setTimeout(90000);
 const errors:string[]=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.evaluate(()=>{
  const g=(window as any).__game;
  g.placePlayer(2470,29.4,1286);
 });
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return g.state().player.grounded&&g.sim.collisionLoaded(2471,1285);
 },undefined,{timeout:45000});
 const bike=await page.evaluate(()=>{
  const g=(window as any).__game;
  return g.missionForProfiling().vehicles.create(461,{x:2471,y:-1285.1,z:28.3},272.5);
 });
 await page.waitForFunction(bike=>!!(window as any).__game.missionForProfiling().vehicles.entity(bike),bike);
 const start=await page.evaluate(bike=>{
  const g=(window as any).__game;
  g.missionForProfiling().runtime.world.warpPedIntoCar(1,bike);
  return g.gameTimeMs();
 },bike);
 await page.keyboard.down('KeyW');
 try{
  await page.waitForFunction(({bike,start})=>{
   const g=(window as any).__game,m=g.missionForProfiling(),motorcycle=m.vehicles.entity(bike);
   const at=motorcycle.body.translation();
   return g.gameTimeMs()-start<=5000&&m.runtime.world.pedVehicle(1)===bike&&at.x>=2486&&at.y>=30&&motorcycle.speed()>4;
  },{bike,start},{timeout:15000});
 }finally{
  await page.keyboard.up('KeyW');
 }
 await page.screenshot({path:test.info().outputPath('motorcycle-on-slope.png')});
 expect(errors).toEqual([]);
});

const canalJumps=[
 {name:'the motorcycle lands upright after the canal descent in TWAR7',x:1845,y:13.1,z:1356,spawnHeight:13.2,startMs:1800,endMs:6550,
  spacing:5,arrivalRadius:3.3,airborneWaypoint:9,landingMinY:9,landingMaxY:11,peakLimit:undefined},
 {name:'the motorcycle lands on the approach after the steep canal ramp in TWAR7',x:1935,y:10.5,z:1420,spawnHeight:10.5,startMs:7000,endMs:12900,
  spacing:3,arrivalRadius:2.4,airborneWaypoint:5,landingMinY:12,landingMaxY:14,peakLimit:22.5},
];

for(const jump of canalJumps)test(jump.name,async({page})=>{
 test.setTimeout(90000);
 await page.addInitScript(()=>{
  const pad={connected:true,mapping:'standard',axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))};
  Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[pad]});
 });
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await page.waitForFunction(()=>!!(window as any).__game?.missionForProfiling()?.snapshot()?.started);
 await endStoryMission(page);
 await page.evaluate(({x,y,z})=>{
  const g=(window as any).__game;
  g.placePlayer(x,y,z);
  g.traffic().noSpawn=()=>true;
 },jump);
 await page.waitForFunction(({x,z})=>{
  const g=(window as any).__game;
  return g.state().player.grounded&&g.sim.collisionLoaded(x,z);
 },jump,{timeout:45000});
 const handle=await page.evaluate(({x,z,spawnHeight})=>(window as any).__game.missionForProfiling().vehicles.create(461,{x,y:-z,z:spawnHeight},180),jump);
 await page.waitForFunction(handle=>!!(window as any).__game.missionForProfiling().vehicles.entity(handle),handle);
 const result=await page.evaluate(async ({handle,jump})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),bike=m.vehicles.entity(handle),world=m.runtime.world;
  const [{findRecording,readCarRecordingIndex,readCarRecording},{rotationFromNativeRows}]=await Promise.all([
   '/src/assets/carRecordings.ts','/src/simulation/recordingBody.ts',
  ].map(p=>import(p)));
  const archive=await (await fetch('/play/world/files/data/paths/carrec.img')).blob(),index=await readCarRecordingIndex(archive);
  const frames:CarRecordingFrame[]=await readCarRecording(archive,findRecording(index,37)),start=frames.find(frame=>frame.time>=jump.startMs)!;
  const [x,y,z]=start.position,initialSpeed=24,forwardLength=Math.hypot(...start.top);
  bike.place({x,y:z+.37,z:-y},rotationFromNativeRows(start.right,start.top));
  world.warpPedIntoCar(1,handle);
  bike.body.setLinvel({x:start.top[0]*initialSpeed/forwardLength,y:start.top[2]*initialSpeed/forwardLength,z:-start.top[1]*initialSpeed/forwardLength},true);
  bike.body.setAngvel({x:0,y:0,z:0},true);
  // Follow the recording's route with player inputs and a 24 m/s approach.
  const route:CarRecordingFrame['position'][]=[];
  for(const frame of frames){
   if(frame.time<=start.time||frame.time>=jump.endMs)continue;
   const last=route.at(-1);
   if(!last||Math.hypot(frame.position[0]-last[0],frame.position[1]-last[1])>=jump.spacing)route.push(frame.position);
  }
  const axes=navigator.getGamepads()[0]!.axes as number[],began=g.gameTimeMs(),deadline=performance.now()+20000;
  let next=0,airborne=false,landed=false,peakY=0;
  try{
   while(next<route.length&&g.gameTimeMs()-began<10000&&performance.now()<deadline&&world.pedVehicle(1)===handle){
    await new Promise(resolve=>requestAnimationFrame(resolve));
    const position=bike.body.translation(),[x,y]=route[next],dx=x-position.x,dz=-y-position.z;
    const wheelsInAir=bike.airborne;
    if(wheelsInAir&&next>=jump.airborneWaypoint){airborne=true;peakY=Math.max(peakY,position.y);}
    if(airborne&&!wheelsInAir&&position.y>=jump.landingMinY&&position.y<=jump.landingMaxY)landed=true;
    if(Math.hypot(dx,dz)<jump.arrivalRadius){next++;continue;}
    const angle=Math.atan2(dx,dz)-bike.heading(),error=Math.atan2(Math.sin(angle),Math.cos(angle)),speed=bike.speed();
    const target=Math.abs(error)>.65?7:Math.abs(error)>.33?13:24;
    axes[0]=Math.max(-1,Math.min(1,-error*1.5));
    axes[1]=speed>target+.8?.36:speed>target?-.24:-.94;
   }
  }finally{axes[0]=axes[1]=0;}
  return {airborne,landed,seated:world.pedVehicle(1)===handle,finished:next===route.length,peakY};
 },{handle,jump});
 expect(result).toMatchObject({airborne:true,landed:true,seated:true,finished:true});
 if(jump.peakLimit!==undefined)expect(result.peakY).toBeLessThan(jump.peakLimit);
});
