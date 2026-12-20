import {expect,test} from '@playwright/test';

test('pedal bikes shift load, lift the right wheel, land and release the rider after overbalancing',async({page})=>{
 await page.goto('/models.html');
 const samples=await page.evaluate(async()=>{
  const [{openStaticWorld},{openStaticWorldVehicles},{loadFixedWorldBike},{WorldBike},{Simulation},{THREE,RAPIER}]=await Promise.all([
   '/src/assets/staticWorldArchive.ts','/src/assets/staticWorldVehicles.ts','/src/assets/fixedWorldBike.ts',
   '/src/simulation/WorldBike.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts',
  ].map(p=>import(p)));
  await RAPIER.init();
  const catalog=await openStaticWorldVehicles(await openStaticWorld(new URL('/play/world/',location.href).href));
  const rows=[];
  for(const modelId of [481,509,510]){
   const assets=await loadFixedWorldBike(catalog,{modelId,primaryColor:-1,secondaryColor:-1});
   const ride=(leanForward:number,throttle:number,speed:number,hold=60,height=0,steer=0,duration=180)=>{
    const sim=new Simulation(),scene=new THREE.Scene();
    sim.world.createCollider(RAPIER.ColliderDesc.cuboid(300,.5,500).setTranslation(0,-.5,0));
    sim.respawn={x:1.5,y:.55,z:2};sim.resetPlayer();sim.world.step();sim.player.grounded=true;
    const b=new WorldBike(sim,scene,assets,{x:0,y:1.5,z:0},0);
    const tick=(lean=0,gas=0,turn=0)=>{
     b.beforeStep(1/60,{throttle:gas,steer:turn,leanForward:lean,brake:false,sprint:gas>0});
     sim.world.step();b.afterStep();b.update(1);
    };
    try{
     for(let i=0;i<60;i++)tick();
     b.interact();
     if(!b.occupied)throw Error('Unable to mount the bicycle');
     const start=b.body.translation(),neutral=-b.body.localCom().z,mass=b.body.mass();
     b.body.setTranslation({...start,y:start.y+height},true);
     b.body.setLinvel({x:0,y:0,z:-speed},true);
     let wheelieTurn=0,frontLift=0,rearLift=0,maxShift=0,minShift=0,earlyPitch=0,maxPitch=0;
     for(let i=0;i<duration;i++){
      if(b.occupied&&i<hold)tick(leanForward,throttle,i>=40&&i<52?steer:0);else tick();
      const {front,rear}=b.wheelContacts(),q=b.body.rotation(),shift=-b.body.localCom().z-neutral;
      if(rear&&!front){
       frontLift++;
       const lateral=b.body.linvel().x;
       if(Math.abs(lateral)>Math.abs(wheelieTurn))wheelieTurn=lateral;
      }
      if(front&&!rear)rearLift++;
      maxShift=Math.max(maxShift,shift);minShift=Math.min(minShift,shift);
      const vertical=2*(q.w*q.x-q.y*q.z);
      if(i===7)earlyPitch=vertical;
      maxPitch=Math.max(maxPitch,Math.abs(vertical));
     }
     const v=b.body.linvel();
     return {wheelieTurn,displacement:b.body.translation().x-start.x,lateral:v.x,speed:Math.hypot(v.x,v.z),maxShift,minShift,frontLift,rearLift,earlyPitch,maxPitch,occupied:b.occupied,
      endShift:-b.body.localCom().z-neutral,massChange:b.body.mass()-mass,contacts:b.wheelContacts()};
    }finally{b.dispose();sim.world.free();}
   };
   rows.push({modelId,back:ride(-1,1,8),front:ride(1,-1,15),pedal:ride(0,1,8),brake:ride(0,-1,15),
    turnLeft:ride(-1,1,8,60,0,-.3),turnRight:ride(-1,1,8,60,0,.3),fall:ride(-1,1,8,180,0,0,600),
    still:ride(1,0,0),jump:ride(1,0,9,5,4),over:modelId===481?ride(1,-1,15,180):undefined});
  }
  return rows;
 });
 for(const {modelId,back,front,pedal,brake,still,jump,over,turnLeft,turnRight,fall} of samples){
  for(const sample of [back,front,pedal,brake,still,turnLeft,turnRight,jump]){
   expect(sample,String(modelId)).toMatchObject({occupied:true,contacts:{front:true,rear:true}});
   expect(sample.massChange).toBeCloseTo(0,4);
   expect(sample.endShift).toBeCloseTo(0,4);
  }
  expect(back.minShift).toBeCloseTo(modelId===510?-.25:-.3,3);
  expect(front.maxShift).toBeCloseTo(.35,3);
  expect(back.frontLift).toBeGreaterThan(10);
  expect(back.rearLift).toBe(0);
  expect(front.rearLift).toBeGreaterThan(10);
  expect(front.frontLift).toBe(0);
  for(const neutral of [pedal,brake,still])expect(neutral.maxPitch).toBeLessThan(.02);
  expect(jump.earlyPitch).toBeLessThan(-.05);
  // Measure the turn while the front wheel is up, then check that the
  // heading and displacement survived landing and two seconds of coasting.
  expect(turnLeft.wheelieTurn).toBeLessThan(-.5);
  expect(turnRight.wheelieTurn).toBeGreaterThan(.5);
  expect(turnLeft.lateral).toBeLessThan(0);
  expect(turnRight.lateral).toBeGreaterThan(0);
  expect(turnLeft.displacement).toBeLessThan(-.5);
  expect(turnRight.displacement).toBeGreaterThan(.5);
  expect(turnLeft.displacement).toBeCloseTo(-turnRight.displacement,3);
  expect(fall.occupied).toBe(false);
  expect(fall.endShift).toBeCloseTo(0,4);
  expect(fall.speed).toBeLessThan(.1);
  if(over){
   expect(over.occupied).toBe(false);
   expect(over.endShift).toBeCloseTo(0,4);
  }
 }
});
