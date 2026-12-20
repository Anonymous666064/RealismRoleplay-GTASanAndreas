import {test,expect} from '@playwright/test';
test('water GPU pass preserves transparency, occlusion and visibility filtering',async({page})=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/models.html');
 const result=await page.evaluate(async()=>{
  const tp='/node_modules/three/build/three.module.js',wp='/src/render/LocalWater.ts';const T=await import(tp),{LocalWater}=await import(wp);
  const scene=new T.Scene(),owner=new LocalWater(scene),camera=new T.PerspectiveCamera(60,1,.1,20);camera.position.set(1,5,-1);camera.lookAt(1,0,-1);
  const quad=(z:number,flag:number)=>`0 0 ${z} 0 0 0 0 2 0 ${z} 0 0 0 0 0 2 ${z} 0 0 0 0 2 2 ${z} 0 0 0 0 ${flag}`;
  owner.load([quad(0,1),quad(1,0),quad(1000,3)].join('\n'),'test.dat');owner.update(0,{color:[1,1,1],opacity:.5});
  const renderer=new T.WebGLRenderer();renderer.setSize(128,128);
  const pixel=()=>{renderer.render(scene,camera);const gl=renderer.getContext(),p=new Uint8Array(4);gl.readPixels(64,64,1,1,gl.RGBA,gl.UNSIGNED_BYTE,p);return Array.from(p).slice(0,3);};
  const water=pixel();const wall=new T.Mesh(new T.PlaneGeometry(2,2),new T.MeshBasicMaterial({color:0x00ff00,side:T.DoubleSide}));wall.rotation.x=-Math.PI/2;wall.position.set(1,.5,-1);scene.add(wall);const blocked=pixel();scene.remove(wall);
  owner.update(0,undefined);const noTimecycle=pixel();owner.update(1,{color:[1,1,1],opacity:.5});const interiorAbsentAtExteriorCamera=pixel();
  owner.clear();const cleared=pixel();owner.dispose();wall.geometry.dispose();wall.material.dispose();renderer.dispose();return {water,blocked,noTimecycle,interiorAbsentAtExteriorCamera,cleared};
 });
 expect(result.water[0]).toBeGreaterThanOrEqual(127);expect(result.water[0]).toBeLessThanOrEqual(128);expect(result.water[1]).toBe(result.water[0]);
 expect(result.blocked).toEqual([0,255,0]);for(const key of ['noTimecycle','interiorAbsentAtExteriorCamera','cleared'] as const)expect(result[key]).toEqual([0,0,0]);expect(errors).toEqual([]);
});
test('local water controls load public surfaces, retain valid content after errors and clear',async({page})=>{
 const root=process.env.GTA_CONTENT_DIR;test.skip(!root,'Set GTA_CONTENT_DIR for the public water input.');await page.goto('/');
 await expect.poll(()=>page.evaluate(()=>!!(window as any).__game)).toBe(true);
 await page.locator('#water-file').setInputFiles(`${root}/water.dat`);await expect(page.locator('#water-status')).toContainText('304 exterior and 1 interior water polygons');
 await page.locator('#water-file').setInputFiles({name:'broken.dat',mimeType:'text/plain',buffer:Buffer.from('broken')});await expect(page.locator('#water-status')).toContainText('Current water retained.');
 await page.getByRole('button',{name:'Lighting',exact:true}).click();await page.locator('summary').filter({hasText:'Water surfaces'}).click();
 await page.getByRole('button',{name:'Clear water surfaces',exact:true}).click();await expect(page.locator('#water-status')).toHaveText('Imported water cleared.');
});

