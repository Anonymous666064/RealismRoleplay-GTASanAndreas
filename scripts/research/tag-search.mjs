// Probe the installed scenery at every tag. This stages locations in a fresh
// browser profile and calls the paint callback directly, without mission passes.
import { startNewGame } from './start-game.mjs';
import {chromium} from '@playwright/test';
import {writeFileSync,mkdirSync} from 'node:fs';
import {endStoryMission} from '../../tests/browser/freeRoam.ts';

const browser=await chromium.launch();
const page=await browser.newPage();
const errors=[],samples=[];
let faults;
page.on('pageerror',error=>errors.push(error.message));
const dir='artifacts/gameplay-audit';
mkdirSync(dir,{recursive:true});
const file=dir+'/tag-search-'+Date.now()+'.json';
console.log(file);
try{
 await page.goto('http://127.0.0.1:'+Number(process.argv[2]??5331));
 await startNewGame(page);
 await endStoryMission(page);
 await page.waitForFunction(()=>window.__game.state().tags?.total===100);
 const pending=await page.evaluate(()=>window.__game.tagsNear(0,0,6000));
 if(pending.length!==100)throw Error('Expected all 100 tag records');
 while(pending.length){
  // Prefer a spot that lets one terrain window cover several remaining tags.
  const score=t=>pending.filter(a=>Math.hypot(a.x-t.x,a.y-t.y)<130).length;
  const {target}=pending.map(target=>({target,count:score(target)})).sort((a,b)=>b.count-a.count)[0];
  await page.evaluate(({x,y,z,forward})=>{
   const g=window.__game;
   g.missionForProfiling().runtime.world.setPedCoordinates(1,x+forward[0]*2,y+forward[1]*2,z+1);
  },target);
  await page.waitForFunction(()=>{
   const g=window.__game;
   return !g.sceneForProfiling().terrainPause&&g.state().following?.pending===null;
  },undefined,{timeout:45000});
  const batch=await page.evaluate(async candidates=>{
   const g=window.__game,scene=g.terrainForProfiling();
   const {objectsInRange}=await import('/src/simulation/nativeObjectSearch.ts');
   const {tagKey}=await import('/src/world/nativeTagManager.ts');
   return candidates.map(({x,y,z})=>{
    const xyz=[x,y,z],key=tagKey(xyz),point={x,y,z};
    const buildings=radius=>objectsInRange(scene.objectSearchPlacements(undefined,{point,radius}),point,radius,10000,false);
    const matches=buildings(.5),neighbors=buildings(1.001);
    const before=g.tagsNear(x,y,.01)[0]?.alpha;
    const state=g.weapons().onSprayPaint(xyz,.5)?.state;
    return {xyz,loaded:scene.tagKeys().includes(key),count:matches.length,slot:matches.findIndex(p=>p.tagKey===key),
     neighbors:neighbors.length,state,before,after:g.tagsNear(x,y,.01)[0]?.alpha};
   });
  },pending.filter(t=>Math.hypot(t.x-target.x,t.y-target.y)<130));
  for(const row of batch){
   const index=pending.findIndex(t=>t.x===row.xyz[0]&&t.y===row.xyz[1]&&t.z===row.xyz[2]);
   if(index<0)throw Error('Unknown tag');
   pending.splice(index,1);
   samples.push(row);
  }
  console.log('Checked',samples.length,'misses',samples.filter(s=>s.state!=='discovered').length);
 }
 faults=await page.evaluate(()=>window.__game.state().subsystemFaults);
 const failed=samples.filter(s=>!s.loaded||s.slot<0||s.slot>=15||s.state!=='discovered'||s.after!==s.before+8);
 if(errors.length||faults.length||failed.length)throw Error(JSON.stringify({errors,faults,failed}));
}finally{
 writeFileSync(file,JSON.stringify({samples,errors,faults},null,2)+'\n');
 await browser.close();
}
