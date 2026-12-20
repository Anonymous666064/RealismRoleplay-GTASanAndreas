import {expect,test} from '@playwright/test';
import {skipPrologueScene} from './introTutorial';

test('a full turn in the opening alley skips terrain draws without changing pixels',async({page})=>{
 test.setTimeout(150000);
 const errors:string[]=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/?campaign');
 for(const name of ['Start Game','New Game','Start new game'])
  await page.getByRole('button',{name,exact:true}).click({timeout:90000});
 await skipPrologueScene(page,'PROLOG1');
 await page.waitForFunction(()=>{
  const g=(window as any).__game,m=g.missionForProfiling();
  return m?.playerControl&&g.sim.money===350&&g.sim.player.grounded&&m.runtime.game.displayAreaName;
 },undefined,{timeout:60000});
 const result=await page.evaluate(async()=>{
  const {THREE}=await import('/tests/fixtures/native-render-dependencies.ts' as string);
  const g=(window as any).__game,view=g.render(),world=g.terrainForProfiling();
  const camera=view.camera.clone(),renderer=view.renderer;
  if(view.terrainRoot!==world.root)throw Error('Renderer is not drawing the streamed window');
  const target=new THREE.WebGLRenderTarget(320,180),before=renderer.getRenderTarget();
  const actual=new Uint8Array(320*180*4),expected=actual.slice();
  const draw=()=>renderer.render(world.root,camera);
  const read=(pixels:Uint8Array)=>renderer.readRenderTargetPixels(target,0,0,320,180,pixels);
  let submitted=0,reference=0,changed=0,empty=0;
  const street={plants:0,misplaced:0};
  const times={filtered:0,unfiltered:0};
  const measure=(filter:boolean)=>{
   const start=performance.now();
   if(filter)view.terrainGroups.draw(world.root,camera,draw);
   else draw();
   times[filter?'filtered':'unfiltered']+=performance.now()-start;
   read(filter?actual:expected);
   return renderer.info.render.calls;
  };
  try{
   renderer.setRenderTarget(target);
   for(let i=0;i<24;i++){
    camera.rotation.set(-.1,i*Math.PI/12,0,'YXZ');
    camera.updateMatrixWorld();
    world.updateView(camera);
    // Warm this view and alternate which path submits first.
    draw();
    read(expected);
    if(i%2)reference+=measure(false);
    submitted+=measure(true);
    if(!(i%2))reference+=measure(false);
    if(actual.some((value,j)=>expected[j]!==value))changed++;
    if(!actual.some((value,j)=>value!==actual[j%4]))empty++;
   }
   // Move only the camera to the first street. Batches created here
   // join an existing world with no automatic scene matrix recomputation.
   camera.position.set(2268,25.4,1377);
   const viewProjection=new THREE.Matrix4(),frustum=new THREE.Frustum(),instance=new THREE.Matrix4(),box=new THREE.Box3();
   for(let i=0;i<50;i++){
    camera.rotation.set(-.1,i*Math.PI/12,0,'YXZ');
    camera.updateMatrixWorld();
    world.updateView(camera,1,{wind:.4,seed:0,milliseconds:20000+i*33});
    world.root.updateMatrixWorld();
    viewProjection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    world.root.traverseVisible((mesh:any)=>{
     if(!mesh.isInstancedMesh||mesh.parent.name!=='native-grass')return;
     frustum.setFromProjectionMatrix(instance.multiplyMatrices(viewProjection,mesh.matrixWorld));
     for(let j=0;j<mesh.count;j++){
      street.plants++;
      mesh.getMatrixAt(j,instance);
      box.copy(mesh.geometry.boundingBox).applyMatrix4(instance).expandByScalar(.026);
      if(!frustum.intersectsBox(box))street.misplaced++;
     }
    });
   }
  }finally{
   renderer.setRenderTarget(before);target.dispose();
   world.updateView(view.camera);
  }
  return {submitted,reference,changed,empty,times,street};
 });
 console.log('Opening terrain camera sweep',result);
 expect(errors).toEqual([]);
 expect(result).toMatchObject({changed:0,empty:0,street:{misplaced:0}});
 expect(result.street.plants).toBeGreaterThan(0);
 expect(result.submitted).toBeGreaterThan(0);
 expect(result.submitted).toBeLessThan(result.reference);
});