test('public water raster passes through the particle worker and textures the surfaces',async({page})=>{
 test.skip(!process.env.GTA_PARTICLE_REFERENCE,'Set GTA_PARTICLE_REFERENCE for native water raster.');
 const {readFileSync}=await import('node:fs'),encoded=readFileSync(process.env.GTA_PARTICLE_REFERENCE!).toString('base64');await page.goto('/models.html');
 const result=await page.evaluate(async(encoded)=>{
  const tp='/node_modules/three/build/three.module.js',wp='/src/render/LocalWater.ts',pp='/src/render/LocalSunTexture.ts';
  const T=await import(tp),{LocalWater}=await import(wp),{LocalSunTexture}=await import(pp),particle=new LocalSunTexture();
  await particle.load(new File([Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))],'particle.txd'));
  const texture=particle.waterTexture,seabed=particle.extraTexture('seabd32');
  const metadata={name:texture.name,width:texture.image.width,height:texture.image.height};
  const seabedMetadata={width:seabed.image.width,height:seabed.image.height,
   linear:[texture,seabed].every(raster=>raster.minFilter===T.LinearFilter&&raster.magFilter===T.LinearFilter)};
  const scene=new T.Scene(),water=new LocalWater(scene);water.load('0 0 0 0 0 0 0 50 0 0 0 0 0 0 0 50 0 0 0 0 0 50 50 0 0 0 0 0 1','water.dat');
  const camera=new T.PerspectiveCamera(45,1,.1,200);camera.position.set(25,40,-25);camera.lookAt(25,0,-25);
  const renderer=new T.WebGLRenderer({preserveDrawingBuffer:true});renderer.setSize(256,256);const source={color:[1,1,1],opacity:1};water.update(0,source,texture);renderer.render(scene,camera);
  const gl=renderer.getContext(),pixels=new Uint8Array(256*256*4);gl.readPixels(0,0,256,256,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
  const red=[];for(let y=64;y<192;y++)for(let x=64;x<192;x++)red.push(pixels[(y*256+x)*4]);
  const uv=Array.from(scene.children[0].geometry.attributes.uv.array);
  renderer.domElement.style.cssText='position:fixed;left:0;top:0;z-index:99999';renderer.domElement.dataset.waterProbe='true';document.body.append(renderer.domElement);
  (window as any).clearWaterTextureProbe=()=>{particle.clear();water.update(0,source,particle.waterTexture);renderer.render(scene,camera);const pixel=new Uint8Array(4);gl.readPixels(128,128,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);water.dispose();particle.dispose();renderer.dispose();renderer.domElement.remove();return Array.from(pixel);};
  return {metadata,seabedMetadata,uv,variation:new Set(red).size};
 },encoded);
 expect(result.metadata).toEqual({name:'waterclear256',width:128,height:128});expect(result.uv).toEqual([0,0,2,0,0,2,2,2]);expect(result.variation).toBeGreaterThan(10);
 expect(result.seabedMetadata).toEqual({width:32,height:32,linear:true});
 await page.locator('canvas[data-water-probe]').screenshot({path:'artifacts/native-water-texture.png'});
 expect((await page.evaluate(()=>(window as any).clearWaterTextureProbe())).slice(0,3)).toEqual([255,255,255]);
});

test('flat water multiplies raster bytes by the native timecycle tint',async({page})=>{
 await page.goto('/models.html');const pixels=await page.evaluate(async()=>{
  const tp='/node_modules/three/build/three.module.js',wp='/src/render/LocalWater.ts';const T=await import(tp),{LocalWater}=await import(wp),scene=new T.Scene(),water=new LocalWater(scene);
  water.load('0 0 0 0 0 0 0 2 0 0 0 0 0 0 0 2 0 0 0 0 0 2 2 0 0 0 0 0 1','water.dat');
  const texture=new T.DataTexture(new Uint8Array([128,64,32,255]),1,1);texture.needsUpdate=true;
  const color=new T.Color().setRGB(128/255,192/255,224/255).convertSRGBToLinear();water.update(0,{color:color.toArray(),opacity:1},texture);
  const camera=new T.PerspectiveCamera(60,1,.1,20);camera.position.set(1,5,-1);camera.lookAt(1,0,-1);const renderer=new T.WebGLRenderer();renderer.setSize(128,128);
  const pixel=()=>{renderer.render(scene,camera);const p=new Uint8Array(4),gl=renderer.getContext();gl.readPixels(64,64,1,1,gl.RGBA,gl.UNSIGNED_BYTE,p);return Array.from(p).slice(0,3);};
  const textured=pixel();water.update(0,{color:color.toArray(),opacity:1});const plain=pixel();water.dispose();texture.dispose();renderer.dispose();return {textured,plain};
 });
 for(const [actual,expected]of pixels.textured.map((value,i)=>[value,[37,28,16][i]]))expect(Math.abs(actual-expected)).toBeLessThanOrEqual(1);
 expect(pixels.plain).toEqual([128,192,224]);
});

