import {expect,test,vi} from 'vitest';
import {BLIP_CHAR,BLIP_COORD,BLIP_DISPLAY_BOTH,ScmRadar} from '../src/engine/ScmRadar';
import {missionBotTick} from './browser/missionBot';
import {sweepLiteralDestination,sweepEntranceForDestination} from './browser/missionSweepTargets';
const instruction=(name:string,coordinates:number[])=>({name,parameters:[{type:2,value:12},...coordinates.map(value=>({type:6,value})),{type:4,value:0}]});

test('sweep boxes use the correct two/three-dimensional corner layout',()=>{
 expect(sweepLiteralDestination(instruction('IS_CHAR_IN_AREA_2D',[10,20,30,40]))).toEqual({x:20,y:30});
 expect(sweepLiteralDestination(instruction('IS_CHAR_IN_AREA_3D',[10,20,800,30,40,900]))).toEqual({x:20,y:30,z:850});
 expect(sweepLiteralDestination(instruction('LOCATE_CHAR_ANY_MEANS_3D',[-2661,1415,921,20,20,20]))).toEqual({x:-2661,y:1415,z:921});
 expect(sweepLiteralDestination(instruction('LOCATE_STOPPED_CHAR_ON_FOOT_2D',[10,20,2,2]))).toEqual({x:10,y:20});
});

test('a variable position does not turn literal locate radii into a destination',()=>{
 const i=instruction('LOCATE_CHAR_ANY_MEANS_3D',[10,20,30,2,2,2]);i.parameters[3]={type:3,value:40};expect(sweepLiteralDestination(i)).toBeUndefined();
});

const roof={area:0,rect:[-2663.35,1422.39,-2659.35,1426.39],entranceZ:24.0043,flags:1<<14,link:{area:3,exit:[-2661.01,1415.74,923.306]}};
const front={area:0,rect:[-2627,1412,-2624,1413],entranceZ:7.13148,flags:1<<14,link:{area:3,exit:[-2637.45,1404.63,906.458]}};
test('SYND4’s high interior destination routes through the nearest enabled PDOMES entrance',()=>{
 expect(sweepEntranceForDestination({x:-2661.01,y:1415.38,z:921.195},0,[front,roof])).toEqual({x:-2661.35,y:1424.39,z:24.0043});
 expect(sweepEntranceForDestination({x:-2661.01,y:1415.38,z:921.195},0,[{...roof,flags:0}])).toBeUndefined();
});

test('ordinary outside points, current-area targets and two-dimensional checks do not trigger an interior warp',()=>{
 expect(sweepEntranceForDestination({x:-2661,y:1415,z:23},0,[roof])).toBeUndefined();
 expect(sweepEntranceForDestination({x:-2661,y:1415,z:921},3,[roof])).toBeUndefined();
 expect(sweepEntranceForDestination({x:-2661,y:1415},0,[roof])).toBeUndefined();
});

test('the sweep follows a mission marker that replaced a pre-existing map sprite in the same slot',()=>{
 const radar=new ScmRadar(),shop={x:175,y:250,z:20},drive=vi.fn(),leave=vi.fn();
 let here={x:100,y:100,z:20};
 const ordinary=radar.setShortRangeCoordBlip(BLIP_COORD,shop,BLIP_DISPLAY_BOTH);
 radar.setSprite(ordinary,63);
 const world={pedPosition:()=>here,pedVehicle:()=>123,givePedScriptedTask:drive,warpPedFromCarToCoord:leave};
 const mission={runtime:{active:[],world,game:{radar}},vehicles:{}};
 vi.stubGlobal('window',{__game:{missionForProfiling:()=>mission}});
 try{
  expect(missionBotTick(.5)).toBeNull();
  radar.clearBlip(ordinary);
  const objective=radar.setCoordBlip(BLIP_COORD,shop,BLIP_DISPLAY_BOTH);
  radar.setSprite(objective,63);
  expect(missionBotTick(.5,true)).toEqual({action:'drive into respray bay'});
  expect(drive).toHaveBeenCalledExactlyOnceWith(1,expect.objectContaining({kind:'carDriveToCoord',vehicle:123,driveStyle:1,...shop}),0x05d1);
  here=shop;
  for(let i=0;i<12;i++)expect(missionBotTick(.5)).toEqual({action:'wait for respray'});
  expect(leave).not.toHaveBeenCalled();
 }finally{vi.unstubAllGlobals();}
});

