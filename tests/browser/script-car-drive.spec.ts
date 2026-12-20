import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';

for(const kind of ['car','motorcycle'])test(`a mission ${kind} keeps driving beyond the collision range and rejoins physics`,async({page})=>{
 await page.goto('/models.html');
 const result=await page.evaluate(async kind=>{
  const [{openStaticWorld},{openStaticWorldVehicles},{loadFixedWorldCar},{loadWorldRoadMaterials},{WorldCar},{Simulation},{ScriptCarMissions},{THREE,RAPIER},
   {loadFixedWorldBike},{WorldBike},{bikeRestBottom}]=await Promise.all([
   '/src/assets/staticWorldArchive.ts','/src/assets/staticWorldVehicles.ts','/src/assets/fixedWorldCar.ts','/src/assets/worldRoadMaterials.ts',
   '/src/simulation/WorldCar.ts','/src/simulation/Simulation.ts','/src/simulation/ScriptCarMissions.ts','/tests/fixtures/native-render-dependencies.ts',
   '/src/assets/fixedWorldBike.ts','/src/simulation/WorldBike.ts','/src/vehicle/nativeBikeWheels.ts'
  ].map(path=>import(path)));
  await RAPIER.init();
  const base=new URL('/play/world/',location.href).href;
  const catalog=await openStaticWorldVehicles(await openStaticWorld(base)),road=await loadWorldRoadMaterials(base);
  const sim=new Simulation(),scene=new THREE.Scene(),dt=1/60;
  let focus={x:600,y:5,z:0},collisionLoaded=false;
  sim.streamingFocus=()=>focus;
  sim.collisionLoaded=()=>collisionLoaded;
  sim.world.timestep=dt;
  const position={x:0,y:4.8,z:0},colors={primaryColor:-1,secondaryColor:-1};
  const car=kind==='car'?new WorldCar(sim,scene,await loadFixedWorldCar(catalog,{modelId:507,...colors}),position,road,0)
   :new WorldBike(sim,scene,await loadFixedWorldBike(catalog,{modelId:468,...colors}),position,0);
  car.missionCar=true;
  if(car instanceof WorldCar)car.engineRunning=true;
  const {model,wheelFrames,collision,vehicle}=car.assets;
  const rideHeight=car instanceof WorldCar?car.car.roadPose.frontHeight
   :-bikeRestBottom(model,wheelFrames,collision.bounds.min[2],vehicle.frontWheelSize,vehicle.rearWheelSize);
  car.car.body.setTranslation({x:0,y:4+rideHeight,z:0},true);
  car.car.body.setRotation({x:0,y:0,z:0,w:1},true);
  const coordinates=[0,20,60,120,195,270];
  const nodes=coordinates.map((y,node)=>({address:{area:0,node},position:[0,y,4+y/16],kind:'vehicle',
   baseLink:Math.max(0,node*2-1),linkCount:node===0||node===coordinates.length-1?1:2,width:5,floodFill:0,flags:0,deadEnd:node===0||node===coordinates.length-1,
   switchedOff:false,switchedOffOriginal:false,water:false,dontWander:false,spawnProbability:15,behaviour:0}));
  const navigation=coordinates.slice(1).map((y,i)=>({position:[0,(coordinates[i]+y)/2],attachedTo:nodes[i+1].address,direction:[0,1],
   width:5,sameLanes:1,oppositeLanes:1,trafficLightDirection:false,trafficLightState:0,bridgeLights:false,flags:0}));
  const linkCount=navigation.length*2;
  const areas=new Map([[0,{area:0,nodes,navigation,vehicleCount:nodes.length,pedestrianCount:0,linkCount,
   links:navigation.flatMap((_,i)=>[nodes[i+1].address,nodes[i].address]),navigationLinks:navigation.flatMap((_,node)=>[{area:0,node},{area:0,node}]),
   lengths:new Uint8Array(navigation.flatMap((_,i)=>Array(2).fill(coordinates[i+1]-coordinates[i]))),intersections:new Uint8Array(linkCount),bytesRead:0}]]);
  const missions=new ScriptCarMissions(()=>({areas,loadAround:async()=>{}}));
  missions.player=()=>({position:{x:0,y:20,z:-250},velocity:{x:0,y:0,z:0}});
  missions.carMission(car,{mission:4,cruise:20,style:2});
  const sources=new Map();
  const step=()=>{
   missions.step(dt);
   if(car instanceof WorldBike)car.beforeStep(dt,car.autopilotInput());else car.beforeStep(dt,{x:0,y:0},false,sources);
   sim.world.step();car.afterStep();
  };
  const state=()=>({at:car.car.body.translation(),speed:-car.car.body.linvel().z,enabled:car.car.body.isEnabled(),route:missions.routeNodes(car)?.current.address.node});
  try{
   for(let i=0;i<360;i++)step();
   const ghost=state();
   car.frozen=true;
   for(let i=0;i<20;i++)step();
   const frozen=state();
   car.frozen=false;
   focus={...ghost.at};collisionLoaded=true;
   const floor=sim.world.createCollider(RAPIER.ColliderDesc.cuboid(50,.5,100).setTranslation(0,ghost.at.y-rideHeight-.5,ghost.at.z));
   const ground=(material:number)=>({source:{kind:'box',index:0,surface:{material,light:0,flags:0,brightness:0xA7}}});
   sources.set(floor.handle,ground(1));
   for(let i=0;i<60;i++)step();
   const near=state();
   const materials=()=>car instanceof WorldCar?car.wheelGround.flatMap((wheel:{material:number}|null)=>wheel?[wheel.material]:[]):[];
   const initialMaterials=materials();
   sources.set(floor.handle,ground(2));step();
   return {ghost,frozen,near,recovery:missions.unstuck,rideHeight,initialMaterials,updatedMaterials:materials()};
  }finally{car.dispose();sim.dispose();}
 },kind);
 expect(result.ghost.enabled).toBe(false);
 expect(result.ghost.at.z).toBeLessThan(-25);
 expect(Math.abs(result.ghost.at.y-(4-result.ghost.at.z/16+result.rideHeight))).toBeLessThan(.4);
 expect(result.ghost.speed,JSON.stringify(result)).toBeGreaterThan(5);
 expect(result.ghost.route,JSON.stringify(result)).toBeGreaterThan(1);
 expect(result.frozen.at).toEqual(result.ghost.at);
 expect(result.near.enabled).toBe(true);
 expect(result.near.at.z,JSON.stringify(result)).toBeLessThan(result.ghost.at.z-1);
 expect(result.recovery).toBe(0);
 if(kind==='car'){
  expect([...new Set(result.initialMaterials)]).toEqual([1]);
  expect([...new Set(result.updatedMaterials)]).toEqual([2]);
 }
});

