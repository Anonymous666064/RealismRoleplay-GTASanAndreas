import {test,expect,type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {endStoryMission,prepareGymVisitor} from './freeRoam';

/** The shops run from script.img's streamed scripts inside interiors, so they need MODELS\GTA_INT.IMG published. */
const interiorsPublished=(JSON.parse(readFileSync('public/play/world/manifest.json','utf8')).archives??[]).some((a:{name:string})=>a.name==='gta_int.img');
const state=(page:Page)=>page.evaluate(()=>(window as any).__game.state());
const shop=(page:Page)=>page.evaluate(()=>{
 const g=(window as any).__game,m=g.missionForProfiling(),game=m.runtime.game;
 return {threads:m.runtime.active.map((a:any)=>a.thread.name as string),gaveUp:m.snapshot().gaveUp,money:g.sim.money as number,health:g.sim.player.health as number,
  weapon:g.state().weapons?.id as number,menu:game.menus.inUse.some((used:boolean)=>used),miniGame:game.miniGameInProgress as boolean};
});
/** Free roam with money, CJ walked through the named door and standing inside. */
async function inside(page:Page,door:string){
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await expect.poll(async()=>(await state(page)).entryExits?.count,{timeout:90000}).toBe(376);
 await endStoryMission(page);
 await expect.poll(async()=>(await state(page)).player.grounded,{timeout:60000}).toBe(true);
 await page.evaluate(()=>{(window as any).__game.sim.money=5000;});
 if(door==='GYM1')await prepareGymVisitor(page);
 // Let the normal script placement resolve the step or wall at the door.
 await page.evaluate(name=>{
  const g=(window as any).__game,e=g.entryExits().pool.find((p:any)=>p.name===name&&p.area===0);
  g.missionForProfiling().runtime.world.setPedCoordinates(1,(e.rect[0]+e.rect[2])/2,(e.rect[1]+e.rect[3])/2,e.entranceZ-1);
 },door);
 await expect.poll(async()=>(await state(page)).lighting.area,{timeout:120000}).not.toBe(0);
 await expect.poll(async()=>(await state(page)).entryExits.loading,{timeout:60000}).toBe(false);
 await expect.poll(async()=>(await state(page)).player.grounded,{timeout:30000}).toBe(true);
}
/** Stand CJ on a native point of the interior, on its floor. */
const standAt=(page:Page,x:number,y:number)=>page.evaluate(([x,y])=>{const g=(window as any).__game,p=g.state().player.position;g.placePlayer(x,g.groundAt(x,-y,p.y+1.5)??p.y,-y);},[x,y]);
const tap=async(page:Page,key:string)=>{await page.keyboard.down(key);await page.waitForTimeout(150);await page.keyboard.up(key);};

// ammu.scm (INTMAN starts it in an Ammu-Nation): the clerk behind the counter, the menus at the marker, BUY_ITEM.
test('CJ buys a pistol over the Ammu-Nation counter',async({page})=>{
 test.skip(!interiorsPublished,'Requires gta_int.img published with the world.');test.setTimeout(300000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await inside(page,'AMMUN1');
 await expect.poll(async()=>(await shop(page)).threads,{timeout:30000}).toContain('AMUNAT');
 // The counter's marker: (296.506, -38.168), where the script's LOCATE_STOPPED_CHAR_ON_FOOT_3D waits.
 await standAt(page,296.5,-38.17);
 await expect.poll(async()=>(await shop(page)).menu,{timeout:30000}).toBe(true);
 expect((await shop(page)).miniGame).toBe(true);
 // CMenuSystem's highlight sound: a move down the menu plays FRONTEND_MENU's pair (slot 1), and a move back up.
 const menuSounds=()=>page.evaluate(()=>(window as any).__game.state().audio.native?.slots[1]??0);
 await tap(page,'KeyS');
 await expect.poll(menuSounds,{timeout:3000,intervals:[25]}).toBeGreaterThan(0);
 await page.waitForTimeout(600);await tap(page,'KeyW');await page.waitForTimeout(600);
 // Sprint is the script's cross button: Pistols, then the 9mm, then buy it.
 for(let presses=0;presses<6&&(await shop(page)).money===5000;presses++){await tap(page,'ShiftLeft');await page.waitForTimeout(1500);}
 const bought=await shop(page);
 expect(bought.money).toBe(4800);expect(bought.weapon).toBe(22);
 // ammu.scm's REPORT_MISSION_AUDIO_EVENT 1052 (SOUND_AMMUNATION_BUY_WEAPON): AE_FRONTEND_PURCHASE_WEAPON's pair.
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.state().audio.native?.script.handled[1052]??0),{timeout:5000}).toBeGreaterThan(0);
 await page.screenshot({path:'artifacts/interior-shops-ammu.png'});
 // The enter-car key is its triangle: back out of the menus, and the script hands control back.
 for(let presses=0;presses<4&&(await shop(page)).miniGame;presses++){await tap(page,'KeyF');await page.waitForTimeout(1500);}
 const left=await shop(page);expect(left.miniGame).toBe(false);expect(left.gaveUp).toEqual([]);
 expect(errors).toEqual([]);
});

