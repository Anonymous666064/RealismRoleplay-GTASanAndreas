import {test,expect,type Page} from '@playwright/test';
import {BRAIN_RANDOM_PED} from '../../src/engine/ScmScriptBrains';
import {endStoryMission} from './freeRoam';
import {spawnStreetDealer} from './streetDealer';

const state=(page:Page)=>page.evaluate(()=>(window as any).__game.state());
async function hasDealerScript(page:Page,handle:number){
 return page.evaluate(h=>(window as any).__game.missionForProfiling().runtime.active.some(
  ({thread:t}:any)=>t.name==='DEALER'&&t.locals.getInt32(0,true)===h
 ),handle);
}

async function streetDealer(page:Page){
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await endStoryMission(page);
 await expect.poll(async()=>(await state(page)).player.grounded,{timeout:60000}).toBe(true);
 await expect.poll(async()=>page.evaluate(type=>(window as any).__game.missionForProfiling().runtime.game.scriptBrains.brains.some((b:any)=>b.typeOfBrain===type),BRAIN_RANDOM_PED),{timeout:60000}).toBe(true);
 await page.waitForFunction(()=>(window as any).__game.pedestrians()?.catalog?.dealers?.length);
 await page.evaluate(async()=>{
  const catalog=(window as any).__game.pedestrians().catalog;
  await catalog.character(catalog.dealers[0]);
 });
 const {id}=await spawnStreetDealer(page);
 const handle=await page.waitForFunction(id=>{
  const g=(window as any).__game,ped=g.pedestrians().people.find((p:any)=>p.id===id);
  return g.missionForProfiling().peds.handleOf(ped) as number|undefined;
 },id,{timeout:15000}).then(ref=>ref.jsonValue());
 if(handle===undefined)throw Error('Street character has no script reference');
 await expect.poll(()=>hasDealerScript(page,handle)).toBe(true);
 return {id,handle};
}