test('a scripted motorbike applies the brake pressure sent by its autopilot',async({page})=>{
 await page.goto('/models.html');
 const brake=await page.evaluate(async()=>{
  const [{openStaticWorld},{openStaticWorldVehicles},{loadFixedWorldBike},{WorldBike},{Simulation},{THREE,RAPIER}]=await Promise.all([
   '/src/assets/staticWorldArchive.ts','/src/assets/staticWorldVehicles.ts','/src/assets/fixedWorldBike.ts',
   '/src/simulation/WorldBike.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts'
  ].map(path=>import(path)));
  await RAPIER.init();
  const base=new URL('/play/world/',location.href).href;
  const catalog=await openStaticWorldVehicles(await openStaticWorld(base));
  const sim=new Simulation(),position={x:0,y:5,z:0};
  sim.streamingFocus=()=>position;
  sim.collisionLoaded=()=>true;
  const bike=new WorldBike(sim,new THREE.Scene(),await loadFixedWorldBike(catalog,{modelId:468,primaryColor:-1,secondaryColor:-1}),position,0);
  try{
   sim.world.createCollider(RAPIER.ColliderDesc.cuboid(20,.5,20).setTranslation(0,4,0));
   sim.world.step();
   bike.car.body.setLinvel({x:0,y:0,z:-8},true);
   bike.autopilot={throttle:0,brake:0,steering:0,handbrake:false,native:{steerAngle:0,gas:0,brake:.2,handbrake:false}};
   bike.beforeStep(1/60,bike.autopilotInput());
   return {pedal:bike.brakePedal,handbrake:bike.brake};
  }finally{bike.dispose();sim.dispose();}
 });
 expect(brake).toEqual({pedal:.2,handbrake:false});
});

test('scripted rammers back off from their target, not a different vehicle in contact',async({page})=>{
 await page.goto('/models.html');
 const results=await page.evaluate(async()=>{
  const [{openStaticWorld},{openStaticWorldVehicles},{loadFixedWorldCar},{loadFixedWorldBike},{loadWorldRoadMaterials},{WorldCar},{WorldBike},{Simulation},{ScriptCarMissions},{THREE,RAPIER}]=await Promise.all([
   '/src/assets/staticWorldArchive.ts','/src/assets/staticWorldVehicles.ts','/src/assets/fixedWorldCar.ts','/src/assets/fixedWorldBike.ts','/src/assets/worldRoadMaterials.ts',
   '/src/simulation/WorldCar.ts','/src/simulation/WorldBike.ts','/src/simulation/Simulation.ts','/src/simulation/ScriptCarMissions.ts','/tests/fixtures/native-render-dependencies.ts'
  ].map(p=>import(p)));
  await RAPIER.init();
  const base=new URL('/play/world/',location.href).href,catalog=await openStaticWorldVehicles(await openStaticWorld(base)),road=await loadWorldRoadMaterials(base);
  const sim=new Simulation(),scene=new THREE.Scene(),at=(x:number,z:number)=>({x,y:5,z});
  const selection={modelId:492,primaryColor:-1,secondaryColor:-1},stop={x:0,y:0,z:0};
  const car=new WorldCar(sim,scene,await loadFixedWorldCar(catalog,selection),at(0,0),road,0);
  const target=new WorldCar(sim,scene,await loadFixedWorldCar(catalog,selection),at(0,-10),road,0);
  const bike=new WorldBike(sim,scene,await loadFixedWorldBike(catalog,{...selection,modelId:461}),at(15,0),0);
  const place=(vehicle:typeof car,x:number,z:number)=>{
   const body=vehicle.car.body;
   body.setTranslation(at(x,z),true);body.setRotation({x:0,y:0,z:0,w:1},true);body.setLinvel(stop,true);body.setAngvel(stop,true);
  };
  try{
   return [[car,bike],[bike,car]].map(([rammer,other])=>{
    const missions=new ScriptCarMissions(()=>undefined);
    missions.carMission(rammer,{mission:16,target,cruise:20,style:2});
    const tick=(dt=1/60)=>{missions.step(dt);return rammer.autopilot.native;};
    const stepPhysics=()=>{sim.world.step();rammer.afterStep();rammer.car.body.setLinvel(stop,true);};
    place(rammer,0,0);place(other,0,-1.7);place(target,.6,-10);stepPhysics();
    const unrelatedContact=rammer.hasBodyContact(other),before=tick();
    place(rammer,0,0);place(other,15,0);place(target,.6,-1.7);stepPhysics();
    const targetContact=rammer.hasBodyContact(target),reverse=tick();
    place(rammer,0,0);place(target,.6,-10);stepPhysics();
    const separated=!rammer.hasBodyContact(target),holding=tick(.79);tick(.02);
    return {unrelatedContact,before,targetContact,reverse,separated,holding,resumed:tick(),mission:missions.mission(rammer)};
   });
  }finally{bike.dispose();car.dispose();target.dispose();sim.dispose();}
 });
 for(const result of results){
  expect(result.unrelatedContact).toBe(true);
  expect(result.before.gas).toBeGreaterThan(0);
  expect(result.targetContact).toBe(true);
  expect(result.reverse.gas).toBe(-.5);
  expect(result.separated).toBe(true);
  expect(result.holding.gas).toBe(-.5);
  expect(result.resumed.gas).toBeGreaterThan(0);
  expect(result.mission).toBe('ramCarClose');
 }
});

