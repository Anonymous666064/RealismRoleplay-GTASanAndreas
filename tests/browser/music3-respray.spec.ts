import {expect,test} from '@playwright/test';
import {endStoryMission} from './freeRoam';
import {missionBotTick} from './missionBot';

const arrivals=[{x:488.7,y:-1733.7,z:10.25,heading:90},{x:515,y:-1729,z:11.5,heading:90}];
for(const start of arrivals)test(`MUSIC3 repairs the convoy car arriving at Santa Maria from ${start.x}, ${start.y}`,async({page})=>{
 test.setTimeout(110000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click();
 await endStoryMission(page);
 await page.evaluate(`window.__missionBotTick=${missionBotTick.toString()}`);
 await page.evaluate(({x,y,z})=>{
  const g=(window as any).__game;
  g.traffic().noSpawn=()=>true;
  g.police().canSpawn=()=>false;
  g.placePlayer(x,z+.5,-y-5);
 },start);
 await page.waitForFunction(()=>{
  const g=(window as any).__game,m=g.missionForProfiling();
  return g.state().player.grounded&&m.garageDoorsSnapshot().some((d:any)=>d.garage==='spLAw2'&&d.taken);
 },undefined,{timeout:30000});
 const car=await page.evaluate(({x,y,z,heading})=>{
  const g=(window as any).__game,m=g.missionForProfiling();
  m.runtime.world.clearExcitingStuffFromArea({x,y,z},40,true,true);
  const floor=g.groundAt(x,-y,z+3);
  if(floor===null)throw new Error('Missing ground on the respray approach');
  return m.vehicles.create(507,{x,y,z:floor},heading);
 },start);
 await page.waitForFunction(car=>(window as any).__game.missionForProfiling().vehicles.entity(car)?.wheelsOnGround===4,car,{timeout:15000});
 const before=await page.evaluate(car=>{
  const w=window as any,m=w.__game.missionForProfiling(),{game,world}=m.runtime;
  world.warpPedIntoCar(1,car);
  const entity=m.vehicles.entity(car);
  entity.health=675;
  game.money=100;
  game.resprayForbidden.add(car);
  w.__missionBotTick(.25);
  // MUSIC3 uses this radar coordinate and switches off colour changes on the convoy car.
  const marker=game.radar.setCoordBlip(4,{x:488,y:-1734,z:34.4},2);
  game.radar.setSprite(marker,63);
  return {marker,resprays:game.stats.get(138),paint:[...entity.assets.colourIndices]};
 },car);
 const sample=(leaving=false)=>page.evaluate(({car,leaving})=>{
  const w=window as any,m=w.__game.missionForProfiling(),{game,world}=m.runtime;
  const garage=game.garages.garages.find((g:any)=>g.name==='spLAw2'),entity=m.vehicles.entity(car);
  const action=leaving||garage.doorState===1?w.__missionBotTick(.25)?.action:undefined;
  return {used:garage.usedRespray,door:garage.doorState,health:entity.health,paint:[...entity.assets.colourIndices],
   money:game.money,resprays:game.stats.get(138),at:world.vehiclePosition(car),heading:world.vehicleHeading(car),
   speed:world.vehicleSpeed(car),action,goal:w.__game.scriptCars().missions.get(entity)?.goal};
 },{car,leaving});
 try{
  await expect.poll(async()=>(await sample()).door,{timeout:60000,intervals:[250]}).not.toBe(1);
  await expect.poll(sample,{timeout:15000,intervals:[250]}).toMatchObject({
   used:true,door:4,health:1000,paint:before.paint,money:0,resprays:before.resprays+1,
  });
 }catch(error){console.log('Final respray state',await sample());throw error;}
 await page.evaluate(marker=>{
  const radar=(window as any).__game.missionForProfiling().runtime.game.radar;
  radar.clearBlip(marker);
  radar.setCoordBlip(4,{x:1306.4,y:-1137.5,z:22.5},3);
 },before.marker);
 await expect.poll(async()=>{
  const s=await sample(true);
  return {returnedToStreet:s.at.y>-1731,door:s.door,health:s.health};
 },{timeout:25000,intervals:[250]}).toEqual({returnedToStreet:true,door:1,health:1000});
});
