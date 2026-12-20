import {expect,test} from '@playwright/test';
import {endStoryMission} from './freeRoam';

for(const {name,city,coordinates} of [
 {name:'San Fierro',city:1,coordinates:[-1704.324,637.513,23.896]},
 {name:'Las Venturas',city:2,coordinates:[2027.77,1420.52,10.82]},
])test(`${name} sidewalks maintain ambient pedestrian traffic during keyboard play`,async({page})=>{
 test.setTimeout(150000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.evaluate(([x,y,z])=>{
  const runtime=(window as any).__game.missionForProfiling().runtime;
  runtime.game.stats.set(181,2);
  runtime.world.setPedCoordinates(1,x,y,z);
 },coordinates);
 const read=()=>page.evaluate(()=>{
  const s=(window as any).__game.state(),position=s.player.position;
  const local=s.pedestrians?.people.filter((p:any)=>p.health>0&&!p.officer&&
   Math.hypot(p.position.x-position.x,p.position.z-position.z)<60)??[];
  return {position,ready:s.player.grounded&&!s.terrainHold,city:s.pedestrians?.zone?.city,
   error:s.pedestrians?.error,peds:local.map((p:any)=>({id:p.id,x:p.position.x,z:p.position.z}))};
 });
 await expect.poll(read,{timeout:60000}).toMatchObject({ready:true,city,error:null});
 await expect.poll(async()=>(await read()).peds.length,{timeout:60000}).toBeGreaterThanOrEqual(2);
 const before=await read();
 await page.keyboard.down('KeyW');
 try{
  await expect.poll(async()=>{
   const now=await read();
   return Math.hypot(now.position.x-before.position.x,now.position.z-before.position.z);
  }).toBeGreaterThan(2);
 }finally{await page.keyboard.up('KeyW');}
 await expect.poll(async()=>{
  const now=await read();
  return before.peds.some((p:{id:number;x:number;z:number})=>now.peds.some((q:typeof p)=>q.id===p.id&&Math.hypot(p.x-q.x,p.z-q.z)>.75));
 },{timeout:15000}).toBe(true);
});
