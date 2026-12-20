import {missionReferences,checkAlignment} from '../missionAlignment';
import {inspectHead} from './inspectHead';
import {test,expect} from '@playwright/test';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {dirname} from 'node:path';
import {endStoryMission} from './freeRoam';
import {launchIntro1AtJohnsonHouse,rideTutorialToJohnsonHouse,skipPrologueScene} from './introTutorial';
import {deniseLowerHall,denisePortalApproach,expectedRyderBalance,missionBotTick} from './missionBot';
import {smoke3RailEndY,smoke3RailKeys,smoke3RoadHandoff,type RailChaseSample} from './smoke3RailChase';
import {sweepLiteralDestination,sweepEntranceForDestination} from './missionSweepTargets';
import {ryder3CargoAim} from './ryder3CargoAim';
/* Stage 2 of the porting pipeline (scripts/port/pipeline.mjs): launch missions headless, one after another, and
 * record how far each gets and why it stops. Skipped unless a mission list or a strict replay is requested:
 *
 *   SWEEP=11,12,13 SWEEP_SECONDS=120 npx playwright test tests/browser/mission-sweep.spec.ts --project=parallel
 *   SWEEP=story ...   every mission in the census's launch order (docs/port/census.json)
 *   SWEEP_VERIFY_SWEET4=1 ...   require the actual SWEET_4 pass and its exact rewards
 *   SWEEP_VERIFY_EARLY_SWEET_CHAIN=1 ...   replay INTRO2 and SWEET1 on one page through the original SWEET contact
 *   SWEEP_VERIFY_SWEET2=1 ...   require the actual SWEET_2 pass and its exact rewards
 *   SWEEP_VERIFY_SWEET3=1 ...   take the road east before the two drop-offs and require the actual SWEET_3 pass
 *   SWEEP_VERIFY_SWEET1=1 ...   require the actual SWEET_1 pass and its exact rewards
 *   SWEEP_VERIFY_SWEET6=1 ...   require a completed lowrider round, the SWEET_6 pass and its payout
 *   SWEEP_FRESH_INTRO1=1 ...    mount the prologue BMX and start INTRO1 through MAIN without staging the chase
 *   SWEEP_TUTORIAL_KEYBOARD=1 ... also walk and ride to the Johnson house without positioning CJ
 *   SWEEP_INTRO1_KEYBOARD=1 ... ride the first INTRO1 chase leg with held keyboard input
 *   SWEEP_INTRO1_WIDE_TURN=1 ... take a later, wider line past the first chase's Voodoo contact
 *   SWEEP_INTRO1_NORTH_ROUTE=1 ... take the parallel street north before the Voodoo contact
 *   SWEEP_INTRO1_NORTH_ROUTE=road-centers ... follow the original nodes around the hillside turn
 *   SWEEP_INTRO1_PEDAL_TAPS=1 ... tap the BMX sprint input during the keyboard chase
 *   SWEEP_INTRO1_NORTH_ROUTE=early ... turn north at the earlier area-21 junction
 *   SWEEP_INTRO1_REVERSE=1 ... back the BMX away from sustained blocking contact instead of hopping
 *   SWEEP_STAGE_INTRO1_FIRST=1 ... stage only the first INTRO1 rendezvous in native-state mode
 *   SWEEP_INTRO1_RETURN_ROUTE=1 ... drive the second leg on the original scripted return waypoints
 *   SWEEP_INTRO1_SURFACE_RETURN=1 ... take surface streets instead of the drain on the second leg
 *   SWEEP_INTRO1_FIRST_ROUTE=1 ... drive the first leg on the original scripted outbound waypoints
 *   SWEEP_SWEET3_CREW_ONLY=1 ... leave SWEET3 combat to the scripted crew
 *   SWEEP_VERIFY_SWEET3=1 SWEEP_STAGE_SWEET3_DROPOFFS=1 ... isolate the two returns after the live chase
 *   SWEEP_STAGE_SWEET3_ATTACKERS=1 ... defeat the attackers by fixture before exercising the original returns
 *   SWEEP_VERIFY_INTRO2=1 SWEEP_INTRO2_THREAT_BARBER=1 ... fire inside the barber before buying a haircut
 *   SWEEP_STAGE_SWEET5_RESCUE=1 ... start the rescue near the real fight after the opening call
 *   SWEEP_STAGE_SWEET5_PICKUP=1 ... provide a four-door car at the original pickup after the live fight
 *   SWEEP_STAGE_DRUGS3_DOCKS=1 ... stage only Gray Imports' initial drive, then check the real docks sequence
 *   SWEEP_STAGE_RYDER2_DOCKS=1 ... stage only Ryder2's initial drive to the docks
 *   SWEEP_STAGE_RYDER2_CARGO=1 ... stage original crates at the van to isolate SCM loading and getaway
 *   SWEEP_STAGE_RYDER2_LOCKUP=1 ... stage only the final parking box after driving to the lockup neighborhood
 *   SWEEP_VERIFY_DRUGS3=1 ... require the CRASH_3 pass and its exact rewards; staging is separate
 *   SWEEP_STAGE_CRASH1_PICKUP=1 ... start beside CRASH1's real molotov pickup after its opening scene
 *   SWEEP_STAGE_CRASH1_HOUSE=1 ... also stage the exterior approach after collecting the pickup
 *   SWEEP_REQUIRE_CRASH1_PASS=1 ... require the escape, home arrival and CRASH_1 rewards in block 22
 *   SWEEP_STAGE_LATE_SWEET_TRAVEL=1 ... stage SWEET6/SWEET7's final outbound drive after the garage or recruitment
 *   SWEEP_LOWRIDER_INPUT=1 ... accept the default wager and use the numpad on LOWGAME's cues
 *   SWEEP_VERIFY_SMOKE3=1 ...   require the actual SMOKE_3 pass and its exact rewards
 *   SWEEP=24 SWEEP_NATIVE_STATE=1 SWEEP_REQUIRE_RYDER1_PASS=1 SWEEP_SECONDS=445 ... require the burglary pass
 *   SWEEP=25 SWEEP_NATIVE_STATE=1 SWEEP_REQUIRE_RYDER3_CARGO=1 SWEEP_SECONDS=440 ... require ten physical catches
 *
 * Each mission is started as MAIN would start it (LOAD_AND_LAUNCH_MISSION_INTERNAL) from free roam at Grove Street.
 * An autopilot stands in for the player where it can: while the mission thread waits in a loop on a locate or
 * area test with literal coordinates, CJ is put at the point, and while it waits for him in a car it names he is
 * put in it; he is kept alive and unwanted; a cutscene that plays is skipped as the player's skip button would. It cannot drive a chase, win a fight or pick a menu item, so a mission it cannot finish is reported with
 * the instruction it was waiting on. What the report proves is where the port stops a mission (a command it gave up
 * on, a thread error, a page error), not that a mission plays as the original does.
 *
 * SWEEP_PLAYER_ONLY=1 moves nobody but CJ (and what he rides): the mission's own characters have to get where the
 * script sends them by themselves, as they must for a player. Moving them along with CJ hides a homie who never
 * rides or drives to the point, which is what leaves a mission unfinishable in play. */
const earlySweetChain=process.env.SWEEP_VERIFY_EARLY_SWEET_CHAIN==='1';
const reloadSweet1=earlySweetChain&&process.env.SWEEP_SAVE_SWEET1==='1';
const verifyIntro2=earlySweetChain||process.env.SWEEP_VERIFY_INTRO2==='1';
const reloadIntro2=verifyIntro2&&!earlySweetChain&&process.env.SWEEP_SAVE_INTRO2==='1';
const intro2LeaveBarber=!earlySweetChain&&verifyIntro2&&process.env.SWEEP_INTRO2_LEAVE_BARBER==='1';
const intro2ThreatBarber=!earlySweetChain&&verifyIntro2&&process.env.SWEEP_INTRO2_THREAT_BARBER==='1';
const verifySweet4=process.env.SWEEP_VERIFY_SWEET4==='1'&&!verifyIntro2;
const verifySmoke3=process.env.SWEEP_VERIFY_SMOKE3==='1'&&!verifyIntro2&&!verifySweet4;
const verifySweet2=process.env.SWEEP_VERIFY_SWEET2==='1'&&!verifyIntro2&&!verifySweet4&&!verifySmoke3;
const verifySweet1=earlySweetChain||process.env.SWEEP_VERIFY_SWEET1==='1'&&!verifyIntro2&&!verifySweet4&&!verifySmoke3&&!verifySweet2;
const verifySweet3=process.env.SWEEP_VERIFY_SWEET3==='1'&&!verifyIntro2&&!verifySweet4&&!verifySmoke3&&!verifySweet2&&!verifySweet1;
const stageSweet3Dropoffs=verifySweet3&&process.env.SWEEP_STAGE_SWEET3_DROPOFFS==='1';
const stageSweet3Attackers=verifySweet3&&process.env.SWEEP_STAGE_SWEET3_ATTACKERS==='1';
const verifySweet6=process.env.SWEEP_VERIFY_SWEET6==='1'&&!verifyIntro2&&!verifySweet4&&!verifySmoke3&&!verifySweet2&&!verifySweet1&&!verifySweet3;
const verifyDrugs3=process.env.SWEEP_VERIFY_DRUGS3==='1'&&!verifyIntro2&&!verifySweet4&&!verifySmoke3&&!verifySweet2&&!verifySweet1&&!verifySweet3&&!verifySweet6;
/** SWEEP_NATIVE_STATE=1: use the objective bot without the sweep's health, wanted or locate overrides. */
const freshIntro1=process.env.SWEEP_FRESH_INTRO1==='1';
const keyboardTutorial=freshIntro1&&process.env.SWEEP_TUTORIAL_KEYBOARD==='1';
const requireSweet1bPass=process.env.SWEEP_REQUIRE_SWEET1B_PASS==='1';
const nativeState=freshIntro1||verifyIntro2||verifySweet4||verifySmoke3||verifySweet2||verifySweet1||verifySweet3||verifySweet6||verifyDrugs3||requireSweet1bPass||process.env.SWEEP_NATIVE_STATE==='1';
const watchRyderExit=requireSweet1bPass||process.env.SWEEP_TRACE_RYDER_EXIT==='1';
const intro1Keyboard=process.env.SWEEP_INTRO1_KEYBOARD==='1';
const intro1PedalTaps=process.env.SWEEP_INTRO1_PEDAL_TAPS==='1';
const intro1WideTurn=process.env.SWEEP_INTRO1_WIDE_TURN==='1';
const northRoute=process.env.SWEEP_INTRO1_NORTH_ROUTE;
const intro1NorthRoute=northRoute==='early'||northRoute==='road-centers'?northRoute:northRoute==='1'?'late':undefined;
const intro1SouthRoute=process.env.SWEEP_INTRO1_SOUTH_ROUTE==='1';
const intro1Reverse=process.env.SWEEP_INTRO1_REVERSE==='1';
const stageIntro1First=process.env.SWEEP_STAGE_INTRO1_FIRST==='1'&&nativeState;
const intro1SurfaceReturn=process.env.SWEEP_INTRO1_SURFACE_RETURN==='1'&&nativeState;
const intro1ReturnRoute=(process.env.SWEEP_INTRO1_RETURN_ROUTE==='1'||intro1SurfaceReturn)&&nativeState;
const intro1FirstRoute=process.env.SWEEP_INTRO1_FIRST_ROUTE==='1'&&nativeState;
const sweet3CrewOnly=process.env.SWEEP_SWEET3_CREW_ONLY==='1';
const stageCrash1Pickup=process.env.SWEEP_STAGE_CRASH1_PICKUP==='1';
const stageCrash1House=process.env.SWEEP_STAGE_CRASH1_HOUSE==='1';
const requireCrash1Pass=process.env.SWEEP_REQUIRE_CRASH1_PASS==='1';
const stageSweet5Rescue=process.env.SWEEP_STAGE_SWEET5_RESCUE==='1';
const stageSweet5Pickup=nativeState&&process.env.SWEEP_STAGE_SWEET5_PICKUP==='1';
const stageLateSweetTravel=process.env.SWEEP_STAGE_LATE_SWEET_TRAVEL==='1';
const stageDrugs3Docks=process.env.SWEEP_STAGE_DRUGS3_DOCKS==='1';
const stageRyder2Docks=nativeState&&process.env.SWEEP_STAGE_RYDER2_DOCKS==='1';
const stageRyder2Cargo=nativeState&&process.env.SWEEP_STAGE_RYDER2_CARGO==='1';
const stageRyder2Lockup=nativeState&&process.env.SWEEP_STAGE_RYDER2_LOCKUP==='1';
const lowriderInput=verifySweet6||process.env.SWEEP_LOWRIDER_INPUT==='1';
const watchSweet1Spray=verifySweet1||process.env.SWEEP_TRACE_SWEET1_SPRAY==='1';
const verifyAlignment=process.env.SWEEP_VERIFY_ALIGNMENT==='1';
const skipCutscenes=!verifyAlignment&&process.env.SWEEP_FULL_CUTSCENES!=='1';
/** SWEEP_BOT=1: the objective bot (missionBot.ts) plays from the radar's blips, and the locate autopilot only steps in
 * while no blip asks anything. Implies SWEEP_PLAYER_ONLY. */
const bot=nativeState||!!process.env.SWEEP_BOT;
const playerOnly=bot||!!process.env.SWEEP_PLAYER_ONLY;
/** SWEEP_WATCH=65,66,67: mission locals holding ped handles, logged with the progress line (where each is, what it
 * rides and the drive mission its vehicle runs), to see which NPC is not doing its part. */
const watch=(process.env.SWEEP_WATCH??'').split(',').filter(Boolean);
/** SWEEP_GLOBALS=169,409,676: globals printed with the progress line, with CJ's money (what a shop or a flag the
 * mission waits on holds). */
const globals=(process.env.SWEEP_GLOBALS??'').split(',').filter(Boolean).map(Number);
/** SWEEP_LOCALS=35,204: the mission thread's own integer locals printed with the progress line (its stage counter). */
const localInts=(process.env.SWEEP_LOCALS??'').split(',').filter(Boolean).map(Number);
/** SWEEP_STATS=225=100: stats set before each launch, for a mission that turns a fresh save away (WUZI2 wants lung
 * capacity, stat 225, over 50). */