test('wind and camera changes keep every visible plant while compacting the instance buffer',async({page})=>{
 await page.goto('/models.html');
 const result=await page.evaluate(async()=>{
  const [{THREE},{NativeGrassPass},{readNativeGrassAssets,NATIVE_GRASS_FILES},{readPlants},
   {initializeNativePlants,nativePlantCounts},{nativePlantTriangle},{NativePlantPool}]=await Promise.all([
   '/tests/fixtures/native-render-dependencies.ts','/src/render/NativeGrassPass.ts','/src/assets/nativeGrassAssets.ts',
   '/src/assets/vegetation.ts','/src/world/nativeVegetation.ts','/src/world/nativePlantTriangle.ts','/src/world/NativePlantPool.ts'
  ].map(path=>import(path)));
  const files=await Promise.all([...NATIVE_GRASS_FILES,'plant1.txd'].map(async name=>{
   const response=await fetch('/play/world/files/models/grass/'+name);
   return [name,new Uint8Array(await response.arrayBuffer())] as const;
  }));
  const assets=readNativeGrassAssets(new Map(files));
  const surfaces=initializeNativePlants(readPlants('GRASS_SHORT_LUSH 0 0 0 0 220 210 165 160 0 40 1 1 0 0 1 0 1'));
  const [surface,settings]=surfaces.entries().next().value;
  const pool=new NativePlantPool({randomSample:()=>.5,addObjects:()=>false,removeObjects:()=>{}});
  const triangle=nativePlantTriangle([-10,4,0],[10,4,0],[0,15,0]);
  pool.updateEntity('test',[0,0,1],[{index:0,surface,lighting:0xff,triangle,
   counts:nativePlantCounts(triangle.area,settings),createsPlants:true,createsObjects:false,slot:0}]);
  const pass=new NativeGrassPass(assets,surfaces,(_:unknown,_slot:number,i:number)=>[(i*.79)%1,(i*.13)%1,.5,.5,.5]);
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(45,2,.1,100);
  // The live game has an identity scene with automatic updates disabled.
  // New grass batches often arrive long after its root was transformed.
  scene.matrixAutoUpdate=false;
  scene.add(pass.root);
  scene.updateMatrixWorld(true);
  const renderer=new THREE.WebGLRenderer({antialias:false});
  const target=new THREE.WebGLRenderTarget(320,160),pixels=new Uint8Array(320*160*4);
  renderer.setRenderTarget(target);
  const frustum=new THREE.Frustum();
  let changed=0,nonempty=0,omitted=0,submitted=0,reference=0,stale=0;
  for(let step=0;step<24;step++){
   camera.position.set(0,1,0);
   camera.rotation.set(-.1,step*Math.PI/12,0,'YXZ');
   camera.updateMatrixWorld();
   const projection=camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse).multiply(pass.root.matrix);
   frustum.setFromProjectionMatrix(projection);
   const frame={camera:[0,0,1],night:.2,wind:Math.sin(step)*2,quality:'high',visible:()=>true};
   const draw=(filter:boolean)=>{
    pass.update(pool.triangles(),{...frame,frustum:filter?frustum:undefined});
    renderer.render(scene,camera);
    for(const mesh of pass.root.children){
     if(mesh.visible&&!mesh.matrixWorld.equals(pass.root.matrixWorld))stale++;
    }
    renderer.readRenderTargetPixels(target,0,0,320,160,pixels);
    return renderer.info.render.triangles;
   };
   const count=draw(true);
   if(count===0)omitted++;
   submitted+=count;
   const actual=pixels.slice();
   reference+=draw(false);
   if(actual.some((value,j)=>value!==pixels[j]))changed++;
   if(pixels.some((value,j)=>value!==pixels[j%4]))nonempty++;
  }
  pass.dispose();target.dispose();renderer.dispose();
  return {submitted,reference,changed,nonempty,omitted,stale};
 });
 console.log('Grass camera sweep',result);
 expect(result.stale).toBe(0);
 expect(result.changed).toBe(0);
 expect(result.nonempty).toBeGreaterThan(0);
 expect(result.omitted).toBeGreaterThan(0);
 expect(result.submitted).toBeGreaterThan(0);
 expect(result.submitted).toBeLessThan(result.reference);
});
