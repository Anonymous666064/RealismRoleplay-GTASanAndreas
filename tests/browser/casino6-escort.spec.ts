import {expect,test} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('CASINO6 escorts Rosenberg through the abattoir and registers the mission pass',async({page},testInfo)=>{
 test.setTimeout(240000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:45000});
 await endStoryMission(page);
 await page.waitForFunction(()=>{
  const scene=(window as any).__game.sceneForProfiling();
  // The opening mission can leave a terrain transfer in flight when the test ends it.
  return scene.area===0&&!scene.terrainPause&&!scene.savedTransfer&&!scene.installingScene&&(!scene.cutscene||scene.cutscene==='none');
 },undefined,{timeout:45000,polling:100});
 await page.evaluate(()=>{
  const game=(window as any).__game,mission=game.missionForProfiling();
  mission.runtime.loadAndLaunchMission(90);
  (window as any).__casinoEscort=()=>{
   const {runtime}=mission,thread=runtime.active.find(({thread}:any)=>thread.name==='CASINO6')?.thread;
   const local=(index:number)=>thread?.locals.getInt32(index*4,true);
   return {game,mission,runtime,thread,local};
  };
 });
 await expect.poll(()=>page.evaluate(()=>{
  const {game,mission,runtime,thread,local}=(window as any).__casinoEscort();
  if(runtime.game.cutscene.running)game.skipCutscene();
  const brief=runtime.game.messages.briefs?.[0]?.key;
  if(!mission.playerControl||brief!=='CAS6_10'||!mission.peds.entity(local(39)))
   return JSON.stringify({command:thread?.currentInstruction?.name,brief,scene:game.sceneForProfiling()});
  // Stage the driving segment at its original entrance. The mission still owns the transition and cutscenes.
  runtime.world.setPedCoordinates(1,967.313,2161.154,10.5);
  runtime.world.setPedCoordinates(local(39),969,2161.154,10.5);
  return 'at the abattoir entrance';
 }),{timeout:60000,intervals:[200,300,450]}).toBe('at the abattoir entrance');
 await page.waitForFunction(()=>{
  const {game,mission,runtime,local}=(window as any).__casinoEscort();
  if(runtime.game.cutscene.running)game.skipCutscene();
  return runtime.game.currentArea===1&&mission.playerControl&&local(41)>=1;
 },undefined,{timeout:45000,polling:100});
 const trace=()=>page.evaluate(()=>{
  const {mission,runtime,local}=(window as any).__casinoEscort(),escort=local(39);
  // Stage the witness fight. The escort then runs the original movement and arrival checks on its own.
  for(let index=53;index<=81;index++){
   const ped=local(index);
   if(ped!==escort&&mission.peds.exists(ped)&&!mission.peds.isDead(ped))runtime.world.killPed(ped);
  }
  const rose=mission.peds.entity(escort),position=rose?.actor.player.position;
  return {phase:local(41),lead:local(287),door:local(204),position:position&&{x:position.x,y:-position.z},order:rose?.order?.kind,
   cleared:[265,266,267].every(index=>local(index)===1),fires:mission.scriptFireCount(),gaveUp:mission.snapshot().gaveUp};
 });
 await expect.poll(async()=>{
  const stage=await trace();
  return stage.phase>=6&&!stage.gaveUp.length?'advanced':JSON.stringify(stage);
 },{timeout:35000,intervals:[200,300,450]}).toBe('advanced');
 await expect.poll(async()=>{
  const stage=await trace();
  return stage.cleared&&stage.fires===0&&!stage.gaveUp.length?'all six fires are out':JSON.stringify(stage);
 },{timeout:20000,intervals:[200,300,450]}).toBe('all six fires are out');
 await page.screenshot({path:testInfo.outputPath('casino6-fires-cleared.png')});
 const standAt=(x:number,y:number)=>page.evaluate(([x,y])=>{
  (window as any).__casinoEscort().runtime.world.setPedCoordinates(1,x,y,1010.031);
 },[x,y]);
 // Cross the first two interior markers. Rosenberg follows the mission's own freezer sequence from here.
 await standAt(945.5,2115);
 await expect.poll(async()=>(await trace()).lead).toBe(1);
 await standAt(945,2122.5);
 await expect.poll(async()=>{
  const stage=await trace();
  return stage.lead===2&&stage.phase===15&&stage.position?.x>=958?'at the freezer':JSON.stringify(stage);
 },{timeout:15000,intervals:[150,250,400]}).toBe('at the freezer');
 await standAt(950.9,2115.2);
 // The open and close branches both read the held button. Release once the opening command sees it.
 await page.keyboard.down('f');
 try{
  await page.waitForFunction(()=>[1,2].includes((window as any).__casinoEscort().local(204)),undefined,{timeout:3000});
 }finally{await page.keyboard.up('f');}
 // Give him space to approach the reader once the switch has been used.
 await standAt(947.5,2116.2);
 await expect.poll(async()=>{
  const stage=await trace();
  return stage.door===3&&stage.phase>=15&&!stage.gaveUp.length?'card reader activated':JSON.stringify(stage);
 },{timeout:30000,intervals:[200,300,450]}).toBe('card reader activated');
 await expect.poll(async()=>{
  const stage=await trace();
  return stage.phase>=17&&!stage.gaveUp.length?'escort through the freezer':JSON.stringify(stage);
 },{timeout:20000,intervals:[200,300,450]}).toBe('escort through the freezer');
 await page.screenshot({path:testInfo.outputPath('casino6-freezer-escort.png')});
 // Advance CJ's markers while Rosenberg takes the mission's own route to the stockroom.
 await standAt(943.5,2144);
 await expect.poll(async()=>{
  const stage=await trace();
  return stage.lead===3&&stage.phase>=19?'ready for the stockroom':JSON.stringify(stage);
 },{timeout:20000,intervals:[200,300,450]}).toBe('ready for the stockroom');
 await standAt(954,2162);
 await expect.poll(async()=>{
  const stage=await trace();
  return stage.lead===4&&stage.phase>=30?'on the stockroom route':JSON.stringify(stage);
 },{timeout:20000,intervals:[200,300,450]}).toBe('on the stockroom route');
 await standAt(963.5,2173.3);
 await expect.poll(async()=>{
  const stage=await trace(),p=stage.position;
  return stage.lead===5&&p&&Math.hypot(p.x-965.223,p.y-2156.294)<.65&&!stage.gaveUp.length?'at the stockroom':JSON.stringify(stage);
 },{timeout:55000,intervals:[200,300,450]}).toBe('at the stockroom');
 await page.screenshot({path:testInfo.outputPath('casino6-stockroom-escort.png')});
 // The script opens the exit and sets local 309 to 3 once both characters
 // are clear. Placing the player at the door center overlaps the wall and
 // collision resolution can push him outside the half-metre trigger.
 await page.waitForFunction(()=>(window as any).__casinoEscort().local(309)===3,undefined,{timeout:10000});
 await page.evaluate(()=>{
  const {world}=(window as any).__casinoEscort().runtime;
  world.setPedCoordinates(1,964.15,2159.02,1010.031);
  world.setCharHeading(1,270);
  world.setCameraBehindPlayer();
 });
 await page.waitForFunction(()=>(window as any).__game.sim.player.grounded,undefined,{timeout:5000});
 await page.keyboard.down('KeyW');
 try{
  await page.waitForFunction(()=>{
   const {game,runtime}=(window as any).__casinoEscort();
   return game.entryExits().active?.enex.name==='ABATOIR'||runtime.game.currentArea===0;
  },undefined,{timeout:8000});
 }finally{await page.keyboard.up('KeyW');}
 // Stage the return drive at the script's drop-off marker.
 await expect.poll(()=>page.evaluate(()=>{
  const {game,mission,runtime,local}=(window as any).__casinoEscort();
  if(runtime.game.currentArea!==0||!mission.playerControl||runtime.game.messages.briefs?.[0]?.key!=='CAS6_G5'){
   const {area,terrainPause,interiorTransfer,player}=game.sceneForProfiling();
   return JSON.stringify({area,terrainPause,interiorTransfer,player,scriptArea:runtime.game.currentArea,
    brief:runtime.game.messages.briefs?.[0]?.key,control:mission.playerControl,gaveUp:mission.snapshot().gaveUp});
  }
  runtime.world.setPedCoordinates(1,2165.185,1692.317,9.82);
  runtime.world.setPedCoordinates(local(39),2167.185,1692.317,9.82);
  return 'outside and ready for the drop-off';
 }),{timeout:30000,intervals:[200,300,450]}).toBe('outside and ready for the drop-off');
 await expect.poll(()=>page.evaluate(()=>{
  const {mission,runtime,thread}=(window as any).__casinoEscort();
  const {gaveUp,skipped}=mission.snapshot();
  return {passed:runtime.game.missionPassedKey,active:!!thread,control:mission.playerControl,gaveUp,
   skippedAttractor:skipped.some((entry:{command:string})=>entry.command==='ADD_PEDTYPE_AS_ATTRACTOR_USER')};
 }),{timeout:45000,intervals:[200,300,450]}).toEqual({passed:'CASINO6',active:false,control:true,gaveUp:[],skippedAttractor:false});
 await page.screenshot({path:testInfo.outputPath('casino6-mission-passed.png')});
 expect(errors).toEqual([]);
});
