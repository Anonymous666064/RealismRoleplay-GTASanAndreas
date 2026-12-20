import {expect,test} from '@playwright/test';
import {endStoryMission} from './freeRoam';
import {scmOpcode} from '../../src/engine/scmOpcodes';

test('the shop scripts resolve model variables for each barber, clerk and meal',async({page})=>{
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click();
 await endStoryMission(page);
 await page.waitForFunction(()=>(window as any).__game.missionForProfiling().streamedFiles.has('junkfud'));
 // Replay each store's assignments and REQUEST_MODEL instructions from
 // script.img. End each branch at the blocking load, before entering the UI.
 const branches=[
  ...[550,583,616].map((start,i)=>({file:'barber',ranges:[[start,start+8],[624,629]],models:[[156,177,176][i]]})),
  ...[131,288,445].map((start,i)=>({file:'foodbrains',ranges:[[start,start+21]],models:[
   [155,'PIZZAHIGH','CJ_PIZZA_2'],[167,'BURGERHIGH','CJ_BURG_2'],[205,'BURGERHIGH','CJ_BURG_2'],
  ][i]})),
  ...[319,383,448].map((start,i)=>({file:'junkfud',ranges:[[start,[358,423,487][i]],[487,507],[514,519]],models:[
   ['PIZZALOW','PIZZAMED','PIZZAHIGH','PIZZA_HEALTHY',155],
   ['CLUCKLOW','CLUCKMED','CLUCKHIGH','CLUCK_HEALTHY',167],
   ['BURGERLOW','BURGERMED','BURGERHIGH','BURGER_HEALTHY',205],
  ][i]})),
 ];
 const tail=['LOAD_ALL_MODELS_NOW','TERMINATE_THIS_SCRIPT'].flatMap(name=>[scmOpcode(name)&255,scmOpcode(name)>>8]);
 for(const {file,ranges,models} of branches){
  const sample=await page.evaluate(async({file,ranges,tail})=>{
   const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime,world=r.world;
   const bytes=m.streamedFiles.get(file),space=Uint8Array.from([...ranges.flatMap(([a,b])=>Array.from<number>(bytes.subarray(a,b))),...tail]);
   const {thread}=r.start(0,[],{space});
   const requested:(string|number)[]=[],ready:boolean[]=[];
   const request=world.requestModel,flush=world.loadAllModelsNow;
   world.requestModel=(model:number|string)=>{
    if(r.currentThread===thread)requested.push(model);
    request(model);
   };
   world.loadAllModelsNow=()=>{
    flush();
    if(r.currentThread===thread)for(const model of requested){
     const id=m.world.scriptModel(model)?.id;
     ready.push(id!==undefined&&r.game.modelRequests.ready(id)===true&&world.hasModelLoaded(model));
    }
   };
   try{
    while(r.active.some((slot:any)=>slot.thread===thread))await new Promise(requestAnimationFrame);
    return {requested,ready,errors:m.gaveUp};
   }finally{world.requestModel=request;world.loadAllModelsNow=flush;}
  },{file,ranges,tail});
  expect(sample,file+' at '+ranges[0][0]).toEqual({requested:models,ready:models.map(()=>true),errors:[]});
 }
});
