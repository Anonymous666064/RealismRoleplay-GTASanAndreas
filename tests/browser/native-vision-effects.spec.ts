import {test,expect,type Page} from '@playwright/test';
import {endStoryMission} from './freeRoam';

// CPostEffects::NightVision and InfraredVision: the goggles tint the drawn frame (32, 255, 32) and (255, 64, 255) with
// grain, after the colour filter greys its passes to 64.
const centre=(page:Page)=>page.evaluate(()=>{const g=(window as any).__game;const sum=[0,0,0];let n=0;for(const x of [.3,.5,.7])for(const y of [.4,.6]){const p=g.readPixel(x,y);sum[0]+=p[0];sum[1]+=p[1];sum[2]+=p[2];n++;}return sum.map(v=>v/n);});

test('the final infrared pass samples the current frame at both drawing buffer sizes',async({page})=>{
 await page.goto('/models.html');
 const samples=await page.evaluate(async()=>{
  const [{NativePostEffects},{THREE}]=await Promise.all(['/src/render/NativePostEffects.ts','/tests/fixtures/native-render-dependencies.ts'].map(path=>import(path)));
  const scene=new THREE.Scene(),camera=new THREE.Camera(),renderer=new THREE.WebGLRenderer();
  const fx=new NativePostEffects(scene);
  fx.update(undefined,undefined,{vision:'infrared'});
  for(const quad of fx.group.children){
   if(quad.name!=='Native front buffer capture'&&quad.name!=='Native infrared main colour')quad.visible=false;
  }
  function sample(width:number,height:number,colour:number){
   renderer.setSize(width,height);renderer.setClearColor(colour);renderer.render(scene,camera);
   const gl=renderer.getContext(),pixel=new Uint8Array(4);
   gl.readPixels(width>>1,height>>1,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
   return {size:fx.snapshot().captureSize,pixel:[...pixel]};
  }
  const first=sample(64,48,0x400000),resized=sample(96,80,0x200000);
  fx.dispose();renderer.dispose();
  return {first,resized};
 });
 expect(samples.first.size).toEqual({width:64,height:48});
 expect(samples.first.pixel[0]).toBeGreaterThan(64);
 expect(samples.resized.size).toEqual({width:96,height:80});
 expect(samples.resized.pixel[0]).toBeGreaterThan(32);
 expect(samples.resized.pixel[0]).toBeLessThan(samples.first.pixel[0]);
});

test('night vision goggles green the frame and infrared goggles turn it magenta',async({page})=>{
 test.setTimeout(180000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 const state=()=>page.evaluate(()=>(window as any).__game.state());
 await expect.poll(async()=>(await state()).player.grounded,{timeout:60000}).toBe(true);
 await endStoryMission(page);
 await page.waitForTimeout(1000);
 const plain=await centre(page);
 for(const [id,mode] of [[44,'nightvision'],[45,'infrared']] as const){
  await page.evaluate(id=>{const g=(window as any).__game;g.weapons().inventory.give(id,1);g.weapons().inventory.select(id);},id);
  await page.waitForTimeout(300);
  const p=(await state()).player.position;
  expect(await page.evaluate(({x,y,z})=>(window as any).__game.fireAt(x,y+1.5,z-10),p)).toBe(true);
  await expect.poll(async()=>(await state()).postEffects.vision,{timeout:8000}).toBe(mode);
  await page.waitForTimeout(400);
  const tinted=await centre(page),s=await state();
  // The passes are greyed to 64 before the extra multiplier scales them, so the channels stay equal.
  const pass=s.colourFilter.passes?.[0];expect(pass.r).toBe(pass.g);expect(pass.g).toBe(pass.b);expect(pass.r).toBeGreaterThanOrEqual(64);expect(pass.r).toBeLessThanOrEqual(128);
  if(mode==='nightvision'){expect(tinted[1]).toBeGreaterThan(tinted[0]*2);expect(tinted[1]).toBeGreaterThan(tinted[2]*2);}
  else{expect(tinted[0]).toBeGreaterThan(tinted[1]*1.5);expect(tinted[2]).toBeGreaterThan(tinted[1]*1.2);}
  await page.screenshot({path:`artifacts/native-vision-${mode}.png`});
  // Taking the goggles off (firing again) restores the plain frame.
  expect(await page.evaluate(({x,y,z})=>(window as any).__game.fireAt(x,y+1.5,z-10),p)).toBe(true);
  await expect.poll(async()=>(await state()).postEffects.vision,{timeout:8000}).toBeNull();
  await page.waitForTimeout(400);
  const restored=await centre(page);
  expect(Math.abs(restored[1]-plain[1])).toBeLessThan(40);
 }
 expect(errors).toEqual([]);
});