test('the SWEET4 sweep takes short park exit legs before driving to the respray street',()=>{
 const radar=new ScmRadar(),shop={x:2067.4,y:-1831.2,z:13.5},drive=vi.fn();
 let here={x:1999.65,y:-1227.96,z:20.55},now=0;
 const world={pedPosition:()=>here,pedVehicle:()=>123,givePedScriptedTask:drive,groundZFor3DCoord:()=>22};
 const mission={runtime:{active:[],world,game:{radar}},vehicles:{}};
 vi.stubGlobal('window',{__game:{missionForProfiling:()=>mission}});
 vi.stubGlobal('performance',{now:()=>now});
 try{
  expect(missionBotTick(.5,true)).toBeNull();
  radar.setSprite(radar.setCoordBlip(BLIP_COORD,shop,BLIP_DISPLAY_BOTH),63);
  for(let leg=0;leg<3;leg++){
   expect(missionBotTick(.5,true)).toEqual({action:'take the southern park exit'});
   const task=drive.mock.calls[leg]?.[1];
   expect(task).toMatchObject({kind:'carDriveToCoord',vehicle:123,driveStyle:2,speed:8});
   expect(task.x).toBeGreaterThan(here.x);
   expect(task.y).toBeLessThan(here.y);
   expect(Math.hypot(task.x-here.x,task.y-here.y)).toBeLessThan(20);
   now+=4500;
   expect(missionBotTick(.5,true)).toEqual({action:'take the southern park exit'});
   expect(drive).toHaveBeenCalledTimes(leg+1);
   here={x:task.x,y:task.y,z:task.z};
  }
  expect(missionBotTick(.5,true)).toEqual({action:'pull away on the southern road'});
  const pullAway=drive.mock.calls[3]?.[1];
  expect(pullAway).toMatchObject({kind:'carDriveToCoord',driveStyle:2,drivingStyle:2,x:2055,y:-1261.9});
  here={x:2052.5,y:pullAway.y,z:pullAway.z};
  expect(missionBotTick(.5,true)).toEqual({action:'drive to the respray street'});
  expect(drive.mock.calls[4]?.[1]).toMatchObject({kind:'carDriveToCoord',driveStyle:0,drivingStyle:6,x:2080,y:-1819});
  Object.assign(mission.runtime.game,{wanted:{level:2}});
  expect(missionBotTick(.5,true)).toEqual({action:'drive to the respray street'});
  expect(drive.mock.calls[5]?.[1]).toMatchObject({kind:'carDriveToCoord',driveStyle:0,drivingStyle:2,x:2080,y:-1819});
 }finally{vi.unstubAllGlobals();}
});

test('the SWEET4 sweep shortens the park leg after a ram while the respray blip flashes off',()=>{
 const radar=new ScmRadar(),shop={x:2067.4,y:-1831.2,z:13.5},drive=vi.fn();
 let here={x:2005.71,y:-1228.07,z:20.85};
 const world={pedPosition:()=>here,pedVehicle:()=>123,givePedScriptedTask:drive,groundZFor3DCoord:()=>22};
 const game={radar,freeResprays:true},mission={runtime:{active:[],world,game},vehicles:{}};
 vi.stubGlobal('window',{__game:{missionForProfiling:()=>mission}});
 try{
  expect(missionBotTick(.5,true)).toBeNull();
  const sprite=radar.setCoordBlip(BLIP_COORD,shop,BLIP_DISPLAY_BOTH);
  radar.setSprite(sprite,63);
  missionBotTick(.5,true);
  here={x:2016.2,y:-1237.1,z:22.13};
  missionBotTick(.5,true);
  const previous=drive.mock.calls[1][1];
  radar.clearBlip(sprite);
  here={x:2014.35,y:-1230.29,z:21.21};
  expect(Math.hypot(previous.x-here.x,previous.y-here.y)).toBeGreaterThan(20);
  expect(missionBotTick(.5,true)).toEqual({action:'take the southern park exit'});
  const next=drive.mock.calls[2][1];
  expect(next).toMatchObject({kind:'carDriveToCoord',vehicle:123,driveStyle:2});
  expect(next.x).toBeGreaterThan(here.x);
  expect(next.y).toBeLessThan(here.y);
  expect(Math.hypot(next.x-here.x,next.y-here.y)).toBeLessThanOrEqual(18);
  game.freeResprays=false;
  expect(missionBotTick(.5,true)).toBeNull();
  expect(drive).toHaveBeenCalledTimes(3);
 }finally{vi.unstubAllGlobals();}
});