test('a scripted avoid-cars driver steers around CJ and a collidable lamp without changing its gas or brake',async({page})=>{
 test.setTimeout(180000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await page.waitForFunction(()=>(window as any).__game?.missionForProfiling()?.snapshot()?.started&&
  (window as any).__game.state()?.player?.grounded,undefined,{timeout:60000});
 await endStoryMission(page);
 const made=await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world;
  const cj=g.state().player.position,at={x:cj.x,y:-cj.z-5,z:cj.y+2.5};
  w.freezePedPosition(1,true);
  return {at,car:m.vehicles.create(400,at,0),driver:m.peds.create(4,'MALE01',{...at,x:at.x-1.6})};
 });
 await page.waitForFunction(({car,driver})=>{
  const m=(window as any).__game.missionForProfiling();return !!(m.vehicles.entity(car)&&m.peds.entity(driver));
 },made,{timeout:45000});
 await page.evaluate(({car,driver})=>{
  const w=(window as any).__game.missionForProfiling().runtime.world;
  w.freezeVehiclePosition(car,true);
  w.warpPedIntoCar(driver,car);
 },made);
 await page.waitForFunction(({driver})=>!!(window as any).__game.missionForProfiling().peds.entity(driver)?.rider,made,{timeout:30000});
 await page.evaluate(({car,driver,at})=>{
  const m=(window as any).__game.missionForProfiling(),w=m.runtime.world;
  const body=m.vehicles.entity(car).car.body;
  body.setTranslation({x:at.x,y:at.z,z:-at.y},true);
  body.setRotation({x:0,y:0,z:0,w:1},true);
  w.freezeVehiclePosition(car,true);
  w.givePedScriptedTask(driver,{kind:'carDriveToCoord',vehicle:car,...at,y:at.y+15,speed:10,driveStyle:2,model:-1,drivingStyle:0},0x05d1);
 },made);
 const direct=await (await page.waitForFunction(car=>{
  const p=(window as any).__game.missionForProfiling().vehicles.entity(car)?.autopilot?.native;
  return p?.gas>.95&&Math.abs(p.steerAngle)<.12?p:null;
 },made.car)).jsonValue();
 expect(direct.brake).toBe(0);
 await page.evaluate(car=>(window as any).__game.missionForProfiling().runtime.world.setVehicleDrivingStyle(car,2),made.car);
 const around=await (await page.waitForFunction(({car,steer})=>{
  const p=(window as any).__game.missionForProfiling().vehicles.entity(car)?.autopilot?.native;
  return p&&Math.abs(p.steerAngle-steer)>.2?p:null;
 },{car:made.car,steer:direct.steerAngle})).jsonValue();
 expect(around.gas).toBeCloseTo(direct.gas,2);
 expect(around.brake).toBe(direct.brake);
 const straight=()=>page.waitForFunction(({car,steer})=>{
  const p=(window as any).__game.missionForProfiling().vehicles.entity(car)?.autopilot?.native;
  return p?.gas>.95&&Math.abs(p.steerAngle-steer)<.12;
 },{car:made.car,steer:direct.steerAngle});
 await page.evaluate(({at})=>(window as any).__game.missionForProfiling().runtime.world.setPedCoordinates(1,at.x+8,at.y+5,-100),made);
 await straight();
 const lamp=await page.evaluate(({at,car})=>{
  const m=(window as any).__game.missionForProfiling();
  // Keep the lamp test clear of streamed street furniture without unloading the neighborhood.
  m.vehicles.entity(car).car.body.setTranslation({x:at.x,y:at.z+20,z:-at.y},true);
  m.runtime.world.freezeVehiclePosition(car,true);
  m.runtime.world.setVehicleDrivingStyle(car,6);
  const objects=m.runtime.game.objects;
  const handle=objects.create(1315,{x:at.x-2.957,y:at.y+5-.147,z:at.z+20},{external:false,missionCleanup:false}).handle;
  objects.setUsesCollision(handle,false);
  return handle;
 },made);
 await page.waitForFunction(handle=>!!(window as any).__game.scriptObjectViews()?.bodyOf(handle),lamp,{timeout:45000});
 await straight();
 await page.evaluate(handle=>(window as any).__game.missionForProfiling().runtime.game.objects.setUsesCollision(handle,true),lamp);
 const lampTurn=await (await page.waitForFunction(({car,steer})=>{
  const p=(window as any).__game.missionForProfiling().vehicles.entity(car)?.autopilot?.native;
  return p?.gas>.95&&Math.abs(p.steerAngle-steer)>.15?p:null;
 },{car:made.car,steer:direct.steerAngle})).jsonValue();
 const width=await page.evaluate(car=>(window as any).__game.missionForProfiling().vehicles.entity(car).nativeBody.boundsMax.x,made.car);
 expect(Math.abs(lampTurn.steerAngle-direct.steerAngle)).toBeCloseTo((2.4*width+.3)/10,2);
 expect(lampTurn.gas).toBeCloseTo(direct.gas,2);
 expect(lampTurn.brake).toBe(direct.brake);
 await page.evaluate(handle=>(window as any).__game.missionForProfiling().runtime.game.objects.setUsesCollision(handle,false),lamp);
 await straight();
});

