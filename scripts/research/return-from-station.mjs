// Run with a Vite development server and the published world. Stage an arrest
// after leaving the tutorial bicycle. Travel from the precinct uses touch input.
import { startNewGame } from './start-game.mjs';
import {chromium} from '@playwright/test';
import {appendFileSync,mkdirSync,writeFileSync} from 'node:fs';

const origin='http://127.0.0.1:'+Number(process.argv[2]??5331);
const dir='artifacts/gameplay-audit/station-'+Date.now();
mkdirSync(dir,{recursive:true});
console.log(dir);

async function pedestrianRoute(browser){
 // Load the graph in a separate page so the driver never changes the game's
 // active paths. Compute a shortest walk between the restart and contact.
 const map=await browser.newPage();
 try{
  await map.goto(origin+'/models.html');
  return await map.evaluate(async()=>{
   const [{worldPaths},{openStaticWorld}]=await Promise.all([
    import('/src/assets/worldPaths.ts'),import('/src/assets/staticWorldArchive.ts'),
   ]);
   const paths=worldPaths(await openStaticWorld(new URL('/play/world/',location.href).href));
   await paths.loadAround(1980,1670);
   const id=a=>a.area*65536+a.node,nodes=new Map();
   for(const a of paths.areas.values())for(const n of a.nodes)if(n.kind==='pedestrian')
    nodes.set(id(n.address),{p:n.position,links:a.links.slice(n.baseLink,n.baseLink+n.linkCount).map(id)});
   const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
   const closest=p=>[...nodes.keys()].reduce((a,b)=>distance(nodes.get(a).p,p)<distance(nodes.get(b).p,p)?a:b);
   const start=closest([1550,-1675,15]),goal=closest([2495,-1687,13]);
   const pending=new Set([start]),cost=new Map([[start,0]]),from=new Map();
   while(pending.size){
    let i;
    for(const key of pending)if(i===undefined||cost.get(key)<cost.get(i)||cost.get(key)===cost.get(i)&&key<i)i=key;
    pending.delete(i);
    if(i===goal){
     const points=[];
     for(let k=goal;k!==undefined;k=from.get(k))points.push(nodes.get(k).p);
     return {points:points.reverse(),distance:cost.get(i)};
    }
    const {p,links}=nodes.get(i);
    for(const j of links){
     if(!nodes.has(j))continue;
     const next=cost.get(i)+distance(p,nodes.get(j).p);
     if(next>=(cost.get(j)??Infinity))continue;
     from.set(j,i);cost.set(j,next);pending.add(j);
    }
   }
   throw Error('No connected pedestrian route to the house');
  });
 }finally{await map.close();}
}

async function reachStation(page){
 const tap=name=>page.getByRole('button',{name,exact:true}).tap({timeout:90000});
 await page.goto(origin+'/?touch=1');
 await startNewGame(page, true);
 await tap('Skip');
 await page.waitForFunction(()=>{
  const g=window.__game,m=g.missionForProfiling();
  return m.playerControl&&m.runtime.game.displayAreaName&&g.sim.money===350&&g.sim.player.grounded;
 });
 await tap('Enter');
 await page.waitForFunction(()=>!!window.__game.fleet().occupiedBike);
 await page.waitForFunction(()=>{
  const g=window.__game,r=g.missionForProfiling().runtime;
  return !g.bikeMount().active&&!r.playerOnAMission()&&!r.game.alreadyRunningAMissionScript;
 });
 await tap('Exit');
 await page.waitForFunction(()=>{
  const g=window.__game;
  return !g.bikeMount().active&&!g.fleet().occupiedBike&&g.sim.player.grounded;
 });
 await page.evaluate(()=>{
  const g=window.__game,p=g.sim.player.position;
  g.setWantedLevel(2);g.sim.knockdown=8;g.placeCop(p.x+1,p.y+.1,p.z);
 });
 for(let n=1;n<=4;n++)await page.waitForFunction(key=>{
  const m=window.__game.missionForProfiling();
  return !m.playerControl&&m.runtime.game.help.message===key;
 },'BUST_'+n,{timeout:65000});
 await page.waitForFunction(()=>window.__game.missionForProfiling().playerControl);
}

