import {expect,test} from '@playwright/test';
import wall from '../fixtures/escort-wall.json' with {type:'json'};
import returning from '../fixtures/escort-return.json' with {type:'json'};
import closing from '../fixtures/escort-closing.json' with {type:'json'};
import switchback from '../fixtures/escort-switchback.json' with {type:'json'};
import braking from '../fixtures/escort-turn.json' with {type:'json'};

// Touch replay 180.850–183.316 s. The car stopped broadside just before
// the first sharp turn. Replay the bicycle track and let the real escort
// controller and chassis choose the car's path. Mirror to test both sides.
// Samples are ms, east, north, forward X/Y, speed and brake state.
// At 545.316 s of another run the escort was behind and accelerating
// while the rider turned under power. Both runs use the same junction.
for(const [name,turn,heading,velocity,obstacle] of [
 // 177.450–180.350 s after a remount. The last 1.2 s continue the
 // rider's velocity just before impact to test for a clear exit.
 ['wall',wall,[-.06745,-.99627],[-.294,-.857],undefined],
 ['wall',wall,[-.06745,-.99627],[-.294,-.857],0],
 ['wall',wall,[-.06745,-.99627],[-.294,-.857],60],
 // At 77.366 s the rider was turning back across a car already
 // gaining at 5 m/s. The car starts less than a metre behind the bike's rear wheel.
 ['switchback',switchback,[0.99865, -0.05111],[10.2445, -1.19561]],
 ['braking',braking,[.9182,.396],[14.4674,6.5121]],
 ['accelerating',closing,[0.99954,0.02975],[8.10638,0.36408]],
 // At 657.983 s the car approached the turn on the return leg at 20 m/s.
 ['returning',returning,[0.12121,-0.99173],[2.94708,-19.86626]],
] as const)for(const side of [1,-1])test(name==='wall'
 ? 'escort at a wall, side '+side+', rear obstacle at frame '+(obstacle??'none')
 : 'a side escort stays out of the '+name+' rider’s turn, side '+side,async({page})=>{
 await page.goto('/models.html');
 const result=await page.evaluate(async({side,turn,heading,velocity,name,obstacle})=>{
  const [{openStaticWorld},{openStaticWorldVehicles},{loadFixedWorldBike},{loadFixedWorldCar},{loadWorldRoadMaterials},
   {WorldBike},{WorldCar},{Simulation},{ScriptCarMissions},{THREE,RAPIER}]=await Promise.all([
   '/src/assets/staticWorldArchive.ts','/src/assets/staticWorldVehicles.ts','/src/assets/fixedWorldBike.ts','/src/assets/fixedWorldCar.ts',
   '/src/assets/worldRoadMaterials.ts','/src/simulation/WorldBike.ts','/src/simulation/WorldCar.ts','/src/simulation/Simulation.ts',
   '/src/simulation/ScriptCarMissions.ts','/tests/fixtures/native-render-dependencies.ts',
  ].map(p=>import(p)));
  await RAPIER.init();
  const url=new URL('/play/world/',location.href).href,catalog=await openStaticWorldVehicles(await openStaticWorld(url));
  const sim=new Simulation(),scene=new THREE.Scene(),dt=1/60;
  sim.world.createCollider(RAPIER.ColliderDesc.cuboid(80,.5,80).setTranslation(0,-.5,0));
  if(name==='wall')sim.world.createCollider(RAPIER.ColliderDesc.cuboid(80,3,.5).setTranslation(0,2,4.02));
  sim.player.position={x:14,y:1,z:18};
  const bike=new WorldBike(sim,scene,await loadFixedWorldBike(catalog,{modelId:481,primaryColor:-1,secondaryColor:-1}),{x:0,y:1,z:10},0);
  const car=new WorldCar(sim,scene,await loadFixedWorldCar(catalog,{modelId:412,primaryColor:53,secondaryColor:0}),
   {x:0,y:1,z:0},await loadWorldRoadMaterials(url),-Math.atan2(side*heading[0],heading[1]));
  const ai=new ScriptCarMissions(()=>undefined);
  ai.player=()=>({position:bike.body.translation(),vehicle:bike,velocity:bike.body.linvel()});
  try{
   for(let i=0;i<60;i++){
    car.beforeStep(dt,{x:0,y:0},false);bike.beforeStep(dt);sim.world.step();car.afterStep(dt);bike.afterStep();
   }
   bike.finishEnter();
   const y=bike.body.translation().y;
   car.car.body.setLinvel({x:side*velocity[0],y:0,z:-velocity[1]},true);
   ai.carMission(car,{mission:side===1?29:30,target:bike,cruise:30,style:3});
   let index=0,minDistance=Infinity,contactFrames=0,restarted=false,resumed=false;
   const history=[];
   let reversed=false,reverseAfterObstacle=false,farthestBack=0,peakSpeed=0;
   for(let frame=0;frame*dt*1000<turn.at(-1)![0];frame++){
    // End the blocked trials before the recorded rider reaches the
    // parked car. There is no space to back away in these trials.
    if(obstacle!==undefined&&frame>=115)break;
    if(frame===obstacle)sim.world.createCollider(RAPIER.ColliderDesc.cuboid(2,1,.5).setTranslation(0,1,-6));
    const ms=frame*dt*1000;
    while(turn[index+1][0]<=ms)index++;
    const from=turn[index],to=turn[index+1],t=(ms-from[0])/(to[0]-from[0]);
    const [,x,z,fx,fz,speed]=from.map((v,i)=>v+(to[i]-v)*t);
    const a=-Math.atan2(side*fx,fz);
    bike.body.setTranslation({x:side*x,y,z:-z},true);
    bike.body.setRotation({x:0,y:Math.sin(a/2),z:0,w:Math.cos(a/2)},true);
    bike.body.setLinvel({x:side*fx*speed,y:0,z:-fz*speed},true);
    bike.body.setAngvel({x:0,y:0,z:0},true);
    bike.brake=!!from[6];
    ai.step(dt);car.beforeStep(dt,{x:0,y:0},false);sim.world.step();car.afterStep(dt);
    const p=car.car.body.translation(),u=car.autopilot?.native;
    if(frame%15===0)history.push([frame,p.x,p.z,u?.gas,u?.brake].map(n=>+n.toFixed(2)));
    if(u?.gas<0){
     reversed=true;
     if(obstacle!==undefined&&frame>obstacle)reverseAfterObstacle=true;
    }
    peakSpeed=Math.max(peakSpeed,Math.abs(car.car.body.linvel().z));
    farthestBack=Math.max(farthestBack,-p.z);
    if(u?.gas>0&&bike.brake)restarted=true;
    if(u?.gas>0&&ms>1000)resumed=true;
    if(car.hasBodyContact(bike))contactFrames++;
    minDistance=Math.min(minDistance,Math.hypot(p.x-side*x,p.z+z));
   }
   return {side,minDistance,contactFrames,restarted,resumed,history,reversed,reverseAfterObstacle,farthestBack,peakSpeed};
  }finally{bike.dispose();car.dispose();sim.dispose();}
 },{turn,side,heading,velocity,name,obstacle});
 console.log('Recorded corner',JSON.stringify({name,...result}));
 expect(result.contactFrames).toBe(0);
 if(name==='wall'){
  expect(result.reversed).toBe(obstacle!==0);
  expect(result.peakSpeed).toBeLessThan(7);
  if(obstacle===undefined){
   expect(result.minDistance).toBeGreaterThan(4);
   expect(result.farthestBack).toBeLessThan(10);
  }else{
   expect(result.reverseAfterObstacle).toBe(false);
   expect(result.farthestBack).toBeLessThan(1);
  }
  return;
 }
 expect(result.restarted).toBe(false);
 expect(result.resumed).toBe(true);
 // The late start in the switchback leaves less room to stop.
 expect(result.minDistance).toBeGreaterThan(name==='switchback'?2.8:name==='braking'?4.5:4);
});