test('a moving style-6 driver weaves around a parked vehicle until its collision is disabled',async({page})=>{
 test.setTimeout(180000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await page.waitForFunction(()=>(window as any).__game?.missionForProfiling()?.snapshot()?.started&&
  (window as any).__game.state()?.player?.grounded,undefined,{timeout:60000});
 await endStoryMission(page);
 const made=await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),cj=g.state().player.position;
  const at={x:cj.x,y:-cj.z,z:cj.y+22};
  return {at,car:m.vehicles.create(400,at,0),parked:m.vehicles.create(400,{...at,x:at.x+1.3,y:at.y+11},0),
   driver:m.peds.create(4,'MALE01',{x:cj.x-2,y:-cj.z,z:cj.y})};
 });
 await page.waitForFunction(({car,parked,driver})=>{
  const m=(window as any).__game.missionForProfiling();return !!(m.vehicles.entity(car)&&m.vehicles.entity(parked)&&m.peds.entity(driver));
 },made,{timeout:45000});
 await page.evaluate(({car,parked,driver,at})=>{
  const m=(window as any).__game.missionForProfiling(),w=m.runtime.world;
  for(const [handle,dx,dy] of [[car,0,0],[parked,1.3,11]]){
   const body=m.vehicles.entity(handle).car.body;
   body.setTranslation({x:at.x+dx,y:at.z,z:-at.y-dy},true);
   body.setRotation({x:0,y:0,z:0,w:1},true);
   w.freezeVehiclePosition(handle,true);
  }
  w.warpPedIntoCar(driver,car);
 },made);
 await page.waitForFunction(({driver})=>!!(window as any).__game.missionForProfiling().peds.entity(driver)?.rider,made,{timeout:30000});
 await page.evaluate(({car,driver,at})=>{
  const w=(window as any).__game.missionForProfiling().runtime.world;
  w.givePedScriptedTask(driver,{kind:'carDriveToCoord',vehicle:car,...at,y:at.y+19,speed:30,driveStyle:2,model:-1,drivingStyle:6},0x05d1);
 },made);
 await page.waitForFunction(car=>Math.abs((window as any).__game.missionForProfiling().vehicles.entity(car)?.autopilot?.native?.steerAngle)<.03,made.car);
 await page.evaluate(car=>{
  const m=(window as any).__game.missionForProfiling(),body=m.vehicles.entity(car).car.body;
  m.runtime.world.freezeVehiclePosition(car,false);
  body.lockRotations(true,true);
  body.setLinvel({x:0,y:0,z:-10},true);
 },made.car);
 const around=await (await page.waitForFunction(car=>{
  const p=(window as any).__game.missionForProfiling().vehicles.entity(car)?.autopilot?.native;
  return p?.steerAngle>.15?p:null;
 },made.car, {timeout:3000})).jsonValue();
 expect(around.steerAngle/(Math.PI/30)).toBeCloseTo(Math.round(around.steerAngle/(Math.PI/30)),2);
 await page.evaluate(parked=>(window as any).__game.missionForProfiling().runtime.world.setVehicleCollision(parked,false),made.parked);
 await page.waitForFunction(car=>{
  const p=(window as any).__game.missionForProfiling().vehicles.entity(car)?.autopilot?.native;
  return p?.gas>0&&Math.abs(p.steerAngle)<.03;
 },made.car,{timeout:3000});
});

