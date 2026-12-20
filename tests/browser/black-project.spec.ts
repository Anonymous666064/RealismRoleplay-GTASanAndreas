import {expect,test} from '@playwright/test';

test('Black Project opens the bunker, flies the mission jetpack, and completes the delivery',async({page})=>{
 test.setTimeout(120000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(()=>localStorage.setItem('web-gta.progress.v1',JSON.stringify({
  version:1,cityUnlocked:3,ownedProperties:[['3411,20245',80000]],
  savedLocation:{x:429,y:2535.52,z:15.54,heading:0,timeMinutes:1260},flyingSkill:600,
  flightSchool:{bestScores:Array(10).fill(85),unlocked:12,selected:12,introduced:true,licenceNoticeShown:true},
  flightSchoolStory:{stage:7,hasStoryMarker:true},
 })));
 await page.goto('/?area=verdant-meadows');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await page.waitForFunction(()=>{
  const g=(window as any).__game,s=g?.state(),m=g?.missionForProfiling();
  return s?.player.grounded&&!s.terrainHold&&s.fadeAlpha===0&&Math.abs(s.player.position.x-429)<2&&
   m?.runtime.active.some(({thread}:any)=>thread.name==='DESERT');
 },undefined,{timeout:30000});
 await page.evaluate(()=>{
  const g=(window as any).__game,{world,globals,game}=g.missionForProfiling().runtime;
  const marker=game.radar.traces[game.radar.index(globals.getUint32(581*4,true))];
  if(!marker)throw new Error('The saved airstrip contact is missing.');
  const {x,y,z}=marker.position,floor=g.groundAt(x,-y,z+4);
  if(floor===null)throw new Error('The airstrip contact has no supporting ground.');
  world.setPedCoordinatesNoOffset(1,x,y,floor);
 });
 await page.waitForFunction(()=>{
  const {active,game}=(window as any).__game.missionForProfiling().runtime;
  return game.cutscene.running&&active.some(({thread}:any)=>thread.name==='MAF4');
 },undefined,{timeout:30000});
 await page.keyboard.press('Enter',{delay:150});
 const skipBriefing=async()=>{
  await page.waitForFunction(()=>{
   const {active}=(window as any).__game.missionForProfiling().runtime;
   return active.some(({thread}:any)=>thread.name==='MAF4'&&thread.sceneSkipIp!==undefined);
  },undefined,{timeout:16000});
  await page.keyboard.press('Enter',{delay:150});
 };
 await skipBriefing();
 await page.waitForFunction(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),s=g.state();
  return m.playerControl&&!s.terrainHold&&s.fadeAlpha===0&&m.runtime.missionLocals.getInt32(164*4,true)===5;
 },undefined,{timeout:15000});

 const waitForLocal=(index:number,value:number)=>page.waitForFunction(({index,value})=>{
  const m=(window as any).__game.missionForProfiling();
  return m.runtime.missionLocals.getInt32(index*4,true)===value;
 },{index,value},{timeout:10000});
 // Stage travel between objectives. The mission owns every trigger, door, pickup, and control handoff.
 const stage=(x:number,y:number,top:number)=>page.evaluate(({x,y,top})=>{
  const g=(window as any).__game,floor=g.groundAt(x,-y,top);
  if(floor===null)throw new Error(`No supporting floor at (${x}, ${y}).`);
  g.missionForProfiling().runtime.world.setPedCoordinatesNoOffset(1,x,y,floor);
  g.turnPlayer(0);
 },{x,y,top});
 await page.evaluate(()=>{
  const g=(window as any).__game;
  g.missionForProfiling().runtime.world.setPedCoordinatesNoOffset(1,204.4,1810.15,20.865);
 });
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return !g.state().terrainHold&&g.surfaceAt(211.604,-1811.091,22.25)?.model==='a51_gatecontrol';
 },undefined,{timeout:15000});
 await stage(211.604,1811.091,22.25);
 await waitForLocal(179,2);
 const leaves=await page.evaluate(()=>{
  const {globals,game}=(window as any).__game.missionForProfiling().runtime;
  return [2667,2668].map(index=>game.objects.at(globals.getInt32(index*4,true)).position.x);
 });
 expect(leaves[0]).toBeCloseTo(219.941,3);
 expect(leaves[1]).toBeCloseTo(207.842,3);

 await stage(213.95,1876.8,16.2);
 await page.keyboard.down('KeyW');
 try{
  await page.waitForFunction(()=>{
   const m=(window as any).__game.missionForProfiling();
   return !m.playerControl&&m.runtime.game.widescreenOn;
  },undefined,{timeout:6500});
 }finally{await page.keyboard.up('KeyW');}
 await skipBriefing();
 await waitForLocal(183,1);
 await stage(212.93,1822.82,7.15);
 await waitForLocal(185,2);
 await stage(246.5,1842.9,9.9);
 await waitForLocal(184,1);
 await stage(285,1824.5,9.9);
 await waitForLocal(184,2);
 await stage(282.4,1869.4,9.25);
 await waitForLocal(184,3);
 await stage(276.57,1856.27,8.7);
 await waitForLocal(186,2);
 await page.keyboard.down('KeyW');
 try{await waitForLocal(186,3);}finally{await page.keyboard.up('KeyW');}
 await stage(267.015,1862.51,9.15);
 await waitForLocal(187,2);

 await stage(268.7,1884.1,-27.5);
 await page.waitForFunction(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),{game,missionLocals}=m.runtime;
  const pack=game.pickups.at(missionLocals.getInt32(144*4,true));
  return pack?.model===370&&pack.collected&&g.state().jetPack?.worn&&m.playerControl&&missionLocals.getInt32(184*4,true)===8;
 },undefined,{timeout:18000});
 await expect(page.getByText('Press SPACE to increase thrust - this will make you ascend.',{exact:true})).toBeVisible();
 await page.keyboard.down('Space');
 try{
  await page.waitForFunction(()=>{
   const g=(window as any).__game,m=g.missionForProfiling();
   return g.sim.player.position.y>17&&m.runtime.missionLocals.getInt32(184*4,true)===9;
  },undefined,{timeout:25000});
 }finally{await page.keyboard.up('Space');}
 await page.evaluate(()=>(window as any).__game.turnPlayer(-Math.PI/2));
 await page.keyboard.down('Space');
 try{await page.waitForFunction(()=>(window as any).__game.sim.player.position.y>68,undefined,{timeout:15000});}
 finally{await page.keyboard.up('Space');}
 await page.keyboard.down('KeyW');
 try{await waitForLocal(184,10);}finally{await page.keyboard.up('KeyW');}

 // Stage the canyon leg after flying clear of the base. The original drop-off trigger runs its own cutscene.
 const drop={x:-791.14,y:2425.33,z:155.7};
 await page.evaluate(({x,y,z})=>{
  (window as any).__game.missionForProfiling().runtime.world.setPedCoordinatesNoOffset(1,x+8,y,z);
 },drop);
 await page.waitForFunction(({x,y})=>{
  const g=(window as any).__game,s=g.state(),region=s.following?.region,m=g.missionForProfiling();
  return !s.terrainHold&&region&&Math.abs(region.x-x)<30&&g.groundAt(x,-y,161)!==null&&m.runtime.missionLocals.getInt32(190*4,true)>=2;
 },drop,{timeout:15000});
 await page.evaluate(({x,y,z})=>{
  const m=(window as any).__game.missionForProfiling(),{missionLocals,world}=m.runtime;
  if(missionLocals.getInt32(190*4,true)===2&&m.playerControl)world.setPedCoordinatesNoOffset(1,x,y,z);
 },drop);
 const result=await page.waitForFunction(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),{game,globals}=m.runtime;
  if(game.missionPassedKey!=='DESERT8'||m.playerOnAMission()||!m.playerControl)return false;
  const pack=game.pickups.at(globals.getInt32(3243*4,true));
  return {alive:g.sim.player.health>0,story:globals.getInt32(593*4,true),completed:game.stats.get(332),
   jetpack:!!g.sim.jetPack,widescreen:game.widescreenOn,samEnabled:game.area51SamSite,money:g.sim.money,
   pack:pack&&{model:pack.model,type:pack.type,collected:pack.collected},
   failed:m.gaveUp,skipped:[...m.skipped.values()].filter((entry:any)=>entry.thread==='MAF4')};
 },undefined,{timeout:30000}).then(handle=>handle.jsonValue());
 expect(result).toEqual({alive:true,story:8,completed:1,jetpack:false,widescreen:false,samEnabled:true,money:0,
  pack:{model:370,type:15,collected:false},failed:[],skipped:[]});
 expect(errors).toEqual([]);
});