test('flat water blends two moving layers and detailed water shades a single layer',async({page})=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});await page.goto('/models.html');
 const samples=await page.evaluate(async()=>{
  const tp='/node_modules/three/build/three.module.js',wp='/src/render/LocalWater.ts';
  const T=await import(tp),{LocalWater}=await import(wp),scene=new T.Scene(),water=new LocalWater(scene);
  const p=(x:number,y:number)=>`${x} ${y} 0 0 0 0 0`;
  water.load(`${p(-100,-100)} ${p(100,-100)} ${p(-100,100)} ${p(100,100)} 1`,'water.dat');
  const texture=new T.DataTexture(new Uint8Array([0,0,0,255,0,0,0,255,0,0,255,255,255,255,0,255]),4,1);
  texture.wrapS=T.RepeatWrapping;texture.needsUpdate=true;
  const camera=new T.PerspectiveCamera(60,1,.1,100),renderer=new T.WebGLRenderer();renderer.setSize(128,128);
  camera.position.set(2.2,10,0);camera.lookAt(2.2,0,0);water.wavyness=1;
  const sample=(time:number,detailed:boolean)=>{
   water.update(0,{color:[1,1,1],opacity:.5},texture,time,detailed?camera.position:undefined);
   renderer.render(scene,camera);
   const gl=renderer.getContext(),pixel=new Uint8Array(4);
   gl.readPixels(64,64,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
   return {pixel:Array.from(pixel.slice(0,3)),draws:renderer.info.render.calls};
  };
  const result=[sample(0,false),sample(1024,false),sample(1024,true),sample(1024,true)];
  camera.position.y=-10;camera.lookAt(2.2,0,0);result.push(sample(1024,true));
  water.dispose();texture.dispose();renderer.dispose();return result;
 });
 const expected=[[0,0,99],[47,47,52],[82,82,0],[82,82,0],[82,82,0]];
 for(let i=0;i<samples.length;i++)for(let channel=0;channel<3;channel++){
  expect(Math.abs(samples[i].pixel[channel]-expected[i][channel])).toBeLessThanOrEqual(1);
 }
 expect(samples.map(sample=>sample.draws)).toEqual([1,1,2,2,2]);expect(errors).toEqual([]);
});

test('nearby rectangles use wave lighting and fade their swell near the camera-range edge',async({page})=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});await page.goto('/models.html');
 const samples=await page.evaluate(async()=>{
  const tp='/node_modules/three/build/three.module.js',wp='/src/render/LocalWater.ts';
  const T=await import(tp),{LocalWater}=await import(wp),scene=new T.Scene(),water=new LocalWater(scene);
  const camera=new T.PerspectiveCamera(40,1,.1,300),renderer=new T.WebGLRenderer();renderer.setSize(1,1);
  const texture=new T.DataTexture(new Uint8Array([255,255,255,255]),1,1);texture.needsUpdate=true;
  const v=(x:number,y:number)=>`${x} ${y} 3 0 0 1 0`;
  const color=new T.Color().setRGB(1,192/255,128/255).convertSRGBToLinear().toArray();
  const source={color,opacity:127/255};
  const sample=(x:number,height:number)=>{
   camera.position.set(x,150,-166);camera.lookAt(0,height,-166);
   water.wavyness=.9;water.update(0,source,texture,0,camera.position);
   renderer.render(scene,camera);
   const gl=renderer.getContext(),pixel=new Uint8Array(4);
   gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);return Array.from(pixel.slice(0,3));
  };
  water.load(`${v(-4,160)} ${v(8,160)} ${v(-4,172)} ${v(8,172)} 1`,'rectangle.dat');
  const near=sample(0,2.179978370666504),fade=sample(42,2.589989185333252);
  water.load(`${v(-4,160)} ${v(8,160)} ${v(-4,172)} 1`,'triangle.dat');
  const triangle=sample(0,2.179978370666504);
  water.dispose();texture.dispose();renderer.dispose();return [near,fade,triangle];
 });
 // Source vertex RGB from iOS 0x10048d5b8 / 0x10048c548, blended over black at alpha 127.
 const captured=[[185,139,93],[175,132,88],[147,110,73]];
 for(let i=0;i<samples.length;i++)for(let channel=0;channel<3;channel++){
  expect(Math.abs(samples[i][channel]-Math.round(captured[i][channel]*127/255))).toBeLessThanOrEqual(1);
 }
 expect(errors).toEqual([]);
});

