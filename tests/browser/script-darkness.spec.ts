import {test,expect,type Page} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('mission darkness scales the grade before bright pixels clip',async({page})=>{
 await page.goto('/models.html');
 const result=await page.evaluate(async()=>{
  const [{NativePostEffects},{THREE}]=await Promise.all(['/src/render/NativePostEffects.ts','/tests/fixtures/native-render-dependencies.ts'].map(path=>import(path)));
  const scene=new THREE.Scene(),camera=new THREE.Camera(),renderer=new THREE.WebGLRenderer();
  renderer.setSize(64,48);renderer.setClearColor(0x606428);
  const fx=new NativePostEffects(scene,()=>.5);
  const pass1={r:255,g:255,b:0,a:255},pass2={r:255,g:128,b:0,a:255};
  const capture=scene.getObjectByName('Native front buffer capture')!;
  const sample=()=>{
   renderer.render(scene,camera);
   const gl=renderer.getContext(),pixel=new Uint8Array(4);
   gl.readPixels(32,24,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
   return {rgb:[...pixel.subarray(0,3)],draws:renderer.info.render.calls,copied:capture.visible};
  };
  function draw(alpha:number,options:{underwaterness?:number;vision?:'nightvision';timeStep?:number}={}){
   fx.scriptDarknessFilterSwitch(true,alpha);fx.update(pass1,pass2,options);
   return sample();
  }
  const heist=draw(-1),withoutGrade=fx.drawWithoutColourFilter(sample),paths=fx.drawBothColourFilterPaths(sample);
  const finale=draw(100),blackout=draw(255);
  fx.scaleInPlace=false;const fallback=draw(-1);fx.scaleInPlace=true;
  const underwater=draw(-1,{underwaterness:1,timeStep:0});
  const goggles=draw(-1,{vision:'nightvision'}),clearGoggles=draw(0,{vision:'nightvision'});
  fx.dispose();renderer.dispose();
  return {heist,withoutGrade,paths,finale,blackout,fallback,underwater,goggles,clearGoggles};
 });
 for(const [actual,expected] of [[result.heist.rgb,[96,83,13]],[result.finale.rgb,[175,152,24]],[result.fallback.rgb,[96,83,13]],[result.underwater.rgb,[31,32,13]]]){
  for(let i=0;i<3;i++)expect(Math.abs(actual[i]-expected[i])).toBeLessThanOrEqual(1);
 }
 expect(result.heist).toMatchObject({draws:1,copied:false});
 expect(result.withoutGrade).toEqual({rgb:[32,33,13],draws:1,copied:false});
 expect(result.paths).toEqual({current:result.heist,native:result.fallback});
 expect(result.finale).toMatchObject({draws:2,copied:false});
 expect(result.blackout).toMatchObject({rgb:[0,0,0],draws:1,copied:false});
 expect(result.fallback.copied).toBe(true);
 expect(result.goggles.rgb).toEqual(result.clearGoggles.rgb);
});

/** The heist and finale use script darkness. Resurrection's ScriptResetForEffects clears both effects. */
const centre=(page:Page)=>page.evaluate(()=>{const g=(window as any).__game;let sum=0;for(const x of [.3,.5,.7])for(const y of [.4,.6]){const p=g.readPixel(x,y);sum+=p[0]+p[1]+p[2];}return sum/18;});
test('script darkness and heat haze can be switched off and reset on respawn',async({page})=>{
 test.setTimeout(240000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling()?.snapshot()?.started??false),{timeout:60000}).toBe(true);
 await endStoryMission(page);
 const effects=await page.evaluate(async()=>{
  const path='/src/assets/scm.ts',{readScmHeader,decodeScmInstructions}=await import(/* @vite-ignore */ path) as typeof import('../../src/assets/scm');
  const bytes=new Uint8Array(await(await fetch('/play/world/files/scripts/main.scm')).arrayBuffer());
  const {missions}=readScmHeader(bytes);
  const instruction=(index:number,opcode:number,enable:number,alpha?:number)=>{
   const {start,end}=missions[index];
   const match=decodeScmInstructions(bytes,start,end).find(i=>i.opcode===opcode&&i.parameters[0]?.value===enable&&i.parameters[1]?.value===alpha);
   if(!match)throw new Error(`Missing effect command ${opcode.toString(16)} in mission ${index}`);
   return [...bytes.subarray(match.offset,match.end)];
  };
  // HEIST1 uses the default darkness alpha. FINALEB changes the grade during its fire sequence.
  return {darkOn:instruction(96,0x924,1,-1),darkOff:instruction(96,0x924,0,-1),finaleOn:instruction(111,0x924,1,100),finaleOff:instruction(111,0x924,0,120),hazeOn:instruction(111,0x8fd,1),hazeOff:instruction(111,0x8fd,0)};
 });
 const runEffects=(...instructions:number[][])=>page.evaluate(instructions=>{
  const g=(window as any).__game,runtime=g.missionForProfiling().runtime;
  runtime.start(0,[],{space:Uint8Array.from([...instructions.flat(),0x4e,0])}).thread.run(g.gameTimeMs(),100,1);
 },instructions);
 const fx=()=>page.evaluate(()=>(window as any).__game.state().postEffects);
 await page.waitForTimeout(1000);
 const plain=await centre(page);
 await runEffects(effects.darkOn,effects.hazeOn);
 await expect.poll(async()=>(await fx()).darkness.visible,{timeout:8000}).toBe(true);
 expect((await fx()).darkness.alpha).toBe(170);expect((await fx()).heatHazeFX).toBe(true);
 await page.waitForTimeout(400);
 // The default transmits a third of the unclipped grade.
 const dark=await centre(page);
 expect(dark).toBeLessThan(plain*.75+2);
 await runEffects(effects.finaleOn);
 await expect.poll(async()=>(await fx()).darkness,{timeout:8000}).toEqual({enabled:true,visible:true,alpha:100});
 await runEffects(effects.finaleOff);
 await expect.poll(async()=>(await fx()).darkness,{timeout:8000}).toEqual({enabled:false,visible:false,alpha:120});
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.setDarknessEffect(true,400));
 await expect.poll(async()=>(await fx()).darkness.alpha,{timeout:8000}).toBe(255);
 await runEffects(effects.darkOff,effects.hazeOff);
 await expect.poll(async()=>(await fx()).darkness.visible,{timeout:8000}).toBe(false);
 expect((await fx()).heatHazeFX).toBe(false);
 await page.waitForTimeout(400);
 expect(Math.abs((await centre(page))-plain)).toBeLessThan(30);
 await runEffects(effects.darkOn,effects.hazeOn);
 await expect.poll(async()=>(await fx()).darkness.visible,{timeout:8000}).toBe(true);
 expect((await fx()).heatHazeFX).toBe(true);
 await page.evaluate(()=>{(window as any).__game.sim.killPlayer();});
 await page.waitForFunction(()=>{const s=(window as any).__game.state();return s.player.health>0&&s.fadeAlpha<.05;},undefined,{timeout:120000});
 expect(await fx()).toMatchObject({darkness:{enabled:false,visible:false},heatHazeFX:false});
 expect(errors).toEqual([]);
});
