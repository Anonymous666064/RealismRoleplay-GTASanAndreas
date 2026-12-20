import {test,expect} from '@playwright/test';

test('the low-light colour filter keeps channels bright across the byte ceiling',async({page})=>{
 await page.goto('/models.html');
 const samples=await page.evaluate(async()=>{
  const [{NativePostEffects},{THREE}]=await Promise.all(['/src/render/NativePostEffects.ts','/tests/fixtures/native-render-dependencies.ts'].map(path=>import(path)));
  const scene=new THREE.Scene(),camera=new THREE.Camera(),renderer=new THREE.WebGLRenderer();
  renderer.setSize(32,32);renderer.setClearColor(0x404040);
  const fx=new NativePostEffects(scene);
  const sample=(value:number)=>{
   fx.update({r:value,g:0,b:0,a:128.75},{r:0,g:value,b:0,a:128.75},{extraMult:0});
   renderer.render(scene,camera);
   const gl=renderer.getContext(),pixel=new Uint8Array(4);
   gl.readPixels(16,16,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
   return {rgb:[...pixel.subarray(0,3)],draws:renderer.info.render.calls,capture:fx.snapshot().captureSize};
  };
  const below=sample(127),above=sample(128);
  fx.dispose();renderer.dispose();
  return {below,above};
 });
 expect(samples.above.rgb).toEqual(samples.below.rgb);
 expect(samples.above).toEqual({rgb:[96,96,64],draws:1,capture:{width:0,height:0}});
});

// CPostEffects::ColourFilter: the timecycle's post-effect colours brighten and tint the whole frame additively.
test('the timecycle post-effect colours filter the frame; the goggles grey the filter to 64',async({page})=>{
 test.setTimeout(180000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 const state=()=>page.evaluate(()=>(window as any).__game.state());
 await expect.poll(async()=>(await state()).player.grounded,{timeout:60000}).toBe(true);
 await page.waitForTimeout(1500);
 const s=await state();
 expect(s.colourFilter.enabled).toBe(true);expect(s.colourFilter.visible).toBe(true);
 expect(Math.max(...s.colourFilter.factor)).toBeGreaterThan(0);expect(Math.max(...s.colourFilter.factor)).toBeLessThanOrEqual(1);
 expect(s.colourFilter.extraMult).toBeGreaterThan(0);expect(s.colourFilter.extraMult).toBeLessThanOrEqual(.35);
 // The frame with the quad against without it: pixels only gain, never lose, and most of the screen changes.
 const probe=await page.evaluate(()=>(window as any).__game.colourFilterPixelProbe());
 expect(probe.visible).toBe(true);expect(probe.darkened).toBe(0);expect(probe.changed/probe.pixels).toBeGreaterThan(.5);
 expect(Math.max(...probe.meanGain)).toBeGreaterThan(2);
 // Scaled in place (no copy of the frame), the filter draws what the native passes over the copy do, to a channel
 // step's rounding.
 const paths=await page.evaluate(()=>(window as any).__game.colourFilterPathProbe());
 expect(paths).not.toBeNull();expect(paths.max).toBeLessThanOrEqual(1);
 console.log('PATHS '+JSON.stringify(paths));
 // m_bColorEnable off: the quad goes.
 expect(await page.evaluate(()=>(window as any).__game.setColourFilter(false))).toBe(false);
 await page.waitForTimeout(300);expect((await state()).colourFilter.visible).toBe(false);
 await page.evaluate(()=>(window as any).__game.setColourFilter(true));
 await page.screenshot({path:'artifacts/native-colour-filter.png'});
 expect(errors).toEqual([]);
 console.log(JSON.stringify({filter:s.colourFilter,probe}));
});