test('the camera-range patch carries CalculateWavesOnlyForCoordinate displacement on the GPU',async({page})=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});await page.goto('/models.html');
 const result=await page.evaluate(async()=>{
  const tp='/node_modules/three/build/three.module.js',wp='/src/render/LocalWater.ts';const T=await import(tp),{LocalWater}=await import(wp),scene=new T.Scene(),water=new LocalWater(scene);
  const v=(x:number,y:number)=>`${x} ${y} 0 0 0 1 .4`;water.load(`${v(-200,-200)} ${v(200,-200)} ${v(-200,200)} ${v(200,200)} 1`,'water.dat');
  // Edge-on from inside the range: a flat surface is a line, a wavy one covers rows above and below it.
  const camera=new T.PerspectiveCamera(60,1,.1,400);camera.position.set(0,0,40);camera.lookAt(0,0,-40);const renderer=new T.WebGLRenderer();renderer.setSize(128,128);
  const lit=(wavyness:number,timeMs:number)=>{water.wavyness=wavyness;water.update(0,{color:[1,1,1],opacity:1},undefined,timeMs,camera.position);renderer.render(scene,camera);
   const gl=renderer.getContext(),p=new Uint8Array(128*128*4);gl.readPixels(0,0,128,128,gl.RGBA,gl.UNSIGNED_BYTE,p);let n=0;for(let i=0;i<p.length;i+=4)if(p[i]>0)n++;return n;};
  const calm=lit(0,0),wavy=lit(1,0),later=lit(1,1250);water.dispose();renderer.dispose();return {calm,wavy,later};
 });
 expect(result.calm).toBeLessThan(128*3);expect(result.wavy).toBeGreaterThan(128*10);expect(result.later).not.toBe(result.wavy);expect(errors).toEqual([]);
});

test('open ocean renders beyond all four map edges and follows a camera out to sea',async({page})=>{
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));await page.goto('/models.html');
 const result=await page.evaluate(async()=>{
  const tp='/node_modules/three/build/three.module.js',wp='/src/render/LocalWater.ts';
  const T=await import(tp),{LocalWater}=await import(wp),scene=new T.Scene(),water=new LocalWater(scene);
  const camera=new T.PerspectiveCamera(60,1,.1,400),renderer=new T.WebGLRenderer();renderer.setSize(128,128);
  // The authored patch ends at the east edge and is invisible. The ocean must start at that edge.
  const quad=(minX:number,maxX:number,height:number,flag:number)=>
   `${minX} 0 ${height} 0 0 1 0 ${maxX} 0 ${height} 0 0 1 0 ${minX} 50 ${height} 0 0 1 0 ${maxX} 50 ${height} 0 0 1 0 ${flag}`;
  water.load([quad(2980,3000,0,0),quad(3000,3040,1,1)].join('\n'),'water.dat');
  const source={color:[1,1,1],opacity:.5};
  const shot=(x:number,z:number,targetX=x,targetZ=z,area=0)=>{
   camera.position.set(x,100,z);camera.lookAt(targetX,0,targetZ);
   water.update(area,source,undefined,0,camera.position,600);renderer.render(scene,camera);
   const pixel=new Uint8Array(4),gl=renderer.getContext();gl.readPixels(64,64,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
   return pixel[0];
  };
  const results={
   inside:shot(2990,-25),west:shot(-3010,-25),east:shot(3010,-25),north:shot(25,-3010),south:shot(25,3010),
   corner:shot(3010,-3010),inView:shot(2950,-25,3090,-25),farOut:shot(7600,-4800),
   interior:shot(3010,-25,3010,-25,1),areaFive:shot(3010,-25,3010,-25,5),
   gameplay:water.levels.levelNoWaves(7600,4800),
  };
  water.clear();const cleared=shot(3010,-25);water.dispose();renderer.dispose();return {...results,cleared};
 });
 expect(result).toMatchObject({inside:0,interior:0,gameplay:0,cleared:0});
 for(const key of ['west','east','north','south','corner','inView','farOut','areaFive'] as const){
  expect(result[key],key).toBeGreaterThanOrEqual(127);expect(result[key],key).toBeLessThanOrEqual(128);
 }
 expect(errors).toEqual([]);
});

