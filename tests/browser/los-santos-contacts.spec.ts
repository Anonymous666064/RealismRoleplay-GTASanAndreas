import {expect,test} from '@playwright/test';

test.use({isMobile:true,hasTouch:true,viewport:{width:844,height:390}});
for(const [stage,announced,next] of [[11,false,'DRUGS4'],[11,true,'DRUGS4'],[12,true,'LA1FIN2']] as const){
 test(`stage ${stage} with the finale contact ${announced?'announced':'pending'} launches ${next} once`,async({page})=>{
  test.setTimeout(85000);
  await page.addInitScript(({stage,announced})=>{
   const intro={stage,ryder:3,smoke:4,loc:5,crash:2,tutorial:3,passes:stage+14,progress:stage+14,
    respect:stage===11?144:159,streetRespect:145,
    flags:['call19','call9','gymTour','housePartyCall','crashContact','cesarContact','dobermanCall','girlfriendTutorial','raceWon',
      ...(announced?['finaleContact']:[])],
    territory:{zones:[['GLN1',0,0,40,0,0,0,0,0,0,0,0]],taken:1,lost:0,record:18}};
   localStorage.setItem('grove-touch-v1',JSON.stringify({steering:'stick',steeringChosen:true}));
   localStorage.setItem('web-gta.progress.v1',JSON.stringify({version:1,savedLocation:{
    x:2495,y:-1680,z:13.3,heading:0,timeMinutes:690,intro,
   }}));
  },{stage,announced});
  await page.goto('/?touch=1');
  await page.getByRole('button',{name:'Explore San Andreas',exact:true}).tap({timeout:50000});
  await page.waitForFunction(()=>{
   const g=(window as any).__game,s=g?.state();
   return s?.player.grounded&&!s.terrainHold&&s.fadeAlpha===0;
  });
  const read=()=>page.evaluate(()=>{
   const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime;
   const at=(i:number)=>r.globals.getInt32(i,true);
   const marker=r.game.radar.traces[r.game.radar.index(at(1740))];
   const scripts=r.active.map(({thread}:any)=>thread.name);
   return {sweet:at(1808),finale:at(1832),announced:at(228),contact:scripts.filter((n:string)=>n==='LA1FIN').length,
    old:scripts.includes('SWEET'),flow:scripts.includes('FLOW'),at:marker?.position,tracking:marker?.tracking,
    passes:r.game.stats.get(147),unlocks:r.game.stats.get(314),errors:m.gaveUp.map((e:any)=>e.command)};
  });
  console.log('contact on load',stage,announced,JSON.stringify(await read()));
  await expect.poll(read,{timeout:11000}).toMatchObject({sweet:9,finale:stage-11,announced:1,contact:1,old:false,
   tracking:true,passes:stage+14,unlocks:stage-11,errors:[]});
  const {at}=await read();
  await page.evaluate(({x,y,z})=>(window as any).__game.missionForProfiling().runtime.world.setPedCoordinates(1,x,y,z),at);
  await page.waitForFunction(next=>{
   const r=(window as any).__game.missionForProfiling().runtime;
   const running=r.active.filter(({thread}:any)=>thread.thisMustBeTheOnlyMissionRunning);
   return r.playerOnAMission()&&running.length===1&&running[0].thread.name===next;
  },next,{timeout:12000});
  expect((await read()).passes).toBe(stage+14);
 });
}