// CScriptsForBrains' random-ped brains (AUTHORED trigger): MAIN gives dealer.scm to the dealer models (28, 29, 30, 254)
// at 100%. A dealer the street makes gets the script, which gives him $2000, his DEALER_IDLE loop, and ends once he is
// dead.
test('a street dealer runs dealer.scm: his money, his idle, and the script ends with him',async({page})=>{
 test.setTimeout(300000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 const {id:dealer,handle}=await streetDealer(page);
 // SET_CHAR_MONEY 0@ 2000, and TASK_PLAY_ANIM DEALER_IDLE once his first task is done.
 await expect.poll(async()=>page.evaluate(id=>(window as any).__game.pedestrians().people.find((q:any)=>q.id===id)?.money,dealer),{timeout:20000}).toBe(2000);
 // A stable population needs no fresh candidate list or model lookups.
 // An ordinary area query must still be able to see the character.
 const idle=await page.evaluate(handle=>{
  const g=(window as any).__game,m=g.missionForProfiling(),crowd=g.pedestrians();
  m.processPedBrains();
  const list=m.world.randomStreetPeds,model=crowd.modelIdOf;
  let lists=0,models=0;
  m.world.randomStreetPeds=()=>{lists++;return list();};
  crowd.modelIdOf=(p:unknown)=>{models++;return model.call(crowd,p);};
  try{
   for(let i=0;i<10;i++)m.processPedBrains();
  }finally{
   m.world.randomStreetPeds=list;
   crowd.modelIdOf=model;
  }
  return {lists,models,running:m.runtime.hasPedBrain(handle),
   queryable:list().some((c:any)=>c.ped===m.peds.entity(handle))};
 },handle);
 expect(idle).toEqual({lists:0,models:0,running:true,queryable:true});
 await expect.poll(async()=>(await state(page)).pedestrians.people.find((q:any)=>q.id===dealer)?.reaction,{timeout:30000}).toBe('dealer_idle');
 await page.screenshot({path:'artifacts/ped-brains-dealer.png'});
 // Dead, the dealer's script runs its cleanup and ends.
 await page.evaluate(id=>(window as any).__game.killPed(id),dealer);
 await expect.poll(()=>hasDealerScript(page,handle),{timeout:30000}).toBe(false);
 expect(await page.evaluate(()=>(window as any).__game.missionForProfiling().snapshot().gaveUp)).toEqual([]);
 expect(errors).toEqual([]);
});

test('streaming out a street character releases its script and reference',async({page})=>{
 const {handle}=await streetDealer(page);
 // A second pedestrian is only queried by GET_RANDOM_CHAR_IN_AREA_OFFSET_NO_SAVE.
 // Neither script owns the body or gets to decide when it streams out.
 const box=await page.waitForFunction(()=>{
  const m=(window as any).__game.missionForProfiling();
  const other=m.world.randomStreetPeds().find((p:any)=>m.peds.handleOf(p.ped)===undefined);
  if(!other)return;
  const {x,y,z}=other.position;
  return m.runtime.world.randomPedInBox(x,y,z,.01,.01,.01) as number;
 },undefined,{timeout:15000}).then(ref=>ref.jsonValue());
 expect(box).toBeGreaterThan(0);
 expect(box).not.toBe(handle);
 const handles=[handle,box];
 await page.evaluate(handles=>{
  const g=(window as any).__game,m=g.missionForProfiling(),c=g.pedestrians();
  for(const h of handles){
   const {x,y,z}=m.peds.entity(h).actor.player.position;
   c.clearPedsInBox({x:x-1,y:y-1,z:z-1},{x:x+1,y:y+2,z:z+1});
  }
 },handles);
 await expect.poll(()=>hasDealerScript(page,handle)).toBe(false);
 await expect.poll(()=>page.evaluate(handles=>{
  const m=(window as any).__game.missionForProfiling();
  return {retained:handles.filter(h=>m.peds.entity(h)||m.peds.exists(h)),errors:m.snapshot().gaveUp};
 },handles),{timeout:6000}).toEqual({retained:[],errors:[]});
});

// CConversationForPed::Update (AUTHORED): CJ stepping up to a dealer starts dealer.scm's conversation ("You want some
// stuff?", DEAL1, unsubtitled in English as the script asks); the script shows TALK_1's yes-or-no help, and Y answers
// yes, which takes the conversation to the dealer's DEAL2 that the script waits on.
test('a dealer asks CJ if he wants some, and Y answers him',async({page})=>{
 test.setTimeout(300000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 const {id:dealer,handle}=await streetDealer(page);
 // This is the conversation's test: no street ped buys from him meanwhile (a deal turns his conversation off until it
 // is done; GET_RANDOM_CHAR_IN_SPHERE_ONLY_DRUGS_BUYERS finds the street's buyers every 15 s).
 await page.evaluate(()=>{(window as any).__game.missionForProfiling().world.pedModelBuysDrugs=()=>false;});
 await expect.poll(async()=>(await state(page)).pedestrians.people.find((q:any)=>q.id===dealer)?.reaction,{timeout:30000}).toBe('dealer_idle');
 // Stay outside conversation range until the ten-second greeting interval elapses.
 await expect.poll(()=>page.evaluate(h=>{
  const m=(window as any).__game.missionForProfiling(),c=m.runtime.game.conversations.forPed(h);
  return !c.inPosition&&m.clockMs-c.lastCloseEnough>10000;
 },handle),{timeout:30000}).toBe(true);
 // CJ steps up in front of him and faces him: IsPlayerInPositionForConversation wants the two within 4 units, facing
 // other ways (their forwards' dot no more than 0), and CJ standing.
 await page.evaluate(id=>{
  const g=(window as any).__game,{position:q,heading:h}=g.pedestrians().people.find((x:any)=>x.id===id).actor.player;
  const x=q.x+Math.sin(h)*1.8,z=q.z+Math.cos(h)*1.8,y=g.groundAt(x,z,q.y+3);
  if(y===null)throw Error('No ground at the conversation point');
  g.placePlayer(x,y+.03,z);g.turnPlayer(h+Math.PI);
 },dealer);
 const conversation=()=>page.evaluate(h=>{const c=(window as any).__game.missionForProfiling().runtime.game.conversations.forPed(h);return {status:c?.status,node:c?.currentNode};},handle);
 await expect.poll(async()=>(await conversation()).status,{timeout:20000}).toBe(3);
 expect((await conversation()).node).toBe('DEAL1');
 await expect.poll(async()=>page.evaluate(()=>(document.querySelector('.help-box') as HTMLElement)?.textContent??''),{timeout:10000}).toContain('reply');
 await page.screenshot({path:'artifacts/dealer-conversation.png'});
 await page.keyboard.press('KeyY');
 await expect.poll(async()=>(await conversation()).node,{timeout:10000}).toBe('DEAL2');
 expect(await page.evaluate(()=>(window as any).__game.missionForProfiling().snapshot().gaveUp)).toEqual([]);
 expect(errors).toEqual([]);
});
