import {expect,type Page} from '@playwright/test';

export async function checkFenceApproach(page:Page,follower?:number){
 // Replay the assisted approach toward LACRAK with only the player's position
 // advanced. Never move the group or replace the mission's distance checks.
 const state=await page.evaluate(async follower=>{
  const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime,w=r.world;
  const h=follower??r.globals.getInt32(132*4,true);
  const t=follower===undefined?g.sweet1bAttempt:undefined;
  const start=g.gameTimeMs();
  let last=-500,worst=0,regroup=false;
  while(g.gameTimeMs()-start<20000){
   await new Promise(requestAnimationFrame);
   const now=g.gameTimeMs()-start;
   const pos=w.pedPosition(h),cj=w.pedPosition(1);
   worst=Math.max(worst,Math.abs(cj.x-pos.x),Math.abs(cj.y-pos.y));
   if(!m.groups.get(0)?.isFollower(h)||(t&&t.locals.getInt32(47*4,true)!==0))regroup=true;
   if(now-last>=450){
    last=now;
    const x=2284-Math.min(now*.0058,42);
    if(cj.x>2242.1)w.setPedCoordinatesDontWarpGang(1,x,-1646+(x-2284)*.284,-100);
   }
   if(cj.x<=2242.1&&Math.hypot(cj.x-pos.x,cj.y-pos.y)<5)break;
  }
  return {regroup,worst,ryder:w.pedPosition(h),cj:w.pedPosition(1),grouped:m.groups.get(0)?.isFollower(h)};
 },follower);
 expect(state).toMatchObject({grouped:true,regroup:false});
 expect(state.worst).toBeLessThan(30);
 expect(state.cj.x).toBeLessThanOrEqual(2242.1);
 expect(Math.hypot(state.cj.x-state.ryder.x,state.cj.y-state.ryder.y)).toBeLessThan(5);
}
