import {expect,test} from '@playwright/test';

test('a camera sweep drops off-screen pedestrians and seated drivers without losing a pixel',async({page})=>{
 await page.goto('/models.html');
 const result=await page.evaluate(async()=>{
  const [{THREE},{openWorldPedestrians},{NativeCharacter}]=await Promise.all([
   '/tests/fixtures/native-render-dependencies.ts','/src/assets/worldPedestrians.ts','/src/render/NativeCharacter.ts'
  ].map(path=>import(path)));
  const crowd=await openWorldPedestrians(new URL('/play/world/',location.href).href);
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(50,2,.05,70);
  const renderer=new THREE.WebGLRenderer({antialias:false});
  const target=new THREE.WebGLRenderTarget(320,160),pixels=new Uint8Array(320*160*4);
  renderer.setRenderTarget(target);
  const views=[...crowd.models.slice(0,5),await crowd.character('fam1')].map((source:any,i:number)=>{
   const view=new NativeCharacter(source);
   view.installVehicleClips({pose:i%2?crowd.animations.car_sit:source.clip});
   scene.add(view.root);
   return view;
  });
  const point=new THREE.Vector3(),skins:any[]=[];
  scene.traverse((o:any)=>{if(o.isSkinnedMesh)skins.push(o);});
  scene.matrixWorldAutoUpdate=false;
  const draw=()=>{
   renderer.render(scene,camera);
   renderer.readRenderTargetPixels(target,0,0,target.width,target.height,pixels);
   return renderer.info.render.calls;
  };
  let errors=0,submitted=0,reference=0,outside=0,covered=0;
  for(let step=0;step<24;step++){
   views.forEach((view:any,i:number)=>{
    const a=i*Math.PI/3,position={x:5*Math.sin(a),y:0,z:-5*Math.cos(a)};
    if(!view.updateVehicle({position,heading:a},{clip:'pose',seconds:step/24}))throw Error('Missing pose');
   });
   camera.rotation.y=step*Math.PI/12;
   scene.updateMatrixWorld(true);
   for(const mesh of skins){
    const sphere=mesh.boundingSphere.clone().applyMatrix4(mesh.matrixWorld);
    for(let i=0;i<mesh.geometry.attributes.position.count;i++){
     mesh.getVertexPosition(i,point).applyMatrix4(mesh.matrixWorld);
     if(!sphere.containsPoint(point))outside++;
    }
   }
   submitted+=draw();
   const actual=pixels.slice();
   for(const mesh of skins)mesh.frustumCulled=false;
   reference+=draw();
   if(pixels.some((value,i)=>value!==actual[i]))errors++;
   if(pixels.some((value,i)=>i%4===3&&value!==0))covered++;
  }
  for(const view of views)view.dispose();
  target.dispose();renderer.dispose();
  return {actors:views.length,submitted,reference,outside,errors,covered};
 });
 console.log('Pedestrian camera sweep',result);
 expect(result).toMatchObject({actors:6,outside:0,errors:0,covered:24});
 expect(result.submitted).toBeGreaterThan(0);
 expect(result.submitted).toBeLessThan(result.reference);
});