// CEntryExit::TransitionFinished sets CGame::currArea to the spawn point's area, which GET_AREA_VISIBLE reads: through
// Ammu-Nation's door the script hears the interior's area, and back out it hears the street's.
test('walking through a door changes the area the script sees',async({page})=>{
 test.skip(!interiorsPublished,'Requires gta_int.img published with the world.');test.setTimeout(300000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await inside(page,'AMMUN1');
 const area=(await state(page)).lighting.area;
 expect(area).not.toBe(0);
 expect(await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.game.currentArea)).toBe(area);
 expect(errors).toEqual([]);
});

// CTheScripts::HighlightImportantArea: the counter's LOCATE_STOPPED_CHAR_ON_FOOT_3D asks for its area to be highlighted,
// and CShadows::RenderIndicatorShadow puts three red cylinders there (0.8, 0.9 and the full half width of 1).
test('the Ammu-Nation counter shows the red marker its locate highlights',async({page})=>{
 test.skip(!interiorsPublished,'Requires gta_int.img published with the world.');test.setTimeout(300000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await inside(page,'AMMUN1');
 await expect.poll(async()=>(await shop(page)).threads,{timeout:30000}).toContain('AMUNAT');
 await standAt(page,294.5,-36.5);
 const near=async()=>((await state(page)).markers3d.list as {type:number;position:number[];size:number;colour:number[]}[])
  .filter(m=>m.type===1&&Math.hypot(m.position[0]-296.5,m.position[1]+38.17)<.5);
 await expect.poll(async()=>(await near()).length,{timeout:30000}).toBe(3);
 const cylinders=await near();
 expect(cylinders.map(m=>m.size).sort()).toEqual([.8,.9,1]);
 // Red, at a third of PlaceMarkerSet's 255 before the distance fade.
 for(const m of cylinders){expect(m.colour.slice(0,3)).toEqual([255,0,0]);expect(m.colour[3]).toBeLessThanOrEqual(85);}
 await page.screenshot({path:'artifacts/interior-shops-marker.png'});
 expect(errors).toEqual([]);
});

// junkfud.scm and foodbrains.scm in a Cluckin' Bell: the clerk at his scripted attractor, the meal menu, BUY_ITEM.
test('CJ buys a meal at Cluckin\' Bell',async({page})=>{
 test.skip(!interiorsPublished,'Requires gta_int.img published with the world.');test.setTimeout(300000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await inside(page,'FDCHICK');
 await expect.poll(async()=>(await shop(page)).threads,{timeout:30000}).toContain('JFUD');
 // 2.5 units in front of the clerk the script makes at (368.789, -4.357), heading 180.
 await standAt(page,368.79,-6.86);
 await expect.poll(async()=>(await shop(page)).menu,{timeout:40000}).toBe(true);
 for(let presses=0;presses<4&&(await shop(page)).money===5000;presses++){await tap(page,'ShiftLeft');await page.waitForTimeout(2500);}
 expect((await shop(page)).money).toBeLessThan(5000);
 await page.screenshot({path:'artifacts/interior-shops-food.png'});
 expect((await shop(page)).gaveUp).toEqual([]);
 expect(errors).toEqual([]);
});

test('pizza at the counter raises earned health capacity and the HUD keeps it after reload',async({page})=>{
 test.skip(!interiorsPublished,'Requires gta_int.img published with the world.');
 test.setTimeout(150000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 const warnings:string[]=[];
 page.on('console',msg=>{if(msg.text().includes('Terrain window installed without support confirmation'))warnings.push(msg.text());});
 await inside(page,'FDPIZA');
 await expect.poll(async()=>(await shop(page)).threads,{timeout:30000}).toContain('JFUD');
 await standAt(page,374,-119.64);
 await expect.poll(async()=>(await shop(page)).menu,{timeout:40000}).toBe(true);
 // Feed the same stat as healthy meals up to exactly the threshold, without
 // bypassing the real restaurant for the purchase that tips it over.
 const read=()=>page.evaluate(()=>{
  const g=(window as any).__game,{stats,playerInfo}=g.missionForProfiling().runtime.game;
  return {health:g.sim.player.health,max:playerInfo.maxHealth,stat:stats.get(24),hours:stats.player.hunger.hoursDidntEat,
   credit:stats.foodHealthCredit,fat:stats.get(21),cash:g.sim.money};
 });
 await page.evaluate(()=>{
  const g=(window as any).__game,{stats}=g.missionForProfiling().runtime.game;
  for(let i=0;i<25;i++){g.sim.player.health=50;stats.increment(335,40);}
  g.sim.player.health=50;stats.player.hunger.hoursDidntEat=47;
 });
 expect(await read()).toMatchObject({stat:569,credit:1000,hours:47,max:100,health:50,cash:5000});
 for(let tries=0;tries<4&&(await shop(page)).money===5000;tries++){await tap(page,'ShiftLeft');await page.waitForTimeout(2200);}
 await expect.poll(read).toMatchObject({stat:589,credit:0,hours:36,max:103,health:70,cash:4998,fat:200});
 const bar=page.getByRole('progressbar',{name:'Health',exact:true});
 await tap(page,'KeyF');
 await expect.poll(async()=>(await shop(page)).menu).toBe(false);
 await expect(bar).toHaveAttribute('aria-valuemax','103');
 // Reproduce INTRO2's scripted exit from this interior before saving.
 await page.waitForFunction(()=>(window as any).__game.missionForProfiling().playerControl);
 await page.evaluate(()=>{
  const {game,world}=(window as any).__game.missionForProfiling().runtime;
  game.currentArea=0;
  world.setPedCoordinates(1,2102.21,-1806.65,12.4);
  world.setCharHeading(1,75);
  world.setPedAreaVisible(1,0);
 });
 await page.waitForFunction(()=>{
  const s=(window as any).__game.state();
  return s.lighting.area===0&&!s.entryExits.loading&&s.player.grounded;
 });
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.loadSceneInDirection(2102.21,-1806.65,12.4,75));
 await page.waitForFunction(()=>{
  const s=(window as any).__game.state();
  return !s.terrainHold&&s.following?.pending===null&&s.player.grounded;
 });
 // A grounded flag can be set while the placement is still resolving.
 const sample=()=>page.evaluate(()=>{
  const g=(window as any).__game,p=g.sim.player.position;
  return {...p,ms:g.gameTimeMs(),floor:g.groundAt(p.x,p.z,p.y+1),grounded:g.sim.player.grounded};
 });
 const arrival=await sample();
 await page.waitForFunction(ms=>(window as any).__game.gameTimeMs()>=ms+1800,arrival.ms);
 const out=await sample();
 console.log('Pizza exit',JSON.stringify({arrival,out}));
 expect(Math.hypot(out.x-2102.21,out.z-1806.65)).toBeLessThan(1);
 for(const point of [arrival,out]){
  expect(point.grounded).toBe(true);
  expect(point.y).toBeCloseTo(12.58,1);
  expect(point.y-point.floor).toBeCloseTo(.025,2);
 }
 expect(warnings).toEqual([]);
 await page.reload();
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await expect.poll(read).toMatchObject({stat:589,max:103,credit:0});
 await expect(bar).toHaveAttribute('aria-valuemax','103');
 expect(errors).toEqual([]);
});

// vending_machine.scm, started by the object brain MAIN allocates to CJ_SPRUNK1: a dollar for thirty health.
test('a Sprunk machine sells CJ a drink',async({page})=>{
 test.skip(!interiorsPublished,'Requires gta_int.img published with the world.');test.setTimeout(300000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await inside(page,'X7_11S');
 const machine=await page.evaluate(async()=>{
  const m=(window as any).__game.missionForProfiling();
  for(let i=0;i<60;i++){const found=m.brainObjectsSnapshot().find((b:any)=>b.model==='CJ_SPRUNK1');if(found)return found;await new Promise(r=>setTimeout(r,500));}
  return null;
 });
 expect(machine).not.toBeNull();
 // The script's use point: a unit in front of the machine (GET_OFFSET_FROM_OBJECT_IN_WORLD_COORDS 0 -1 0.5).
 const h=machine.heading*Math.PI/180,x=machine.position.x+Math.sin(h),y=machine.position.y-Math.cos(h);
 await standAt(page,x,y);
 await expect.poll(async()=>(await shop(page)).threads,{timeout:30000}).toContain('VENDING');
 await page.evaluate(()=>{(window as any).__game.sim.player.health=50;});
 await page.waitForTimeout(2500);
 for(let presses=0;presses<5&&(await shop(page)).money===5000;presses++){await tap(page,'KeyF');await page.waitForTimeout(1500);}
 expect((await shop(page)).money).toBe(4999);
 await expect.poll(async()=>(await shop(page)).health,{timeout:30000}).toBeGreaterThanOrEqual(80);
 expect((await shop(page)).gaveUp).toEqual([]);
 expect(errors).toEqual([]);
});

// gymbench.scm, started by the object brain on GYM_BENCH1: the weight menu, then CJ on the bench with the bar.
test('the Ganton gym bench takes CJ for a set',async({page})=>{
 test.skip(!interiorsPublished,'Requires gta_int.img published with the world.');test.setTimeout(300000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await inside(page,'GYM1');
 await expect.poll(async()=>(await shop(page)).threads,{timeout:60000}).toContain('GYMBENC');
 await expect.poll(()=>page.evaluate(()=>{
  const g=(window as any).__game,area=g.state().lighting.area;
  return g.pedestrians()?.people.filter((p:any)=>p.interiorWander&&!p.mission&&p.areaCode===area).length??0;
 }),{timeout:30000}).toBeGreaterThan(0);
 // The script's own use point (its locals 5 to 7), a unit in front of the bench.
 const at=await page.evaluate(()=>{const t=(window as any).__game.missionForProfiling().runtime.active.find((a:any)=>a.thread.name==='GYMBENC').thread;return [t.locals.getFloat32(20,true),t.locals.getFloat32(24,true)];});
 await standAt(page,at[0],at[1]);
 await page.waitForTimeout(2500);
 // GET_CURRENT_DATE lets the first session of the day through: the weights menu comes up with the controls taken.
 for(let presses=0;presses<5&&!(await shop(page)).menu;presses++){await page.keyboard.down('KeyF');await page.waitForTimeout(400);await page.keyboard.up('KeyF');await page.waitForTimeout(2500);}
 expect((await shop(page)).menu).toBe(true);
 await tap(page,'ShiftLeft');
 // The menu goes and the set begins: the rep counter is on the screen.
 await expect.poll(async()=>(await shop(page)).menu,{timeout:20000}).toBe(false);
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.game.onscreenTimer.counters.some((c:any)=>c.enabled)),{timeout:30000}).toBe(true);
 await page.screenshot({path:'artifacts/interior-shops-gym.png'});
 // The gym's sounds: LOAD_MISSION_AUDIO of SOUND_BANK_GYM puts the whole gym bank (226) in a mission bank slot, and the
 // script's reports (1117 as the set starts) play from it.
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.state().audio.native?.banks.slots.some(([slot,bank]:number[])=>slot>=26&&slot<=29&&bank===226)),{timeout:30000}).toBe(true);
 const reps=()=>page.evaluate(()=>{
  const counters=(window as any).__game.missionForProfiling().runtime.game.onscreenTimer.counters;
  return Number(counters.find((c:any)=>c.enabled&&c.textKey==='GYM1_2')?.displayed??0);
 });
 await page.mouse.move(750,450);
 for(let i=0;i<18&&await reps()<2;i++){
  await page.keyboard.press('ShiftLeft',{delay:90});
  await page.waitForTimeout(35);
  await page.mouse.down();await page.waitForTimeout(90);await page.mouse.up();
  await page.waitForTimeout(35);
 }
 expect(await reps()).toBeGreaterThanOrEqual(2);
 const script=await page.evaluate(()=>(window as any).__game.state().audio.native?.script);
 expect(Object.keys(script.handled).map(Number).some(e=>e>=1113&&e<=1124)).toBe(true);
 await tap(page,'KeyF');
 await expect.poll(()=>page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling();
  return {control:m.playerControl,counters:m.runtime.game.onscreenTimer.counters.some((c:any)=>c.enabled),collision:g.sim.playerCollider.isEnabled()};
 }),{timeout:18000}).toEqual({control:true,counters:false,collision:true});
 expect((await shop(page)).gaveUp).toEqual([]);
 expect(errors).toEqual([]);
});

