import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('seated BMX gestures keep the rider upright over the saddle',async({page})=>{
 test.setTimeout(90000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 const ids=await page.evaluate(()=>{
  const m=(window as any).__game.missionForProfiling(),p=m.runtime.world.pedPosition(1);
  return {bike:m.vehicles.create(481,{...p,x:p.x+4},0),ped:m.peds.create(4,'RYDER',{...p,x:p.x+5})};
 });
 await page.waitForFunction(({bike,ped})=>{
  const m=(window as any).__game.missionForProfiling();
  return !!m.vehicles.entity(bike)&&!!m.peds.entity(ped);
 },ids);
 await page.evaluate(({bike,ped})=>(window as any).__game.missionForProfiling().runtime.world.warpPedIntoCar(ped,bike),ids);
 const read=()=>page.evaluate(({bike,ped})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),b=m.vehicles.entity(bike);
  const view=g.occupants().views.get('script:'+b.body.handle+':driver')?.view;
  if(!view?.inVehiclePose)return;
  const point=(i:number)=>b.root.worldToLocal(view.bonePosition(i));
  const head=point(5),hips=point(1),foot=point(43);
  return {clip:view.snapshot().vehicleClip,head:head.y-hips.y,foot:foot.y-hips.y,
   hands:[...point(24).toArray(),...point(34).toArray()],seated:m.runtime.world.pedVehicle(ped)===bike};
 },ids);
 await expect.poll(async()=>(await read())?.seated).toBe(true);
 const resting=await read();
 // INTRO1 uses these upper-body clips in the chase and the conversation at home.
 // The renderer must keep the lower body seated while still moving the arms.
 for(const name of ['BMX_IDLELOOP_02','BMX_TALKLEFT_LOOP','BMX_IDLELOOP_01','BMX_TALKRIGHT_LOOP','BMX_COMEON']){
  await page.evaluate(({ped,name})=>{
   const m=(window as any).__game.missionForProfiling();
   m.runtime.world.givePedScriptedTask(ped,{kind:'playAnim',animationName:name,animationFile:'MISC',blendSpeed:4,loop:true,lockX:false,lockY:false,keepLastFrame:false,time:-1,interruptable:true},0x0605);
  },{ped:ids.ped,name});
  await expect.poll(async()=>(await read())?.clip).toBe(name.toLowerCase());
  const r=await read();
  expect(r?.seated).toBe(true);
  expect.soft(r?.head,name).toBeGreaterThan(.25);
  expect.soft(r?.foot,name).toBeLessThan(-.2);
  if(name==='BMX_COMEON'){
   await expect.poll(async()=>{
    const pose=await read();
    if(pose?.clip!=='bmx_comeon')return 0;
    return Math.hypot(...pose.hands.map((v:number,i:number)=>v-resting!.hands[i]));
   }).toBeGreaterThan(.15);
  }
 }
});