test('the offshore seabed joins the world edge and writes depth beneath the water',async({page})=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});await page.goto('/models.html');
 const samples=await page.evaluate(async()=>{
  const tp='/node_modules/three/build/three.module.js',wp='/src/render/LocalWater.ts';
  const T=await import(tp),{LocalWater}=await import(wp),scene=new T.Scene(),water=new LocalWater(scene);
  const camera=new T.PerspectiveCamera(60,1,.1,400),renderer=new T.WebGLRenderer();renderer.setSize(1,1);
  const texture=new T.DataTexture(new Uint8Array([160,96,32,255]),1,1);texture.needsUpdate=true;
  water.load('0 0 0 0 0 0 0 20 0 0 0 0 0 0 0 20 0 0 0 0 0 20 20 0 0 0 0 0 1','water.dat');
  const shot=(x:number,z:number,{area=0,height=50,opacity=0,raster=true,light=true}={})=>{
   camera.position.set(x,height,z);camera.lookAt(x,-70,z);
   water.update(area,light?{color:[1,1,1],opacity}:undefined,undefined,0,camera.position,600,raster?texture:undefined);
   renderer.render(scene,camera);const gl=renderer.getContext(),pixel=new Uint8Array(4);
   gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);return Array.from(pixel.slice(0,3));
  };
  const result={inside:shot(2979,0),west:shot(-2981,0),east:shot(2981,0),north:shot(0,-2981),south:shot(0,2981),
   corner:shot(2990,-2990),aroundCorner:shot(2979,-2981),offshore:shot(4350,-3170),under:shot(4350,-3170,{height:-90}),
   areaFive:shot(3050,0,{area:5}),interior:shot(3050,0,{area:1}),textureCleared:shot(3050,0,{raster:false}),
   lightingCleared:shot(3050,0,{light:false}),waterAbove:shot(3050,0,{opacity:.5})};
  const mesh=scene.getObjectByName('Offshore seabed'),position=mesh.geometry.getAttribute('position'),uv=mesh.geometry.getAttribute('uv');
  const geometry={height:position.getY(0),tileWidth:position.getX(0)/uv.getX(0),indices:mesh.geometry.drawRange.count};
  const object=new T.Mesh(new T.BoxGeometry(10,1,10),new T.MeshBasicMaterial({color:0x00ff00}));
  object.position.set(3050,-60,0);scene.add(object);const foreground=shot(3050,0);object.position.y=-80;const background=shot(3050,0);
  const gameplayWater=water.levels.levelNoWaves(3050,0);
  scene.remove(object);
  water.clear();const cleared=shot(3050,0);water.dispose();texture.dispose();renderer.dispose();object.geometry.dispose();object.material.dispose();
  return {...result,geometry,foreground,background,cleared,gameplayWater};
 });
 for(const key of ['inside','interior','textureCleared','lightingCleared','cleared'] as const)expect(samples[key],key).toEqual([0,0,0]);
 for(const key of ['west','east','north','south','corner','aroundCorner','offshore','under','areaFive','background'] as const){
  expect(samples[key],key).toEqual([50,30,10]);
 }
 expect(samples.geometry.height).toBe(-70);expect(samples.geometry.tileWidth).toBeCloseTo(62.5,4);
 expect(samples.geometry.indices).toBe(6);expect(samples.foreground).toEqual([0,255,0]);expect(samples.gameplayWater).toBe(0);
 for(const [channel,value] of samples.waterAbove.entries())expect(Math.abs(value-[153,143,133][channel])).toBeLessThanOrEqual(1);
 expect(errors).toEqual([]);
});