test('a scripted road driver brakes for the authored barrier but not the lookalike',async({page})=>{
 test.setTimeout(120000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await page.waitForFunction(()=>(window as any).__game?.missionForProfiling()?.snapshot()?.started&&
  (window as any).__game.state()?.player?.grounded,undefined,{timeout:60000});
 await endStoryMission(page);
 const made=await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),{world,game}=m.runtime,p=g.state().player.position;
  g.traffic().noSpawn=()=>true;
  g.pedestrians().limits=()=>({civilians:0,total:0});g.pedestrians().removeAllRandomPeds();
  world.freezePedPosition(1,true);
  const at={x:p.x+8,y:-p.z+7,z:p.y};
  const car=m.vehicles.create(400,at,90),driver=m.peds.create(4,'MALE01',{...at,y:at.y+2});
  const spawn=(id:number,offset:number)=>{
   const {handle}=game.objects.create(id,{...at,x:at.x-offset},{external:false,missionCleanup:false});
   game.objects.setUsesCollision(handle,false);return handle;
  };
  return {at,car,driver,barrier:spawn(1459,25),lookalike:spawn(1228,6)};
 });
 await page.waitForFunction(({car,driver,barrier,lookalike})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),views=g.scriptObjectViews();
  return m.vehicles.entity(car)&&m.peds.entity(driver)&&views?.bodyOf(barrier)&&views?.bodyOf(lookalike);
 },made,{timeout:45000});
 await page.evaluate(({car,driver})=>{
  const w=(window as any).__game.missionForProfiling().runtime.world;
  w.freezeVehiclePosition(car,true);w.warpPedIntoCar(driver,car);
 },made);
 await page.waitForFunction(({driver})=>!!(window as any).__game.missionForProfiling().peds.entity(driver)?.rider,made,{timeout:30000});
 await page.waitForFunction(()=>(window as any).__game.scriptCars().pathAreas()?.size>0);
 const spot=await page.evaluate(async({car,at,barrier,lookalike})=>{
  const routeModule='/src/simulation/trafficRoute.ts',controlModule='/src/vehicle/nativeCarCtrl.ts';
  const [{trafficLinks,travelLink},{lanePoint}]:[typeof import('../../src/simulation/trafficRoute'),typeof import('../../src/vehicle/nativeCarCtrl')]=
   await Promise.all([import(routeModule),import(controlModule)]);
  const g=(window as any).__game,m=g.missionForProfiling(),e=m.vehicles.entity(car),body=e.car.body,pilot=g.scriptCars();
  const areas:ReadonlyMap<number,import('../../src/assets/pathNodes').PathArea>=pilot.pathAreas();
  const dist=(n:import('../../src/assets/pathNodes').PathNode)=>Math.hypot(n.position[0]-at.x,n.position[1]-at.y,n.position[2]-at.z);
  const nodes=[...areas.values()].flatMap(a=>a.nodes.slice(0,a.vehicleCount)).filter(n=>dist(n)<65).sort((a,b)=>dist(a)-dist(b));
  for(const node of nodes)for(const link of trafficLinks(areas,node,true)){
   const next=trafficLinks(areas,link.to,true).find(l=>l.to!==node&&l.dx*link.dx+l.dz*link.dz>.5&&!l.navigation.bridgeLights&&!l.navigation.trafficLightState);
   if(!next||link.navigation.bridgeLights||link.navigation.trafficLightState||next.to.behaviour===10)continue;
   const atLink=travelLink(link),nextLink=travelLink(next),lane=lanePoint(atLink,0);
   if(Math.hypot(atLink.position.x-nextLink.position.x,atLink.position.y-nextLink.position.y)<1)continue;
   const {x:fx,y:fy}=atLink.forward,yaw=Math.atan2(-fx,fy),pos={x:lane.x-fx*8,y:lane.y-fy*8,z:link.from.position[2]+.7};
   body.setTranslation({x:pos.x,y:pos.z,z:-pos.y},true);
   body.setRotation({x:0,y:Math.sin(yaw/2),z:0,w:Math.cos(yaw/2)},true);
   const {objects}=m.runtime.game;
   objects.setPosition(lookalike,{x:pos.x+fx*6,y:pos.y+fy*6,z:pos.z});
   objects.setPosition(barrier,{x:pos.x+fx*25,y:pos.y+fy*25,z:pos.z});
   pilot.wander(e,{style:6,cruise:20});
   Object.assign(pilot.missions.get(e),{link,cruiseNext:next,speedCode:1});
   return {x:pos.x+fx*6,y:pos.y+fy*6,z:pos.z};
  }
  throw new Error(`No nearby pair of packed road links for the braking fixture (${nodes.length} nodes near ${at.x}, ${at.y}, ${at.z})`);
 },made);
 const observe=async(speed:number)=>{
  let result;
  await expect.poll(async()=>JSON.stringify(result=await page.evaluate(car=>{
   const g=(window as any).__game,e=g.missionForProfiling().vehicles.entity(car),m=g.scriptCars().missions.get(e);
   return {road:m?.roadControl??null,pedals:e.autopilot?.native??null,mission:m?.kind,
    link:m?.link?.to.address,next:m?.cruiseNext?.to.address,blocker:e.obstructingEntity?.modelId};
  },made.car)),{timeout:6000}).toContain(`"trafficSpeed":${speed}}`);
  return result;
 };
 expect(await observe(20)).toMatchObject({road:{light:false,bridge:false},pedals:{brake:0}});
 const enabled=await page.evaluate(({barrier,spot})=>{
  const g=(window as any).__game;
  g.missionForProfiling().runtime.game.objects.setPosition(barrier,spot);
  const body=g.scriptObjectViews().bodyOf(barrier);
  return Array.from({length:body.numColliders()},(_,i)=>body.collider(i).isEnabled());
 },{barrier:made.barrier,spot});
 expect(enabled.length).toBeGreaterThan(0);
 expect(enabled.every(on=>!on)).toBe(true);
 expect(await observe(10)).toMatchObject({road:{light:false,bridge:false}});
 await page.evaluate(({car})=>(window as any).__game.missionForProfiling().runtime.world.setVehicleDrivingStyle(car,5),made);
 await observe(20);
 await page.evaluate(({car})=>(window as any).__game.missionForProfiling().runtime.world.setVehicleDrivingStyle(car,4),made);
 expect(await observe(0)).toMatchObject({road:{light:false,bridge:false},pedals:{gas:0,brake:1}});
 await page.evaluate(({car,barrier})=>{
  const {world,game}=(window as any).__game.missionForProfiling().runtime;
  world.setVehicleDrivingStyle(car,6);game.objects.remove(barrier);
 },made);
 expect(await observe(20)).toMatchObject({pedals:{brake:0}});
 expect(errors).toEqual([]);
});

