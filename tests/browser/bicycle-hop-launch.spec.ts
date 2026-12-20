import {expect,test} from '@playwright/test';

test('a charged hop cuts pedal drive and pitches the front wheel up before landing',async({page})=>{
 await page.goto('/models.html');
 const samples=await page.evaluate(async()=>{
  const [{openStaticWorld},{openStaticWorldVehicles},{loadFixedWorldBike},{WorldBike},{Simulation},{THREE,RAPIER},{VehicleAnimationLibrary}]=await Promise.all([
   '/src/assets/staticWorldArchive.ts','/src/assets/staticWorldVehicles.ts','/src/assets/fixedWorldBike.ts',
   '/src/simulation/WorldBike.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts',
   '/src/assets/vehicleAnimations.ts',
  ].map(p=>import(p)));
  await RAPIER.init();
  const base=new URL('/play/world/',location.href).href;
  const catalog=await openStaticWorldVehicles(await openStaticWorld(base));
  const clips=new VehicleAnimationLibrary(base),out=[];
  WorldBike.riderClipSeconds=(block:string,clip:string)=>clips.peek(block,clip)?.duration;
  WorldBike.hopClipSeconds=(id:number)=>{
   const block=id===509?'choppa':id===510?'mtb':'bmx';
   return clips.peek(block,block+'_bunnyhop')?.duration;
  };
  for(const id of [481,509,510]){
   const sim=new Simulation(),scene=new THREE.Scene();sim.world.createCollider(RAPIER.ColliderDesc.cuboid(300,.5,300).setTranslation(0,-.5,0));sim.player.position={x:5,y:1,z:0};
   const assets=await loadFixedWorldBike(catalog,{modelId:id,primaryColor:-1,secondaryColor:-1}),bike=new WorldBike(sim,scene,assets,{x:0,y:1.5,z:0},0);
   try{
    await clips.block(assets.vehicle.animation);
    const tick=(hop=false,gas=false,brake=false)=>{
     bike.beforeStep(1/60,{throttle:+gas-Number(brake),pedals:{accelerate:+gas,reverse:+brake},steer:0,brake:false,hop,sprint:gas});
     sim.world.step();bike.afterStep();bike.update(1);
    };
    for(let i=0;i<60;i++)tick();
    bike.finishEnter();
    let drive=0,peak=0,spin=0,launch=0,climb=0;
    for(let i=0;i<36;i++){
     tick(true,true);
     if(i>=10)drive=Math.max(drive,Math.abs(bike.gasPedal));
    }
    const charge=bike.controlJump,base=bike.body.translation().y;
    for(let i=0;i<100;i++){
     tick();
     const q=bike.body.rotation(),w=bike.body.angvel();
     climb=Math.max(climb,bike.body.translation().y-base);
     if(bike.body.linvel().y>4){
      launch=Math.max(launch,w.x);
      spin=Math.max(spin,Math.abs(w.y));
     }
     if(bike.airborne)peak=Math.max(peak,2*(q.w*q.x-q.y*q.z));
    }
    const q=bike.body.rotation();
    const landing={tilt:2*(q.w*q.x-q.y*q.z),grounded:!bike.airborne,mounted:bike.occupied};
    // Charge again and brake while rolling. The pose cuts power only.
    bike.body.setLinvel({x:0,y:0,z:-8},true);
    for(let i=0;i<12;i++)tick(true);
    tick(true,false,true);
    out.push({id,charge,drive,launch,spin,peak,climb,...landing,brake:bike.brakePedal});
   }finally{bike.dispose();sim.dispose();}
  }
  return out;
 });
 console.log('Hop launch',JSON.stringify(samples));
 for(const row of samples){
  expect(row).toMatchObject({charge:25,drive:0,grounded:true,mounted:true});
  expect(row.brake).toBeGreaterThan(0);
  expect(row.climb).toBeGreaterThan(.5);
  expect(row.launch).toBeGreaterThan(.7);
  expect(row.launch).toBeLessThan(1.1);
  expect(row.spin).toBeLessThan(.01);
  expect(row.peak).toBeGreaterThan(.05);
  expect(Math.abs(row.tilt)).toBeLessThan(.02);
 }
});
