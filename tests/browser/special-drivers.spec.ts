import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('special cars only use their fixed drivers after the shipped models decode',async({page})=>{
 test.setTimeout(120000);await page.goto('/models.html');const result=await page.evaluate(async()=>{
  const [{WorldPedestrians},{WantedSystem},{Simulation},{VehicleOccupants},{THREE,RAPIER}]=await Promise.all(['/src/simulation/WorldPedestrians.ts','/src/simulation/WantedSystem.ts','/src/simulation/Simulation.ts','/src/render/VehicleOccupants.ts','/tests/fixtures/native-render-dependencies.ts'].map(p=>import(/* @vite-ignore */ p)));
  await RAPIER.init();const sim=new Simulation(),scene=new THREE.Scene(),base=new URL('/play/world/',location.href).href;
  sim.respawn={x:2490,y:12.55,z:1680};sim.resetPlayer();
  const crowd=new WorldPedestrians(sim,scene,base,()=>undefined,new WantedSystem()) as any;
  const occupants=new VehicleOccupants(scene,base);
  try{
   for(let i=0;i<300&&!crowd.snapshot().ready;i++){crowd.update(i*1600);await new Promise(r=>setTimeout(r,20));}
   if(!crowd.snapshot().ready)throw new Error(JSON.stringify(crowd.snapshot()));
   crowd.prepareSpecificDrivers('stretch',1);
   const stretchPending=crowd.catalog.characterRequested('wmych')&&!crowd.catalog.loadedCharacter('wmych');
   occupants.pickDriver=()=>crowd.specificDriver('stretch',1)??'male01';
   const stretch={modelId:409},pendingStretch=occupants.driverModel(stretch);
   crowd.prepareSpecificDrivers('freeway',1);
   const freewayRequested=['bikera','bikerb'].every(name=>crowd.catalog.characterRequested(name));
   await Promise.all(['wmych','wmoice','wmysgrd','wmypizz','bikera','bikerb'].map(name=>crowd.catalog.character(name)));
   return {stretchPending,pendingStretch,freewayRequested,retained:occupants.driverModel(stretch),stretch:occupants.driverModel({modelId:409}),whoopee:crowd.specificDriver('mrwhoop',1),securicar:crowd.specificDriver('securica',3),pizza:crowd.specificDriver('pizzaboy',1),plain:crowd.specificDriver('greenwoo',1)};
  }finally{occupants.dispose();crowd.dispose();sim.dispose();}
 });
 expect(result.stretchPending).toBe(true);
 expect(result.pendingStretch).toBe('male01');
 expect(result.retained).toBe(result.pendingStretch);
 expect(result.freewayRequested).toBe(true);
 expect(result.stretch).toBe('wmych');
 expect(result.whoopee).toBe('wmoice');
 expect(result.securicar).toBe('wmysgrd');
 expect(result.pizza).toBe('wmypizz');
 expect(result.plain).toBeUndefined();
});

test('taxi and cabbie occupants share the cab model across district lookups',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await endStoryMission(page);
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return g.pedestrians()?.snapshot().ready&&g.fleet()?.modelName(420)&&g.sim.player.grounded;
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
  const g=(window as any).__game,fleet=g.fleet(),crowd=g.pedestrians(),occupants=g.occupants();
  const level=fleet.zoneLevel,taxi={modelId:420},cabbie={modelId:438};
  try{
   fleet.zoneLevel=()=>1;
   fleet.prepareTrafficDriver(420);
   const requested=['bmocd','wmycd1','sbmocd','swmocd','vbmocd','vwmycd'].filter(name=>crowd.catalog.characterRequested(name));
   if(!requested.length)throw new Error('Expected a cab driver streaming request');
   await Promise.all(requested.map(name=>crowd.catalog.character(name)));
   const first=occupants.driverModel(taxi);
   fleet.zoneLevel=()=>2;
   const second=occupants.driverModel(cabbie);
   fleet.zoneLevel=()=>3;
   return {first,second,whileLoaded:occupants.driverModel({modelId:420}),retained:occupants.driverModel(taxi)};
  }finally{fleet.zoneLevel=level;}
 });
 expect(['bmocd','wmycd1']).toContain(result.first);
 expect(result).toEqual({first:result.first,second:result.first,whileLoaded:result.first,retained:result.first});
});