test('a seated NPC scans for vehicles while CJ retains the list from before entry',async({page})=>{
  test.setTimeout(180000);
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/');
  await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
  await page.waitForFunction(()=>(window as any).__game?.missionForProfiling()?.snapshot()?.started&&
   (window as any).__game.state()?.player?.grounded,undefined,{timeout:60000});
  await endStoryMission(page);
  const made=await page.evaluate(()=>{
   const g=(window as any).__game,m=g.missionForProfiling(),q=g.state().player.position;
   const at={x:q.x,y:-q.z,z:q.y+4},goal={...at,x:at.x+.5,z:at.z+4};
   return {at,goal,car:m.vehicles.create(400,at,0),cached:m.vehicles.create(400,{...at,x:at.x-8},0)};
  });
  const waitVehicle=async(h:number)=>page.waitForFunction(h=>!!(window as any).__game.missionForProfiling().vehicles.entity(h),h,{timeout:45000});
  const waitScan=async()=>{
   const from=await page.evaluate(()=>(window as any).__game.gameTimeMs());
   await page.waitForFunction(from=>(window as any).__game.gameTimeMs()>=from+750,from,{timeout:20000});
  };
  await waitVehicle(made.car);await waitVehicle(made.cached);
  await page.evaluate(({car,cached,at})=>{
   const g=(window as any).__game,w=g.missionForProfiling().runtime.world;
   w.freezeVehiclePosition(car,true);w.freezeVehiclePosition(cached,true);
   w.setCarCoordinatesNoOffset(car,at.x,at.y,at.z);
  },made);
  await waitScan();
  await page.evaluate(car=>(window as any).__game.missionForProfiling().runtime.world.warpPedIntoCar(1,car),made.car);
  await page.waitForFunction(car=>(window as any).__game.missionForProfiling().runtime.world.pedIsSittingInCar(1,car),made.car);
  const late=await page.evaluate(goal=>(window as any).__game.missionForProfiling().vehicles.create(400,goal,0),made.goal);
  await waitVehicle(late);
  await page.evaluate(({late,goal})=>{
   const w=(window as any).__game.missionForProfiling().runtime.world;
   w.freezeVehiclePosition(late,true);w.setCarCoordinatesNoOffset(late,goal.x,goal.y,goal.z);
  },{late,goal:made.goal});
  const opcode=0x05d1;
  const order=(driver:number)=>page.evaluate(({driver,car,goal,opcode})=>{
   const w=(window as any).__game.missionForProfiling().runtime.world;
   w.setVehicleMission(car,11);w.setVehicleCruiseSpeed(car,21);w.setVehicleDrivingStyle(car,4);
   w.givePedScriptedTask(driver,{kind:'carDriveToCoord',vehicle:car,...goal,speed:10,driveStyle:2,model:-1,drivingStyle:2},opcode);
  },{driver,car:made.car,goal:made.goal,opcode});
  const inspect=(driver:number)=>page.evaluate(({driver,car,opcode,goal})=>{
   const g=(window as any).__game,m=g.missionForProfiling(),e=m.vehicles.entity(car),pilot=g.scriptCars();
   const at=m.vehicles.positionOf(car),gap=Math.hypot(at.x-goal.x,at.y-goal.y,at.z-goal.z);
   return {status:m.runtime.world.scriptTaskStatus(driver,opcode),kind:pilot.mission(e),...pilot.autopilotSettings(e),scripted:!!e.scriptDriven,gap};
  },{driver,car:made.car,opcode,goal:made.goal});
  const restored={status:7,cruiseSpeed:21,drivingStyle:4,scripted:false};
  await order(1);await waitScan();
  expect(await inspect(1)).toMatchObject({status:1,scripted:true});
  await page.evaluate(({cached,late,goal})=>{
   const w=(window as any).__game.missionForProfiling().runtime.world;
   w.deleteVehicle(late);w.setCarCoordinatesNoOffset(cached,goal.x,goal.y,goal.z);
  },{cached:made.cached,late,goal:made.goal});
  await expect.poll(()=>inspect(1),{timeout:10000}).toMatchObject({...restored,kind:'none'});
  expect((await inspect(1)).gap).toBeGreaterThan(3);
  const driver=await page.evaluate(({car,at})=>{
   const m=(window as any).__game.missionForProfiling();
   m.runtime.world.warpPedFromCarToCoord(1,at.x-5,at.y,at.z-4);
   return m.peds.createInCar(4,'MALE01',car,'driver');
  },made);
  await page.waitForFunction(h=>!!(window as any).__game.missionForProfiling().peds.entity(h)?.rider,driver,{timeout:30000});
  await waitScan();await order(driver);
  await expect.poll(()=>inspect(driver),{timeout:10000}).toMatchObject({...restored,kind:'stopForever'});
  expect((await inspect(driver)).gap).toBeGreaterThan(3);
  expect(errors).toEqual([]);
});