test('boat depth keeps water out of the hull while preserving its transparent materials',async({page})=>{
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
 await page.goto('/models.html');
 const pixels=await page.evaluate(async()=>{
  const paths=['/tests/fixtures/native-render-dependencies.ts','/src/render/LocalWater.ts','/src/render/boatWaterDepth.ts'];
  const [{THREE:T},{LocalWater},{attachBoatWaterDepth}]=await Promise.all(paths.map(path=>import(path)));
  const scene=new T.Scene(),water=new LocalWater(scene),camera=new T.OrthographicCamera(-6,6,6,-6,.1,100);
  camera.position.set(0,15,0);camera.up.set(0,0,-1);camera.lookAt(0,0,0);
  const hull=new T.Group();scene.add(hull);
  const deck=new T.Mesh(new T.PlaneGeometry(10,10),new T.MeshBasicMaterial({color:0x00ff00,transparent:true,opacity:.5,depthWrite:false}));
  deck.rotation.x=-Math.PI/2;deck.position.y=-.5;hull.add(deck);
  const renderer=new T.WebGLRenderer();renderer.setSize(120,120);
  const gl=renderer.getContext(),rgba=new Uint8Array(4);
  const sample=(x:number,y:number)=>{gl.readPixels(x,y,1,1,gl.RGBA,gl.UNSIGNED_BYTE,rgba);return Array.from(rgba.slice(0,3));};
  const surface=(height:number)=>{
   const p=(x:number,y:number)=>`${x} ${y} ${height} 0 0 0 0`;
   water.load(`${p(-12,-12)} ${p(12,-12)} ${p(-12,12)} ${p(12,12)} 1`,'water.dat');
  };
  const source={color:[0,0,1],opacity:.5};
  const draw=(detail=false)=>{water.update(0,source,undefined,0,detail?camera.position:undefined);renderer.render(scene,camera);};
  const bow=()=>sample(60,80),stern=()=>sample(60,45),side=()=>sample(84,45);
  let depth:ReturnType<typeof attachBoatWaterDepth>;
  try{
   surface(0);draw();const flooded=bow();
   depth=attachBoatWaterDepth(hull,472);
   draw();const repelled=[bow(),stern(),side()];
   draw(true);const detailed=[bow(),stern(),side()];
   hull.rotation.y=Math.PI/2;draw();const rotated=[bow(),sample(45,60)];
   hull.rotation.y=0;hull.position.y=-1;draw();const submerged=bow();
   hull.position.y=0;hull.visible=false;draw();const hidden=bow();
   hull.visible=true;deck.material.opacity=0;depth.setVisible(false);draw();const faded=bow();
   deck.material.opacity=.5;depth.setVisible(true);draw();const restored=bow();
   depth.dispose();draw();const removed=bow();
   return {flooded,repelled,detailed,rotated,submerged,hidden,faded,restored,removed,gameplayHeight:water.levels.level(0,0)};
  }finally{depth?.dispose();water.dispose();deck.geometry.dispose();deck.material.dispose();renderer.dispose();}
 });
 const near=(actual:number[],expected:number[])=>{for(let c=0;c<3;c++)expect(Math.abs(actual[c]-expected[c])).toBeLessThanOrEqual(1);};
 near(pixels.flooded,[0,64,128]);
 for(const samples of [pixels.repelled,pixels.detailed]){
  near(samples[0],[0,128,0]);
  near(samples[1],[0,128,0]);
  near(samples[2],pixels.flooded);
 }
 near(pixels.rotated[0],pixels.flooded);
 near(pixels.rotated[1],pixels.repelled[0]);
 near(pixels.submerged,pixels.flooded);
 near(pixels.hidden,[0,0,128]);
 near(pixels.faded,pixels.hidden);
 near(pixels.restored,pixels.repelled[0]);
 near(pixels.removed,pixels.flooded);
 expect(pixels.gameplayHeight).toBe(0);
 expect(errors).toEqual([]);
});