test('the SWEET4 sweep drops a stale drive while the northern reentry lacks ground support',()=>{
 const radar=new ScmRadar(),shop={x:2067.4,y:-1831.2,z:13.5},drive=vi.fn(),clear=vi.fn();
 let here={x:2012.79,y:-1238.39,z:22.10},supported=true;
 const world={pedPosition:()=>here,pedVehicle:()=>123,givePedScriptedTask:drive,clearPedTasks:clear,
  groundZFor3DCoord:()=>supported?20:0};
 const mission={runtime:{active:[],world,game:{radar}},vehicles:{}};
 vi.stubGlobal('window',{__game:{missionForProfiling:()=>mission}});
 try{
  missionBotTick(.5,true);
  radar.setSprite(radar.setCoordBlip(BLIP_COORD,shop,BLIP_DISPLAY_BOTH),63);
  expect(missionBotTick(.5,true)).toEqual({action:'take the southern park exit'});
  here={x:2016.73,y:-1206.75,z:20.23};supported=false;
  expect(missionBotTick(.5,true)).toEqual({action:'wait for park exit collision'});
  expect(clear).toHaveBeenCalledExactlyOnceWith(1);
  expect(drive).toHaveBeenCalledTimes(1);
  supported=true;
  expect(missionBotTick(.5,true)).toEqual({action:'take the southern park exit'});
  expect(drive).toHaveBeenLastCalledWith(1,expect.objectContaining({driveStyle:2,x:here.x,y:-1219}),0x05d1);
 }finally{vi.unstubAllGlobals();}
});

test('the SWEET4 sweep keeps its street approach when the original script swaps respray markers',()=>{
 const radar=new ScmRadar(),shop={x:2067.4,y:-1831.2,z:13.5},marker={x:2075.55,y:-1831.09,z:12.21},drive=vi.fn();
 let here={x:2110,y:-1670,z:13},now=0;
 const world={pedPosition:()=>here,pedVehicle:()=>123,givePedScriptedTask:drive,vehicleHeading:()=>180};
 const mission={runtime:{active:[],world,game:{radar}},vehicles:{}};
 vi.stubGlobal('window',{__game:{missionForProfiling:()=>mission}});
 vi.stubGlobal('performance',{now:()=>now});
 try{
  expect(missionBotTick(.5,true)).toBeNull();
  const sprite=radar.setCoordBlip(BLIP_COORD,shop,BLIP_DISPLAY_BOTH);
  radar.setSprite(sprite,63);
  expect(missionBotTick(.5,true)).toEqual({action:'drive to the respray street'});
  radar.clearBlip(sprite);
  radar.setCoordBlip(BLIP_COORD,marker,BLIP_DISPLAY_BOTH);
  now=5000;
  expect(missionBotTick(.5,true)).toEqual({action:'drive to the respray street'});
  expect(drive).toHaveBeenCalledTimes(1);
  here={x:2080,y:-1819,z:13.2};
  expect(missionBotTick(.5,true)).toEqual({action:'line up with the respray bay'});
  expect(drive.mock.calls[1]?.[1]).toMatchObject({kind:'carDriveToCoord',driveStyle:2,x:2078,y:-1828});
  here={x:2078.7,y:-1825.7,z:13.2};
  expect(missionBotTick(.5,true)).toEqual({action:'line up with the respray bay'});
  expect(drive.mock.calls[2]?.[1]).toMatchObject({kind:'carDriveToCoord',driveStyle:2,x:2074,y:-1831.43});
  here={x:2076.1,y:-1829.6,z:13.3};
  expect(missionBotTick(.5,true)).toEqual({action:'drive into respray bay'});
  expect(drive.mock.calls[3]?.[1]).toMatchObject({kind:'carDriveToCoord',driveStyle:1,...shop});
  here={x:2067.6,y:-1831.4,z:13.3};
  expect(missionBotTick(.5,true)).toEqual({action:'wait for respray'});
  here={x:2066.1,y:-1831.4,z:13.3};
  expect(missionBotTick(.5,true)).toEqual({action:'wait for respray'});
  expect(drive).toHaveBeenCalledTimes(4);
 }finally{vi.unstubAllGlobals();}
});

