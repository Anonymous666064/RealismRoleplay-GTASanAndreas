import {expect,test} from '@playwright/test';
import {scmOpcode} from '../../src/engine/scmOpcodes';
import {endStoryMission} from './freeRoam';

function opcode(name:string){
 const number=scmOpcode(name);
 return [number&255,number>>8];
}
function block(name:string){
 const text='SHOP';
 return [...opcode(name),14,text.length,...Buffer.from(text)];
}

for(const blocking of [false,true])test(blocking?'LOAD_ALL_MODELS_NOW waits for a standalone animation request':
 'HAS_ANIMATION_LOADED waits for the requested shop animation while the world runs',async({page})=>{
 test.setTimeout(90000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click();
 await endStoryMission(page);
 const request=block('REQUEST_ANIMATION');
 const code=[...request,...(blocking?opcode('LOAD_ALL_MODELS_NOW'):[...opcode('WAIT'),4,0]),
  ...block('HAS_ANIMATION_LOADED'),...opcode('GOTO_IF_FALSE'),1,request.length,0,0,0,
  ...opcode('TERMINATE_THIS_SCRIPT')];
 await page.evaluate(code=>{
  const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime;
  const load=m.world.loadScriptAnimationBlock;
  const probe=g.animProbe={reads:0,tick:g.state().tick,thread:r.start(0,[],{space:new Uint8Array(code)}).thread};
  m.world.loadScriptAnimationBlock=async(name:string)=>{
   if(name.toLowerCase()==='shop'){
    probe.reads++;
    await new Promise<void>(resolve=>{g.allowShop=resolve;});
   }
   return load.call(m.world,name);
  };
 },code);
 const sample=()=>page.evaluate(()=>{
  const g=(window as any).__game,r=g.missionForProfiling().runtime,{reads,thread}=g.animProbe;
  return {reads,failures:g.missionForProfiling().gaveUp.length,tick:g.state().tick,ip:thread.ip,active:r.active.some((slot:any)=>slot.thread===thread),
   loaded:r.game.animBlocks.hasLoaded('shop'),refs:r.game.animBlocks.references('shop')};
 });
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return g.animProbe.reads||g.state().tick>g.animProbe.tick+4;
 });
 const before=await sample();
 console.log('Shop animation',JSON.stringify(before));
 expect(before).toMatchObject({reads:1,active:true,loaded:false,refs:1});
 if(blocking){
  expect(before.ip).toBe(request.length);
  await expect(page.getByText('Loading mission data…',{exact:true})).toBeVisible();
  expect(await sample()).toEqual(before);
 }else{
  await expect.poll(async()=>(await sample()).tick).toBeGreaterThan(before.tick+4);
  expect(await sample()).toMatchObject({reads:1,active:true,loaded:false,refs:1});
 }
 await page.evaluate(()=>(window as any).__game.allowShop());
 await expect.poll(sample).toMatchObject({reads:1,active:false,refs:0,failures:0});
});