const stats=(process.env.SWEEP_STATS??'').split(',').filter(Boolean).map(s=>s.split('=').map(Number) as [number,number]);
/** SWEEP_CASH=100 starts a mission with cash from earlier progress for the ordinary respray or shop checks. */
const startCash=process.env.SWEEP_CASH===undefined?(verifySweet6?450:null):Number(process.env.SWEEP_CASH);
/** SWEEP_FLOATS=222,227: the mission thread's float locals, printed the same way. */
const localFloats=(process.env.SWEEP_FLOATS??'').split(',').filter(Boolean).map(Number);
/** SWEEP_TRACE_SWEET4=1: capture the failure predicate, Greenwood damage and the start of the respray route. */
const traceSweet4=verifySweet4||process.env.SWEEP_TRACE_SWEET4==='1';
const sweet4Standoff=verifySweet4||process.env.SWEEP_SWEET4_STANDOFF==='1';
const list=earlySweetChain?'12,13':freshIntro1?'11':verifyIntro2?'12':verifySweet4?'17':verifySmoke3?'29':verifySweet2?'16':verifySweet1?'13':verifySweet3?'15':verifySweet6?'19':verifyDrugs3?'23':process.env.SWEEP??'';
test.skip(!list,'set SWEEP to a mission list to run the mission sweep');
test(earlySweetChain?'INTRO2 and SWEET1 advance the original Sweet contact':intro2ThreatBarber?'INTRO2 fails when the barber is threatened before a haircut':intro2LeaveBarber?'INTRO2 keeps waiting for a haircut after a peaceful departure':verifyIntro2?'INTRO2 buys a haircut and a meal and returns to Grove Street':verifySweet4?'SWEET4 clears the gang, resprays and returns to Grove Street':verifySmoke3?'SMOKE3 clears the train and brings Smoke home':verifySweet2?'SWEET2 takes Smoke home and visits the clothing store':verifySweet1?'SWEET1 paints both tag pairs and returns to Grove Street':verifySweet3?'SWEET3 stops the attackers and completes both drop-offs':verifySweet6?'SWEET6 wins the lowrider competition and pays the wager':'mission sweep',async({page,browser,baseURL})=>{
 // The SWEET4 replay needs time for both the respray and the return trip through traffic.
 const seconds=Number(process.env.SWEEP_SECONDS??(verifySmoke3?750:verifyIntro2||verifySweet4||verifySweet2||verifySweet1||verifySweet3||verifySweet6?720:verifyDrugs3?240:90));
 let ids:number[];
 if(earlySweetChain&&(freshIntro1||stats.length))throw new Error('The early Sweet chain starts at INTRO2 without seeded stats');
 if(freshIntro1&&(stageIntro1First||stats.length||startCash!==null))throw new Error('A fresh INTRO1 replay cannot stage a rendezvous or seed rewards');
 if(list==='story'){
  const census=JSON.parse(readFileSync('docs/port/census.json','utf8'));
  ids=census.missions.map((m:any)=>m.id).filter((id:unknown):id is number=>typeof id==='number'&&id>2);
 }else ids=list.split(',').map(Number).filter(Number.isInteger);
 test.setTimeout(ids.length*(seconds+180)*1000+(keyboardTutorial?120000:0));
 const errors:string[]=[];
 const terrainWarnings:{sample:number;message:string}[]=[];
 let lastSample=0;
 const intro1State=()=>page.evaluate(()=>{
  const m=(window as any).__game.missionForProfiling(),r=m.runtime;
  return {cash:r.game.money,passes:r.game.stats.get(147),respect:r.game.stats.get(224),control:m.playerControl,
   area:r.game.currentArea,wanted:r.game.wanted.level,missionRunning:r.game.alreadyRunningAMissionScript,
   storyStage:r.globals.getInt32(448*4,true)};
 });
 // A direct launch skips INTRO's $350 and INTRO1's story-stage advance. Seed only those entry conditions.
 const intro2State=()=>page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime,{game}=r;
  return {cash:g.sim.money,hairdressing:game.stats.get(31),food:game.stats.get(20),
   passes:game.stats.get(147),respect:game.stats.get(224),control:m.playerControl,area:game.currentArea,missionRunning:game.alreadyRunningAMissionScript,
   storyStage:r.globals.getInt32(448*4,true),sweetContact:r.active.some(({thread}:any)=>thread.name==='SWEET'&&thread.base===0)};
 });
 const sweet4State=()=>page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),{game}=m.runtime;
  return {cash:game.money,resprays:game.stats.get(138),evaded:game.stats.get(132),passes:game.stats.get(147),
   respect:game.stats.get(224),wanted:game.wanted.level,freeResprays:game.freeResprays,control:m.playerControl,
   frozen:g.sim.playerFrozen,missionRunning:game.alreadyRunningAMissionScript};
 });
 const smoke3State=()=>page.evaluate(()=>{
  const m=(window as any).__game.missionForProfiling(),r=m.runtime,{game}=r;
  return {passes:game.stats.get(147),respect:game.stats.get(224),control:m.playerControl,missionRunning:game.alreadyRunningAMissionScript,
   missionFlag:game.onAMissionFlag?new DataView(r.scriptSpace.buffer,r.scriptSpace.byteOffset,r.scriptSpace.byteLength).getInt32(game.onAMissionFlag,true):0};
 });
 const sweetState=()=>page.evaluate(()=>{
  const m=(window as any).__game.missionForProfiling(),r=m.runtime,{game}=r;
  return {cash:game.money,passes:game.stats.get(147),respect:game.stats.get(224),control:m.playerControl,area:game.currentArea,
   missionRunning:game.alreadyRunningAMissionScript,storyStage:r.globals.getInt32(452*4,true),wanted:game.wanted.level,
   lowridersUnlocked:r.globals.getInt32(195*4,true)===1};
 });
 const crashState=()=>page.evaluate(()=>{
  const m=(window as any).__game.missionForProfiling(),r=m.runtime,{game}=r;
  const global=(i:number)=>r.globals.getInt32(i*4,true);
  return {cash:game.money,passes:game.stats.get(147),respect:game.stats.get(224),control:m.playerControl,area:game.currentArea,
   missionRunning:game.alreadyRunningAMissionScript,wanted:game.wanted.level,sweetStage:global(452),
   crashStage:global(456),deniseUnlocked:!!(global(406)&1),protectionPickup:game.pickups.at(global(710))?.position};
 });
 const ryderState=()=>page.evaluate(()=>{
  const m=(window as any).__game.missionForProfiling(),r=m.runtime,{game}=r;
  return {cash:game.money,passes:game.stats.get(147),respect:game.stats.get(224),control:m.playerControl,
   area:game.currentArea,wanted:game.wanted.level,missionRunning:game.alreadyRunningAMissionScript,
   storyStage:r.globals.getInt32(453*4,true),upgradesEnabled:r.globals.getInt32(1519*4,true)===0,
   gangUpgrade:game.stats.get(310)};
 });
 const enterSweetContact=async(id:number,offset:number,name:string)=>{
  await page.evaluate(()=>{
   const w=window as any,r=w.__game.missionForProfiling().runtime;
   const contact=r.active.find(({thread}:any)=>thread.name==='SWEET'&&thread.base===0)?.thread;
   if(!contact)throw new Error('INTRO2 did not leave an active Sweet contact');
   const launch=r.loadAndLaunchMission;
   w.__sweep.sweetContactLaunch=undefined;
   r.loadAndLaunchMission=function(this:typeof r,id:number){
    w.__sweep.sweetContactLaunch={id,offset:contact.currentInstruction.offset};
    this.loadAndLaunchMission=launch;
    return launch.call(this,id);
   };
   const [x,y,z]=[462,463,464].map(i=>r.globals.getFloat32(i*4,true));
   r.world.setPedCoordinates(1,x,y,z);
  });
  await page.waitForFunction(name=>{
   const r=(window as any).__game.missionForProfiling().runtime;
   return r.playerOnAMission()&&r.active.some(({thread}:any)=>thread.name===name&&thread.thisMustBeTheOnlyMissionRunning);
  },name,{timeout:35000});
  const launch=await page.evaluate(()=>(window as any).__sweep.sweetContactLaunch);
  expect(launch).toEqual({id,offset});
  return launch;
 };
 const saveAndReloadAtJohnsonHouse=async(expected:{stage:2|3;passes:number;progress:number;respect:number})=>{
  const shoppingState=()=>page.evaluate(()=>{
   const {clothes,shopping,stats}=(window as any).__game.missionForProfiling().runtime.game;
   return {textures:[...clothes.textureKeys],models:[...clothes.modelKeys],purchased:shopping.purchasedKeys(),
    counters:Object.fromEntries([14,20,30,31,62,66,80,200].map(id=>[id,stats.get(id)]))};
  });
  const purchases=await shoppingState();
  const face=(await inspectHead(page)).face;
  expect(purchases.purchased.length).toBeGreaterThanOrEqual(2);
  expect(purchases.purchased).toContain(purchases.textures[1]);
  expect(purchases.counters[62]).toBeGreaterThanOrEqual(52);
  await page.evaluate(()=>{
   const g=(window as any).__game,r=g.missionForProfiling().runtime;
   if(r.world.pedVehicle(1)>0)r.world.warpPedFromCarToCoord(1,2495.7,-1689,13.5);
   const floor=g.groundAt(2495.33,1690.75,16);
   if(floor===null)throw new Error('Johnson house porch is not loaded');
   g.placePlayer(2495.33,floor,1690.75);
  });
  await page.waitForFunction(()=>{
   const s=(window as any).__game.state();
   return s.lighting.area===3&&s.player.grounded&&!s.entryExits.loading&&s.fadeAlpha===0;
  },undefined,{timeout:45000});
  await page.evaluate(()=>{
   const g=(window as any).__game,r=g.missionForProfiling().runtime;
   const [x,y,z]=[886,904,922].map(i=>r.globals.getFloat32(i*4,true)),floor=g.groundAt(x,-y,z+1);
   if(floor===null)throw new Error('Johnson house save disc has no floor');
   r.world.setPedCoordinatesNoOffset(1,x,y,floor);
  });
  const save=page.getByRole('button',{name:'Save checkpoint',exact:true});
  await save.waitFor({timeout:25000});
  const readClock=()=>page.evaluate(()=>{
   const g=(window as any).__game,{clock,stats}=g.missionForProfiling().runtime.game;
   return {minute:Math.floor(g.sim.timeMinutes),weekDay:clock.currentDay,days:clock.days,month:clock.month,
    passed:stats.get(134),visits:stats.get(136)};
  });
  const beforeClock=await readClock();
  const completedFlags=await page.evaluate(()=>{
   const r=(window as any).__game.missionForProfiling().runtime;
   return [['call19',5388],['call9',5396],['hospitalTutorial',119*4],['stationTutorial',126*4],['chatBack',125*4],
    ['pedalling',21*4],['bikeControls',82*4],['carControls',85*4],['driveByTutorial',83*4],['sprayTutorial',410*4],
    ['phoneSkipTutorial',1418*4]].filter(([,offset])=>r.globals.getInt32(offset,true)===1).map(([name])=>name);
  });
  await save.click();
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('web-gta.progress.v1')!).savedLocation);
  const intro=saved.intro,midnight=beforeClock.minute+360>=1440;
  expect(saved).toMatchObject({timeMinutes:(beforeClock.minute+360)%1440,weekDay:midnight?beforeClock.weekDay%7+1:beforeClock.weekDay,
   calendar:{days:beforeClock.days%31+1,month:beforeClock.days===31?beforeClock.month%12+1:beforeClock.month}});
  const attempts=await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.game.stats.get(146));
  const lastPassed=expected.stage===2?'INTRO_2':'SWEET_1';
  expect(attempts).toBeGreaterThan(0);
  expect(intro).toEqual({tutorial:3,...expected,attempts,lastPassed,...(completedFlags.length?{flags:completedFlags}:{})});
  await page.reload();
  await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
  await page.waitForFunction(()=>{
   const g=(window as any).__game,s=g?.state(),r=g?.missionForProfiling()?.runtime;
   return s?.lighting.area===3&&s.player.grounded&&!s.entryExits.loading&&s.fadeAlpha===0&&
    r?.active.some(({thread}:any)=>thread.name==='SWEET');
  },undefined,{timeout:90000});
  expect(await page.evaluate(()=>{
   const {stats,missionPassedKey}=(window as any).__game.missionForProfiling().runtime.game;
   return {attempts:stats.get(146),lastPassed:missionPassedKey};
  })).toEqual({attempts,lastPassed});
  const afterClock=await readClock();
  console.log('clock checkpoint',JSON.stringify({beforeClock,afterClock}));
  const elapsed=(afterClock.minute-saved.timeMinutes+1440)%1440;
  expect(elapsed).toBeLessThan(15);
  // A midnight immediately after unpausing is distinct from one during the save.
  const rolled=afterClock.minute<saved.timeMinutes;
  expect(afterClock).toMatchObject({passed:beforeClock.passed+Number(midnight)+Number(rolled),
   visits:beforeClock.visits+1,weekDay:rolled?saved.weekDay%7+1:saved.weekDay});
  if(!rolled)expect(afterClock).toMatchObject({month:saved.calendar.month,days:saved.calendar.days});
  await expect.poll(async()=>(await inspectHead(page)).face).toBe(face);
  const restored=await shoppingState();
  console.log('shop checkpoint',JSON.stringify({stage:expected.stage,before:purchases,restored}));
  expect(restored).toEqual(purchases);
 };
 const leaveJohnsonHouse=async()=>{
  await page.evaluate(()=>{
   const g=(window as any).__game,p=g.state().player.position;
   g.placePlayer(2497.5,p.y,1694.5);
  });
  await page.waitForFunction(()=>(window as any).__game.state().entryExits.state===0);
  await page.evaluate(()=>{
   const g=(window as any).__game,floor=g.groundAt(2496.05,1692.73,1016);
   if(floor===null)throw new Error('Johnson house exit floor is not loaded');
   g.placePlayer(2496.05,floor,1692.73);
   (window as any).__sweep={};
  });
  await page.waitForFunction(()=>{
   const s=(window as any).__game.state();
   return s.lighting.area===0&&s.player.grounded&&!s.entryExits.loading&&s.fadeAlpha===0;
  },undefined,{timeout:45000});
 };
 const viewport=page.viewportSize()??undefined;
 const firstPage=page;
 const results:unknown[]=[];
 try{
 for(const [index,id] of ids.entries()){
  const contactLaunch=earlySweetChain&&id===13;
  // Direct launches are independent, not a campaign. Terminating a prior thread leaves its pickups and blips behind.
  if(index&&!contactLaunch){await page.close();page=await browser.newPage({baseURL,viewport});}
  const before=errors.length,warningStart=terrainWarnings.length;
  lastSample=0;
  if(!contactLaunch){
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{
   if(m.type()!=='warning')return;
   const message=m.text().slice(0,300);
   if(message.startsWith('Removed Rapier'))errors.push(message);
   if(message.includes('installed without support confirmation'))terrainWarnings.push({sample:lastSample,message});
  });
  await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
  if(freshIntro1){
   await skipPrologueScene(page,'PROLOG1');
   await page.waitForFunction(()=>{
    const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime;
    return m.playerControl&&r.game.displayAreaName&&g.sim.money===350&&r.globals.getInt32(5353*4,true)===1&&
     m.vehicles.entity(r.globals.getInt32(60*4,true))?.body.isEnabled();
   },undefined,{timeout:60000});
  }else{
   await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});
   await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling()?.snapshot()?.started??false),{timeout:60000}).toBe(true);
   await endStoryMission(page);
  }
  await page.evaluate(`window.__sweepLiteralDestination=${sweepLiteralDestination.toString()};window.__sweepEntranceForDestination=${sweepEntranceForDestination.toString()};`);
  await page.evaluate(async missionIds=>{
   const decoder='/src/assets/scm.ts',{readScmHeader,decodeScmInstructions}=await import(/* @vite-ignore */ decoder);
   const response=await fetch('/play/world/files/scripts/main.scm');
   if(!response.ok)throw new Error(`Could not load main.scm: HTTP ${response.status}`);
   const bytes=new Uint8Array(await response.arrayBuffer());
   const header=readScmHeader(bytes);
   (window as any).__sweep={missions:Object.fromEntries(missionIds.map(id=>{
    const mission=header.missions[id];
    if(!mission)throw new Error(`Mission ${id} is not in main.scm`);
    return [id,{...mission,instructions:decodeScmInstructions(bytes,mission.start,mission.end)}];
   }))};
  },earlySweetChain?[id,13]:[id]);
  if(bot)await page.evaluate(`{
   const deniseLowerHall=${JSON.stringify(deniseLowerHall)},denisePortalApproach=${JSON.stringify(denisePortalApproach)};
   window.__missionBotTick=${missionBotTick.toString()};
  }`);
  if(id===25&&bot)await page.evaluate(`window.__ryder3CargoAim=${ryder3CargoAim.toString()}`);
  // Skip INTRO before its first drive and place CJ at the same start for every direct launch.
  if(!freshIntro1)for(let tries=0;tries<10;tries++){
   const seated=await page.evaluate(()=>{const r=(window as any).__game.missionForProfiling().runtime;
    for(const slot of [...r.active])if(slot.thread.base>0)r.terminateAllWithName(slot.thread.name);
    if(!((r.world.pedVehicle(1)??0)>0))return false;
    try{r.world.warpPedFromCarToCoord(1,2495,-1687,13.4);}catch{}
    return (r.world.pedVehicle(1)??0)>0;});
   if(!seated)break;
   await page.keyboard.press('KeyF');await page.waitForTimeout(1500);
  }
  if(!freshIntro1){
   await page.evaluate(()=>{const r=(window as any).__game.missionForProfiling().runtime;try{r.world.setPedCoordinates(1,2495,-1687,13.4);}catch{}});
   await page.waitForTimeout(2000);
  }
  }
  // A direct launch skips INTRO's $350 and INTRO1's story-stage advance. Seed only those entry conditions.
  if(verifyIntro2&&id===12)await page.evaluate(({cash,reloadIntro2})=>{
   const r=(window as any).__game.missionForProfiling().runtime;
   r.game.money=cash;r.globals.setInt32(448*4,1,true);
   if(reloadIntro2){
    r.globals.setInt32(65*4,3,true);
    r.game.stats.set(0,1);r.game.stats.set(147,1);r.game.stats.set(224,3);
   }
  },{cash:startCash??350,reloadIntro2:reloadIntro2||reloadSweet1});
  const intro2Before=verifyIntro2&&id===12?await intro2State():undefined;
  const initialFace=intro2Before?(await inspectHead(page)).face:undefined;
  // Observe the original FLASH_HUD_OBJECT pair without sending any HUD commands.
  const healthCue=intro2Before?await page.evaluateHandle(()=>{
   const g=(window as any).__game,game=g.missionForProfiling().runtime.game;
   const bar=document.querySelector<HTMLElement>('.health-bar')!;
   // Observe the actual purchase on either side of BUY_ITEM, before later
   // instructions can change health or time. The driver never seeds health.
   const {shopping,stats}=game,buy=shopping.buy;
   const read=()=>({health:g.sim.player.health,limit:game.playerInfo.maxHealth,hours:stats.player.hunger.hoursDidntEat,
    credit:stats.foodHealthCredit,fat:stats.get(21),meals:stats.get(200),cash:g.sim.money});
   const meals:{before:ReturnType<typeof read>;after:ReturnType<typeof read>}[]=[];
   shopping.buy=function(state:unknown,key:number){
    const before=read();
    buy.call(this,state,key);
    if(stats.get(200)>before.meals)meals.push({before,after:read()});
   };
   const samples={shown:0,hidden:0,wrongPhase:0,cleared:false,meals};
   let request=0;
   const observe=()=>{
    if(game.hudItemToFlash===4){
     const hidden=getComputedStyle(bar).opacity==='0';
     if(hidden)samples.hidden++;else samples.shown++;
     if(hidden!==((g.gameFrame()&8)===0))samples.wrongPhase++;
    }else if((samples.hidden||samples.shown)&&game.hudItemToFlash===-1&&getComputedStyle(bar).opacity==='1'){
     samples.cleared=true;return;
    }
    request=requestAnimationFrame(observe);
   };
   observe();
   return ()=>{shopping.buy=buy;cancelAnimationFrame(request);return samples;};
  }):undefined;
  const sweet4Before=traceSweet4&&id===17?await sweet4State():undefined;
  const laterSweet=nativeState&&(id===18||id===19||id===20);
  const needsSweetState=id===13&&verifySweet1||verifySweet2||verifySweet3||laterSweet||nativeState&&id===14;
  const smoke3Before=nativeState&&id===29?await smoke3State():undefined;
  const replayCash=verifyIntro2?null:startCash;
  if(stats.length||replayCash!==null)await page.evaluate(([stats,cash])=>{
   const {game}=(window as any).__game.missionForProfiling().runtime;
   for(const [stat,value] of stats)game.stats.set(stat,value);
   if(cash!==null)game.money=cash;
  },[stats,replayCash] as const);
  const intro1Before=id===11?await intro1State():undefined;
  const crashBefore=nativeState&&(id===21||id===22||id===23)?await crashState():undefined;
  const guns1Before=id===24?await ryderState():undefined;
  const ryder2Before=nativeState&&id===26?await ryderState():undefined;
  const ryder3Before=nativeState&&id===25?await ryderState():undefined;
  const sweetBefore=needsSweetState?await sweetState():undefined;
  await page.evaluate(()=>{
   const w=window as any,m=w.__game.missionForProfiling(),s=w.__sweep,game=m.runtime.game;
   s.failureStart=m.gaveUp.length;
   s.skipCounts=new Map();
   for(const [key,entry] of m.skipped)s.skipCounts.set(key,entry.count);
   s.passStart=game.stats.get(147);
   s.scenes=[];
   // Scripted dialogue can jump to a skip label without loading a cutscene bundle.
   const world=m.runtime.world;
   s.skipInput=false;
   s.readSkip=world.isCutsceneSkipButtonBeingPressed;
   world.isCutsceneSkipButtonBeingPressed=()=>{
    const pressed=s.readSkip.call(world);
    if(pressed)s.skipInput=true;
    return pressed;
   };
   game.cutscene.onPlayback=(scene:unknown)=>s.scenes.push(scene);
  });
  if(freshIntro1){
   const original=await page.evaluate(()=>{
    const r=(window as any).__game.missionForProfiling().runtime,bike=r.globals.getInt32(60*4,true);
    return {bike,at:r.world.vehiclePosition(bike),model:r.world.vehicleModel(bike)};
   });
   expect(original.model).toBe(481);
   if(keyboardTutorial)await rideTutorialToJohnsonHouse(page,original.bike,original.at);
   else await launchIntro1AtJohnsonHouse(page,original.bike,original.at);
  }
  const started=await page.evaluate(([id,bot,watchSweet1Spray,stageIntro1First,intro1ReturnRoute,intro1SurfaceReturn,intro1FirstRoute,stageSweet3Dropoffs,stageSweet3Attackers,stageRyder2Docks,stageSweet5Pickup,stageRyder2Cargo,stageRyder2Lockup,freshIntro1,contactLaunch])=>{
   const w=window as any,g=w.__game,m=g.missionForProfiling(),r=m.runtime,sweep=w.__sweep;
   if(!freshIntro1&&!contactLaunch){
    for(const slot of [...r.active])if(slot.thread.base>0)r.terminateAllWithName(slot.thread.name);
    r.game.alreadyRunningAMissionScript=false;g.setWantedLevel(0);
   }
   sweep.pilot=undefined;
   sweep.intro1KeyboardRoute=undefined;
   sweep.intro1Stall=undefined;
   sweep.intro1ReverseInput=undefined;
   sweep.intro1StoppedAt=undefined;
   sweep.intro1ReverseUntil=undefined;
   sweep.stageIntro1First=id===11&&stageIntro1First;
   sweep.intro1FirstPlacement=undefined;
   sweep.intro1Gates=undefined;
   sweep.intro1SmokeMount=undefined;
   const intro1Route=(from:number,to:number,length:number)=>{
    const orders=sweep.missions[id].instructions.filter((op:{offset:number;name:string})=>
     op.offset>=from&&op.offset<=to&&op.name==='TASK_CAR_DRIVE_TO_COORD');
    if(orders.length!==length)throw new Error(`Expected ${length} INTRO1 waypoints at ${from}, got ${orders.length}`);
    return orders.map((op:{parameters:{value:unknown}[]})=>{
     const [x,y,z,cruise]=op.parameters.slice(2,6).map(p=>p.value);
     if(typeof x!=='number'||typeof y!=='number'||typeof z!=='number'||typeof cruise!=='number')throw new Error('INTRO1 waypoint is not literal');
     return {x,y,z,cruise};
    });
   };
   sweep.intro1FirstRoute=id===11&&intro1FirstRoute?intro1Route(461633,461732,4):undefined;
   const returnRoute=id===11&&intro1ReturnRoute?intro1Route(461775,461973,7):undefined;
   if(returnRoute&&intro1SurfaceReturn){
    // nodes22:390,149 -> nodes14:176,189,111 -> nodes15:283,297. Ryder still uses the SCM sequence.
    const surface=[[1987,-1463.25,12.375],[2112.625,-1463.25,22.625],[2112.625,-1594.625,24.625],
     [2098.5,-1732.5,12.375],[2216.125,-1732.25,12.375],[2342.625,-1732.25,12.375],[2342.625,-1658.875,12.375]];
    returnRoute.splice(5,1,...surface.map(([x,y,z])=>({x,y,z,cruise:21})));
   }
   sweep.intro1ReturnRoute=returnRoute;
   sweep.sweet3Failure=undefined;
   sweep.sweet3Dropoffs=stageSweet3Dropoffs?[]:undefined;
   sweep.stageSweet3Attackers=stageSweet3Attackers;
   sweep.sweet3Attackers=undefined;
   sweep.stageRyder2Docks=stageRyder2Docks;
   sweep.stageRyder2Cargo=stageRyder2Cargo;
   sweep.stageRyder2Lockup=stageRyder2Lockup;
   sweep.stageSweet5Pickup=stageSweet5Pickup;
   sweep.crash1Milestones=undefined;
   sweep.lateSweetPlacement=undefined;
   sweep.sweet7Failure=undefined;
   w.__scriptPoll=undefined;w.__scriptPolls=undefined;
   w.__watchHp=undefined;w.__sweepCar=undefined;w.__sweepCarLast=undefined;
   if(bot){
    // Snapshot ambient blips before the mission can add an objective and discard the last mission's orders.
    w.__missionBot={lastShot:0,lastEnter:0,armed:false,preSprites:new Set(r.game.radar.traces.flatMap(
     (trace:{tracking:boolean;sprite:number;counter:number},i:number)=>trace.tracking&&trace.sprite!==0?[(i|trace.counter<<16)>>>0]:[]))};
   }
   if(id===29)sweep.smoke3Trace=undefined;
   if(id===11)sweep.intro1Failure=undefined;
   sweep.ryderExit=undefined;
   sweep.ryderDoor=undefined;
   sweep.ryderRegroup=undefined;
   if(!freshIntro1&&!contactLaunch)r.loadAndLaunchMission(id);
   sweep.thread=contactLaunch?undefined:r.active.find(({thread}:any)=>thread.base>0&&thread.thisMustBeTheOnlyMissionRunning&&(!freshIntro1||thread.name==='INTRO1'))?.thread;
   if(id===13&&watchSweet1Spray){
    const weapons=g.weapons(),fireAt=g.fireAt,update=weapons.updateAreaShots,damage=weapons.damage,paint=weapons.onSprayPaint;
    const trace=sweep.sweet1Spray={attempted:0,accepted:0,pedHits:{} as Record<number,number>,paint:{} as Record<string,number>,
     origins:[] as unknown[],peakAlpha:0,end:null as unknown};
    const tagAlpha=()=>g.tagsNear(2394.101563,-1468.367188,1)[0]?.alpha;
    const nearTag=()=>{const p=g.sim.player.position;return Math.hypot(p.x-2394.101563,p.z-1468.367188)<8;};
    let updating=false;
    g.fireAt=(x:number,y:number,z:number)=>{
     const fired=fireAt(x,y,z);
     if(Math.hypot(x-2394.101563,y-24.78125,z-1468.367188)<.1){
      trace.attempted++;
      if(fired){
       trace.accepted++;
       const shot=weapons.shots.at(-1),t=sweep.thread;
       if(trace.origins.length<12)trace.origins.push({origin:shot?.origin,velocity:shot?.velocity,weapon:shot?.weapon,
        rivals:[54,55].map(i=>{
         const handle=t.locals.getInt32(i*4,true);
         return {handle,collider:m.peds.entity(handle)?.collider?.handle,at:r.world.pedPosition(handle),health:m.peds.healthOf(handle)};
        })});
      }
     }
     return fired;
    };
    weapons.updateAreaShots=function(this:typeof weapons,dt:number){
     updating=nearTag();
     try{return update.call(this,dt);}finally{updating=false;}
    };
    weapons.damage=function(this:typeof weapons,...args:unknown[]){
     if(updating&&(args[5] as {weapon?:number}|undefined)?.weapon===41){
      const handle=args[0] as number;
      trace.pedHits[handle]=(trace.pedHits[handle]??0)+1;
     }
     return damage.apply(this,args);
    };
    weapons.onSprayPaint=(point:number[],radius:number)=>{
     const result=paint(point,radius);
     if(updating){
      const state=result?.state??'unavailable';trace.paint[state]=(trace.paint[state]??0)+1;
      if(state==='discovered'||state==='painted')trace.peakAlpha=Math.max(trace.peakAlpha,tagAlpha()??0);
     }
     return result;
    };
    sweep.finishSweet1Spray=()=>{
     g.fireAt=fireAt;weapons.updateAreaShots=update;weapons.damage=damage;weapons.onSprayPaint=paint;
     const pickup=r.game.pickups.at(r.globals.getInt32(6537*4,true));
     trace.end={health:g.sim.player.health,dead:r.world.isPlayerDead(),arrested:r.world.hasCharBeenArrested(1),
      weapon:g.sim.lastWeaponDamage,tagAfterCleanup:tagAlpha(),wanted:r.game.wanted.level,
      sprayAmmo:r.world.pedWeaponAmmo(1,41),sprayPickup:pickup&&{model:pickup.model,type:pickup.type,ammo:pickup.ammo,position:pickup.position}};
     return trace;
    };
   }
   return !!sweep.thread;
  },[id,bot,watchSweet1Spray,stageIntro1First,intro1ReturnRoute,intro1SurfaceReturn,intro1FirstRoute,stageSweet3Dropoffs,stageSweet3Attackers,stageRyder2Docks,stageSweet5Pickup,stageRyder2Cargo,stageRyder2Lockup,freshIntro1,contactLaunch] as const);
  const sweetContactLaunch=contactLaunch?await enterSweetContact(13,62245,'SWEET1'):undefined;
  const start=contactLaunch?await page.evaluate(()=>{
   const w=window as any,r=w.__game.missionForProfiling().runtime;
   w.__sweep.thread=r.active.find(({thread}:any)=>thread.name==='SWEET1'&&thread.thisMustBeTheOnlyMissionRunning)?.thread;
   return !!w.__sweep.thread;
  }):started;
  const timeline:{at:number;offset:number;decision:string}[]=[];
  const driveKeys=new Set<string>();
  const releaseDriveKeys=async()=>{for(const key of driveKeys){await page.keyboard.up(key);driveKeys.delete(key);}};
  let keySampleMs=500;
  let last:any,previous:any,teleports=0,botSamples=0,samples=0,maxOffset=0,ended=false,lastAction='',rpgAimHeld=false;const waits=new Map<string,number>();
  const deadline=Date.now()+seconds*1000;
  while(Date.now()<deadline){
   await page.waitForTimeout(keySampleMs);
   const s=await page.evaluate(([id,playerOnly,bot,nativeState,intro2Before,watch,globals,localInts,localFloats,traceSweet4,sweet4Standoff,railEndY,roadHandoff,watchRyderExit,skipCutscenes,intro1Keyboard,intro1WideTurn,intro1NorthRoute,intro1SouthRoute,intro1Reverse,sweet3CrewOnly,verifySweet3,stageCrash1Pickup,stageCrash1House,stageSweet5Rescue,stageLateSweetTravel,lowriderInput,stageDrugs3Docks,intro2LeaveBarber,intro2ThreatBarber])=>{
    const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime,sweep=(window as any).__sweep;
    const slot=r.active.find((a:any)=>a.thread===sweep.thread);
    const gaveUp=m.gaveUp.slice(sweep.failureStart);
    const said=()=>{const msg=r.game.messages;return [msg.briefs?.[0]?.key,...msg.big.map((style:any[])=>style[0]?.key)].filter(Boolean);};
    const arrestState=()=>{
     const entry=g.carEntry(),car=entry.car,peds=g.pedestrians();
     return {wanted:r.world.hasCharBeenArrested(1),task:peds?.carArrestState??null,phase:entry.phase??null,
      occupied:car?.occupied??false,forcedStop:car?.arrestedDriver??false,knockdown:g.sim.knockdown,
      doorRatios:car?.doors.slice(2,4).map((door:any)=>Math.abs(door.ratio))??null};
    };
    if(!slot){
     if(traceSweet4&&id===17&&sweep.sweet4Trace){
      const arrest=arrestState();
      sweep.sweet4Trace.playerEnd=arrest.wanted?'arrested':r.world.isPlayerDead()?'dead':'playing';
      sweep.sweet4Trace.arrestEnd={gameTimeMs:g.gameTimeMs(),at:r.world.pedPosition(1),...arrest};
     }
     const passed=sweep.thread?.registeredMissionPass??null;
     return {ended:true,gaveUp,said:said(),passed,railChase:undefined,intro1Keys:undefined,lowriderKeys:undefined,ryder3Keys:undefined};
    }
    const t=slot.thread,block=sweep.missions[id],offset=t.ip-t.base,fileOffset=block.start+offset;
    if((intro2LeaveBarber||intro2ThreatBarber)&&fileOffset>=481181&&fileOffset<=481685){
     const {currentArea:area}=r.game,visited=t.locals.getInt32(59*4,true);
     if(area===2&&visited===1)sweep.intro2SawBarber=true;
     if(intro2ThreatBarber&&!sweep.barberThreat){
      const trace:{armed:boolean;failure?:{file:number;area:number;haircut:number;threat:number}}={armed:false};
      sweep.barberThreat=trace;
      const {target}=t;
      t.target=function(this:typeof t,label:number){
       const file=block.start+this.currentInstruction.offset-this.base;
       if(file===481678)trace.failure={file,area:r.game.currentArea,haircut:t.globals.getInt32(676*4,true),threat:t.globals.getInt32(2749*4,true)};
       return target.call(this,label);
      };
     }
     // A peaceful exit resets 59@ and repeats the haircut prompt (481603), rather than printing INT2_14.
     if(!intro2ThreatBarber&&sweep.intro2SawBarber&&area===0&&visited===0&&said().includes('INT2_8')){
      sweep.intro2BarberDeparture={area,haircut:t.globals.getInt32(676*4,true),threat:t.globals.getInt32(2749*4,true)};
     }
    }
    if(id===23){
     const trace=sweep.drugs3Docks??={maxStage:0};
     const stage=t.locals.getInt32(141*4,true);
     trace.maxStage=Math.max(trace.maxStage,stage);
     trace.last={stage,at:r.world.pedPosition(1),health:g.sim.player.health,wanted:r.game.wanted.level};
     if(!trace.failureHook){
      trace.failureHook=true;
      const {target,updateCompareFlag}=t;
      t.updateCompareFlag=function(this:typeof t,value:boolean,negated:boolean){
       const file=block.start+this.currentInstruction.offset-this.base;
       if(file===734626&&value!==negated)trace.lockDamaged??={
        file,handle:this.locals.getInt32(51*4,true),at:r.world.pedPosition(1),
       };
       return updateCompareFlag.call(this,value,negated);
      };
      t.target=function(this:typeof t,label:number){
       if(label===-19343)trace.failure??={
        file:block.start+this.currentInstruction.offset-this.base,command:this.currentInstruction.name,
        at:r.world.pedPosition(1),health:g.sim.player.health,weapon:g.sim.lastWeaponDamage,
        dead:r.world.isPlayerDead(),arrested:r.world.hasCharBeenArrested(1),
       };
       return target.call(this,label);
      };
     }
     if(stageDrugs3Docks&&stage===1&&m.playerControl&&r.game.currentArea===0&&!trace.placement){
       const at={x:2247.639,y:-2202.144,z:12.590};
       const vehicle=r.world.pedVehicle(1);
       trace.placement={at,vehicle,from:trace.last.at};
       if(vehicle)r.world.setVehicleCoordinates(vehicle,at.x,at.y,at.z);
       else r.world.setPedCoordinates(1,at.x,at.y,at.z);
      }
     }
     if(id===30){
      const local=(i:number)=>t.locals.getInt32(i*4,true);
      const trace=sweep.justBusinessMilestones??={maxStage:0};
      const smoke=t.globals.getInt32(130*4,true),bike=local(161),stage=local(90);
      trace.maxStage=Math.max(trace.maxStage,stage);
      if(stage===11&&r.game.currentArea===0&&t.globals.getInt32(6898*4,true)>=7)
       trace.exteriorGuards=Math.max(trace.exteriorGuards??0,local(124));
      if(stage>=17&&bike>0&&r.world.pedVehicle(1)===bike&&r.world.pedVehicle(smoke)===bike)
       trace.bikeChase??={stage,bike,at:r.world.pedPosition(1)};
      if(!trace.failureHook){
       trace.failureHook=true;
       const recordings=r.game.carRecordingHost?.recordings??r.game.vehicleRecordings;
       const {startPlayback}=recordings;
       recordings.startPlayback=function(this:typeof recordings,...args:Parameters<typeof startPlayback>){
        const slot=startPlayback.apply(this,args);
        if(slot>=0&&args[0]===local(161)&&args[1]===250&&block.start+t.currentInstruction.offset-t.base===933639)
         trace.recordingStart??={file:933639,slot,bike:args[0],recording:args[1]};
        return slot;
       };
       const {target,compare}=t;
       t.compare=function(this:typeof t,value:boolean,negated:boolean){
        const file=block.start+this.currentInstruction.offset-this.base;
        if(value!==negated){
         const key=file===929555||file===929562?'warehouseExit':file===931139||file===931146||file===931185?'exteriorExit':null;
         if(key)trace[key]??={file,stage:local(90),guards:local(124),smokeStage:this.globals.getInt32(6898*4,true)};
        }
        return compare.call(this,value,negated);
       };
       t.target=function(this:typeof t,label:number){
        if(label===-52025)trace.failure??={
         file:block.start+this.currentInstruction.offset-this.base,stage:local(90),guards:local(124),
         smokeStage:this.globals.getInt32(6898*4,true),at:r.world.pedPosition(1),
         health:g.sim.player.health,dead:r.world.isPlayerDead(),arrested:r.world.hasCharBeenArrested(1),
         weapon:g.sim.lastWeaponDamage,
        };
        return target.call(this,label);
       };
      }
     }
    if(id===20&&!t.__sweet7Hook){
     t.__sweet7Hook=true;
     const {target}=t;
     t.target=function(this:typeof t,label:number){
      if(label===-32404)sweep.sweet7Failure??={
       file:block.start+this.currentInstruction.offset-this.base,stage:this.locals.getInt32(53*4,true),
       at:r.world.pedPosition(1),health:g.sim.player.health,weapon:g.sim.lastWeaponDamage,
       dead:r.world.isPlayerDead(),arrested:r.world.hasCharBeenArrested(1),
      };
      return target.call(this,label);
     };
    }
    if(id===42&&!t.__cat2Hook){
     t.__cat2Hook=true;
     const {target}=t;
     t.target=function(this:typeof t,label:number){
      if(label===-30119){
       const catalina=this.globals.getInt32(147*4,true);
       sweep.cat2Failure??={file:block.start+this.currentInstruction.offset-this.base,stage:this.locals.getInt32(34*4,true),
        at:r.world.pedPosition(1),health:g.sim.player.health,dead:r.world.isPlayerDead(),arrested:r.world.hasCharBeenArrested(1),
        catalina,catalinaHealth:m.peds.exists(catalina)?m.peds.healthOf(catalina):null,wanted:r.game.wanted.level};
      }
      return target.call(this,label);
     };
    }
    if(id===18){
     const trace=sweep.sweet5Rescue??={maxStage:0,maxDefeated:0};
     const local=(i:number)=>t.locals.getInt32(i*4,true);
     const stage=local(127),remaining=r.globals.getInt32(6681*4,true);
     trace.maxStage=Math.max(trace.maxStage,stage);trace.maxDefeated=Math.max(trace.maxDefeated,local(57));
     if(!t.__sweet5Hook){
      t.__sweet5Hook=true;
      const {target}=t;
      const compare=t.updateCompareFlag;
      const gates=[596914,598433,602902];
      trace.gates=[];
      t.updateCompareFlag=function(this:typeof t,value:boolean,negated:boolean){
       const file=block.start+this.currentInstruction.offset-this.base;
       if(value!==negated&&gates.includes(file)&&!trace.gates.some((gate:{file:number})=>gate.file===file)){
        const playerRide=r.world.pedVehicle(1);
        if(file!==598433||playerRide>0)trace.gates.push({file,playerRide,at:r.world.pedPosition(1)});
       }
       return compare.call(this,value,negated);
      };
      t.target=function(this:typeof t,label:number){
       if(label===-15256)trace.failure={file:block.start+this.currentInstruction.offset-this.base,stage:local(127),
        remaining:r.globals.getInt32(6681*4,true),defeated:local(57),dead:r.world.isPlayerDead(),arrested:r.world.hasCharBeenArrested(1)};
       return target.call(this,label);
      };
     }
     // Skip travel, not the defend-Sweet timer, checkpoint, enemy spawns or boarding.
     if(stageSweet5Rescue&&stage===2&&m.playerControl&&r.game.currentArea===0&&!trace.placement){
      const at={x:2770,y:-1928,z:14};
      r.world.setPedCoordinates(1,at.x,at.y,at.z);
      trace.placement={at,remaining};
     }
     if(sweep.stageSweet5Pickup&&stage===4&&m.playerControl&&r.game.currentArea===0){
      if(!trace.pickup){
       const at={x:2764.272,y:-1979.494,z:12.539};
       trace.pickup={at,car:r.world.createCar(492,at.x,at.y,at.z)};
      }
      const {car}=trace.pickup;
      if(!trace.pickup.seated&&m.vehicles.settledFor(car)&&!r.world.pedVehicle(1)){
       r.world.warpPedIntoCar(1,car);
       trace.pickup.seated=r.world.pedVehicle(1)===car;
      }
     }
     if(stage===6&&!trace.boarded){
      const car=local(59),passengers=[local(43),local(75)];
      trace.boarded={car,passengers,rides:passengers.map(handle=>r.world.pedVehicle(handle)),playerRide:r.world.pedVehicle(1)};
     }
    }
    if(stageLateSweetTravel&&(id===19||id===20)&&!sweep.lateSweetPlacement&&m.playerControl&&r.game.currentArea===0){
     const local=(i:number)=>t.locals.getInt32(i*4,true);
     const vehicle=local(id===19?71:78);
     const ready=id===19?local(34)===3&&local(35)===1:
      local(55)===20&&[263,264].every(i=>r.world.pedVehicle(local(i))===vehicle);
     if(vehicle>0&&ready&&r.world.pedVehicle(1)===vehicle){
      const at=id===19?{x:1793.068,y:-1904.254,z:12.399}:{x:799.010,y:-1074.032,z:23.011};
      sweep.lateSweetPlacement={at,vehicle,from:r.world.pedPosition(1)};
      r.world.setVehicleCoordinates(vehicle,at.x,at.y,at.z);
     }
    }
    if(id===24){
      const local=(i:number)=>t.locals.getInt32(i*4,true);
      const trace=sweep.guns1Crates??={loaded:0};
      trace.loaded=Math.max(trace.loaded,local(35));
      if(local(60)===1){
       const crate=local(117+local(36));
       trace.firstCarry??={crate,area:r.game.currentArea,at:r.world.pedPosition(1)};
       if(r.game.currentArea===0)trace.outdoorCarry??={crate,at:r.world.pedPosition(1)};
      }
     }
    if(id===25){
     const local=(i:number)=>t.locals.getInt32(i*4,true);
     const trace=sweep.ryder3Compound??={maxStage:0,milestones:[]};
     const stage=local(89),ryder=t.globals.getInt32(132*4,true);
     if(!trace.branchHook){
      trace.branchHook=true;
      const {target}=t;
      t.target=function(this:typeof t,label:number){
       const file=block.start+this.currentInstruction.offset-this.base;
       if(file===802783){
        const caught=this.globals.getInt32(6871*4,true);
        trace.cargoComplete={file,caught,remaining:this.globals.getInt32(6873*4,true),
         attached:r.world.isCharAttachedToAnyCar(1)};
        if(trace.cargo)trace.cargo.maxCaught=Math.max(trace.cargo.maxCaught,caught);
       }
       if(file===789125||file===807091||file===807130){
        trace.failure={file,at:r.world.pedPosition(1),health:g.sim.player.health,dead:r.world.isPlayerDead(),
         arrested:r.world.hasCharBeenArrested(1),wanted:r.game.wanted.level};
       }
       return target.call(this,label);
      };
     }
     const live=(handle:number)=>handle>0&&!r.world.pedIsDeadForScript(handle);
     trace.last={stage,at:r.world.pedPosition(1),ride:r.world.pedVehicle(1),car:local(108),ryder,
      playerHealth:g.sim.player.health,arrested:r.world.hasCharBeenArrested(1),wanted:r.game.wanted.level,
      ryderAlive:live(ryder),guards:[130,131,132,133].map(i=>live(local(i))),
      reinforcements:[151,152,153,154].map(i=>live(local(i)))};
     if(stage===9&&g.sim.climb?.force)trace.climb??={at:trace.last.at,clip:g.sim.climb.anim?.clip};
     if(stage===10){
      const cargo=trace.cargo??={maxCharge:0,maxCaught:0,maxThrowIndex:0,attached:false};
      cargo.last={attached:r.world.isCharAttachedToAnyCar(1),caboose:local(163),throwIndex:local(109),
       caught:t.globals.getInt32(6871*4,true),charge:t.globals.getInt32(6874*4,true)};
      cargo.attached||=cargo.last.attached;
      cargo.maxCharge=Math.max(cargo.maxCharge,cargo.last.charge);
      cargo.maxCaught=Math.max(cargo.maxCaught,cargo.last.caught);
      cargo.maxThrowIndex=Math.max(cargo.maxThrowIndex,cargo.last.throwIndex);
     }
     if(stage>trace.maxStage){trace.maxStage=stage;trace.milestones.push(trace.last);}
    }
    if(id===26){
     const local=(i:number)=>t.locals.getInt32(i*4,true);
     const trace=sweep.ryder2Docks??={maxStage:0};
     if(!trace.lockupHook){
      trace.lockupHook=true;
      const {updateCompareFlag}=t;
      t.updateCompareFlag=function(this:typeof t,value:boolean,negated:boolean){
       const file=block.start+this.currentInstruction.offset-this.base;
       // The failed vehicle and position checks jump past the all-wheels check.
       if(file===831894&&value!==negated){
        const van=this.locals.getInt32(95*4,true);
        trace.lockupEntered??={file,van,ride:r.world.pedVehicle(1),at:r.world.vehiclePosition(van)};
       }
       return updateCompareFlag.call(this,value,negated);
      };
     }
     const stage=local(34),step=local(35),van=local(95),forklift=local(99),ride=r.world.pedVehicle(1);
     trace.maxStage=Math.max(trace.maxStage,stage);
     const loaded=local(127),required=local(200);
     trace.maxLoaded=Math.max(trace.maxLoaded??0,loaded);
     trace.last={stage,step,van,forklift,ride,loaded,required,at:r.world.pedPosition(1)};
     trace.keypads=[local(133),local(132)];
     if(stage===5&&forklift>0&&ride===forklift)trace.onForklift??=trace.last;
     if(stage===6&&step>=5&&van>0&&ride===van)trace.backInVan??=trace.last;
     if(sweep.stageRyder2Cargo&&stage===5&&step>=5&&step<99&&m.playerControl&&ride===forklift&&
        van>0&&!r.world.vehicleIsDeadForScript(van)&&loaded<required&&local(271)===0){
      const cargo=trace.cargo??=[];
      if(cargo.length===loaded){
       // Same relative offset as GET_OFFSET_FROM_CAR_IN_WORLD_COORDS at 825924.
       const {position,forward,up}=r.world.vehicleMatrix(van);
       const at={x:position.x-2.61*forward.x+1.04*up.x,y:position.y-2.61*forward.y+1.04*up.y,
        z:position.z-2.61*forward.z+1.04*up.z};
       const objects=r.game.objects;
       for(let i=62;i<87;i++){
        const crate=local(i);
        if(!objects.exists(crate)||cargo.some((entry:{crate:number})=>entry.crate===crate))continue;
        objects.setPosition(crate,at);
        cargo.push({crate,loaded,at});
        break;
       }
      }
     }
     if(sweep.stageRyder2Docks&&!trace.placement&&stage===1&&step===3&&m.playerControl&&van>0&&ride===van){
      const at={x:2699.293,y:-2395.013,z:12.617};
      trace.placement={at,from:trace.last.at,van};
      r.world.clearPedTasks(1);
      r.world.setVehicleCoordinates(van,at.x,at.y,at.z);
     }
     if(sweep.stageRyder2Lockup&&!trace.lockupPlacement&&stage===6&&step>=14&&step<99&&m.playerControl&&van>0&&ride===van){
      const at={x:2454.626,y:-1972.534,z:12.562},from=r.world.vehiclePosition(van);
      if(Math.hypot(from.x-at.x,from.y-at.y)<45){
       trace.lockupPlacement={at,from,van};
       r.world.clearPedTasks(1);
       r.world.setVehicleCoordinates(van,at.x,at.y,at.z);
      }
     }
    }
    if(id===22){
     const trace=sweep.crash1Milestones??={windows:0,firstInside:null};
     if(!t.__crash1Hook){
      t.__crash1Hook=true;
      const {target,compare}=t;
      t.target=function(this:typeof t,label:number){
       const file=block.start+this.currentInstruction.offset-this.base;
       if(file===698559){
        const denise=this.locals.getInt32(95*4,true);
        trace.escapeGate={file,flag:this.locals.getInt32(322*4,true),area:r.game.currentArea,
         cj:r.world.pedPosition(1),denise:r.world.pedPosition(denise)};
       }
       if(label===-41227){
        const local=(i:number)=>this.locals.getInt32(i*4,true);
        const denise=local(95);
        trace.failure={file,at:r.world.pedPosition(1),dead:r.world.isPlayerDead(),arrested:r.world.hasCharBeenArrested(1),
         stage:local(34),substage:local(35),flags:[36,37,38,39].map(local),rescueBranch:local(314),deniseActive:local(359)===1,
         playerHealth:g.sim.player.health,weapon:g.sim.lastWeaponDamage,denise,deniseHealth:m.peds.exists(denise)?m.peds.healthOf(denise):null};
       }
       return target.call(this,label);
      };
      t.compare=function(this:typeof t,value:boolean,negated:boolean){
        if(value!==negated){
         const file=block.start+this.currentInstruction.offset-this.base;
         if(file===687753)trace.molotovs=r.world.pedWeaponAmmo(1,18);
         if(file===699415){
          const denise=this.locals.getInt32(95*4,true);
          trace.homeGate??={file,area:r.game.currentArea,denise:r.world.pedPosition(denise),
           deniseRide:r.world.pedVehicle(denise),playerRide:r.world.pedVehicle(1)};
         }
         if(file===700365)trace.homeWave??={file,progress:this.locals.getFloat32(295*4,true)};
         if([687127,689604,691918,696126,699159].includes(file)){
          const failures=trace.deathChecks??=[];
          if(failures.at(-1)!==file)failures.push(file);
         }
        }
       return compare.call(this,value,negated);
      };
     }
     // Bypass the first drive only; keep the actual pickup, window hits and doors.
     if(stageCrash1Pickup&&!trace.placement&&m.playerControl&&r.game.currentArea===0&&!r.world.pedVehicle(1)){
      const pickup=r.game.pickups.at(t.locals.getInt32(132*4,true));
      if(pickup?.model===344&&pickup.ammo===20){
       const {x,y,z}=pickup.position;
       r.world.setPedCoordinates(1,x,y,z);
       trace.placement={x,y,z};
      }
     }
     if(stageCrash1House&&!trace.housePlacement&&trace.molotovs===20&&m.playerControl&&r.game.currentArea===0&&!r.world.pedVehicle(1)){
      const at={x:2323,y:-1164,z:27};
      r.world.setPedCoordinates(1,at.x,at.y,at.z);
      trace.housePlacement=at;
     }
     trace.windows=Math.max(trace.windows,t.locals.getInt32(209*4,true));
     if(r.game.currentArea===5&&!trace.firstInside)
      trace.firstInside={at:r.world.pedPosition(1),file:fileOffset,windows:trace.windows};
     if(trace.firstInside){
      const local=(i:number)=>t.locals.getInt32(i*4,true),stage=local(34),denise=local(95);
      const ped=m.peds.entity(denise);
      const ammo=r.world.pedWeaponAmmo(1,42);
      if(ammo>0&&!trace.extinguisher){
       trace.extinguisher={ammo,at:r.world.pedPosition(1)};
       const water=trace.water={samples:0,hits:0,routeOverlaps:0,closest:null as null|{slot:number;distance:number;radius:number;point:{x:number;y:number;z:number}}};
       const pool=g.weapons().fires as import('../../src/combat/nativeFire').NativeFireManager;
       const extinguish=pool.extinguishPointWithWater;
       pool.extinguishPointWithWater=function(point,radius,strength,dt){
        const hit=extinguish.call(this,point,radius,strength,dt);
        if(strength===2&&r.game.currentArea===5){
         water.samples++;
         if(hit)water.hits++;
         let overlap=false;
         for(const i of [163,164,165,166]){
          const handle=local(i),key=handle&0xffff,fire=r.game.fires.fires[key];
          if(handle<=0||!fire?.active||fire.referenceIndex!==(handle>>>16))continue;
          const at=fire.position,distance=Math.hypot(point.x-at.x,point.y-at.y,point.z-at.z);
          if(!water.closest||distance<water.closest.distance)water.closest={slot:key,distance,radius,point:{...point}};
          if(distance<=radius)overlap=true;
         }
         if(overlap)water.routeOverlaps++;
        }
        return hit;
       };
      }
      const escort={stage,substage:local(35),area:r.game.currentArea,routeLeg:local(196),waitingForFire:local(328),escapeReady:local(322),
       shots:(window as any).__missionBot?.extinguisherShots??0,
       denise:m.peds.exists(denise)?r.world.pedPosition(denise):null,cj:r.world.pedPosition(1),ammo,
       deniseMotion:ped&&{air:ped.air&&{...ped.air},grounded:ped.groundContactDue,frozen:ped.frozen,
        order:ped.order?.kind,reaction:ped.view?.reactionName,blocked:ped.blocked},
       fires:[163,164,165,166].map(i=>{
        const handle=local(i),fire=handle>0?r.game.fires.fires[handle&0xffff]:undefined;
        const matching=fire?.referenceIndex===(handle>>>16)?fire:undefined;
        return {handle,active:!!matching?.active,at:matching?.position};
       })};
      trace.lastRescue=escort;
      if(stage>=4&&stage<50)(trace.rescueStages??={})[stage]??=escort;
      if(escort.routeLeg===3&&escort.denise&&r.game.currentArea===5){
       const order=ped?.order,footsteps=order?.footsteps;
       const history=trace.stairApproach??=[];
       const time=g.gameTimeMs();
       if(!history.length||time-history.at(-1).time>=1000){
        history.push({time,cj:escort.cj,denise:escort.denise,order:order?.kind,speed:ped?.actor?.player.speed,
         visible:footsteps?.visible,lastSeen:footsteps?.lastSeen,route:footsteps?.route.slice(),
         seek:ped?.seekRoute&&{at:ped.seekRoute.at,points:ped.seekRoute.points.slice(ped.seekRoute.at,ped.seekRoute.at+3)}});
        if(history.length>60)history.shift();
       }
      }
     }
    }
    if(id===15&&!t.__sweet3FailureHook){
     t.__sweet3FailureHook=true;
     const record=(file:number,command:string)=>{
       const local=(i:number)=>t.locals.getInt32(i*4,true),global=(i:number)=>r.globals.getInt32(i*4,true);
       const handle=global(136),car=m.vehicles.entity(handle);
       (sweep.sweet3Failure??=[]).push({file,command,at:r.world.pedPosition(1),
        health:g.sim.player.health,dead:r.world.isPlayerDead(),arrested:r.world.hasCharBeenArrested(1),
        car:{handle,health:car?.health,wrecked:car?.wrecked,drowning:car?.drowning},
        crew:[global(130),global(131),global(132),local(53),local(54)].map(handle=>({
         handle,health:m.peds.exists(handle)?m.peds.healthOf(handle):null,ride:r.world.pedVehicle(handle)??null,
        }))});
     };
     const {updateCompareFlag,target}=t;
     t.updateCompareFlag=function(this:typeof t,value:boolean,negated:boolean){
      const {name,offset}=this.currentInstruction,file=block.start+offset-this.base;
      // The protected-ped exit combines two tests; capture which checks actually became true.
      if(value!==negated&&[537223,537228].includes(file))record(file,name);
      return updateCompareFlag.call(this,value,negated);
     };
     t.target=function(this:typeof t,label:number){
      const {name,offset}=this.currentInstruction,file=block.start+offset-this.base;
      // Take the exact jump/call to the common "M_FAIL" handler, not a nearby line of dialogue.
      if(label===-12890)record(file,name);
       if((file===538897&&label===-10709)||(file===540822&&label===-12398)){
        const vehicle=r.globals.getInt32(136*4,true);
        (sweep.sweet3Gates??=[]).push({file,vehicle,at:r.world.pedPosition(1),playerVehicle:r.world.pedVehicle(1)});
       }
      const dropoff=sweep.sweet3Dropoffs?.find((stop:{branch:number})=>stop.branch===file);
      if(dropoff)dropoff.reached=r.world.pedPosition(1);
      return target.call(this,label);
     };
    }
    if(id===14&&watchRyderExit&&fileOffset>=513200&&fileOffset<514650){
     const handle=r.globals.getInt32(132*4,true),ped=m.peds.entity(handle),ride=m.peds.rideOf(handle);
     const step=m.runners.get(handle)?.step,car=ride&&m.vehicles.entity(ride.vehicle);
     const trace=sweep.ryderExit??=[];
     const state={fileOffset,ride:ride?.vehicle??null,seat:ride?.seat??null,exiting:!!ped?.exitingSeat,
      task:step?.kind??ped?.order?.kind??null,canStepOut:car?m.world.scriptVehicleStill(car):null,
      playerRide:r.world.pedVehicle(1)??null,cutscene:r.game.cutscene.running,area:r.game.currentArea};
     const key=JSON.stringify(state);
     if(trace.at(-1)?.key!==key)trace.push({key,gameMs:g.gameTimeMs(),...state});
    }
    if(id===14&&watchRyderExit&&fileOffset>=518000&&fileOffset<526000){
     const handle=r.globals.getInt32(132*4,true),ped=m.peds.entity(handle),area=r.game.currentArea;
     const trace=sweep.ryderDoor??=[];
     const state={area,roomPeds:r.game.interiorPedsActive,rooms:g.terrainForProfiling()?.activeInteriorRooms().length,
      playerDoor:g.entryExits().stack.at(-1)?.name??null,ryderDoor:ped?r.world.getNameOfEntryExitCharUsed(handle):null,
      ryderArea:ped?.areaCode??null,cutscene:r.game.cutscene.running,
      ambient:area?g.pedestrians().people.filter((p:any)=>p.areaCode===area&&!p.mission).length:0};
     const key=JSON.stringify(state);
     if(trace.at(-1)?.key!==key||g.gameTimeMs()-trace.at(-1).gameMs>=3000){
      trace.push({key,fileOffset,gameMs:g.gameTimeMs(),...state,cj:r.world.pedPosition(1),
       ryder:ped&&r.world.pedPosition(handle),waypoint:ped?.seekRoute?.points[ped.seekRoute.at],
       grouped:m.groups.get(0)?.isFollower(handle)??false,stage:t.locals.getInt32(47*4,true)});
      if(trace.length>160)trace.splice(60,1);
     }
    }
    if(id===14&&watchRyderExit&&fileOffset>=514422&&fileOffset<516754){
     const trace=sweep.ryderRegroup??=[];
     const gameMs=g.gameTimeMs(),stage=t.locals.getInt32(47*4,true),dealerStage=t.locals.getInt32(52*4,true),last=trace.at(-1);
     if(!last||last.stage!==stage||last.dealerStage!==dealerStage||gameMs-last.gameMs>=3000){
      const ryder=r.globals.getInt32(132*4,true),p=m.peds.entity(ryder);
      const route=p?.seekRoute;
      trace.push({gameMs,stage,dealerStage,fileOffset,cj:r.world.pedPosition(1),ryder:p&&r.world.pedPosition(ryder),
       grouped:m.groups.get(0)?.isFollower(ryder)??false,following:!!p?.follow,
       order:p?.order?.kind,blocked:p?.blocked,stuck:p?.stuck?.seconds,detour:p?.walkRound?.phase,
       waypoint:route&&route.points[route.at]});
      if(trace.length>40)trace.splice(10,1);
     }
    }
    if(id===11&&watch.includes('65')&&fileOffset>=458133&&fileOffset<462702){
     const bike=t.locals.getInt32(76*4,true),smoke=t.locals.getInt32(65*4,true);
     const b=bike>0?m.vehicles.entity(bike):undefined;
     const trace=sweep.intro1SmokeMount??=[];
     const at=g.gameTimeMs();
     if(b){
      const p=smoke>0?m.peds.entity(smoke):undefined;
      const order=p?.order?.kind==='enterCar'?p.order:undefined;
      const bikeAt=r.world.vehiclePosition(bike),smokeAt=p?r.world.pedPosition(smoke):null;
      const mounted=!!p&&r.world.pedVehicle(smoke)===bike,last=trace.at(-1);
      const close=order?.vehicle===bike&&smokeAt&&Math.hypot(smokeAt.x-bikeAt.x,smokeAt.y-bikeAt.y)<4;
      if(!last||mounted!==last.mounted||p?.order?.kind!==(last.task??undefined)||at-last.at>=(close?100:1000)){
       const contacts=close&&p?Array.from({length:p.controller.numComputedCollisions()},(_,i)=>{
        const hit=p.controller.computedCollision(i),collider=hit?.collider;
        if(!collider)return null;
        const body=collider.parent()?.handle,fleet=g.fleet();
        const car=body===undefined?undefined:fleet?.carByBody(body)??fleet?.vehicleByBody(body);
        return {handle:collider.handle,normal:hit.normal1,model:g.terrainForProfiling()?.sources?.get(collider.handle)?.modelName,
         vehicle:car?.modelId,sameSolverGroups:collider.solverGroups()===p.collider.solverGroups()};
       }).filter(Boolean):undefined;
       trace.push({at,fileOffset,bike:bikeAt,speed:b.speed(),handbrake:b.brake,
        onStand:b.onSideStand,sleeping:b.body.isSleeping(),smoke:smokeAt,
        task:p?.order?.kind??null,mounted,collisionWait:!!p?.collisionWait,blocked:p?.blocked,contacts,
        evade:p?.evade&&{kind:p.evade.kind,phase:p.evade.phase,byPlayer:p.evade.byPlayer},
        approach:order?.approach&&{...order.approach.point},
        buildingDetour:p?.walkRound&&{phase:p.walkRound.phase,point:p.walkRound.point,
         next:p.walkRound.route.route[p.walkRound.at]},
        doorDetour:order?.doorRoute?.points[order.doorRoute.at],
        seekingBike:order?.vehicle===bike,seekSeconds:order?.seek});
      }
     }
    }
    if(id===11&&!t.__intro1FailureHook){
     t.__intro1FailureHook=true;
     type GateSample={file:number;at:number;cj:{x:number;y:number;z:number};rider:{x:number;y:number;z:number};health:number};
     const gates:Partial<Record<'first'|'return',GateSample>>=sweep.intro1Gates={};
     const target=t.target;
     t.target=function(this:typeof t,label:number){
      const file=block.start+this.currentInstruction.offset-this.base;
      const gate=file===462584&&label===-9160?'first':file===466832&&label===-13589?'return':undefined;
      if(gate){
       const rider=this.locals.getInt32((gate==='first'?67:66)*4,true);
       gates[gate]??={file,at:g.gameTimeMs(),cj:r.world.pedPosition(1),rider:r.world.pedPosition(rider),health:g.sim.player.health};
      }
      return target.call(this,label);
     };
      const damagePlayer=g.sim.damagePlayer,damage=[] as unknown[];
      g.sim.damagePlayer=function(this:typeof g.sim,...args:Parameters<import('../../src/simulation/Simulation').Simulation['damagePlayer']>){
       const before=this.player.health,at=r.world.pedPosition(1),result=damagePlayer.apply(this,args),event=args[2];
       if(result&&this.player.health<before){
        const car=t.locals.getInt32(51*4,true),ride=r.world.pedVehicle(1);
        const bike=ride>0&&ride===t.locals.getInt32(37*4,true)?m.vehicles.entity(ride):undefined;
        damage.push({at,ms:g.gameTimeMs(),before,after:this.player.health,weapon:event?.weapon,from:event?.from,attacker:event?.attackerHandle,
         speed:bike?.speed(),
         chaseCar:car>0&&m.vehicles.exists(car)?r.world.vehiclePosition(car):null});
        if(damage.length>12)damage.shift();
       }
       return result;
      };
      sweep.finishIntro1Damage=()=>{g.sim.damagePlayer=damagePlayer;return damage;};
     // Direct exits and the death checks that set INTRO1's shared failure flag (45@).
     const failureSites=new Set([455298,457166,457189,462256,462352,462422,462701,464316,464355,464394,
      466582,466621,466861,468727,468766,468823,473852,474930,475072,475232,477507,477548,477607]);
     const original=t.updateCompareFlag;
     t.updateCompareFlag=function(this:typeof t,value:boolean,negated:boolean){
      const instruction=this.currentInstruction,file=block.start+instruction.offset-this.base;
      if(value&&failureSites.has(file)&&!sweep.intro1Failure){
       const local=(i:number)=>this.locals.getInt32(i*4,true),bike=m.vehicles.entity(local(37));
       sweep.intro1Failure={file,command:instruction.name,at:r.world.pedPosition(1),health:g.sim.player.health,
        dead:r.world.isPlayerDead(),arrested:r.world.hasCharBeenArrested(1),lastWeaponDamage:g.sim.lastWeaponDamage,bike:{health:bike?.health,
         wrecked:bike?.wrecked,drowning:bike?.drowning},crew:[65,66,67].map(i=>{
         const handle=local(i);return {handle,health:m.peds.exists(handle)?m.peds.healthOf(handle):null};
        })};
      }
      return original.call(this,value,negated);
     };
    }
    if(traceSweet4&&id===17&&!sweep.sweet4Trace){
     const trace=sweep.sweet4Trace={damage:{} as Record<string,{count:number;loss:number}>,collisionContacts:{} as Record<string,{count:number;loss:number}>,recentDrops:[] as unknown[],
      milestones:{} as Record<number,unknown>,pursuitStart:[] as unknown[],pursuitTail:[] as unknown[],pursuitFirstApproach:[] as unknown[],
      pursuitApproach:[] as unknown[],failure:null as unknown,watched:false,blast:undefined as unknown};
     const original=t.updateCompareFlag;
     t.updateCompareFlag=function(this:any,value:boolean,negated:boolean){
      // These IS_CHAR_DEAD and IS_CAR_DEAD checks go directly to SWE4_04.
      const file=block.start+this.currentInstruction.offset-this.base;
      if(value&&[576735,576740,576745,576784].includes(file)&&!trace.failure){
       const int=(i:number)=>this.locals.getInt32(i*4,true),ride=m.vehicles.entity(int(543));
       const p=ride?.car?.body.translation();
       trace.failure={file,stage:this.globals.getInt32(6637*4,true),wave:int(77),car:{health:ride?.health,wrecked:ride?.wrecked,drowning:ride?.drowning,at:p&&[p.x,-p.z,p.y]},
        crew:[394,401,408].map(i=>({handle:int(i),health:m.peds.healthOf(int(i))}))};
      }
      return original.call(this,value,negated);
     };
     const weapons=g.weapons(),explode=weapons.explode;
     weapons.explode=function(this:any,at:{x:number;y:number;z:number},type:number,victim?:{modelId?:number;lastWeaponDamage?:number},...args:unknown[]){
      const previous=trace.blast;
      trace.blast={type,at:[at.x,-at.z,at.y],sourceModel:victim?.modelId,sourceHandle:victim&&m.vehicles.handleOf(victim),sourceLastWeapon:victim?.lastWeaponDamage};
      try{return explode.call(this,at,type,victim,...args);}finally{trace.blast=previous;}
     };
    }
    if(traceSweet4&&id===17&&!sweep.sweet4Trace.watched){
     const e=m.vehicles.entity(t.locals.getInt32(543*4,true)),trace=sweep.sweet4Trace;
     if(e?.car){
      trace.watched=true;
      let health=e.health;
      Object.defineProperty(e,'health',{configurable:true,get:()=>health,set:(next:number)=>{
       const loss=health-next;
       if(loss>.01){
        const path=(new Error().stack??'').split('\n').slice(2,5).map(line=>line.trim().replace(/https?:\/\/[^/]+\//,'')).join(' < ');
        const row=trace.damage[path]??={count:0,loss:0};
        row.count++;row.loss+=loss;
        const p=e.car.body.translation();
        const by=e.lastDamagedBy,stage=t.globals.getInt32(6637*4,true),wave=t.locals.getInt32(77*4,true);
        let collision;
        if(path.includes('collisionDamage')){
         const world=g.sim.world,sources=g.terrainForProfiling()?.sources;
         const contacts:{kind:string;model:string|number|null;impulse:number;peak:number;normal:number[]}[]=[];
         const body=e.car.body;
         for(let i=0;i<body.numColliders();i++){
          const own=body.collider(i);
          world.contactPairsWith(own,(other:import('@dimforge/rapier3d-compat').Collider)=>{
           if(!other||other.isSensor()||other.handle===g.sim.playerCollider.handle)return;
           const parent=other.parent(),car=parent&&e.otherCar?.(parent.handle),source=sources?.get(other.handle);
           const kind=car?'car':source?.entityKind??(parent&&!parent.isFixed()?'dynamic':'fixed');
           world.contactPair(own,other,(manifold:import('@dimforge/rapier3d-compat').TempContactManifold,flipped:boolean)=>{
            if(!manifold.numSolverContacts())return;
            let impulse=0,peak=0;for(let j=0;j<manifold.numContacts();j++){const n=manifold.contactImpulse(j);impulse+=n;peak=Math.max(peak,n);}
            if(peak<=0)return;
            const n=manifold.normal(),s=flipped?1:-1;
            contacts.push({kind,model:car?.modelId??source?.modelName??null,impulse,peak,normal:[n.x*s,-n.z*s,n.y*s]});
           });
          });
         }
         contacts.sort((a,b)=>b.peak-a.peak);
         const strongest=contacts[0],name=strongest?`${strongest.kind}:${strongest.model??'unknown'}`:'no solver impulse';
         const entry=trace.collisionContacts[`${stage}:${wave}:${name}`]??={count:0,loss:0};
         entry.count++;entry.loss+=loss;
         const pilot=g.scriptCars().missions.get(e);
         collision={intensity:e.collisionIntensity,contacts:contacts.slice(0,4),
          pilot:pilot&&{kind:pilot.kind,goal:[pilot.goal.x,-pilot.goal.z,pilot.goal.y],recovery:pilot.temp?.recoveryMode}};
        }
        trace.recentDrops.push({from:health,to:next,stage,wave,at:[p.x,-p.z,p.y],path,
         weapon:e.lastWeaponDamage,byPed:by?.ped&&m.peds.handleOf(by.ped),blast:trace.blast,collision});
        if(trace.recentDrops.length>24)trace.recentDrops.shift();
       }
       health=next;
      }});
     }
    }
    // The area and locate checks the script makes on CJ, as it makes them (from any subroutine): the last is kept for
    // the bot (window.__scriptPoll), floats read through the thread so a variable's value is the one tested.
    if(!t.__pollHook){t.__pollHook=true;const original=t.updateCompareFlag;
     t.updateCompareFlag=function(this:any,...args:any[]){
      try{const d=this.decoded;if(d&&/^(IS_CHAR_IN_AREA_(ON_FOOT_|IN_CAR_)?[23]D|LOCATE_(STOPPED_)?CHAR_(ANY_MEANS|ON_FOOT|IN_CAR)_[23]D)$/.test(d.name)&&this.readInt(d.parameters[0])===1)
       {const poll={name:d.name,floats:d.parameters.slice(1,7).map((p:any)=>{try{return this.readFloat(p);}catch{return NaN;}}),at:performance.now()};
        const w=window as any;w.__scriptPoll=poll;(w.__scriptPolls??=new Map()).set(poll.name+poll.floats.join(),poll);}}catch{}
      return original.apply(this,args);};}
    // Keep CJ alive and out of trouble.
    if(!nativeState){try{r.world.setPedHealth(1,100);}catch{}g.setWantedLevel(0);}
    // A published cutscene plays: skipped, as the player's skip button would (SkipCutscene), so a sweep is not minutes of them.
    if(skipCutscenes&&r.game.cutscene.running)g.skipCutscene?.();
    // The autopilot. Its candidates are the locate and area tests with literal coordinates round where the thread
    // waits, nearest ahead first; while the thread stays put it moves on to the next every fifteen seconds, since
    // the loop's own exit test and the triggers inside it look alike from here.
    // Only a test whose point is written into it: one asking about a point in variables (SWEET4's 54@ 55@ 56@) has
    // only its radii as numbers, and those were taken for the point (CJ's car set down at (8, 8)).
    const near=block.instructions.filter((x:any)=>Math.abs(x.offset-fileOffset)<900&&/^(LOCATE_(STOPPED_)?(CHAR|PLAYER)_|IS_CHAR_IN_AREA|IS_PLAYER_IN_AREA)/.test(x.name)&&(window as any).__sweepLiteralDestination(x));
    near.sort((a:any,b:any)=>(a.offset<fileOffset?1:0)-(b.offset<fileOffset?1:0)||Math.abs(a.offset-fileOffset)-Math.abs(b.offset-fileOffset));
    const state=sweep.pilot??={offset:-1,since:performance.now(),turn:0,lastKey:'',lastAt:0},now=performance.now();
    if(Math.abs(state.offset-offset)>40){state.offset=offset;state.since=now;state.turn=0;}
    else if(now-state.since>15000){state.since=now;state.turn++;}
    let moved=false,botAction:unknown=null,railChase:RailChaseSample|undefined,recoverBike:number|undefined;
    if(intro2ThreatBarber&&r.game.currentArea===2&&sweep.intro2SawBarber&&m.playerControl&&
     !r.game.menus.inUse.some(Boolean)&&t.globals.getInt32(2749*4,true)===0){
     if(!sweep.barberThreat.armed){
      r.world.givePedWeapon(1,22,17);
      r.world.setPedCurrentWeapon(1,22);
      sweep.barberThreat.armed=true;
     }
     botAction={action:'press fire inside the barber'};
    }
    if(id===15&&(sweep.sweet3Dropoffs||sweep.stageSweet3Attackers)&&m.playerControl&&r.game.currentArea===0){
     const stage=t.locals.getInt32(79*4,true),vehicle=r.globals.getInt32(136*4,true);
     if(stage===2&&fileOffset===535777&&sweep.stageSweet3Attackers&&!sweep.sweet3Attackers){
      const attackers=[89,90].map(i=>t.locals.getInt32(i*4,true));
      if(attackers.every(handle=>m.peds.exists(handle)&&m.peds.healthOf(handle)>0)){
       sweep.sweet3Attackers={fileOffset,attackers};
       for(const handle of attackers)r.world.setPedHealth(handle,0);
       botAction={action:'stage defeat of both original SWEET3 attackers'};
      }
     }
     const stop=stage===3&&fileOffset===538908
      ?{branch:538897,x:2513.3,y:-1671.9,z:12.52}
      :stage===5&&fileOffset===540833
       ?{branch:540822,x:2066.465,y:-1695.444,z:12.555}:undefined;
     if(stop&&sweep.sweet3Dropoffs&&vehicle>0&&r.world.pedVehicle(1)===vehicle&&!sweep.sweet3Dropoffs.some((entry:{stage:number})=>entry.stage===stage)){
      sweep.sweet3Dropoffs.push({...stop,stage,vehicle,from:r.world.pedPosition(1)});
      r.world.clearPedTasks(1);
      r.world.setVehicleCoordinates(vehicle,stop.x,stop.y,stop.z);
      botAction={action:'stage the original SWEET3 drop-off',stage};
     }
    }
    let intro1Keys:string[]|undefined,ryder3Keys:string[]|undefined;
    let lowriderKeys:string[]|undefined;
    if(id===19&&lowriderInput){
     const stage=t.locals.getInt32(34*4,true),step=t.locals.getInt32(35*4,true);
     const rhythm=r.active.find(({thread}:any)=>thread.name==='LOWGAME')?.thread;
     const trace=sweep.lowrider??={};
     if(stage===2&&step>=9&&!trace.tutorialEntry?.some((row:{occupied?:boolean})=>row.occupied)){
      const entry=g.carEntry(),handle=t.locals.getInt32(71*4,true),car=m.vehicles.entity(handle);
      const sample={step,phase:entry.phase??null,reason:entry.cancelReason??null,message:entry.message??null,
       sequence:r.world.getSequenceProgressRecursive?.(1),target:handle,
       driving:r.world.pedVehicle(1),at:r.world.pedPosition(1),carAt:r.world.vehiclePosition(handle),
       entryTarget:!!car&&entry.car===car,occupied:car?.occupied,driver:m.peds.driverOf(handle),control:m.playerControl};
      const signature=JSON.stringify([step,sample.phase,sample.reason,sample.message,sample.sequence,sample.driving,sample.entryTarget,sample.occupied]);
      if(trace.tutorialSignature!==signature){
       trace.tutorialSignature=signature;
       (trace.tutorialEntry??=[]).push(sample);
      }
     }
     if(stage===4&&step===2)trace.beforeWager??=r.game.money;
     if(stage===4&&step>=6)trace.wager??={amount:t.locals.getInt32(276*4,true),balance:r.game.money};
     if(rhythm){
      // LOWGAME's SCM 107928 writes the nearest note; 117023 decodes the right stick into these eight cues.
      const time=rhythm.locals.getInt32(20*4,true),cue=rhythm.locals.getInt32(21*4,true);
      const moves:Record<number,string[]>={9:['Numpad4'],10:['Numpad6'],11:['Numpad4','Numpad8'],12:['Numpad4','Numpad2'],
       13:['Numpad8'],14:['Numpad2'],15:['Numpad6','Numpad8'],16:['Numpad6','Numpad2']};
      lowriderKeys=Math.abs(time)<=38?moves[cue]??[]:[];
      trace.rhythm={trackStatus:r.game.cutsceneTrack.reportedStatus,beat:rhythm.locals.getInt32(22*4,true),
       cue,playerScore:r.globals.getInt32(1018*4,true),opponentScore:r.globals.getInt32(1019*4,true)};
      botAction={action:'follow lowrider rhythm cues'};
     }else if(stage===4&&!m.playerControl&&(step===2||step===4||step===6)){
      botAction={action:'accept lowrider wager or dialogue'};
     }
    }
    if(sweep.stageIntro1First&&!sweep.intro1FirstPlacement&&fileOffset>=462591&&fileOffset<464436&&m.playerControl){
     const bike=t.locals.getInt32(37*4,true),rider=t.locals.getInt32(67*4,true),riderBike=r.world.pedVehicle(rider);
     if(r.world.pedVehicle(1)===bike&&riderBike>0){
      r.world.setVehicleCoordinates(bike,1644.773,-1051.334,22.898);
      r.world.setVehicleCoordinates(riderBike,1647.773,-1051.334,22.898);
      sweep.intro1FirstPlacement={at:fileOffset,bike,rider,riderBike};
      botAction={action:'stage the first INTRO1 rendezvous'};
     }
    }
    if(!botAction&&intro1Keyboard&&id===11&&fileOffset>=461621&&fileOffset<464909&&m.playerControl){
     const ride=t.locals.getInt32(37*4,true),bike=m.vehicles.entity(ride);
     if(ride>0&&r.world.pedVehicle(1)===ride&&bike?.occupied){
      if(!sweep.intro1KeyboardRoute&&bike.scriptDriven)r.world.clearPedTasks(1);
      const p=bike.body.translation(),q=bike.body.rotation(),v=bike.body.linvel();
      const x=p.x,y=-p.z,speed=Math.hypot(v.x,v.z);
      const fx=-2*(q.x*q.z+q.w*q.y),fy=1-2*(q.x*q.x+q.y*q.y);
      const forwardSpeed=v.x*fx-v.z*fy;
      // Follow the first native sequence via street corners, rather than continually replacing CJ's driving task.
      const route=intro1SouthRoute?[[962,-1128],[986,-1148],[1198,-1148],[1213,-1148],[1213,-1210],
       [1213,-1278],[1340,-1278],[1340,-1243],[1441,-1243],[1452,-1242],[1452,-1164],
       [1479,-1164],[1479,-1100],[1479,-1045],[1587,-1040],[1644.773,-1051.334]]:
       intro1NorthRoute==='early'?[[962,-1128],[986,-1148],[1068,-1148],[1085,-1145],
       [1085,-1108],[1085,-1071],[1086,-1042],[1163,-1042],[1266,-1042],[1368,-1041],
       [1432,-1037],[1515,-1039],[1587,-1040],[1644.773,-1051.334]]:
       intro1NorthRoute==='late'?[[962,-1128],[986,-1148],[1244,-1148],[1266,-1147],
       [1266,-1095],[1266,-1043],[1320,-1042],[1368,-1041],[1432,-1037],[1515,-1039],
       [1587,-1040],[1644.773,-1051.334]]:
       intro1NorthRoute==='road-centers'?[[962,-1128],[986,-1148],[1335,-1147],intro1WideTurn?[1361,-1145]:[1357.375,-1143.125],
       intro1WideTurn?[1361.5,-1123.75]:[1357.875,-1123.75],[1361,-1097.625],[1365.25,-1078],[1368.125,-1060.125],
       [1368.375,-1036.375],[1391.75,-1035.625],[1432,-1033.75],[1515,-1039],
       [1587,-1040],[1644.773,-1051.334]]:[[962,-1128],[986,-1148],[1325,intro1WideTurn?-1153:-1150],
       intro1WideTurn?[1362,-1154]:[1349,-1148],intro1WideTurn?[1367,-1131]:[1362,-1135],[1363,-1080],
       [1390,-1039],[1515,-1039],[1587,-1040],[1644.773,-1051.334]];
      let i=sweep.intro1KeyboardRoute??0;
      const tightTurn=(j:number)=>intro1NorthRoute==='road-centers'&&(j===3||j===8);
      const arrival=(j:number)=>j===route.length-1?5:tightTurn(j)?3.2:(intro1WideTurn||intro1NorthRoute==='early')&&j===3?4:7;
      while(i<route.length-1&&Math.hypot(route[i][0]-x,route[i][1]-y)<arrival(i))i++;
      sweep.intro1KeyboardRoute=i;
      const dx=route[i][0]-x,dy=route[i][1]-y,distance=Math.hypot(dx,dy);
      const angle=Math.atan2(fx*dy-fy*dx,fx*dx+fy*dy),steer=angle-bike.body.angvel().y*.10;
      const fastLeg=i===2||i===(intro1SouthRoute?14:intro1NorthRoute==='early'||intro1NorthRoute==='road-centers'?12:intro1NorthRoute==='late'?9:7);
      // Past the first hillside turn, brake for corners rather than every short road segment.
      const next=route[i+1],turn=next?Math.abs(Math.atan2(dx*(next[1]-route[i][1])-dy*(next[0]-route[i][0]),
       dx*(next[0]-route[i][0])+dy*(next[1]-route[i][1]))):Math.PI;
      const pace=intro1NorthRoute==='road-centers'&&i>=4
       ?Math.abs(angle)>.45||distance<16&&turn>.65?7:20
       :fastLeg?20:distance<15||Math.abs(angle)>.45?7:14;
      intro1Keys=[];
      if(i!==route.length-1||distance>arrival(i)){
       if(steer>.1)intro1Keys.push('ArrowLeft');else if(steer<-.1)intro1Keys.push('ArrowRight');
       if(speed<pace)intro1Keys.push('KeyW');else if(speed>pace+2)intro1Keys.push('Space');
      }else if(speed>1)intro1Keys.push('Space');
      if(speed<.5&&distance>=arrival(i)&&intro1Keys.includes('KeyW')){
       const ms=g.gameTimeMs();sweep.intro1StoppedAt??=ms;
       const elapsed=ms-sweep.intro1StoppedAt;
       if(elapsed>750){
        const car=m.vehicles.entity(t.locals.getInt32(51*4,true)),chaseBody=car?.car?.body;
        const touching=!!chaseBody&&bike.hasBodyContact(car);
        const physics=g.sim.world as import('@dimforge/rapier3d-compat').World;
        const sources=g.terrainForProfiling()?.sources,fleet=g.fleet();
        const contacts=new Map<number,{model:string;forwardAlignment:number}>();
        for(let j=0;j<bike.body.numColliders();j++){
         const own=bike.body.collider(j);
         physics.contactPairsWith(own,other=>{
          const body=other.parent()?.handle;
          if(other.isSensor()||body===bike.body.handle)return;
          physics.contactPair(own,other,manifold=>{
           if(manifold.numContacts()===0)return;
           const normal=manifold.normal(),forwardAlignment=Math.abs(normal.x*fx-normal.z*fy);
           if(forwardAlignment<=(contacts.get(other.handle)?.forwardAlignment??-1))return;
           const vehicle=body===undefined?undefined:fleet?.carByBody(body)??fleet?.vehicleByBody(body);
           contacts.set(other.handle,{model:sources?.get(other.handle)?.modelName??(vehicle?`vehicle ${vehicle.modelId}`:'unidentified collider'),forwardAlignment});
          });
         });
        }
        const blockers=[...contacts.values()].filter(contact=>contact.forwardAlignment>.25);
        const trace=sweep.intro1Stall??=[];
        const previous=trace.at(-1),since=previous?ms-previous.ms:Infinity;
        if(since>=1000||since>=250&&previous.touching!==touching){
         const at=chaseBody?.translation();
         trace.push({ms,x,y,z:p.y,waypoint:i,touching,chaseCar:at&&[at.x,-at.z,at.y],speed,steer,
          health:g.sim.player.health,gas:bike.gasPedal,brake:bike.brakePedal,wheels:bike.audio.contactWheels,contacts:[...contacts.values()]});
         if(trace.length>12)trace.splice(1,1);
        }
        if(intro1Reverse&&(touching||blockers.length))sweep.intro1ReverseUntil=ms+1500;
        // Charge and release the BMX's ordinary hop input to try to get up from a near standstill.
        if(!intro1Reverse&&elapsed%1800<650)intro1Keys.push('ControlLeft');
       }
      }else sweep.intro1StoppedAt=undefined;
      if(intro1Reverse&&(sweep.intro1ReverseUntil??0)>g.gameTimeMs()){
       sweep.intro1StoppedAt=undefined;
       const trace=sweep.intro1ReverseInput??=[],ms=g.gameTimeMs();
       if(trace.length<24&&(!trace.length||ms-trace.at(-1).ms>=100))
        trace.push({ms,x,y,forwardSpeed,gas:bike.gasPedal,brake:bike.brakePedal});
       intro1Keys=['KeyS',steer>0?'ArrowRight':'ArrowLeft'];
      }
      botAction={action:'ride BMX with keyboard',waypoint:i,keys:intro1Keys};
     }
    }
    if(nativeState&&id===29&&t.name==='SMOKE3'){
     const int=(i:number)=>t.locals.getInt32(i*4,true),ride=int(54),trainHandle=int(40);
     const smoke=m.peds.rideOf(r.globals.getInt32(130*4,true));
     const playerRide=r.world.pedVehicle(1),engine=m.vehicles.entity(trainHandle)?.carriage,bike=m.vehicles.entity(ride);
     const stage=int(80),trace=sweep.smoke3Trace;
     if(stage===3&&trace&&!trace.returnStart){
      const at=r.world.pedPosition(1);
      trace.returnStart={ms:g.gameTimeMs(),at,needsRailExit:at.y>=-550&&at.y<-230&&at.x<2740};
     }
     const needsRailExit=stage===3&&trace?.returnStart?.needsRailExit&&!trace.roadHandoff;
     const lastFall=trace?.ejections.at(-1);
     if(stage===3&&!playerRide&&bike?.body.isEnabled()&&!bike.wrecked&&lastFall&&
      (needsRailExit||g.gameTimeMs()-lastFall.ms<16000))recoverBike=ride;
     if(m.playerControl&&ride>0&&playerRide===ride&&smoke?.vehicle===ride&&!smoke.offset){
      const body=bike?.car?.body;
      if(body&&bike.occupied&&!bike.scriptDriven){
       const p=body.translation(),q=body.rotation(),v=body.linvel();
       if(needsRailExit&&p.y<11&&Math.hypot(p.x-roadHandoff[0],-p.z-roadHandoff[1])<4)
        trace.roadHandoff={ms:g.gameTimeMs(),at:r.world.pedPosition(1),playerRide,smokeRide:smoke.vehicle};
       const leavingTracks=needsRailExit&&!trace.roadHandoff;
       // Keep keyboard steering beside the track until the roof is clear or the recorded route ends.
       if(leavingTracks||stage===2&&engine&&-p.z<railEndY){
        const roof=leavingTracks?[]:[34,35,36,37].map(int).filter(h=>m.peds.exists(h)&&!m.peds.isDead(h)&&m.peds.rideOf(h)?.vehicle===trainHandle&&m.peds.rideOf(h)?.offset);
        if(leavingTracks||roof.length){
         let tail=engine;while(tail?.next)tail=tail.next;
         const trainRear:RailChaseSample['trainRear']=tail?
          [tail.position[0]-tail.forward[0]*tail.model.boxLength/2,tail.position[1]-tail.forward[1]*tail.model.boxLength/2]:[p.x,-p.z];
         const traffic:RailChaseSample['traffic'][number][]=[];
         const fleet=g.fleet() as import('../../src/simulation/WorldFleet').WorldFleet|undefined;
         for(const car of fleet?.cars??[]){
          if(car.disposed||!car.car.body.isEnabled())continue;
          const b=car.assets.collision.bounds,center=car.worldPoint({x:b.center[0],y:b.center[1],z:b.center[2]});
          if(Math.abs(center.y-p.y)>3||Math.hypot(center.x-p.x,center.z-p.z)>70)continue;
          const origin=car.car.body.translation(),velocity=car.car.body.linvel();
          const halfAxes=[[b.max[0]-b.min[0],0,0],[0,b.max[1]-b.min[1],0],[0,0,b.max[2]-b.min[2]]]
           .map(([x,y,z])=>{
            const axis=car.worldPoint({x:x/2,y:y/2,z:z/2});return [axis.x-origin.x,origin.z-axis.z] as const;
           });
          traffic.push({center:[center.x,-center.z],velocity:[velocity.x,-velocity.z],halfAxes});
         }
         // The opposing freight shares this shoulder through the hillside bend.
         if(-p.z>=-708)for(const train of fleet?.trains??[]){
          const {body,carriage}=train;
          const [x,y,z]=carriage.position;
          if(train.disposed||carriage.trackId===engine?.trackId||!body.isEnabled()||Math.abs(z-p.y)>4||Math.hypot(x-p.x,y+p.z)>95)continue;
          const b=train.asset.collision!.bounds,halfWidth=(b.max[0]-b.min[0])/2,halfLength=carriage.model.boxLength/2;
          const [rx,ry]=carriage.right,[fx,fy]=carriage.forward,velocity=body.linvel();
          traffic.push({center:[x+rx*b.center[0]+fx*b.center[1],y+ry*b.center[0]+fy*b.center[1]],
           velocity:[velocity.x,-velocity.z],halfAxes:[[rx*halfWidth,ry*halfWidth],[fx*halfLength,fy*halfLength]]});
         }
         railChase={position:[p.x,-p.z],forward:[-2*(q.x*q.z+q.w*q.y),1-2*(q.x*q.x+q.y*q.y)],
          speed:Math.hypot(v.x,v.z),yawRate:body.angvel().y,trainSpeed:Math.abs(engine?.speed??0)*50,
          roof:roof.map(h=>{const {x,y}=r.world.pedPosition(h);return [x,y];}),trainRear,traffic,leavingTracks};
         botAction={action:leavingTracks?'ride to the coastal road':'ride beside the rails'};
        }
       }
      }
     }
     if(stage===2){
      const trace=sweep.smoke3Trace??={parkedCar:[],handoffs:[],ejections:[],riding:false,lastCarState:''};
      // A fall is recoverable while the train is still in play. Go back to the actual bike and use the enter key.
      if(engine&&!playerRide&&bike?.body.isEnabled()&&!bike.wrecked&&trace.ejections.length&&
       [34,35,36,37].some(i=>m.peds.exists(int(i))&&!m.peds.isDead(int(i))))recoverBike=ride;
      trace.crossingCar??=m.vehicles.entity(int(57));
      // Releasing the script handle does not remove the wreck from the world.
      const parked=trace.crossingCar?.disposed?undefined:trace.crossingCar;
      const at=r.world.pedPosition(1),ms=g.gameTimeMs();
      if(int(108)>0||parked){
       const p=parked?.car?.body.translation(),covered=p?g.sim.collisionLoaded(p.x,p.z):null;
       const state={stage:int(108),covered,waiting:parked?.waitingForCollision??null,enabled:parked?.car?.body.isEnabled()??null,
        health:parked?.health??null,engineHit:parked?parked.lastDamagedBy?.car===m.vehicles.entity(trainHandle):null};
       const key=JSON.stringify(state);
       if(key!==trace.lastCarState){trace.lastCarState=key;trace.parkedCar.push({ms,at,train:engine?.position,car:p,...state});}
      }
      if(trace.riding!==!!railChase){
       trace.riding=!!railChase;trace.handoffs.push({ms,at,riding:trace.riding,playerRide,smokeRide:smoke?.vehicle,
        control:m.playerControl,occupied:bike?.occupied,scriptDriven:bike?.scriptDriven,knockdown:g.sim.knockdown,train:engine?.position});
      }
      // Capture the solver step of a dismount before the objective bot can act.
      if(railChase&&!bike.__sweepEjectionTrace){
       bike.__sweepEjectionTrace=true;
       const original=bike.afterStep;
       bike.afterStep=function(this:import('../../src/simulation/WorldBike').WorldBike){
        const occupied=this.occupied,result=original.call(this);
        if(occupied&&!this.occupied){
         const {world}=g.sim,sources=g.terrainForProfiling()?.sources,fleet=g.fleet();
         const contacts:{model:string;impulse:number;body?:number;at?:{x:number;y:number;z:number};velocity?:{x:number;y:number;z:number}}[]=[];
         for(let i=0;i<this.body.numColliders();i++){
          const own=this.body.collider(i);
          world.contactPairsWith(own,(other:import('@dimforge/rapier3d-compat').Collider)=>{
           const owner=other.parent()?.handle;
           if(other.isSensor()||owner===this.body.handle)return;
           world.contactPair(own,other,(manifold:import('@dimforge/rapier3d-compat').TempContactManifold)=>{
            let impulse=0;for(let j=0;j<manifold.numContacts();j++)impulse+=manifold.contactImpulse(j);
            if(impulse<=0)return;
            const vehicle=owner===undefined?undefined:fleet.carByBody(owner)??fleet.vehicleByBody(owner)??[...fleet.trains].find(train=>train.body.handle===owner);
            const model=vehicle&&vehicle===trace.crossingCar?'SMOKE3 parked car':
             sources?.get(other.handle)?.modelName??(vehicle?`vehicle ${vehicle.modelId}`:`body ${owner??'fixed'}`);
            const otherBody=other.parent();
            contacts.push({model,impulse,body:owner,at:otherBody?.translation(),velocity:otherBody?.linvel()});
           });
          });
         }
         trace.ejections.push({ms:g.gameTimeMs(),at:this.body.translation(),knockdown:g.sim.knockdown,
          contacts:contacts.sort((a,b)=>b.impulse-a.impulse).slice(0,5)});
        }
        return result;
       };
      }
     }
    }
    if(bot&&id===25&&sweep.ryder3Compound?.last.stage===10){
     const trace=sweep.ryder3Compound,cargo=trace.cargo.last;
     // The original script throws on release of circle after its power meter passes 20.
     let charging=false;
     if(m.playerControl&&cargo.attached&&cargo.caught<10&&trace.last.ryderAlive){
      const source=r.world.activeCameraSource(),ped=r.world.pedMatrix(trace.last.ryder);
      const target={x:ped.position.x+ped.forward.x+.5*ped.up.x,y:ped.position.y+ped.forward.y+.5*ped.up.y,
       z:ped.position.z+ped.forward.z+.5*ped.up.z};
      const truck=r.world.getCarSpeedVector(trace.last.car),train=r.world.getCarSpeedVector(cargo.caboose);
      const speed={x:truck.x-train.x,y:truck.y-train.y,z:truck.z-train.z};
      const aim=(window as any).__ryder3CargoAim(source,target,speed,50,-g.sim.world.gravity.y);
      const front=r.world.activeCameraFront(),alignment=aim?aim.x*front.x+aim.y*front.y+aim.z*front.z:0;
      if(aim){
       const render=g.render();
       render.yaw=Math.atan2(-aim.x,aim.y);
       render.pitch=-Math.atan2(aim.z,Math.hypot(aim.x,aim.y));
      }
      const now=g.gameTimeMs(),shot=trace.cargo.shot;
      charging=(!!aim||cargo.charge>0)&&(!shot||now-shot.at>shot.flight*1000+200)&&
       (cargo.charge<100||!!aim&&alignment<.9995);
      if(cargo.charge===100&&aim&&!charging&&(!shot||now-shot.at>shot.flight*1000+200)){
       trace.cargo.shot={at:now,flight:aim.time};
       (trace.cargo.aims??=[]).push({at:now,flight:aim.time,alignment,source,target,train});
      }
     }
     ryder3Keys=charging?['ControlLeft']:[];
     botAction={action:charging?'charge Ryder3 cargo throw':'release or wait for Ryder3 cargo',...cargo};
    }
    // The objective bot first: while a blip asks something, it plays and the locate autopilot waits.
    if(bot&&!railChase&&!intro1Keys&&!botAction){
     // INTRO2 needs one purchase per stop. Quit through the menu once its budget shows a sale.
     const {currentArea,stats,menus}=r.game;
     const doneShopping=intro2Before&&menus.inUse.some(Boolean)&&(currentArea===2&&(intro2LeaveBarber||intro2ThreatBarber||stats.get(31)>intro2Before.hairdressing)||currentArea===5&&stats.get(20)>intro2Before.food);
     const coastalReturn=id===29&&!!sweep.smoke3Trace?.roadHandoff;
     const intro1Ride=id===11&&m.playerControl&&r.world.pedVehicle(1)===t.locals.getInt32(37*4,true);
     const leg=intro1Ride&&fileOffset>=461621&&fileOffset<464443?'outbound':
      intro1Ride&&fileOffset>=466766&&fileOffset<468865?'return':undefined;
     const waypoints=leg==='outbound'?sweep.intro1FirstRoute:leg==='return'?sweep.intro1ReturnRoute:undefined;
     try{botAction=doneShopping?{action:'menu back'}:(window as any).__missionBotTick(.5,id===17&&sweet4Standoff,recoverBike,coastalReturn,id===15&&sweet3CrewOnly,verifySweet3,waypoints&&{leg,waypoints},intro1Reverse);}catch(error){botAction={error:String(error)};}
     const decision=botAction as {action?:string;keys?:string[]}|null;
     if(decision?.action==='reverse INTRO1 BMX away from a blocked contact')intro1Keys=decision.keys;
    }
    if(traceSweet4&&id===17){
     const stage=t.globals.getInt32(6637*4,true),{milestones,pursuitStart,pursuitTail,pursuitFirstApproach,pursuitApproach}=sweep.sweet4Trace;
     if(stage>=5&&stage<=7&&!milestones[stage]){
      milestones[stage]={wave:t.locals.getInt32(77*4,true),wanted:r.game.wanted.level,at:r.world.pedPosition(1),botAction,
       radar:r.game.radar.traces.filter((b:any)=>b.tracking&&!b.shortRange&&b.display!==0&&b.sprite===63).map((b:any)=>b.position)};
     }
     if(stage===6){
      const handle=t.locals.getInt32(543*4,true),car=m.vehicles.entity(handle);
      if(car?.car){
       const pilot=g.scriptCars().missions.get(car),p=car.car.body.translation(),v=car.car.body.linvel();
       const nearBay=Math.hypot(p.x-2067.4,p.z-1831.2)<65;
       const order=(window as any).__missionBot?.drive;
       // A newly queued bot order is not the controller result from the last simulation step.
       const entry={wallTimeMs:now,gameTimeMs:g.gameTimeMs(),at:[p.x,-p.z,p.y],velocity:[v.x,-v.z,v.y],heading:r.world.vehicleHeading(handle),wheels:car.wheelsOnGround,
        health:car.health,botAction,playerDrivingTask:car.occupied&&car.scriptDriven,arrest:arrestState(),
        wantedLevel:r.game.wanted.level,chaos:r.game.wanted.chaos,area:r.game.currentArea,weatherRegion:g.weather().region,
        order:order?.vehicle===handle?{cruise:order.requestedCruise,style:order.style,mode:order.driveStyle,goal:[order.x,order.y,order.z]}:null,
        pedals:{gas:car.gasPedal,brake:car.audio.brakePedal,handbrake:car.audio.handbrake},
        autopilot:car.autopilot?.native??null,roadControl:pilot?.roadControl??null,
        mission:pilot&&{kind:pilot.kind,cruise:pilot.cruise,style:pilot.style,goal:[pilot.goal.x,-pilot.goal.z,pilot.goal.y],link:pilot.link?.to.position,
         next:(pilot.route[0]??pilot.cruiseNext)?.to.position,previous:pilot.previousLink?.to.position,recovery:pilot.temp?.recoveryMode,tempAction:pilot.temp?.action??null}};
       if(pursuitStart.length<40)pursuitStart.push(entry);
       pursuitTail.push(entry);if(pursuitTail.length>64)pursuitTail.shift();
       if(nearBay){
        if(pursuitFirstApproach.length<32)pursuitFirstApproach.push(entry);
        pursuitApproach.push(entry);if(pursuitApproach.length>64)pursuitApproach.shift();
       }
      }
     }
    }
    // With the bot playing, the locate teleport is a last resort: only after a minute with no blip asking anything
    // (a tick between a cutscene clearing the blips and the next objective adding them sent CJ ahead of his homies).
    if(botAction||!bot)state.botIdleSince=now;
    const ahead=nativeState||botAction||bot&&now-(state.botIdleSince??now)<60000?undefined:near.length?near[state.turn%near.length]:undefined;
    const mayMove=m.playerControl&&!r.game.cutscene.running&&!g.entryExits()?.active;
    // A loop that waits for CJ in a car or on a bike the script named (the BMX, Sweet's Greenwood) puts him in it.
    // Not while the bot is playing: it gets into what the blips ask, and a check nearby may only be a fail test.
    const ride=block.instructions.find((x:any)=>x.offset>=fileOffset-40&&x.offset<fileOffset+200&&/^IS_CHAR_(SITTING_)?IN_CAR$/.test(x.name));
    // Never with the bot: in a cut it does nothing, and SMOKE3's cut at Unity Station takes CJ out of the car its main loop
    // asks about, and he was put straight back in.
    if(ride&&!bot&&mayMove&&!((r.world.pedVehicle(1)??0)>0)){
     try{if(t.readInt(ride.parameters[0])===1){const car=t.readInt(ride.parameters[1]);if(m.vehicles.exists(car)&&now-state.lastAt>8000){r.world.warpPedIntoCar(1,car);state.lastAt=now;moved=true;}}}catch{}
    }
    if(ahead&&mayMove){
     const destination=(window as any).__sweepLiteralDestination(ahead),manager=g.entryExits(),door=playerOnly&&manager?(window as any).__sweepEntranceForDestination(destination,g.state().lighting.area,manager.pool):undefined;
     const {x,y,z}=door??destination;
     // Every char the same condition group tests goes there: those sent to this point, and those a char-to-char
     // locate wants beside CJ. A char test names its ped through a variable the thread reads.
     const group=block.instructions.filter((x:any)=>x.offset>=ahead.offset-80&&x.offset<ahead.offset+160&&/^LOCATE_CHAR_/.test(x.name));
     const handles=new Set<number>([1]);
     for(const x of group){
      try{
       if(playerOnly)continue;
       if(x.name===ahead.name)handles.add(t.readInt(x.parameters[0]));
       else if(/_CHAR_[23]D$/.test(x.name)&&t.readInt(x.parameters[0])===1)handles.add(t.readInt(x.parameters[1]));
      }catch{}
     }
     // A ped on a bike or in a car goes with it; a point just visited is left a few seconds for the teleport's
     // terrain hold before it is tried again.
     const key=`${x.toFixed(1)},${y.toFixed(1)}`;
     if(state.lastKey!==key||now-state.lastAt>8000){
      let k=0;
      for(const handle of handles){
       try{
        const p=r.world.pedPosition(handle),hx=x+k*3,hz=z??r.world.groundZFor3DCoord?.(hx,y,1000)??p.z;k++;
        if(Math.hypot(p.x-hx,p.y-y,z===undefined?0:p.z-hz)<=2)continue;
        const vehicle=r.world.pedVehicle(handle);
        if(vehicle!==undefined&&vehicle>0)r.world.setVehicleCoordinates(vehicle,hx,y,hz);else r.world.setPedCoordinates(handle,hx,y,hz);
        moved=true;
       }catch{}
      }
      if(moved){state.lastKey=key;state.lastAt=now;}
     }
    }
    // What the loop it sits in asks: the instructions just after where it waits.
    const loop=block.instructions.filter((x:any)=>x.offset>=fileOffset&&x.offset<fileOffset+160).map((x:any)=>x.name).filter((n:string)=>!/^(IF|GOTO|GOTO_IF_FALSE|WAIT|GOSUB)$/.test(n)).slice(0,8);
    // The watched peds: position, vehicle, speed and the drive mission CAutoPilot runs for it.
    // The wanted level and the police units within 40 units, with their CCarAI mission: cops pinning CJ or trying to bust
    // him out of a mission car stall the objective.
    const pol=g.police?.(),cops=(pol?.units??[]).filter((u:any)=>{if(u.car.disposed||!u.car.car.body.isValid())return false;const c=u.car.car.body.translation();const q=r.world.pedPosition(1);return Math.hypot(c.x-q.x,-c.z-q.y)<40;}).map((u:any)=>u.mission).join('/');
    const me=r.world.pedPosition(1),watched=[...((globals as number[]).length?[`$${g.sim.money} ${(globals as number[]).map(n=>`g${n}=${(t as any).globals.getInt32(n*4,true)}`).join(' ')}`]:[]),...((localInts as number[]).length?[(localInts as number[]).map(n=>`${n}@=${t.locals.getInt32(n*4,true)}`).join(' ')]:[]),...((localFloats as number[]).length?[(localFloats as number[]).map(n=>`${n}@=${t.locals.getFloat32(n*4,true).toFixed(1)}`).join(' ')]:[]),`W${pol?.law?.level??'?'}${cops?` cops ${cops}`:''}${(()=>{
     // Script peds standing where the browser's collision window left them (bc3a443d): a mission waiting on one shows here.
     const n=(m.peds.handles as number[]).filter(h=>m.peds.entity(h)?.collisionWait).length;return n?` colwait ${n}`:'';})()}${(()=>{
     // The area the script has on (SET_AREA_VISIBLE) and the entry-exit manager's state, when either is not idle.
     const enex=g.state?.().entryExits,area=r.game.currentArea??0;return area||enex?.state||enex?.active?` area ${area} enex ${enex?.state}${enex?.active?' '+enex.active:''}`:'';})()} CJ ${me.x.toFixed(0)},${me.y.toFixed(0)},${me.z.toFixed(0)} ${(r.world.pedVehicle?.(1)??0)>0?`riding ${r.world.pedVehicle(1)}${(()=>{const car=m.vehicles.entity(r.world.pedVehicle(1));return car?.car?.body?`${car.waitingForCollision?' WAIT':''}${car.car.body.isEnabled()?'':' OFF'}${car.frozen?' FROZEN':''} w${car.wheelsOnGround??'?'}`:'';})()} hp ${(()=>{try{return Math.round(r.world.vehicleHealth?.(r.world.pedVehicle(1)));}catch{return '?';}})()} ${(()=>{const car=m.vehicles.entity(r.world.pedVehicle(1)),mi=car?g.scriptCars().missions.get(car):undefined,lv=car?.car?.body?.linvel?.()??car?.body?.linvel?.();return `${lv?Math.hypot(lv.x,lv.z).toFixed(1):'?'}m/s ${mi?`${mi.kind}->${mi.goal.x.toFixed(0)},${(-mi.goal.z).toFixed(0)}${mi.temp?.recoveryMode!==undefined?` rec${mi.temp.recoveryMode}`:''}`:'no mission'}`;})()}`:'on foot'}`,...(watch as string[]).map(local=>{
     // A `g` prefix names a global ($131, Sweet in SWEET1) rather than a mission local.
     const handle=String(local).startsWith('g')?(t as any).globals.getInt32(Number(String(local).slice(1))*4,true):t.locals.getInt32(Number(local)*4,true);
     const seq=(()=>{try{const n=r.world.pedSequenceProgress?.(handle);return n===undefined||n<0?'':` seq${n}`;}catch{return '';}})()
      // The ped's running order and whether it follows the player (the group's default task).
      +(()=>{try{const e=m.peds.entity(handle),d=e?.driveBy;return e?` ${e.order?.kind??'idle'}${e.order?.kind==='playAnim'?`:${e.order.clip}`:''}${e.follow?' fol':''}${e.view?.reactionName?` r:${e.view.reactionName}`:''}${d?` driveby:${d.target.handle??d.target.kind}/${d.shots}${(traceSweet4||id===15)&&d.sight?` sight:${d.sight.clear?'open':'blocked'}`:''}${id===15?` ammo:${e.weapon?.ammo}/${d.gun.rounds} reload:${d.gun.reload.toFixed(1)}`:''}`:''}`:'';}catch{return '';}})();
     try{const p=r.world.pedPosition(handle),v=r.world.pedVehicle?.(handle)??0,car=v>0?m.vehicles.entity(v):undefined,mission=car?g.scriptCars().missions.get(car):undefined,lv=car?.car?.body?.linvel?.()??car?.body?.linvel?.();
      return `${local}@ ${p.x.toFixed(0)},${p.y.toFixed(0)},${p.z.toFixed(0)}${seq} ${v>0?`veh ${v} ${lv?Math.hypot(lv.x,lv.z).toFixed(1):'?'}m/s ${mission?`${mission.kind}->${mission.goal.x.toFixed(0)},${(-mission.goal.z).toFixed(0)} r${mission.route?.length??0}${mission.temp?.recoveryMode!==undefined?` rec${mission.temp.recoveryMode}`:''}`:'no mission'} ${(()=>{const q=(car.car?.body??car.body)?.rotation?.();return q?`up${(1-2*(q.x*q.x+q.z*q.z)).toFixed(2)}`:'';})()} ${(car.car?.body??car.body)?.isEnabled?.()===false?'DISABLED':''} ${car.autopilot?.native?`g${car.autopilot.native.gas.toFixed(1)} s${car.autopilot.native.steerAngle.toFixed(2)} b${car.autopilot.native.brake.toFixed(1)}`:''}`:'on foot'}`;}
     catch(e){return `${local}@ ${handle} ${String(e).slice(0,40)}`;}
    })];
    if(railChase&&railChase.position[0]>2150&&railChase.speed<2){
     const body=m.vehicles.entity(r.world.pedVehicle(1)).car.body,world=g.sim.world;
     const sources=g.terrainForProfiling()?.sources,fleet=g.fleet(),contacts=new Set<string>();
     for(let i=0;i<body.numColliders();i++){
      const own=body.collider(i);
      world.contactPairsWith(own,(other:import('@dimforge/rapier3d-compat').Collider)=>{
       if(!other||other.isSensor())return;
       world.contactPair(own,other,(manifold:import('@dimforge/rapier3d-compat').TempContactManifold)=>{
        if(!manifold.numSolverContacts()||Math.abs(manifold.normal().y)>.7)return;
        const owner=other.parent()?.handle,car=owner===undefined?undefined:fleet?.carByBody(owner);
        contacts.add(sources?.get(other.handle)?.modelName??(car?`car ${car.modelId}`:`body ${owner??'fixed'}`));
       });
      });
     }
     if(contacts.size)watched.push(`rail contacts ${[...contacts].join(', ')}`);
    }
    if(traceSweet4&&botAction&&typeof botAction==='object'&&'target' in botAction){
     const plan=(window as any).__missionBot?.crewPlan,goal=plan?.vantage;
     if(plan?.target===botAction.target)watched.push(`crew target ${plan.target} at ${plan.at.x.toFixed(1)},${plan.at.y.toFixed(1)},${plan.at.z.toFixed(1)}`
      +` rejected ${plan.rejected.length}${goal?` ${goal.route} goal ${goal.point.x.toFixed(1)},${goal.point.y.toFixed(1)},${goal.point.z.toFixed(1)}`:''}`);
    }
    // A watched ped losing health, with what hurt him: the first sign of a homie about to fail the mission.
    const hurt:string[]=[],hp=(window as any).__watchHp??={};
    // CJ's last vehicle: a line whenever it loses over 50 health, is wrecked or drowning, or is gone, with where it is
    // (a mission failing on IS_CAR_DEAD for a car that was fine a few seconds before).
    {const w=window as any,now=r.world.pedVehicle?.(1)??0;if(now>0)w.__sweepCar=now;const h=w.__sweepCar;
     if(h){const e=m.vehicles.entity(h),state=!m.vehicles.exists(h)?'gone':!e?'building':e.disposed?'disposed':e.wrecked?'wrecked':e.drowning?'drowning':'ok';
      const health=e&&!e.disposed?Math.round(e.health):-1,t=e&&!e.disposed?(e.car?.body??e.body).translation():undefined,last=w.__sweepCarLast;
      if(!last||state!==last.state||last.health-health>50)hurt.push(`CAR ${h} ${state} hp ${health}${t?` at ${t.x.toFixed(0)},${(-t.z).toFixed(0)},${t.y.toFixed(1)}`:''} fire ${!!e?.onFire} ${new Error().stack?.split('\n').slice(0,1).join('')}`);
      w.__sweepCarLast={state,health};}}
    for(const local of watch as string[]){
     const handle=String(local).startsWith('g')?(t as any).globals.getInt32(Number(String(local).slice(1))*4,true):t.locals.getInt32(Number(local)*4,true);
     let health:number;try{health=r.world.pedHealth(handle);}catch{continue;}
     // The ped's health field records the call stack of each drop, so a loss nothing else accounts for names its code.
     const entity=m.peds.entity(handle);
     if(entity&&!entity.__healthWatched){
      let value=entity.health;entity.__healthWatched=true;
      Object.defineProperty(entity,'health',{configurable:true,get:()=>value,set:(v:number)=>{if(v<value)entity.__healthDrop=`${value}->${v} at ${(new Error().stack??'').split('\n').slice(2,6).map((l:string)=>l.trim().replace(/https?:\/\/[^/]+\//,'').replace(/\?[^:]*/,'')).join(' < ')}`;value=v;}});
     }
     if(hp[local]!==undefined&&health<hp[local]){
      const by=m.peds.entity(handle)?.lastDamagedBy,car=by?.car,ped=by?.ped;
      hurt.push(`${local}@ ${hp[local]}->${health} by ${by?.player?'CJ':car?`car ${car.model?.name??car.modelId??'?'}${car===g.sim?.playerCar?' (CJ)':''}`:ped?`ped ${ped.model??ped.modelName??'?'}`:'?'} weapon ${m.peds.entity(handle)?.lastWeaponDamage??'?'} ${m.peds.entity(handle)?.__healthDrop??''}`);
     }
     hp[local]=health;
    }
    return {ended:false,offset,name:t.currentInstruction?.name??null,moved,gaveUp,loop,said:said(),bot:botAction,watched,hurt,railChase,intro1Keys,lowriderKeys,ryder3Keys,barberDeparture:sweep.intro2BarberDeparture};
   },[id,playerOnly,bot,nativeState,intro2Before,watch,globals,localInts,localFloats,traceSweet4,sweet4Standoff,smoke3RailEndY,smoke3RoadHandoff,watchRyderExit,skipCutscenes,intro1Keyboard,intro1WideTurn,intro1NorthRoute,intro1SouthRoute,intro1Reverse,sweet3CrewOnly,verifySweet3,stageCrash1Pickup,stageCrash1House,stageSweet5Rescue,stageLateSweetTravel,lowriderInput,stageDrugs3Docks,intro2LeaveBarber,intro2ThreatBarber] as const);
   samples++;lastSample=samples;previous=last;last=s;
   const keys=s.lowriderKeys??s.ryder3Keys??(s.railChase?smoke3RailKeys(s.railChase):s.intro1Keys);
   const tapBmx=intro1PedalTaps&&s.intro1Keys?.includes('KeyW');
   keySampleMs=s.lowriderKeys?25:keys?70:500;
   if(keys){
    for(const key of driveKeys)if(!keys.includes(key)&&!(tapBmx&&key==='ShiftLeft')){await page.keyboard.up(key);driveKeys.delete(key);}
    for(const key of keys)if(!driveKeys.has(key)){await page.keyboard.down(key);driveKeys.add(key);}
   }else if(driveKeys.size)await releaseDriveKeys();
   if(tapBmx){
    // Keep the tap pair in one browser turn so release does not erase the native button memory.
    await page.evaluate(()=>{
     const canvas=document.querySelector('canvas')!;
     canvas.dispatchEvent(new KeyboardEvent('keyup',{code:'ShiftLeft',key:'Shift',bubbles:true}));
     canvas.dispatchEvent(new KeyboardEvent('keydown',{code:'ShiftLeft',key:'Shift',shiftKey:true,bubbles:true}));
    });
    driveKeys.add('ShiftLeft');
   }
   // The bot picks a shop menu's item with the cross button (sprint), as the interior-shops spec does.
   if((s.bot as {action?:string}|null)?.action==='menu accept'){await page.keyboard.down('ShiftLeft');await page.waitForTimeout(150);await page.keyboard.up('ShiftLeft');}
   // Triangle is the enter-car key.
   if((s.bot as {action?:string}|null)?.action==='menu back'){await page.keyboard.down('KeyF');await page.waitForTimeout(150);await page.keyboard.up('KeyF');}
   // The enter-car key for a car the bot has walked up to.
   if(['press enter car','press carry button'].includes((s.bot as {action?:string}|null)?.action??'')){await page.keyboard.down('KeyF');await page.waitForTimeout(150);await page.keyboard.up('KeyF');}
   if((s.bot as {action?:string}|null)?.action==='press fire inside the barber'){await page.keyboard.down('ControlLeft');await page.waitForTimeout(150);await page.keyboard.up('ControlLeft');}
   if((s.bot as {action?:string}|null)?.action==='press collect'){await page.keyboard.down('Tab');await page.waitForTimeout(150);await page.keyboard.up('Tab');}
   if((s.bot as {action?:string}|null)?.action==='accept lowrider wager or dialogue'){await page.keyboard.down('ShiftLeft');await page.waitForTimeout(150);await page.keyboard.up('ShiftLeft');}
   // Rocket launchers require their first-person aim mode; the fire helper does not bypass that native gate.
   const aimingRpg=!!(s.bot as {aimRpg?:boolean}|null)?.aimRpg;
   if(aimingRpg!==rpgAimHeld){
    if(aimingRpg){await page.locator('canvas').first().hover();await page.mouse.down({button:'right'});}else await page.mouse.up({button:'right'});
    rpgAimHeld=aimingRpg;
   }
   // The bot's decisions as they change, and a progress line every twenty samples.
   const decision=s.bot?JSON.stringify(s.bot):null;if(decision&&decision!==timeline.at(-1)?.decision)timeline.push({at:samples,offset:s.offset??-1,decision});
   for(const h of s.hurt??[])console.log(`sweep ${id} sample ${samples} HURT ${h}`);
   // SWEEP_ACTIONS=1: a line whenever the bot's action changes, between the progress lines.
   if(process.env.SWEEP_ACTIONS){const action=(s.bot as {action?:string}|null)?.action??'';if(action!==lastAction){lastAction=action;console.log(`sweep ${id} sample ${samples} ACT ${decision??''} ${(s.watched??[]).join(' | ')}`);}}
   // SWEEP_SHOTS=1: a screenshot every hundred samples, to see what a stall looks like.
   if(process.env.SWEEP_SHOTS&&samples%100===0){mkdirSync('artifacts/port/shots',{recursive:true});await page.screenshot({path:`artifacts/port/shots/${id}-${samples}.png`}).catch(()=>{});}
   if(samples%20===0)console.log(`sweep ${id} sample ${samples} offset ${s.offset} ${s.name} ${decision??''} ${(s.said??[]).join(',')} ${(s.watched??[]).join(' | ')}`);
   if(s.ended){ended=true;break;}
   if(s.moved)teleports++;
   if(s.bot)botSamples++;
   maxOffset=Math.max(maxOffset,s.offset??0);if(s.name)waits.set(s.name,(waits.get(s.name)??0)+1);
   if(s.gaveUp.length||('barberDeparture' in s&&s.barberDeparture))break;
  }
  await releaseDriveKeys();
  if(rpgAimHeld)await page.mouse.up({button:'right'});
  const {size,name,sites,skipped,gaveUp,passDelta,scenes,pending,skipInput}=await page.evaluate(id=>{
   const w=window as any,m=w.__game.missionForProfiling(),s=w.__sweep,game=m.runtime.game,b=s.missions[id];
   const name=b.instructions.find((x:any)=>x.name==='SCRIPT_NAME')?.parameters[0]?.value??String(id);
   const sites=b.instructions.filter((x:any)=>x.name==='LOAD_CUTSCENE'||x.name==='REGISTER_MISSION_PASSED');
   // Include helpers and concurrent scripts. Attribute only the delta within this launch window.
   const skipped:string[]=[];
   for(const [key,e] of m.skipped){
    const count=e.count-(s.skipCounts.get(key)??0);
    if(count>0)skipped.push((e.thread===name?'':e.thread+':')+e.command+'×'+count);
   }
   game.cutscene.onPlayback=undefined;
   m.runtime.world.isCutsceneSkipButtonBeingPressed=s.readSkip;
   return {size:b.end-b.start,name,sites,skipped,gaveUp:m.gaveUp.slice(s.failureStart),
    passDelta:game.stats.get(147)-s.passStart,skipInput:s.skipInput,scenes:s.scenes,pending:game.cutscene.hasFinished?undefined:game.cutscene.name};
  },id);
  // START_NEW_SCRIPT prepends the contact, but SCRIPT_NAME runs on its first scheduler pass.
  if(intro2Before&&ended&&!intro2ThreatBarber&&!intro2LeaveBarber)
   await expect.poll(async()=>(await intro2State()).sweetContact).toBe(true);
  const intro2After=intro2Before?await intro2State():undefined;
  const intro2HealthCue=await healthCue?.evaluate(stop=>stop());
  await healthCue?.dispose();
  const barberThreat=intro2ThreatBarber?await page.evaluate(()=>(window as any).__sweep.barberThreat):undefined;
  const sweet4After=sweet4Before?await sweet4State():undefined;
  const sweetAfter=sweetBefore?await sweetState():undefined;
  const sweet5Rescue=id===18?await page.evaluate(()=>{
   const w=window as any;
   return {...w.__sweep.sweet5Rescue,shots:w.__missionBot?.sweet5Shots};
  }):undefined;
  const crashAfter=crashBefore?await crashState():undefined;
  const crash1Milestones=id===22?await page.evaluate(()=>(window as any).__sweep.crash1Milestones):undefined;
  const drugs3Docks=id===23?await page.evaluate(()=>{
   const w=window as any;
   return {...w.__sweep.drugs3Docks,lockShots:w.__missionBot?.dockLock};
  }):undefined;
  const justBusinessFight=id===30?await page.evaluate(()=>{
   const w=window as any;
   return {...w.__missionBot?.justBusinessFight,milestones:w.__sweep.justBusinessMilestones};
  }):undefined;
  const guns1Crates=id===24?await page.evaluate(()=>(window as any).__sweep.guns1Crates):undefined;
  const guns1After=guns1Before?await ryderState():undefined;
  const ryder2Docks=id===26?await page.evaluate(()=>(window as any).__sweep.ryder2Docks):undefined;
  const ryder3Compound=id===25?await page.evaluate(()=>(window as any).__sweep.ryder3Compound):undefined;
  const ryder2After=ryder2Before?await ryderState():undefined;
  const ryder3After=ryder3Before?await ryderState():undefined;
  const smoke3After=smoke3Before?await smoke3State():undefined;
  const smoke3Trace=smoke3Before?await page.evaluate(()=>{
   const trace=(window as any).__sweep.smoke3Trace;
   return trace?{parkedCar:trace.parkedCar,handoffs:trace.handoffs,ejections:trace.ejections,returnStart:trace.returnStart,roadHandoff:trace.roadHandoff}:undefined;
  }):undefined;
  const sweet4Trace=sweet4Before?await page.evaluate(()=>(window as any).__sweep.sweet4Trace):undefined;
  const intro1Failure=id===11?await page.evaluate(()=>(window as any).__sweep.intro1Failure):undefined;
  const intro1FirstPlacement=id===11?await page.evaluate(()=>(window as any).__sweep.intro1FirstPlacement):undefined;
  const intro1Gates=id===11?await page.evaluate(()=>(window as any).__sweep.intro1Gates):undefined;
  const intro1SmokeMount=id===11&&watch.includes('65')?await page.evaluate(()=>(window as any).__sweep.intro1SmokeMount):undefined;
  const intro1ReturnStalls=(intro1ReturnRoute||intro1FirstRoute)&&id===11?await page.evaluate(()=>(window as any).__missionBot.intro1ReturnStalls):undefined;
  const intro1After=intro1Before?await intro1State():undefined;
  const intro1Damage=id===11?await page.evaluate(()=>(window as any).__sweep.finishIntro1Damage?.()):undefined;
  const {intro1Stall,intro1ReverseInput}=id===11&&intro1Keyboard?await page.evaluate(()=>{
   const {intro1Stall,intro1ReverseInput}=(window as any).__sweep;
   return {intro1Stall,intro1ReverseInput};
  }):{};
  const {ryderExit,ryderRegroup,ryderDoor}=id===14&&watchRyderExit?await page.evaluate(()=>{
   const {ryderExit,ryderRegroup,ryderDoor}=(window as any).__sweep;
   return {ryderExit:ryderExit?.map(({key,...state}:any)=>state),ryderRegroup,ryderDoor:ryderDoor?.map(({key,...state}:any)=>state)};
  }):{};
  const {sweet3Failure,sweet3Gates,sweet3Dropoffs,sweet3Attackers}=id===15?await page.evaluate(()=>{
   const {sweet3Failure,sweet3Gates,sweet3Dropoffs,sweet3Attackers}=(window as any).__sweep;
   return {sweet3Failure,sweet3Gates,sweet3Dropoffs,sweet3Attackers};
  }):{};
  const sweet1Spray=id===13&&watchSweet1Spray?await page.evaluate(()=>(window as any).__sweep.finishSweet1Spray()):undefined;
  const lateSweetPlacement=stageLateSweetTravel&&(id===19||id===20)?await page.evaluate(()=>(window as any).__sweep.lateSweetPlacement):undefined;
  const lowrider=id===19&&lowriderInput?await page.evaluate(()=>(window as any).__sweep.lowrider):undefined;
  const sweet7Failure=id===20?await page.evaluate(()=>(window as any).__sweep.sweet7Failure):undefined;
  const cat2Failure=id===42?await page.evaluate(()=>(window as any).__sweep.cat2Failure):undefined;
  const pageErrors=errors.slice(before);
  const alignment=checkAlignment(missionReferences(sites),{started:start,ended,passed:last?.passed??null,
   passDelta,scenes,pending,skipInput,skipped,gaveUp,pageErrors});
  const result={id,name,started:start,ended,sweetContactLaunch,gaveUp,skipped,pageErrors,
   alignment:{...alignment,passDelta,scenes,pending,skipInput},terrainWarnings:terrainWarnings.slice(warningStart),cat2Failure,intro1SmokeMount,
   intro2HealthCue,intro1SurfaceReturn:id===11&&intro1SurfaceReturn?true:undefined,intro1Launch:freshIntro1?'johnson-house':undefined,
   intro1TutorialTravel:freshIntro1?keyboardTutorial?'keyboard':'assisted':undefined,
   passed:last?.passed??null,said:last?.said??[],saidBefore:previous?.said??[],barberDeparture:last?.barberDeparture,barberThreat,
   reached:+(maxOffset/size*100).toFixed(1),waitingOn:last?.ended?null:last?.name??null,waitingAt:last?.ended?null:last?.offset??null,loop:last?.loop??[],teleports,botSamples,samples,
   topWaits:[...waits].sort((a,b)=>b[1]-a[1]).slice(0,5),timeline:timeline.slice(0,80),intro1Failure,intro1Damage,intro1Stall,intro1ReverseInput,intro1FirstPlacement,intro1Gates,intro1ReturnStalls,intro1Before,intro1After,ryderExit,ryderRegroup,ryderDoor,sweet1Spray,intro2Before,intro2After,sweetBefore,sweetAfter,sweet3Failure,sweet3Gates,sweet3Dropoffs,sweet3Attackers,sweet4Before,sweet4After,sweet4Trace,sweet5Rescue,lateSweetPlacement,lowrider,sweet7Failure,smoke3Before,smoke3After,smoke3Trace,crashBefore,crashAfter,crash1Milestones,drugs3Docks,guns1Crates,guns1Before,guns1After,ryder2Docks,ryder2Before,ryder2After,ryder3Compound,ryder3Before,ryder3After,justBusinessFight};
  results.push(result);console.log(JSON.stringify(result));
  const report=earlySweetChain?'early-sweet-chain':intro2ThreatBarber?'intro2-threat-barber':intro2LeaveBarber?'intro2-leave-barber':verifyIntro2?'intro2-replay':verifySweet2?'sweet2-replay':verifySweet1?'sweet1-replay':verifySweet3?'sweet3-replay':verifySmoke3?'smoke3-replay':traceSweet4?sweet4Standoff?'sweet4-standoff-trace':'sweet4-trace':nativeState?'native-state-sweep':'sweep';
  const reportPath=process.env.SWEEP_REPORT_PATH??`artifacts/port/${report}.json`;
  mkdirSync(dirname(reportPath),{recursive:true});writeFileSync(reportPath,JSON.stringify({generated:new Date().toISOString(),seconds,results},null,1)+'\n');
  if(verifyAlignment)expect(alignment.issues,JSON.stringify(result.alignment)).toEqual([]);
  if(guns1Before&&guns1After&&process.env.SWEEP_REQUIRE_RYDER1_PASS==='1'){
   expect(result).toMatchObject({started:true,ended:true,passed:'RYDER_1',gaveUp:[],skipped:[],pageErrors:[]});
   expect(guns1Crates).toMatchObject({firstCarry:{area:8},outdoorCarry:{crate:expect.any(Number)}});
   expect(guns1Crates.loaded).toBeGreaterThanOrEqual(4);
   expect(guns1After).toMatchObject({passes:guns1Before.passes+1,respect:guns1Before.respect+3,
    control:true,area:0,wanted:0,missionRunning:false,storyStage:guns1Before.storyStage+1});
  }
  if(stageIntro1First&&id===11)expect(intro1FirstPlacement,'the first INTRO1 rendezvous was staged').toBeDefined();
  if(id===25&&(process.env.SWEEP_REQUIRE_RYDER3_CARGO==='1'||result.passed==='RYDER_3')){
   expect(result).toMatchObject({started:true,gaveUp:[],skipped:[],pageErrors:[]});
   expect(ryder3Compound?.cargoComplete).toMatchObject({file:802783,caught:10,attached:true});
   expect(ryder3Compound.cargoComplete.remaining).toBeGreaterThan(0);
  }
  if(ryder3Before&&ryder3After&&result.passed==='RYDER_3'){
   expect(result.ended).toBe(true);
   expect(ryder3After).toMatchObject({cash:ryder3Before.cash,passes:ryder3Before.passes+1,respect:ryder3Before.respect+7,
    control:true,area:0,wanted:0,missionRunning:false,storyStage:ryder3Before.storyStage+1});
  }
  if(freshIntro1){
   expect(intro1Before).toMatchObject({cash:350,passes:0,respect:0,storyStage:0});
   expect(result).toMatchObject({started:true,ended:true,passed:'INTRO_1',teleports:0,gaveUp:[],skipped:[],pageErrors:[]});
   expect(intro1FirstPlacement).toBeUndefined();
  }
  if(intro1Before&&intro1After&&result.passed==='INTRO_1'){
   expect(result).toMatchObject({ended:true,gaveUp:[],pageErrors:[]});
   expect(intro1Gates).toMatchObject({first:{file:462584},return:{file:466832}});
   expect(intro1After).toEqual({cash:intro1Before.cash,passes:intro1Before.passes+1,respect:intro1Before.respect+3,
    control:true,area:0,wanted:0,missionRunning:false,storyStage:intro1Before.storyStage+1});
  }
  if(stageLateSweetTravel&&(id===19||id===20))expect(lateSweetPlacement,'outbound travel was staged after the original entry gates').toBeDefined();
  if(stageSweet5Pickup&&id===18){
   expect(sweet5Rescue).toMatchObject({maxDefeated:5,pickup:{seated:true}});
   const car=sweet5Rescue.pickup.car;
   expect(sweet5Rescue.boarded).toMatchObject({car,playerRide:car,rides:[car,car]});
  }
  if(stageDrugs3Docks&&id===23){
   expect(drugs3Docks?.placement,'the original dock arrival was staged').toBeDefined();
   expect(drugs3Docks?.maxStage,'the original dock sequence restored player control').toBeGreaterThanOrEqual(8);
  }
  if(stageRyder2Docks&&id===26)expect(ryder2Docks?.placement,'the original Ryder2 dock arrival was staged').toBeDefined();
  if(stageRyder2Cargo&&id===26){
   expect(ryder2Docks).toMatchObject({keypads:[2,2],maxLoaded:6,onForklift:{stage:5,loaded:0,required:6}});
   expect(ryder2Docks.cargo.map((entry:{loaded:number})=>entry.loaded)).toEqual([0,1,2,3,4,5]);
  }
  if(ryder2Before&&ryder2After&&(result.passed==='RYDER_2'||stageRyder2Lockup)){
   if(stageRyder2Lockup)expect(ryder2Docks?.lockupPlacement,'the van reached the lockup neighborhood before staging').toBeDefined();
   expect(result).toMatchObject({ended:true,passed:'RYDER_2',gaveUp:[],skipped:[],pageErrors:[]});
   expect(ryder2Docks).toMatchObject({keypads:[2,2],onForklift:{stage:5},backInVan:{stage:6,loaded:6,required:6}});
   const {van,forklift}=ryder2Docks.onForklift;
   expect(van).not.toBe(forklift);
   expect(ryder2Docks.onForklift.ride).toBe(forklift);
   expect(ryder2Docks.backInVan).toMatchObject({van,ride:van});
   expect(ryder2Docks.lockupEntered).toMatchObject({file:831894,van,ride:van});
   expect(ryder2After).toMatchObject({cash:ryder2Before.cash,passes:ryder2Before.passes+1,respect:ryder2Before.respect+5,
    control:true,area:0,wanted:0,missionRunning:false,storyStage:ryder2Before.storyStage+Number(ryder2Before.upgradesEnabled),
    gangUpgrade:ryder2Before.upgradesEnabled?1:ryder2Before.gangUpgrade});
  }
  if(lowrider?.wager){
   expect(lowrider.wager.amount).toBe(50);
   expect(lowrider.wager.balance).toBe(lowrider.beforeWager-50);
   if(result.passed==='SWEET_6')expect(sweetAfter?.cash).toBe(lowrider.wager.balance+100);
  }
  if(verifySweet6){
   expect(result.passed).toBe('SWEET_6');
   expect(lowrider).toMatchObject({wager:{amount:50},rhythm:{playerScore:expect.any(Number),opponentScore:expect.any(Number)}});
   expect(lowrider.rhythm.playerScore).toBeGreaterThan(lowrider.rhythm.opponentScore);
  }
  if(intro2ThreatBarber&&intro2Before&&intro2After){
   expect(result).toMatchObject({started:true,ended:true,passed:null,gaveUp:[],skipped:[],pageErrors:[],
    said:expect.arrayContaining(['INT2_14','M_FAIL']),barberThreat:{armed:true,failure:{file:481678,area:2,haircut:0,threat:1}}});
   expect(intro2After).toMatchObject({area:2,control:true,missionRunning:false,storyStage:intro2Before.storyStage,
    passes:intro2Before.passes,respect:intro2Before.respect,hairdressing:intro2Before.hairdressing});
  }else if(intro2LeaveBarber&&intro2Before&&intro2After){
   expect(result).toMatchObject({started:true,ended:false,passed:null,gaveUp:[],skipped:[],pageErrors:[],
    barberDeparture:{area:0,haircut:0,threat:0}});
   expect(intro2After).toMatchObject({area:0,missionRunning:true,storyStage:intro2Before.storyStage,
    passes:intro2Before.passes,respect:intro2Before.respect,hairdressing:intro2Before.hairdressing});
  }else if(intro2Before&&intro2After){
   expect(result).toMatchObject({started:true,ended:true,passed:'INTRO_2',gaveUp:[],skipped:[],pageErrors:[]});
   expect(intro2HealthCue).toMatchObject({wrongPhase:0,cleared:true});
   expect(intro2HealthCue!.shown).toBeGreaterThan(0);
   expect(intro2HealthCue!.hidden).toBeGreaterThan(0);
   expect(intro2After).toMatchObject({passes:intro2Before.passes+1,respect:intro2Before.respect+3,control:true,area:0,missionRunning:false,
    storyStage:intro2Before.storyStage+1,sweetContact:true});
   const haircutCost=intro2After.hairdressing-intro2Before.hairdressing,mealCost=intro2After.food-intro2Before.food;
   expect(haircutCost).toBeGreaterThan(0);
   expect((await inspectHead(page)).face).not.toBe(initialFace);
   expect(mealCost).toBeGreaterThan(0);
   expect(intro2HealthCue!.meals).toHaveLength(1);
   const {before,after}=intro2HealthCue!.meals[0];
   expect(after.cash).toBe(before.cash-mealCost);
   expect(after.meals).toBe(before.meals+1);
   if(mealCost===2){
    const restored=Math.min(20,Math.trunc(before.limit-Math.fround(before.health)));
    expect(after.health).toBe(Math.fround(Math.fround(before.health)+restored));
    expect(after.credit).toBe(before.credit+Math.max(0,restored));
    expect(after.fat).toBe(Math.min(1000,Math.fround(before.fat+(20-restored)/2)));
    expect(after.hours).toBe(0);
   }
   expect(intro2After.cash).toBe(expectedRyderBalance(intro2Before.cash,haircutCost,mealCost));
   if(!earlySweetChain)await test.step('the contact created by INTRO2 starts SWEET1',async()=>{
    if(reloadIntro2){
     await saveAndReloadAtJohnsonHouse({stage:2,passes:intro2After.passes,progress:2,respect:intro2After.respect});
     expect(await intro2State()).toMatchObject({cash:intro2After.cash,storyStage:2,passes:intro2After.passes,respect:intro2After.respect});
     expect(await page.evaluate(()=>{
      const r=(window as any).__game.missionForProfiling().runtime;
      const icon=(global:number)=>r.game.radar.traces[r.game.radar.index(r.globals.getInt32(global*4,true))]?.sprite;
      return {sweet:icon(435)===r.globals.getInt32(442*4,true),barber:icon(1736),pizza:icon(1737),
       gym:icon(449),gang:r.game.zones.gangStrength('IWD1',0),intro:r.active.some(({thread}:any)=>thread.name==='INTRO'||thread.name==='INT')};
     })).toEqual({sweet:true,barber:7,pizza:29,gym:63,gang:20,intro:false});
     await leaveJohnsonHouse();
    }
    await enterSweetContact(13,62245,'SWEET1');
    expect(errors).toEqual([]);
   });
  }
  if(id===14&&sweetBefore&&sweetAfter&&(requireSweet1bPass||result.passed==='SWEET1B')){
   expect(result).toMatchObject({started:true,ended:true,passed:'SWEET1B',teleports:0,gaveUp:[],skipped:[],pageErrors:[]});
   expect(sweetAfter).toMatchObject({cash:sweetBefore.cash,passes:sweetBefore.passes+1,respect:sweetBefore.respect+3,
    storyStage:sweetBefore.storyStage+1,control:true,area:0,wanted:0,missionRunning:false});
  }
  if(id!==14&&sweetBefore&&sweetAfter&&(!laterSweet||result.passed)){
   const pass=verifySweet1?'SWEET_1':verifySweet2?'SWEET_2':verifySweet3?'SWEET_3':`SWEET_${id-13}`;
   expect(result).toMatchObject({started:true,ended:true,passed:pass,gaveUp:[],skipped:[],pageErrors:[]});
   expect(sweetAfter).toMatchObject({passes:sweetBefore.passes+1,storyStage:sweetBefore.storyStage+1,
    control:true,area:0,missionRunning:false});
   const respect=verifySweet1?3:verifySweet2?4:verifySweet3?5:id===18?7:id===20?10:undefined;
   if(respect!==undefined)expect(sweetAfter.respect).toBe(sweetBefore.respect+respect);
   if(laterSweet)expect(sweetAfter).toMatchObject({wanted:0,...(id===19?{lowridersUnlocked:true}:{})});
   if(id===18||id===20)expect(sweetAfter.cash).toBe(sweetBefore.cash);
   if(id===18){
    expect(sweet5Rescue?.gates.map(({file}:{file:number})=>file)).toEqual([596914,598433,602902]);
    expect(sweet5Rescue?.maxDefeated).toBe(5);
    const car=sweet5Rescue?.boarded?.car;
    expect(car).toBeGreaterThan(0);
    expect(sweet5Rescue?.boarded).toMatchObject({playerRide:car,rides:[car,car]});
    expect(sweet5Rescue?.gates.at(-1)?.playerRide).toBe(car);
   }
   if(verifySweet3){
    expect(sweetAfter).toMatchObject({cash:sweetBefore.cash+200,wanted:0});
    expect(sweet3Gates?.map(({file}:any)=>file)).toEqual([538897,540822]);
    expect(sweet3Gates?.every(({vehicle,playerVehicle}:any)=>vehicle>0&&vehicle===playerVehicle)).toBe(true);
    expect(result.teleports).toBe(0);
   }
   if(stageSweet3Attackers)expect(sweet3Attackers).toMatchObject({fileOffset:535777,attackers:[expect.any(Number),expect.any(Number)]});
   if(stageSweet3Dropoffs)expect(sweet3Dropoffs).toMatchObject([
    {stage:3,branch:538897,reached:{x:expect.any(Number)}},{stage:5,branch:540822,reached:{x:expect.any(Number)}},
   ]);
   if(verifySweet1){
    expect(sweetAfter.cash).toBe(sweetBefore.cash+200);
    // The bedroom pickup at SCM 509396 uses native one-eighth-unit coordinates.
    expect(sweet1Spray).toMatchObject({peakAlpha:255,end:{tagAfterCleanup:255,wanted:0,sprayAmmo:1000,
     sprayPickup:{model:365,type:15,ammo:1000,position:{x:2492.5,y:-1700.75,z:1017.75}}}});
    if(earlySweetChain){
     if(reloadSweet1){
      const tags=await page.evaluate(()=>(window as any).__game.state().progression.tags);
      expect(tags.length).toBeGreaterThan(0);
      await saveAndReloadAtJohnsonHouse({stage:3,passes:sweetAfter.passes,progress:3,respect:sweetAfter.respect});
      expect(await sweetState()).toMatchObject({storyStage:1,cash:sweetAfter.cash,passes:sweetAfter.passes,respect:sweetAfter.respect});
      expect(await page.evaluate(()=>{
       const g=(window as any).__game,r=g.missionForProfiling().runtime;
       const spray=r.game.pickups.at(r.globals.getInt32(6537*4,true));
       return {tags:g.state().progression.tags,gang:r.game.zones.gangStrength('IWD1',0),spray};
      })).toMatchObject({tags,gang:30,spray:{model:365,type:15,ammo:1000,position:{x:2492.5,y:-1700.75,z:1017.75}}});
      await leaveJohnsonHouse();
     }
     const sweet1bLaunch=await enterSweetContact(14,62297,'SWEET1B');
     Object.assign(result,{sweet1bLaunch});
     writeFileSync(reportPath,JSON.stringify({generated:new Date().toISOString(),seconds,results},null,1)+'\n');
     expect(errors).toEqual([]);
    }
   }
  }
  if(nativeState&&sweet4Before&&sweet4After&&(verifySweet4||result.passed==='SWEET_4')){
   expect(result).toMatchObject({started:true,ended:true,passed:'SWEET_4',gaveUp:[],skipped:[],pageErrors:[]});
   expect(sweet4After).toMatchObject({
    cash:sweet4Before.cash+500,resprays:sweet4Before.resprays+1,evaded:sweet4Before.evaded+2,
    passes:sweet4Before.passes+1,respect:sweet4Before.respect+6,freeResprays:false,
    wanted:0,control:true,frozen:false,missionRunning:false,
   });
  }
  if(smoke3Before&&(verifySmoke3||result.passed==='SMOKE_3')){
   expect(result).toMatchObject({started:true,ended:true,passed:'SMOKE_3',gaveUp:[],skipped:[],pageErrors:[]});
   expect(smoke3After).toEqual({passes:smoke3Before.passes+1,respect:smoke3Before.respect+5,control:true,missionRunning:false,missionFlag:0});
  }
  if(id===30&&result.passed==='SMOKE_4'){
   expect(result).toMatchObject({started:true,ended:true,gaveUp:[],skipped:[],pageErrors:[]});
   const milestones=justBusinessFight?.milestones;
   expect([929555,929562]).toContain(milestones?.warehouseExit?.file);
   expect([931139,931146,931185]).toContain(milestones?.exteriorExit?.file);
   expect(milestones?.recordingStart).toMatchObject({file:933639,recording:250});
  }
  if(id===22&&requireCrash1Pass)expect(result.passed).toBe('CRASH_1');
  if(crashBefore&&crashAfter&&(result.passed||verifyDrugs3)){
   expect(result).toMatchObject({started:true,ended:true,passed:id===23?'CRASH_3':id===22?'CRASH_1':'CRASH_2',gaveUp:[],skipped:[],pageErrors:[]});
   expect(crashAfter).toMatchObject({passes:crashBefore.passes+1,control:true,area:0,missionRunning:false});
   if(id===23){
    expect(drugs3Docks?.maxStage).toBeGreaterThanOrEqual(9);
    expect(drugs3Docks?.lockDamaged).toMatchObject({file:734626});
    expect(crashAfter).toMatchObject({cash:crashBefore.cash,crashStage:crashBefore.crashStage+1,wanted:0});
   }else if(id===22){
    expect(crash1Milestones).toMatchObject({windows:5,firstInside:{windows:5},escapeGate:{file:698559,flag:1,area:0},
     homeGate:{file:699415,area:0},homeWave:{file:700365,progress:1}});
    const {denise,deniseRide,playerRide}=crash1Milestones.homeGate;
    expect([Math.abs(denise.x-2402.307),Math.abs(denise.y+1727.530),Math.abs(denise.z-12.391)]
     .every(distance=>distance<=3.001)).toBe(true);
    if(deniseRide>0)expect(playerRide).toBe(deniseRide);
    expect(crashAfter).toMatchObject({cash:crashBefore.cash,crashStage:crashBefore.crashStage+1,deniseUnlocked:true,wanted:0});
   }else{
    expect(crashAfter).toMatchObject({sweetStage:crashBefore.sweetStage+1,respect:crashBefore.respect+40,wanted:0,
     protectionPickup:{x:2502,y:-1686.375,z:13}});
   }
  }
 }
 }finally{if(page!==firstPage)await page.close();}
});
