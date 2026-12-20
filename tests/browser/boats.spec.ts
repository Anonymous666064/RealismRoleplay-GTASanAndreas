import {test,expect} from '@playwright/test';

test('a moored runabout boards, drives and leaves in the shallows',async({page})=>{
 test.setTimeout(180000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/models.html');
 const result=await page.evaluate(async()=>{
  const [{WorldFleet},{Simulation},{THREE,RAPIER}]=await Promise.all(['/src/simulation/WorldFleet.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts'].map(p=>import(p)));
  await RAPIER.init();const sim=new Simulation(),scene=new THREE.Scene(),base=new URL('/play/world/',location.href).href;
  const fleet=new WorldFleet(sim,scene,{records:new Map(),rows:[],audio:{byId:new Map(),warnings:[]}} as never,undefined,base);
  fleet.waterLevel=()=>0;
  try{
   let boat:[...typeof fleet.boats][number]|undefined;
   // A Predator's generator 30 units north on the water: CCarGenerator::DoInternalProcessing moors it at the record's height.
   fleet.setGenerators([{id:'test:boat',source:'test.ipl',sourceIndex:0,position:[0,30,0],angle:0,modelId:430,primaryColor:-1,secondaryColor:-1,flags:0,alarmChance:0,doorLockChance:0,minDelay:0,maxDelay:0}]);
   fleet.generateEvenIfClose();
   for(let i=0;i<300&&!boat;i++){fleet.update(i*2100);await new Promise(r=>setTimeout(r,20));boat=[...fleet.boats][0];}
   if(!boat)throw new Error(JSON.stringify(fleet.snapshot().failures));
   for(let i=0;i<120;i++){boat.beforeStep(1/60);sim.world.step();boat.afterStep();}
   if(!boat.snapshot().inWater)throw new Error(JSON.stringify(boat.snapshot()));
   sim.player.position={...boat.body.translation(),x:boat.body.translation().x+2};
   const boarded=boat.interact();
   const start={...boat.body.translation()};
   for(let i=0;i<240;i++){boat.beforeStep(1/60,{throttle:1,steer:0,brake:false});sim.world.step();boat.afterStep();}
   const run={...boat.body.translation()},travelled=Math.hypot(run.x-start.x,run.z-start.z);
   // D turns right. The hull's forward is (0,0,-1) turned by its rotation; its right is (1,0,0) turned. Turning right swings
   // the forward toward the old right.
   const axes=()=>{const q=boat.body.rotation(),x=q.x,y=q.y,z=q.z,w=q.w;return {fwd:{x:-(2*(x*z+w*y)),z:-(1-2*(x*x+y*y))},right:{x:1-2*(y*y+z*z),z:2*(x*z-w*y)}};};
   const before=axes();
   for(let i=0;i<90;i++){boat.beforeStep(1/60,{throttle:1,steer:1,brake:false});sim.world.step();boat.afterStep();}
   const after=axes(),turnedRight=after.fwd.x*before.right.x+after.fwd.z*before.right.z;
   for(let i=0;i<2;i++){
    boat.beforeStep(1/60,{throttle:-.6,steer:0,brake:false,pedals:{accelerate:0,reverse:.6}});
    sim.world.step();boat.afterStep();
   }
   const partialReverse={gas:boat.gasPedal,brake:boat.brakePedal};
   // S reverses at 0.3 of the pedal, eased in, so a second of it only slows the boat.
   const pedalsAfterSecond=(()=>{for(let i=0;i<60;i++){boat.beforeStep(1/60,{throttle:-1,steer:0,brake:false});sim.world.step();boat.afterStep();}return {gas:boat.gasPedal,brake:boat.brakePedal};})();
   // Moor beside a small exit platform on the hull's +x side and step ashore.
   boat.body.setLinvel({x:0,y:0,z:0},true);boat.body.setAngvel({x:0,y:0,z:0},true);
   {
    const b=boat as unknown as {assets:{collision:{bounds:{max:number[]}}}};
    const p=boat.body.translation(),q=boat.body.rotation();
    const qx=q.x,qy=q.y,qz=q.z,qw=q.w;
    const rx=1-2*(qy*qy+qz*qz),rz=2*(qx*qz-qw*qy);
    const out={x:p.x+rx*(b.assets.collision.bounds.max[0]+1.5),z:p.z+rz*(b.assets.collision.bounds.max[0]+1.5)};
    sim.world.createCollider(RAPIER.ColliderDesc.cuboid(1,.5,1).setTranslation(out.x,-.2,out.z));
   }
   for(let i=0;i<60;i++){boat.beforeStep(1/60);sim.world.step();boat.afterStep();}
   const left=boat.interact(),wake=boat.snapshot().wake;
   boat.frozen=true;
   for(let i=0;i<190;i++){boat.beforeStep(1/60);sim.world.step();boat.afterStep();}
   return {boarded,travelled,turnedRight,partialReverse,pedalsAfterSecond,wake,frozenWake:boat.snapshot().wake,left,occupied:boat.occupied,collider:sim.playerCollider.isEnabled(),fleet:fleet.snapshot().boats.length};
  }finally{fleet.dispose();if(scene.children.length)throw new Error('Boat views leaked');sim.dispose();}
 });
 expect(result.boarded).toMatch(/W\/S throttle/);
 expect(result.travelled).toBeGreaterThan(2);
 expect(result.turnedRight).toBeGreaterThan(.05);
 expect(result.partialReverse.brake).toBeCloseTo(.06,6);
 expect(result.partialReverse.gas).toBeCloseTo(-.018,6);
 expect(result.pedalsAfterSecond.gas).toBeCloseTo(-.3*result.pedalsAfterSecond.brake,5);expect(result.pedalsAfterSecond.gas).toBeGreaterThanOrEqual(-.3);
 expect(result.wake).toBeGreaterThan(0);
 expect(result.frozenWake).toBe(0);
 expect(result.left).toBe('On foot');
 expect(result.occupied).toBe(false);expect(result.collider).toBe(true);expect(result.fleet).toBe(1);
 expect(errors).toEqual([]);
});

test('boat wakes sample the local foam raster and render both faces in one draw',async({page})=>{
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
 await page.goto('/models.html');
 const result=await page.evaluate(async()=>{
  const paths=['/tests/fixtures/native-render-dependencies.ts','/src/render/BoatWakes.ts','/src/render/LocalSunTexture.ts'];
  const [{THREE},{BoatWakes},{LocalSunTexture}]=await Promise.all(paths.map(path=>import(path)));
  const particle=new LocalSunTexture(),scene=new THREE.Scene(),wakes=new BoatWakes(scene);
  const renderer=new THREE.WebGLRenderer(),camera=new THREE.OrthographicCamera(-6,6,6,-6,.1,80);
  renderer.setSize(96,96);
  const coords=[{x:0,y:0},{x:0,y:-5},{x:0,y:-10}];
  const boat={body:{translation:()=>({x:0,y:0,z:0}),rotation:()=>({x:0,y:0,z:0,w:1})},
   wake:{coords,counters:[150,115,80],speeds:[110,110,90]},assets:{collision:{bounds:{max:[2.5,1,1]}}},modelId:430};
  const draw=()=>{
   renderer.render(scene,camera);
   const gl=renderer.getContext(),pixels=new Uint8Array(96*96*4);
   gl.readPixels(0,0,96,96,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
   let energy=0;for(let i=0;i<pixels.length;i+=4)energy+=pixels[i];
   return {energy,draws:renderer.info.render.calls};
  };
  try{
   const response=await fetch('/play/world/files/particle.txd');
   if(!response.ok)throw Error(`particle.txd returned ${response.status}`);
   await particle.load(new File([await response.arrayBuffer()],'particle.txd'));
   const texture=particle.extraTexture('waterwake');
   camera.position.set(0,15,5);camera.lookAt(0,0,5);
   const frame={camera:camera.position,forward:{x:0,z:0},windClipped:.5,gameTimeMs:1000};
   wakes.update([boat],{...frame,texture});const upper=draw();
   camera.position.y=-15;camera.lookAt(0,0,5);const lower=draw();
   wakes.update([boat],frame);const plain=draw();
   wakes.update([],frame);const empty=draw();
   return {upper,lower,plain,empty,metadata:[texture.name,texture.image.width,texture.image.height],
    linear:texture.minFilter===THREE.LinearFilter&&texture.magFilter===THREE.LinearFilter,
    repeat:texture.wrapS===THREE.RepeatWrapping&&texture.wrapT===THREE.RepeatWrapping};
  }finally{wakes.dispose();particle.dispose();renderer.dispose();}
 });
 expect(result.metadata).toEqual(['waterwake',64,64]);
 expect(result.linear&&result.repeat).toBe(true);
 expect(result.upper.energy).toBeGreaterThan(0);
 expect(result.lower.energy).toBeGreaterThan(0);
 expect(result.lower.energy).toBeLessThan(result.plain.energy);
 expect([result.upper.draws,result.lower.draws,result.plain.draws]).toEqual([1,1,1]);
 expect(result.empty).toEqual({energy:0,draws:0});
 expect(errors).toEqual([]);
});
