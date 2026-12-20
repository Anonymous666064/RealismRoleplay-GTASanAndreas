import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('gang turf sends the dominant gang\'s resident car into traffic with gang drivers',async({page})=>{
 test.setTimeout(120000);await page.goto('/models.html');
 const result=await page.evaluate(async()=>{
  const [{WorldFleet},{Simulation},{loadWorldRoadMaterials},{gangCarShare},{GANG_CAR_GROUP_BASE},{THREE,RAPIER}]=await Promise.all(['/src/simulation/WorldFleet.ts','/src/simulation/Simulation.ts','/src/assets/worldRoadMaterials.ts','/src/assets/populationCycle.ts','/src/simulation/nativePedRoster.ts','/tests/fixtures/native-render-dependencies.ts'].map(p=>import(/* @vite-ignore */ p)));
  await RAPIER.init();const sim=new Simulation(),scene=new THREE.Scene(),base=new URL('/play/world/',location.href).href;
  sim.respawn={x:2495,y:12.55,z:1687};sim.resetPlayer();
  const fleet=new WorldFleet(sim,scene,await loadWorldRoadMaterials(base),undefined,base) as any;
  try{
   for(let i=0;i<300&&!fleet.catalog;i++){fleet.update(i*100);await new Promise(r=>setTimeout(r,20));}
   const catalog=fleet.catalog;if(!catalog)throw new Error('fleet catalog did not load');
   // Ganton at 17:00: casual poor Los Santos with Families at full strength (INITIAL SET_ZONE_GANG_STRENGTH).
   sim.timeMinutes=17*60;
   const strengths=Array(10).fill(0);strengths[1]=255;
   fleet.currentZone={infoLabel:'GAN1',textLabel:'GANTON',zoneInfoIndex:0,level:1,populationType:8,gangStrength:strengths};
   fleet.streamGangCars(1<<1);
   const row=fleet.popRow();const share=gangCarShare(row,strengths);
   const groveCars=catalog.carGroups[GANG_CAR_GROUP_BASE+1].models as number[];
   const picks=Array.from({length:400},()=>fleet.trafficPick());
   const gangPicks=picks.filter((p:any)=>p.gang===1);
   const models=new Set(gangPicks.map((p:any)=>p.modelId));
   const resident=fleet.gangCarModel(1);
   fleet.forceRandomCarModel=()=>459;const forcedPicks=Array.from({length:400},()=>fleet.trafficPick());
   const forcedCivilians=[...new Set(forcedPicks.filter((p:any)=>p.gang===undefined).map((p:any)=>p.modelId))];
   const forcedGangs=[...new Set(forcedPicks.filter((p:any)=>p.gang===1).map((p:any)=>p.modelId))];
   return {forcedCivilians,forcedGangs,share,gangCount:gangPicks.length,models:[...models],groveCars,resident,otherGang:picks.some((p:any)=>p.gang!==undefined&&p.gang!==1),snapshot:fleet.snapshot().gangCars};
  }finally{fleet.dispose();sim.dispose();}
 });
 expect(result.share).toBeGreaterThan(0);
 // The gang share is drawn per car: 400 draws land near share*400.
 expect(Math.abs(result.gangCount-result.share*400)).toBeLessThan(60);
 expect(result.otherGang).toBe(false);
 // One resident Families car (greenwood, savanna or voodoo) serves every gang pick.
 expect(result.models.length).toBe(1);
 expect(result.groveCars).toContain(result.models[0]);
 expect(result.resident).toBe(result.models[0]);
 expect(result.snapshot).toEqual([[1,result.models[0]]]);
 expect(result.forcedCivilians).toEqual([459]);expect(result.forcedGangs).toEqual([result.resident]);
});

 test('a gang-rated car keeps its civilian fallback through a roster change and exit',async({page})=>{
  test.setTimeout(120000);
  await page.goto('/');
  await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
  await endStoryMission(page);
  await page.waitForFunction(()=>{
   const g=(window as any).__game;
   return g.pedestrians()?.gangRoster&&[...g.traffic().populationVehicles()].some((car:any)=>car.seat?.('left'));
  });
  const start=await page.evaluate(()=>(window as any).__game.sim.player.position);
  await page.keyboard.down('KeyW');
  try{
   await expect.poll(()=>page.evaluate(p=>{
    const q=(window as any).__game.sim.player.position;
    return Math.hypot(q.x-p.x,q.z-p.z);
   },start)).toBeGreaterThan(1);
  }finally{await page.keyboard.up('KeyW');}
  const result=await page.evaluate(async()=>{
   const g=(window as any).__game,crowd=g.pedestrians(),traffic=g.traffic(),occupants=g.occupants();
   await crowd.catalog.character('fam1');
   const car=[...traffic.populationVehicles()].find((v:any)=>v.seat?.('left')&&!crowd.specificDriver(g.fleet().modelName(v.modelId),g.fleet().zoneLevel()));
   if(!car)throw new Error('No ordinary street car available');
   const roster=crowd.gangRoster,choose=roster.choose;
   try{
    car.gang=1;
    roster.choose=()=>undefined;
    occupants.assigned.delete(car);
    const fallback=traffic.driverOf(car).model;
    const census=[...crowd.seatedPopulation(true)].find(p=>p.modelRef===fallback)?.pedType;
    const hitType=g.weapons().seatedPeds(false,car.car.body.handle).find((p:any)=>p.kind==='traffic')?.pedType;
    roster.choose=()=> 'fam1';
    const newCar=occupants.driverModel({modelId:car.modelId,gang:1});
    const retained=traffic.driverOf(car).model;
    const driver=traffic.scriptDriverInSeat(car);
    driver.health=83;driver.armour=17;
    traffic.onParked(car);
    const fadeAt=performance.now()+8000;
    while(performance.now()<fadeAt){
     const foot=crowd.people.find((p:any)=>p.armour===17&&p.health===83);
     if(foot)return {fallback,census,hitType,newCar,retained,foot:{model:foot.modelRef,type:foot.pedType,gang:foot.gang??null},rating:car.gang};
     await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
    }
    throw new Error('The traffic driver did not appear on foot');
   }finally{roster.choose=choose;}
  });
  expect(result).toEqual({fallback:'male01',census:'CIVMALE',hitType:'CIVMALE',newCar:'fam1',retained:'male01',
   foot:{model:'male01',type:'CIVMALE',gang:null},rating:1});
 });