test('the SWEET4 sweep reverses through the open bay door before following the return marker',()=>{
 const radar=new ScmRadar(),home={x:2508.16,y:-1666.47,z:13},drive=vi.fn();
 const garage={name:'sprLAe',doorState:3,box:{base:[2056.6,-1835.9,12.54]}};
 let here={x:2066,y:-1831.43,z:13.33};
 const world={pedPosition:()=>here,pedVehicle:()=>123,givePedScriptedTask:drive};
 const mission={runtime:{active:[],world,game:{radar,garages:{garages:[garage]}}},vehicles:{}};
 vi.stubGlobal('window',{__game:{missionForProfiling:()=>mission}});
 try{
  radar.setCoordBlip(BLIP_COORD,home,BLIP_DISPLAY_BOTH);
  expect(missionBotTick(.5,true)).toEqual({action:'wait for the respray door'});
  expect(drive).not.toHaveBeenCalled();
  garage.doorState=4;
  expect(missionBotTick(.5,true)).toEqual({action:'back out of the respray bay'});
  here={x:2072,y:-1831.4,z:13.33};
  expect(missionBotTick(.5,true)).toEqual({action:'back out of the respray bay'});
  expect(drive).toHaveBeenCalledExactlyOnceWith(1,expect.objectContaining({kind:'carTempAction',vehicle:123,actionId:3}),0x0822);
  here={x:2078,y:-1831.4,z:13.2};
  expect(missionBotTick(.5,true)).toEqual({action:'go to place'});
  expect(drive.mock.calls[1]?.[1]).toMatchObject({kind:'carDriveToCoord',driveStyle:0,...home});
 }finally{vi.unstubAllGlobals();}
});

test('the SWEET4 sweep brakes before handing a fast street approach to the turn task',()=>{
 const radar=new ScmRadar(),drive=vi.fn();
 let here={x:2079.3,y:-1809.61,z:13.17},speed=14.9,now=0;
 const world={pedPosition:()=>here,pedVehicle:()=>123,vehicleSpeed:()=>speed,givePedScriptedTask:drive};
 const mission={runtime:{active:[],world,game:{radar}},vehicles:{}};
 vi.stubGlobal('window',{__game:{missionForProfiling:()=>mission}});
 vi.stubGlobal('performance',{now:()=>now});
 try{
  radar.setCoordBlip(BLIP_COORD,{x:2075.55,y:-1831.09,z:12.21},BLIP_DISPLAY_BOTH);
  expect(missionBotTick(.5,true)).toEqual({action:'brake before the respray turn'});
  expect(drive).toHaveBeenCalledExactlyOnceWith(1,{kind:'carTempAction',vehicle:123,actionId:24,time:750},0x0822);
  here={x:2080,y:-1818,z:13.17};speed=9;now=500;
  expect(missionBotTick(.5,true)).toEqual({action:'brake before the respray turn'});
  expect(drive).toHaveBeenCalledTimes(1);
  speed=7;now=1000;
  expect(missionBotTick(.5,true)).toEqual({action:'line up with the respray bay'});
  expect(drive).toHaveBeenLastCalledWith(1,expect.objectContaining({kind:'carDriveToCoord',driveStyle:2,x:2078,y:-1828}),0x05d1);
 }finally{vi.unstubAllGlobals();}
});