/** TASK_CAR_DRIVE_TO_COORD: a script ped at the wheel of a script car drives it to the point on CCarAI's coordinate
 * mission, the car's mission clears inside 3 units, and the task is over. */
test('a script driver takes its car to a point',async({page})=>{
 test.setTimeout(180000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:60000});
 await expect.poll(async()=>await page.evaluate(()=>(window as any).__game.missionForProfiling()?.snapshot()?.started??false),{timeout:60000}).toBe(true);
 await endStoryMission(page);
 const made=await page.evaluate(()=>{
  const game=(window as any).__game,m=game.missionForProfiling(),p=game.state().player.position;
  game.traffic().noSpawn=()=>true;
  m.runtime.world.clearExcitingStuffFromArea({x:p.x,y:-p.z,z:p.y},45,true,true);
  // In the street north of CJ's yard, facing west (a heading of 90).
  const car=m.vehicles.create(400,{x:p.x+8,y:-p.z+7,z:p.y},90),driver=m.peds.create(4,'MALE01',{x:p.x+6,y:-p.z+4,z:p.y});
  return {car,driver};
 });
 await page.waitForFunction(({car,driver}:{car:number;driver:number})=>{const m=(window as any).__game.missionForProfiling();return !!(m.vehicles.entity(car)&&m.peds.entity(driver));},made,{timeout:45000});
 await page.evaluate(({car,driver})=>{(window as any).__game.missionForProfiling().runtime.world.warpPedIntoCar(driver,car);},made);
 await page.waitForFunction(({driver}:{driver:number})=>!!(window as any).__game.missionForProfiling().peds.entity(driver)?.rider,made,{timeout:30000});
 const releasedHandle=await page.evaluate(({car,driver})=>{
  const m=(window as any).__game.missionForProfiling(),w=m.runtime.world;
  w.markVehicleNoLongerNeeded(car);
  const riding=w.pedVehicle(driver);
  w.setVehicleCruiseSpeed(riding,10);
  w.setCarAsMissionCar(riding);
  return riding;
 },made);
 expect(releasedHandle).toBe(made.car);
 const DRIVE=0x05d1;
 // Twelve units along the car's heading of 90 (west).
 const goal=await page.evaluate(({car,driver,opcode})=>{
  const m=(window as any).__game.missionForProfiling(),c=m.vehicles.positionOf(car),goal={x:c.x-12,y:c.y,z:c.z};
  m.runtime.world.setVehicleCruiseSpeed(car,10);
  m.runtime.world.setVehicleDrivingStyle(car,4);
  m.runtime.world.setVehicleMission(car,11);
  m.runtime.world.givePedScriptedTask(driver,{kind:'carDriveToCoord',vehicle:car,...goal,speed:0,driveStyle:0,model:-1,drivingStyle:2},opcode);
  return goal;
 },{...made,opcode:DRIVE});
 const status=()=>page.evaluate(({driver,opcode})=>(window as any).__game.missionForProfiling().runtime.world.scriptTaskStatus(driver,opcode),{driver:made.driver,opcode:DRIVE});
 await expect.poll(status,{timeout:5000}).toBe(1);
 expect(await page.evaluate(car=>{
  const g=(window as any).__game,c=g.missionForProfiling().vehicles.entity(car);
  return g.scriptCars().missions.get(c)?.cruise;
 },made.car)).toBe(10);
 await expect.poll(status,{timeout:60000}).toBe(7);
 const at=await page.evaluate(({car})=>(window as any).__game.missionForProfiling().vehicles.positionOf(car),made);
 expect(Math.hypot(at.x-goal.x,at.y-goal.y)).toBeLessThan(6);
 const restored=()=>page.evaluate(car=>{
  const g=(window as any).__game,e=g.missionForProfiling().vehicles.entity(car),pilot=g.scriptCars();
  return {kind:pilot.mission(e),...pilot.autopilotSettings(e)};
 },made.car);
 expect(await restored()).toEqual({kind:'stopForever',cruiseSpeed:10,drivingStyle:4});
 // TASK_CAR_TEMP_ACTION 6 (TEMPACT_HANDBRAKESTRAIGHT) ends even though the restored mission is still running.
 const TEMP=0x06c7,WANDER=0x05d2;
 const temp=()=>page.evaluate(({driver,opcode})=>(window as any).__game.missionForProfiling().runtime.world.scriptTaskStatus(driver,opcode),{driver:made.driver,opcode:TEMP});
 await page.evaluate(({car,driver,opcode})=>(window as any).__game.missionForProfiling().runtime.world.givePedScriptedTask(driver,{kind:'carTempAction',vehicle:car,actionId:6,time:1000},opcode),{...made,opcode:TEMP});
 await expect.poll(temp,{timeout:5000}).toBe(1);
 await expect.poll(temp,{timeout:10000}).toBe(7);
 expect(await restored()).toEqual({kind:'stopForever',cruiseSpeed:10,drivingStyle:4});
 // TASK_CAR_DRIVE_WANDER: the car drives off along the roads and the task keeps running.
 const startWithEngineOff=(opcode:number)=>page.evaluate(({car,driver,opcode,wander})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world,c=m.vehicles.entity(car);
  w.setVehicleEngineOn(car,false);
  const before=c.engineOn;
  w.givePedScriptedTask(driver,opcode===wander
   ?{kind:'carDriveWander',vehicle:car,speed:10.75,drivingMode:2}
   :{kind:'carMission',vehicle:car,targetVehicle:-1,missionId:3,cruiseSpeed:10.75,drivingStyle:2},opcode);
  return {before,after:c.engineOn,cruise:g.scriptCars().autopilotSettings(c)?.cruiseSpeed};
 },{...made,opcode,wander:WANDER});
 expect(await startWithEngineOff(WANDER)).toEqual({before:false,after:true,cruise:10});
 const wanderFrom=await page.evaluate(({car})=>(window as any).__game.missionForProfiling().vehicles.positionOf(car),made);
 await expect.poll(async()=>{const q=await page.evaluate(({car})=>(window as any).__game.missionForProfiling().vehicles.positionOf(car),made);return Math.hypot(q.x-wanderFrom.x,q.y-wanderFrom.y);},{timeout:30000}).toBeGreaterThan(8);
 expect(await page.evaluate(({driver,opcode})=>(window as any).__game.missionForProfiling().runtime.world.scriptTaskStatus(driver,opcode),{driver:made.driver,opcode:WANDER})).toBe(1);
 // TASK_CAR_MISSION MISSION_RAMPLAYER_CLOSE (-1: no target car): the car turns on the player and closes in; the task
 // keeps running. An escort needs the car it escorts, and one of the browser's own.
 const MISSION=0x06e1;
 const gap=()=>page.evaluate(({car})=>{const g=(window as any).__game,q=g.missionForProfiling().vehicles.positionOf(car),p=g.state().player.position;return Math.hypot(q.x-p.x,q.y+p.z);},made);
 const before=await gap();
 expect(await startWithEngineOff(MISSION)).toEqual({before:false,after:true,cruise:10});
 await expect.poll(gap,{timeout:30000}).toBeLessThan(Math.max(6,before-4));
 expect(await page.evaluate(({driver,opcode})=>(window as any).__game.missionForProfiling().runtime.world.scriptTaskStatus(driver,opcode),{driver:made.driver,opcode:MISSION})).toBe(1);
 // POINT_CAMERA_AT_CAR in fixed mode: the camera stays where SET_FIXED_CAMERA_POSITION put it and looks at the car.
 const camera=await page.evaluate(({car})=>{
  const m=(window as any).__game.missionForProfiling(),w=m.runtime.world,c=m.vehicles.positionOf(car);
  m.runtime.game.camera.setCamPositionForFixedMode({x:c.x+10,y:c.y,z:c.z+5},{x:0,y:0,z:0});
  w.pointCameraAtVehicle(car,15,2);const cam=m.scriptCamera(),now=m.vehicles.positionOf(car);
  return {target:cam?.target,car:{x:now.x,y:now.z,z:-now.y},position:cam?.position};
 },made);
 expect(camera.target.x).toBeCloseTo(camera.car.x,1);expect(camera.target.z).toBeCloseTo(camera.car.z,1);
 // A removed driver cannot continue retasking the car.
 await page.evaluate(({car,driver,opcode})=>{
  const m=(window as any).__game.missionForProfiling(),at=m.vehicles.positionOf(car);
  m.runtime.world.givePedScriptedTask(driver,{kind:'carDriveToCoord',vehicle:car,...at,x:at.x+60,speed:10,driveStyle:2,model:-1,drivingStyle:2},opcode);
 },{...made,opcode:DRIVE});
 await expect.poll(status).toBe(1);
 await page.evaluate(driver=>(window as any).__game.missionForProfiling().runtime.world.deletePed(driver),made.driver);
 await expect.poll(()=>page.evaluate(car=>{
  const g=(window as any).__game,c=g.missionForProfiling().vehicles.entity(car);
  return g.scriptCars().carTaskRunning(c);
 },made.car)).toBe(false);
 // MARK_CAR_AS_NO_LONGER_NEEDED: the car is a random one again and off the script's mission; its doors, never locked,
 // stay as they were.
 const released=await page.evaluate(({car})=>{
  const m=(window as any).__game.missionForProfiling(),e=m.vehicles.entity(car);
  m.runtime.world.restoreCamera?.();m.runtime.world.markVehicleNoLongerNeeded(car);return {mission:e.missionCar,locked:e.locked,autopilot:e.autopilot??null};
 },made);
 expect(released).toEqual({mission:false,locked:false,autopilot:null});
 expect(errors).toEqual([]);
});
