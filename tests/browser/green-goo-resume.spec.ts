import {expect,test} from '@playwright/test';

test('Green Goo restores the phone call and completes the train delivery after a reload',async({page})=>{
 test.setTimeout(180000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(()=>{
  if(localStorage.getItem('web-gta.progress.v1'))return;
  localStorage.setItem('web-gta.progress.v1',JSON.stringify({
   version:1,cityUnlocked:3,ownedProperties:[['3411,20245',80000]],
   savedLocation:{x:429,y:2535.52,z:15.54,heading:0,timeMinutes:720},flyingSkill:600,
   flightSchool:{bestScores:Array(10).fill(85),unlocked:12,selected:12,introduced:true,licenceNoticeShown:true},
   flightSchoolStory:{stage:8,hasStoryMarker:false},
  }));
 });
 const enterWorld=async(expectDesertThread=true)=>{
  await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
  await page.waitForFunction(expectDesertThread=>{
   const g=(window as any).__game,s=g?.state(),m=g?.missionForProfiling();
   return m&&s?.player.grounded&&!s.terrainHold&&s.fadeAlpha===0&&Math.abs(s.player.position.x-429)<2&&
    m.runtime.active.some(({thread}:any)=>thread.name==='DESERT')===expectDesertThread;
  },expectDesertThread,{timeout:30000});
 };
 await page.goto('/?area=verdant-meadows');
 await enterWorld();
 const contact=()=>page.evaluate(()=>{
  const m=(window as any).__game.missionForProfiling(),{globals,game}=m.runtime;
  return {answered:globals.getInt32(1389*4,true),marker:game.radar.index(globals.getUint32(581*4,true))>=0};
 });
 const waitForPhone=(call:number)=>page.waitForFunction(call=>{
  const globals=(window as any).__game?.missionForProfiling()?.runtime.globals;
  return globals?.getInt32(1412*4,true)===call&&globals.getInt32(15*4,true)===1&&globals.getInt32(1409*4,true)>0;
 },call,{timeout:42000});
 expect(await contact()).toEqual({answered:0,marker:false});
 await waitForPhone(17);
 await page.keyboard.press('Tab',{delay:180});
 await expect.poll(contact,{timeout:28000}).toEqual({answered:1,marker:true});
 const saved=await page.evaluate(()=>{
  window.dispatchEvent(new Event('pagehide'));
  return JSON.parse(localStorage.getItem('web-gta.progress.v1')!).flightSchoolStory;
 });
 expect(saved).toEqual({stage:8,hasStoryMarker:true});
 await page.reload();
 await enterWorld();
 expect(await contact()).toEqual({answered:1,marker:true});
 await page.evaluate(()=>{
  const g=(window as any).__game,{world,globals,game}=g.missionForProfiling().runtime;
  const marker=game.radar.traces[game.radar.index(globals.getUint32(581*4,true))];
  const {x,y,z}=marker.position,floor=g.groundAt(x,-y,z+4);
  if(floor===null)throw new Error('The Green Goo contact has no supporting ground.');
  world.setPedCoordinatesNoOffset(1,x,y,floor);
 });
 await page.waitForFunction(()=>{
  const {active,game}=(window as any).__game.missionForProfiling().runtime;
  return game.cutscene.running&&active.some(({thread}:any)=>thread.name==='DES10');
 },undefined,{timeout:20000});
 await page.keyboard.press('Enter',{delay:150});
 await page.waitForFunction(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),s=g.state();
  const engine=m.vehicles.entity(m.runtime.missionLocals.getInt32(58*4,true));
  return s.jetPack?.worn&&s.fadeAlpha===0&&m.playerControl&&engine?.modelId===537;
 },undefined,{timeout:22000});
 const train=()=>page.evaluate(()=>{
  const m=(window as any).__game.missionForProfiling(),{world,missionLocals}=m.runtime;
  return world.vehiclePosition(missionLocals.getInt32(58*4,true));
 });
 const start=await train();
 await expect.poll(async()=>{
  const current=await train();return Math.hypot(current.x-start.x,current.y-start.y);
 },{timeout:12000}).toBeGreaterThan(.5);
 await page.keyboard.down('Space');
 try{
  await page.waitForFunction(()=>{
   const g=(window as any).__game;
   return g.sim.player.position.y>22&&g.state().jetPack?.worn;
  },undefined,{timeout:12000});
 }finally{await page.keyboard.up('Space');}

 // Stage the long flights. Use the equipped gun's normal ray and damage path against the moving crates.
 const stageNearCrate=(index:number)=>page.evaluate(index=>{
  const g=(window as any).__game,{world,game,missionLocals}=g.missionForProfiling().runtime;
  const {position:p}=game.objects.at(missionLocals.getInt32((78+index)*4,true));
  world.setPedCoordinatesNoOffset(1,p.x-1,p.y+2,p.z+8);
 },index);
 for(let index=0;index<3;index++){
  await stageNearCrate(index);
  await expect.poll(()=>page.evaluate(index=>{
   const g=(window as any).__game,m=g.missionForProfiling(),{world,game,missionLocals}=m.runtime;
   if(missionLocals.getInt32((104+index)*4,true)>=2)return true;
   const handle=missionLocals.getInt32((78+index)*4,true);
   const o=game.objects.at(handle),p=o.position,player=g.sim.player.position,s=g.state(),region=s.following?.region;
   if(s.terrainHold||!region||Math.hypot(p.x-region.x,p.y-region.y)>120||!g.scriptObjectViews()?.bodyOf(handle))return false;
   const from={x:player.x,y:player.y+1.3,z:player.z},to={x:p.x,y:p.z+.5,z:-p.y};
   const range=Math.hypot(to.x-from.x,to.y-from.y,to.z-from.z);
   if(range>18||player.y<p.z+3){
    world.setPedCoordinatesNoOffset(1,p.x-1,p.y+2,p.z+8);
   }else if(g.rayBetween(from,to)?.scriptObject===handle){
    g.fireAt(to.x,to.y,to.z);
   }
   return false;
  },index),{timeout:18000,intervals:[120,140]}).toBe(true);
 }
 await page.waitForFunction(()=>{
  const {game,missionLocals}=((window as any).__game).missionForProfiling().runtime;
  // The final crate is replaced with the sample, and the script turns that object's collision off.
  const sample=game.objects.at(missionLocals.getInt32(80*4,true));
  return missionLocals.getInt32(108*4,true)===3&&sample.model==='GREEN_GLOOP'&&!sample.usesCollision;
 });
 await page.evaluate(()=>{
  const {world,game,missionLocals}=((window as any).__game).missionForProfiling().runtime;
  const {x,y,z}=game.objects.at(missionLocals.getInt32(80*4,true)).position;
  world.setPedCoordinatesNoOffset(1,x,y,z);
 });
 await page.waitForFunction(()=>((window as any).__game).missionForProfiling().runtime.missionLocals.getInt32(35*4,true)===1);
 const delivery={x:408.738,y:2515.838,z:15.492};
 await page.evaluate(({x,y,z})=>{
  const g=(window as any).__game;
  g.missionForProfiling().runtime.world.setPedCoordinatesNoOffset(1,x,y,z);
 },delivery);
 await page.waitForFunction(()=>{
  const {cutscene}=((window as any).__game).missionForProfiling().runtime.game;
  return cutscene.name?.toUpperCase()==='DES_10B'&&cutscene.running;
 },undefined,{timeout:24000});
 await page.keyboard.press('Enter',{delay:150});
 await page.waitForFunction(()=>{
  const m=((window as any).__game).missionForProfiling();
  return m.runtime.game.missionPassedKey==='DESER10'&&!m.playerOnAMission()&&m.playerControl;
 },undefined,{timeout:38000});
 const result=await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),{globals,game,missionLocals}=m.runtime;
  const pack=game.pickups.at(missionLocals.getInt32(112*4,true));
  const revenue=game.pickups.at(globals.getInt32(7512*4,true));
  return {stage:globals.getInt32(593*4,true),completed:game.stats.get(333),money:g.sim.money,
   canEnterCar:!game.pads.disabled[0].enterCar,widescreen:game.widescreenOn,
   pack:pack&&{model:pack.model,type:pack.type,collected:pack.collected},
   revenue:revenue&&{model:revenue.model,limit:revenue.price,rate:revenue.moneyPerDay},failed:m.gaveUp,
   skipped:[...m.skipped.values()].filter((entry:any)=>['DES10','MOB_VEG'].includes(entry.thread))};
 });
 expect(result).toEqual({stage:9,completed:1,money:20000,canEnterCar:true,widescreen:false,pack:{model:370,type:15,collected:false},
  revenue:{model:'bigdollar',limit:10000,rate:10000},failed:[],skipped:[]});
 await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
 await page.reload();
 await enterWorld(false);
 const restored=await page.evaluate(()=>{
  const g=(window as any).__game,{globals,game}=g.missionForProfiling().runtime;
  const pack=game.pickups.all.find((p:any)=>p.model===370&&p.position.x===431);
  const revenue=game.pickups.at(globals.getInt32(7512*4,true));
  return {stage:globals.getInt32(593*4,true),completed:game.stats.get(333),money:g.sim.money,
   pack:pack?.type,revenue:revenue?.price};
 });
 expect(restored).toEqual({stage:9,completed:1,money:20000,pack:15,revenue:10000});

 // Meet the other story prerequisites so the original phone thread can offer the later casino mission.
 await page.evaluate(()=>{
  const {globals}=((window as any).__game).missionForProfiling().runtime;
  globals.setInt32(597*4,8,true);
  globals.setInt32(598*4,2,true);
  globals.setInt32(599*4,1,true);
  for(const answered of [1378,1380,1381])globals.setInt32(answered*4,true);
 });
 await waitForPhone(49);
 await page.keyboard.press('Tab',{delay:180});
 await expect.poll(()=>page.evaluate(()=>{
  const {globals,game}=((window as any).__game).missionForProfiling().runtime;
  return {answered:globals.getInt32(1382*4,true),casinoMarker:game.radar.index(globals.getUint32(582*4,true))>=0};
 }),{timeout:28000}).toEqual({answered:1,casinoMarker:true});
 expect(await contact()).toEqual({answered:1,marker:false});
 expect(errors).toEqual([]);
});
