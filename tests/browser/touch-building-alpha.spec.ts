import {test,expect,type Page} from '@playwright/test';
import {endStoryMission} from './freeRoam';
/** Buildings' alpha: two passes on the desktop (SkyGFX's PS2 dual pass), one on a touch screen, as the mobile ports'
 * shaders alpha-test with a single discard. Around Grove Street the second pass is a sixth of a frame's draws. */
const frameDraws=async(page:Page,touch:boolean)=>{
 await page.goto(touch?'/?touch=1':'/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});
 await endStoryMission(page);
 // Facing up Grove Street, where the trees, fences and palms are cut out by their alpha.
 await page.evaluate(()=>{const r=(window as any).__game.render();r.yaw=1.6;});
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.state().visibleImportedInstances as number),{timeout:30000}).toBeGreaterThan(100);
 await page.waitForTimeout(2000);
 return page.evaluate(()=>new Promise<{all:number;second:number;cutOut:number}>((resolve,reject)=>{
  const view=(window as any).__game.render(),gl=view.renderer,render=gl.render,draw=gl.renderBufferDirect;
  const deadline=window.setTimeout(()=>{gl.render=render;reject(new Error('The world renderer did not draw a frame.'));},5000);
  gl.render=function(scene:unknown,camera:unknown){
   if(scene!==view.scene||camera!==view.camera)return render.call(this,scene,camera);
   window.clearTimeout(deadline);gl.render=render;
   let all=0,second=0,cutOut=0;
   gl.renderBufferDirect=function(_c:unknown,_s:unknown,_g:unknown,material:any){
    all++;
    if(material.userData?.nativeDualHigh)second++;
    else if(material.transparent&&material.alphaTest>0&&material.depthWrite)cutOut++;
    return draw.apply(this,arguments as any);
   };
   try{render.call(this,scene,camera);resolve({all,second,cutOut});}
   catch(error){reject(error);throw error;}
   finally{gl.renderBufferDirect=draw;}
  };
 }));
};
test.describe('desktop',()=>{
 test('the desktop draws buildings\' alpha in two passes',async({page})=>{
  test.setTimeout(180000);const draws=await frameDraws(page,false);
  expect(draws.second,JSON.stringify(draws)).toBeGreaterThan(20);
 });
});
test.describe('touch',()=>{
 test.use({hasTouch:true,viewport:{width:844,height:390}});
 test('a phone draws buildings\' alpha in one pass, cut out by the alpha test',async({page})=>{
  test.setTimeout(180000);const draws=await frameDraws(page,true);
  expect(draws.second,JSON.stringify(draws)).toBe(0);expect(draws.cutOut).toBeGreaterThan(20);
 });
});
