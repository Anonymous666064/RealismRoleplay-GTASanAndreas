import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('the Rhino aims its turret at the camera, fires its cannon on Ctrl and blows up the car it drives into',async({page})=>{
 test.setTimeout(240000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});await endStoryMission(page);
 const state=()=>page.evaluate(()=>(window as any).__game.state());
 await expect.poll(async()=>(await state()).player.grounded).toBe(true);
 await expect.poll(async()=>(await state()).nativeCar!=null,{timeout:30000}).toBe(true);
 await page.waitForTimeout(1000);
 // The Greenwood starts where the tank will land (ClearSpaceForMissionEntity would remove it): park it 20 m aside first.
 await page.evaluate(()=>{const g=(window as any).__game,p=g.state().player;const h=p.heading;g.placeFleetCar('starter',p.position.x+Math.cos(h)*20,p.position.y+.6,p.position.z-Math.sin(h)*20,h);});
 // The Rhino cheat drops a tank at CJ's feet; F boards it.
 await page.keyboard.type('AIWPRTON');
 await expect.poll(async()=>((await state()).fleet?.cars??[]).some((c:any)=>c.modelId===432),{timeout:30000}).toBe(true);
 await page.waitForTimeout(1500);
 await page.keyboard.press('KeyF');
 await expect.poll(async()=>(await state()).tank!=null,{timeout:20000}).toBe(true);
 await page.waitForTimeout(500);
 const before=(await state()).weapons.explosions;
 const blastCreators=await page.evaluateHandle(()=>{
  const weapons=(window as any).__game.weapons(),applyBlast=weapons.onExplosion,creators:boolean[]=[];
  weapons.onExplosion=(point:any,params:any,byPlayer:boolean)=>{creators.push(byPlayer);applyBlast(point,params,byPlayer);};
  return creators;
 });
 // Ctrl fires: an EXPLOSION_TANK_FIRE within 800 ms, and no more than one a second.
 await page.keyboard.down('ControlLeft');await page.waitForTimeout(1000);await page.keyboard.up('ControlLeft');
 const shots=(await state()).weapons.explosions-before;
 expect(shots).toBeGreaterThanOrEqual(1);expect(shots).toBeLessThanOrEqual(2);
 expect((await blastCreators.jsonValue())[0]).toBe(true);
 // The turret follows the camera: a look to the side turns the yaw away from 0.
 const aim0=(await state()).tank;
 await page.mouse.move(720,450);await page.mouse.down();await page.mouse.move(420,450,{steps:10});await page.mouse.up();
 await page.waitForTimeout(1500);
 const aim1=(await state()).tank;
 expect(Math.abs(aim1.yaw-aim0.yaw)).toBeGreaterThan(0.1);
 // BlowUpCarsInPath needs a run-up to pass 5 m/s. Use a clear runway and a fresh target after checking the cannon.
 await page.evaluate(()=>{
  const g=(window as any).__game,w=g.missionForProfiling().runtime.world,tank=w.pedVehicle(1);
  w.setVehicleCoordinates(tank,1500,-2593,12.55);w.setVehicleHeading(tank,270);
 });
 await page.waitForFunction(()=>{
  const g=(window as any).__game,s=g.state(),p=s.nativeCar?.position;
  return !!p&&s.nativeCar.occupied&&!s.terrainHold&&Math.hypot(p.x-1500,p.z-2593)<1&&g.groundAt(1500,2593,20)!==null;
 },undefined,{timeout:60000});
 const greenwood=await page.evaluate(()=>(window as any).__game.missionForProfiling().vehicles.create(492,{x:1535,y:-2593,z:12.55},270));
 await page.waitForFunction(h=>(window as any).__game.missionForProfiling().vehicles.entity(h)?.wheelsOnGround===4,greenwood,{timeout:20000});
 const target=()=>page.evaluate(h=>{
  const g=(window as any).__game,car=g.missionForProfiling().vehicles.entity(h);
  return {wrecked:car.wrecked,health:car.health,tank:g.state().nativeCar?.position};
 },greenwood);
 expect(await target()).toMatchObject({wrecked:false,health:1000});
 await page.keyboard.down('KeyW');
 try{
  await expect.poll(async()=>(await target()).wrecked,{timeout:15000}).toBe(true);
 }finally{await page.keyboard.up('KeyW');}
 expect((await target()).tank.x).toBeGreaterThan(1525);
 expect(errors).toEqual([]);
});
