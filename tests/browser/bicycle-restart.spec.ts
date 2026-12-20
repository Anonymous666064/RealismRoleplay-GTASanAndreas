import {test,expect,type Page} from '@playwright/test';
import {endStoryMission} from './freeRoam';

async function placeBmx(page:Page,x:number,y:number,z:number,heading:number){
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.evaluate(({x,y,z})=>(window as any).__game.missionForProfiling().runtime.world.setPedCoordinates(1,x,y+2,z),{x,y,z});
 await page.waitForFunction(({x,y,z})=>{
  const g=(window as any).__game;
  return Math.abs(g.sim.player.position.x-x)<1&&g.groundAt(x,-y,z+3)>0&&g.sim.player.grounded;
 },{x,y,z});
 const bike=await page.evaluate(({x,y,heading})=>(window as any).__game.missionForProfiling().vehicles.create(481,{x,y,z:-100},heading),{x,y,heading});
 await page.waitForFunction(b=>(window as any).__game.missionForProfiling().vehicles.entity(b)?.body.isEnabled(),bike);
 return bike;
}
async function mountBmx(page:Page,x:number,y:number,z:number,heading:number){
 const bike=await placeBmx(page,x,y,z,heading);
 await page.evaluate(b=>(window as any).__game.missionForProfiling().runtime.world.warpPedIntoCar(1,b),bike);
 await page.waitForFunction(b=>(window as any).__game.missionForProfiling().runtime.world.pedVehicle(1)===b,bike);
 await page.waitForFunction(()=>{
  const bike=(window as any).__game.fleet().occupiedBike;
  return bike&&!bike.airborne&&Math.abs(bike.body.linvel().y)<.05;
 });
}

test('a rider can set off with steering held toward the skate park',async({page})=>{
 test.setTimeout(120000);
 await mountBmx(page,1891,-1345.64,14,270);
 // The first driven step can already lift the front wheel. Sample
 // before the key events, even when a draw falls between them.
 const from=await page.evaluate(()=>(window as any).__game.fleet().occupiedBike.body.translation());
 await page.keyboard.down('ArrowRight');
 await page.keyboard.down('KeyW');
 const result=await page.evaluate(async(from)=>{
  const g=(window as any).__game,b=g.fleet().occupiedBike,start=g.gameTimeMs();
  let peak=0;
  while(g.gameTimeMs()-start<2200&&b.occupied){
   const at=b.body.translation();
   peak=Math.max(peak,at.y-from.y);
   if(at.z-from.z>2.5)break;
   await new Promise(requestAnimationFrame);
  }
  const end=b.body.translation();
  return {occupied:b.occupied,dx:end.x-from.x,dz:end.z-from.z,peak,elapsed:g.gameTimeMs()-start};
 },from);
 await page.keyboard.up('KeyW');
 await page.keyboard.up('ArrowRight');
 console.log('Kerb restart',JSON.stringify(result));
 expect(result.occupied).toBe(true);
 expect(result.dz).toBeGreaterThan(2);
 expect(result.peak).toBeGreaterThan(.1);
 expect(result.peak).toBeLessThan(.3);
});

test('turning across a low edge works on either side and cannot lift the bike over a wall',async({page})=>{
 await page.goto('/models.html');
 const results=await page.evaluate(async()=>{
  const [{openStaticWorld},{openStaticWorldVehicles},{loadFixedWorldBike},{WorldBike},{Simulation},{THREE,RAPIER}]=await Promise.all([
   '/src/assets/staticWorldArchive.ts','/src/assets/staticWorldVehicles.ts','/src/assets/fixedWorldBike.ts',
   '/src/simulation/WorldBike.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts',
  ].map(name=>import(name)));
  await RAPIER.init();
  const catalog=await openStaticWorldVehicles(await openStaticWorld(new URL('/play/world/',location.href).href));
  const rows=[];
  for(const height of [.16,.5])for(const side of [-1,1]){
   const sim=new Simulation(),scene=new THREE.Scene(),dt=1/60;
   sim.player.position={x:-side*5,y:1,z:3};
   sim.world.createCollider(RAPIER.ColliderDesc.cuboid(20,.5,20).setTranslation(0,-.5,0));
   sim.world.createCollider(RAPIER.ColliderDesc.cuboid(5,height/2,10).setTranslation(side*5.26,height/2,0));
   const assets=await loadFixedWorldBike(catalog,{modelId:481,primaryColor:-1,secondaryColor:-1});
   const bike=new WorldBike(sim,scene,assets,{x:0,y:1,z:0},0);
   try{
    const tick=(steer=0)=>{
     bike.beforeStep(dt,{steer,throttle:steer?1:0,brake:false});sim.world.step();bike.afterStep();
    };
    for(let i=0;i<60;i++)tick();
    bike.finishEnter();
    const from=bike.body.translation();
    let peak=0;
    for(let i=0;i<90;i++){
     tick(side);
     peak=Math.max(peak,bike.body.translation().y-from.y);
    }
    rows.push({side,height,peak,across:side*(bike.body.translation().x-from.x),occupied:bike.occupied});
   }finally{bike.dispose();sim.dispose();}
  }
  return rows;
 });
 for(const row of results){
  expect(row.occupied).toBe(true);
  if(row.height<.35){
   expect(row.across,JSON.stringify(results)).toBeGreaterThan(1);
   expect(row.peak).toBeLessThan(.25);
  }else{
   expect(row.across,JSON.stringify(results)).toBeLessThan(.1);
   expect(row.peak).toBeLessThan(.1);
  }
 }
});