async function sample(page){
 return page.evaluate(()=>{
  const g=window.__game,m=g.missionForProfiling(),r=m.runtime;
  return {ms:g.gameTimeMs(),p:r.world.pedPosition(1),yaw:g.state().camera.yaw,ctrl:m.playerControl,
   health:g.sim.player.health,arrests:r.game.stats.get(133),visits:r.game.stats.get(135),cash:g.sim.money,
   stage:r.globals.getInt32(448*4,true),passes:r.game.stats.get(147),
   contact:[459,460,461].map(i=>r.globals.getFloat32(i*4,true)),
   mission:r.active.find(a=>a.thread.thisMustBeTheOnlyMissionRunning)?.thread.name,
   skips:[...m.skipped.values()],faults:g.state().subsystemFaults,gaveUp:m.gaveUp};
 });
}

async function walkHome(page,points){
 const session=await page.context().newCDPSession(page);
 const touch=(type,touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints});
 const origin={x:110,y:296,id:1};
 const button=async(name,id)=>{
  const box=await page.getByRole('button',{name,exact:true}).boundingBox();
  if(!box)throw Error('Missing '+name+' control');
  return {id,x:box.x+box.width/2,y:box.y+box.height/2};
 };
 const sprint=await button('Sprint',2);
 const route=[...points,(await sample(page)).contact];
 let previous,stuck=0,held=false,leg=0,recover=0;
 const release=async()=>{if(held)await touch('touchEnd',[]);held=false;};
 try{
  for(let i=0;i<5000;i++){
   const s=await sample(page);
   appendFileSync(dir+'/walk.jsonl',JSON.stringify({...s,leg})+'\n');
   if(s.health<=0||s.visits||s.arrests!==1||s.passes||s.stage||s.faults.length||s.gaveUp.length||s.skips.length)
    throw Error('Journey interrupted '+JSON.stringify(s));
   if(s.mission==='INTRO1'){console.log('Started',s);return;}
   if(!s.ctrl){await release();await page.waitForTimeout(200);continue;}
   const p=s.p;
   let dx,dy;
   while(true){
    dx=route[leg][0]-p.x;dy=route[leg][1]-p.y;
    if(leg===route.length-1||Math.hypot(dx,dy)>=(leg>=route.length-2?.9:1.65))break;
    leg++;
   }
   if(!previous||Math.hypot(p.x-previous.x,p.y-previous.y)>1.25){previous=p;stuck=0;recover=0;}
   else stuck++;
   if(stuck>100)throw Error('Unable to reach waypoint '+leg);
   // Try jumping or steering around an obstruction. No position corrections.
   if(stuck&&stuck%18===0){await release();recover=12;}
   let angle=Math.atan2(dy,dx)-s.yaw;
   if(recover>0){angle+=(Math.floor(stuck/18)%2?1:-1)*1.1;recover--;}
   const touches=[{id:1,x:origin.x+50*Math.cos(angle),y:origin.y-50*Math.sin(angle)},sprint];
   if(!held){await touch('touchStart',[origin,sprint]);held=true;}
   await touch('touchMove',touches);
   if(stuck===9||stuck===60){
    await touch('touchStart',[...touches,await button('Jump',3)]);
    await page.waitForTimeout(150);await release();
   }
   await page.waitForTimeout(123);
  }
  throw Error('Return journey timed out');
 }finally{await release();}
}

const browser=await chromium.launch({channel:'chrome'});
try{
 const route=await pedestrianRoute(browser);
 console.log('Route',route.points.length,route.distance);
 writeFileSync(dir+'/route.json',JSON.stringify(route.points));
 if(!process.argv.includes('--route-only')){
  const page=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:844,height:390}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  try{
   await reachStation(page);
   await walkHome(page,route.points);
   if(errors.length)throw Error(errors.join('\n'));
  }finally{await page.screenshot({path:dir+'/end.png'});}
 }
}finally{await browser.close();}