test('the crew stand-off route prefers a firing position the car can reach without hitting a wall',()=>{
 const radar=new ScmRadar(),drive=vi.fn(),player={x:100,y:100,z:21},balla={x:110,y:100,z:21};
 radar.setEntityBlip(BLIP_CHAR,3,BLIP_DISPLAY_BOTH);
 const world={pedPosition:(h:number)=>h===1?player:balla,pedVehicle:(h:number)=>h<=2?123:0,givePedScriptedTask:drive,
  groundZFor3DCoord:(x:number,y:number)=>((x===90&&y===100)||(x===110&&y===120))?20:undefined};
 const mission={runtime:{active:[],world,game:{radar}},peds:{handles:[2],isDead:()=>false},vehicles:{}};
 type Vector={x:number;y:number;z:number};
 class Ray{constructor(readonly origin:Vector,readonly dir:Vector){}}
 const castRay=(ray:Ray)=>ray.origin.x===100&&ray.dir.x<-.99?{}:null;
 vi.stubGlobal('window',{__game:{missionForProfiling:()=>mission,RAPIER:{Ray,QueryFilterFlags:{ONLY_FIXED:1}},sim:{world:{castRay}}}});
 try{
  expect(missionBotTick(.5,true)).toEqual({action:'drive to a clear angle for the crew',target:3});
  expect(drive).toHaveBeenCalledExactlyOnceWith(1,expect.objectContaining({kind:'carDriveToCoord',vehicle:123,x:110,y:120,driveStyle:2}),0x05d1);
 }finally{vi.unstubAllGlobals();}
});

test('the crew can shoot downhill from a drivable position above the target floor',()=>{
 const radar=new ScmRadar(),drive=vi.fn(),player={x:100,y:100,z:25},balla={x:110,y:100,z:21};
 radar.setEntityBlip(BLIP_CHAR,3,BLIP_DISPLAY_BOTH);
 const world={pedPosition:(h:number)=>h===1?player:balla,pedVehicle:(h:number)=>h<=2?123:0,givePedScriptedTask:drive,
  groundZFor3DCoord:(x:number,y:number,top:number)=>x<=111&&y>=99&&top>24?24:undefined};
 const mission={runtime:{active:[],world,game:{radar}},peds:{handles:[2],isDead:()=>false},vehicles:{}};
 type Vector={x:number;y:number;z:number};
 class Ray{constructor(readonly origin:Vector,readonly dir:Vector){}}
 const castRay=(ray:Ray)=>ray.origin.x===100&&ray.origin.z===-100&&ray.dir.y<-.3?{}:null;
 vi.stubGlobal('window',{__game:{missionForProfiling:()=>mission,RAPIER:{Ray,QueryFilterFlags:{ONLY_FIXED:1}},sim:{world:{castRay}}}});
 try{
  expect(missionBotTick(.5,true)).toEqual({action:'drive to a clear angle for the crew',target:3});
  const task=drive.mock.calls[0]?.[1];
  expect(task).toMatchObject({kind:'carDriveToCoord',vehicle:123,z:25,driveStyle:2});
  expect(Math.hypot(task.x-balla.x,task.y-balla.y)).toBeGreaterThanOrEqual(15);
 }finally{vi.unstubAllGlobals();}
});

test('the crew scans between its usual angles when a narrow opening leaves no other firing position',()=>{
 const radar=new ScmRadar(),drive=vi.fn(),player={x:100,y:100,z:21},balla={x:140,y:100,z:21};
 const opening={x:balla.x-18*Math.cos(Math.PI/16),y:balla.y-18*Math.sin(Math.PI/16)};
 radar.setEntityBlip(BLIP_CHAR,3,BLIP_DISPLAY_BOTH);
 const world={pedPosition:(h:number)=>h===1?player:balla,pedVehicle:(h:number)=>h<=2?123:0,givePedScriptedTask:drive,
  groundZFor3DCoord:(x:number,y:number)=>Math.hypot(x-opening.x,y-opening.y)<.01?20:undefined};
 const mission={runtime:{active:[],world,game:{radar}},peds:{handles:[2],isDead:()=>false},vehicles:{}};
 vi.stubGlobal('window',{__game:{missionForProfiling:()=>mission}});
 try{
  expect(missionBotTick(.5,true)).toEqual({action:'drive to a clear angle for the crew',target:3});
  const task=drive.mock.calls[0]?.[1];
  expect(task).toMatchObject({kind:'carDriveToCoord',vehicle:123,driveStyle:2});
  expect(Math.hypot(task.x-opening.x,task.y-opening.y)).toBeLessThan(.01);
 }finally{vi.unstubAllGlobals();}
});