test('the gym bench enforces the restored training limit until the next game date',async({page})=>{
 test.skip(!interiorsPublished,'Requires gta_int.img published with the world.');
 test.setTimeout(90000);
 // Supply the gym history independently of story progress. The full house
 // checkpoint round trip is exercised by safehouse-save-flow.
 await page.addInitScript(()=>{
  const date={day:1,month:1};
  localStorage.setItem('web-gta.progress.v1',JSON.stringify({version:1,gym:{checked:date,limited:date,training:204}}));
 });
 await inside(page,'GYM1');
 await expect.poll(async()=>(await shop(page)).threads,{timeout:30000}).toContain('GYMBENC');
 const at=await page.evaluate(()=>{
  const r=(window as any).__game.missionForProfiling().runtime;
  const t=r.active.find((a:any)=>a.thread.name==='GYMBENC').thread;
  return {x:t.locals.getFloat32(20,true),y:t.locals.getFloat32(24,true),
   day:r.game.clock.days,month:r.game.clock.month,limited:r.globals.getInt32(21388,true)};
 });
 expect(at).toMatchObject({day:1,month:1,limited:1});
 await standAt(page,at.x,at.y);
 const press=async()=>page.keyboard.press('KeyF',{delay:350});
 const blocked=()=>page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.game.messages.briefs[0]?.key==='GYM1_1A');
 await expect.poll(async()=>{await press();return blocked();},{timeout:12000}).toBe(true);
 expect((await shop(page)).menu).toBe(false);
 await page.evaluate(()=>{
  const g=(window as any).__game;
  g.sim.advanceClock(1440);
 });
 await page.waitForFunction(()=>(window as any).__game.missionForProfiling().runtime.game.clock.days===2);
 await expect.poll(async()=>{
  if(!(await shop(page)).menu)await press();
  return (await shop(page)).menu;
 },{timeout:12000}).toBe(true);
});
