import {expect,test} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('scripted BMX riders apply ordinary and racing bursts only with rear traction',async({page})=>{
 const errors:string[]=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/models.html');
 const runs=await page.evaluate(async()=>{
  const [{openStaticWorld},{openStaticWorldVehicles},{loadFixedWorldBike},{WorldBike},{Simulation},{ScriptCarMissions},{VehicleAnimationLibrary},{THREE,RAPIER}]=await Promise.all([
   '/src/assets/staticWorldArchive.ts','/src/assets/staticWorldVehicles.ts','/src/assets/fixedWorldBike.ts','/src/simulation/WorldBike.ts',
   '/src/simulation/Simulation.ts','/src/simulation/ScriptCarMissions.ts','/src/assets/vehicleAnimations.ts','/tests/fixtures/native-render-dependencies.ts',
  ].map(path=>import(path)));
  await RAPIER.init();
  const base=new URL('/play/world/',location.href).href;
  const catalog=await openStaticWorldVehicles(await openStaticWorld(base));
  const assets=await loadFixedWorldBike(catalog,{modelId:481,primaryColor:-1,secondaryColor:-1});
  const clips=new VehicleAnimationLibrary(base);
  await clips.block(assets.vehicle.animation);
  WorldBike.riderClipSeconds=(block:string,clip:string)=>clips.peek(block,clip)?.duration;

  const coordinates=[-60,-20,20,60,100,140];
  const nodes=coordinates.map((y,node)=>({address:{area:0,node},position:[0,y,0],kind:'vehicle',
   baseLink:Math.max(0,node*2-1),linkCount:node===0||node===coordinates.length-1?1:2,width:5,floodFill:0,flags:0,
   deadEnd:node===0||node===coordinates.length-1,switchedOff:false,switchedOffOriginal:false,water:false,dontWander:false,spawnProbability:15,behaviour:0}));
  const navigation=coordinates.slice(1).map((y,i)=>({position:[0,(coordinates[i]+y)/2],attachedTo:nodes[i+1].address,direction:[0,1],
   width:5,sameLanes:1,oppositeLanes:1,trafficLightDirection:false,trafficLightState:0,bridgeLights:false,flags:0}));
  const linkCount=navigation.length*2;
  const areas=new Map([[0,{area:0,nodes,navigation,vehicleCount:nodes.length,pedestrianCount:0,linkCount,
   links:navigation.flatMap((_,i)=>[nodes[i+1].address,nodes[i].address]),
   navigationLinks:navigation.flatMap((_,node)=>[{area:0,node},{area:0,node}]),
   lengths:new Uint8Array(linkCount).fill(40),intersections:new Uint8Array(linkCount),bytesRead:0}]]);

  const results=[];
  for(const mode of [2,0,3]){
   const sim=new Simulation(),dt=1/50;
   sim.world.timestep=dt;
   sim.player.position={x:12,y:1,z:0};
   sim.collisionLoaded=()=>true;
   sim.world.createCollider(RAPIER.ColliderDesc.cuboid(60,.5,160).setTranslation(0,-.5,0));
   const bike=new WorldBike(sim,new THREE.Scene(),assets,{x:0,y:1,z:10},0);
   const missions=new ScriptCarMissions(()=>({areas,loadAround:async()=>{}}));
   let seated=true;
   WorldBike.hasDriverPed=(candidate:unknown)=>seated&&candidate===bike;
   const tick=()=>{bike.beforeStep(dt,bike.autopilotInput());sim.world.step();bike.afterStep();};
   try{
    for(let i=0;i<60;i++)tick();
    missions.startCoordinateTask(bike,{x:0,y:0,z:-120},{mode,cruise:22,style:2,driverSeated:()=>seated});
    missions.step(dt);
    const kind=missions.mission(bike),body=bike.body,position={...body.translation()},rotation={...body.rotation()};
    const request=bike.autopilotInput(),burst=request?.native?.bmxPedalBurst;
    const speed=()=>{const v=body.linvel();return Math.hypot(v.x,v.z);};
    body.setLinvel({x:0,y:0,z:0},true);
    // Isolate the base drive from the bonus using the same grounded bike.
    // Neither force has traction while airborne. Hold the fork straight for
    // these comparisons so turning into the front contact cannot change
    // the measured longitudinal impulse. Resume normal steering below.
    const straight={...request,steer:0};
    bike.beforeStep(dt,{...straight,native:{...request.native,bmxPedalBurst:undefined}});
    const baseSpeed=speed();
    body.setLinvel({x:0,y:0,z:0},true);
    bike.beforeStep(dt,straight);
    const coefficient=bike.pedalCoefficient,groundSpeed=speed();
    const overspeed=assets.handling.maxFlatVelocity*50*1.1;
    body.setLinvel({x:0,y:0,z:-overspeed},true);
    bike.beforeStep(dt,straight);
    const retainedOverspeed=speed();

    body.setTranslation({...position,y:position.y+1},true);
    body.setLinvel({x:0,y:0,z:0},true);
    bike.pedalCoefficient=0;
    bike.beforeStep(dt,straight);
    const airSpeed=speed();

    body.setTranslation(position,true);
    body.setRotation(rotation,true);
    body.setLinvel({x:0,y:0,z:0},true);
    bike.useCarCheats=true;
    bike.beforeStep(dt,straight);
    const improvedSpeed=speed();
    bike.useCarCheats=false;
    body.setLinvel({x:0,y:0,z:0},true);
    for(let i=0;i<25;i++){missions.step(dt);tick();}
    const sprint=bike.riderPose().partials?.some((pose:{clip:string;amount:number})=>pose.clip==='bmx_sprint'&&pose.amount>0);
    const advanced=body.translation().z<position.z-1,decayed=bike.pedalCoefficient<coefficient;
    seated=false;
    tick();
    results.push({mode,kind,burst,coefficient,baseSpeed,groundSpeed,overspeed,retainedOverspeed,airSpeed,improvedSpeed,sprint,advanced,decayed,abandoned:bike.pedalCoefficient});
   }finally{bike.dispose();sim.dispose();}
  }
  return results;
 });
 console.log('Script bursts',JSON.stringify(runs));
 expect(runs.map(run=>run.kind)).toEqual(['gotoCoordsStraight','gotoCoords','gotoCoordsRacing']);
 for(const run of runs){
  const burst=run.mode===3?15:10;
  expect(run.burst,JSON.stringify(run)).toBe(burst);
  expect(run.coefficient).toBe(Math.fround(burst-Math.fround(.02)));
  expect(run.airSpeed).toBe(0);
  expect(run.baseSpeed).toBeGreaterThan(0);
  expect(run.groundSpeed).toBeGreaterThan(run.baseSpeed+.1);
  // The next drivetrain step must leave the momentum the rear-wheel pedal force built above the flat-speed limit.
  expect(run.retainedOverspeed).toBeGreaterThan(run.overspeed-.05);
  expect(run.improvedSpeed-run.baseSpeed).toBeCloseTo((run.groundSpeed-run.baseSpeed)*1.25,5);
  expect(run.sprint).toBe(true);
  expect(run.advanced).toBe(true);
  expect(run.decayed).toBe(true);
  expect(run.abandoned).toBe(0);
 }
 expect(errors).toEqual([]);
});

test('a mission command can enable and disable the BMX handling flag',async({page})=>{
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click();
 await endStoryMission(page);
 const handle=await page.evaluate(()=>{
  const game=(window as any).__game,p=game.sim.player.position;
  return game.missionForProfiling().vehicles.create(481,{x:p.x+6,y:-p.z,z:p.y+.5},90);
 });
 await page.waitForFunction(handle=>!!(window as any).__game.missionForProfiling().vehicles.entity(handle),handle);
 const flags=await page.evaluate(handle=>{
  const mission=(window as any).__game.missionForProfiling(),bike=mission.vehicles.entity(handle),world=mission.runtime.world;
  const initial=bike.useCarCheats;
  world.improveVehicleByCheating(handle,true);
  const enabled=bike.useCarCheats;
  world.improveVehicleByCheating(handle,false);
  return [initial,enabled,bike.useCarCheats];
 },handle);
 expect(flags).toEqual([false,true,false]);
});