test('a stalled crew approach leaves the driving task intact, then chooses a different firing position',()=>{
 const radar=new ScmRadar(),drive=vi.fn(),player={x:100,y:100,z:21},balla={x:110,y:100,z:21};
 radar.setEntityBlip(BLIP_CHAR,3,BLIP_DISPLAY_BOTH);
 const world={pedPosition:(h:number)=>h===1?player:balla,pedVehicle:(h:number)=>h<=2?123:0,givePedScriptedTask:drive,
  groundZFor3DCoord:(x:number,y:number)=>x===110&&[118,80].includes(y)?20:undefined};
 const mission={runtime:{active:[],world,game:{radar}},peds:{handles:[2],isDead:()=>false},vehicles:{}};
 type Vector={x:number;y:number;z:number};
 class Ray{constructor(readonly origin:Vector,readonly dir:Vector){}}
 const castRay=(ray:Ray)=>ray.origin.y>21&&ray.origin.z===-100?{}:null;
 let now=0;
 vi.stubGlobal('performance',{now:()=>now});
 vi.stubGlobal('window',{__game:{missionForProfiling:()=>mission,RAPIER:{Ray,QueryFilterFlags:{ONLY_FIXED:1}},sim:{world:{castRay}}}});
 try{
  missionBotTick(.5,true);
  expect(drive.mock.calls[0]?.[1]).toMatchObject({x:110,y:118,driveStyle:2});
  for(let i=1;i<=17;i++){
   now=i*500;
   player.x=i%2?100.9:100; // Rocking back and forth without getting one metre closer.
   missionBotTick(.5,true);
   if(i===9)expect(drive).toHaveBeenCalledTimes(1);
  }
  expect(drive).toHaveBeenCalledTimes(2);
  expect(drive.mock.calls[1]?.[1]).toMatchObject({x:110,y:80,driveStyle:2});
 }finally{vi.unstubAllGlobals();}
});

test('an outdoor objective routes through the interior exit without walking into empty space',()=>{
 const radar=new ScmRadar();
 radar.setCoordBlip(BLIP_COORD,{x:2513,y:-1672,z:12.5},BLIP_DISPLAY_BOTH);
 const me={x:311.5,y:1119.8,z:1083.9},exit={x:318.56,y:1115.21,z:1083.98};
 const move=vi.fn(),plan=vi.fn(()=>({
  points:[{x:310.9,y:1083.9,z:-1121.6},{x:318.56,y:1083.98,z:-1115.21}],resumeAt:0,
 }));
 const world={pedPosition:()=>me,pedVehicle:()=>0,groundZFor3DCoord:()=>1082.9,setPedCoordinatesDontWarpGang:move};
 const mission={runtime:{active:[],world,game:{radar,currentArea:5}},vehicles:{}};
 const game={missionForProfiling:()=>mission,interiorExitNear:()=>exit,pedestrians:()=>({planNodeRouteFrom:plan,people:[]})};
 vi.stubGlobal('window',{__game:game,__missionBot:{idleIndoors:19.5}});
 try{
  missionBotTick(.5);
  expect(move).not.toHaveBeenCalled();
  expect(missionBotTick(.5)).toMatchObject({action:'leave interior'});
  expect(plan).toHaveBeenCalledWith({x:311.5,y:1082.9,z:-1119.8},{x:318.56,y:1083.98,z:-1115.21},{},5);
  expect(move).toHaveBeenCalledExactlyOnceWith(1,310.9,1121.6,1082.9);
 }finally{vi.unstubAllGlobals();}
});