test('a coasting rider can turn away from a diagonal street edge',async({page})=>{
 test.setTimeout(120000);
 await mountBmx(page,1795.66,-1179.78,24,255);
 // Pose and velocity from a companion sliding along road08_lan2.
 // Keep the original street height even if the turn starts before the
 // next Playwright evaluation. The kerb lift can happen in one tick.
 const from=await page.evaluate(()=>{
  const b=(window as any).__game.fleet().occupiedBike;
  b.place({x:1795.6633,y:23.152,z:1179.778},{x:-.0047713,y:.7933167,z:.0041461,w:-.6087764});
  b.body.setLinvel({x:6.7384,y:-.0037,z:1.80105},true);
  return b.body.translation();
 });
 await page.keyboard.down('ArrowRight');
 const result=await page.evaluate(async(from)=>{
  const g=(window as any).__game,b=g.fleet().occupiedBike,start=g.gameTimeMs();
  while(g.gameTimeMs()-start<1100&&b.occupied)await new Promise(requestAnimationFrame);
  const end=b.body.translation();
  return {occupied:b.occupied,dx:end.x-from.x,dz:end.z-from.z,rise:end.y-from.y,elapsed:g.gameTimeMs()-start};
 },from);
 await page.keyboard.up('ArrowRight');
 console.log('Coasting turn',JSON.stringify(result));
 expect(result.occupied).toBe(true);
 expect(result.dz).toBeGreaterThan(2);
 expect(result.dz).toBeGreaterThan(result.dx);
 expect(result.rise).toBeGreaterThan(.15);
 expect(result.rise).toBeLessThan(.3);
});

test('a companion steers across the raised pavement without air steering',async({page})=>{
 test.setTimeout(120000);
 const id=await placeBmx(page,1796.43,-1180.15,24,255);
 const result=await page.evaluate(async id=>{
  const g=(window as any).__game,b=g.missionForProfiling().vehicles.entity(id);
  b.place({x:1796.43115,y:23.36576,z:1180.15173},{x:-.00679383,y:.79112369,z:-.00724512,w:-.61157566});
  b.body.setLinvel({x:7.4651,y:-.33318,z:1.95628},true);
  g.scriptCars().gotoCoords(b,{x:1786.54,y:22.95,z:1191.3},{cruise:20,style:2,straight:true});
  const start=g.gameTimeMs(),from=b.body.translation();
  while(g.gameTimeMs()-start<1500)await new Promise(requestAnimationFrame);
  const p=b.body.translation();
  return {dx:p.x-from.x,dz:p.z-from.z,elapsed:g.gameTimeMs()-start};
 },id);
 console.log('Companion turn',JSON.stringify(result));
 expect(result.dz).toBeGreaterThan(4);
 expect(result.dx).toBeLessThan(0);
});

test('a braking companion clears the outside kerb on the way home without spinning back',async({page})=>{
 test.setTimeout(120000);
 const id=await placeBmx(page,2044.65,-1608.15,13,197);
 const result=await page.evaluate(async id=>{
  const g=(window as any).__game,b=g.missionForProfiling().vehicles.entity(id);
  // The recorded approach to the junction, just before the turn onto the eastbound link.
  b.place({x:2044.64929,y:12.89156,z:1608.15332},{x:-.00093849,y:.98856032,z:.00011515,w:-.15082289});
  b.body.setLinvel({x:5.42629,y:.00078,z:16.51268},true);
  g.scriptCars().gotoCoords(b,{x:2493.82,y:12.8,z:1669.91},{cruise:25,style:2});
  const start=g.gameTimeMs(),from=b.body.translation();
  let braked=false,minEast=Infinity,peak=0;
  while(g.gameTimeMs()-start<3900){
   await new Promise(requestAnimationFrame);
   braked ||= b.brakePedal>0;
   minEast=Math.min(minEast,b.body.linvel().x);
   peak=Math.max(peak,Math.abs(b.body.angvel().y));
  }
  const p=b.body.translation();
  return {braked,minEast,peak,dx:p.x-from.x,dz:p.z-from.z};
 },id);
 console.log('Return junction',JSON.stringify(result));
 expect(result.braked).toBe(true);
 expect(result.minEast).toBeGreaterThan(0);
 expect(result.dx).toBeGreaterThan(30);
 expect(result.dz).toBeGreaterThan(5);
 expect(result.dz).toBeLessThan(12);
});
