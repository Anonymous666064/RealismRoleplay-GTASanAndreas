import {test,expect} from '@playwright/test';
import type {ScmRuntime} from '../../src/engine/ScmRuntime';
/** CGame::Initialise starts MAIN.SCM, and the frame loop runs its opening and streamed threads. */
test('the published game runs the original script’s opening',async({page})=>{
 test.setTimeout(300000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:60000});
 await expect.poll(async()=>await page.evaluate(()=>(window as any).__game.scm()?.started??false),{timeout:30000}).toBe(true);
 // Wait for the opening's main-script threads. Nearby streamed object scripts start independently.
 await expect.poll(()=>page.evaluate(()=>{
  const runtime:ScmRuntime=(window as any).__game.missionForProfiling().runtime;
  return runtime.active.filter(({thread})=>!thread.isExternal).length;
 }),{timeout:30000}).toBeGreaterThanOrEqual(26);
 // The intro plays two cutscenes and sets its own time of day while it does; waiting for them keeps this test
 // reading one moment of the script rather than whichever moment the machine happened to reach. PROLOG1 plays (22 s
 // at the airport) before PROLOG3 is asked for.
 await expect.poll(()=>page.evaluate(()=>{
  const scm=(window as any).__game.scm();
  return scm.cutscenes>=2&&scm.requestedModels>0&&scm.areasCleared>0;
 }),{timeout:120000}).toBe(true);
 const {scm,threads,parachuteUsers}=await page.evaluate(()=>{
  const game=(window as any).__game,runtime:ScmRuntime=game.missionForProfiling().runtime,scripts=runtime.game.streamedScripts;
  const threads=runtime.active.filter(({thread})=>!thread.isExternal).map(({thread})=>thread.name);
  const parachuteUsers=scripts.at(scripts.findStreamedScript('player_parachute')).users;
  return {scm:game.scm(),threads,parachuteUsers};
 });
 console.log('SCM '+JSON.stringify(scm));
 // The clock the script set, the relationships it declared and the wanted ceiling it chose.
 // The opening sets eight o'clock, and the intro then sets its own half past six, which is one of the fifty
 // times the script itself sets. CClock is the world's clock too: it has run on from there, a minute a second.
 expect(scm.clock.hours).toBe(6);expect(scm.clock.minutes).toBeGreaterThanOrEqual(30);expect(scm.clock.minutes).toBeLessThan(45);
 const world=await page.evaluate(()=>(window as any).__game.state().timeMinutes);
 expect(Math.floor(world/60)).toBe(6);expect(Math.abs(world%60-scm.clock.minutes)).toBeLessThan(3);
 expect(scm.relationships).toBe(22);
 // CGarages, filled from the world's fifty named grge rows.
 expect(scm.garages).toBe(50);
 // MAIN passes two ceilings: six, and then the four Los Santos starts under.
 expect(scm.maximumWantedLevel).toBe(4);
 expect(scm.totalMissions).toBe(147);
 expect(scm.progressTotal).toBe(187);
 // Its zone population reached the world's real zones.
 expect(scm.zones).toBeGreaterThan(100);
 // The opening now carries through the pickups, the restart points, the stunt jumps and the car generators.
 expect(scm.restartPoints).toEqual({hospitals:8,police:7});
 expect(scm.stuntJumps).toBe(70);
 expect(scm.carGenerators).toBe(208);
 expect(scm.objects).toBeGreaterThan(0);
 expect(scm.gaveUp).toEqual([]);
 // The intro asked for two cutscenes, a model and an area clear on its way through.
 expect(scm.cutscenes).toBe(2);
 expect(scm.requestedModels).toBeGreaterThan(0);
 expect(scm.areasCleared).toBeGreaterThan(0);
 expect(threads).toHaveLength(26);
 expect(threads).toEqual(expect.arrayContaining(['A_CONT','APCHECK','COLLS','CRANES','GFAGNT','GYM','HJ','INTMAN','INTRO','MAIN','TRAINSL']));
 // MAIN streams player_parachute (PLCHUTE) only when the player has weapon 46, the parachute.
 expect(parachuteUsers).toBe(0);
 // INTRO loaded its own block of mission text.
 expect(scm.missionText).toBe('INTRO1');
 // MAIN dressed the player and asked for their model to be rebuilt, and left them in control of themselves.
 expect(scm.playerModelsBuilt).toBe(1);
 expect(scm.playerControl).toBe(true);
 expect(scm.stopped).toBeNull();
 expect(scm.entryExitFlags).toBe(41);
 // The zone population block ran: the script set the population of its own zones.
 expect(scm.zonesTouched).toBe(292);
 // The script's own player creation point is recorded; the browser had already placed the player.
 expect(scm.playerStart).toMatchObject({x:2488.562255859375});
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.givePedWeapon(1,46,1));
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.scm().threads.some((t:{name:string})=>t.name==='PLCHUTE')),{timeout:30000}).toBe(true);
 expect(errors).toEqual([]);
});
